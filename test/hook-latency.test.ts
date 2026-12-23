import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import module from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { percentile, replayPreload, syntheticEmbeddings, syntheticLibrary } from '../bench/hook-latency.js';
import { hasTransformers } from '../src/embed.js';
import { HOOK_FAILURE_NOTE, JEV_FALLBACK_NOTE, NO_KEY_WARNING } from '../src/hook.js';
import { scanLibrary } from '../src/library.js';

// module.registerHooks came in Node 22.15; before it these tests cannot see the import, only its effects.
const seesImports = 'registerHooks' in module;

const homes: string[] = [];
const tempHome = () => {
  const home = mkdtempSync(join(tmpdir(), 'loadout-hook-latency-'));
  homes.push(home);
  return home;
};
afterEach(() => {
  vi.unstubAllEnvs();
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

describe('hook latency benchmark', () => {
  it('nearest-rank percentiles', () => {
    const samples = [20, ...Array.from({ length: 19 }, (_, i) => i + 1)];
    expect(percentile(samples, 0.5)).toBe(10);
    expect(percentile(samples, 0.95)).toBe(19);
    expect(samples[0]).toBe(20);
  });

  it('offline subprocess replay', async () => {
    const reply = { model: 'jev-test', answers: {}, usage: { input_tokens: 0, output_tokens: 0 } };
    const originalFetch = globalThis.fetch;
    try {
      await import(`data:text/javascript,${encodeURIComponent(replayPreload([reply], 'https://example.invalid/v1/systemone'))}`);
      await expect(globalThis.fetch('https://other.invalid')).rejects.toThrow('offline');
      expect(await (await globalThis.fetch('https://example.invalid/v1/systemone')).json()).toEqual(reply);
      await expect(globalThis.fetch('https://example.invalid/v1/systemone')).rejects.toThrow('exhausted');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('writes a synthetic vector cache the real store reads', async () => {
    const home = tempHome();
    vi.stubEnv('LOADOUT_HOME', home);
    expect(syntheticLibrary(home, 3, false)).toHaveLength(3);
    const library = scanLibrary(join(home, 'library'));
    const dir = join(home, 'index', 'embeddings');
    // A miss would load the model: it must fail here rather than download one.
    vi.stubGlobal('fetch', async () => { throw new Error('offline'); });
    try {
      await syntheticEmbeddings(dir, library, ['a prompt']);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(readdirSync(dir)).toEqual(['embeddings.bin']);
  });

  const ENV_KEY = 'env-key-canary-0123';
  /** Runs --offline against a home whose config and key must stay unread. `fault` fails that call inside the benchmark's own folder, after running `before`. */
  const offline = (args: string[], fault?: string, before = '') => {
    const home = tempHome(), temp = tempHome();
    const key = join(home, 'key'), log = join(home, 'log'), preload = join(home, 'preload.mjs');
    writeFileSync(key, 'KEY-CANARY');
    writeFileSync(join(home, 'config.json'), JSON.stringify({ jev: { apiKeyFile: key } }));
    writeFileSync(log, '');
    writeFileSync(preload, `
      import fs from 'node:fs';
      import { syncBuiltinESMExports } from 'node:module';
      const { appendFileSync, readFileSync } = fs;
      fs.readFileSync = (file, ...rest) => { if (String(file).startsWith(${JSON.stringify(home)})) appendFileSync(${JSON.stringify(log)}, file + '\\n'); return readFileSync(file, ...rest); };
      ${fault ? `
      // A build, so that a run without one gets as far as the fault.
      const read = fs.readFileSync;
      fs.readFileSync = (file, ...rest) => String(file).endsWith('cli.js') ? Buffer.from('') : read(file, ...rest);
      const owner = ${fault === 'rm' ? 'fs.promises' : 'fs'};
      const real = owner.${fault};
      owner.${fault} = (path, ...rest) => {
        if (!String(path).startsWith(${JSON.stringify(join(temp, 'loadout-hook-latency-'))})) return real(path, ...rest);
        ${before}
        throw Object.assign(new Error('canary ' + path), { code: 'EPERM', path });
      };` : ''}
      syncBuiltinESMExports();
    `);
    const result = spawnSync(process.execPath, ['--import', 'tsx', '--import', pathToFileURL(preload).href, 'bench/hook-latency.ts', ...args], {
      cwd: join(import.meta.dirname, '..'), encoding: 'utf8', timeout: 20_000,
      env: { ...process.env, LOADOUT_HOME: home, TYPESAFE_API_KEY: ENV_KEY, TEMP: temp, TMP: temp, TMPDIR: temp },
    });
    expect(result.status, result.stderr).toBe(1);
    expect(result.stdout + result.stderr).not.toContain('canary');
    expect(readFileSync(log, 'utf8')).toBe('');
    return { stderr: result.stderr, left: readdirSync(temp).filter((f) => f.startsWith('loadout-hook-latency-')).length };
  };

  it.each([
    ['--offline', '--trials', '0'], ['--offline', '--trials', ENV_KEY], ['--offline', '--baseline', ENV_KEY],
    ['--offline', '--no-such-option'], ['--offline', ENV_KEY], ['--offline', `--${ENV_KEY}`], [`--${ENV_KEY}`, '--offline'],
    ['--offline=true'], [`--offline=${ENV_KEY}`],
  ])('fails without reading the user\'s config or key, or quoting its arguments: %s %s %s', (...args) => {
    const { stderr, left } = offline(args);
    expect(stderr).toMatch(/^(usage: |--trials must|build missing|--offline needs Node)/);
    expect(left).toBe(0);
  });

  it.each([
    { fault: 'mkdtempSync', left: 0 },
    { fault: 'mkdirSync', left: 0 },
    { fault: 'rm', left: 1 },
  ])('keeps an unexpected $fault error out of its output', ({ fault, left }) => {
    // Before Node 22.15 the version check comes ahead of the first folder.
    const expected = fault === 'mkdirSync' && !seesImports ? '--offline needs Node 22.15 or later\n' : 'offline benchmark failed: permission denied (EPERM)\n';
    expect(offline(fault === 'rm' ? ['--offline', '--trials', '0'] : ['--offline'], fault)).toEqual({ stderr: expected, left });
  });

  // Windows refuses to delete a process's working folder: a real lock, at the depth of a skill folder.
  it.runIf(process.platform === 'win32' && seesImports).each([
    // The injected EPERM survives only if the lock was taken and the folder then removed; EBUSY has no fixed reason text.
    { lock: 'short', stderr: 'offline benchmark failed: permission denied (EPERM)\n', left: 0 },
    { lock: 'lasting', stderr: 'offline benchmark failed: operation failed\n', left: 1 },
  ])('retries the removal of a nested folder for a bounded time ($lock lock)', ({ lock, stderr, left }) => {
    expect(offline(['--offline'], 'mkdirSync', `
      const nested = process.env.LOADOUT_HOME + '/a/b/c', back = process.cwd(), { rm } = fs.promises;
      real(nested, { recursive: true });
      process.chdir(nested);
      fs.promises.rm = (...args) => rm(...args).catch((err) => { ${lock === 'short' ? 'process.chdir(back);' : ''} throw err; });
      syncBuiltinESMExports();
    `)).toEqual({ stderr, left });
  });
});

describe('hook process start-up', async () => {
  const installed = await hasTransformers();
  const PROMPT = 'Write a Playwright test for the login page';

  /** Runs the real CLI with the network replaced, logging the costly start-up work and each Jev request to a file. */
  const hook = async (opts: { skills?: Record<string, string>; mcp?: object; prompt?: string; preload?: string; cwd?: string; key?: string; prepare?: (home: string) => Promise<void> }) => {
    const home = tempHome();
    mkdirSync(join(home, 'library', 'skills'), { recursive: true });
    for (const [name, extra] of Object.entries(opts.skills ?? {})) {
      mkdirSync(join(home, 'library', 'skills', name));
      writeFileSync(join(home, 'library', 'skills', name, 'SKILL.md'), `---\nname: ${name}\ndescription: Playwright login tests\n${extra}---\nBody of ${name}.`);
    }
    if (opts.mcp) writeFileSync(join(home, 'library', 'mcp.json'), JSON.stringify({ mcpServers: opts.mcp }));
    writeFileSync(join(home, 'package.json'), JSON.stringify({ dependencies: { 'canary-dependency': '1' } }));
    await opts.prepare?.(home);
    const log = join(home, 'log');
    writeFileSync(log, '');
    const preload = join(home, 'preload.mjs');
    writeFileSync(preload, `
      import child from 'node:child_process';
      import { appendFileSync } from 'node:fs';
      import module, { syncBuiltinESMExports } from 'node:module';
      const log = (line) => appendFileSync(${JSON.stringify(log)}, line + '\\n');
      module.registerHooks?.({ resolve(specifier, context, next) {
        if (specifier === '@huggingface/transformers') log('transformers');
        return next(specifier, context);
      } });
      const { execFileSync } = child;
      child.execFileSync = (file, ...rest) => { if (file === 'git') log('git'); return execFileSync(file, ...rest); };
      syncBuiltinESMExports();
      let requests = 0;
      const answer = async (init) => {
        const { questions } = JSON.parse(init.body);
        return Response.json({ model: 'fake', usage: { input_tokens: 0, output_tokens: 0 }, answers: Object.fromEntries(Object.entries(questions).map(([id, q]) => {
          if (q.type === 'noul') return [id, { type: 'noul', noul: id === 'general_enough' ? 0 : 1 }];
          if (q.type === 'score') return [id, { type: 'score', score: 3, confidence: 1, probabilities: { 3: 1 } }];
          const choice = Object.keys(q.criteria)[0];
          return [id, { type: 'choice', choice, confidence: 1, probabilities: { [choice]: 1 } }];
        })) });
      };
      globalThis.fetch = (_url, init) => { log('jev'); requests++; if (init.body.includes('canary-dependency')) log('repo sent'); return answer(init); };
      ${opts.preload ?? ''}
    `);
    const run = () => spawnSync(process.execPath, ['--import', 'tsx', '--import', pathToFileURL(preload).href, join(import.meta.dirname, '../src/cli.ts'), 'hook', 'claude'], {
      encoding: 'utf8', timeout: 20_000,
      env: { ...process.env, LOADOUT_HOME: home, TYPESAFE_API_KEY: opts.key ?? 'hook-test-fake', TYPESAFE_BASE_URL: '' },
      input: JSON.stringify({ session_id: 's', prompt: opts.prompt ?? PROMPT, ...(opts.cwd === undefined ? { cwd: home } : { cwd: opts.cwd }) }),
    });
    const result = run();
    const state = join(home, 'sessions', 'hook');
    return {
      run, status: result.status, stdout: result.stdout, stderr: result.stderr,
      log: readFileSync(log, 'utf8').split('\n').filter(Boolean),
      state: existsSync(state) ? readdirSync(state).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(state, f), 'utf8')) as { offered: string[]; injected: string[] }) : [],
    };
  };
  const MANUAL = 'disable-model-invocation: true\n';
  const SILENT = { status: 0, stdout: '', stderr: '', state: [] };

  it.each<{ name: string; skills: Record<string, string>; mcp?: object; prompt?: string }>([
    { name: 'an empty library', skills: {} },
    { name: 'only manual skills', skills: { deploy: MANUAL, release: MANUAL } },
    { name: 'only MCP servers', skills: {}, mcp: { playwright: { command: 'node', description: 'Playwright login tests' } } },
    { name: 'a negated manual skill', skills: { deploy: MANUAL }, prompt: 'do not use /deploy for the Playwright login page' },
  ])('skips the embedding package and git for $name', async ({ skills, mcp, prompt }) => {
    expect(await hook({ skills, mcp, prompt })).toMatchObject({ ...SILENT, log: [] });
  });

  it('still warns once about a missing key with only manual skills', async () => {
    const first = await hook({ skills: { deploy: MANUAL }, key: '' });
    expect(first).toMatchObject({ status: 0, stderr: '', log: [], state: [] });
    expect(JSON.parse(first.stdout)).toEqual({ systemMessage: NO_KEY_WARNING });
    expect(first.run().stdout).toBe('');
  });

  it('still loads a manual skill named by a leading command', async () => {
    const run = await hook({ skills: { deploy: MANUAL, release: MANUAL }, mcp: { release: { command: 'node' } }, prompt: '/deploy the login page' });
    expect(run).toMatchObject({ status: 0, stderr: '', log: [], state: [{ offered: ['deploy'], injected: ['deploy'] }] });
    const context = JSON.parse(run.stdout).hookSpecificOutput.additionalContext as string;
    expect(context).toContain('Body of deploy.');
    expect(context).not.toContain('release');
  });

  it('sends repository signals to Jev when one skill is automatic', async () => {
    const run = await hook({ skills: { deploy: MANUAL, tests: '' } });
    expect(run).toMatchObject({ status: 0, stderr: '', log: [...(seesImports ? ['transformers'] : []), 'git', 'jev', 'repo sent', 'jev', 'repo sent'], state: [{ offered: ['tests'], injected: ['tests'] }] });
    expect(run.stdout).not.toContain('deploy');
  });

  // Without the optional package the hook ranks by keywords, by design.
  it.each([{ cached: true, requests: installed ? 2 : 0 }, { cached: false, requests: 0 }])('ranks by embeddings alone when no word matches (vectors cached: $cached)', async ({ cached, requests }) => {
    const prompt = 'zyzzyva quokka xylem';
    const { log } = await hook({ skills: { deploy: MANUAL, tests: '', 'more-tests': '' }, prompt, prepare: async (home) => {
      // Over maxCandidates, so skills that neither ranking finds are not filled in.
      writeFileSync(join(home, 'config.json'), JSON.stringify({ maxCandidates: 1 }));
      if (!cached) return;
      vi.stubEnv('LOADOUT_HOME', home);
      await syntheticEmbeddings(join(home, 'index', 'embeddings'), scanLibrary(join(home, 'library')), [prompt]);
    } });
    expect(log.filter((line) => line === 'jev')).toHaveLength(requests);
  });

  it('still adds nothing when the working folder is gone, whatever the library holds', async () => {
    const gone = "const timer = setTimeout; globalThis.setTimeout = (...a) => { process.cwd = () => { throw new Error('CANARY'); }; return timer(...a); };";
    expect(await hook({ skills: { deploy: MANUAL }, prompt: '/deploy the login page', cwd: '', preload: gone })).toMatchObject({ ...SILENT, stderr: `${HOOK_FAILURE_NOTE}\n` });
  });

  // The limits themselves stay in src/cli.ts: the preload checks what was asked for, then shortens the wait.
  const stages = [{ stage: 'wide', request: 1 }, { stage: 'close', request: 2 }];
  it.each(stages.flatMap((s) => [{ ...s, named: false }, { ...s, named: true }]))('falls back when the $stage Jev request times out (skill named: $named)', async ({ request, named }) => {
    const run = await hook({ skills: { tests: '' }, ...(named ? { prompt: 'use /tests for the login page' } : {}), preload: `
      const timeout = AbortSignal.timeout;
      AbortSignal.timeout = (ms) => { log('limit ' + ms); return timeout.call(AbortSignal, requests + 1 === ${request} ? 50 : ms); };
      const reply = globalThis.fetch;
      globalThis.fetch = (url, init) => {
        const replied = reply(url, init);
        return requests < ${request} ? replied : new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
      };
    ` });
    expect(run).toMatchObject({ status: 0, stderr: `${JEV_FALLBACK_NOTE}\n`, state: named ? [{ injected: ['tests'] }] : [] });
    expect(run.log.filter((line) => /limit|jev/.test(line))).toEqual(stages.slice(0, request).flatMap(() => ['limit 8000', 'jev']));
    if (named) expect(run.stdout).toContain('Body of tests.');
    else expect(run.stdout).toBe('');
  });

  it.each(stages)('gives up at the overall deadline when the $stage Jev request ignores its timeout', async ({ request }) => {
    const run = await hook({ skills: { tests: '' }, preload: `
      const timer = setTimeout;
      let expire;
      globalThis.setTimeout = (fn, ms, ...rest) => { if (ms === 20_000) { log('deadline'); expire = fn; } return timer(fn, ms, ...rest); };
      const reply = globalThis.fetch;
      globalThis.fetch = (url, init) => {
        const replied = reply(url, init);
        if (requests < ${request}) return replied;
        timer(() => expire(), 50);
        return new Promise(() => {});
      };
    ` });
    expect(run).toMatchObject({ ...SILENT, stderr: 'loadout: hook: deadline reached; added nothing\n' });
    expect(run.log.filter((line) => /deadline|jev/.test(line))).toEqual(['deadline', ...stages.slice(0, request).map(() => 'jev')]);
  });
});
