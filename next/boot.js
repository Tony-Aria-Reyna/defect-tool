// Starts the new app. The current app's pop-ups and tool screens are brought in from index.html, so both apps always share one copy.
import { S } from '../js/state.js';
const old = document.getElementById('old');
try {
  const doc = new DOMParser().parseFromString(await (await fetch('index.html')).text(), 'text/html');
  [...doc.body.children].forEach(n => { if (n.tagName !== 'SCRIPT') old.append(document.importNode(n, true)); });
  S.hook = {};
  await import('./shell.js');
  await import('../js/app.js');
  (await import('./shell.js')).start();
} catch (e) { console.error(e); document.getElementById('splash').innerHTML = '<b>The app could not start</b><p>' + String(e.message || e).replace(/</g, '&lt;') + '</p><a href="index.html?classic">Open the current version</a>'; }
