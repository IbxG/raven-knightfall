// Raven: the player's body. The supplied model (52 bones, its own recorded movements) and a cloak of 118 feathers.
//
//   movement state  -->  choose: recorded clips, or the game's own 15-point pose (hanging, perching, falling limp)
//                   -->  blend, lean, plant the feet  -->  bones  -->  skin
//   wings           -->  four shapes from the model (spread, stream, sway, flap) on springs, then every feather bends
//                        and flutters by itself in the air that really passes it
//
// Body: MakeHuman (CC0). Movements: KayKit Adventurers by Kay Lousberg (CC0).
'use strict';

function makeRaven(scene) {
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
  const K = .945, NJ = 52, api = { state: 'loading', mesh: null, spread(k) { puff = Math.max(puff, k); }, land(k) { landT = 0; landK = k; }, step() {}, hide(v) { hidden = v; }, open: 0 };
  let D, B, puff = 0, landT = 9, landK = 0, hidden = false;
  api.ready = HERO_FILE.then(d => { const t = atob(d.data), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); d.data = null; D = d; B = u.buffer; build(); api.state = 'ready'; }).catch(e => { console.error('The hero could not be made', e); api.state = 'failed'; api.error = String(e && e.message || e).slice(0, 120); });
  const part = n => { const [o, c, t] = D.parts[n]; return new ({ u1: Uint8Array, i1: Int8Array, u2: Uint16Array, i2: Int16Array, u4: Uint32Array, f4: Float32Array })[t](B, o, c); };

  // ---------- quaternions on plain arrays ----------
  const mul = (o, i, a, j, b, k) => { const x = a[j], y = a[j + 1], z = a[j + 2], w = a[j + 3], X = b[k], Y = b[k + 1], Z = b[k + 2], W = b[k + 3]; o[i] = w * X + x * W + y * Z - z * Y; o[i + 1] = w * Y - x * Z + y * W + z * X; o[i + 2] = w * Z + x * Y - y * X + z * W; o[i + 3] = w * W - x * X - y * Y - z * Z; };
  const rot = (q, k, v, o) => { const x = q[k], y = q[k + 1], z = q[k + 2], w = q[k + 3], a = y * v[2] - z * v[1], b = z * v[0] - x * v[2], c = x * v[1] - y * v[0]; o[0] = v[0] + 2 * (w * a + y * c - z * b); o[1] = v[1] + 2 * (w * b + z * a - x * c); o[2] = v[2] + 2 * (w * c + x * b - y * a); return o; };
  const mix = (A, Z, w) => { if (w <= 0) return A; for (let k = 0; k < NJ * 4; k += 4) { const s = A.q[k] * Z.q[k] + A.q[k + 1] * Z.q[k + 1] + A.q[k + 2] * Z.q[k + 2] + A.q[k + 3] * Z.q[k + 3] < 0 ? -w : w; let l = 0; for (let e = 0; e < 4; e++) { A.q[k + e] = A.q[k + e] * (1 - w) + Z.q[k + e] * s; l += A.q[k + e] ** 2; } l = 1 / Math.sqrt(l || 1); for (let e = 0; e < 4; e++) A.q[k + e] *= l; } for (let e = 0; e < 3; e++) A.h[e] += (Z.h[e] - A.h[e]) * w; return A; };
  const pose = () => ({ q: new Float32Array(NJ * 4), h: new Float32Array(3) }), copy = (a, b) => { a.q.set(b.q); a.h.set(b.h); return a; }, axis = (x, y, z, a) => { const s = Math.sin(a / 2); return [x * s, y * s, z * s, Math.cos(a / 2)]; }, tq = new Float32Array(4);
  const turn = (A, j, q) => { mul(tq, 0, A.q, j * 4, q, 0); A.q.set(tq, j * 4); };       // extra bend at one joint

  let Q, Hh, rest, par, bind, J = {}, twin, mesh, helm, caster, sk, wing, plume, G, T, fromP, nowP, A1, A2, A3, key = '', fade = 1, fadeT = .15, ph = 0, clk = 0;
  const ease = { lean: 0, roll: 0, pitch: 0, bank: 0, sp: 0, foot: 0, vx: 0, vz: 0, yaw: 0, flap: 0, ax: 0, az: 0 };

  function build() {
    Q = part('q'); Hh = part('h'); rest = D.rest; par = D.par; D.names.forEach((n, i) => { J[n] = i; }); twin = D.names.map(n => J[n.startsWith('Left') ? 'Right' + n.slice(4) : n.startsWith('Right') ? 'Left' + n.slice(5) : n]); bind = []; rest.forEach((r, i) => { const p = par[i] < 0 ? [0, 0, 0] : bind[par[i]]; bind.push([r[0] + p[0], r[1] + p[1], r[2] + p[2]]); });
    const p = part('p'), n = p.length / 3, pos = new Float32Array(p.length), c = part('c'), col = new Float32Array(c.length), s = part('s'), surf = new Float32Array(n * 3); for (let i = 0; i < n; i++) { pos[i * 3] = p[i * 3] / 65535 * 2.2 - 1; pos[i * 3 + 1] = p[i * 3 + 1] / 65535 * 2.2 - .1; pos[i * 3 + 2] = p[i * 3 + 2] / 65535 * 2.2 - 1; for (let e = 0; e < 3; e++) { const v = (c[i * 3 + e] / 255) ** 2; col[i * 3 + e] = v < .06 ? v * 1.7 + .002 : v; } { const buckle = c[i * 3] > 150 && c[i * 3 + 2] < 110 && s[i * 2] > 200; surf[i * 3] = buckle ? .5 : 0; surf[i * 3 + 1] = buckle ? .6 : 1.3; } }
    const g = new THREE.BufferGeometry(), at = (k, a, w, nz) => g.setAttribute(k, new THREE.BufferAttribute(a, w, nz)); at('position', pos, 3); at('normal', part('n'), 3, true); at('uv', part('u'), 2); at('color', col, 3); at('surf', surf, 3); at('skinIndex', part('si'), 4); { const w = part('sw'), f = new Float32Array(w.length); for (let i = 0; i < w.length; i += 4) { const t = w[i] + w[i + 1] + w[i + 2] + w[i + 3] || 1; for (let e = 0; e < 4; e++) f[i + e] = w[i + e] / t; } at('skinWeight', f, 4); } { const ix = part('i'), si = part('si'), sw = part('sw'), hid = new Uint8Array(n); for (let i = 0; i < n; i++) { let w = 0, a = 0; for (let e = 0; e < 4; e++) { a += sw[i * 4 + e]; if (si[i * 4 + e] === J.Head) w += sw[i * 4 + e]; } hid[i] = w > a * .5 && (pos[i * 3 + 1] > 1.738 || pos[i * 3 + 2] > .125 || Math.abs(c[i * 3] - 57) < 6 && s[i * 2] > 130 && Math.abs(pos[i * 3]) > .05) ? 1 : 0; } g.setIndex([...ix].filter((_, k) => { const t = k - k % 3; return !(hid[ix[t]] && hid[ix[t + 1]] && hid[ix[t + 2]]); })); }      // the old cowl, face and beak make room for the helm
    const bones = rest.map(() => new THREE.Bone()), wv = new THREE.TextureLoader().load(asset('raven_weave.png')); wv.wrapS = wv.wrapT = THREE.RepeatWrapping; wv.anisotropy = 8; const mat = bodyMaterial(wv); mat.side = THREE.DoubleSide; mat.envMapIntensity = .3; mat.normalScale.set(.6, .6); api.flash = mat.userData.u.uFlash; sk = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())); sk.computeBoneTexture(); sk.update = () => {};
    mesh = new THREE.SkinnedMesh(g, mat); mesh.bind(sk, new THREE.Matrix4()); G = new Float32Array(NJ * 4); T = rest.map(() => [0, 0, 0]); fromP = pose(); nowP = pose(); A1 = pose(); A2 = pose(); A3 = pose(); nowP.q.fill(0); for (let i = 3; i < NJ * 4; i += 4) nowP.q[i] = 1; copy(fromP, nowP);
    helm = makeHelm(scene, sk, J.Head, mat.userData.u); plume = makeFeatherCape(scene); wing = plume.mesh; caster = new THREE.SkinnedMesh(coarser(g, .022, false), mat); caster.bind(sk, new THREE.Matrix4()); caster.layers.set(1); caster.layers.enable(2); for (const o of [mesh, caster]) { o.frustumCulled = false; o.matrixAutoUpdate = false; o.visible = false; scene.add(o); }
    // the caster is seen by the shadow cameras only
    plume.sew(pos, g.attributes.skinIndex.array, g.attributes.skinWeight.array, bind[J.Spine2]); api.plume = plume; api.mesh = mesh; api.wing = wing; api.step = step; api.joints = T; api.names = J;
  }

  // ---------- recorded movements ----------
  function clip(o, name, t, loop, flip) {
    const [at, n] = D.clips[name]; let f = Math.max(0, t) * 30; if (loop) f %= n - 1; else f = Math.min(f, n - 1.001); const a = f | 0, u = f - a, i = (at + a) * NJ * 4, k = i + NJ * 4; for (let j = 0; j < NJ; j++) { const s = (flip ? twin[j] : j) * 4, d = j * 4; let c = 0; for (let e = 0; e < 4; e++) c += Q[i + s + e] * Q[k + s + e]; const g = c < 0 ? -u : u; let l = 0; for (let e = 0; e < 4; e++) { let v = Q[i + s + e] * (1 - u) + Q[k + s + e] * g; if (flip && (e === 1 || e === 2)) v = -v; o.q[d + e] = v; l += v * v; } l = 1 / Math.sqrt(l || 1); for (let e = 0; e < 4; e++) o.q[d + e] *= l; }
    for (let e = 0; e < 3; e++) o.h[e] = Hh[(at + a) * 3 + e] * (1 - u) + Hh[(at + a + 1) * 3 + e] * u; if (flip) o.h[0] = -o.h[0]; return o;
  }

  // ---------- the game's 15 points turned into the same bones ----------
  const X = [0, 0, 0], Y = [0, 0, 0], Z = [0, 0, 0], g1 = new Float32Array(NJ * 4), ax = [0, 0, 0], q1 = new Float32Array(4), q2 = new Float32Array(4), inv = new Float32Array(4);
  const nrm = v => { const l = hyp(v[0], v[1], v[2]) || 1e-6; v[0] /= l; v[1] /= l; v[2] /= l; return v; }, dif = (p, a, b, o) => { o[0] = p[a * 3] - p[b * 3]; o[1] = p[a * 3 + 1] - p[b * 3 + 1]; o[2] = p[a * 3 + 2] - p[b * 3 + 2]; return nrm(o); }, crs = (a, b, o) => { const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0]; o[0] = x; o[1] = y; o[2] = z; return o; };
  function basis(x, y, o, k) { const d = x[0] * y[0] + x[1] * y[1] + x[2] * y[2]; x[0] -= y[0] * d; x[1] -= y[1] * d; x[2] -= y[2] * d; nrm(x); const z = crs(x, y, Z), t = x[0] + y[1] + z[2]; let q; if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; } else if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; q = [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; } else if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; q = [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; } else { const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s]; } o.set(q, k); }
  const blend4 = (o, k, a, i, b, j, w) => { let d = 0; for (let e = 0; e < 4; e++) d += a[i + e] * b[j + e]; const s = d < 0 ? -w : w; let l = 0; for (let e = 0; e < 4; e++) { q2[e] = a[i + e] * (1 - w) + b[j + e] * s; l += q2[e] ** 2; } l = 1 / Math.sqrt(l || 1); for (let e = 0; e < 4; e++) o[k + e] = q2[e] * l; };
  function aimBone(j, child, parent, dir) {        // the smallest turn that points a bone where it should go
    const r = nrm(rest[child].slice()), c = rot(g1, parent * 4, r, ax), d = c[0] * dir[0] + c[1] * dir[1] + c[2] * dir[2], x = crs(c, dir, [0, 0, 0]); q1[0] = x[0]; q1[1] = x[1]; q1[2] = x[2]; q1[3] = 1 + d; if (d < -.999) { q1[0] = 1; q1[1] = q1[2] = 0; q1[3] = 0; } const l = 1 / (Math.hypot(q1[0], q1[1], q1[2], q1[3]) || 1); for (let e = 0; e < 4; e++) q1[e] *= l; mul(g1, j * 4, q1, 0, g1, parent * 4);
  }
  function fromPoints(o, b, root) {
    const p = b.pts; dif(p, CHE, PEL, Y); basis(dif(p, HIL, HIR, X), Y.slice(), g1, 0); basis(dif(p, SHL, SHR, X), Y.slice(), g1, J.Spine2 * 4); blend4(g1, J.Spine * 4, g1, 0, g1, J.Spine2 * 4, .4); blend4(g1, J.Spine1 * 4, g1, 0, g1, J.Spine2 * 4, .72); basis(dif(p, SHL, SHR, X), dif(p, HEA, CHE, Y).slice(), g1, J.Head * 4); blend4(g1, J.Neck * 4, g1, J.Spine2 * 4, g1, J.Head * 4, .5);
    for (const [S, sh, el, ha] of [['Left', SHL, ELL, HAL], ['Right', SHR, ELR, HAR]]) { const c = J[S + 'Shoulder'], a = J[S + 'Arm'], f = J[S + 'ForeArm'], h = J[S + 'Hand']; for (let e = 0; e < 4; e++) g1[c * 4 + e] = g1[J.Spine2 * 4 + e]; aimBone(a, f, c, dif(p, el, sh, Y)); aimBone(f, h, a, dif(p, ha, el, Y)); for (let e = 0; e < 4; e++) g1[h * 4 + e] = g1[f * 4 + e]; }
    for (const [S, hi, kn, fo] of [['Left', HIL, KNL, FTL], ['Right', HIR, KNR, FTR]]) { const a = J[S + 'UpLeg'], f = J[S + 'Leg'], t = J[S + 'Foot'], z = J[S + 'ToeBase']; aimBone(a, f, 0, dif(p, kn, hi, Y)); aimBone(f, t, a, dif(p, fo, kn, Y)); const w = b.rag ? 0 : 1 - ss(.12, .5, p[fo * 3 + 1] - b.y); blend4(g1, t * 4, g1, f * 4, root, 0, w); for (let e = 0; e < 4; e++) g1[z * 4 + e] = g1[t * 4 + e]; }
    clip(A3, 'Unarmed_Idle', 0, true); for (let j = 0; j < NJ; j++) { const n = D.names[j]; if (/Hand(Th|In|Mi|Ri|Pi)/.test(n)) { for (let e = 0; e < 4; e++) o.q[j * 4 + e] = A3.q[j * 4 + e]; continue; } const pa = par[j]; if (pa < 0) { inv.set([-root[0], -root[1], -root[2], root[3]]); mul(o.q, 0, inv, 0, g1, 0); } else { inv.set([-g1[pa * 4], -g1[pa * 4 + 1], -g1[pa * 4 + 2], g1[pa * 4 + 3]]); mul(o.q, j * 4, inv, 0, g1, j * 4); } }
    const v = [p[0] - b.x, p[1] - b.y, p[2] - b.z]; inv.set([-root[0], -root[1], -root[2], root[3]]); rot(inv, 0, v, v); o.h[0] = v[0] / K; o.h[1] = v[1] * 1.02 / K; o.h[2] = v[2] / K; return o;
  }

  // ---------- falling without the cape: a loose body ----------
  // Fifteen points with real bone lengths. Weak muscles pull them towards a slowly rolling, half-curled pose, while the air
  // rushing past lifts and shakes hands and feet, turns and stops throw them about, and walls knock them aside.
  const tum = { on: false, rag: true, pts: new Float32Array(45), p: new Float32Array(45), q: new Float32Array(45), g: new Float32Array(45), len: [], t: 0, s: 0, ready: 0, x: 0, y: 0, z: 0, v: [0, 0, 0] }, spot = { x: 0, y: 0, z: 0 };
  function tumble(b, dt) {
    const T2 = tum, p = T2.p, q = T2.q, g = T2.g; T2.x = b.x; T2.y = b.y; T2.z = b.z; if (!T2.on) { T2.on = true; T2.t = 0; T2.s = Math.random() * 6.28; T2.side = Math.random() < .5 ? 1 : -1; T2.ready = 0; for (let i = 0; i < 45; i += 3) { p[i] = q[i] = b.pts[i] - b.x; p[i + 1] = q[i + 1] = b.pts[i + 1] - b.y; p[i + 2] = q[i + 2] = b.pts[i + 2] - b.z; } T2.len = BONES.map(([i, j]) => hyp(p[i * 3] - p[j * 3], p[i * 3 + 1] - p[j * 3 + 1], p[i * 3 + 2] - p[j * 3 + 2])); T2.v = [b.vx, b.vy, b.vz]; }
    T2.t += dt; const t = T2.t, w = T2.s, sd = T2.side, air = clamp(-b.vy / 26, 0, 1.2), soon = b.soon === undefined ? 9 : b.soon; T2.ready += ((soon < .38 ? 1 : 0) - T2.ready) * Math.min(1, dt * 9); const re = T2.ready, loose = 1 - re;
    // the middle of the body: chest dropping forward, one shoulder first, always turning a little
    const pit = loose * (.55 + .30 * Math.sin(t * 1.25 + w)) * ss(0, .7, t) + re * .12, rol = loose * (.30 * sd + .26 * Math.sin(t * .95 + w * 2)) * ss(0, .9, t), yw = b.yaw + loose * .35 * Math.sin(t * .8 + w * 3), sy = Math.sin(yw), cy = Math.cos(yw), sp = Math.sin(pit), cp = Math.cos(pit), sr = Math.sin(rol), cr = Math.cos(rol);
    const X0 = [cy, 0, -sy], Z0 = [sy, 0, cy], Yb = [Z0[0] * sp, cp, Z0[2] * sp], Zb = [Z0[0] * cp, -sp, Z0[2] * cp], Xb = [X0[0] * cr + Yb[0] * sr, Yb[1] * sr, X0[2] * cr + Yb[2] * sr], Yc = [Yb[0] * cr - X0[0] * sr, Yb[1] * cr, Yb[2] * cr - X0[2] * sr];
    const at = (i, o, x, y, z, up = 0) => { for (let e = 0; e < 3; e++) g[i * 3 + e] = (o < 0 ? (e === 1 ? .98 : 0) : g[o * 3 + e]) + Xb[e] * x + Yc[e] * y + Zb[e] * z + (e === 1 ? up : 0); }, f1 = Math.sin(t * 5.1 + w), f2 = Math.sin(t * 4.3 + w * 1.7), f3 = Math.sin(t * 3.2 + w * .6), f4 = Math.cos(t * 3.7 + w);
    at(PEL, -1, 0, 0, 0); at(CHE, PEL, .03 * f3 * loose, .45, .06 * loose); at(HEA, CHE, .04 * f4 * loose, .28, .11); at(SHL, CHE, .21, .05, .02 * f1); at(SHR, CHE, -.21, .05, -.02 * f1); at(HIL, PEL, .11, -.05, 0); at(HIR, PEL, -.11, -.05, 0);
    const hi = .26 * air + .06; at(ELL, SHL, .20 + .05 * f2, .04 * f1, .06 + .10 * f1, hi * loose - .10 * re); at(HAL, ELL, .06 + .10 * f2, .05, .14 + .10 * f3, (.24 * air + .06 * f1) * loose - .06 * re); at(ELR, SHR, -.23 + .05 * f3, -.06 + .05 * f2, -.05 + .10 * f4, (hi * .7) * loose - .10 * re); at(HAR, ELR, -.10 + .08 * f1, .02, .02 + .14 * f2, (.26 * air) * loose - .06 * re);
    const kl = sd > 0 ? 1 : .35, kr = sd > 0 ? .35 : 1; at(KNL, HIL, .06, -.36 + .10 * kl * loose, (.26 * kl + .07 * f3) * loose + .14 * re); at(FTL, KNL, .02, -.33, -.24 * loose + .05 * f1 * loose - .06 * re, .16 * air * loose); at(KNR, HIR, -.07, -.36 + .10 * kr * loose, (.26 * kr + .07 * f4) * loose + .08 * re); at(FTR, KNR, -.03, -.32, -.27 * loose - .05 * f2 * loose - .04 * re, .18 * air * loose);
    const n = clamp(Math.ceil(dt / .009), 1, 5), h = dt / n, ax = clamp((b.vx - T2.v[0]) / Math.max(dt, .004), -40, 40), ay = clamp((b.vy - T2.v[1]) / Math.max(dt, .004) + 19, -40, 40), az = clamp((b.vz - T2.v[2]) / Math.max(dt, .004), -40, 40); T2.v[0] = b.vx; T2.v[1] = b.vy; T2.v[2] = b.vz; const P = T2.pts, met = api.world.gather(b.x, b.y + 1, b.z, 1.5);
    for (let k = 0; k < n; k++) {
      for (let i = 1; i < 15; i++) { const core = i < 5 || i === HIL || i === HIR, end = i === HAL || i === HAR || i === FTL || i === FTR, m = core ? 150 : end ? 34 + 60 * re : 52 + 60 * re, c = Math.exp(-h * (core ? 13 : 3.6 + 5 * re)), sh = core ? 0 : air * loose * (end ? 9 : 5), j = i * 3; for (let e = 0; e < 3; e++) { const v = p[j + e] - q[j + e]; q[j + e] = p[j + e]; p[j + e] += v * c + ((g[j + e] - p[j + e]) * m + sh * Math.sin(t * (13 + i * 1.7) + i * 2.1 + e * 1.9) - (core ? .2 : .6) * (e === 0 ? ax : e === 1 ? ay : az)) * h * h; } }
      p[0] = q[0] = 0; p[1] = q[1] = .98; p[2] = q[2] = 0;
      if (met && k === n - 1) for (let i = 1; i < 15; i++) { const j = i * 3; spot.x = p[j] + b.x; spot.y = p[j + 1] + b.y; spot.z = p[j + 2] + b.z; if (api.world.clearOf(spot, i === 2 ? .12 : .08, b.x, b.y + 1, b.z)) { p[j] = spot.x - b.x; p[j + 1] = spot.y - b.y; p[j + 2] = spot.z - b.z; } }
      for (let r = 0; r < 6; r++) for (let e = 0; e < BONES.length; e++) { const i = BONES[e][0] * 3, j = BONES[e][1] * 3, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], d = hyp(dx, dy, dz) || 1e-4, a = i ? .5 : 0, f = (d - T2.len[e]) / d; p[i] += dx * f * a; p[i + 1] += dy * f * a; p[i + 2] += dz * f * a; p[j] -= dx * f * (1 - a); p[j + 1] -= dy * f * (1 - a); p[j + 2] -= dz * f * (1 - a); }
    }
    for (let i = 0; i < 45; i += 3) { P[i] = p[i] + b.x; P[i + 1] = p[i + 1] + b.y; P[i + 2] = p[i + 2] + b.z; }
  }

  // the roll: chin down, knees to the chest, arms round the shins, and the whole ball turns over once along the ground
  const BALL = [[PEL, 0, -.17, -.21], [CHE, 0, .20, -.19], [HEA, 0, .37, .05], [SHL, .20, .22, -.14], [SHR, -.20, .22, -.14], [ELL, .27, .03, .06], [ELR, -.27, .03, .06], [HAL, .13, -.10, .25], [HAR, -.13, -.10, .25], [HIL, .11, -.21, -.19], [HIR, -.11, -.21, -.19], [KNL, .13, .02, .20], [KNR, -.13, -.01, .21], [FTL, .11, -.37, .06], [FTR, -.11, -.39, .07]];
  function tuck(b, u) { const a = 6.28319 * ss(.04, .93, u), c = Math.cos(a), s = Math.sin(a), Y = Math.sin(b.yaw), Z = Math.cos(b.yaw), h = b.y + .47; for (const [i, x, y, z] of BALL) { const up = y * c - z * s, f = y * s + z * c; b.pts[i * 3] = b.x + Z * x + Y * f; b.pts[i * 3 + 1] = h + up; b.pts[i * 3 + 2] = b.z - Y * x + Z * f; } }

  // ---------- what is he doing? ----------
  const HITS = [['Unarmed_Melee_Attack_Punch_A', .5, 0], ['Unarmed_Melee_Attack_Punch_A', .5, 1], ['Unarmed_Melee_Attack_Kick', .37, 0], ['Unarmed_Melee_Attack_Punch_B', .5, 0], ['Unarmed_Melee_Attack_Kick', .37, 1]];
  function choose(b, dt, root, env) {               // fills A1; returns [name of the movement, seconds to blend into it]
    const st = b.state, sp = ease.sp; b.spinK = 0; if (st !== 'move' || b.ground) tum.on = false;
    if (b.rag || st === 'dead' || st === 'limp') { fromPoints(A1, b, root); return ['limp', .08]; }
    const blow = (i, hitT, t, after = 1.15) => { const [n, at, flip] = HITS[i], lead = Math.min(at, hitT * 1.5 + .08); clip(A1, n, t < hitT ? at - lead + lead * Math.pow(t / hitT, 1.35) : at + (t - hitT) * after, false, !!flip); if (i === 4) b.spinK = -6.283 * ss(0, 1, Math.min(1, t / hitT)); };
    if (st === 'strike') { blow(b.kind, b.hitT, b.t); return ['hit' + b.kind + (b.hits || 0), .06]; }
    if (st === 'counter' && b.foe) { blow(b.kind % 5, .22, b.t); return ['ctr' + b.kind, .07]; }
    if (st === 'counter') { clip(A1, 'Block', Math.min(.3, b.t * 1.6), false); return ['block', .06]; }
    if (st === 'cloak') { if (!b.whirl) { blow(4, .16, b.t - .62); return ['fin1', .07]; } clip(A1, 'Unarmed_Idle', clk, true); const u = ss(0, .22, b.t); turn(A1, J.LeftArm, axis(0, 0, 1, 1.15 * u)); turn(A1, J.RightArm, axis(0, 0, 1, -1.25 * u)); turn(A1, J.Spine, axis(1, 0, 0, .16 * u)); return ['cloak', .09]; }
    if (st === 'finish') { if (b.t < .3) { blow(3, .26, b.t); return ['fin0', .06]; } blow(4, .32, b.t - .3); return ['fin1', .07]; }
    if (st === 'dodge') { if (b.roll) { tuck(b, b.t / b.endT); fromPoints(A1, b, root); return ['roll', .06]; } const f = b.dx * Math.sin(b.yaw) + b.dz * Math.cos(b.yaw); clip(A1, f > .3 ? 'Dodge_Forward' : 'Dodge_Backward', b.t / b.endT * .4, false); return ['dodge', .05]; }
    if (st === 'hurt') { clip(A1, 'Hit_A', b.t * 1.2 + .08, false); return ['hurt', .05]; }
    if (st === 'throw') { clip(A1, 'Throw', .5 + b.t * 1.9, false); return ['throw', .07]; }
    if (st === 'divekick') {                       // the flying kick: right leg out like a spear, left knee tucked, chest back
      const u = Math.min(1, b.t / b.endT), k = ss(.15, .6, u); clip(A1, 'Jump_Idle', .2, true); clip(A2, 'Unarmed_Melee_Attack_Kick', .37, false); mix(A1, A2, k); turn(A1, J.LeftUpLeg, axis(1, 0, 0, -1.25 * k)); turn(A1, J.LeftLeg, axis(1, 0, 0, 1.75 * k)); turn(A1, J.RightUpLeg, axis(1, 0, 0, -.55 * k)); turn(A1, J.RightLeg, axis(1, 0, 0, .1 * k)); turn(A1, J.LeftArm, axis(0, 0, 1, .5 * k)); turn(A1, J.RightArm, axis(0, 0, 1, -.6 * k)); turn(A1, J.Head, axis(1, 0, 0, .35 * k)); b.kickLean = -.62 * k; return ['fly kick', .1];
    }
    if (st === 'vault') { const u = clamp(b.t / b.endT, 0, 1); fromPoints(A1, b, root); if (u > .5) mix(A1, clip(A2, 'Jump_Land', .1 + (u - .5) * .3, false), ss(.5, .9, u)); return ['vault', .1]; }
    if (st === 'leap' && b.ph === 0) { clip(A1, 'Jump_Start', b.t * .8, false); return ['spring', .14]; }
    if ((st === 'glide' || st === 'leap') && b.landing) { clip(A1, 'Jump_Idle', clk, true); turn(A1, J.LeftArm, axis(0, 0, 1, .35)); turn(A1, J.RightArm, axis(0, 0, 1, -.35)); return ['flare', .2]; }
    if (st === 'glide' || st === 'leap') {                          // long steady wings, with strong strokes when he opens up, climbs or gets slow
      const want = st === 'glide' && (b.sp < 15 && b.vy > -7 || b.stroke) ? 1 : 0; ease.flap += (want - ease.flap) * Math.min(1, dt * 3.5); clip(A1, 'Glide', clk, true); clip(A2, 'Fly_Flap', clk * 1.05, true); mix(A1, A2, ease.flap); const t = b.tuckK || 0; if (t > .01) { turn(A1, J.LeftArm, axis(0, 0, 1, -1.05 * t)); turn(A1, J.RightArm, axis(0, 0, 1, 1.05 * t)); } return ['fly', .32];
    }
    if (st === 'move' && !b.ground && b.vy < -6.5 || tum.on && st === 'move' && !b.ground) { tumble(b, dt); fromPoints(A1, tum, root); return ['tumble', .3]; } tum.on = false;
    if (st === 'move' && !b.ground) { if (b.vy > 1 && b.airT < .5) { clip(A1, 'Jump_Start', .28 + b.airT * .8, false); clip(A2, 'Jump_Idle', clk, true); mix(A1, A2, ss(.15, .45, b.airT)); return ['jump', .1]; } clip(A1, 'Jump_Idle', clk * 1.2, true); const f = .45 * ss(1, -5, b.vy); turn(A1, J.LeftArm, axis(0, 0, 1, -f)); turn(A1, J.RightArm, axis(0, 0, 1, f * .7)); return ['fall', .22]; }
    if (st === 'move' && !b.crouch && !(b.heavy > 0)) {
      const cyc = D.clips; if (sp < .35) { clip(A1, b.fight ? 'Unarmed_Idle' : 'Idle', clk, true); if (landT < .5) { clip(A2, 'Jump_Land', .1 + landT * 1.15, false); mix(A1, A2, (1 - ss(.3, .5, landT)) * landK); } return [b.fight ? 'guard' : 'stand', .2]; }
      // three gaits on one stride, so feet never skip when he speeds up: the step gets longer and quicker together
      const v = sp / K, wr = ss(1.9, 3.7, v), rr = ss(4.8, 7.6, v), rate = lerp(lerp(v / 1.55 / cyc.Walking_A[2], v / 3.95 / cyc.Running_B[2], wr), v / 7.1 / cyc.Running_A[2], rr); ph = (ph + Math.min(2.1, rate) * dt) % 1; b.phase = (ph + .17) * 6.2832;
      clip(A1, 'Walking_A', ph * cyc.Walking_A[2], true); if (wr > 0) mix(A1, clip(A2, 'Running_B', (ph + .53) % 1 * cyc.Running_B[2], true), wr); if (rr > 0) mix(A1, clip(A2, 'Running_A', (ph + .53) % 1 * cyc.Running_A[2], true), rr); gait(wr, rr); if (landT < .3) mix(A1, clip(A2, 'Jump_Land', .12 + landT, false), (1 - ss(.08, .3, landT)) * .6 * landK); return ['walk', .16];
    }
    if (st === 'zip') { fromPoints(A1, b, root); return [b.onWall ? 'wall' : 'rope', .12]; }
    fromPoints(A1, b, root); return ['pts ' + (b.crouch ? 'low' : st), .15];
  }

  // what the recorded steps lack: hips and shoulders turning against each other, weight over the standing leg,
  // a lean that grows with speed, a level gaze, and arms that swing from the shoulder instead of flapping
  function gait(wr, rr) {
    const L = A1.q[J.LeftUpLeg * 4], Rr = A1.q[J.RightUpLeg * 4], s = clamp((L - Rr) * (1.9 - .7 * wr), -1, 1), k = lerp(1, 1.35, wr), lean = lerp(.035, .10, wr) + .10 * rr, c2 = s * s;
    turn(A1, J.Hips, axis(0, 1, 0, s * .11 * k)); turn(A1, J.Hips, axis(0, 0, 1, s * .035)); turn(A1, J.LeftUpLeg, axis(0, 1, 0, -s * .09 * k)); turn(A1, J.RightUpLeg, axis(0, 1, 0, -s * .09 * k));
    turn(A1, J.Spine, axis(0, 1, 0, -s * .15 * k)); turn(A1, J.Spine1, axis(0, 1, 0, -s * .12 * k)); turn(A1, J.Spine, axis(1, 0, 0, lean)); turn(A1, J.Spine1, axis(0, 0, 1, -s * .03)); turn(A1, J.Neck, axis(0, 1, 0, s * .15 * k)); turn(A1, J.Head, axis(1, 0, 0, -lean * .7 + (c2 - .5) * .03));
    if (wr < 1) { clip(A2, 'Idle', clk, true); const w = .30 * (1 - wr); for (const n of ['LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm']) { const o = J[n] * 4, d = A1.q[o] * A2.q[o] + A1.q[o + 1] * A2.q[o + 1] + A1.q[o + 2] * A2.q[o + 2] + A1.q[o + 3] * A2.q[o + 3] < 0 ? -1 : 1; let l = 0; for (let e = 0; e < 4; e++) { A1.q[o + e] = A1.q[o + e] * (1 - w) + A2.q[o + e] * w * d; l += A1.q[o + e] ** 2; } l = 1 / Math.sqrt(l); for (let e = 0; e < 4; e++) A1.q[o + e] *= l; } }
    A1.h[1] -= .018 * k * c2;
  }

  // ---------- one frame ----------
  const Rq = new Float32Array(4), Yq = new Float32Array(4), v3 = [0, 0, 0], o3 = [0, 0, 0];
  function step(b, dt, clock, floorAt, air) {
    clk += dt; landT += dt; const gone = Math.abs(b.x - (ease.x || 0)) + Math.abs(b.z - (ease.z || 0)) > 6, vx = b.vx, vz = b.vz; ease.x = b.x; ease.z = b.z; const s = Math.sin(b.yaw), c = Math.cos(b.yaw), sp = hyp(vx, vz), k6 = Math.min(1, dt * 6), k9 = Math.min(1, dt * 9);
    ease.sp += (sp - ease.sp) * Math.min(1, dt * 14); { const a = (vx - ease.vx) / Math.max(dt, .004), d = (vz - ease.vz) / Math.max(dt, .004); ease.vx = vx; ease.vz = vz; if (hyp(a, d) < 90) { ease.ax += (a - ease.ax) * k6; ease.az += (d - ease.az) * k6; } }
    const fly = b.state === 'glide' || b.state === 'leap' && b.ph > 0, ground = b.state === 'move' && b.ground, fwd = ease.ax * s + ease.az * c, lat = ease.ax * c - ease.az * s, v = hyp(b.vx, b.vy, b.vz);
    ease.pitch += ((fly ? b.landing ? -.12 : -Math.asin(clamp(b.vy / Math.max(6, v), -1, 1)) * .92 - .42 * (1 - (b.tuckK || 0)) * (b.state === 'glide' ? 1 : 0) : b.state === 'divekick' ? b.kickLean || 0 : ground ? clamp(fwd * .012, -.13, .16) + clamp(ease.sp * .008, 0, .07) : 0) - ease.pitch) * (fly ? k9 : Math.min(1, dt * 7)); ease.bank += ((fly ? (b.lean || 0) * 1.05 : ground ? clamp(-lat * .014, -.2, .2) : 0) - ease.bank) * k6;
    Yq.set([0, Math.sin(b.yaw / 2), 0, Math.cos(b.yaw / 2)]); const [name, t] = choose(b, dt, Yq, null); if (name !== key) { copy(fromP, nowP); key = name; fade = 0; fadeT = t; } fade = Math.min(1, fade + dt / fadeT); copy(nowP, A1); if (fade < 1 && !gone) mix(nowP, fromP, 1 - fade * fade * (3 - 2 * fade));
    // root: heading, then pitch and bank about the middle of the body
    const y2 = b.yaw + (b.spinK || 0); Yq.set([0, Math.sin(y2 / 2), 0, Math.cos(y2 / 2)]); const pq = axis(1, 0, 0, ease.pitch), rq = axis(0, 0, 1, ease.bank); mul(q1, 0, Yq, 0, pq, 0); mul(Rq, 0, q1, 0, rq, 0); const mid = fly || b.state === 'divekick' ? 1 : .1;
    for (let j = 0; j < NJ; j++) { const p = par[j]; if (p < 0) { mul(G, 0, Rq, 0, nowP.q, 0); v3[0] = nowP.h[0] * K; v3[1] = nowP.h[1] * K - mid; v3[2] = nowP.h[2] * K; rot(Rq, 0, v3, o3); T[0][0] = b.x + o3[0]; T[0][1] = b.y + mid + o3[1]; T[0][2] = b.z + o3[2]; } else { mul(G, j * 4, G, p * 4, nowP.q, j * 4); const r = rest[j]; v3[0] = r[0] * K; v3[1] = r[1] * K; v3[2] = r[2] * K; rot(G, p * 4, v3, o3); T[j][0] = T[p][0] + o3[0]; T[j][1] = T[p][1] + o3[1]; T[j][2] = T[p][2] + o3[2]; } }
    // feet on the ground, never in it
    { let low = 9; for (const [n, r] of [['LeftFoot', .0805], ['RightFoot', .0805], ['LeftToeBase', .0315], ['RightToeBase', .0315]]) low = Math.min(low, T[J[n]][1] - b.y - r * K); const plant = b.ground && !b.rag && !['zip', 'dodge', 'divekick', 'glide', 'dropkill'].includes(b.state), want = plant ? ease.sp > 3 ? Math.min(0, low) : low : b.rag ? 0 : ease.foot * 0; ease.foot += (clamp(want, -.35, .35) - ease.foot) * Math.min(1, dt * 22); for (let j = 0; j < NJ; j++) T[j][1] -= ease.foot; }
    if (b.rag) { const f = floorAt(T[0][0], T[0][2], T[0][1] + .3); for (const j of [0, J.Spine2, J.Head]) if (T[j][1] < f + .12) { const u = f + .12 - T[j][1]; for (let e = 0; e < NJ; e++) T[e][1] += u; } }
    const M = sk.boneMatrices; for (let j = 0; j < NJ; j++) { const k = j * 4, x = G[k], y = G[k + 1], z = G[k + 2], w = G[k + 3], o = j * 16; M[o] = (1 - 2 * (y * y + z * z)) * K; M[o + 1] = 2 * (x * y + w * z) * K; M[o + 2] = 2 * (x * z - w * y) * K; M[o + 3] = 0; M[o + 4] = 2 * (x * y - w * z) * K; M[o + 5] = (1 - 2 * (x * x + z * z)) * K; M[o + 6] = 2 * (y * z + w * x) * K; M[o + 7] = 0; M[o + 8] = 2 * (x * z + w * y) * K; M[o + 9] = 2 * (y * z - w * x) * K; M[o + 10] = (1 - 2 * (x * x + y * y)) * K; M[o + 11] = 0; const B0 = bind[j]; for (let e = 0; e < 3; e++) M[o + 12 + e] = T[j][e] - M[o + e] * B0[0] - M[o + 4 + e] * B0[1] - M[o + 8 + e] * B0[2]; M[o + 15] = 1; } sk.boneTexture.needsUpdate = true;
    // hand the true joints back, so the rope, the shadow and a fall start from the body that is seen
    if (!b.rag) { const p = b.pts, put = (i, j) => { p[i * 3] = T[j][0]; p[i * 3 + 1] = T[j][1]; p[i * 3 + 2] = T[j][2]; }; put(PEL, 0); put(CHE, J.Spine2); p[CHE * 3 + 1] += .12 * (1 - Math.abs(ease.pitch) * .6); put(HEA, J.Head); put(SHL, J.LeftArm); put(SHR, J.RightArm); put(ELL, J.LeftForeArm); put(ELR, J.RightForeArm); put(HAL, J.LeftHand); put(HAR, J.RightHand); put(HIL, J.LeftUpLeg); put(HIR, J.RightUpLeg); put(KNL, J.LeftLeg); put(KNR, J.RightLeg); put(FTL, J.LeftFoot); put(FTR, J.RightFoot); }
    feathers(b, dt, clock, floorAt, air, fly, gone); api.flash.value = Math.max(0, b.flash || 0) * .08; mesh.visible = helm.visible = caster.visible = wing.visible = !hidden;
  }

  // ---------- wings ----------
  const R9 = new Float32Array(9), info = { m: R9, at: null, J: null, joints: null, open: 0, load: 1, bank: 0 };
  // how far the arms hold the cape open. Before he touches down they let go, and the cape falls shut by itself
  function feathers(b, dt, clock, floorAt, air, fly, gone) {
    const k0 = J.Spine2 * 4, st = b.state, tuck = b.tuckK || 0, down = Math.max(0, -b.vy); for (const [i, a] of [[0, [K, 0, 0]], [3, [0, K, 0]], [6, [0, 0, K]]]) { rot(G, k0, a, o3); R9[i] = o3[0]; R9[i + 1] = o3[1]; R9[i + 2] = o3[2]; }
    const high = b.y - floorAt(b.x, b.z, b.y), soon = down > 1 ? high / down : 9; b.soon = soon; { const down1 = fly && b.vy < -1.5 && (soon < .38 || high < 1.5) && !(b.beat > .3); b.nearT = down1 ? (b.nearT || 0) + dt : 0; b.landing = b.nearT > .05; }
    if (st === 'leap') b.landing = false; info.open = st === 'leap' ? b.wings || 0 : st === 'cloak' ? b.whirl ? .62 : 0 : fly ? b.landing ? 0 : 1 - tuck * .6 : st === 'move' && !b.ground && down > 6 && soon > .55 ? clamp((down - 8) / 40, 0, .16) : 0; puff *= Math.exp(-dt * 5); if (puff > .3 && !b.ground) info.open = Math.max(info.open, Math.min(st === 'glide' ? 1 : .6, puff * .4)); info.at = T[J.Spine2]; info.J = J; info.joints = T; info.bones = sk.boneMatrices; info.load = fly ? (b.load || 1) * clamp((b.sp || 15) / 24, .5, 1.3) : 1; info.bank = fly ? clamp(b.lean || 0, -1, 1) : 0; plume.step(b, info, dt, clock, floorAt, api.world, air); api.open = plume.open;
  }
  return api;
}
