// Moving about a plan: fit a part of the drawing into the space there is, gliding there so people keep their bearings.
import { S } from '../js/state.js';
import { calm } from './ui.js';
export const bounds = p => { const Z = (p.zones || []).filter(z => z.poly && z.poly.length > 2 && (z.kind === 'unit' || z.kind === 'room' || z.kind === 'area')); if (Z.length < 3) return null; const xs = Z.flatMap(z => z.poly.map(q => q[0])), ys = Z.flatMap(z => z.poly.map(q => q[1])); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
export const boxOf = L => [Math.min(...L.map(q => q[0])), Math.min(...L.map(q => q[1])), Math.max(...L.map(q => q[0])), Math.max(...L.map(q => q[1]))];
export const unitZone = u => { for (const p of S.plans) for (const z of p.zones || []) if (z.kind === 'unit' && String(z.unit) === String(u) && z.poly) return { p, z }; return null; };
export function fitBox(P, b, pad = .02, ms = 420, inset = [58, 14, 0]) {
  const p = P.plan; if (!p || !P.vp.clientWidth) return; const W = Math.max(240, P.vp.clientWidth - (inset[2] || 0)), H = P.vp.clientHeight, [top, bot] = inset, x0 = b[0] - pad, y0 = b[1] - pad, x1 = b[2] + pad, y1 = b[3] + pad, s = Math.min(W / ((x1 - x0) * p.w), (H - top - bot) / ((y1 - y0) * p.h), 3), to = { s, x: W / 2 - (x0 + x1) / 2 * p.w * s, y: top + (H - top - bot) / 2 - (y0 + y1) / 2 * p.h * s, user: 1 }, from = { ...P.pv }, my = P._fly = (P._fly || 0) + 1;
  if (calm() || !from.s || ms < 20) { P.pv = to; P._apply(); return; } const t0 = performance.now(), z = Math.log(to.s / from.s), mid = v => [(W / 2 - v.x) / v.s, (H / 2 - v.y) / v.s], a = mid(from), c = mid(to);
  if (!P._stopFly) { P._stopFly = true; P.vp.addEventListener('pointerdown', () => { P._fly++; }, true); P.vp.addEventListener('wheel', () => { P._fly++; }, { capture: true, passive: true }); }
  const run = t => { if (P._fly !== my) return; const q = Math.min(1, (t - t0) / ms), e = q < .5 ? 2 * q * q : 1 - Math.pow(-2 * q + 2, 2) / 2, s = from.s * Math.exp(z * e), m = [a[0] + (c[0] - a[0]) * e, a[1] + (c[1] - a[1]) * e]; P.pv = { s, x: W / 2 - m[0] * s, y: H / 2 - m[1] * s, user: 1 }; P._apply(); if (q < 1) requestAnimationFrame(run); else { P.pv = to; P._apply(); } }; requestAnimationFrame(run);
}
// Leave out the notes and the title block around the drawing
export function clip(P, p) { const b = !S.wholeSheet && p && bounds(p), c = b ? `inset(${Math.max(0, b[1] - .035) * 100}% ${Math.max(0, 1 - b[2] - .03) * 100}% ${Math.max(0, 1 - b[3] - .035) * 100}% ${Math.max(0, b[0] - .03) * 100}%)` : ''; if (P.img.style.clipPath !== c) P.img.style.clipPath = c; }
