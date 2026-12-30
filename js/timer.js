// Time clock: one person's own hours, by project, with variation work kept apart. Tap a project to start, tap another to
// switch, tap Stop when done. A chip in the header shows it on every screen. Each week exports as a CSV in the layout
// Harvest imports (Date, Client, Project, Task, Notes, Hours, First name, Last name).
// Kept under timesheets/{uid}: only the person themselves can read or write it, whatever project is open.
import { S } from './state.js';
import { $, esc, toast, modal, closeModal, uid, download } from './util.js';

const T = { root: null, months: {}, offs: [], uid: null, tick: null, week: null, acc: null, vars: {}, projs: null };
// the live variations (Issued, Response received, Accepted) in the Contract section of each Resero Site project a clock project is linked to
const LIVE = ['Issued', 'Response received', 'Accepted'];
async function liveVars() {
  const out = [];
  for (const j of jobs().filter(j => j.pid && !j.archived)) { let c = T.vars[j.pid];
    if (!c || Date.now() - c.at > 5 * 60e3) { try { c = T.vars[j.pid] = { at: Date.now(), L: (await st().listVariations(j.pid)).filter(v => LIVE.includes(v.status)) }; } catch (e) { c = T.vars[j.pid] = { at: Date.now(), L: [], err: 1 }; } }
    c.L.sort((a, b) => String(a.ref || '').localeCompare(String(b.ref || ''), undefined, { numeric: true })).forEach(v => out.push({ j, ref: [v.ref, v.title].filter(Boolean).join(' ').slice(0, 80), status: v.status })); }
  return out;
}
const DOMAIN = 'reseroproperty.co.nz';
const st = () => S.realStore || S.store;
const pad = n => String(n).padStart(2, '0');
const r5 = ms => Math.floor(ms / 300e3) * 300e3;   // down to the 5 minutes, for the times a form suggests
const eod = ms => { const d = kd(dk(ms)); d.setDate(d.getDate() + 1); return d.getTime() - 60e3; };   // 11:59 pm on that day: the clock never runs past midnight
const dk = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const kd = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const hm = mins => { mins = Math.max(0, Math.round(mins)); return `${Math.floor(mins / 60)}:${pad(mins % 60)}`; };
const tm = ms => { const d = new Date(ms); return `${d.getHours() % 12 || 12}:${pad(d.getMinutes())}${d.getHours() < 12 ? 'am' : 'pm'}`; };
const dayTxt = k => kd(k).toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short' });
const monday = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
// running time leaves out paused time (pausedMs so far, plus the current pause)
const runMs = (r, at) => Math.max(0, (r.pausedAt || at || Date.now()) - r.start - (r.pausedMs || 0));
const minsOf = e => e.end ? (e.mins != null ? e.mins : Math.round((e.end - e.start) / 60e3)) : Math.round(runMs(e) / 60e3);
const jobs = () => (T.root && T.root.jobs) || [];
const job = id => jobs().find(j => j.id === id) || { id, short: 'Removed project', client: '', project: 'Removed project', task: '' };
const jname = j => j.short || j.project || 'Project';
const cfg = () => ({ varTask: 'Variations', round: 15, nag: true, first: '', last: '', ...((T.root && T.root.settings) || {}) });
const running = () => (T.root && T.root.running) || null;
// Resero Property staff only; a system administrator can narrow it to named people (the security rules enforce the same)
const eligible = () => { if (!S.user) return false; if (S.sup) return true; const e = String(S.user.email || '').toLowerCase(), a = T.acc || {}; return e.endsWith('@' + DOMAIN) && (a.mode !== 'list' || (a.emails || []).includes(e)); };
export const available = () => eligible();
const plain = o => JSON.parse(JSON.stringify(o));
const modalOpen = () => $('modal') && $('modal').classList.contains('show');

/* ---------- storage ---------- */
async function saveRoot() { T.root.updated = new Date().toISOString(); try { await st().setUserDoc([], plain(T.root)); } catch (e) { toast('Time clock not saved: ' + (e.code || e.message), 7000); } chips(); }
async function saveMonth(m) { try { await st().setUserDoc(['months', m], { entries: plain(T.months[m] || []) }); } catch (e) { toast('Time not saved: ' + (e.code || e.message), 7000); } }
async function loadMonth(m) { if (T.months[m]) return T.months[m]; let d = null; try { d = await st().userDoc(['months', m]); } catch (e) { console.warn('time clock', e); } return (T.months[m] = (d && d.entries) || []); }
const monthOf = ms => dk(ms).slice(0, 7);
const allEntries = () => Object.values(T.months).flat();

// Called when someone signs in or out.
export async function init(u) {
  T.offs.forEach(f => { try { f(); } catch (e) {} }); T.offs = []; clearInterval(T.tick); T.root = null; T.months = {}; T.uid = u ? u.uid : null; chips();
  if (!u || !st().userDoc) return;
  try { T.acc = await st().clockAccess(); } catch (e) { T.acc = null; }
  if (!eligible()) return;
  try { T.root = await st().userDoc([]); } catch (e) { console.warn('time clock', e); return; }
  if (!T.root || !T.root.on) { chips(); return; }
  activate();
}
function activate() {
  const s = st(), now = Date.now(), prev = new Date(); prev.setDate(0);
  T.offs.push(s.watchUserDoc([], d => { if (d) { T.root = d; chips(); } }));
  for (const m of [monthOf(now), monthOf(prev.getTime())]) T.offs.push(s.watchUserDoc(['months', m], d => { T.months[m] = (d && d.entries) || []; }));
  clearInterval(T.tick); T.tick = setInterval(() => { chips(); longCheck(); }, 20e3); chips();
  setTimeout(() => { longCheck(); askOnOpen(); }, 5000);
}

/* ---------- the chip in the header, on every screen ---------- */
// What the clock is doing, for the new app's own button: null when it is not switched on
export const status = () => { if (!T.root || !T.root.on) return null; const r = running(), d = new Date(); return { running: !!r, paused: !!(r && r.pausedAt), job: r ? jname(job(r.jobId)) : '', time: r ? hm(minsOf(r)) : '', remind: !r && cfg().nag !== false && d.getDay() >= 1 && d.getDay() <= 5 && d.getHours() >= 7 && d.getHours() < 18 }; };
function chips() {
  if (S.hook && S.hook.clock) S.hook.clock();
  document.querySelectorAll('header.top').forEach(h => {
    let b = h.querySelector('.tclk');
    if (!T.root || !T.root.on) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('button'); b.className = 'hbtn tclk'; b.onclick = () => openSheet(); const before = h.querySelector('#bNew, #pUser, #bFind'); h.insertBefore(b, before || null); }
    const r = running(), d = new Date(), work = d.getDay() >= 1 && d.getDay() <= 5 && d.getHours() >= 7 && d.getHours() < 18;
    b.classList.toggle('on', !!r && !r.pausedAt); b.classList.toggle('paused', !!(r && r.pausedAt)); b.classList.toggle('off', !r && cfg().nag !== false); b.classList.toggle('quiet', !r && !work);
    b.title = r && r.pausedAt ? `Time clock paused on ${jname(job(r.jobId))} since ${tm(r.pausedAt)}: tap to resume` : r ? `Time clock: ${jname(job(r.jobId))}${r.variation ? ' (variation ' + (r.varRef || '') + ')' : ''} since ${tm(r.start)}` : 'Time clock is off: tap to start';
    b.innerHTML = r ? `${r.pausedAt ? '⏸' : '⏱'} <span class="hide-m">${esc(jname(job(r.jobId)))}${r.variation ? ' <b>VAR</b>' : ''} </span>${hm(minsOf(r))}` : '⏱ Off';
  });
}

/* ---------- start, switch, stop ---------- */
async function stop(at, quiet) {
  const r = running(); if (!r) return;
  // stopped at a typed time while paused: whichever came first, the pause or that time
  const end = Math.min(at ? Math.min(at, r.pausedAt || at) : (r.pausedAt || Date.now()), eod(r.start)), mins = Math.round(Math.max(0, end - r.start - (r.pausedMs || 0)) / 60e3), m = monthOf(r.start);
  if (mins >= 1) { await loadMonth(m); const e = { id: r.id, jobId: r.jobId, date: dk(r.start), start: r.start, end, mins, note: r.note || '' }; if (r.variation) { e.variation = true; e.varRef = r.varRef || ''; } T.months[m].push(e); await saveMonth(m); }
  T.root.running = null; await saveRoot(); if (!quiet) toast(mins >= 1 ? `Stopped · ${hm(mins)} on ${jname(job(r.jobId))}` : 'Stopped (under a minute, not kept)');
}
// A start time typed by hand ("I actually started at 8:15"). Returns the time, null for "now", or false after saying what is wrong.
// It must be today or earlier, not in the future, after the work it replaces started, and must not overlap time already saved.
async function checkStart(dayKey, hhmm, notBefore, skipId) {
  if (!hhmm) return null;
  const t = new Date((dayKey || dk(Date.now())) + 'T' + hhmm).getTime(), now = Date.now();
  if (isNaN(t)) { toast('Type the time you started'); return false; }
  if (t > now + 60e3) { toast('That is later than now'); return false; }
  if (now - t < 90e3) return null;   // the same minute as now: just start now
  if (now - t > 24 * 3600e3) { toast('That is more than a day ago. Use "+ Time I forgot" for older time.'); return false; }
  if (notBefore && t <= notBefore.start) { toast(`That is before ${jname(job(notBefore.jobId))} started at ${tm(notBefore.start)}`, 4500); return false; }
  await loadMonth(monthOf(t)); if (monthOf(now) !== monthOf(t)) await loadMonth(monthOf(now));
  // Saved time that runs past the new start is cut back to end there (the usual case: "I actually moved on at 9:45").
  // Only time that would be swallowed whole is refused, as that needs a person to decide.
  const hits = allEntries().filter(e => e.id !== skipId && e.end > t && e.start < now);
  const whole = hits.find(e => e.start >= t);
  if (whole) { toast(`That is before your time on ${jname(job(whole.jobId))} started at ${tm(whole.start)}. Change or delete that time first (My hours).`, 6000); return false; }
  T.trimmed = [];
  for (const e of hits) { const m = monthOf(e.start); e.end = t; e.mins = Math.max(1, Math.round((t - e.start) / 60e3)); T.trimmed.push(`${jname(job(e.jobId))} now ends at ${tm(t)}`); await saveMonth(m); }
  return t;
}
async function start(jobId, o) {
  const at = o.at || Date.now();
  if (running()) await stop(at, true);
  T.root.running = { id: uid(), jobId, start: at, variation: !!o.variation, varRef: o.variation ? (o.varRef || '') : '', note: o.note || '' };
  await saveRoot(); const cut = (T.trimmed || []).join('. '); T.trimmed = [];
  toast(`⏱ Clock started${o.at ? ' from ' + tm(o.at) : ''}: ${jname(job(jobId))}${o.variation ? ' · variation ' + (o.varRef || '') : ''}${cut ? '. ' + cut : ''}`, cut ? 6000 : 2800);
}

/* ---------- the one window: projects as big buttons, the variation switch, and Stop ---------- */
export async function openSheet(next) {
  if (overnight(running())) return longCheck(true);
  if (typeof next !== 'string') next = '';
  if (!eligible()) { toast('The time clock is for Resero Property staff'); return; }
  if (!T.root || !T.root.on) return turnOn();
  if (!jobs().filter(j => !j.archived).length) return settings();
  const LV = await liveVars();
  const r = running(), J = jobs().filter(j => !j.archived), refs = [...new Set(allEntries().filter(e => e.varRef).map(e => e.varRef))].slice(-30);
  modal(`<h2>${r && r.pausedAt ? '⏸' : '⏱'} ${r ? `${esc(jname(job(r.jobId)))} · ${hm(minsOf(r))}${r.pausedAt ? ' · paused' : ''}` : next ? 'What are you working on next?' : 'What are you working on?'}</h2>
  ${next ? `<p class="note">${esc(next)}</p>` : ''}
  <p class="note">${r && r.pausedAt ? `Paused since ${tm(r.pausedAt)}. Resume to carry on with the same work, or tap another project to switch. ` : ''}${r ? `${r.pausedAt ? 'Started' : 'Running since'} ${tm(r.start)}${r.variation ? ` on <b>variation ${esc(r.varRef || '(no reference)')}</b>` : ''}. Tap another project to switch, or Stop.` : 'Tap a project to start the clock.'}</p>
  <label class="opt"><input type="checkbox" id="tcVar" ${r && r.variation ? 'checked' : ''}> <span><b>Variation work</b> <span class="muted small">kept apart from normal time in the export</span></span></label>
  <div id="tcVarBox" style="display:${r && r.variation ? '' : 'none'}"><label class="f">Variation reference<input id="tcRef" list="tcRefs" placeholder="e.g. VAR-20 corridor wall finish" value="${esc(r && r.varRef || '')}"></label><datalist id="tcRefs">${refs.map(x => `<option>${esc(x)}</option>`).join('')}</datalist></div>
  <label class="f">What you are doing <span class="muted small">(goes into the Harvest notes)</span><input id="tcNote" placeholder="e.g. PCG report, site walk, warranty review" value="${esc(r && r.note || '')}"></label>
  <label class="f tcat">${r ? 'Switched at' : 'Started at'} <span class="muted small">(change it if earlier)</span><input type="time" step="300" min="00:00" id="tcAt" value="${pad(new Date(r5(Date.now())).getHours())}:${pad(new Date(r5(Date.now())).getMinutes())}"></label>
  ${LV.length ? `<h3 class="sec">Live variations <span class="muted small">(from each project's Contract section; tap to clock onto one)</span></h3><div class="tcjobs">${LV.map((x, i) => { const on = r && r.variation && r.jobId === x.j.id && r.varRef === x.ref; return `<button data-tv="${i}" class="var ${on ? 'on' : ''}"><b>${esc(x.ref)}</b><small>${esc(jname(x.j))} · ${on ? 'running · ' + hm(minsOf(r)) : esc(x.status)}</small></button>`; }).join('')}</div><h3 class="sec">Projects</h3>` : ''}
  <div class="tcjobs">${J.map(j => `<button data-tj="${esc(j.id)}" class="${r && r.jobId === j.id ? 'on' : ''}"><b>${esc(jname(j))}</b><small>${r && r.jobId === j.id ? 'running · ' + hm(minsOf(r)) : esc(j.client || '')}</small></button>`).join('')}</div>
  <p class="muted small" id="tcHint">${r ? 'To move onto a variation on the same project, tick Variation work, type the reference and tap the project again.' : ''}</p>
  ${r ? `<button class="btn2" id="tcFix" style="width:100%;padding:10px;margin:4px 0">🕘 Change start time (now ${tm(r.start)})</button>` : ''}
  ${r ? `<div class="tcrow"><button class="tcpause" id="tcPause">${r.pausedAt ? '▶ Resume' : '⏸ Pause'}</button><button class="tcstop" id="tcStop">⏹ Stop the clock</button></div>` : next ? '<button class="btn2" id="tcDone" style="width:100%;padding:12px;margin:4px 0 8px">Nothing: finished for now</button>' : ''}
  <div class="act"><button id="tcHours">My hours and export</button><button id="tcAdd">+ Time I forgot</button><button id="tcSet">Projects</button><button id="tcX">Close</button></div>`);
  const form = () => ({ variation: $('tcVar').checked, varRef: $('tcRef').value.trim().slice(0, 80), note: $('tcNote').value.trim().slice(0, 200) });
  const nowHM = () => pad(new Date().getHours()) + ':' + pad(new Date().getMinutes());
  const atOf = async () => { const v = $('tcAt').value; if (!v || v === nowHM()) return null; const t = await checkStart(null, v, running()); if (t === false) { $('tcAt').classList.add('tcneed'); $('tcAt').focus(); } return t; };
  $('tcVar').onchange = () => { $('tcVarBox').style.display = $('tcVar').checked ? '' : 'none'; if ($('tcVar').checked) $('tcRef').focus(); };
  const keepNote = async () => { const now = running(), f = form(); if (now && (now.note || '') !== f.note) { now.note = f.note; await saveRoot(); } };
  // the note is kept on Stop, Close or a tap on the running project; typed before a switch it belongs to the new time, not the old
  const need = (f, sameJob) => { if (f.variation && !f.varRef) { flag('tcRef', 'Type the variation reference first'); return false; } if (!f.note && !sameJob) { flag('tcNote', 'Say what you are working on first. It goes into the Harvest notes.'); return false; } return true; };
  const flag = (id, msg) => { const el = $(id); toast(msg, 4500); el.classList.add('tcneed'); el.focus(); el.oninput = () => el.classList.remove('tcneed'); };
  document.querySelectorAll('[data-tj]').forEach(b => b.onclick = async () => { const f = form(), now = running();
    if (!need(f, now && now.jobId === b.dataset.tj && !f.variation && !now.variation)) return;
    if (now && now.jobId === b.dataset.tj && !!now.variation === f.variation && (now.varRef || '') === (f.variation ? f.varRef : '')) { await keepNote(); closeModal(); return; }
    const at = await atOf(); if (at === false) return; f.at = at;
    await start(b.dataset.tj, f); closeModal(); });
  document.querySelectorAll('[data-tv]').forEach(b => b.onclick = async () => { const x = LV[+b.dataset.tv], f = form(), now = running();
    if (now && now.variation && now.jobId === x.j.id && now.varRef === x.ref) { await keepNote(); closeModal(); return; }
    if (!f.note) { flag('tcNote', 'Say what you are doing on ' + x.ref + ' first. It goes into the Harvest notes.'); return; }
    const at = await atOf(); if (at === false) return;
    await start(x.j.id, { variation: true, varRef: x.ref, note: f.note, at }); closeModal(); });
  if ($('tcPause')) $('tcPause').onclick = async () => { await keepNote(); const now = running(); if (!now) return;
    if (now.pausedAt) { now.pausedMs = (now.pausedMs || 0) + (Date.now() - now.pausedAt); delete now.pausedAt; await saveRoot(); toast('▶ Resumed: ' + jname(job(now.jobId))); }
    else { now.pausedAt = Date.now(); await saveRoot(); toast('⏸ Paused. Tap the orange chip to resume.'); }
    closeModal(); };
  if ($('tcStop')) $('tcStop').onclick = async () => { await keepNote(); const was = running(), m = minsOf(was); await stop(null, true); openSheet(`Stopped ${jname(job(was.jobId))}${was.variation ? ' (' + (was.varRef || 'variation') + ')' : ''} at ${hm(m)}.`); };
  if ($('tcFix')) $('tcFix').onclick = async () => { await keepNote(); fixStart(); };
  if ($('tcDone')) $('tcDone').onclick = () => { closeModal(); toast('Clock off. Tap the chip when you start again.'); };
  $('tcX').onclick = async () => { await keepNote(); closeModal(); };
  $('tcHours').onclick = () => hours(); $('tcAdd').onclick = () => editEntry(null, () => openSheet()); $('tcSet').onclick = settings;
}
// Started the clock late (or early): move the running clock's start. Paused time stays as it was.
function fixStart() {
  const r = running(); if (!r) return openSheet(); const d = new Date(r.start);
  modal(`<h2>🕘 When did you start?</h2><p>The clock on <b>${esc(jname(job(r.jobId)))}</b>${r.variation ? ` (variation ${esc(r.varRef || '')})` : ''} shows a start of ${tm(r.start)}${dk(r.start) !== dk(Date.now()) ? ' on ' + dayTxt(dk(r.start)) : ''}. Change it to when you really started.</p>
  <div class="grid"><label class="f">Day<input type="date" id="fsD" value="${dk(r.start)}" max="${dk(Date.now())}"></label><label class="f">Time<input type="time" step="300" min="00:00" id="fsT" value="${pad(d.getHours())}:${pad(d.getMinutes())}"></label></div>
  <div class="act"><button id="fsX">Cancel</button><button class="go" id="fsOk">Save start time</button></div>`);
  $('fsX').onclick = () => openSheet();
  $('fsOk').onclick = async () => { const now = running(); if (!now) return openSheet();
    const t = await checkStart($('fsD').value, $('fsT').value, null, now.id); if (t === false) return;
    const at = t === null ? Date.now() : t; if (now.pausedAt && at >= now.pausedAt) { toast('That is after you paused at ' + tm(now.pausedAt)); return; }
    now.start = at; await saveRoot(); const cut = (T.trimmed || []).join('. '); T.trimmed = []; toast(`Start changed to ${tm(at)} · ${hm(minsOf(now))} so far${cut ? '. ' + cut : ''}`, cut ? 6000 : 2800); openSheet(); };
}
async function turnOn() {
  modal(`<h2>⏱ Time clock</h2><p>Keeps your own hours by project, with variation work kept apart, and exports each week as a file Harvest can import. Only you can see your hours: nobody else on any project can.</p><p class="note">Once on, a clock chip sits in the header on every screen. It turns red during working hours when nothing is running.</p><div class="act"><button id="toX">Not now</button><button class="go" id="toGo">Turn it on</button></div>`);
  $('toX').onclick = closeModal;
  $('toGo').onclick = async () => { const nm = String((S.user && S.user.name) || '').trim().split(/\s+/); T.root = { on: true, jobs: [], running: null, settings: { first: nm[0] || '', last: nm.slice(1).join(' '), varTask: 'Variations', round: 15, nag: true } }; await saveRoot(); activate(); settings(); };
}

/* ---------- projects and settings ---------- */
function settings() {
  if (!T.projs) { st().listProjects().then(L => { T.projs = L.map(x => ({ id: x.id, name: x.name })).sort((a, b) => String(a.name).localeCompare(String(b.name))); settings(); }).catch(() => { T.projs = []; }); }
  const c = cfg(), J = jobs().map(j => ({ ...j })); if (!J.length) J.push({ id: uid(), short: (S.project && S.project.name) || '', client: '', project: '', task: '' });
  const PJ = T.projs || [];
  const row = j => `<tr data-jr="${esc(j.id)}"><td><input data-f="short" value="${esc(j.short || '')}" placeholder="Short name"></td><td><input data-f="client" value="${esc(j.client || '')}" placeholder="Client in Harvest"></td><td><input data-f="project" value="${esc(j.project || '')}" placeholder="Project in Harvest"></td><td><input data-f="task" value="${esc(j.task || '')}" placeholder="Task in Harvest"></td><td><select data-f="pid"><option value="">None</option>${PJ.map(x => `<option value="${esc(x.id)}" ${x.id === j.pid ? 'selected' : ''}>${esc(x.name || x.id)}</option>`).join('')}</select></td><td><label class="small"><input type="checkbox" data-f="archived" ${j.archived ? 'checked' : ''}> Hide</label></td></tr>`;
  modal(`<h2>Time clock: projects and settings</h2>
  <p class="note">Type the client, project and task <b>exactly as they are spelt in Harvest</b>. If a name does not match, Harvest makes a new client, project or task when the file is imported.</p>
  <table class="t tcset"><tr><th>Button name</th><th>Client</th><th>Project</th><th>Task (normal time)</th><th title="Its live variations are offered on the clock">Variations from</th><th></th></tr><tbody id="tsRows">${J.map(row).join('')}</tbody></table>
  <p><button class="btn2" id="tsAdd">+ Project</button></p>
  <div class="grid"><label class="f">Your first name in Harvest<input id="tsF" value="${esc(c.first)}"></label><label class="f">Your last name in Harvest<input id="tsL" value="${esc(c.last)}"></label>
  <label class="f">Task used for variation time<input id="tsV" value="${esc(c.varTask)}" placeholder="Blank: use the normal task"></label>
  <label class="f">Round each line to<select id="tsR">${[[0, 'Not rounded'], [6, '6 minutes (0.1 h)'], [15, '15 minutes'], [30, '30 minutes']].map(([v, t]) => `<option value="${v}" ${+c.round === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
  <label class="opt"><input type="checkbox" id="tsN" ${c.nag !== false ? 'checked' : ''}> <span>Remind me when the clock is off during working hours (red chip, and one question when I open the app on a computer)</span></label>
  ${S.sup ? `<h3 class="sec">Who can use the time clock</h3><p class="note">Only people signed in with a ${DOMAIN} address can ever use it. Each person sees only their own hours.</p>
  <label class="f">Open to<select id="tsAm"><option value="everyone" ${(T.acc || {}).mode !== 'list' ? 'selected' : ''}>Everyone with a ${DOMAIN} address</option><option value="list" ${(T.acc || {}).mode === 'list' ? 'selected' : ''}>Only the people listed below</option></select></label>
  <label class="f">People (one ${DOMAIN} email address per line)<textarea id="tsAe" rows="3" placeholder="name@${DOMAIN}">${esc(((T.acc || {}).emails || []).join('\n'))}</textarea></label>` : ''}
  <div class="act"><button id="tsOff" title="Hides the clock. Your hours are kept.">Turn the clock off</button><button id="tsX">Cancel</button><button class="go" id="tsOk">Save</button></div>`, true);
  $('tsAdd').onclick = () => $('tsRows').insertAdjacentHTML('beforeend', row({ id: uid() }));
  $('tsX').onclick = () => (T.root && T.root.on && jobs().length ? openSheet() : closeModal());
  $('tsOff').onclick = async () => { if (running()) await stop(); T.root.on = false; await saveRoot(); T.offs.forEach(f => { try { f(); } catch (e) {} }); T.offs = []; clearInterval(T.tick); chips(); closeModal(); toast('Time clock turned off. Your hours are kept: turn it on again from the menu.', 6000); };
  $('tsOk').onclick = async () => {
    const out = [...document.querySelectorAll('#tsRows tr')].map(tr => { const g = f => tr.querySelector(`[data-f="${f}"]`), o = { id: tr.dataset.jr, short: g('short').value.trim(), client: g('client').value.trim(), project: g('project').value.trim(), task: g('task').value.trim() }; if (g('pid').value) o.pid = g('pid').value; if (g('archived').checked) o.archived = true; return o; }).filter(o => o.short || o.project);
    out.forEach(o => { if (!o.short) o.short = o.project; });
    if (!out.length) { toast('Add at least one project'); return; }
    if (S.sup && $('tsAm')) { const em = [...new Set($('tsAe').value.split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean))], bad = em.filter(x => !x.endsWith('@' + DOMAIN)), acc = { mode: $('tsAm').value, emails: em };
      if (bad.length) { toast(`Only ${DOMAIN} addresses can be added: ${bad.join(', ')}`, 7000); return; }
      if (acc.mode === 'list' && !em.length) { toast('List at least one person, or open it to everyone at ' + DOMAIN, 6000); return; }
      if (JSON.stringify(acc) !== JSON.stringify({ mode: (T.acc || {}).mode || 'everyone', emails: (T.acc || {}).emails || [] })) { try { await st().setClockAccess(acc); T.acc = acc; } catch (e) { toast('Access not saved: ' + (e.code || e.message), 7000); return; } } }
    T.root.jobs = out; T.root.settings = { first: $('tsF').value.trim(), last: $('tsL').value.trim(), varTask: $('tsV').value.trim(), round: +$('tsR').value, nag: $('tsN').checked };
    T.vars = {}; await saveRoot(); toast('Saved'); openSheet(); };
}

/* ---------- add or change a block of time ---------- */
function editEntry(e, back) {
  const isNew = !e, nowMs = Date.now(), c = e ? { ...e } : { jobId: (running() || {}).jobId || (jobs().find(j => !j.archived) || {}).id, date: dk(nowMs), start: r5(nowMs) - 3600e3, end: r5(nowMs), note: '' };
  const hhmm = ms => { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const s0 = c.start || kd(c.date).getTime() + 9 * 3600e3, e1 = c.end || s0 + minsOf(c) * 60e3, over = e1 > eod(s0), e0 = over ? Math.max(s0 + 300e3, r5(eod(s0))) : e1;
  modal(`<h2>${isNew ? 'Add time' : 'Change this time'}</h2>
  <label class="f">Project<select id="teJ">${jobs().filter(j => !j.archived || j.id === c.jobId).map(j => `<option value="${esc(j.id)}" ${j.id === c.jobId ? 'selected' : ''}>${esc(jname(j))}</option>`).join('')}</select></label>
  <div class="grid"><label class="f">Day<input type="date" id="teD" value="${esc(c.date)}"></label><label class="f">From<input type="time" step="300" min="00:00" id="teF" value="${hhmm(s0)}"></label><label class="f">To<input type="time" step="300" min="00:00" id="teT" value="${hhmm(e0)}"></label></div>
  ${over ? `<p class="note">This time ran past midnight (the clock was left on). Set the time you finished on that day.</p>` : ''}
  <p class="muted small" id="teLen"></p>
  <label class="opt"><input type="checkbox" id="teV" ${c.variation ? 'checked' : ''}> <span><b>Variation work</b></span></label>
  <label class="f">Variation reference<input id="teR" value="${esc(c.varRef || '')}" placeholder="e.g. VAR-20"></label>
  <label class="f">What you were doing<input id="teN" value="${esc(c.note || '')}"></label>
  ${c.exported ? `<p class="note">This time was exported for Harvest on ${esc(new Date(c.exported).toLocaleDateString('en-NZ'))}. Changing it here does not change Harvest.</p>` : ''}
  <div class="act">${isNew ? '' : '<button id="teDel">Delete</button>'}<button id="teX">Cancel</button><button class="go" id="teOk">Save</button></div>`);
  const done = () => (back ? back() : closeModal());
  const span = () => { const d = $('teD').value || c.date, a = new Date(d + 'T' + ($('teF').value || '00:00')).getTime(), b = new Date(d + 'T' + ($('teT').value || '00:00')).getTime(); return { d, a, b, n: Math.round((b - a) / 60e3) }; };
  const showLen = () => { const x = span(); $('teLen').innerHTML = x.n > 0 ? hm(x.n) + ' (' + (x.n / 60).toFixed(2) + ' h)' + (x.n > 12 * 60 ? '. <b>That is over 12 hours: check the times.</b>' : '') : 'The To time must be after the From time'; };
  ['teF', 'teT', 'teD'].forEach(id => $(id).oninput = showLen); showLen();
  $('teX').onclick = done;
  if ($('teDel')) $('teDel').onclick = async () => { const m = monthOf(e.start); await loadMonth(m); T.months[m] = T.months[m].filter(x => x.id !== e.id); await saveMonth(m); toast('Deleted'); done(); };
  $('teOk').onclick = async () => {
    const x = span(), n = x.n, date = x.d, v = $('teV').checked, ref = $('teR').value.trim().slice(0, 80);
    if (!(n > 0)) { toast('The To time must be after the From time'); return; } if (x.b > Date.now() + 60e3) { toast('That ends later than now'); return; } if (v && !ref) { toast('Type the variation reference'); return; } if (!$('teJ').value) { toast('Choose the project'); return; }
    const o = { id: c.id || uid(), jobId: $('teJ').value, date, mins: n, note: $('teN').value.trim().slice(0, 200) };
    o.start = x.a; o.end = x.b; if (v) { o.variation = true; o.varRef = ref; } if (c.exported) o.exported = c.exported;
    if (!isNew) { const m0 = monthOf(e.start); await loadMonth(m0); T.months[m0] = T.months[m0].filter(x => x.id !== e.id); if (m0 !== monthOf(o.start)) await saveMonth(m0); }
    const m = monthOf(o.start); await loadMonth(m); T.months[m].push(o); await saveMonth(m); toast('Saved'); done(); };
}

/* ---------- my hours: one week at a time, and the Harvest file ---------- */
async function weekEntries(mon) {
  const days = [...Array(7)].map((_, i) => { const d = new Date(mon); d.setDate(d.getDate() + i); return dk(d.getTime()); });
  for (const m of new Set(days.map(d => d.slice(0, 7)))) await loadMonth(m);
  return { days, list: allEntries().filter(e => days.includes(e.date)).sort((a, b) => a.start - b.start) };
}
async function hours(mon) {
  mon = mon || T.week || monday(new Date()); T.week = mon;
  const { days, list } = await weekEntries(mon), r = running(), tot = list.reduce((n, e) => n + minsOf(e), 0), byJob = {};
  list.forEach(e => { const k = e.jobId + '|' + (e.variation ? 'v' + (e.varRef || '') : ''); (byJob[k] || (byJob[k] = { e, n: 0 })).n += minsOf(e); });
  const exp = list.filter(e => e.exported).length;
  modal(`<h2>My hours</h2>
  <div class="tcweek"><button class="btn2" id="thP">‹</button><b>${dayTxt(days[0])} to ${dayTxt(days[6])}</b><button class="btn2" id="thN">›</button><span class="sp"></span><b>${hm(tot)}</b></div>
  ${r && days.includes(dk(r.start)) ? `<p class="note">The clock is running on ${esc(jname(job(r.jobId)))} (${hm(minsOf(r))}). Running time is not in the totals or the export until it is stopped.</p>` : ''}
  ${days.map(d => { const L = list.filter(e => e.date === d); if (!L.length) return ''; return `<h3 class="sec">${dayTxt(d)} <span class="muted small">${hm(L.reduce((n, e) => n + minsOf(e), 0))}</span></h3>${L.map(e => `<div class="prow click" data-te="${esc(e.id)}"><div class="g"><b>${esc(jname(job(e.jobId)))}</b>${e.variation ? ` <span class="st st-amber">Variation ${esc(e.varRef || '')}</span>` : ''}<small>${tm(e.start)} to ${tm(e.end)}${e.note ? ' · ' + esc(e.note) : ''}${e.exported ? ' · exported' : ''}</small></div><b>${hm(minsOf(e))}</b></div>`).join('')}`; }).join('') || '<p class="muted">Nothing clocked this week.</p>'}
  ${list.length ? `<h3 class="sec">Totals</h3><table class="t">${Object.values(byJob).sort((a, b) => jname(job(a.e.jobId)).localeCompare(jname(job(b.e.jobId)))).map(x => `<tr><td>${esc(jname(job(x.e.jobId)))}${x.e.variation ? ` <span class="muted">· variation ${esc(x.e.varRef || '')}</span>` : ''}</td><td style="text-align:right"><b>${hm(x.n)}</b></td><td style="text-align:right" class="muted">${(x.n / 60).toFixed(2)} h</td></tr>`).join('')}</table>` : ''}
  ${exp ? `<p class="note">${exp} of ${list.length} line${list.length === 1 ? '' : 's'} this week ${exp === 1 ? 'has' : 'have'} already been exported.</p>` : ''}
  <div class="act"><button id="thB">‹ Clock</button><button id="thA">+ Add time</button><button class="go" id="thX" ${list.length ? '' : 'disabled'}>⬇ Export for Harvest</button></div>`, true);
  const shift = n => { const d = new Date(mon); d.setDate(d.getDate() + n); hours(d); };
  $('thP').onclick = () => shift(-7); $('thN').onclick = () => shift(7); $('thB').onclick = openSheet; $('thA').onclick = () => editEntry(null, () => hours(mon));
  document.querySelectorAll('[data-te]').forEach(b => b.onclick = () => editEntry(list.find(e => e.id === b.dataset.te), () => hours(mon)));
  $('thX').onclick = () => exportWeek(mon, days, list);
}
const csvCell = v => { v = String(v == null ? '' : v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
// One line per day, project, task and variation, hours as decimals: the eight columns Harvest's time import expects, in its order.
export function harvestRows(list, c, jobOf) {
  const g = new Map();
  for (const e of list) { const j = jobOf(e.jobId), task = e.variation && c.varTask ? c.varTask : (j.task || ''), k = [e.date, e.jobId, task, e.variation ? e.varRef || '' : ''].join('|');
    const x = g.get(k) || { date: e.date, client: j.client || '', project: j.project || j.short || '', task, ref: e.variation ? e.varRef || '' : '', mins: 0, notes: [] }; x.mins += minsOf(e); if (e.note && !x.notes.includes(e.note)) x.notes.push(e.note); g.set(k, x); }
  const rnd = +c.round || 0;
  return [...g.values()].sort((a, b) => a.date.localeCompare(b.date) || a.project.localeCompare(b.project)).map(x => { const mins = rnd ? Math.max(rnd, Math.round(x.mins / rnd) * rnd) : x.mins, notes = [x.ref ? (c.varTask ? x.ref : 'Variation ' + x.ref) : '', x.notes.join('; ')].filter(Boolean).join(': ');
    return [x.date, x.client, x.project, x.task, notes, (mins / 60).toFixed(2).replace(/\.?0+$/, ''), c.first, c.last]; });
}
async function exportWeek(mon, days, list) {
  const c = cfg(), bad = [...new Set(list.map(e => job(e.jobId)).filter(j => !j.client || !j.project || !j.task).map(jname))];
  if (!c.first || !c.last) { toast('Add your first and last name as they are in Harvest, then export again', 6000); return settings(); }
  if (bad.length) { toast(`Add the Harvest client, project and task for: ${bad.join(', ')}`, 7000); return settings(); }
  const go = async only => { const L = only ? list.filter(e => !e.exported) : list, rows = harvestRows(L, c, job), csv = [['Date', 'Client', 'Project', 'Task', 'Notes', 'Hours', 'First name', 'Last name'], ...rows].map(r => r.map(csvCell).join(',')).join('\r\n');
    download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `Harvest time - ${c.first} ${c.last} - week of ${days[0]}.csv`);
    const at = new Date().toISOString(), ids = new Set(L.map(e => e.id)); for (const m of new Set(L.map(e => monthOf(e.start)))) { T.months[m].forEach(e => { if (ids.has(e.id)) e.exported = at; }); await saveMonth(m); }
    toast(`${rows.length} line${rows.length === 1 ? '' : 's'} exported, ${rows.reduce((n, r) => n + +r[5], 0).toFixed(2)} hours`, 6000); hours(mon); };
  const done = list.filter(e => e.exported).length;
  if (!done) return go(false);
  modal(`<h2>Some of this week was exported before</h2><p>${done} of ${list.length} lines have already been exported. Harvest does not update time on import: importing the same time twice gives duplicates.</p><div class="act"><button id="xwX">Cancel</button><button id="xwAll">Export the whole week again</button>${done < list.length ? '<button class="go" id="xwNew">Export only the new lines</button>' : ''}</div>`);
  $('xwX').onclick = () => hours(mon); $('xwAll').onclick = () => go(false); if ($('xwNew')) $('xwNew').onclick = () => go(true);
}

/* ---------- the clock left on: after 10 hours it asks; on a computer, opening the app with nothing running asks once ---------- */
// The clock never runs past midnight. Left on overnight, it asks for the finish time on its own day first; left on for
// 10 hours in a day, it asks whether you are still going.
const overnight = r => !!r && !r.pausedAt && Date.now() > eod(r.start);
function longCheck(force) {
  const r = running(); if (!r || (modalOpen() && !force)) return;
  const night = overnight(r) || (r.pausedAt && Date.now() > eod(r.start)); if (!night && (r.pausedAt || minsOf(r) < 600 || (r.checked && Date.now() - r.checked < 4 * 3600e3))) return;
  const def = new Date(night ? Math.max(r.start + 300e3, r5(Math.min(eod(r.start), r.start + 8 * 3600e3))) : Math.max(r.start + 300e3, r5(Math.min(Date.now() - 60e3, r.start + 8 * 3600e3))));
  modal(`<h2>⏱ ${night ? 'The clock was left on' : 'Still working?'}</h2><p>The clock has been on <b>${esc(jname(job(r.jobId)))}</b> since ${dayTxt(dk(r.start))} at ${tm(r.start)}.${night ? ' It stops at midnight, so set the time you finished that day.' : ''}</p>
  <label class="f">${night ? 'Finished at' : 'If you stopped earlier, the time'} (${esc(dayTxt(dk(r.start)))})<input type="time" step="300" min="00:00" id="lcT" value="${pad(def.getHours())}:${pad(def.getMinutes())}"></label>
  <div class="act">${night ? '' : '<button id="lcGo">Yes, still going</button>'}<button class="go" id="lcStop">${night ? 'Save' : 'I stopped at that time'}</button></div>`);
  if ($('lcGo')) $('lcGo').onclick = async () => { r.checked = Date.now(); await saveRoot(); closeModal(); };
  $('lcStop').onclick = async () => { const t = new Date(dk(r.start) + 'T' + ($('lcT').value || '00:00')).getTime(); if (!(t > r.start)) { toast('That is before it started at ' + tm(r.start)); return; } if (t > Date.now()) { toast('That is in the future'); return; } await stop(t); closeModal(); if (night) toast('Saved. Tap the clock to start today.'); };
}
function askOnOpen() {
  try { const d = new Date(); if (!T.root || !T.root.on || running() || cfg().nag === false || modalOpen() || !jobs().length) return; if (!matchMedia('(pointer:fine)').matches) return; if (d.getDay() < 1 || d.getDay() > 5 || d.getHours() < 7 || d.getHours() >= 18) return;
    if (sessionStorage.getItem('rs-clock-asked')) return; sessionStorage.setItem('rs-clock-asked', '1'); openSheet(); } catch (e) {}
}
