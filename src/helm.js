// The raven's helm: some ninety hand-placed plates of dark, faded carbon. Every plate is a real body with a bevelled,
// rubbed-pale edge and a face that is split along its folds, so light breaks on it. Lines of the laid fibre run from the
// beak back over the crown. Points are for his left half (x > 0) in metres; the right half is its mirror image.
'use strict';

function makeHelm(scene, skeleton, head, shared) {
  const pos = [], nor = [], uv = [], col = [], surf = [], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = a => { const l = hyp(...a) || 1; return a.map(v => v / l); }, mid = L => L.reduce((a, p) => add(a, p, 1 / L.length), [0, 0, 0]);
  const R = makeRng(61), BASE = [.060, .064, .069], EDGE = [.20, .21, .22], DEEP = [.004, .0045, .005];
  // one triangle, turned to face "out"; colour per corner
  function tri(a, b, c, ca, cb, cc, out, s) {
    let n = unit(cross(sub(b, a), sub(c, a))); if (!isFinite(n[0]) || hyp(...n) < .5) return; if (dot(n, out) < 0) { [b, c] = [c, b]; [cb, cc] = [cc, cb]; n = n.map(v => -v); }
    let f = add([0, .25, -1], n, -dot([0, .25, -1], n)); f = hyp(...f) < .1 ? [0, 1, 0] : unit(f); const g = cross(n, f); [[a, ca], [b, cb], [c, cc]].forEach(([p, k]) => { pos.push(...p); nor.push(...n); uv.push(dot(p, g) * 13, dot(p, f) * 2.4); col.push(...k); surf.push(...s); });
  }
  // a plate: rim going down into the dark, a worn edge, a bevel, and a slightly raised, folded face
  function plate(P, o = {}) {
    const { th = .007, bevel = .0032, rise = .0022, fold = .0016, tone = 1, from = [0, 1.825, .06], s = [.12, .80, 0] } = o; for (const m of [1, -1]) {
      const Q = P.map(p => [p[0] * m, p[1], p[2]]), c = mid(Q), n0 = Q.reduce((a, p, i) => add(a, cross(sub(p, c), sub(Q[(i + 1) % Q.length], c))), [0, 0, 0]); let n = unit(n0); if (dot(n, sub(c, from)) < 0) n = n.map(v => -v); const t = tone * (.86 + R() * .28), base = BASE.map(v => v * t), worn = .55 + R() * .75, edge = EDGE.map(v => v * worn), flat = Q.map(p => { const d = sub(c, p), l = hyp(...d) || 1; return add(add(p, d, Math.min(.42, bevel / l * 1.25)), n, rise); }), top = add(c, n, rise + fold);
      Q.forEach((p, i) => { const j = (i + 1) % Q.length, q = Q[j], a = add(p, n, -th), b = add(q, n, -th), side = sub(mid([p, q]), c), w = Array.from({ length: 2 }, () => { const k = .6 + R() * .8; return edge.map(v => v * k); }); tri(a, b, q, DEEP, DEEP, w[1], side, s); tri(a, q, p, DEEP, w[1], w[0], side, s); tri(p, q, flat[j], w[0], w[1], base, n, s); tri(p, flat[j], flat[i], w[0], base, base, n, s); tri(flat[i], flat[j], top, base, base, base.map(v => v * 1.12), n, s); });
    }
  }
  const dark = (P, z = 0) => { for (const m of [1, -1]) { const Q = P.map(p => [p[0] * m, p[1], p[2]]), c = mid(Q); for (let i = 0; i < Q.length; i++) tri(Q[i], Q[(i + 1) % Q.length], c, DEEP, DEEP, DEEP, [0, .1, 1], [0, 1, 0]); } };

  // ---------- crown: feather-shaped lames from the brow to the nape, each row tucked under the one before ----------
  const CY = 1.835, CZ = .052, skull = (th, ph, r = 0) => { const a = th * Math.PI / 180, b = ph * Math.PI / 180, k = Math.cos(b); return [Math.sin(b) * (.099 + r), CY + Math.sin(a) * k * (.134 + r), CZ + Math.cos(a) * k * ((th < 90 ? .143 : .136) + r)]; };
  { const N = 53, M = 40, ring = []; for (let i = 0; i < 24; i++) for (let j = -8; j < 8; j++) { const f = (a, b) => { const p = skull(a * 15, b * 11.25, -.009); return [p[0], p[1], p[2]]; }, a = f(i, j), b = f(i + 1, j), c = f(i + 1, j + 1), d = f(i, j + 1); if (i * 15 > 215 && i * 15 < 325) continue; const o = sub(mid([a, b, c, d]), [0, CY, CZ]); tri(a, b, c, DEEP, DEEP, DEEP, o, [0, 1, 0]); tri(a, c, d, DEEP, DEEP, DEEP, o, [0, 1, 0]); } }      // the dark inside, seen only through the seams
  const rows = 8, T0 = 31, DT = 22.5, cols = [[0, 17], [17, 45], [45, 74]]; for (let r = rows - 1; r >= 0; r--) cols.forEach(([p0, p1], k) => { const a = T0 + r * DT + k * 3, b = a + DT * 1.12, tip = DT * (k ? .26 : .34), up = .0095, lo = .0015, m = (p0 + p1) / 2; if (k === 2 && r === 0) return; k ? plate([skull(a, p0, lo), skull(a, p1, lo), skull(b, p1 - 1.5, up), skull(b + tip, m, up + .002), skull(b, p0 + 1.5, up)], { th: .010, fold: .0028 }) : plate([skull(a, 0, lo + .006), skull(a, p1, lo), skull(b, p1 - 1.5, up), skull(b + tip, 0, up + .010)], { th: .010, fold: .001, tone: 1.12 }); });
  plate([[.099, 1.868, .046], [.103, 1.852, .066], [.104, 1.828, .060], [.103, 1.816, .038], [.102, 1.834, .018], [.100, 1.858, .020]], { fold: .004, tone: 1.2 });      // over the ear, where the lames meet
  // neck: two flaring rows from ear to ear
  const nape = (a, y, r) => { const t = a * Math.PI / 180; return [Math.sin(t) * (.088 + r), y - Math.cos(t) * -.004, .035 - Math.cos(t) * (.098 + r)]; }; for (const [y0, y1, r0, r1] of [[1.752, 1.716, .008, .020], [1.794, 1.746, .006, .016]]) for (let i = 0; i < 4; i++) { const a = i * 25, b = a + 25; plate([nape(a, y0, r0), nape(b, y0, r0), nape(b - 1, y1 + .004, r1), nape((a + b) / 2, y1 - .008, r1 + .002), nape(a + 1, y1 + .004, r1)], { from: [0, 1.77, .035] }); }

  // ---------- brow: thick, dropping steeply to the root of the beak ----------
  const b0 = [0, 1.853, .213], b1 = [.022, 1.845, .211], b2 = [.056, 1.863, .184], b3 = [.094, 1.893, .112], t0 = [0, 1.914, .186], t1 = [.030, 1.913, .180], t2 = [.064, 1.914, .152], t3 = [.095, 1.918, .088], m0 = [0, 1.884, .214], m1 = [.026, 1.880, .208], m2 = [.062, 1.888, .176];
  plate([t0, t1, m1, m0], { tone: 1.1 }); plate([t1, t2, m2, m1]); plate([t2, t3, b3, m2]); plate([m0, m1, b1, b0], { tone: 1.15, rise: .003 }); plate([m1, m2, b2, b1], { tone: 1.1, rise: .003 }); plate([m2, b3, b2], { rise: .003 });
  const under = (a, b) => [a[0] * .92, a[1] + .002, a[2] - b]; dark([b1, b2, under(b2, .030), under(b1, .026)]); dark([b2, b3, under(b3, .020), under(b2, .030)]);
  // ---------- eyes: narrow blades of light far back in the shadow ----------
  const e1 = [.024, 1.838, .206], e2 = [.058, 1.842, .180], e3 = [.093, 1.876, .116]; dark([[.012, 1.862, .180], [.056, 1.880, .156], [.090, 1.900, .092], [.090, 1.862, .092], [.056, 1.828, .156], [.012, 1.826, .182]]);
  for (const m of [1, -1]) { const L = [[.029, 1.8425, .191], [.057, 1.8535, .1745], [.081, 1.8755, .131], [.057, 1.8465, .1755]].map(p => [p[0] * m, p[1], p[2]]), hot = [1.0, .60, .24], w = [1.0, .86, .62]; tri(L[0], L[1], L[3], hot, w, w, [0, .1, 1], [0, 1, .95]); tri(L[1], L[2], L[3], w, hot, w, [m * .4, .1, 1], [0, 1, .95]); }
  // ---------- cheeks ----------
  const f1 = [.034, 1.812, .206], f2 = [.070, 1.808, .166], f3 = [.101, 1.836, .070], g1 = [.052, 1.774, .160], g2 = [.092, 1.776, .064], g3 = [.096, 1.800, .010], h1 = [.100, 1.880, .052]; plate([e1, e2, f2, f1], { tone: 1.1 }); plate([e2, e3, f3, f2]); plate([f1, f2, g1], { tone: .95 }); plate([f2, f3, g2, g1], { tone: 1.05 }); plate([b3, t3, h1, f3, e3]); plate([f3, g3, g2], { tone: .9 });
  // ---------- beak: short, heavy, one hard slant from the brow to a hooked point ----------
  const r0 = [0, 1.852, .216], r1 = [0, 1.836, .254], r2 = [0, 1.800, .290], tip = [0, 1.750, .304], s0 = [.026, 1.838, .210], s1 = [.024, 1.816, .250], s2 = [.014, 1.784, .284], l0 = [.050, 1.776, .166], l1 = [.036, 1.772, .222], l2 = [.016, 1.764, .272], BK = { from: [0, 1.79, .20], bevel: .0024 };
  plate([r0, r1, s1, s0], { ...BK, tone: 1.2 }); plate([r1, r2, s2, s1], { ...BK, tone: 1.2 }); plate([r2, tip, s2], { ...BK, tone: 1.3 }); plate([s0, s1, l1, f1], BK); plate([f1, l1, l0], { ...BK, tone: .92 }); plate([s1, s2, l2, l1], BK); plate([s2, tip, l2], { ...BK, tone: 1.05 });
  dark([[.0325, 1.806, .2235], [.0285, 1.811, .2395], [.0335, 1.7985, .2300]].map(p => add(p, [.0032, 0, .0022])));      // nostril: a cut, not a hole
  dark([l0, l1, l2, tip, [0, 1.772, .20]]);
  // ---------- jaw, set back under the beak with a black line between ----------
  const j0 = [.049, 1.764, .158], j1 = [.031, 1.759, .212], jt = [0, 1.744, .266], k0 = [0, 1.712, .188], k1 = [.034, 1.713, .146], k2 = [.064, 1.722, .092], k3 = [.066, 1.726, .040], j3 = [.090, 1.764, .062], j4 = [.092, 1.766, .014], JW = { from: [0, 1.77, .12], tone: .9 }; plate([j0, j1, k0, k1], JW); plate([j1, jt, k0], JW); plate([j3, j0, k1, k2], JW); plate([j4, j3, k2, k3], JW); dark([j0, j1, jt, [0, 1.756, .16]]);

  const g = new THREE.BufferGeometry(), n = pos.length / 3; for (const [k, a, w] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3], ['surf', surf, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, w)); { const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4); for (let i = 0; i < n; i++) { si[i * 4] = head; sw[i * 4] = 1; } g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); }
  // laid carbon, gone grey and dull: long fibres of uneven depth, a ghost of the twill, dust in the low places
  const Z = 256, f = tileNoise(Z, 32, 3, 19), q = tileNoise(Z, 4, 4, 23), H = new Float32Array(Z * Z), px = new Uint8Array(Z * Z * 4), nm = new Uint8Array(Z * Z * 4); for (let y = 0; y < Z; y++) for (let x = 0; x < Z; x++) { const w = q[(y * Z + x)] * 9 | 0, a = f[(((y >> 4) + 7) % Z) * Z + ((x + w) % Z)], b = f[((y >> 5) + 90) % Z * Z + (x * 3 + w) % Z], t = ((x >> 3) + (y >> 3)) % 4 < 2 ? .06 : 0; H[y * Z + x] = Math.pow(a, 1.3) * .7 + b * .35 + t; }
  for (let y = 0; y < Z; y++) for (let x = 0; x < Z; x++) { const i = y * Z + x, k = i * 4, dx = (H[y * Z + (x + Z - 1) % Z] - H[y * Z + (x + 1) % Z]) * 2.6, dy = (H[(y + Z - 1) % Z * Z + x] - H[(y + 1) % Z * Z + x]) * 2.6, l = hyp(dx, dy, 1), v = 255 * Math.max(.22, Math.min(1, .16 + H[i] * .95 + (q[i] - .5) * .8)); px[k] = v; px[k + 1] = v; px[k + 2] = v; nm[k] = (dx / l * .5 + .5) * 255; nm[k + 1] = (dy / l * .5 + .5) * 255; nm[k + 2] = (1 / l * .5 + .5) * 255; px[k + 3] = nm[k + 3] = 255; }
  const mat = bodyMaterial(dataTex(Z, nm)); mat.map = dataTex(Z, px); mat.map.colorSpace = THREE.SRGBColorSpace; mat.side = THREE.DoubleSide; mat.envMapIntensity = .42; mat.normalScale.set(1.1, 1.1); Object.assign(mat.userData.u, shared); mat.customProgramCacheKey = () => 'helm';
  const mesh = new THREE.SkinnedMesh(g, mat); mesh.bind(skeleton, new THREE.Matrix4()); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false; mesh.layers.enable(1); mesh.layers.enable(2); scene.add(mesh); return mesh;
}
