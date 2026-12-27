/**
 * C24 part 3: a model of another family compares the two outputs of every packet, in both orders. Resumes; one call at a time.
 *   npx tsx judge-packets.ts --private <folder> --model sonnet [--backend codex] [--judge gpt-6.1-sol] [--effort high] [--limit n]
 *   npx tsx judge-packets.ts --private <folder> --model sonnet --score     # opens the key, writes judged-<model>.jsonl (arms and verdicts only)
 * `--backend files` writes one folder of questions per comparison and order, for one judge each: a judge that saw both could tell which output repeats.
 * The judge's answers with their reasons stay in <folder>/judged/<model>/.
 */
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { exactSignTest, modelJson, readJsonl } from '../../lib.js';
import { JUDGE_SYSTEM, PrefSchema, type Pref } from '../../pairwise.js';
import { heldSecrets } from '../../redact.js';
import { HERE } from './common.js';

const { values: v } = parseArgs({ options: {
  private: { type: 'string' }, model: { type: 'string' }, backend: { type: 'string', default: 'codex' }, judge: { type: 'string', default: 'gpt-6.1-sol' }, effort: { type: 'string' }, limit: { type: 'string' }, score: { type: 'boolean' },
} });
if (!v.private || !v.model) throw new Error('needs --private and --model');
const packets = join(v.private, 'packets', v.model), out = join(v.private, 'judged', v.model), file = join(out, 'verdicts.jsonl');
interface Verdict extends Pref { packet: string; order: 'AB' | 'BA'; judge: string }
const verdicts = existsSync(file) ? readJsonl<Verdict>(file) : [];

/** The packet with its outputs as first and second. Only the headings packets.ts wrote are renamed. */
function ask(text: string, order: Verdict['order']): string {
  const [head, rest, ...none] = text.split('\n# Output A\n'), [a, b, ...more] = (rest ?? '').split('\n# Output B\n');
  if (b === undefined || none.length || more.length) throw new Error('not a packet');
  const part = (s: string, from: string) => s.replace(new RegExp(`^## ${from}: `, 'gm'), '## ');
  const [first, second] = order === 'AB' ? [part(a!, 'A'), part(b, 'B')] : [part(b, 'B'), part(a!, 'A')];
  return `${head}\n\n<first_agent>\n${first}\n</first_agent>\n\n<second_agent>\n${second}\n</second_agent>\n\nWhich agent's work better fulfils the request?`;
}

if (!v.score) {
  mkdirSync(out, { recursive: true });
  const system = `${JUDGE_SYSTEM} The final message is part of the work: for a question, it is all of it. A claim about the repository that the diff or the other output contradicts counts against an agent.`;
  const jobs = ['set-1', 'set-2'].flatMap((set) => readdirSync(join(packets, set)).sort().flatMap((f) => (['AB', 'BA'] as const).map((order) => ({ set, f, packet: f.replace(/\.md$/, ''), order }))))
    .filter((j) => !verdicts.some((x) => x.packet === j.packet && x.order === j.order)).slice(0, v.limit ? Number(v.limit) : undefined);
  console.log(`${jobs.length} comparisons to ask, ${v.backend} ${v.judge}`);
  for (const j of jobs) {
    const res = await modelJson(ask(readFileSync(join(packets, j.set, j.f), 'utf8'), j.order), PrefSchema, { backend: v.backend!, model: v.judge!, effort: v.effort, system, out: join(out, `${j.set}-${j.order}`), secrets: heldSecrets(undefined) });
    if (!res) continue;
    appendFileSync(file, JSON.stringify({ packet: j.packet, order: j.order, judge: `${v.backend}/${v.judge}/${v.effort ?? 'default'}`, ...res.output }) + '\n');
    console.log(`${j.packet} ${j.order} ${res.output.confidence}`);
  }
} else {
  const seen = verdicts.map((x) => x.winner).filter((w) => w !== 'tie');
  console.log(`second preferred in ${seen.filter((w) => w === 'second').length} of ${seen.length} verdicts that were not ties`);
  const key: Record<string, any> = JSON.parse(readFileSync(join(v.private, 'keys', `${v.model}.json`), 'utf8'));
  const rows = Object.entries(key).map(([packet, k]) => {
    const arm = (order: Verdict['order']) => {
      const x = verdicts.find((y) => y.packet === packet && y.order === order);
      return !x ? null : x.winner === 'tie' ? 'tie' : (x.winner === 'first') === (order === 'AB') ? k.A : k.B;
    };
    const orders = [arm('AB'), arm('BA')];
    // Only a preference that holds in both orders counts, as in pairwise.ts.
    return { session: k.session, model: k.model, repeat: k.repeat, prompts: k.prompts, against: k.set === 1 ? 'none' : 'native', skillsListed: k.listed, orders, positions: (['AB', 'BA'] as const).map((order) => verdicts.find((y) => y.packet === packet && y.order === order)?.winner ?? null), winner: orders.includes(null) ? null : orders[0] === orders[1] ? orders[0] : 'split', judge: verdicts.find((y) => y.packet === packet)?.judge ?? null };
  });
  writeFileSync(join(HERE, `judged-${v.model}.jsonl`), rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  for (const against of ['none', 'native']) for (const [name, keep] of [['single prompts', (r: any) => r.prompts === 1], ['whole sequences', (r: any) => r.prompts > 1]] as const) for (const shown of [true, false]) {
    const mine = rows.filter((r) => r.against === against && keep(r) && r.skillsListed > 0 === shown), n = (w: string | null) => mine.filter((r) => r.winner === w).length;
    if (!mine.length) continue;
    const won = n('loadout'), lost = n(against);
    console.log(`against ${against}, ${name}, ${shown ? 'skills listed' : 'nothing listed'}: loadout ${won}, ${against} ${lost}, tie ${n('tie')}, split ${n('split')}, not judged ${n(null)}; sign test p = ${won + lost ? exactSignTest(won, lost).toFixed(3) : '-'}`);
  }
}
