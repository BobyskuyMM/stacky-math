'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const publish = require('../tools/publish.js');

function published(t) {
  const site = fs.mkdtempSync(path.join(os.tmpdir(), 'stacky-math-'));
  t.after(() => fs.rmSync(site, { recursive: true }));
  publish('abc1234', site);
  const read = (file) => fs.readFileSync(path.join(site, file));
  const files = JSON.parse(/var FILES = (\{[^}]*\});/.exec(read('sw.js').toString())[1]);
  return { site, read, files };
}

test('the service worker knows the version and the right hash of every file', (t) => {
  const { read, files } = published(t);
  assert.match(read('sw.js').toString(), /var VERSION = '[\d.]+ abc1234';/);
  assert.match(read('js/version.js').toString(), /build: 'abc1234'/);
  for (const [file, hash] of Object.entries(files)) {
    assert.equal(crypto.createHash('sha256').update(read(file)).digest('hex'), hash, file);
  }
});

test('everything the page, the styles and the manifest refer to works offline', (t) => {
  const { read, files } = published(t);
  // Links that the reader may open are not files of the app; everything the page loads is.
  const html = read('index.html').toString().replace(/<a href="https:[^>]*>/g, '');
  const links = [...html.matchAll(/(?:href|src)="([^"#]+)"/g)].map((m) => m[1]);
  const fonts = [...read('css/style.css').toString().matchAll(/url\(([^)]+)\)/g)].map((m) => `css/${m[1]}`);
  const icons = JSON.parse(read('manifest.webmanifest')).icons.map((icon) => icon.src);
  assert.ok(links.length > 10 && fonts.length && icons.length);
  for (const file of ['index.html', ...links, ...fonts, ...icons]) assert.ok(files[file], file);
});

test('only the app is published, nothing from the tests and tools', (t) => {
  const { site } = published(t);
  assert.deepEqual(fs.readdirSync(site).sort(),
    ['.nojekyll', 'LICENSE', 'css', 'icons', 'index.html', 'js', 'manifest.webmanifest', 'sw.js']);
});

test('a folder that is not empty is refused', (t) => {
  const { site } = published(t);
  assert.throws(() => publish('abc1234', site), /not empty/);
});

test('the working copy is not stamped', () => {
  assert.match(fs.readFileSync(path.join(__dirname, '../js/version.js'), 'utf8'), /build: ''/);
  assert.match(fs.readFileSync(path.join(__dirname, '../sw.js'), 'utf8'), /var VERSION = '';\nvar FILES = \{\};/);
});
