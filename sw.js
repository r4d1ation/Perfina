// Gør appen brugbar offline. Ret VERSION, når filerne ændres, så telefonen henter de nye.
// Ret samtidig alle ?v= i index.html til det samme nummer.
const VERSION = 'perfina-v11b';
const FILER = [
  './',
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'js/db.js',
  'js/regnskab.js',
  'js/danske-papirer.js',
  'js/kurser.js',
  'js/grafer.js',
  'js/noter.js',
  'js/lommeregner.js',
  'js/laas.js',
  'js/app.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/icon-180.png',
  'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js',
];
const KURS_VAERTER = ['api.coingecko.com', 'api.twelvedata.com', 'api.frankfurter.app', 'api.frankfurter.dev', 'api.marketstack.com'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILER.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((navne) => Promise.all(navne.filter((n) => n !== VERSION).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Kurser skal altid være friske og gemmes ikke.
  if (e.request.method !== 'GET' || KURS_VAERTER.includes(url.hostname)) return;
  // Netværk først, så nye versioner slår igennem; gemt kopi, når der ikke er net.
  // no-cache: spørg altid serveren, om filen er ændret, så gamle og nye filer ikke blandes.
  const egen = url.origin === self.location.origin;
  e.respondWith(
    (egen ? fetch(e.request.url, { cache: 'no-cache' }) : fetch(e.request))
      .then((svar) => {
        if (svar.ok) {
          const kopi = svar.clone();
          caches.open(VERSION).then((c) => c.put(e.request, kopi));
        }
        return svar;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })),
  );
});
