// Markup tool: CAD drawings (DWG and DXF). The file is read in the browser, flattened to plain line work per drawing layer and kept
// as a compact file beside the sheet. Because a CAD drawing is at real size, the scale comes with it, lines stay sharp at any
// zoom, drawing layers can be switched on and off, and measured runs can snap to the real corners.
// Reading uses LibreDWG (GPL-3.0), kept as a separate, unmodified component in lib/libredwg and loaded only when a CAD file is opened.

const UNIT_MM = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 14: 100 };   // drawing units to millimetres (inches, feet, mm, cm, m, dm); unitless is taken as mm
let LIB = null;
async function lib() {
  if (!LIB) { const M = await import('../lib/libredwg/dist/libredwg-web.js'); LIB = { M, inst: await M.LibreDwg.create(new URL('../lib/libredwg/wasm', import.meta.url).href) }; }
  return LIB;
}
export const isCad = file => /\.(dwg|dxf)$/i.test(file.name || '');
// Reads a DWG or DXF file into the library's database object (layers, blocks, entities).
export async function readFile(file) {
  const { M, inst } = await lib(), dxf = /\.dxf$/i.test(file.name), buf = await file.arrayBuffer();
  const ptr = inst.dwg_read_data(buf, dxf ? M.Dwg_File_Type.DXF : M.Dwg_File_Type.DWG); if (!ptr) throw new Error('the file could not be read');
  try { return inst.convert(ptr); } finally { try { inst.dwg_free(ptr); } catch (e) {} }
}

/* ---------- flatten: every line, arc, polyline and block becomes straight segments, grouped by drawing layer ---------- */
const mulM = (a, b) => [a[0] * b[0] + a[1] * b[3], a[0] * b[1] + a[1] * b[4], a[0] * b[2] + a[1] * b[5] + a[2], a[3] * b[0] + a[4] * b[3], a[3] * b[1] + a[4] * b[4], a[3] * b[2] + a[4] * b[5] + a[5]];
const tf = (m, x, y) => [m[0] * x + m[1] * y + m[2], m[3] * x + m[4] * y + m[5]];
function arcPts(cx, cy, r, a0, a1, ccw = true) { let d = a1 - a0; if (ccw) { while (d <= 1e-9) d += 2 * Math.PI; } else { while (d >= -1e-9) d -= 2 * Math.PI; } const n = Math.max(4, Math.ceil(Math.abs(d) / (Math.PI / 24))), P = []; for (let i = 0; i <= n; i++) { const a = a0 + d * i / n; P.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return P; }
// a polyline corner-to-corner arc given by its "bulge" (the tangent of a quarter of the arc's angle)
function bulgePts(a, b, bulge) { const dx = b[0] - a[0], dy = b[1] - a[1], c = Math.hypot(dx, dy); if (c < 1e-9) return [b]; const th = 4 * Math.atan(bulge), r = c / (2 * Math.sin(th / 2)), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, h = r * Math.cos(th / 2), cx = mx - dy / c * h, cy = my + dx / c * h, a0 = Math.atan2(a[1] - cy, a[0] - cx); const n = Math.max(2, Math.ceil(Math.abs(th) / (Math.PI / 24))), P = []; for (let i = 1; i <= n; i++) { const an = a0 + th * i / n; P.push([cx + Math.abs(r) * Math.cos(an), cy + Math.abs(r) * Math.sin(an)]); } return P; }
// a point on a B-spline (de Boor)
function splinePts(e) {
  const C = (e.controlPoints || []).map(p => [p.x, p.y]), K = e.knots || [], d = e.degree || 3; if (C.length < 2) return (e.fitPoints || []).map(p => [p.x, p.y]);
  if (K.length < C.length + d + 1) return C; const lo = K[d], hi = K[C.length], n = Math.max(12, C.length * 6), P = [];
  for (let s = 0; s <= n; s++) { const t = Math.min(hi - 1e-9 * (hi - lo), lo + (hi - lo) * s / n); let k = d; while (k < C.length - 1 && K[k + 1] <= t) k++; const D = []; for (let j = 0; j <= d; j++) D.push(C[j + k - d].slice());
    for (let r = 1; r <= d; r++) for (let j = d; j >= r; j--) { const i = j + k - d, den = K[i + d - r + 1] - K[i], al = den ? (t - K[i]) / den : 0; D[j] = [(1 - al) * D[j - 1][0] + al * D[j][0], (1 - al) * D[j - 1][1] + al * D[j][1]]; } P.push(D[d]); }
  return P;
}
// the words of a multi-line text object without its formatting codes
export function plainText(t) { return String(t || '').replace(/\\P/g, '\n').replace(/\\[fFHhCcTtQqWwAaLlOoKkpS][^;\\]*;/g, '').replace(/\\[LlOoKk]/g, '').replace(/\\~/g, ' ').replace(/[{}]/g, '').replace(/\\\\/g, '\\').replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').trim(); }
// db: the library's database. Returns {layers: [{n, off, segs: [x1,y1,x2,y2,...]}], texts: [{x,y,h,rot,t,n,al}], unit: mm per drawing unit}
export function flatten(db) {
  const blocks = {}; let model = null; ((db.tables.BLOCK_RECORD || {}).entries || []).forEach(b => { blocks[b.name] = b; if (/^\*model_space$/i.test(b.name)) model = b; });
  const LD = {}; ((db.tables.LAYER || {}).entries || []).forEach(l => LD[l.name] = l);
  const by = {}, texts = [], seg = (L, a, b) => { (by[L] || (by[L] = [])).push(a[0], a[1], b[0], b[1]); }, poly = (L, P) => { for (let i = 1; i < P.length; i++) seg(L, P[i - 1], P[i]); };
  const mirror = e => e.extrusionDirection && e.extrusionDirection.z < 0 ? -1 : 1;
  const walk = (ents, m, depth, inherit) => {
    for (const e of ents || []) {
      if (!e || e.isVisible === false) continue; const L = (e.layer === '0' || !e.layer) && inherit ? inherit : (e.layer || '0'), t = e.type, T = P => P.map(p => tf(m, p[0], p[1]));
      if (t === 'LINE') seg(L, tf(m, e.startPoint.x, e.startPoint.y), tf(m, e.endPoint.x, e.endPoint.y));
      else if (t === 'LWPOLYLINE' || t === 'POLYLINE' || t === 'POLYLINE2D') { const V = e.vertices || []; if (V.length < 2) continue; const s = mirror(e), closed = !!((e.flag || 0) & 1), P = [[V[0].x * s, V[0].y]]; const n = closed ? V.length : V.length - 1;
        for (let i = 0; i < n; i++) { const a = V[i], b = V[(i + 1) % V.length], B = [b.x * s, b.y]; if (a.bulge) P.push(...bulgePts([a.x * s, a.y], B, a.bulge * s)); else P.push(B); } poly(L, T(P)); }
      else if (t === 'ARC' || t === 'CIRCLE') { const s = mirror(e), full = t === 'CIRCLE'; let P = arcPts(e.center.x, e.center.y, e.radius, full ? 0 : e.startAngle, full ? 2 * Math.PI : e.endAngle); if (s < 0) P = P.map(p => [-p[0], p[1]]); poly(L, T(P)); }
      else if (t === 'ELLIPSE') { const ax = e.majorAxisEndPoint, a = Math.hypot(ax.x, ax.y), b = a * (e.axisRatio || 1), rot = Math.atan2(ax.y, ax.x), c = Math.cos(rot), s = Math.sin(rot); let a0 = e.startAngle || 0, a1 = e.endAngle == null ? 2 * Math.PI : e.endAngle; if (a1 <= a0) a1 += 2 * Math.PI; const n = Math.max(8, Math.ceil((a1 - a0) / (Math.PI / 24))), P = []; for (let i = 0; i <= n; i++) { const an = a0 + (a1 - a0) * i / n, x = a * Math.cos(an), y = b * Math.sin(an); P.push([e.center.x + c * x - s * y, e.center.y + s * x + c * y]); } poly(L, T(P)); }
      else if (t === 'SPLINE') poly(L, T(splinePts(e)));
      else if ((t === 'INSERT' || t === 'DIMENSION') && depth < 8 && e.name && blocks[e.name]) {
        if (t === 'DIMENSION') { walk(blocks[e.name].entities, m, depth + 1, L); continue; }
        const r = e.rotation || 0, sx = (e.xScale == null ? 1 : e.xScale) * mirror(e), sy = e.yScale == null ? 1 : e.yScale, c = Math.cos(r), s = Math.sin(r), ip = e.insertionPoint || { x: 0, y: 0 }, bp = blocks[e.name].basePoint || { x: 0, y: 0 };
        const one = (ox, oy) => walk(blocks[e.name].entities, mulM(m, mulM([c * sx, -s * sy, ip.x * mirror(e) + ox, s * sx, c * sy, ip.y + oy], [1, 0, -bp.x, 0, 1, -bp.y])), depth + 1, L);
        const nc = Math.max(1, e.columnCount || 1), nr = Math.max(1, e.rowCount || 1); if (nc * nr > 400) one(0, 0); else for (let i = 0; i < nc; i++) for (let j = 0; j < nr; j++) one(c * i * (e.columnSpacing || 0) - s * j * (e.rowSpacing || 0), s * i * (e.columnSpacing || 0) + c * j * (e.rowSpacing || 0));
      }
      else if (t === 'MTEXT' || t === 'TEXT') { const ip = e.insertionPoint || e.startPoint; if (!ip) continue; const txt = t === 'MTEXT' ? plainText(e.text) : String(e.text || '').trim(); if (!txt) continue; const p = tf(m, ip.x, ip.y), sc = Math.hypot(m[0], m[3]), dir = e.direction && (e.direction.x || e.direction.y) ? Math.atan2(e.direction.y, e.direction.x) : (e.rotation || 0);
        texts.push({ x: p[0], y: p[1], h: (e.textHeight || 2.5) * sc, rot: dir + Math.atan2(m[3], m[0]), t: txt.slice(0, 400), n: L, al: t === 'MTEXT' ? (e.attachmentPoint || 1) : 7 }); }
    }
  };
  const ents = model && model.entities && model.entities.length ? model.entities : (db.entities || []).filter(e => !model || e.ownerBlockRecordSoftId === model.handle);
  walk(ents, [1, 0, 0, 0, 1, 0], 0, null);
  const names = Object.keys(by).sort((a, b) => by[b].length - by[a].length);
  return { layers: names.map(n => ({ n, off: !!(LD[n] && (LD[n].off || LD[n].frozen)), segs: by[n] })), texts, unit: UNIT_MM[(db.header || {}).INSUNITS] || 1 };
}

/* ---------- fit to the sheet: drawing units become layer pixels, with the y axis turned to run down the page ---------- */
// Returns the layer's line work: {w, h, q (pixels per drawing unit), x0, y1 (the drawing point at the top-left corner), mmPerPx, layers: [{n, off, f: Float32Array}], texts}
export function toVec(flat, maxPx = 4400) {
  const xs = [], ys = []; flat.layers.forEach(L => { for (let i = 0; i < L.segs.length; i += 2) { xs.push(L.segs[i]); ys.push(L.segs[i + 1]); } }); if (!xs.length) throw new Error('no line work was found in the model space of this drawing');
  const pick = (A, f) => { const S = Float64Array.from(A).sort(); return S[Math.min(S.length - 1, Math.max(0, Math.round(f * (S.length - 1))))]; };   // ignore the odd stray object far from the drawing
  let x0 = pick(xs, .004), x1 = pick(xs, .996), y0 = pick(ys, .004), y1 = pick(ys, .996); const mx = (x1 - x0) * .03 || 1, my = (y1 - y0) * .03 || 1; x0 -= mx; x1 += mx; y0 -= my; y1 += my;
  const q = maxPx / Math.max(x1 - x0, y1 - y0);
  return { vec: true, w: Math.round((x1 - x0) * q), h: Math.round((y1 - y0) * q), q, x0, y1, mmPerPx: flat.unit / q,
    layers: flat.layers.map(L => { const f = new Float32Array(L.segs.length); for (let i = 0; i < f.length; i += 2) { f[i] = (L.segs[i] - x0) * q; f[i + 1] = (y1 - L.segs[i + 1]) * q; } return { n: L.n, off: L.off, f }; }),
    texts: flat.texts.map(t => ({ x: (t.x - x0) * q, y: (y1 - t.y) * q, h: t.h * q, rot: -t.rot, t: t.t, n: t.n, al: t.al })) };
}
// the starting state of each drawing layer: 1 shown, 2 faint, 0 hidden. Ground contours and surface patterns start faint.
export const FAINT = /contour|surface pattern|toposolid|topo|hatch|patt$/i;
export const startStates = vec => vec.layers.map(L => ({ n: L.n, m: L.off ? 0 : FAINT.test(L.n) ? 2 : 1 }));
export const stateOf = (dl, n) => { const s = (dl || []).find(x => x.n === n); return s ? s.m : 1; };

/* ---------- the compact file kept in storage: a short header in JSON, then the numbers ---------- */
export function encode(vec) {
  const head = { v: 1, w: vec.w, h: vec.h, q: vec.q, x0: vec.x0, y1: vec.y1, mmPerPx: vec.mmPerPx, texts: vec.texts, layers: [] }; let off = 0; vec.layers.forEach(L => { head.layers.push({ n: L.n, off: L.off ? 1 : 0, at: off, len: L.f.length }); off += L.f.length; });
  const hb = new TextEncoder().encode(JSON.stringify(head)), pad = (4 - (8 + hb.length) % 4) % 4, buf = new ArrayBuffer(8 + hb.length + pad + off * 4), dv = new DataView(buf); dv.setUint32(0, 0x4b4d5752, true); dv.setUint32(4, hb.length, true); new Uint8Array(buf, 8, hb.length).set(hb);
  const out = new Float32Array(buf, 8 + hb.length + pad, off); vec.layers.forEach((L, i) => out.set(L.f, head.layers[i].at)); return buf;
}
export function decode(buf) {
  const dv = new DataView(buf); if (dv.getUint32(0, true) !== 0x4b4d5752) throw new Error('not a saved drawing file'); const n = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))), start = 8 + n + (4 - (8 + n) % 4) % 4;
  const all = new Float32Array(buf.slice(start)); return { vec: true, w: head.w, h: head.h, q: head.q, x0: head.x0, y1: head.y1, mmPerPx: head.mmPerPx, texts: head.texts || [], layers: head.layers.map(L => ({ n: L.n, off: !!L.off, f: all.subarray(L.at, L.at + L.len) })) };
}
// where an overlaid drawing sits on a base drawing from the same model: they share coordinates, so no lining up is needed
export const sharedPlace = (base, ov) => ({ s: base.q / ov.q, rot: 0, tx: (ov.x0 - base.x0) * base.q, ty: (base.y1 - ov.y1) * base.q });

/* ---------- on screen ---------- */
// one path per drawing layer, made once
export function build(vec) { vec.layers.forEach(L => { const p = new Path2D(), f = L.f; let lx = NaN, ly = NaN; for (let i = 0; i < f.length; i += 4) { if (f[i] !== lx || f[i + 1] !== ly) p.moveTo(f[i], f[i + 1]); p.lineTo(f[i + 2], f[i + 3]); lx = f[i + 2]; ly = f[i + 3]; } L.path = p; }); return vec; }
const FONT = 'Calibri, "Segoe UI", Arial, sans-serif';
// paints the line work in the layer's own pixels. o: {dl, hair (line width), alpha, minText (smallest text height worth drawing), paper}
export function paint(ctx, vec, o = {}) {
  if (o.paper) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, vec.w, vec.h); }
  const a = o.alpha == null ? 1 : o.alpha; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = o.hair || 1; ctx.strokeStyle = '#1d2733';
  for (const pass of [2, 1]) vec.layers.forEach(L => { const m = stateOf(o.dl, L.n); if (m !== pass) return; if (!L.path) build(vec); ctx.globalAlpha = a * (m === 2 ? .28 : 1); ctx.stroke(L.path); });
  ctx.fillStyle = '#1d2733'; vec.texts.forEach(t => { const m = stateOf(o.dl, t.n); if (!m || t.h < (o.minText || 0)) return; ctx.save(); ctx.globalAlpha = a * (m === 2 ? .28 : 1); ctx.translate(t.x, t.y); ctx.rotate(t.rot); ctx.font = `${t.h * 1.25}px ${FONT}`; const col = (t.al - 1) % 3, row = Math.floor((t.al - 1) / 3); ctx.textAlign = ['left', 'center', 'right'][col] || 'left'; ctx.textBaseline = ['top', 'middle', 'alphabetic'][row] || 'top'; const lines = t.t.split('\n'), lh = t.h * 1.6, y0 = row === 1 ? -(lines.length - 1) * lh / 2 : row === 2 ? -(lines.length - 1) * lh : 0; lines.forEach((s, i) => ctx.fillText(s, 0, y0 + i * lh)); ctx.restore(); });
  ctx.globalAlpha = 1;
}
// a picture of the drawing (for the list thumbnail, and for callouts cropped from a CAD file)
export function raster(vec, dl, maxPx) { const k = Math.min(1, maxPx / Math.max(vec.w, vec.h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(vec.w * k)); c.height = Math.max(1, Math.round(vec.h * k)); const x = c.getContext('2d'); x.scale(k, k); paint(x, vec, { dl, hair: Math.max(1, 1.2 / k), paper: true, minText: 5 / k }); return c; }

/* ---------- snapping and tracing ---------- */
const CELL = 24;
function grid(vec, dl) {   // segment ends of the layers that are showing, in buckets for a quick nearest-point search
  const key = JSON.stringify(dl || []); if (vec._g && vec._gk === key) return vec._g; const g = new Map();
  vec.layers.forEach((L, li) => { if (!stateOf(dl, L.n)) return; const f = L.f; for (let i = 0; i < f.length; i += 2) { const k = Math.floor(f[i] / CELL) + ',' + Math.floor(f[i + 1] / CELL); let a = g.get(k); if (!a) g.set(k, a = []); a.push(li, i); } });
  vec._g = g; vec._gk = key; return g;
}
// the nearest drawn corner to p (layer pixels) within tol, or null
export function snapPoint(vec, dl, p, tol) {
  const g = grid(vec, dl), r = Math.ceil(tol / CELL), cx = Math.floor(p[0] / CELL), cy = Math.floor(p[1] / CELL); let best = null, bd = tol;
  for (let i = cx - r; i <= cx + r; i++) for (let j = cy - r; j <= cy + r; j++) { const a = g.get(i + ',' + j); if (!a) continue; for (let k = 0; k < a.length; k += 2) { const f = vec.layers[a[k]].f, x = f[a[k + 1]], y = f[a[k + 1] + 1], d = Math.hypot(x - p[0], y - p[1]); if (d < bd) { bd = d; best = [x, y]; } } }
  return best;
}
const sd = (p, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy; let t = l2 ? ((p[0] - ax) * dx + (p[1] - ay) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - (ax + t * dx), p[1] - (ay + t * dy)); };
// Follow the drawn line under p: the nearest segment, extended both ways for as long as exactly one other segment of the same
// drawing layer carries on from its end. Returns the run as points (layer pixels), or null if nothing is within tol.
export function traceAt(vec, dl, p, tol) {
  let bl = -1, bi = -1, bd = tol; vec.layers.forEach((L, li) => { if (!stateOf(dl, L.n)) return; const f = L.f; for (let i = 0; i < f.length; i += 4) { if (Math.min(f[i], f[i + 2]) - tol > p[0] || Math.max(f[i], f[i + 2]) + tol < p[0] || Math.min(f[i + 1], f[i + 3]) - tol > p[1] || Math.max(f[i + 1], f[i + 3]) + tol < p[1]) continue; const d = sd(p, f[i], f[i + 1], f[i + 2], f[i + 3]); if (d < bd) { bd = d; bl = li; bi = i; } } });
  if (bl < 0) return null; const f = vec.layers[bl].f, K = (x, y) => Math.round(x * 50) + ',' + Math.round(y * 50), ends = new Map();
  for (let i = 0; i < f.length; i += 4) { if (f[i] === f[i + 2] && f[i + 1] === f[i + 3]) continue; for (const e of [0, 2]) { const k = K(f[i + e], f[i + e + 1]); let a = ends.get(k); if (!a) ends.set(k, a = []); a.push(i, e); } }
  const used = new Set([bi]), grow = (x, y, out) => { for (let guard = 0; guard < 20000; guard++) { const a = ends.get(K(x, y)) || [], nx = []; for (let k = 0; k < a.length; k += 2) if (!used.has(a[k])) nx.push(a[k], a[k + 1]); if (nx.length !== 2 || a.length !== 4) return; const i = nx[0], o = nx[1] === 0 ? 2 : 0; used.add(i); x = f[i + o]; y = f[i + o + 1]; out.push([x, y]); } };
  const fwd = [], back = []; grow(f[bi + 2], f[bi + 3], fwd); grow(f[bi], f[bi + 1], back);
  const pts = [...back.reverse(), [f[bi], f[bi + 1]], [f[bi + 2], f[bi + 3]], ...fwd];
  // drop the points that lie on a straight run, so a curve keeps its shape and a straight wall is two points
  const out = [pts[0]]; for (let i = 1; i < pts.length - 1; i++) { const a = out[out.length - 1], b = pts[i], c = pts[i + 1], cr = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])), len = Math.hypot(c[0] - a[0], c[1] - a[1]); if (len && cr / len > .05) out.push(b); } out.push(pts[pts.length - 1]);
  return { pts: out, layer: vec.layers[bl].n };
}
