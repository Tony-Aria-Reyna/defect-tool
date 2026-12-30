// How the app talks about a defect: whose turn it is, in plain words, for the person looking at it.
import { S, can } from '../js/state.js';
import { mineToInspect, sentBack, overdue } from '../js/app.js';
import { first } from './ui.js';
export const con = p => { const c = (p || S.project || {}).contractor || ''; return c ? first(c) : 'the builder'; };
export const Con = p => con(p).replace(/^./, c => c.toUpperCase());
const who = d => { const r = String(d.responsible || ''), c = con(); return !r || /main contractor/i.test(r) || r.toLowerCase().startsWith(c.toLowerCase()) ? c : /design team/i.test(r) ? 'the design team' : /^client$/i.test(r) ? (first(S.project.client) || 'the client') : first(r); };
export function state(d) {
  const st = d.status;
  if (st === 'Closed') return { k: 'done', t: 'Closed', tone: 'done' };
  if (can.contractor()) {
    if (st === 'Ready for review') return { k: 'wait', t: 'Waiting for a check', tone: 'them' };
    if (st === 'Disputed') return { k: 'disp', t: 'Disputed, being decided', tone: 'them' };
    return sentBack(d) ? { k: 'todo', t: 'Sent back to you', tone: 'you' } : { k: 'todo', t: st === 'In progress' ? 'Being fixed' : 'To fix', tone: 'you' };
  }
  if (st === 'Ready for review') return can.raise() && mineToInspect(d) ? { k: 'check', t: 'To check', tone: 'you' } : { k: 'wait', t: 'Waiting for a check', tone: 'them' };
  if (st === 'Disputed') return { k: 'disp', t: 'Disputed', tone: can.edit() || can.inspector() ? 'you' : 'them' };
  const w = who(d); return { k: 'them', t: 'With ' + w, tone: 'them' };
}
export const late = d => overdue(d);
// Some accounts have no name, only the front of an email address: nicholas.smith reads as Nicholas
export const person = w => { const t = String(w || '').trim(); return !t || /\s/.test(t) ? t : t.split('@')[0].split(/[._]/).filter(Boolean).map(x => x[0].toUpperCase() + x.slice(1)).join(' '); };
// Is this me? Names in the record are typed by hand, so a first name or an email is enough
export const isMe = o => { const t = String(o || '').toLowerCase(), n = String(S.user.name || '').toLowerCase(); return !!t && (new RegExp(`\\b${first(n).replace(/\W/g, '') || '-'}\\b`).test(t) || t.includes(String(S.user.email || '-').toLowerCase()) || /^resero\b/.test(t)); };
export const withMe = x => isMe(x.owner) || isMe(x.person);
// The chips above the list, for this person
export const chipsFor = () => can.contractor()
  ? [['todo', 'To fix'], ['wait', 'Being checked'], ['disp', 'Disputed'], ['done', 'Closed']]
  : [['check', 'To check'], ['them', 'With ' + con()], ['wait', 'Waiting for others'], ['disp', 'Disputed'], ['done', 'Closed']];
export const unitWord = p => (p || S.project || {}).unitWord || 'Unit';
const floor = l => !l ? '' : /^(ground|first|second|third|fourth|lower|upper)$/i.test(l) ? l + ' floor' : /^g$/i.test(l) ? 'Ground floor' : /^\d+$/.test(l) ? 'Level ' + l : l;
const block = b => !b ? '' : /^(block|building|site|exterior|external)/i.test(b) || String(b).length > 3 ? String(b) : 'Block ' + b;
export const placeShort = d => d.unit ? `${unitWord()} ${d.unit}` : /^ext/i.test(d.block || '') ? (d.room || 'Outside') : [block(d.block), d.room || ''].filter(Boolean).join(', ') || (d.general ? 'Whole building' : 'No place yet');
// For a heading that has the block and floor written under it
export const placeHead = d => d.unit ? placeShort(d) : d.room || placeShort(d);
export const placeRoom = d => [d.unit ? d.room : '', d.surface && d.surface !== 'Floor' ? d.surface : '', d.item].filter(Boolean).join(', ');
export const placeLong = d => [block(d.block), floor(d.level).replace(/^./, c => d.block ? c.toLowerCase() : c)].filter(Boolean).join(', ');
export { floor, block };
