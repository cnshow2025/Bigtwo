// 離線快取：安裝後沒有網路也能開，和電腦打
// 版本號由 scripts/deploy.sh 在上線時換掉；換了版本，手機下次打開就會更新
const CACHE = 'bigtwo-__VERSION__';
const FILES = ['./', 'index.html', 'style.css', 'look3d.css', 'config.js', 'rules.js', 'redten.js', 'sevens.js', 'nines.js', 'hearts.js', 'master.js', 'twentyone.js', 'bluff.js', 'contract.js', 'eights.js', 'engine.js', 'peerjs.min.js', 'net.js', 'qrcode.js', 'sfx.js', 'fx.js', 'game.js', 'manifest.json', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // 同一個網域還有其他 App 的快取，只清自己的舊版本
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('bigtwo-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
