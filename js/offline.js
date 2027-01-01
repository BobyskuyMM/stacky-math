// Registers the service worker (sw.js) and tells the app what it has: a copy for work without the
// internet, a newer version that waits. Never updates on its own.
var StackyOffline = (function () {
  'use strict';

  var CHECK_EVERY = 60 * 60 * 1000;
  var registration = null;

  // onChange({ ready, waiting }) is called on every change. Does nothing in a working copy, where a
  // cache would hide edited files, and on file://, where there are no service workers.
  function start(version, onChange) {
    if (!version.build || !/^https?:$/.test(location.protocol) || !navigator.serviceWorker) return;
    function report() {
      onChange({ ready: Boolean(registration.active), waiting: Boolean(registration.active && registration.waiting) });
    }
    function watch(worker) { if (worker) worker.addEventListener('statechange', report); }

    navigator.serviceWorker.register('sw.js').then(function (result) {
      registration = result;
      registration.addEventListener('updatefound', function () { watch(registration.installing); });
      watch(registration.installing);
      report();
    }).catch(function () { /* works online only */ });

    // An installed app may stay open for weeks.
    var checkedAt = Date.now();
    document.addEventListener('visibilitychange', function () {
      if (document.hidden || !registration || Date.now() - checkedAt < CHECK_EVERY) return;
      checkedAt = Date.now();
      registration.update().catch(function () { /* offline */ });
    });
  }

  // Switches to the version that waits and reloads the page. onBusy: another window is open.
  function update(onBusy) {
    var worker = registration && registration.waiting;
    if (!worker) return;
    var channel = new MessageChannel();
    channel.port1.onmessage = onBusy;
    worker.addEventListener('statechange', function () {
      if (worker.state === 'activated') location.reload();
    });
    worker.postMessage('activate', [channel.port2]);
  }

  return { start: start, update: update };
})();
