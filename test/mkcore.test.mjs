// Markup tool: the sums behind lengths, areas, line-up and the cost schedule. Run with: node test/mkcore.test.mjs
import assert from 'node:assert/strict';
import * as K from '../js/mkcore.js';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} is not within ${e} of ${b}`);

t('lengths and areas', () => { near(K.polyLen([[0, 0], [3, 4], [3, 10]]), 11); near(K.polyLen([[0, 0], [4, 0], [4, 3]], true), 12); near(K.polyArea([[0, 0], [10, 0], [10, 5], [0, 5]]), 50); assert.deepEqual(K.segLens([[0, 0], [3, 4], [3, 10]]), [5, 6]); });
t('point tests', () => { near(K.segDist([5, 5], [0, 0], [10, 0]), 5); near(K.segDist([-3, 4], [0, 0], [10, 0]), 5); assert.ok(K.inPoly([5, 2], [[0, 0], [10, 0], [10, 5], [0, 5]])); assert.ok(!K.inPoly([11, 2], [[0, 0], [10, 0], [10, 5], [0, 5]])); });
t('Shift locks a line to 45 degrees', () => { const p = K.lock45([0, 0], [10, 1]); near(p[1], 0); near(p[0], Math.hypot(10, 1)); const q = K.lock45([0, 0], [7, 6]); near(q[0], q[1]); });
t('a layer maps to the sheet and back', () => { const l = { tx: 40, ty: -15, s: 1.7, rot: .6 }, p = [120, 77], q = K.toLayer(l, K.toSheet(l, p)); near(q[0], p[0], 1e-9); near(q[1], p[1], 1e-9); });
t('turning about a fixed point keeps that point and lands the dragged point', () => {
  const l = { tx: 10, ty: 20, s: 1.3, rot: .2, w: 800, h: 600 }, a = [100, 80], b = [640, 500], pivot = K.toSheet(l, a), from = K.toSheet(l, b), to = [900, 300], n2 = K.turnAbout(l, pivot, from, to);
  const pa = K.toSheet(n2, a), pb = K.toSheet(n2, b); near(pa[0], pivot[0], 1e-9); near(pa[1], pivot[1], 1e-9); near(pb[0], to[0], 1e-9); near(pb[1], to[1], 1e-9);
});
t('matching two points lands both', () => { const n2 = K.matchTwo({ w: 800, h: 1200 }, [255, 920], [165, 200], [560, 510], [2000, 330]), p = K.toSheet(n2, [255, 920]), q = K.toSheet(n2, [165, 200]); near(p[0], 560, 1e-9); near(p[1], 510, 1e-9); near(q[0], 2000, 1e-9); near(q[1], 330, 1e-9); });
t('scale from two points and from a ratio', () => {
  near(K.scaleFromPoints([200, 150], [380, 150], 9), 0.05); assert.equal(K.scaleFromPoints([0, 0], [0, 0], 9), 0);
  near(K.scaleFromRatio(500, 841 / 4400), 500 * 841 / 4400 / 1000); near(K.ratioOf(K.scaleFromRatio(200, .2), .2), 200);
  assert.equal(K.niceBar(0.05, 190), 10); assert.equal(K.niceBar(0.5, 100), 50); assert.equal(K.niceBar(0, 100), 0);
});
t('file names follow the pattern', () => {
  assert.equal(K.fileName({ ref: 'RFI 99', title: 'Building B doors - hinged centre doors plan', date: '2026-12-20' }, 'png'), 'RFI 99 - Building B doors - hinged centre doors plan 20.12.26.png');
  assert.equal(K.fileName({ ref: '', title: 'Fence: measure/off', rev: 'B', date: '2026-01-05' }, 'pdf'), 'Fence measureoff Rev B 05.01.26.pdf'); assert.equal(K.fileName({}, 'pdf'), 'Markup.pdf');
});
const sheet = () => ({ scale: { mPerPx: 0.05 }, dec: 0, types: K.starterTypes().map(x => x.id === 't-fence' ? { ...x, rate: 450 } : x.id === 't-tie' ? { ...x, rate: 300 } : x.id === 't-gate' ? { ...x, rate: 2500 } : x),
  objs: [{ id: 'a', t: 'line', type: 't-fence', pts: [[0, 0], [0, 380], [200, 380], [2360, 380], [2360, 580]] },   // 19 + 10 + 108 + 10 = 147 m
    { id: 'b', t: 'line', type: 't-tie', pts: [[0, 0], [360, 0]] }, { id: 'c', t: 'line', type: 't-others', pts: [[0, 0], [1000, 0]] },
    { id: 'd', t: 'sym', type: 't-gate', sym: 'gate', x: 1, y: 1 }, { id: 'e', t: 'sym', type: 't-gate', sym: 'gate', x: 5, y: 5 }, { id: 'f', t: 'cam', type: 't-cctv', x: 0, y: 0 }, { id: 'g', t: 'text', x: 0, y: 0, text: 'x' }],
  extras: [{ desc: 'Mobilisation', qty: 1, unit: 'No.', rate: 1500 }, {}], addons: [{ name: 'P&G', pct: 10 }] });
t('the schedule measures, prices and totals', () => {
  const s = K.schedule(sheet()), r = Object.fromEntries(s.rows.map(x => [x.id, x]));
  assert.equal(r['t-fence'].qty, 147); assert.deepEqual(r['t-fence'].runs, [[19, 10, 108, 10]]); assert.equal(r['t-fence'].amount, 147 * 450);
  assert.equal(r['t-tie'].qty, 18); assert.equal(r['t-gate'].qty, 2); assert.equal(r['t-gate'].amount, 5000); assert.equal(r['t-cctv'].qty, 1);
  assert.equal(r['t-others'].qty, 50); assert.equal(r['t-others'].amount, 0); assert.equal(r['t-others'].counted, false);   // shown, never priced
  assert.equal(s.rows.length, 5); assert.equal(s.extras.length, 1);
  const sub = 147 * 450 + 18 * 300 + 5000 + 1500; assert.equal(s.sub, sub); assert.equal(s.addons[0].amount, sub * .1); near(s.total, sub * 1.1, 1e-6);
});
t('no scale: counts still work, lengths wait', () => { const sh = sheet(); sh.scale = {}; const s = K.schedule(sh), r = Object.fromEntries(s.rows.map(x => [x.id, x])); assert.equal(r['t-fence'].qty, null); assert.equal(r['t-fence'].amount, 0); assert.equal(r['t-gate'].qty, 2); assert.equal(s.scaled, false); });
t('each run is rounded as labelled, so the total matches the sheet', () => { const sh = sheet(); sh.dec = 0; sh.objs = [{ id: 'a', t: 'line', type: 't-fence', pts: [[0, 0], [209, 0]] }, { id: 'b', t: 'line', type: 't-fence', pts: [[0, 0], [209, 0]] }]; assert.equal(K.schedule(sh).rows[0].qty, 20); });   // 10.45 m twice: 10 + 10, not 21
t('areas', () => { const sh = sheet(); sh.objs = [{ id: 'a', t: 'line', type: 't-area', pts: [[0, 0], [720, 0], [720, 360], [0, 360]] }]; const r = K.schedule(sh).rows[0]; assert.equal(r.qty, 648); assert.equal(r.unit, 'm²'); });
t('spreadsheet rows', () => { const R = K.scheduleRows({ ...sheet(), ref: 'RFI 99', title: 'Fence' }, true); assert.deepEqual(R[2], ['Item', 'Quantity', 'Unit', 'Runs', 'Rate', 'Amount', 'Note']); assert.deepEqual(R[3], ['New security fence', 147, 'm', '19 + 10 + 108 + 10', 450, 66150, '']); assert.equal(R[R.length - 1][0], 'Total'); const Q = K.scheduleRows(sheet(), false); assert.equal(Q[2].length, 5); assert.ok(!Q.some(r => r[0] === 'Total')); assert.ok(!JSON.stringify(Q).includes('450')); });
t('saving flattens points and opening rebuilds them', () => {
  const sh = { ...sheet(), layers: [{ id: 'L1', name: 'Site', w: 100, h: 50, url: 'u', path: 'p', clips: [[[1, 2], [3, 4], [5, 6]], [[7, 8], [9, 10], [11, 12]]] }] }, p = K.pack(sh);
  const nested = v => Array.isArray(v) ? v.some(x => Array.isArray(x)) || v.some(nested) : v && typeof v === 'object' ? Object.values(v).some(nested) : false;
  assert.ok(!nested(p), 'nothing saved holds a list inside a list'); assert.deepEqual(p.layers[0].clips[1], { p: [7, 8, 9, 10, 11, 12] }); assert.equal(p.layers[0].url, 'u');
  const u = K.unpack(p); assert.deepEqual(u.layers[0].clips, sh.layers[0].clips); assert.deepEqual(u.objs[0].pts, sh.objs[0].pts); assert.equal(K.schedule(u).total, K.schedule(sh).total);
  const e = K.unpack({}); assert.ok(e.types.length > 5); assert.deepEqual(e.objs, []);
});
console.log(`\n${n} checks passed`);

// ---- photos matched to the plan ----
// a pinhole camera 1.6 m above flat ground, looking along +y and tipped down a little; f in pixels, image 4000 x 3000
const cam = (X, Y, Z = 0, hc = 1.6, f = 3000, tilt = .12) => { const c = Math.cos(tilt), s = Math.sin(tilt), up = Z - hc, depth = Y * c - up * s, vert = Y * s + up * c; return [2000 + f * X / depth, 1500 - f * vert / depth, depth]; };
{ let n2 = 0; const t2 = (name, fn) => { fn(); n2++; console.log('ok  ' + name); };
  const plan = [[-4, 6], [5, 7], [6, 20], [-5, 18]], photo = plan.map(p => cam(p[0], p[1]).slice(0, 2)), H = K.solveH(plan, photo), hz = K.horizon(H);
  t2('four points give the ground map', () => { [[0, 10], [3, 30], [-8, 12]].forEach(p => { const a = K.applyH(H, p), b = cam(p[0], p[1]); near(a[0], b[0], 1e-6); near(a[1], b[1], 1e-6); }); assert.equal(K.solveH([[0, 0], [1, 1], [2, 2], [3, 3]], photo), null, 'four points in a line cannot do it'); });
  t2('the horizon is where it should be', () => { const far = cam(0, 1e9); near(hz.a * far[0] + hz.b * far[1] + hz.c, 0, 1e-3); near(Math.abs(hz.b), 1, 1e-9); });
  t2('a 2.4 m fence lifts to the right height near and far', () => { [[2, 8], [-3, 15], [4, 40]].forEach(p => { const g = cam(p[0], p[1]), top = cam(p[0], p[1], 2.4), l = K.lift(hz, g, 2.4 / 1.6); near(l[1], top[1], Math.abs(g[1] - top[1]) * .03 + .5); near(l[0], top[0], 40); }); const g = cam(1, 12), e = K.lift(hz, g, 1); near(hz.a * e[0] + hz.b * e[1] + hz.c, 0, 1e-6); });
  t2('camera height and lens worked out from the four points', () => { const c = K.camFromH(H, 4000, 3000); near(c.h, 1.6, 1e-6); near(c.f, 3000, 1e-4); const P2 = [[-40, 60], [50, 70], [60, 200], [-50, 180]], c2 = K.camFromH(K.solveH(P2, P2.map(p => cam(p[0] / 10, p[1] / 10).slice(0, 2))), 4000, 3000); near(c2.h, 16, 1e-5); });
  t2('camera height from a known height', () => { near(K.camHeight(hz, cam(2, 9), cam(2, 9, 2.0), 2.0), 1.6, .05); assert.equal(K.camHeight(hz, cam(2, 9), cam(2, 9), 2), 0); });
  t2('a run on the plan becomes a fence in the photo, and the part behind the camera is dropped', () => { const front = Math.sign(K.applyH(H, [0, 10])[2]), P = K.fenceOnPhoto(H, hz, [[-3, 8], [3, 8], [3, 30]], 1.5, 1, front); assert.equal(P.length, 1); assert.equal(P[0].base.length, 6 + 22 + 1); assert.ok(P[0].top.every((q, i) => q[1] < P[0].base[i][1]), 'tops sit above feet');
    const Q = K.fenceOnPhoto(H, hz, [[0, -20], [0, 20]], 1.5, 1, front); assert.equal(Q.length, 1); assert.ok(Q[0].base.length < 41 && Q[0].base.length > 10); });
  console.log(`${n2} photo checks passed`); }

// ---- changing the base sheet ----
{ const L1 = { id: 'A', w: 2000, h: 1000, tx: 0, ty: 0, s: 1, rot: 0 }, L2 = { id: 'B', kind: 'dwg', w: 4000, h: 3000, tx: 300, ty: -200, s: .5, rot: .3, geo: { mm: 50 } }, L3 = { id: 'C', w: 500, h: 500, tx: 40, ty: 60, s: 2, rot: -.1 };
  const sh = { size: 1, scale: { mPerPx: 0.1 }, dec: 1, layers: [L1, L2, L3], types: K.starterTypes(), objs: [{ id: 'r', t: 'line', type: 't-fence', pts: [[100, 100], [600, 100], [600, 500]], lo: [10, 0] }, { id: 'c', t: 'cam', type: 't-cctv', x: 700, y: 400, dir: 1, range: 15 }, { id: 'k', t: 'callout', a: [200, 200], b: [300, 260], inset: { x: 900, y: 100, w: 400, h: 300 }, match: { pl: [100, 100, 600, 100, 600, 500, 100, 500], ph: [1, 2, 3, 4, 5, 6, 7, 8] } }, { id: 'x', t: 'arrow', a: [0, 0], b: [50, 0] }] };
  const before = K.schedule(sh), nb = K.rebase(sh, 'B'), after = K.schedule(nb), B = nb.layers[0], A = nb.layers[1], C = nb.layers[2];
  assert.equal(B.id, 'B'); assert.deepEqual([B.tx, B.ty, B.s, B.rot], [0, 0, 1, 0]); near(nb.scale.mPerPx, 0.05, 1e-12);
  near(after.rows[0].qty, before.rows[0].qty, 1e-9);                                                     // the fence is still 90 m
  const onOld = p => K.toSheet(L2, p);                                                                   // a point in the new base's pixels, back in the old sheet
  nb.objs[0].pts.forEach((p, i) => { const q = onOld(p); near(q[0], sh.objs[0].pts[i][0], 1e-6); near(q[1], sh.objs[0].pts[i][1], 1e-6); });
  const a0 = onOld(K.toSheet(A, [2000, 1000])); near(a0[0], 2000, 1e-6); near(a0[1], 1000, 1e-6);          // the old base still sits under the same spot
  const c0 = onOld(K.toSheet(C, [250, 100])), c1 = K.toSheet(L3, [250, 100]); near(c0[0], c1[0], 1e-6); near(c0[1], c1[1], 1e-6);
  near(nb.objs[1].dir, 1 - .3, 1e-12); near(nb.objs[2].mrot, -.3, 1e-12); near(nb.objs[2].inset.w, 800, 1e-9); const ic = onOld([nb.objs[2].inset.x + 400, nb.objs[2].inset.y + 300]); near(ic[0], 1100, 1e-6); near(ic[1], 250, 1e-6);
  const m = onOld([nb.objs[2].match.pl[4], nb.objs[2].match.pl[5]]); near(m[0], 600, 1e-6); near(m[1], 500, 1e-6); near(Math.hypot(...nb.objs[0].lo), 20, 1e-9);
  near(4000 / 1000 * nb.size, 2000 / 1000 * 1 * 2, 1e-2);                                               // labels keep their size on the sheet
  assert.deepEqual(K.rebase(sh, 'A').layers.map(l => l.id), ['A', 'B', 'C']); assert.equal(sh.layers[0].id, 'A', 'the original is left alone');
  console.log('ok  changing the base sheet keeps everything in place'); }

{ const sq = [[0, 0], [10, 0], [10, 10], [0, 10]], run = [[-5, 5], [5, 5], [5, 15], [20, 15], [20, 5], [8, 5]], len = R => R.reduce((a, r) => a + K.polyLen(r), 0);
  assert.deepEqual(K.clipRun(run, []), [run]); const C = K.clipRun(run, [sq]); assert.equal(C.length, 2); near(len(C), 5 + 5 + 2, 1e-9); assert.deepEqual(C[0], [[0, 5], [5, 5], [5, 10]]);
  near(len(K.clipRun(run, [sq, [[15, 12], [25, 12], [25, 20], [15, 20]]])), 12 + 5 + 3, 1e-9); assert.deepEqual(K.clipRun([[20, 20], [30, 30]], [sq]), []);
  console.log('ok  a run is cut down to the outlined area'); }

{ const pl = [[100, 900], [900, 900], [700, 300], [250, 320]], ph = [[40, 700], [980, 690], [760, 420], [300, 425]], H = K.solveH(pl, ph), hz = K.horizon(H), g = K.applyH(H, K.centroid(pl));
  for (const p of [[500, 600], [120, 880], [640, 350], [1400, 1000]]) { const q = K.applyH(H, p), b = K.photoToPlan(H, hz, q, g); assert.ok(b, 'a ground point comes back'); near(b[0], p[0], 1e-6); near(b[1], p[1], 1e-6); }
  const d0 = hz.a * g[0] + hz.b * g[1] + hz.c, above = [g[0] - hz.a * d0 * 1.2, g[1] - hz.b * d0 * 1.2], near0 = [g[0] - hz.a * d0 * .999, g[1] - hz.b * d0 * .999];
  assert.equal(K.photoToPlan(H, hz, above, g), null); assert.equal(K.photoToPlan(H, hz, near0, g), null);
  console.log('ok  a point on the photo goes back to its place on the plan; none above the horizon'); }
