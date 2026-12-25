// Dismissal checks for the signup modal.
// Usage: node test/dismiss.mjs <path-to-index.html>
// Requires: npm i playwright && npx playwright install chromium firefox webkit
import { chromium, firefox, webkit, devices } from 'playwright';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const file = process.argv[2];
if (!file) {
  console.error('usage: node test/dismiss.mjs <path-to-index.html>');
  process.exit(2);
}
const url = pathToFileURL(path.resolve(file)).href;

// tap: true uses touch input (iPhone emulation). Keyboard Escape is only
// checked on desktop, since iPhone has no hardware keyboard.
const targets = [
  { name: 'chromium', type: chromium, opts: {}, tap: false },
  { name: 'firefox', type: firefox, opts: {}, tap: false },
  { name: 'webkit desktop (Safari engine)', type: webkit, opts: {}, tap: false },
  { name: 'webkit iPhone emulation (iOS Safari engine)', type: webkit, opts: devices['iPhone 13'], tap: true },
];

let failures = 0;
const rows = [];

async function run(label, fn) {
  try {
    await fn();
    rows.push([label, 'PASS']);
  } catch (err) {
    failures++;
    rows.push([label, 'FAIL: ' + String(err.message).split('\n')[0]]);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

for (const t of targets) {
  const browser = await t.type.launch();
  try {
    const context = await browser.newContext(t.opts);
    const page = await context.newPage();
    const prefix = `[${t.name}]`;

    const fresh = async () => {
      await page.goto(url);
    };
    const act = async (selector, options) => {
      if (t.tap) await page.tap(selector, options);
      else await page.click(selector, options);
    };
    const isHidden = () => page.$eval('#signup-backdrop', (el) => el.hidden);
    const open = async () => {
      await act('[data-open-signup]');
      assert(!(await isHidden()), 'modal did not open');
    };

    await run(`${prefix} close control dismisses`, async () => {
      await fresh();
      await open();
      await act('.modal-close');
      assert(await isHidden(), 'close control did not dismiss modal');
    });

    await run(`${prefix} backdrop dismisses`, async () => {
      await fresh();
      await open();
      await act('#signup-backdrop', { position: { x: 5, y: 5 } });
      assert(await isHidden(), 'backdrop click did not dismiss modal');
    });

    await run(`${prefix} click inside dialog does not dismiss`, async () => {
      await fresh();
      await open();
      await act('#signup-title');
      assert(!(await isHidden()), 'click inside dialog dismissed modal');
    });

    await run(`${prefix} scroll lock applied and restored`, async () => {
      await fresh();
      await open();
      const locked = await page.evaluate(() => document.body.style.overflow);
      assert(locked === 'hidden', `body overflow while open was "${locked}"`);
      await act('.modal-close');
      const restored = await page.evaluate(() => document.body.style.overflow);
      assert(restored === '', `body overflow after close was "${restored}"`);
    });

    await run(`${prefix} focus moves into dialog and returns to opener`, async () => {
      await fresh();
      await open();
      const inDialog = await page.evaluate(() =>
        document.querySelector('#signup-backdrop .modal').contains(document.activeElement));
      assert(inDialog, 'focus did not move into dialog on open');
      await act('.modal-close');
      const onOpener = await page.evaluate(() =>
        document.activeElement && document.activeElement.hasAttribute('data-open-signup'));
      assert(onOpener, 'focus did not return to opener after close');
    });

    if (!t.tap) {
      await run(`${prefix} Escape dismisses`, async () => {
        await fresh();
        await open();
        await page.keyboard.press('Escape');
        assert(await isHidden(), 'Escape did not dismiss modal');
      });
    }
  } finally {
    await browser.close();
  }
}

console.log('');
for (const [label, status] of rows) {
  console.log(`${status.startsWith('PASS') ? 'ok  ' : 'FAIL'}  ${label}${status.startsWith('PASS') ? '' : '  ' + status}`);
}
console.log(`\n${rows.length - failures}/${rows.length} passed`);
process.exit(failures ? 1 : 0);
