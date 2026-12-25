/**
 * E25 part C, positive control: can Claude open a native skill in the native arm's setup? Same flags as session.ts.
 * Three prompts from "named outright" to "described without its name", on the library's pdf skill.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openedSkills } from '../../ab.js';
import { childEnv, claudeEnv } from '../../mcp-overhead.js';
import { claudeIsolation, cli } from '../../overhead.js';
import { toolEvents } from '../../stream.js';

const ROOT = join(tmpdir(), 'loadout-e25'), cwd = join(ROOT, 'control');
mkdirSync(cwd, { recursive: true });
const PROMPTS = {
  named: 'Use the pdf skill, then tell me in one sentence how it suggests filling a form.',
  asked: 'Check whether one of your installed skills covers filling in PDF forms. If so open it, then tell me in one sentence how it suggests doing it.',
  described: 'I need to fill in the fields of a PDF form and save a flattened copy. Tell me in two sentences how you would do it.',
};
const rows = [];
for (const model of ['haiku', 'sonnet']) for (const [kind, prompt] of Object.entries(PROMPTS)) {
  const { bin, prefix } = cli('claude');
  const isolation = claudeIsolation({}, { disableBundledSkills: true, disableClaudeAiConnectors: true, pluginConfigs: { 'agents-md@builtin': { options: { instructionFiles: 'managed-only' } } } }, { restricted: false, prompt }).map((a, i, all) => (all[i - 1] === '--setting-sources' ? 'project' : a));
  const r = spawnSync(bin, [...prefix, ...isolation, '--no-chrome', '--model', model, '--max-turns', '6', '--permission-mode', 'acceptEdits', '--disallowedTools', 'Bash,PowerShell,Monitor,Task,WebSearch,WebFetch', '--add-dir', join(ROOT, 'work', 'native'), '--allowedTools', 'Skill'],
    { cwd, env: { ...claudeEnv(childEnv(process.env, 'claude')), CLAUDE_CODE_ENABLE_CFC: '0' }, encoding: 'utf8', timeout: 180_000, maxBuffer: 1e8 });
  const last = r.stdout.trim().split('\n').map((l) => JSON.parse(l)).filter((e) => e.type === 'result').at(-1);
  const events = toolEvents(r.stdout).events;
  const row = { model, kind, error: last.is_error, opened: openedSkills(events), calls: events.map((e) => `${e.tool}${e.ok ? '' : '!'}`), usd: last.total_cost_usd };
  rows.push(row); console.log(JSON.stringify(row));
}
writeFileSync(join(import.meta.dirname, 'native-control.json'), JSON.stringify(rows, null, 1) + '\n');
