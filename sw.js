// Service worker de Co'Pro, version téléphone : garde les fichiers de l'appli sur le téléphone pour
// l'ouvrir sans réseau. Les données (Supabase) et les recherches d'adresses ne passent jamais par ici.
// VERSION et FICHIERS sont remplis par scripts\publier-mobile.ps1 : une nouvelle publication
// installe un nouveau cache, utilisé au lancement suivant.
const VERSION = '1dad8f1face1';
const FICHIERS = ["config.json","css/anim.css","css/appli.css","css/assistant.css","css/ecrans.css","css/marches.css","css/offre.css","css/phoning.css","css/pilotage.css","css/simulateur.css","css/suivi.css","css/telephone.css","css/terrain.css","css/tournee.css","fonts/barlow.css","fonts/barlow-400-latin.woff2","fonts/barlow-400-latin-ext.woff2","fonts/barlow-500-latin.woff2","fonts/barlow-500-latin-ext.woff2","fonts/barlow-600-latin.woff2","fonts/barlow-600-latin-ext.woff2","fonts/barlow-700-latin.woff2","fonts/barlow-700-latin-ext.woff2","fonts/barlow-semi-condensed-500-latin.woff2","fonts/barlow-semi-condensed-500-latin-ext.woff2","fonts/barlow-semi-condensed-600-latin.woff2","fonts/barlow-semi-condensed-600-latin-ext.woff2","fonts/barlow-semi-condensed-700-latin.woff2","fonts/barlow-semi-condensed-700-latin-ext.woff2","icone.svg","icones/apple-touch-icon.png","icones/icone-192.png","icones/icone-256.png","icones/icone-512.png","index.html","js/adresses.js","js/anim.js","js/app.js","js/boamp.js","js/catalogue.js","js/configurateur.js","js/connexion.js","js/dce.js","js/demarrage.js","js/demo.js","js/ecrans-assistant.js","js/ecrans-base.js","js/ecrans-import.js","js/ecrans-marches.js","js/ecrans-phoning.js","js/ecrans-pilotage.js","js/ecrans-simulateur.js","js/ecrans-terrain.js","js/ecrans-tournee.js","js/extrait.js","js/ia.js","js/ia-outils.js","js/lecteur.js","js/maj.js","js/marches-demo.js","js/marches-doc.js","js/natif.js","js/offre.js","js/ole.js","js/onglets.js","js/outils.js","js/pwa.js","js/qr.js","js/questionnaire.js","js/stockage.js","js/store.js","js/suivi.js","js/supabase.js","js/tableaux.js","js/tarifs.js","js/trajets.js","js/vue.js","js/xlsx.js","manifest.webmanifest"];
const CACHE = 'copro-' + VERSION;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(l => Promise.all(l.filter(k => k.startsWith('copro-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin) return;
  // Ouverture de l'appli (avec ou sans #j=… du QR code) : toujours la page gardée.
  if (r.mode === 'navigate') { e.respondWith(caches.open(CACHE).then(c => c.match('index.html')).then(x => x || fetch(r))); return; }
  e.respondWith(caches.open(CACHE).then(c => c.match(r, { ignoreSearch: true })).then(x => x || fetch(r)));
});
