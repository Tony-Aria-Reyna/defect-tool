// Markup tool: the sums. Geometry, scale, quantities and cost, kept free of the screen so they can be tested on their own.
// A sheet is one markup: plan layers (the first is the base sheet), line types with rates, and the objects drawn on top.
// Everything is positioned in "sheet" units: the pixels of the base layer's image.

export const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const segLens = pts => pts.slice(1).map((p, i) => dist(pts[i], p));
// A soft curve through the clicked points (Catmull-Rom), as a fine polyline. Straight when there are only two points.
export function smooth(pts, closed, n = 14) {
  const N = pts.length; if (N < 3) return pts.slice(); const P = i => closed ? pts[(i + N) % N] : pts[Math.max(0, Math.min(N - 1, i))], out = [], last = closed ? N : N - 1;
  for (let i = 0; i < last; i++) { const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2); for (let j = 0; j < n; j++) { const t = j / n, t2 = t * t, t3 = t2 * t; out.push([.5 * (2 * b[0] + (c[0] - a[0]) * t + (2 * a[0] - 5 * b[0] + 4 * c[0] - d[0]) * t2 + (3 * b[0] - a[0] - 3 * c[0] + d[0]) * t3), .5 * (2 * b[1] + (c[1] - a[1]) * t + (2 * a[1] - 5 * b[1] + 4 * c[1] - d[1]) * t2 + (3 * b[1] - a[1] - 3 * c[1] + d[1]) * t3)]); } }
  out.push(closed ? out[0] : pts[N - 1]); return out;
}
// the line a run actually follows: curved or straight, and joined back to the start if it is a closed loop or an area
export const pathOf = (o, area) => { const loop = (o.closed || area) && o.pts.length > 2; return o.curve && o.pts.length > 2 ? smooth(o.pts, loop) : loop ? [...o.pts, o.pts[0]] : o.pts; };
export const polyLen = (pts, closed) => segLens(closed && pts.length > 2 ? [...pts, pts[0]] : pts).reduce((a, b) => a + b, 0);
export function polyArea(pts) { let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]); return Math.abs(a / 2); }
export function centroid(pts) { let x = 0, y = 0; pts.forEach(p => { x += p[0]; y += p[1]; }); return [x / (pts.length || 1), y / (pts.length || 1)]; }
export function segDist(p, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy; let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy)); }
export function inPoly(p, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
// hold Shift: the line from a to p locks to the nearest 45 degrees
export function lock45(a, p) { const d = dist(a, p), an = Math.round(Math.atan2(p[1] - a[1], p[0] - a[0]) / (Math.PI / 4)) * Math.PI / 4; return [a[0] + d * Math.cos(an), a[1] + d * Math.sin(an)]; }

/* ---------- plan layers: where a layer's own pixels sit on the sheet (move, turn and size, never skew) ---------- */
export const layerDefaults = l => ({ tx: 0, ty: 0, s: 1, rot: 0, op: 1, vis: true, clips: [], ...l });
export function toSheet(l, p) { const c = Math.cos(l.rot || 0), s = Math.sin(l.rot || 0), k = l.s || 1; return [(l.tx || 0) + k * (c * p[0] - s * p[1]), (l.ty || 0) + k * (s * p[0] + c * p[1])]; }
export function toLayer(l, p) { const c = Math.cos(l.rot || 0), s = Math.sin(l.rot || 0), k = l.s || 1, x = p[0] - (l.tx || 0), y = p[1] - (l.ty || 0); return [(c * x + s * y) / k, (-s * x + c * y) / k]; }
// Turn and resize a layer about a fixed point on the sheet, so the point under "from" lands on "to" (the map tool's turn handle).
export function turnAbout(l, pivot, from, to) {
  const d0 = dist(pivot, from), d1 = dist(pivot, to); if (d0 < 1e-6 || d1 < 1e-6) return { ...l };
  const k = d1 / d0, a = Math.atan2(to[1] - pivot[1], to[0] - pivot[0]) - Math.atan2(from[1] - pivot[1], from[0] - pivot[0]);
  const c = Math.cos(a), s = Math.sin(a), x = (l.tx || 0) - pivot[0], y = (l.ty || 0) - pivot[1];
  return { ...l, s: (l.s || 1) * k, rot: (l.rot || 0) + a, tx: pivot[0] + k * (c * x - s * y), ty: pivot[1] + k * (s * x + c * y) };
}
// Place a layer so two of its own points (a1, a2, in the layer's pixels) land on two sheet points (b1, b2).
export function matchTwo(l, a1, a2, b1, b2) {
  const da = dist(a1, a2), db = dist(b1, b2); if (da < 1e-6 || db < 1e-6) return { ...l };
  const k = db / da, rot = Math.atan2(b2[1] - b1[1], b2[0] - b1[0]) - Math.atan2(a2[1] - a1[1], a2[0] - a1[0]), c = Math.cos(rot), s = Math.sin(rot);
  return { ...l, s: k, rot, tx: b1[0] - k * (c * a1[0] - s * a1[1]), ty: b1[1] - k * (s * a1[0] + c * a1[1]) };
}
export function layerCorners(l) { return [[0, 0], [l.w, 0], [l.w, l.h], [0, l.h]].map(p => toSheet(l, p)); }

// Make another layer the base sheet. Everything is positioned in the base sheet's pixels, so every layer, run, symbol and note is
// carried across to the new base's pixels and nothing moves on screen. Returns a new sheet.
export function rebase(sheet, id) {
  const s = JSON.parse(JSON.stringify(sheet)), L = s.layers.find(l => l.id === id), old = s.layers[0]; if (!L || L === old) return s;
  const Lt = { tx: L.tx || 0, ty: L.ty || 0, s: L.s || 1, rot: L.rot || 0 }, k = 1 / Lt.s, T = p => toLayer(Lt, p), V = v => { const c = Math.cos(-Lt.rot), n = Math.sin(-Lt.rot); return [(c * v[0] - n * v[1]) * k, (n * v[0] + c * v[1]) * k]; };
  const u0 = old ? Math.max(old.w, old.h) / 1000 * (s.size || 1) : 1; s.size = round(u0 * k / (Math.max(L.w, L.h) / 1000), 3);                // notes and symbols keep the size they had
  s.layers = [L, ...s.layers.filter(l => l !== L)].map(l => { if (l === L) return { ...l, tx: 0, ty: 0, s: 1, rot: 0, op: 1, vis: true }; const t = T([l.tx || 0, l.ty || 0]); return { ...l, tx: t[0], ty: t[1], s: (l.s || 1) * k, rot: (l.rot || 0) - Lt.rot }; });
  s.objs = (s.objs || []).map(o => { const n = { ...o };
    if (o.pts) n.pts = o.pts.map(T);
    if (o.a) { if (o.t === 'arrow') { n.a = T(o.a); n.b = T(o.b); } else { const c = T([(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2]), hw = Math.abs(o.b[0] - o.a[0]) / 2 * k, hh = Math.abs(o.b[1] - o.a[1]) / 2 * k; n.a = [c[0] - hw, c[1] - hh]; n.b = [c[0] + hw, c[1] + hh]; if (o.t === 'callout') n.mrot = (o.mrot || 0) - Lt.rot; } }
    if (o.x != null) { const t = T([o.x, o.y]); n.x = t[0]; n.y = t[1]; }
    if (o.t === 'sym') n.rot = (o.rot || 0) - Lt.rot; if (o.t === 'cam') n.dir = (o.dir || 0) - Lt.rot; if (o.lo) n.lo = V(o.lo);
    if (o.inset) { const I = o.inset, c = T([I.x + I.w / 2, I.y + I.h / 2]); n.inset = { ...I, w: I.w * k, h: I.h * k, x: c[0] - I.w * k / 2, y: c[1] - I.h * k / 2 }; }
    if (o.match && o.match.pl) { const pl = []; for (let i = 0; i + 1 < o.match.pl.length; i += 2) pl.push(...T([o.match.pl[i], o.match.pl[i + 1]])); n.match = { ...o.match, pl }; if (o.match.areas) n.match.areas = o.match.areas.map(a => { const q = []; for (let i = 0; i + 1 < a.p.length; i += 2) q.push(...T([a.p[i], a.p[i + 1]])); return { p: q }; }); }
    return n; });
  if (L.kind === 'dwg' && L.geo && L.geo.mm) s.scale = { mPerPx: L.geo.mm / 1000, note: 'true size, from the CAD file' }; else if ((s.scale || {}).mPerPx) s.scale = { ...s.scale, mPerPx: s.scale.mPerPx * Lt.s };
  return s;
}

/* ---------- scale ---------- */
export const PAPER = { A0: [1189, 841], A1: [841, 594], A2: [594, 420], A3: [420, 297], A4: [297, 210] };   // mm, landscape
// two points a known distance apart
export const scaleFromPoints = (a, b, metres) => { const d = dist(a, b); return d > 0 && metres > 0 ? metres / d : 0; };
// a drawing scale of 1:n, given how many millimetres of paper one pixel covers
export const scaleFromRatio = (n, mmPerPx) => n > 0 && mmPerPx > 0 ? n * mmPerPx / 1000 : 0;
export const ratioOf = (mPerPx, mmPerPx) => mPerPx > 0 && mmPerPx > 0 ? mPerPx * 1000 / mmPerPx : 0;
// a round scale-bar length (1, 2 or 5 times a power of ten, in metres) close to the wanted width in pixels
export function niceBar(mPerPx, wantPx) { if (!(mPerPx > 0)) return 0; const want = wantPx * mPerPx, p = Math.pow(10, Math.floor(Math.log10(want))); const c = [1, 2, 5, 10].map(k => k * p); return c.reduce((b, x) => Math.abs(x - want) < Math.abs(b - want) ? x : b, c[0]); }

/* ---------- photos: flat ground seen in a photo, matched to the plan by four points ---------- */
// The map that carries four plan points onto their four photo points (and every other ground point with them). Returns 9 numbers, or null if the points do not allow it.
export function solveH(src, dst) {
  if (!src || !dst || src.length < 4 || dst.length < 4) return null; const A = [];
  for (let i = 0; i < 4; i++) { const [x, y] = src[i], [u, v] = dst[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); }
  for (let c = 0; c < 8; c++) { let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; if (Math.abs(A[p][c]) < 1e-12) return null; [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < 8; r++) { if (r === c) continue; const f = A[r][c] / A[c][c]; if (f) for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k]; } }
  const h = A.map((r, i) => r[8] / r[i]); return h.every(isFinite) ? [...h, 1] : null;
}
export const applyH = (H, p) => { const w = H[6] * p[0] + H[7] * p[1] + H[8]; return [(H[0] * p[0] + H[1] * p[1] + H[2]) / w, (H[3] * p[0] + H[4] * p[1] + H[5]) / w, w]; };
// The other way: a point clicked on the photo, taken as a point on the ground, back to its place on the plan. Returns null when the
// point is on or above the horizon (no ground there), or so close to it that a pixel in the photo is many metres on the plan.
export function invH(H) { const [a, b, c, d, e, f, g, h, i] = H, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C; return Math.abs(det) < 1e-14 ? null : [A / det, (c * h - b * i) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, (c * d - a * f) / det, C / det, (b * g - a * h) / det, (a * e - b * d) / det]; }
export function photoToPlan(H, hz, q, groundRef, minPx = 6) {
  const side = hz.a * groundRef[0] + hz.b * groundRef[1] + hz.c, d = hz.a * q[0] + hz.b * q[1] + hz.c; if (!(d * side > 0) || Math.abs(d) < minPx) return null;
  const I = invH(H); if (!I) return null; const p = applyH(I, q); return isFinite(p[0]) && isFinite(p[1]) ? [p[0], p[1]] : null;
}
// the horizon in the photo: where the flat ground runs out. A line a*x + b*y + c = 0 with (a, b) of length one, or null if the photo looks straight down.
export function horizon(H) { const a = H[3] * H[7] - H[6] * H[4], b = H[6] * H[1] - H[0] * H[7], c = H[0] * H[4] - H[3] * H[1], n = Math.hypot(a, b); return n > 1e-12 ? { a: a / n, b: b / n, c: c / n } : null; }
// Something standing on the ground at photo point g, as tall as `ratio` times the camera's height, has its top this far towards the horizon.
// (Something exactly as tall as the camera reaches the horizon, wherever it stands. Holds for a camera held about level.)
export const lift = (hz, g, ratio) => { const d = hz.a * g[0] + hz.b * g[1] + hz.c; return [g[0] - hz.a * d * ratio, g[1] - hz.b * d * ratio]; };
// the camera's height, from the foot and top of something of known height seen in the photo
export function camHeight(hz, foot, top, h) { const d0 = hz.a * foot[0] + hz.b * foot[1] + hz.c, d1 = hz.a * top[0] + hz.b * top[1] + hz.c, r = (d0 - d1) / d0; return r > 1e-6 && isFinite(r) ? h / r : 0; }
// The camera's height above the ground worked out from the ground map alone (in plan units), assuming an ordinary photo that has
// not been cropped off-centre. Returns {f: focal length in pixels, h: height} or null when the four points do not pin it down.
export function camFromH(H, iw, ih) {
  const cx = iw / 2, cy = ih / 2, col = k => [H[k] - cx * H[6 + k], H[3 + k] - cy * H[6 + k], H[6 + k]], a = col(0), b = col(1), c = col(2);
  const d1 = a[2] * b[2], d2 = a[2] * a[2] - b[2] * b[2], f2a = -(a[0] * b[0] + a[1] * b[1]) / d1, f2b = (b[0] * b[0] + b[1] * b[1] - a[0] * a[0] - a[1] * a[1]) / d2;
  const scale = Math.hypot(a[0], a[1]) * Math.hypot(b[0], b[1]) || 1, f2 = Math.abs(d1) * scale >= Math.abs(d2) * scale * .5 ? f2a : f2b; if (!(f2 > 0) || !isFinite(f2)) return null; const f = Math.sqrt(f2);
  const k = v => [v[0] / f, v[1] / f, v[2]], r1 = k(a), r2 = k(b), t = k(c), l = (Math.hypot(...r1) + Math.hypot(...r2)) / 2; if (!(l > 0)) return null;
  const n = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]], nl = Math.hypot(...n); if (!(nl > 0)) return null;
  const h = Math.abs((n[0] * t[0] + n[1] * t[1] + n[2] * t[2]) / nl) / l; return isFinite(h) ? { f, h } : null;
}
// The parts of a run that lie inside any of the outlines: a list of shorter runs. With no outlines the whole run comes back.
export function clipRun(pts, polys) {
  if (!polys || !polys.length) return [pts]; const out = []; let cur = null; const inside = p => polys.some(P => inPoly(p, P));
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], ts = [0, 1];
    polys.forEach(P => { for (let j = 0, k = P.length - 1; j < P.length; k = j++) { const c = P[k], d = P[j], den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]); if (Math.abs(den) < 1e-12) continue; const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den, v = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den; if (t > 1e-9 && t < 1 - 1e-9 && v >= 0 && v <= 1) ts.push(t); } });
    ts.sort((x, y) => x - y); const at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    for (let j = 1; j < ts.length; j++) { if (ts[j] - ts[j - 1] < 1e-9) continue; if (inside(at((ts[j] + ts[j - 1]) / 2))) { if (!cur) out.push(cur = [at(ts[j - 1])]); cur.push(at(ts[j])); } else cur = null; } }
  return out.filter(r => r.length > 1);
}
// A run drawn on the plan, as it appears in the photo: pieces of {base: [...], top: [...], post: [...]}, in photo pixels.
// Samples are taken every `step` plan units along the run (each one a post) and at its corners; parts behind the camera are left out.
export function fenceOnPhoto(H, hz, pts, ratio, step, front) {
  const S = []; let acc = 0; for (let i = 0; i < pts.length; i++) { if (i) { const a = pts[i - 1], b = pts[i], d = dist(a, b), n = Math.min(300, Math.max(1, Math.round(d / (step || d / 12 || 1)))); for (let k = 1; k < n; k++) S.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, 1, acc + d * k / n]); acc += d; } S.push([pts[i][0], pts[i][1], 1, acc]); }   // the 4th value: how far along the run, for laying a finish on it
  const out = []; let cur = null;
  S.forEach(q => { const g = applyH(H, q); if (!(g[2] * front > 1e-9) || !isFinite(g[0]) || !isFinite(g[1])) { cur = null; return; } if (!cur) out.push(cur = { base: [], top: [], s: [], pl: [] }); cur.base.push([g[0], g[1]]); cur.top.push(lift(hz, g, ratio)); cur.s.push(q[3]); cur.pl.push([q[0], q[1]]); });
  return out.filter(c => c.base.length > 1);
}

/* ---------- words and numbers ---------- */
export const round = (n, dp) => { const k = Math.pow(10, dp || 0); return Math.round((+n || 0) * k + Number.EPSILON) / k; };
export function fmtQty(n, dp, unit) { return (+n || 0).toLocaleString('en-NZ', { minimumFractionDigits: 0, maximumFractionDigits: dp == null ? 1 : dp }) + (unit ? ' ' + unit : ''); }
export const money = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(+n || 0)).toLocaleString('en-NZ');
export const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(/[$,\s]/g, '')); return isFinite(n) ? n : 0; };
// "RFI 99 - Building B doors - hinged centre doors plan 20.12.26.png"
export function fileName(sheet, ext, extra) {
  const d = /^(\d{4})-(\d\d)-(\d\d)/.exec(sheet.date || ''), dt = d ? `${d[3]}.${d[2]}.${d[1].slice(2)}` : '';
  const clean = s => String(s || '').replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim();
  const head = [clean(sheet.ref), clean(sheet.title) || 'Markup', clean(extra)].filter(Boolean).join(' - ');
  return (head + (sheet.rev ? ' Rev ' + clean(sheet.rev) : '') + (dt ? ' ' + dt : '')).trim() + '.' + ext;
}

/* ---------- line types and quantities ---------- */
export const KINDS = { len: 'Length', area: 'Area', count: 'Count' };
export const unitOf = t => t.unit || (t.kind === 'area' ? 'm²' : t.kind === 'count' ? 'No.' : 'm');
// how a symbol stands in a matched photo when its type gives no size: height in metres, and width for gates
export const PHOTO_DEF = { gate: { h: 2.4, w: 4 }, egress: { h: 2.4, w: 1.2 }, reader: { h: 1.2 }, bollard: { h: 1 }, cctv: { h: 4 } };
export const photoSize = t => { const d = PHOTO_DEF[t.sym] || { h: 1 }; return { h: num(t.ph) > 0 ? num(t.ph) : d.h, w: d.w ? (num(t.pw) > 0 ? num(t.pw) : d.w) : 0 }; };
export const SYMBOLS = { gate: 'Gate', egress: 'Egress gate', reader: 'Card reader', bollard: 'Bollard', cctv: 'CCTV camera', north: 'North arrow' };
// the starting list for a new sheet: colours and styles only. Rates are left blank for the user to enter.
export const starterTypes = () => [
  { id: 't-fence', name: 'New security fence', kind: 'len', col: '#d92d20', w: 3, dash: false, counted: true, rate: 0, ph: 2.4 },
  { id: 't-tie', name: 'Tie-in fence', kind: 'len', col: '#f79009', w: 3, dash: false, counted: true, rate: 0, ph: 2.4 },
  { id: 't-others', name: 'Fence by others', kind: 'len', col: '#667085', w: 2, dash: true, counted: false, rate: 0 },
  { id: 't-wall', name: 'Existing wall', kind: 'len', col: '#1570ef', w: 3, dash: false, counted: false, rate: 0 },
  { id: 't-area', name: 'Area', kind: 'area', col: '#12b76a', w: 2, dash: false, counted: true, rate: 0 },
  { id: 't-gate', name: 'Gate', kind: 'count', sym: 'gate', col: '#d92d20', counted: true, rate: 0 },
  { id: 't-egress', name: 'Egress gate', kind: 'count', sym: 'egress', col: '#12b76a', counted: true, rate: 0 },
  { id: 't-reader', name: 'Card reader', kind: 'count', sym: 'reader', col: '#7a5af8', counted: true, rate: 0 },
  { id: 't-bollard', name: 'Bollard', kind: 'count', sym: 'bollard', col: '#344054', counted: true, rate: 0 },
  { id: 't-cctv', name: 'CCTV camera', kind: 'count', sym: 'cctv', col: '#0e7090', counted: true, rate: 0 }
];
// the measured size of one object in real units (metres, square metres or a count of one); null when the scale is not set
export function qtyOf(o, type, mPerPx) {
  if (!type) return null;
  if (type.kind === 'count') return o.t === 'sym' || o.t === 'cam' ? 1 : null;
  if (o.t !== 'line') return null; if (!(mPerPx > 0)) return null;
  if (type.kind === 'area') return o.pts.length > 2 ? polyArea(pathOf(o, true)) * mPerPx * mPerPx : 0;
  return polyLen(pathOf(o)) * mPerPx;
}
// The schedule: one row per line type in use, then the extra lines typed in by hand, then the percentage add-ons.
// Types marked "not counted" still list their quantity but carry no amount and stay out of the totals.
export function schedule(sheet) {
  const dp = sheet.dec == null ? 1 : sheet.dec, m = (sheet.scale || {}).mPerPx || 0, rows = [];
  (sheet.types || []).forEach(t => {
    const mine = (sheet.objs || []).filter(o => o.type === t.id && (o.t === 'line' || o.t === 'sym' || o.t === 'cam')); if (!mine.length) return;
    const parts = mine.map(o => qtyOf(o, t, m)), known = parts.every(q => q != null);
    const qty = known ? round(parts.reduce((a, b) => a + round(b, t.kind === 'count' ? 0 : dp), 0), dp) : null;   // each run is rounded as it is labelled, so the total matches the labels on the sheet
    const counted = t.counted !== false, rate = num(t.rate);
    rows.push({ id: t.id, name: t.name, kind: t.kind, unit: unitOf(t), n: mine.length, qty, rate, counted, amount: counted && qty != null ? qty * rate : 0, col: t.col, w: t.w, dash: !!t.dash, sym: t.sym || '', look: t.look || '', rw: t.rw || 0, ps: t.ps || '', tex: t.tex || null, parts: known ? parts.map(q => round(q, t.kind === 'count' ? 0 : dp)) : [],
      runs: known && t.kind === 'len' ? mine.map(o => o.curve ? [round(polyLen(pathOf(o)) * m, dp)] : segLens(pathOf(o)).map(d => round(d * m, dp))) : [] });
  });
  const extras = (sheet.extras || []).filter(x => x && (x.desc || num(x.qty) || num(x.rate))).map(x => ({ desc: x.desc || '', unit: x.unit || '', qty: num(x.qty), rate: num(x.rate), amount: num(x.qty) * num(x.rate) }));
  const sub = rows.reduce((a, r) => a + r.amount, 0) + extras.reduce((a, r) => a + r.amount, 0);
  const addons = (sheet.addons || []).filter(a => a && (a.name || num(a.pct))).map(a => ({ name: a.name || '', pct: num(a.pct), amount: sub * num(a.pct) / 100 }));
  return { rows, extras, sub, addons, total: sub + addons.reduce((a, r) => a + r.amount, 0), scaled: m > 0, dp };
}
// "19 + 10 + 108 + 10" for one run; each run in brackets when there are several
export const runsText = runs => runs.length === 1 ? runs[0].join(' + ') : runs.map(r => r.length > 1 ? '(' + r.join(' + ') + ')' : String(r[0])).join(' + ');
// the schedule as rows for a spreadsheet
export function scheduleRows(sheet, withCost) {
  const s = schedule(sheet), out = [[sheet.ref || '', sheet.title || ''], []], H = ['Item', 'Quantity', 'Unit', 'Runs'].concat(withCost ? ['Rate', 'Amount'] : []).concat(['Note']); out.push(H);
  s.rows.forEach(r => out.push([r.name, r.qty == null ? '' : r.qty, r.unit, r.kind === 'len' ? runsText(r.runs) : ''].concat(withCost ? [r.counted ? r.rate : '', r.counted ? round(r.amount, 2) : ''] : []).concat([r.counted ? (r.qty == null ? 'Scale not set' : '') : 'Not counted'])));
  s.extras.forEach(r => out.push([r.desc, r.qty, r.unit, ''].concat(withCost ? [r.rate, round(r.amount, 2)] : []).concat([''])));
  if (withCost) { out.push(['Subtotal', '', '', '', '', round(s.sub, 2), '']); s.addons.forEach(a => out.push([a.name + ' (' + a.pct + '%)', '', '', '', '', round(a.amount, 2), ''])); out.push(['Total', '', '', '', '', round(s.total, 2), '']); }
  return out;
}

/* ---------- saving: the database cannot hold a list inside a list, so points are flattened on the way in and rebuilt on the way out ---------- */
const flat = pts => pts.reduce((a, p) => (a.push(round(p[0], 1), round(p[1], 1)), a), []);
const pairs = f => { const o = []; for (let i = 0; i + 1 < (f || []).length; i += 2) o.push([f[i], f[i + 1]]); return o; };
export function pack(sheet) {
  const s = JSON.parse(JSON.stringify(sheet));
  s.layers = (s.layers || []).map(l => { const { _img, ...r } = l; return { ...r, clips: (l.clips || []).map(c => ({ p: flat(c) })) }; });
  s.objs = (s.objs || []).map(o => o.pts ? { ...o, pts: flat(o.pts) } : o);
  return s;
}
export function unpack(doc) {
  const s = JSON.parse(JSON.stringify(doc || {}));
  s.layers = (s.layers || []).map(l => layerDefaults({ ...l, clips: (l.clips || []).map(c => pairs(c.p)) }));
  s.objs = (s.objs || []).map(o => o.pts ? { ...o, pts: pairs(o.pts) } : o);
  s.types = s.types && s.types.length ? s.types : starterTypes(); s.extras = s.extras || []; s.addons = s.addons || []; s.scale = s.scale || {};
  return s;
}
