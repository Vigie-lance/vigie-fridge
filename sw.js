/* Vigie-fridge — sw.js — © 2026 Jérémy Bizeul / Vigie-lance
   Service worker minimal : l'application s'ouvre même sans réseau (dernière version vue en mémoire).
   Réseau d'abord pour les fichiers de l'appli (les mises à jour déposées sur GitHub arrivent tout de suite) ;
   les appels à l'API ne sont jamais mis en mémoire. */
const MEMOIRE = 'vigie-fridge-v1';
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (noms) { return Promise.all(noms.filter(function (n) { return n !== MEMOIRE; }).map(function (n) { return caches.delete(n); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin) return; // API et CDN : réseau direct
  e.respondWith(fetch(r).then(function (rep) {
    if (rep && rep.ok) { const copie = rep.clone(); caches.open(MEMOIRE).then(function (c) { c.put(r, copie); }); }
    return rep;
  }).catch(function () { return caches.match(r).then(function (m) { return m || caches.match('./index.html'); }); }));
});
