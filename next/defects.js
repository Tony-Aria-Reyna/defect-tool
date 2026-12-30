// Defects: the plan with its pins on top, the list under it, and one item at a time.
import { S, can, unitList, sevLabel, saveLocal } from '../js/state.js';
import * as App from '../js/app.js';
import { hit as finds } from '../js/search.js';
import { pinLabel } from '../js/exports.js';
import { $, esc, ic, wide, sheet, pick, note, dm, nat, pl, today, calm } from './ui.js';
import { state, late, chipsFor, con, Con, placeShort, placeHead, placeRoom, placeLong, unitWord, floor, block } from './words.js';
import { go, badge, where } from './shell.js';
import { openItem, closeItem, itemOpen, refreshItem, floorSpot, spotPic, textSheet, dateSheet } from './item.js';
import { step, STEP, change, needsReason } from './moves.js';
import { bounds, boxOf, unitZone, fitBox, clip } from './mapkit.js';
import { raise } from './raise.js';
import { round } from './round.js';
export { openItem, raise };

const KEYS = ['trade', 'sub', 'resp', 'by', 'sev', 'block', 'level', 'only'], BLANK = () => ({ chip: 'open', q: '', unit: '', trade: '', sub: '', resp: '', by: '', sev: '', block: '', level: '', only: '', late: false, find: false }), narrowed = () => F.q || F.late || KEYS.some(k => F[k]);
let order = 'place', PICK = null, F = BLANK(), mapSize = 'half', cur3d = false, peek = null, booted = '';
export const filters = () => F;
const PV = () => App.planView();
const isOpen = d => d.status !== 'Closed';

/* ---------- which defects ---------- */
const inChip = (d, c) => c === 'open' ? isOpen(d) : state(d).k === c;
function match(d, o = {}) {
  if (!o.anyChip && !inChip(d, F.chip)) return false; if (F.unit && !o.anyUnit && String(d.unit || '') !== F.unit) return false;
  if (F.trade && d.trade !== F.trade) return false; if (F.sub && d.subcontractor !== F.sub) return false; if (F.by && d.source !== F.by) return false; if (F.sev && d.severity !== F.sev) return false; if (F.late && !late(d)) return false;
  if (F.resp && d.responsible !== F.resp) return false; if (F.block && d.block !== F.block) return false; if (F.level && d.level !== F.level) return false; if (F.only && !ONLY[F.only][1](d)) return false;
  const q = F.q.trim().toLowerCase(); return !q || finds(q, d, [d.id, d.title, d.desc, d.element, d.room, 'unit ' + d.unit, d.trade, d.action, d.extRef, d.responsible, d.subcontractor, d.item, d.status].join(' '));
}
const ONLY = { back: ['Sent back', d => App.sentBack(d)], mine: ['Raised by me', d => d.createdBy === S.user.email], fresh: ['New since I last looked', d => App.isNew(d)], words: ['Wording to check', d => !!(d.aiReview || d.aiPending)] };
const lvl = d => App.lvlRank(d.level || '');
export const walkOrder = (a, b) => (!!b.unit - !!a.unit) || (a.unit && b.unit ? nat(a.unit, b.unit) : nat(a.block || 'zz', b.block || 'zz') || lvl(a) - lvl(b)) || nat(a.room || 'zz', b.room || 'zz') || nat(a.id, b.id);
const ORDER = { place: ['By place', walkOrder], upd: ['Newest first', (a, b) => String(b.updated || '').localeCompare(String(a.updated || ''))], id: ['By number', (a, b) => nat(a.id, b.id)], due: ['By due date', (a, b) => String(a.targetDate || '9').localeCompare(String(b.targetDate || '9')) || walkOrder(a, b)], sev: ['Most serious first', (a, b) => S.project.severities.indexOf(a.severity) - S.project.severities.indexOf(b.severity) || walkOrder(a, b)] };
export const list = o => S.defects.filter(d => match(d, o)).sort(ORDER[order][1]);
// The older exports and lists read their filter from here, so they always match what is on screen
function sync() {
  const st = { open: ['Open', 'In progress', 'Ready for review', 'Disputed'], check: ['Ready for review'], them: ['Open', 'In progress'], todo: ['Open', 'In progress'], wait: ['Ready for review'], disp: ['Disputed'], done: ['Closed'] }[F.chip] || [];
  Object.assign(S.F, { q: F.q, block: F.block, level: F.level, unit: F.unit, sev: F.sev, trade: F.trade, resp: F.resp, sub: F.sub, by: F.by, review: F.only === 'words', toReview: F.chip === 'check' && !F.only, overdue: F.late, back: F.only === 'back', fresh: F.only === 'fresh', mine: F.only === 'mine', sort: { place: 'loc', upd: 'upd', sev: 'sev' }[order] || 'id', status: new Set(st) }); if (!PICK) App.HOOK.only = null;
}
export function show(o = {}) { F = { ...BLANK(), ...o }; if (where() !== 'defects') go('defects'); else draw(); if (F.unit) focusUnit(F.unit); }

/* ---------- the page ---------- */
function draw() {
  sync(); head(); drawList(); paint(); if (peek) drawPeek();
}
function view() {
  const p = S.project; if (booted !== p.id) { booted = p.id; F = BLANK(); order = 'place'; PICK = null; peek = null; drawPeek(); cur3d = false; mapSize = S.plans.length ? 'half' : 'none'; const f = floors()[0]; if (f && S.curPlan !== f.id) App.showPlan(f.id); setTimeout(home, 60); }
  $('def').dataset.map = S.plans.length ? mapSize : 'none'; wire(); draw(); requestAnimationFrame(() => { size(); if (!PV().pv.user) home(); });
}
export const planKind = p => p.kind === 'elevation' ? 'elev' : (p.group || (/site|landscape|locality|survey/i.test(p.name || '') ? 'site' : 'floor'));
const floors = () => S.plans.filter(p => planKind(p) === 'floor');
const planName = p => { if (!p) return ''; const n = [block(p.block), floor(p.level)].filter(Boolean); return planKind(p) === 'floor' && p.block && p.level ? (/^g$/i.test(p.level) && String(p.block).length > 3 ? String(p.block) : n.join(', ')) : String(p.name || '').replace(/\s*rev\.?\s*\S+/i, '').replace(/\s*(markup)?\s*\(\d+\)\s*$/i, '').trim(); };
export { planName };

function head() {
  const p = S.plans.find(x => x.id === S.curPlan), fl = floors(), blocks = [...new Set(fl.map(x => x.block))].sort(nat), lv = [...new Set(fl.map(x => x.level))].sort((a, b) => App.lvlRank(a) - App.lvlRank(b)), grid = blocks.length * lv.length === fl.length && fl.length > 1 && lv.length > 1, isF = p && planKind(p) === 'floor', A = list({ anyUnit: true }), cnt = f => { const n = fl.filter(f).reduce((t, x) => t + A.filter(d => (d.plan === x.id && d.x != null) || (d.plan2 === x.id && d.x2 != null)).length, 0); return n ? ` <b>${n}</b>` : ''; }, at = isF ? p : fl[0], flat = id => fl.some(x => x.id === id), rest = A.filter(d => d.plan && d.x != null && !flat(d.plan) && !(d.plan2 && d.x2 != null && flat(d.plan2))).length;
  $('defHead').innerHTML = !S.plans.length ? '' : `<div class="sw">${grid ? `<div class="seg" role="group" aria-label="Block">${blocks.map(b => `<button data-b="${esc(b)}" aria-pressed="${!!isF && p.block === b}">${esc(String(b).replace(/^block\s*/i, ''))}${cnt(x => x.block === b)}</button>`).join('')}</div><div class="seg" role="group" aria-label="Floor">${lv.map(l => `<button data-l="${esc(l)}" aria-pressed="${!!isF && p.level === l}">${esc(/^\w+$/.test(l) && l.length > 2 ? l : floor(l))}${cnt(x => x.level === l && x.block === at.block)}</button>`).join('')}</div>` : `<div class="seg grow" role="group" aria-label="Plan">${fl.slice(0, 3).map(x => `<button data-p="${esc(x.id)}" aria-pressed="${x.id === S.curPlan}">${esc(planName(x))}${cnt(y => y.id === x.id)}</button>`).join('')}</div>`}${S.plans.length > (grid ? fl.length : Math.min(3, fl.length)) ? `<button class="seg one" data-more aria-pressed="${!!p && !isF}" aria-label="Other plans">${ic('layers')}${isF || !p ? rest ? `<b>${rest}</b>` : '' : `<span>${esc(planName(p))}</span>`}</button>` : ''}</div>`;
}
const chipBtn = (k, t, n, dot) => `<button class="chip" data-chip="${k}" aria-pressed="${F.chip === k}">${dot ? `<i class="dot ${dot}"></i>` : ''}${esc(t)} <b>${n}</b></button>`;
function counts() { const c = { open: 0 }; S.defects.forEach(d => { if (!match(d, { anyChip: true })) return; const k = state(d).k; c[k] = (c[k] || 0) + 1; if (isOpen(d)) c.open++; }); return c; }
const thumbs = new Map();
function drawList() {
  const c = counts(), L = list(), more = KEYS.filter(k => F[k]).length + (F.late ? 1 : 0), toCheck = S.defects.filter(d => state(d).k === 'check' && (!F.unit || String(d.unit) === F.unit)), nOver = S.defects.filter(d => late(d) && match(d, { anyChip: true })).length, unp = can.edit() ? App.unpinned().length : 0, el = $('defList'), y = el.scrollTop;
  const dots = { check: 'pink', them: 'amber', todo: 'pink', wait: 'amber', disp: 'over', done: '' };
  const by = order === 'place'; let last = null; const rows = L.slice(0, 400).map(d => { const g = d.unit ? 'u' + d.unit : placeShort(d) + placeLong(d), h = by && !F.unit && g !== last ? `<li class="grp"><button ${d.unit ? `data-unit="${esc(d.unit)}"` : ''}><strong>${esc(placeHead(d))}</strong><span>${esc(d.unit || d.block ? placeLong(d) : '')}</span></button></li>` : ''; last = g; return h + rowHtml(d, { place: !by && !F.unit, pick: PICK }); }).join('');
  drawPick(L); el.innerHTML = `<div class="dh">${PICK ? `<div class="focus"><button class="rnd" data-unpick aria-label="Stop choosing">${ic('close')}</button><div><h1>Choose defects</h1><p>${wide() ? 'Click' : 'Tap'} each one, then say what to do with them.</p></div></div>` : F.unit ? `<div class="focus"><button class="rnd" data-nounit aria-label="Back to all">${ic('back')}</button><div><h1>${esc(unitWord())} ${esc(F.unit)}</h1><p>${esc(placeLong(App.unitInfo(F.unit) || {}))}</p></div></div>` : `<h1 class="big1">Defects</h1>`}
    <div class="acts" ${PICK ? 'hidden' : ''}>${toCheck.length ? `<button class="b go" data-round>${toCheck.length === 1 ? 'Check this one' : `Check ${F.unit ? 'these' : 'all'} ${toCheck.length}`}</button>` : ''}${can.raise() ? `<button class="b" data-raise>${ic('plus')}Raise one</button>` : ''}</div></div>
    <div class="find ${F.find || F.q ? '' : 'shy'}"><input type="search" class="q" placeholder="Number, words, trade or place" aria-label="Search defects" value="${esc(F.q)}"></div>
    <div class="chips"><button class="chip icon" data-find aria-label="Search" aria-pressed="${!!(F.find || F.q)}">${ic('search')}</button>${chipBtn('open', 'All open', c.open)}${chipsFor().filter(([k]) => c[k] || F.chip === k).map(([k, t]) => chipBtn(k, t, c[k] || 0, dots[k])).join('')}${nOver ? `<button class="chip" data-late aria-pressed="${F.late}"><i class="dot over"></i>Overdue <b>${nOver}</b></button>` : ''}<span class="tl"><button class="chip" data-filter aria-pressed="${!!more}">${ic('filter')}${more ? `Filtered <b>${more}</b>` : 'Filter'}</button>${can.edit() || can.raise() ? `<button class="chip" data-share>${ic('share')}Print or send</button>` : ''}${can.raise() && !can.client() && L.length > 1 && !PICK ? `<button class="chip" data-many>${ic('today')}Choose several</button>` : ''}</span></div>
    ${unp && F.chip === 'open' && !F.unit && !F.q && !PICK ? `<button class="tip" data-unpinned>${ic('pin')}<span><strong>${pl(unp, 'open defect')} ${unp === 1 ? 'has' : 'have'} no pin</strong><small>Put ${unp === 1 ? 'it' : 'them'} on the plan so people can find ${unp === 1 ? 'it' : 'them'}.</small></span>${ic('next', 'soft')}</button>` : ''}
    ${L.length ? `<ul class="rows dl">${rows}</ul>${L.length > 400 ? `<p class="soft pad0">Showing the first 400 of ${L.length}. Search or filter to narrow it down.</p>` : ''}` : empty(c)}`;
  el.scrollTop = y; lazy(el);
}
const empty = c => { const any = S.defects.length; return `<div class="none">${any ? `<h2>Nothing here</h2><p>${narrowed() ? 'No defect matches that search or filter.' : F.unit ? `${unitWord()} ${esc(F.unit)} has nothing ${F.chip === 'open' ? 'open' : 'in this group'}.` : 'There is nothing in this group.'}</p>${narrowed() || F.chip !== 'open' ? '<button class="b" data-clear>Show all open</button>' : ''}` : `<h2>No defects yet</h2><p>${S.plans.length ? 'Take a photo, tap the place on the plan and say what is wrong.' : 'Add a plan first, so every defect gets a pin people can find.'}</p>${!S.plans.length && can.admin() ? '<button class="b go" data-addplan>Add a plan</button>' : can.raise() ? '<button class="b go" data-raise>Raise the first one</button>' : ''}`}</div>`; };
export function rowHtml(d, o = {}) {
  const s = state(d), ph = (d.photos || []).length, od = late(d);
  return `<li><button class="row d ${o.pick ? o.pick.has(d.id) ? 'sel' : '' : S.sel === d.id ? 'sel' : ''}" data-d="${esc(d.id)}" ${o.pick ? `aria-pressed="${o.pick.has(d.id)}"` : ''}><span class="ph ${s.tone}">${o.pick ? `<i class="ck">${ic('tick')}</i>` : ''}${ph ? `<img data-ph="${esc(d.id)}" alt="">` : d.plan && d.x != null ? `<img data-sn="${esc(d.id)}" alt="">` : ic('photo')}</span><span><strong>${esc(d.title || d.element || 'No title yet')}</strong><small>${esc([o.place ? placeShort(d) : '', placeRoom(d) || (o.place ? '' : d.trade)].filter(Boolean).join(', '))}</small></span><span class="end"><b class="tag ${s.tone}">${esc(pinLabel(d))}</b><small class="${od ? 'late' : ''}">${s.k === 'check' ? 'To check' : od ? 'Overdue' : d.targetDate && isOpen(d) ? dm(d.targetDate) : s.k === 'done' ? 'Closed' : ''}</small></span></button></li>`;
}
// Pictures load as they come into view
let ob; export function lazy(root) {
  ob = ob || new IntersectionObserver(es => es.forEach(async e => { if (!e.isIntersecting) return; const im = e.target; ob.unobserve(im); const id = im.dataset.ph || im.dataset.sn, d = S.defects.find(x => x.id === id); if (!d) return; const key = im.dataset.ph ? (d.photos[0].id || d.photos[0].url) : 'sn' + [id, d.plan, d.x, d.y, d.status].join(); try { let u = thumbs.get(key); if (!u) { u = im.dataset.ph ? await App.photoSrc(d.photos[0]) : await spotPic(d); if (u) thumbs.set(key, u); } if (u) { im.onload = () => im.classList.add('in'); im.src = u; } else im.remove(); } catch (x) { im.remove(); } }), { rootMargin: '300px' });
  root.querySelectorAll('img[data-ph],img[data-sn]').forEach(im => { const id = im.dataset.ph || im.dataset.sn; ob.observe(im); });
}

/* ---------- what each tap does ---------- */
// The plan's own buttons step aside once the list has been pulled up over it
const past = () => { if (where() === 'defects') $('def').classList.toggle('past', !wide() && scrollY > $('defMap').clientHeight - 74); }; addEventListener('scroll', past, { passive: true });
let wired = false; function wire() {
  if (wired) return; wired = true;
  $('defHead').onclick = e => { const b = e.target.closest('button'); if (!b) return; const p = S.plans.find(x => x.id === S.curPlan), fl = floors(), c = p && planKind(p) === 'floor' ? p : fl[0]; let t = null;
    if (b.dataset.b) t = fl.find(x => x.block === b.dataset.b && x.level === c.level) || fl.find(x => x.block === b.dataset.b); if (b.dataset.l) t = fl.find(x => x.level === b.dataset.l && x.block === c.block); if (b.dataset.p) t = S.plans.find(x => x.id === b.dataset.p);
    if ('more' in b.dataset) return plansSheet(); if (t) { F.unit = ''; toPlan(t.id); } };
  $('defList').onclick = e => { const b = e.target.closest('button'); if (!b) return; const D = b.dataset;
    if (D.d) return pickRow(D.d); if (D.unit) return focusUnit(D.unit); if ('nounit' in D) { F.unit = ''; draw(); home(); return; } if ('many' in D) { PICK = new Set(); draw(); return; } if ('unpick' in D) return endPick();
    if ('round' in D) return round(S.defects.filter(d => state(d).k === 'check' && (!F.unit || String(d.unit) === F.unit)).sort(walkOrder)); if ('raise' in D) return raise({ unit: F.unit });
    if (D.chip) { F.chip = D.chip; F.late = false; draw(); return; } if ('late' in D) { F.late = !F.late; F.chip = 'open'; draw(); return; } if ('find' in D) { F.find = !(F.find || F.q); if (!F.find) F.q = ''; draw(); if (F.find) $('defList').querySelector('.q').focus(); return; }
    if ('filter' in D) return filterSheet(); if ('share' in D) { sync(); App.HOOK.only = PICK && PICK.size ? new Set(PICK) : null; return share(); } if ('clear' in D) { F = { ...BLANK(), unit: F.unit }; draw(); return; } if ('unpinned' in D) return pinQueue(); if ('addplan' in D) return import('./plans.js').then(m => m.addPlan()); };
  $('defList').oninput = e => { if (!e.target.classList.contains('q')) return; F.q = e.target.value; const at = e.target.selectionStart; sync(); drawList(); paint(); const q = $('defList').querySelector('.q'); q.focus(); q.setSelectionRange(at, at); };
  const map = $('defMap'), bar = document.createElement('div'); bar.className = 'nx mapbar'; bar.innerHTML = `<button class="rnd" data-fit aria-label="Show the whole plan">${ic('fit')}</button><button class="rnd" data-grow aria-label="Bigger or smaller plan">${ic('down')}</button>`; map.append(bar);
  bar.onclick = e => { const b = e.target.closest('button'); if (!b) return; if ('fit' in b.dataset) { F.unit = ''; draw(); home(); } else grow(mapSize === 'half' ? 'full' : 'half'); };
  new ResizeObserver(size).observe(map); const P = PV(), was = P._apply.bind(P); let ls = 0, raf = 0; P._apply = () => { was(); const s = P.pv.s; if (Math.abs(s - ls) / (ls || 1) > .015) { ls = s; if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); } };
}
export function grow(m) { mapSize = m; $('def').dataset.map = m; const b = $('defMap').querySelector('[data-grow]'); if (b) b.classList.toggle('up', m === 'full'); const fit = () => { size(); if (S.sel && peek) fly(S.sel); else if (F.unit) { const h = unitZone(F.unit); if (h && h.p.id === S.curPlan) box(h.z.poly, .008); } else home(); }; clearTimeout(grow.t); grow.t = setTimeout(fit, calm() ? 20 : 240); }   // once the plan has finished changing size
function size() { const m = $('defMap').getBoundingClientRect(); if (m.width) $('defMap').style.setProperty('--h', m.height + 'px'); }
const toggle = id => { PICK.has(id) ? PICK.delete(id) : PICK.add(id); draw(); };
const pickRow = id => { const d = S.defects.find(x => x.id === id); if (!d) return; if (PICK) return toggle(id); S.sel = id; if (wide()) { openItem(d); toPin(d); } else openItem(d); };
export function pinTap(id) {
  if (String(id).startsWith('u:')) return focusUnit(id.slice(2)); if (String(id).startsWith('g:')) { const G = groups.get(id); if (G) box(G, .05); return; }
  const d = S.defects.find(x => x.id === id); if (!d) return; if (PICK) return toggle(id); S.sel = id; if (wide()) { openItem(d); paint(); } else { peek = id; drawPeek(); if (mapSize !== 'full') { was = mapSize; grow('full'); } else fly(id); }
}

/* ---------- moving about the plan ---------- */
export function openPlan(id) { if (where() !== 'defects') go('defects'); F.unit = ''; toPlan(id); }
async function toPlan(id) { peek = null; drawPeek(); if (id !== S.curPlan) { await App.showPlan(id); } head(); home(); drawList(); paint(); }
const goTo = (b, pad, ms) => fitBox(PV(), b, pad, ms, [62, peek && !wide() ? 212 : 14, wide() && itemOpen() ? 470 : 0]);   // the open item covers the right of the plan on a laptop
export function home(ms) { const p = PV() && PV().plan; if (p) goTo(bounds(p) || [.02, .02, .98, .98], .012, ms); }
const box = (L, pad) => goTo(boxOf(L), pad);
App.HOOK.fly = d => toPin(d);
export async function focusUnit(u) { const h = unitZone(u); F.unit = String(u); peek = null; drawPeek(); if (h && h.p.id !== S.curPlan) await App.showPlan(h.p.id); draw(); if (h) box(h.z.poly, .008); if (!wide() && mapSize === 'half') scrollTo({ top: 0 }); }
async function toPin(d) { const on = d.plan === S.curPlan || d.plan2 === S.curPlan, at = floorSpot(d); if (!at) return; if (!on) { await App.showPlan(at.p.id); head(); } fly(d.id); }
function spotOf(d) { const two = d.plan !== S.curPlan && d.plan2 === S.curPlan; return two ? [d.x2, d.y2] : [d.x, d.y]; }
function fly(id) { const d = S.defects.find(x => x.id === id); if (!d) return; const [x, y] = spotOf(d); if (x == null) return; const h = d.unit && unitZone(d.unit), W = PV().vp.clientWidth; if (h && h.p.id === S.curPlan) { const xs = h.z.poly.map(q => q[0]), ys = h.z.poly.map(q => q[1]); goTo([Math.min(x, ...xs), Math.min(y, ...ys), Math.max(x, ...xs), Math.max(y, ...ys)], .006); } else goTo([x - .07, y - .07, x + .07, y + .07], 0); paint(); }
// Show one item on the plan: close whatever is open, pin in the middle, card underneath
export async function showOnPlan(d) { closeItem(); if (where() !== 'defects') go('defects'); S.sel = d.id; F.unit = ''; if (!match(d)) F = { ...BLANK(), chip: isOpen(d) ? 'open' : 'done' }; draw(); if (!wide()) { peek = d.id; drawPeek(); if (mapSize !== 'full') { was = mapSize; grow('full'); } } await toPin(d); }

/* ---------- pins ---------- */
const groups = new Map(); let lay = null;
export function paint() {
  const P = PV(); if (!P || !P.plan || where() !== 'defects') return; const p = P.plan, L = list({ anyUnit: !!F.unit }), here = L.filter(d => (d.plan === S.curPlan && d.x != null) || (d.plan2 === S.curPlan && d.x2 != null)); drawSpot(p, here); drawPins(P, here);
}
export function drawPins(P, here0) {
  if (!P || !P.plan) return; const here = here0 || list({ anyUnit: !!F.unit }).filter(d => (d.plan === S.curPlan && d.x != null) || (d.plan2 === S.curPlan && d.x2 != null));
  const W = P.plan.w, H = P.plan.h, s = P.pv.s, A = here.map(d => { const [x, y] = spotOf(d), st = state(d); return { d, id: d.id, x, y, X: x * W * s, Y: y * H * s, tone: st.tone, st, dim: PICK ? !PICK.has(d.id) : F.unit && String(d.unit) !== F.unit, sel: PICK ? false : S.sel === d.id }; }); groups.clear();
  const uz = (p => (p.zones || []).filter(z => z.kind === 'unit' && z.poly))(P.plan), uw = uz.length ? uz.reduce((a, z) => a + (Math.max(...z.poly.map(q => q[0])) - Math.min(...z.poly.map(q => q[0]))) * W * s, 0) / uz.length : 0, far = uz.length ? uw < 128 : s < (P._minS() * 1.5) && A.length > 6;
  let out = [], solo = A;
  if (far) { const used = new Set(), big = []; solo = []; A.forEach((a, i) => { if (used.has(i)) return; const G = A.filter((b, j) => !used.has(j) && (b === a || (a.d.unit && b.d.unit ? a.d.unit === b.d.unit : !a.d.unit && !b.d.unit && Math.hypot(a.X - b.X, a.Y - b.Y) < 30))); G.forEach(b => used.add(A.indexOf(b))); if (G.length === 1) solo.push(a); else big.push(G); });
    big.forEach(G => { const u = G[0].d.unit, z = u && uz.find(q => String(q.unit) === String(u)), x = z ? z.poly.reduce((t, q) => t + q[0], 0) / z.poly.length : G.reduce((t, q) => t + q.x, 0) / G.length, y = z ? z.poly.reduce((t, q) => t + q[1], 0) / z.poly.length : G.reduce((t, q) => t + q.y, 0) / G.length, id = u ? 'u:' + u : 'g:' + G[0].id, tone = G.some(g => g.tone === 'you') ? 'you' : G.some(g => g.tone === 'them') ? 'them' : 'done'; if (!u) groups.set(id, G.map(g => [g.x, g.y]));
      out.push(`<div class="pin np many ${tone}${G[0].dim ? ' dim' : ''}" data-id="${esc(id)}" style="left:${x * W}px;top:${y * H}px"><span class="lb">${G.length}</span></div>`); }); }
  // Labels step aside for one another, each with a line back to its exact spot
  const B = solo.map(a => { const t = pinLabel(a.d), w = Math.max(28, 13 + t.length * 7.4); return { a, t, w, h: 25, x: a.X, y: a.Y - 24 }; });
  if (B.length < 160) for (let k = 0; k < 60; k++) { let moved = false; for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) { const p = B[i], q = B[j], ox = (p.w + q.w) / 2 + 3 - Math.abs(p.x - q.x), oy = (p.h + q.h) / 2 + 3 - Math.abs(p.y - q.y); if (ox > 0 && oy > 0) { moved = true; if (ox < oy) { const m = ox / 2 * (p.x < q.x || (p.x === q.x && i < j) ? 1 : -1); p.x -= m; q.x += m; } else { const m = oy / 2 * (p.y < q.y || (p.y === q.y && i < j) ? 1 : -1); p.y -= m; q.y += m; } } } if (!moved) break; }
  B.forEach(b => { const a = b.a, dx = b.x - a.X, dy = b.y - a.Y, len = Math.hypot(dx, dy), ang = Math.atan2(dy, dx); out.push(`<div class="pin np ${a.tone}${a.sel ? ' sel' : ''}${a.dim ? ' dim' : ''}" data-id="${esc(a.id)}" title="${esc(a.d.title || '')}" style="left:${a.x * W}px;top:${a.y * H}px"><i class="ln" style="width:${len.toFixed(1)}px;transform:rotate(${ang.toFixed(3)}rad)"></i><i class="pt"></i><span class="lb" style="transform:translate(calc(${dx.toFixed(1)}px - 50%),calc(${dy.toFixed(1)}px - 50%))">${esc(b.t)}</span></div>`); });
  P.pinsEl.innerHTML = out.join('');
}
// Homes with something to do are tinted; when one home is open the rest of the drawing steps back
function drawSpot(p, here) {
  const P = PV(); if (!lay || !lay.isConnected) { lay = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); lay.setAttribute('class', 'spot'); P.inner.insertBefore(lay, P.pinsEl); }
  clip(P, p);
  const W = p.w, H = p.h, tone = {}; here.forEach(d => { if (!d.unit) return; const t = state(d).tone; if (t === 'you' || !tone[d.unit]) tone[d.unit] = t; }); const key = [p.id, F.unit, JSON.stringify(tone)].join(); if (lay.dataset.k === key) return; lay.dataset.k = key; lay.setAttribute('viewBox', `0 0 ${W} ${H}`); lay.setAttribute('width', W); lay.setAttribute('height', H);
  const U = (p.zones || []).filter(z => z.kind === 'unit' && z.poly && z.poly.length > 2), d = z => 'M' + z.poly.map(q => `${(q[0] * W).toFixed(1)} ${(q[1] * H).toFixed(1)}`).join('L') + 'Z', f = F.unit && U.find(z => String(z.unit) === F.unit);
  lay.innerHTML = f ? `<path class="veil" fill-rule="evenodd" d="M0 0H${W}V${H}H0Z${d(f)}"/><path class="edge" d="${d(f)}"/>` : U.filter(z => tone[z.unit]).map(z => `<path class="u ${tone[z.unit]}" d="${d(z)}"/>`).join('');
}

/* ---------- the card under the plan for one pin (phones) ---------- */
let peekEl, was = 'half'; function drawPeek() {
  if (!peekEl) { peekEl = document.createElement('div'); peekEl.className = 'nx peekc'; $('def').append(peekEl); peekEl.onclick = e => { const b = e.target.closest('button'); if (!b) return; if ('x' in b.dataset) { peek = null; S.sel = null; drawPeek(); draw(); if (mapSize === 'full' && was !== 'full') grow('half'); return; } if (b.dataset.nx) return nearest(+b.dataset.nx); const d = S.defects.find(x => x.id === peek); if (d) openItem(d); }; }
  const d = peek && S.defects.find(x => x.id === peek); $('def').classList.toggle('peeking', !!d); if (!d) { peekEl.innerHTML = ''; return; } const s = state(d);
  peekEl.innerHTML = `<button class="pc" data-open><span class="ph ${s.tone}">${(d.photos || []).length ? `<img data-ph="${esc(d.id)}" alt="">` : ic('photo')}</span><span><em><i class="dot ${s.tone === 'you' ? 'pink' : s.tone === 'them' ? 'amber' : ''}"></i>${esc(d.id)}, ${esc(s.t.toLowerCase())}</em><strong>${esc(d.title || 'No title yet')}</strong><small>${esc([placeShort(d), placeRoom(d)].filter(Boolean).join(', '))}</small></span></button><div class="pn"><button class="rnd" data-nx="-1" aria-label="Previous pin">${ic('back')}</button><button class="rnd" data-nx="1" aria-label="Next pin">${ic('next')}</button><button class="rnd" data-x aria-label="Close">${ic('close')}</button></div>`; lazy(peekEl);
}
function nearest(n) { const L = list().filter(d => d.plan && d.x != null), i = L.findIndex(d => d.id === peek), d = L[(i + n + L.length) % L.length]; if (!d) return; peek = S.sel = d.id; drawPeek(); if (d.plan !== S.curPlan && d.plan2 !== S.curPlan) App.showPlan(floorSpot(d).p.id).then(() => { head(); fly(d.id); }); else fly(d.id); }

/* ---------- sheets ---------- */
function plansSheet() {
  const G = [['floor', 'Floor plans'], ['site', 'Outside'], ['elev', 'Elevations']], n = p => S.defects.filter(d => isOpen(d) && (d.plan === p.id || d.plan2 === p.id)).length, cur = S.plans.find(p => p.id === S.curPlan), views = cur ? App.planViews(cur) : [], vk = (S.view || {})[S.curPlan] || 'floor';
  const L = sheet('Plans', `${views.length > 1 ? `<h3>Layers on this plan</h3><div class="chips bare">${views.map(v => `<button class="chip" data-v="${esc(v.key)}" aria-pressed="${v.key === vk}">${esc(v.key === 'floor' ? 'Floor plan' : v.name)}</button>`).join('')}</div>` : ''}${G.map(([k, t]) => { const A = S.plans.filter(p => planKind(p) === k); return A.length ? `<h3>${t}</h3><ul class="opts">${A.map(p => `<li><button class="opt" data-p="${esc(p.id)}" aria-pressed="${p.id === S.curPlan}"><span><strong>${esc(planName(p))}</strong></span>${n(p) ? `<b class="tag them">${n(p)}</b>` : ''}</button></li>`).join('')}</ul>` : ''; }).join('')}<div class="acts">${cur && bounds(cur) ? `<button class="b" data-sheet>${S.wholeSheet ? 'Just the building' : 'Show the whole sheet'}</button>` : ''}${can.admin() ? `<button class="b" data-add>${ic('plus')}Add a plan</button>` : ''}</div>`); const ws = L.$('[data-sheet]'); if (ws) ws.onclick = () => { S.wholeSheet = !S.wholeSheet; L.shut(true); lay && (lay.dataset.k = ''); paint(); S.wholeSheet ? goTo([0, 0, 1, 1], 0) : home(); };
  L.all('[data-p]').forEach(b => b.onclick = () => { L.shut(true); F.unit = ''; toPlan(b.dataset.p); }); L.all('[data-v]').forEach(b => b.onclick = () => { S.view = S.view || {}; S.view[S.curPlan] = b.dataset.v; L.shut(true); App.showPlan(S.curPlan); }); const a = L.$('[data-add]'); if (a) a.onclick = () => { L.shut(true); import('./plans.js').then(m => m.addPlan()); };
}
function filterSheet() {
  const uq = k => [...new Set(S.defects.map(d => d[k]).filter(Boolean))].sort(nat), only = Object.keys(ONLY).filter(k => F.only === k || S.defects.some(d => isOpen(d) && ONLY[k][1](d))), R = [['unit', unitWord(), uq('unit')], ['trade', 'Trade', uq('trade')], ['sub', 'Subcontractor', uq('subcontractor')], ['resp', 'Responsible', uq('responsible')], ['by', 'Raised by', uq('source')], ['sev', sevLabel(S.project), S.project.severities.filter(s => S.defects.some(d => d.severity === s))], ['block', 'Block', uq('block'), block], ['level', 'Floor', uq('level'), floor]].filter(r => r[2].length > 1 || F[r[0]]);
  const body = () => `<ul class="set"><li><button data-ord><span>Order</span><b>${ORDER[order][0]}</b>${ic('next', 'soft')}</button></li></ul><h3>Show only</h3>${only.length ? `<div class="chips bare wrap">${only.map(k => `<button class="chip" data-only="${k}" aria-pressed="${F.only === k}">${ONLY[k][0]} <b>${S.defects.filter(d => isOpen(d) && ONLY[k][1](d)).length}</b></button>`).join('')}</div>` : ''}<ul class="set">${R.map(([k, t, , w]) => `<li><button data-k="${k}"><span>${esc(t)}</span><b class="${F[k] ? '' : 'soft'}">${esc(F[k] ? w ? w(F[k]) : F[k] : 'Any')}</b>${ic('next', 'soft')}</button></li>`).join('')}</ul>`, L = sheet('Filter', body(), { foot: `<div class="acts"><button class="b" data-clr>Clear</button><button class="b go" data-shut></button></div>` }), tick = () => { L.$('.sb').innerHTML = body(); L.$('.foot [data-shut]').textContent = `Show ${list().length}`; draw(); };
  tick(); L.$('.sb').onclick = async e => { if (e.target.closest('[data-ord]')) { const v = await pick('Order', Object.entries(ORDER).map(([v, o]) => ({ v, t: o[0] })), order); if (v) { order = v; tick(); } return; } const o = e.target.closest('[data-only]'); if (o) { F.only = F.only === o.dataset.only ? '' : o.dataset.only; return tick(); } const b = e.target.closest('[data-k]'); if (!b) return; const r = R.find(x => x[0] === b.dataset.k), v = await pick(r[1], [{ v: '', t: 'Any' }, ...r[2].map(x => ({ v: String(x), t: r[3] ? r[3](x) : String(x) }))], F[r[0]]); if (v === undefined) return; if (r[0] === 'unit') { if (v) { L.shut(true); return focusUnit(v); } F.unit = ''; } else F[r[0]] = v; tick(); }; L.$('[data-clr]').onclick = () => { F = { ...BLANK(), chip: F.chip }; tick(); };
}
/* ---------- several at once ---------- */
const endPick = () => { PICK = null; App.HOOK.only = null; draw(); };
let pickEl; function drawPick(L) {
  if (!pickEl) { pickEl = document.createElement('div'); pickEl.className = 'nx selbar'; $('def').append(pickEl); pickEl.onclick = e => { const b = e.target.closest('button'); if (!b) return; if ('all' in b.dataset) { const A = list(); PICK.size === A.length ? PICK.clear() : A.forEach(d => PICK.add(d.id)); draw(); } if ('do' in b.dataset) manySheet(); }; }
  pickEl.hidden = !PICK; if (!PICK) return; [...PICK].forEach(id => { if (!S.defects.some(d => d.id === id)) PICK.delete(id); }); pickEl.innerHTML = `<button class="b" data-all>${PICK.size === L.length ? 'Choose none' : `All ${L.length}`}</button><button class="b go" data-do ${PICK.size ? '' : 'disabled'}>${PICK.size ? `${pl(PICK.size, 'defect')}: what next?` : 'None chosen yet'}</button>`;
}
async function manySheet() {
  const A = [...PICK].map(id => S.defects.find(d => d.id === id)).filter(Boolean), n = pl(A.length, 'defect'), ed = can.edit(), rev = ed || can.inspector(), p = S.project, con0 = can.contractor();
  const R = [rev && ['accept', 'tick', 'Fixed, close them'], rev && ['back', 'undo', 'Not fixed, send them back'], con0 && ['ready', 'tick', 'They are fixed'], (ed || con0) && ['subcontractor', 'people', 'Give them to a subcontractor'], ed && ['responsible', 'people', 'Change who is responsible'], ed && ['targetDate', 'clock', 'Set the due date'], ed && ['trade', 'wrench', 'Change the trade'], ed && ['severity', 'flag', 'Change the ' + sevLabel(p).toLowerCase()], ['print', 'share', 'Print or send them']].filter(Boolean);
  const L = sheet(n, `<ul class="opts">${R.map(([k, i, t]) => `<li><button class="opt" data-k="${k}">${ic(i)}<span><strong>${esc(t)}</strong></span></button></li>`).join('')}</ul>`);
  const run = async (word, fn) => { let k = 0, ok = 0; for (const d of A) { note(`${++k} of ${A.length}`, { ms: 30000 }); if (await fn(d)) ok++; } note(ok === A.length ? `${n} ${word}` : `${ok} of ${A.length} ${word}. The rest were not saved.`, { ms: 5000 }); endPick(); };
  L.all('[data-k]').forEach(b => b.onclick = async () => { const k = b.dataset.k; L.shut(true); let v;
    if (k === 'print') { App.HOOK.only = new Set(PICK); return share(); }
    if (STEP[k]) { const need = k !== 'accept'; v = await textSheet({ accept: `Close ${n}`, back: `Send ${n} back`, ready: `${n} fixed` }[k], '', { accept: 'Anything to add? You can leave this empty.', back: 'What still needs doing?', ready: 'What was done?' }[k], { accept: 'Close them', back: 'Send them back', ready: 'Send for checking' }[k], true); if (v === undefined) return; if (need && !v) return note('Nothing was changed. A few words are needed for that.'); return run({ accept: 'closed', back: 'sent back', ready: 'sent for checking' }[k], d => step(d, { ...STEP[k], text: v })); }
    if (k === 'targetDate') v = await dateSheet('Due', ''); else if (k === 'subcontractor') v = await pick('Which subcontractor', [{ v: '', t: 'None' }, ...App.subList()], null, { free: true }); else v = await pick({ responsible: 'Responsible', trade: 'Trade', severity: sevLabel(p) }[k], { responsible: p.responsible, trade: p.trades, severity: p.severities }[k], null);
    if (v === undefined) return; let why = ''; if (needsReason(k)) { why = await textSheet('Why the change?', '', 'One line. It is kept with each one.'); if (!why) return note('Nothing was changed. A reason is needed for that one.'); } run('changed', d => change(d, { [k]: v }, why)); });
}
const share = () => import('./pages.js').then(m => m.shareSheet());
const pinQueue = () => import('./plans.js').then(m => m.pinRun(App.unpinned()));

/* ---------- what the frame asks for ---------- */
export const badges = () => { const n = S.defects.filter(d => state(d).tone === 'you').length; badge('defects', n); refreshItem(); };
export const pages = {
  defects: { view, live: true }, badges, jobOpened: () => { closeItem(); booted = ''; peek = null; PICK = null; App.HOOK.only = null; },
  link: l => { if (l.id) { const d = S.defects.find(x => x.id === l.id); if (where() !== 'defects') go('defects'); if (d) openItem(d); else note(`${l.id} was not found. It may have been deleted, or you may not have access to it.`, { ms: 7000 }); return; } if (l.unit) return show({ unit: String(l.unit) }); if (l.sub) { const m = App.subList().find(n => n.toLowerCase() === String(l.sub).toLowerCase()); show(m ? { sub: m } : { q: l.sub }); } },
};
