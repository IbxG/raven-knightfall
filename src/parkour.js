// The leap of faith from marked towers.
//
//   raven perch (E)       -> spring out -> fall head first -> wings open 18 m up -> curve out along the street -> glide
'use strict';

const LEAP = { height: 34, radius: 15, level: 3.6, gravity: 23, top: 47, most: 14, apart: 75 };

function makeParkour(world, scene) {
  let go, face, slowmo, hint, Snd, cape;      // handed over by game.js once everything exists
  // ---------- which towers ----------
  const spots = [], X0 = a => a * PITCH + 23, near = v => Math.round((v - 23) / PITCH), clear = (x, y, z, dx, dy, dz, l) => world.eye(x, y, z, dx, dy, dz, l) >= l - .05;
  function test(h) {
    const m = hyp(h[3], h[4]); let ox = h[5] ? Math.sin(h[6]) : m ? -h[3] / m : 0, oz = h[5] ? Math.cos(h[6]) : m ? -h[4] / m : 0; if (Math.max(Math.abs(ox), Math.abs(oz)) < .7) return null; const ax = Math.abs(ox) > Math.abs(oz), s = Math.sign(ax ? ox : oz), v = ax ? h[0] : h[2], a = near(v), C = [a - 1, a, a + 1].map(X0).filter(c => (c - v) * s > 2.6 && (c - v) * s < 15)[0]; if (C === undefined) return null;
    const cx = ax ? C : h[0], cz = ax ? h[2] : C, l = Math.abs(C - v), y = h[1]; if (LAND.paved(cx, cz) < 6) return null; const g = world.floorAt(cx, cz, 1); if (y - g < LEAP.height) return null;
    for (const o of [-1.1, 0, 1.1]) { const x = h[0] + (ax ? s * .5 : o), z = h[2] + (ax ? o : s * .5); if (!clear(x, y + 1.7, z, ax ? s : 0, 0, ax ? 0 : s, l)) return null; for (const e of [-1.6, 0, 1.6]) if (!clear(cx + (ax ? e : o * 1.6), y + 1.6, cz + (ax ? o * 1.6 : e), 0, -1, 0, y - g + .6)) return null; }
    let best = null, far = 58; for (const d of [1, -1]) { const dx = ax ? 0 : d, dz = ax ? d : 0; let L = 170; for (const o of [-2.3, 0, 2.3]) for (const Y of [2.6, 4.4, 7]) L = Math.min(L, world.ray(cx + (ax ? o : 0), g + Y, cz + (ax ? 0 : o), dx, 0, dz, 170)); for (let t = 10; t < L; t += 8) if (LAND.paved(cx + dx * t, cz + dz * t) < 4) L = t; for (let t = 0; t < 18 && L > far; t += 3) if (!clear(cx + dx * t, g + LEAP.level + LEAP.radius, cz + dz * t, 0, -1, 0, LEAP.radius)) L = 0; if (L > far) { far = L; best = [dx, dz]; } }
    return best && { x: h[0], y, z: h[2], ox: ax ? s : 0, oz: ax ? 0 : s, cx, cz, g, dx: best[0], dz: best[1], len: far, h, away: 0 };
  }
  { const S = world.sites.start, L = world.hooks.filter(h => h[1] > LEAP.height && Math.abs(h[0]) < 520 && Math.abs(h[2]) < 520).map(h => [h[1] + (h[5] ? 14 : 0) + (hyp(h[0] - S.x, h[2] - S.z) < 14 ? 500 : 0), h]).sort((a, b) => b[0] - a[0]); for (const [, h] of L) { if (spots.length >= LEAP.most) break; if (spots.some(s => hyp(s.x - h[0], s.z - h[2]) < LEAP.apart)) continue; const s = test(h); if (s) spots.push(s); } }

  // ---------- two ravens sit on every one of them, and scatter when he jumps ----------
  const S = new Sculpt(), ink = { c: [.012, .013, .017], m: 0, r: .55 }; S.tube([[0, .10, -.20], [0, .13, -.08], [0, .17, .03], [0, .235, .10], [0, .26, .145], [0, .25, .185], [0, .235, .25]], [.012, .055, .068, .044, .042, .022, .003], ink, 0, 10); S.tube([[0, .12, -.14], [0, .085, -.36]], [.035, .02], ink, 0, 6, .3); for (const s of [-1, 1]) S.tube([[s * .025, .1, 0], [s * .03, 0, .02]], [.007, .005], ink, 0, 5);
  const wg = new THREE.BufferGeometry(); { const p = [], n = [], ix = []; for (let i = 0; i <= 8; i++) { const u = i / 8, w = .19 * (1 - u * .55), sweep = -.10 * u * u, tip = i % 2 ? -.035 : 0; p.push(u * .46, .02 * Math.sin(u * 3), .06 * (1 - u) + sweep, u * .46, 0, -w + sweep + tip); n.push(0, 1, 0, 0, 1, 0); if (i) { const k = i * 2; ix.push(k - 2, k - 1, k, k, k - 1, k + 1); } } wg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); wg.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); wg.setIndex(ix); }
  const mat = new THREE.MeshStandardMaterial({ color: 0x14151b, roughness: .5, side: THREE.DoubleSide }), NB = Math.max(1, spots.length * 2), body = new THREE.InstancedMesh(S.build(), mat, NB), wing = new THREE.InstancedMesh(wg, mat, NB * 2), birds = spots.flatMap((s, i) => [-1, 1].map(k => ({ s, k, ph: i * 1.7 + k, t: -1 }))), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), v = new THREE.Vector3(), one = new THREE.Vector3(1.25, 1.25, 1.25), flip = new THREE.Vector3(-1.25, 1.25, 1.25); for (const m of [body, wing]) { m.frustumCulled = false; m.count = 0; scene.add(m); }
  function flock(dt, t, cam) {
    let n = 0, w = 0; for (const b of birds) { const s = b.s, sx = -s.oz, sz = s.ox; if (hyp(s.x - cam.x, s.y - cam.y, s.z - cam.z) > 160) { if (b.t >= 0) b.t += dt; if (b.t > 40) b.t = -1; continue; } let x = s.x + sx * b.k * 1.05 + s.ox * .12, y = s.y + .02, z = s.z + sz * b.k * 1.05 + s.oz * .12, yaw = Math.atan2(s.ox, s.oz) + b.k * .5 + Math.sin(t * .7 + b.ph) * .5, open = 0, nod = Math.max(0, Math.sin(t * 2.3 + b.ph * 3)) ** 8 * .5; const f = world.floorAt(x, z, y + .5); if (Math.abs(f - y) < .7) y = f + .01;
      if (b.t >= 0) { b.t += dt; const u = b.t; x += (s.ox * 7 + sx * b.k * 5) * u; z += (s.oz * 7 + sz * b.k * 5) * u; y += 2.4 * u + Math.sin(u * 3 + b.ph) * .4; yaw = Math.atan2(s.ox * 7 + sx * b.k * 5, s.oz * 7 + sz * b.k * 5); open = 1; nod = 0; if (u > 9) { if (u > 40) b.t = -1; continue; } }
      body.setMatrixAt(n++, M.compose(v.set(x, y, z), Q.setFromEuler(E.set(nod - open * .1, yaw, 0)), one)); const c = Math.cos(yaw), q = Math.sin(yaw), a = open ? Math.sin(b.t * 17 + b.ph) * .8 : -1.42; for (const k of [1, -1]) wing.setMatrixAt(w++, M.compose(v.set(x + c * .06 * k, y + .23, z - q * .06 * k), Q.setFromEuler(E.set(open ? 0 : .25, yaw, a * k)), k > 0 ? one : flip)); } body.count = n; wing.count = w; body.instanceMatrix.needsUpdate = wing.instanceMatrix.needsUpdate = true;
  }
  const api = { use(o) { ({ go, face, slowmo, hint, Snd, cape } = o); }, spots, step: flock, at: P => P.ground && P.y > 20 ? spots.find(s => hyp(s.x - P.x, s.z - P.z) < 2.9 && Math.abs(s.y - P.y) < 1.7) : null };

  // ---------- the leap ----------
  api.jump = (P, V, s) => { go('leap', { leap: s, ph: 0, wings: 0, tuckK: 1, ax: P.x, ay: P.y, az: P.z, lean: 0, load: 1, bank: 0, turn: null }); P.crouch = false; P.vx = P.vy = P.vz = 0; P.ground = false; P.safe = 9; V.turn = null; for (const b of birds) if (b.s === s) b.t = 0; Snd.play('flap'); };
  api.leap = (P, V, dt) => {
    const s = P.leap; P.sp = hyp(P.vx, P.vy, P.vz); face(P.ph < 2 ? Math.atan2(s.ox, s.oz) : Math.atan2(s.dx, s.dz), 1 - Math.exp(-dt * (P.ph < 2 ? 9 : 14)));
    if (P.ph === 0) { Pose.crouch(P, 0); if (P.t > .3) { P.ph = 1; P.t = 0; P.vy = 6.4; Snd.play('whoosh'); } return; }
    if (P.ph === 1) { const T = 1.15, u = Math.min(1, P.t / T), e = u * (2 - u), x = P.x, z = P.z; P.x = P.ax + (s.cx - P.ax) * e; P.z = P.az + (s.cz - P.az) * e; P.vx = (P.x - x) / dt; P.vz = (P.z - z) / dt; P.vy = Math.max(-LEAP.top, P.vy - LEAP.gravity * dt); P.y += P.vy * dt; Pose.glide(P, true, 0); P.wings = Math.max(0, .9 * (1 - P.t * 2.6)); P.tuckK = 1;
      if (P.y < s.g + LEAP.level + LEAP.radius && P.vy < 0) { P.ph = 2; P.t = 0; P.arc = 0; P.v = -P.vy; P.x = s.cx; P.z = s.cz; Snd.play('flap'); Snd.play('jerk'); cape.spread(1.4); slowmo(.42, .5); V.punch = 6; } return; }
    P.v += (34 - P.v) * Math.min(1, dt * 2.2); P.arc = Math.min(1.5708, P.arc + P.v / LEAP.radius * dt); P.wings = Math.min(1, P.wings + dt * 7); P.tuckK = 1 - P.wings; const S1 = Math.sin(P.arc), C1 = Math.cos(P.arc); P.y = s.g + LEAP.level + LEAP.radius * (1 - S1); P.x = s.cx + s.dx * LEAP.radius * (1 - C1); P.z = s.cz + s.dz * LEAP.radius * (1 - C1); P.vx = s.dx * P.v * S1; P.vz = s.dz * P.v * S1; P.vy = -P.v * C1; P.load = 2.2; Pose.glide(P, false, 0);
    if (P.arc >= 1.5707) { P.vy = 0; go('glide', { opened: true, fresh2: false, auto: 4, tuckK: 0, lean: 0, sp: P.v }); P.safe = 1; V.yaw = Math.atan2(s.dx, s.dz); V.pitch = .27; hint('Hold Space to keep gliding down the street, or let him land.'); }
  };

  return api;
}
