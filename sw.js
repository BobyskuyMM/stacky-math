// Service worker of the published app: serves all files from a cache, so the app works offline.
// Working copies never register it (js/offline.js). tools/publish.js fills in the two lines below.
//
// A version is one cache with all its files, and a page gets everything from one cache. The next
// version is downloaded beside it and waits until all windows are closed, or until the only open
// window asks for it. A file that is not exactly the published one (a deploy in progress, the sign-in
// page of a Wi-Fi network) stops the installation; the browser tries again later.
'use strict';

var VERSION = '1.2.2 1424ede';
var FILES = {
  "index.html": "5bec9810fd04d57edda3f09f490bb5a32926ae1172426d80ffaa371a8767d014",
  "manifest.webmanifest": "bcf6ab8c27c63946ea774c27c2a4767599e1ca5cb25fbc55c8240733c134050d",
  "css/fonts/golos-text-cyrillic.woff2": "2f175b8fc40ed4e826742879f92ec903256fc2612d8d95c7c287232fd7138e4b",
  "css/fonts/golos-text-latin.woff2": "f8d71091110f0113ba8bd16bee2ac68b51dd6491c5b9404e9fbb82b20ae632f1",
  "css/fonts/literata-cyrillic.woff2": "6b3ef3a93a17335f55832b7fa6770151812786cf127763e3bdbb49f2665b7a7c",
  "css/fonts/literata-latin.woff2": "d59af5b2500600477f87ae094d7f339a2897c26328bde324060d500865198d24",
  "css/style.css": "c0a1c00488a09ce4dd5d92141589575cefeafb0ff9c53b3624fa2d391fbb1d2e",
  "js/app.js": "216af3af2fb9f6fd87ce18ebbff630b02a5a8853be0479dfa9c2339651c10880",
  "js/backup.js": "605f2e8ce2e79e2940b7490799ed67672461ba0b8f2ebfc66eeefaee9a4e8607",
  "js/checker.js": "aabc1aa24562624bd92759a81e149a91996ecdf2bc475e50cf4b937b7ea17c43",
  "js/keys.js": "6b624397118826e7ca24f2952716917280edcd1a343e0d224de348f12be846d9",
  "js/logic.js": "eb4db58af1f5b0cdfc95907368d68987dd22888fad86d63684f95dd1d6dcff7b",
  "js/offline.js": "32f905a9771692348a5389ab2d535cf7af60d2aacb4a51e98506d70abbb7ae63",
  "js/paper.js": "086f0a2f6381c662be5aa9fff586640637fd9acab3a2539d316c4e529bc48fba",
  "js/print.js": "ae1478c2d4dfa8c34809c87a1ea778c14afe0361ecb7590a295d521db50c2448",
  "js/sheet.js": "e71107e674d80b255170782e3e51bc935b0db7004bfbe6ef85853c94e53051bc",
  "js/strings.js": "ac4c290885e56696f7bd52f41aed3118eba30cdf8d7f8fae45e80f0b83cda68e",
  "js/version.js": "03a020224bd18f2f8d1e6a1e7d92c99b35b783f440d7ff2a5787b995f36a311d",
  "icons/apple-touch-icon.png": "a194f5ff2db9cc996aa6f826b20f7870d6aba52ede2cb39390ba670e10bf2c13",
  "icons/icon-192.png": "2ead41fb189af438ecd0a2bcbeacbe1431d79d81a12201459b9ab1063695a301",
  "icons/icon-512.png": "cd9c00a61041058037a7bafc8b4ab48922b57e3a02d830b443e03080c18987da",
  "icons/icon-maskable-512.png": "dcf61ee672c1d35b57a64e4e5187ebcb4188c9ad57b728a482b8e7bed3af3348",
  "icons/icon.svg": "2782930e80355d9d6979edf64fda04946aeec7c9c30241c1bd85bb516c2b2eb2"
}; // path -> SHA-256 in hex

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
