// Serves what would be published, so the tests see the same files and the same sw.js as the readers.
'use strict';
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const publish = require('../tools/publish.js');

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json'
};
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stacky-math-e2e-'));
publish('e2e', path.join(root, 'stacky-math'));
process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }));
['SIGINT', 'SIGTERM'].forEach((signal) => process.on(signal, () => process.exit()));

http.createServer((request, response) => {
  const name = decodeURIComponent(new URL(request.url, 'http://localhost').pathname).replace(/\/$/, '/index.html');
  const file = path.join(root, path.normalize(name));
  fs.readFile(file, (error, content) => {
    response.writeHead(error ? 404 : 200, { 'Content-Type': TYPES[path.extname(file)] || 'text/plain' });
    response.end(error ? 'Not found' : content);
  });
}).listen(Number(process.argv[2]), 'localhost');
