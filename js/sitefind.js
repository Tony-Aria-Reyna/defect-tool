// Site finder: council-owned (and other) sites that are, or may soon be, for sale, screened for a client with Yes / Check first / No
// and the reasons why. Each site shows whether it is still available, its zoning, price information, listing links and a map of the
// public transport, shops and health services around it. For new-development projects only (Project settings > Site finder).
// Kept in the project's "sites" collection, which the rules open to admins and editors only: it holds views on more than one client.
import { S, can } from './state.js';
import { $, esc, toast, modal, closeModal, busy, confirmBox, uid, todayISO, nzDate, loadScript, download, stamp, safeName } from './util.js';

export const COLL = 'sites', SET_ID = '_settings';
export const isOn = p => !!p && (p.siteFinder === true || (p.siteFinder == null && /new development/i.test(p.name || '')));
const all = () => ((S.fm && S.fm.sites) || []).filter(x => x.id !== SET_ID);
const cfg = () => ({ min: { h: 1500, o: 800 }, ...(((S.fm && S.fm.sites) || []).find(x => x.id === SET_ID) || {}) });
const save = o => S.store.saveItem(S.project.id, COLL, { ...o, updated: new Date().toISOString(), updatedBy: S.user.email });

const AV = { sale: ['Still for sale', 'ok'], unsure: ['Deadline passed, no result found', 'warn'], coming: ['Not on the market yet', 'info'], contract: ['Under contract', 'bad'], sold: ['Sold', 'bad'] };
const AVO = { sale: 0, unsure: 1, coming: 2, contract: 3, sold: 4 };
const TABS = [['todo', 'To decide'], ['yes', 'Yes'], ['check', 'Check first'], ['no', 'No'], ['gone', 'Gone']];
const LB = { yes: 'Yes', check: 'Check first', no: 'No' }, ASK = { yes: 'Why is this a good site?', check: 'What needs checking?', no: 'Why not?' };
const WHY = {
  yes: ['Right size', 'Good zoning', 'Close to public transport', 'Close to shops and health services', 'Flat and easy to access', 'Consent already in place', 'Near an existing village', 'Early enough to get in first'],
  check: ['Is it still for sale?', 'Who owns it on the title?', 'What is the walking route like?', 'What is the zoning?', 'What is the size?', 'Is there a flood or ground risk?', 'What is the price?', 'Is it open to other buyers?'],
  no: ['Too small', 'Wrong zoning', 'Too far from transport or shops', 'Already sold', 'Too steep or hard to access', 'Flood or ground risk', 'Too expensive', 'Reserve status or local opposition', 'Former owner gets first offer', 'Does not suit older residents'],
};
const TESTS = [['size', 'Size'], ['zone', 'Zoning'], ['loc', 'Location'], ['ground', 'Ground']];
const RES = { pass: ['Passes', 'ok'], fail: ['Fails', 'bad'], ask: ['Unknown', 'warn'] };
const V = { cl: 'h', tab: 'todo', q: '', open: null };
const clients = () => ({ h: (S.project.siteClient || 'Haumaru Housing'), o: 'Other clients' });
const money = n => '$' + Number(n).toLocaleString('en-NZ'), m2 = n => Number(n).toLocaleString('en-NZ') + ' m²';
const link = (u, t, cls) => /^https:\/\//.test(u || '') ? `<a href="${esc(u)}" target="_blank" rel="noopener"${cls ? ` class="${cls}"` : ''}>${esc(t)}</a>` : esc(t);
const gm = (t, l) => link('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(t + ', Auckland, New Zealand'), l);

const gone = s => s.avail === 'sold' || s.avail === 'contract' || (s.check || {}).owner === 'new';
const decOf = s => (s.dec || {})[V.cl];
const where = s => gone(s) ? 'gone' : decOf(s) ? decOf(s).v : 'todo';
function tests(s) {
  const t = (s.tests || {})[V.cl] || {}, min = cfg().min[V.cl] || 0;
  const size = s.area ? [s.area >= min ? 'pass' : 'fail', `${m2(s.area)}; smallest wanted is ${m2(min)}`] : ['ask', s.sizeNote || 'Not published'];
  return { size, zone: t.zone || ['ask', 'Not known'], loc: t.loc || ['ask', 'Not mapped yet'], ground: t.ground || ['ask', 'Not checked'] };
}
// the answer the four tests point to, with the reasons already ticked
function suggest(s) {
  const t = tests(s), f = TESTS.filter(([k]) => t[k][0] === 'fail'), a = TESTS.filter(([k]) => t[k][0] === 'ask');
  if (f.length) return ['no', f.map(([k]) => ({ size: 'Too small', zone: 'Wrong zoning', loc: 'Too far from transport or shops', ground: 'Too steep or hard to access' })[k])];
  const r = []; if (s.avail === 'unsure') r.push('Is it still for sale?'); if (s.avail === 'coming') r.push('Is it open to other buyers?');
  a.forEach(([k]) => r.push({ size: 'What is the size?', zone: 'What is the zoning?', loc: 'What is the walking route like?', ground: 'Is there a flood or ground risk?' }[k]));
  return r.length ? ['check', r] : ['yes', ['Right size', 'Good zoning']];
}
const match = s => !V.q || [s.name, s.zoning, s.notes, s.availNote].join(' ').toLowerCase().includes(V.q);
const shown = () => all().filter(s => match(s) && (where(s) === V.tab || s.id === V.open)).sort((a, b) => (AVO[a.avail] ?? 9) - (AVO[b.avail] ?? 9) || String(a.name).localeCompare(b.name));

function card(s) {
  const d = decOf(s), g = gone(s), [sv, sr] = suggest(s), T = tests(s), k = s.check || {}, av = AV[s.avail] || ['', 'grey'];
  const fact = (l, v) => `<div><dt>${l}</dt><dd>${esc(v)}</dd></div>`;
  return `<article class="sfc" data-id="${esc(s.id)}"><div class="sfh"><h3>${esc(s.name)}</h3><span class="st st-${av[1]}">${esc(av[0])}</span></div>
  <p class="sfl">${(s.listings || []).length ? 'View the listing: ' + s.listings.map(l => link(l.u, l.t, 'btn2 sm')).join(' ') : g ? '' : '<span class="muted">No listing found yet</span>'} ${s.lat ? `<button class="btn2 sm go" data-map>🗺 Map: transport and shops</button>` : ''}</p>
  <dl class="sff">${fact('Is it still available?', s.availNote || '')}${fact('Owner', k.owner === 'council' ? 'Council, confirmed on the title' : k.owner === 'new' ? 'New owner, confirmed on the title' : s.owner || 'Not known')}${fact('Last recorded sale', s.lastSale || 'None found')}${fact('Zoning', s.zoning || 'Not known')}${g ? '' : fact('Asking price', s.ask || 'Not published')}${fact('Council valuation, 2024', s.cv ? money(s.cv) + (s.area ? ` (${money(Math.round(s.cv / s.area))} per m²)` : '') : s.priceNote || 'Not found')}${g && (s.area || s.sizeNote) ? fact('Size', s.area ? m2(s.area) : s.sizeNote) : ''}</dl>
  ${g ? '' : `<ul class="sft">${TESTS.map(([key, l]) => `<li><b>${l}</b><span class="st st-${RES[T[key][0]][1]}">${RES[T[key][0]][0]}</span><span>${esc(T[key][1])}</span></li>`).join('')}</ul>
  <p class="sfs"><b>Suggested: ${LB[sv]}.</b> ${esc(sr.join(' · '))}</p>
  <div class="sfd">${['yes', 'check', 'no'].map(v => `<button class="sf-${v} ${d && d.v === v ? 'on' : ''}" data-v="${v}">${LB[v]}</button>`).join('')}</div>
  ${d ? `<div class="sfw"><p><b>${ASK[d.v]}</b>${d.by ? ` <span class="muted small">${esc(d.by)} · ${esc(nzDate(d.at))}</span>` : ''}</p><div class="sfr">${WHY[d.v].map(r => `<button class="mini ${(d.reasons || []).includes(r) ? 'on' : ''}" data-r="${esc(r)}">${esc(r)}</button>`).join('')}</div><textarea data-note placeholder="Anything else (optional)">${esc(d.note || '')}</textarea><div class="sfb">${V.open === s.id ? '<button class="btn2 sm go" data-done>Done</button>' : ''}<button class="btn2 sm" data-undo>Clear decision</button></div></div>` : ''}`}
  <details><summary>Sources, title check and notes</summary><div class="sfm">${s.notes ? `<p>${esc(s.notes)}</p>` : ''}${(s.links || []).length ? `<p>${s.links.map(l => link(l.u, l.t)).join(' · ')}</p>` : ''}
  <label>Title check: <select data-own><option value="">Not checked yet</option><option value="council" ${k.owner === 'council' ? 'selected' : ''}>Council still owns it</option><option value="new" ${k.owner === 'new' ? 'selected' : ''}>New owner: move to Gone</option></select></label>
  <p>${link('https://lrs.linz.govt.nz/search/', 'Order the title from LINZ')} · ${link('https://www.aucklandcouncil.govt.nz/en/property-rates-valuations.html', 'Council valuation search')} · ${gm(s.name, 'Open in Google Maps')}</p>
  <p class="muted small">Last checked ${esc(nzDate(s.checked || ''))}${s.pinNote ? ' · ' + esc(s.pinNote) : ''} <button class="mini" data-edit>✎ Edit details</button></p></div></details></article>`;
}

let scan = null;   // the latest council scan shipped with the app (data/council-sites.json)
const KEEP = ['dec', 'check', 'near', 'nearAt', 'locked', 'updated', 'updatedBy', 'id'];
function scanDiff() {
  if (!scan) return { nu: [], ch: [] }; const by = Object.fromEntries(all().map(s => [s.id, s])), nu = [], ch = [];
  scan.sites.forEach(n => { const e = by[n.id]; if (!e) return nu.push(n); const lock = e.locked || []; if (Object.keys(n).some(k => !KEEP.includes(k) && !lock.includes(k) && JSON.stringify(n[k]) !== JSON.stringify(e[k]))) ch.push(n); });
  return { nu, ch };
}
async function loadScan() { if (scan) return; try { const r = await fetch('data/council-sites.json', { cache: 'no-cache' }); if (r.ok) { scan = await r.json(); if ($('sfList')) view(); } } catch (e) { console.warn('scan', e); } }
async function bringIn() {
  const { nu, ch } = scanDiff(), by = Object.fromEntries(all().map(s => [s.id, s])), now = new Date().toISOString();
  const merged = [...nu, ...ch].map(n => { const e = by[n.id] || {}, o = { ...e, ...n }; (e.locked || []).forEach(k => { o[k] = e[k]; }); return { ...o, updated: now, updatedBy: S.user.email }; });
  const b = busy('Bringing in the scan…'); try { await S.store.bulkSave(S.project.id, COLL, merged); toast(`${nu.length} new and ${ch.length} updated. Your decisions are unchanged.`, 6000); } catch (e) { toast('Could not bring it in: ' + e.message, 7000); } b.done();
}

export function view() {
  loadScan(); const L = all(), n = {}; L.forEach(s => { const w = where(s); n[w] = (n[w] || 0) + 1; });
  const live = L.length - (n.gone || 0), C = clients(), { nu, ch } = scanDiff(), list = shown();
  const keepOpen = new Set([...document.querySelectorAll('#sfList details[open]')].map(x => x.closest('.sfc').dataset.id)), sy = $('sfList') ? $('fmView').scrollTop : 0;
  $('fmView').innerHTML = `<div class="fbar"><h2>Site finder</h2><span class="seg sfseg">${Object.entries(C).map(([k, l]) => `<button data-cl="${k}" class="${V.cl === k ? 'on' : ''}">For ${esc(l)}</button>`).join('')}</span>
    <input type="search" id="sfQ" placeholder="Search sites" value="${esc(V.q)}"><label class="small muted">Smallest site <input id="sfMin" type="number" min="0" step="50" value="${cfg().min[V.cl]}" style="width:84px;padding:6px;border:1px solid var(--line);border-radius:6px"> m²</label>
    <span class="sp"></span><button class="btn2" id="sfAdd">＋ Add a site</button><button class="btn2" id="sfXls">⬇ List (CSV)</button></div>
  <p class="note sfsum">${L.length ? `${live} of ${L.length} sites may still be available. ${n.todo || 0} to decide for ${esc(C[V.cl])}.` : 'No sites yet.'}${scan ? ` <span class="muted">Latest council scan: ${esc(nzDate(scan.scan))}.</span>` : ''}</p>
  ${nu.length + ch.length ? `<div class="fmwarn"><b>The latest council scan has ${nu.length} new and ${ch.length} updated site${nu.length + ch.length === 1 ? '' : 's'}.</b><span>Your decisions and notes are kept.</span><button class="btn2 go" id="sfScan">Bring them in</button></div>` : ''}
  <div class="sftabs">${TABS.map(([k, l]) => `<button class="${V.tab === k ? 'on' : ''}" data-t="${k}">${l} <b>${n[k] || 0}</b></button>`).join('')}</div>
  <div id="sfList">${list.length ? list.map(card).join('') : `<p class="muted" style="padding:24px 0">${V.q ? 'No sites match that search.' : { todo: 'Nothing left to decide for this client.', yes: 'No sites marked Yes yet.', check: 'Nothing waiting on a check.', no: 'No sites ruled out yet.', gone: 'No sold sites.' }[V.tab]}</p>`}</div>`;
  keepOpen.forEach(id => { const c = document.querySelector(`.sfc[data-id="${CSS.escape(id)}"] details`); if (c) c.open = true; }); $('fmView').scrollTop = sy;
  document.querySelectorAll('[data-cl]').forEach(b => b.onclick = () => { V.cl = b.dataset.cl; V.open = null; view(); });
  document.querySelectorAll('.sftabs [data-t]').forEach(b => b.onclick = () => { V.tab = b.dataset.t; V.open = null; view(); });
  $('sfQ').oninput = e => { V.q = e.target.value.trim().toLowerCase(); const p = e.target.selectionStart; view(); $('sfQ').focus(); $('sfQ').setSelectionRange(p, p); };
  $('sfMin').onchange = e => { const c = cfg(); save({ ...c, id: SET_ID, min: { ...c.min, [V.cl]: Math.max(0, +e.target.value || 0) } }); };
  $('sfAdd').onclick = () => edit(null); $('sfXls').onclick = exportCsv; if ($('sfScan')) $('sfScan').onclick = bringIn;
  const L2 = $('sfList'), site = el => all().find(x => x.id === el.closest('.sfc').dataset.id);
  const setDec = (s, d) => { const dec = { ...(s.dec || {}) }; if (d) dec[V.cl] = { ...d, by: S.user.email, at: new Date().toISOString() }; else delete dec[V.cl]; s.dec = dec; save(s).catch(e => toast('That change did not save: ' + e.message, 6000)); view(); };
  L2.onclick = e => { const b = e.target.closest('button'); if (!b || !b.closest('.sfc')) return; const s = site(b), d = decOf(s);
    if (b.dataset.v) { if (d && d.v === b.dataset.v) return; const [v, r] = suggest(s); V.open = s.id; setDec(s, { v: b.dataset.v, reasons: v === b.dataset.v && v !== 'yes' ? r : [], note: (d && d.note) || '' }); }
    else if (b.dataset.r && d) { const r = d.reasons || []; setDec(s, { ...d, reasons: r.includes(b.dataset.r) ? r.filter(x => x !== b.dataset.r) : [...r, b.dataset.r] }); }
    else if ('done' in b.dataset) { V.open = null; view(); } else if ('undo' in b.dataset) { V.open = null; setDec(s, null); }
    else if ('map' in b.dataset) openMap(s); else if ('edit' in b.dataset) edit(s); };
  L2.onchange = e => { if (!e.target.closest('.sfc')) return; const s = site(e.target);
    if (e.target.matches('[data-note]')) { const d = decOf(s); if (d) setDec(s, { ...d, note: e.target.value }); }
    if (e.target.matches('[data-own]')) { s.check = e.target.value ? { owner: e.target.value, by: S.user.email, at: new Date().toISOString() } : null; save(s); view(); } };
}

function exportCsv() {
  const c = x => '"' + String(x ?? '').replace(/"/g, '""').replace(/\s+/g, ' ') + '"', C = clients();
  const rows = [['Site', 'Decision for ' + C[V.cl], 'Reasons', 'Notes', 'Availability', 'Last recorded sale', 'Size', 'Zoning', 'Asking price', 'Council valuation 2024', 'Listings'], ...shown().map(s => { const d = decOf(s); return [s.name, gone(s) ? 'Gone' : d ? LB[d.v] : 'To decide', (d && d.reasons || []).join('; '), d && d.note, (AV[s.avail] || [''])[0] + '. ' + (s.availNote || ''), s.lastSale, s.area ? s.area + ' m2' : s.sizeNote, s.zoning, s.ask, s.cv ? money(s.cv) : s.priceNote, (s.listings || []).map(l => l.u).join(' ')]; })];
  download(new Blob(['﻿' + rows.map(r => r.map(c).join(',')).join('\r\n')], { type: 'text/csv' }), `${safeName(S.project.name)} - sites - ${TABS.find(t => t[0] === V.tab)[1]} - ${stamp()}.csv`);
}

/* ---------- add or correct a site by hand; fields changed here are not overwritten by later scans ---------- */
const EF = [['name', 'Address or name'], ['avail', 'Availability'], ['availNote', 'Evidence it is (or is not) available'], ['area', 'Size (m²)'], ['zoning', 'Zoning'], ['ask', 'Asking price or sale method'], ['cv', 'Council valuation 2024 ($)'], ['lastSale', 'Last recorded sale'], ['owner', 'Owner'], ['notes', 'Notes'], ['listing', 'Listing link (https://…)']];
function edit(s) {
  const isNew = !s, o = s || { avail: 'sale' };
  modal(`<h2>${isNew ? 'Add a site' : 'Edit details'}</h2><div class="grid">${EF.map(([k, l]) => k === 'avail' ? `<label class="f">${l}<select id="se_avail">${Object.entries(AV).map(([v, [t]]) => `<option value="${v}" ${o.avail === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : k === 'listing' ? (isNew ? `<label class="f full">${l}<input id="se_listing"></label>` : '') : `<label class="f ${['name', 'availNote', 'notes', 'zoning'].includes(k) ? 'full' : ''}">${l}<input id="se_${k}" ${k === 'area' || k === 'cv' ? 'type="number" min="0"' : ''} value="${esc(o[k] ?? '')}"></label>`).join('')}</div>
  <p class="note">${isNew ? 'The pin is placed from the address when you save. ' : ''}What you change here is kept when a later council scan comes in.</p>
  <div class="mact">${isNew ? '' : '<button class="btn2" id="seDel" style="color:#a32222">Delete</button>'}<span class="sp"></span><button class="btn2" id="seX">Cancel</button><button class="btn2 go" id="seOk">Save</button></div>`);
  $('seX').onclick = closeModal;
  if ($('seDel')) $('seDel').onclick = async () => { if (!(await confirmBox(`Delete ${o.name}? Its decisions go too. If it is in the council scan it will be offered again.`, 'Delete'))) return; await S.store.deleteItem(S.project.id, COLL, o.id); closeModal(); };
  $('seOk').onclick = async () => {
    const n = { ...o }, lock = new Set(o.locked || []);
    EF.forEach(([k]) => { if (k === 'listing') return; let v = $('se_' + k).value.trim(); if (k === 'area' || k === 'cv') v = v ? +v : null; if ((o[k] ?? '') !== (v ?? '')) { lock.add(k); if (v === null || v === '') delete n[k]; else n[k] = v; } });
    if (!n.name) return toast('Give the site an address or name');
    if (isNew) { n.id = uid(); n.checked = todayISO(); n.manual = true; const u = ($('se_listing').value || '').trim(); if (/^https:\/\//.test(u)) n.listings = [{ t: 'Listing', u }];
      const b = busy('Finding the address…'); try { const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=nz&q=' + encodeURIComponent(n.name + ', Auckland'), { headers: { 'Accept-Language': 'en-NZ' } }).then(x => x.json()); if (r[0]) { n.lat = +(+r[0].lat).toFixed(5); n.lng = +(+r[0].lon).toFixed(5); } } catch (e) {} b.done(); }
    else n.locked = [...lock];
    try { await save(n); closeModal(); } catch (e) { toast('Could not save: ' + e.message, 6000); }
  };
}

/* ---------- the map: the site, 400 m and 800 m rings, and the public transport, shops and health services around it ---------- */
const PLACE = { train: ['Train station', '#1565C0', '🚆'], bus: ['Bus stop', '#E65100', '🚌'], shops: ['Supermarket or grocer', '#6A1B9A', '🛒'], medical: ['Medical centre', '#D32F2F', '✚'], pharmacy: ['Pharmacy', '#2E7D32', '💊'] };
const BASES = { street: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png', '© OpenStreetMap contributors'], aerial: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', 'Imagery © Esri, Maxar, Earthstar Geographics'] };
const AT = 'https://services2.arcgis.com/JkPEgZJGxhSjYOo0/arcgis/rest/services/';
const hav = (a, b) => { const p = Math.PI / 180, x = Math.sin((b[0] - a[0]) * p / 2) ** 2 + Math.cos(a[0] * p) * Math.cos(b[0] * p) * Math.sin((b[1] - a[1]) * p / 2) ** 2; return Math.round(12742000 * Math.asin(Math.sqrt(x))); };
const far = m => m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
const wait = ms => new Promise(r => setTimeout(r, ms));
async function findNear(s, say) {
  const c = [s.lat, s.lng], out = [], get = (u, ms = 15000) => { const a = new AbortController(); setTimeout(() => a.abort(), ms); return fetch(u, { signal: a.signal, headers: { 'Accept-Language': 'en-NZ' } }).then(r => r.json()); };
  const at = async (svc, dist, t) => { const j = await get(AT + svc + '/FeatureServer/0/query?' + new URLSearchParams({ f: 'json', geometry: s.lng + ',' + s.lat, geometryType: 'esriGeometryPoint', inSR: '4326', outSR: '4326', distance: dist, units: 'esriSRUnit_Meter', outFields: 'STOPNAME,STOPCODE' })); (j.features || []).forEach(f => out.push({ t, name: f.attributes.STOPNAME + (t === 'bus' && f.attributes.STOPCODE ? ' (stop ' + f.attributes.STOPCODE + ')' : ''), lat: +f.geometry.y.toFixed(5), lng: +f.geometry.x.toFixed(5) })); };
  const miss = [];
  say('Finding bus stops and train stations…'); try { await at('BusService', 800, 'bus'); await at('TrainService', 2500, 'train'); } catch (e) { miss.push('public transport'); }
  const d = 0.014, vb = [s.lng - d, s.lat + d * 0.8, s.lng + d, s.lat - d * 0.8].map(v => v.toFixed(4)).join(',');
  for (const [t, q] of [['shops', 'supermarket'], ['medical', 'doctors'], ['pharmacy', 'pharmacy']]) { say(`Finding ${PLACE[t][0].toLowerCase()}s…`);
    try { const r = await get(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=10&bounded=1&viewbox=${vb}&q=${encodeURIComponent(q)}`); r.filter(x => x.name).forEach(x => out.push({ t, name: x.name, lat: +(+x.lat).toFixed(5), lng: +(+x.lon).toFixed(5) })); } catch (e) { miss.push(PLACE[t][0].toLowerCase() + 's'); }
    await wait(1100); }   // the place search asks for no more than one request a second
  const seen = new Set(), near = out.map(p => ({ ...p, m: hav(c, [p.lat, p.lng]) })).sort((a, b) => a.m - b.m).filter(p => { const k = p.t + '|' + p.name.replace(/ \d+$| \(stop.*$/, ''); if (seen.has(k)) return false; seen.add(k); return true; });
  const keep = []; Object.keys(PLACE).forEach(t => keep.push(...near.filter(p => p.t === t).slice(0, t === 'bus' ? 6 : 4)));
  return { near: keep, busIn400: out.filter(p => p.t === 'bus' && hav(c, [p.lat, p.lng]) <= 400).length, miss };
}
let map = null;
async function openMap(s) {
  if (!window.L) { if (!document.querySelector('link[data-lf]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'lib/leaflet/leaflet.css'; l.dataset.lf = 1; document.head.appendChild(l); } await loadScript('lib/leaflet/leaflet.js'); }
  const L = window.L; let base = 'street', tile = null, layer = null;
  modal(`<h2>${esc(s.name)}</h2><div class="fbar"><span class="seg sfseg"><button data-b="street" class="on">Street</button><button data-b="aerial">Aerial</button></span><span class="muted small">Rings are 400 m and 800 m from the site, in a straight line.</span><span class="sp"></span><button class="btn2 go" id="smFind">🔎 ${s.near ? 'Refresh' : 'Find'} what is nearby</button><button class="btn2" id="smPrint">🖶 Print</button><button class="btn2" id="smX">Close</button></div>
  <div id="sfMapWrap"><div id="sfMap"></div><aside id="sfNear"></aside></div><p class="note" id="sfMapNote"></p>`, true);
  $('smX').onclick = () => { closeModal(); }; $('smPrint').onclick = () => { document.body.classList.add('sfprint'); const off = () => { document.body.classList.remove('sfprint'); removeEventListener('afterprint', off); }; addEventListener('afterprint', off); print(); };
  if (map) { try { map.remove(); } catch (e) {} } const c = [s.lat, s.lng];
  map = L.map('sfMap', { zoomSnap: 0.25, attributionControl: true }).setView(c, 15.5);
  const setBase = b => { base = b; if (tile) tile.remove(); tile = L.tileLayer(BASES[b][0], { maxZoom: 20, maxNativeZoom: 19, attribution: BASES[b][1], crossOrigin: true }).addTo(map); tile.bringToBack(); document.querySelectorAll('[data-b]').forEach(x => x.classList.toggle('on', x.dataset.b === b)); };
  setBase('street'); document.querySelectorAll('[data-b]').forEach(x => x.onclick = () => setBase(x.dataset.b));
  [800, 400].forEach(r => L.circle(c, { radius: r, color: '#011C35', weight: 1.5, dashArray: r === 800 ? '6 6' : null, fillOpacity: r === 400 ? 0.05 : 0.02 }).addTo(map).bindTooltip(r + ' m', { permanent: true, direction: 'top', className: 'sfring', offset: [0, -4] }));
  const pin = (ll, html, col, title) => L.marker(ll, { icon: L.divIcon({ className: '', html: `<span class="sfpin" style="background:${col}">${html}</span>`, iconSize: [26, 26], iconAnchor: [13, 13] }), title });
  pin(c, '★', '#011C35', s.name).addTo(map).setZIndexOffset(1000);
  const paint = () => { if (layer) layer.remove(); layer = L.layerGroup().addTo(map); const N = s.near || [];
    N.forEach((p, i) => pin([p.lat, p.lng], i + 1, PLACE[p.t][1], p.name).bindTooltip(`${i + 1}. ${esc(p.name)} · ${far(p.m)}`).addTo(layer));
    if (N.length) map.fitBounds(L.latLngBounds([c, ...N.filter(p => p.m <= 1200).map(p => [p.lat, p.lng])]).pad(0.12), { maxZoom: 17 });
    $('sfNear').innerHTML = N.length ? Object.entries(PLACE).map(([t, [l, col, sym]]) => { const G = N.map((p, i) => ({ ...p, i })).filter(p => p.t === t); return `<h4><span class="sfpin" style="background:${col}">${sym}</span> ${l}</h4>${G.length ? G.map(p => `<div class="sfn"><b>${p.i + 1}</b><span>${esc(p.name)}</span><span class="st st-${p.m <= 400 ? 'ok' : p.m <= 800 ? 'warn' : 'grey'}">${far(p.m)}</span></div>`).join('') : '<p class="muted small">None found nearby</p>'}`; }).join('') + (s.nearAt ? `<p class="muted small">Found ${esc(nzDate(s.nearAt))}. ${s.busIn400 != null ? s.busIn400 + ' bus stop' + (s.busIn400 === 1 ? '' : 's') + ' within 400 m. ' : ''}Bus and train from Auckland Transport; other places from OpenStreetMap, which can miss some.</p>` : '') : '<p class="muted">Press “Find what is nearby” to mark the bus stops, train stations, supermarkets, medical centres and pharmacies around this site.</p>'; };
  paint(); setTimeout(() => { if (!$('sfMap')) return; map.invalidateSize(); if (!(s.near || []).length) map.setView(c, 15.5); else paint(); }, 150);
  $('sfMapNote').textContent = s.pinNote || '';
  $('smFind').onclick = async () => { const bt = $('smFind'); bt.disabled = true; try { const r = await findNear(s, m => { bt.textContent = m; }); if (!r.near.length && r.miss.length) toast('The map services did not answer. Try again shortly.', 6000); else { s.near = r.near; s.busIn400 = r.busIn400; s.nearAt = todayISO(); await save(s); if (r.miss.length) toast('Could not get: ' + r.miss.join(', ') + '. The rest is shown.', 7000); } } catch (e) { toast('Could not find places: ' + e.message, 6000); } if ($('smFind')) { bt.disabled = false; bt.textContent = '🔎 Refresh what is nearby'; paint(); } };
}
