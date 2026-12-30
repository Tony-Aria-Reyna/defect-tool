// The jobs this person can open. The open job is live in S; the others are watched quietly so Today can cover all of them.
import { S, can, myScope, withDefaults } from '../js/state.js';
import { nat } from './ui.js';
const none = () => ({ assets: [], docs: [], tasks: [], systems: [], guide: [], actions: [], contract: [], sites: [], decide: [] });
export const JOBS = { list: [], other: new Map() };
const roleIn = p => (p.members || {})[S.user.uid] || (S.sup ? 'admin' : '');
export async function loadJobs() {
  let L = []; try { L = await S.store.listProjects(); } catch (e) { console.warn('jobs', e); L = S.project ? [S.project] : []; }
  const seen = (S.local.opened || {}); JOBS.list = L.filter(p => !p.archived).map(withDefaults).sort((a, b) => (seen[b.id] || 0) - (seen[a.id] || 0) || nat(a.name, b.name)); return JOBS.list;
}
export const jobName = p => (p && (p.short || String(p.name || '').replace(/\s+(admin(istration)? building|development|project)$/i, ''))) || '';
export const ctxOf = pid => S.project && S.project.id === pid ? { p: S.project, role: S.role, plans: S.plans, defects: S.defects, fm: S.fm || none(), live: true } : JOBS.other.get(pid);
// Run a piece of code as if another job were open. Nothing inside may wait for anything: the open job goes straight back afterwards.
export function withJob(c, fn) {
  if (c.live) return fn(); const was = { project: S.project, role: S.role, plans: S.plans, defects: S.defects, fm: S.fm };
  try { Object.assign(S, { project: c.p, role: c.role, plans: c.plans, defects: c.defects, fm: c.fm }); return fn(); } finally { Object.assign(S, was); }
}
export function stopOthers() { JOBS.other.forEach(c => c.off.forEach(f => { try { f && f(); } catch (e) {} })); JOBS.other.clear(); }
export function watchOthers(changed) {
  const want = JOBS.list.filter(p => !S.project || p.id !== S.project.id); JOBS.other.forEach((c, id) => { if (!want.some(p => p.id === id)) { c.off.forEach(f => f && f()); JOBS.other.delete(id); } });
  want.forEach(p => {
    if (JOBS.other.has(p.id)) return; const c = { p, role: roleIn(p), plans: [], defects: [], fm: none(), off: [], ready: false }; JOBS.other.set(p.id, c); const oops = e => console.warn('watch', p.name, e && e.code);
    const scope = withJob(c, () => myScope()); c.off.push(S.store.watchDefects(p.id, l => { c.defects = l; c.ready = true; changed(p.id); }, oops, scope));
    const coll = (k, only) => c.off.push(S.store.watchColl(p.id, k, l => { c.fm[k] = l; changed(p.id); }, oops, only));
    if (['admin', 'editor', 'client'].includes(c.role)) ['actions', 'tasks', 'systems', 'assets'].forEach(k => coll(k));
    // of the documents, only the warranties that wait for someone: to be reviewed, or sent back to the contractor
    if (['admin', 'editor'].includes(c.role)) coll('docs', ['sub.status', '==', 'Awaiting review']); else if (c.role === 'contractor') coll('docs', ['sub.status', 'in', ['Failed check', 'Sent back']]);
    if (withJob(c, () => can.realAdmin())) coll('contract');
  });
}
