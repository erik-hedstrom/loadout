// Dismissal checks for the signup modal, run in Playwright's WebKit engine (the engine behind Safari).
//
// Usage (from the project root, with a static server already running):
//   npm install playwright && npx playwright install webkit
//   node repro/dismiss-check.mjs http://localhost:8080
//
// Exit code is 1 if any check fails. Runs /before.html (original) and /index.html (fixed).

import { webkit, devices } from 'playwright';

const base = process.argv[2] ?? 'http://localhost:8080';
const pages = [
  { label: 'before', path: '/before.html' },
  { label: 'after', path: '/index.html' },
];
const profiles = [
  { label: 'desktop-safari', options: devices['Desktop Safari'] },
  { label: 'iphone-safari', options: devices['iPhone 14'] },
];

async function runOne(pageInfo, profile) {
  const browser = await webkit.launch();
  const context = await browser.newContext({ ...profile.options });
  const page = await context.newPage();
  const touch = Boolean(profile.options.hasTouch);
  const results = [];

  const modal = page.locator('#signup-modal');
  const openBtn = page.locator('#open-signup');
  const closeBtn = page.locator('.modal__close');

  async function activate(locator) {
    if (touch) await locator.tap();
    else await locator.click();
  }

  async function tapBackdrop() {
    // Top-left corner: outside the centred panel, inside the backdrop.
    if (touch) await page.touchscreen.tap(5, 5);
    else await page.mouse.click(5, 5);
  }

  async function openModal() {
    await activate(openBtn);
    await modal.waitFor({ state: 'visible', timeout: 3000 });
  }

  async function record(name, fn) {
    try {
      await fn();
      results.push({ name, pass: true });
    } catch (err) {
      results.push({ name, pass: false, detail: String(err.message).split('\n')[0] });
    }
  }

  await page.goto(base + pageInfo.path);

  await record('close control dismisses', async () => {
    await openModal();
    await activate(closeBtn);
    await modal.waitFor({ state: 'hidden', timeout: 2000 });
  });

  await record('Escape dismisses', async () => {
    await openModal();
    await page.keyboard.press('Escape');
    await modal.waitFor({ state: 'hidden', timeout: 2000 });
  });

  await record('backdrop tap dismisses', async () => {
    await openModal();
    await tapBackdrop();
    await modal.waitFor({ state: 'hidden', timeout: 2000 });
  });

  await record('focus moves into dialog on open', async () => {
    await openModal();
    const insideDialog = await page.evaluate(() =>
      Boolean(document.activeElement?.closest('.modal__panel'))
    );
    if (!insideDialog) throw new Error('focus did not move into the dialog');
    await page.keyboard.press('Escape');
  });

  await record('focus returns to opener on close', async () => {
    await openModal();
    await page.keyboard.press('Escape');
    await modal.waitFor({ state: 'hidden', timeout: 2000 });
    const onOpener = await page.evaluate(() => document.activeElement?.id === 'open-signup');
    if (!onOpener) throw new Error('focus not restored to #open-signup');
  });

  await record('body scroll restored after close', async () => {
    await openModal();
    const locked = await page.evaluate(() => document.body.style.overflow);
    if (locked !== 'hidden') throw new Error(`scroll not locked while open (overflow="${locked}")`);
    await page.keyboard.press('Escape');
    await modal.waitFor({ state: 'hidden', timeout: 2000 });
    const restored = await page.evaluate(() => document.body.style.overflow);
    if (restored !== '') throw new Error(`overflow not restored (overflow="${restored}")`);
  });

  await browser.close();
  return results;
}

let failures = 0;
for (const pageInfo of pages) {
  for (const profile of profiles) {
    const results = await runOne(pageInfo, profile);
    for (const r of results) {
      if (!r.pass) failures++;
      const status = r.pass ? 'PASS' : 'FAIL';
      const detail = r.detail ? `  (${r.detail})` : '';
      console.log(`${status}  [${pageInfo.label} / ${profile.label}] ${r.name}${detail}`);
    }
  }
}

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
