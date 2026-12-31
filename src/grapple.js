// Grapple: a hook with weight on a real cable.
//   0 fly    the hook leaves the hand, arcs to the ledge and drags loose cable behind it
//   1 swing  the cable goes tight and he is a pendulum on the end: he drops off the roof, swings across,
//            curves round buildings in the way, runs up the far wall while the winch shortens the rope.
//            The rope bends round corners. Held (hold = true) the winch stays off and he keeps swinging
//            On a long throw the arc is worked out beforehand (see plan): the sag is as deep as the streets and roofs
//            below allow, gravity gives the speed, and the winch only pays the rope in so that he stays on that curve
//   2 climb  up the outside of the wall and over the edge
// Letting go at any time keeps the speed he has.
'use strict';

const GRAPPLE = { reach: 46, clear: 2.3, hookSpeed: 170, gravity: 15, winchTop: 62, winchPull: 135, start: 13, steer: 14, drag: .12, snatch: 24, swingReel: 22, swingGravity: 40, top: 62, points: 40, rings: 150, sides: 15 };

function makeGrapple(scene, world, fx) {
  const N = GRAPPLE.points, RN = GRAPPLE.rings, K = GRAPPLE.sides, p = new Float32Array(N * 3), q = new Float32Array(N * 3), rib = new Float32Array(RN * K * 3), nrm = new Float32Array(RN * K * 3), tuv = new Float32Array(RN * K * 2), ix = []; for (let i = 0; i < RN; i++) for (let k = 0; k < K; k++) { tuv.set([k / (K - 1) * 2, i * .6], (i * K + k) * 2); if (i && k) { const a = (i - 1) * K + k - 1; ix.push(a, a + K, a + K + 1, a, a + K + 1, a + 1); } }
  const weave = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#060708'; g.fillRect(0, 0, 128, 128); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const o = (x + y) % 4 < 2, q = o ? g.createLinearGradient(x * 8, 0, x * 8 + 8, 0) : g.createLinearGradient(0, y * 8, 0, y * 8 + 8); q.addColorStop(0, '#07080a'); q.addColorStop(.5, o ? '#2c3136' : '#1b1f23'); q.addColorStop(1, '#07080a'); g.fillStyle = q; g.fillRect(x * 8 + .5, y * 8 + .5, 7, 7); } g.strokeStyle = 'rgba(122,108,52,.55)'; g.lineWidth = 2; for (let k = -1; k < 3; k++) { g.beginPath(); g.moveTo(k * 64, 0); g.lineTo(k * 64 + 64, 128); g.stroke(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; })();      // carbon twill with a single kevlar tracer thread
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(rib, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(tuv, 2)); g.setIndex(ix); const cable = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: weave, bumpMap: weave, bumpScale: 1.5, metalness: .55, roughness: .38, envMapIntensity: 1.8, side: THREE.DoubleSide })); cable.frustumCulled = false; cable.visible = false; scene.add(cable);
  const S = new Sculpt(), st = { c: [.18, .19, .2], m: .9, r: .35 }; S.tube([[0, -.16, 0], [0, .06, 0]], [.022, .03], st, 0, 10); for (let i = 0; i < 3; i++) { const a = i / 3 * 6.283, s = Math.sin(a), c = Math.cos(a); S.tube([[0, .05, 0], [s * .07, .13, c * .07], [s * .13, .09, c * .13], [s * .15, 0, c * .15]], [.018, .017, .013, .003], st, 0, 8); }
  const claw = new THREE.Mesh(S.build(), new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .9, roughness: .35 })); claw.frustumCulled = false; claw.visible = false; scene.add(claw);
  const A = new THREE.Vector3(), C = new THREE.Vector3(), H = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), D = new THREE.Vector3(); let phase = 3, t = 0, T = 0, L = 0, L0 = 1, rate = 0, tip = null, loose = 0, sx = 0, sy = 0, sz = 0, pull = false, best = 1e9, idle = 0, hum = 9;
  const hand = P => H.set(P.pts[24], P.pts[25], P.pts[26]);

  function settle(P, dt, len) {                    // cable points: gravity, stretch limits, both ends held
    hand(P); if (phase === 1 && bends.length > 1) {          // tight over corners: lay the points straight along each stretch
      const Q = [H, ...bends.slice().reverse()], D2 = Q.slice(1).map((v, i) => v.distanceTo(Q[i])), all = D2.reduce((a, b) => a + b, 0) || 1; let i = 0; D2.forEach((d, s) => { const last = s === D2.length - 1, n = last ? N - 1 - i : Math.max(1, Math.min(N - 1 - i - (D2.length - 1 - s), Math.round(d / all * (N - 1)))); for (let k = 0; k <= n; k++) { const u = k / n, o = (i + k) * 3; p[o] = q[o] = Q[s].x + (Q[s + 1].x - Q[s].x) * u; p[o + 1] = q[o + 1] = Q[s].y + (Q[s + 1].y - Q[s].y) * u; p[o + 2] = q[o + 2] = Q[s].z + (Q[s + 1].z - Q[s].z) * u; } i += n; }); return; }
    const seg = len / (N - 1), h2 = dt * dt; for (let i = 0; i < N; i++) { const k = i * 3; for (let e = 0; e < 3; e++) { const v = p[k + e], a = e === 1 ? -16 * h2 : 0; p[k + e] += (v - q[k + e]) * .97 + a; q[k + e] = v; } }
    for (let n = 0; n < 26; n++) { p[0] = H.x; p[1] = H.y; p[2] = H.z; if (tip) { const k = (N - 1) * 3; p[k] = tip.x; p[k + 1] = tip.y; p[k + 2] = tip.z; } for (let i = 0; i < N - 1; i++) { const a = i * 3, b = a + 3, x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], l = hyp(x, y, z) || 1e-4; if (l < seg) continue; const f = (l - seg) / l * .5; p[a] += x * f; p[a + 1] += y * f; p[a + 2] += z * f; p[b] -= x * f; p[b + 1] -= y * f; p[b + 2] -= z * f; } }
  }
  const clamp01 = v => Math.max(0, Math.min(1, v)), bends = [], rest = () => { let s = 0; for (let i = 1; i < bends.length; i++) s += bends[i].distanceTo(bends[i - 1]); return s; }, E = new THREE.Vector3(); let hold = false, over = false, side = .8, kicks = 0;
  // touching a wall: lose the speed into it, turn some of it into a run up the face
  function hitWall(P, W, dt) { P.onWall = W.on; if (W.ceil && P.vy > 0) P.vy = 0; if (!W.on) return; const v = P.vx * W.nx + P.vz * W.nz; if (v < 0) { P.vx -= W.nx * v; P.vz -= W.nz * v; if (v < -7) { P.vy += Math.min(12, -v * .55); fx.thud(Math.min(1, -v / 26)); } } if (Math.random() < .3) fx.scrape(P.x - W.nx * .3, P.y + .1, P.z - W.nz * .3); }
  // looks ahead along the swing; if a building other than the one he is hooked to is in the way, curves to the open side
  function dodge(P, dt, flatA) {
    const v = hyp(P.vx, P.vz); if (v < 5) return; const a = Math.atan2(P.vx, P.vz), R = v * .85 + 2, look = (o, r) => world.ray(P.x, P.y + .9, P.z, Math.sin(a + o), 0, Math.cos(a + o), r), d = look(0, R); if (d >= R - .01) return; const ex = P.x + Math.sin(a) * d - A.x, ez = P.z + Math.cos(a) * d - A.z; if (!hold && (hyp(ex, ez) < 4 || d > flatA - 1)) return;
    const l = look(.45, R * 1.5) + look(.95, R * 1.5), r = look(-.45, R * 1.5) + look(-.95, R * 1.5), s = (l > r ? 1 : -1) * Math.min(1.2, 5.5 * (1 - d / R) + .8) * dt * 2.4, c = Math.cos(s), n = Math.sin(s), x = P.vx; P.vx = x * c + P.vz * n; P.vz = P.vz * c - x * n;
  }
  // the rope lies on corners instead of cutting through them, and comes off again when the way is clear
  function wrap(P) {
    E.set(P.x, P.y + 1.6, P.z); let V = bends[bends.length - 1]; if (bends.length > 1) { const U = bends[bends.length - 2]; if (E.distanceTo(V) < 1.1 || !shut(E, U)) { L += V.distanceTo(U); bends.pop(); return; } }
    const b = bends.length < 7 && shut(E, V); if (b) { const c = world.corner(b, E, V); if (c.distanceTo(V) < .5 || c.distanceTo(E) < .6) return; L = Math.max(.4, L - c.distanceTo(V)); bends.push(c); }
  }
  const shut = (a, b) => { const l = a.distanceTo(b) || 1, k = Math.max(0, 1 - .45 / l); return world.blocker(a.x, a.y, a.z, a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k); };
  // The curve of a long swing, seen from the side, u running from 0 where he leaves to 1 at the ledge:
  //     y(u) = y0 + (y1 - y0) u^1.7 - sag sin(pi u^0.82)
  // the height gained comes late, the lowest point a little before halfway, as it is for a weight on a rope that is wound
  // in. Every spot below is asked how high the ground or roof stands there; where the curve would touch, it is lifted over,
  // and the lift fades out on both sides at a fixed slope, so he drops off one edge and rises in front of the next.
  // Then the whole curve is walked once: his body must pass and the rope must see the ledge. If not, a flatter one is tried.
  const AN = 28, ay = new Float32Array(AN + 1), af = new Float32Array(AN + 1); let arc = null; const AY = u => { const f = clamp01(u) * AN, i = Math.min(AN - 1, f | 0); return ay[i] + (ay[i + 1] - ay[i]) * (f - i); };
  function plan(P) { for (const k of [1, .6, .3]) { shape(P, k); if (!arc || free()) return; } arc = null; }
  const F0 = new THREE.Vector3(), F1 = new THREE.Vector3(), spot = (u, y, o) => o.set(arc.x + arc.dx * arc.D * u, AY(u) + y, arc.z + arc.dz * arc.D * u);
  function free() {
    let hid = 0; for (let i = 4; i < AN - 2; i++) { spot((i - 1) / AN, .9, F0); spot(i / AN, .9, F1); if (i < AN * .4 && F1.y > ay[0] - .8) continue; const l = F0.distanceTo(F1) || 1, x = (F1.x - F0.x) / l, y = (F1.y - F0.y) / l, z = (F1.z - F0.z) / l; if (world.blocker(F0.x, F0.y, F0.z, F1.x, F1.y, F1.z) || world.skin.ray(F0.x, F0.y, F0.z, x, y, z, l) < l) return false; if (i > 12 && i < 25 && i % 2 && shut(spot(i / AN, 1.6, F1), A) && ++hid > 1) return false; } return true;
  }
  function shape(P, deep) {
    const dx = A.x - P.x, dz = A.z - P.z, D = hyp(dx, dz), y0 = P.y, y1 = A.y - 1.7; arc = null; if (D < 13) return; const want = deep * Math.min(18, D * (.22 + .20 * clamp01((D - 14) / 24))) * clamp01((1.75 - (A.y - P.y) / D) / .9); if (want < 1.6) return; let own = true, sag = 0;
    for (let i = 0; i <= AN; i++) { const u = i / AN, line = y0 + (y1 - y0) * Math.pow(u, 1.7), f = world.heroFloor(P.x + dx * u, P.z + dz * u, Math.max(line, y0) + .8); if (own && Math.abs(f - y0) > 1.2) own = false; ay[i] = line - want * Math.sin(3.14159 * Math.pow(u, .82)); af[i] = f + (own ? .25 : GRAPPLE.clear + .8); }
    for (let i = 1; i < AN; i++) { let y = ay[i]; for (let k = 0; k <= AN; k++) y = Math.max(y, Math.min(af[k], y0 + (y1 - y0) * Math.pow(k / AN, 1.7) + 1.5) - Math.abs(k - i) / AN * D * 1.5); ay[i] = y; sag = Math.max(sag, y0 + (y1 - y0) * Math.pow(i / AN, 1.7) - y); }
    ay[AN] = y1; if (sag > 1.6) arc = { x: P.x, z: P.z, dx: dx / D, dz: dz / D, D, sag, slow: 0 };
  }
  // ---------- the pull ----------
  // Unless he means to swing (hold), the winch never stops: it reels him in along one smooth curve that is chosen before
  // his feet leave the ground. It dips with the length of the throw, stays clear of every wall on the way, comes up OUTSIDE
  // the building and crosses the ledge from above, so he never meets the wall. Several curves are tried, the deepest and
  // straightest first; each is walked with the width of his body. If none is free, the pendulum above takes over.
  // The hook has bitten but the line still has some give: he sinks for a moment, a little under a metre, before it takes his weight
  const SLACK = { time: .2, gravity: 30 };
  const RAIL = { n: 40, top: [27, 50], accel: 95, brake: 62, land: 11, weight: 9 }, rx = new Float32Array(41), ry = new Float32Array(41), rz = new Float32Array(41), rs = new Float32Array(41); let rail = null, slack = 0;
  function railTry(P, h, inx, inz, D, sag, veer) {
    const n = RAIL.n, S = [P.x, P.y, P.z], ex = h[0] + h[3], ez = h[2] + h[4], ey = h[1] + (h[5] ? .35 : .95), out = 2.1 + Math.min(4.5, D * .12), dx = (A.x - P.x) / (D || 1), dz = (A.z - P.z) / (D || 1), up = Math.max(0, A.y - P.y), steep = clamp01(up / (D + 4) - .5);
    const c1 = [P.x + dx * D * .38 - dz * veer - inx * steep * 3.5, P.y + up * .22 * (1 - Math.min(1, sag / 4)) - sag * 1.5 + Math.min(0, P.vy) * .16, P.z + dz * D * .38 + dx * veer - inz * steep * 3.5], c2 = [A.x - inx * out - dz * veer * .35, h[1] + 1.7, A.z - inz * out + dx * veer * .35];
    const B = (u, k) => { const m = 1 - u, e = [ex, ey, ez]; return m * m * m * S[k] + 3 * m * m * u * c1[k] + 3 * m * u * u * c2[k] + u * u * u * e[k]; }; rs[0] = 0; for (let i = 0; i <= n; i++) { const u = i / n; rx[i] = B(u, 0); ry[i] = B(u, 1); rz[i] = B(u, 2); if (i) rs[i] = rs[i - 1] + hyp(rx[i] - rx[i - 1], ry[i] - ry[i - 1], rz[i] - rz[i - 1]); }
    const len = rs[n]; for (let i = 1; i <= n; i++) { if (len - rs[i] < 1.7) break; const x0 = rx[i - 1], y0 = ry[i - 1], z0 = rz[i - 1], x = rx[i] - x0, y = ry[i] - y0, z = rz[i] - z0, l = hyp(x, y, z) || 1e-3, w = hyp(x, z) || 1, sx_ = -z / w * .55, sz_ = x / w * .55, late = rs[i] > 1.6;
      if (late) { const f = world.heroFloor(rx[i], rz[i], ry[i] + .9); if (ry[i] < f + (rs[i] < 5 ? .05 : .75)) return false; }
      for (const [o, q] of late ? [[0, .25], [0, 1.6], [1, .9], [-1, .9]] : [[0, .9]]) { const a = x0 + sx_ * o, b = y0 + q, c = z0 + sz_ * o; if (world.blocker(a, b, c, a + x, b + y, c + z) || world.skin.ray(a, b, c, x / l, y / l, z / l, l + .25) < l + .25) return false; } }
    return { len, s: 0, v: Math.max(18, Math.min(28, hyp(P.vx, P.vy, P.vz) + 15)), top: Math.max(RAIL.top[0], Math.min(RAIL.top[1], 21 + len * .75)), stuck: 0 };
  }
  // From one roof to another of about the same height there is nothing to climb, and a straight pull would look like floating. So he
  // steps off his own edge, falls away from it like any weight on a rope, and the winch turns the fall into a deep arc that comes up
  // again in front of the ledge. The arrival is the very same curve as always: the swing is only hung underneath it and has faded
  // out before the last stretch. The deepest arc that keeps clear of street, roofs and walls wins; if none does, all is as before.
  const SWING = { flat: .42, from: 11, depth: .40, most: 15, lift: 1.15, over: 3, tries: [1, .78, .58, .42, .3], end: .90 };
  function swingTry(P, h, inx, inz, D, veer) {
    const n = RAIL.n, y0 = P.y, S = [P.x, P.y, P.z], ex = h[0] + h[3], ez = h[2] + h[4], ey = h[1] + (h[5] ? .35 : .95), out = 2.1 + Math.min(4.5, D * .12), dx = (A.x - P.x) / D, dz = (A.z - P.z) / D, up = Math.max(0, A.y - P.y);
    const c1 = [P.x + dx * D * .38 - dz * veer, P.y + up * .22, P.z + dz * D * .38 + dx * veer], c2 = [A.x - inx * out - dz * veer * .35, h[1] + 1.7, A.z - inz * out + dx * veer * .35], B = (u, k) => { const m = 1 - u; return m * m * m * S[k] + 3 * m * m * u * c1[k] + 3 * m * u * u * c2[k] + u * u * u * [ex, ey, ez][k]; };
    const bx = [], by = [], bz = [], fl = []; let e = 0, own = P.y - world.heroFloor(P.x, P.z, P.y) < 1.5; for (let i = 0; i <= n; i++) { const u = i / n; bx.push(B(u, 0)); by.push(B(u, 1)); bz.push(B(u, 2)); const f = world.heroFloor(bx[i], bz[i], Math.max(y0, by[i]) + 1.6); fl.push(f); if (own && f > y0 - 2.2) e = i; else own = false; }
    e = Math.min(n, e + (e ? 1 : 0)); const E1 = SWING.end * n, span = (E1 - e) / n * D; if (span < 8) return null; const w = x => x <= 0 || x >= 1 ? 0 : Math.pow(x, 1.7) * Math.pow(1 - x, 1.9) / .0829, sm = x => { x = clamp01(x); return x * x * (3 - 2 * x); };      // .0829: the top of that curve, so the depth is in metres
    for (const k of SWING.tries) { const deep = k * Math.min(SWING.most, span * SWING.depth); if (deep < 2) break; let good = true; rs[0] = 0; for (let i = 0; i <= n; i++) { const x = (i - e) / (E1 - e); rx[i] = bx[i]; rz[i] = bz[i]; ry[i] = by[i] + (e ? SWING.lift * sm(i / n * D / 2.6) * (1 - sm(x * 1.6)) : 0) - deep * w(x); if (i) rs[i] = rs[i - 1] + hyp(rx[i] - rx[i - 1], ry[i] - ry[i - 1], rz[i] - rz[i - 1]); if (x > .12 && x < .85 && ry[i] < fl[i] + SWING.over) { good = false; break; } }
      if (!good) continue; const len = rs[n]; for (let i = 1; i <= n && good; i++) { if (len - rs[i] < 1.7) break; const x0 = rx[i - 1], q0 = ry[i - 1], z0 = rz[i - 1], x = rx[i] - x0, y = ry[i] - q0, z = rz[i] - z0, l = hyp(x, y, z) || 1e-3, g = hyp(x, z) || 1, late = rs[i] > 1.6; if (late && ry[i] < world.heroFloor(rx[i], rz[i], ry[i] + .9) + (rs[i] < 5 || i <= e ? .05 : .75)) { good = false; break; }
        for (const [o, q] of late ? [[0, .2], [0, 1.6], [1, .9], [-1, .9]] : [[0, .9]]) { const a = x0 - z / g * .6 * o, b = q0 + q, c = z0 + x / g * .6 * o; if (world.blocker(a, b, c, a + x, b + y, c + z) || world.skin.ray(a, b, c, x / l, y / l, z / l, l + .2) < l + .2) { good = false; break; } } }
      if (good) return { len, s: 0, v: Math.max(9, Math.min(24, hyp(P.vx, P.vy, P.vz) + 8)), top: Math.max(RAIL.top[0], Math.min(RAIL.top[1], 20 + len * .62)), stuck: 0, swing: deep }; }
    return null;
  }
  function railFor(P, h) {
    const m = hyp(h[3], h[4]), D = hyp(A.x - P.x, A.z - P.z); let inx = m > .1 && !h[5] ? h[3] / m : (A.x - P.x) / (D || 1), inz = m > .1 && !h[5] ? h[4] / m : (A.z - P.z) / (D || 1); const under = P.y - world.heroFloor(P.x, P.z, P.y), deep = Math.min(15, D * .30) * clamp01((1.7 - (A.y - P.y) / (D + 1)) / 1.1), far = D * .34;
    if (D > SWING.from && Math.abs(A.y - P.y) < D * SWING.flat) for (const veer of [0, D * .14, -D * .14, D * .26, -D * .26]) { const q = swingTry(P, h, inx, inz, D, veer); if (q) return q; }
    for (const veer of [0, far * .5, -far * .5, far, -far]) for (const k of under < 1.5 ? [.8, .45, .15, 0, -.35, -.8] : [.5, .3, 0, -.35, -.8]) { const q = railTry(P, h, inx, inz, D, k * Math.max(deep, 2), veer); if (q) return q; } return null;
  }
  const RP = new THREE.Vector3(), RT = new THREE.Vector3(); function railAt(s) { let i = Math.min(RAIL.n - 1, Math.max(0, s / rail.len * RAIL.n | 0)); while (i > 0 && rs[i] > s) i--; while (i < RAIL.n - 1 && rs[i + 1] < s) i++; const l = rs[i + 1] - rs[i] || 1e-3, u = Math.min(1, (s - rs[i]) / l); RT.set((rx[i + 1] - rx[i]) / l, (ry[i + 1] - ry[i]) / l, (rz[i + 1] - rz[i]) / l); RP.set(rx[i] + (rx[i + 1] - rx[i]) * u, ry[i] + (ry[i + 1] - ry[i]) * u, rz[i] + (rz[i + 1] - rz[i]) * u); }
  function ride(P, h, dt) {      // one frame along the curve: the winch hauls, his weight helps downhill and drags uphill, and he brakes just before the edge
    railAt(rail.s); const left = rail.len - rail.s, cap = Math.min(rail.top, Math.sqrt(RAIL.land * RAIL.land + 2 * RAIL.brake * Math.max(0, left - .6))), a = rail.swing ? 30 - 34 * RT.y : RAIL.accel * (1 - .5 * Math.exp(-t * 7)) - RAIL.weight * RT.y;      // in a swing his own weight does most of it: faster down, slower up
     rail.v = Math.max(9, Math.min(cap, rail.v + a * dt)); rail.s = Math.min(rail.len, rail.s + rail.v * dt); const px = P.x, py = P.y, pz = P.z; railAt(rail.s);
    const W = world.sweep(P, RP.x - P.x, RP.y - P.y, RP.z - P.z, .32, 1.55), off = hyp(P.x - RP.x, P.y - RP.y, P.z - RP.z); rail.stuck = off > .5 ? rail.stuck + dt : 0; P.vx = RT.x * rail.v; P.vy = RT.y * rail.v; P.vz = RT.z * rail.v; P.onWall = false; P.ground = false; L = Math.max(.4, hyp(A.x - P.x, A.y - P.y - 1.6, A.z - P.z)); if (rail.stuck > .12) { rail = null; return false; } return rail.s >= rail.len - .05;
  }
  return {
    get arc() { return arc; }, get rail() { return rail; },
    cable, claw, bends, set hold(v) { hold = v; }, get hold() { return hold; }, get t() { return t; }, get phase() { return phase; }, get taut() { return phase === 1; }, anchor: A,
    fire(P, h) { arc = rail = null; hold = false; kicks = 0; bends.length = 0; phase = 0; t = 0; best = 1e9; idle = 0; A.set(h[0], h[1] + .12, h[2]); hand(P); C.copy(H); tip = C; sx = H.x; sy = H.y; sz = H.z; if (hyp(H.x - P.x, H.y - P.y, H.z - P.z) > 3) H.set(P.x, P.y + 1.5, P.z); C.copy(H); sx = H.x; sy = H.y; sz = H.z; T = Math.max(.1, H.distanceTo(A) / GRAPPLE.hookSpeed); for (let i = 0; i < N; i++) { p[i * 3] = q[i * 3] = H.x; p[i * 3 + 1] = q[i * 3 + 1] = H.y; p[i * 3 + 2] = q[i * 3 + 2] = H.z; } cable.visible = claw.visible = true; },
    release() { if (phase < 3) { phase = 3; loose = .55; tip = null; } },
    // moves P while the grapple is active; returns 'on', 'top' when he stands on the ledge
    step(P, h, dt, w) {
      t += dt; const G = GRAPPLE;
      if (phase === 0) {
        const u = Math.min(1, t / T), d = hyp(A.x - sx, A.y - sy, A.z - sz); C.set(sx + (A.x - sx) * u, sy + (A.y - sy) * u + Math.sin(u * 3.1416) * d * .035, sz + (A.z - sz) * u); if (!P.ground) { P.vy -= G.gravity * .55 * dt; } else { P.vx *= .85; P.vz *= .85; P.vy = 0; } hitWall(P, world.sweep(P, P.vx * dt, P.vy * dt, P.vz * dt, .36, 1.6), dt);
        if (u >= 1) { phase = 1; t = 0; C.copy(A); bends.length = 0; bends.push(A.clone()); L0 = L = hyp(A.x - P.x, A.y - P.y - 1.6, A.z - P.z); rate = G.start; pull = false; P.vx *= .55; P.vy *= .4; P.vz *= .55; slack = !P.ground && P.y - world.heroFloor(P.x, P.z, P.y) > 2.8 ? SLACK.time : 0; if (slack) P.vy = Math.min(P.vy, 0); for (let i = 1; i < N - 1; i++) q[i * 3 + 1] -= Math.sin(i * 1.3) * .12; hum = 0; fx.bite(A); }
      } else if (phase === 1) {
        if (slack > 0 && !hold) { slack -= dt; P.vy -= SLACK.gravity * dt; hitWall(P, world.sweep(P, P.vx * dt, P.vy * dt, P.vz * dt, .36, 1.6), dt); P.ground = false; P.sp = hyp(P.vx, P.vy, P.vz); if (P.y - world.heroFloor(P.x, P.z, P.y) < 1.2) slack = 0; return 'on'; }
        if (rail && hold) rail = null; if (rail) { const done = ride(P, h, dt); P.sp = hyp(P.vx, P.vy, P.vz); P.reel = clamp01(1 - L / L0); if (done) { phase = 2; t = .3; idle = 0; side = 1.35; over = Math.abs(world.heroFloor(P.x, P.z, P.y + .3) - h[1]) < 1.7; if (!over) t = 0; best = 1e9; fx.top(); } return 'on'; }
        let V = bends[bends.length - 1]; const flatA = hyp(A.x - P.x, A.z - P.z), under = P.y - world.heroFloor(P.x, P.z, P.y), rise = A.y - P.y;
        // how much of a swing there is room for: far across, not steeply up, open air below
        let sway = clamp01((flatA - 8) / 12) * clamp01((under - 2) / 7) * clamp01((1.5 - rise / Math.max(1, flatA)) / .5); if (hold) sway = Math.max(sway, clamp01((under - 1) / 5));
        if (!pull) { if (!hold && (rail = railFor(P, h))) { pull = true; P.jolt = 1; P.ground = false; L0 = Math.max(L0, 1); for (let i = 1; i < N - 1; i++) q[i * 3 + 1] -= Math.sin(i * 1.7) * .16; hum = 0; fx.jerk(); return 'on'; } if (t < .05) { P.jolt = 1; P.sp = 0; return 'on'; }                       // the line loads up, then snatches him off his feet
          pull = true; const l = hyp(A.x - P.x, A.y - P.y - 1.6, A.z - P.z) || 1, far = flatA > 14 && rise < flatA; P.vx += (A.x - P.x) / l * G.snatch; P.vy += far ? 6.5 : rise / l * G.snatch + 2.5; P.vz += (A.z - P.z) / l * G.snatch; if (P.ground || under < 1) P.vy = Math.max(P.vy, 9.5); if (!hold) plan(P); if (arc) { const k = Math.min(17, arc.D * .34); P.vx += arc.dx * k; P.vz += arc.dz * k; P.vy = Math.min(P.vy, under < 2 ? 6 : 1.5); } P.ground = false; rate = G.snatch; for (let i = 1; i < N - 1; i++) q[i * 3 + 1] -= Math.sin(i * 1.7) * .16; hum = 0; fx.jerk(); }
        // how long the rope has to be here for him to be on the curve; the rest is left to gravity
        let follow = null; if (arc && (hold || flatA < 4.5)) arc = null; if (arc) { const u = ((P.x - arc.x) * arc.dx + (P.z - arc.z) * arc.dz) / arc.D; arc.slow = u > .55 && hyp(P.vx, P.vy, P.vz) < 7 ? arc.slow + dt : 0; if (u > .93 || arc.slow > .15 || (arc.bent = bends.length > 1 ? (arc.bent || 0) + dt : 0) > .30 || idle > .3) arc = null; else { const v = Math.max(0, u + (P.vx * arc.dx + P.vz * arc.dz) * dt * 2 / arc.D); follow = Math.max(0, Math.min(G.winchTop, (L - hyp(A.x - P.x, A.y - AY(v) - 1.6, A.z - P.z)) * 9)); sway = 1; } }
        const want = follow !== null ? follow : hold ? (under < 6 ? 12 : 1.5) : G.winchTop + (G.swingReel - G.winchTop) * sway; if (follow !== null) rate = Math.max(follow, Math.min(rate, follow + 130 * dt)); else rate += Math.max(-170 * dt, Math.min(G.winchPull * (1 - .55 * Math.exp(-t * 5)) * dt, want - rate)); L = Math.max(.4, L - rate * dt * (1 + .16 * Math.sin(t * 34) * Math.exp(-t * 5)));
        P.vy -= (G.gravity + (G.swingGravity - G.gravity) * sway) * dt; if (w) { P.vx += w.x * G.steer * dt; P.vz += w.z * G.steer * dt; } const k = Math.exp(-G.drag * dt); P.vx *= k; P.vy *= k; P.vz *= k; if (!w || hold) dodge(P, dt, flatA); else dodge(P, dt * .6, flatA);
        // he never drags his boots: with the street (or the next roof) coming up, the winch bites and lifts him first
        { const v = hyp(P.vx, P.vz), f0 = Math.max(world.heroFloor(P.x, P.z, P.y), v > 3 ? world.heroFloor(P.x + P.vx * .22, P.z + P.vz * .22, P.y + .6) : -99), dip = P.y - f0 + Math.min(0, P.vy) * .34; if (dip < G.clear) { const k = clamp01((G.clear - dip) / G.clear); P.vy += (P.vy < 0 ? 95 : 42) * k * dt; rate = Math.max(rate, G.winchTop * .6 * k); if (P.y - f0 < 1 && P.vy < 3.5) P.vy = 3.5; } }
        { const s = hyp(P.vx, P.vy, P.vz); if (s > G.top) { const k = G.top / s; P.vx *= k; P.vy *= k; P.vz *= k; } } let nx = P.x + P.vx * dt, ny = P.y + P.vy * dt, nz = P.z + P.vz * dt, x = nx - V.x, y = ny + 1.6 - V.y, z = nz - V.z, d = hyp(x, y, z) || 1e-3;
        if (d > L) { x /= d; y /= d; z /= d; const f = Math.min(d - L, (rate + 9) * dt + .12); L = d - f; nx -= x * f; ny -= y * f; nz -= z * f; const v = P.vx * x + P.vy * y + P.vz * z, need = -rate; if (v > need) { P.vx += x * (need - v); P.vy += y * (need - v); P.vz += z * (need - v); } }
        const W = world.sweep(P, nx - P.x, ny - P.y, nz - P.z, .38, 1.6); hitWall(P, W, dt); const fl = world.heroFloor(P.x, P.z, P.y); if (P.y < fl) P.y = fl; if (P.y <= fl && P.vy < 0) P.vy = 0;
        wrap(P); V = bends[bends.length - 1]; d = hyp(P.x - V.x, P.y + 1.6 - V.y, P.z - V.z);
        const all = d + rest(), dA = hyp(P.x - h[0], P.y - h[1], P.z - h[2]); if (hold) { idle = 0; best = 1e9; } else if (all < best - .2) { best = all; idle = 0; } else if (t > .6) idle += dt * (1 - sway * .7);
        if (!hold && (dA < 2.3 || (P.y > h[1] - .5 && flatA < 2.4))) { phase = 2; t = 0; idle = 0; side = 1.35 + (h[7] || 0); over = false; best = 1e9; fx.top(); }
        else if (idle > .55) { idle = 0; best = 1e9; if (dA < 6 || flatA < 5 && rise > 0 && dA < 14) { phase = 2; t = 0; side = 1.6 + (h[7] || 0); over = false; fx.top(); } else if (++kicks > 4) { this.release(); return 'slip'; } else { const a = W.on ? [W.nx, W.nz] : [(P.x - A.x) / (flatA || 1), (P.z - A.z) / (flatA || 1)], s = kicks % 2 ? 1 : -1; P.vx += a[0] * 9 - a[1] * 7 * s; P.vz += a[1] * 9 + a[0] * 7 * s; P.vy += 7; } }      // caught on something: kick off sideways and try again
      } else if (phase === 2) {                    // over the edge: up the outside of the wall first, then in. Swept, so never through it
        const m = hyp(h[3], h[4]); let ix = m ? h[3] / m : h[0] - P.x, iz = m ? h[4] / m : h[2] - P.z; if (!m) { const l = hyp(ix, iz) || 1; ix /= l; iz /= l; } const tx = h[0] + h[3], tz = h[2] + h[4], o = side + (m ? 0 : .2), peak = h[1] + (h[5] ? .3 : 1.05), up = !over && P.y < peak, gx = up ? h[0] - ix * o : tx, gz = up ? h[2] - iz * o : tz, dx = gx - P.x, dz = gz - P.z, l = hyp(dx, dz), s = Math.min(l, (up ? 14 : 13) * dt), rising = up ? Math.min(peak + .03 - P.y, (l > 2.5 ? 8 : 18) * dt) : 0; if (!up) over = true;
        const y = P.y, W = world.sweep(P, l > .001 ? dx / l * s : 0, rising, l > .001 ? dz / l * s : 0, .34, 1.5); P.vx = P.vz = 0; P.vy = up ? 8 : 0; P.onWall = up; if (W.ceil || (up && P.y - y < .2 * rising)) { idle += dt; if (idle > .12) { idle = 0; side += .5; } }
        if (!up && (l < .12 || (W.on && t > .5)) && Math.abs(world.heroFloor(P.x, P.z, P.y) - h[1]) < 1.7) { if (l < .12 && h[5]) { P.x = tx; P.z = tz; } this.release(); return 'top'; } if (t > 2.6) { this.release(); return 'slip'; }
      }
      P.sp = hyp(P.vx, P.vy, P.vz); P.reel = clamp01(1 - (L + rest()) / L0); return 'on';
    },
    draw(P, dt, cam) {
      if (phase === 3) { loose -= dt; if (loose <= 0) { cable.visible = claw.visible = false; return; } } if (!cable.visible) return; const d = hyp((tip || C).x - P.pts[24], (tip || C).y - P.pts[25], (tip || C).z - P.pts[26]); settle(P, Math.min(dt, .033), phase === 0 ? d * 1.05 + .3 : phase === 3 ? Math.max(.5, loose * 14) : d * 1.002);
      // a smooth curve through the simulated points, humming after every jolt, with three strands wound round each other
      hum += dt; const ring = phase === 1 ? Math.exp(-hum * 2.6) * .16 + Math.min(.02, P.sp * .0006) : 0; let ox = 0, oy = 1, oz = 0; const c3 = (a, b, c, d, u) => .5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u), G = (f, o) => { const i = Math.min(N - 2, f | 0), u = f - i, a = Math.max(0, i - 1) * 3, b = i * 3, c = b + 3, d2 = Math.min(N - 1, i + 2) * 3; return o.set(c3(p[a], p[b], p[c], p[d2], u), c3(p[a + 1], p[b + 1], p[c + 1], p[d2 + 1], u), c3(p[a + 2], p[b + 2], p[c + 2], p[d2 + 2], u)); };
      for (let i = 0; i < RN; i++) { const w = i / (RN - 1), f = w * (N - 1); G(Math.max(0, f - .3), H); G(Math.min(N - 1, f + .3), D); D.sub(H); if (D.lengthSq() < 1e-10) D.set(0, 1, 0); D.normalize(); if (!i) { Math.abs(D.y) < .9 ? (ox = 0, oy = 1, oz = 0) : (ox = 1, oy = 0, oz = 0); } G(f, H);
        { const g = ox * D.x + oy * D.y + oz * D.z; ox -= D.x * g; oy -= D.y * g; oz -= D.z * g; const l = hyp(ox, oy, oz) || 1; ox /= l; oy /= l; oz /= l; } const bx = oy * D.z - oz * D.y, by = oz * D.x - ox * D.z, bz = ox * D.y - oy * D.x; if (ring) { const a = ring * Math.sin(w * 3.1416) * Math.sin(w * 15.7 - hum * 46), b = ring * .6 * Math.sin(w * 3.1416) * Math.sin(w * 22 + hum * 39); H.x += ox * a + bx * b; H.y += oy * a + by * b; H.z += oz * a + bz * b; }
        const l = hyp(cam.x - H.x, cam.y - H.y, cam.z - H.z), r = Math.max(.017, l * .0011); for (let e = 0; e < K; e++) { const a = e / (K - 1) * 6.28319, h = Math.cos(a * 3 + i * .9), rr = r * (.86 + .22 * h), s = Math.sin(a), c = Math.cos(a), t = .5 * Math.sin(a * 3 + i * .9), nx = ox * c + bx * s, ny = oy * c + by * s, nz = oz * c + bz * s, o = (i * K + e) * 3; rib[o] = H.x + nx * rr; rib[o + 1] = H.y + ny * rr; rib[o + 2] = H.z + nz * rr; nrm[o] = nx + t * (bx * c - ox * s); nrm[o + 1] = ny + t * (by * c - oy * s); nrm[o + 2] = nz + t * (bz * c - oz * s); } } g.attributes.normal.needsUpdate = true; g.attributes.position.needsUpdate = true;
      const e = (N - 1) * 3; claw.position.set(p[e], p[e + 1], p[e + 2]); D.set(p[e] - p[e - 3], p[e + 1] - p[e - 2], p[e + 2] - p[e - 1]).normalize(); if (D.lengthSq() > .5) claw.quaternion.setFromUnitVectors(UP, D);
    }
  };
}
