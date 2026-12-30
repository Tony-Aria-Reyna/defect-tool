// Pick a place on the plans: choose the floor, tap the spot, say what surface it is on.
import { S, can, unitList } from '../js/state.js';
import * as App from '../js/app.js';
import { PlanView } from '../js/planview.js';
import { locate } from '../js/util.js';
import { $, esc, ic, layer, pick, nat, note } from './ui.js';
import { fitBox, bounds, boxOf, unitZone, clip } from './mapkit.js';
import { unitWord, floor, block } from './words.js';
import { planKind, planName } from './defects.js';
const SURF = [['Floor', 'Floor'], ['Wall', 'Wall'], ['Ceiling', 'Ceiling'], ['Joinery', 'Joinery'], ['Exterior cladding', 'Outside wall'], ['Services', 'Services']];
export const spotWords = (p, x, y) => { const h = locate(p.zones, x, y) || {}; return { unit: h.unit || '', room: h.room || h.item || '', t: [h.unit ? `${unitWord()} ${h.unit}` : '', h.room || (h.unit ? '' : ''), h.item].filter(Boolean).join(', ') || planName(p), sub: (h.unit || h.room || h.item ? [block(h.block || p.block), floor(h.level || p.level)] : [block(p.block) === planName(p) ? '' : block(p.block), floor(p.level)]).filter(Boolean).join(', ') }; };
const roomList = () => [...new Set([...S.defects.map(d => d.room), ...(S.project.rooms || [])].filter(Boolean))];

// The picker itself, used on its own and inside "Raise one"
export function placePicker(el, o = {}) {
  let plan = S.plans.find(p => p.id === o.plan), at = o.x != null && plan ? { x: o.x, y: o.y } : null, surface = o.surface || '', room = ''; const units = unitList(S.project).filter(u => unitZone(u)), fl = S.plans.filter(p => planKind(p) === 'floor');
  if (!plan && o.unit) { const h = unitZone(o.unit); if (h) plan = h.p; } plan = plan || S.plans.find(p => p.id === S.curPlan) || fl[0] || S.plans[0];
  el.innerHTML = `<div class="ppb"><button class="chip" data-pl>${ic('layers')}<span></span></button>${units.length ? `<button class="chip" data-un>${ic('home')}<span>Go to ${esc(unitWord().toLowerCase())}</span></button>` : ''}<button class="chip" data-wh hidden>${ic('fit')}<span>Whole plan</span></button></div><div class="ppm old"></div><div class="ppf"></div>`;
  const map = el.querySelector('.ppm'), near = () => P.pv.s * plan.w > P.vp.clientWidth * 2.4, P = new PlanView(map, { onPlace: (x, y) => {
    // From far out a finger covers a whole room, so the first tap moves in on that home or area and the second one places the pin
    if (!at && !near()) { const h = locate(plan.zones, x, y) || {}, u = h.unit && unitZone(h.unit); fitBox(P, u && u.p.id === plan.id ? boxOf(u.z.poly) : [x - .12, y - .12, x + .12, y + .12], .012, 380, [10, 10]); setTimeout(foot, 430); return; }
    at = { x, y }; if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {} paint(); foot(); if (o.changed) o.changed(value()); } }); P._drawPins = () => {}; map.querySelector('#zfull') && map.querySelector('#zfull').remove(); ['pointerup', 'wheel'].forEach(t => map.addEventListener(t, () => { if (!at) setTimeout(foot, 60); }, { passive: true }));
  const paint = () => { P.pinsEl.innerHTML = at ? `<div class="pin np you sel" data-id="new" style="left:${at.x * plan.w}px;top:${at.y * plan.h}px"><i class="ln" style="width:26px;transform:rotate(-1.571rad)"></i><i class="pt"></i><span class="lb" style="transform:translate(-50%,calc(-26px - 50%))">${ic('pin')}</span></div>` : ''; };
  const value = () => at ? { plan: plan.id, x: at.x, y: at.y, surface, ...(room ? { room } : {}) } : null; let said = '';
  const foot = () => { const w = at && spotWords(plan, at.x, at.y), k = at ? JSON.stringify([w, surface, room]) : near() ? 'near' : 'far', homes = units.some(u => unitZone(u).p.id === plan.id); el.querySelector('[data-wh]').hidden = !(at || near()); if (k === said) return; said = k;
    el.querySelector('.ppf').innerHTML = at ? `<p class="where2"><strong>${esc(w.t)}</strong><span>${esc(w.sub || 'Tap again to move it.')}</span></p><div class="chips bare">${w.unit || w.room ? '' : `<button class="chip" data-rm aria-pressed="${!!room}">${ic('edit')}${esc(room || 'Name the room')}</button>`}${SURF.map(([v, t]) => `<button class="chip" data-s="${v}" aria-pressed="${surface === v}">${t}</button>`).join('')}</div>` : near() ? '<p class="where2"><strong>Now tap the exact spot</strong><span>You can tap again to move it.</span></p>' : `<p class="where2"><strong>${homes ? `Tap the ${esc(unitWord().toLowerCase())} or area` : 'Tap roughly where it is'}</strong><span>The plan moves in, then you tap the exact spot.</span></p>`; };
  const whole = () => { fitBox(P, bounds(plan) || [0, 0, 1, 1], .01, 380, [10, 10]); setTimeout(foot, 430); };
  async function use(p, zoom) { plan = p; el.querySelector('[data-pl] span').textContent = planName(p); await P.setPlan(p, await App.imgUrl(p.img)); P.setMode('place'); clip(P, p); requestAnimationFrame(() => { const u = zoom && unitZone(zoom); if (u && u.p.id === p.id) fitBox(P, boxOf(u.z.poly), .01, 1, [10, 10]); else if (at) fitBox(P, [at.x - .08, at.y - .08, at.x + .08, at.y + .08], 0, 1, [10, 10]); else fitBox(P, bounds(p) || [0, 0, 1, 1], .01, 1, [10, 10]); paint(); foot(); }); }
  el.querySelector('.ppb').onclick = async e => { const b = e.target.closest('button'); if (!b) return; if ('wh' in b.dataset) return whole(); if ('pl' in b.dataset) { const v = await pick('Which plan', S.plans.map(p => ({ v: p.id, t: planName(p) })), plan.id); if (v && v !== plan.id) { at = null; use(S.plans.find(p => p.id === v)); if (o.changed) o.changed(null); } } if ('un' in b.dataset) { const v = await pick('Go to ' + unitWord().toLowerCase(), units.map(u => ({ v: u, t: `${unitWord()} ${u}` })), ''); if (v) { const h = unitZone(v); if (h.p.id !== plan.id) { at = null; if (o.changed) o.changed(null); } use(h.p, v); } } };
  el.querySelector('.ppf').onclick = async e => { if (e.target.closest('[data-rm]')) { const v = await pick('Which room or area', roomList(), room, { free: true }); if (v !== undefined) { room = v; foot(); if (o.changed) o.changed(value()); } return; } const b = e.target.closest('[data-s]'); if (!b) return; surface = surface === b.dataset.s ? '' : b.dataset.s; foot(); if (o.changed) o.changed(value()); };
  use(plan, at ? '' : o.unit); return { value };
}
// Ask for one place, full screen. Resolves to { plan, x, y, surface }, 'skip', or null.
export function askPlace(o) {
  return new Promise(res => { let out = null; const L = layer('full', `<header class="ih"><button class="rnd" data-shut aria-label="Close">${ic('close')}</button><div><strong>${esc(o.title || 'Tap the place')}</strong>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</div></header>${o.photo ? '<div class="qph"></div>' : ''}<div class="pp"></div><footer class="foot"><div class="acts">${o.skip ? '<button class="b" data-skip>Skip</button>' : ''}<button class="b go" data-ok disabled>This is the place</button></div></footer>`, { label: 'Pick the place', onShut: () => res(out) }); let v = null; const ok = L.$('[data-ok]');
    placePicker(L.$('.pp'), { ...o, changed: x => { v = x; ok.disabled = !x; } }); if (o.x != null) { ok.disabled = true; } ok.onclick = () => { out = v; L.shut(true); }; const s = L.$('[data-skip]'); if (s) s.onclick = () => { out = 'skip'; L.shut(true); };
    if (o.photo) App.photoSrc(o.photo).then(u => { const q = L.$('.qph'); if (q && u) { q.innerHTML = `<button><img src="${u}" alt=""></button>`; q.onclick = () => App.gallery(o.photos || [o.photo], 0, o.title); } }).catch(() => {}); });
}
