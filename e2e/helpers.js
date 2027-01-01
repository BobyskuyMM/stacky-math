'use strict';
const { expect } = require('@playwright/test');

// Types an own example on the physical keyboard, e.g. "47+38", and opens it.
async function openOwn(page, example) {
  await page.locator('#open-own').click();
  await page.keyboard.type(example);
  await page.keyboard.press('Enter');
  await expect(page.locator('#grid')).toBeVisible();
}

async function tapDigits(page, pad, text) {
  for (const symbol of text) await page.locator(pad).getByText(symbol, { exact: true }).click();
}

async function openSheet(page) {
  await page.locator('#open-sheet').click();
  await expect(page.locator('#sheet-grid')).toBeFocused();
}

// Opens a backup file through the menu.
async function openFile(page, file) {
  await page.locator('#open-menu').click();
  const choosing = page.waitForEvent('filechooser');
  await page.locator('#menu-open').click();
  await (await choosing).setFiles(file);
}

// What is written, as the squares show it, row by row.
async function written(page, grid) {
  return (await page.locator(`${grid} .square`).allInnerTexts()).map((text) => text.trim()).filter(Boolean).join(' ');
}

async function switchShortcutsOff(page) {
  await page.locator('#open-menu').click();
  await page.locator('#menu-shortcuts').click();
  await expect(page.locator('#menu-shortcuts')).toHaveAttribute('aria-checked', 'false');
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeHidden();
}

module.exports = { openFile, openOwn, openSheet, switchShortcutsOff, tapDigits, written };
