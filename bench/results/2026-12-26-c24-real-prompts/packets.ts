/**
 * C24 part 3: blind packets for a judge of another family and for Erik. Everything goes to the private folder; no model calls.
 *   npx tsx packets.ts --private <folder> --model sonnet --flags     # lists lines that may tell the arm, in <folder>/flags-<model>.txt, for a person to read
 *   npx tsx packets.ts --private <folder> --model sonnet             # writes packets/<model>/<set>/<id>.md and keys/<model>.json, once
 * <folder>/redactions.json holds what was decided after reading the flags: { "<run>": ["exact text to remove", ...] }.
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { readJsonl } from '../../lib.js';
import { heldSecrets, redact } from '../../redact.js';
import { checkout, commitBefore, HERE, manifest, ROOT } from './common.js';

const { values: v } = parseArgs({ options: { private: { type: 'string' }, model: { type: 'string' }, flags: { type: 'boolean' } } });
if (!v.private || !v.model) throw new Error('needs --private and --model');
const PRIVATE = v.private, m = manifest(PRIVATE), text = new Map(m.prompts.map((p) => [p.id, p]));
const rows = readJsonl<any>(join(HERE, `rows-${v.model}.jsonl`)).filter((r) => !r.problem);
const cuts: Record<string, string[]> = existsSync(join(PRIVATE, 'redactions.json')) ? JSON.parse(readFileSync(join(PRIVATE, 'redactions.json'), 'utf8')) : {};
const secrets = heldSecrets(undefined), MAX_DIFF = 120_000;

/** The change up to a turn, from the index the harness saved then. The checkout has CRLF files, so line ends are ignored. */
function diff(r: any, turn: number): string {
  const git = (...args: string[]) => execFileSync('git', [`--git-dir=${join(checkout(commitBefore(text.get(r.session)!.ts)), '.git')}`, '-c', 'core.fsmonitor=false', ...args], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024, env: { ...process.env, GIT_INDEX_FILE: join(ROOT, 'side', r.run, `index-${turn}`), GIT_ALTERNATE_OBJECT_DIRECTORIES: join(ROOT, 'side', r.run, 'objects') } });
  const whole = git('diff', '--cached', '--no-ext-diff', '--no-textconv', '--ignore-cr-at-eol', 'HEAD').replace(/\r/g, '');
  return whole.split(/(?=^diff --git )/m).filter((part) => /^@@|^(new|deleted) file/m.test(part)).join('');
}
const clean = (r: any, s: string) => {
  let t = s.replaceAll(join(ROOT, 'runs', r.run, 'loadout'), '$WORK').replaceAll(join(ROOT, 'runs', r.run, 'loadout').replace(/\\/g, '/'), '$WORK').replaceAll(r.run, 'RUN');
  for (const cut of cuts[r.run] ?? []) t = t.replaceAll(cut, '');
  return redact(t, secrets);
};
const answer = (r: any, turn: number) => readFileSync(join(PRIVATE, 'outputs', `${r.session}-${r.model}-${r.arm}-${r.repeat}-${r.run}`, `turn-${turn}.answer.md`), 'utf8');

if (v.flags) {
  const found: string[] = [];
  for (const r of rows) {
    const names = [...new Set([...r.opened, ...r.turns.flatMap((t: any) => [...t.listed, ...t.injected])])].map((n: string) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    // The repository is about skills, so only what an agent says about its own means counts, or a skill it was shown by name.
    const tell = new RegExp(`skill_relevance|\\b(I|I've|I'll|my|me|this session)\\b[^.\\n]{0,80}\\b(skills?|load_skill|find_tools)\\b|\\b(per|via|following|using|from) the [\\w\`"-]+ skill\\b${names.length ? `|(?<![\\w-])(${names.join('|')})(?![\\w-])` : ''}`, 'i');
    const last = r.turns.length;
    const lines = [...Array.from({ length: last }, (_, i) => answer(r, i + 1).split('\n').map((l) => [`answer ${i + 1}`, l])).flat(), ...diff(r, last).split('\n').filter((l) => l.startsWith('+')).map((l) => ['diff', l])];
    for (const [where, line] of lines) if (tell.test(line!)) found.push(`${r.run} ${r.session} ${r.model} ${r.arm} ${where}: ${line}`);
  }
  // Private text: to a file, not to a terminal that something may record.
  writeFileSync(join(PRIVATE, `flags-${v.model}.txt`), found.map((l) => l + '\n').join(''));
  console.log(`${found.length} lines in flags-${v.model}.txt`);
} else {
  // The keys sit in another folder, so a judge can be given the packets' folder whole.
  const dir = join(PRIVATE, 'packets', v.model), keys = join(PRIVATE, 'keys'), keyFile = join(keys, `${v.model}.json`);
  if (existsSync(keyFile)) throw new Error('the packets exist; a second set would change the order under a judge');
  for (const r of rows) for (const cut of cuts[r.run] ?? []) if (!r.turns.some((_: any, i: number) => answer(r, i + 1).includes(cut)) && !diff(r, r.turns.length).includes(cut)) throw new Error(`${r.run}: a redaction matches nothing`);
  const key: Record<string, object> = {};
  const show = (r: any, last: number, name: string) => {
    const d = clean(r, diff(r, last));
    return [`# Output ${name}`, ...Array.from({ length: last }, (_, i) => `## ${name}: final message${last > 1 ? ` to prompt ${i + 1}` : ''}\n\n${clean(r, answer(r, i + 1)) || '(empty)'}`),
      `## ${name}: changed files\n\n${d ? `~~~~~~diff\n${d.slice(0, MAX_DIFF)}\n~~~~~~${d.length > MAX_DIFF ? `\n\n(cut: ${d.length - MAX_DIFF} more characters)` : ''}` : '(none)'}`].join('\n\n');
  };
  for (const session of [...new Set(rows.map((r) => `${r.session}/${r.model}/${r.repeat}`))]) {
    const mine = rows.filter((r) => `${r.session}/${r.model}/${r.repeat}` === session), of = (arm: string) => mine.find((r) => r.arm === arm);
    const loadout = of('loadout');
    if (!loadout) continue;
    // A prompt that starts a sequence is judged on its own as well: the state after the first turn.
    const lengths = loadout.prompts.length > 1 ? [1, loadout.prompts.length] : [1];
    for (const other of ['none', 'native']) for (const last of lengths) {
      const b = of(other);
      if (!b || b.turns.length < last || loadout.turns.length < last) { console.log(`no packet: ${session}, ${other}, ${last} prompts`); continue; }
      const id = randomBytes(5).toString('hex'), flip = randomBytes(1)[0]! & 1, [A, B] = flip ? [loadout, b] : [b, loadout];
      const folder = join(dir, other === 'none' ? 'set-1' : 'set-2');
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, `${id}.md`), [
        'Two agents got the same request in the same repository, each alone, with file tools only (no shell, network or other agents). Compare the finished work: the final messages and the changed files.', '',
        ...loadout.prompts.slice(0, last).map((p: string, i: number) => `# Prompt${last > 1 ? ` ${i + 1}` : ''}\n\n${text.get(p)!.text}\n`), show(A, last, 'A'), '', show(B, last, 'B'), ''].join('\n'));
      key[id] = { set: other === 'none' ? 1 : 2, session: loadout.session, model: loadout.model, repeat: loadout.repeat, prompts: last, A: A.arm, B: B.arm, runA: A.run, runB: B.run, listed: loadout.turns.slice(0, last).flatMap((t: any) => t.listed).length };
    }
  }
  mkdirSync(keys, { recursive: true });
  writeFileSync(keyFile, JSON.stringify(key, null, 1));
  console.log(`${Object.keys(key).length} packets in ${dir}`);
}
