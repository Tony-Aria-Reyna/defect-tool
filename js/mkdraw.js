// Markup tool: drawing. One set of routines paints a sheet for the screen and for the exported page, so both always match.
// The caller sets the canvas transform so one unit is one sheet pixel. Sizes (line weights, text) are in "u": a unit tied to the
// size of the base sheet, so a markup looks the same whether the drawing was loaded as a small or a large image.
import * as K from './mkcore.js';
import * as D from './mkdwg.js';

export const unit = sheet => { const b = (sheet.layers || [])[0]; return (b ? Math.max(1, Math.max(b.w, b.h) / 1000) : 1) * (sheet.size || 1); };
// where a symbol's picture sits: on its exact point, or pulled aside from it so it does not cover the line it belongs to
export const symAt = o => o.off ? [o.x + o.off[0], o.y + o.off[1]] : [o.x, o.y];
export const typeOf = (sheet, o) => (sheet.types || []).find(t => t.id === o.type);
const FONT = 'Calibri, "Segoe UI", Arial, sans-serif';
const rgba = (hex, a) => { const n = parseInt(String(hex || '#000').slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };
const norm = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])];

/* ---------- plan layers ---------- */
export function layerPath(ctx, l) { ctx.beginPath(); (l.clips || []).forEach(c => { c.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); }); }
// o: {whole: id of the layer being lined up (its cropped-off part shows faintly), hair: width of CAD line work, minText: smallest CAD text worth drawing}
export function drawLayers(ctx, sheet, imgs, o = {}) {
  (sheet.layers || []).forEach((l, i) => {
    const im = imgs[l.id]; if (!im || l.vis === false) return; const op = l.op == null ? 1 : l.op, k = l.s || 1;
    ctx.save(); ctx.translate(l.tx || 0, l.ty || 0); ctx.rotate(l.rot || 0); ctx.scale(k, k);
    const put = a => { if (im.vec) D.paint(ctx, im, { dl: l.dl, hair: (o.hair || 1) / k, minText: (o.minText || 0) / k, alpha: a, paper: i === 0 }); else { ctx.globalAlpha = a; ctx.drawImage(im, 0, 0, l.w, l.h); } };
    if (o.whole === l.id && (l.clips || []).length) put(.22 * op);
    if ((l.clips || []).length) { layerPath(ctx, l); ctx.clip(); }
    if (i > 0 && l.blend !== false && !im.vec) ctx.globalCompositeOperation = 'multiply';   // white paper on an overlaid drawing lets the sheet below show through
    put(op); ctx.restore();
  });
}

/* ---------- labels ---------- */
export function tag(ctx, text, x, y, u, col, o = {}) {
  const fs = (o.size || 11) * u; ctx.save(); ctx.font = `${o.bold === false ? '' : 'bold '}${fs}px ${FONT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  const w = ctx.measureText(text).width + fs * .7, h = fs * 1.35;
  ctx.fillStyle = o.fill || 'rgba(255,255,255,.94)'; ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, u * .8);
  rr(ctx, x - w / 2, y - h / 2, w, h, h * .28); ctx.fill(); if (o.border !== false) ctx.stroke();
  ctx.fillStyle = o.ink || col; ctx.fillText(text, x, y + fs * .04); ctx.restore(); return [x - w / 2, y - h / 2, w, h];
}
/* ---------- finishes: how a line type or area type is filled (solid, see-through, hatched, or a repeated sample image) ---------- */
export const LOOKS = { '': 'Standard', solid: 'Solid', trans: 'Translucent', outline: 'Outline only', hatch: 'Diagonal hatch', cross: 'Cross hatch', horiz: 'Horizontal lines', vert: 'Vertical lines', dots: 'Dots', brick: 'Brick', image: 'Sample image (repeated)', gate: 'Gate (drawn post to post, with its swing)' };
const TEX = new Map(), TILE = new Map(); let texReady = null; export const onTexture = f => { texReady = f; };
function texImg(src) { let e = TEX.get(src); if (!e) { e = { im: new Image(), ok: false }; e.im.onload = () => { e.ok = true; if (texReady) texReady(); }; e.im.src = src; TEX.set(src, e); } return e.ok ? e.im : null; }
function tile(look, col) {
  const key = look + col; if (TILE.has(key)) return TILE.get(key); const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), L = (a, b, d, e) => { x.beginPath(); x.moveTo(a, b); x.lineTo(d, e); x.stroke(); }; x.strokeStyle = x.fillStyle = col; x.lineWidth = 5; x.lineCap = 'square';
  if (look === 'hatch' || look === 'cross') { L(0, 64, 64, 0); L(-32, 32, 32, -32); L(32, 96, 96, 32); } if (look === 'cross') { L(0, 0, 64, 64); L(-32, 32, 32, 96); L(32, -32, 96, 32); }
  if (look === 'horiz') L(0, 32, 64, 32); if (look === 'vert') L(32, 0, 32, 64);
  if (look === 'dots') [[32, 32], [0, 0], [64, 0], [0, 64], [64, 64]].forEach(p => { x.beginPath(); x.arc(p[0], p[1], 7, 0, 7); x.fill(); });
  if (look === 'brick') { x.lineWidth = 4; x.lineCap = 'butt'; L(0, 2, 64, 2); L(0, 34, 64, 34); L(16, 2, 16, 34); L(48, 34, 48, 64); L(48, 0, 48, 2); }
  TILE.set(key, c); return c;
}
// how far apart the pattern repeats, in sheet pixels: a sample image repeats at its real size once the scale is set
export function period(T, sheet, u) { const m = (sheet.scale || {}).mPerPx || 0; if (T.look === 'image') { const mm = K.num((T.tex || {}).mm) || 600; return m ? mm / 1000 / m : 60 * u; } return ({ fine: 5, coarse: 16 }[T.ps] || 9) * u * (T.look === 'brick' ? 2 : 1); }
// the paint for a finish: a colour, or a pattern repeating every `per` pixels. undefined = the standard look; null = nothing to fill.
export function paint(ctx, T, per) {
  const look = T.look || '', col = T.col || '#d92d20'; if (!look || look === 'gate') return undefined; if (look === 'solid') return col; if (look === 'trans') return rgba(col, .4); if (look === 'outline') return null;
  const src = look === 'image' ? (T.tex && T.tex.src ? texImg(T.tex.src) : null) : tile(look, col); if (!src) return rgba(col, .25);
  const p = ctx.createPattern(src, 'repeat'); p.setTransform(new DOMMatrix().scale(per / (src.naturalWidth || src.width))); return p;
}
// A finish laid on a standing panel in a matched photo. Each panel between two posts is cut into strips and the pattern is set on each
// strip by its own slant, which follows the perspective closely enough. s0/s1: distance along the run (plan pixels); Hp: height (plan pixels).
const finishSrc = T => { const look = T.look || ''; return look === 'image' ? (T.tex && T.tex.src ? texImg(T.tex.src) : null) : ['hatch', 'cross', 'horiz', 'vert', 'dots', 'brick'].includes(look) ? tile(look, T.col || '#d92d20') : null; };
function panelFinish(ctx, src, per, g0, g1, t0, t1, s0, s1, Hp, perV) {   // perV: the sample's height on the face, in plan pixels, when it is not square with its width
  if (!src || !(s1 > s0) || !(Hp > 0)) return false;
  const k = per / (src.naturalWidth || src.width), kV = perV > 0 ? perV / (src.naturalHeight || src.height) : k, N = 4, mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], pat = ctx.createPattern(src, 'repeat');
  for (let i = 0; i < N; i++) { const a = i / N, b = (i + 1) / N, ga = mix(g0, g1, a), gb = mix(g0, g1, b), ta = mix(t0, t1, a), tb = mix(t0, t1, b), sa = s0 + (s1 - s0) * a, ds = (s1 - s0) / N, X = [(gb[0] - ga[0]) / ds, (gb[1] - ga[1]) / ds], Y = [(ta[0] - ga[0]) / Hp, (ta[1] - ga[1]) / Hp];
    pat.setTransform(new DOMMatrix([k * X[0], k * X[1], -kV * Y[0], -kV * Y[1], ga[0] - sa * X[0] + Hp * Y[0], ga[1] - sa * X[1] + Hp * Y[1]]));
    const ex = mix(ga, gb, 1.04), et = mix(ta, tb, 1.04); ctx.beginPath(); ctx.moveTo(ga[0], ga[1]); ctx.lineTo(ex[0], ex[1]); ctx.lineTo(et[0], et[1]); ctx.lineTo(ta[0], ta[1]); ctx.closePath(); ctx.fillStyle = pat; ctx.fill(); }   // a hair of overlap hides the joins
  return true;
}
// how wide a line type draws: its real thickness (a 200 mm wall) once the scale is set, otherwise its line weight
export function lineW(T, sheet, u) { const m = (sheet.scale || {}).mPerPx || 0, rw = K.num((T || {}).rw); return rw > 0 && m ? rw / 1000 / m : ((T || {}).w || 3) * u; }
export function tagBox(ctx, text, x, y, u, o = {}) { const fs = (o.size || 11) * u; ctx.save(); ctx.font = `${o.bold === false ? '' : 'bold '}${fs}px ${FONT}`; const w = ctx.measureText(text).width + fs * .7, h = fs * 1.35; ctx.restore(); return [x - w / 2, y - h / 2, w, h]; }
// which measurements print on the plan: 'all' (each length and the total), 'totals', or 'off'
export const measOf = sheet => sheet.meas || (sheet.segLabels === false ? 'totals' : 'all');
export const showsLen = (sheet, o) => measOf(sheet) !== 'off' && !o.nolab;
const AT = new WeakMap();   // where each run's total label was last placed (it moves aside to stay clear of other labels)
const hits = (a, b, pad) => a[0] < b[0] + b[2] + pad && b[0] < a[0] + a[2] + pad && a[1] < b[1] + b[3] + pad && b[1] < a[1] + a[3] + pad;
function alongRun(pts, f) { const L = K.polyLen(pts); let run = 0; for (let i = 1; i < pts.length; i++) { const d = K.dist(pts[i - 1], pts[i]); if (d > 0 && run + d >= L * f) { const t = (L * f - run) / d; return [[pts[i - 1][0] + t * (pts[i][0] - pts[i - 1][0]), pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1])], [(pts[i][1] - pts[i - 1][1]) / d, -(pts[i][0] - pts[i - 1][0]) / d]]; } run += d; } return [pts[0], [0, -1]]; }
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
// where the total-length label of a run sits: beside the middle of the run, unless it has been dragged elsewhere
export function totalAt(o, u) {
  if (!o.lo && AT.has(o)) return AT.get(o);
  const pts = K.pathOf(o), L = K.polyLen(pts); let run = 0, at = pts[0], nrm = [0, -1];
  for (let i = 1; i < pts.length; i++) { const d = K.dist(pts[i - 1], pts[i]); if (run + d >= L / 2 && d > 0) { const t = (L / 2 - run) / d; at = [pts[i - 1][0] + t * (pts[i][0] - pts[i - 1][0]), pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1])]; nrm = [(pts[i][1] - pts[i - 1][1]) / d, -(pts[i][0] - pts[i - 1][0]) / d]; break; } run += d; }
  const off = o.lo || [nrm[0] * 26 * u, nrm[1] * 26 * u]; return [at[0] + off[0], at[1] + off[1], at];
}

/* ---------- symbols (drawn about 0,0, pointing right, about 2 units across) ---------- */
const SYM = {
  gate(c, col) { c.lineWidth = .16; c.strokeStyle = col; c.fillStyle = col; c.beginPath(); c.arc(-1, 0, .16, 0, 7); c.fill(); c.beginPath(); c.arc(1, 0, .16, 0, 7); c.fill(); c.beginPath(); c.moveTo(-1, 0); c.lineTo(-.1, -.72); c.stroke(); c.setLineDash([.12, .12]); c.lineWidth = .08; c.beginPath(); c.arc(-1, 0, 1.15, -0.68, 0); c.stroke(); c.setLineDash([]); },
  egress(c, col) { SYM.gate(c, col); c.fillStyle = col; c.beginPath(); c.moveTo(.2, .35); c.lineTo(.2, .95); c.lineTo(-.15, .95); c.lineTo(.4, 1.5); c.lineTo(.95, .95); c.lineTo(.6, .95); c.lineTo(.6, .35); c.closePath(); c.fill(); },
  reader(c, col) { c.fillStyle = '#fff'; c.strokeStyle = col; c.lineWidth = .16; rr(c, -.7, -.9, 1.4, 1.8, .22); c.fill(); c.stroke(); c.fillStyle = col; c.beginPath(); c.arc(0, -.3, .3, 0, 7); c.fill(); c.fillRect(-.4, .3, .8, .14); },
  bollard(c, col) { c.fillStyle = col; c.strokeStyle = '#fff'; c.lineWidth = .16; c.beginPath(); c.arc(0, 0, .62, 0, 7); c.fill(); c.stroke(); c.beginPath(); c.arc(0, 0, .22, 0, 7); c.fillStyle = '#fff'; c.fill(); },
  north(c) { c.fillStyle = '#18232f'; c.strokeStyle = '#18232f'; c.lineWidth = .1; c.beginPath(); c.moveTo(0, -1.5); c.lineTo(.6, .9); c.lineTo(0, .45); c.closePath(); c.fill(); c.beginPath(); c.moveTo(0, -1.5); c.lineTo(-.6, .9); c.lineTo(0, .45); c.closePath(); c.stroke(); c.font = `bold 1px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillText('N', 0, -1.75); },
  cctv(c, col) { c.fillStyle = col; c.strokeStyle = '#fff'; c.lineWidth = .14; rr(c, -.95, -.5, 1.35, 1, .2); c.fill(); c.stroke(); c.beginPath(); c.moveTo(.4, -.28); c.lineTo(1.05, -.6); c.lineTo(1.05, .6); c.lineTo(.4, .28); c.closePath(); c.fill(); c.stroke(); }
};
export function drawSymbol(ctx, sym, x, y, rot, size, col) { ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0); ctx.scale(size, size); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; (SYM[sym] || SYM.bollard)(ctx, col || '#18232f'); ctx.restore(); }
export const camRange = (o, sheet, u) => { const m = (sheet.scale || {}).mPerPx; return m > 0 ? (o.range || 15) / m : 150 * u; };

/* ---------- one object ---------- */
function cloud(ctx, x, y, w, h, r) {
  const P = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]; ctx.beginPath();
  for (let e = 0; e < 4; e++) { const a = P[e], b = P[(e + 1) % 4], len = K.dist(a, b), n = Math.max(1, Math.round(len / (2 * r))), th = Math.atan2(b[1] - a[1], b[0] - a[0]), st = len / n;
    for (let i = 0; i < n; i++) { const cx = a[0] + Math.cos(th) * st * (i + .5), cy = a[1] + Math.sin(th) * st * (i + .5); ctx.arc(cx, cy, st / 2, th + Math.PI, th + 2 * Math.PI); } }
  ctx.closePath();
}
export function arrowHead(ctx, a, b, size) { const th = Math.atan2(b[1] - a[1], b[0] - a[0]); ctx.beginPath(); ctx.moveTo(b[0], b[1]); ctx.lineTo(b[0] - size * Math.cos(th - .42), b[1] - size * Math.sin(th - .42)); ctx.lineTo(b[0] - size * Math.cos(th + .42), b[1] - size * Math.sin(th + .42)); ctx.closePath(); ctx.fill(); }
export function textLines(o) { return String(o.text || '').split('\n'); }
export function textBox(ctx, o, u) { const fs = (o.size || 14) * u; ctx.save(); ctx.font = `${o.bold ? 'bold ' : ''}${fs}px ${FONT}`; const L = textLines(o), w = Math.max(fs, ...L.map(t => ctx.measureText(t).width)); ctx.restore(); return [o.x, o.y, w, L.length * fs * 1.25, fs]; }
// the point on a box's edge nearest to where a leader line should leave it
const edgePoint = (r, p) => { const cx = r[0] + r[2] / 2, cy = r[1] + r[3] / 2, dx = p[0] - cx, dy = p[1] - cy; if (!dx && !dy) return [cx, cy]; const k = Math.min(Math.abs(dx) > 1e-9 ? r[2] / 2 / Math.abs(dx) : 1e9, Math.abs(dy) > 1e-9 ? r[3] / 2 / Math.abs(dy) : 1e9); return [cx + dx * k, cy + dy * k]; };
export const insetLabelH = (o, u) => o.label ? 20 * u : 0;
// between a detail picture's own pixels and where they sit on the sheet (allowing for its frame, size and turn)
export function insetMap(I, im) {
  const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, [dw, dh] = insetDrawn(I, im), c = Math.cos(I.rot || 0), s = Math.sin(I.rot || 0), cx = I.x + I.w / 2, cy = I.y + I.h / 2;
  return { iw, ih, toSheet: p => { const x = (p[0] - iw / 2) * dw / iw, y = (p[1] - ih / 2) * dh / ih; return [cx + c * x - s * y, cy + s * x + c * y]; }, toPhoto: p => { const x = p[0] - cx, y = p[1] - cy; return [(c * x + s * y) * iw / dw + iw / 2, (-s * x + c * y) * ih / dh + ih / 2]; } };
}
const pairs4 = f => [0, 1, 2, 3].map(i => [f[i * 2], f[i * 2 + 1]]);
// the working numbers for a photo matched to the plan: {H, hz, front, hc (camera height in metres), found (worked out from the points, or null)}
export function photoMatch(o, sheet, im) {
  const m = o.match; if (!m || !m.pl || m.pl.length < 8 || !m.ph || m.ph.length < 8) return null; const pl = pairs4(m.pl), H = K.solveH(pl, pairs4(m.ph)); if (!H) return null; const hz = K.horizon(H); if (!hz) return null;
  const c = K.centroid(pl), front = Math.sign(K.applyH(H, c)[2]) || 1, mpp = (sheet.scale || {}).mPerPx || 0, cam = im && mpp ? K.camFromH(H, im.naturalWidth || im.width, im.naturalHeight || im.height) : null, found = cam && cam.h * mpp > .8 && cam.h * mpp < 6 ? K.round(cam.h * mpp, 1) : null;
  return { H, hz, front, found, ground: K.applyH(H, c),   // ground: a photo point known to be on the ground side of the horizon
    hc: K.num(m.hc) > 0 ? K.num(m.hc) : found || 1.6 };
}
// the outlines on the plan that limit what shows in a matched photo, as lists of points
export const photoAreas = o => ((o.match || {}).areas || []).map(a => { const P = []; for (let i = 0; i + 1 < (a.p || []).length; i += 2) P.push([a.p[i], a.p[i + 1]]); return P; }).filter(P => P.length > 2);
// the runs drawn on the plan, stood up in the photo at each line type's height
function photoFences(ctx, o, sheet, im, u) {
  const P = photoMatch(o, sheet, im); if (!P) return; const I = o.inset, M = insetMap(I, im), mpp = (sheet.scale || {}).mPerPx || 0, lw = Math.max(1.4 * u, I.w / 260);
  ctx.save(); ctx.beginPath(); ctx.rect(I.x, I.y, I.w, I.h); ctx.clip(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const off = o.match.off || [], areas = photoAreas(o);
  (sheet.objs || []).forEach(r => { if (r.t !== 'line' || r.pts.length < 2) return; const T = typeOf(sheet, r); if (!T || T.kind !== 'len' || off.includes(T.id)) return; const ht = K.num(T.ph) || (T.look === 'gate' ? 2.2 : 0), pts = K.pathOf(r);
    K.clipRun(pts, areas).flatMap(part => K.fenceOnPhoto(P.H, P.hz, part, ht / P.hc, mpp ? 2.5 / mpp : 0, P.front)).forEach(pc => { const B = pc.base.map(M.toSheet), Tp = pc.top.map(M.toSheet), line = A => { ctx.beginPath(); A.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); };
      if (ht > 0) { ctx.beginPath(); B.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); for (let i = Tp.length - 1; i >= 0; i--) ctx.lineTo(Tp[i][0], Tp[i][1]); ctx.closePath(); const lk = T.look || '', pat = mpp && lk && !['solid', 'trans', 'outline', 'gate'].includes(lk);
        if (lk !== 'outline') { ctx.fillStyle = lk === 'solid' ? rgba(T.col, .92) : lk === 'trans' ? rgba(T.col, .4) : pat ? (lk === 'image' ? ((T.tex || {}).clear ? 'rgba(0,0,0,0)' : '#fff') : rgba('#ffffff', .55)) : rgba(T.col, .22); ctx.fill(); }
        if (pat) { const per = period(T, sheet, u), Hp = ht / mpp; const src = finishSrc(T), pv = lk === 'image' && K.num((T.tex || {}).mh) > 0 ? K.num(T.tex.mh) / 1000 / mpp : 0; for (let i = 1; i < B.length; i++) panelFinish(ctx, src, per, B[i - 1], B[i], Tp[i - 1], Tp[i], pc.s[i - 1], pc.s[i], Hp, pv); }
        if (!lk) { ctx.strokeStyle = rgba(T.col, .8); ctx.lineWidth = lw * .45; ctx.beginPath(); B.forEach((q, i) => { ctx.moveTo(q[0], q[1]); ctx.lineTo(Tp[i][0], Tp[i][1]); }); ctx.stroke(); }   // posts, for a plain fence; a wall with a finish has none
        else { ctx.strokeStyle = T.col; ctx.lineWidth = lw * .6; [0, B.length - 1].forEach(i => { ctx.beginPath(); ctx.moveTo(B[i][0], B[i][1]); ctx.lineTo(Tp[i][0], Tp[i][1]); ctx.stroke(); }); }
        if (lk === 'gate') { const n = B.length, lenM = mpp ? (pc.s[n - 1] - pc.s[0]) * mpp : 0, at = (A, f) => { const x = f * (n - 1), i = Math.min(n - 2, Math.floor(x)), t = x - i; return [A[i][0] + (A[i + 1][0] - A[i][0]) * t, A[i][1] + (A[i + 1][1] - A[i][1]) * t]; }, up = (f, h) => { const g = at(B, f), t = at(Tp, f); return [g[0] + (t[0] - g[0]) * h, g[1] + (t[1] - g[1]) * h]; }, ln = (p, q) => { ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); };
          const bars = Math.max(6, Math.min(48, Math.round((lenM || 1.5) / .13))), dbl = lenM > 2.4; ctx.strokeStyle = T.col; ctx.lineWidth = lw * .3; for (let i = 1; i < bars; i++) ln(up(i / bars, .06), up(i / bars, .97));   // bars
          ctx.lineWidth = lw * .8; [.06, .5, .97].forEach(h => { ctx.beginPath(); for (let i = 0; i <= 12; i++) { const q = up(i / 12, h); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); } ctx.stroke(); });   // rails
          ctx.lineWidth = lw * 1.7; ln(up(0, 0), up(0, 1.04)); ln(up(1, 0), up(1, 1.04)); if (dbl) { ctx.lineWidth = lw; ln(up(.5, .06), up(.5, .97)); }   // posts, and the meeting stile of a pair
          const tp = up(.5, 1); tag(ctx, T.name, tp[0], tp[1] - 9 * u, u, T.col, { size: 8.5, fill: T.col, ink: '#fff', border: false }); }
        ctx.strokeStyle = T.col; ctx.lineWidth = lw; line(Tp); ctx.stroke();
        // a second plane above the fence: the cranked top with its wires, leaning out from the top of the mesh
        const tp = T.top; if (tp && K.num(tp.len) > 0 && mpp) { const L = K.num(tp.len) / 1000, a = (K.num(tp.ang) || 45) * Math.PI / 180, d = L * Math.sin(a) / mpp * (r.flip ? -1 : 1), rise = L * Math.cos(a), N = pc.pl.length;
          const tips = pc.pl.map((q, i) => { const p0 = pc.pl[Math.max(0, i - 1)], p1 = pc.pl[Math.min(N - 1, i + 1)], l = K.dist(p0, p1) || 1, g = K.applyH(P.H, [q[0] + (p1[1] - p0[1]) / l * d, q[1] - (p1[0] - p0[0]) / l * d]); return g[2] * P.front > 1e-9 && isFinite(g[0]) && isFinite(g[1]) ? M.toSheet(K.lift(P.hz, g, (ht + rise) / P.hc)) : null; });
          const src = tp.src ? texImg(tp.src) : null, per = (K.num(tp.mm) || 2400) / 1000 / mpp;
          for (let i = 1; i < N; i++) { if (!tips[i - 1] || !tips[i]) continue; if (src) { if (!tp.clear) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(Tp[i - 1][0], Tp[i - 1][1]); ctx.lineTo(Tp[i][0], Tp[i][1]); ctx.lineTo(tips[i][0], tips[i][1]); ctx.lineTo(tips[i - 1][0], tips[i - 1][1]); ctx.closePath(); ctx.fill(); } panelFinish(ctx, src, per, Tp[i - 1], Tp[i], tips[i - 1], tips[i], pc.s[i - 1], pc.s[i], L / mpp, L / mpp); }   // the top sample is fitted once over the arm length, never repeated up it
            else { ctx.strokeStyle = rgba(T.col, .85); ctx.lineWidth = lw * .3; for (const f of [.25, .5, .75, 1]) { ctx.beginPath(); ctx.moveTo(Tp[i - 1][0] + (tips[i - 1][0] - Tp[i - 1][0]) * f, Tp[i - 1][1] + (tips[i - 1][1] - Tp[i - 1][1]) * f); ctx.lineTo(Tp[i][0] + (tips[i][0] - Tp[i][0]) * f, Tp[i][1] + (tips[i][1] - Tp[i][1]) * f); ctx.stroke(); } } }   // no sample: plain wires
          if (!src) { ctx.strokeStyle = T.col; ctx.lineWidth = lw * .7; tips.forEach((t, i) => { if (!t) return; ctx.beginPath(); ctx.moveTo(Tp[i][0], Tp[i][1]); ctx.lineTo(t[0], t[1]); ctx.stroke(); }); } }   // and the arms
      }
      ctx.strokeStyle = T.col; ctx.lineWidth = ht > 0 ? lw * .7 : lw; if (T.dash) ctx.setLineDash([lw * 3, lw * 2]); line(B); ctx.stroke(); ctx.setLineDash([]); }); });
  // gates, bollards, card readers and cameras placed on the plan stand up in the photo too
  const proj = (q, h) => { const g = K.applyH(P.H, q); if (!(g[2] * P.front > 1e-9) || !isFinite(g[0]) || !isFinite(g[1])) return null; return [M.toSheet([g[0], g[1]]), M.toSheet(K.lift(P.hz, g, h / P.hc))]; }, seg = (a, b) => { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); };
  const shown = q => !areas.length || areas.some(A => K.inPoly(q, A)), mid = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  (sheet.objs || []).forEach(r => { if ((r.t !== 'sym' && r.t !== 'cam') || r.sym === 'north') return; const T = typeOf(sheet, r); if (!T || off.includes(T.id) || !shown([r.x, r.y])) return; const kind = r.t === 'cam' ? 'cctv' : (T.sym || r.sym), sz = K.photoSize({ ...T, sym: kind, ph: K.num(r.ph) > 0 ? r.ph : T.ph, pw: K.num(r.pw) > 0 ? r.pw : T.pw }), col = T.col || '#18232f';   // a symbol's own size in the photo wins over its type's
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.setLineDash([]);
    if (sz.w && mpp) { const hw = sz.w / 2 / mpp, c = Math.cos(r.rot || 0), sn = Math.sin(r.rot || 0), A = proj([r.x - c * hw, r.y - sn * hw], sz.h), B = proj([r.x + c * hw, r.y + sn * hw], sz.h); if (!A || !B) return;
      ctx.beginPath(); ctx.moveTo(A[0][0], A[0][1]); ctx.lineTo(B[0][0], B[0][1]); ctx.lineTo(B[1][0], B[1][1]); ctx.lineTo(A[1][0], A[1][1]); ctx.closePath(); ctx.fillStyle = rgba(col, .3); ctx.fill();
      ctx.lineWidth = lw * .5; for (let i = 1; i < 8; i++) seg(mid(A[0], B[0], i / 8), mid(A[1], B[1], i / 8));                                           // bars
      ctx.lineWidth = lw * .8; seg(A[0], B[0]); seg(A[1], B[1]); seg(mid(A[0], A[1], .5), mid(B[0], B[1], .5)); ctx.lineWidth = lw * 1.5; seg(A[0], A[1]); seg(B[0], B[1]);   // rails and posts
      const tp = mid(A[1], B[1], .5); tag(ctx, r.label || T.name, tp[0], tp[1] - 9 * u, u, col, { size: 8.5, fill: col, ink: '#fff', border: false }); return; }
    const S = proj([r.x, r.y], sz.h); if (!S) return; const len = K.dist(S[0], S[1]);
    if (kind === 'cctv') { ctx.lineWidth = lw * .9; seg(S[0], S[1]); const g = Math.max(3 * u, Math.min(9 * u, len * .16)); drawSymbol(ctx, 'cctv', S[1][0], S[1][1], 0, g, col); tag(ctx, 'CAM ' + (r.n == null ? '' : r.n), S[1][0], S[1][1] - g * 1.6 - 5 * u, u, col, { size: 8, fill: col, ink: '#fff', border: false }); }
    else if (kind === 'reader') { ctx.lineWidth = lw * .9; seg(S[0], S[1]); const g = Math.max(2 * u, len * .16); ctx.fillStyle = '#fff'; ctx.lineWidth = lw * .6; ctx.fillRect(S[1][0] - g * .6, S[1][1] - g * .2, g * 1.2, g * 1.6); ctx.strokeRect(S[1][0] - g * .6, S[1][1] - g * .2, g * 1.2, g * 1.6); }
    else { ctx.lineCap = 'butt'; ctx.lineWidth = Math.max(lw * 1.6, len * .22); seg(S[0], S[1]); ctx.lineCap = 'round'; ctx.beginPath(); ctx.ellipse(S[1][0], S[1][1], ctx.lineWidth / 2, ctx.lineWidth / 5, 0, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = lw * .4; ctx.stroke(); } });
  ctx.restore();
}
// A callout's mark on the plan (the dashed box or circle) can be turned to sit square with a building drawn at an angle.
export const markGeom = o => { const [x, y, w, h] = norm(o.a, o.b); return { cx: x + w / 2, cy: y + h / 2, w, h, rot: o.mrot || 0 }; };
export const markLocal = (g, p) => { const c = Math.cos(g.rot), s = Math.sin(g.rot), dx = p[0] - g.cx, dy = p[1] - g.cy; return [c * dx + s * dy, -s * dx + c * dy]; };
export const markWorld = (g, q) => { const c = Math.cos(g.rot), s = Math.sin(g.rot); return [g.cx + c * q[0] - s * q[1], g.cy + s * q[0] + c * q[1]]; };
// A callout's detail picture can be turned inside its frame. The frame is the upright box round the turned picture.
// the size the picture itself is drawn at, given its frame and turn
export function insetDrawn(I, im) { const c = Math.abs(Math.cos(I.rot || 0)), s = Math.abs(Math.sin(I.rot || 0)), ar = (im.naturalHeight || im.height) / (im.naturalWidth || im.width), dw = I.w / (c + ar * s); return [dw, dw * ar]; }
// turn the picture to a new angle: it keeps its size and its centre, and the frame is refitted round it
export function insetTurn(I, im, rot) { const [dw, dh] = insetDrawn(I, im), cx = I.x + I.w / 2, cy = I.y + I.h / 2, c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot)), w = dw * c + dh * s, h = dw * s + dh * c; return { ...I, rot, w, h, x: cx - w / 2, y: cy - h / 2 }; }

export function drawObj(ctx, o, sheet, imgs, u, opt = {}) {
  const T = typeOf(sheet, o), m = (sheet.scale || {}).mPerPx || 0, dp = sheet.dec == null ? 1 : sheet.dec; ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; if (opt.ghost && opt.ghost === o.id) ctx.globalAlpha = .35;   // the item being placed is faint, so the plan under it stays readable
  if (o.t === 'line') {
    const col = (T || {}).col || '#d92d20', w = ((T || {}).w || 3) * u, area = T && T.kind === 'area', pts = o.pts, path = K.pathOf(o, area); if (!pts.length) { ctx.restore(); return; }
    ctx.beginPath(); path.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    const gate = !area && (T || {}).look === 'gate', look = (T || {}).look === 'gate' ? '' : (T || {}).look || '', P = look ? paint(ctx, T, period(T, sheet, u)) : undefined, W = area ? w : lineW(T, sheet, u), band = !area && K.num((T || {}).rw) > 0 && m > 0;
    if (area && pts.length > 2) { const f = look ? P : rgba(col, .16); if (f) { ctx.fillStyle = f; ctx.fill(); } }
    if (band) { ctx.lineCap = 'butt'; ctx.lineJoin = 'miter'; }
    if (gate && path.length > 1) {   // a gate drawn like a run, post to post: the leaf, its posts and the way it swings (two leaves when wider than 2.4 m)
      const a = path[0], b = path[path.length - 1], L = K.dist(a, b) || 1, dx = (b[0] - a[0]) / L, dy = (b[1] - a[1]) / L, sd = o.flip ? -1 : 1, nx = dy * sd, ny = -dx * sd, dbl = m > 0 && L * m > 2.4, ps = Math.max(2.6 * u, w * .9), a0 = Math.atan2(dy, dx);
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = Math.max(w, 2 * u); ctx.lineCap = 'butt'; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); [a, b].forEach(q => ctx.fillRect(q[0] - ps, q[1] - ps, 2 * ps, 2 * ps));
      ctx.lineWidth = Math.max(.8 * u, w * .3); ctx.setLineDash([3 * u, 2.4 * u]); const swing = (c, r, from, ccw) => { ctx.beginPath(); ctx.arc(c[0], c[1], r, from, from + (ccw ? -1 : 1) * Math.PI / 2, ccw); ctx.stroke(); ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(c[0] + nx * r, c[1] + ny * r); ctx.stroke(); ctx.setLineDash([3 * u, 2.4 * u]); }, ccw = sd > 0;
      if (dbl) { swing(a, L / 2, a0, ccw); swing(b, L / 2, a0 + Math.PI, !ccw); } else swing(a, L, a0, ccw); ctx.setLineDash([]); ctx.lineCap = 'round'; }
    else if (area || !band || !look || look === 'solid') { ctx.strokeStyle = col; ctx.lineWidth = W; if (T && T.dash) ctx.setLineDash([w * 3, w * 2.2]); ctx.stroke(); ctx.setLineDash([]); }
    else if (look === 'trans') { ctx.strokeStyle = P; ctx.lineWidth = W; ctx.stroke(); }
    else if (look === 'image' && (T.tex || {}).clear) { ctx.strokeStyle = P; ctx.lineWidth = W; ctx.stroke(); }   // a see-through sample (mesh): the plan shows between the bars
    else { const e = Math.max(.6 * u, Math.min(W * .1, 1.3 * u)); ctx.strokeStyle = col; ctx.lineWidth = W; ctx.stroke(); if (W > 2 * e) { ctx.strokeStyle = '#fff'; ctx.lineWidth = W - 2 * e; ctx.stroke(); if (P) { ctx.strokeStyle = P; ctx.stroke(); } } }   // a wall: two edges with the finish between
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (opt.labels !== false && pts.length > 1) {
      const unitTxt = area ? 'm²' : 'm', mode = measOf(sheet), J = opt.lab || { tot: [], seg: [] };
      if (area) { if (pts.length > 2 && showsLen(sheet, o)) { const c = K.centroid(pts), q = K.polyArea(path) * m * m, x = c[0] + ((o.lo || [0, 0])[0]), y = c[1] + ((o.lo || [0, 0])[1]), txt = m ? K.fmtQty(K.round(q, dp), dp, unitTxt) : 'Set the scale'; J.tot.push({ fixed: [x, y], txt, col, size: 10.5 }); } }
      else if (showsLen(sheet, o)) {
        const segs = path, many = segs.length > 2, each = many && mode === 'all' && m && !o.curve;
        if (each) for (let i = 1; i < segs.length; i++) { const sa = segs[i - 1], sb = segs[i], d = K.dist(sa, sb); if (d > 0) J.seg.push({ a: sa, b: sb, d, w, txt: K.fmtQty(K.round(d * m, dp), dp, unitTxt), col }); }
        const q = K.round(K.polyLen(path) * m, dp);
        J.tot.push({ o, segs, w, txt: m ? K.fmtQty(q, dp, unitTxt) + (each ? ' total' : '') : 'Set the scale', col, size: 10.5 });
      } else AT.delete(o);
      if (!opt.lab) placeLabels(ctx, J, u);
    }
  } else if (o.t === 'sym') {
    const size = (o.size || 11) * u, col = (T || {}).col || o.col || '#18232f', ic = symAt(o);
    if (o.off) { ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, 1.1 * u); ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(ic[0], ic[1]); ctx.stroke(); ctx.fillStyle = col; ctx.strokeStyle = '#fff'; ctx.lineWidth = .8 * u; ctx.beginPath(); ctx.arc(o.x, o.y, 2.4 * u, 0, 7); ctx.fill(); ctx.stroke(); }   // pulled aside: a dot on the exact point, a leader to the symbol
    drawSymbol(ctx, o.sym, ic[0], ic[1], o.rot, size, col); if (opt.lab) { (opt.lab.keep = opt.lab.keep || []).push([ic[0] - size * 1.3, ic[1] - size * 1.3, size * 2.6, size * 2.6], [o.x - 4 * u, o.y - 4 * u, 8 * u, 8 * u]); }
    if (o.label && opt.labels !== false) tag(ctx, o.label, ic[0], ic[1] + size * 2.1, u, (T || {}).col || '#18232f', { size: 9, border: false });
  } else if (o.t === 'cam') {
    const col = (T || {}).col || '#0e7090', R = camRange(o, sheet, u), half = (o.fov == null ? 90 : o.fov) * Math.PI / 360, d = o.dir || 0;
    ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.arc(o.x, o.y, R, d - half, d + half); ctx.closePath(); ctx.fillStyle = rgba(col, .17); ctx.fill(); ctx.strokeStyle = rgba(col, .85); ctx.lineWidth = Math.max(1, 1.1 * u); ctx.setLineDash([5 * u, 3 * u]); ctx.stroke(); ctx.setLineDash([]);
    drawSymbol(ctx, 'cctv', o.x, o.y, d, 8 * u, col);
    if (opt.labels !== false) { const r = 9.5 * u, lx = o.x - Math.cos(d) * 20 * u, ly = o.y - Math.sin(d) * 20 * u; ctx.beginPath(); ctx.arc(lx, ly, r, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1.4 * u; ctx.stroke(); ctx.fillStyle = col; ctx.font = `bold ${10.5 * u}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(o.n == null ? '' : o.n), lx, ly + u * .5);
      if (m && o.showRange !== false) tag(ctx, `${K.fmtQty(o.range || 15, 0)} m, ${Math.round(o.fov == null ? 90 : o.fov)}°`, o.x + Math.cos(d) * R * .62, o.y + Math.sin(d) * R * .62, u, col, { size: 8.5, border: false, bold: false }); }
  } else if (o.t === 'text') {
    const [x, y, w, h, fs] = textBox(ctx, o, u), pad = fs * .3;
    if (o.bg !== false) { ctx.fillStyle = 'rgba(255,255,255,.93)'; rr(ctx, x - pad, y - pad, w + pad * 2, h + pad * 2, pad); ctx.fill(); if (o.box) { ctx.strokeStyle = o.col || '#d92d20'; ctx.lineWidth = Math.max(1, u); ctx.stroke(); } }
    ctx.fillStyle = o.col || '#d92d20'; ctx.font = `${o.bold ? 'bold ' : ''}${fs}px ${FONT}`; ctx.textBaseline = 'top'; ctx.textAlign = 'left'; textLines(o).forEach((t, i) => ctx.fillText(t, x, y + i * fs * 1.25 + fs * .1));
  } else if (o.t === 'arrow') {
    const w = (o.w || 2.5) * u, hd = Math.max(9 * u, w * 4), th = Math.atan2(o.b[1] - o.a[1], o.b[0] - o.a[0]); ctx.strokeStyle = ctx.fillStyle = o.col || '#d92d20'; ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(o.a[0], o.a[1]); ctx.lineTo(o.b[0] - Math.cos(th) * hd * .7, o.b[1] - Math.sin(th) * hd * .7); ctx.stroke(); arrowHead(ctx, o.a, o.b, hd);
  } else if (o.t === 'rect' || o.t === 'ell' || o.t === 'cloud' || o.t === 'hl') {
    const [x, y, w, h] = norm(o.a, o.b); ctx.strokeStyle = o.col || '#d92d20'; ctx.lineWidth = (o.w || 2.5) * u;
    if (o.t === 'hl') { ctx.fillStyle = rgba(o.col || '#fdb022', .36); ctx.fillRect(x, y, w, h); }
    else if (o.t === 'rect') { if (o.fill) { ctx.fillStyle = rgba(o.col || '#d92d20', .14); ctx.fillRect(x, y, w, h); } ctx.strokeRect(x, y, w, h); }
    else if (o.t === 'ell') { ctx.beginPath(); ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 7); if (o.fill) { ctx.fillStyle = rgba(o.col || '#d92d20', .14); ctx.fill(); } ctx.stroke(); }
    else { cloud(ctx, x, y, w, h, Math.max(5 * u, Math.min(w, h) / 9)); ctx.stroke(); }
  } else if (o.t === 'pen') {
    ctx.strokeStyle = o.col || '#d92d20'; ctx.lineWidth = (o.w || 2.5) * u; ctx.beginPath(); o.pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke();
  } else if (o.t === 'callout') {
    const col = o.col || '#d92d20', [x, y, w, h] = norm(o.a, o.b), I = o.inset, lw = 2.2 * u; ctx.strokeStyle = col; ctx.lineWidth = lw;
    const g = markGeom(o);
    if (I) { const lh = insetLabelH(o, u), box = [I.x, I.y, I.w, I.h + lh], d = markLocal(g, [box[0] + box[2] / 2, box[1] + box[3] / 2]);   // the leader leaves the mark's edge on the side facing the detail
      const fl = o.shape === 'circ' ? (() => { const k = 1 / (Math.hypot(d[0] / (w / 2 || 1), d[1] / (h / 2 || 1)) || 1); return [d[0] * k, d[1] * k]; })() : edgePoint([-w / 2, -h / 2, w, h], d), from = markWorld(g, fl), to = edgePoint(box, [g.cx, g.cy]);
      ctx.beginPath(); ctx.moveTo(from[0], from[1]); ctx.lineTo(to[0], to[1]); ctx.stroke(); }
    ctx.save(); ctx.translate(g.cx, g.cy); ctx.rotate(g.rot); ctx.setLineDash([lw * 3, lw * 2]); if (o.shape === 'circ') { ctx.beginPath(); ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, 7); ctx.stroke(); } else ctx.strokeRect(-w / 2, -h / 2, w, h); ctx.restore(); ctx.setLineDash([]);
    if (o.tag) { const t = markWorld(g, [0, -h / 2 - 11 * u]); tag(ctx, o.tag, t[0], t[1], u, col, { size: 10, fill: col, ink: '#fff', border: false }); }
    if (I) { const im = imgs[o.id], lh = insetLabelH(o, u); ctx.fillStyle = '#fff'; ctx.fillRect(I.x, I.y, I.w, I.h + lh);
      if (im && I.rot) { const [dw, dh] = insetDrawn(I, im); ctx.save(); ctx.beginPath(); ctx.rect(I.x, I.y, I.w, I.h); ctx.clip(); ctx.translate(I.x + I.w / 2, I.y + I.h / 2); ctx.rotate(I.rot); ctx.drawImage(im, -dw / 2, -dh / 2, dw, dh); ctx.restore(); }
      else if (im) ctx.drawImage(im, I.x, I.y, I.w, I.h); else { ctx.fillStyle = '#eef1f4'; ctx.fillRect(I.x, I.y, I.w, I.h); }
      if (im && o.match) photoFences(ctx, o, sheet, im, u);
      if (lh) { ctx.fillStyle = col; ctx.fillRect(I.x, I.y + I.h, I.w, lh); ctx.fillStyle = '#fff'; let fs = 11.5 * u; ctx.font = `bold ${fs}px ${FONT}`; const tw = ctx.measureText(o.label).width; if (tw > I.w - 8 * u) { fs *= (I.w - 8 * u) / tw; ctx.font = `bold ${fs}px ${FONT}`; } ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(o.label, I.x + 4 * u, I.y + I.h + lh / 2 + u * .4); }
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.strokeRect(I.x, I.y, I.w, I.h + lh); }
  } else if (o.t === 'bar') {
    if (m) { const len = K.niceBar(m, 190 * u), px = len / m, h = 5 * u, n = 4; ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fillRect(o.x - 8 * u, o.y - 16 * u, px + 34 * u, 30 * u);
      for (let i = 0; i < n; i++) { ctx.fillStyle = i % 2 ? '#fff' : '#18232f'; ctx.fillRect(o.x + px * i / n, o.y, px / n, h); } ctx.strokeStyle = '#18232f'; ctx.lineWidth = Math.max(1, u * .7); ctx.strokeRect(o.x, o.y, px, h);
      ctx.fillStyle = '#18232f'; ctx.font = `bold ${9.5 * u}px ${FONT}`; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'center'; ctx.fillText('0', o.x, o.y - 3 * u); ctx.fillText(K.fmtQty(len / 2, 1), o.x + px / 2, o.y - 3 * u); ctx.fillText(K.fmtQty(len, 1) + ' m', o.x + px, o.y - 3 * u); }
  }
  ctx.restore();
}
// Measurement labels go on after every item is drawn, so no line runs over them. Totals are placed first and step along or across
// their run to stay clear of each other; a single-length label that would land on another label is left off.
function placeLabels(ctx, J, u) {
  const boxes = (J.keep || []).slice(), pad = 3 * u, clear = b => !boxes.some(x => hits(b, x, pad));   // keep: symbols and their exact points, which labels stay off
  J.tot.forEach(j => {
    if (j.fixed) { boxes.push(tag(ctx, j.txt, j.fixed[0], j.fixed[1], u, j.col, { size: j.size })); return; }
    const o = j.o, b0 = tagBox(ctx, j.txt, 0, 0, u, { size: j.size }); let at = null;
    if (o.lo) { AT.delete(o); at = totalAt(o, u); ctx.strokeStyle = j.col; ctx.lineWidth = Math.max(1, u * .8); ctx.beginPath(); ctx.moveTo(at[2][0], at[2][1]); ctx.lineTo(at[0], at[1]); ctx.stroke(); }
    else { let first = null; for (const f of [.5, .3, .7, .15, .85]) { for (const sd of [1, -1]) { const [p, n] = alongRun(j.segs, f), off = Math.abs(n[0]) * b0[2] / 2 + Math.abs(n[1]) * b0[3] / 2 + j.w / 2 + 5 * u, c = [p[0] + n[0] * off * sd, p[1] + n[1] * off * sd, p]; first = first || c; if (clear([c[0] - b0[2] / 2, c[1] - b0[3] / 2, b0[2], b0[3]])) { at = c; break; } } if (at) break; } at = at || first; AT.set(o, at); }
    boxes.push(tag(ctx, j.txt, at[0], at[1], u, j.col, { size: j.size }));
  });
  J.seg.forEach(j => { const O = { size: 8.5, border: false, bold: false }, b0 = tagBox(ctx, j.txt, 0, 0, u, O); if (j.d < b0[2] * 1.25) return; const n = [(j.b[1] - j.a[1]) / j.d, -(j.b[0] - j.a[0]) / j.d], mx = (j.a[0] + j.b[0]) / 2, my = (j.a[1] + j.b[1]) / 2, off = Math.abs(n[0]) * b0[2] / 2 + Math.abs(n[1]) * b0[3] / 2 + j.w / 2 + 3 * u;
    for (const sd of [-1, 1]) { const x = mx + n[0] * off * sd, y = my + n[1] * off * sd, b = [x - b0[2] / 2, y - b0[3] / 2, b0[2], b0[3]]; if (clear(b)) { boxes.push(tag(ctx, j.txt, x, y, u, j.col, O)); return; } } });
}
export function drawObjs(ctx, sheet, imgs, u, opt = {}) { const lab = { tot: [], seg: [] }; (sheet.objs || []).forEach(o => drawObj(ctx, o, sheet, imgs, u, { ...opt, lab })); if (opt.labels !== false && !opt.quiet) placeLabels(ctx, lab, u); }   // quiet: measurements step aside while an item is being placed

/* ---------- picking and handles ---------- */
export function bounds(o, sheet, u, ctx) {
  let P = [];
  if (o.pts) P = o.pts.slice(); else if (o.a) P = [o.a, o.b]; else if (o.t === 'text') { const b = ctx ? textBox(ctx, o, u) : [o.x, o.y, 100 * u, 20 * u]; P = [[b[0], b[1]], [b[0] + b[2], b[1] + b[3]]]; }
  else if (o.t === 'bar') { const m = (sheet.scale || {}).mPerPx || 0, px = m ? K.niceBar(m, 190 * u) / m : 100 * u; P = [[o.x - 8 * u, o.y - 16 * u], [o.x + px + 26 * u, o.y + 14 * u]]; }
  else if (o.t === 'cam') { const r = 14 * u; P = [[o.x - r, o.y - r], [o.x + r, o.y + r]]; }
  else { const r = (o.size || 11) * u * 1.6, c = o.t === 'sym' ? symAt(o) : [o.x, o.y]; P = [[c[0] - r, c[1] - r], [c[0] + r, c[1] + r]]; if (o.off) P.push([o.x, o.y]); }
  if (o.t === 'callout') { const g = markGeom(o); P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(k => markWorld(g, [k[0] * g.w / 2, k[1] * g.h / 2])); }
  if (o.t === 'callout' && o.inset) { const I = o.inset; P.push([I.x, I.y], [I.x + I.w, I.y + I.h + insetLabelH(o, u)]); }
  const xs = P.map(p => p[0]), ys = P.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
const inBox = (p, r, t) => p[0] >= r[0] - t && p[0] <= r[0] + r[2] + t && p[1] >= r[1] - t && p[1] <= r[1] + r[3] + t;
export function hit(o, p, tol, sheet, u, ctx) {
  const T = typeOf(sheet, o);
  if (o.t === 'line') { const pts = K.pathOf(o, T && T.kind === 'area'); for (let i = 1; i < pts.length; i++) if (K.segDist(p, pts[i - 1], pts[i]) <= tol + lineW(T, sheet, u) / 2) return true; if (T && T.kind === 'area' && o.pts.length > 2 && K.inPoly(p, pts)) return true; if (!(T && T.kind === 'area') && o.pts.length > 1 && showsLen(sheet, o)) { const a = totalAt(o, u); if (Math.abs(p[0] - a[0]) < 34 * u && Math.abs(p[1] - a[1]) < 10 * u) return true; } return false; }
  if (o.t === 'pen') { for (let i = 1; i < o.pts.length; i++) if (K.segDist(p, o.pts[i - 1], o.pts[i]) <= tol + (o.w || 2.5) * u) return true; return false; }
  if (o.t === 'arrow') return K.segDist(p, o.a, o.b) <= tol + (o.w || 2.5) * u;
  if (o.t === 'hl') { const r = norm(o.a, o.b); return inBox(p, r, tol); }
  if (o.t === 'rect' || o.t === 'cloud' || o.t === 'ell') { const r = norm(o.a, o.b); if (o.fill) return inBox(p, r, tol); const t2 = tol + 4 * u; return inBox(p, r, t2) && !inBox(p, [r[0] + t2, r[1] + t2, r[2] - 2 * t2, r[3] - 2 * t2], 0); }
  if (o.t === 'callout') { const g = markGeom(o), q = markLocal(g, p), r = [-g.w / 2, -g.h / 2, g.w, g.h], t2 = tol + 4 * u, I = o.inset; if (I && inBox(p, [I.x, I.y, I.w, I.h + insetLabelH(o, u)], tol)) return true; return inBox(q, r, t2) && !inBox(q, [r[0] + t2, r[1] + t2, r[2] - 2 * t2, r[3] - 2 * t2], 0); }
  const b = bounds(o, sheet, u, ctx); return p[0] >= b[0] - tol && p[0] <= b[2] + tol && p[1] >= b[1] - tol && p[1] <= b[3] + tol;
}
// the grab points of a selected object: {k: which, p: where}
export function handles(o, sheet, u) {
  const H = [];
  if (o.t === 'line') { o.pts.forEach((p, i) => H.push({ k: 'v' + i, p })); const T = typeOf(sheet, o);
    { const N = o.pts.length, loop = (o.closed || (T && T.kind === 'area')) && N > 2, n = loop ? N : N - 1, sm = o.curve && N > 2 ? K.smooth(o.pts, loop, 2) : null;   // a small dot half way along each side: drag it to add a point there
      for (let i = 0; i < n; i++) { const a = o.pts[i], b = o.pts[(i + 1) % N]; H.push({ k: 'm' + i, p: sm ? sm[2 * i + 1] : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], mid: true }); } } if (!(T && T.kind === 'area') && o.pts.length > 1 && showsLen(sheet, o)) { const a = totalAt(o, u); H.push({ k: 'lo', p: [a[0], a[1] - 15 * u], round: true }); } }
  else if (o.t === 'callout') { const g = markGeom(o), c = (sx, sy) => markWorld(g, [sx * g.w / 2, sy * g.h / 2]); H.push({ k: 'a', p: c(-1, -1) }, { k: 'b', p: c(1, 1) }, { k: 'ab', p: c(-1, 1) }, { k: 'ba', p: c(1, -1) }, { k: 'mr', p: markWorld(g, [0, -g.h / 2 - 34 * u]), round: true }); }
  else if (o.a) { H.push({ k: 'a', p: o.a }, { k: 'b', p: o.b }); if (o.t !== 'arrow') H.push({ k: 'ab', p: [o.a[0], o.b[1]] }, { k: 'ba', p: [o.b[0], o.a[1]] }); }
  if (o.t === 'callout' && o.inset) { const I = o.inset; H.push({ k: 'is', p: [I.x + I.w, I.y + I.h] }, { k: 'ir', p: [I.x + I.w / 2, I.y - 16 * u], round: true }); }
  if (o.t === 'cam') { const R = camRange(o, sheet, u), half = (o.fov == null ? 90 : o.fov) * Math.PI / 360, d = o.dir || 0; H.push({ k: 'dir', p: [o.x + Math.cos(d) * R, o.y + Math.sin(d) * R], round: true }, { k: 'fov', p: [o.x + Math.cos(d + half) * R * .8, o.y + Math.sin(d + half) * R * .8] }); }
  if (o.t === 'sym') { const r = (o.size || 11) * u * 2.4, c = symAt(o); H.push({ k: 'rot', p: [c[0] + Math.cos((o.rot || 0) - Math.PI / 2) * r, c[1] + Math.sin((o.rot || 0) - Math.PI / 2) * r], round: true }, { k: 'so', p: [c[0] + Math.cos(o.rot || 0) * r, c[1] + Math.sin(o.rot || 0) * r] }); }   // so: pull the symbol aside from its point
  return H;
}
export function moveBy(o, dx, dy) { if (o.pts) o.pts = o.pts.map(p => [p[0] + dx, p[1] + dy]); if (o.a) { o.a = [o.a[0] + dx, o.a[1] + dy]; o.b = [o.b[0] + dx, o.b[1] + dy]; } if (o.x != null) { o.x += dx; o.y += dy; } if (o.inset) { o.inset.x += dx; o.inset.y += dy; } }
// everything on the sheet, for "fit to screen" and for the exported page
export function extent(sheet, u, ctx) {
  let b = [Infinity, Infinity, -Infinity, -Infinity]; const add = (x, y) => { b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]; };
  (sheet.layers || []).forEach(l => { if (l.vis === false) return; ((l.clips || []).length ? l.clips.flat() : [[0, 0], [l.w, 0], [l.w, l.h], [0, l.h]]).forEach(p => { const q = K.toSheet(l, p); add(q[0], q[1]); }); });
  (sheet.objs || []).forEach(o => { const r = bounds(o, sheet, u, ctx); add(r[0], r[1]); add(r[2], r[3]); if (o.t === 'cam') { const R = camRange(o, sheet, u); add(o.x - R, o.y - R); add(o.x + R, o.y + R); } });
  return isFinite(b[0]) ? b : [0, 0, 1000, 700];
}

/* ---------- the exported page: drawing, legend and title strip on A3 landscape ---------- */
export function legendRows(sheet, withCost) {
  const s = K.schedule(sheet), R = [];
  s.rows.forEach(r => R.push({ sw: r, name: r.name, qty: r.qty == null || (!withCost && measOf(sheet) === 'off' && r.kind !== 'count') ? '' : K.fmtQty(r.qty, r.kind === 'count' ? 0 : s.dp, r.unit), rate: withCost && r.counted && r.rate ? K.money(r.rate) : '', amt: withCost && r.counted && r.rate ? K.money(r.amount) : '', muted: !r.counted }));
  s.extras.forEach(r => R.push({ name: r.desc, qty: r.qty ? K.fmtQty(r.qty, 1, r.unit) : '', rate: withCost ? K.money(r.rate) : '', amt: withCost ? K.money(r.amount) : '' }));
  const tot = []; if (withCost) { if (s.addons.length) { tot.push({ name: 'Subtotal', amt: K.money(s.sub) }); s.addons.forEach(a => tot.push({ name: `${a.name} (${a.pct}%)`, amt: K.money(a.amount) })); } tot.push({ name: 'Total', amt: K.money(s.total), bold: true }); }
  return { rows: R, tot };
}
function swatch(ctx, r, x, y, w, h) {
  ctx.save(); ctx.lineCap = 'round';
  if (r.kind === 'count') drawSymbol(ctx, r.sym || 'bollard', x + w / 2, y + h / 2, 0, h * .3, r.col);
  else if (r.look && (r.kind === 'area' || K.num(r.rw) > 0)) { const P = paint(ctx, r, r.look === 'image' ? h * .8 : h * (r.look === 'brick' ? .5 : .28)), X = x + w * .1, Y = y + h * .18, Wd = w * .8, Hd = h * .64; ctx.fillStyle = '#fff'; ctx.fillRect(X, Y, Wd, Hd); if (P) { ctx.save(); ctx.translate(X, Y); ctx.fillStyle = P; ctx.fillRect(0, 0, Wd, Hd); ctx.restore(); } ctx.strokeStyle = r.col; ctx.lineWidth = h * .07; ctx.strokeRect(X, Y, Wd, Hd); }
  else if (r.kind === 'area') { ctx.fillStyle = rgba(r.col, .2); ctx.strokeStyle = r.col; ctx.lineWidth = h * .1; ctx.fillRect(x + w * .15, y + h * .2, w * .7, h * .6); ctx.strokeRect(x + w * .15, y + h * .2, w * .7, h * .6); }
  else { ctx.strokeStyle = r.col; ctx.lineWidth = Math.max(1.5, h * .07 * (r.w || 3)); if (r.dash) ctx.setLineDash([h * .32, h * .22]); ctx.beginPath(); ctx.moveTo(x + w * .08, y + h / 2); ctx.lineTo(x + w * .92, y + h / 2); ctx.stroke(); }
  ctx.restore();
}
// Paints the whole page onto a canvas W x H pixels. o: {withCost, view: [x0,y0,x1,y1] in sheet units or null for everything, logo}
export function page(canvas, sheet, imgs, o = {}) {
  const W = canvas.width, H = canvas.height, mm = W / 420, ctx = canvas.getContext('2d'), u = unit(sheet); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  const M = 7 * mm, stripH = 15 * mm, L = legendRows(sheet, o.withCost), hasLeg = o.legend !== false && (L.rows.length > 0), legW = hasLeg ? (o.withCost ? 108 : 76) * mm : 0;
  const A = [M, M, W - 2 * M - (hasLeg ? legW + 3 * mm : 0), H - 2 * M - stripH - 2 * mm];       // the drawing area
  const b = o.view || extent(sheet, u, ctx), pad = o.view ? 0 : 12 * u, bw = b[2] - b[0] + 2 * pad, bh = b[3] - b[1] + 2 * pad, k = Math.min(A[2] / bw, A[3] / bh);
  ctx.save(); ctx.beginPath(); ctx.rect(A[0], A[1], A[2], A[3]); ctx.clip(); ctx.translate(A[0] + (A[2] - bw * k) / 2, A[1] + (A[3] - bh * k) / 2); ctx.scale(k, k); ctx.translate(-(b[0] - pad), -(b[1] - pad));
  ctx.imageSmoothingQuality = 'high'; drawLayers(ctx, sheet, imgs, { hair: .16 * mm / k, minText: .9 * mm / k }); drawObjs(ctx, sheet, imgs, u, {}); ctx.restore();
  ctx.strokeStyle = '#011C35'; ctx.lineWidth = .35 * mm; ctx.strokeRect(A[0], A[1], A[2], A[3]);
  if (hasLeg) {
    const x = W - M - legW, y = M, h = A[3]; ctx.strokeRect(x, y, legW, h); ctx.fillStyle = '#011C35'; ctx.fillRect(x, y, legW, 8 * mm); ctx.fillStyle = '#fff'; ctx.font = `bold ${3.6 * mm}px ${FONT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(o.withCost ? 'LEGEND AND COST' : 'LEGEND', x + 3 * mm, y + 4.2 * mm);
    const n = L.rows.length + L.tot.length + 1.5, rh = Math.min(8.2 * mm, (h - 11 * mm) / Math.max(1, n)), fs = Math.min(3.1 * mm, rh * .46), cQ = o.withCost ? x + legW - 43 * mm : x + legW - 3 * mm, cR = x + legW - 22 * mm, cA = x + legW - 3 * mm; let yy = y + 9.5 * mm;
    ctx.font = `bold ${fs * .86}px ${FONT}`; ctx.fillStyle = '#6a7886'; ctx.textAlign = 'right'; ctx.fillText('Qty', cQ, yy + rh * .4); if (o.withCost) { ctx.fillText('Rate', cR, yy + rh * .4); ctx.fillText('Amount', cA, yy + rh * .4); } yy += rh * .8;
    const fit = (t, maxW) => { t = String(t); if (ctx.measureText(t).width <= maxW) return t; while (t.length > 3 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1); return t + '…'; };
    L.rows.forEach(r => { const sw = 11 * mm; if (r.sw) swatch(ctx, r.sw, x + 2 * mm, yy, sw, rh); ctx.textAlign = 'left'; ctx.fillStyle = r.muted ? '#6a7886' : '#18232f'; ctx.font = `${fs}px ${FONT}`; const nw = (o.withCost ? cQ - 17 * mm : cQ - 19 * mm) - (x + sw + 3.5 * mm), sub = r.sw && r.sw.kind === 'len' && r.sw.runs.some(q => q.length > 1) && rh >= 6.5 * mm ? K.runsText(r.sw.runs) : ''; ctx.fillText(fit(r.name, nw), x + sw + 3.5 * mm, yy + rh * (sub ? .36 : .5));
      if (sub) { ctx.save(); ctx.fillStyle = '#6a7886'; ctx.font = `${fs * .78}px ${FONT}`; ctx.fillText(fit(sub + ' m', nw + 14 * mm), x + sw + 3.5 * mm, yy + rh * .74); ctx.restore(); }
      ctx.textAlign = 'right'; ctx.font = `bold ${fs}px ${FONT}`; ctx.fillText(r.qty, cQ, yy + rh / 2); if (o.withCost) { ctx.font = `${fs}px ${FONT}`; ctx.fillText(r.rate, cR, yy + rh / 2); ctx.fillText(r.amt, cA, yy + rh / 2); }
      ctx.strokeStyle = '#dde3e9'; ctx.lineWidth = .15 * mm; ctx.beginPath(); ctx.moveTo(x + 2 * mm, yy + rh); ctx.lineTo(x + legW - 2 * mm, yy + rh); ctx.stroke(); yy += rh; });
    L.tot.forEach(t => { ctx.textAlign = 'left'; ctx.fillStyle = '#18232f'; ctx.font = `${t.bold ? 'bold ' : ''}${fs}px ${FONT}`; ctx.fillText(t.name, x + 3 * mm, yy + rh / 2); ctx.textAlign = 'right'; ctx.fillText(t.amt, cA, yy + rh / 2); yy += rh; });
    if (L.rows.some(r => r.muted)) { ctx.textAlign = 'left'; ctx.fillStyle = '#6a7886'; ctx.font = `italic ${fs * .82}px ${FONT}`; ctx.fillText('Grey items are shown for information and not counted.', x + 3 * mm, Math.min(yy + rh * .6, y + h - 2.5 * mm)); }
    ctx.strokeStyle = '#011C35'; ctx.lineWidth = .35 * mm;
  }
  // title strip
  const sy = H - M - stripH, sw = W - 2 * M; ctx.strokeRect(M, sy, sw, stripH); ctx.fillStyle = '#011C35'; ctx.fillRect(M, sy, 62 * mm, stripH);
  if (o.logo) { const lh = 7.5 * mm, lw = lh * o.logo.width / o.logo.height; ctx.drawImage(o.logo, M + 3 * mm, sy + 2 * mm, lw, lh); }
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.font = `${2.9 * mm}px ${FONT}`; ctx.fillText('Resero Property markup', M + 3 * mm, sy + stripH - 3 * mm);
  const cells = [['PROJECT', sheet.proj || '', 92], ['DRAWING TITLE', [sheet.ref, sheet.title].filter(Boolean).join(' - '), 0], ['SCALE', (sheet.scale || {}).mPerPx ? 'As shown by scale bar' : 'Not to scale', 44], ['DATE', (() => { const d = /^(\d{4})-(\d\d)-(\d\d)/.exec(sheet.date || ''); return d ? `${d[3]}.${d[2]}.${d[1].slice(2)}` : ''; })(), 26], ['REV', sheet.rev || '-', 16]];
  const fixed = cells.reduce((a, c) => a + c[2], 0) * mm, flex = sw - 62 * mm - fixed; let cx = M + 62 * mm;
  cells.forEach(c => { const cw = c[2] ? c[2] * mm : flex; ctx.strokeStyle = '#011C35'; ctx.lineWidth = .25 * mm; ctx.beginPath(); ctx.moveTo(cx, sy); ctx.lineTo(cx, sy + stripH); ctx.stroke(); ctx.fillStyle = '#6a7886'; ctx.font = `bold ${2.2 * mm}px ${FONT}`; ctx.fillText(c[0], cx + 2.5 * mm, sy + 3.4 * mm);
    ctx.fillStyle = '#18232f'; let fs = 4.3 * mm; ctx.font = `bold ${fs}px ${FONT}`; const tw = ctx.measureText(c[1]).width; if (tw > cw - 5 * mm) { fs = Math.max(2.4 * mm, fs * (cw - 5 * mm) / tw); ctx.font = `bold ${fs}px ${FONT}`; } ctx.fillText(c[1], cx + 2.5 * mm, sy + 9.6 * mm); cx += cw; });
  if (o.note) { ctx.fillStyle = '#6a7886'; ctx.font = `italic ${2.4 * mm}px ${FONT}`; ctx.textAlign = 'right'; ctx.fillText(o.note, W - M, H - 3.2 * mm); }
  return { area: A, k };
}
