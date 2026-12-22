// Markup: mark up drawings and photos for RFIs. Stack plan layers and line them up, set the scale, measure runs and areas,
// price them from a rate list, place CCTV cameras and symbols, add enlarged callouts, then export an A3 page.
// Sheets are kept in the admin-only Contract collection (kind "markup") because they carry rates; images go to the project's plans folder.
import { S, can } from './state.js';
import * as Nav from './nav.js';
import * as K from './mkcore.js';
import * as G from './mkdraw.js';
import * as D from './mkdwg.js';
import { $, esc, uid, todayISO, nzDate, toast, modal, closeModal, busy, confirmBox, loadScript, deliver, isMobile } from './util.js';

const COLL = 'contract', KIND = 'markup', DEF_ID = 'markup-types';
let X = {}, ED = null;
export function init(ctx) { X = ctx; }
export const isOn = () => can.admin();
const all = () => ((S.fm || {}).contract || []);
const sheets = () => all().filter(x => x.kind === KIND).sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')));
const projTypes = () => { const d = all().find(x => x.id === DEF_ID); return d && (d.types || []).length ? JSON.parse(JSON.stringify(d.types)) : K.starterTypes(); };

/* ================================================================ the list ================================================================ */
export function view() {
  const el = $('fmView'), L = sheets();
  el.innerHTML = `<div class="fbar"><h2>Markup</h2><span class="sp" style="flex:1"></span><button class="btn2 go" id="muNew">+ New markup</button></div>
    <p class="muted small">Mark up drawings and photos for RFIs, emails and PCG reports. Stack plans and line them up, set the scale, measure and price as you go, add cameras, symbols and enlarged callouts, then export an A3 page. Only project admins see this section, because sheets can carry rates.</p>
    ${L.length ? `<div class="mu-list">${L.map(s => { const sc = K.schedule(K.unpack(s)), n = (s.objs || []).length; return `<div class="mu-card" data-id="${esc(s.id)}"><div class="mu-th">${s.thumb ? `<img src="${esc(s.thumb)}" alt="">` : '<span>✎</span>'}</div><div class="b"><b>${esc([s.ref, s.title].filter(Boolean).join(' - ') || 'Untitled markup')}</b><div class="muted small">${s.rev ? 'Rev ' + esc(s.rev) + ' · ' : ''}${nzDate(s.date)} · ${(s.layers || []).length} layer${(s.layers || []).length === 1 ? '' : 's'} · ${n} item${n === 1 ? '' : 's'}${sc.total ? ' · ' + K.money(sc.total) : ''}</div></div><div class="mu-acts"><button class="btn2 sm" data-dup="${esc(s.id)}">Copy</button><button class="btn2 sm" data-del="${esc(s.id)}">Delete</button></div></div>`; }).join('')}</div>` : '<div class="empty2"><b>No markups yet.</b> Start one from a drawing (PDF, DWG, DXF or image) or a site photo: press + New markup, or drag the file onto this page.</div>'}`;
  $('muNew').onclick = () => newSheet();
  el.ondragover = e => { if ([...(e.dataTransfer.types || [])].includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } };   // drop a drawing on the list to start a markup from it
  el.ondrop = e => { const f = e.dataTransfer && e.dataTransfer.files[0]; if (!f || $('modal').classList.contains('show')) return; e.preventDefault(); if (!usable(f)) return toast(`"${f.name}" is not a drawing or picture this can open. Use PDF, DWG, DXF, PNG or JPG.`, 6000); newSheet(f); };
  el.querySelectorAll('.mu-card').forEach(c => c.onclick = e => { if (e.target.closest('button')) return; openSheet(all().find(x => x.id === c.dataset.id)); });
  el.querySelectorAll('[data-dup]').forEach(b => b.onclick = async () => { const s = all().find(x => x.id === b.dataset.dup); if (!s) return; const n = { ...JSON.parse(JSON.stringify(s)), id: uid(), title: (s.title || 'Markup') + ' (copy)', date: todayISO(), updated: new Date().toISOString() }; await S.store.saveItem(S.project.id, COLL, n); toast('Copied. The copy shares the same drawing files.'); });
  el.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { const s = all().find(x => x.id === b.dataset.del); if (!s || !(await confirmBox(`Delete "${[s.ref, s.title].filter(Boolean).join(' - ') || 'this markup'}"? This cannot be undone.`, 'Delete'))) return; await S.store.deleteItem(S.project.id, COLL, s.id); toast('Deleted'); });
}
function titleForm(s, isNew) {
  return `<h2>${isNew ? 'New markup' : 'Title strip'}</h2><div class="grid">
    <label class="f">Reference<input id="mtRef" value="${esc(s.ref || '')}" placeholder="e.g. RFI 99"></label><label class="f">Revision<input id="mtRev" value="${esc(s.rev || '')}" placeholder="e.g. A"></label>
    <label class="f full">Drawing title<input id="mtTitle" value="${esc(s.title || '')}" placeholder="e.g. Building B doors - hinged centre doors plan"></label>
    <label class="f full">Project<input id="mtProj" value="${esc(s.proj || S.project.name || '')}"></label>
    <label class="f">Date<input type="date" id="mtDate" value="${esc(s.date || todayISO())}"></label><span></span></div>
    <p class="muted small">These print in the title strip and make the file name, for example "RFI 99 - Building B doors 20.12.26.pdf".</p>
    ${isNew ? `<div class="mu-dz" id="mtDz"><b>The main drawing or photo</b><span id="mtFile">Drag it here from a folder, or choose a file. PDF, DWG, DXF, PNG or JPG.</span><button class="btn2" id="mtPick" type="button">Choose a file</button></div>` : ''}
    <div class="act"><button class="btn2" id="mtNo">Cancel</button><button class="btn2 go" id="mtOk">${isNew ? 'Start the markup' : 'Save'}</button></div>`;
}
const readTitle = s => Object.assign(s, { ref: $('mtRef').value.trim(), rev: $('mtRev').value.trim(), title: $('mtTitle').value.trim(), proj: $('mtProj').value.trim(), date: $('mtDate').value || todayISO() });
function newSheet(dropped) {
  const s = { id: uid(), kind: KIND, ref: '', title: '', rev: '', proj: S.project.name || '', date: todayISO(), layers: [], types: projTypes(), objs: [], extras: [], addons: [], scale: {}, dec: 1 };
  modal(titleForm(s, true)); $('mtNo').onclick = closeModal; let file = null; const dz = $('mtDz');
  const setFile = f => { if (!f) return; if (!usable(f)) return toast(`"${f.name}" is not a drawing or picture this can open. Use PDF, DWG, DXF, PNG or JPG.`, 6000); file = f; $('mtFile').innerHTML = '✓ <b>' + esc(f.name) + '</b>'; dz.classList.add('has'); $('mtPick').textContent = 'Choose a different file'; if (!$('mtTitle').value.trim()) $('mtTitle').value = f.name.replace(/\.[a-z0-9]+$/i, ''); };
  $('mtPick').onclick = async () => setFile(await pickFile());
  const box = $('modal'), over = e => { if ($('mtDz') && e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; dz.classList.add('over'); } }, leave = () => dz.classList.remove('over'), drop = e => { if (!$('mtDz')) return; e.preventDefault(); e.stopPropagation(); leave(); setFile(e.dataTransfer.files[0]); };
  box.ondragover = over; box.ondragleave = leave; box.ondrop = drop;
  $('mtOk').onclick = async () => { if (!file) return toast('Add the main drawing or photo first: drag it into the box, or press Choose a file.', 5000); readTitle(s); box.ondragover = box.ondragleave = box.ondrop = null; closeModal(); await openEditor(s); await addLayerFromFile(file); };
  if (dropped) setFile(dropped);
}
async function openSheet(doc) { if (doc) await openEditor(K.unpack(doc)); }

/* ================================================================ files in: PDF pages, images and photos ================================================================ */
function pickFile(accept) { return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; if (accept || isMobile()) i.accept = accept || 'application/pdf,image/*,.dwg,.dxf'; i.onchange = () => res(i.files[0] || null); i.addEventListener('cancel', () => res(null)); i.click(); }); }
const usable = f => D.isCad(f) || /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name) || /^image\//.test(f.type) || /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(f.name);
let pdfjs = null;
async function pdfLib() { if (!pdfjs) { pdfjs = await import('../lib/pdfjs/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = new URL('../lib/pdfjs/pdf.worker.min.mjs', import.meta.url).href; } return pdfjs; }
const MAXPX = () => isMobile() ? 3000 : 4400;
const canvasBlob = (c, type, q) => new Promise(r => c.toBlob(r, type, q));
// A CAD file (DWG or DXF) becomes line work at real size
async function readCad(file) {
  const b = busy('Reading the CAD drawing… the first one takes a little longer');
  try { await new Promise(r => setTimeout(r, 30)); const flat = D.flatten(await D.readFile(file)); return D.build(D.toVec(flat, MAXPX())); }
  catch (e) { console.warn('cad', e); toast('That CAD file could not be read (' + (e.message || e) + '). Ask for a DWG saved as AutoCAD 2018 or earlier, a DXF, or a PDF.', 9000); return null; } finally { b.done(); }
}
// A file becomes one picture: {blob, w, h, mm (millimetres of paper per pixel, when a PDF tells us), name}
async function fileToPicture(file) {
  const name = file.name.replace(/\.[a-z0-9]+$/i, '');
  if (D.isCad(file)) { const vec = await readCad(file); if (!vec) return null; const c = D.raster(vec, D.startStates(vec).map(x => ({ ...x, m: x.m === 2 ? 0 : x.m })), MAXPX()); return { blob: await canvasBlob(c, 'image/png'), w: c.width, h: c.height, mm: vec.mmPerPx * vec.w / c.width, name }; }
  if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)) {
    const b = busy('Opening the PDF…'); let doc; try { doc = await (await pdfLib()).getDocument({ data: await file.arrayBuffer() }).promise; } catch (e) { b.done(); toast('That PDF could not be opened: ' + e.message, 6000); return null; }
    b.done(); const n = doc.numPages > 1 ? await pickPage(doc) : 1; if (!n) return null;
    const b2 = busy('Drawing the page…'); try { const pg = await doc.getPage(n), v1 = pg.getViewport({ scale: 1 }), k = Math.min(6, MAXPX() / Math.max(v1.width, v1.height)), vp = pg.getViewport({ scale: k }), c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: cx, viewport: vp }).promise;
      let blob = await canvasBlob(c, 'image/png'); if (blob.size > 9e6) blob = await canvasBlob(c, 'image/jpeg', .9);
      return { blob, w: c.width, h: c.height, mm: 25.4 / 72 / k, name: name + (doc.numPages > 1 ? ' p' + n : '') }; } catch (e) { toast('That page could not be drawn: ' + e.message, 6000); return null; } finally { b2.done(); }
  }
  try { const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, MAXPX() / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height); cx.drawImage(bmp, 0, 0, c.width, c.height);
    const photo = /jpe?g|heic|webp/i.test(file.type); let blob = await canvasBlob(c, photo ? 'image/jpeg' : 'image/png', .9); if (blob.size > 9e6) blob = await canvasBlob(c, 'image/jpeg', .88);
    return { blob, w: c.width, h: c.height, mm: 0, name, photo: /jpe?g|heic|heif/i.test(file.type) };
  } catch (e) { toast('That file could not be read as a picture. Use a PDF, PNG or JPG.', 6000); return null; }
}
function pickPage(doc) {
  return new Promise(async res => {
    modal(`<h2>Which page?</h2><p class="muted small">This PDF has ${doc.numPages} pages. Choose the one to use.</p><div class="mu-pages" id="muPages"></div><div class="act"><button class="btn2" id="ppNo">Cancel</button></div>`, true);
    let live = true; $('ppNo').onclick = () => { live = false; closeModal(); res(0); };
    for (let n = 1; n <= Math.min(doc.numPages, 60) && live && $('muPages'); n++) { const pg = await doc.getPage(n), v1 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: 220 / Math.max(v1.width, v1.height) }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      if (!live || !$('muPages')) return; const b = document.createElement('button'); b.className = 'mu-pg'; b.appendChild(c); b.insertAdjacentHTML('beforeend', `<span>Page ${n}</span>`); b.onclick = () => { live = false; closeModal(); res(n); }; $('muPages').appendChild(b); }
  });
}
const blobImage = blob => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(blob); });
async function storedImage(url, path) {
  const get = async u => blobImage(new Blob([await X.getBytes(u)]));
  try { return await get(url); } catch (e) { const f = path && S.store.freshUrl ? await S.store.freshUrl(path) : ''; if (!f) throw e; return await get(f); }
}
// uploads carry on in the background; the sheet is saved again when each one lands, so a slow connection never blocks drawing
function upload(path, blob, onUrl) {
  ED.uploads++; setSaved();
  S.store.putFile(path, blob, true).then(url => { onUrl(url); }).catch(e => { console.warn('markup upload', e); toast('A drawing file has not uploaded yet (' + (e.message || e) + '). Keep this page open and it will try again when you next save.', 7000); if (ED) (ED.failed = ED.failed || []).push({ path, blob, onUrl }); }).finally(() => { if (!ED) return; ED.uploads--; saveSoon(200); setSaved(); });
}
async function storedVec(l) { const get = async u => D.build(D.decode(await X.getBytes(u))); try { return await get(l.url || ''); } catch (e) { const f = l.path && S.store.freshUrl ? await S.store.freshUrl(l.path) : ''; if (!f) throw e; return await get(f); } }
function addScaleBar() { const s = ED.sheet, base = s.layers[0] || {}; if (!s.objs.some(o => o.t === 'bar')) { const u = G.unit(s); s.objs.push({ id: 'o' + uid(), t: 'bar', x: 24 * u, y: (base.h || 700) - 30 * u }); } }
async function addCadLayer(file) {
  const vec = await readCad(file); if (!vec || !ED) return; const sh = ED.sheet, first = !sh.layers.length; mark();
  const l = K.layerDefaults({ id: 'L' + uid(), name: file.name.replace(/\.[a-z0-9]+$/i, ''), kind: 'dwg', w: vec.w, h: vec.h, geo: { q: vec.q, x0: vec.x0, y1: vec.y1, mm: vec.mmPerPx }, dl: D.startStates(vec) });
  ED.imgs[l.id] = vec; sh.layers.push(l); let placed = '';
  if (first) { sh.scale = { mPerPx: vec.mmPerPx / 1000, note: 'true size, from the CAD file' }; addScaleBar(); fit(); }
  else { const b = sh.layers[0], m = (sh.scale || {}).mPerPx, same = b.kind === 'dwg' && b.geo && Math.abs(b.geo.mm * b.geo.q - l.geo.mm * l.geo.q) < 1e-9, sp = same ? D.sharedPlace(b.geo, l.geo) : null;
    const over = sp && sp.tx < b.w && sp.ty < b.h && sp.tx + l.w * sp.s > 0 && sp.ty + l.h * sp.s > 0;   // drawings from one model share coordinates: it drops straight into place
    if (over) { Object.assign(l, sp); placed = 'same'; }
    else { const k = m ? (vec.mmPerPx / 1000) / m : Math.min(b.w / l.w, b.h / l.h); l.s = k; l.tx = (b.w - l.w * k) / 2; l.ty = (b.h - l.h * k) / 2; placed = m ? 'scaled' : ''; } }
  const path = `projects/${S.project.id}/plans/markup/${sh.id}/${l.id}.bin`; l.path = path; upload(path, new Blob([D.encode(vec)], { type: 'application/octet-stream' }), url => { l.url = url; });
  if (first && !sh.thumb) makeThumb(); changed(); setSide('layers');
  if (first) toast('CAD drawing loaded at true size, so the scale is already set. Switch drawing layers on and off under Layers.', 7000);
  else if (placed === 'same') toast('Placed by its own coordinates: it shares them with the base drawing, so no lining up is needed. Check it sits right.', 7000);
  else { startLineup(l.id); if (placed === 'scaled') toast('Sized to the sheet\'s scale. Now move and turn it into place.', 6000); }
}
async function addLayerFromFile(file) {
  if (!usable(file)) return toast(`"${file.name}" is not a drawing or picture this can open. Use PDF, DWG, DXF, PNG or JPG.`, 6000);
  if (D.isCad(file)) return addCadLayer(file);
  const pic = await fileToPicture(file); if (!pic || !ED) return; const sh = ED.sheet, first = !sh.layers.length; mark();
  const l = K.layerDefaults({ id: 'L' + uid(), name: pic.name, w: pic.w, h: pic.h, mm: pic.mm || 0 });
  if (!first) { const b = sh.layers[0], m0 = (sh.scale || {}).mPerPx, k = pic.mm && m0 && D.isCad(file) ? (pic.mm / 1000) / m0 : Math.min(b.w / l.w, b.h / l.h); l.s = k; l.tx = (b.w - l.w * k) / 2; l.ty = (b.h - l.h * k) / 2; l.op = .6; }   // a new overlay starts fitted over the base sheet, part see-through
  ED.imgs[l.id] = await blobImage(pic.blob); sh.layers.push(l);
  const ext = /png/.test(pic.blob.type) ? 'png' : 'jpg', path = `projects/${S.project.id}/plans/markup/${sh.id}/${l.id}.${ext}`; l.path = path;
  upload(path, pic.blob, url => { l.url = url; });
  if (first && pic.photo && !sh.size) sh.size = 1.8;   // a photo is looked at small, so its notes and arrows start bolder (Quantities and cost > Size)
  if (first) { fit(); if (!sh.thumb) makeThumb(); } changed(); setSide('layers');
  if (!first) startLineup(l.id);
}
function makeThumb() { try { const b = ED.sheet.layers[0], im = ED.imgs[b.id]; if (im.vec) { ED.sheet.thumb = D.raster(im, b.dl, 150).toDataURL('image/jpeg', .7); return; } const c = document.createElement('canvas'), k = 150 / Math.max(b.w, b.h); c.width = Math.round(b.w * k); c.height = Math.round(b.h * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); ED.sheet.thumb = c.toDataURL('image/jpeg', .6); } catch (e) {} }

/* ================================================================ the editor ================================================================ */
const TOOLS = [['select', '↖', 'Select', 'Select and move'], ['scale', '📐', 'Scale', 'Set the scale'], ['measure', '📏', 'Measure', 'Measure a run or an area'], ['symbol', '⛝', 'Symbol', 'Place a symbol'], ['camera', '📹', 'CCTV', 'Place a CCTV camera'], ['callout', '🔍', 'Callout', 'Callout with an enlarged detail'], null,
  ['text', 'T', 'Text', 'Text'], ['arrow', '↗', 'Arrow', 'Arrow'], ['rect', '▭', 'Box', 'Rectangle'], ['ell', '◯', 'Circle', 'Circle or ellipse'], ['cloud', '☁', 'Cloud', 'Revision cloud'], ['pen', '✎', 'Pen', 'Freehand pen'], ['hl', '▮', 'Highlight', 'Highlight']];
const COLS = ['#d92d20', '#f79009', '#12b76a', '#1570ef', '#7a5af8', '#18232f', '#667085', '#fdb022'];
const HINT = { select: 'Click an item to select it. Drag to move it, or drag empty space to move around. Scroll to zoom.', scale: 'Click two points a known distance apart, for example two grid lines.', measure: 'Click along the run. Double-click (or press Enter) to finish. Points snap to the ends of other runs (green square); hold Alt to stop that. Shift gives straight and 45° lines.', symbol: 'Click to place: the cross marks the exact point and the glass shows the plan under it. It snaps onto a fence run (green); hold Alt to place freely. Measurements hide while you place.', camera: 'Click to place a camera, then drag to aim it.', callout: 'Drag a box around the spot on the plan. You then choose the drawing or photo to enlarge.', text: 'Click where the text should start.', arrow: 'Drag from the tail to the point.', rect: 'Drag a box.', ell: 'Drag a circle or ellipse.', cloud: 'Drag a box: it is drawn as a revision cloud.', pen: 'Draw freehand.', hl: 'Drag over the part to highlight.' };

async function openEditor(sheet) {
  if (ED) closeEditor(true);
  const el = document.createElement('div'); el.id = 'muEd';
  el.innerHTML = `<div class="mu-top"><button class="mu-b" id="muBack">‹<span class="mu-wide"> Markups</span></button><button class="mu-title" id="muTitle" title="Edit the title strip"></button><button class="mu-chip" id="muScale"></button><span class="sp"></span>
      <span class="mu-saved" id="muSaved"></span><button class="mu-b" id="muUndo" title="Undo (Ctrl+Z)">↶</button><button class="mu-b" id="muRedo" title="Redo (Ctrl+Y)">↷</button><button class="mu-b" id="muFit" title="Fit the sheet to the screen">⤢<span class="mu-wide"> Fit</span></button><button class="mu-b mu-only-m" id="muSideT">☰</button><button class="mu-b go" id="muExp">Export</button></div>
    <div class="mu-body"><div class="mu-tools" id="muTools">${TOOLS.map(t => t ? `<button data-tool="${t[0]}" title="${t[3]}"><i>${t[1]}</i><span>${t[2]}</span></button>` : '<hr>').join('')}</div>
      <div class="mu-stage" id="muStage"><div class="mu-opts" id="muOpts"></div><canvas id="muCv"></canvas><div class="mu-hint" id="muHint"></div></div>
      <div class="mu-side" id="muSide"><div class="mu-tabs"><button data-side="layers">Layers</button><button data-side="qty">Quantities and cost</button><button data-side="sel">Selected</button></div><div class="mu-pane" id="muPane"></div></div></div>`;
  document.body.appendChild(el);
  ED = { el, sheet, imgs: {}, view: { k: 1, x: 0, y: 0 }, tool: 'select', sel: null, draft: null, undo: [], redo: [], side: 'layers', cur: { len: '', count: '', col: COLS[0], w: 2.5, shape: 'rect', fov: 90, range: 15 }, uploads: 0, mode: null, ptrs: new Map(), space: false, dpr: Math.min(2, window.devicePixelRatio || 1) };
  ED.cv = $('muCv'); ED.ctx = ED.cv.getContext('2d');
  Nav.open('markup', () => closeEditor(true));
  $('muBack').onclick = () => closeEditor(); $('muTitle').onclick = editTitle; $('muScale').onclick = () => scaleDialog(); $('muUndo').onclick = undo; $('muRedo').onclick = redo; $('muFit').onclick = () => { fit(); draw(); }; $('muExp').onclick = exportDialog;
  $('muSideT').onclick = () => $('muSide').classList.toggle('open');
  el.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
  el.querySelectorAll('[data-side]').forEach(b => b.onclick = () => setSide(b.dataset.side));
  // drop drawings or photos anywhere on the editor to add them as layers
  let dragN = 0; const hasFiles = e => e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  el.addEventListener('dragenter', e => { if (!hasFiles(e)) return; e.preventDefault(); dragN++; el.classList.add('mu-drop'); });
  el.addEventListener('dragover', e => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  el.addEventListener('dragleave', e => { if (!hasFiles(e)) return; if (--dragN <= 0) { dragN = 0; el.classList.remove('mu-drop'); } });
  el.addEventListener('drop', async e => { if (!hasFiles(e)) return; e.preventDefault(); dragN = 0; el.classList.remove('mu-drop'); const F = [...e.dataTransfer.files]; if ($('modal').classList.contains('show')) return toast('Close the open box first, then drop the file.'); for (const f of F) { if (!ED) break; if (!usable(f)) { toast(`"${f.name}" is not a drawing or picture this can open. Use PDF, DWG, DXF, PNG or JPG.`, 6000); continue; } await addLayerFromFile(f); } });
  wireCanvas(); ED.ro = new ResizeObserver(() => { size(); draw(); }); ED.ro.observe($('muStage'));
  ED.key = e => onKey(e); ED.keyup = e => { if (e.code === 'Space') { ED.space = false; cursor(); } }; addEventListener('keydown', ED.key); addEventListener('keyup', ED.keyup);
  ED.vis = () => { if (document.visibilityState === 'hidden' && ED && ED.dirty) { clearTimeout(ED.saveT); saveNow(); } }; document.addEventListener('visibilitychange', ED.vis);
  head(); setTool('select'); setSide('layers'); size(); setSaved();
  if (sheet.layers.length) { const b = busy('Opening the drawing…'); try { await Promise.all(sheet.layers.map(async l => { try { ED.imgs[l.id] = l.kind === 'dwg' ? await storedVec(l) : await storedImage(l.url || '', l.path); } catch (e) { console.warn('layer', l.name, e); toast(`"${l.name}" could not be loaded. Check the connection and reopen.`, 6000); } })); await Promise.all(sheet.objs.filter(o => o.t === 'callout' && o.inset && (o.inset.url || o.inset.path)).map(async o => { try { ED.imgs[o.id] = await storedImage(o.inset.url || '', o.inset.path); } catch (e) {} })); } finally { b.done(); } fit(); }
  draw();
}
function closeEditor(fromBack) {
  if (!ED) return; clearTimeout(ED.saveT); if (ED.dirty) saveNow();
  removeEventListener('keydown', ED.key); removeEventListener('keyup', ED.keyup); document.removeEventListener('visibilitychange', ED.vis); ED.ro.disconnect(); ED.el.remove(); Object.values(ED.imgs).forEach(im => { try { if (im.src) URL.revokeObjectURL(im.src); } catch (e) {} });
  ED = null; if (!fromBack) Nav.closed('markup'); view();
}
function head() { const s = ED.sheet; $('muTitle').textContent = ([s.ref, s.title].filter(Boolean).join(' - ') || 'Untitled markup') + (s.rev ? ' · Rev ' + s.rev : '') + ' ✎'; const m = (s.scale || {}).mPerPx; $('muScale').textContent = m ? 'Scale set' + (s.scale.note ? ': ' + s.scale.note : '') : 'Scale: not set'; $('muScale').classList.toggle('warn', !m); $('muUndo').disabled = !ED.undo.length; $('muRedo').disabled = !ED.redo.length; }
function editTitle() { const s = ED.sheet; modal(titleForm(s)); $('mtNo').onclick = closeModal; $('mtOk').onclick = () => { mark(); readTitle(s); closeModal(); changed(); }; }

/* ---------- saving, undo ---------- */
const shot = () => JSON.stringify(K.pack(ED.sheet));
function mark() { ED.undo.push(shot()); if (ED.undo.length > 80) ED.undo.shift(); ED.redo = []; }
function restore(j) { const keep = Object.fromEntries(ED.sheet.layers.map(l => [l.id, l])); ED.sheet = K.unpack(JSON.parse(j)); ED.sheet.layers.forEach(l => { if (keep[l.id] && !l.url) l.url = keep[l.id].url; }); ED.sel = null; ED.mode = null; ED.draft = null; changed(true); }
function undo() { if (!ED.undo.length) return; ED.redo.push(shot()); restore(ED.undo.pop()); }
function redo() { if (!ED.redo.length) return; ED.undo.push(shot()); restore(ED.redo.pop()); }
function changed(noSide) { ED.dirty = true; saveSoon(); head(); draw(); if (!noSide) side(); setSaved(); }
function saveSoon(ms) { if (!ED) return; clearTimeout(ED.saveT); ED.saveT = setTimeout(saveNow, ms == null ? 3500 : ms); }   // each save also writes the project's change log, so edits are gathered up first
async function saveNow() {
  if (!ED) return; const e = ED; if (e.failed && e.failed.length) { const F = e.failed.splice(0); F.forEach(f => upload(f.path, f.blob, f.onUrl)); }
  const doc = { ...K.pack(e.sheet), kind: KIND, updated: new Date().toISOString(), by: (S.user || {}).name || '' }; e.dirty = false;
  try { await S.store.saveItem(S.project.id, COLL, doc); if (ED === e) setSaved(); } catch (err) { e.dirty = true; console.warn('markup save', err); toast('Could not save: ' + (err.message || err), 6000); }
}
function setSaved() { if (!ED || !$('muSaved')) return; $('muSaved').textContent = ED.uploads ? 'Uploading the drawing…' : ED.dirty ? 'Saving…' : 'Saved'; }

/* ---------- view: zoom, pan, drawing the screen ---------- */
function size() { const st = $('muStage'), r = st.getBoundingClientRect(); ED.cv.width = Math.max(50, Math.round(r.width * ED.dpr)); ED.cv.height = Math.max(50, Math.round(r.height * ED.dpr)); ED.cv.style.width = r.width + 'px'; ED.cv.style.height = r.height + 'px'; }
function fit() { const u = G.unit(ED.sheet), b = G.extent(ED.sheet, u, ED.ctx), W = ED.cv.width / ED.dpr, H = ED.cv.height / ED.dpr, pad = 28, k = Math.min((W - 2 * pad) / (b[2] - b[0] || 1), (H - 2 * pad - 30) / (b[3] - b[1] || 1)); ED.view = { k, x: (W - (b[2] - b[0]) * k) / 2 - b[0] * k, y: 30 + (H - 30 - (b[3] - b[1]) * k) / 2 - b[1] * k }; }
const toS = (cx, cy) => [(cx - ED.view.x) / ED.view.k, (cy - ED.view.y) / ED.view.k];           // screen to sheet
const evS = e => { const r = ED.cv.getBoundingClientRect(); return toS(e.clientX - r.left, e.clientY - r.top); };
function zoomAt(cx, cy, f) { const v = ED.view, k = Math.max(.02, Math.min(40, v.k * f)), p = toS(cx, cy); v.x = cx - p[0] * k; v.y = cy - p[1] * k; v.k = k; draw(); }
let raf = 0; function draw() { if (!ED || raf) return; raf = requestAnimationFrame(() => { raf = 0; if (ED) paint(); }); }
function paint() {
  const { ctx, cv, sheet, view: v, dpr } = ED, u = G.unit(sheet), px = 1 / v.k; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#e9edf1'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.setTransform(dpr * v.k, 0, 0, dpr * v.k, dpr * v.x, dpr * v.y); ctx.imageSmoothingQuality = 'high';
  const M = ED.mode; G.drawLayers(ctx, sheet, ED.imgs, { whole: M && M.layer ? M.layer : null, hair: 1.05 * px, minText: 5 * px });
  G.drawObjs(ctx, sheet, ED.imgs, u, ED.aim ? { quiet: true, ghost: ED.aim.id } : {});
  const d = ED.draft; if (d && d.obj) G.drawObj(ctx, d.obj, sheet, ED.imgs, u, {});
  if (d && d.pts && d.pts.length) {   // a run being drawn, or a crop outline, with the rubber band to the cursor
    const raw = d.hover ? [...d.pts, d.hover] : d.pts, pts = d.curve ? K.smooth(raw, false) : raw, col = d.col || '#d92d20'; ctx.strokeStyle = col; ctx.lineWidth = 2 * px; ctx.setLineDash(d.crop ? [6 * px, 4 * px] : []); ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); if (d.close && pts.length > 2) ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
    d.pts.forEach(p => { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p[0], p[1], 4 * px, 0, 7); ctx.fill(); ctx.stroke(); });
    if (d.snapped && d.hover) { ctx.strokeStyle = '#12b76a'; ctx.lineWidth = 2 * px; ctx.strokeRect(d.hover[0] - 6 * px, d.hover[1] - 6 * px, 12 * px, 12 * px); ctx.strokeStyle = col; }
    const m = (sheet.scale || {}).mPerPx; if (m && !d.crop && pts.length > 1) { const dp = sheet.dec == null ? 1 : sheet.dec, last = K.dist(raw[raw.length - 2], raw[raw.length - 1]) * m, tot = d.area ? K.polyArea(pts) * m * m : K.polyLen(pts) * m, h = pts[pts.length - 1]; ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); const sx = h[0] * v.k + v.x, sy = h[1] * v.k + v.y; G.tag(ctx, d.area ? `${K.fmtQty(tot, dp, 'm²')}` : `${K.fmtQty(last, dp, 'm')}${d.pts.length > 1 ? ' · total ' + K.fmtQty(tot, dp, 'm') : ''}`, sx + 14, sy - 22, 1, col, { size: 12 }); ctx.restore(); }
    if (d.scale && pts.length > 1) { ctx.fillStyle = col; G.arrowHead(ctx, pts[1], pts[0], 10 * px); G.arrowHead(ctx, pts[0], pts[1], 10 * px); }
  }
  if (ED.pre && ED.tool === 'measure' && !d) { ctx.strokeStyle = '#12b76a'; ctx.lineWidth = 2 * px; ctx.strokeRect(ED.pre[0] - 7 * px, ED.pre[1] - 7 * px, 14 * px, 14 * px); }
  // the selected item: outline and grab points
  const o = selObj(); if (o && !M) { const b = G.bounds(o, sheet, u, ctx), pad = 5 * px; ctx.strokeStyle = '#1570ef'; ctx.lineWidth = 1 * px; ctx.setLineDash([4 * px, 3 * px]); ctx.strokeRect(b[0] - pad, b[1] - pad, b[2] - b[0] + 2 * pad, b[3] - b[1] + 2 * pad); ctx.setLineDash([]);
    G.handles(o, sheet, u).forEach(h => { ctx.fillStyle = h.round ? '#fdb022' : '#fff'; ctx.strokeStyle = '#1570ef'; ctx.lineWidth = 1.5 * px; ctx.beginPath(); if (h.mid) { ctx.globalAlpha = .85; ctx.arc(h.p[0], h.p[1], 3.6 * px, 0, 7); ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1; return; } if (h.round) ctx.arc(h.p[0], h.p[1], 6 * px, 0, 7); else ctx.rect(h.p[0] - 5 * px, h.p[1] - 5 * px, 10 * px, 10 * px); ctx.fill(); ctx.stroke(); }); }
  // lining up a layer: its frame, crop outlines and the fixed point
  { const pm = M && M.photo ? ED.sheet.objs.find(x => x.id === M.photo) : o && o.t === 'callout' && o.match && ED.side === 'sel' ? o : null, im = pm && ED.imgs[pm.id];   // the four matched points, on the plan and on the photo
    if (pm && pm.inset && im) { const map = G.insetMap(pm.inset, im), pl = M && M.photo && M.kind === 'match' ? M.pl : (pm.match || {}).pl || [], ph = M && M.photo && M.kind === 'match' ? M.ph : (pm.match || {}).ph || [];
      for (let i = 0; i + 1 < pl.length; i += 2) pin(ctx, [pl[i], pl[i + 1]], px, '#1570ef', String(i / 2 + 1)); for (let i = 0; i + 1 < ph.length; i += 2) pin(ctx, map.toSheet([ph[i], ph[i + 1]]), px, '#12b76a', String(i / 2 + 1));
      if (M && M.kind === 'height' && M.foot) pin(ctx, map.toSheet(M.foot), px, '#f79009', '↧');
      ctx.save(); ctx.strokeStyle = '#12b76a'; ctx.fillStyle = 'rgba(18,183,106,.07)'; ctx.lineWidth = 2 * px; ctx.setLineDash([8 * px, 5 * px]); G.photoAreas(pm).forEach(P => { ctx.beginPath(); P.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.closePath(); ctx.fill(); ctx.stroke(); }); ctx.restore(); } }
  if (M && M.layer) { const l = layerBy(M.layer); if (l) { const C = K.layerCorners(l); ctx.strokeStyle = '#1570ef'; ctx.lineWidth = 1.5 * px; ctx.setLineDash([7 * px, 5 * px]); ctx.beginPath(); C.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.stroke();
      ctx.strokeStyle = '#d92d20'; (l.clips || []).forEach(c => { ctx.beginPath(); c.map(p => K.toSheet(l, p)).forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.stroke(); }); ctx.setLineDash([]);
      if (M.pivot) pin(ctx, M.pivot, px, '#d92d20', '📌'); (M.pair || []).forEach((p, i) => pin(ctx, i % 2 ? p : K.toSheet(l, p), px, i % 2 ? '#12b76a' : '#1570ef', String(Math.floor(i / 2) + 1))); } }
  drawAim();
}
// While a symbol or camera is being placed or moved: a cross on the exact point, and a magnifying glass beside it showing the plan
// under that point three times larger. Drawn last, straight onto the screen pixels.
function drawAim() {
  const A = ED.aim; if (!A) return; const ctx = ED.ctx, cv = ED.cv, v = ED.view, dpr = ED.dpr || 1, X = (A.p[0] * v.k + v.x) * dpr, Y = (A.p[1] * v.k + v.y) * dpr, R = 78 * dpr, Z = 3, half = R / Z;
  const lx = X + R + 46 * dpr < cv.width ? X + R + 46 * dpr : X - R - 46 * dpr, ly = Math.max(R + 6 * dpr, Math.min(cv.height - R - 6 * dpr, Y - R * .7)), col = A.snapped ? '#12b76a' : '#d92d20';
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.beginPath(); ctx.arc(lx, ly, R, 0, 7); ctx.clip(); ctx.fillStyle = '#fff'; ctx.fillRect(lx - R, ly - R, 2 * R, 2 * R); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(cv, X - half, Y - half, 2 * half, 2 * half, lx - R, ly - R, 2 * R, 2 * R);
  ctx.strokeStyle = col; ctx.lineWidth = 1.2 * dpr; ctx.beginPath(); ctx.moveTo(lx - R, ly); ctx.lineTo(lx - 6 * dpr, ly); ctx.moveTo(lx + 6 * dpr, ly); ctx.lineTo(lx + R, ly); ctx.moveTo(lx, ly - R); ctx.lineTo(lx, ly - 6 * dpr); ctx.moveTo(lx, ly + 6 * dpr); ctx.lineTo(lx, ly + R); ctx.stroke(); ctx.restore();
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3 * dpr; ctx.beginPath(); ctx.arc(lx, ly, R, 0, 7); ctx.stroke(); ctx.strokeStyle = '#18232f'; ctx.lineWidth = 1 * dpr; ctx.beginPath(); ctx.arc(lx, ly, R + 2 * dpr, 0, 7); ctx.stroke();
  ctx.strokeStyle = col; ctx.lineWidth = 1.4 * dpr; ctx.beginPath(); [[-22, 0, -5, 0], [5, 0, 22, 0], [0, -22, 0, -5], [0, 5, 0, 22]].forEach(s => { ctx.moveTo(X + s[0] * dpr, Y + s[1] * dpr); ctx.lineTo(X + s[2] * dpr, Y + s[3] * dpr); }); ctx.stroke(); if (A.snapped) { ctx.beginPath(); ctx.arc(X, Y, 8 * dpr, 0, 7); ctx.stroke(); } ctx.restore();
}
function pin(ctx, p, px, col, t) { ctx.fillStyle = col; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 * px; ctx.beginPath(); ctx.arc(p[0], p[1], 9 * px, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.font = `bold ${11 * px}px Calibri, Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; if (!/📌/.test(t)) ctx.fillText(t, p[0], p[1] + px * .5); else { ctx.beginPath(); ctx.arc(p[0], p[1], 3 * px, 0, 7); ctx.fill(); } }
const layerBy = id => ED.sheet.layers.find(l => l.id === id);
const selObj = () => ED.sel ? ED.sheet.objs.find(o => o.id === ED.sel) : null;
function hint(t) { const h = $('muHint'); if (!h) return; h.textContent = t || ''; h.style.display = t ? 'block' : 'none'; }
function cursor() { ED.cv.style.cursor = ED.space ? 'grab' : ED.mode ? (ED.mode.sub || ED.mode.photo ? 'crosshair' : 'move') : ED.tool === 'select' ? 'default' : 'crosshair'; }

/* ---------- tools ---------- */
function setTool(t) { if (ED) ED.aim = null;
  if (ED.mode) endMode(); finishDraft(true); ED.tool = t; ED.trace = false; ED.pre = null; ED.el.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  if (t === 'measure' && !(ED.sheet.scale || {}).mPerPx) toast('Set the scale first so lengths read in metres. You can still draw now and set it after.', 5000);
  hint(HINT[t]); cursor(); optsBar(); draw();
}
const typesOf = k => ED.sheet.types.filter(t => k === 'count' ? t.kind === 'count' && t.sym !== 'cctv' : t.kind !== 'count');
function curType(k) { const L = typesOf(k); let t = L.find(x => x.id === ED.cur[k === 'count' ? 'count' : 'len']); if (!t) { t = L[0]; if (t) ED.cur[k === 'count' ? 'count' : 'len'] = t.id; } return t; }
const camType = () => { let t = ED.sheet.types.find(x => x.sym === 'cctv'); if (!t) { t = K.starterTypes().find(x => x.sym === 'cctv'); ED.sheet.types.push(t); } return t; };
function optsBar() {
  const el = $('muOpts'), t = ED.tool, c = ED.cur; let h = '';
  const sw = () => `<span class="mu-sw">${COLS.map(x => `<button data-col="${x}" class="${x === c.col ? 'on' : ''}" style="background:${x}"></button>`).join('')}</span><label>Weight <select id="moW">${[1.5, 2.5, 4, 6].map(w => `<option value="${w}" ${w == c.w ? 'selected' : ''}>${{ 1.5: 'Fine', 2.5: 'Medium', 4: 'Heavy', 6: 'Extra heavy' }[w]}</option>`).join('')}</select></label>`;
  if (t === 'measure') { const T = curType('len'); h = `<label>Line type <select id="moType">${typesOf('len').map(x => `<option value="${x.id}" ${T && x.id === T.id ? 'selected' : ''}>${esc(x.name)} (${x.kind === 'area' ? 'area' : 'length'})</option>`).join('')}</select></label><button class="btn2 sm" id="moNewT">+ New line type</button>${cadLayers().length && !(ED.draft && ED.draft.pts) ? `<button class="btn2 sm${ED.trace ? ' go' : ''}" id="moTrace" title="Click a line on the CAD drawing and it is measured end to end">${ED.trace ? 'Click a line on the drawing…' : '⌇ Trace a drawn line'}</button>` : ''}<label class="chk" title="The run bends smoothly through the points you click, for kerbs, sweeps and curved fences"><input type="checkbox" id="moCurve" ${c.curve ? 'checked' : ''}> Curved</label>${ED.draft && ED.draft.pts ? '<button class="btn2 sm go" id="moDone">Finish this run</button>' : ''}`; }
  else if (t === 'symbol') { const T = curType('count'); h = `<label>Symbol <select id="moSym">${typesOf('count').map(x => `<option value="${x.id}" ${T && x.id === T.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}<option value="north" ${c.count === 'north' ? 'selected' : ''}>North arrow</option></select></label><button class="btn2 sm" id="moNewS">+ New symbol type</button>`; }
  else if (t === 'camera') h = `<label>Angle of view <input type="number" id="moFov" min="10" max="360" step="5" value="${c.fov}" style="width:64px">°</label><label>Range <input type="number" id="moRange" min="1" step="1" value="${c.range}" style="width:64px"> m</label><span class="muted small">New cameras start with these. Select a camera to change it.</span>`;
  else if (t === 'callout') h = `<label>Mark the spot with a <select id="moShape"><option value="rect" ${c.shape === 'rect' ? 'selected' : ''}>box</option><option value="circ" ${c.shape === 'circ' ? 'selected' : ''}>circle</option></select></label>${sw()}`;
  else if (['text', 'arrow', 'rect', 'ell', 'cloud', 'pen', 'hl'].includes(t)) h = sw();
  el.innerHTML = h; el.style.display = h ? 'flex' : 'none';
  el.querySelectorAll('[data-col]').forEach(b => b.onclick = () => { c.col = b.dataset.col; optsBar(); });
  const on = (id, ev, fn) => { if ($(id)) $(id)[ev] = fn; };
  on('moW', 'onchange', () => c.w = +$('moW').value); on('moType', 'onchange', () => { c.len = $('moType').value; if (ED.draft && ED.draft.pts) { const T = curType('len'); ED.draft.col = T.col; ED.draft.area = T.kind === 'area'; ED.draft.close = ED.draft.area; draw(); } });
  on('moSym', 'onchange', () => c.count = $('moSym').value); on('moFov', 'onchange', () => c.fov = Math.max(10, Math.min(360, +$('moFov').value || 90))); on('moRange', 'onchange', () => c.range = Math.max(1, +$('moRange').value || 15)); on('moShape', 'onchange', () => c.shape = $('moShape').value);
  on('moCurve', 'onchange', () => { c.curve = $('moCurve').checked; if (ED.draft && ED.draft.pts) ED.draft.curve = c.curve; hint(c.curve ? 'Curved run: click a few points along the bend and the line flows through them. Double-click to finish.' : HINT.measure); draw(); }); on('moNewT', 'onclick', () => editType(null, 'len')); on('moNewS', 'onclick', () => editType(null, 'count')); on('moDone', 'onclick', () => finishDraft()); on('moTrace', 'onclick', () => { ED.trace = !ED.trace; optsBar(); hint(ED.trace ? 'Click a line on the CAD drawing. It is followed to its ends and measured.' : HINT.measure); });
}
// snap to the corners of runs already drawn, so adjoining fence runs meet exactly
// Snapping for measured runs. In order: the ends and corners of runs already drawn (a generous catch, so runs meet exactly),
// then the nearest point along another run, then the real corners of a CAD drawing. `self` is a run to leave out (while one of its own corners is dragged).
function snap(p, self) {
  const k = ED.view.k, u = G.unit(ED.sheet), runs = ED.sheet.objs.filter(o => o.t === 'line' && o !== self); let best = null, bd = Infinity;
  runs.forEach(o => { const T = G.typeOf(ED.sheet, o), tol = Math.max(16 / k, ((T || {}).w || 3) * u / 2 + 8 / k), n = o.pts.length; o.pts.forEach((q, i) => { const end = !o.closed && (i === 0 || i === n - 1), d = K.dist(p, q); if (d < tol && d * (end ? .6 : 1) < bd) { bd = d * (end ? .6 : 1); best = q; } }); });   // an end wins over a corner at a similar distance
  if (!best) { bd = 10 / k; runs.forEach(o => { const pts = K.pathOf(o); for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy; if (!l2) continue; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)), q = [a[0] + t * dx, a[1] + t * dy], d = K.dist(p, q); if (d < bd) { bd = d; best = q; } } }); }
  if (!best) { bd = 10 / k; cadLayers().forEach(l => { const q = D.snapPoint(ED.imgs[l.id], l.dl, K.toLayer(l, p), bd / (l.s || 1)); if (!q) return; const w = K.toSheet(l, q), d = K.dist(p, w); if (d < bd) { bd = d; best = w; } }); }
  ED.snapped = !!best; return best ? [best[0], best[1]] : p; }
const cadLayers = () => ED.sheet.layers.filter(l => l.kind === 'dwg' && l.vis !== false && ED.imgs[l.id] && ED.imgs[l.id].vec);
// Measure > Trace a drawn line: one click on a line in a CAD drawing follows it to its ends and adds it as a run
function traceRun(p) {
  const T = curType('len'); if (!T) return toast('Add a line type first'); const tol = 8 / ED.view.k;
  for (const l of [...cadLayers()].reverse()) { const r = D.traceAt(ED.imgs[l.id], l.dl, K.toLayer(l, p), tol / (l.s || 1)); if (!r || r.pts.length < 2) continue; const pts = r.pts.map(q => K.toSheet(l, q)), closed = pts.length > 3 && K.dist(pts[0], pts[pts.length - 1]) < 1e-3; if (closed) pts.pop();
    ED.trace = false; mark(); ED.sheet.objs.push({ id: 'o' + uid(), t: 'line', type: T.id, pts, closed: closed && T.kind !== 'area' }); changed(); optsBar(); hint(HINT.measure); toast(`Traced from the drawing layer "${r.layer}". Drag a corner to adjust it, or undo.`, 5000); return; }
  toast('No drawn line there. Click directly on a line of the CAD drawing.');
}
function finishDraft(cancel) {
  const d = ED.draft; if (!d) return; ED.draft = null;
  if (!cancel && d.pts && !d.crop && !d.scale) { const T = curType('len'), min = T && T.kind === 'area' ? 3 : 2; if (T && d.pts.length >= min) { mark(); const o = { id: 'o' + uid(), t: 'line', type: T.id, pts: d.pts }; if (d.curve && d.pts.length > 2) o.curve = true; ED.sheet.objs.push(o); changed(); } }
  if (!cancel && d.parea) { const o = ED.sheet.objs.find(x => x.id === d.parea); if (o && o.match && d.pts.length > 2) { mark(); o.match.areas = [...(o.match.areas || []), { p: d.pts.flatMap(q => [K.round(q[0], 1), K.round(q[1], 1)]) }]; ED.mode = null; ED.sel = o.id; ED.side = 'sel'; hint(HINT[ED.tool]); cursor(); changed(); toast('Only the runs inside that outline now show in the photo.', 5000); return; } }
  if (!cancel && d.pdraw) { const o = ED.sheet.objs.find(x => x.id === d.pdraw), im = o && ED.imgs[o.id], P = o && im && G.photoMatch(o, ED.sheet, im), T = curType('len');
    if (P && T && T.kind !== 'area') { const map = G.insetMap(o.inset, im), pts = d.pts.map(p => K.photoToPlan(P.H, P.hz, map.toPhoto(p), P.ground)).filter(Boolean).map(p => [K.round(p[0], 1), K.round(p[1], 1)]);
      if (pts.length > 1) { mark(); const r = { id: 'o' + uid(), t: 'line', type: T.id, pts }; if (d.curve && pts.length > 2) r.curve = true; ED.sheet.objs.push(r); const m = (ED.sheet.scale || {}).mPerPx; changed(); toast(`Added to the plan${m ? ': ' + K.fmtQty(K.polyLen(K.pathOf(r)) * m, 1, 'm') : ''}. Check where it landed, and drag its points on the plan to adjust.${(o.match.areas || []).length ? ' It shows in the photo only where it is inside your outline.' : ''}`, 7000); return; } } side(); }
  if (!cancel && d.crop && !d.parea && !d.pdraw) { const l = layerBy(d.crop); if (l && d.pts.length > 2) { mark(); l.clips = [...(l.clips || []), d.pts.map(p => K.toLayer(l, p))]; if (ED.mode) ED.mode.sub = null; changed(); lineupPanel(); hint('Outline added. Trace another to keep a second part, or press Done lining up.'); } }
  optsBar(); cursor(); draw();
}
function addObj(o, keepTool) { mark(); ED.sheet.objs.push(o); if (!keepTool) { ED.tool = 'select'; ED.el.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === 'select')); hint(HINT.select); optsBar(); cursor(); ED.sel = o.id; ED.side = 'sel'; } changed(); }
function removeSel() { const o = selObj(); if (!o) return; mark(); ED.sheet.objs = ED.sheet.objs.filter(x => x.id !== o.id); ED.sel = null; changed(); }

/* ---------- pointer and keyboard ---------- */
function wireCanvas() {
  const cv = ED.cv;
  cv.addEventListener('wheel', e => { e.preventDefault(); const r = cv.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0016))); }, { passive: false });
  cv.addEventListener('contextmenu', e => { e.preventDefault(); if (ED.draft && ED.draft.pts) finishDraft(); });
  cv.addEventListener('dblclick', e => { if (ED.draft && ED.draft.pts) { if (ED.draft.pts.length > 1 && K.dist(ED.draft.pts[ED.draft.pts.length - 1], ED.draft.pts[ED.draft.pts.length - 2]) < 4 / ED.view.k) ED.draft.pts.pop(); finishDraft(); return; } const o = selObj(); if (o && o.t === 'text') editText(o);
    if (o && o.t === 'line' && ED.tool === 'select' && !ED.mode) { const r = cv.getBoundingClientRect(), p = [(e.clientX - r.left - ED.view.x) / ED.view.k, (e.clientY - r.top - ED.view.y) / ED.view.k], i = o.pts.findIndex(q => K.dist(q, p) <= 9 / ED.view.k), T = G.typeOf(ED.sheet, o), min = T && T.kind === 'area' ? 3 : 2;   // double-click a point to remove it
      if (i >= 0) { if (o.pts.length <= min) return toast(min === 3 ? 'An area needs at least three points.' : 'A run needs at least two points. Use Delete to remove the whole run.'); mark(); o.pts.splice(i, 1); if (o.pts.length < 3) { delete o.curve; delete o.closed; } ED.drag = null; changed(); } } });
  cv.addEventListener('pointerleave', () => { if (ED && ED.aim && !ED.drag) { ED.aim = null; draw(); } }); cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
}
function down(e) {
  if (!ED) return; const cv = ED.cv; try { cv.setPointerCapture(e.pointerId); } catch (x) {} ED.ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ED.ptrs.size === 2) { const P = [...ED.ptrs.values()]; ED.pinch = { d: K.dist(P[0], P[1]), c: [(P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2] }; ED.drag = null; if (ED.draft && ED.draft.obj) ED.draft = null; return; }
  const p = evS(e), u = G.unit(ED.sheet), tol = 7 / ED.view.k, M = ED.mode;
  if (e.button === 1 || e.button === 2 || ED.space) { ED.drag = { k: 'pan', c: [e.clientX, e.clientY], v: { ...ED.view } }; return; }
  if (M && M.layer) return downLineup(e, p);
  if (M && M.photo) return downPhoto(p);
  const t = ED.tool;
  if (t === 'select') {
    { const o = selObj(), im = o && ED.imgs[o.id]; if (o && o.t === 'callout' && o.match && o.inset && im && ED.side === 'sel') { const map = G.insetMap(o.inset, im), near = q => K.dist(q, p) <= 12 / ED.view.k, pl = o.match.pl || [], ph = o.match.ph || []; let h = null;
        for (let i = 0; i + 1 < ph.length; i += 2) if (near(map.toSheet([ph[i], ph[i + 1]]))) h = 'mq' + i / 2; if (!h) for (let i = 0; i + 1 < pl.length; i += 2) if (near([pl[i], pl[i + 1]])) h = 'mp' + i / 2;
        if (h) { ED.drag = { k: 'handle', h, o, p0: p, base: JSON.parse(JSON.stringify(o)), moved: false }; return; } } }
    const o = selObj(); if (o) { const h = G.handles(o, ED.sheet, u).find(h => K.dist(h.p, p) <= 9 / ED.view.k); if (h && h.mid) { mark(); const i = +h.k.slice(1) + 1; o.pts.splice(i, 0, [p[0], p[1]]); ED.drag = { k: 'handle', h: 'v' + i, o, p0: p, base: JSON.parse(JSON.stringify(o)), moved: true }; draw(); return; }   // a new point, picked up and dragged in one move
      if (h) { ED.drag = { k: 'handle', h: h.k, o, p0: p, base: JSON.parse(JSON.stringify(o)), moved: false }; return; } }
    const hitO = [...ED.sheet.objs].reverse().find(o => G.hit(o, p, tol, ED.sheet, u, ED.ctx));
    if (hitO) { if (ED.sel !== hitO.id) { ED.sel = hitO.id; ED.side = 'sel'; side(); draw(); } const I = hitO.t === 'callout' && hitO.inset, onInset = I && p[0] >= I.x - tol && p[0] <= I.x + I.w + tol && p[1] >= I.y - tol && p[1] <= I.y + I.h + G.insetLabelH(hitO, u) + tol;
      ED.drag = { k: 'move', o: hitO, p0: p, last: p, moved: false, part: hitO.t === 'callout' ? (onInset ? 'inset' : 'mark') : '' }; return; }   // a callout's detail and its mark on the plan move separately
    if (ED.sel) { ED.sel = null; side(); draw(); } ED.drag = { k: 'pan', c: [e.clientX, e.clientY], v: { ...ED.view } }; return;
  }
  if (t === 'measure' && ED.trace) return traceRun(p);
  if (t === 'measure' || t === 'scale') {
    let q = t === 'measure' && !e.altKey ? snap(p) : p; const d = ED.draft && ED.draft.pts ? ED.draft : null; if (d && e.shiftKey) q = K.lock45(d.pts[d.pts.length - 1], q);
    if (!d) { const T = t === 'measure' ? curType('len') : null; if (t === 'measure' && !T) return toast('Add a line type first (Quantities and cost)'); ED.draft = { pts: [q], hover: q, col: T ? T.col : '#7a5af8', area: !!T && T.kind === 'area', close: !!T && T.kind === 'area', scale: t === 'scale', curve: t === 'measure' && !!ED.cur.curve }; optsBar(); }
    else { if (K.dist(d.pts[d.pts.length - 1], q) < 3 / ED.view.k) { if (t === 'measure') finishDraft(); return; } d.pts.push(q); if (t === 'scale' && d.pts.length === 2) { const pts = d.pts; ED.draft = null; scaleDialog(pts); } }
    draw(); return;
  }
  if (t === 'symbol') { if (!e.altKey) { const q = snap(p); p[0] = q[0]; p[1] = q[1]; } if (ED.cur.count === 'north') return addObj({ id: 'o' + uid(), t: 'sym', sym: 'north', x: p[0], y: p[1], rot: 0, size: 12 }); const T = curType('count'); if (!T) return toast('Add a symbol type first'); return addObj({ id: 'o' + uid(), t: 'sym', type: T.id, sym: T.sym || 'bollard', x: p[0], y: p[1], rot: 0, size: 11 }, true); }
  if (t === 'camera') { const T = camType(), n = Math.max(0, ...ED.sheet.objs.filter(o => o.t === 'cam').map(o => +o.n || 0)) + 1, o = { id: 'o' + uid(), t: 'cam', type: T.id, x: p[0], y: p[1], dir: 0, fov: ED.cur.fov, range: ED.cur.range, n }; ED.draft = { obj: o, cam: true }; ED.drag = { k: 'draw', p0: p }; draw(); return; }
  if (t === 'text') return editText(null, p);
  if (t === 'pen') { ED.draft = { obj: { id: 'o' + uid(), t: 'pen', pts: [p], col: ED.cur.col, w: ED.cur.w } }; ED.drag = { k: 'draw', p0: p }; return; }
  const base = { id: 'o' + uid(), a: p, b: p, col: t === 'hl' ? (ED.cur.col === COLS[0] ? '#fdb022' : ED.cur.col) : ED.cur.col, w: ED.cur.w };
  ED.draft = { obj: t === 'callout' ? { ...base, t: 'callout', shape: ED.cur.shape } : { ...base, t } }; ED.drag = { k: 'draw', p0: p };
}
function move(e) {
  if (!ED) return; if (ED.ptrs.has(e.pointerId)) ED.ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ED.pinch && ED.ptrs.size >= 2) { const P = [...ED.ptrs.values()], d = K.dist(P[0], P[1]), c = [(P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2], r = ED.cv.getBoundingClientRect(); ED.view.x += c[0] - ED.pinch.c[0]; ED.view.y += c[1] - ED.pinch.c[1]; zoomAt(c[0] - r.left, c[1] - r.top, d / (ED.pinch.d || d)); ED.pinch = { d, c }; return; }
  const p = evS(e), D = ED.drag, d = ED.draft, u = G.unit(ED.sheet);
  if (d && d.pts && !D) { ED.snapped = false; let q = d.crop || d.parea || d.scale || e.altKey ? p : snap(p); d.snapped = ED.snapped; if (e.shiftKey) q = K.lock45(d.pts[d.pts.length - 1], q); d.hover = q; draw(); return; }
  if (!D && (ED.tool === 'symbol' || ED.tool === 'camera') && !ED.mode && e.pointerType !== 'touch') { const q = e.altKey ? p : snap(p); ED.aim = { p: q, snapped: !e.altKey && ED.snapped }; draw(); return; }   // aiming: cross, magnifier, and a snap onto a run
  if (!D) { if (ED.tool === 'measure' && !ED.mode && !ED.trace && !d) { const q = e.altKey ? p : snap(p), pre = !e.altKey && ED.snapped ? q : null; if ((pre || [])[0] !== (ED.pre || [])[0] || (pre || [])[1] !== (ED.pre || [])[1]) { ED.pre = pre; draw(); } } return; }   // show where the first click will snap to
  if (D.k === 'pan') { ED.view.x = D.v.x + e.clientX - D.c[0]; ED.view.y = D.v.y + e.clientY - D.c[1]; draw(); return; }
  if (D.k === 'lmove' || D.k === 'lturn') return moveLineup(p, D);
  if (D.k === 'move') { if (!D.moved) { if (K.dist(p, D.p0) < 3 / ED.view.k) return; mark(); D.moved = true; } const dx = p[0] - D.last[0], dy = p[1] - D.last[1], o = D.o; if ((o.t === 'sym' || o.t === 'cam') && !D.part) { D.off = D.off || [o.x - D.p0[0], o.y - D.p0[1]]; const c0 = [p[0] + D.off[0], p[1] + D.off[1]], c = e.altKey ? c0 : snap(c0); G.moveBy(o, c[0] - o.x, c[1] - o.y); ED.aim = { p: [o.x, o.y], snapped: !e.altKey && ED.snapped, id: o.id }; }   // a symbol moves by its exact point, and snaps onto a run
    else if (D.part === 'inset') { o.inset.x += dx; o.inset.y += dy; } else if (D.part === 'mark') { o.a = [o.a[0] + dx, o.a[1] + dy]; o.b = [o.b[0] + dx, o.b[1] + dy]; } else G.moveBy(o, dx, dy); D.last = p; draw(); return; }
  if (D.k === 'handle') { if (!D.moved) { mark(); D.moved = true; } D.shift = e.shiftKey; dragHandle(D, e.shiftKey && D.o.t === 'arrow' ? K.lock45(D.o.a, p) : p, u); draw(); return; }
  if (D.k === 'draw' && d && d.obj) { const o = d.obj; if (o.t === 'pen') { if (K.dist(o.pts[o.pts.length - 1], p) > 1.5 / ED.view.k) o.pts.push(p); } else if (d.cam) { if (K.dist(p, D.p0) > 8 / ED.view.k) o.dir = Math.atan2(p[1] - o.y, p[0] - o.x); } else o.b = e.shiftKey && o.t === 'arrow' ? K.lock45(o.a, p) : e.shiftKey && o.t !== 'arrow' ? [o.a[0] + Math.sign(p[0] - o.a[0]) * Math.max(Math.abs(p[0] - o.a[0]), Math.abs(p[1] - o.a[1])), o.a[1] + Math.sign(p[1] - o.a[1]) * Math.max(Math.abs(p[0] - o.a[0]), Math.abs(p[1] - o.a[1]))] : p; draw(); }
}
function up(e) {
  if (!ED) return; ED.ptrs.delete(e.pointerId); if (ED.ptrs.size < 2) ED.pinch = null; const D = ED.drag; ED.drag = null; if (ED.aim && ED.aim.id) { ED.aim = null; draw(); } if (!D) return;
  if (D.k === 'move' || D.k === 'handle') { if (D.moved) changed(); return; }
  if (D.k === 'lmove' || D.k === 'lturn') { if (D.moved) changed(); return; }
  if (D.k === 'draw') { const d = ED.draft; ED.draft = null; if (!d || !d.obj) return; const o = d.obj, min = 6 / ED.view.k;
    if (o.t === 'pen') { if (o.pts.length > 2) addObj(o, true); else draw(); return; }
    if (d.cam) return addObj(o, true);
    if (K.dist(o.a, o.b) < min) { draw(); return; }
    if (o.t === 'callout') return newCallout(o);
    addObj(o); }
}
function dragHandle(D, p, u) {
  const o = D.o, b = D.base, h = D.h;
  if (h.slice(0, 2) === 'mp') { const i = +h.slice(2) * 2; o.match.pl[i] = K.round(p[0], 1); o.match.pl[i + 1] = K.round(p[1], 1); }   // one matched point moved on the plan
  else if (h.slice(0, 2) === 'mq') { const im = ED.imgs[o.id], map = G.insetMap(o.inset, im), q = map.toPhoto(p), i = +h.slice(2) * 2; o.match.ph[i] = K.round(Math.max(0, Math.min(map.iw, q[0])), 1); o.match.ph[i + 1] = K.round(Math.max(0, Math.min(map.ih, q[1])), 1); }
  else if (h[0] === 'v') o.pts[+h.slice(1)] = snapOther(p, o);
  else if (h === 'lo') { const at = G.totalAt({ ...o, lo: null }, u); o.lo = [p[0] - at[2][0], p[1] + 15 * u - at[2][1]]; }
  else if (o.t === 'callout' && ['a', 'b', 'ab', 'ba'].includes(h)) {   // resize the mark: the opposite corner stays where it is, whatever angle the mark is turned to
    const g = G.markGeom(b), sg = { a: [-1, -1], b: [1, 1], ab: [-1, 1], ba: [1, -1] }[h], fix = G.markWorld(g, [-sg[0] * g.w / 2, -sg[1] * g.h / 2]), c = [(fix[0] + p[0]) / 2, (fix[1] + p[1]) / 2], d = G.markLocal({ ...g, cx: fix[0], cy: fix[1] }, p), hw = Math.max(2 * u, Math.abs(d[0]) / 2), hh = Math.max(2 * u, Math.abs(d[1]) / 2); o.a = [c[0] - hw, c[1] - hh]; o.b = [c[0] + hw, c[1] + hh]; }
  else if (h === 'mr') { const g = G.markGeom(b), q = Math.PI / 2, st = D.shift ? Math.PI / 12 : q; let a = g.rot + Math.atan2(p[1] - g.cy, p[0] - g.cx) - Math.atan2(D.p0[1] - g.cy, D.p0[0] - g.cx); a = Math.atan2(Math.sin(a), Math.cos(a)); if (D.shift || Math.abs(a / q - Math.round(a / q)) < .03) a = Math.round(a / st) * st; o.mrot = a; }
  else if (h === 'a') o.a = p; else if (h === 'b') o.b = p; else if (h === 'ab') { o.a = [p[0], o.a[1]]; o.b = [o.b[0], p[1]]; } else if (h === 'ba') { o.b = [p[0], o.b[1]]; o.a = [o.a[0], p[1]]; }
  else if (h === 'ir') { const I = b.inset, im = ED.imgs[o.id]; if (im) { const cx = I.x + I.w / 2, cy = I.y + I.h / 2, q = Math.PI / 2, st = D.shift ? Math.PI / 12 : q; let a = (I.rot || 0) + Math.atan2(p[1] - cy, p[0] - cx) - Math.atan2(D.p0[1] - cy, D.p0[0] - cx); a = Math.atan2(Math.sin(a), Math.cos(a)); if (D.shift || Math.abs(a / q - Math.round(a / q)) < .04) a = Math.round(a / st) * st; o.inset = G.insetTurn(I, im, a); } }
  else if (h === 'is') { const I = o.inset, w = Math.max(30 * u, p[0] - I.x); I.w = w; I.h = w * (b.inset.h / b.inset.w); }
  else if (h === 'dir') { o.dir = Math.atan2(p[1] - o.y, p[0] - o.x); const m = (ED.sheet.scale || {}).mPerPx; if (m) o.range = Math.max(1, Math.round(K.dist([o.x, o.y], p) * m)); }
  else if (h === 'fov') { let a = Math.atan2(p[1] - o.y, p[0] - o.x) - (o.dir || 0); a = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); o.fov = Math.max(10, Math.min(360, Math.round(a * 360 / Math.PI / 5) * 5)); }
  else if (h === 'rot') { const c = G.symAt(o); o.rot = Math.atan2(p[1] - c[1], p[0] - c[0]) + Math.PI / 2; }
  else if (h === 'so') { const r = (o.size || 11) * u * 2.4, ox = p[0] - Math.cos(o.rot || 0) * r - o.x, oy = p[1] - Math.sin(o.rot || 0) * r - o.y; if (Math.hypot(ox, oy) < 5 * u) delete o.off; else o.off = [ox, oy]; }   // the exact point stays; only the picture moves
}
const snapOther = (p, self) => snap(p, self);
function onKey(e) {
  if (!ED || $('modal').classList.contains('show')) return; const typing = /INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || '') && !/^(range|checkbox)$/.test((e.target || {}).type || '');
  if (typing) return;
  if (e.code === 'Space') { ED.space = true; cursor(); e.preventDefault(); return; }
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; } if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); dupSel(); return; }
  if (e.key === 'Escape') { if (ED.draft) { finishDraft(true); return; } if (ED.mode && ED.mode.photo) { endMode(); return; } if (ED.mode && ED.mode.sub) { ED.mode.sub = null; ED.mode.pair = null; lineupPanel(); cursor(); draw(); return; } if (ED.tool !== 'select') setTool('select'); else if (ED.sel) { ED.sel = null; side(); draw(); } return; }
  if (e.key === 'Enter' && ED.draft && ED.draft.pts) { finishDraft(); return; }
  if (e.key === 'Backspace' && ED.draft && ED.draft.pts) { e.preventDefault(); ED.draft.pts.pop(); if (!ED.draft.pts.length) finishDraft(true); draw(); return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && ED.sel) { e.preventDefault(); removeSel(); return; }
  const o = selObj(); if (o && /^Arrow/.test(e.key)) { e.preventDefault(); const s = (e.shiftKey ? 10 : 1) / ED.view.k; mark(); const dx = e.key === 'ArrowLeft' ? -s : e.key === 'ArrowRight' ? s : 0, dy = e.key === 'ArrowUp' ? -s : e.key === 'ArrowDown' ? s : 0; if (o.t === 'callout' && o.inset) { o.inset.x += dx; o.inset.y += dy; } else G.moveBy(o, dx, dy); changed(true); }   // arrow keys nudge a callout's detail; its mark stays put
}
function dupSel() { const o = selObj(); if (!o) return; const u = G.unit(ED.sheet), n = JSON.parse(JSON.stringify(o)); n.id = 'o' + uid(); G.moveBy(n, 14 * u, 14 * u); if (n.t === 'cam') n.n = Math.max(0, ...ED.sheet.objs.filter(x => x.t === 'cam').map(x => +x.n || 0)) + 1; if (ED.imgs[o.id]) ED.imgs[n.id] = ED.imgs[o.id]; mark(); ED.sheet.objs.push(n); ED.sel = n.id; changed(); }

/* ---------- text ---------- */
function editText(o, at) {
  const isNew = !o, v = ED.view, u = G.unit(ED.sheet), st = $('muStage'), p = o ? [o.x, o.y] : at, fs = Math.max(12, (o ? o.size || 14 : 14) * u * v.k);
  const ta = document.createElement('textarea'); ta.className = 'mu-text'; ta.value = o ? o.text : ''; ta.style.left = (p[0] * v.k + v.x) + 'px'; ta.style.top = (p[1] * v.k + v.y) + 'px'; ta.style.fontSize = fs + 'px'; ta.style.color = o ? o.col : ED.cur.col; ta.placeholder = 'Type, then click away'; st.appendChild(ta); setTimeout(() => ta.focus(), 30);
  let done = false; const end = keep => { if (done) return; done = true; const t = ta.value.replace(/\s+$/, ''); ta.remove(); if (!keep || (!t && isNew)) { draw(); return; } if (isNew) addObj({ id: 'o' + uid(), t: 'text', x: p[0], y: p[1], text: t, size: 14, col: ED.cur.col, bold: true }); else if (!t) { ED.sel = o.id; removeSel(); } else if (t !== o.text) { mark(); o.text = t; changed(); } };
  ta.onblur = () => end(true); ta.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') end(false); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) end(true); };
}

/* ================================================================ scale ================================================================ */
function scaleDialog(pts) {
  const s = ED.sheet, base = s.layers[0] || {}, m = (s.scale || {}).mPerPx, paper = Object.keys(K.PAPER), guess = base.mm ? paper.reduce((b, k) => Math.abs(K.PAPER[k][0] - base.w * base.mm) < Math.abs(K.PAPER[b][0] - base.w * base.mm) ? k : b, 'A1') : 'A1';
  modal(`<h2>Set the scale</h2>${pts ? `<p>You picked two points. How far apart are they in real life?</p><div class="grid"><label class="f">Distance<input id="scD" inputmode="decimal" placeholder="e.g. 9 or 9000mm" autofocus></label><label class="f">Units<select id="scU"><option value="1">metres</option><option value="0.001">millimetres</option></select></label></div>
      <div class="act"><button class="btn2" id="scNo">Cancel</button><button class="btn2 go" id="scOk">Set the scale</button></div>` :
    `<p class="muted small">${m ? 'The scale is set' + (s.scale.note ? ' (' + esc(s.scale.note) + ')' : '') + '. Set it again either way below.' : 'Lengths, areas and camera ranges need a scale. Set it once per sheet.'}</p>
      <div class="btnlist"><button id="scPick">Pick two points<small>Click two points a known distance apart, such as two grid lines 9,000 mm apart. The most reliable way.</small></button><button id="scRatio">Enter the drawing scale<small>For example 1:500 at A1, when the sheet is the whole drawing at its true size.</small></button></div>
      <div id="scR" hidden><div class="grid"><label class="f">Scale 1:<input id="scN" inputmode="decimal" placeholder="e.g. 500"></label><label class="f">Paper size the scale applies at<select id="scP">${paper.map(k => `<option ${k === guess ? 'selected' : ''}>${k}</option>`).join('')}</select></label></div>
        <p class="muted small">${base.mm ? `This page came from a PDF about ${Math.round(base.w * base.mm)} x ${Math.round(base.h * base.mm)} mm, so its true size is known. If the scale is quoted at a different paper size (for example 1:500 at A1, printed at A3), choose that size.` : 'The picture is taken to be the full sheet, edge to edge. If it is a crop or a screenshot, pick two points instead.'}</p>
        <div class="act"><button class="btn2 go" id="scROk">Set the scale</button></div></div>
      <div class="act"><button class="btn2" id="scNo">Close</button></div>`}`);
  $('scNo').onclick = () => { closeModal(); draw(); };
  const done = (mPerPx, note) => { if (!(mPerPx > 0)) return toast('Enter a number greater than zero'); mark(); s.scale = { mPerPx, note }; addScaleBar(); closeModal(); setTool(ED.tool === 'scale' ? 'select' : ED.tool); changed(); toast('Scale set. A scale bar has been added: drag it where you want it.'); };
  if (pts) { $('scD').oninput = () => { if (/mm/i.test($('scD').value)) $('scU').value = '0.001'; }; $('scOk').onclick = () => { const d = K.num($('scD').value) * +$('scU').value; done(K.scaleFromPoints(pts[0], pts[1], d), `${K.fmtQty(d, 3)} m between two points`); }; $('scD').onkeydown = e => { if (e.key === 'Enter') $('scOk').click(); }; setTimeout(() => $('scD') && $('scD').focus(), 60); return; }
  $('scPick').onclick = () => { closeModal(); setTool('scale'); };
  $('scRatio').onclick = () => { $('scR').hidden = false; $('scN').focus(); };
  $('scROk').onclick = () => { const n = K.num($('scN').value), P = $('scP').value, mm = base.mm && Math.abs(K.PAPER[P][0] - base.w * base.mm) < 25 ? base.mm : K.PAPER[P][0] / (base.w || 1); done(K.scaleFromRatio(n, mm), `1:${n} at ${P}`); };
}

/* ================================================================ plan layers: line up and crop ================================================================ */
function startLineup(id) { finishDraft(true); ED.tool = 'select'; ED.el.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', false)); ED.sel = null; ED.mode = { layer: id, pivot: null, sub: null, pair: null }; const l = layerBy(id); if (l && l.kind !== 'dwg' && (l.op == null || l.op > .85) && ED.sheet.layers.indexOf(l) > 0) l.op = .6; optsBar(); cursor(); setSide('layers'); hint('Drag the drawing to move it. Scroll to zoom. Hold Space (or use two fingers) to move around the sheet.'); draw(); }
function endMode() { if (!ED.mode) return; finishDraft(true); ED.mode = null; ED.el.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === ED.tool)); hint(HINT[ED.tool]); cursor(); side(); draw(); }
function downLineup(e, p) {
  const M = ED.mode, l = layerBy(M.layer); if (!l) return;
  if (M.sub === 'pivot') { M.pivot = p; M.sub = null; lineupPanel(); cursor(); hint('Fixed point set. Now drag anywhere on the drawing: it turns and changes size about that point until a second point lines up.'); draw(); return; }
  if (M.sub === 'match') { M.pair = M.pair || []; M.pair.push(M.pair.length % 2 ? p : K.toLayer(l, p)); const n = M.pair.length;
    if (n === 4) { mark(); const P = M.pair; Object.assign(l, K.matchTwo(l, P[0], P[2], P[1], P[3])); M.pair = null; M.sub = null; M.pivot = null; changed(); lineupPanel(); cursor(); hint('Lined up on the two points. Check it, then press Done lining up.'); return; }
    hint(['', 'Now click where that same point is on the sheet underneath.', 'Second point: click another point on this drawing, well away from the first.', 'Now click where that second point is on the sheet underneath.'][n]); draw(); return; }
  if (M.sub === 'crop') { const d = ED.draft; if (!d) ED.draft = { pts: [p], hover: p, col: '#d92d20', crop: l.id, close: true }; else { if (d.pts.length > 2 && K.dist(d.pts[0], p) < 10 / ED.view.k) return finishDraft(); if (K.dist(d.pts[d.pts.length - 1], p) < 3 / ED.view.k) return finishDraft(); d.pts.push(p); } draw(); return; }
  if (ED.sheet.layers[0] === l) { ED.drag = { k: 'pan', c: [e.clientX, e.clientY], v: { ...ED.view } }; return; }   // the base sheet stays put
  ED.drag = { k: M.pivot ? 'lturn' : 'lmove', l, p0: p, base: { ...l }, moved: false };
}
function moveLineup(p, D) { if (!D.moved) { if (K.dist(p, D.p0) < 2 / ED.view.k) return; mark(); D.moved = true; } const l = D.l; if (D.k === 'lmove') { l.tx = D.base.tx + p[0] - D.p0[0]; l.ty = D.base.ty + p[1] - D.p0[1]; } else Object.assign(l, K.turnAbout(D.base, ED.mode.pivot, D.p0, p)); draw(); }
function lineupPanel() {
  const M = ED.mode, l = M && layerBy(M.layer), el = $('muPane'); if (!l) return side();
  const isBase = ED.sheet.layers[0] === l;
  el.innerHTML = `<h4>Lining up: ${esc(l.name)}</h4>${isBase ? '<p class="muted small">This is the base sheet. Everything else lines up to it, so it stays put. You can still crop it.</p>' : `<ol class="mu-steps"><li>Drag the drawing until one point you can recognise (a grid crossing, a building corner) sits exactly on the sheet underneath.</li><li>Press <b>Set a fixed point</b> and click that point. It will not move again.</li><li>Drag anywhere on the drawing. It turns and changes size around the fixed point until a second point lines up.</li></ol>
    <div class="mu-row"><button class="btn2" id="luPivot">${M.sub === 'pivot' ? 'Click the point…' : M.pivot ? '📌 Move the fixed point' : '📌 Set a fixed point'}</button>${M.pivot ? '<button class="btn2" id="luUnpin">Remove the fixed point</button>' : ''}</div>
    <div class="mu-row"><button class="btn2" id="luMatch" title="Click a point on this drawing, then the same point on the sheet underneath; then a second pair">${M.sub === 'match' ? 'Picking points… (Esc to stop)' : '⌖ Or match two points'}</button><button class="btn2" id="luReset" title="Put this drawing back to fitted over the base sheet">Reset</button></div>
    <label class="mu-row">See-through <input type="range" id="luOp" min="0.15" max="1" step="0.05" value="${l.op == null ? 1 : l.op}"></label>
    ${l.kind === 'dwg' ? '' : `<label class="mu-row chk"><input type="checkbox" id="luBlend" ${l.blend !== false ? 'checked' : ''}> Treat white paper as clear, so the sheet underneath shows through</label>`}`}
    <h4>Crop the drawing</h4><p class="muted small">Keep only the parts inside outlines you trace. Trace as many outlines as you need to pick out items scattered across the page.${(l.clips || []).length ? ` <b>${l.clips.length} outline${l.clips.length === 1 ? '' : 's'} so far.</b>` : ''}</p>
    <div class="mu-row"><button class="btn2" id="luCrop">${M.sub === 'crop' ? 'Click round the part to keep…' : '✂ Trace a new outline'}</button>${(l.clips || []).length ? '<button class="btn2" id="luUncrop">Remove the crop</button>' : ''}</div>
    <div class="mu-row"><button class="btn2 go" id="luDone">✓ Done lining up</button></div>`;
  const on = (id, fn) => { if ($(id)) $(id).onclick = fn; };
  on('luPivot', () => { M.sub = 'pivot'; M.pair = null; finishDraft(true); lineupPanel(); cursor(); hint('Click the point that is already lined up. It becomes the fixed point.'); });
  on('luUnpin', () => { M.pivot = null; lineupPanel(); draw(); hint('Drag the drawing to move it.'); });
  on('luMatch', () => { M.sub = 'match'; M.pair = []; finishDraft(true); lineupPanel(); cursor(); hint('First point: click a point on this drawing that you can also find on the sheet underneath.'); draw(); });
  on('luReset', () => { mark(); const b = ED.sheet.layers[0], k = Math.min(b.w / l.w, b.h / l.h); Object.assign(l, { s: k, rot: 0, tx: (b.w - l.w * k) / 2, ty: (b.h - l.h * k) / 2 }); M.pivot = null; changed(); lineupPanel(); });
  on('luCrop', () => { M.sub = 'crop'; M.pair = null; finishDraft(true); lineupPanel(); cursor(); hint('Click round the part to keep. Click the first point again (or double-click) to close the outline.'); });
  on('luUncrop', () => { mark(); l.clips = []; changed(); lineupPanel(); });
  on('luDone', endMode);
  if ($('luOp')) $('luOp').oninput = () => { l.op = +$('luOp').value; ED.dirty = true; saveSoon(); draw(); };
  if ($('luBlend')) $('luBlend').onchange = () => { mark(); l.blend = $('luBlend').checked; changed(); lineupPanel(); };
}

/* ================================================================ the side panel ================================================================ */
function setSide(s) { ED.side = s; side(); }
function side() {
  if (!ED) return; ED.el.querySelectorAll('[data-side]').forEach(b => b.classList.toggle('on', b.dataset.side === ED.side));
  if (ED.mode && ED.mode.layer && ED.side === 'layers') return lineupPanel();
  ({ layers: sideLayers, qty: sideQty, sel: sideSel })[ED.side]();
}
function sideLayers() {
  const el = $('muPane'), L = ED.sheet.layers;
  el.innerHTML = `<p class="muted small">Stack plans on the base sheet (a site plan, then a CCTV plan, and so on). Line each one up, then crop it to show only what matters.</p>
    ${[...L].reverse().map(l => { const i = L.indexOf(l); return `<div class="mu-layer" data-id="${l.id}"><div class="mu-row"><label class="chk" title="Show or hide"><input type="checkbox" data-vis ${l.vis !== false ? 'checked' : ''}></label><b class="mu-lname" data-name title="Rename">${esc(l.name)}</b>${i === 0 ? '<span class="st st-info">Base sheet</span>' : ''}</div>
      <div class="mu-row"><input type="range" data-op min="0.1" max="1" step="0.05" value="${l.op == null ? 1 : l.op}" title="See-through"><button class="btn2 sm" data-line>${i === 0 ? '✂ Crop' : 'Line up and crop'}</button>${i > 0 ? `<button class="btn2 sm" data-up title="Bring forward" ${i === L.length - 1 ? 'disabled' : ''}>▲</button><button class="btn2 sm" data-dn title="Send back" ${i === 1 ? 'disabled' : ''}>▼</button><button class="btn2 sm" data-rm title="Remove this layer">✕</button>` : ''}</div>${i > 0 ? '<div class="mu-row"><button class="btn2 sm" data-base title="Make this the main drawing. Everything already drawn stays where it is.">Make this the base sheet</button></div>' : ''}${l.kind === 'dwg' && ED.imgs[l.id] ? dlHtml(l) : ''}</div>`; }).join('')}
    <div class="mu-row"><button class="btn2 go" id="lyAdd">+ Add a plan or photo</button></div><p class="muted small">Or drag a PDF, DWG, DXF or picture from a folder and drop it anywhere on this screen.</p>`;
  $('lyAdd').onclick = async () => { const f = await pickFile(); if (f) addLayerFromFile(f); };
  el.querySelectorAll('.mu-layer').forEach(row => { const l = layerBy(row.dataset.id), q = s => row.querySelector(s);
    q('[data-vis]').onchange = e => { mark(); l.vis = e.target.checked; changed(true); };
    q('[data-op]').oninput = e => { l.op = +e.target.value; ED.dirty = true; saveSoon(); draw(); };
    q('[data-line]').onclick = () => startLineup(l.id);
    q('[data-name]').onclick = () => { const n = prompt('Layer name', l.name); if (n && n.trim()) { mark(); l.name = n.trim(); changed(); } };
    if (q('[data-up]')) q('[data-up]').onclick = () => { const i = L.indexOf(l); mark(); L.splice(i, 1); L.splice(i + 1, 0, l); changed(); };
    if (q('[data-dn]')) q('[data-dn]').onclick = () => { const i = L.indexOf(l); mark(); L.splice(i, 1); L.splice(i - 1, 0, l); changed(); };
    if (l.kind === 'dwg') dlWire(row, l);
    if (q('[data-base]')) q('[data-base]').onclick = async () => { if (!(await confirmBox(`Make "${l.name}" the base sheet? Everything already drawn stays in place, and "${L[0].name}" becomes a layer on top.${l.kind === 'dwg' ? ' The scale will be taken from the CAD file.' : ''}`, 'Make it the base'))) return; mark(); const keep = Object.fromEntries(ED.sheet.layers.map(x => [x.id, x.url])); ED.sheet = K.unpack(K.pack(K.rebase(ED.sheet, l.id))); ED.sheet.layers.forEach(x => { if (!x.url && keep[x.id]) x.url = keep[x.id]; }); makeThumb(); fit(); changed(); toast('Done. It lines up best if the layer was lined up carefully first.', 5000); };
    if (q('[data-rm]')) q('[data-rm]').onclick = async () => { if (!(await confirmBox(`Remove the layer "${l.name}" from this markup?`, 'Remove'))) return; mark(); ED.sheet.layers = L.filter(x => x !== l); changed(); }; });
}
// the drawing layers inside a CAD file: each can be shown, shown faintly or hidden
function dlHtml(l) { const dl = l.dl || [], on = dl.filter(x => x.m === 1).length, faint = dl.filter(x => x.m === 2).length;
  return `<details class="mu-dl" ${ED.dlOpen === l.id ? 'open' : ''}><summary>Drawing layers: ${on} shown${faint ? ', ' + faint + ' faint' : ''}, ${dl.length - on - faint} hidden</summary><div class="mu-row"><button class="btn2 sm" data-all="1">All on</button><button class="btn2 sm" data-all="c">Clutter faint</button><button class="btn2 sm" data-all="0">All off</button></div>
    ${dl.map((x, i) => `<div class="mu-dlr" data-i="${i}"><span title="${esc(x.n)}">${esc(x.n)}</span><span class="seg">${[[1, 'Show'], [2, 'Faint'], [0, 'Hide']].map(o => `<button data-m="${o[0]}" class="${x.m === o[0] ? 'on' : ''}">${o[1]}</button>`).join('')}</span></div>`).join('')}</details>`; }
function dlWire(row, l) { const d = row.querySelector('.mu-dl'); if (!d) return; d.ontoggle = () => { ED.dlOpen = d.open ? l.id : (ED.dlOpen === l.id ? null : ED.dlOpen); };
  const keep = () => { const st = $('muPane').scrollTop; changed(); $('muPane').scrollTop = st; };
  d.querySelectorAll('[data-all]').forEach(b => b.onclick = () => { mark(); const v = b.dataset.all; l.dl.forEach(x => x.m = v === 'c' ? (D.FAINT.test(x.n) ? 2 : x.m || 1) : +v); keep(); });
  d.querySelectorAll('.mu-dlr').forEach(r => r.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { mark(); l.dl[+r.dataset.i].m = +b.dataset.m; keep(); })); }
// Straighten a product photo into a flat, front-on sample: put the four corners on one flat panel and it is pulled square.
// Resolves {src, mm, clear} or null. `clear` keeps only the dark parts (a mesh fence) so whatever is behind shows through.
function straighten(im, o = {}) {
  return new Promise(done => {
    const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, ks = Math.min(1, 1800 / Math.max(iw, ih)), sc = document.createElement('canvas'); sc.width = Math.round(iw * ks); sc.height = Math.round(ih * ks); const sx = sc.getContext('2d', { willReadFrequently: true }); sx.drawImage(im, 0, 0, sc.width, sc.height); const SD = sx.getImageData(0, 0, sc.width, sc.height), sw = sc.width, sh = sc.height;
    const el = document.createElement('div'); el.className = 'mu-fix'; const kv = Math.min(1, Math.min(window.innerWidth * .6, 760) / sw, (window.innerHeight * .8) / sh), cw = Math.round(sw * kv), ch = Math.round(sh * kv);
    el.innerHTML = `<div class="mu-fixb"><canvas id="fxCv" width="${cw}" height="${ch}"></canvas><div class="mu-fixs"><h2>${o.title || 'Straighten the sample'}</h2><p class="muted small">${o.help || 'Drag the four corners onto <b>one flat panel</b> of the product, for example one fence panel from post to post and from the ground to the top. The part inside is pulled flat and square-on, ready to repeat.'}</p>
      <label>Width of that part on site <input type="text" id="fxW" inputmode="decimal" value="${o.mm || ''}" placeholder="e.g. 2400"> mm</label><label>Height of that part on site <input type="text" id="fxH" inputmode="decimal" placeholder="e.g. 2400"> mm</label>
      <label class="chk"><input type="checkbox" id="fxClear" ${o.clear ? 'checked' : ''}> See-through: keep only the dark parts (for a mesh or bar fence)</label><label id="fxThrL" ${o.clear ? '' : 'hidden'}>How much to keep <input type="range" id="fxThr" min="30" max="200" value="95"></label>
      <div class="small muted">A magnifying glass with a cross shows the exact spot while you drag, and the result below follows as you go. Hold Shift to move a corner slowly.</div><div class="small muted">Result</div><div style="height:226px;flex:none"><canvas class="pv" id="fxPv"></canvas></div>
      <div class="mu-row"><button class="btn2 go" id="fxOk">Use this part</button><button class="btn2" id="fxAll" title="No straightening: for a flat swatch from a product page">Use the whole picture</button><button class="btn2" id="fxNo">Cancel</button></div></div></div>`;
    document.body.appendChild(el); const q = id => el.querySelector('#' + id), cv = q('fxCv'), cx = cv.getContext('2d');
    let Q = [[.2, .2], [.8, .2], [.8, .8], [.2, .8]].map(p => [p[0] * sw, p[1] * sh]), grab = -1;
    const paintCv = () => { cx.drawImage(sc, 0, 0, cw, ch); cx.fillStyle = 'rgba(15,23,32,.45)'; cx.beginPath(); cx.rect(0, 0, cw, ch); Q.slice().reverse().forEach((p, i) => i ? cx.lineTo(p[0] * kv, p[1] * kv) : cx.moveTo(p[0] * kv, p[1] * kv)); cx.closePath(); cx.fill('evenodd');
      cx.strokeStyle = '#fdb022'; cx.lineWidth = 2; cx.beginPath(); Q.forEach((p, i) => i ? cx.lineTo(p[0] * kv, p[1] * kv) : cx.moveTo(p[0] * kv, p[1] * kv)); cx.closePath(); cx.stroke(); Q.forEach((p, i) => { const X = p[0] * kv, Y = p[1] * kv; if (i === grab) { cx.strokeStyle = '#fdb022'; cx.lineWidth = 1.5; cx.beginPath(); cx.arc(X, Y, 9, 0, 7); cx.moveTo(X - 14, Y); cx.lineTo(X - 3, Y); cx.moveTo(X + 3, Y); cx.lineTo(X + 14, Y); cx.moveTo(X, Y - 14); cx.lineTo(X, Y - 3); cx.moveTo(X, Y + 3); cx.lineTo(X, Y + 14); cx.stroke(); return; }   // the corner being moved is drawn open, so it never hides the spot
        cx.fillStyle = '#fdb022'; cx.strokeStyle = '#fff'; cx.lineWidth = 2; cx.beginPath(); cx.arc(X, Y, 9, 0, 7); cx.fill(); cx.stroke(); cx.fillStyle = '#18232f'; cx.font = 'bold 11px sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(i + 1, X, Y); });
      if (grab >= 0) { const p = Q[grab], X = p[0] * kv, Y = p[1] * kv, R = Math.min(84, cw * .22), Z = 4, lx = X < cw / 2 ? Math.min(cw - R - 6, X + R + 34) : Math.max(R + 6, X - R - 34), ly = Math.max(R + 6, Math.min(ch - R - 6, Y - R * .6)), half = R / Z / kv;   // magnifying glass: four times, with a cross on the exact point
        cx.save(); cx.beginPath(); cx.arc(lx, ly, R, 0, 7); cx.clip(); cx.fillStyle = '#111'; cx.fillRect(lx - R, ly - R, 2 * R, 2 * R); cx.imageSmoothingEnabled = true; cx.drawImage(sc, p[0] - half, p[1] - half, 2 * half, 2 * half, lx - R, ly - R, 2 * R, 2 * R);
        cx.strokeStyle = 'rgba(253,176,34,.95)'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(lx - R, ly + .5); cx.lineTo(lx - 5, ly + .5); cx.moveTo(lx + 5, ly + .5); cx.lineTo(lx + R, ly + .5); cx.moveTo(lx + .5, ly - R); cx.lineTo(lx + .5, ly - 5); cx.moveTo(lx + .5, ly + 5); cx.lineTo(lx + .5, ly + R); cx.stroke(); cx.restore();
        cx.strokeStyle = '#fff'; cx.lineWidth = 3; cx.beginPath(); cx.arc(lx, ly, R, 0, 7); cx.stroke(); cx.strokeStyle = '#18232f'; cx.lineWidth = 1; cx.beginPath(); cx.arc(lx, ly, R + 1.5, 0, 7); cx.stroke(); } };
    const make = (quad, max) => { const mw = K.num(q('fxW').value), mh = K.num(q('fxH').value), d = K.dist, asp = mw > 0 && mh > 0 ? mw / mh : ((d(quad[0], quad[1]) + d(quad[3], quad[2])) / 2) / Math.max(1, (d(quad[0], quad[3]) + d(quad[1], quad[2])) / 2), W = Math.max(8, Math.round(asp >= 1 ? max : max * asp)), H = Math.max(8, Math.round(asp >= 1 ? max / asp : max)), Hm = K.solveH([[0, 0], [W, 0], [W, H], [0, H]], quad); if (!Hm) return null;
      const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), out = x.createImageData(W, H), clear = q('fxClear').checked, thr = +q('fxThr').value, S = SD.data;
      for (let y = 0; y < H; y++) for (let X = 0; X < W; X++) { const p = K.applyH(Hm, [X + .5, y + .5]), fx = Math.max(0, Math.min(sw - 1.001, p[0] - .5)), fy = Math.max(0, Math.min(sh - 1.001, p[1] - .5)), x0 = fx | 0, y0 = fy | 0, tx = fx - x0, ty = fy - y0, i0 = (y0 * sw + x0) * 4, i1 = i0 + 4, i2 = i0 + sw * 4, i3 = i2 + 4, o4 = (y * W + X) * 4; let lum = 0;
        for (let k = 0; k < 3; k++) { const v = (S[i0 + k] * (1 - tx) + S[i1 + k] * tx) * (1 - ty) + (S[i2 + k] * (1 - tx) + S[i3 + k] * tx) * ty; out.data[o4 + k] = v; lum += v * [.299, .587, .114][k]; }
        out.data[o4 + 3] = clear ? (lum <= thr ? 255 : lum >= thr + 40 ? 0 : 255 * (1 - (lum - thr) / 40)) : 255; }
      if (clear) { let r = 0, g = 0, b = 0, n = 0; const D = out.data; for (let i = 0; i < D.length; i += 4) if (D[i + 3] > 200) { r += D[i]; g += D[i + 1]; b += D[i + 2]; n++; } if (n) { r /= n; g /= n; b /= n; for (let i = 0; i < D.length; i += 4) { D[i] = r; D[i + 1] = g; D[i + 2] = b; } } }   // one even colour for the bars: cleaner to look at and a far smaller file
      x.putImageData(out, 0, 0); return { c, clear, mm: mw > 0 ? mw : 0, mh: mh > 0 ? mh : 0 }; };
    const pv = () => { const r = make(Q, 220); if (!r) return; const p = q('fxPv'); p.width = r.c.width; p.height = r.c.height; p.getContext('2d').drawImage(r.c, 0, 0); };
    const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cw / r.width / kv, (e.clientY - r.top) * ch / r.height / kv]; };
    let off = [0, 0], slow = null, due = false; const live = () => { if (due) return; due = true; requestAnimationFrame(() => { due = false; pv(); }); };   // the result follows the corner as it moves
    cv.onpointerdown = e => { const p = at(e); let bd = 1e9; Q.forEach((c, i) => { const d = K.dist(c, p); if (d < bd) { bd = d; grab = i; } }); cv.setPointerCapture(e.pointerId); off = [Q[grab][0] - p[0], Q[grab][1] - p[1]]; slow = null; paintCv(); };   // the corner keeps its place under the grab: no jump
    cv.onpointermove = e => { if (grab < 0) return; let p = at(e); if (e.shiftKey) { slow = slow || { p, q: Q[grab].slice() }; p = [slow.q[0] - off[0] + (p[0] - slow.p[0]) / 5, slow.q[1] - off[1] + (p[1] - slow.p[1]) / 5]; } else slow = null; Q[grab] = [Math.max(0, Math.min(sw, p[0] + off[0])), Math.max(0, Math.min(sh, p[1] + off[1]))]; paintCv(); live(); };
    cv.onpointerup = cv.onpointercancel = () => { if (grab >= 0) { grab = -1; paintCv(); pv(); } };
    q('fxClear').onchange = () => { q('fxThrL').hidden = !q('fxClear').checked; pv(); }; q('fxThr').oninput = pv; q('fxW').onchange = q('fxH').onchange = pv;
    const fin = quad => { let r = null, src = ''; if (quad) for (const max of q('fxClear').checked ? [256, 192, 144, 104] : [320, 240, 176]) { r = make(quad, max); if (!r) break; src = r.c.toDataURL(r.clear ? 'image/png' : 'image/jpeg', .85); if (src.length < 120000) break; }   // kept small: the sample is saved with the sheet
      el.remove(); done(r ? { src, mm: r.mm, mh: r.mh, clear: r.clear } : null); };
    q('fxOk').onclick = () => fin(Q); q('fxAll').onclick = () => fin([[0, 0], [sw, 0], [sw, sh], [0, sh]]); q('fxNo').onclick = () => fin(null);
    el._q = () => Q; el._set = v => { Q = v; paintCv(); pv(); };   // for tests
    paintCv(); pv();
  });
}
let texPrev = null; G.onTexture(() => { try { if (texPrev && $('tyPrev')) texPrev(); if (ED && ED.cv) draw(); } catch (e) { } });   // a sample image finished loading
function lookCss(t) { const c = t.col, g = (a, n) => `repeating-linear-gradient(${a}deg,${c} 0 1.5px,transparent 1.5px ${n}px)`;
  return ({ solid: `background:${c}`, trans: `background:${c}66`, outline: 'background:#fff', hatch: `background:${g(45, 5)},#fff`, cross: `background:${g(45, 5)},${g(-45, 5)},#fff`, horiz: `background:${g(0, 4)},#fff`, vert: `background:${g(90, 4)},#fff`, dots: `background:radial-gradient(${c} 1.1px,transparent 1.5px) 0 0/5px 5px,#fff`, brick: `background:${g(0, 5)},${g(90, 9)},#fff`, image: t.tex && t.tex.src ? `background:url(${t.tex.src}) center/cover` : 'background:#eee' })[t.look] || ''; }
const swatchHtml = t => t.kind !== 'count' && t.look && (t.kind === 'area' || K.num(t.rw) > 0) ? `<i class="mu-fin" style="${lookCss(t)};border:1.5px solid ${t.col}"></i>` : t.kind === 'count' ? `<i class="mu-dot" style="background:${t.col}"></i>` : `<i class="mu-ln" style="border-top:${Math.max(2, t.w || 3)}px ${t.dash ? 'dashed' : 'solid'} ${t.col}"></i>`;
function sideQty() {
  const el = $('muPane'), s = ED.sheet, sc = K.schedule(s), byId = Object.fromEntries(sc.rows.map(r => [r.id, r]));
  el.innerHTML = `${sc.scaled ? '' : '<p class="note">Set the scale to get lengths and areas. Counts work without it.</p>'}
    <table class="mu-qty"><thead><tr><th></th><th>Item</th><th class="r">Qty</th><th class="r">Rate $</th><th class="r">Amount</th></tr></thead><tbody>
    ${s.types.map(t => { const r = byId[t.id], cnt = t.counted !== false; return `<tr data-t="${t.id}" class="${cnt ? '' : 'off'}"><td>${swatchHtml(t)}</td><td><a data-edit title="Edit this type">${esc(t.name)}</a></td><td class="r">${r ? (r.qty == null ? '–' : K.fmtQty(r.qty, t.kind === 'count' ? 0 : sc.dp, K.unitOf(t))) : '<span class="muted">0</span>'}</td><td class="r">${cnt ? `<input data-rate inputmode="decimal" value="${t.rate ? t.rate : ''}" placeholder="0">` : '<span class="muted small">not counted</span>'}</td><td class="r">${cnt && r && r.amount ? K.money(r.amount) : ''}</td></tr>`; }).join('')}
    ${s.extras.map((x, i) => `<tr data-x="${i}"><td></td><td><input data-k="desc" value="${esc(x.desc || '')}" placeholder="Extra item"></td><td class="r"><input data-k="qty" inputmode="decimal" value="${x.qty || ''}" placeholder="Qty" style="width:44px"><input data-k="unit" value="${esc(x.unit || '')}" placeholder="unit" style="width:38px"></td><td class="r"><input data-k="rate" inputmode="decimal" value="${x.rate || ''}" placeholder="0"></td><td class="r">${K.num(x.qty) * K.num(x.rate) ? K.money(K.num(x.qty) * K.num(x.rate)) : ''}<button class="mu-x" data-xdel title="Remove">✕</button></td></tr>`).join('')}
    </tbody><tfoot>${s.addons.length ? `<tr><td></td><td colspan="3">Subtotal</td><td class="r">${K.money(sc.sub)}</td></tr>` : ''}
    ${s.addons.map((a, i) => `<tr data-a="${i}"><td></td><td colspan="2"><input data-k="name" value="${esc(a.name || '')}" placeholder="e.g. P&amp;G, margin, contingency"></td><td class="r"><input data-k="pct" inputmode="decimal" value="${a.pct || ''}" placeholder="%" style="width:44px">%</td><td class="r">${K.money(sc.sub * K.num(a.pct) / 100)}<button class="mu-x" data-adel title="Remove">✕</button></td></tr>`).join('')}
    <tr class="tot"><td></td><td colspan="3">Total</td><td class="r">${K.money(sc.total)}</td></tr></tfoot></table>
    <div class="mu-row"><button class="btn2 sm" id="qtType">+ Line or symbol type</button><button class="btn2 sm" id="qtExtra">+ Extra item</button><button class="btn2 sm" id="qtAddon">+ Percentage add-on</button></div>
    <div class="mu-row"><label>Round to <select id="qtDec">${[[0, 'whole metres'], [1, '0.1 m'], [2, '0.01 m']].map(d => `<option value="${d[0]}" ${d[0] == (s.dec == null ? 1 : s.dec) ? 'selected' : ''}>${d[1]}</option>`).join('')}</select></label></div>
    <div class="mu-row"><label>Measurements on the plan <select id="qtMeas">${[['all', 'Each length and the total'], ['totals', 'Totals only'], ['off', 'Hidden']].map(d => `<option value="${d[0]}" ${d[0] === G.measOf(s) ? 'selected' : ''}>${d[1]}</option>`).join('')}</select></label></div>
    <div class="mu-row"><label>Size of labels, lines and symbols <select id="qtSize">${(o => o.some(d => d[0] == (s.size || 1)) ? o : [...o, [s.size, 'As set']])([[.6, 'Small'], [.8, 'Medium-small'], [1, 'Normal'], [1.35, 'Large'], [1.8, 'Extra large']]).map(d => `<option value="${d[0]}" ${d[0] == (s.size || 1) ? 'selected' : ''}>${d[1]}</option>`).join('')}</select></label></div>
    <div class="mu-row"><button class="btn2 sm" id="qtXls">Excel schedule</button><button class="btn2 sm" id="qtDef" title="New markups on this project will start with these line types and rates">Save as this project's starting list</button></div>
    <p class="muted small">Rates are yours to enter and stay private to project admins. They only print when you switch costs on in the export. Each run is rounded as it is labelled, so the total matches the lengths shown on the sheet.</p>`;
  el.querySelectorAll('tr[data-t]').forEach(r => { const t = s.types.find(x => x.id === r.dataset.t); r.querySelector('[data-edit]').onclick = () => editType(t); const inp = r.querySelector('[data-rate]'); if (inp) inp.onchange = () => { mark(); t.rate = K.num(inp.value); changed(); }; });
  el.querySelectorAll('tr[data-x]').forEach(r => { const x = s.extras[+r.dataset.x]; r.querySelectorAll('input').forEach(i => i.onchange = () => { mark(); x[i.dataset.k] = i.dataset.k === 'desc' || i.dataset.k === 'unit' ? i.value : K.num(i.value); changed(); }); r.querySelector('[data-xdel]').onclick = () => { mark(); s.extras.splice(+r.dataset.x, 1); changed(); }; });
  el.querySelectorAll('tr[data-a]').forEach(r => { const a = s.addons[+r.dataset.a]; r.querySelectorAll('input').forEach(i => i.onchange = () => { mark(); a[i.dataset.k] = i.dataset.k === 'name' ? i.value : K.num(i.value); changed(); }); r.querySelector('[data-adel]').onclick = () => { mark(); s.addons.splice(+r.dataset.a, 1); changed(); }; });
  $('qtType').onclick = () => editType(null); $('qtExtra').onclick = () => { mark(); s.extras.push({ desc: '', qty: 1, unit: 'No.', rate: 0 }); changed(); }; $('qtAddon').onclick = () => { mark(); s.addons.push({ name: '', pct: 0 }); changed(); };
  $('qtDec').onchange = () => { mark(); s.dec = +$('qtDec').value; changed(); }; $('qtMeas').onchange = () => { mark(); s.meas = $('qtMeas').value; delete s.segLabels; changed(); }; $('qtSize').onchange = () => { mark(); s.size = +$('qtSize').value; changed(); };
  $('qtXls').onclick = async () => { const withCost = sc.total > 0 && await confirmBox('Include rates and amounts in the spreadsheet?', 'Include costs'); exportXlsx(withCost); };
  $('qtDef').onclick = async () => { await S.store.saveItem(S.project.id, COLL, { id: DEF_ID, kind: 'markupcfg', types: JSON.parse(JSON.stringify(s.types)), updated: new Date().toISOString() }); toast('Saved. New markups on this project start with these types and rates.'); };
}
function editType(t, kind) {
  const isNew = !t, s = ED.sheet; t = t ? { ...t } : { id: 't' + uid(), name: '', kind: kind || 'len', col: COLS.find(c => !s.types.some(x => x.col === c)) || COLS[s.types.length % COLS.length], w: 3, dash: false, counted: true, rate: 0, sym: 'bollard' };
  const used = s.objs.filter(o => o.type === t.id).length;
  modal(`<h2>${isNew ? 'New type' : 'Edit type'}</h2><div class="grid">
    <label class="f full">Name<input id="tyName" value="${esc(t.name)}" placeholder="e.g. 2.4 m palisade fence"></label>
    <label class="f">Measured as<select id="tyKind" ${used ? 'disabled' : ''}>${Object.entries(K.KINDS).map(([k, v]) => `<option value="${k}" ${k === t.kind ? 'selected' : ''}>${v}${k === 'len' ? ' (m)' : k === 'area' ? ' (m²)' : ' (symbol)'}</option>`).join('')}</select></label>
    <label class="f">Rate $ per <span id="tyUnit"></span><input id="tyRate" inputmode="decimal" value="${t.rate || ''}" placeholder="0"></label>
    <label class="f" id="tySymL">Symbol<select id="tySym">${Object.entries(K.SYMBOLS).filter(([k]) => k !== 'north').map(([k, v]) => `<option value="${k}" ${k === t.sym ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="f" id="tyWL">Line weight<select id="tyW">${[1.5, 2, 3, 4, 6].map(w => `<option ${w == t.w ? 'selected' : ''}>${w}</option>`).join('')}</select></label>
    <label class="f" id="tyPhL">Height shown in matched photos (m)<input id="tyPh" inputmode="decimal" value="${t.ph || ''}" placeholder="e.g. 2.4, or blank for flat"></label>
    <label class="f" id="tyRwL">Thickness on site (mm)<input id="tyRw" inputmode="decimal" value="${t.rw || ''}" placeholder="e.g. 200 for a wall; blank = a plain line"></label>
    <label class="f" id="tyLookL">Finish<select id="tyLook">${Object.entries(G.LOOKS).map(([k, v]) => `<option value="${k}" ${k === (t.look || '') ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="f" id="tyPsL">Pattern size<select id="tyPs">${[['fine', 'Fine'], ['', 'Medium'], ['coarse', 'Coarse']].map(d => `<option value="${d[0]}" ${d[0] === (t.ps || '') ? 'selected' : ''}>${d[1]}</option>`).join('')}</select></label>
    <label class="f" id="tyMmL">Sample width on site (mm)<input id="tyMm" inputmode="decimal" value="${(t.tex || {}).mm || ''}" placeholder="600"></label>
    <div class="f full" id="tyTexL"><div class="mu-texdz" id="tyDrop"><img id="tyTexImg" alt="" ${(t.tex || {}).src ? `src="${t.tex.src}"` : 'hidden'}><span><b>Drop a sample image here</b>, paste one (Ctrl+V), or <button class="btn2 sm" id="tyTexPick" type="button">Choose a file</button> <button class="btn2 sm" id="tyTexFix" type="button" ${(t.tex || {}).src ? '' : 'hidden'}>Straighten or crop</button><br><span class="muted small">A site photo taken at an angle can be straightened: you mark one flat panel and it is pulled square. From a website: right-click the picture, choose Copy image, then paste here.</span></span><input type="file" id="tyTexFile" accept="image/*" hidden></div></div>
    <div class="f full" id="tyTopL">Top section: a second plane above the fence (cranked arms and wires), shown in matched photos<div class="mu-texdz"><img id="tyTopImg" alt="" ${(t.top || {}).src ? `src="${t.top.src}"` : 'hidden'}><span><button class="btn2 sm" id="tyTopPick" type="button">Choose a photo of the top section</button> <button class="btn2 sm" id="tyTopFix" type="button" ${(t.top || {}).src ? '' : 'hidden'}>Straighten or crop</button> <button class="btn2 sm" id="tyTopDel" type="button" ${(t.top || {}).src ? '' : 'hidden'}>Remove picture</button><br><span class="muted small">Mark one bay: the two arm tips first (corners 1 and 2), then where those arms meet the posts (3 and 4). With no picture, plain arms and wires are drawn.</span></span><input type="file" id="tyTopFile" accept="image/*" hidden></div></div>
    <label class="f" id="tyTopLenL">Arm length of the top section (mm)<input id="tyTopLen" inputmode="decimal" value="${(t.top || {}).len || ''}" placeholder="usually 300 to 600; blank = none"></label>
    <label class="f" id="tyTopAngL">Lean from upright (degrees)<input id="tyTopAng" inputmode="decimal" value="${(t.top || {}).ang || ''}" placeholder="45"></label>
    <label class="f cchk" id="tyDashL"><input type="checkbox" id="tyDash" ${t.dash ? 'checked' : ''}> Dashed line</label>
    <label class="f full">Colour<span class="mu-sw" id="tyCols">${COLS.map(x => `<button data-col="${x}" class="${x === t.col ? 'on' : ''}" style="background:${x}"></button>`).join('')}<input type="color" id="tyCol" value="${t.col}">${'EyeDropper' in window ? '<button class="btn2 sm" id="tyEye" type="button" title="Pick a colour from anywhere on your screen, such as a product page">Pick from screen</button>' : ''}</span></label>
    <div class="f full" id="tyPrevL">Preview<canvas class="mu-prev" id="tyPrev" width="1040" height="168"></canvas></div>
    <label class="f full cchk"><input type="checkbox" id="tyCount" ${t.counted !== false ? 'checked' : ''}> Count this in the totals (untick for work by others or items shown for information)</label></div>
    <div class="act">${!isNew ? `<button class="btn2" id="tyDel">Delete</button>` : ''}<button class="btn2" id="tyNo">Cancel</button><button class="btn2 go" id="tyOk">Save</button></div>`);
  let tex = t.tex ? { ...t.tex } : null, top = t.top ? { ...t.top } : null, rawTop = null;
  const read = () => { const n = { ...t, name: $('tyName').value.trim() || 'Untitled', kind: $('tyKind').value, rate: K.num($('tyRate').value), col: $('tyCol').value, w: +$('tyW').value, dash: $('tyDash').checked, counted: $('tyCount').checked, sym: $('tySym').value, ph: K.num($('tyPh').value), look: $('tyLook').value, ps: $('tyPs').value, rw: K.num($('tyRw').value) }; if (n.kind !== 'count') delete n.sym; if (n.kind !== 'len') delete n.rw; if (n.kind === 'count') delete n.look;
    if (n.look === 'image' && tex && tex.src) { n.tex = { src: tex.src, mm: K.num($('tyMm').value) || 600 }; if (tex.clear) n.tex.clear = true; if (tex.mh) n.tex.mh = tex.mh; } else delete n.tex; ['look', 'ps', 'rw'].forEach(k => { if (!n[k]) delete n[k]; });
    if (n.kind === 'len' && K.num($('tyTopLen').value) > 0) { if (K.num($('tyTopLen').value) > 1500 && !read.warned) { read.warned = true; toast('The top section arm is set to ' + K.num($('tyTopLen').value) + ' mm. That is the length of the angled arm above the mesh, usually 300 to 600 mm, not the bay width.', 9000); } n.top = { len: K.num($('tyTopLen').value), ang: K.num($('tyTopAng').value) || 45 }; if (top && top.src) { n.top.src = top.src; n.top.mm = top.mm || 2400; if (top.clear) n.top.clear = true; } } else delete n.top; return n; };
  const preview = () => { const c = $('tyPrev'); if (!c) return; const n = read(), x = c.getContext('2d'), sh = { scale: { mPerPx: .008 }, types: [n], objs: [], meas: 'off' }; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); if (n.kind === 'count') return;
    const o = n.kind === 'area' ? { t: 'line', type: n.id, pts: [[60, 30], [620, 30], [620, 138], [60, 138]] } : { t: 'line', type: n.id, pts: [[60, 110], [520, 110], [520, 44], [980, 44]] }; G.drawObj(x, o, sh, {}, 2, { labels: false });
    if (n.kind === 'area') { const o2 = { t: 'line', type: n.id, pts: [[700, 84], [760, 40], [900, 30], [980, 90], [880, 140], [740, 136]], curve: true }; G.drawObj(x, o2, sh, {}, 2, { labels: false }); } };
  const sync = () => { const k = $('tyKind').value, lk = $('tyLook').value, hat = ['hatch', 'cross', 'horiz', 'vert', 'dots', 'brick'].includes(lk); $('tyUnit').textContent = k === 'area' ? 'm²' : k === 'count' ? 'item' : 'm'; $('tySymL').hidden = k !== 'count'; $('tyWL').hidden = $('tyDashL').hidden = k === 'count'; $('tyPhL').hidden = k === 'area';
    $('tyRwL').hidden = $('tyTopL').hidden = $('tyTopLenL').hidden = $('tyTopAngL').hidden = k !== 'len'; $('tyLookL').hidden = $('tyPrevL').hidden = k === 'count'; $('tyPsL').hidden = k === 'count' || !hat; $('tyMmL').hidden = $('tyTexL').hidden = k === 'count' || lk !== 'image'; preview(); }; sync();
  ['tyKind', 'tyLook', 'tyPs', 'tyW', 'tyDash'].forEach(id => $(id).onchange = sync); ['tyRw', 'tyMm', 'tyCol'].forEach(id => $(id).oninput = preview); texPrev = preview;
  let rawTex = null;
  const setTex = async src => { try { const im = src instanceof Blob ? await blobImage(src) : src; rawTex = im; const r = await straighten(im, { mm: K.num($('tyMm').value) || '' }); if (!r || !$('tyPrev')) return; if (r.mm) $('tyMm').value = r.mm;
      tex = { src: r.src, mm: K.num($('tyMm').value) || 600 }; if (r.clear) tex.clear = true; if (r.mh) tex.mh = r.mh; $('tyTexImg').src = tex.src; $('tyTexImg').hidden = false; $('tyTexFix').hidden = false; $('tyLook').value = 'image'; sync(); } catch (e) { toast('That picture could not be read. On the website, right-click it, choose Copy image, then paste it here (Ctrl+V).', 8000); } };
  const fromUrl = u => new Promise((res, rej) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = rej; im.src = u; }).then(setTex, () => toast('That website does not release its pictures to other sites. Right-click the picture, choose Copy image, then paste it here (Ctrl+V).', 9000));
  const dz = $('tyDrop'); dz.ondragover = e => { e.preventDefault(); dz.classList.add('over'); }; dz.ondragleave = () => dz.classList.remove('over');
  dz.ondrop = e => { e.preventDefault(); e.stopPropagation(); dz.classList.remove('over'); const f = [...(e.dataTransfer.files || [])].find(x => /^image\//.test(x.type)); if (f) return setTex(f); const html = e.dataTransfer.getData('text/html') || '', mm = html.match(/<img[^>]+src=["']([^"']+)/i), u = (mm && mm[1].replace(/&amp;/g, '&')) || e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain'); if (/^data:image\//.test(u || '')) return fetch(u).then(r => r.blob()).then(setTex); if (/^https?:/.test(u || '')) fromUrl(u); };
  const setTop = async im => { try { rawTop = im; const r = await straighten(im, { mm: (top || {}).mm || '', title: 'Straighten the top section', help: 'Drag the four corners onto <b>one bay of the top section</b>: corners 1 and 2 on the tips of two neighbouring arms, corners 3 and 4 where those arms meet the posts. Enter the bay width (post to post) and the arm length as the height (usually 300 to 600 mm).', clear: true }); if (!r || !$('tyPrev')) return;
      top = { src: r.src, mm: r.mm || (top || {}).mm || 2400 }; if (r.clear) top.clear = true; if (r.mh) $('tyTopLen').value = r.mh; if (!K.num($('tyTopLen').value)) { $('tyTopLen').value = 450; toast('Top section length set to 450 mm. Change it to suit.', 5000); } $('tyTopImg').src = top.src; $('tyTopImg').hidden = $('tyTopFix').hidden = $('tyTopDel').hidden = false; } catch (e) { toast('That picture could not be read.'); } };
  $('tyTopPick').onclick = e => { e.preventDefault(); $('tyTopFile').click(); }; $('tyTopFile').onchange = async () => { const f = $('tyTopFile').files[0]; if (f) setTop(await blobImage(f)); };
  $('tyTopFix').onclick = e => { e.preventDefault(); if (rawTop) return setTop(rawTop); if (top && top.src) { const im = new Image(); im.onload = () => setTop(im); im.src = top.src; } }; $('tyTopDel').onclick = e => { e.preventDefault(); top = null; rawTop = null; $('tyTopImg').hidden = $('tyTopFix').hidden = $('tyTopDel').hidden = true; };
  $('tyTexPick').onclick = e => { e.preventDefault(); $('tyTexFile').click(); }; $('tyTexFix').onclick = async e => { e.preventDefault(); if (rawTex) return setTex(rawTex); if (tex && tex.src) { const im = new Image(); im.onload = () => setTex(im); im.src = tex.src; } }; $('tyTexFile').onchange = () => { const f = $('tyTexFile').files[0]; if (f) setTex(f); };
  const onPaste = e => { if (!$('tyPrev')) return document.removeEventListener('paste', onPaste); const it = [...((e.clipboardData || {}).items || [])].find(i => /^image\//.test(i.type)); if (it) { e.preventDefault(); setTex(it.getAsFile()); } }; document.addEventListener('paste', onPaste);
  if ($('tyEye')) $('tyEye').onclick = async e => { e.preventDefault(); try { const r = await new window.EyeDropper().open(); $('tyCol').value = r.sRGBHex; $('tyCols').querySelectorAll('[data-col]').forEach(x => x.classList.remove('on')); preview(); } catch (_) { } };
  $('tyCols').querySelectorAll('[data-col]').forEach(b => b.onclick = e => { e.preventDefault(); $('tyCol').value = b.dataset.col; $('tyCols').querySelectorAll('[data-col]').forEach(x => x.classList.toggle('on', x === b)); preview(); });
  $('tyNo').onclick = closeModal;
  $('tyOk').onclick = () => { const n = read(); if ($('tyLook').value === 'image' && !n.tex) return toast('Add a sample image first, or choose another finish.');
    mark(); const i = s.types.findIndex(x => x.id === n.id); if (i < 0) s.types.push(n); else s.types[i] = n; s.objs.forEach(o => { if (o.type === n.id && o.t === 'sym') o.sym = n.sym; }); if (isNew) ED.cur[n.kind === 'count' ? 'count' : 'len'] = n.id; closeModal(); changed(); optsBar(); };
  if ($('tyDel')) $('tyDel').onclick = async () => { if (used && !(await confirmBox(`"${t.name}" is used by ${used} item${used === 1 ? '' : 's'} on this sheet. Delete the type and those items?`, 'Delete both'))) return; mark(); s.types = s.types.filter(x => x.id !== t.id); s.objs = s.objs.filter(o => o.type !== t.id); closeModal(); changed(); optsBar(); };
}
function sideSel() {
  const el = $('muPane'), o = selObj(), s = ED.sheet;
  if (!o) { el.innerHTML = '<p class="muted">Nothing is selected. Choose the Select tool and click an item on the sheet to change or delete it.</p>'; return; }
  const T = G.typeOf(s, o), m = (s.scale || {}).mPerPx, dp = s.dec == null ? 1 : s.dec; let h = '';
  const NAMES = { line: T && T.kind === 'area' ? 'Area' : 'Measured run', sym: K.SYMBOLS[o.sym] || 'Symbol', cam: 'CCTV camera ' + (o.n || ''), text: 'Text', arrow: 'Arrow', rect: 'Rectangle', ell: 'Circle or ellipse', cloud: 'Revision cloud', pen: 'Pen line', hl: 'Highlight', callout: 'Callout', bar: 'Scale bar' };
  h += `<h4>${esc(NAMES[o.t] || 'Item')}</h4>`;
  if (o.t === 'line') { const q = K.qtyOf(o, T, m), segs = K.segLens(o.closed ? [...o.pts, o.pts[0]] : o.pts); h += `<label class="mu-row">Type <select id="seType">${typesOf('len').map(x => `<option value="${x.id}" ${x.id === o.type ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
    <p><b>${q == null ? 'Set the scale to measure' : K.fmtQty(K.round(q, dp), dp, K.unitOf(T || {}))}</b>${T && T.kind !== 'area' && m && segs.length > 1 && !o.curve ? `<br><span class="muted small">${segs.map(d => K.fmtQty(K.round(d * m, dp), dp, 'm')).join(' + ')}</span>` : ''}${T && T.counted !== false && T.rate && q != null ? `<br>${K.money(K.round(q, dp) * T.rate)} at ${K.money(T.rate)} per ${K.unitOf(T)}` : ''}</p>
    ${T && T.kind !== 'area' ? `<label class="chk mu-row"><input type="checkbox" id="seClosed" ${o.closed ? 'checked' : ''}> Closed loop (joins back to the start)</label>` : ''}${T && (T.top || T.look === 'gate') ? `<label class="chk mu-row"><input type="checkbox" id="seFlip" ${o.flip ? 'checked' : ''}> ${T.look === 'gate' ? 'Gate swings the other way' : 'Top section leans the other way'}</label>` : ''}${o.pts.length > 2 ? `<label class="chk mu-row"><input type="checkbox" id="seCurve" ${o.curve ? 'checked' : ''}> Curved (bends smoothly through the points)</label>` : ''}<label class="chk mu-row"><input type="checkbox" id="seLab" ${o.nolab ? '' : 'checked'}> Show the measurement on this one</label>${o.lo ? '<div class="mu-row"><button class="btn2 sm" id="seLo">Put the label back beside the line</button></div>' : ''}<p class="muted small">Drag a point to adjust it. <b>To add a point,</b> drag one of the small round dots between points. <b>To remove a point,</b> double-click it. Drag the yellow dot to move the label.</p>`; }
  if (o.t === 'sym' && o.sym !== 'north') h += `<label class="mu-row">Type <select id="seType">${typesOf('count').map(x => `<option value="${x.id}" ${x.id === o.type ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label><label class="mu-row">Label <input id="seLabel" value="${esc(o.label || '')}" placeholder="optional, e.g. G1"></label>`;
  if (o.t === 'sym' && o.sym !== 'north') { const T = G.typeOf(s, o) || {}, d = K.photoSize({ ...T, sym: T.sym || o.sym }); h += `<h4>Size in matched photos</h4><div class="mu-row"><label>Height <input id="sePh" inputmode="decimal" value="${K.num(o.ph) || ''}" placeholder="${d.h}" style="width:56px"> m</label>${d.w ? `<label>Width <input id="sePw" inputmode="decimal" value="${K.num(o.pw) || ''}" placeholder="${d.w}" style="width:56px"> m</label>` : ''}</div><p class="muted small">This sets how big this one stands in a matched photo. Leave blank to use the type's size (shown in grey). The slider below only changes the symbol on the plan.</p>`; }
  if (o.t === 'sym') h += `<label class="mu-row">Size on the plan <input type="range" id="seSize" min="4" max="30" step="1" value="${o.size || 11}"></label><p class="muted small">Drag the yellow dot to turn it. <b>If it covers the line it sits on,</b> drag the small square beside it: the symbol moves aside, and a dot with a leader stays on the exact point.</p>${o.off ? '<div class="mu-row"><button class="btn2 sm" id="seOff">Put the symbol back on its point</button></div>' : ''}`;
  if (o.t === 'cam') h += `<div class="grid"><label>Camera number<input id="seN" value="${esc(o.n == null ? '' : o.n)}"></label><label>Angle of view °<input type="number" id="seFov" min="10" max="360" step="5" value="${o.fov == null ? 90 : o.fov}"></label><label>Range m<input type="number" id="seRange" min="1" step="1" value="${o.range || 15}"></label><label class="chk"><input type="checkbox" id="seShow" ${o.showRange !== false ? 'checked' : ''}> Show range and angle</label></div><p class="muted small">${m ? 'The coverage cone is drawn to scale.' : 'Set the scale and the cone will draw to its true range.'} Drag the yellow dot to aim it and set the range; drag the square to widen or narrow the view.</p>`;
  if (o.t === 'text') h += `<label>Text<textarea id="seText" rows="3">${esc(o.text)}</textarea></label><label class="mu-row">Size <input type="range" id="seSize" min="7" max="48" step="1" value="${o.size || 14}"></label><div class="mu-row"><label class="chk"><input type="checkbox" id="seBold" ${o.bold ? 'checked' : ''}> Bold</label><label class="chk"><input type="checkbox" id="seBg" ${o.bg !== false ? 'checked' : ''}> White backing</label><label class="chk"><input type="checkbox" id="seBox" ${o.box ? 'checked' : ''}> Border</label></div>`;
  if (o.t === 'callout') h += `<label class="mu-row">Turn the mark on the plan <input type="range" id="seMrot" min="-90" max="90" step="1" value="${Math.round((o.mrot || 0) * 180 / Math.PI)}"><span id="seMrotV" style="min-width:34px;text-align:right">${Math.round((o.mrot || 0) * 180 / Math.PI)}°</span></label><p class="muted small">Or drag the yellow dot above the dashed mark, to sit it square with a building drawn at an angle.</p><label class="mu-row">Tag on the plan <input id="seTag" value="${esc(o.tag || '')}" placeholder="e.g. A"></label><label>Label under the detail<input id="seLabel" value="${esc(o.label || '')}" placeholder="e.g. Detail A - Building B east elevation"></label><label class="mu-row">Shape <select id="seShape"><option value="rect" ${o.shape !== 'circ' ? 'selected' : ''}>Box</option><option value="circ" ${o.shape === 'circ' ? 'selected' : ''}>Circle</option></select></label>${o.inset && ED.imgs[o.id] ? `<label class="mu-row">Turn the detail <input type="range" id="seRot" min="-180" max="180" step="1" value="${Math.round((o.inset.rot || 0) * 180 / Math.PI)}"><span id="seRotV" style="min-width:34px;text-align:right">${Math.round((o.inset.rot || 0) * 180 / Math.PI)}°</span></label><div class="mu-row"><button class="btn2 sm" id="seRotL">⟲ 90°</button><button class="btn2 sm" id="seRotR">⟳ 90°</button><button class="btn2 sm" id="seRot0">Straight</button></div>` : ''}<div class="mu-row"><button class="btn2 sm" id="seInset">${o.inset ? 'Replace the detail picture' : 'Choose the detail picture'}</button></div><p class="muted small">Drag the detail to move it: the mark on the plan stays where it is and the leader line follows. Drag the mark itself to move that. Drag the detail's corner to resize it. Drag the yellow dot above it to turn it (it clicks into place at each quarter turn; hold Shift for 15° steps).</p>`;
  if (['rect', 'ell'].includes(o.t)) h += `<label class="chk mu-row"><input type="checkbox" id="seFill" ${o.fill ? 'checked' : ''}> Tinted fill</label>`;
  if (o.col !== undefined && o.t !== 'sym') h += `<div class="mu-row"><span class="mu-sw" id="seCols">${COLS.map(x => `<button data-col="${x}" class="${x === o.col ? 'on' : ''}" style="background:${x}"></button>`).join('')}</span></div>`;
  if (['arrow', 'rect', 'ell', 'cloud', 'pen'].includes(o.t)) h += `<label class="mu-row">Weight <select id="seW">${[1.5, 2.5, 4, 6].map(w => `<option value="${w}" ${w == (o.w || 2.5) ? 'selected' : ''}>${{ 1.5: 'Fine', 2.5: 'Medium', 4: 'Heavy', 6: 'Extra heavy' }[w]}</option>`).join('')}</select></label>`;
  if (o.t === 'callout') h += photoPanel(o);
  h += `<div class="mu-row"><button class="btn2 sm" id="seFront">Bring to front</button><button class="btn2 sm" id="seDup">Duplicate</button><button class="btn2 sm" id="seDel">Delete</button></div>`;
  el.innerHTML = h;
  const set = (id, ev, fn) => { if ($(id)) $(id)[ev] = () => { mark(); fn($(id)); changed(true); }; };
  set('seType', 'onchange', i => { o.type = i.value; if (o.t === 'sym') o.sym = (s.types.find(x => x.id === o.type) || {}).sym || o.sym; side(); }); set('seClosed', 'onchange', i => { o.closed = i.checked; side(); }); set('seOff', 'onclick', () => { delete o.off; side(); }); set('sePh', 'onchange', i => { if (K.num(i.value) > 0) o.ph = K.num(i.value); else delete o.ph; }); set('sePw', 'onchange', i => { if (K.num(i.value) > 0) o.pw = K.num(i.value); else delete o.pw; }); set('seLo', 'onclick', () => { delete o.lo; side(); }); set('seFlip', 'onchange', i => { if (i.checked) o.flip = true; else delete o.flip; side(); }); set('seCurve', 'onchange', i => { if (i.checked) o.curve = true; else delete o.curve; side(); }); set('seLab', 'onchange', i => { if (i.checked) delete o.nolab; else o.nolab = true; side(); });
  set('seLabel', 'onchange', i => o.label = i.value.trim()); set('seTag', 'onchange', i => o.tag = i.value.trim()); set('seShape', 'onchange', i => o.shape = i.value); set('seFill', 'onchange', i => o.fill = i.checked);
  set('seN', 'onchange', i => o.n = i.value.trim()); set('seFov', 'onchange', i => o.fov = Math.max(10, Math.min(360, +i.value || 90))); set('seRange', 'onchange', i => o.range = Math.max(1, +i.value || 15)); set('seShow', 'onchange', i => o.showRange = i.checked);
  set('seText', 'onchange', i => o.text = i.value); set('seBold', 'onchange', i => o.bold = i.checked); set('seBg', 'onchange', i => o.bg = i.checked); set('seBox', 'onchange', i => o.box = i.checked); set('seW', 'onchange', i => o.w = +i.value);
  if ($('seSize')) { let first = true; $('seSize').oninput = () => { if (first) { mark(); first = false; } o.size = +$('seSize').value; ED.dirty = true; saveSoon(); draw(); }; }
  if ($('seCols')) $('seCols').querySelectorAll('[data-col]').forEach(b => b.onclick = () => { mark(); o.col = b.dataset.col; changed(); });
  if ($('seMrot')) { let first = true; $('seMrot').oninput = () => { if (first) { mark(); first = false; } o.mrot = +$('seMrot').value * Math.PI / 180; $('seMrotV').textContent = $('seMrot').value + '°'; ED.dirty = true; saveSoon(); draw(); }; }
  if ($('seRot')) { const turn = (deg, live) => { const im = ED.imgs[o.id]; if (!im) return; let r = ((deg + 180) % 360 + 360) % 360 - 180; if (r === -180 && deg > 0) r = 180; o.inset = G.insetTurn(o.inset, im, r * Math.PI / 180); if (live) { $('seRotV').textContent = Math.round(r) + '°'; ED.dirty = true; saveSoon(); draw(); } else changed(); }, now = () => Math.round((o.inset.rot || 0) * 180 / Math.PI);
    let first = true; $('seRot').oninput = () => { if (first) { mark(); first = false; } turn(+$('seRot').value, true); }; $('seRotL').onclick = () => { mark(); turn(now() - 90); }; $('seRotR').onclick = () => { mark(); turn(now() + 90); }; $('seRot0').onclick = () => { mark(); turn(0); }; }
  if ($('seInset')) $('seInset').onclick = () => chooseInset(o);
  if (o.t === 'callout') photoWire(o);
  $('seFront').onclick = () => { mark(); s.objs = [...s.objs.filter(x => x !== o), o]; changed(); }; $('seDup').onclick = dupSel; $('seDel').onclick = removeSel;
}

/* ================================================================ a photo matched to the plan: runs drawn on the plan stand up in the photo ================================================================ */
const PH_STEP = ['Point 1 of 4: click a spot on the PLAN that you can also see on the ground in the photo (a kerb corner, a gate post base, the end of a road marking).', 'Now click that same spot on the PHOTO.'];
function startPhotoMatch(o) { finishDraft(true); ED.mode = { photo: o.id, kind: 'match', pl: [], ph: [] }; ED.sel = o.id; ED.side = 'sel'; cursor(); side(); hint(PH_STEP[0]); draw(); }
function startPhotoArea(o) { finishDraft(true); ED.mode = { photo: o.id, kind: 'area' }; ED.side = 'sel'; cursor(); side(); hint('On the PLAN, click round the part of the fence you want to show in the photo. Click the first point again (or double-click) to close the outline.'); draw(); }
function startPhotoDraw(o) { finishDraft(true); ED.mode = { photo: o.id, kind: 'draw' }; if (ED.cur.curve == null) ED.cur.curve = true; ED.side = 'sel'; cursor(); side(); hint('On the PHOTO, click along the line where it meets the ground. Double-click (or press Enter) to finish. It is added to the plan as a measured run.'); draw(); }
function startPhotoHeight(o) { finishDraft(true); ED.mode = { photo: o.id, kind: 'height', foot: null }; cursor(); side(); hint('On the photo, click the FOOT of something whose height you know (a fence post, a gate, a door), where it meets the ground.'); draw(); }
function downPhoto(p) {
  const M = ED.mode, o = ED.sheet.objs.find(x => x.id === M.photo), im = o && ED.imgs[o.id]; if (!o || !o.inset || !im) return endMode();
  const I = o.inset, inside = p[0] >= I.x && p[0] <= I.x + I.w && p[1] >= I.y && p[1] <= I.y + I.h, map = G.insetMap(I, im);
  if (M.kind === 'area') { const d = ED.draft; if (!d) ED.draft = { pts: [p], hover: p, col: '#12b76a', parea: o.id, close: true, crop: '-' }; else { if ((d.pts.length > 2 && K.dist(d.pts[0], p) < 10 / ED.view.k) || K.dist(d.pts[d.pts.length - 1], p) < 3 / ED.view.k) return finishDraft(); d.pts.push(p); } draw(); return; }
  if (M.kind === 'draw') { if (!inside) return toast('Click on the photo. The line is added to the plan for you.'); const P = G.photoMatch(o, ED.sheet, im), T = curType('len'); if (!P) return endMode(); if (!T || T.kind === 'area') return toast('Choose a line type (not an area) in the panel first.');
    if (!K.photoToPlan(P.H, P.hz, map.toPhoto(p), P.ground, Math.max(6, map.ih * .012))) return toast('That point is on or above the horizon, or too close to it to place. Click on the ground, nearer the camera.', 6000);
    const d = ED.draft; if (!d) ED.draft = { pts: [p], hover: p, col: T.col, pdraw: o.id, crop: '-', curve: !!ED.cur.curve }; else { if (K.dist(d.pts[d.pts.length - 1], p) < 3 / ED.view.k) return finishDraft(); d.pts.push(p); } side(); draw(); return; }
  if (M.kind === 'height') { if (!inside) return toast('Click on the photo.'); const q = map.toPhoto(p); if (!M.foot) { M.foot = q; hint('Now click the TOP of the same thing.'); draw(); return; }
    const P = G.photoMatch(o, ED.sheet, im), foot = M.foot; modal(`<h2>How tall is it?</h2><label class="f">Height in metres<input id="phH" inputmode="decimal" placeholder="e.g. 1.8"></label><div class="act"><button class="btn2" id="phNo">Cancel</button><button class="btn2 go" id="phOk">Set</button></div>`); setTimeout(() => $('phH') && $('phH').focus(), 60);
    $('phNo').onclick = () => { closeModal(); endMode(); }; $('phOk').onclick = () => { const h = K.num($('phH').value), hc = P ? K.camHeight(P.hz, foot, q, h) : 0; if (!(h > 0)) return toast('Enter the height'); if (!(hc > .2 && hc < 200)) { closeModal(); endMode(); return toast('That did not work out. The top must be above the foot, and neither can sit on the horizon. Try again.', 7000); } mark(); o.match.hc = K.round(hc, 2); closeModal(); endMode(); changed(); toast(`Camera height set to ${K.fmtQty(hc, 2)} m. Fence heights on this photo now follow it.`, 6000); };
    $('phH').onkeydown = e => { if (e.key === 'Enter') $('phOk').click(); }; return; }
  const onPlan = M.pl.length === M.ph.length;   // pairs: plan first, then photo
  if (onPlan) { if (inside) return toast('That is the photo. Click the point on the plan first.'); M.pl.push(K.round(p[0], 1), K.round(p[1], 1)); hint(PH_STEP[1]); draw(); return; }
  if (!inside) return toast('Click the same point on the photo.'); const q = map.toPhoto(p); M.ph.push(K.round(q[0], 1), K.round(q[1], 1)); const n = M.ph.length / 2;
  if (n < 4) { hint(`Point ${n + 1} of 4: click the next spot on the PLAN. Spread the four points wide, and keep them off one straight line.`); draw(); return; }
  const pl = [0, 1, 2, 3].map(i => [M.pl[i * 2], M.pl[i * 2 + 1]]), ph = [0, 1, 2, 3].map(i => [M.ph[i * 2], M.ph[i * 2 + 1]]), H = K.solveH(pl, ph);
  if (!H || !K.horizon(H)) { M.pl = []; M.ph = []; hint(PH_STEP[0]); draw(); return toast('Those four points will not work: three of them are in a straight line, or two are the same. Pick four again, spread wide.', 8000); }
  mark(); o.match = { pl: M.pl, ph: M.ph }; endMode(); ED.sel = o.id; ED.side = 'sel'; changed();
  toast('Matched. Fence runs drawn on the plan now stand up in this photo. Check the camera height under Selected.', 7000);
}
function photoPanel(o) {
  const im = ED.imgs[o.id], M = ED.mode && ED.mode.photo === o.id ? ED.mode : null, s = ED.sheet; if (!o.inset || !im) return '';
  if (M) return `<h4>${M.kind === 'match' ? 'Matching the photo to the plan' : M.kind === 'draw' ? 'Drawing on the photo' : M.kind === 'area' ? 'Choosing what shows in the photo' : 'Camera height from a known height'}</h4><p class="muted small">${M.kind === 'draw' ? 'Click along the line in the photo, <b>where it meets the ground</b> (the foot of a fence, the kerb edge). Double-click to finish; it is added to the plan as a measured run and you can draw another. Close to the camera it is accurate; towards the horizon it gets rough.' : M.kind === 'area' ? 'On the plan, click round the part of the fence to show. Close the outline by clicking its first point again.' : M.kind === 'match' ? `Pick four spots on the ground that show in both. Click each on the plan (blue), then on the photo (green). ${M.ph.length / 2} of 4 done.` : 'Click the foot, then the top, of something of known height in the photo.'} Scroll to zoom; hold Space and drag to move around.</p>${M.kind === 'draw' ? `<label class="mu-row">Line type <select id="pdType">${typesOf('len').filter(x => x.kind !== 'area').map(x => `<option value="${x.id}" ${x.id === (curType('len') || {}).id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label><label class="chk mu-row"><input type="checkbox" id="pdCurve" ${ED.cur.curve ? 'checked' : ''}> Curved (bends smoothly through the points)</label>` : ''}<div class="mu-row">${M.kind === 'draw' && ED.draft && ED.draft.pdraw && ED.draft.pts.length > 1 ? '<button class="btn2 go" id="pdFin">Finish this line</button>' : ''}<button class="btn2" id="phCancel">${M.kind === 'draw' ? 'Done drawing' : 'Cancel'}</button></div>`;
  const P = G.photoMatch(o, s, im);
  if (!P) return `<h4>Show the fence in this photo</h4><p class="muted small">If this detail is a photo of the site, match it to the plan with four ground points. Fence runs drawn on the plan then appear in the photo, standing at their height.</p><div class="mu-row"><button class="btn2" id="phMatch">⌖ Match the photo to the plan</button></div>`;
  const used = s.types.filter(t => t.kind !== 'area' && s.objs.some(x => (x.t === 'line' || x.t === 'sym' || x.t === 'cam') && x.type === t.id)), isGate = t => t.kind === 'count' && !!K.photoSize(t).w;
  return `<h4>Fence in this photo</h4><p class="muted small">Matched to the plan by four points. <b>To adjust one point, drag its numbered dot</b> (blue on the plan, green on the photo); the others stay put. Runs drawn on the plan stand up here. Estimates only: it assumes flat ground and a camera held about level, and is best inside the four points.</p>
    <label class="mu-row">Camera height above ground <input id="phHc" inputmode="decimal" value="${P.hc}" style="max-width:70px"> m</label><p class="muted small">${K.num((o.match || {}).hc) > 0 ? 'Set by you.' : P.found ? 'Worked out from your four points. Change it if the fence looks too tall or too short.' : 'Taken as eye level. Change it, or set it from something of known height, if the fence looks wrong.'}</p>
    <div class="mu-row"><button class="btn2 sm go" id="phDraw" title="Click along a line in the photo and it is added to the plan">✎ Draw on the photo</button><button class="btn2 sm" id="phRef">Set from a known height</button><button class="btn2 sm" id="phRedo">Pick the four points again</button><button class="btn2 sm" id="phOff">Remove</button></div>
    ${used.length ? `<table class="mu-qty"><thead><tr><th></th><th>Item</th><th>Show</th><th class="r">Height m</th><th class="r">Width m</th></tr></thead><tbody>${used.map(t => `<tr><td>${swatchHtml(t)}</td><td>${esc(t.name)}</td><td><input type="checkbox" data-pshow="${t.id}" ${(o.match.off || []).includes(t.id) ? '' : 'checked'}></td><td class="r"><input data-ph="${t.id}" inputmode="decimal" value="${K.num(t.ph) || ''}" placeholder="${t.kind === 'count' ? K.photoSize(t).h : 'flat'}" style="width:48px"></td><td class="r">${isGate(t) ? `<input data-pw="${t.id}" inputmode="decimal" value="${K.num(t.pw) || ''}" placeholder="${K.photoSize(t).w}" style="width:48px">` : ''}</td></tr>`).join('')}</tbody></table><p class="muted small">Set a height (for example 2.4) and the whole run lifts together; leave a run's height blank to show only the line on the ground. Gates, bollards, card readers and cameras placed on the plan stand up here too: the grey figures are their usual sizes, and a gate faces the way its symbol is turned on the plan. Untick Show to leave an item out of this photo.</p>` : '<p class="note">Draw a fence run on the plan with Measure, or place gates and other symbols, and they will appear here.</p>'}
    <h4>How much of the fence shows</h4><p class="muted small">${(o.match.areas || []).length ? `<b>Only the runs inside ${o.match.areas.length === 1 ? 'the outline' : 'the ' + o.match.areas.length + ' outlines'} on the plan show in this photo</b> (drawn in green while this callout is selected).` : 'Every run shows at present. To show only part, such as the fence at the front, trace an outline round that part on the plan.'}</p>
    <div class="mu-row"><button class="btn2 sm" id="phArea">✂ ${(o.match.areas || []).length ? 'Add another outline' : 'Trace the part to show'}</button>${(o.match.areas || []).length ? '<button class="btn2 sm" id="phAreaOff">Show every run again</button>' : ''}</div>`;
}
function photoWire(o) {
  const on = (id, fn) => { if ($(id)) $(id).onclick = fn; };
  on('phMatch', () => startPhotoMatch(o)); on('phRedo', () => startPhotoMatch(o)); on('phRef', () => startPhotoHeight(o)); on('phCancel', endMode);
  on('phOff', () => { mark(); delete o.match; changed(); }); on('phArea', () => startPhotoArea(o)); on('phDraw', () => startPhotoDraw(o)); if ($('pdType')) $('pdType').onchange = () => { ED.cur.len = $('pdType').value; if (ED.draft && ED.draft.pdraw) ED.draft.col = (curType('len') || {}).col; draw(); }; if ($('pdCurve')) $('pdCurve').onchange = () => { ED.cur.curve = $('pdCurve').checked; if (ED.draft && ED.draft.pdraw) ED.draft.curve = ED.cur.curve; draw(); }; on('pdFin', () => finishDraft()); on('phAreaOff', () => { mark(); delete o.match.areas; changed(); });
  $('muPane').querySelectorAll('[data-pshow]').forEach(i => i.onchange = () => { mark(); const off = new Set(o.match.off || []); i.checked ? off.delete(i.dataset.pshow) : off.add(i.dataset.pshow); o.match.off = [...off]; changed(); });
  if ($('phHc')) $('phHc').onchange = () => { const v = K.num($('phHc').value); mark(); if (v > 0) o.match.hc = v; else delete o.match.hc; changed(); };
  $('muPane').querySelectorAll('[data-pw]').forEach(i => i.onchange = () => { const t = ED.sheet.types.find(x => x.id === i.dataset.pw); if (!t) return; mark(); t.pw = K.num(i.value); changed(); });
  $('muPane').querySelectorAll('[data-ph]').forEach(i => i.onchange = () => { const t = ED.sheet.types.find(x => x.id === i.dataset.ph); if (!t) return; mark(); t.ph = K.num(i.value); changed(); });
}

/* ================================================================ callouts: an enlarged crop of another drawing or photo ================================================================ */
async function newCallout(o) {
  const n = ED.sheet.objs.filter(x => x.t === 'callout').length, L = String.fromCharCode(65 + (n % 26)); o.tag = L; o.label = 'Detail ' + L; const a = o.a, b = o.b; o.a = [Math.min(a[0], b[0]), Math.min(a[1], b[1])]; o.b = [Math.max(a[0], b[0]), Math.max(a[1], b[1])]; addObj(o);
  toast('Now choose the drawing or photo to enlarge for this callout.', 4000); await chooseInset(o);
}
async function chooseInset(o) {
  const f = await pickFile(); if (!f || !ED) return; const pic = await fileToPicture(f); if (!pic || !ED) return;
  const crop = await cropDialog(pic); if (!crop || !ED) return;
  const u = G.unit(ED.sheet), x0 = Math.min(o.a[0], o.b[0]), x1 = Math.max(o.a[0], o.b[0]), y0 = Math.min(o.a[1], o.b[1]), base = ED.sheet.layers[0] || { w: 1400 };
  mark(); delete o.match; if (o.inset && o.inset.rot) o.inset = { ...o.inset, rot: 0 }; const w = o.inset ? o.inset.w : Math.max(260 * u, Math.min(base.w * .3, (x1 - x0) * 3)), h = w * crop.h / crop.w;
  o.inset = { x: o.inset ? o.inset.x : Math.min(x1 + 60 * u, Math.max(0, base.w - w - 10 * u)), y: o.inset ? o.inset.y : Math.max(10 * u, y0 - h - 50 * u), w, h };
  ED.imgs[o.id] = await blobImage(crop.blob); const path = `projects/${S.project.id}/plans/markup/${ED.sheet.id}/${o.id}-${uid().slice(0, 4)}.${/png/.test(crop.blob.type) ? 'png' : 'jpg'}`; o.inset.path = path;
  upload(path, crop.blob, url => { if (o.inset) o.inset.url = url; }); ED.sel = o.id; ED.side = 'sel'; changed();
}
// drag a box on the picture; returns the cropped part as its own picture
function cropDialog(pic) {
  return new Promise(async res => {
    const im = await blobImage(pic.blob);
    modal(`<h2>Crop the part to enlarge</h2><p class="muted small">Turn the picture if it sits at an angle, then drag a box round the part you want. Leave the box off to use the whole picture.</p><div class="mu-row" style="display:flex;gap:8px;align-items:center;margin:6px 0"><span>Turn</span><input type="range" id="crRot" min="-180" max="180" step="0.5" value="0" style="flex:1"><span id="crRotV" style="min-width:44px;text-align:right">0°</span><button class="btn2 sm" id="crL">⟲ 90°</button><button class="btn2 sm" id="crR">⟳ 90°</button></div><div class="mu-crop" id="muCrop"><canvas id="muCropC"></canvas></div><div class="act"><button class="btn2" id="crNo">Cancel</button><button class="btn2 go" id="crOk">Use this part</button></div>`, true);
    const c = $('muCropC'), wrap = $('muCrop'), maxW = Math.min(1100, wrap.clientWidth || 800), maxH = Math.max(260, innerHeight * .52), cx = c.getContext('2d'); let r = null, d0 = null, rot = 0, k = 1, RW = pic.w, RH = pic.h;
    const lay = () => { const cs = Math.abs(Math.cos(rot)), sn = Math.abs(Math.sin(rot)); RW = pic.w * cs + pic.h * sn; RH = pic.w * sn + pic.h * cs; k = Math.min(maxW / RW, maxH / RH); c.width = Math.round(RW * k); c.height = Math.round(RH * k); r = null; paint(); };   // the canvas holds the whole turned picture
    const paint = () => { cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height); cx.translate(c.width / 2, c.height / 2); cx.rotate(rot); cx.drawImage(im, -pic.w * k / 2, -pic.h * k / 2, pic.w * k, pic.h * k); cx.setTransform(1, 0, 0, 1, 0, 0); if (r) { cx.fillStyle = 'rgba(1,28,53,.45)'; cx.beginPath(); cx.rect(0, 0, c.width, c.height); cx.rect(r[0], r[1], r[2], r[3]); cx.fill('evenodd'); cx.strokeStyle = '#d92d20'; cx.lineWidth = 2; cx.strokeRect(r[0], r[1], r[2], r[3]); } }; lay();
    const setRot = deg => { let d = ((deg + 180) % 360 + 360) % 360 - 180; if (d === -180 && deg > 0) d = 180; rot = d * Math.PI / 180; $('crRot').value = d; $('crRotV').textContent = (Math.round(d * 10) / 10) + '°'; lay(); };
    $('crRot').oninput = () => setRot(+$('crRot').value); $('crL').onclick = () => setRot(+$('crRot').value - 90); $('crR').onclick = () => setRot(+$('crRot').value + 90);
    const at = e => { const b = c.getBoundingClientRect(); return [Math.max(0, Math.min(c.width, (e.clientX - b.left) * c.width / b.width)), Math.max(0, Math.min(c.height, (e.clientY - b.top) * c.height / b.height))]; };
    c.onpointerdown = e => { c.setPointerCapture(e.pointerId); d0 = at(e); r = null; }; c.onpointermove = e => { if (!d0) return; const p = at(e); r = [Math.min(d0[0], p[0]), Math.min(d0[1], p[1]), Math.abs(p[0] - d0[0]), Math.abs(p[1] - d0[1])]; paint(); }; c.onpointerup = () => { d0 = null; if (r && (r[2] < 8 || r[3] < 8)) { r = null; paint(); } };
    $('crNo').onclick = () => { closeModal(); res(null); };
    $('crOk').onclick = async () => { const q = r ? r.map(v => v / k) : [0, 0, RW, RH], s = Math.min(1, 2400 / Math.max(q[2], q[3])), o = document.createElement('canvas'); o.width = Math.max(1, Math.round(q[2] * s)); o.height = Math.max(1, Math.round(q[3] * s)); const ox = o.getContext('2d'); ox.fillStyle = '#fff'; ox.fillRect(0, 0, o.width, o.height); ox.imageSmoothingQuality = 'high'; ox.scale(s, s); ox.translate(-q[0], -q[1]); ox.translate(RW / 2, RH / 2); ox.rotate(rot); ox.drawImage(im, -pic.w / 2, -pic.h / 2);
      let blob = await canvasBlob(o, /png/.test(pic.blob.type) ? 'image/png' : 'image/jpeg', .92); if (blob.size > 6e6) blob = await canvasBlob(o, 'image/jpeg', .9); closeModal(); res({ blob, w: o.width, h: o.height }); };
  });
}

/* ================================================================ export ================================================================ */
function exportDialog() {
  const s = ED.sheet, sc = K.schedule(s), hasRates = sc.total > 0;
  modal(`<h2>Export</h2><p class="muted small">An A3 landscape page with the drawing, a legend and the title strip. File name: <b>${esc(K.fileName(s, 'pdf'))}</b></p>
    <div class="grid"><label class="f">Show<select id="exView"><option value="all">The whole sheet</option><option value="view">Only what is on screen now</option></select></label>
    <label class="f">Legend<select id="exLeg"><option value="qty">Quantities only</option>${hasRates ? '<option value="cost">Quantities with rates and totals</option>' : ''}<option value="none">No legend</option></select></label></div>
    ${hasRates ? '<p class="note">Rates and totals print only if you choose them above. Check who the file is going to before sending costs.</p>' : ''}
    <div class="act"><button class="btn2" id="exNo">Cancel</button><button class="btn2" id="exPng">PNG picture</button><button class="btn2 go" id="exPdf">PDF</button></div>`);
  $('exNo').onclick = closeModal;
  const go = async kind => { const leg = $('exLeg').value, v = $('exView').value; closeModal(); const b = busy('Building the page…');
    try { const W = isMobile() ? 3307 : 4961, H = isMobile() ? 2339 : 3508, c = document.createElement('canvas'); c.width = W; c.height = H;   // A3 at 300 dots per inch (200 on a phone)
      let logo = null; try { logo = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = 'img/resero-white.png'; }); } catch (e) {}
      const view = v === 'view' ? [...toS(0, 0), ...toS(ED.cv.width / ED.dpr, ED.cv.height / ED.dpr)] : null;
      G.page(c, s, ED.imgs, { withCost: leg === 'cost', legend: leg !== 'none', view, logo });
      if (kind === 'png') { deliver(await canvasBlob(c, 'image/png'), K.fileName(s, 'png'), 'Markup picture'); return; }
      if (!window.PDFLib) await loadScript('lib/pdf-lib.min.js'); const P = window.PDFLib, doc = await P.PDFDocument.create(), jpg = await doc.embedJpg(await (await canvasBlob(c, 'image/jpeg', .93)).arrayBuffer()), pg = doc.addPage([1190.55, 841.89]); pg.drawImage(jpg, { x: 0, y: 0, width: 1190.55, height: 841.89 }); doc.setTitle(K.fileName(s, 'pdf').replace(/\.pdf$/, '')); doc.setAuthor('Resero Property');
      deliver(new Blob([await doc.save()], { type: 'application/pdf' }), K.fileName(s, 'pdf'), 'Markup PDF');
    } catch (e) { console.warn(e); toast('The export did not finish: ' + (e.message || e), 7000); } finally { b.done(); } };
  $('exPng').onclick = () => go('png'); $('exPdf').onclick = () => go('pdf');
}
async function exportXlsx(withCost) {
  try { if (!window.XLSX) await loadScript('lib/xlsx.bundle.js'); const Xl = window.XLSX, rows = K.scheduleRows(ED.sheet, withCost), ws = Xl.utils.aoa_to_sheet(rows); ws['!cols'] = [40, 12, 8, 34, 12, 14, 16].map(w => ({ wch: w })); const wb = Xl.utils.book_new(); Xl.utils.book_append_sheet(wb, ws, 'Schedule');
    deliver(new Blob([Xl.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), K.fileName(ED.sheet, 'xlsx', 'schedule'), 'Schedule');
  } catch (e) { toast('The spreadsheet could not be made: ' + (e.message || e), 6000); }
}
export const _ed = () => ED;   // for the automated checks
