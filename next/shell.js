// The frame of the new app: signing in, jobs, the five pages, and the older tool screens inside it.
import { S, can, mayUse, saveLocal } from '../js/state.js';
import * as Nav from '../js/nav.js';
import * as Clock from '../js/timer.js';
import { $, esc, ic, wide, layer, sheet, shutAll, note, first, pl, TAKE } from './ui.js';
import { JOBS, loadJobs, watchOthers, stopOthers, jobName, ctxOf } from './jobs.js';
let App, FM, PAGES = {}, page = 'today', starting = false, link = null, dirty = false, tool = '';
export const where = () => page;

const TABS = () => [['today', 'Today', 'today'], mayUse('defects') && ['defects', 'Defects', 'defects'], can.admin() && ['programme', 'Programme', 'programme'], can.admin() && ['money', 'Money', 'money'], ['record', 'Record', 'record']].filter(Boolean);
export const badge = (k, n) => { const b = document.querySelector(`#tabs [data-go="${k}"] b`); if (b) { b.textContent = n > 99 ? '99+' : n || ''; b.hidden = !n; } };

export const cover = (p, cls = 'av') => { const n = jobName(p), hue = [...n].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7); return p.cover ? `<img class="${cls}" src="${esc(p.cover)}" alt="">` : `<span class="${cls} ini" style="--h:${hue}">${esc(n.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase())}</span>`; };
function frame() {
  const p = S.project, tabs = TABS(); if (!p) return;
  $('top').innerHTML = `<button id="jobB" aria-haspopup="dialog">${cover(p)}<span><strong>${esc(jobName(p))}</strong><small>${esc(p.client || p.address || '')}</small></span>${ic('down')}</button><button id="clk" hidden aria-label="Time clock"></button><button id="find" aria-label="Search or ask">${ic('search')}<span>Search or ask</span><kbd>/</kbd></button><button id="moreB" aria-label="More tools">${ic('more')}<span>More tools</span></button>`;
  $('tabs').innerHTML = tabs.map(([k, t, i]) => `<button data-go="${k}" ${page === k ? 'aria-current="page"' : ''}>${ic(i)}<span>${t}</span><b hidden></b></button>`).join('');
  $('clk').onclick = () => Clock.openSheet(); H.clock(); $('jobB').onclick = jobSheet; $('find').onclick = () => H.find(); $('moreB').onclick = () => go('tools');
  $('tabs').onclick = e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go, { tap: true }); };
}
const mark = () => { document.querySelectorAll('#tabs [data-go]').forEach(b => b.dataset.go === page || (page === 'tool' && b.dataset.go === 'record') ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')); };

export function go(k, o = {}) {
  if (!S.project) return; shutAll(); if (k === page && o.tap) scrollTo({ top: 0, behavior: 'smooth' });
  if (!PAGES[k]) k = 'today'; const from = page; page = k; document.body.dataset.page = k; $('view').hidden = k === 'defects' || k === 'tool'; $('def').hidden = k !== 'defects'; $('tool').hidden = k !== 'tool';
  if (k !== 'tool') { tool = ''; Nav.closed('module'); } mark(); const P = PAGES[k]; if (k !== 'defects' && k !== 'tool') { $('view').innerHTML = ''; }
  if (from !== k) scrollTo(0, 0); P.view($('view'), o); dirty = false; const lost = document.activeElement === document.body; if (lost && !o.tap) try { $('view').focus({ preventScroll: true }); } catch (e) {}
}
// New information has come in: redraw what is on screen, but never while someone is typing or part way through a tap
let rt = 0; export function refresh() {
  if (!PAGES.today) return;
  clearTimeout(rt); rt = setTimeout(() => { if (!S.project) return; const a = document.activeElement, typing = a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && ($('view').contains(a)); PAGES.badges && PAGES.badges(); if (typing) { dirty = true; return; } const P = PAGES[page]; if (P && P.live) { const y = scrollY; P.view($('view'), { again: true }); if (page !== 'defects') scrollTo(0, y); } }, 90);
}
addEventListener('focusout', () => setTimeout(() => { if (dirty) { dirty = false; refresh(); } }, 200));

/* ---------- jobs ---------- */
function jobSheet() {
  const row = p => { const c = ctxOf(p.id), n = c && c.defects ? c.defects.filter(d => d.status !== 'Closed').length : 0; return `<li><button class="row" data-job="${esc(p.id)}">${cover(p)}<span><strong>${esc(p.name)}</strong><small>${esc([p.client, c && c.defects.length ? pl(n, 'open defect') : ''].filter(Boolean).join('. '))}</small></span>${S.project && p.id === S.project.id ? ic('tick') : ic('next', 'soft')}</button></li>`; };
  const L = sheet('Jobs', `<ul class="rows edge">${JOBS.list.map(row).join('')}</ul>${S.sup ? `<div class="pad0"><button class="b wide" data-newjob>${ic('plus')}Start a new job</button></div>` : ''}`);
  L.all('[data-job]').forEach(b => b.onclick = () => { L.shut(true); openJob(b.dataset.job); }); const nj = L.$('[data-newjob]'); if (nj) nj.onclick = async () => { L.shut(true); (await import('../js/setup.js')).newProjectWizard(); };
}
export async function openJob(id, then) { if (S.project && S.project.id === id) { if (then) then(); return true; } note('Opening…', { ms: 15000 }); const ok = await App.openProject(id, true); note(ok ? jobName(S.project) : 'That job could not be opened', { ms: 1200 }); if (ok && then) setTimeout(then, 60); return ok; }

/* ---------- the older tool screens, shown inside the new frame ---------- */
export function openTool(m, title) { go('tool'); tool = m; const T = PAGES.toolInfo(m); $('toolHead').innerHTML = `<button class="rnd" data-bk aria-label="Back">${ic('back')}</button><div><h1>${esc(title || T.t)}</h1></div>`; $('toolHead').querySelector('[data-bk]').onclick = () => go(T.from || 'record'); document.body.dataset.tool = m; starting = true; FM.setModule(m); starting = false; }

/* ---------- start ---------- */
const H = S.hook = S.hook || {};
H.next = true;
H.show = id => { const inn = id === 'scrWork'; $('app').hidden = !inn; document.body.classList.toggle('out', !inn); document.body.classList.remove('starting'); const s = $('splash'); if (s) s.remove(); if (!inn) { stopOthers(); shutAll(); page = 'today'; } };
H.project = p => {
  starting = true; setTimeout(() => { starting = false; }, 0); if (!PAGES.today) return; S.local.opened = { ...(S.local.opened || {}), [p.id]: Date.now() }; saveLocal();
  if (p.cover && !/^https?:|^data:|^\//.test(p.cover)) p.cover = ''; if (!TABS().some(t => t[0] === page) && page !== 'tools') page = 'today'; frame(); PAGES.jobOpened && PAGES.jobOpened(p); go(link ? 'defects' : page === 'tool' ? 'record' : page);
  loadJobs().then(() => { watchOthers(() => { if (page === 'today') refresh(); }); if (page === 'today') refresh(); });
};
H.projects = async () => { H.show('scrWork'); await loadJobs(); if (JOBS.list.length) { S.project = null; $('view').hidden = false; $('def').hidden = $('tool').hidden = true; $('top').innerHTML = ''; $('tabs').innerHTML = ''; $('view').innerHTML = `<div class="lead"><h1>Your jobs</h1><p>Pick one to open it.</p></div><div class="panel flush"><ul class="rows">${JOBS.list.map(p => `<li><button class="row" data-job="${esc(p.id)}">${cover(p)}<span><strong>${esc(p.name)}</strong><small>${esc(p.client || '')}</small></span>${ic('next', 'soft')}</button></li>`).join('')}</ul></div>`; $('view').onclick = e => { const b = e.target.closest('[data-job]'); if (b) { $('view').onclick = null; openJob(b.dataset.job); } }; } else { location.href = 'index.html?classic'; } };
H.render = () => { if (PAGES.today && link && S.defects.length) { const l = link; link = null; PAGES.link(l); return; } refresh(); };
H.data = () => refresh();
// The running clock stays in sight on every page
H.clock = () => { const b = $('clk'), c = b && Clock.status(); if (!b) return; b.hidden = !c; if (!c) return; b.classList.toggle('on', c.running && !c.paused); b.classList.toggle('hold', c.paused); b.classList.toggle('ask', c.remind); b.setAttribute('aria-label', !c.running ? 'Start the time clock' : c.paused ? `Time clock paused on ${c.job}` : `Time clock on ${c.job}, ${c.time}`); b.innerHTML = `${ic('clock')}<span>${esc(c.running ? c.job : 'Start the clock')}</span>${c.running ? `<b>${c.paused && wide() ? 'Paused' : esc(c.time)}</b>` : ''}`; };
H.update = reload => note('A newer version is ready', { act: 'Update', go: reload, ms: 60000 });
H.module = m => { if (starting) return; if (m === 'defects') { if (page !== 'defects') go('defects'); } else if (page !== 'tool' || tool !== m) { const T = PAGES.toolInfo(m); page = 'tool'; tool = m; shutAll(); document.body.dataset.page = 'tool'; document.body.dataset.tool = m; $('view').hidden = $('def').hidden = true; $('tool').hidden = false; mark(); $('toolHead').innerHTML = `<button class="rnd" data-bk aria-label="Back">${ic('back')}</button><div><h1>${esc(T.t)}</h1></div>`; $('toolHead').querySelector('[data-bk]').onclick = () => go(T.from || 'record'); scrollTo(0, 0); } };
H.link = l => { link = l; if (PAGES.today && S.defects.length && !starting) { link = null; PAGES.link(l); } };

export async function start() {
  App = await import('../js/app.js'); FM = await import('../js/fm.js');
  H.find = q => import('./find.js').then(m => m.find(typeof q === 'string' ? q : '')); $('toolBody').append($('fmView')); $('defMap').append($('planPane'));
  const [d, t, r] = await Promise.all([import('./defects.js'), import('./today.js'), import('./pages.js')]); PAGES = { ...t.pages, ...r.pages, ...d.pages }; H.item = d.openItem; H.pins = () => d.paint(); H.pinTap = d.pinTap;
  // Pictures dropped or pasted go to whatever is open, or start a new defect on the Defects page
  const take = fs => { const im = fs.filter(f => /^image\//.test(f.type) || /\.(heic|jpe?g|png|webp)$/i.test(f.name || '')); if (!im.length || document.querySelector('.modal.show, #sheet.show, #mk.show')) return false; const f = TAKE.at(-1); if (f) f(im); else if (page === 'defects' && can.raise()) d.raise({ photos: im }); else return false; return true; };
  H.drop = take; document.addEventListener('paste', e => { const fs = [...((e.clipboardData || {}).items || [])].filter(i => i.kind === 'file').map(i => i.getAsFile()).filter(Boolean); if (fs.length && take(fs)) e.preventDefault(); });
  // A table wider than its pop-up scrolls on its own, so the words and buttons around it stay put
  const box = $('mbox'), fit = () => { const end = box.getBoundingClientRect().right - 12; box.querySelectorAll('table:not([data-wide])').forEach(t => { if (t.getBoundingClientRect().right > end) t.dataset.wide = '1'; }); };
  new MutationObserver(() => requestAnimationFrame(fit)).observe(box, { childList: true, subtree: true });
  if (S.project) { frame(); H.project(S.project); }
}
