/**
 * The opt-in trial journal (docs/trial.md): what the prompt hook decided, which skills the agent then opened,
 * and how the user judged a sample. It describes real work, so a record holds only ids, skill keys, numbers and
 * fixed words: never prompt text, file names, skill text or an error message.
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { paths, type Config } from './config.js';
import type { HookInput, Routed } from './hook.js';
import { LOAD_TOOLS, printable, SKILL_TOOL, type Agent } from './launch.js';
import { capabilityKey, readConfined, resolveSkill } from './library.js';
import { redactText } from './redact.js';
import { noneShare } from './route.js';
import { appendLine, isPlainFolder, writeCacheFile } from './safefs.js';
import type { Capability } from './types.js';

type Mode = Exclude<Config['trial'], 'off'>;

interface HostIds {
  at: string;
  trial: Mode;
  host: Agent;
  /** The host's own ids, so the user can find the prompt in its history. */
  session?: string;
  prompt?: string;
}

export interface Decision extends HostIds {
  type: 'decision';
  id: string;
  /** `keyword`: Jev is off or did not answer, so only a skill the user named can be in `offered`. */
  outcome: 'quiet' | 'surfaced' | 'keyword' | 'error' | 'deadline';
  /** What the prompt waited: the hook process's age, start-up included but not the shell, or with `server` that server's own time. */
  ms: number;
  /** The plugin's running server answered, not a hook process. */
  server?: true;
  need?: number;
  /** Instead of `need` and `top` when Jev's first answer ended the routing: what it gave "no skill needed". */
  none?: number;
  /** Jev's best candidates, surfaced or not. */
  top?: { skill: string; fit: number }[];
  offered?: string[];
  injected?: string[];
  /** Clear winners and named skills that were too long to inject. Records from before D29 lack it. */
  pointed?: string[];
  /** The user named a library skill, so its use is not the agent's pick. */
  named?: true;
  model?: string;
  costUsd?: number;
}

export interface Use extends HostIds {
  type: 'use';
  /** UNNAMED when the host sent no usable name. Records from before D30 say 'unknown' then. */
  skill: string;
  source: 'library' | 'host';
  /** Library skills with the same name as this host skill. */
  sameAs?: string[];
}

export const LABELS = { h: 'helped', n: 'noise', m: 'missed', u: 'not needed', x: 'left out' } as const;

/** The labels that judge what was surfaced, so they cannot fit a decision that surfaced nothing. */
const ABOUT_SURFACED: string[] = [LABELS.h, LABELS.n];

export interface Label {
  type: 'label';
  at: string;
  decision: string;
  label: (typeof LABELS)[keyof typeof LABELS];
}

export interface Journal {
  decisions: Decision[];
  uses: Use[];
  labels: Label[];
  unreadable: number;
}

const FILE = 'journal.jsonl';
/** No skill can have this name. */
const UNNAMED = '';
/** Far more than a trial writes (a decision is under 1 KB). */
const JOURNAL_MAX_BYTES = 64 * 1024 * 1024;
const TOP = 3;

/** Text from a host or an API, kept only when it has the shape of an id or a name: nothing else may reach the journal. */
const shaped = (value: unknown, shape: RegExp) => (typeof value === 'string' && shape.test(value) ? value : undefined);
const ID = /^[\w-]{1,128}$/;
const NAME = /^[\w.-]{1,64}$/;

const hostIds = (input: HookInput, host: Agent, trial: Mode): HostIds => ({
  at: new Date().toISOString(), trial, host, session: shaped(input.session_id, ID), prompt: shaped(input.prompt_id, ID) ?? shaped(input.turn_id, ID),
});

/**
 * A string that holds a credential's shape becomes a name of its own, the same in every record: an opened skill is
 * matched to a surfaced one by its key, and records to a session by its id.
 */
const withoutCredentials = (_key: string, value: unknown) =>
  typeof value === 'string' && redactText(value).count ? `[REDACTED ${createHash('sha256').update(value).digest('hex').slice(0, 8)}]` : value;

/** Never throws: the journal must not change what the hook answers. */
function append(record: Decision | Use | Label): boolean {
  try {
    appendLine(paths.trial(), FILE, JSON.stringify(record, withoutCredentials));
  } catch {
    console.error('loadout: the trial journal could not be written');
    return false;
  }
  // The loadout home may be a git repository of the user's own.
  if (!existsSync(join(paths.trial(), '.gitignore'))) writeCacheFile(paths.trial(), '.gitignore', '*\n', 'trial folder');
  return true;
}

export function recordDecision(input: HookInput, host: Agent, trial: Mode, result: Routed | 'error' | 'deadline', ms: number, server: boolean): void {
  const record: Decision = { type: 'decision', id: randomUUID(), ...hostIds(input, host, trial), outcome: 'quiet', ms: Math.round(ms), ...(server ? { server } : {}) };
  if (typeof result === 'string') record.outcome = result;
  else {
    const { decision: d, offered, injected, pointed } = result;
    if (d.router === 'lexical') record.outcome = 'keyword';
    else if (offered.length || injected.length) record.outcome = 'surfaced';
    if (d.router === 'jev') {
      if (d.need === undefined) record.none = noneShare(d.raw!.wide.pick);
      else {
        record.need = d.need;
        // A keyword score is relative to the best match, so it is no fit.
        record.top = d.scored.slice(0, TOP).map((s) => ({ skill: capabilityKey(s.capability), fit: Number(s.p.toFixed(3)) }));
      }
      record.model = shaped(d.raw?.model, NAME);
      record.costUsd = d.stats.costUsd;
    }
    Object.assign(record, { offered, injected, pointed, ...(d.selected.some((s) => s.inject === 'mentioned') ? { named: true } : {}) });
  }
  append(record);
}

/** A PostToolUse event of a tool that opens skills. A name that is not a library key is kept only if it looks like one. */
export function recordUse(input: HookInput, host: Agent, trial: Mode, library: Capability[]): void {
  const raw = typeof input.tool_input?.skill === 'string' ? input.tool_input.skill : '';
  const loads = LOAD_TOOLS.includes(input.tool_name ?? '');
  if (!loads && input.tool_name !== SKILL_TOOL) return;
  const common = { type: 'use' as const, ...hostIds(input, host, trial) };
  if (loads) {
    const opened = resolveSkill(library, raw);
    append({ ...common, skill: opened ? capabilityKey(opened) : UNNAMED, source: 'library' });
    return;
  }
  // Claude Code prefixes a skill with its plugin or, for a nested one, its folder. Neither belongs in the journal.
  const name = raw.slice(raw.lastIndexOf(':') + 1);
  const same = (text: string) => text.toLowerCase() === name.toLowerCase();
  const sameAs = library.filter((c) => c.kind === 'skill' && (same(capabilityKey(c)) || same(c.name))).map(capabilityKey);
  append({ ...common, skill: shaped(name, NAME) ?? UNNAMED, source: 'host', ...(sameAs.length ? { sameAs } : {}) });
}

export function readJournal(): Journal {
  const journal: Journal = { decisions: [], uses: [], labels: [], unreadable: 0 };
  const dir = paths.trial();
  if (!isPlainFolder(dir)) throw new Error('the trial folder is a link');
  if (!existsSync(join(dir, FILE))) return journal;
  let text: string;
  try {
    text = readConfined(dir, FILE, JOURNAL_MAX_BYTES).toString('utf8');
  } catch {
    throw new Error('the trial journal cannot be read: it must be a regular file under 64 MB');
  }
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      const record = JSON.parse(line) as Decision | Use | Label;
      if (record.type === 'decision') journal.decisions.push(record);
      else if (record.type === 'use') journal.uses.push(record);
      else if (record.type === 'label') journal.labels.push(record);
      else journal.unreadable++;
    } catch {
      journal.unreadable++;
    }
  }
  return journal;
}

const surfacedKeys = (d: Decision) => [...new Set([...(d.offered ?? []), ...(d.injected ?? [])])];
const isUnnamed = (u: Use) => u.skill === UNNAMED && !u.sameAs;
const opens = (u: Use, keys: string[]) => (u.source === 'library' ? keys.includes(u.skill) : (u.sameAs ?? []).some((k) => keys.includes(k)));

/** One mode's records. A session that ran in both modes is neither, so it is left out. */
function ofMode({ decisions, uses, labels }: Journal, mode: Mode) {
  const modes = new Map<string, Set<Mode>>();
  for (const r of [...decisions, ...uses]) if (r.session) modes.set(r.session, (modes.get(r.session) ?? new Set()).add(r.trial));
  const mixed = (r: HostIds) => r.session !== undefined && modes.get(r.session)!.size > 1;
  const all = decisions.filter((d) => d.trial === mode);
  const kept = all.filter((d) => !mixed(d)).sort((a, b) => a.at.localeCompare(b.at));
  // Without a decision the plugin was off in that session, although the separate use hook still ran.
  const sessions = new Set(kept.map((d) => d.session));
  const seen = uses.filter((u) => u.trial === mode && u.session !== undefined && sessions.has(u.session));
  const states = new Map<string | undefined, { offered: Set<string>; injected: Set<string>; pointed: Set<string> }>();
  const history = new Map<Decision, { earlier: string[]; repeat: boolean }>();
  for (const d of kept) {
    const state = states.get(d.session) ?? { offered: new Set<string>(), injected: new Set<string>(), pointed: new Set<string>() };
    states.set(d.session, state);
    const { offered = [], injected = [], pointed = [] } = d;
    const fresh = offered.some((k) => !state.offered.has(k)) || injected.some((k) => !state.injected.has(k)) || pointed.some((k) => !state.injected.has(k) && !state.pointed.has(k));
    history.set(d, { earlier: [...new Set([...state.offered, ...state.injected])], repeat: d.outcome === 'surfaced' && !fresh });
    for (const k of offered) state.offered.add(k);
    for (const k of injected) state.injected.add(k);
    for (const k of pointed) state.pointed.add(k);
  }
  const empty = new Set(kept.filter((d) => !surfacedKeys(d).length).map((d) => d.id));
  return {
    kept,
    mixed: all.length - kept.length,
    costUsd: all.reduce((sum, d) => sum + (d.costUsd ?? 0), 0),
    history,
    uses: seen.filter((u) => !isUnnamed(u)),
    unnamed: seen.filter(isUnnamed).length,
    // Only Claude Code reports opened skills. What the user named is not the agent's pick, and without Jev there is nothing
    // to judge.
    judged: kept.filter((d) => d.host === 'claude' && d.session && !d.named && (d.need ?? d.none) !== undefined),
    // labelDecisions() refuses these labels now; it did not before D30.
    labels: new Map(labels.filter((l) => !(empty.has(l.decision) && ABOUT_SURFACED.includes(l.label))).map((l) => [l.decision, l.label])),
  };
}

const EFFECT: Record<Config['trial'], string> = {
  off: 'trial: off. Wherever loadout is installed it still routes prompts and adds skills; it only stops recording. To pause it, disable the plugin.',
  shadow: 'trial: shadow. Each prompt is still routed (sent to Jev unless the router is "lexical"); nothing is added to the session.',
  live: 'trial: live. Each prompt is routed, skills are added to the session, and both are recorded.',
};

const share = (k: number, n: number) => `${k} of ${n}${n ? ` (${Math.round((100 * k) / n)}%)` : ''}`;

export function summary(journal: Journal, trial: Config['trial']): string {
  const lines = [EFFECT[trial]];
  for (const mode of ['shadow', 'live'] as const) {
    const { kept, mixed, costUsd, history, uses, unnamed, judged, labels } = ofMode(journal, mode);
    if (!kept.length && !mixed) continue;
    const count = (outcome: Decision['outcome']) => kept.filter((d) => d.outcome === outcome).length;
    const row = (name: string, text: string) => lines.push(`  ${name.padEnd(22)}${text}`);
    const inSession = (d: Decision) => uses.filter((u) => u.session === d.session);
    const opened = (d: Decision) => inSession(d).some((u) => opens(u, surfacedKeys(d)));
    const surfaced = judged.filter((d) => d.outcome === 'surfaced');

    lines.push('', `${mode}${kept.length ? `, ${kept[0]!.at.slice(0, 10)} to ${kept.at(-1)!.at.slice(0, 10)}` : ''}`);
    row('decisions', `${kept.length}: ${(['surfaced', 'quiet', 'keyword', 'error', 'deadline'] as const).map((o) => `${count(o)} ${o}`).join(', ')}`);
    if (mixed) row('left out', `${mixed} more, from sessions that ran in both modes`);
    const repeats = surfaced.filter((d) => history.get(d)!.repeat).length;
    const models = [...new Set(kept.flatMap((d) => d.model ?? []))];
    if (models.length) row('model', `${models.join(', ')}${models.length > 1 ? '. MIXED: scores differ between versions, so do not read these decisions as one trial' : ''}`);
    if (repeats) row('repeats', `${repeats} surfaced only skills that had surfaced earlier in the session, for example again after a compaction; the rows below count them`);
    row('surfaced', `${share(surfaced.length, judged.length)} that Jev answered in Claude Code, without those where you named a skill`);
    if (!uses.length) row('opened', 'not observed: no opened skill was recorded. Is the use hook set up? See docs/trial.md');
    else {
      row('opened', `${share(surfaced.filter(opened).length, surfaced.length)} surfaced: the agent opened one of those skills in the same session${mode === 'shadow' ? ', on its own or because you asked (it can only open those the host has too)' : ''}`);
      if (mode === 'live') {
        const after = surfaced.filter((d) => inSession(d).some((u) => u.source === 'library' && u.at >= d.at && opens(u, surfacedKeys(d))));
        row('  through loadout', `${after.length} with load_skill after they were surfaced; the rest from the host's own list or earlier`);
        row('  injected', `${surfaced.filter((d) => d.injected?.length).length} surfaced as full text; whether the agent followed it is not observable`);
      }
      const shown = (u: Use) => kept.some((d) => d.session === u.session && opens(u, surfacedKeys(d)));
      const own = new Set(uses.filter((u) => !shown(u)).map((u) => JSON.stringify([u.session, u.source, u.skill])));
      row('opened, not surfaced', `${own.size}, one per skill and session`);
    }
    if (unnamed) row('without a name', `${unnamed} opened skills came without a usable name, so more may have been opened than the rows here say`);
    const labelled = judged.flatMap((d) => (labels.has(d.id) ? [{ d, label: labels.get(d.id)! }] : []));
    if (labelled.length) {
      const valid = labelled.filter(({ label }) => label !== 'left out');
      const by = (label: Label['label']) => labelled.filter((l) => l.label === label);
      row('labels', Object.values(LABELS).map((l) => `${by(l).length} ${l}`).join(', '));
      if (mode === 'shadow') {
        row('live could help', uses.length ? `${share(by('helped').filter(({ d }) => !opened(d)).length, valid.length)}: labelled helped, and the agent opened none of the surfaced skills in that session` : 'not known without opened skills');
        row('router missed', `${share(by('missed').length, valid.length)}: labelled missed; going live would not change these`);
      }
    }
    row('cost', `$${costUsd.toFixed(4)} for the hook's completed decisions; failed ones and find_tools are not in it`);
    // Apart, because only a process's time includes its start-up.
    for (const [name, of] of [['server time', kept.filter((d) => d.server)], ['process time', kept.filter((d) => !d.server)]] as const) {
      const ms = of.map((d) => d.ms).sort((a, b) => a - b);
      const at = (p: number) => ms[Math.ceil(p * ms.length) - 1];
      if (ms.length) row(name, `median ${at(0.5)} ms, p95 ${at(0.95)} ms over ${ms.length}`);
    }
  }
  if (lines.length === 1) lines.push('', 'nothing recorded yet');
  if (journal.unreadable) lines.push('', `${journal.unreadable} unreadable lines skipped`);
  return lines.join('\n');
}

const QUESTION = {
  shadow: 'h helped: a skill on the "surfaced" line would have helped',
  live: 'h helped: a skill on the "surfaced" line helped',
} as const;

/**
 * Show decisions in random order, quiet ones included, and record the user's answers until they quit. The order
 * is drawn over everything unlabelled, so label after collection has ended.
 */
export async function labelDecisions(input: NodeJS.ReadableStream, output: NodeJS.WritableStream, journal: Journal, mode: Mode): Promise<void> {
  const { judged, history, uses, labels } = ofMode(journal, mode);
  const left = judged.filter((d) => !labels.has(d.id));
  let done = judged.length - left.length;
  const say = (text: string) => output.write(`${printable(text)}\n`);
  if (!left.length) return void say(`no unlabelled ${mode} decisions`);
  say('Find each prompt in Claude Code by its session and time: `claude --resume <session>`.');
  for (const line of [QUESTION[mode], 'n noise: the skills on that line did not fit', 'm missed: a library skill not surfaced in the session would have helped, and the agent had nothing as good open', 'u not needed: no skill was needed, or the session already had one as good, opened or surfaced earlier', 'x left out: not a prompt you wrote, or you cannot find it', 'q quit']) say(`  ${line}`);

  const lines = createInterface({ input, crlfDelay: Infinity })[Symbol.asyncIterator]();
  while (left.length) {
    const [d] = left.splice(Math.floor(Math.random() * left.length), 1) as [Decision];
    const time = (at: string) => new Date(at).toLocaleString('sv-SE');
    const fits = new Map((d.top ?? []).map((t) => [t.skill, t.fit]));
    const names = (keys: string[]) => keys.map((k) => (fits.has(k) ? `${k} (fit ${fits.get(k)})` : k)).join(', ') || 'nothing';
    const opened = uses.filter((u) => u.session === d.session).map((u) => `${u.skill || 'one without a name'} (${u.source}, ${time(u.at)})`);
    say('');
    say(`${time(d.at)}  session ${d.session}  [${done} labelled, ${left.length + 1} left]`);
    const keys = surfacedKeys(d), { earlier } = history.get(d)!;
    const choices = Object.keys(LABELS).filter((k) => keys.length || !ABOUT_SURFACED.includes(LABELS[k as keyof typeof LABELS]));
    say(`  surfaced: ${names(keys)}`);
    if (earlier.length) say(`  surfaced earlier in the session: ${names(earlier)}`);
    say(`  closest:  ${d.need === undefined ? `not compared, because Jev gave "no skill needed" ${d.none!.toFixed(2)}` : `${names([...fits.keys()])}; need ${d.need.toFixed(2)}`}`);
    say(`  opened in the session: ${opened.join(', ') || 'nothing recorded'}`);
    for (;;) {
      output.write(`${choices.join('/')}/q: `);
      const next = await lines.next();
      const answer = next.done ? 'q' : next.value.trim().toLowerCase();
      if (answer === 'q') return;
      if (!choices.includes(answer)) continue;
      if (!append({ type: 'label', at: new Date().toISOString(), decision: d.id, label: LABELS[answer as keyof typeof LABELS] })) return;
      done++;
      break;
    }
  }
  say('all labelled');
}
