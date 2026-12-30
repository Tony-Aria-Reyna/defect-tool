// The checking round: one home at a time, one defect at a time. Fixed or not fixed, then straight on to the next.
import { S, can } from '../js/state.js';
import * as App from '../js/app.js';
import { $, esc, ic, layer, sheet, note, pl, first, dm } from './ui.js';
import { placeShort, placeHead, placeRoom, placeLong, Con, person } from './words.js';
import { miniMap, move, openItem } from './item.js';
import { step, STEP } from './moves.js';
export function round(L0) {
  if (!L0.length) return note('There is nothing to check'); const ids = L0.map(d => d.id), ans = {}; let i = 0, held = null; const get = id => S.defects.find(d => d.id === id);
  // A tap on "Fixed" waits a few seconds before it is saved, so a slip can be undone
  const flush = () => { if (!held) return; clearTimeout(held.t); const h = held; held = null; step(get(h.id) || h.d, { ...STEP.accept }); }, hide = () => { if (document.hidden) flush(); }; document.addEventListener('visibilitychange', hide); addEventListener('pagehide', flush);
  const L = layer('full round', '', { label: 'Check', onShut: () => { flush(); document.removeEventListener('visibilitychange', hide); removeEventListener('pagehide', flush); App.render(); } });
  const words = d => [...(d.history || [])].sort((a, b) => String(b.t).localeCompare(String(a.t))).find(h => /^Ready for inspection/i.test(h.txt || ''));
  function draw() {
    if (i >= ids.length) return end(); const d = get(ids[i]); if (!d) { i++; return draw(); } const w = words(d), said = w ? String(w.txt).replace(/^Ready for inspection[:.]\s*/i, '') : '', P = (d.photos || []), after = (w && w.photos) || [], all = [...P.map(p => ({ p, t: '' })), ...after.map(p => ({ p, t: 'After' }))], a = ans[d.id];
    L.set(`<header class="ih"><button class="rnd" data-shut aria-label="Close">${ic('close')}</button><div><strong>${i + 1} of ${ids.length}</strong></div>${i ? `<button class="rnd" data-back aria-label="Back one">${ic('back')}</button>` : ''}<button class="lk" data-skip>Skip</button></header><div class="prog"><i style="width:${i / ids.length * 100}%"></i></div>
    <div class="ib"><div class="duo ${all.length ? '' : 'nop'}">${all.length ? `<button class="shotb" data-ph><img alt="Photo of the defect" id="r0">${all.length > 1 ? `<b>${all.length} photos</b>` : ''}</button>` : ''}${d.plan && d.x != null ? `<button class="mapb" data-map><canvas id="rMap"></canvas><b>${ic('pin')}Where</b></button>` : ''}</div>
      <p class="place"><strong>${esc([placeHead(d), placeRoom(d)].filter(Boolean).join(', '))}</strong><span>${esc(placeLong(d))}</span></p><h1>${esc(d.title || 'No title')}</h1>${d.action || d.desc ? `<p class="lede">${esc(d.action || d.desc)}</p>` : ''}
      ${w ? `<div class="said"><strong>${esc(first(person(w.who)) || Con())} says it is fixed</strong><span class="soft">${dm(w.t)}</span>${said ? `<p>${esc(said)}</p>` : ''}${after.length ? `<div class="tp">${after.map((_, k) => `<button data-af="${k}"><img data-a="${k}" alt="After"></button>`).join('')}</div>` : ''}</div>` : ''}${a ? `<p class="stt"><b class="pill ${a === 'ok' ? 'done' : 'over'}">${a === 'ok' ? 'You closed it' : 'You sent it back'}</b></p>` : ''}<button class="lk" data-open>Open ${esc(d.id)}</button></div>
    <footer class="foot rf"><button class="b" data-no>Not fixed</button><button class="b go" data-ok>Fixed</button></footer>`);
    if (all.length) App.photoSrc(all[0].p).then(u => { const im = $('r0'); if (im) { im.onload = () => im.classList.add('in'); im.src = u; } }).catch(() => {}); if ($('rMap')) miniMap(d, $('rMap')); L.all('img[data-a]').forEach(im => App.photoSrc(after[+im.dataset.a]).then(u => { im.src = u; }).catch(() => {}));
    const nx = get(ids[i + 1]); if (nx && (nx.photos || [])[0]) App.photoSrc(nx.photos[0]).then(u => { new Image().src = u; }).catch(() => {});
  }
  function end() { flush(); const ok = Object.values(ans).filter(x => x === 'ok').length, no = Object.values(ans).filter(x => x === 'no').length, sk = ids.length - ok - no; L.set(`<header class="ih"><button class="rnd" data-shut aria-label="Close">${ic('close')}</button><div></div></header><div class="ib mid end3"><span class="okm">${ic('tick')}</span><h1>${sk ? 'That is the end of the list' : 'All checked'}</h1><p class="lede">${[ok && `${ok} closed`, no && `${no} sent back to ${esc(Con())}`, sk && `${sk} skipped`].filter(Boolean).join(', ')}.</p></div><footer class="foot"><div class="acts">${no ? '<button class="b" data-copy>Copy the list to send</button>' : ''}<button class="b go" data-shut>Done</button></div></footer>`); }
  L.box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const D = b.dataset, d = get(ids[i]); if ('skip' in D) { i++; return draw(); } if ('back' in D) { flush(); i--; return draw(); } if ('ph' in D) return App.gallery([...(d.photos || []), ...((words(d) || {}).photos || [])], 0, d.id); if (D.af) return App.gallery(words(d).photos, +D.af, d.id); if ('open' in D || 'map' in D) { const m = 'map' in D; if (m) return big(d); L.shut(); return openItem(d); }
    if ('ok' in D) { flush(); ans[d.id] = 'ok'; if (d.status !== 'Closed') held = { id: d.id, d, t: setTimeout(flush, 6000) }; i++; draw(); note(`${d.id} closed`, { act: 'Undo', go: () => { if (held && held.id === d.id) { clearTimeout(held.t); held = null; delete ans[d.id]; i = ids.indexOf(d.id); draw(); } else note(`${d.id} is already saved. Open it to change it.`); }, ms: 5600 }); return; }
    if ('no' in D) { flush(); return move(d, 'back', ok => { if (ok) { ans[d.id] = 'no'; i++; draw(); } }); }
    if ('copy' in D) { const T = ids.filter(x => ans[x] === 'no').map(x => { const q = get(x) || {}, h = [...(q.history || [])].reverse().find(y => /^Reopened/i.test(y.txt || '')); return `${x}, ${[placeShort(q), placeRoom(q)].filter(Boolean).join(', ')}: ${q.title}. ${h ? h.txt.replace(/^Reopened and sent back:\s*/i, '') : ''}`; }).join('\n'); navigator.clipboard.writeText(T).then(() => note('Copied')).catch(() => note('Could not copy')); } });
  const big = d => { const s = sheet(d.id + ', where it is', '<canvas id="bigM" class="bigm"></canvas>'); requestAnimationFrame(() => miniMap(d, $('bigM'))); };
  draw();
}
