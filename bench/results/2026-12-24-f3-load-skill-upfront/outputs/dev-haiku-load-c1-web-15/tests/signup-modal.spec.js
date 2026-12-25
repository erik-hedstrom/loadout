const { test, expect } = require('@playwright/test');
const path = require('path');
const { pathToFileURL } = require('url');

const pageUrl = pathToFileURL(path.resolve(__dirname, '..', 'index.html')).href;

async function openModal(page) {
  await page.goto(pageUrl);
  await page.locator('#open-signup').click();
  await expect(page.locator('#signup-backdrop')).toHaveClass(/is-open/);
}

async function expectClosed(page) {
  await expect(page.locator('#signup-backdrop')).not.toHaveClass(/is-open/);
  await expect(page.locator('body')).not.toHaveClass(/modal-open/);
  await expect(page.locator('#open-signup')).toBeFocused();
}

test.describe('signup modal dismissal', () => {
  test('close control closes the modal with a pointer click', async ({ page }) => {
    await openModal(page);
    await page.locator('#signup-close').click();
    await expectClosed(page);
  });

  test('clicking the backdrop outside the dialog closes the modal', async ({ page }) => {
    await openModal(page);
    const box = await page.locator('#signup-modal').boundingBox();
    // Click well outside the dialog, on the backdrop.
    await page.mouse.click(Math.max(2, box.x / 2), Math.max(2, box.y / 2));
    await expectClosed(page);
  });

  test('clicking inside the dialog does not close the modal', async ({ page }) => {
    await openModal(page);
    await page.locator('#signup-title').click();
    await expect(page.locator('#signup-backdrop')).toHaveClass(/is-open/);
  });

  test('Escape closes the modal even after focus has left the dialog', async ({ page }) => {
    await openModal(page);
    // Clicking non-focusable dialog content moves focus to <body>.
    await page.locator('#signup-title').click();
    await page.keyboard.press('Escape');
    await expectClosed(page);
  });

  test('close control is keyboard operable', async ({ page }) => {
    await openModal(page);
    const closeControl = page.locator('#signup-close');
    await closeControl.focus();
    await expect(closeControl).toBeFocused();
    await page.keyboard.press('Enter');
    await expectClosed(page);
  });
});
