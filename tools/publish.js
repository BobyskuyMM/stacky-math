// Makes the published site: copies what the app needs into an empty folder, writes the commit into
// js/version.js and the version with the hash of every file into sw.js. Run by the workflow; to try
// the offline mode locally: node tools/publish.js test /tmp/site/stacky-math
'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const APP = ['index.html', 'manifest.webmanifest', 'css', 'js', 'icons']; // kept for offline work
const OTHER = ['sw.js', 'LICENSE', '.nojekyll'];

function replaceOnce(file, from, to) {
  const text = fs.readFileSync(file, 'utf8');
  if (text.split(from).length !== 2) throw new Error(`${file}: expected "${from}" once`);
  fs.writeFileSync(file, text.replace(from, () => to));
}

function filesIn(site, name) {
  if (!fs.statSync(path.join(site, name)).isDirectory()) return [name];
  return fs.readdirSync(path.join(site, name)).sort().flatMap((child) => filesIn(site, `${name}/${child}`));
}

function publish(build, site) {
  if (!/^[\w.-]+$/.test(build)) throw new Error('usage: node tools/publish.js <build> <empty folder>');
  fs.mkdirSync(site, { recursive: true });
  if (fs.readdirSync(site).length) throw new Error(`${site} is not empty`);
  const visible = (source) => path.basename(source) === '.nojekyll' || !path.basename(source).startsWith('.');
  for (const name of [...APP, ...OTHER]) {
    fs.cpSync(path.join(ROOT, name), path.join(site, name), { recursive: true, filter: visible });
  }

  const versionFile = path.join(site, 'js/version.js');
  replaceOnce(versionFile, "build: ''", `build: '${build}'`);
  const number = /number: '([\w.-]+)'/.exec(fs.readFileSync(versionFile, 'utf8'))[1];
  const hashes = {};
  for (const file of APP.flatMap((name) => filesIn(site, name))) {
    if (file.endsWith('.txt')) continue; // font licences
    hashes[file] = crypto.createHash('sha256').update(fs.readFileSync(path.join(site, file))).digest('hex');
  }
  replaceOnce(path.join(site, 'sw.js'), "var VERSION = '';", `var VERSION = '${number} ${build}';`);
  replaceOnce(path.join(site, 'sw.js'), 'var FILES = {};', `var FILES = ${JSON.stringify(hashes, null, 2)};`);
}

module.exports = publish;
if (require.main === module) publish(process.argv[2] || '', process.argv[3] || '');
