// Resero Site - offline support. The app shell and libraries are cached; data is cached by Firestore itself.
const VERSION = 'resero-defects-4.0.5';
const SHELL = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'img/resero-navy.png', 'img/resero-white.png',
  'next.html', 'next.webmanifest', 'js/which.js', 'next/next.css', 'next/archivo.woff2', 'next/boot.js', 'next/defects.js', 'next/find.js', 'next/item.js', 'next/jobs.js', 'next/mapkit.js', 'next/money.js', 'next/moves.js', 'next/pages.js', 'next/place.js', 'next/plans.js', 'next/raise.js', 'next/round.js', 'next/shell.js', 'next/theme.js', 'next/today.js', 'next/ui.js', 'next/words.js',
  'js/app.js', 'js/admin.js', 'js/faces.js', 'js/autofit.js', 'js/ticksheet.js', 'js/sheetsync.js', 'js/helperauth.js', 'js/placer.js', 'js/search.js', 'js/setup.js', 'js/tryit.js', 'js/fm.js', 'js/docai.js', 'js/submit.js', 'js/deed.js', 'js/actions.js', 'js/contract.js', 'js/sitefind.js', 'js/contract2.js', 'js/procore.js', 'js/pcmirror.js', 'js/workdays.js', 'js/docview.js', 'js/guide.js', 'js/skills.js', 'js/clausefind.js', 'js/pack.js', 'js/dnd.js', 'js/help.js', 'js/nav.js', 'js/install.js', 'js/typicals.js', 'js/ai.js', 'js/config.js', 'js/exports.js', 'js/photos.js', 'js/planview.js', 'js/state.js', 'js/store.js', 'js/util.js', 'js/digest.js', 'js/restore.js', 'js/filetext.js', 'js/sitemap.js', 'js/fmguide.js', 'js/cschedule.js', 'js/coreg.js', 'js/contacts.js', 'js/timer.js', 'js/mailout.js', 'js/mdbrief.js', 'js/pcg.js', 'js/regsync.js', 'js/payclock.js', 'js/contract3.js', 'js/decide.js', 'js/markup.js', 'js/mkcore.js', 'js/mkdraw.js', 'js/mkdwg.js', 'lib/qrcode.js', 'lib/leaflet/leaflet.js', 'lib/leaflet/leaflet.css',
  'lib/firebase/firebase-app.js', 'lib/firebase/firebase-auth.js', 'lib/firebase/firebase-firestore.js', 'lib/firebase/firebase-storage.js',
  'lib/pdf-lib.min.js', 'lib/jszip.min.js', 'lib/xlsx.bundle.js', 'lib/xlsx-read.js', 'lib/pdfjs/pdf.min.mjs', 'lib/pdfjs/pdf.worker.min.mjs'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => null)))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.open('resero-defects-img2').then(c => c.keys().then(K => Promise.all(K.filter(q => { const u = new URL(q.url); return /firebasestorage/.test(u.hostname) && (u.searchParams.get('alt') !== 'media' || /\/o\/pcg%2F/i.test(u.pathname)); }).map(q => c.delete(q))))).catch(() => {})); });   // clears saved folder listings and PCG files
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('resero-defects') && x !== VERSION && x !== 'resero-defects-img2').map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return; const u = new URL(r.url);
  // plan images and photos from Firebase Storage: cache first, so plans work with no signal once viewed
  // only file contents are kept (alt=media), and never the PCG report files, which change under the same name; folder listings and
  // file details always come from the server, or a newly added file would not show
  if (/firebasestorage\.googleapis\.com$/.test(u.hostname) && (u.searchParams.get('alt') !== 'media' || /\/o\/pcg%2F/i.test(u.pathname))) return;
  if (/firebasestorage\.googleapis\.com$/.test(u.hostname)) { if (r.headers.has('range')) return; e.respondWith(caches.open('resero-defects-img2').then(c => c.match(r).then(m => (m && !(m.type === 'opaque' && r.mode === 'cors')) ? m : fetch(r).then(res => { if (res.status === 200 || (res.type === 'opaque' && !m)) c.put(r, res.clone()).catch(() => {}); return res; }).catch(err => { if (m && r.mode !== 'cors') return m; throw err; })))); return; }
  if (u.origin !== location.origin) return;
  // app files: network first so updates arrive, cache when offline
  // app files: always fetched fresh from the server (a changing query string gets past the browser cache and the hosting CDN, which
  // could otherwise hand back files from different versions for some minutes after an update); the saved copy is for working offline
  e.respondWith((async () => {
    try {
      const b = new URL(r.url); b.searchParams.set('_', Date.now().toString(36));
      const net = await fetch(b.href, { cache: 'no-store', credentials: 'same-origin' });
      if (!net.ok) return net;
      const fresh = new Response(await net.blob(), { status: net.status, statusText: net.statusText, headers: net.headers }), copy = fresh.clone();
      caches.open(VERSION).then(c => c.put(r, copy)).catch(() => {});
      return fresh;
    } catch (err) {
      const c = await caches.open(VERSION);
      return (await c.match(r, { ignoreSearch: true })) || (await caches.match(r, { ignoreSearch: true })) || (await c.match('index.html')) || Response.error();
    }
  })());
});
