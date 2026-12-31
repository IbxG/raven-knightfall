// Actors: jointed ragdoll dummies. Each body is 15 points; bones are drawn between them.
// Animation moves hand and foot goals, limbs follow by two-bone IK, and a knocked-out body
// hands the same 15 points to a small physics solver. model.js turns the points into a skinned body.
'use strict';

const PEL = 0, CHE = 1, HEA = 2, SHL = 3, SHR = 4, ELL = 5, ELR = 6, HAL = 7, HAR = 8, HIL = 9, HIR = 10, KNL = 11, KNR = 12, FTL = 13, FTR = 14;
const BONES = [[PEL, CHE], [CHE, HEA], [SHL, ELL], [ELL, HAL], [SHR, ELR], [ELR, HAR], [HIL, KNL], [KNL, FTL], [HIR, KNR], [KNR, FTR],
  [CHE, SHL], [CHE, SHR], [SHL, SHR], [PEL, HIL], [PEL, HIR], [HIL, HIR], [SHL, HIL], [SHR, HIR], [SHL, HIR], [SHR, HIL], [HEA, SHL], [HEA, SHR]];

const lin = c => c && c.map(v => Math.pow(v, 2.2));   // colours are written as seen on screen
function makeBody(o) {
  for (const k of ['skin', 'coat', 'legs', 'hat', 'jnt']) if (o[k]) o[k] = lin(o[k]);
  return Object.assign({ x: 0, y: 0, z: 0, yaw: 0, scale: 1, pts: new Float32Array(45), cur: new Float32Array(20), tgt: new Float32Array(20), rate: 14, phase: 0, rag: null, flash: 0, skin: [1, 1, 1], coat: [1, 1, 1], legs: [1, 1, 1], hat: null, tool: null, fresh: true }, o);
}

const Pose = {
  // pelvis xyz, lean, twist, roll, left hand, right hand (from chest), left foot, right foot (from ground), body pitch, spin
  set(b, a, rate = 14) { for (let i = 0; i < 20; i++) b.tgt[i] = a[i] || 0; b.rate = rate; },
  idle(b, t) { const s = Math.sin(t * 2) * .012; this.set(b, [0, -.03 + s, 0, .03, 0, 0, .3, -.5 + s, .06, -.3, -.5 + s, .06, .14, 0, .04, -.14, 0, -.04], 10); },
  guard(b, t) { const s = Math.sin(t * 5) * .02; this.set(b, [0, -.13 + s, 0, .16, .35, 0, .16, -.06 + s, .4, -.17, -.12 - s, .3, .2, 0, .26, -.2, 0, -.24], 12); },
  run(b, sp, dt, low) {
    b.phase += dt * (3.2 + sp * 1.25); const p = b.phase, k = Math.min(1, sp / 6), st = .2 + .36 * k, s = Math.sin(p), c = Math.cos(p), lift = .1 + .24 * k;
    this.set(b, [0, (low ? -.36 : -.07) + Math.abs(c) * .05 * k, 0, low ? .75 : .1 + .22 * k, s * .22, 0,
      .3, -.42 + k * .1, -s * .38 * k + .1, -.3, -.42 + k * .1, s * .38 * k + .1,
      .11, Math.max(0, c) * lift, s * st, -.11, Math.max(0, -c) * lift, -s * st], 22);
  },
  crouch(b, t) { this.set(b, [0, -.42 + Math.sin(t * 2) * .01, -.05, .75, .15, 0, .2, -.35, .25, -.2, -.35, .2, .2, 0, .22, -.18, .04, -.26], 14); },
  perch(b, t) { this.set(b, [0, -.5, -.06, .85, 0, 0, .12, -.45, .16, -.12, -.45, .16, .2, 0, .08, -.2, 0, .08, 0, 0], 14); },
  jump(b) { this.set(b, [0, .05, 0, .15, .1, 0, .42, .15, .1, -.42, .1, .1, .12, .35, .22, -.12, .12, -.25], 16); },
  fall(b, t) { const s = Math.sin(t * 9) * .08; this.set(b, [0, 0, 0, .1, 0, 0, .5, .25 + s, 0, -.5, .25 - s, 0, .2, .2 + s, .12, -.2, .28 - s, -.1], 10); },
  glide(b, dive, bank) { this.set(b, dive ? [0, 0, 0, 0, 0, bank, .26, -.5, -.05, -.26, -.5, -.05, .1, .03, 0, -.1, .03, 0, 1.95] : [0, 0, 0, -.12, 0, bank, .58, .03, -.02, -.58, .03, -.02, .24, .04, -.06, -.24, .04, -.06, 1.35], 9); },
  zip(b) { this.set(b, [0, .02, 0, .1, .1, 0, .24, -.42, .1, -.04, .58, .12, .1, .16, -.12, -.1, .32, .1, .25], 16); },
  land(b) { this.set(b, [0, -.48, 0, .8, .2, 0, .3, -.3, .3, -.14, -.5, .32, .24, 0, .3, -.2, .02, -.32], 26); },
  dodge(b, u) { this.set(b, [0, -.3 + Math.sin(u * 3.14) * .5, 0, .8, 0, 0, .15, -.2, .3, -.15, -.2, .3, .12, .3, .1, -.12, .3, .1, u * 6.283], 40); },
  hurt(b) { this.set(b, [0, -.1, -.08, -.5, -.4, .15, .45, -.05, .25, -.4, .12, .2, .16, 0, .18, -.2, 0, -.26], 24); },
  windup(b, big) { big ? this.set(b, [0, -.05, 0, -.3, -.4, 0, .14, .5, -.05, -.14, .52, -.1, .24, 0, .3, -.24, 0, -.3], 9) : this.set(b, [0, -.14, 0, .12, -.95, 0, .22, -.02, .34, -.32, .16, -.3, .2, 0, .3, -.2, 0, -.3], 12); },
  blow(b, big) { big ? this.set(b, [0, -.3, .1, 1, .2, 0, .1, -.35, .52, -.1, -.35, .55, .24, 0, .34, -.24, 0, -.3], 30) : this.set(b, [0, -.12, .12, .3, .85, 0, .2, -.2, .1, .05, .03, .62, .2, 0, .4, -.2, 0, -.34], 34); },
  daze(b, t) { const s = Math.sin(t * 5); this.set(b, [s * .06, -.12, 0, .35, s * .3, s * .15, .16, .22, .14, -.16, .22, .14, .18, 0, .1, -.18, 0, -.1], 10); },
  aim(b) { this.set(b, [0, -.06, 0, .05, -.5, 0, .1, .02, .46, -.1, .06, .3, .18, 0, .22, -.18, 0, -.22], 16); },
  grab(b, u) { this.set(b, [0, -.12 - u * .2, 0, .12 + u * .3, 0, 0, .1, .08, .42, -.14, .12, .4, .2, 0, .22, -.2, 0, -.22], 20); },
  held(b, t) { const s = Math.sin(t * 22) * .05; this.set(b, [0, -.1, 0, -.32, 0, 0, .12, .14 + s, .18, -.12, .14 - s, .18, .14 + s, .03, .16, -.14, .03 + s, .1], 20); },
  drop(b) { this.set(b, [0, -.1, 0, .3, 0, 0, .4, .2, .1, -.4, .2, .1, .1, .05, .16, -.1, .05, .16], 20); },
  limp(b) { this.set(b, [0, -.7, 0, 1, 0, 0, .3, -.3, .2, -.3, -.3, .2, .2, 0, .2, -.2, 0, -.2], 60); },
  cast(b, u) { u < .4 ? this.set(b, [0, -.08, 0, .05, -.8, 0, .2, 0, .3, -.4, .1, -.3, .18, 0, .22, -.18, 0, -.22], 30) : this.set(b, [0, -.08, 0, .2, .8, 0, .2, -.3, 0, .1, .05, .6, .18, 0, .22, -.18, 0, -.22], 34); },
  light(b, t) { this.set(b, [0, 0, 0, -.1, 0, 0, .2, .5, .3, -.2, .5 + Math.sin(t * 8) * .04, .3, .15, 0, .05, -.15, 0, -.05], 12); },
  strike(b, kind, u) {
    const g = u < .32;                             // wind back, then extend
    switch (kind) {
      case 0: return this.set(b, g ? [0, -.1, 0, .1, -.6, 0, .18, 0, .34, -.3, 0, -.12, .2, 0, .26, -.2, 0, -.26] : [0, -.12, .1, .25, .75, 0, .2, -.12, .12, .03, .06, .62, .2, 0, .34, -.18, 0, -.36], 34);
      case 1: return this.set(b, g ? [0, -.16, 0, .1, .8, 0, .45, 0, -.1, -.18, 0, .3, .2, 0, .26, -.2, 0, -.26] : [0, -.1, .1, .15, -.9, 0, -.06, .08, .56, -.2, -.05, .1, .22, 0, .3, -.18, 0, -.3], 34);
      case 2: return this.set(b, g ? [0, -.05, 0, -.05, .3, 0, .3, 0, .2, -.3, 0, .1, .12, 0, 0, -.12, .5, .1] : [0, .02, .05, -.6, -.3, 0, .4, -.1, -.1, -.4, 0, -.1, .1, 0, -.06, -.04, 1.2, .85], 32);
      case 3: return this.set(b, g ? [0, -.34, 0, .5, -.5, 0, .2, 0, .3, -.3, -.45, .05, .2, 0, .2, -.2, 0, -.2] : [0, .08, .1, -.2, .5, 0, .25, -.2, .1, -.05, .42, .36, .16, 0, .15, -.16, .05, -.2], 34);
      default: return this.set(b, g ? [0, -.12, 0, .2, .5, 0, .3, 0, .2, -.3, 0, .2, .15, 0, .1, -.15, .1, -.1, 0, 1.6] : [0, 0, 0, -.35, 0, .2, .45, 0, 0, -.45, .1, 0, .1, 0, 0, -.1, 1.0, .82, 0, 6.283], 26);
    }
  }
};

const _L = new Float32Array(45);
function joint(P, a, m, b, l1, l2, px, py, pz) {   // place the middle joint and keep the end in reach
  const a3 = a * 3, b3 = b * 3, m3 = m * 3; let dx = P[b3] - P[a3], dy = P[b3 + 1] - P[a3 + 1], dz = P[b3 + 2] - P[a3 + 2], d = hyp(dx, dy, dz) || 1e-4; dx /= d; dy /= d; dz /= d;
  const max = l1 + l2 - .004; if (d > max) { d = max; P[b3] = P[a3] + dx * d; P[b3 + 1] = P[a3 + 1] + dy * d; P[b3 + 2] = P[a3 + 2] + dz * d; }
  const k = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - k * k)), q = px * dx + py * dy + pz * dz; px -= q * dx; py -= q * dy; pz -= q * dz; const n = hyp(px, py, pz) || 1;
  P[m3] = P[a3] + dx * k + px / n * h; P[m3 + 1] = P[a3 + 1] + dy * k + py / n * h; P[m3 + 2] = P[a3 + 2] + dz * k + pz / n * h;
}
function solvePose(b, dt) {
  const c = b.cur, k = b.fresh ? 1 : 1 - Math.exp(-b.rate * dt); b.fresh = false;
  for (let i = 0; i < 20; i++) { if (i >= 18 && Math.abs(b.tgt[i] - c[i]) > 4.5) c[i] = b.tgt[i]; c[i] += (b.tgt[i] - c[i]) * k; }
  const P = _L, put = (i, x, y, z) => { P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; };
  const px = c[0], py = .985 + c[1], pz = c[2], cl = Math.cos(c[3]), sl = Math.sin(c[3]), ct = Math.cos(c[4]), st = Math.sin(c[4]), rl = Math.sin(c[5]);
  put(PEL, px, py, pz);
  const cx = px - rl * .4, cy = py + .45 * cl, cz = pz + .45 * sl; put(CHE, cx, cy, cz); put(HEA, cx - rl * .1, cy + .3 * Math.cos(c[3] * .6), cz + .3 * Math.sin(c[3] * .6) + .03);
  put(SHL, cx + .21 * ct, cy + .05 + rl * .2, cz - .21 * st); put(SHR, cx - .21 * ct, cy + .05 - rl * .2, cz + .21 * st);
  put(HIL, px + .11, py - .05, pz); put(HIR, px - .11, py - .05, pz);
  put(HAL, cx + c[6], cy + c[7], cz + c[8]); put(HAR, cx + c[9], cy + c[10], cz + c[11]); put(FTL, c[12], c[13] + .07, c[14]); put(FTR, c[15], c[16] + .07, c[17]);
  joint(P, SHL, ELL, HAL, .3, .3, .5, -.6, -.7); joint(P, SHR, ELR, HAR, .3, .3, -.5, -.6, -.7); joint(P, HIL, KNL, FTL, .44, .44, .15, .1, 1); joint(P, HIR, KNR, FTR, .44, .44, -.15, .1, 1);
  const cb = Math.cos(c[18]), sb = Math.sin(c[18]), w = b.yaw + c[19], cy2 = Math.cos(w), sy = Math.sin(w), s = b.scale, O = b.pts;
  for (let i = 0; i < 45; i += 3) { const x = P[i], y0 = P[i + 1] - .95, z0 = P[i + 2], y = y0 * cb - z0 * sb + .95, z = y0 * sb + z0 * cb; O[i] = b.x + (x * cy2 + z * sy) * s; O[i + 1] = b.y + y * s; O[i + 2] = b.z + (-x * sy + z * cy2) * s; }
}

function goLimp(b, vx, vy, vz, spin = 2) {
  const p = b.pts, q = new Float32Array(45), len = BONES.map(([i, j]) => hyp(p[i * 3] - p[j * 3], p[i * 3 + 1] - p[j * 3 + 1], p[i * 3 + 2] - p[j * 3 + 2])), dt = 1 / 60;
  for (let i = 0; i < 15; i++) { const h = (p[i * 3 + 1] - b.y) / b.scale - .8; q[i * 3] = p[i * 3] - (vx * (1 + h * .5) + (Math.random() - .5) * spin) * dt; q[i * 3 + 1] = p[i * 3 + 1] - (vy + (Math.random() - .5) * spin) * dt; q[i * 3 + 2] = p[i * 3 + 2] - (vz * (1 + h * .5) + (Math.random() - .5) * spin) * dt; }
  b.rag = { q, len, t: 0, still: 0, sleep: false };
}
function stepLimp(b, dt, world) {
  const r = b.rag; if (r.sleep) return; const p = b.pts, q = r.q; r.t += dt; let move = 0; const g = 18 * dt * dt;
  for (let i = 0; i < 45; i += 3) {
    const vx = (p[i] - q[i]) * .993, vy = Math.max(-.7, (p[i + 1] - q[i + 1]) * .996), vz = (p[i + 2] - q[i + 2]) * .993; q[i] = p[i]; q[i + 1] = p[i + 1]; q[i + 2] = p[i + 2]; p[i] += vx; p[i + 1] += vy - g; p[i + 2] += vz; move += Math.abs(vx) + Math.abs(vy) + Math.abs(vz);
    const f = world.floorAt(p[i], p[i + 2], q[i + 1] + .1, 0) + .07;
    if (p[i + 1] < f) { if (f - p[i + 1] > .8) { p[i] = q[i]; p[i + 2] = q[i + 2]; } else { p[i + 1] = f; q[i] += (p[i] - q[i]) * .35; q[i + 2] += (p[i + 2] - q[i + 2]) * .35; q[i + 1] = f + Math.min(0, vy) * .25; } }
  }
  const o = r.tmp || (r.tmp = { x: 0, y: 0, z: 0 });
  for (const i of [PEL, CHE]) { o.x = p[i * 3]; o.y = p[i * 3 + 1] - .3; o.z = p[i * 3 + 2]; const h = world.pushOut(o, .18, .4); if (h.on) { p[i * 3] = o.x; p[i * 3 + 2] = o.z; } }
  // every joint is kept out of walls, stairs, cars, street furniture and stone hounds, seen from where his hips were
  const X = q[0], Y = q[1] + .1, Z = q[2]; if (world.gather && world.gather(p[0], p[1], p[2], 1.5, X, Y, Z)) for (let i = 0; i < 15; i++) { o.x = p[i * 3]; o.y = p[i * 3 + 1]; o.z = p[i * 3 + 2]; if (world.clearOf(o, i < 2 ? .15 : i === 2 ? .12 : .07, X, Y, Z)) { p[i * 3] = o.x; p[i * 3 + 1] = o.y; p[i * 3 + 2] = o.z; for (const [e, v] of [[0, o.x], [1, o.y], [2, o.z]]) q[i * 3 + e] += (v - q[i * 3 + e]) * .4; } }
  for (let n = 0; n < 5; n++) for (let k = 0; k < BONES.length; k++) {
    const i = BONES[k][0] * 3, j = BONES[k][1] * 3, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], d = hyp(dx, dy, dz) || 1e-4, f = (d - r.len[k]) / d * .5; p[i] += dx * f; p[i + 1] += dy * f; p[i + 2] += dz * f; p[j] -= dx * f; p[j + 1] -= dy * f; p[j + 2] -= dz * f;
  }
  r.still = move < .09 ? r.still + dt : 0; if (r.still > .5 || r.t > 9) r.sleep = true;
}

