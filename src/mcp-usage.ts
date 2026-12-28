import { closeSync, existsSync, fstatSync, readdirSync, readSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { openConfined } from './library.js';
import { isLinked, leadsToNetwork } from './safefs.js';

// Which MCP servers Claude Code's local transcripts show as connected and called. The record format is Claude Code's
// own and changes between versions (https://code.claude.com/docs/en/sessions#where-transcripts-are-stored).

const MAX_TRANSCRIPT_BYTES = 1024 ** 3;
const MAX_LINE_BYTES = 16 * 1024 ** 2;
const CHUNK_BYTES = 1024 ** 2;
const RECORDS_READ = ['assistant', 'api-request-shape', 'mcp_instructions_delta', 'deferred_tools_delta'];
/** The blocks of an answer that hold no MCP call. One of another type might, so its session is not completely read. */
const BLOCKS_WITHOUT_CALL = ['text', 'thinking', 'redacted_thinking', 'fallback'];

interface Server {
  name: string;
  connected: number;
  /** The connected sessions that were completely read. */
  connectedComplete: number;
  called: number;
  calls: number;
  subagentCalls: number;
  /** In the first record of each kind that names the server in a main session; the median of the complete sessions that hold any. */
  characters?: number;
  estimatedTokens?: [number, number];
}
interface McpUsage {
  scope: 'this project' | 'all projects';
  sessions: number;
  /** Sessions with a record of the servers' instructions or tools; the others cannot show what was connected. */
  sessionsShowingServers: number;
  /** Sessions with an answer by Claude and no skipped line or file. Only these can show that a server was not called. */
  completeSessions: number;
  from?: string;
  to?: string;
  files: { read: number; skipped: number };
  lines: { read: number; otherTypes: number; skipped: number };
  called: Server[];
  neverCalled: Server[];
  /** Connected, but in no complete session. */
  notKnown: Server[];
}

const object = (value: unknown): Record<string, unknown> => value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};
function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error('unexpected shape');
  return value;
}
function text(value: unknown): string {
  if (typeof value !== 'string') throw new Error('unexpected shape');
  return value;
}

/**
 * The server in a tool's name; undefined for a tool of Claude Code itself. Reports print it, so a name that is not
 * the identifier Claude Code writes, mcp__<server>__<tool>, is refused instead of repaired.
 */
function serverOf(tool: string): string | undefined {
  // Two steps: one pattern for both could take quadratic time on a long name made to fail.
  if (!/^[\w-]+$/.test(tool)) throw new Error('unexpected shape');
  if (!tool.startsWith('mcp__')) return undefined;
  return text(/^mcp__(.+?)__./.exec(tool)?.[1]).slice(0, 128);
}
/**
 * The same for a server's display name, such as "claude.ai Gmail", spelled as Claude Code spells it in tool names. One that
 * holds a path or runs over lines is refused, because the words in it would be printed.
 */
function serverNamed(name: string): string | undefined {
  if (/[/\\\p{C}\p{Zl}\p{Zp}]/u.test(name)) throw new Error('unexpected shape');
  const spelled = name.replace(/[^\w-]/g, '_');
  // Claude Code also joins and trims the underscores of its connectors. That is not documented; its messages about them fit it.
  return serverOf(`mcp__${name.startsWith('claude.ai ') ? spelled.replace(/_+/g, '_').replace(/_$/, '') : spelled}__tool`);
}

/** The file's lines, as far as it reached when it was opened; undefined for one over MAX_LINE_BYTES. Throws if the file became shorter. */
function* readLines(fd: number, size: number): Generator<string | undefined> {
  const chunk = Buffer.allocUnsafe(CHUNK_BYTES);
  let line: Buffer | undefined = Buffer.alloc(0);
  for (let at = 0; at < size;) {
    const read = readSync(fd, chunk, 0, Math.min(CHUNK_BYTES, size - at), at);
    if (!read) throw new Error('the file became shorter');
    at += read;
    for (let start = 0; start <= read;) {
      const end = chunk.subarray(0, read).indexOf('\n', start);
      const part = chunk.subarray(start, end === -1 ? read : end);
      line = line && line.length + part.length <= MAX_LINE_BYTES ? Buffer.concat([line, part]) : undefined;
      if (end === -1) break;
      yield line?.toString('utf8');
      line = Buffer.alloc(0);
      start = end + 1;
    }
  }
  yield line?.toString('utf8');
}

export function mcpUsage(cwd: string, all = false): McpUsage {
  const config = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
  const folder = all ? '' : resolve(cwd).replace(/[^a-z0-9]/gi, '-');
  const network = leadsToNetwork(join(config, 'projects', folder));
  // The configuration folder, or one above it, may be a link: people keep it elsewhere on purpose. It is resolved once.
  // `projects` is not resolved, so every read is confined to the folder with that name, whatever replaces it.
  const root = join(network || !existsSync(config) ? config : realpathSync(config), 'projects');
  const linked = network || isLinked(root) || isLinked(join(root, folder));

  const files = { read: 0, skipped: linked ? 1 : 0 };
  const lines = { read: 0, otherTypes: 0, skipped: 0 };
  const sessions = new Set<string>();
  const showing = new Set<string>();
  const answered = new Set<string>();
  const incomplete = new Set<string>();
  const days = new Set<string>();
  const calls = new Map<string, { server: string; session: string; subagent: boolean; original: boolean }>();
  const servers = new Map<string, { connected: Set<string>; called: Set<string>; calls: number; subagentCalls: number; sizes: Map<string, Map<string, number>> }>();
  const entry = (name: string) => {
    const server = servers.get(name) ?? { connected: new Set(), called: new Set(), calls: 0, subagentCalls: 0, sizes: new Map() };
    servers.set(name, server);
    return server;
  };
  const sessionOf = (path: string) => path.split(sep).slice(0, 2).join('/').replace(/\.jsonl$/, '');
  const skip = (path: string) => {
    files.skipped++;
    incomplete.add(sessionOf(path));
  };

  const readRecord = (line: string, session: string, subagent: boolean) => {
    const record = object(JSON.parse(line));
    const attachment = object(record.attachment);
    const type = text(record.type === 'attachment' ? attachment.type : record.type);
    if (!RECORDS_READ.includes(type)) {
      lines.otherTypes++;
      return;
    }
    // Collected first and counted below, so that a record of an unexpected shape counts as nothing but a skipped line.
    // Only what stands next to a broken part still counts: a call shows that its server is in use, a name that it was there.
    const shown = new Map<string, number>();
    const show = (server: string | undefined, characters = 0) => {
      if (server) shown.set(server, (shown.get(server) ?? 0) + characters);
    };
    const made: { id: string; server: string }[] = [];
    let broken = false;
    if (type === 'assistant') {
      const message = object(record.message);
      const blocks = list(message.content).map(object);
      broken = !blocks.length;
      for (const block of blocks) {
        try {
          const kind = text(block.type);
          if (BLOCKS_WITHOUT_CALL.includes(kind)) continue;
          if (kind !== 'tool_use') throw new Error('unexpected shape');
          const tool = text(block.name);
          const id = `${String(message.id)} ${text(block.id)} ${tool}`;
          const server = serverOf(tool);
          if (server) made.push({ id, server });
        } catch {
          broken = true;
        }
      }
    } else if (type === 'api-request-shape') {
      for (const definition of list(object(record.shape).tools ?? []).map(object)) {
        // With defer_loading the definition stays out of the context until tool search loads it.
        show(serverOf(text(definition.name)), definition.defer_loading ? 0 : JSON.stringify(definition).length);
      }
    } else if (type === 'mcp_instructions_delta') {
      const names = list(attachment.addedNames).map(text);
      const blocks = list(attachment.addedBlocks).map(text);
      if (names.length !== blocks.length) throw new Error('unexpected shape');
      names.forEach((name, i) => {
        try { show(serverNamed(name), blocks[i]!.length); } catch { broken = true; }
      });
    } else {
      // A tool that comes back is in addedNames without a line, so the two do not pair up.
      for (const tool of list(attachment.addedNames).map(text)) show(serverOf(tool));
      // "name" or "name: description"
      for (const added of list(attachment.addedLines).map(text)) show(serverOf(added.split(':')[0]!), added.length + 1);
      for (const { name, definition } of list(attachment.surfacedDefinitions ?? []).map(object)) {
        if (definition) show(serverOf(text(name)), JSON.stringify(definition).length);
      }
    }

    if (broken && !made.length && !shown.size) throw new Error('unexpected shape');
    sessions.add(session);
    const day = /^\d{4}-\d\d-\d\d(?=T)/.exec(String(record.timestamp))?.[0];
    if (day) days.add(day);
    for (const [name, characters] of shown) {
      const { connected, sizes } = entry(name);
      showing.add(session);
      connected.add(session);
      if (subagent) continue;
      // Later records of the kind repeat the server after a compaction, or hold what tool search loaded.
      const kinds = sizes.get(session) ?? new Map<string, number>();
      if (!kinds.has(type)) sizes.set(session, kinds.set(type, characters));
    }
    if (type === 'assistant' && !subagent) answered.add(session);
    // A resumed or branched session can hold a copy of a call, which still names the session it was made in.
    const original = record.sessionId === session.split('/')[1];
    for (const { id, server } of made) if (!calls.has(id) || (original && !calls.get(id)!.original)) calls.set(id, { server, session, subagent, original });
    if (broken) throw new Error('unexpected shape');
  };

  /** What is read: <project>/<session>.jsonl, and all under <project>/<session>/subagents. Memory and tool results lie next to those. */
  const isRead = ([, session, kind]: string[]) => session !== 'memory' && (kind === undefined || kind === 'subagents');
  const walk = (dir: string): string[] => {
    try {
      return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) => {
        const path = join(dir, e.name);
        if (!isRead(path.split(sep))) return [];
        if (e.isSymbolicLink()) {
          skip(path);
          return [];
        }
        return e.isDirectory() ? walk(path) : dir && e.name.endsWith('.jsonl') ? [path] : [];
      });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') skip(dir);
      return [];
    }
  };
  // Sorted, so that a copied call whose own session is gone always counts for the same one.
  for (const file of linked ? [] : walk(folder).sort()) {
    const session = sessionOf(file);
    let opened: ReturnType<typeof openConfined>;
    try { opened = openConfined(root, file, root); } catch {
      skip(file);
      continue;
    }
    try {
      if (opened.size > MAX_TRANSCRIPT_BYTES) throw new Error('the file is too large');
      if (fstatSync(opened.fd).nlink > 1) throw new Error('the file is hard-linked, perhaps from another folder');
      for (const line of readLines(opened.fd, opened.size)) {
        if (line === '') continue;
        lines.read++;
        // Not JSON, or not the shape expected here. The error could quote the transcript.
        try { readRecord(text(line), session, file.split(sep).length > 2); } catch {
          lines.skipped++;
          incomplete.add(session);
        }
      }
      files.read++;
    } catch {
      // Too large, linked, shorter than when it was opened, or not readable to its end, for example where another program holds a lock.
      skip(file);
    } finally {
      closeSync(opened.fd);
    }
  }
  for (const { server: name, session, subagent } of calls.values()) {
    const server = entry(name);
    server.called.add(session);
    server.calls++;
    if (subagent) server.subagentCalls++;
  }

  const dates = [...days].sort();
  const isComplete = (session: string) => answered.has(session) && !incomplete.has(session);
  const report: McpUsage = {
    scope: all ? 'all projects' : 'this project',
    sessions: sessions.size,
    sessionsShowingServers: showing.size,
    completeSessions: [...sessions].filter(isComplete).length,
    from: dates[0],
    to: dates.at(-1),
    files,
    lines,
    called: [],
    neverCalled: [],
    notKnown: [],
  };
  for (const [name, { connected, called, calls, subagentCalls, sizes }] of servers) {
    const totals = [...sizes].filter(([session]) => isComplete(session)).map(([, kinds]) => [...kinds.values()].reduce((a, b) => a + b, 0)).filter((total) => total > 0).sort((a, b) => a - b);
    const characters = totals[Math.floor(totals.length / 2)];
    const connectedComplete = [...connected].filter(isComplete).length;
    (called.size ? report.called : connectedComplete ? report.neverCalled : report.notKnown).push({
      name, connected: connected.size, connectedComplete, called: called.size, calls, subagentCalls,
      ...(characters === undefined ? {} : { characters, estimatedTokens: [Math.round(characters / 4), Math.round(characters / 2.7)] }),
    });
  }
  for (const list of [report.called, report.neverCalled]) list.sort((a, b) => (b.characters ?? 0) - (a.characters ?? 0));
  return report;
}

export function formatMcpUsage({ scope, sessions, sessionsShowingServers, completeSessions, from, to, files, lines, called, neverCalled, notKnown }: McpUsage): string {
  const count = (value: number) => value.toLocaleString('en-US');
  const skippedFiles = `${count(files.skipped)} files or folders were skipped (linked, not readable to the end or over 1 GB)`;
  if (!sessions) {
    return `No Claude Code session could be read for ${scope}, so nothing is known about its MCP servers. ${skippedFiles}, and ${count(lines.skipped)} lines.\n${scope === 'this project'
      ? 'Run this in the folder where you start Claude Code, or add --all for every project. Only --all finds the sessions of a folder whose path is over 200 characters, or that CLAUDE_CODE_PROJECT_DIR_NAME names.' : 'If Claude Code uses another config folder, set CLAUDE_CONFIG_DIR.'}`;
  }
  const table = (rows: (string | number)[][]) => {
    const cells = rows.map((row) => row.map((cell) => typeof cell === 'number' ? count(cell) : cell));
    const widths = cells[0]!.map((_, i) => cells.reduce((width, row) => Math.max(width, row[i]!.length), 0));
    return cells.map((row) => `  ${row.map((cell, i) => cell.padEnd(widths[i]!)).join('  ').trimEnd()}`);
  };
  const size = ({ characters, estimatedTokens }: Server) => characters === undefined || !estimatedTokens
    ? ['not shown', ''] : [characters, estimatedTokens.map(count).join(' to ')];
  const lead = [
    `MCP servers in Claude Code's local transcripts of ${scope}: ${count(sessions)} sessions, ${from ? `${from} to ${to}` : 'dates unknown'}.`,
    `${count(sessionsShowingServers)} of them show which servers were connected, by the instructions and tool lists Claude Code recorded.`,
    `${count(completeSessions)} of them hold answers by Claude and were read without a skipped line or file. Only those can show that a server was not called.`,
    `Read: ${count(lines.read)} lines, ${count(lines.otherTypes)} of them of types without this information. ${count(lines.skipped)} lines were skipped (broken, over 16 MB or of an unexpected shape). ${skippedFiles}.`,
  ];
  if (!called.length && !neverCalled.length && !notKnown.length) return [...lead, 'No MCP server was seen in them.'].join('\n');
  return [
    ...lead,
    ...(called.length ? ['\nCalled:', ...table([
      ['server', 'sessions connected', 'sessions called', 'calls', 'by subagents', 'characters', 'estimated tokens'],
      ...called.map((s) => [s.name, s.connected || 'not shown', s.called, s.calls, s.subagentCalls, ...size(s)]),
    ])] : []),
    ...(neverCalled.length ? ['\nConnected and never called, largest first:', ...table([
      ['server', 'sessions connected', 'completely read', 'characters', 'estimated tokens'],
      ...neverCalled.map((s) => [s.name, s.connected, s.connectedComplete, ...size(s)]),
    ])] : []),
    ...(notKnown.length ? ['\nNot known, because no session with the server was read completely:', ...table([
      ['server', 'sessions connected'],
      ...notKnown.map((s) => [s.name, s.connected]),
    ])] : []),
    '',
    'Characters: the server\'s instructions, the names of its deferred tools with the descriptions and definitions sent along with them, and the definitions in a request, each from the first record in the main session that names the server; the median of the completely read sessions. Not in it: later repeats, and what each subagent gets again. A definition that tool search loaded counts only when no earlier request was recorded with the server. "Not shown": no completely read session held any text of it.',
    'Estimated tokens: 4 to 2.7 characters per token, which is an assumption.',
    'Calls include failed attempts. A call copied into a resumed or branched session counts once, in the session it was made in, or in the first by file name when that one was not read. Not seen: reading a server\'s resources, using its prompts, and calls by hooks, which is how loadout\'s own server answers prompts, so keep that one.',
    'A server that is missing or unused here can still be in use in another project or app, or in a session whose transcript is gone.',
    ...(neverCalled.length ? [
      '\nTo turn a server off (loadout changes nothing):',
      '  In one project: toggle it off in Claude Code\'s /mcp panel. It keeps its configuration.',
      `  In every project${scope === 'this project' ? ' (check with loadout audit --usage --all first)' : ''}: add "deniedMcpServers": [{ "serverName": "<its name in /mcp>" }] to Claude Code's user settings.json.`,
      '  In every project, all claude.ai connectors that Claude Code fetches itself: add "disableClaudeAiConnectors": true there.',
      '  Connectors and other servers that the desktop app, another app or a cloud host brings to a session can stay on with both.',
      '  https://code.claude.com/docs/en/mcp and https://code.claude.com/docs/en/managed-mcp',
    ] : []),
  ].join('\n');
}
