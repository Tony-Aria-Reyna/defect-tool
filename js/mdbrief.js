// MD briefing: one page per project for the Managing Director, written from the registers by rule.
//   Decisions required, what changed, commitments made, what is overdue, risks moving.
// Every line comes from a register item a person has already approved, and carries its reference, so nothing here is
// invented. AI is offered only for the opening summary, which is written from the same lines and marked as AI until checked.
// It reads whatever the project has: the Contract registers (decisions, actions, notices, information), the defect
// register, close-out actions and warranties.
import { S, can } from './state.js';
import { $, esc, toast, modal, closeModal, todayISO, nzDate, dayOf, download } from './util.js';
import { aiCall } from './ai.js';
import * as C from './contract.js';
import * as X3 from './contract3.js';
import { riskLabel } from './regsync.js';

const fm = () => S.fm || {};
const one = t => { const l = String(t || '').split(/\n/).map(x => x.trim()).filter(Boolean)[0] || ''; return l.length > 170 ? l.slice(0, 167) + '…' : l; };
const daysAgo = n => { const d = new Date(todayISO() + 'T00:00'); d.setDate(d.getDate() - n); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const plural = (n, w, ws) => `${n} ${n === 1 ? w : (ws || w + 's')}`;

// The briefing as data: { head: [..], sections: [{ title, note, rows: [{ ref, text, meta, cls, open }] }] }
export function model(days = 7, today = todayISO()) {
  const from = daysAgo(days), inP = d => !!d && dayOf(d) >= from && dayOf(d) <= today, late = d => !!d && d < today;
  const has = { contract: C.all().length > 1, defects: (S.defects || []).length > 0, acts: (fm().actions || []).length > 0, assets: (fm().assets || []).length > 0 };
  const open = x => () => { closeModal(); C.openItem(x); }, goDefect = id => () => { closeModal(); location.hash = `#p=${S.project.id}&id=${encodeURIComponent(id)}`; };
  const dec = C.of('decision'), act = C.of('action'), time = C.of('time'), info = C.of('info');
  const S1 = [], S2 = [], S3 = [], S4 = [], S5 = [];

  // 1. Decisions required
  const wait = dec.filter(d => C.decOpen(d) && d.stage === 'Awaiting decision').sort((a, b) => String(a.due || '9').localeCompare(String(b.due || '9')) || String(a.stageOn || '').localeCompare(String(b.stageOn || '')));
  wait.forEach(d => { const age = d.stageOn ? C.gap(d.stageOn, today) : null; S1.push({ ref: d.ref, text: one(d.text), meta: [d.owner && 'With ' + d.owner, d.due && 'needed by ' + nzDate(d.due), age != null && `waiting ${C.W(age)}`].filter(Boolean).join(' · '), cls: late(d.due) ? 'bad' : age > 10 ? 'warn' : 'info', open: open(d) }); });

  // 2. What changed in the period
  dec.filter(d => d.stage !== 'Awaiting decision' && inP(d.madeOn || d.stageOn)).forEach(d => S2.push({ ref: d.ref, text: one(d.text), meta: `Decision ${d.stage.toLowerCase()}${d.madeBy ? ' by ' + d.madeBy : ''}, ${nzDate(d.madeOn || d.stageOn)}`, cls: 'ok', open: open(d) }));
  dec.filter(d => d.stage === 'Awaiting decision' && inP(d.raised)).forEach(d => S2.push({ ref: d.ref, text: one(d.text), meta: `New matter for decision, raised ${nzDate(d.raised)}`, cls: 'info', open: open(d) }));
  time.filter(t => inP(t.received) || inP(t.raised)).forEach(t => S2.push({ ref: t.ref, text: t.title, meta: `${t.type}: ${t.status}${+t.daysClaimed ? ', ' + C.W(+t.daysClaimed) + ' claimed' : ''}`, cls: 'warn', open: open(t) }));
  const actDone = act.filter(a => !C.actOpen(a) && inP(a.closed)); if (actDone.length) S2.push({ ref: '', text: `${plural(actDone.length, 'action')} completed`, meta: actDone.slice(0, 6).map(a => a.ref).join(', ') + (actDone.length > 6 ? '…' : ''), cls: 'ok' });
  const infoNew = info.filter(i => inP(i.raised)), infoShut = info.filter(i => !C.infoOpen(i) && inP(i.closed || i.answered));
  if (infoNew.length || infoShut.length) S2.push({ ref: '', text: `Design information: ${infoNew.length} raised, ${infoShut.length} closed`, meta: 'RFIs, advice notes and reviews', cls: 'info' });
  if (has.defects) {
    const D = S.defects, H = D.flatMap(d => (d.history || []).filter(h => inP(h.t)).map(h => ({ d, t: String(h.txt || '') })));
    const raised = D.filter(d => inP(d.dateRaised || d.created)).length, n = re => new Set(H.filter(h => re.test(h.t)).map(h => h.d.id)).size;
    const ready = n(/^Ready for inspection|→ Ready for review/), closed = n(/^Accepted and closed|^Completed and closed|→ Closed/), back = n(/^Reopened and sent back/);
    if (raised || ready || closed || back) S2.push({ ref: '', text: `Defects: ${raised} raised, ${ready} marked ready for inspection, ${closed} closed${back ? ', ' + back + ' sent back' : ''}`, meta: `${D.filter(d => d.status !== 'Closed').length} open of ${D.length} in total`, cls: closed >= raised ? 'ok' : 'warn' });
  }
  if (has.acts) { const A = fm().actions, shut = A.filter(a => /closed/i.test(a.status || '') && inP(a.closed)), nw = A.filter(a => inP(a.raised || a.created));
    if (shut.length || nw.length) S2.push({ ref: '', text: `Close-out actions: ${shut.length} closed, ${nw.length} new`, meta: `${A.filter(a => !/closed/i.test(a.status || '')).length} still open`, cls: 'info' }); }
  const docsIn = (fm().docs || []).filter(d => inP(d.created)).length; if (docsIn) S2.push({ ref: '', text: `${plural(docsIn, 'document')} received and filed`, meta: 'Warranties, manuals, producer statements and correspondence', cls: 'info' });

  // 3. Commitments made in the period: who said they would do what, by when
  act.filter(a => C.actOpen(a) && (inP(a.raised) || (a.updates || []).some(u => inP(u.d) && u.note && u.note !== 'Raised'))).sort((a, b) => String(a.due || '9').localeCompare(String(b.due || '9')))
    .forEach(a => { const u = (a.updates || []).filter(x => inP(x.d) && x.note && x.note !== 'Raised').slice(-1)[0]; S3.push({ ref: a.ref, text: one(a.text), meta: [a.owner || 'No owner', a.due ? 'by ' + nzDate(a.due) : 'no date set', u && 'Update: ' + one(u.note)].filter(Boolean).join(' · '), cls: !a.due ? 'warn' : late(a.due) ? 'bad' : 'info', open: open(a) }); });

  // 4. Overdue: oldest first, with who holds each
  time.filter(C.timeLive).forEach(t => C.clocks(t).filter(c => c.cls === 'bad').forEach(c => S4.push({ ref: t.ref, text: t.title, meta: c.txt + (c.mine ? ' · With Resero' : ''), cls: 'bad', open: open(t), due: c.due || '' })));
  act.filter(a => C.actOpen(a) && late(a.due)).forEach(a => S4.push({ ref: a.ref, text: one(a.text), meta: `${a.owner || 'No owner'} · due ${nzDate(a.due)}`, cls: 'bad', open: open(a), due: a.due }));
  dec.filter(d => C.decOpen(d) && d.stage !== 'Awaiting decision' && late(d.due)).forEach(d => S4.push({ ref: d.ref, text: one(d.text), meta: `${d.stage}, next step ${d.owner ? 'with ' + d.owner + ', ' : ''}due ${nzDate(d.due)}`, cls: 'bad', open: open(d), due: d.due }));
  // payment claims: a missed payment schedule makes the claimed amount payable (Construction Contracts Act 2002, s 22)
  C.of('pay').forEach(x => X3.clocksOf(x).filter(c => c.cls === 'bad').forEach(c => S4.push({ ref: x.ref, text: `Payment claim${x.claimed ? ' ' + C.money(x.claimed) : ''}`, meta: c.txt, cls: 'bad', open: open(x), due: c.due || '' })));
  S4.sort((a, b) => String(a.due || '9').localeCompare(String(b.due || '9')));
  const owed = info.filter(i => C.infoOpen(i) && C.isOwed(i)), owedLate = owed.map(i => ({ i, s: C.infoState(i, today) })).filter(x => x.s.left != null && x.s.left < 0).sort((a, b) => a.s.left - b.s.left);
  if (owedLate.length) { const by = {}; owedLate.forEach(x => by[x.i.owner || 'Not assigned'] = (by[x.i.owner || 'Not assigned'] || 0) + 1);
    S4.push({ ref: '', text: `${plural(owedLate.length, 'information item')} past the date required (of ${owed.length} open)`, meta: 'Held by: ' + Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([o, k]) => `${o} ${k}`).join(', ') + `. Oldest: ${owedLate[0].i.ref}, ${C.W(-owedLate[0].s.left)} late`, cls: 'bad' }); }
  if (has.acts) { const A = fm().actions.filter(a => !/closed/i.test(a.status || '') && late(a.due)).sort((a, b) => a.due.localeCompare(b.due)); if (A.length) { const by = {}; A.forEach(a => by[a.responsible || 'Not assigned'] = (by[a.responsible || 'Not assigned'] || 0) + 1);
      S4.push({ ref: '', text: `${plural(A.length, 'close-out action')} overdue`, meta: 'Held by: ' + Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([o, k]) => `${o} ${k}`).join(', ') + `. Oldest: ${A[0].ref}, due ${nzDate(A[0].due)}`, cls: 'bad' }); } }
  if (has.defects) { const D = S.defects.filter(d => d.status !== 'Closed' && late(d.targetDate)); if (D.length) { const by = {}; D.forEach(d => by[d.responsible || 'Not assigned'] = (by[d.responsible || 'Not assigned'] || 0) + 1); const old = D.slice().sort((a, b) => a.targetDate.localeCompare(b.targetDate))[0];
      S4.push({ ref: '', text: `${plural(D.length, 'defect')} past the target date`, meta: 'Held by: ' + Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([o, k]) => `${o} ${k}`).join(', ') + `. Oldest: ${old.id}, due ${nzDate(old.targetDate)}`, cls: 'bad', open: goDefect(old.id) }); } }

  // 5. Risks moving: the top risks first, then the cost position
  C.of('risk').filter(r => r.status === 'Active' && r.rating === 'High').sort(X3.riskOrder).forEach(r => S5.push({ ref: r.ref, text: one(r.text), meta: [riskLabel(r), r.trend, r.owner && 'Owner: ' + r.owner, r.mitigation && 'Mitigation: ' + one(String(r.mitigation).replace(/^[•\-*]\s*/, ''))].filter(Boolean).join(' · '), cls: r.trend === 'Rising' ? 'bad' : 'warn', open: open(r) }));
  if (+C.cfg().contractSum) { const K = X3.cost(); S5.push({ ref: '', text: `Forecast final cost ${C.money(K.forecast)} against a budget of ${C.money(K.budget)}`, meta: `Contingency remaining ${C.money(K.remaining)}${K.contingency ? ` (${K.remainingPct}%)` : ''} · approved variations ${C.money(K.approved)}, pending ${C.money(K.pending)}, anticipated ${C.money(K.anticipated)} · certified ${C.money(K.certified)}`, cls: K.overBudget || K.remaining < 0 ? 'bad' : K.remainingPct != null && K.remainingPct < 25 ? 'warn' : 'info' }); }
  const live = time.filter(C.timeLive); live.forEach(t => { const e = C.exposure(t); S5.push({ ref: t.ref, text: t.title, meta: `${t.type}: ${t.status}${e.days ? ` · ${C.W(e.days)} claimed${e.ld ? ', ' + C.money(e.ld) + ' LD relief' : ''}${e.cost ? ', ' + C.money(e.cost) + ' time cost' : ''}` : ' · no period claimed'}`, cls: e.days ? 'bad' : 'warn', open: open(t) }); });
  const stuck = dec.filter(d => C.decOpen(d) && d.stage !== 'Awaiting decision' && d.stageOn && C.gap(d.stageOn, today) > (C.cfg().stuckWD || 10));
  if (stuck.length) S5.push({ ref: '', text: `${plural(stuck.length, 'decision')} made but not moving`, meta: stuck.slice(0, 6).map(d => `${d.ref} (${d.stage.toLowerCase()})`).join(', '), cls: 'warn' });
  if (has.defects) { const R = S.defects.filter(d => d.status === 'Ready for review').length, Dp = S.defects.filter(d => d.status === 'Disputed').length; if (R) S5.push({ ref: '', text: `${plural(R, 'defect')} waiting on a reviewer to inspect`, meta: 'Fixed by the contractor, not yet accepted', cls: R > 20 ? 'warn' : 'info' }); if (Dp) S5.push({ ref: '', text: `${plural(Dp, 'defect')} disputed`, meta: 'Needs a decision', cls: 'warn' }); }
  if (has.assets) { const A = fm().assets.filter(a => a.status !== 'Not applicable'), got = A.filter(a => a.status === 'Received').length, rev = A.filter(a => a.status === 'Revision required').length, none = A.filter(a => a.status === 'Not received').length;
    S5.push({ ref: '', text: `Warranties and handover documents: ${got} of ${A.length} elements complete`, meta: `${none} not received · ${rev} sent back for revision · ${A.length - got - none - rev} part received or being checked`, cls: got / Math.max(1, A.length) < 0.5 ? 'warn' : 'info' }); }

  // Headline: counts only, by rule
  const head = [];
  head.push(wait.length ? `${plural(wait.length, 'decision')} ${wait.length === 1 ? 'is' : 'are'} waiting${wait.some(d => late(d.due)) ? ', ' + wait.filter(d => late(d.due)).length + ' past the date needed' : ''}.` : (has.contract ? 'No decisions are waiting.' : ''));
  { const items = S4.filter(r => r.ref).length, groups = S4.filter(r => !r.ref).map(r => r.text.replace(/ \(of \d+ open\)/, '').replace(/ overdue$| past the (date required|target date)$/, '')); const bits = [items ? plural(items, 'register item') : '', ...groups].filter(Boolean);
    head.push(bits.length ? `Overdue: ${bits.join(', ')}.` : 'Nothing is overdue.'); }
  if (live.length) { const ex = live.reduce((s, t) => s + C.exposure(t).days, 0); head.push(`${plural(live.length, 'notice or claim', 'notices and claims')} live${ex ? ', ' + C.W(ex) + ' claimed' : ''}.`); }
  if (has.defects) { const D = S.defects, o = D.filter(d => d.status !== 'Closed').length; head.push(`Defects: ${o} open of ${D.length} (${Math.round(100 * (D.length - o) / D.length)}% closed).`); }
  return { days, from, today, head: head.filter(Boolean), has,
    sections: [{ k: 'dec', title: 'Decisions required', none: has.contract ? 'No decisions are waiting.' : '', rows: S1 }, { k: 'chg', title: `What changed in the last ${days} days`, none: `Nothing was recorded in the registers between ${nzDate(from)} and ${nzDate(today)}.`, rows: S2 },
      { k: 'com', title: 'Commitments made', none: has.contract ? 'No new commitments were recorded in this period.' : '', rows: S3 }, { k: 'od', title: 'Overdue', none: 'Nothing is overdue.', rows: S4 }, { k: 'risk', title: 'Risks and position', none: '', rows: S5 }].filter(s => s.rows.length || s.none) };
}

export function text(M, summary) {
  const L = [`${S.project.name}: MD briefing, ${nzDate(M.today)}`, `Period: ${nzDate(M.from)} to ${nzDate(M.today)}`, '', summary ? summary.trim() : M.head.join(' '), ''];
  M.sections.forEach(s => { L.push(s.title.toUpperCase()); if (!s.rows.length) L.push(s.none); s.rows.slice(0, CAP).forEach((r, i) => L.push(`${i + 1}. ${r.ref ? r.ref + ': ' : ''}${r.text}${r.meta ? ' (' + r.meta + ')' : ''}`)); if (s.rows.length > CAP) L.push(`and ${s.rows.length - CAP} more in the register.`); L.push(''); });
  L.push('Prepared from the project registers in Resero Site. Each line carries its register reference.');
  return L.join('\n');
}

let ST = { days: 7, ai: '', all: {} };
const CAP = 8;   // a briefing is one page: the first eight lines of a section, the rest one tap away
export function openBrief() {
  if (!can.admin()) return toast('The MD briefing is for project admins');
  const M = model(ST.days), p = S.project, cls = { bad: 'bad', warn: 'warn', ok: 'ok', info: 'info' };
  modal(`<div class="mdb"><div class="mdbh"><div><h2>${esc(p.name)}: MD briefing</h2><p class="muted small">${esc(nzDate(M.today))} · from the project registers · every line carries its source</p></div>
    <select id="mbDays">${[7, 14, 30].map(n => `<option value="${n}" ${n === ST.days ? 'selected' : ''}>Last ${n} days</option>`).join('')}</select></div>
    <div class="mdbsum">${ST.ai ? `<p>${esc(ST.ai)}</p><p class="muted small">✨ Summary written by AI from the lines below. Check it before sending.</p>` : `<p>${esc(M.head.join(' '))}</p>`}</div>
    ${M.sections.map(s => `<h3>${esc(s.title)}${s.rows.length ? ` <span class="muted">${s.rows.length}</span>` : ''}</h3>${s.rows.length ? `<div class="mdbl">${s.rows.slice(0, ST.all[s.k] ? 999 : CAP).map((r, i) => `<div class="mdbr${r.open ? ' click' : ''}" data-s="${s.k}" data-i="${i}"><span class="st st-${cls[r.cls] || 'info'}">${esc(r.ref || '•')}</span><div><b>${esc(r.text)}</b>${r.meta ? `<small>${esc(r.meta)}</small>` : ''}</div></div>`).join('')}</div>${s.rows.length > CAP ? `<p class="small"><a href="#" data-more="${s.k}">${ST.all[s.k] ? 'Show the first ' + CAP + ' only' : 'Show all ' + s.rows.length}</a></p>` : ''}` : `<p class="muted">${esc(s.none)}</p>`}`).join('')}
    </div><div class="act"><button id="mbX">Close</button><button id="mbAI">✨ Write the summary</button><button id="mbPrint">Print or PDF</button><button id="mbTxt">Download (.txt)</button><button class="go" id="mbCopy">Copy for email</button></div>`, true);
  $('mbX').onclick = closeModal; $('mbDays').onchange = e => { ST = { days: +e.target.value, ai: '', all: {} }; openBrief(); };
  document.querySelectorAll('[data-more]').forEach(a => a.onclick = e => { e.preventDefault(); ST.all[a.dataset.more] = !ST.all[a.dataset.more]; openBrief(); });
  document.querySelectorAll('.mdbr.click').forEach(el => el.onclick = () => { const r = M.sections.find(s => s.k === el.dataset.s).rows[+el.dataset.i]; r.open && r.open(); });
  $('mbCopy').onclick = async () => { try { await navigator.clipboard.writeText(text(M, ST.ai)); toast('Briefing copied. Paste it into an email.'); } catch (e) { toast('Could not copy. Use Download instead.'); } };
  $('mbTxt').onclick = () => download(new Blob([text(M, ST.ai)], { type: 'text/plain' }), `${p.name} - MD briefing - ${M.today}.txt`);
  $('mbPrint').onclick = () => { const w = window.open('', '_blank'); if (!w) return toast('Allow pop-ups to print');
    w.document.write(`<title>${esc(p.name)} - MD briefing - ${M.today}</title><style>body{font:11pt Calibri,Arial,sans-serif;color:#18232f;max-width:760px;margin:24px auto;padding:0 16px}h1{font-size:18pt;color:#011C35;margin:0}h2{font-size:11pt;text-transform:uppercase;letter-spacing:.5px;color:#011C35;border-bottom:2px solid #3bafbe;padding-bottom:3px;margin:18px 0 6px}p{margin:4px 0}.s{background:#e7f6f8;padding:10px 12px;border-radius:6px;margin:10px 0}li{margin:5px 0}small{color:#6a7886;display:block}.m{color:#6a7886;font-size:9pt}</style>
      <h1>${esc(p.name)}: MD briefing</h1><p class="m">${esc(nzDate(M.from))} to ${esc(nzDate(M.today))}</p><div class="s">${esc(ST.ai || M.head.join(' '))}</div>
      ${M.sections.map(s => `<h2>${esc(s.title)}</h2>${s.rows.length ? `<ol>${s.rows.slice(0, ST.all[s.k] ? 999 : CAP).map(r => `<li>${r.ref ? `<b>${esc(r.ref)}</b> ` : ''}${esc(r.text)}${r.meta ? `<small>${esc(r.meta)}</small>` : ''}</li>`).join('')}</ol>${s.rows.length > CAP && !ST.all[s.k] ? `<p class="m">and ${s.rows.length - CAP} more in the register.</p>` : ''}` : `<p>${esc(s.none)}</p>`}`).join('')}
      <p class="m">Prepared from the project registers in Resero Site. Each line carries its register reference.</p>`); w.document.close(); w.focus(); setTimeout(() => w.print(), 300); };
  $('mbAI').onclick = async () => { const b = $('mbAI'); b.disabled = true; b.textContent = 'Writing…';
    try { const ans = await aiCall(`You are writing the opening summary of a weekly project briefing for the Managing Director of a New Zealand project management firm. Use ONLY the facts in the briefing below. Do not add anything that is not there, and do not give advice. Write three or four plain sentences in New Zealand English: where the project stands, what needs the MD's decision or attention first, and what is overdue. No headings, no bullet points, no em dashes.\n\n${text(M)}`);
      ST.ai = String(ans || '').replace(/\s+/g, ' ').replace(/\s*—\s*/g, ', ').trim(); if (!ST.ai) throw new Error('no answer'); openBrief(); }
    catch (e) { b.disabled = false; b.textContent = '✨ Write the summary'; toast('The AI helper could not write it: ' + (e.message || e) + '. The briefing below is unaffected.', 6000); } };
}
