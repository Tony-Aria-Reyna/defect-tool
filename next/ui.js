// Small parts every screen uses: icons, pop-up layers, messages, dates.
import * as Nav from '../js/nav.js';
export const $ = id => document.getElementById(id);
export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const wide = () => innerWidth >= 1000;
export const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;

const P = {
  today: '<rect x="4" y="4.5" width="16" height="15.5" rx="2.5"/><path d="M8.5 12.2l2.6 2.6 4.6-5.2"/>', defects: '<path d="M12 21s6.5-6 6.5-11A6.5 6.5 0 0 0 5.5 10c0 5 6.5 11 6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  programme: '<path d="M4 6h8M7 11h9M11 16h6M20 4v16"/>', money: '<path d="M4 20h16M7 20v-7M12 20V6M17 20v-10"/>', record: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9.5h16M10 9.5V20"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', back: '<path d="M14.5 5L8 12l6.5 7"/>', next: '<path d="M9.5 5L16 12l-6.5 7"/>', down: '<path d="M6 9.5l6 6 6-6"/>', plus: '<path d="M12 5v14M5 12h14"/>', more: '<circle cx="5.5" cy="12" r=".9"/><circle cx="12" cy="12" r=".9"/><circle cx="18.5" cy="12" r=".9"/>',
  camera: '<path d="M4 8.5h3.2L9 6h6l1.8 2.5H20V19H4z"/><circle cx="12" cy="13.4" r="3.3"/>', photo: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 16l4.5-4.5 4 4 2.5-2.5L20 17"/><circle cx="15.5" cy="9.3" r="1.3"/>', mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>', send: '<path d="M4.5 12L20 4.5 15 20l-3.4-6.4z"/><path d="M11.6 13.6L20 4.5"/>', clip: '<path d="M19 11.5l-7.2 7.2a4.2 4.2 0 0 1-6-6L13.4 5a2.9 2.9 0 0 1 4.1 4.1l-7.4 7.4a1.5 1.5 0 0 1-2.1-2.1l6.6-6.6"/>',
  tick: '<path d="M5 12.5l4.8 4.8L19 7.5"/>', undo: '<path d="M8 5L4 9l4 4"/><path d="M4 9h9.5a5.5 5.5 0 0 1 0 11H9"/>', pin: '<path d="M12 21s6.5-6 6.5-11A6.5 6.5 0 0 0 5.5 10c0 5 6.5 11 6.5 11z"/><circle cx="12" cy="10" r="2.3"/>', edit: '<path d="M5 19l1-4L16.2 4.8a1.6 1.6 0 0 1 2.3 0l.7.7a1.6 1.6 0 0 1 0 2.3L9 18z"/>', bin: '<path d="M5 7h14M9.5 7V4.8h5V7M7 7l.8 12.5h8.4L17 7M10.3 10.5v6M13.7 10.5v6"/>', link: '<path d="M10 14a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 5.7 5.7l1-1"/>', mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M4 7l8 6 8-6"/>',
  file: '<path d="M7 3.5h7l4 4V20.5H7z"/><path d="M14 3.5V8h4"/>', share: '<path d="M12 15V4M8 7.5L12 3.8l4 3.7M5.5 12v8h13v-8"/>', in: '<path d="M12 4v11M8 11.5l4 3.7 4-3.7M5.5 16v4h13v-4"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2.4M12 18.1v2.4M3.5 12h2.4M18.1 12h2.4M6 6l1.7 1.7M16.3 16.3L18 18M18 6l-1.7 1.7M7.7 16.3L6 18"/>', people: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19c0-3.2 2.4-5 5.5-5s5.5 1.8 5.5 5M15.5 5.8a3 3 0 0 1 0 5.6M17 14.3c2.2.5 3.6 2.1 3.6 4.7"/>',
  plan: '<path d="M4 5h16v14H4zM4 12h7M11 5v9M15 19v-6h5"/>', layers: '<path d="M12 4l8.5 4.5L12 13 3.5 8.5z"/><path d="M4 13l8 4.2 8-4.2"/>', cube: '<path d="M12 3.5l7.5 4.2v8.6L12 20.5l-7.5-4.2V7.7z"/><path d="M4.7 7.8L12 12l7.3-4.2M12 12v8.4"/>', fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', filter: '<path d="M4 6h16M7 12h10M10 18h4"/>', clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>', bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 20.5h4"/>',
  shield: '<path d="M12 3.5l7 2.6v5.4c0 4.3-2.9 7.4-7 9-4.1-1.6-7-4.7-7-9V6.1z"/>', wrench: '<path d="M14.5 6.5a4 4 0 0 1 5-1l-2.6 2.6 1 1.9 1.9 1 1.2-1.2a4 4 0 0 1-5.4 4.4L9 20.7a2 2 0 0 1-2.9-2.9l6.6-6.5a4 4 0 0 1 1.8-4.8z"/>', book: '<path d="M4.5 5.5c2.6-.8 5-.6 7.5 1 2.5-1.6 4.9-1.8 7.5-1v13c-2.6-.8-5-.6-7.5 1-2.5-1.6-4.9-1.8-7.5-1zM12 6.5v13"/>', chat: '<path d="M4.5 5h15v11H11l-4.5 3.8V16h-2z"/>', flag: '<path d="M6 21V4.5h11.5L15 8.7l2.5 4.3H6"/>', walk: '<circle cx="13" cy="4.8" r="1.6"/><path d="M12.5 8.5L9 11l-.8 3M12.5 8.5l-.6 5 3 3 .7 4.5M11.9 13.5L9.5 17 6.5 20M12.5 8.5l2.7 3 2.8.6"/>', spark: '<path d="M12 4l1.7 5.3L19 11l-5.3 1.7L12 18l-1.7-5.3L5 11l5.3-1.7z"/>', home: '<path d="M4 11.5L12 4.5l8 7M6.5 10v9.5h11V10"/>', sun: '<circle cx="12" cy="12" r="3.6"/><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6L18 18M18 6l-1.4 1.4M7.4 16.6L6 18"/>', out: '<path d="M14 4.5H5.5v15H14M10 12h10M16.5 8.5L20 12l-3.5 3.5"/>', site: '<circle cx="12" cy="12" r="6.5"/><path d="M12 2.8v4M12 17.2v4M2.8 12h4M17.2 12h4"/>', qr: '<path d="M4.5 4.5h5.5v5.5H4.5zM14 4.5h5.5v5.5H14zM4.5 14h5.5v5.5H4.5zM14 14h2.5v2.5H14zM17 17h2.5v2.5H17z"/>',
};
export const ic = (n, c) => `<svg class="i${c ? ' ' + c : ''}" viewBox="0 0 24 24" aria-hidden="true">${P[n] || ''}</svg>`;

/* ---------- layers: sheets, full screens and the item drawer. They sit under the older pop-ups, which can still open on top ---------- */
const stack = [];
export function layer(kind, html, o = {}) {
  const el = document.createElement('div'); el.className = 'lay ' + kind; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); if (o.label) el.setAttribute('aria-label', o.label);
  el.innerHTML = (kind === 'sheet' || kind === 'drawer' ? '<div class="scrim" data-shut></div>' : '') + `<div class="box" tabindex="-1">${html}</div>`;
  const name = 'nx' + (stack.length + 1) + Date.now().toString(36), was = document.activeElement, L = { el, box: el.lastElementChild, name, o, dead: false };
  L.shut = quiet => { if (L.dead) return; if (!quiet && o.guard && o.guard(L) === false) { if (!Nav.isOpen(name)) Nav.open(name, L.back); return; } L.dead = true; stack.splice(stack.indexOf(L), 1); Nav.closed(name); el.classList.add('bye'); setTimeout(() => el.remove(), calm() ? 0 : 200); if (o.onShut) o.onShut(); try { was && was.isConnected && was.focus({ preventScroll: true }); } catch (e) {} };
  L.back = () => { if (o.onBack && o.onBack(L)) { Nav.open(name, L.back); return; } L.shut(); };
  L.set = h => { L.box.innerHTML = h; }; L.$ = q => L.box.querySelector(q); L.all = q => [...L.box.querySelectorAll(q)];
  el.addEventListener('click', e => { const t = e.target.closest('[data-shut]'); if (t && el.contains(t)) { e.stopPropagation(); L.shut(); } });
  $('layers').append(el); stack.push(L); Nav.open(name, L.back); requestAnimationFrame(() => { el.classList.add('in'); if (!o.noFocus) L.box.focus({ preventScroll: true }); });
  return L;
}
export const topLayer = () => stack[stack.length - 1];
// Pictures dropped on the screen or pasted go to whatever is open: the newest taker gets them
export const TAKE = []; export const taking = fn => { TAKE.push(fn); return () => { const i = TAKE.indexOf(fn); if (i >= 0) TAKE.splice(i, 1); }; };
export const shutAll = () => [...stack].reverse().forEach(l => l.shut(true));
addEventListener('keydown', e => { if (e.key !== 'Escape' || !stack.length || document.querySelector('.modal.show, #sheet.show, #sheet2.show, #mk.show, .askov, .gal, .mpop')) return; e.preventDefault(); topLayer().shut(); });
export const sheet = (title, html, o = {}) => { const L = layer('sheet', `<header class="sh"><h2>${esc(title)}</h2><button class="rnd" data-shut aria-label="Close">${ic('close')}</button></header><div class="sb">${html}</div>${o.foot ? `<footer class="foot">${o.foot}</footer>` : ''}`, { label: title, ...o }); return L; };
// A plain question with one main answer
export function askYes(title, text, yes, o = {}) { return new Promise(res => { let ok = false; const L = sheet(title, text ? `<p class="lede">${esc(text)}</p>` : '', { foot: `<div class="acts"><button class="b" data-shut>${esc(o.no || 'Cancel')}</button><button class="b ${o.warn ? 'warn' : 'go'}" data-y>${esc(yes)}</button></div>`, onShut: () => res(ok) }); L.$('[data-y]').onclick = () => { ok = true; L.shut(true); }; }); }
// Pick one from a list, with a search box when the list is long
export function pick(title, list, cur, o = {}) {
  return new Promise(res => { let ans; const items = list.map(x => typeof x === 'string' ? { v: x, t: x } : x);
    const row = (x, i) => `<li><button class="opt" data-i="${i}" aria-pressed="${x.v === cur}">${x.html || `<span><strong>${esc(x.t)}</strong>${x.s ? `<small>${esc(x.s)}</small>` : ''}</span>`}${x.v === cur ? ic('tick') : ''}</button></li>`;
    const L = sheet(title, `${items.length > 9 || o.free ? `<div class="pad0"><input type="search" class="q" placeholder="${o.free ? 'Type to search or add' : 'Search'}" aria-label="Search"></div>` : ''}<ul class="opts">${items.map(row).join('')}</ul>${o.free ? '<div class="addnew"></div>' : ''}`, { onShut: () => res(ans) });
    const q = L.$('.q'), done = v => { ans = v; L.shut(true); };
    L.$('.opts').onclick = e => { const b = e.target.closest('[data-i]'); if (b) done(items[+b.dataset.i].v); };
    if (q) q.oninput = () => { const t = q.value.trim().toLowerCase(); L.all('.opts li').forEach((li, i) => { li.hidden = !!t && !(items[i].t + ' ' + (items[i].s || '')).toLowerCase().includes(t); }); if (o.free) { const n = q.value.trim(), has = items.some(x => x.t.toLowerCase() === n.toLowerCase()); L.$('.addnew').innerHTML = n && !has ? `<button class="opt" data-new><span><strong>Use “${esc(n)}”</strong></span>${ic('plus')}</button>` : ''; const b = L.$('[data-new]'); if (b) b.onclick = () => done(n); } };
    if (q && wide()) setTimeout(() => q.focus(), 60); });
}
let noteT; export function note(msg, o = {}) { const n = $('note'); clearTimeout(noteT); n.innerHTML = `<span>${esc(msg)}</span>${o.act ? `<button>${esc(o.act)}</button>` : ''}`; n.classList.add('on'); if (o.act) n.querySelector('button').onclick = () => { n.classList.remove('on'); o.go(); }; noteT = setTimeout(() => n.classList.remove('on'), o.ms || 3600); }

/* ---------- words and dates ---------- */
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const D = iso => { const s = String(iso || ''); const d = s.length > 10 ? new Date(s) : new Date(s + 'T00:00'); return isNaN(d) ? null : d; };
export const isoDay = t => { const d = D(t); return d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : ''; };
export const daysTo = iso => { const d = D(isoDay(iso)); return d ? Math.round((d - D(today())) / 864e5) : null; };
export const fmt = (iso, o) => { const d = D(iso); return d ? d.toLocaleDateString('en-NZ', o) : ''; };
export const dm = iso => { const d = D(iso); if (!d) return ''; return fmt(iso, d.getFullYear() === new Date().getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: '2-digit' }); };
export const dmy = iso => fmt(iso, { day: 'numeric', month: 'long', year: 'numeric' });
export const wdm = iso => fmt(iso, { weekday: 'short', day: 'numeric', month: 'short' });
export const ago = iso => { const n = daysTo(iso); return n == null ? '' : n === 0 ? 'today' : n === -1 ? 'yesterday' : n < 0 ? (n > -14 ? -n + ' days ago' : 'on ' + dm(iso)) : n === 1 ? 'tomorrow' : 'in ' + n + ' days'; };
export const pl = (n, w, ws) => `${n.toLocaleString('en-NZ')} ${n === 1 ? w : ws || w + 's'}`;
export const money = (n, c) => (n < 0 ? '-' : '') + '$' + Math.abs(+n || 0).toLocaleString('en-NZ', c ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 });
export const mil = n => { const a = Math.abs(n), s = n < 0 ? '-$' : '$'; return a >= 1e6 ? s + (a / 1e6).toFixed(a >= 1e7 ? 1 : 2) + 'm' : a >= 1e3 ? s + Math.round(a / 1e3) + 'k' : s + Math.round(a); };
export const nat = (a, b) => String(a).localeCompare(String(b), 'en', { numeric: true, sensitivity: 'base' });
export const first = s => String(s || '').trim().split(/\s+/)[0] || '';
