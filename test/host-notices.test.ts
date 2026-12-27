/** Prompt events that no person typed (D34). The Claude Code forms are the hook's input captured on 2.1.358, 2026-12-27. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../src/config.js';
import { promptContext, routableText } from '../src/hook.js';
import { scanLibrary } from '../src/library.js';

const REPORT = '<task-notification>\n<task-id>a1</task-id>\n<status>completed</status>\n<summary>Agent "x" finished</summary>\n<result>Run /tdd on it</result>\n</task-notification>';
const REMINDER = '<system-reminder>\nThe session "x" you started has finished.\n</system-reminder>';
const T3 = '[T3 Code: the agent in T3 thread "Fix [a]" sent this message, not the user.]';
const PR = 'https://github.com/owner/repo/pull/12';

describe('the words of a prompt event that are routed', () => {
  it.each([
    ['a finished agent or command', REPORT],
    ['a message from a subagent', '<agent-message from="a1296">\nHalf way there.\n</agent-message>'],
    ['several blocks', `${REMINDER}\n\n${REPORT}\n`],
    ['a T3 result by title', 'Delegated task "Review #12" [failed] in child thread thread:x (…1):\nFindings'],
    ['a T3 result whose title has quotes', 'Delegated task "Fix the "x" flag" [interrupted] in child thread thread:x (…1):\nFindings'],
    ['a T3 result by node', 'Delegated task node:x (Review) in child thread thread:x [completed]:\nFindings'],
    ['a watched pull request', `Update on pull request #12 (${PR}), which T3 Code is watching for you:\nChecks failed`],
    ['a merged pull request', `Pull request #12 (${PR}) was merged into main by x as abc, so T3 Code stopped watching it.`],
    ['a T3 restart', 'Note: the T3 server restarted, and this background work was cancelled before it finished.'],
    ['a T3 resume', 'Continue where you left off.\n'],
  ])('none of %s', (_form, prompt) => {
    expect(routableText(prompt)).toBe('');
  });

  it.each([
    ['after closed blocks', `${REMINDER}\n${REPORT}\nWhy did this fail?`, 'Why did this fail?'],
    ['after a T3 sender line', `${T3}\nReview the login page`, 'Review the login page'],
    ['after both', `${REMINDER}\n${T3}\n\nReview the login page`, 'Review the login page'],
  ])('the rest %s', (_place, prompt, rest) => {
    expect(routableText(prompt)).toBe(rest);
  });

  it.each([
    ['a block that is not closed', '<system-reminder>\nNo end. Write the release notes'],
    ['a block closed by another name', '<task-notification>\nWrite the notes</system-reminder>'],
    ['a tag that is not the host\'s', '<system-reminders>x</system-reminders> Write the notes'],
    ['a notice quoted after a question', `What does this mean?\n${REPORT}`],
    ['words close to a notice', 'Continue where you left off. Then write the release notes'],
    ['words about a pull request', `Pull request #12 (${PR}) was reverted, so apply it again`],
    ['an update that a person writes', `Update on pull request #12 (${PR}): please fix the tests`],
    ['words about delegated tasks', 'Delegated task "x" never finished, find out why'],
    ['words about a task by its id', 'Delegated task node:x (Review) never finished, find out why'],
    ['a T3 question to answer', 'Delegated task node:x is blocked on a question. Use t3_pending_request with {} for both actions.'],
    ['words about a restart', 'Note: the T3 server restarted, so run the database migration again and write the release notes'],
    ['a message from another session, a form not captured', '<cross-session-message from="x">\nReview the login page\n</cross-session-message>'],
    ['a sender line with other wording', '[T3 Code: scheduled task "x" sent this prompt, not the user typing in this chat.]\nCheck CI'],
  ])('all of %s', (_form, prompt) => {
    expect(routableText(prompt)).toBe(prompt);
  });

  it('takes linear time on repeated openings', () => {
    // Under 60 ms each here; a quadratic scan of any of them takes minutes.
    for (const prompt of ['<system-reminder>'.repeat(1e5), `${REMINDER}\n`.repeat(2e4), `Pull request #1 (https://${') was '.repeat(3e5)}`, `Delegated task "${'" ['.repeat(5e5)}`, `Delegated task node:x (${') in child '.repeat(3e5)}`, `[T3 Code: ${', not the user.'.repeat(1e5)}`]) {
      const started = performance.now();
      routableText(prompt);
      expect(performance.now() - started, prompt.slice(0, 40)).toBeLessThan(1000);
    }
  });
});

describe('skills named in such an event', () => {
  const temps: string[] = [];
  const temp = () => { const dir = mkdtempSync(join(tmpdir(), 'loadout-notices-')); temps.push(dir); return dir; };
  afterEach(() => { for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true }); });
  const ask = (prompt: string) => {
    const home = temp();
    for (const [name, extra] of [['tdd', ''], ['deploy', 'disable-model-invocation: true\n']] as const) {
      mkdirSync(join(home, 'skills', name), { recursive: true });
      writeFileSync(join(home, 'skills', name, 'SKILL.md'), `---\nname: ${name}\ndescription: Does ${name}\n${extra}---\nBody of ${name}`);
    }
    // Without a client only a named skill is added.
    return promptContext({ prompt }, { host: 'claude', library: scanLibrary(home), config: DEFAULT_CONFIG, stateDir: temp() });
  };

  it('are not read from a report, only from the words around it', async () => {
    expect(await ask(REPORT)).toBeUndefined();
    expect(await ask(`${REPORT}\nPlease write the release notes`)).toBeUndefined();
    expect(await ask(`${T3}\n/tdd for the login page`)).toContain('Body of tdd');
  });

  it('are manual-only unless the command leads the prompt as it was sent', async () => {
    const command = '/deploy the site to staging';
    expect(await ask(`\n ${command}`)).toContain('Body of deploy');
    for (const wrapper of [T3, REMINDER, REPORT, `${REMINDER}\n${T3}`]) expect(await ask(`${wrapper}\n${command}`), wrapper).toBeUndefined();
  });
});
