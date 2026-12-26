// Fonctionnement hors ligne. Ce fichier ne touche jamais aux trajets (IndexedDB).
// A chaque modification d'un fichier de l'application, augmente ce numero.
const VERSION = 4;

const PREFIXE = 'velo-boulot-v';
const CACHE = PREFIXE + VERSION;
const FICHIERS = [
  './',
  'style.css',
  'app.js',
  'calculs.js',
  'config.js',
  'csv.js',
  'db.js',
  'dropbox.js',
  'manifest.webmanifest',
  'icones/icone-180.png',
  'icones/icone-192.png',
  'icones/icone-512.png',
  'icones/icone-masque-512.png',
];

self.addEventListener('install', (evenement) => {
  evenement.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FICHIERS.map((f) => new Request(f, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (evenement) => {
  evenement.waitUntil((async () => {
    for (const nom of await caches.keys()) {
      if (nom.startsWith(PREFIXE) && nom !== CACHE) await caches.delete(nom);
    }
    await self.clients.claim();
  })());
});

async function repondre(requete) {
  const cache = await caches.open(CACHE);
  const trouve = requete.mode === 'navigate'
    ? await cache.match('./')
    : await cache.match(requete, { ignoreSearch: true });
  return trouve || fetch(requete);
}

// La cle Dropbox est relue en arriere-plan : elle sera prise en compte a l'ouverture suivante.
async function actualiserConfig(requete) {
  try {
    const reponse = await fetch(requete.url, { cache: 'no-cache' });
    if (reponse.ok) await (await caches.open(CACHE)).put(requete.url, reponse);
  } catch { /* hors ligne */ }
}

self.addEventListener('fetch', (evenement) => {
  const requete = evenement.request;
  if (requete.method !== 'GET' || !requete.url.startsWith(self.registration.scope)) return;
  evenement.respondWith(repondre(requete));
  if (requete.url.endsWith('/config.js')) evenement.waitUntil(actualiserConfig(requete));
});
