import { closeSync, readdirSync, readSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { openConfined } from './library.js';
import { isLinked, leadsToNetwork } from './safefs.js';

// Which MCP servers Claude Code's local transcripts show as connected and called. The record format is Claude Code's
// own and changes between versions (https://code.claude.com/docs/en/sessions#where-transcripts-are-stored).

const MAX_TRANSCRIPT_BYTES = 1024 ** 3;
const MAX_LINE_BYTES = 16 * 1024 ** 2;
const CHUNK_BYTES = 1024 ** 2;
const RECORDS_READ = ['assistant', 'api-request-shape', 'mcp_instructions_delta', 'deferred_tools_delta'];

export interface McpUsage {
  scope: 'this project' | 'all projects';
  sessions: number;
  /** Sessions with a record of the servers' instructions or tools; the others cannot show what was connected. */
  sessionsShowingServers: number;
  from?: string;
  to?: string;
  files: { read: number; skipped: number };
  lines: { read: number; otherTypes: number; skipped: number };
  /** Largest first. `characters` is a median over the main sessions that show the server's text. */
  servers: { name: string; connected: number; called: number; calls: number; subagentCalls: number; characters?: number; estimatedTokens?: [number, number] }[];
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
 * The server in a tool's name, or in a line that starts with one, spelled as Claude Code spells it there: "_" for
 * every character but letters, digits, "_" and "-". So no name from a transcript can bring a control character,
 * a tag or a line break into the report.
 */
const serverOf = (tool: string) => /^mcp__(.+?)__/.exec(tool.replace(/[^\w-]/g, '_'))?.[1]?.slice(0, 128);

/** The file's lines, as far as it reached when it was opened; undefined for one over MAX_LINE_BYTES. */
function* readLines(fd: number, size: number): Generator<string | undefined> {
  const chunk = Buffer.allocUnsafe(CHUNK_BYTES);
  let line: Buffer | undefined = Buffer.alloc(0);
  for (let at = 0; at < size;) {
    const read = readSync(fd, chunk, 0, Math.min(CHUNK_BYTES, size - at), at);
    if (!read) break;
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

export function mcpUsage(cwd = process.cwd(), all = false): McpUsage {
  const projects = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'projects');
  const files = { read: 0, skipped: 0 };
  const lines = { read: 0, otherTypes: 0, skipped: 0 };
  const sessions = new Set<string>();
  const showing = new Set<string>();
  const days = new Set<string>();
  const callIds = new Set<string>();
  const servers = new Map<string, { connected: Set<string>; called: Set<string>; calls: number; subagentCalls: number; shown: Map<string, Map<string, number>> }>();
  const entry = (name: string) => {
    const server = servers.get(name) ?? { connected: new Set(), called: new Set(), calls: 0, subagentCalls: 0, shown: new Map() };
    servers.set(name, server);
    return server;
  };

  const readRecord = (line: string, session: string, subagent: boolean) => {
    const record = object(JSON.parse(line));
    const attachment = object(record.attachment);
    const type = text(record.type === 'attachment' ? attachment.type : record.type);
    if (!RECORDS_READ.includes(type)) {
      lines.otherTypes++;
      return;
    }
    sessions.add(session);
    const day = /^\d{4}-\d\d-\d\d(?=T)/.exec(String(record.timestamp))?.[0];
    if (day) days.add(day);
    const shown = (tool: string, item?: string, characters = 0) => {
      const name = serverOf(tool);
      if (!name) return;
      const server = entry(name);
      showing.add(session);
      server.connected.add(session);
      // A subagent has a context of its own. By item, so that what is announced again after a compaction counts once.
      if (item !== undefined && !subagent) server.shown.set(session, (server.shown.get(session) ?? new Map()).set(item, characters));
    };
    if (type === 'assistant') {
      for (const block of list(object(record.message).content).map(object)) {
        const name = block.type === 'tool_use' ? serverOf(text(block.name)) : undefined;
        // A resumed or branched session can hold a copy of the call, with the same id.
        if (!name || callIds.has(text(block.id))) continue;
        callIds.add(text(block.id));
        const server = entry(name);
        server.called.add(session);
        server.calls++;
        if (subagent) server.subagentCalls++;
      }
    } else if (type === 'api-request-shape') {
      for (const tool of list(object(record.shape).tools ?? []).map(object)) {
        const name = text(tool.name);
        // With defer_loading the definition stays out of the context until tool search loads it.
        if (tool.defer_loading) shown(name);
        else shown(name, `definition ${name}`, JSON.stringify(tool).length);
      }
    } else if (type === 'mcp_instructions_delta') {
      const blocks = list(attachment.addedBlocks).map(text);
      list(attachment.addedNames).map(text).forEach((name, i) => shown(`mcp__${name}__`, `instructions ${name}`, blocks[i]?.length));
    } else {
      // A tool that comes back is in addedNames without a line, so the two do not pair up.
      for (const name of list(attachment.addedNames).map(text)) shown(name);
      for (const added of list(attachment.addedLines).map(text)) shown(added, `name ${added.split(':')[0]}`, added.length + 1);
      for (const { name, definition } of list(attachment.surfacedDefinitions ?? []).map(object)) {
        if (definition) shown(text(name), `definition ${text(name)}`, JSON.stringify(definition).length);
      }
    }
  };

  const walk = (folder: string): string[] => {
    try {
      // Links are not entered; a linked file is refused, and counted, when it is opened.
      return readdirSync(join(projects, folder), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(folder, e.name)) : e.name.endsWith('.jsonl') ? [join(folder, e.name)] : []);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') files.skipped++;
      return [];
    }
  };
  const folder = all ? '' : resolve(cwd).replace(/[^a-z0-9]/gi, '-');
  const start = join(projects, folder);
  const linked = leadsToNetwork(start) || (folder !== '' && isLinked(start));
  if (linked) files.skipped++;
  for (const file of linked ? [] : walk(folder)) {
    // <project>/<session>.jsonl, and <project>/<session>/subagents/ for its subagents. Tool results lie next to those.
    const [project, session, kind] = file.split(sep);
    if (!session || (kind !== undefined && kind !== 'subagents')) continue;
    let opened: ReturnType<typeof openConfined>;
    try { opened = openConfined(projects, file); } catch {
      files.skipped++;
      continue;
    }
    try {
      if (opened.size > MAX_TRANSCRIPT_BYTES) {
        files.skipped++;
        continue;
      }
      files.read++;
      for (const line of readLines(opened.fd, opened.size)) {
        if (line === '') continue;
        lines.read++;
        // Not JSON, or not the shape expected here. The error could quote the transcript.
        try { readRecord(text(line), `${project}/${basename(session, '.jsonl')}`, kind !== undefined); } catch { lines.skipped++; }
      }
    } finally {
      closeSync(opened.fd);
    }
  }

  const dates = [...days].sort();
  return {
    scope: all ? 'all projects' : 'this project',
    sessions: sessions.size,
    sessionsShowingServers: showing.size,
    from: dates[0],
    to: dates.at(-1),
    files,
    lines,
    servers: [...servers].map(([name, { connected, called, calls, subagentCalls, shown }]) => {
      const sizes = [...shown.values()].map((items) => [...items.values()].reduce((a, b) => a + b, 0)).sort((a, b) => a - b);
      const characters = sizes[Math.floor(sizes.length / 2)];
      return {
        name, connected: connected.size, called: called.size, calls, subagentCalls,
        ...(characters === undefined ? {} : { characters, estimatedTokens: [Math.round(characters / 4), Math.round(characters / 2.7)] as [number, number] }),
      };
    }).sort((a, b) => (b.characters ?? 0) - (a.characters ?? 0)),
  };
}

export function formatMcpUsage({ scope, sessions, sessionsShowingServers, from, to, files, lines, servers }: McpUsage): string {
  const count = (value: number) => value.toLocaleString('en-US');
  const skippedFiles = `${count(files.skipped)} files or folders were skipped (linked, unreadable or over 1 GB)`;
  if (!sessions) {
    return `No Claude Code session could be read for ${scope}, so nothing is known about its MCP servers. ${skippedFiles}, and ${count(lines.skipped)} lines.\n${scope === 'this project'
      ? 'Run this in the folder where you start Claude Code, or add --all for every project.' : 'If Claude Code uses another config folder, set CLAUDE_CONFIG_DIR.'}`;
  }
  const table = (rows: (string | number)[][]) => {
    const cells = rows.map((row) => row.map((cell) => typeof cell === 'number' ? count(cell) : cell));
    const widths = cells[0]!.map((_, i) => cells.reduce((width, row) => Math.max(width, row[i]!.length), 0));
    return cells.map((row) => `  ${row.map((cell, i) => cell.padEnd(widths[i]!)).join('  ').trimEnd()}`);
  };
  const size = ({ characters, estimatedTokens }: McpUsage['servers'][number]) => characters === undefined || !estimatedTokens
    ? ['not shown', ''] : [characters, estimatedTokens.map(count).join(' to ')];
  const called = servers.filter((s) => s.called);
  const unused = servers.filter((s) => !s.called);
  const lead = [
    `MCP servers in Claude Code's local transcripts of ${scope}: ${count(sessions)} sessions, ${from ? `${from} to ${to}` : 'dates unknown'}.`,
    `${count(sessionsShowingServers)} of them show which servers were connected, by the instructions and tool lists Claude Code recorded.`,
    `Read: ${count(lines.read)} lines, ${count(lines.otherTypes)} of them of types without this information. ${count(lines.skipped)} lines were skipped (broken, over 16 MB or of an unexpected shape). ${skippedFiles}.`,
  ];
  if (!servers.length) return [...lead, 'No MCP server was seen in them.'].join('\n');
  return [
    ...lead,
    ...(called.length ? ['\nCalled:', ...table([
      ['server', 'sessions connected', 'sessions called', 'calls', 'by subagents', 'characters', 'estimated tokens'],
      ...called.map((s) => [s.name, s.connected || 'not shown', s.called, s.calls, s.subagentCalls, ...size(s)]),
    ])] : []),
    ...(unused.length ? ['\nConnected and never called, largest first:', ...table([
      ['server', 'sessions connected', 'characters', 'estimated tokens'],
      ...unused.map((s) => [s.name, s.connected, ...size(s)]),
    ])] : ['\nEvery server seen was called.']),
    '',
    'Characters: the server\'s instructions, the names of its deferred tools and the definitions sent upfront, as far as recorded; the median main session. Definitions that tool search loads later, and what each subagent gets again, are not in it.',
    'Estimated tokens: 4 to 2.7 characters per token, which is an assumption.',
    'Calls include failed attempts. A call copied into a resumed or branched session counts once. Not seen: reading a server\'s resources, using its prompts, and calls by hooks, which is how loadout\'s own server answers prompts, so keep that one.',
    'A server that is missing or unused here can still be in use in another project or app, or in a session whose transcript is gone.',
    ...(unused.length ? [
      '\nTo turn a server off (loadout changes nothing):',
      '  In one project: toggle it off in Claude Code\'s /mcp panel. It keeps its configuration.',
      `  In every project${scope === 'this project' ? ' (check with loadout audit --usage --all first)' : ''}: add "deniedMcpServers": [{ "serverName": "<its name in /mcp>" }] to Claude Code's user settings.json.`,
      '  All claude.ai connectors: add "disableClaudeAiConnectors": true there.',
      '  In a session that another app starts, such as the desktop app, these two settings may not reach the servers that app brings.',
      '  https://code.claude.com/docs/en/mcp and https://code.claude.com/docs/en/managed-mcp',
    ] : []),
  ].join('\n');
}
