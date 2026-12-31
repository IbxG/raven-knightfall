// Models: skinned bodies on a 15-bone skeleton. Undersuit limbs bend smoothly at the joints; armour
// plates are separate raised shells fixed to one bone. The same animation and ragdoll points drive the bones.
'use strict';

// bone origins when standing straight with arms at the sides
const BIND = [[0, .93, 0], [0, 1.38, 0], [0, 1.68, .03], [.21, 1.43, 0], [-.21, 1.43, 0], [.21, 1.13, 0], [-.21, 1.13, 0], [.21, .83, 0], [-.21, .83, 0], [.11, .88, 0], [-.11, .88, 0], [.11, .44, 0], [-.11, .44, 0], [.11, 0, 0], [-.11, 0, 0]];
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, spow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);

class Sculpt {
  constructor() { this.p = []; this.u = []; this.c = []; this.m = []; this.si = []; this.sw = []; this.i = []; this.n = []; this.k = []; this.man = null; }
  grid(nu, nv, at, paint, bone, wrap) {           // any surface given as at(u, v); normals are smoothed across it
    const k = this.p.length / 3, W = nu + 1, P = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const q = at(i / nu, j / nv); P.push(q); const t = typeof paint === 'function' ? paint(q, i / nu, j / nv) : paint; this.p.push(q[0], q[1], q[2]); this.u.push(i / nu * (t.ru || 1), q[1] * 5 + j / nv * .2); this.c.push(...t.c); this.m.push(t.m, t.r, t.e || 0); const w = typeof bone === 'function' ? bone(q) : [bone, bone, 0]; this.si.push(w[0], w[1], 0, 0); this.sw.push(1 - w[2], w[2], 0, 0); }
    const N = new Float32Array(P.length * 3); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * W + i, b = a + 1, c = a + W + 1, d = a + W; for (const t of [[a, b, c], [a, c, d]]) { const [A, B, C] = t.map(x => P[x]), e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], f = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], x = e[1] * f[2] - e[2] * f[1], y = e[2] * f[0] - e[0] * f[2], z = e[0] * f[1] - e[1] * f[0]; if (x * x + y * y + z * z < 1e-18) continue; this.i.push(k + t[0], k + t[1], k + t[2]); for (const q of t) { N[q * 3] += x; N[q * 3 + 1] += y; N[q * 3 + 2] += z; } } }
    if (wrap) for (let j = 0; j <= nv; j++) { const a = j * W * 3, b = (j * W + nu) * 3; for (let q = 0; q < 3; q++) N[a + q] = N[b + q] = N[a + q] + N[b + q]; }
    for (let q = 0; q < N.length; q += 3) { const l = hyp(N[q], N[q + 1], N[q + 2]) || 1; this.n.push(N[q] / l, N[q + 1] / l, N[q + 2] / l); }
  }
  // rings: [y, rx, rz, x offset, z offset]
  loft(rings, paint, bone, seg = 20, e = 1, bump, den = 3) { const n = rings.length - 1, S = (v, k) => { const t = v * n, i = Math.min(n - 1, t | 0), f = t - i, a = rings[Math.max(0, i - 1)][k] || 0, b = rings[i][k] || 0, c = rings[i + 1][k] || 0, d = rings[Math.min(n, i + 2)][k] || 0; return k === 0 ? b + (c - b) * f : .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f); }; this.grid(seg, n * den, (u, v) => { const a = (u - .5) * 6.28319, y = S(v, 0), g = bump ? 1 + bump(a, y) : 1; return [spow(Math.sin(a), e) * Math.max(.0005, S(v, 1)) * g + S(v, 3), y, spow(Math.cos(a), e) * Math.max(.0005, S(v, 2)) * g + S(v, 4)]; }, paint, bone, true); }
  // armour: a curved patch around a limb or the torso, raised with bevelled edges
  plate(o) {
    const { x = 0, z = 0, y0, y1, r0, r1 = r0, a = 0, w0 = .5, w1 = w0, t0 = 0, t1 = 0, th = .014, keel = 0, belly = 0, dome = false, paint, bone, nu = 14, nv = 9, e = 1 } = o, S = (u, v, h) => { const m = 1 - Math.abs(2 * u - 1), ang = a + (u * 2 - 1) * (w0 + (w1 - w0) * v), q = dome ? Math.sqrt(Math.max(0, 1 - v * v)) : 1 - v, g = h + belly * Math.sin(v * 3.1416); return [x + spow(Math.sin(ang), e) * (r1[0] + (r0[0] - r1[0]) * q + g), y0 + (y1 - y0) * v - t0 * m * (1 - v) + t1 * m * v + (dome ? h * v : 0), z + spow(Math.cos(ang), e) * (r1[1] + (r0[1] - r1[1]) * q + g)]; };
    this.grid(nu, nv, (u, v) => { u = u < .5 ? .5 - .5 * Math.pow(1 - 2 * u, .62) : .5 + .5 * Math.pow(2 * u - 1, .62); const d = Math.min(u, 1 - u, dome ? 1 : 1 - v, v); return S(u, v, th * ss(-.02, .07, d) - .004 * (1 - ss(0, .05, d)) + keel * Math.pow(1 - Math.abs(2 * u - 1), 1.6)); }, paint, bone);
  }
  tube(path, rad, paint, bone, seg = 10, flat = 1) { // path points with radii; round ends
    const n = path.length, pts = [], R = []; for (let i = 0; i < n; i++) { const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = hyp(...d) || 1; d.forEach((_, k) => { d[k] /= l; }); if (i === 0) for (const t of [1, .7]) { pts.push([path[0].map((v, k) => v - d[k] * rad[0] * t * .8), d]); R.push(rad[0] * Math.sqrt(1 - t * t)); } pts.push([path[i], d]); R.push(rad[i]); if (i === n - 1) for (const t of [.7, 1]) { pts.push([path[i].map((v, k) => v + d[k] * rad[i] * t * .8), d]); R.push(rad[i] * Math.sqrt(1 - t * t)); } }
    this.grid(seg, pts.length - 1, (u, v) => { const i = Math.round(v * (pts.length - 1)), [c, d] = pts[i], s = Math.abs(d[0]) < .8 ? [1, 0, 0] : [0, 0, 1], q = d[0] * s[0] + d[2] * s[2], X = [s[0] - d[0] * q, -d[1] * q, s[2] - d[2] * q], l = hyp(...X); X.forEach((_, k) => { X[k] /= l; }); const Y = [d[1] * X[2] - d[2] * X[1], d[2] * X[0] - d[0] * X[2], d[0] * X[1] - d[1] * X[0]], a = u * 6.28319, r = R[i] + .0004; return [0, 1, 2].map(k => c[k] + (X[k] * Math.cos(a) + Y[k] * Math.sin(a) * flat) * r); }, paint, bone, true);
  }
  build() { while (this.k.length < this.p.length / 3) this.k.push(0); const g = new THREE.BufferGeometry(), a = (n, d, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(d, k)); a('position', this.p, 3); a('normal', this.n, 3); a('uv', this.u, 2); a('color', this.c, 3); a('surf', this.m, 3); a('kind', this.k, 1); g.userData.man = this.man; g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); a('skinWeight', this.sw, 4); g.setIndex(this.i); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); return g; }
}

const wTorso = q => q[1] > 1.52 ? [1, 2, ss(1.52, 1.6, q[1])] : [0, 1, ss(1, 1.24, q[1])];
const wArm = s => { const u = s > 0 ? 3 : 4, f = s > 0 ? 5 : 6; return q => q[1] > 1.3 ? [u, 1, ss(1.42, 1.5, q[1]) * .6] : q[1] > .92 ? [u, f, 1 - ss(1.08, 1.18, q[1])] : [f, s > 0 ? 7 : 8, 1 - ss(.83, .89, q[1])]; };
const wLeg = s => { const t = s > 0 ? 9 : 10, n = s > 0 ? 11 : 12; return q => q[1] > .7 ? [t, 0, ss(.82, .95, q[1])] : q[1] > .2 ? [t, n, 1 - ss(.37, .51, q[1])] : [n, s > 0 ? 13 : 14, 1 - ss(.02, .1, q[1])]; };

function limbs(S, suit, k, glove, boot, trouser = suit) {
  const muscle = (a, y) => .05 * Math.sin(a * 2) * ss(1.1, 1.3, y);
  for (const s of [1, -1]) {
    S.loft([[1.5, .02, .02], [1.475, .062, .062], [1.43, .08, .08], [1.36, .076, .078, 0, .002], [1.26, .064, .068], [1.17, .053, .056], [1.12, .05, .052], [1.05, .056, .058], [.97, .048, .05], [.89, .036, .038], [.85, .034, .036]].reverse().map(r => [r[0], r[1] * k, r[2] * k, .21 * s, r[4] || 0]), suit, wArm(s), 18, 1, muscle);
    S.loft([[.94, .06, .07], [.9, .112, .122], [.82, .108, .118], [.7, .096, .104, 0, .004], [.56, .076, .084, 0, .004], [.47, .068, .074], [.42, .066, .072], [.34, .068, .078, 0, -.01], [.25, .06, .068, 0, -.01], [.14, .044, .05], [.03, .044, .052]].reverse().map(r => [r[0], r[1] * k, r[2] * k, .11 * s, r[4] || 0]), trouser, wLeg(s), 20);
    const H = s > 0 ? 7 : 8, x = .21 * s;           // closed hand: palm, four curled fingers, thumb
    S.loft([[.735, .012, .02], [.75, .026, .042], [.79, .031, .047], [.83, .029, .04], [.87, .032, .035]].map(r => [r[0], r[1], r[2], x, .004]), glove, H, 14, .85);
    for (let i = 0; i < 4; i++) { const z = -.032 + i * .023; S.tube([[x + .004 * s, .757, z], [x, .728, z + .002], [x - .022 * s, .714, z + .003], [x - .042 * s, .728, z + .003], [x - .042 * s, .752, z + .002]], [.0125, .0125, .0122, .0115, .0095], glove, H, 8); }
    S.tube([[x - .012 * s, .8, .042], [x - .032 * s, .775, .054], [x - .044 * s, .748, .042]], [.0135, .013, .011], glove, H, 8);
    const F = s > 0 ? 13 : 14, fx = .11 * s; S.tube([[fx, -.012, -.062], [fx, -.012, -.01], [fx * 1.02, -.024, .06], [fx * 1.05, -.036, .125], [fx * 1.07, -.042, .165]], [.05, .054, .048, .044, .032], boot, F, 16, .84); S.loft([[-.07, .044, .125], [-.05, .05, .13]].map(r => [r[0], r[1], r[2], fx * 1.03, .05]), { c: [.012, .012, .013], m: 0, r: .85 }, F, 20, .8);
    S.loft([[.02, .05, .058], [.09, .054, .062], [.17, .06, .07], [.185, .05, .06]].map(r => [r[0], r[1] * k, r[2] * k, fx, -.004]), boot, wLeg(s), 18);
  }
}

function heroGeometry() {
  const S = new Sculpt(), suit = { c: [.016, .018, .018], m: .05, r: .7, ru: 5 }, worn = (c, r, k) => q => { const n = Math.sin(q[0] * 61 + q[1] * 37) * Math.sin(q[1] * 83 - q[2] * 47) * .5 + .5, v = .72 + .5 * n; return { c: [c[0] * v, c[1] * (v + k * n), c[2] * (v + k * .6 * n)], m: .85, r: r + (1 - n) * .16 }; }, iron = worn([.072, .088, .08], .36, .22), dark = worn([.03, .037, .036], .46, .12), brass = worn([.34, .19, .075], .34, -.05), hide = { c: [.04, .024, .015], m: 0, r: .5, ru: 3 }, oil = { c: [.019, .022, .022], m: 0, r: .58, ru: 4 }, ember = { c: [1, .42, .1], m: 0, r: .4, e: 4 };      // bronze gone green with weather, oiled leather, one warm light
  S.loft([[.79, .05, .06], [.83, .13, .105], [.9, .168, .125], [.97, .165, .12], [1.06, .152, .108], [1.15, .158, .113], [1.26, .186, .132, 0, .004], [1.36, .208, .138, 0, .002], [1.43, .2, .118, 0, -.004], [1.48, .14, .092, 0, -.008], [1.53, .073, .072, 0, -.004], [1.6, .062, .066, 0, .004]], suit, wTorso, 30, .92); limbs(S, suit, 1, hide, dark);
  const tb = 1;
  for (const s of [1, -1]) {
    const L = s > 0, UA = L ? 3 : 4, FA = L ? 5 : 6, HD = L ? 7 : 8, TH = L ? 9 : 10, SN = L ? 11 : 12, FT = L ? 13 : 14, ax = .21 * s, lx = .11 * s, h = Math.PI / 2 * s;
    // torso
    S.plate({ y0: 1.255, y1: 1.45, r0: [.194, .14], r1: [.186, .112], a: .56 * s, w0: .46, w1: .5, t0: .022, th: .024, belly: .012, paint: iron, bone: tb, nu: 18, nv: 12, e: .92 });
    S.plate({ y0: 1.41, y1: 1.475, r0: [.2, .125], r1: [.15, .1], a: .6 * s, w0: .5, w1: .5, th: .02, paint: dark, bone: tb });
    [[1.165, 1.245, .158, .118], [1.08, 1.158, .152, .112], [1, 1.074, .158, .114]].forEach(([a, b, rx, rz]) => S.plate({ y0: a, y1: b, r0: [rx, rz], a: .27 * s, w0: .22, w1: .245, t0: .008, th: .017, paint: dark, bone: wTorso, e: .92 }));
    for (let i = 0; i < 3; i++) S.plate({ y0: 1.01 + i * .078, y1: 1.095 + i * .078, r0: [.16 + i * .008, .115 + i * .004], a: (.98 + i * .03) * s, w0: .36, t0: .012, th: .013 + i * .002, paint: i % 2 ? dark : iron, bone: wTorso });
    S.plate({ y0: 1.21, y1: 1.44, r0: [.18, .126], r1: [.19, .108], a: (Math.PI - .55) * s, w0: .36, w1: .48, t0: .03, th: .022, belly: .01, paint: iron, bone: tb, nu: 16, nv: 11 }); S.plate({ y0: 1.02, y1: 1.2, r0: [.158, .114], r1: [.176, .122], a: (Math.PI - .6) * s, w0: .36, w1: .4, t0: .02, th: .015, paint: dark, bone: wTorso });
    // layered shoulder
    S.plate({ x: ax * 1.02, y0: 1.405, y1: 1.525, r0: [.108, .112], r1: [.004, .004], a: h, w0: 2.2, w1: 2.6, dome: true, th: .013, paint: iron, bone: q => [UA, tb, .3], nu: 24, nv: 12 }); S.plate({ x: ax * 1.02, y0: 1.392, y1: 1.418, r0: [.113, .117], a: h, w0: 2.15, th: .013, paint: brass, bone: () => [UA, tb, .3], nu: 24, nv: 5 });
    S.plate({ x: ax * 1.01, y0: 1.325, y1: 1.4, r0: [.101, .104], r1: [.1, .104], a: h, w0: 1.55, w1: 1.85, t0: .012, th: .013, paint: dark, bone: UA, nu: 20 }); S.plate({ x: ax * 1.01, y0: 1.255, y1: 1.335, r0: [.086, .09], r1: [.092, .096], a: h, w0: 1.2, w1: 1.5, t0: .02, th: .012, paint: iron, bone: UA, nu: 20 });
    // arm
    S.plate({ x: ax, y0: 1.17, y1: 1.29, r0: [.056, .059], r1: [.066, .07], a: .15 * s, w0: .75, th: .012, paint: dark, bone: UA }); S.plate({ x: ax, y0: 1.075, y1: 1.19, r0: [.053, .056], a: Math.PI, w0: .95, belly: .016, t0: .014, t1: .014, th: .014, keel: .01, paint: iron, bone: q => [UA, FA, .5] });
    S.plate({ x: ax, y0: .885, y1: 1.075, r0: [.038, .041], r1: [.058, .061], a: h, w0: 1.35, w1: 1.25, t1: .025, th: .015, keel: .009, paint: iron, bone: FA, nu: 18, nv: 12 }); S.plate({ x: ax, y0: .9, y1: 1.05, r0: [.039, .042], r1: [.057, .059], a: -h, w0: 1.1, th: .01, paint: dark, bone: FA });
    for (const [y, r] of [[.885, .044], [1.03, .062]]) S.loft([[y, r, r], [y + .004, r + .013, r + .013], [y + .018, r + .013, r + .013], [y + .022, r, r]].map(q => [...q, ax, 0]), brass, FA, 20);
    S.plate({ x: ax, y0: .765, y1: .86, r0: [.031, .046], r1: [.036, .042], a: h, w0: .95, th: .011, paint: iron, bone: HD }); for (let i = 0; i < 4; i++) S.plate({ x: ax + .006 * s, z: -.032 + i * .023, y0: .722, y1: .756, r0: [.013, .012], a: h, w0: 1.1, th: .006, paint: dark, bone: HD, nu: 8, nv: 5 });
    // leg
    S.plate({ x: lx, y0: .555, y1: .8, r0: [.078, .088], r1: [.106, .114], a: .3 * s, w0: .82, w1: .8, t0: .02, t1: .02, th: .017, keel: .006, paint: iron, bone: TH, nu: 18, nv: 12 }); S.plate({ x: lx, y0: .58, y1: .82, r0: [.08, .088], r1: [.11, .116], a: 1.75 * s, w0: .55, w1: .62, t0: .02, th: .014, paint: dark, bone: TH });
    S.plate({ x: lx, y0: .5, y1: .56, r0: [.075, .08], a: 0, w0: 1, t0: .01, th: .013, paint: dark, bone: TH }); S.plate({ x: lx, y0: .385, y1: .515, r0: [.07, .076], a: 0, w0: .95, belly: .022, t0: .022, t1: .02, th: .018, keel: .014, paint: iron, bone: () => [TH, SN, .5], nu: 18, nv: 12 }); S.plate({ x: lx, y0: .335, y1: .39, r0: [.07, .076], a: 0, w0: .95, t0: .012, th: .012, paint: dark, bone: SN });
    S.plate({ x: lx, y0: .07, y1: .35, r0: [.047, .055], r1: [.069, .074], a: .08 * s, w0: 1.35, w1: 1.15, t1: .015, th: .016, keel: .014, paint: iron, bone: SN, nu: 20, nv: 14 }); S.plate({ x: lx, z: -.01, y0: .11, y1: .34, r0: [.048, .056], r1: [.068, .076], a: Math.PI, w0: .9, belly: .008, th: .012, paint: dark, bone: SN });
    for (const y of [.09, .3]) S.loft([[y, .05, .06], [y + .003, .074 - (.3 - y) * .06, .084 - (.3 - y) * .06], [y + .016, .075 - (.3 - y) * .06, .085 - (.3 - y) * .06], [y + .019, .05, .06]].map(q => [...q, lx, -.002]), brass, SN, 20);
    for (let i = 0; i < 3; i++) S.tube([[lx * (1.02 + i * .015), -.014 - i * .008, .03 + i * .042], [lx * (1.03 + i * .015), -.018 - i * .009, .062 + i * .042]], [.053 - i * .0035, .051 - i * .0045], i % 2 ? dark : iron, FT, 16, .84);
    // hip plate, pouch, cape clasp, helm hinge
    S.plate({ x: lx, y0: .765, y1: .925, r0: [.125, .132], r1: [.118, .128], a: .75 * s, w0: .55, w1: .62, t0: .03, th: .014, paint: dark, bone: () => [TH, 0, .5] }); for (const a of [1.15, 1.75, 2.35]) S.plate({ y0: .885, y1: .965, r0: [.176, .134], a: a * s, w0: .19, th: .04, paint: hide, bone: 0, nu: 10, nv: 8 });
    S.tube([[.135 * s, 1.462, .052], [.137 * s, 1.466, .078]], [.026, .024], brass, tb, 16); S.tube([[.092 * s, 1.68, .015], [.112 * s, 1.68, .015]], [.03, .026], brass, 2, 16); S.tube([[.112 * s, 1.68, .015], [.118 * s, 1.68, .015]], [.012, .01], dark, 2, 10);
  }
  for (let i = 0; i < 6; i++) S.plate({ y0: 1.02 + i * .07, y1: 1.095 + i * .07, r0: [.16 + i * .007, .112 + i * .003], a: Math.PI, w0: .14, t0: .012, th: .024, keel: .008, paint: i % 2 ? iron : dark, bone: wTorso, nu: 10, nv: 6 });
  S.plate({ y0: 1.285, y1: 1.405, r0: [.19, .142], r1: [.19, .128], a: 0, w0: .085, w1: .11, t0: .022, t1: .02, th: .034, paint: brass, bone: tb, nu: 12, nv: 10 }); S.plate({ y0: 1.305, y1: 1.388, r0: [.2, .158], r1: [.2, .146], a: 0, w0: .05, w1: .065, t0: .014, t1: .014, th: .026, paint: ember, bone: tb, nu: 10, nv: 8 });
  S.loft([[.905, .15, .11], [.915, .182, .136], [.965, .182, .134], [.975, .15, .11]], hide, 0, 30, .92); S.plate({ y0: .9, y1: .98, r0: [.176, .136], a: 0, w0: .2, t0: .008, t1: .008, th: .024, paint: brass, bone: 0 });
  S.loft([[1.44, .12, .09], [1.455, .15, .115], [1.5, .112, .102], [1.545, .092, .1], [1.553, .082, .09]].map(q => [q[0], q[1], q[2], 0, -.002]), dark, tb, 28); S.loft([[1.54, .08, .088], [1.546, .096, .104], [1.558, .096, .104], [1.562, .08, .088]].map(q => [q[0], q[1], q[2], 0, -.002]), brass, tb, 28);
  // short shoulder cape over the cloak, open at the front, with a rolled storm collar and copper toggles
  for (const [r0, r1, y0, y1, p] of [[.292, .15, 1.31, 1.505, oil], [.215, .125, 1.415, 1.525, oil]]) S.grid(60, 9, (u, v) => { const a = .8 + u * (6.28319 - 1.6), k = 1 - v, w = Math.pow(k, .75), f = .012 * Math.sin(a * 17) * k; return [Math.sin(a) * (r1 + (r0 - r1) * w + f), y0 + (y1 - y0) * v - .02 * Math.cos(a) * k + .006 * Math.sin(a * 17 + 1) * k, Math.cos(a) * ((r1 * .82) + (r0 * .72 - r1 * .82) * w + f) - .012]; }, p, q => { const x = Math.abs(q[0]); return [1, q[0] > 0 ? 3 : 4, ss(.15, .27, x) * .75]; });
  S.tube([[.1, 1.49, .075], [.135, 1.515, .0], [.1, 1.53, -.085], [0, 1.535, -.115], [-.1, 1.53, -.085], [-.135, 1.515, 0], [-.1, 1.49, .075]], [.018, .03, .042, .046, .042, .03, .018], oil, 1, 12);
  // helm: smooth dome, closed jaw and a caged lantern face, with a vented lamp cap
  S.loft([[1.55, .04, .045], [1.575, .074, .088], [1.62, .09, .108], [1.68, .1, .12], [1.74, .101, .12], [1.79, .088, .104], [1.825, .062, .072], [1.845, .03, .034], [1.85, .001, .001]].map(q => [q[0], q[1], q[2], 0, .016]), dark, 2, 32);
  S.plate({ z: .016, y0: 1.565, y1: 1.652, r0: [.076, .092], r1: [.096, .115], a: 0, w0: 1, w1: 1.2, t0: .022, th: .015, keel: .012, paint: iron, bone: 2, nu: 22, nv: 10 }); S.plate({ z: .016, y0: 1.655, y1: 1.722, r0: [.099, .119], r1: [.1, .12], a: 0, w0: .82, w1: .86, th: .003, paint: ember, bone: 2, nu: 22, nv: 6 });
  for (let i = -5; i <= 5; i++) S.plate({ z: .016, y0: 1.648, y1: 1.73, r0: [.1, .121], a: i * .155, w0: .036, th: .013, paint: dark, bone: 2, nu: 6, nv: 5 });
  S.plate({ z: .016, y0: 1.722, y1: 1.79, r0: [.101, .121], r1: [.089, .105], a: 0, w0: 1.25, w1: 1, t0: .012, t1: .01, th: .017, keel: .01, paint: iron, bone: 2, nu: 24, nv: 10 }); S.plate({ z: .016, y0: 1.6, y1: 1.79, r0: [.092, .11], r1: [.088, .104], a: Math.PI, w0: 1.2, w1: 1.1, belly: .006, th: .012, paint: iron, bone: 2, nu: 22, nv: 12 });
  S.loft([[1.835, .035, .04], [1.838, .052, .06], [1.85, .052, .06], [1.854, .034, .04], [1.872, .034, .04], [1.875, .046, .052], [1.884, .044, .05], [1.9, .02, .023], [1.905, .001, .001]].map(q => [q[0], q[1], q[2], 0, .014]), brass, 2, 24);
  return S.build();
}

// The Damper: one of the men in a long coat, under his own snuffer-shaped iron hat, goggles and breather
function bossGeometry(armed) {
  const S = new Sculpt(), coat = { c: [.035, .03, .036], m: 0, r: .72, ru: 4 }, trim = { c: [.0175, .015, .018], m: 0, r: .6, ru: 3 }, wool = { c: [.03, .032, .037], m: 0, r: .85, ru: 4 }, hide = { c: [.05, .028, .018], m: 0, r: .5 }, steel = { c: [.22, .23, .25], m: .9, r: .4 }, hat = { c: [.55, .33, .1], m: .85, r: .38 }, eye = { c: [1, .5, .12], m: 0, r: .3, e: 3.4 }, k = 1.24;
  dress(S, 'boss', { coat: [.05, .044, .05], legs: [.03, .032, .037], glove: [.12, .09, .07], fat: 1.17, skip: [1, 2] });
  // coat skirts swing with the thighs
  const len = .3; S.grid(34, 9, (u, v) => { const a = .16 + u * (6.28319 - .32), y = len + (.98 - len) * v, f = (1 - v), r = 1 + f * .24 + Math.sin(a * 7) * .035 * f; return [Math.sin(a) * .176 * k * r, y, Math.cos(a) * .137 * k * r]; }, coat, q => [q[0] > 0 ? 9 : 10, 0, ss(.66, .98, q[1]) * .85 + .15 * ss(.1, 0, Math.abs(q[0]))]);
  S.loft([[.955, .15, .11], [.96, .186 * k, .147 * k], [1.0, .186 * k, .146 * k], [1.005, .15, .11]], hide, 0, 26, .9); S.plate({ y0: .955, y1: 1.005, r0: [.186 * k, .147 * k], a: 0, w0: .15, th: .014, paint: steel, bone: 0 });
  for (const s of [1, -1]) { S.plate({ y0: 1.2, y1: 1.47, r0: [.19 * k, .142 * k], r1: [.14, .1], a: .32 * s, w0: .1, w1: .34, t0: .02, th: .014, paint: trim, bone: 1, nu: 12, nv: 12, e: .9 }); for (let i = 0; i < 3; i++) S.tube([[.075 * s, 1.06 + i * .075, .131 * k], [.076 * s, 1.06 + i * .075, .143 * k]], [.012, .01], steel, 1, 10); S.plate({ x: .21 * s, y0: 1.41, y1: 1.5, r0: [.098 * k, .102 * k], r1: [.01, .01], a: Math.PI / 2 * s, w0: 1.9, w1: 2.4, dome: true, th: .012, paint: steel, bone: () => [s > 0 ? 3 : 4, 1, .35], nu: 20, nv: 9 }); S.loft([[.885, .05 * k, .052 * k], [.89, .062 * k, .064 * k], [.95, .066 * k, .068 * k], [.955, .05, .052]].map(q => [...q, .21 * s, 0]), trim, s > 0 ? 5 : 6, 18);
    S.plate({ y0: 1.23, y1: 1.44, r0: [.21 * k, .15 * k], r1: [.2 * k, .125 * k], a: .55 * s, w0: .45, th: .022, paint: steel, bone: 1, nu: 16 }); S.plate({ x: .21 * s, y0: .9, y1: 1.08, r0: [.048 * k, .05 * k], r1: [.064 * k, .066 * k], a: Math.PI / 2 * s, w0: 1.3, th: .016, paint: steel, bone: s > 0 ? 5 : 6 }); S.plate({ x: .11 * s, y0: .08, y1: .34, r0: [.056 * k, .062 * k], r1: [.076 * k, .08 * k], a: 0, w0: 1.1, th: .015, keel: .01, paint: steel, bone: s > 0 ? 11 : 12 });
    S.tube([[.038 * s, 1.692, .118], [.041 * s, 1.693, .142]], [.029, .027], steel, 2, 16); S.tube([[.041 * s, 1.693, .143], [.0415 * s, 1.693, .147]], [.021, .019], eye, 2, 14); }
  S.loft([[1.42, .15, .11], [1.45, .165, .13], [1.51, .125, .115], [1.565, .1, .1], [1.575, .08, .08]], wool, 1, 24); S.loft([[1.56, .045, .05], [1.59, .072, .084], [1.65, .087, .103], [1.71, .09, .11], [1.77, .084, .1], [1.81, .05, .06], [1.82, .001, .001]].map(q => [q[0], q[1], q[2], 0, .015]), { c: [.045, .04, .038], m: 0, r: .6 }, 2, 24);
  S.tube([[0, 1.635, .1], [0, 1.622, .15], [0, 1.612, .185]], [.042, .04, .036], hide, 2, 16); S.tube([[0, 1.612, .186], [0, 1.608, .206]], [.031, .031], steel, 2, 16);
  const hh = .36; S.loft([[1.735, .1, .11], [1.722, .19, .2], [1.732, .192, .202], [1.752, .112, .124], [1.8, .1, .112], [1.8 + hh * .5, .056, .062], [1.8 + hh * .94, .012, .013], [1.8 + hh, .001, .001]].map(q => [q[0], q[1], q[2], 0, .008]), hat, 2, 28); S.loft([[1.752, .11, .122], [1.757, .119, .131], [1.782, .114, .126], [1.787, .1, .11]].map(q => [q[0], q[1], q[2], 0, .008]), hide, 2, 28);
  if (armed) { const x = -.21, y = .745;
    { S.tube([[x + .02, y + .03, -.7], [x + .02, y, .1], [x + .02, y - .05, 1.3]], [.02, .021, .021], steel, 8, 12); S.tube([[x + .02, y - .05, 1.28], [x + .02, y - .055, 1.42], [x + .02, y - .06, 1.52]], [.03, .1, .13], hat, 8, 18); }
  }
  return S.build();
}

// one material recipe; metal, roughness and glow come from each vertex
function bodyMaterial(weave) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, normalMap: weave, normalScale: new THREE.Vector2(.38, .38), envMapIntensity: 1.15 }), u = m.userData.u = { uFlash: { value: 0 }, uWet: U.uWet, uAmb: { value: new THREE.Vector3() }, uAmbD: { value: new THREE.Vector3(0, 1, 0) }, uSkin: { value: weave }, uRelief: { value: weave } };
  m.onBeforeCompile = s => { receiveShadows(s); Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 surf; attribute float kind; varying vec3 vSurf, vBind; varying float vKind; varying vec2 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf=surf; vKind=kind; vAt=uv; vBind=position;\nif(kind<.5) vNormalMapUv*=vec2(3.,2.6);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vSurf, vBind; varying float vKind; varying vec2 vAt; uniform float uFlash, uWet; uniform vec3 uAmb, uAmbD; uniform sampler2D uSkin, uRelief;
// where cloth covers a head, in the pose it was modelled in. x: covered, y: seam
vec2 maskAt(float id, vec3 p){ float x=abs(p.x), front=step(.02,p.z), eye=length(vec2((x-.032)/.022,(p.y-1.689)/.0125)), lips=length(vec2(p.x/.026,(p.y-1.6185)/.0105)), low=smoothstep(1.6655,1.6635,p.y+.006*(1.-x*14.)*front);
  if(id<.5) return vec2(0.); if(id<1.5) return vec2(max(low,smoothstep(1.733,1.735,p.y)),smoothstep(.006,.003,abs(p.y-1.741)));
  if(id<2.5){ float s=length(vec2(max(x-.038,0.)/.022,(p.y-1.689)/.0165)); return vec2(max(1.-front,smoothstep(.98,1.02,s)),front*smoothstep(1.3,1.2,s)); }
  if(id<3.5){ float s=min(eye,lips); return vec2(max(1.-front,smoothstep(.97,1.03,s)),front*smoothstep(1.42,1.34,s)); }
  return vec2(low,0.); }`)
      .replace('#include <color_fragment>', `vec4 own=vec4(1.); vec3 bump=vec3(0.,0.,1.); float knit=0.;
if(vKind>.5){ own=texture2D(uSkin,vAt); if(own.a<.42) discard; vec3 t=own.rgb, q=texture2D(uRelief,vAt).xyz; own.a=q.z; bump.xy=(q.xy*2.-1.)*1.5;
  if(vKind>2.5){ vec2 c=maskAt(vKind-3.,vBind); float rib=sin(vBind.y*1900.), fine=1.-smoothstep(.3,1.4,fwidth(vBind.y)*1900.); knit=c.x; own.a*=1.-c.x; t=mix(t,vColor*(1.+.35*rib*fine)*(1.-.55*c.y),c.x); bump.xy=mix(bump.xy,vec2(0.,rib*.45*fine),c.x); }
  else if(vKind>1.5) t=dot(t,vec3(.2126,.7152,.0722))*vColor; else t*=vColor;
  diffuseColor.rgb*=t; } else diffuseColor.rgb*=vColor;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vKind>.5?mix(mix(vSurf.y,.36,own.a*.8),.95,knit):vSurf.y; roughnessFactor=clamp(roughnessFactor*(1.-uWet*.28),.12,1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vSurf.x;')
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'if(vKind>.5) mapN=bump; else mapN.xy*=normalScale*(1.-min(1.,vSurf.x*1.1));'))
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vColor.rgb*vSurf.z+uFlash*vec3(.8,.5,.35); { float rim=pow(1.-max(dot(normal,normalize(vViewPosition)),0.),3.2); totalEmissiveRadiance+=rim*mix(vec3(.026,.036,.046),uAmb*.35,min(1.,dot(uAmb,vec3(9.)))); vec3 wn=normalize((vec4(normal,0.)*viewMatrix).xyz); totalEmissiveRadiance+=(diffuseColor.rgb+.006)*uAmb*(.55+.75*max(dot(wn,normalize(uAmbD+1e-4)),0.))*2.2; }'); };
  m.customProgramCacheKey = () => 'body'; return m;
}
// the same surface with points closer than e merged: for shadows and for things seen from afar
function coarser(g, e, byNormal = true) { const p = g.attributes.position.array, n = g.attributes.normal.array, k = n instanceof Int8Array ? .8 / 127 : .8, seen = new Map(), to = new Uint32Array(p.length / 3), ix = [], q = g.index.array; for (let i = 0; i < to.length; i++) { const a = [0, 1, 2].map(a => Math.round(p[i * 3 + a] / e)).join() + (byNormal ? ',' + [0, 1, 2].map(a => Math.round(n[i * 3 + a] * k)).join() : ''); if (!seen.has(a)) seen.set(a, i); to[i] = seen.get(a); } for (let i = 0; i < q.length; i += 3) { const a = to[q[i]], b = to[q[i + 1]], d = to[q[i + 2]]; if (a !== b && b !== d && a !== d) ix.push(a, b, d); } const o = new THREE.BufferGeometry(); for (const k in g.attributes) o.setAttribute(k, g.attributes[k]); o.setIndex(ix); return o; }
function weaveTexture() {
  const n = 128, h = new Float32Array(n * n), f = tileNoise(n, 16, 3, 5); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = Math.sin((x + y) / n * 6.28319 * 16) * .5 + .5, b = Math.sin((x - y * 2) / n * 6.28319 * 8) * .5 + .5; h[y * n + x] = a * .5 + b * .2 + f[y * n + x] * .5; }
  const px = new Uint8Array(n * n * 4), at = (x, y) => h[(y + n) % n * n + (x + n) % n]; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (y * n + x) * 4, dx = (at(x - 1, y) - at(x + 1, y)) * 1.4, dy = (at(x, y - 1) - at(x, y + 1)) * 1.4, l = hyp(dx, dy, 1); px[i] = (dx / l * .5 + .5) * 255; px[i + 1] = (dy / l * .5 + .5) * 255; px[i + 2] = (1 / l * .5 + .5) * 255; px[i + 3] = 255; } return dataTex(n, px);
}

// ---------- points to bone matrices ----------
const _v = (p, i, j) => [p[i * 3] - p[j * 3], p[i * 3 + 1] - p[j * 3 + 1], p[i * 3 + 2] - p[j * 3 + 2]], _x = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], _n = a => { const l = hyp(a[0], a[1], a[2]) || 1e-5; a[0] /= l; a[1] /= l; a[2] /= l; return a; }, _d = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function boneMatrices(b, M) {
  const p = b.pts, s = b.scale, put = (k, at, Y, X) => { _n(Y); const q = _d(X, Y); X = [X[0] - Y[0] * q, X[1] - Y[1] * q, X[2] - Y[2] * q]; if (_d(X, X) < 1e-6) X = Math.abs(Y[0]) < .9 ? _x(Y, [0, 0, 1]) : [0, 1, 0]; _n(X); const Z = _x(X, Y), o = k * 16, B = BIND[k], T = [p[at * 3], p[at * 3 + 1], p[at * 3 + 2]]; for (let i = 0; i < 3; i++) { M[o + i] = X[i] * s; M[o + 4 + i] = Y[i] * s; M[o + 8 + i] = Z[i] * s; M[o + 12 + i] = T[i] - (X[i] * B[0] + Y[i] * B[1] + Z[i] * B[2]) * s; } M[o + 3] = M[o + 7] = M[o + 11] = 0; M[o + 15] = 1; return [X, Y, Z]; };
  const hip = _n(_v(p, HIL, HIR)), sh = _n(_v(p, SHL, SHR)), up = _v(p, CHE, PEL), hb = [hip[0] + sh[0] * .3, hip[1] + sh[1] * .3, hip[2] + sh[2] * .3], root = put(0, PEL, up.slice(), hb), chest = put(1, CHE, up.slice(), sh); put(2, HEA, _v(p, HEA, CHE), [sh[0] + hip[0] * .8, sh[1] + hip[1] * .8, sh[2] + hip[2] * .8]);
  // every limb takes over its parent's frame by the shortest turn, so sleeves and trousers bend at the joint and never wring
  const carry = (F, y) => { const [X, Y] = F, d = _d(X, y) / Math.max(.05, 1 + _d(Y, y)); return [0, 1, 2].map(i => X[i] - d * (Y[i] + y[i])); }, limb = (k, at, to, F) => { const y = _n(_v(p, at, to)); return put(k, at, y, carry(F, y.slice())); };
  for (const [k, a, m, e] of [[3, SHL, ELL, HAL], [4, SHR, ELR, HAR]]) { const A = limb(k, a, m, chest), B = limb(k + 2, m, e, A); put(k + 4, e, B[1].slice(), B[0].slice()); }
  for (const [k, a, m, e] of [[9, HIL, KNL, FTL], [10, HIR, KNR, FTR]]) { const A = limb(k, a, m, root), B = limb(k + 2, m, e, A), lo = B[1], h = p[e * 3 + 1] - b.y, f = b.rag ? 0 : 1 - ss(.12, .5, h); put(k + 4, e, [lo[0] * (1 - f), lo[1] * (1 - f) + f, lo[2] * (1 - f)], B[0].slice()); }
}

function makeActorRenderer(scene, max = 40) {
  const weave = weaveTexture(), geo = {}, getGeo = b => { const k = b.type ? b.type + (b.look || 0) + (b.tool ? 'a' : '') : 'hero'; return geo[k] || (geo[k] = !b.type ? heroGeometry() : b.type === 'boss' ? bossGeometry(!!b.tool) : crewGeometry(b.type, b.look, !!b.tool)); }, live = new Map();
  // people seen through walls: solid blue with a pale rim. Riflemen burn brightest, men on guard glow, the fallen fade
  const echoMat = [[.10, .50, 1, 1], [.05, .38, 1, .92], [.04, .30, 1, .80], [.05, .12, .30, .36]].map(c => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(c[0], c[1], c[2]), depthTest: true, depthWrite: true, transparent: true, opacity: c[3], fog: false, toneMapped: false }); m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vRim;').replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\nvRim=1.-abs(normalize(transformedNormal).z);'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRim;').replace('#include <opaque_fragment>', 'outgoingLight=mix(outgoingLight*.8,vec3(.66,.92,1.),smoothstep(.45,1.,vRim)*.85);\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => 'echo'; return m; });
  const wear = (r, g) => { const M = CREW.men[g.userData.man], u = r.mat.userData.u; if (M) { u.uSkin.value = M.map; u.uRelief.value = M.relief; } };
  function body(b) {
    let r = live.get(b); if (r) return r; const bones = BIND.map(() => new THREE.Bone()), sk = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), g = getGeo(b), mat = bodyMaterial(weave), mesh = new THREE.SkinnedMesh(g, mat), I = new THREE.Matrix4(); sk.computeBoneTexture(); sk.update = () => {}; mesh.bind(sk, I); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.layers.enable(1); mesh.layers.enable(2); scene.add(mesh);
    r = { mesh, sk, mat, echo: null, on: true }; wear(r, g); live.set(b, r); return r;
  }
  const shade = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: WARP + 'varying vec2 v; void main(){ v=position.xz; gl_Position=projectionMatrix*viewMatrix*vec4(warp((instanceMatrix*vec4(position,1.)).xyz),1.); }', uniforms: { uK: { value: .75 } }, fragmentShader: 'uniform float uK; varying vec2 v; void main(){ float d=1.-dot(v,v); gl_FragColor=vec4(0.,0.,0.,uK*d*d); }' }), max); shade.frustumCulled = false; shade.renderOrder = 1.5; scene.add(shade); const M = new THREE.Matrix4();
  loadMen(() => { restyle(); delete geo.bossa; delete geo.boss; });
  function restyle() { for (const k in geo) if (k !== 'hero' && !k.startsWith('boss')) { geo[k].dispose(); delete geo[k]; } }      // rebuilt on the next frame with the new palette or masks
  return {
    restyle, shade, live, mirror(P, on) { for (const [b, r] of live) if (r.seen && !r.hide) r.mesh.visible = !on || hyp(b.x - P.x, b.z - P.z) < 22; },
    matrices: b => { const r = body(b); boneMatrices(b, r.sk.boneMatrices); r.sk.boneTexture.needsUpdate = true; r.done = true; return r.sk.boneMatrices; },
    clear(keep) { for (const [b, r] of live) if (b !== keep) { scene.remove(r.mesh); if (r.echo) scene.remove(r.echo); r.mat.dispose(); r.sk.dispose(); live.delete(b); } },
    draw(bodies, floorAt, echo) {
      let ns = 0; for (const r of live.values()) r.seen = false;
      for (const b of bodies) {
        const r = body(b), p = b.pts; r.seen = true; if (!r.done) { boneMatrices(b, r.sk.boneMatrices); r.sk.boneTexture.needsUpdate = true; } r.done = false; const g = getGeo(b); if (r.mesh.geometry !== g) { r.mesh.geometry = g; wear(r, g); if (r.echo) r.echo.geometry = g; } r.mat.userData.u.uFlash.value = Math.max(0, b.flash || 0) * (b.type ? .16 : .08);
        const e = echo && b.echo; r.hide = !b.type && b.own; if (e) { if (!r.echo) { r.echo = new THREE.SkinnedMesh(g, echoMat[0]); r.echo.bind(r.sk, new THREE.Matrix4()); r.echo.frustumCulled = false; r.echo.matrixAutoUpdate = false; r.echo.renderOrder = 6; r.echo.layers.set(5); scene.add(r.echo); } r.echo.material = echoMat[e]; } if (r.echo) r.echo.visible = !!e;
        const fl = floorAt(p[0], p[2], p[1]), h = p[1] - fl, q = Math.max(.15, .62 * b.scale * (1 - h / 14)); if (h < 13 && ns < max) { M.makeScale(q, 1, q); M.setPosition(p[0], fl + .035, p[2]); shade.setMatrixAt(ns++, M); }
      }
      for (const r of live.values()) { r.mesh.visible = r.seen && !r.hide; if (r.echo && !r.seen) r.echo.visible = false; } shade.count = ns; shade.instanceMatrix.needsUpdate = true;
    }
  };
}

