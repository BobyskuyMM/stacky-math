'use strict';
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test, expect } = require('@playwright/test');
const { openFile, openOwn, openSheet, switchShortcutsOff, tapDigits, written } = require('./helpers');

const status = (page) => page.locator('#message .status');
const sheetStatus = (page) => page.locator('#sheet-head .status');

// An error in any script fails the test, also when the page looks right.
let errors;
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./');
});
test.afterEach(() => { expect(errors).toEqual([]); });

test.describe('solving', () => {
  // keys: everything the pupil writes, in the order of writing, with the carry and borrow marks.
  const EXAMPLES = [
    { own: '47+38', keys: '518', solved: '47 + 38 = 85' },
    { own: '502-137', keys: '51613', solved: '502 − 137 = 365' },
    { own: '24*13', keys: '2742213', solved: '24 · 13 = 312' },
    { own: '738:6', keys: '1613212183180', solved: '738 : 6 = 123' },
    { own: '4,7+3,85', keys: '5518', solved: '4,7 + 3,85 = 8,55' },
    { own: '5-3,27', keys: '31711', solved: '5 − 3,27 = 1,73' },
    { own: '2,4*1,3', keys: '2742213,', solved: '2,4 · 1,3 = 3,12' },
    { own: '1,61:0,7', keys: '2,14213210', solved: '1,61 : 0,7 = 2,3' }
  ];
  for (const example of EXAMPLES) {
    test(example.own, async ({ page }) => {
      await openOwn(page, example.own);
      await page.keyboard.type(example.keys);
      await page.keyboard.press('Enter');
      await expect(status(page)).toContainText(example.solved);
      await page.keyboard.press('Enter');
      await expect(status(page)).toBeEmpty();
      await expect(page.locator('#paper-equation')).not.toContainText(example.solved);
    });
  }
});

test('an example can be solved with the pad only', async ({ page }) => {
  await page.locator('#open-own').click();
  await tapDigits(page, '#pad', '47');
  await page.locator('#own-op [data-op="+"]').click();
  await tapDigits(page, '#pad', '38');
  await page.locator('#own-show').click();
  await tapDigits(page, '#pad', '518');
  await page.locator('#check').click();
  await expect(status(page)).toContainText('47 + 38 = 85');
});

test('the check marks a mistake, and the right digit repairs it', async ({ page }) => {
  await openOwn(page, '47+38');
  await page.keyboard.type('519');
  await expect(page.locator('#grid .wrong')).toHaveCount(0); // nothing is said before the check
  await page.keyboard.press('Enter');
  await expect(page.locator('#grid .wrong')).toHaveCount(1);
  await expect(page.locator('#grid .wrong')).toContainText('9');
  await expect(status(page)).not.toBeEmpty();
  await page.keyboard.type('8');
  await page.keyboard.press('Enter');
  await expect(status(page)).toContainText('47 + 38 = 85');
});

test('the own example refuses what cannot be solved here', async ({ page }) => {
  await page.locator('#open-own').click();
  await page.keyboard.type('5-8');
  await page.keyboard.press('Enter');
  await expect(page.locator('#own .status')).not.toBeEmpty();
  await expect(page.locator('#own')).toBeVisible();
});

test('a blank sheet: writing, the check, pages', async ({ page }) => {
  await openSheet(page);
  await page.keyboard.type('12+5=18');
  await page.locator('#sheet-check').click();
  await expect(page.locator('#sheet-grid .wrong')).not.toHaveCount(0);
  await page.keyboard.press('Backspace');
  await page.keyboard.type('7');
  await expect(page.locator('#sheet-grid .wrong')).toHaveCount(0);
  await page.locator('#sheet-check').click();
  await expect(sheetStatus(page)).toContainText('усе правильно');

  await page.locator('#tab-add').click();
  await expect(page.locator('#tab-list button')).toHaveCount(2);
  expect(await written(page, '#sheet-grid')).toBe('');
  await page.keyboard.type('99');
  await page.locator('#tab-list button').first().click();
  expect(await written(page, '#sheet-grid')).toBe('1 2 + 5 = 1 7');
  await page.keyboard.press('PageDown');
  expect(await written(page, '#sheet-grid')).toBe('9 9');

  await page.locator('#tab-close').click();
  await page.waitForTimeout(450); // "yes" ignores the first 400 ms, see ask() in app.js
  await page.locator('#confirm-yes').click();
  await expect(page.locator('#tab-list button')).toHaveCount(1);
  expect(await written(page, '#sheet-grid')).toBe('1 2 + 5 = 1 7');
});

test('a column on a sheet is written from right to left under the line', async ({ page }) => {
  await openSheet(page);
  await page.keyboard.type('345');
  await page.keyboard.press('Enter');
  await page.keyboard.type('+278_326');
  await page.keyboard.press('p');
  await expect(sheetStatus(page)).toContainText('усе правильно');
});

test('a reload brings back the example, the sheet and the open view', async ({ page }) => {
  await openOwn(page, '47+38');
  await page.keyboard.type('51');
  const example = await written(page, '#grid');
  await page.reload();
  await expect(page.locator('#paper-equation')).toContainText('47 + 38');
  expect(await written(page, '#grid')).toBe(example);
  await page.keyboard.type('8'); // the cursor is where it was
  await page.keyboard.press('Enter');
  await expect(status(page)).toContainText('47 + 38 = 85');

  await openSheet(page);
  await page.keyboard.type('2+3');
  await page.reload();
  await expect(page.locator('#sheet-grid')).toBeFocused();
  expect(await written(page, '#sheet-grid')).toBe('2 + 3');
});

test('a backup file brings the work to another device', async ({ page, browser, baseURL }, testInfo) => {
  await openOwn(page, '47+38');
  await page.keyboard.type('51');
  const example = await written(page, '#grid');
  await openSheet(page);
  await page.keyboard.type('2+3=5');
  await page.locator('#open-menu').click();
  const downloading = page.waitForEvent('download');
  await page.locator('#menu-save').click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^stacky-math-\d{4}-\d\d-\d\d\.json$/);
  const file = testInfo.outputPath('backup.json');
  await download.saveAs(file);

  const context = await browser.newContext({ baseURL, serviceWorkers: 'block' });
  const other = await context.newPage();
  await other.goto('./');
  await openFile(other, file);
  await expect(other.locator('#notice-text')).toHaveText('Готово');
  await other.locator('#notice-close').click();
  await expect(other.locator('#paper-equation')).toContainText('47 + 38');
  expect(await written(other, '#grid')).toBe(example);
  await openSheet(other);
  expect(await written(other, '#sheet-grid')).toBe('2 + 3 = 5');

  // With other work here nothing is replaced without a question.
  await other.keyboard.type('+1');
  await openFile(other, file);
  await other.getByRole('button', { name: 'Додати аркуші' }).waitFor();
  await other.waitForTimeout(450); // like "yes" above
  await other.getByRole('button', { name: 'Додати аркуші' }).click();
  await other.locator('#notice-close').click();
  await expect(other.locator('#tab-list button')).toHaveCount(2);
  await context.close();
});

test('the program also opens from the disk', async ({ page }) => {
  await page.goto(pathToFileURL(path.join(__dirname, '../index.html')).href);
  await openOwn(page, '47+38');
  await page.keyboard.type('518');
  await page.keyboard.press('Enter');
  await expect(status(page)).toContainText('47 + 38 = 85');
});

test.describe('without a network', () => {
  test.use({ serviceWorkers: 'allow' });

  test('a reload works after the first visit', async ({ page, context }) => {
    await expect(page.locator('#version')).toContainText('Працює без інтернету');
    await openOwn(page, '47+38');
    await page.keyboard.type('51');
    await context.setOffline(true);
    expect(await page.evaluate(() => fetch('not-cached').then(() => 'online', () => 'offline'))).toBe('offline');
    await page.reload();
    await page.keyboard.type('8');
    await page.keyboard.press('Enter');
    await expect(status(page)).toContainText('47 + 38 = 85');
  });
});

test.describe('tablet', () => {
  test.use({ hasTouch: true });

  for (const [width, height] of [[768, 1024], [1024, 768], [820, 1180], [1180, 820]]) {
    test(`${width}x${height} fits without scrolling, with large buttons`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      for (const [open, pad] of [['#open-paper', '#pad'], ['#open-own', '#pad'], ['#open-sheet', '#sheet-pad']]) {
        await page.locator(open).tap();
        await expect(page.locator(pad)).toBeInViewport({ ratio: 1 });
        const size = await page.evaluate((selector) => {
          const root = document.documentElement;
          const sides = [...document.querySelectorAll(`${selector} button`)].map((button) => button.getBoundingClientRect())
            .flatMap((box) => [box.width, box.height]);
          return { overX: root.scrollWidth - innerWidth, overY: root.scrollHeight - innerHeight, smallest: Math.min(...sides) };
        }, pad);
        expect(size.overX, open).toBeLessThanOrEqual(0);
        expect(size.overY, open).toBeLessThanOrEqual(0);
        expect(size.smallest, open).toBeGreaterThanOrEqual(56);
        if (open === '#open-own') await page.locator('#own-back').tap();
      }
    });
  }

  test('turning the tablet keeps what is written', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await openOwn(page, '47+38');
    await tapDigits(page, '#pad', '51');
    const example = await written(page, '#grid');
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(page.locator('#pad')).toBeInViewport({ ratio: 1 });
    expect(await written(page, '#grid')).toBe(example);
  });
});

// With the letter shortcuts off a digit is written only while the focus is in the work.
test.describe('typing after a button, shortcuts off', () => {
  test.beforeEach(async ({ page }) => { await switchShortcutsOff(page); });

  test('undo on a sheet, tapped while the focus is on another button', async ({ page }) => {
    await openSheet(page);
    await page.keyboard.type('12');
    await page.locator('#open-sheet').focus();
    await page.locator('#sheet-undo').click();
    await expect(page.locator('#sheet-grid')).toBeFocused();
    await page.keyboard.type('7');
    expect(await written(page, '#sheet-grid')).toBe('1 7');
  });

  test('undo tapped once more when nothing is left', async ({ page }) => {
    await openSheet(page);
    await page.keyboard.type('1');
    await page.locator('#sheet-undo').click();
    await expect(page.locator('#sheet-undo')).toBeDisabled();
    const box = await page.locator('#sheet-undo').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.keyboard.type('7');
    expect(await written(page, '#sheet-grid')).toBe('7');
  });

  test('undo pressed with the keyboard keeps the focus while there is something to undo', async ({ page }) => {
    await openSheet(page);
    await page.keyboard.type('12');
    await page.locator('#sheet-undo').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#sheet-undo')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#sheet-grid')).toBeFocused();
    expect(await written(page, '#sheet-grid')).toBe('');
  });

  test('a number of the own example', async ({ page }) => {
    await page.locator('#open-own').click();
    await page.keyboard.type('12+34');
    await page.locator('#own-op [data-op="+"]').focus();
    await page.locator('#own-a').click();
    await expect(page.locator('#own')).toBeFocused();
    await page.keyboard.type('5');
    await expect(page.locator('#own-a')).toHaveText('125');
  });

  test('the section that is already open, and a disabled key of the pad', async ({ page }) => {
    await openOwn(page, '47+38');
    await page.locator('#open-paper').click();
    await expect(page.locator('#grid')).toBeFocused();
    await expect(page.locator('#comma')).toBeDisabled();
    const box = await page.locator('#comma').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('#grid')).toBeFocused();
  });
});
