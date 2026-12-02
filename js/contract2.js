// Contract section, second part: the registers that let a claim be tested against the record.
//   Delay events   who caused what, when, on which activity; shows concurrent delay on each claim
//   Programme      each programme the contractor issues, compared activity by activity with the baseline
//   Weather        daily rainfall against the contract's test and the programme's weather allowance
//   Variations     variation price requests with their response dates and the time effect stated
//   Obligations    what the contract requires of each party, checked month by month
//   Intake         drop a document or email; proposed register entries are approved one by one
//   Letters and the evidence pack are written from the registers.
// Admins only, like the rest of the section (see contract.js and firestore.rules).
import { S } from './state.js';
import { $, esc, toast, modal, closeModal, busy, confirmBox, uid, todayISO, nzDate, natural, download, loadScript } from './util.js';
import { aiCall } from './ai.js';
import * as FT from './filetext.js';
import { isWD, isoOf, addWD } from './workdays.js';
import { COLL, all, of, cfg, save, nextRef, form, read, editor, body, st, outBox, plus, gap, money, W, wdc, rowClick, F, view, goTab, clocks, exposure, infoState, infoOpen, isOwed, needOf, dateOf, csvRows, chaseText, timeLive, costGround, actOpen, decOpen, STAGES, ACT_ST, TIME_TYPES, safeUrl } from './contract.js';

const today = () => todayISO();
const refs = v => String(v || '').split(/[,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean);
// "NOD #4", "nod 4" and "#4" all cite the same item
const key = r => String(r || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
export const cites = (list, ref) => { const k = key(ref), n = (/(\d+)\s*$/.exec(ref || '') || [])[1]; return refs(list).some(x => key(x) === k || (n && key(x) === n)); };

/* ---------------------------------------------------------------- delay events and concurrency */
export const CAUSES = ['Contractor', "Principal's side", 'Neutral'];
const CATS = ['Procurement or supply', 'Rework or defective work', 'Resourcing', 'Sequencing or planning', 'Health and safety', 'Late information', 'Change by the Principal', 'Access or site', 'Weather', 'Authority or utility', 'Other'];
const causeCls = c => c === 'Contractor' ? 'bad' : c === 'Neutral' ? 'grey' : 'info';
// the Working Days an event covers (an event with no end date is still running)
export function wdSet(from, to, end = today()) {
  const out = new Set(); if (!from) return out; const c = wdc(), last = to || end; let d = new Date(from + 'T00:00'), n = 0;
  while (isoOf(d) <= last && n++ < 1500) { const i = isoOf(d); if (isWD(i, c)) out.add(i); d.setDate(d.getDate() + 1); }
  return out;
}
// For one notice or claim: the Working Days covered by events on each side, and the days where both were running.
export function concurrency(t, end = today()) {
  const E = of('delay').filter(d => cites(d.timeRefs, t.ref)), exc = new Set(), inexc = new Set();
  E.forEach(d => wdSet(d.from, d.to, end).forEach(x => (d.cause === 'Contractor' ? inexc : exc).add(x)));
  const both = [...exc].filter(x => inexc.has(x)).length;
  return { events: E, exc: exc.size, inexc: inexc.size, both, excOnly: exc.size - both };
}
export function concHtml(t) {
  const c = concurrency(t); if (!c.events.length) return `<div class="cclk">${st('Record', 'grey')} No delay events are linked to this item yet. Log what happened on both sides so concurrent delay can be shown.</div>`;
  return `<div class="cclk">${st('Record', c.both ? 'warn' : 'grey')} ${c.events.length} delay events linked: ${W(c.exc)} with a cause on the Principal's side or neutral, ${W(c.inexc)} with a cause on the Contractor's side, ${W(c.both)} where both were running.${cfg().concurrent && costGround(t) && c.both ? ` On the record, time-related Cost would run for ${W(c.excOnly)} of the ${c.exc}.` : ''}</div>`;
}
export function delayView() {
  const A = of('delay'), L = A.filter(d => (!F.owner || d.cause === F.owner) && (F.show === 'all' || !d.to || d.to >= plus(today(), -20))).sort((a, b) => String(b.from || '').localeCompare(String(a.from || '')));
  const sum = c => { const s = new Set(); A.filter(d => d.cause === c).forEach(d => wdSet(d.from, d.to).forEach(x => s.add(x))); return s.size; };
  body(`<div class="fbar"><select id="cShow"><option value="open">Running or recent</option><option value="all" ${F.show === 'all' ? 'selected' : ''}>All</option></select><select id="cOwn"><option value="">All causes</option>${CAUSES.map(o => `<option ${F.owner === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select><span style="flex:1"></span><button class="btn2 go" id="cNew">+ Delay event</button></div>
    <div class="cstages">${CAUSES.map(c => `<span><b>${A.filter(d => d.cause === c).length}</b> ${esc(c)} · ${W(sum(c))} covered</span>`).join('')}</div>
    <p class="muted small">Log every event that held up work, whoever caused it, on the day you learn of it. Cite the notice or claim it bears on. The Independent Certifier will see both sides, so the record has to be complete to be believed.</p>
    ${L.length ? `<table class="ftable"><tr><th>Ref</th><th>Event</th><th>Cause</th><th>From</th><th>To</th><th class="hm">Activity</th><th>Cited in</th></tr>${L.map(d => `<tr class="click" data-id="${esc(d.id)}"><td><b>${esc(d.ref || '')}</b></td><td>${esc(d.title || '')}${d.evidence ? `<br><span class="muted small">${esc(String(d.evidence).slice(0, 160))}</span>` : ''}</td><td>${st(d.cause || '', causeCls(d.cause))}<br><span class="muted small">${esc(d.category || '')}</span></td><td>${d.from ? esc(nzDate(d.from)) : ''}</td><td>${d.to ? esc(nzDate(d.to)) : st('Running', 'warn')}</td><td class="hm">${esc(d.activity || '')}${d.critical === 'Yes' ? ' ' + st('Critical', 'bad') : ''}</td><td>${esc(d.timeRefs || '')}</td></tr>`).join('')}</table>` : `<div class="empty2">${A.length ? 'Nothing matches.' : 'No delay events logged. Start with what the meeting summaries and the contractor\'s reports already record.'}</div>`}`);
  $('cShow').onchange = e => { F.show = e.target.value; view(); }; $('cOwn').onchange = e => { F.owner = e.target.value; view(); }; $('cNew').onclick = () => editDelay(null); rowClick('#cBody tr[data-id]', editDelay);
}
export function editDelay(d, preset) {
  const isNew = !d; d = d ? { ...d } : { id: uid(), kind: 'delay', cause: 'Contractor', category: CATS[0], from: today(), critical: 'Not known', ...(preset || {}) };
  const spec = [{ k: 'ref', l: 'Ref' }, { k: 'cause', l: 'Cause sits with', t: 'sel', L: CAUSES }, { k: 'title', l: 'What happened', full: true }, { k: 'category', l: 'Type', t: 'sel', L: CATS }, { k: 'who', l: 'Party or subcontractor' }, { k: 'from', l: 'From', t: 'date' }, { k: 'to', l: 'To (leave empty while it is running)', t: 'date' }, { k: 'activity', l: 'Programme activity affected' }, { k: 'critical', l: 'On the critical path', t: 'sel', L: ['Not known', 'Yes', 'No'] }, { k: 'timeRefs', l: 'Bears on notice or claim (refs)', ph: 'NOD #5, NOD #7' }, { k: 'link', l: 'Link to the record', t: 'url' }, { k: 'evidence', l: 'Evidence (document, minute, photo, who said what)', t: 'ta', rows: 2 }, { k: 'notes', l: 'Notes', t: 'ta', rows: 2 }];
  editor(isNew ? 'New delay event' : `${d.ref} delay event`, spec, d, isNew, isNew ? '' : `<div class="cbox"><div class="cclk">${W(wdSet(d.from, d.to).size)} covered${d.to ? '' : ', still running'}.</div></div>`, n => { if (!n.title) { toast('Say what happened'); return null; } if (!n.from) { toast('Give the date it started'); return null; } if (n.to && n.to < n.from) { toast('The end date is before the start'); return null; } if (!n.ref) n.ref = nextRef('delay', 'DE'); return n; }, 'event');
}

/* ---------------------------------------------------------------- programme tracking */
const pdate = v => v instanceof Date ? isoOf(new Date(v.getTime() + 12 * 36e5)) : dateOf(String(v || '').trim().replace(/^[A-Za-z]{3,}\s+/, ''));
const yes = v => /^(y|yes|true|1)$/i.test(String(v).trim());
// rows from a Microsoft Project export (Excel or CSV): Name, Start, Finish, and where present ID, Critical, % Complete
// Microsoft Project's own XML format (File > Save As > XML): read in the browser with no conversion. Baseline 0 is the baseline finish.
export function mspdiActs(xml) {
  const d = new DOMParser().parseFromString(xml, 'application/xml'); if (d.getElementsByTagName('parsererror').length) throw new Error('the XML could not be read');
  const kid = (e, n) => [...e.children].find(c => c.localName === n), g = (e, n) => { const c = kid(e, n); return c ? c.textContent.trim() : ''; };
  const root = d.documentElement, issued = (g(root, 'StatusDate') || g(root, 'LastSaved') || g(root, 'CurrentDate') || '').slice(0, 10);
  const stack = [], mpd = +g(root, 'MinutesPerDay') || 480, TT = [...d.getElementsByTagNameNS('*', 'Task')].filter(t => t.parentElement && t.parentElement.localName === 'Tasks' && g(t, 'OutlineLevel') !== '0' && g(t, 'IsNull') !== '1');
  const idOf = t => g(t, 'ID') || g(t, 'UID'), byUid = {}; TT.forEach(t => { byUid[g(t, 'UID')] = idOf(t); });
  const acts = TT.map(t => {
    const bl = [...t.children].filter(c => c.localName === 'Baseline').find(b => g(b, 'Number') === '0');
    const lvl = +g(t, 'OutlineLevel') || 1, grp = stack.slice(1, lvl).filter(Boolean).slice(-2).join(' › '); if (g(t, 'Summary') === '1') { stack.length = lvl; stack[lvl] = g(t, 'Name'); }
    // predecessor links as "id" (finish to start, no lag) or "id:type:lagWD"; type 0 FF, 1 FS, 2 SF, 3 SS. Float in Working Days.
    const pr = [...t.children].filter(c => c.localName === 'PredecessorLink').map(c => { const id = byUid[g(c, 'PredecessorUID')]; if (id == null) return ''; const ty = g(c, 'Type') || '1', lag = Math.round((+g(c, 'LinkLag') || 0) / (mpd * 10)); return id + (ty !== '1' || lag ? ':' + ty + ':' + lag : ''); }).filter(Boolean).join(';');
    return { g: grp, lv: lvl, ...(pr ? { pr } : {}), ...(g(t, 'TotalSlack') !== '' ? { fl: Math.round(+g(t, 'TotalSlack') / (mpd * 10)) } : {}), n: g(t, 'Name'), id: idOf(t), s: g(t, 'Start').slice(0, 10), f: g(t, 'Finish').slice(0, 10), crit: g(t, 'Critical') === '1', pct: g(t, 'PercentComplete') !== '' ? +g(t, 'PercentComplete') : null, bf: bl ? g(bl, 'Finish').slice(0, 10) : '', sum: g(t, 'Summary') === '1' };
  }).filter(a => a.n && /^\d{4}-\d{2}-\d{2}$/.test(a.f));
  return { acts, issued };
}
export function progActs(rows) {
  const hi = rows.findIndex(r => r.some(c => /^(task )?name$|^activity/i.test(String(c).trim())) && r.some(c => /^finish|^end/i.test(String(c).trim()))); if (hi < 0) return [];
  const h = rows[hi].map(c => String(c).trim().toLowerCase()), col = re => h.findIndex(x => re.test(x)), cN = col(/^(task )?name$|^activity/), cS = col(/^start/), cF = col(/^finish|^end/), cI = col(/^(unique )?id$|^wbs$/), cC = col(/^critical/), cP = col(/% ?complete|^percent/), cB = col(/baseline finish/), cU = col(/^summary/);
  return rows.slice(hi + 1).map(r => ({ n: String(r[cN] || '').trim(), id: cI >= 0 ? String(r[cI]).trim() : '', s: cS >= 0 ? pdate(r[cS]) : '', f: pdate(r[cF]), crit: cC >= 0 && yes(r[cC]), pct: cP >= 0 ? parseFloat(r[cP]) || 0 : null, bf: cB >= 0 ? pdate(r[cB]) : '', sum: cU >= 0 && yes(r[cU]) })).filter(a => a.n && a.f);
}
const progs = () => of('prog').sort((a, b) => String(a.issued).localeCompare(String(b.issued)));
// Activity by activity: how far each finish has moved between two issues of the programme.
export function progCompare(base, cur) {
  const k = a => a.id ? 'i' + a.id : 'n' + a.n.toLowerCase(), B = new Map((base.acts || []).map(a => [k(a), a]));
  return (cur.acts || []).map(a => { const b = B.get(k(a)) || B.get('n' + a.n.toLowerCase()); return { n: a.n, crit: a.crit, pct: a.pct, was: b ? b.f : '', now: a.f, slip: b ? gap(b.f, a.f) : null, isNew: !b }; });
}
// Activities the programme says should be finished by the day it was issued, and are not: the dates were not moved to match progress.
export const progBehind = p => (p.acts || []).filter(a => !a.sum && a.pct != null && a.pct < 100 && a.f < p.issued).map(a => ({ ...a, late: gap(a.f, p.issued) })).sort((x, y) => y.late - x.late);
const lastFinish = p => (p.acts || []).reduce((m, a) => a.f > m ? a.f : m, '');
export function progView() {
  const P = progs(); let b = P.find(p => p.id === F.pb) || P.find(p => p.baseline) || P[0], c = P.find(p => p.id === F.pc) || P[P.length - 1];
  const rows = b && c && b !== c ? progCompare(b, c) : [], show = rows.filter(r => (F.show === 'all' || (r.slip || 0) !== 0 || r.isNew) && (!F.q || r.crit)).sort((x, y) => (y.slip || 0) - (x.slip || 0));
  const D = of('delay'), ev = n => D.filter(d => d.activity && n.toLowerCase().includes(String(d.activity).toLowerCase())).map(d => d.ref).join(', ');
  const behind = c ? progBehind(c) : [], noBase = c && (c.acts || []).length && (c.acts || []).filter(a => a.bf).length < (c.acts || []).length / 2;
  const opt = (sel) => P.map(p => `<option value="${esc(p.id)}" ${sel && p.id === sel.id ? 'selected' : ''}>${esc(p.name)} (${esc(nzDate(p.issued))})${p.baseline ? ' · baseline' : ''}</option>`).join('');
  body(`<div class="fbar">${P.length > 1 ? `<span class="muted small">Compare</span><select id="pB">${opt(b)}</select><span class="muted small">with</span><select id="pC">${opt(c)}</select><select id="cShow"><option value="open">Moved or new</option><option value="all" ${F.show === 'all' ? 'selected' : ''}>All activities</option></select><label class="small"><input type="checkbox" id="pCrit" ${F.q ? 'checked' : ''}> Critical only</label>` : ''}${P.length ? '<button class="btn2 go" id="pWalk">Site walk</button>' : ''}<span style="flex:1"></span><button class="btn2" id="pImp">⬆ Programme (Microsoft Project XML, Excel or CSV)</button><input type="file" id="pFile" accept=".xml,.xlsx,.xls,.csv,.mpp" hidden></div>
    ${P.length ? `<table class="ftable cscore"><tr><th>Programme</th><th>Issued</th><th>Activities</th><th>Last finish</th><th></th></tr>${P.map(p => `<tr class="click" data-pid="${esc(p.id)}"><td><b>${esc(p.name)}</b>${p.baseline ? ' ' + st('Baseline', 'info') : ''}</td><td>${esc(nzDate(p.issued))}</td><td>${(p.acts || []).length}</td><td>${esc(nzDate(lastFinish(p)))}</td><td class="muted small">Open to rename, set as baseline or delete</td></tr>`).join('')}</table>` : ''}
    ${rows.length && rows.some(r => (r.slip || 0) !== 0 || r.isNew) ? `<p class="muted small">${rows.filter(r => r.slip > 0).length} activities finish later than in "${esc(b.name)}", ${rows.filter(r => r.slip < 0).length} earlier, ${rows.filter(r => r.isNew).length} new. Last finish moved ${W(gap(lastFinish(b), lastFinish(c)))}${rows.some(r => r.crit) ? '' : '. The export carries no critical path column, so the critical test cannot be run from it'}.</p>
      <table class="ftable"><tr><th>Activity</th><th>Finish was</th><th>Finish now</th><th>Moved</th><th>Delay events</th></tr>${show.slice(0, 250).map(r => `<tr><td>${esc(r.n)}${r.crit ? ' ' + st('Critical', 'bad') : ''}${r.pct != null ? ` <span class="muted small">${r.pct}%</span>` : ''}</td><td>${r.was ? esc(nzDate(r.was)) : '<span class="muted">New</span>'}</td><td>${esc(nzDate(r.now))}</td><td>${r.slip == null ? '' : r.slip > 0 ? st('+' + r.slip + ' WD', r.crit ? 'bad' : 'warn') : r.slip < 0 ? st(r.slip + ' WD', 'ok') : 'None'}</td><td>${esc(ev(r.n))}</td></tr>`).join('')}</table>`
    : P.length > 1 && b !== c ? `<div class="empty2" style="margin-bottom:10px">No finish date differs between "${esc(b.name)}" and "${esc(c.name)}": ${(c.acts || []).length} activities, none moved. If progress has slipped, the programme has been updated for percentage complete only and has not been rescheduled.</div>` : `<div class="empty2">${P.length === 1 ? 'One programme loaded. Bring in the next issue to see what has moved.' : P.length ? '' : 'No programme loaded. Ask the contractor to issue each programme as a Microsoft Project XML file as well as the .mpp (in Project: File, Save As, XML Format). It carries every activity, the critical flag, % complete and the baseline. An Excel or CSV task table (ID, Name, Start, Finish, % Complete, Critical) also works. Load the contract programme first and mark it as the baseline, then each tracked programme as it is issued.'}</div>`}`);
  if (c && (behind.length || noBase)) $('cBody').insertAdjacentHTML('beforeend', `<h3 class="sec">"${esc(c.name)}" against its own dates</h3>${noBase ? `<p class="muted small">${(c.acts || []).filter(a => a.bf).length} of ${(c.acts || []).length} activities carry a baseline finish, so the file does not show a comparison with the baseline.</p>` : ''}${behind.length ? `<p class="muted small">${behind.length} activities were due to finish before the programme was issued (${esc(nzDate(c.issued))}) and are not complete${behind.some(a => a.crit) ? `, ${behind.filter(a => a.crit).length} of them on the critical path` : ', none of them marked critical'}.</p><table class="ftable"><tr><th>Activity</th><th>Programme finish</th><th>Complete</th><th>Past its date</th></tr>${behind.slice(0, 150).map(a => `<tr><td>${esc(a.n)}${a.crit ? ' ' + st('Critical', 'bad') : ''}</td><td>${esc(nzDate(a.f))}</td><td>${a.pct}%</td><td>${st(a.late + ' WD', a.late > 20 ? 'bad' : 'warn')}</td></tr>`).join('')}</table>` : ''}`);
  if ($('pB')) { $('pB').onchange = e => { F.pb = e.target.value; view(); }; $('pC').onchange = e => { F.pc = e.target.value; view(); }; $('cShow').onchange = e => { F.show = e.target.value; view(); }; $('pCrit').onchange = e => { F.q = e.target.checked ? '1' : ''; view(); }; }
  $('cBody').insertAdjacentHTML('afterbegin', '<div id="pDrop" class="aedrop" style="margin-bottom:10px">Drop the contractor\'s tracked programme here to update (Microsoft Project XML, Excel or CSV). The newest one becomes the programme for the site walk.</div>');
  const dz = $('pDrop'), cb = $('cBody'); cb.ondragover = e => { e.preventDefault(); dz.classList.add('over'); }; cb.ondragleave = e => { if (!cb.contains(e.relatedTarget)) dz.classList.remove('over'); }; cb.ondrop = e => { e.preventDefault(); dz.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) importProg(f); };
  if ($('pWalk')) $('pWalk').onclick = () => walkStart(c && c.id);
  const WL = of('walk').sort((x, y) => String(y.line).localeCompare(String(x.line)));
  if (WL.length) { $('cBody').insertAdjacentHTML('beforeend', `<h3 class="sec">Site walks</h3><table class="ftable" style="max-width:820px"><tr><th>Line at</th><th>Programme</th><th>Assessed</th><th>Behind</th></tr>${WL.map(w => { const pr = P.find(x => x.id === w.prog), R = pr ? wkRows(pr, w.line) : [], M = R.map(r => wkStat(r, (w.marks || {})[r.k])).filter(Boolean); return `<tr class="click" data-wk="${esc(w.id)}"><td><b>${esc(nzDate(w.line))}</b></td><td>${esc(w.progName || '')}</td><td>${M.length}</td><td>${M.filter(x => x.behind).length ? st(M.filter(x => x.behind).length + ' behind', 'bad') : st('None', 'ok')}</td></tr>`; }).join('')}</table>`);
    document.querySelectorAll('[data-wk]').forEach(r => r.onclick = () => { const w = WL.find(x => x.id === r.dataset.wk); WK.line = w.line; walkStart(w.prog); }); }
  $('pImp').onclick = () => $('pFile').click(); $('pFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importProg(f); };
  document.querySelectorAll('[data-pid]').forEach(r => r.onclick = () => editProg(all().find(x => x.id === r.dataset.pid)));
}
async function importProg(file) {
  if (/\.mpp$/i.test(file.name)) { modal(`<h2>Microsoft Project file</h2><p>A .mpp file cannot be opened in a web browser. Two ways to bring it in:</p><ol><li>Open it in Microsoft Project, then File, Save As, and choose <b>XML Format (*.xml)</b>. Bring that file in here.</li><li>Better: ask the contractor to issue the XML with every programme, alongside the .mpp. Clause 5.13 programmes then load in one step each month.</li></ol><div class="act"><button class="go" id="mpX">OK</button></div>`); $('mpX').onclick = closeModal; return; }
  let acts, issued = '';
  try {
    if (/\.xml$/i.test(file.name)) ({ acts, issued } = mspdiActs(await file.text()));
    else { let rows; if (/\.csv$/i.test(file.name)) rows = csvRows(await file.text()); else { if (!window.XLSX) await loadScript('lib/xlsx.bundle.js'); const wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true }); rows = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: true }); } acts = progActs(rows); }
  } catch (e) { return toast('Could not read that file: ' + e.message, 6000); }
  if (!acts.length) return toast('No activities found. The file needs Name and Finish columns.', 7000);
  editProg({ id: uid(), kind: 'prog', name: file.name.replace(/\.[^.]+$/, ''), issued: issued || today(), baseline: !progs().length, acts }, true);
}
function editProg(p, isNew) {
  const spec = [{ k: 'name', l: 'Programme name', full: true }, { k: 'issued', l: 'Date issued by the contractor', t: 'date' }, { k: 'baseline', l: 'This is the contract (baseline) programme', t: 'chk' }];
  editor(isNew ? `New programme: ${p.acts.length} activities` : p.name, spec, p, isNew, `<p class="muted small">${p.acts.length} activities, last finish ${esc(nzDate(lastFinish(p)))}.</p>`, n => { if (!n.issued) { toast('Give the date it was issued'); return null; } if (n.baseline) of('prog').filter(x => x.baseline && x.id !== n.id).forEach(x => save({ ...x, baseline: false })); return n; }, 'programme');
}

/* ---------------------------------------------------------------- site walk: your own assessment against today's line */
// One screen for the phone. Each activity on today's line gets a tap (0, 25, 50, 75, Done) and an optional note.
// "Should be" is the share of the activity's Working Days gone by the start of the line date. Kept as one item per programme and day.
const WK = { on: false, pid: '', line: '', id: '', marks: {}, prev: {}, prevOn: '', R: [], f: 'line', crit: false, todo: false, q: '', t: 0 };
const wkKey = (a, i) => String(a.id != null && a.id !== '' ? a.id : 'i' + i), wkLs = id => 'rs-walk-' + S.project.id + '-' + id;
const dayAdd = (iso, n) => { const x = new Date(iso + 'T00:00'); x.setDate(x.getDate() + n); return isoOf(x); };
export function wkRows(p, line) {
  const A = p.acts || [], c = wdc(), lo = A.reduce((m, a) => a.s && a.s < m ? a.s : m, line), hi = dayAdd([lastFinish(p), line].sort().pop(), 400), cum = {}; let n = 0; cum[dayAdd(lo, -1)] = 0;
  for (let i = lo; i <= hi; i = dayAdd(i, 1)) { if (isWD(i, c)) n++; cum[i] = n; }
  const cnt = (a, b) => b < a ? 0 : (cum[b] == null ? n : cum[b]) - (cum[dayAdd(a, -1)] || 0), y = dayAdd(line, -1), in4 = dayAdd(line, 28);   // Working Days from a to b inclusive
  // the outline: each activity's chain of headings, from the levels in the file (or the stored area where the file had none)
  const stack = [], R = [], byK = {};
  A.forEach((a, i) => { const k = wkKey(a, i); byK[k] = { k, a }; let anc;
    if (a.lv != null) { stack.length = Math.min(stack.length, a.lv); anc = stack.filter(Boolean); if (a.sum) { stack.length = a.lv; stack[a.lv] = a; } } else anc = a.g ? a.g.split(' › ').map(x => ({ n: x })) : [];
    if (a.sum || !a.f) return; const s = a.s || a.f, dur = Math.max(1, cnt(s, a.f)), exp = a.f < line ? 100 : s >= line ? 0 : Math.min(99, Math.round(100 * cnt(s, y) / dur));
    R.push(byK[k].r = { k, a, s, dur, exp, anc, pre: [], suc: [], past: a.f < line ? Math.max(0, cnt(a.f, y) - cnt(a.f, a.f)) : 0, b: (a.pct || 0) >= 100 ? 'rep' : a.f < line ? 'due' : s <= line ? 'now' : s <= in4 ? 'next' : 'later' }); });
  let cp = 0; while (R.length && R.every(r => r.anc.length > cp + 0 && r.anc[cp] && r.anc[cp].n === R[0].anc[cp].n)) cp++;   // headings every activity shares say nothing: drop them
  R.forEach(r => { r.anc = r.anc.slice(cp); r.path = r.anc.map(x => x.n); r.pk = r.path.join(' › '); });
  A.forEach((a, i) => { if (!a.pr) return; const me = byK[wkKey(a, i)]; String(a.pr).split(';').forEach(x => { const [id, ty, lag] = x.split(':'), t = byK[id]; if (!t) return; const L = { ty: ty || '1', lag: +lag || 0 };
    if (me.r) me.r.pre.push({ ...L, k: t.k, a: t.a }); if (t.r) t.r.suc.push({ ...L, k: me.k, a: a }); }); });
  R.cal = { cnt, y, line, byK }; return R;
}
const LT = { 0: 'finish to finish', 2: 'start to finish', 3: 'start to start' };
// Straight-line estimate, not a reschedule: the work left is done from the line date at the planned rate, and the overrun is set against the float.
export function wkEffect(r, m) {
  if (!m || m.p == null || m.p >= 100 || !WK.R.cal) return null; const { cnt, y } = WK.R.cal, rem = Math.max(1, Math.ceil((100 - m.p) / 100 * r.dur)), pf = addWD(y, rem, wdc()), slip = pf > r.a.f ? cnt(dayAdd(r.a.f, 1), pf) : 0; if (!slip) return null;
  const fl = r.a.fl, crit = r.a.crit || (fl != null && fl <= 0), over = fl == null ? null : Math.max(0, slip - Math.max(0, fl));
  const held = r.suc.filter(x => x.ty === '1' && !x.a.sum && x.a.s && (x.a.pct || 0) < 100 && !(WK.marks[x.k] && WK.marks[x.k].p > 0) && dayAdd(x.a.s, -x.lag) <= pf).map(x => ({ n: x.a.n, by: cnt(x.a.s, addWD(pf, x.lag, wdc())) })).filter(x => x.by > 0);
  return { pf, slip, over, held, cls: crit || over ? 'bad' : 'warn', txt: `At the planned rate it finishes about ${nzDate(pf)}, ${W(slip)} late. ${crit ? 'It is on the critical path, so completion moves by about the same.' : fl == null ? 'The programme file gives no float for it.' : over ? `Float is ${W(fl)}, so about ${W(over)} reaches completion.` : `Inside its float of ${W(fl)}.`}${held.length ? ' Holds ' + held.slice(0, 4).map(x => `${x.n} (${x.by} WD)`).join(', ') + (held.length > 4 ? ` and ${held.length - 4} more` : '') + '.' : ''}` };
}
export function wkStat(r, m) {
  if (!m || m.p == null) return null; const p = +m.p, a = r.a, over = a.pct != null && a.pct - p >= 15; let cls = 'ok', txt;
  if (p >= 100) txt = r.exp < 100 ? 'Complete, ahead of the line' : 'Complete';
  else if (r.exp >= 100) { cls = 'bad'; txt = `Late: due ${nzDate(a.f)}, ${W(r.past)} ago`; }
  else if (r.exp - p >= 13) { cls = 'warn'; txt = `Behind the line by about ${W(Math.max(1, Math.round((r.exp - p) / 100 * r.dur)))} (should be ${r.exp}%)`; }
  else if (r.exp === 0 && p === 0) txt = 'Not started, as planned';
  else txt = `${p - r.exp >= 13 ? 'Ahead of the line' : 'On the line'} (should be ${r.exp}%)`;
  return { cls, txt, over, behind: cls !== 'ok' };
}
const wkOnLine = r => r.b === 'due' || r.b === 'now';
export function walkStart(pid) { WK.on = true; if (pid) WK.pid = pid; WK.line = WK.line || today(); WK.id = ''; walkView(); }
// Called first by view(): while the walk is on screen the page is left alone, so a save coming back does not redraw it under your thumb.
export function walkGuard() { if (!WK.on) return false; if (!$('swRoot')) walkView(); return true; }
const wkPct = k => { const m = WK.marks[k]; return m && m.p != null ? m.p : null; };
function wkLinks(r) {
  const chip = (x, pre) => { const t = WK.R.cal.byK[x.k], mine = wkPct(x.k), pc = mine != null ? mine : (x.a.pct || 0), done = pc >= 100, lab = mine != null ? `you ${mine}%` : pre ? `C3 ${x.a.pct == null ? 0 : x.a.pct}%` : done ? 'done' : (x.a.s > WK.line ? 'starts ' : 'due to start ') + nzDate(x.a.s).slice(0, 6);
    return `<button class="swk ${pre ? (done ? 'ok' : 'bad') : ''}" ${t && t.r ? `data-go="${esc(x.k)}"` : 'disabled'}>${esc(x.a.n)}${x.a.sum ? ' (group)' : ''} <i>${esc(lab)}${LT[x.ty] ? ', ' + LT[x.ty] : ''}${x.lag ? `, ${x.lag > 0 ? '+' : ''}${x.lag} WD` : ''}</i></button>`; };
  if (!r.pre.length && !r.suc.length) return r.a.pr === undefined && r.a.lv === undefined ? '' : '<div class="swl"><span>Links</span><em>None in the programme</em></div>';
  return `${r.pre.length ? `<div class="swl"><span>Before it</span>${r.pre.map(x => chip(x, true)).join('')}</div>` : ''}${r.suc.length ? `<div class="swl"><span>After it</span>${r.suc.map(x => chip(x, false)).join('')}</div>` : ''}`;
}
function wkCard(r) {
  const m = WK.marks[r.k], s = wkStat(r, m), a = r.a, pm = WK.prev[r.k], ef = wkEffect(r, m), open = r.pre.filter(x => (wkPct(x.k) != null ? wkPct(x.k) : (x.a.pct || 0)) < 100);
  return `<div class="swc ${s ? 'sw-' + s.cls : ''}" data-k="${esc(r.k)}">${r.pk ? `<div class="swg2">${esc(r.pk)}</div>` : ''}<div class="swn"><b>${esc(a.n)}</b>${a.crit ? ' ' + st('Critical', 'bad') : ''}${a.fl != null && !a.crit ? ` <span class="muted small">float ${a.fl} WD</span>` : ''}</div>
    <div class="muted small">${esc(nzDate(r.s))}${r.s !== a.f ? ' to ' + esc(nzDate(a.f)) : ''} · ${W(r.dur)} · C3 reported ${a.pct == null ? 'nothing' : a.pct + '%'}${pm && pm.p != null ? ` · your last walk (${esc(nzDate(WK.prevOn))}) ${pm.p}%` : ''}</div>
    <div class="small" style="margin-top:3px">${s ? st(s.txt, s.cls) + (s.over ? ' ' + st(`C3 reported ${a.pct}%, you ${m.p}%`, 'warn') : '') : r.b === 'due' ? st(`Should be finished: due ${nzDate(a.f)}, ${W(r.past)} ago`, 'grey') : r.b === 'now' ? st(`Should be about ${r.exp}% today`, 'grey') : r.b === 'rep' ? st('C3 reports this complete: tap to confirm or correct', 'grey') : st(`Starts ${nzDate(r.s)}`, 'grey')}</div>
    ${ef ? `<div class="swe sw-${ef.cls}"><b>Effect:</b> ${esc(ef.txt)}</div>` : ''}${m && m.p > 0 && open.length ? `<div class="swe sw-warn"><b>Out of sequence:</b> started with ${open.length === 1 ? 'a predecessor' : open.length + ' predecessors'} not finished (${esc(open.slice(0, 3).map(x => x.a.n).join(', '))}).</div>` : ''}
    <div class="swb">${[0, 25, 50, 75, 100].map(v => `<button data-p="${v}" class="${m && m.p === v ? 'on' : ''}">${v === 100 ? 'Done' : v + '%'}</button>`).join('')}<input class="swpct${m && m.p != null && ![0, 25, 50, 75, 100].includes(m.p) ? ' on' : ''}" type="number" inputmode="numeric" min="0" max="100" placeholder="Other" title="Type any percentage" value="${m && m.p != null && ![0, 25, 50, 75, 100].includes(m.p) ? m.p : ''}"></div>
    ${wkLinks(r)}
    <input class="swnote" placeholder="Note: what you saw" value="${esc((m && m.n) || '')}"></div>`;
}
// one card changed: redraw it and the cards linked to it, so their predecessor chips and effects stay true
function wkRedraw(k) { const r = WK.R.cal.byK[k] && WK.R.cal.byK[k].r; if (!r) return; [r, ...r.pre.map(x => WK.R.cal.byK[x.k].r), ...r.suc.map(x => WK.R.cal.byK[x.k].r)].filter(Boolean).forEach(x => { const el = [...document.querySelectorAll('.swc')].find(c => c.dataset.k === x.k); if (el && !(x !== r && el.contains(document.activeElement))) el.outerHTML = wkCard(x); }); }
function wkList() {
  const q = WK.q.toLowerCase(), L = WK.R.filter(r => (WK.f === 'all' || (WK.f === 'line' ? wkOnLine(r) : r.b === WK.f)) && (!WK.crit || r.a.crit) && (!WK.todo || !(WK.marks[r.k] && WK.marks[r.k].p != null)) && (!q || (r.a.n + ' ' + r.pk).toLowerCase().includes(q)));
  if (WK.recent) L.sort((x, y) => String(y.a.f).localeCompare(String(x.a.f)));
  let prev = []; const cntIn = {}; L.forEach(r => r.anc.forEach((x, d) => { const key = r.path.slice(0, d + 1).join(' › '); cntIn[key] = (cntIn[key] || 0) + 1; }));
  $('swList').innerHTML = L.length ? L.map(r => { let h = '';
    if (!WK.recent) { let d = 0; while (d < r.path.length && d < prev.length && r.path[d] === prev[d]) d++; if (d < r.path.length || r.path.length !== prev.length) { for (let i = d === r.path.length && d > 0 ? d - 1 : d; i < r.path.length; i++) { const x = r.anc[i], key = r.path.slice(0, i + 1).join(' › '), last = i === r.path.length - 1;
      h += `<div class="swh swh${Math.min(i + 1, 4)}"><span><b>${esc(x.n)}</b>${x.f ? `<small>${esc(nzDate(x.s || x.f))} to ${esc(nzDate(x.f))}${x.pct != null ? ` · C3 ${x.pct}%` : ''} · ${cntIn[key]} shown</small>` : ''}</span>${last ? `<button data-gd="${esc(r.pk)}">All done</button>` : ''}</div>`; } if (!r.path.length && prev.length) h += '<div class="swh swh1"><span><b>General</b></span></div>'; prev = r.path; } }
    return h + wkCard(r); }).join('') : '<div class="empty2">Nothing in this view.</div>';
  WK.L = L;
}
function wkCount() {
  const M = WK.R.map(r => [r, wkStat(r, WK.marks[r.k])]).filter(x => x[1]), beh = M.filter(x => x[1].behind), cb = beh.filter(x => x[0].a.crit).length, ov = M.filter(x => x[1].over).length;
  $('swCount').innerHTML = `<b>${M.filter(x => wkOnLine(x[0])).length} of ${WK.R.filter(wkOnLine).length}</b> on today's line assessed · ${beh.length ? st(beh.length + ' behind', 'bad') : st('None behind', 'ok')}${cb ? ' ' + st(cb + ' critical', 'bad') : ''}${ov ? ' ' + st(ov + ' over-reported', 'warn') : ''}`;
}
function wkSave() {
  clearTimeout(WK.t); WK.t = 0; if (!WK.id) return; const pr = progs().find(x => x.id === WK.pid), el = $('swSaved');
  if (!Object.keys(WK.marks).length && !all().find(x => x.id === WK.id)) return;
  Promise.resolve(save({ id: WK.id, kind: 'walk', prog: WK.pid, progName: pr ? pr.name : '', line: WK.line, marks: WK.marks })).catch(e => toast('Could not save the walk: ' + e.message, 7000));
  if (el) el.textContent = navigator.onLine === false ? 'Kept on this phone, will sync' : 'Saved';
}
function wkTouch() { wkCount(); try { localStorage.setItem(wkLs(WK.id), JSON.stringify(WK.marks)); } catch (e) {} if ($('swSaved')) $('swSaved').textContent = 'Saving…'; clearTimeout(WK.t); WK.t = setTimeout(wkSave, 1200); }
export function walkText() {
  const pr = progs().find(x => x.id === WK.pid) || {}, M = WK.R.map(r => ({ r, m: WK.marks[r.k], s: wkStat(r, WK.marks[r.k]) })), A = M.filter(x => x.s), on = WK.R.filter(wkOnLine);
  const ln = x => `${x.r.a.crit ? '[CRITICAL] ' : ''}${x.r.path.length ? x.r.path.slice(-2).join(' › ') + ': ' : ''}${x.r.a.n}. Planned ${nzDate(x.r.s)} to ${nzDate(x.r.a.f)}. Assessed ${x.m.p}%; ${x.s.txt.charAt(0).toLowerCase() + x.s.txt.slice(1)}. C3 reported ${x.r.a.pct == null ? 'nothing' : x.r.a.pct + '%'}.${(e => e ? ' ' + e.txt : '')(wkEffect(x.r, x.m))}${x.m.n ? ' Note: ' + x.m.n : ''}`;
  const sec = (t, L) => `${t} (${L.length})\n${L.length ? L.map((x, i) => `${i + 1}. ${ln(x)}`).join('\n') : 'None.'}`;
  const late = A.filter(x => x.s.cls === 'bad'), beh = A.filter(x => x.s.cls === 'warn'), ok = A.filter(x => x.s.cls === 'ok'), ov = A.filter(x => x.s.over), notes = M.filter(x => !x.s && x.m && x.m.n);
  return [`${S.project.name}: site walk, ${nzDate(WK.line)}`, `Programme: ${pr.name || ''} (issued ${nzDate(pr.issued)}). Line taken at the start of ${nzDate(WK.line)}. Assessed by ${S.user.email}.`,
    `${on.length} activities sit on the line (should be finished or under way and not reported complete). ${A.filter(x => wkOnLine(x.r)).length} of them assessed. ${late.length} late, ${beh.length} behind, ${[...late, ...beh].filter(x => x.r.a.crit).length} of those critical.`, '',
    sec('A. Late: planned finish has passed and the work is not complete', late), '', sec('B. Under way but behind the line', beh), '', sec('C. Reported by C3 ahead of what was seen on site', ov), '', sec('D. On or ahead of the line', ok),
    ...(notes.length ? ['', `E. Notes without a percentage (${notes.length})\n` + notes.map((x, i) => `${i + 1}. ${x.r.a.n}: ${x.m.n}`).join('\n')] : []), '', `Not yet assessed on the line: ${on.length - A.filter(x => wkOnLine(x.r)).length}.`].join('\n');
}
// Every activity in the programme with the line, C3's figure and your assessment: Excel where the library loads, CSV otherwise.
export async function walkExport() {
  const pr = progs().find(x => x.id === WK.pid) || {}, H = ['Area', 'ID', 'Activity', 'Critical', 'Start', 'Finish', 'Working Days', 'C3 reported %', 'Should be % at the line', 'Assessed %', 'Position', 'Note', 'Assessed at', 'Last walk %', 'Float (WD)', 'Predecessors', 'Successors', 'Effect (estimate)'];
  const rows = WK.R.map(r => { const m = WK.marks[r.k], s = wkStat(r, m), pm = WK.prev[r.k]; const ef = wkEffect(r, m); return [r.pk || r.a.g || '', r.a.id == null ? '' : r.a.id, r.a.n, r.a.crit ? 'Yes' : '', r.s, r.a.f, r.dur, r.a.pct == null ? '' : r.a.pct, r.exp, m && m.p != null ? m.p : '', s ? s.txt : '', (m && m.n) || '', m && m.t ? m.t.slice(0, 16).replace('T', ' ') : '', pm && pm.p != null ? pm.p : '', r.a.fl == null ? '' : r.a.fl, r.pre.map(x => x.a.n).join('; '), r.suc.map(x => x.a.n).join('; '), ef ? ef.txt : '']; });
  const top = [[`${S.project.name}: site walk`], [`Programme: ${pr.name || ''} (issued ${nzDate(pr.issued)})`], [`Line at the start of ${nzDate(WK.line)}. Assessed by ${S.user.email}.`], []], name = `${S.project.name} - Site walk ${WK.line}`;
  try { if (!window.XLSX) await loadScript('lib/xlsx.bundle.js'); const X = window.XLSX, ws = X.utils.aoa_to_sheet([...top, H, ...rows]); ws['!cols'] = [44, 6, 44, 8, 11, 11, 8, 10, 10, 10, 44, 50, 16, 10, 9, 44, 44, 70].map(w => ({ wch: w })); ws['!autofilter'] = { ref: `A5:R${rows.length + 5}` };
    const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'Site walk'); download(new Blob([X.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), name + '.xlsx'); }
  catch (e) { const q = v => /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v); download(new Blob(['\ufeff' + [...top, H, ...rows].map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' }), name + '.csv'); }
}
export function walkView() {
  const P = progs(), p = P.find(x => x.id === WK.pid) || P[P.length - 1];
  if (!p) { WK.on = false; toast('Load a programme first (Time, Programme)', 6000); return view(); }
  WK.pid = p.id; const line = WK.line || (WK.line = today()), id = `walk-${p.id}-${line}`;
  if (WK.id !== id) { WK.id = id; const doc = all().find(x => x.id === id); WK.marks = JSON.parse(JSON.stringify((doc && doc.marks) || {}));
    try { Object.entries(JSON.parse(localStorage.getItem(wkLs(id)) || '{}')).forEach(([k, m]) => { if (!WK.marks[k] || String(m.t || '') > String(WK.marks[k].t || '')) WK.marks[k] = m; }); } catch (e) {}
    const pv = of('walk').filter(w => w.line < line && Object.values(w.marks || {}).some(m => m.p != null)).sort((x, y) => String(y.line).localeCompare(String(x.line)))[0]; WK.prev = {}; WK.prevOn = pv ? pv.line : '';
    if (pv) { const pp = P.find(x => x.id === pv.prog), nm = a => ((a.g || '') + '|' + a.n).toLowerCase(), byName = {}; if (pp && pp.id !== p.id) (pp.acts || []).forEach((a, i) => { const m = pv.marks[wkKey(a, i)]; if (m) byName[nm(a)] = m; });
      (p.acts || []).forEach((a, i) => { const k = wkKey(a, i), m = pp && pp.id !== p.id ? byName[nm(a)] : pv.marks[k]; if (m) WK.prev[k] = m; }); } }
  WK.R = wkRows(p, line); const n = b => WK.R.filter(r => r.b === b).length, chip = (k, l) => `<button data-f="${k}" class="${WK.f === k ? 'on' : ''}">${l}</button>`;
  $('fmView').innerHTML = `<div id="swRoot"><div class="swtop"><div class="fbar" style="margin:0"><button class="btn2" id="swBack">‹ Contract</button><b style="flex:1;font-size:16px">Site walk</b><span id="swSaved" class="muted small"></span><button class="btn2" id="swXl" title="Excel file of every activity with your assessment">Export</button><button class="btn2 go" id="swSum">Summary</button></div>
    <p class="muted small" style="margin:6px 0 2px">${P.length > 1 ? `<select id="swProg" style="max-width:100%">${P.map(x => `<option value="${esc(x.id)}" ${x.id === p.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : esc(p.name)}, issued ${esc(nzDate(p.issued))}. Line at the start of <input type="date" id="swLine" value="${esc(line)}"></p>
    <div id="swCount" class="small" style="margin:4px 0"></div>
    <div class="swchips">${chip('line', `Today's line (${n('due') + n('now')})`)}${chip('due', `Should be finished (${n('due')})`)}${chip('now', `Under way (${n('now')})`)}${chip('next', `Next 4 weeks (${n('next')})`)}${chip('rep', `C3 says complete (${n('rep')})`)}${chip('all', `All (${WK.R.length})`)}</div>
    <div class="swfind"><input type="search" id="swQ" placeholder="Find an activity or area…" value="${esc(WK.q)}"><label><input type="checkbox" id="swCrit" ${WK.crit ? 'checked' : ''}> Critical</label><label><input type="checkbox" id="swTodo" ${WK.todo ? 'checked' : ''}> To do</label><label><input type="checkbox" id="swRec" ${WK.recent ? 'checked' : ''}> Latest first</label></div></div><div id="swList"></div></div>`;
  wkList(); wkCount();
  $('swBack').onclick = () => { if (WK.t) wkSave(); WK.on = false; view(); };
  $('swSum').onclick = () => outBox('Site walk ' + line, walkText(), 'Your assessment against the programme. Paste it into the PCG report, a meeting record or a letter. It is saved with the Contract section.');
  $('swXl').onclick = () => walkExport();
  $('swLine').onchange = e => { if (!e.target.value) return; if (WK.t) wkSave(); WK.line = e.target.value; WK.id = ''; walkView(); };
  if ($('swProg')) $('swProg').onchange = e => { if (WK.t) wkSave(); WK.pid = e.target.value; WK.id = ''; walkView(); };
  document.querySelectorAll('.swchips button').forEach(b => b.onclick = () => { WK.f = b.dataset.f; document.querySelectorAll('.swchips button').forEach(x => x.classList.toggle('on', x === b)); wkList(); $('fmView').scrollTop = 0; });
  $('swQ').oninput = e => { WK.q = e.target.value; wkList(); }; $('swCrit').onchange = e => { WK.crit = e.target.checked; wkList(); }; $('swTodo').onchange = e => { WK.todo = e.target.checked; wkList(); }; $('swRec').onchange = e => { WK.recent = e.target.checked; wkList(); };
  $('swList').onclick = e => { const gd = e.target.closest('button[data-gd]');
    if (gd) { const G = (WK.L || []).filter(r => r.pk === gd.dataset.gd && !(WK.marks[r.k] && WK.marks[r.k].p != null)); if (!G.length) return toast('Every activity in this group already has an assessment');
      return confirmBox(`Mark ${G.length} unassessed ${G.length === 1 ? 'activity' : 'activities'} in "${gd.dataset.gd || 'General'}" as done?`, 'Mark as done').then(ok => { if (!ok) return; const t = new Date().toISOString(); G.forEach(r => { WK.marks[r.k] = { ...(WK.marks[r.k] || {}), p: 100, t }; }); wkList(); wkTouch(); }); }
    const go = e.target.closest('button[data-go]');
    if (go) { const k = go.dataset.go, find = () => [...document.querySelectorAll('.swc')].find(c => c.dataset.k === k); let el = find();
      if (!el) { WK.f = 'all'; WK.q = ''; WK.crit = WK.todo = false; $('swQ').value = ''; $('swCrit').checked = $('swTodo').checked = false; document.querySelectorAll('.swchips button').forEach(x => x.classList.toggle('on', x.dataset.f === 'all')); wkList(); el = find(); }
      if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('swflash'); setTimeout(() => el.classList.remove('swflash'), 1800); } return; }
    const b = e.target.closest('button[data-p]'); if (!b) return; const card = b.closest('.swc'), k = card.dataset.k, v = +b.dataset.p, m = WK.marks[k] || {}, note = card.querySelector('.swnote').value.trim();
    if (m.p === v) { if (note) WK.marks[k] = { n: note, p: null, t: new Date().toISOString() }; else delete WK.marks[k]; } else WK.marks[k] = { ...(note ? { n: note } : {}), p: v, t: new Date().toISOString() };
    wkRedraw(k); wkTouch(); };
  $('swList').onchange = e => { if (!e.target.classList.contains('swpct')) return; const card = e.target.closest('.swc'), k = card.dataset.k, raw = e.target.value.trim(), note = card.querySelector('.swnote').value.trim(), t = new Date().toISOString();
    if (raw === '') { const m = WK.marks[k]; if (!m || [0, 25, 50, 75, 100].includes(m.p)) return; if (note) WK.marks[k] = { n: note, p: null, t }; else delete WK.marks[k]; }
    else { const v = Math.max(0, Math.min(100, Math.round(+raw))); if (isNaN(v)) return; WK.marks[k] = { ...(note ? { n: note } : {}), p: v, t }; }
    wkRedraw(k); wkTouch(); };
  $('swList').onkeydown = e => { if (e.key === 'Enter' && e.target.classList.contains('swpct')) e.target.blur(); };
  $('swList').oninput = e => { if (!e.target.classList.contains('swnote')) return; const k = e.target.closest('.swc').dataset.k, m = WK.marks[k] || { p: null }, v = e.target.value.trim(); if (v) WK.marks[k] = { ...m, n: v, t: new Date().toISOString() }; else if (m.p == null) delete WK.marks[k]; else { const { n: _n, ...rest } = m; WK.marks[k] = { ...rest, t: new Date().toISOString() }; } wkTouch(); };
}

/* ---------------------------------------------------------------- weather against the allowance */
const monthOf = d => d.slice(0, 7), wxDoc = m => all().find(x => x.id === 'wx-' + m) || { id: 'wx-' + m, kind: 'wx', month: m, allowance: '', days: {} };
export function wxMonth(doc, c = cfg()) { const L = Object.entries(doc.days || {}).filter(([d, v]) => isWD(d, wdc()) && ((+v.mm > +c.wxRain) || v.other)); return { hit: L.length, allow: +doc.allowance || 0, over: Math.max(0, L.length - (+doc.allowance || 0)) }; }
export function wxView() {
  const c = cfg(), m = F.wm || monthOf(today()), doc = wxDoc(m), months = [...new Set([...of('wx').map(x => x.month), monthOf(today())])].sort(), days = []; const d = new Date(m + '-01T00:00');
  while (isoOf(d).slice(0, 7) === m) { const i = isoOf(d); if (isWD(i, wdc())) days.push(i); d.setDate(d.getDate() + 1); }
  const tot = of('wx').reduce((s, x) => { const r = wxMonth(x); return { hit: s.hit + r.hit, allow: s.allow + r.allow, over: s.over + r.over }; }, { hit: 0, allow: 0, over: 0 }), r = wxMonth(doc);
  body(`<div class="fbar"><select id="wM">${months.map(x => `<option ${x === m ? 'selected' : ''}>${x}</option>`).join('')}</select><input type="month" id="wAdd" title="Open another month"><span style="flex:1"></span><button class="btn2" id="wImp">⬆ Rainfall (CSV: date, mm)</button><input type="file" id="wFile" accept=".csv" hidden><button class="btn2 go" id="wSave">Save month</button></div>
    <div class="cstages"><span><b>${r.hit}</b> qualifying days this month</span><span><b>${r.allow}</b> allowed in the programme</span><span><b>${r.over}</b> over the allowance</span><i>|</i><span><b>${tot.over}</b> over the allowance across ${of('wx').length} months recorded</span></div>
    <p class="muted small">A day counts where rain in 24 hours on a Working Day is more than ${esc(c.wxRain)} mm${c.wxStation ? ' at ' + esc(c.wxStation) : ' at the station the contract names (set it in Set-up)'}, or where you tick it for wind or fog under the contract's other tests. ${esc(c.weatherNote || 'Only days over the programme\'s weather allowance can support an extension.')}</p>
    <div class="grid" style="max-width:420px"><label class="f">Weather days allowed in the programme this month<input type="number" id="wAl" value="${esc(doc.allowance)}"></label></div>
    <table class="ftable" style="max-width:820px;margin-top:8px"><tr><th>Working Day</th><th>Rain (mm)</th><th>Wind or fog test met</th><th>Note</th><th></th></tr>${days.map(i => { const v = (doc.days || {})[i] || {}, hit = (+v.mm > +c.wxRain) || v.other; return `<tr data-d="${i}"><td>${esc(new Date(i + 'T00:00').toLocaleDateString('en-NZ', { weekday: 'short', day: '2-digit', month: 'short' }))}</td><td><input type="number" step="0.1" data-mm value="${esc(v.mm == null ? '' : v.mm)}" style="width:90px"></td><td><input type="checkbox" data-ot ${v.other ? 'checked' : ''}></td><td><input data-nt value="${esc(v.note || '')}" style="width:100%"></td><td>${hit ? st('Counts', 'warn') : ''}</td></tr>`; }).join('')}</table>`);
  const collect = () => { const o = { ...doc, allowance: $('wAl').value === '' ? '' : +$('wAl').value, days: { ...(doc.days || {}) } }; document.querySelectorAll('tr[data-d]').forEach(tr => { const mm = tr.querySelector('[data-mm]').value, ot = tr.querySelector('[data-ot]').checked, nt = tr.querySelector('[data-nt]').value.trim(); if (mm === '' && !ot && !nt) delete o.days[tr.dataset.d]; else o.days[tr.dataset.d] = { ...(mm === '' ? {} : { mm: +mm }), ...(ot ? { other: true } : {}), ...(nt ? { note: nt } : {}) }; }); return o; };
  $('wM').onchange = e => { F.wm = e.target.value; view(); }; $('wAdd').onchange = e => { if (e.target.value) { F.wm = e.target.value; view(); } };
  $('wSave').onclick = async () => { try { await save(collect()); toast('Weather saved for ' + m); } catch (e) { toast('Could not save: ' + e.message, 6000); } };
  $('wImp').onclick = () => $('wFile').click(); $('wFile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; const by = {}; csvRows(await f.text()).forEach(r => { const dt = dateOf(r[0]), mm = parseFloat(r[1]); if (dt && !isNaN(mm)) (by[monthOf(dt)] = by[monthOf(dt)] || {})[dt] = mm; });
    const ms = Object.keys(by); if (!ms.length) return toast('No rows read. The file needs a date in the first column and millimetres in the second.', 7000);
    for (const k of ms) { const o = wxDoc(k); o.days = { ...(o.days || {}) }; Object.entries(by[k]).forEach(([dt, mm]) => { o.days[dt] = { ...(o.days[dt] || {}), mm }; }); await save(o); } toast(`Rainfall brought in for ${ms.length} month${ms.length === 1 ? '' : 's'}`, 5000); };
}

/* ---------------------------------------------------------------- variation price requests */
const VPR_ST = ['Issued', 'Response received', 'Accepted', 'Declined', 'Instructed as a Variation', 'Withdrawn'];
export const vprLive = v => ['Issued', 'Response received', 'Accepted'].includes(v.status);
const vprDue = v => v.respDue || (v.issued ? plus(v.issued, cfg().vprWD) : '');
export function vprState(v) {
  const due = vprDue(v);
  if (v.status === 'Issued' && !v.received && due) { const left = gap(today(), due); return { cls: left < 0 ? 'bad' : left <= 2 ? 'warn' : 'info', txt: left < 0 ? `Response ${W(-left)} overdue (was due ${nzDate(due)})` : `Response due ${nzDate(due)} (${W(left)} left)`, due, late: left < 0 }; }
  if (v.received && (v.timeDays === '' || v.timeDays == null) && vprLive(v)) return { cls: 'warn', txt: 'Response received with no critical path days stated. Ask for the figure, or record nil, before the Variation is directed.' };
  if (v.received && due && v.received > due) return { cls: 'grey', txt: `Response received ${W(gap(due, v.received))} late` };
  return { cls: 'grey', txt: '' };
}
export function vprView() {
  const L = of('vpr').filter(v => F.show === 'all' || vprLive(v)).sort((a, b) => natural(a.ref || '', b.ref || ''));
  body(`<div class="fbar"><select id="cShow"><option value="open">Live</option><option value="all" ${F.show === 'all' ? 'selected' : ''}>All</option></select><span style="flex:1"></span><button class="btn2 go" id="cNew">+ Variation price request</button></div>
    <p class="muted small">The Contractor's response is due on the date stated in the request, otherwise within ${cfg().vprWD} Working Days, and must state the Working Days that affect the critical path. Those days are the basis for any extension when the Variation is directed, so fix them before you instruct.</p>
    ${L.length ? `<table class="ftable"><tr><th>Ref</th><th>Request</th><th>Issued</th><th>Price</th><th>Time stated</th><th>Status</th><th>Position</th></tr>${L.map(v => { const s = vprState(v); return `<tr class="click" data-id="${esc(v.id)}"><td><b>${esc(v.ref || '')}</b></td><td>${esc(v.title || '')}${v.ciRef ? `<br><span class="muted small">${esc(v.ciRef)}</span>` : ''}</td><td>${v.issued ? esc(nzDate(v.issued)) : ''}</td><td>${v.price !== '' && v.price != null ? esc(money(v.price)) : ''}</td><td>${v.timeDays !== '' && v.timeDays != null ? W(+v.timeDays) : '<span class="muted">Not stated</span>'}</td><td>${st(v.status || '', vprLive(v) ? 'info' : 'grey')}</td><td>${s.txt ? st(s.cls === 'bad' ? 'Overdue' : s.cls === 'warn' ? 'Watch' : 'Note', s.cls) + ' ' + esc(s.txt) : ''}</td></tr>`; }).join('')}</table>` : '<div class="empty2">No variation price requests recorded.</div>'}`);
  $('cShow').onchange = e => { F.show = e.target.value; view(); }; $('cNew').onclick = () => editVpr(null); rowClick('#cBody tr[data-id]', editVpr);
}
export function editVpr(v) {
  const isNew = !v; v = v ? { ...v } : { id: uid(), kind: 'vpr', status: 'Issued', issued: today() };
  const spec = [{ k: 'ref', l: 'Ref' }, { k: 'status', l: 'Status', t: 'sel', L: VPR_ST }, { k: 'title', l: 'Work to be priced', full: true }, { k: 'issued', l: 'Issued', t: 'date' }, { k: 'respDue', l: 'Response date stated in the request (if any)', t: 'date' }, { k: 'received', l: 'Response received', t: 'date' }, { k: 'price', l: 'Price ($)', t: 'num' }, { k: 'timeDays', l: 'Critical path Working Days stated by the Contractor', t: 'num' }, { k: 'timeCost', l: 'Time-related cost included ($)', t: 'num' }, { k: 'instructedOn', l: 'Instructed as a Variation on', t: 'date' }, { k: 'ciRef', l: 'CI or variation reference' }, { k: 'eotDays', l: 'Extension granted with the instruction (Working Days)', t: 'num' }, { k: 'notes', l: 'Notes', t: 'ta', rows: 2 }];
  const s = isNew ? { txt: '' } : vprState(v);
  editor(isNew ? 'New variation price request' : `${v.ref} ${v.title}`, spec, v, isNew, s.txt ? `<div class="cbox"><div class="cclk">${st('9A', s.cls)} ${esc(s.txt)}</div></div>` : '', n => { if (!n.title) { toast('Say what is to be priced'); return null; } if (!n.ref) n.ref = nextRef('vpr', 'VPR'); if (n.received && n.status === 'Issued') n.status = 'Response received'; if (n.instructedOn) n.status = 'Instructed as a Variation'; return n; }, 'request');
}

/* ---------------------------------------------------------------- obligations */
const OWNERS = ['Contractor', 'Principal', 'Contract Administrator', 'Independent Certifier', 'Consultant'], FREQ = ['Once', 'Monthly', 'Each event', 'Ongoing'], CHK = ['', 'Complied', 'In part', 'Not complied', 'Not applicable'];
const thisMonth = () => today().slice(0, 7);
export function oblState(o, m = thisMonth()) {
  if (o.status === 'Complied' || o.status === 'Not applicable') return { cls: 'ok', txt: o.status };
  if (o.freq === 'Monthly') { const c = (o.checks || []).find(x => x.p === m); return c && c.s ? { cls: c.s === 'Complied' || c.s === 'Not applicable' ? 'ok' : 'bad', txt: `${m}: ${c.s}`, bad: c.s === 'Not complied' || c.s === 'In part' } : { cls: 'warn', txt: `${m}: not checked` }; }
  if (o.status === 'Not complied') return { cls: 'bad', txt: 'Not complied', bad: true };
  if (o.due) { const left = gap(today(), o.due); return left < 0 ? { cls: 'bad', txt: `Due ${nzDate(o.due)}, ${W(-left)} ago`, bad: true } : { cls: left <= 5 ? 'warn' : 'info', txt: `Due ${nzDate(o.due)}` }; }
  return { cls: 'grey', txt: o.freq || '' };
}
// The time obligations of the unamended NZS 3910:2023, as a starting point. Everything else comes from the project's own contract.
const STARTER = () => { const c = cfg(); return [
  { id: 'std-1032a', clause: '10.3.2(a)', owner: 'Contractor', freq: 'Each event', text: `Give the Contract Administrator and the Independent Certifier written notice of the circumstances relied on for an extension within ${c.noticeWD} Working Days of becoming aware of them.`, evidence: 'The notice, with the date and who it was given to' },
  { id: 'std-1032b', clause: '10.3.2(b)', owner: 'Contractor', freq: 'Each event', text: 'Give notice of the period of extension sought, in the first notice or in a second notice within a reasonable time.', evidence: 'The period claimed, in Working Days' },
  { id: 'std-1034', clause: '10.3.4', owner: 'Contract Administrator', freq: 'Each event', text: `Issue an Instruction within ${c.instructWD} Working Days of any agreement on an extension.`, evidence: 'The Instruction' },
  { id: 'std-1035', clause: '10.3.5', owner: 'Independent Certifier', freq: 'Each event', text: `Decide a claimed extension within ${c.icWD} Working Days of a request, or as soon as practicable after, with reasons.`, evidence: 'The Decision' }].map(o => ({ ...o, kind: 'obl', status: 'Open', ref: o.clause })); };
export function oblView() {
  const A = of('obl'), m = thisMonth(), L = A.filter(o => (!F.owner || o.owner === F.owner) && (F.show === 'all' || !['Complied', 'Not applicable'].includes(o.status))).sort((a, b) => natural(a.clause || '', b.clause || ''));
  body(`<div class="fbar"><select id="cShow"><option value="open">Open</option><option value="all" ${F.show === 'all' ? 'selected' : ''}>All</option></select><select id="cOwn"><option value="">Everyone</option>${OWNERS.map(o => `<option ${F.owner === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select><span style="flex:1"></span><button class="btn2 go" id="cNew">+ Obligation</button><button class="btn2" id="oStd">+ Time obligations from the standard</button><button class="btn2" id="oDoc">Read the contract for more (Intake)</button></div>
    <p class="muted small">${A.length} obligations · ${A.filter(o => oblState(o).bad).length} not met · ${A.filter(o => o.freq === 'Monthly' && !(o.checks || []).some(x => x.p === m && x.s)).length} monthly checks still to do for ${m}. Each line carries the clause, so a letter can cite it.</p>
    ${L.length ? `<table class="ftable"><tr><th>Clause</th><th>Obligation</th><th>Owed by</th><th>When</th><th>${m}</th><th>Position</th></tr>${L.map(o => { const s = oblState(o), c = (o.checks || []).find(x => x.p === m) || {}; return `<tr class="click" data-id="${esc(o.id)}"><td><b>${esc(o.clause || '')}</b></td><td>${esc(o.text || '')}${o.evidence ? `<br><span class="muted small">Evidence: ${esc(o.evidence)}</span>` : ''}</td><td>${esc(o.owner || '')}</td><td>${esc(o.freq || '')}${o.due ? '<br><span class="muted small">' + esc(nzDate(o.due)) + '</span>' : ''}</td><td>${o.freq === 'Monthly' ? `<select data-chk="${esc(o.id)}">${CHK.map(x => `<option ${x === (c.s || '') ? 'selected' : ''}>${x}</option>`).join('')}</select>` : ''}</td><td>${st(s.txt, s.cls)}</td></tr>`; }).join('')}</table>` : `<div class="empty2">${A.length ? 'Nothing matches.' : 'No obligations yet. Add the time obligations from the standard, then read the contract in Intake to propose the rest.'}</div>`}`);
  $('cShow').onchange = e => { F.show = e.target.value; view(); }; $('cOwn').onchange = e => { F.owner = e.target.value; view(); }; $('cNew').onclick = () => editObl(null); rowClick('#cBody tr[data-id]', editObl);
  $('oDoc').onclick = () => goTab('in');
  $('oStd').onclick = async () => { const have = new Set(all().map(x => x.id)), nu = STARTER().filter(o => !have.has(o.id) && !A.some(x => String(x.clause || '').startsWith(o.clause))); if (!nu.length) return toast('Already added'); await S.store.bulkSave(S.project.id, COLL, nu.map(o => ({ ...o, updated: new Date().toISOString(), updatedBy: S.user.email }))); toast(nu.length + ' added'); };
  document.querySelectorAll('[data-chk]').forEach(x => x.onchange = async () => { const o = all().find(y => y.id === x.dataset.chk); await save({ ...o, checks: [...(o.checks || []).filter(c => c.p !== m), { p: m, s: x.value, on: today() }] }); });
}
export function editObl(o) {
  const isNew = !o; o = o ? { ...o } : { id: uid(), kind: 'obl', owner: 'Contractor', freq: 'Once', status: 'Open' };
  const spec = [{ k: 'clause', l: 'Clause' }, { k: 'owner', l: 'Owed by', t: 'sel', L: OWNERS }, { k: 'text', l: 'Obligation', t: 'ta', rows: 3 }, { k: 'freq', l: 'When', t: 'sel', L: FREQ }, { k: 'due', l: 'Due (for a one-off)', t: 'date' }, { k: 'status', l: 'Status', t: 'sel', L: ['Open', 'Complied', 'Not complied', 'Not applicable'] }, { k: 'evidence', l: 'Evidence that shows it was met', full: true }, { k: 'notes', l: 'Notes', t: 'ta', rows: 2 }];
  const hist = (o.checks || []).length ? `<p class="muted small">${o.checks.slice().sort((a, b) => a.p.localeCompare(b.p)).map(c => `${esc(c.p)}: ${esc(c.s || 'not checked')}`).join(' · ')}</p>` : '';
  editor(isNew ? 'New obligation' : `Clause ${o.clause}`, spec, o, isNew, hist, n => { if (!n.text) { toast('Say what the obligation is'); return null; } n.ref = n.clause || n.ref || nextRef('obl', 'OB'); return n; }, 'obligation');
}
// vpr and obligation items for the "needs attention" list in contract.js
export function extraRunning(R) {
  of('vpr').forEach(v => { const s = vprState(v); if (s.cls === 'bad' || s.cls === 'warn') R.push({ id: v.id, what: `${v.ref} ${v.title}`, txt: s.txt, due: s.due || '', cls: s.cls, who: 'Contractor', tab: 'vpr' }); });
  of('obl').forEach(o => { const s = oblState(o); if (s.bad) R.push({ id: o.id, what: `Clause ${o.clause} ${String(o.text).slice(0, 60)}`, txt: s.txt, due: o.due || '', cls: 'bad', who: o.owner || '', tab: 'obl' }); });
}

/* ---------------------------------------------------------------- intake: documents and emails into the registers */
// One instruction serves the in-app AI helper and a paste into Claude. The reply is a single JSON block.
// names already in the registers, so a misheard name in a summary can be matched and a new one spotted
export const people = () => { const c = cfg(), out = new Set(); [c.ca, c.ic, c.designLead].filter(Boolean).forEach(x => out.add(x));
  all().forEach(i => { if (i.kind === 'action' || i.kind === 'decision') String(i.owner || '').split(/\s*[\/,&]\s*/).forEach(x => x.trim() && out.add(x.trim())); if (i.kind === 'info') { if (i.person) String(i.person).split(/\s*,\s*/).forEach(x => x && out.add(x + (i.owner ? ' (' + i.owner + ')' : ''))); } });
  return [...out].filter(x => x.length < 60).slice(0, 90); };
export function handoverText(ctx, text) {
  const c = cfg(), T = of('time').filter(timeLive), I = of('info').filter(i => infoOpen(i) && isOwed(i));
  return `You are helping the Contract Administrator on ${S.project.name} (${c.form}). Below is ${ctx.label}. Read it and propose entries for the project registers.
Reply with one JSON object only, in this shape, and nothing else. Leave out any list that has nothing in it.
{"updates":[{"ref":"A-01","status":"Open|In progress|Blocked|Done|Closed","note":"what was said, one sentence"}],
 "actions":[{"text":"new action, starting with a verb","owner":"a named person","due":"YYYY-MM-DD or empty","cat":"workstream in a few words"}],
 "decisions":[{"text":"decision made or needed","madeBy":"who made it, if made","owner":"who it sits with, if still needed","stage":"Awaiting decision|Decided"}],
 "decisionUpdates":[{"ref":"DEC-05","stage":"only if it moved: Decided|Documented|Priced|Instructed|Confirmed on site","note":"what was said, one sentence"}],
 "queries":["anything you could not place or that looks wrong: a name not in PEOPLE, a date that does not fit, a statement that conflicts with the registers"],
 "time":[{"title":"a delay or programme impact the contractor raised for the first time","aware":"${ctx.date}","note":"who said what"}],
 "delays":[{"title":"what held up the work","cause":"Contractor|Principal's side|Neutral","category":"Procurement or supply|Rework or defective work|Resourcing|Sequencing or planning|Health and safety|Late information|Change by the Principal|Access or site|Weather|Authority or utility|Other","from":"YYYY-MM-DD","to":"YYYY-MM-DD or empty if still running","activity":"programme activity affected","timeRefs":"notice refs it bears on","evidence":"the words or figures that show it"}],
 "info":[{"ref":"RFI 57","status":"Closed","answered":"YYYY-MM-DD","note":"how it was answered"}],
 "obligations":[{"clause":"5.22.1","owner":"Contractor|Principal|Contract Administrator|Independent Certifier|Consultant","freq":"Once|Monthly|Each event|Ongoing","text":"what must be done, in the contract's terms","evidence":"what would show it was done"}],
 "vprs":[{"title":"work priced","price":0,"timeDays":0,"received":"YYYY-MM-DD"}]}
Rules: use only what the document says; do not invent owners, dates or days; keep the speaker's key phrases; New Zealand English; no em dashes.
The date of this meeting or document is ${ctx.date} (${nzDate(ctx.date)}). Machine-written summaries (TicNote and similar) often carry wrong dates and misheard names. Read "today" and "end of day" as that date, never give a deadline that falls before it, and match a name to PEOPLE where the sound is close ("Christian" for Kristian, "Wingate's" for Wingates, "jib" for GIB). Put what you cannot place in "queries" and do not guess. "The presenter" or "the speaker" is usually the Contract Administrator${c.ca ? ', ' + c.ca : ''}.
Where an open action or decision below already covers a matter, update it ("updates", "decisionUpdates") and do not raise a new one. Raise one action per owner and task, with the figures and names that were said. Ignore any "AI suggestions" section: record what the meeting said, not advice added afterwards. Record delay events on every side, including late information from the design team and changes by the Principal, because the record must be complete. A cause is the Contractor's where it is the Contractor's own supply, labour, planning, workmanship or safety. "obligations" is for a contract, specification or special conditions: one entry per dated or repeating duty, with its clause number.
LIVE NOTICES AND CLAIMS
${T.map(t => `${t.ref} | ${t.title}`).join('\n') || 'none'}
OPEN ACTIONS
${(ctx.actions || of('action').filter(actOpen)).slice(0, 80).map(a => `${a.ref} | ${a.owner || 'no owner'} | ${a.text}`).join('\n') || 'none'}
OPEN DECISIONS
${of('decision').filter(decOpen).slice(0, 60).map(d => `${d.ref} | ${d.stage} | ${d.owner || ''} | ${String(d.text || '').split('\n')[0].slice(0, 140)}`).join('\n') || 'none'}
PEOPLE
${people().join('; ') || 'none listed yet'}
OPEN RFIS
${I.slice(0, 60).map(i => `${i.ref} | ${i.subject}`).join('\n') || 'none'}
DOCUMENT
${text}`;
}
export function parseReply(txt) { const a = String(txt || '').indexOf('{'), b = String(txt || '').lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(String(txt).slice(a, b + 1)); } catch (e) { return null; } }
// Turn a reply into a list of proposals { t, txt, sub, cls, run }. Kept apart from the screen so it can be tested.
export function proposals(ctx, j) {
  const P = [], cnt = {}, num = (kind, pre) => { cnt[kind] = (cnt[kind] || 0) + 1; return pre + '-' + String(+nextRef(kind, pre).split('-')[1] + cnt[kind] - 1).padStart(2, '0'); }, src = `${ctx.label}${ctx.link ? ' (' + ctx.link + ')' : ''}`, okSt = s => ACT_ST.includes(s);
  (j.updates || []).forEach(u => { const a = of('action').find(x => key(x.ref) === key(u.ref)); if (a) P.push({ t: 'Update', cls: 'grey', txt: `${a.ref} ${a.text}`, sub: `${u.status || a.status}: ${u.note || ''}`, run: () => save({ ...a, status: okSt(u.status) ? u.status : a.status, updates: [...(a.updates || []).filter(x => !ctx.id || x.m !== ctx.id), { m: ctx.id || '', d: ctx.date, s: ctx.series || '', status: okSt(u.status) ? u.status : a.status, note: u.note || '' }] }) }); });
  (j.actions || []).filter(x => x.text).forEach(x => { const ref = num('action', 'A'); P.push({ t: 'New action', cls: 'info', txt: x.text, sub: `${x.owner || 'No owner'}${dateOf(x.due) ? ', due ' + nzDate(dateOf(x.due)) : ', no date'}`, run: () => save({ id: uid(), kind: 'action', ref, text: x.text, owner: x.owner || '', due: dateOf(x.due), cat: x.cat || '', status: 'Open', raised: ctx.date, series: ctx.series ? [ctx.series] : [], notes: ctx.series ? '' : 'From ' + src, updates: [{ m: ctx.id || '', d: ctx.date, s: ctx.series || '', status: 'Open', note: 'Raised' }] }) }); });
  (j.decisions || []).filter(x => x.text).forEach(x => { const ref = num('decision', 'DEC'), sg = STAGES.includes(x.stage) ? x.stage : 'Decided'; P.push({ t: sg === 'Decided' ? 'Decision made' : 'Decision needed', cls: 'info', txt: x.text, sub: sg === 'Decided' ? x.madeBy || '' : x.owner ? 'With ' + x.owner : '', run: () => save({ id: uid(), kind: 'decision', ref, text: x.text, madeBy: x.madeBy || '', owner: x.owner || '', madeOn: sg === 'Awaiting decision' ? '' : ctx.date, raised: ctx.date, meeting: ctx.id || '', stage: sg, stageOn: today(), source: ctx.label, link: ctx.link || '' }) }); });
  (j.decisionUpdates || []).forEach(u => { const d = of('decision').find(x => key(x.ref) === key(u.ref)); if (!d || !(u.note || u.stage)) return; const sg = STAGES.includes(u.stage) && u.stage !== d.stage ? u.stage : '';
    P.push({ t: 'Decision update', cls: 'grey', txt: `${d.ref} ${String(d.text || '').split('\n')[0]}`, sub: `${sg ? 'Moves to ' + sg + '. ' : ''}${u.note || ''}`, run: () => save({ ...d, ...(sg ? { stage: sg, stageOn: today() } : {}), notes: [d.notes, `${nzDate(ctx.date)}${ctx.series ? ' (' + ctx.series + ')' : ''}: ${u.note || 'moved to ' + sg}`].filter(Boolean).join('\n') }) }); });
  (j.time || []).filter(x => x.title).forEach(x => { const ref = num('time', 'M'); P.push({ t: 'Delay raised by the contractor', cls: 'bad', txt: x.title, sub: `Contractor aware ${nzDate(dateOf(x.aware) || ctx.date)}. ${x.note || ''}`, run: () => save({ id: uid(), kind: 'time', ref, type: TIME_TYPES[0], title: x.title, ground: 'Not stated', status: 'Raised, no notice', aware: dateOf(x.aware) || ctx.date, awareNote: src, notes: x.note || '' }) }); });
  (j.delays || []).filter(x => x.title && dateOf(x.from)).forEach(x => { const ref = num('delay', 'DE'), cause = CAUSES.includes(x.cause) ? x.cause : 'Neutral'; P.push({ t: 'Delay event: ' + cause, cls: causeCls(cause), txt: x.title, sub: `${nzDate(dateOf(x.from))}${dateOf(x.to) ? ' to ' + nzDate(dateOf(x.to)) : ', running'}${x.activity ? '. ' + x.activity : ''}${x.timeRefs ? '. Bears on ' + x.timeRefs : ''}. ${x.evidence || ''}`, run: () => save({ id: uid(), kind: 'delay', ref, title: x.title, cause, category: CATS.includes(x.category) ? x.category : 'Other', from: dateOf(x.from), to: dateOf(x.to), activity: x.activity || '', critical: 'Not known', timeRefs: x.timeRefs || '', evidence: `${x.evidence || ''} [${src}]`.trim(), link: ctx.link || '' }) }); });
  (j.info || []).forEach(u => { const i = of('info').find(x => key(x.ref) === key(u.ref)); if (i) P.push({ t: 'Information item', cls: 'grey', txt: `${i.ref} ${i.subject}`, sub: `${u.status || ''}${dateOf(u.answered) ? ' ' + nzDate(dateOf(u.answered)) : ''}. ${u.note || ''}`, run: () => save({ ...i, status: /closed/i.test(u.status || '') ? 'Closed' : i.status, answered: dateOf(u.answered) || i.answered || '', notes: [i.notes, u.note ? `${u.note} [${src}]` : ''].filter(Boolean).join('\n') }) }); });
  (j.obligations || []).filter(x => x.text).forEach(x => { const id = 'obl-' + key(x.clause || x.text.slice(0, 30)); if (all().some(y => y.id === id)) return; P.push({ t: 'Obligation', cls: 'info', txt: `${x.clause || ''} ${x.text}`, sub: `${x.owner || 'Contractor'}, ${x.freq || 'Once'}${x.evidence ? '. Evidence: ' + x.evidence : ''}`, run: () => save({ id, kind: 'obl', ref: x.clause || '', clause: x.clause || '', text: x.text, owner: OWNERS.includes(x.owner) ? x.owner : 'Contractor', freq: FREQ.includes(x.freq) ? x.freq : 'Once', evidence: x.evidence || '', status: 'Open', notes: 'From ' + src }) }); });
  (j.vprs || []).filter(x => x.title).forEach(x => { const ref = num('vpr', 'VPR'); P.push({ t: 'Variation price response', cls: 'info', txt: x.title, sub: `${x.price ? money(x.price) : 'No price'}, ${x.timeDays != null && x.timeDays !== '' ? W(+x.timeDays) : 'no time stated'}`, run: () => save({ id: uid(), kind: 'vpr', ref, title: x.title, status: 'Response received', received: dateOf(x.received) || ctx.date, price: x.price ?? '', timeDays: x.timeDays ?? '', notes: 'From ' + src }) }); });
  return P;
}
export function applyReply(ctx, txt, back) {
  const j = parseReply(txt); if (!j) { toast('Could not find the JSON block in that reply', 6000); return back && back(); }
  const P = proposals(ctx, j), Q = (Array.isArray(j.queries) ? j.queries : []).map(x => String(x || '').trim()).filter(Boolean); if (!P.length && !Q.length) { toast('Nothing to bring in from that reply', 5000); return back && back(); }
  modal(`<h2>Proposed from ${esc(ctx.label)}</h2><p class="muted small">Untick anything that is wrong. Nothing is saved until you press Apply. Check every delay event: the cause and the dates are yours to stand behind.</p>${Q.length ? `<div class="cbox"><b>To check (${Q.length})</b><ol class="small" style="margin:4px 0 0 18px">${Q.map(q => `<li>${esc(q)}</li>`).join('')}</ol></div>` : ''}${P.map((p, i) => `<label class="cprop"><input type="checkbox" data-p="${i}" checked> <span>${st(p.t, p.cls)} <b>${esc(p.txt)}</b><br><span class="muted small">${esc(p.sub)}</span></span></label>`).join('')}<div class="act"><button id="ppX">Cancel</button><button class="go" id="ppOk">Apply</button></div>`, true);
  $('ppX').onclick = () => { closeModal(); back && back(); };
  $('ppOk').onclick = async () => { const pick = [...document.querySelectorAll('[data-p]')].filter(x => x.checked).map(x => P[+x.dataset.p]); for (const p of pick) await p.run(); if (Q.length && ctx.id) { const m = all().find(x => x.id === ctx.id && x.kind === 'meeting'); if (m) await save({ ...m, queries: Q }); } closeModal(); toast(pick.length + ' applied'); if (back) setTimeout(() => back(Q), 300); };
}
async function docxText(bytes) { if (!window.JSZip) await loadScript('lib/jszip.min.js'); const z = await window.JSZip.loadAsync(bytes), f = z.file('word/document.xml'); if (!f) return ''; return (await f.async('string')).replace(/<\/w:p>/g, '\n').replace(/<w:tab\/>/g, '\t').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/\n{3,}/g, '\n\n'); }
export async function fileText(file, max = 60000) { const b = await file.arrayBuffer(); return (/\.docx$/i.test(file.name) ? await docxText(b) : await FT.textOf(b, file.name, max)).slice(0, max); }
const IN = { name: '', text: '', date: today(), mail: '' };
/* --- forwarded emails, through the project's Google helper (admin key needed) --- */
const INBOX = { list: null, at: 0, err: '', addr: '' };
export const mailTag = () => String(cfg().mailTag || (S.project && S.project.name || '').split(/\s+/)[0] || '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const inboxCount = () => (INBOX.list || []).length;
async function helper(action, extra) {
  const h = S.ai || {}; if (!h.helperUrl) throw new Error('nohelper');
  const r = await fetch(h.helperUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key: h.helperKey || '', adminKey: (S.aiAdmin || {}).adminKey || '', action, ...(extra || {}) }), redirect: 'follow' });
  let j; try { j = JSON.parse(await r.text()); } catch (e) { throw new Error('The helper sent back something unexpected'); } if (j.error) throw new Error(j.error); return j;
}
export async function inboxCheck(force) {
  if (!force && INBOX.at && Date.now() - INBOX.at < 10 * 60e3) return; INBOX.at = Date.now();
  try { const j = await helper('inboxGet', { tag: mailTag() }); if (!Array.isArray(j.items)) { INBOX.err = 'old'; INBOX.list = []; return; } INBOX.list = j.items; INBOX.addr = j.addr || ''; INBOX.err = ''; }
  catch (e) { INBOX.err = e.message === 'nohelper' ? 'nohelper' : e.message; INBOX.list = INBOX.list || []; }
}
// The first look this session happens in the background; the page redraws if anything is waiting.
export function inboxNote() { if (INBOX.at) return; inboxCheck().then(() => { if (inboxCount() && $('cBody')) view(); }); }
const sentLine = t => { const m = /^\s*(?:Sent|Date):\s*(.+)$/m.exec(t || ''); if (!m) return ''; const d = new Date(m[1].replace(/\s+at\s+/i, ' ')); return isNaN(d) ? '' : isoOf(d); };
function inboxHtml() {
  const tag = mailTag(), L = INBOX.list || [];
  const how = INBOX.addr ? `Forward to <b>${esc(INBOX.addr)}</b>, or put <b>[${esc(tag)}]</b> in the subject.` : `Forward to your helper's Gmail address with <b>+${esc(tag)}</b> before the @, or put <b>[${esc(tag)}]</b> in the subject.`;
  const err = INBOX.err === 'nohelper' ? 'This project has no Google helper yet (menu, AI). Until then, drag the email from Outlook onto the box below.' : INBOX.err === 'old' ? 'The Google helper needs updating to version 4 to read forwarded emails (see helper/Code.gs, five steps). Until then, drag the email from Outlook onto the box below.' : INBOX.err ? 'Could not check: ' + INBOX.err : '';
  return `<div class="cinbox"><div class="fbar" style="margin:0"><b>Forwarded emails${L.length ? ` (${L.length} waiting)` : ''}</b><span style="flex:1"></span><button class="btn2" id="ibChk">Check now</button></div>
    ${err ? `<p class="small" style="color:#a32222">${esc(err)}</p>` : `<p class="muted small">${how}</p>`}
    ${L.length ? `<ul class="clist">${L.map((m, i) => `<li${IN.mail === m.id ? ' style="background:#eef6f3"' : ''}><b>${esc(m.subject || '(no subject)')}</b> <span class="muted small">${esc(m.from)} · ${esc(nzDate(m.date.slice(0, 10)))}${m.files.length ? ' · ' + m.files.length + ' attachment' + (m.files.length === 1 ? '' : 's') : ''}</span><br><button class="btn2" data-ib="${i}">Read into Intake</button>${m.files.map(f => ` <button class="btn2" data-ia="${i}:${f.n}" title="Read this attachment into Intake">📎 ${esc(f.name.slice(0, 40))}</button>`).join('')} <button class="btn2" data-id2="${i}">Mark as filed</button></li>`).join('')}</ul>` : INBOX.at && !err ? '<p class="muted small">Nothing waiting.</p>' : ''}</div>`;
}
function inboxWire(take) {
  const L = INBOX.list || [], rd = () => { INBOX.at = 0; intakeView(); };
  $('ibChk').onclick = async () => { $('ibChk').disabled = true; $('ibChk').textContent = 'Checking…'; await inboxCheck(true); intakeView(); };
  document.querySelectorAll('[data-ib]').forEach(b => b.onclick = () => { const m = L[+b.dataset.ib]; IN.mail = m.id; IN.name = m.subject || 'Email'; IN.date = sentLine(m.text) || m.date.slice(0, 10); IN.text = `From: ${m.from}\nTo: ${m.to}\nForwarded: ${m.date.slice(0, 10)}\nSubject: ${m.subject}\nAttachments: ${m.files.map(f => f.name).join(', ') || 'none'}\n\n${m.text}`; intakeView(); $('inSt').textContent = 'Email read in. Check the date (the original sent date where the forward shows it), then read it. Mark it as filed when you are done.'; });
  document.querySelectorAll('[data-ia]').forEach(b => b.onclick = async () => { const [i, n] = b.dataset.ia.split(':'), m = L[+i]; $('inSt').textContent = 'Fetching the attachment…'; try { const j = await helper('inboxFile', { id: m.id, n: +n }), bin = Uint8Array.from(atob(j.data), c => c.charCodeAt(0)); IN.mail = m.id; IN.name = ''; IN.date = sentLine(m.text) || m.date.slice(0, 10); const dt = sentLine(m.text) || m.date.slice(0, 10); await take(new File([bin], j.name, { type: j.mime })); IN.date = dt; if ($('inDate')) $('inDate').value = dt; } catch (e) { $('inSt').textContent = 'Could not fetch it: ' + e.message; } });
  document.querySelectorAll('[data-id2]').forEach(b => b.onclick = async () => { const m = L[+b.dataset.id2]; try { await helper('inboxDone', { tag: mailTag(), id: m.id }); INBOX.list = L.filter(x => x !== m); if (IN.mail === m.id) IN.mail = ''; toast('Filed. It will not be listed again.'); intakeView(); } catch (e) { toast('Could not mark it: ' + e.message, 6000); } });
}
export function intakeView() {
  if (!INBOX.at) inboxCheck().then(() => { if ($('ibChk')) intakeView(); });
  body(`${inboxHtml()}<div id="inDrop" class="aedrop" style="margin-bottom:10px">Drop a document or email here (PDF, Word, an email dragged from Outlook, text), or <a href="#" id="inPick">choose a file</a>.<input type="file" id="inFile" accept=".pdf,.docx,.msg,.eml,.txt,.md,.csv,.htm,.html" hidden></div>
    <div class="grid"><label class="f">What it is<input id="inName" value="${esc(IN.name)}" placeholder="e.g. C3 contractor report, October 2026"></label><label class="f">Its date<input type="date" id="inDate" value="${esc(IN.date)}"></label><label class="f full">Text (read from the file, or paste it here)<textarea id="inText" rows="10">${esc(IN.text)}</textarea></label></div>
    <p><button class="btn2 go" id="inAI">✨ Read it and propose entries</button> <button class="btn2" id="inHand">Copy a hand-over for Claude</button> <button class="btn2" id="inPaste">Paste Claude's reply</button> <span id="inSt" class="muted small"></span></p>
    <p class="muted small">The reader proposes actions, decisions, delay events on every side, RFI answers, variation responses and, from a contract or specification, obligations with their clause numbers. You approve each one. Long documents are read in the first ${Math.round(60000 / 1000)},000 characters: for a full contract, take it a section at a time. "Read it" sends the text to this project's AI helper; the hand-over copies it for you to paste to Claude yourself.</p>`);
  const keep = () => { IN.name = $('inName').value.trim(); IN.date = $('inDate').value || today(); IN.text = $('inText').value; }, ctx = () => ({ date: IN.date, label: IN.name || 'a document', link: '' });
  const take = async f => { $('inSt').textContent = 'Reading ' + f.name + '…'; try { const t = await fileText(f); keep(); IN.text = t; if (!IN.name) IN.name = f.name.replace(/\.[^.]+$/, ''); intakeView(); $('inSt').textContent = t ? `${t.length.toLocaleString()} characters read from ${f.name}.` : 'No text could be read from that file. If it is a scan, paste the text instead.'; } catch (e) { $('inSt').textContent = 'Could not read it: ' + e.message; } };
  inboxWire(take);
  $('inPick').onclick = e => { e.preventDefault(); $('inFile').click(); }; $('inFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) take(f); };
  const dz = $('inDrop'); dz.ondragover = e => { e.preventDefault(); dz.classList.add('over'); }; dz.ondragleave = () => dz.classList.remove('over'); dz.ondrop = e => { e.preventDefault(); dz.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) take(f); };
  $('inAI').onclick = async () => { keep(); if (!IN.text.trim()) return toast('Add the text first'); $('inSt').textContent = 'Reading…'; try { const ans = await aiCall(handoverText(ctx(), IN.text)); applyReply(ctx(), ans, () => view()); } catch (e) { $('inSt').textContent = 'The AI helper could not read it: ' + e.message + '. Use the hand-over for Claude instead.'; } };
  $('inHand').onclick = async () => { keep(); const t = handoverText(ctx(), IN.text.trim() || '[paste the document text here]'); try { await navigator.clipboard.writeText(t); toast('Copied. Paste it to Claude, then bring the reply back with "Paste Claude\'s reply".', 6000); } catch (e) { outBox('Hand-over for Claude', t, 'Copy this to Claude.'); } };
  $('inPaste').onclick = () => { keep(); modal(`<h2>Paste Claude's reply</h2><textarea id="pjT" rows="12" style="width:100%" placeholder="Paste the reply, including the block that starts with {"></textarea><div class="act"><button id="pjX">Cancel</button><button class="go" id="pjOk">Read it</button></div>`, true); $('pjX').onclick = closeModal; $('pjOk').onclick = () => applyReply(ctx(), $('pjT').value, () => view()); };
}

/* ---------------------------------------------------------------- letters from the register */
const head = (to, subj) => { const c = cfg(); return `${nzDate(today())}\n\n${to}\n\nCopy: ${c.ic ? c.ic + ', Independent Certifier; ' : ''}${c.principal || 'the Principal'}\n\n${S.project.name}: ${subj}\n\nI write as Contract Administrator under the Contract (${c.form}).\n\n`; };
const sign = () => `\n${cfg().ca || 'Contract Administrator'}\nContract Administrator`;
const RESERVE = 'Nothing in this letter is an acceptance that any notice was given within the time the Contract requires, or that any entitlement to an extension of time or to Cost arises. The Principal\'s rights under the Contract are reserved in full.';
export function letterPeriod(by = plus(today(), 10)) {
  const T = of('time').filter(t => timeLive(t) && t.received && !(+t.daysClaimed > 0)); if (!T.length) return '';
  return head(cfg().contractor || 'The Contractor', 'notices of delay: period claimed') + `1. The following notices have been given and none states a period of extension:\n${T.map(t => `   ${t.ref} ${t.title}, notice given ${nzDate(t.received)}`).join('\n')}\n2. Clause 10.3.2(b) requires notice of the details of the period sought, in the first notice or within a reasonable time after it.\n3. Please provide for each notice by ${nzDate(by)}:\n   (a) the ground relied on under clause 10.3.1;\n   (b) the circumstances relied on and the date the Contractor first became aware of them, with the supporting record;\n   (c) the period claimed in Working Days and the part of the Contract Works it applies to;\n   (d) the effect on the critical path, shown against the current programme;\n   (e) the steps taken and proposed to mitigate the delay;\n   (f) any time-related Cost claimed, with its basis.\n4. If no extension is to be claimed under a notice, please confirm that in writing so it can be closed.\n5. I will then meet with you under clause 10.3.4 to work through each claim.\n\n${RESERVE}\n` + sign();
}
export function letterInstruction(t) {
  const c = cfg(), days = t.grantedDays !== '' && t.grantedDays != null ? t.grantedDays : t.recDays;
  return head(c.contractor || 'The Contractor', `Instruction: extension of time, ${t.ref}`) + `1. This Instruction is issued under clause 10.3.4 and records the agreement reached on ${t.agreedOn ? nzDate(t.agreedOn) : '[date]'} on ${t.ref} ${t.title}.\n2. Ground: ${t.ground || '[ground]'}.\n3. Extension agreed: ${days !== '' && days != null ? W(+days) : '[number] Working Days'}${t.sp ? ', applying to ' + t.sp : ''}.\n4. The Due Date for Completion is adjusted accordingly. [State the new date.]\n5. ${costGround(t) ? `Time-related Cost: ${c.concurrent && t.excDays !== '' && t.excDays != null ? W(Math.max(0, (+t.excDays || 0) - (+t.inexcDays || 0))) + ' at the Working Day rate, the balance of the period being concurrent with delay for which the Contractor is responsible (Special Condition 10.3.9)' : '[number] Working Days at the Working Day rate'}.` : 'This ground carries time only. No time-related Cost is payable.'}\n6. This Instruction is in full and final settlement of ${t.ref}. Please update the programme to reflect it.\n` + sign();
}
export function letterVpr() {
  const L = of('vpr').filter(v => vprState(v).late); if (!L.length) return '';
  return head(cfg().contractor || 'The Contractor', 'variation price requests: responses overdue') + `1. The Contractor's Response to the following requests is overdue:\n${L.map(v => `   ${v.ref} ${v.title}, issued ${nzDate(v.issued)}, response due ${nzDate(vprState(v).due)}`).join('\n')}\n2. Each Response is to give a fixed lump sum price, fully broken down, and to state the Working Days that affect the critical path.\n3. Please provide each Response by ${nzDate(plus(today(), 5))}. If a Response is not provided, the Principal's rights in respect of the work are reserved.\n` + sign();
}
export function letterObl(owner = 'Contractor') {
  const m = thisMonth(), L = of('obl').filter(o => o.owner === owner && oblState(o).bad); if (!L.length) return '';
  return head(owner === 'Contractor' ? (cfg().contractor || 'The Contractor') : owner, 'requirements of the Contract not yet met') + `The following requirements have not been met. Please attend to each by ${nzDate(plus(today(), 5))} and confirm in writing when done.\n\n${L.map((o, i) => `${i + 1}. Clause ${o.clause}: ${o.text}${o.evidence ? `\n   Required: ${o.evidence}.` : ''}\n   Position: ${oblState(o, m).txt}.`).join('\n')}\n\nThe Principal's rights under the Contract are reserved.\n` + sign();
}
export function letters() {
  const T = of('time').filter(t => t.agreedOn && !t.instructedOn), opt = [['period', 'Request the period claimed on notices with no days', letterPeriod()], ...T.map(t => ['ins' + t.id, `Instruction recording the agreed extension: ${t.ref}`, letterInstruction(t)]), ['vpr', 'Variation price responses overdue', letterVpr()], ['obl', 'Contract requirements not met by the Contractor', letterObl('Contractor')], ['chase', 'Chase list by consultant', chaseText()]];
  modal(`<h2>Letters from the register</h2><p class="muted small">Each is written from what the registers hold today. Read it, add what only you know, and have anything that reserves or asserts a right reviewed before it goes.</p>${opt.map(([k, l, t]) => `<div class="cprop" ${t ? `data-l="${k}"` : 'style="opacity:.5;cursor:default"'}><span><b>${esc(l)}</b><br><span class="muted small">${t ? 'Ready' : 'Nothing in the register calls for this today'}</span></span></div>`).join('')}<div class="act"><button id="ltX">Close</button></div>`, true);
  $('ltX').onclick = closeModal; document.querySelectorAll('[data-l]').forEach(x => x.onclick = () => { const o = opt.find(y => y[0] === x.dataset.l); outBox(o[1], o[2], 'A draft from the register. Check it before it is sent.'); });
}

/* ---------------------------------------------------------------- evidence pack for one notice or claim */
export function packHtml(t, internal) {
  const c = cfg(), con = concurrency(t), C = clocks(t), I = of('info').filter(i => cites(t.infoRefs, i.ref) || cites(i.timeRefs, t.ref)), P = progs(), b = P.find(p => p.baseline) || P[0], cur = P[P.length - 1];
  const acts = [...new Set(con.events.map(d => String(d.activity || '').toLowerCase()).filter(Boolean))], cmp = b && cur && b !== cur ? progCompare(b, cur).filter(r => acts.some(a => r.n.toLowerCase().includes(a))) : [], e = exposure(t);
  const row = (k, v) => v === '' || v == null ? '' : `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`, tb = (h, R) => R.length ? `<table><tr>${h.map(x => `<th>${esc(x)}</th>`).join('')}</tr>${R.map(r => `<tr>${r.map(x => `<td>${esc(x == null ? '' : x)}</td>`).join('')}</tr>`).join('')}</table>` : '<p>None recorded.</p>';
  return `<!doctype html><html lang="en-NZ"><head><meta charset="utf-8"><title>${esc(t.ref)} evidence pack</title><style>body{font:11pt/1.45 Arial,sans-serif;color:#18232f;max-width:900px;margin:24px auto;padding:0 18px}h1{font:700 18pt 'Times New Roman',serif;color:#011C35;border-bottom:2px solid #011C35;padding-bottom:6px}h2{font:700 13pt 'Times New Roman',serif;color:#011C35;margin-top:22px}table{border-collapse:collapse;width:100%;margin:6px 0 10px}th,td{border:1px solid #cfd6dd;padding:5px 8px;text-align:left;vertical-align:top;font-size:10pt}th{background:#eef2f5;white-space:nowrap}.k th{width:230px}.n{color:#6a7886;font-size:9.5pt}.w{border:1px solid #c44;background:#fdeeee;padding:8px 10px;font-weight:700}</style></head><body>
<h1>${esc(S.project.name)}: ${esc(t.ref)} ${esc(t.title)}</h1><p class="n">Evidence pack prepared ${esc(nzDate(today()))} by ${esc(c.ca || 'the Contract Administrator')} from the project record. ${esc(c.form)}.</p>
${internal ? '<p class="w">Internal: contains the Contract Administrator\'s assessment. Not for issue to the Contractor.</p>' : ''}
<h2>1. The notice or claim</h2><table class="k">${row('Type', t.type)}${row('Ground relied on', t.ground)}${row('Status', t.status)}${row('Contractor became aware', t.aware ? nzDate(t.aware) : 'Not recorded')}${row('Evidence for that date', t.awareNote)}${row('Written notice received', t.received ? nzDate(t.received) : 'None')}${row('Given to the Independent Certifier', t.received ? (t.toIC ? 'Yes' : 'Not recorded') : '')}${row('Working Days claimed', +t.daysClaimed > 0 ? t.daysClaimed : 'None stated')}${row('Applies to', t.sp)}</table>
<h2>2. Time limits</h2>${tb(['Clause', 'Position'], C.map(x => [x.clause, x.txt]))}<p class="n">Notice of the grounds is required within ${esc(c.noticeWD)} Working Days of the Contractor becoming aware (10.3.2(a))${c.noticeStrict ? ', and the special conditions make strict compliance a condition precedent' : ''}.${c.critPath ? ' No extension is available unless the delay affects the critical path.' : ''}</p>
<h2>3. Delay events on the record</h2>${tb(['Ref', 'Event', 'Cause', 'From', 'To', 'Activity', 'Evidence'], con.events.sort((x, y) => String(x.from).localeCompare(String(y.from))).map(d => [d.ref, d.title, d.cause, nzDate(d.from), d.to ? nzDate(d.to) : 'Running', (d.activity || '') + (d.critical === 'Yes' ? ' (critical)' : ''), d.evidence]))}
${con.events.length ? `<p>Working Days covered by events with a cause on the Principal's side or neutral: <b>${con.exc}</b>. Working Days covered by events with a cause on the Contractor's side: <b>${con.inexc}</b>. Working Days where both were running: <b>${con.both}</b>.</p>` : ''}
<h2>4. Information items</h2>${tb(['Ref', 'Subject', 'Held by', 'Raised', 'Required', 'Answered', 'Position'], I.map(i => { const s = infoState(i); return [i.ref, i.subject, i.owner, i.raised ? nzDate(i.raised) : '', needOf(i) ? nzDate(needOf(i)) : '', i.answered ? nzDate(i.answered) : '', s.open ? s.txt : (s.late ? `Closed ${s.late} WD late` : 'Closed')]; }))}
<h2>5. Programme</h2>${cmp.length ? `<p class="n">"${esc(b.name)}" (${esc(nzDate(b.issued))}) compared with "${esc(cur.name)}" (${esc(nzDate(cur.issued))}).</p>` + tb(['Activity', 'Finish was', 'Finish now', 'Moved (Working Days)', 'Critical'], cmp.map(r => [r.n, r.was ? nzDate(r.was) : 'New', nzDate(r.now), r.slip, r.crit ? 'Yes' : ''])) : '<p>No programme comparison is available for the activities named in the delay events.</p>'}
<h2>6. What the claim is worth if granted in full</h2><p>${e.days ? `${e.days} Working Days: ${money(e.ld)} of liquidated damages no longer recoverable${e.cost ? `, and ${money(e.cost)} of time-related Cost at the Working Day rate` : costGround(t) ? '' : '. This ground carries time only'}.` : 'No period has been claimed.'}</p>
${internal ? `<h2>7. Assessment (internal)</h2><table class="k">${row('Critical path', t.critical)}${row('Excusable delay (Working Days)', t.excDays)}${row('Concurrent inexcusable delay (Working Days)', t.inexcDays)}${row('Working Days assessed as fair', t.recDays)}${row('Mitigation by the Contractor', t.mitigation)}${row('Assessment and reasons', t.assessment)}${row('Notes', t.notes)}</table>` : ''}
</body></html>`;
}
export function packDialog(t) {
  modal(`<h2>Evidence pack: ${esc(t.ref)}</h2><p>One document from the record: the notice, the time limits, the delay events on both sides, the information items, the programme comparison and what the claim is worth.</p><p class="muted small">It opens in Word or a browser and prints to PDF.</p><div class="act"><button id="pkX">Cancel</button><button id="pkI">Internal, with my assessment</button><button class="go" id="pkE">For the Independent Certifier (record only)</button></div>`);
  const go = internal => { download(new Blob([packHtml(t, internal)], { type: 'application/msword' }), `${S.project.name} - ${t.ref} evidence pack${internal ? ' (internal)' : ''} - ${today()}.doc`); closeModal(); };
  $('pkX').onclick = closeModal; $('pkI').onclick = () => go(true); $('pkE').onclick = () => go(false);
}
