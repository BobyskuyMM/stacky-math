// Service worker of the published app: serves all files from a cache, so the app works offline.
// Working copies never register it (js/offline.js). tools/publish.js fills in the two lines below.
//
// A version is one cache with all its files, and a page gets everything from one cache. The next
// version is downloaded beside it and waits until all windows are closed, or until the only open
// window asks for it. A file that is not exactly the published one (a deploy in progress, the sign-in
// page of a Wi-Fi network) stops the installation; the browser tries again later.
'use strict';

var VERSION = '';
var FILES = {}; // path -> SHA-256 in hex

var SCOPE = self.registration.scope;
var PREFIX = 'stacky-math ' + SCOPE + ' '; // other apps may share the origin and its caches
var CACHE = PREFIX + VERSION;

function download(path) {
  // The query keeps the servers in between from answering with a copy of an older version.
  return fetch(path + '?v=' + encodeURIComponent(VERSION), { cache: 'reload' }).then(function (response) {
    if (!response.ok) throw new Error(path + ': ' + response.status);
    return response.arrayBuffer().then(function (body) {
      return crypto.subtle.digest('SHA-256', body).then(function (digest) {
        var hash = Array.from(new Uint8Array(digest), function (byte) {
          return byte.toString(16).padStart(2, '0');
        }).join('');
        if (hash !== FILES[path]) throw new Error(path + ': not the published file');
        return new Response(body, { headers: { 'Content-Type': response.headers.get('Content-Type') || '' } });
      });
    });
  });
}

self.addEventListener('install', function (event) {
  var paths = Object.keys(FILES);
  event.waitUntil(Promise.all(paths.map(download)).then(function (responses) {
    return caches.open(CACHE).then(function (cache) {
      return Promise.all(responses.map(function (response, i) { return cache.put(paths[i], response); }));
    });
  }));
});

self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (names) {
    return Promise.all(names.map(function (name) {
      return name.startsWith(PREFIX) && name !== CACHE ? caches.delete(name) : null;
    }));
  }));
});

self.addEventListener('fetch', function (event) {
  var url = event.request.url;
  if (event.request.method !== 'GET' || !url.startsWith(SCOPE)) return;
  var path = url.slice(SCOPE.length).replace(/[?#].*$/, '') || 'index.html';
  if (!Object.prototype.hasOwnProperty.call(FILES, path)) return;
  event.respondWith(caches.open(CACHE).then(function (cache) {
    return cache.match(path);
  }).then(function (response) {
    return response || fetch(event.request);
  }));
});

// The button "Оновити програму". With a second window open the update waits: that window could be
// loading right now and would get files of both versions.
self.addEventListener('message', function (event) {
  if (event.data !== 'activate') return;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (windows) {
    var own = windows.filter(function (client) { return client.url.startsWith(SCOPE); });
    if (own.length > 1) event.ports[0].postMessage('busy');
    else return self.skipWaiting();
  }));
});
