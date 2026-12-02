// The skeleton (Настройки → Деформации → Скелет): found on a standing figure, posed by joints and by reach,
// kept as one undo step. node test/rig.mjs
import { chromium } from 'playwright-core';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
const errors = []; page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(pathToFileURL(path.join(ROOT, 'dist', 'glina.html')).href);
await page.waitForFunction(() => window.__glina && window.__glina.mesh);
const G = (f, a) => page.evaluate(f, a);
const results = [];
const check = (name, ok, ev) => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ev !== undefined ? '  ' + JSON.stringify(ev) : ''}`); };

// a figure in T-pose, 1.8 high, facing +z, of separate unjoined parts (as a game model split at its UV seams):
// a torso, a neck, a head, two arms out sideways, two legs and two feet pointing forward
function figure() {
  const v = [], f = [];
  const tube = (a, b, r, rings = 24, seg = 12) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d), u = d.map((x) => x / L);
    const t = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let p = [u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]]; const pl = Math.hypot(...p); p = p.map((x) => x / pl);
    const q = [u[1] * p[2] - u[2] * p[1], u[2] * p[0] - u[0] * p[2], u[0] * p[1] - u[1] * p[0]];
    const base = v.length;
    for (let i = 0; i <= rings; i++) for (let j = 0; j < seg; j++) {
      const s = i / rings, an = (j / seg) * Math.PI * 2, c = Math.cos(an) * r, sn = Math.sin(an) * r;
      v.push([a[0] + d[0] * s + p[0] * c + q[0] * sn, a[1] + d[1] * s + p[1] * c + q[1] * sn, a[2] + d[2] * s + p[2] * c + q[2] * sn]);
    }
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
      const A = base + i * seg + j, B = base + i * seg + (j + 1) % seg, C = A + seg, D = B + seg;
      f.push([A, B, D], [A, D, C]);
    }
    // caps
    const ca = v.length; v.push(a); const cb = v.length; v.push(b);
    for (let j = 0; j < seg; j++) { f.push([ca, base + (j + 1) % seg, base + j]); f.push([cb, base + rings * seg + j, base + rings * seg + (j + 1) % seg]); }
  };
  tube([0, 0.86, 0], [0, 1.42, 0], 0.15);                 // torso
  tube([0, 1.42, 0], [0, 1.52, 0], 0.05, 4);              // neck
  tube([0, 1.52, 0], [0, 1.78, 0], 0.1, 10);              // head
  tube([0.12, 1.38, 0], [0.86, 1.38, 0], 0.045, 40);      // the left arm (+x: facing +z, its left)
  tube([-0.12, 1.38, 0], [-0.86, 1.38, 0], 0.045, 40);    // the right arm
  tube([0.1, 0.92, 0], [0.1, 0.06, 0], 0.065, 40);        // legs
  tube([-0.1, 0.92, 0], [-0.1, 0.06, 0], 0.065, 40);
  tube([0.1, 0.035, -0.04], [0.1, 0.035, 0.16], 0.035, 6); // feet, toes forward
  tube([-0.1, 0.035, -0.04], [-0.1, 0.035, 0.16], 0.035, 6);
  return 'o figure\n' + v.map((p) => `v ${p[0].toFixed(5)} ${p[1].toFixed(5)} ${p[2].toFixed(5)}`).join('\n') + '\n' + f.map((t) => `f ${t[0] + 1} ${t[1] + 1} ${t[2] + 1}`).join('\n') + '\n';
}
const obj = figure();
await G(() => document.getElementById('bImport').click());
await page.setInputFiles('#fileIn', { name: 'figure.obj', mimeType: 'text/plain', buffer: Buffer.from(obj) });
const nv = obj.split('\n').filter((l) => l.startsWith('v ')).length;
await page.waitForFunction((nv) => window.__glina.mesh.n === nv, nv, { timeout: 30000 });

// the joints found: in the model's own (imported, scaled) space, compared with the figure's parts
const fit = await G(() => {
  const W = window.__glina; W.S.sym = false; W.syncSym(); W.undoStack.length = 0;
  W.rigStart();
  const m = W.mesh, P = m.pos; let y0 = Infinity, y1 = -Infinity; for (let i = 0; i < m.n; i++) { y0 = Math.min(y0, P[i * 3 + 1]); y1 = Math.max(y1, P[i * 3 + 1]); }
  const H = y1 - y0, J = W.rig.J, at = (name) => { const k = W.RIG_JOINTS.findIndex((j) => j[0] === name); return [J[k * 3], (J[k * 3 + 1] - y0) / H * 1.8, J[k * 3 + 2]]; };
  const s = 1.8 / H;   // (back to the figure's metres)
  const out = {}; for (const n of ['handL', 'handR', 'shoulderL', 'thighL', 'thighR', 'kneeL', 'ankleL', 'neck', 'headTop', 'hips']) { const p = at(n); out[n] = [+(p[0] * s).toFixed(3), +p[1].toFixed(3), +(p[2] * s).toFixed(3)]; }
  return { front: W.rig.front, j: out };
});
const near = (a, b, tol) => Math.hypot(a[0] - b[0], a[1] - b[1]) < tol;
check('the skeleton is found on a standing figure in T-pose: hands at the arms\' ends, hips where the legs part, knees half way down, the head on top, facing +z',
  fit.front === 1 && near(fit.j.handL, [0.86, 1.38], 0.05) && near(fit.j.handR, [-0.86, 1.38], 0.05) && fit.j.thighL[0] > 0.05 && fit.j.thighR[0] < -0.05 && Math.abs(fit.j.thighL[1] - 0.95) < 0.12 && Math.abs(fit.j.kneeL[1] - 0.51) < 0.08 && Math.abs(fit.j.kneeL[0] - 0.1) < 0.04 && fit.j.headTop[1] > 1.7 && fit.j.neck[1] > 1.35 && fit.j.neck[1] < 1.6, fit);

// the left arm down: the hand goes down by about the arm's length, the chest and the legs stay; the points that
// share a place stay together (the caps of the arm meet the tube at its ends)
const down = await G(() => {
  const W = window.__glina, m = W.mesh, P0 = m.pos.slice(0, m.n * 3), s = W.rig.H / 1.8;
  W.rigSet('shoulderL', [0, 0, -85]);
  const P = m.pos; let hand = 0, chest = 0, legs = 0, tear = 0;
  const keys = new Map();
  for (let i = 0; i < m.n; i++) {
    const x = P0[i * 3] / s, y = P0[i * 3 + 1], d = Math.hypot(P[i * 3] - P0[i * 3], P[i * 3 + 1] - P0[i * 3 + 1], P[i * 3 + 2] - P0[i * 3 + 2]) / s;
    if (x > 0.8) hand = Math.max(hand, (P0[i * 3 + 1] - P[i * 3 + 1]) / s);
    if (Math.abs(x) < 0.05) chest = Math.max(chest, d);
    const k = `${P0[i * 3].toFixed(5)},${P0[i * 3 + 1].toFixed(5)},${P0[i * 3 + 2].toFixed(5)}`, q = keys.get(k);
    if (q !== undefined) tear = Math.max(tear, Math.hypot(P[i * 3] - P[q * 3], P[i * 3 + 1] - P[q * 3 + 1], P[i * 3 + 2] - P[q * 3 + 2])); else keys.set(k, i);
    void y;
  }
  for (let i = 0; i < m.n; i++) if (Math.abs(P0[i * 3] / s) > 0.05 && Math.abs(P0[i * 3] / s) < 0.17 && P0[i * 3 + 1] < -0.1) legs = Math.max(legs, Math.hypot(P[i * 3] - P0[i * 3], P[i * 3 + 1] - P0[i * 3 + 1], P[i * 3 + 2] - P0[i * 3 + 2]) / s);
  return { hand: +hand.toFixed(3), chest: +chest.toFixed(4), legs: +legs.toFixed(4), tear, undo: W.undoStack.length };
});
check('turning the left shoulder down 85°: the hand goes down by about the arm\'s length; the chest\'s middle and the legs stay; points at one place stay together; nothing in the undo list yet',
  down.hand > 0.6 && down.chest < 0.01 && down.legs < 0.002 && down.tear < 1e-6 && down.undo === 0, down);

// reach: the right wrist to a point in front of the right hip
const reach = await G(() => {
  const W = window.__glina, J = W.rigPosedJoints(), k = W.RIG_JOINTS.findIndex((j) => j[0] === 'thighR'), s = W.rig.H / 1.8;
  // (within the arm's reach: 5 cm above the hip joint and 15 cm in front of it)
  const t = [J[k * 3] - 0.02 * s, J[k * 3 + 1] + 0.05 * s, J[k * 3 + 2] + 0.15 * s];
  const err = W.rigReach('wristR', t, 40) / s;
  return { err };
});
check('reach: the right wrist dragged to a point in front of the right hip gets there (the shoulder and elbow turn)', reach.err < 0.003, reach);

// apply: one undo step; undo gives back the T-pose to the bit and the joints with it; Ctrl+Z on a pose not yet
// applied lets it go without touching the list
const hist = await G(() => {
  const W = window.__glina, m = W.mesh, rest = W.rig.orig.slice(), J0 = W.rig.J.slice();
  const posed = m.pos.slice(0, m.n * 3);
  W.rigCommit();
  const u1 = W.undoStack.length, rotZero = Array.from(W.rig.rot).every((v) => v === 0), jointsMoved = W.rig.J.some((v, i) => v !== J0[i]);
  W.undo();
  const backRest = W.rig.idx.every((i, k) => m.pos[i * 3] === rest[k * 3] && m.pos[i * 3 + 1] === rest[k * 3 + 1] && m.pos[i * 3 + 2] === rest[k * 3 + 2]);
  const jointsBack = W.rig.J.every((v, i) => v === J0[i]);
  W.redo();
  const again = W.rig.idx.every((i) => m.pos[i * 3] === posed[i * 3] && m.pos[i * 3 + 1] === posed[i * 3 + 1] && m.pos[i * 3 + 2] === posed[i * 3 + 2]);
  W.undo();
  // a pose being set, then Ctrl+Z: the pose goes, the list stays
  W.rigSet('kneeL', [30, 0, 0]); const u2 = W.undoStack.length; W.undo();
  const let_go = W.undoStack.length === u2 && Array.from(W.rig.rot).every((v) => v === 0) && W.rig.idx.every((i, k) => m.pos[i * 3] === rest[k * 3]);
  return { u1, rotZero, jointsMoved, backRest, jointsBack, again, let_go };
});
check('„Приложи позата“ is one undo step (the skeleton stays, its rest now the pose); undo gives back the T-pose and the joints to the bit, redo the pose; Ctrl+Z on a pose not yet applied lets it go',
  hist.u1 === 1 && hist.rotZero && hist.jointsMoved && hist.backRest && hist.jointsBack && hist.again && hist.let_go, hist);

// the panel: the skeleton's controls show with it and set the chosen joint
const ui = await G(() => {
  const W = window.__glina; W.setDrawerTab && W.setDrawerTab('make');
  const body = document.getElementById('rigBody'), sel = document.getElementById('rigJoint');
  sel.value = String(W.RIG_JOINTS.findIndex((j) => j[0] === 'elbowR')); sel.dispatchEvent(new Event('change'));
  const sx = document.getElementById('sRigX'); sx.value = '40'; sx.dispatchEvent(new Event('input'));
  const k = W.RIG_JOINTS.findIndex((j) => j[0] === 'elbowR');
  const r = W.rig.rot[k * 3];
  document.getElementById('bRigReset').click();
  return { shown: !body.hidden, options: sel.options.length, r, after: W.rig.rot[k * 3] };
});
check('the panel: shown with the skeleton, a joint chosen from the list turns with its slider, „Нулирай позата“ sets it back', ui.shown && ui.options === 19 && ui.r === 40 && ui.after === 0, ui);

// with the mouse: the left wrist taken on screen and dragged down — the arm follows (reach), the pen ends on it
const drag = await G(() => {
  const W = window.__glina; W.rig.rot.fill(0); W.rigPose(); W.cam.q.set(0, 0, 0, 1); W.orbit(0, 0);
  const k = W.RIG_JOINTS.findIndex((j) => j[0] === 'wristL'), J = W.rigPosedJoints(), r = document.getElementById('gl').getBoundingClientRect();
  const v = new W.cam.target.constructor(J[k * 3], J[k * 3 + 1], J[k * 3 + 2]).project(W.camera);
  return { k, x: r.left + (v.x * 0.5 + 0.5) * r.width, y: r.top + (-v.y * 0.5 + 0.5) * r.height, left: r.left, top: r.top, w: r.width, h: r.height };
});
await page.mouse.move(drag.x, drag.y); await page.mouse.down();
for (let i = 1; i <= 8; i++) await page.mouse.move(drag.x - i * 4, drag.y + i * 10);
await page.mouse.up();
const after = await G((d) => {
  const W = window.__glina, J = W.rigPosedJoints(), k = d.k;
  const v = new W.cam.target.constructor(J[k * 3], J[k * 3 + 1], J[k * 3 + 2]).project(W.camera);
  return { x: d.left + (v.x * 0.5 + 0.5) * d.w, y: d.top + (-v.y * 0.5 + 0.5) * d.h, sel: W.RIG_JOINTS[W.rig.sel][0], posed: Array.from(W.rig.rot).some((x) => x !== 0) };
}, drag);
check('dragging the left wrist on screen: the arm turns so that the wrist ends under the pointer (within 1 px)', after.posed && Math.hypot(after.x - (drag.x - 32), after.y - (drag.y + 80)) < 1, { to: [drag.x - 32, drag.y + 80], wrist: [after.x, after.y] });

await G(() => window.__glina.rigDrop());
check('„Махни скелета“ takes it away', await G(() => window.__glina.rig === null && document.getElementById('rigBody').hidden));
check('no page errors', errors.length === 0, errors.slice(0, 5));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close();
process.exit(results.every(Boolean) ? 0 : 1);
