// One register: the Contract section's actions, decisions and risks, and the copies a PCG report's data file carries.
// The app holds the register. When a report is opened, what changed in the app goes into the report; as the builder saves,
// what was changed in the report comes back to the app. Each linked row keeps a fingerprint of the version both sides last
// agreed (in the data file, appSync.sig), so a change on one side can be told apart from a change on the other.
// No imports, so it runs under plain node: test/regsync.test.mjs.

// Which registers each report format carries. Channel's builder holds the action register and the design and decisions
// register; every format holds the top risks.
export const REGS = {
  actions: { key: 'actions', path: ['sections', 'actions', 'items'], kind: 'action', pre: 'pcg-a-', fields: ['task', 'owner', 'status', 'cat', 'comment'] },
  tracker: { key: 'tracker', path: ['sections', 'design', 'tracker'], kind: 'decision', pre: 'pcg-d-', fields: ['task', 'owner', 'status', 'cat', 'comment'] },
  risks: { key: 'risks', path: ['sections', 'risks', 'items'], kind: 'risk', pre: 'pcg-r-', fields: ['risk', 'mitigation', 'status'] },
};
export const regsFor = d => d && d.profile === 'channel' ? [REGS.actions, REGS.tracker, REGS.risks] : [REGS.risks];
export const REG_STATUS = ['Open', 'In Progress', 'Under Review', 'Ready to Close', 'Closed'];

/* ---------------------------------------------------------------- statuses */
// Each side has its own words. A status only changes on the other side when it moves to a different class, so the report's
// exact wording ("Under Review") and the app's ("Blocked") both survive a round trip.
const isClosedB = s => /^closed\b/i.test(String(s || '').trim());
const actClassB = s => { const t = String(s || '').trim(); return isClosedB(t) ? 'closed' : /^ready to close/i.test(t) ? 'done' : /^(in progress|under review)/i.test(t) ? 'progress' : 'open'; };
const actClassA = s => s === 'Closed' ? 'closed' : s === 'Done' ? 'done' : s === 'In progress' || s === 'Blocked' ? 'progress' : 'open';
const ACT_B = { open: 'Open', progress: 'In Progress', done: 'Ready to Close', closed: 'Closed' }, ACT_A = { open: 'Open', progress: 'In progress', done: 'Done', closed: 'Closed' };
export const actToB = (status, prev) => { const c = actClassA(status || 'Open'); return prev && actClassB(prev) === c ? prev : ACT_B[c]; };
export const actFromB = (s, status) => { const c = actClassB(s); return actClassA(status || 'Open') === c ? (status || 'Open') : ACT_A[c]; };

// Decisions: the app tracks each one from "Awaiting decision" to "Confirmed on site"; the report says Open, In Progress or Closed.
const decClosedA = st => st === 'Confirmed on site' || st === 'Not proceeding';
export const decToB = (stage, prev) => {
  stage = stage || 'Awaiting decision'; const p = String(prev || '').trim();
  if (decClosedA(stage)) return isClosedB(p) ? prev : 'Closed';
  if (stage === 'Awaiting decision') return p && !isClosedB(p) ? prev : 'Open';
  return p && !isClosedB(p) && !/^open\b/i.test(p) ? prev : 'In Progress';
};
export const decFromB = (s, stage) => {
  stage = stage || 'Awaiting decision'; const t = String(s || '').trim();
  if (isClosedB(t)) return decClosedA(stage) ? stage : 'Confirmed on site';
  if (!t || /^open\b/i.test(t)) return 'Awaiting decision';
  return decClosedA(stage) ? 'Decided' : stage;
};

// Risks: "Active – High", "Active - Moderate", "Active – Monitored", "Managed", "Closed".
export const RISK_ST = ['Active', 'Managed', 'Closed'], RATINGS = ['High', 'Moderate', 'Low', 'Monitored'];
export function riskParse(s) {
  const t = String(s || '').trim().toLowerCase();
  if (/^closed\b/.test(t)) return { status: 'Closed', rating: '' };
  if (/^managed\b/.test(t)) return { status: 'Managed', rating: '' };
  const m = /(high|extreme|moderate|medium|low|monitor)/.exec(t);
  return { status: 'Active', rating: !m ? '' : m[1] === 'extreme' ? 'High' : m[1] === 'medium' ? 'Moderate' : m[1] === 'monitor' ? 'Monitored' : m[1][0].toUpperCase() + m[1].slice(1) };
}
export const riskLabel = r => r.status === 'Active' || !r.status ? 'Active' + (r.rating ? ' – ' + r.rating : '') : r.status;
export const riskToB = (item, prev) => { const p = riskParse(prev), st = item.status || 'Active', rt = item.rating || '';
  return prev && p.status === st && (st !== 'Active' || p.rating === rt) ? prev : riskLabel({ status: st, rating: rt }); };
export const riskFromB = (s, item) => { const p = riskParse(s); return { status: p.status, rating: p.status === 'Active' ? p.rating : (item && item.rating) || '' }; };

/* ---------------------------------------------------------------- rows and items */
const norm = v => String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim();
// a short fingerprint of the fields both sides share (cyrb53), so the data file does not carry a second copy of the register
export function fp(reg, o) {
  const str = reg.fields.map(f => norm(o[f])).join('\u241e'); let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
export const blank = (reg, row) => !norm(reg.kind === 'risk' ? row.risk : row.task);   // no words yet (a row just added)
// what the data file keeps for each linked row: the fingerprint and the report's status at the last agreement
const mark = (reg, row) => fp(reg, row) + '|' + String(row.status == null ? '' : row.status);
const unmark = v => { if (v === undefined) return [undefined, undefined]; const k = String(v).indexOf('|'); return k < 0 ? [v, undefined] : [v.slice(0, k), v.slice(k + 1)]; };
export const title = (reg, o) => norm(o.task || o.risk || o.text || '').split('\n')[0].slice(0, 120);

// the report's version of an app item
export function toRow(reg, item, prev) {
  if (reg.kind === 'risk') return { risk: item.text || '', mitigation: item.mitigation || '', status: riskToB(item, prev) };
  return { task: item.text || '', owner: item.owner || '', status: reg.kind === 'action' ? actToB(item.status, prev) : decToB(item.stage, prev), cat: item.cat || '', comment: item.notes || '' };
}
// the app's version of a report row: the existing item with the shared fields replaced, or a new item.
// ctx: { today, by, ref(kind), due(), series() }
export function fromRow(reg, row, item, ctx) {
  const today = ctx.today, id = item ? item.id : reg.pre + row._id;
  if (reg.kind === 'risk') {
    const base = item || { id, kind: 'risk', ref: ctx.ref('risk'), raised: today, src: 'PCG report', log: [] }, p = riskFromB(row.status, base);
    const n = { ...base, text: norm(row.risk), mitigation: norm(row.mitigation), status: p.status, rating: p.rating, pcgStatus: row.status || '' };
    if (item && riskLabel(item) !== riskLabel(n)) n.log = [...(item.log || []), { d: today, from: riskLabel(item), to: riskLabel(n), by: ctx.by, via: 'PCG report' }];
    return n;
  }
  if (reg.kind === 'action') {
    const base = item || { id, kind: 'action', ref: ctx.ref('action'), raised: today, series: ctx.series(), src: 'PCG report' };
    const n = { ...base, text: norm(row.task), owner: norm(row.owner), cat: norm(row.cat), notes: norm(row.comment), pcgStatus: row.status || '', status: actFromB(row.status, base.status) };
    const done = n.status === 'Done' || n.status === 'Closed'; if (done && !n.closed) n.closed = today; if (!done && n.closed) n.closed = '';
    if (!item && !done) n.due = ctx.due();               // a new open action gets a date, so it can be chased
    return n;
  }
  const base = item || { id, kind: 'decision', madeOn: today, stageOn: today, ref: ctx.ref('decision'), src: 'PCG report', log: [] };
  const n = { ...base, text: norm(row.task), owner: norm(row.owner), cat: norm(row.cat), notes: norm(row.comment), pcgStatus: row.status || '', stage: decFromB(row.status, base.stage) };
  if (!item && !decClosedA(n.stage)) n.due = ctx.due();
  if (!item || n.stage !== item.stage) { n.stageOn = today; n.log = [...(base.log || []), { d: today, to: n.stage, by: ctx.by, via: 'PCG report' }]; }
  return n;
}

// the row id an app item is linked by, and the item a row belongs to. Rows the report started keep their own id ("pcg-a-<id>"
// in the app, as the original import made them); rows the app started are "app-<item id>" in the report.
export const linkId = (reg, item) => String(item.id).startsWith(reg.pre) ? String(item.id).slice(reg.pre.length) : 'app-' + item.id;
export function itemFor(reg, rid, byId) { const i = String(rid).startsWith('app-') ? byId[String(rid).slice(4)] : byId[reg.pre + rid]; return i && i.kind === reg.kind ? i : null; }
// which app items belong in a report's register: actions reviewed at the PCG; every decision and risk
export const include = (reg, item) => reg.kind !== 'action' || (item.series || []).some(s => /pcg/i.test(s));

const arr = (d, path) => { let o = d; for (const k of path.slice(0, -1)) { if (!o[k] || typeof o[k] !== 'object') o[k] = {}; o = o[k]; } const k = path[path.length - 1]; if (!Array.isArray(o[k])) o[k] = []; return o[k]; };
export const rowsOf = (d, reg) => { let o = d; for (const k of reg.path) { o = o && o[k]; } return Array.isArray(o) ? o : []; };
export const linked = (d, project) => !!(d && d.appSync && d.appSync.on && d.appSync.project === project);

/* ---------------------------------------------------------------- opening a report */
// Brings the report's registers up to date with the app, and the app up to date with any change made to the report outside it
// (for example by Claude working on the data file). Changes `data` in place.
// ctx: { project, today, by, ref, due, series, newId, include?, prefer: 'report' | 'app' (first link only), addApp (first link only) }
// Returns { sync, save: [app items to write], made, removed, added, toApp, toReport, conflicts, first }.
export function openSync(data, items, ctx) {
  const was = linked(data, ctx.project) ? data.appSync : null, first = !was;
  const sync = { v: 1, on: true, project: ctx.project, sig: first ? {} : { ...(was.sig || {}) }, gone: first ? [] : [...(was.gone || [])] };
  const byId = Object.fromEntries(items.map(i => [i.id, i])), upd = new Map(), inc = ctx.include || include;
  const out = { made: [], removed: [], added: [], toApp: 0, toReport: 0, conflicts: [], first };
  for (const reg of regsFor(data)) {
    const rows = arr(data, reg.path), seen = new Set(), here = new Set();
    unique(rows, ctx);
    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i], key = reg.key + ':' + row._id, base = sync.sig[key], item = itemFor(reg, row._id, byId);
      if (item) {
        seen.add(item.id); here.add(key);
        const mine = upd.get(item.id) || item, rs = fp(reg, row);
        if (rs === fp(reg, toRow(reg, mine, row.status))) { sync.sig[key] = mark(reg, row); continue; }
        const [bf, bs] = unmark(base); let toApp;
        if (first) toApp = ctx.prefer !== 'app';
        else if (bf !== undefined && fp(reg, toRow(reg, mine, bs === undefined ? row.status : bs)) === bf) toApp = true;   // only the report changed
        else if (rs === bf) toApp = false;             // only the app changed
        else { toApp = false; out.conflicts.push({ reg: reg.key, ref: mine.ref || '', title: title(reg, row), report: { ...pick(reg, row) }, app: toRow(reg, mine, row.status) }); }   // both changed: the app's version stands
        if (toApp) { upd.set(item.id, fromRow(reg, row, mine, ctx)); out.toApp++; }
        else { Object.assign(row, toRow(reg, mine, row.status)); out.toReport++; }
        sync.sig[key] = mark(reg, row);
      } else if (base !== undefined || String(row._id).startsWith('app-')) {
        rows.splice(i, 1); delete sync.sig[key]; out.removed.push({ reg: reg.key, title: title(reg, row) });   // deleted in the app
      } else if (blank(reg, row)) {
        continue;
      } else {
        const n = fromRow(reg, row, null, ctx); upd.set(n.id, n); out.made.push(n); sync.sig[key] = mark(reg, row); seen.add(n.id); here.add(key);
      }
    }
    for (const item of items) {
      if (item.kind !== reg.kind || seen.has(item.id)) continue;
      const rid = linkId(reg, item), key = reg.key + ':' + rid;
      if (sync.gone.includes(key)) continue;
      if (sync.sig[key] !== undefined && !here.has(key)) { delete sync.sig[key]; sync.gone.push(key); continue; }   // taken out of the report: stays out
      if (!inc(reg, item)) continue;
      if (first && ctx.addApp === false) { sync.gone.push(key); continue; }
      const row = { _id: rid, ...toRow(reg, item, item.pcgStatus) }; if (reg.kind === 'action') row.source = 'Resero Site';
      rows.push(row); sync.sig[key] = mark(reg, row); out.added.push({ reg: reg.key, ref: item.ref || '', title: title(reg, row) });
    }
  }
  return { sync, save: [...upd.values()], ...out };
}
// every row needs an id of its own (risk rows have none, and a copied row would share one)
function unique(rows, ctx) { const ids = new Set(); rows.forEach(r => { if (!r._id || ids.has(r._id)) r._id = ctx.newId(); ids.add(r._id); }); }
const pick = (reg, o) => Object.fromEntries(reg.fields.map(f => [f, o[f] == null ? '' : o[f]]));

/* ---------------------------------------------------------------- as the builder saves */
// Edits made in the report since the last save, as app changes. Rows deleted from the report are only taken out of the
// report: the app keeps them. Returns null when the report is not linked.
export function saveSync(data, items, ctx) {
  if (!linked(data, ctx.project)) return null;
  const s = data.appSync, sig0 = s.sig || {}, sig = { ...sig0 }, gone = [...(s.gone || [])];
  const byId = Object.fromEntries(items.map(i => [i.id, i])), upd = new Map(), made = [], dropped = [];
  for (const reg of regsFor(data)) {
    const rows = rowsOf(data, reg), keys = new Set();
    unique(rows, ctx);                                     // a row added in the builder
    for (const row of rows) {
      const key = reg.key + ':' + row._id, m = mark(reg, row); keys.add(key);
      if (sig0[key] === m) continue;
      const item = itemFor(reg, row._id, byId);
      if (item) { if (fp(reg, row) !== fp(reg, toRow(reg, item, row.status))) upd.set(item.id, fromRow(reg, row, item, ctx)); sig[key] = m; }
      else if (sig0[key] === undefined && !gone.includes(key) && !blank(reg, row)) { const n = fromRow(reg, row, null, ctx); upd.set(n.id, n); made.push(n); sig[key] = m; }
    }
    for (const key of Object.keys(sig0)) if (key.startsWith(reg.key + ':') && !keys.has(key)) { delete sig[key]; gone.push(key); dropped.push(key); }
  }
  return { sig, gone, save: [...upd.values()], made, dropped };
}
