// Search or ask. One box over the defects, the contract record, the building's papers, places, people and every tool.
import { S, mayUse, unitList, saveLocal } from '../js/state.js';
import * as App from '../js/app.js';
import * as FM from '../js/fm.js';
import { rank, prep, norm, QUESTION } from '../js/search.js';
import { aiCall } from '../js/ai.js';
import { $, esc, ic, layer, wide, dm } from './ui.js';
import { state, placeShort, placeRoom, unitWord } from './words.js';
import { openItem } from './item.js';
import { show, openPlan, planName } from './defects.js';
import { toolbox, registers } from './pages.js';
import { go, openTool } from './shell.js';

const ids = id => { const m = /^([A-Za-z]+)[- #]*0*(\d+)$/.exec(String(id || '')); return m ? `${id} ${m[1]}${m[2]} ${m[1]} ${m[2]}` : String(id || ''); };
function index() {
  const E = [], add = (g, icon, title, sub, kw, body, run, more = {}) => E.push({ g, icon, title: String(title || 'Untitled'), sub: sub || '', run, T: prep(title + ' ' + (kw || '')), B: body ? prep(body) : null, ...more });
  toolbox().forEach(([g, L]) => L.forEach(([t, s, i, fn]) => add('Tools', i, t, s, ALSO[t], s + ' ' + g, fn, { w: .72 })));
  registers().forEach(r => { const L = r.L(); if (!L) return add('Tools', r.ic, r.t, r.s, '', '', () => openTool(r.go[0], r.go[2]), { w: .8 }); L.forEach(x => { const [t, s, d] = r.row(x), open = (r.open || (() => true))(x); add(r.t, r.ic, t, [s, d ? dm(d) : ''].filter(Boolean).join(', '), `${ids(x.ref)} ${x.pcKind || ''} ${x.product || ''} ${x.party || ''}`, [x.owner, x.person, x.notes, x.system, x.detail, x.installer, x.fileName, x.aiSummary, x.series].join(' '), () => r.tap(x), { w: open ? 1 : .8, reg: r.k, status: open ? '' : 'Closed' }); }); });
  if (mayUse('defects')) {
    S.defects.forEach(d => { const s = state(d); add('Defects', 'defects', d.title || d.element, [d.id, [placeShort(d), placeRoom(d)].filter(Boolean).join(', '), s.t.toLowerCase()].join('. '), `${ids(d.id)} ${d.extRef || ''} ${d.element || ''}`, [d.desc, d.action, d.room, d.unit ? 'unit ' + d.unit : '', d.trade, d.subcontractor, d.responsible, d.item, d.status, d.severity].join(' '), () => openItem(d), { tone: s.tone, w: d.status === 'Closed' ? .75 : 1, status: d.status }); });
    unitList(S.project).forEach(u => { const n = S.defects.filter(d => String(d.unit) === String(u) && d.status !== 'Closed').length; add('Places', 'home', `${unitWord()} ${u}`, n ? `${n} open` : 'Nothing open', 'home flat apartment unit u' + u, '', () => show({ unit: String(u) }), { w: 1.1 }); });
    S.plans.forEach(p => add('Places', 'plan', planName(p), 'Plan', `${p.name} ${p.code || ''} drawing`, '', () => openPlan(p.id), { w: .9 }));
    App.subList().forEach(s => { const n = S.defects.filter(d => d.subcontractor === s && d.status !== 'Closed').length; if (n) add('Places', 'people', s, `Subcontractor, ${n} open`, 'subcontractor', '', () => show({ sub: s })); });
  }
  if (mayUse('contacts')) { (S.project.contacts || []).forEach(c => add('Who to call', 'people', [c.name, c.role].filter(Boolean).join(', '), [c.phone, c.email].filter(Boolean).join(', '), c.company, c.role, () => openTool('contacts'))); (S.project.directory || []).forEach(c => add('Who to call', 'people', c.company || c.legal, [c.role, c.phone, c.email].filter(Boolean).join(', '), c.legal, c.notes, () => openTool('contacts'))); }
  return E;
}
const TRY = () => unitList(S.project).length ? ['tiles', `${unitWord().toLowerCase()} ${unitList(S.project)[0]}`, 'roof warranty', 'print', 'who installed the lift?'] : ['doors', 'mark up a drawing', 'print', 'which answers are late?'];
// Other words people use for each tool
const ALSO = { 'Defect list': 'print pdf export download excel csv report send snag list', 'Wall sheets': 'print pdf tick', 'Schedule of deferred works': 'print pdf practical completion', 'PCG report': 'monthly report', 'Letters': 'notice email write', 'Weekly client update': 'email report', 'Handover pack': 'zip download manual', 'Mark up a drawing or photo': 'draw rfi fence measure annotate', 'Time clock': 'hours timesheet harvest', 'People and access': 'users invite add someone role', 'Plans': 'drawings upload floor plan', 'Rooms on the plans': 'zones boundaries', 'Budget and claims': 'money cost', 'Job details': 'settings project', 'Light or dark': 'theme night', 'Sign out': 'log out', 'Use the current version': 'old app classic back', 'Procore update': 'import rfi submittal', 'Emails and documents': 'import intake upload', 'Chase list': 'overdue late reminder' };
export function find(q0 = '') {
  const E = index(), L = layer('full find', `<header class="ih"><button class="rnd" data-shut aria-label="Close">${ic(wide() ? 'close' : 'back')}</button><input type="search" id="fq" placeholder="Search or ask anything" aria-label="Search or ask" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(q0)}"></header><div class="ib"><div id="fa"></div><div id="fr"></div></div>`, { label: 'Search or ask', noFocus: true }), q = $('fq'); let rows = [], at = 0, t = 0;
  const keep = () => { const v = q.value.trim(); if (v.length > 2) { S.local.finds = [v, ...(S.local.finds || []).filter(x => x !== v)].slice(0, 6); saveLocal(); } };
  const run = e => { keep(); L.shut(true); setTimeout(e.run, 60); }, row = (e, i) => `<li><button class="row" data-i="${i}"><span class="nic ${e.tone === 'you' ? 'r1' : ''}">${ic(e.icon)}</span><span><strong>${esc(e.title)}</strong><small>${esc(e.sub)}</small></span>${ic('next', 'soft')}</button></li>`;
  function draw() {
    const v = q.value.trim(); $('fa').innerHTML = ''; at = 0; if (!norm(v)) { const H = S.local.finds || []; rows = []; $('fr').innerHTML = `<h3>${H.length ? 'Looked for lately' : 'For example'}</h3><div class="chips bare wrap">${(H.length ? H : TRY()).map(x => `<button class="chip" data-q="${esc(x)}">${esc(x)}</button>`).join('')}</div><p class="soft">Spelling does not need to be right. Ask a whole question and it is answered from this job’s record.</p>`; return; }
    const { R, loose } = rank(v, E), G = new Map(); R.forEach(r => { const g = G.get(r.e.g) || []; g.push(r.e); G.set(r.e.g, g); }); rows = []; const asks = /\?\s*$/.test(v) || (QUESTION.test(v) && v.split(/\s+/).length > 2);
    $('fr').innerHTML = `${asks ? `<button class="b go wide" data-ask>${ic('spark')}Answer it from the record</button>` : ''}${R.length ? `${loose ? '<p class="soft">Nothing has every word. These are the closest.</p>' : ''}${[...G].slice(0, 9).map(([g, A]) => `<h3>${esc(g)}</h3><ul class="rows edge">${A.slice(0, 5).map(e => row(e, rows.push(e) - 1)).join('')}</ul>${A.length > 5 ? `<button class="lk" data-all="${esc(g)}">See all ${A.length}</button>` : ''}`).join('')}` : `<div class="none"><h2>Nothing matches</h2><p>Try one or two key words, or part of a word.</p></div>`}`;
  }
  async function ask() {
    const v = q.value.trim(), A = $('fa'), { R } = rank(v.replace(/\?$/, ''), E), top = R.filter(r => r.e.g !== 'Tools').slice(0, 34).map(r => r.e); keep(); A.innerHTML = '<p class="said">Reading the record…</p>'; const b = L.$('[data-ask]'); if (b) b.remove();
    try { const out = await aiCall(`You answer questions about one construction project for the project team. Use ONLY the project records listed below. Plain New Zealand English, no em dashes, at most 5 short sentences. If the records do not answer it, say so and say where to look. Return JSON {"answer":"...","used":[record numbers]}.\n\nPROJECT: ${S.project.name}\nTODAY: ${new Date().toDateString()}\nRECORDS:\n${top.map((e, i) => `${i + 1}. [${e.g}] ${e.title}${e.sub ? ' (' + e.sub + ')' : ''}`).join('\n') || '(nothing matched)'}\n\nQUESTION: ${v}`);
      let j; try { j = JSON.parse(String(out).replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch (e) { j = { answer: String(out), used: [] }; } if (!A.isConnected) return; const U = (j.used || []).map(n => top[n - 1]).filter(Boolean).slice(0, 6);
      A.innerHTML = `<div class="said"><p>${esc(String(j.answer || '').replace(/\s*\u2014\s*/g, ', '))}</p></div>${U.length ? `<h3>From</h3><ul class="rows edge">${U.map(e => row(e, rows.push(e) - 1)).join('')}</ul>` : ''}<p class="soft small">Written by the AI helper from this job’s record. Check the record before you rely on it.</p>`; }
    catch (e) { if (A.isConnected) A.innerHTML = `<p class="said">${esc(e.message === 'nokey' ? 'The AI helper is not set up on this job yet.' : e.message === 'offline' ? 'There is no signal to ask with.' : e.message)}</p>`; }
  }
  const mark = n => { const B = L.all('[data-i]'); if (!B.length) return; at = Math.max(0, Math.min(B.length - 1, at + n)); B[at].focus(); };
  L.box.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const D = b.dataset; if (D.i) return run(rows[+D.i]); if (D.q) { q.value = D.q; draw(); q.focus(); return; } if ('ask' in D) return ask(); if (D.all) { const v = q.value.trim(), g = D.all, r = registers().find(x => x.t === g); keep(); if (g === 'Defects') { L.shut(true); return show({ q: v, find: true }); } if (r) { L.shut(true); return go('record', { rec: r.k, q: v }); } const A = rank(v, E).R.filter(x => x.e.g === g).map(x => x.e), ul = b.previousElementSibling; ul.innerHTML = A.slice(0, 80).map(x => row(x, rows.push(x) - 1)).join(''); b.remove(); } });
  L.box.addEventListener('keydown', e => { if (e.key === 'ArrowDown') { e.preventDefault(); document.activeElement === q ? (at = -1, mark(1)) : mark(1); } if (e.key === 'ArrowUp') { e.preventDefault(); if (at <= 0) { at = 0; q.focus(); } else mark(-1); } if (e.key === 'Enter' && document.activeElement === q) { e.preventDefault(); const a = L.$('[data-ask]'); if (a) ask(); else if (rows[0]) run(rows[0]); } });
  q.oninput = () => { clearTimeout(t); t = setTimeout(draw, 90); }; draw(); q.focus();
}
