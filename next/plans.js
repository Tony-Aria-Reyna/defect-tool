// Adding a plan, naming it, and putting pins on defects that have none.
import { S, can, unitList } from '../js/state.js';
import * as App from '../js/app.js';
import * as Admin from '../js/admin.js';
import { esc, ic, sheet, note, pl, $ } from './ui.js';
import { askPlace } from './place.js';
import { placeRoom, placeShort, unitWord } from './words.js';
import { unitZone } from './mapkit.js';
export function addPlan() {
  const l = sheet('Add a plan', `<p class="lede">Choose the floor plan as a PDF or a picture. Any page of a drawing set will do.</p><div class="pad0"><button class="b go wide" data-f>${ic('file')}Choose a file</button></div><div class="pad0"><button class="lk" data-all>Arrange, rename or delete plans</button></div>`);
  l.$('[data-all]').onclick = () => { l.shut(true); Admin.plansDialog(); };
  l.$('[data-f]').onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'application/pdf,image/*'; i.multiple = true; i.onchange = async () => { const had = new Set(S.plans.map(p => p.id)); l.shut(true); await Admin.uploadPlans([...i.files]); const nw = S.plans.filter(p => !had.has(p.id)); if (nw.length) naming(nw); }; i.click(); };
}
function naming(L) {
  const l = sheet(L.length > 1 ? 'Name the plans' : 'Name the plan', L.map((p, i) => `<div class="nm"><label>Name<input type="text" data-n="${i}" value="${esc(p.name)}"></label><div class="two2"><label>Building<input type="text" data-b="${i}" value="${esc(p.block || '')}" placeholder="A"></label><label>Floor<input type="text" data-l="${i}" value="${esc(p.level || '')}" placeholder="Ground"></label></div></div>`).join(''), { foot: '<div class="acts"><button class="b go" data-ok>Save</button></div>' });
  l.$('[data-ok]').onclick = async () => { for (const [i, p] of L.entries()) { p.name = l.$(`[data-n="${i}"]`).value.trim() || p.name; p.block = l.$(`[data-b="${i}"]`).value.trim(); p.level = l.$(`[data-l="${i}"]`).value.trim(); await S.store.savePlan(S.project.id, p); } l.shut(true); await App.reloadProject(); await App.showPlan(L[0].id); note('Plan added. You can pin defects on it now.'); App.render(); };
}
// Something on an outside wall starts on the drawing of that side of the building, when there is one
const elevFor = d => { const w = (/\b(north|south|east|west)\b/i.exec(`${d.room || ''} ${d.surface || ''}`) || [])[1], E = S.plans.filter(p => p.kind === 'elevation' && (!d.block || String(p.block || '').toUpperCase() === String(d.block).toUpperCase() || new RegExp(`\\b${String(d.block).replace(/\W/g, '')}\\b`, 'i').test(p.name))); return w || /elevation|cladding|roof|facade/i.test(`${d.room || ''} ${d.surface || ''}`) ? E.find(p => w && new RegExp(w, 'i').test(p.name)) || (w ? null : E[0]) : null; };
export async function pinRun(L) {
  if (!L.length) return note('Every open defect has a pin'); let n = 0;
  for (const [i, d] of L.entries()) { const h = d.unit && unitZone(d.unit), ev = !h && elevFor(d), bp = !h && !ev && d.block && S.plans.find(p => p.kind !== 'elevation' && String(p.block).toUpperCase() === String(d.block).toUpperCase()); const a = await askPlace({ title: `${i + 1} of ${L.length}. ${d.title || d.id}`, sub: [placeShort(d), placeRoom(d)].filter(Boolean).join(', '), unit: d.unit, plan: h ? h.p.id : ev ? ev.id : bp ? bp.id : '', photo: (d.photos || [])[0], photos: d.photos, skip: true }); if (!a) break; if (a === 'skip') continue;
    const patch = App.pinPatch(d, a.plan, a.x, a.y); if (a.surface) patch.surface = a.surface; if (a.room) patch.room = a.room; try { await S.store.updateDefect(S.project.id, d.id, { ...patch, needsPin: false }); Object.assign(d, patch); n++; } catch (e) { note('Could not save the pin: ' + App.friendly(e), { ms: 7000 }); break; } }
  App.render(); note(n ? `${pl(n, 'pin')} added` : 'No pins added');
}
