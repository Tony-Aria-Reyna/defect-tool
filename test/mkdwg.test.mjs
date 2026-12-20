// Markup tool, CAD drawings: flattening, the saved file, snapping and tracing. Run with: node test/mkdwg.test.mjs
import assert from 'node:assert/strict';
import * as D from '../js/mkdwg.js';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} is not within ${e} of ${b}`);
const P = (x, y) => ({ x, y, z: 0 }), line = (layer, a, b) => ({ type: 'LINE', layer, startPoint: P(...a), endPoint: P(...b) });
const db = () => ({ header: { INSUNITS: 4 }, tables: { LAYER: { entries: [{ name: 'A-WALL' }, { name: 'HIDDEN', off: true }, { name: 'Primary Contours' }] },
  BLOCK_RECORD: { entries: [{ name: '*Paper_Space', handle: 'P', entities: [line('TITLE', [0, 0], [841, 0])] },
    { name: 'POST', handle: 'B1', basePoint: P(0, 0), entities: [line('0', [0, 0], [100, 0]), { type: 'CIRCLE', layer: 'A-DETL', center: P(0, 0), radius: 50 }] },
    { name: '*Model_Space', handle: 'M', entities: [
      line('A-WALL', [0, 0], [9000, 0]), line('A-WALL', [9000, 0], [9000, 4000]), line('A-WALL', [9000, 4000], [0, 4000]), line('A-WALL', [0, 4000], [0, 0]),     // a 9 m x 4 m room
      line('A-WALL', [20000, 0], [29000, 0]), line('A-WALL', [29000, 0], [29000, 4000]), line('A-WALL', [29000, 0], [35000, 0]),                                    // a run that meets a T junction
      { type: 'LWPOLYLINE', layer: 'Primary Contours', flag: 1, vertices: [{ x: 0, y: 10000 }, { x: 5000, y: 10000 }, { x: 5000, y: 12000 }] },
      { type: 'INSERT', layer: 'S-COLS', name: 'POST', insertionPoint: P(40000, 5000), xScale: 2, yScale: 2, rotation: Math.PI / 2 },
      { type: 'MTEXT', layer: 'A-ANNO', insertionPoint: P(1000, 2000), textHeight: 250, attachmentPoint: 5, text: '\\fArial|b0;BUILDING B\\P{\\H0.7x;864 m²}' },
      line('HIDDEN', [0, -5000], [100, -5000]) ] }] } }, entities: [] });

t('text codes are stripped', () => { assert.equal(D.plainText('\\fArial|b0;BUILDING B\\P{\\H0.7x;864 m²}'), 'BUILDING B\n864 m²'); assert.equal(D.plainText('%%c100 \\~x'), 'Ø100  x'); });
const flat = D.flatten(db());
t('model space only, grouped by drawing layer', () => {
  const by = Object.fromEntries(flat.layers.map(l => [l.n, l])); assert.ok(!by.TITLE, 'the title block in paper space is left out'); assert.equal(by['A-WALL'].segs.length / 4, 7); assert.equal(by['Primary Contours'].segs.length / 4, 3, 'a closed polyline gets its closing side');
  assert.equal(by.HIDDEN.off, true); assert.equal(flat.unit, 1); assert.equal(flat.texts.length, 1); assert.equal(flat.texts[0].t, 'BUILDING B\n864 m²'); assert.equal(flat.texts[0].al, 5);
});
t('a block is placed, sized and turned; layer 0 inside it takes the layer of the insert', () => {
  const by = Object.fromEntries(flat.layers.map(l => [l.n, l])), s = by['S-COLS'].segs; assert.equal(s.length, 4); near(s[0], 40000); near(s[1], 5000); near(s[2], 40000); near(s[3], 5200);   // 100 long, doubled, turned a quarter turn
  const c = by['A-DETL'].segs; let r = 0; for (let i = 0; i < c.length; i += 2) r = Math.max(r, Math.hypot(c[i] - 40000, c[i + 1] - 5000)); near(r, 100, 1e-6);
});
t('a bulged polyline side becomes an arc of the right size', () => {
  const d = db(); d.tables.BLOCK_RECORD.entries[2].entities = [{ type: 'LWPOLYLINE', layer: 'X', flag: 0, vertices: [{ x: 0, y: 0, bulge: 1 }, { x: 2000, y: 0 }] }];   // bulge 1 = a half circle
  const s = D.flatten(d).layers[0].segs; let len = 0, top = 0; for (let i = 0; i < s.length; i += 4) { len += Math.hypot(s[i + 2] - s[i], s[i + 3] - s[i + 1]); top = Math.max(top, Math.abs(s[i + 3])); } near(len, Math.PI * 1000, 5); near(top, 1000, 1);
});
const vec = D.toVec(flat, 4000);
t('fitted to the sheet at true size', () => { near(vec.mmPerPx, 1 / vec.q); assert.equal(Math.max(vec.w, vec.h), 4000); const f = vec.layers.find(l => l.n === 'A-WALL').f; near(Math.hypot(f[2] - f[0], f[3] - f[1]) * vec.mmPerPx, 9000, .5); assert.ok(f[5] > f[7], 'y runs down the page'); });
t('the saved file opens to the same drawing', () => {
  const v2 = D.decode(D.encode(vec)); assert.equal(v2.w, vec.w); assert.equal(v2.q, vec.q); assert.deepEqual(v2.layers.map(l => [l.n, l.off, l.f.length]), vec.layers.map(l => [l.n, l.off, l.f.length]));
  vec.layers.forEach((L, i) => assert.deepEqual(Array.from(v2.layers[i].f), Array.from(L.f))); assert.equal(JSON.stringify(v2.texts), JSON.stringify(vec.texts)); assert.throws(() => D.decode(new ArrayBuffer(16)));
});
const dl = D.startStates(vec), st = Object.fromEntries(dl.map(x => [x.n, x.m]));
t('starting states: contours faint, layers switched off in the file hidden', () => { assert.equal(st['A-WALL'], 1); assert.equal(st['Primary Contours'], 2); assert.equal(st.HIDDEN, 0); assert.equal(D.stateOf(dl, 'unknown'), 1); });
const W = vec.layers.find(l => l.n === 'A-WALL').f, loc = (x, y) => [(x - vec.x0) * vec.q, (vec.y1 - y) * vec.q];
t('snapping finds the nearest drawn corner, and ignores hidden layers', () => {
  const c = loc(9000, 4000), s = D.snapPoint(vec, dl, [c[0] + 3, c[1] - 2], 8); near(s[0], c[0], .01); near(s[1], c[1], .01); assert.equal(D.snapPoint(vec, dl, [c[0] + 30, c[1] + 30], 8), null);
  const h = loc(0, -5000); assert.equal(D.snapPoint(vec, dl, h, 5), null); assert.ok(D.snapPoint(vec, dl.map(x => ({ ...x, m: 1 })), h, 5));
});
t('tracing follows a line round its corners and stops at a junction', () => {
  const m = loc(4500, 0), r = D.traceAt(vec, dl, [m[0], m[1] + 1], 4); assert.equal(r.layer, 'A-WALL'); let len = 0; for (let i = 1; i < r.pts.length; i++) len += Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]);
  near(len * vec.mmPerPx, 26000, 2); assert.equal(r.pts.length, 5, 'the room: four sides, back to the start');
  const j = loc(24000, 0), r2 = D.traceAt(vec, dl, j, 4); assert.equal(r2.pts.length, 2, 'stops where three lines meet'); near(Math.hypot(r2.pts[1][0] - r2.pts[0][0], r2.pts[1][1] - r2.pts[0][1]) * vec.mmPerPx, 9000, 1);
  assert.equal(D.traceAt(vec, dl, loc(15000, 2000), 4), null);
});
t('a second drawing from the same model drops into place', () => {
  const ov = D.toVec({ layers: [{ n: 'E-CCTV', off: false, segs: [9000, 4000, 12000, 4000, 12000, 4000, 12000, 8000] }], texts: [], unit: 1 }, 2000), p = D.sharedPlace(vec, ov), f = ov.layers[0].f;
  const sx = p.tx + p.s * f[0], sy = p.ty + p.s * f[1], c = loc(9000, 4000); near(sx, c[0], .05); near(sy, c[1], .05);
});
console.log(`\n${n} checks passed`);
