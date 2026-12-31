// Cars: motor cars of the thirties, forties and fifties with their own colour, relief, roughness and metal maps, and the drivers in them.
// Parked cars and live traffic share the same instanced meshes, so a whole street costs a few draw calls.
//
// Driving: every street of the island is a two-way road and every crossing a junction. A driver keeps right, follows
// the car in front, stops at red, waits for a free junction and room behind it, picks a way out, indicates and turns.
// People in the road make him brake, honk, then steer round. Only streets near the player are populated: a car that
// falls far behind is set down again on another street out of sight, so a hundred cars are enough for the whole town.
'use strict';

const TRAFFIC = {
  green: 10, side: 1.2, space: 6.3, count: [44, 64, 84, 104], reach: 235, top: [8, 13.5], turn: 5.2, accel: 4.2, brake: 12, closed: new Set(),
  // side: middle of a lane from the middle of the road. Parked cars stand at 3.52 (props.js): even two of the widest pass with a hand to spare. space: between the middles of two cars in a queue, a little more than the longest car
  H: [[1, 0], [0, 1], [-1, 0], [0, -1]], YAW: [Math.PI / 2, 0, -Math.PI / 2, Math.PI],      // 0 east, 1 south, 2 west, 3 north
  street(k, a, b) { return (k === 'x' ? isLand(a, b) && isLand(a, b + 1) : isLand(a, b) && isLand(a + 1, b)); },
  // can one drive from crossing (a, b) in direction d?
  open(a, b, d) { const [k, i, j] = d === 0 ? ['x', a + 1, b] : d === 2 ? ['x', a, b] : d === 1 ? ['z', a, b + 1] : ['z', a, b]; return TRAFFIC.street(k, i, j) && !(k === 'x' && j === -1) && !TRAFFIC.closed.has(k + i + ',' + j); },
  exits(a, b) { return [0, 1, 2, 3].filter(d => TRAFFIC.open(a, b, d)); },
  signal(a, b) { return ((a + b * 2) % 3 + 3) % 3 === 0 && TRAFFIC.exits(a, b).length === 4; },      // the bigger crossings have lights
  phase(a, b, t) { const u = t + (a * 3 + b * 5) % 4 * 2.5, g = TRAFFIC.green; return { go: Math.floor(u / g) % 2 ? 0 : 1, amber: u % g > g - 2.4 }; }      // go: 0 east-west, 1 north-south
};

// Paint from the game's own palette: night blues, harbour teals, gunmetal and soot, a little oxblood and bone, and only now
// and then the ember of the signs. Taxis wear the amber of the lamps, police keep their livery.
const PAINTS = [[[.016, .038, .070], 5], [[.028, .062, .098], 4], [[.012, .070, .076], 4], [[.030, .105, .105], 2], [[.060, .070, .080], 4], [[.013, .015, .019], 5], [[.115, .130, .140], 2], [[.095, .014, .014], 2.5], [[.230, .225, .200], 1.5], [[.046, .022, .062], 1.2], [[.260, .060, .018], .8]], AMBER = [.40, .175, .022];
function carPaint(R, kind) { if (kind === 'taxi') return AMBER; let t = R() * PAINTS.reduce((a, p) => a + p[1], 0), c = PAINTS[0][0]; for (const [q, w] of PAINTS) if ((t -= w) <= 0) { c = q; break; } const k = .85 + R() * .3; return c.map(v => v * k); }
function makeCars(scene, world, parked, seed) {
  // CC0 models from Mint (see autos/LICENSE.txt), 1930s to 1950s. ref: brightness of the paint in the picture, so it can be
  // dyed; lamps: half distance, height and radius of the head lamps, then of the tail lamps, measured on each model. How far
  // forward the glass lies is read from the model itself while loading, so the light always starts at the lens
  const KIND = {
    saloon30: { lamps: [.456, 1.123, .15, .80, .80, .06] }, limo: { lamps: [.42, 1.09, .145, .84, .73, .06] }, stream: { lamps: [.54, .694, .10, .51, .594, .045] }, deco: { ref: .0503, lamps: [.38, .90, .125, .72, .62, .055] },
    saloon40: { ref: .0669, lamps: [.64, .893, .12, .66, .816, .055] }, saloon50: { ref: .256, lamps: [.76, .962, .12, .84, .916, .07] }, coupe50: { lamps: [.75, .816, .11, .83, .87, .06] }, panel: { ref: .2612, lamps: [.72, .893, .11, .66, .61, .055] },
    truck: { ref: .0507, lamps: [.41, 1.10, .135, .73, .69, .06] }, tow: { lamps: [.76, 1.0, .10, .80, .70, .06] }, rust: { dead: true, lamps: [.76, 1.0, .10, .65, .58, .05] }, taxi: { file: 'saloon40', ref: .0669, lamps: [.64, .893, .12, .66, .816, .055] }, police: { lamps: [.65, .90, .12, .72, .75, .055] }, coach: { ref: .0848, lamps: [1.03, 1.40, .18, .95, 1.0, .08] }
  };
  const PR = makeRng(seed * 7 + 3), R = makeRng(seed), rr = (a, b) => a + (b - a) * R(), kinds = {}, names = Object.keys(KIND), common = ['saloon40', 'saloon30', 'taxi', 'deco', 'panel', 'saloon50', 'coupe50', 'saloon40', 'truck', 'limo', 'stream', 'saloon30', 'taxi', 'tow'], moving = [], load = new THREE.TextureLoader(), texs = {}; let ready = false;
  const tex = (n, srgb) => { if (texs[n]) return texs[n]; const t = texs[n] = load.load(asset('autos/' + (LITE ? 's/' : '') + n + '.webp')); t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; cars.textures.push(t); const kind = n.slice(-1), from = l => 'autos/' + (l < 1 ? 's/' : kind === 'c' && l > 1 || kind === 'n' && l > 2 ? 'h/' : '') + n + '.webp'; let has = LITE ? 'autos/s/' + n + '.webp' : 'autos/' + n + '.webp'; TEX.on(l => { const u = from(l); if (u === has) return; has = u; return swapImage(t, u); }, LITE ? 0 : 1); return t; };
  const cars = { honk() {}, rush() {}, smoke() {}, news() {}, textures: [], meshes: [], moving, size: n => kinds[n] ? kinds[n].size : [1.9, 1.6, 4.7], get ready() { return ready; }, step, near };

  const files = {}, file = n => files[n] || (files[n] = fetch(asset(`autos/${n}.json`)).then(r => r.json()).then(d => {
    const at = (k, a, w) => new THREE.BufferAttribute(a, w, k !== 'position'), n16 = unpack(d.p, Int16Array), pos = at('position', Float32Array.from(n16, v => v / 5000), 3), nor = at('normal', unpack(d.n, Int8Array), 3), uv = at('uv', unpack(d.u, Uint16Array), 2);
    return { size: d.size, lod: [d.i, d.m, d.l].map(q => { const g = new THREE.BufferGeometry(); g.setAttribute('position', pos); g.setAttribute('normal', nor); g.setAttribute('uv', uv); g.setIndex(new THREE.BufferAttribute(unpack(q, Uint16Array), 1)); return g; }) };
  }));
  Promise.all(names.map(n => file(KIND[n].file || n).then(D => {
    const K = KIND[n], src = K.file || n, um = { uRef: { value: K.ref || 0 }, uHL: { value: new THREE.Vector4() }, uTL: { value: new THREE.Vector4() } }, m = new THREE.MeshStandardMaterial({ map: tex(src + '_c', true), normalMap: tex(src + '_n'), roughnessMap: tex(src + '_m'), metalnessMap: tex(src + '_m'), roughness: 1, metalness: 1, envMapIntensity: .75 });
    m.onBeforeCompile = s => { receiveShadows(s); Object.assign(s.uniforms, um); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 lit; varying vec3 vObj; varying vec2 vLit;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj=position; vLit=lit;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uRef; uniform vec4 uHL, uTL; varying vec3 vObj; varying vec2 vLit;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float h=length(vec2(abs(vObj.x)-uHL.x,vObj.y-uHL.y))/uHL.z, t=length(vec2(abs(vObj.x)-uTL.x,vObj.y-uTL.y))/uTL.z, a=.012+fwidth(h);      // the glass itself: a bright bulb behind ribbed glass, and a small red lens
        if(vObj.z>uHL.w-.30&&h<1.2) totalEmissiveRadiance+=vec3(1.,.88,.66)*vLit.x*smoothstep(1.+a,.92-a,h)*(.75+5.*exp(-h*h*5.)+.25*sin(vObj.x*210.));
        if(vObj.z<-uTL.w+.22&&t<1.4) totalEmissiveRadiance+=vec3(1.,.045,.02)*vLit.y*smoothstep(1.15,.8,t)*(.6+1.6*exp(-t*t*3.)); }`).replace('#include <color_fragment>', 'float pk=uRef>0.?smoothstep(.3,.7,texture2D(roughnessMap,vMapUv).r):0.; { float l=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722))/max(uRef,.01); diffuseColor.rgb=mix(diffuseColor.rgb*.62,vColor*clamp(l,.18,1.9),pk); }').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor*.82,.16,1.);'); }; m.customProgramCacheKey = () => 'auto';
    const L = K.lamps, P0 = D.lod[0].attributes.position, face = (x, y, r, k) => { let z = 0; for (let i = 0; i < P0.count; i++) if (hyp(Math.abs(P0.getX(i)) - x, P0.getY(i) - y) < r && P0.getZ(i) * k > z) z = P0.getZ(i) * k; return z || D.size[2] / 2; }; K.hz = face(L[0], L[1], L[2], 1); K.tz = face(L[3], L[4], Math.max(L[5], .09), -1); um.uHL.value.set(L[0], L[1], L[2], K.hz); um.uTL.value.set(L[3], L[4], L[5], K.tz);
    const put = (g0, k) => { k = Math.ceil(k * DETAIL.room); const g = new THREE.BufferGeometry(); for (const n in g0.attributes) g.setAttribute(n, g0.attributes[n]); g.setIndex(g0.index); g.setAttribute('lit', new THREE.InstancedBufferAttribute(new Float32Array(k * 2), 2).setUsage(THREE.DynamicDrawUsage)); const mesh = new THREE.InstancedMesh(g, m, k); mesh.count = 0; mesh.userData.reach = []; mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(k * 3).fill(.2), 3).setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.layers.enable(1); mesh.layers.enable(2); scene.add(mesh); cars.meshes.push(mesh); return mesh; };
    kinds[n] = { size: D.size, max: 40, tiers: [[put(D.lod[0], 2), 11, 3], [put(D.lod[1], 4), 24, 6], [put(D.lod[2], 34), 1e4, 57]] };
  }))).then(() => { ready = true; }).catch(e => console.warn('cars', e));

  for (const b of world.buses) parked.push({ x: b[0], y: b[1], z: b[2], yaw: b[3], p: 0, r: 0, kind: 'coach' });      // period coaches in the station bays
  parked.forEach(p => { p.kind = p.kind || (p.wreck ? 'rust' : common[R() * common.length | 0]); p.tint = carPaint(PR, p.kind); }); for (const c of world.skyway.cars) c.tint = carPaint(PR, c.kind);

  // beams in the wet air, pools on the road, and the taxi roof sign
  const glow = (geo, max, frag, vert, vars) => { const m = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: U, vertexShader: vert ? WARP + 'uniform vec3 uCam; varying vec2 v; varying vec3 w; ' + vert : WARP + 'varying vec2 v; varying vec3 w; void main(){ v=uv; vec4 q=instanceMatrix*vec4(position,1.); w=q.xyz; gl_Position=projectionMatrix*viewMatrix*vec4(warpI(q.xyz,instanceMatrix[3].xyz,instanceMatrix[2].xyz),1.); }', fragmentShader: GLSL + 'varying vec2 v; varying vec3 w; ' + (vars || (vert ? 'varying float vF, vG; ' : '')) + 'void main(){ ' + frag + ' }' }), max); m.count = 0; m.frustumCulled = false; m.renderOrder = 2; scene.add(m); return m; };
  // Light on the road from cars that are not among the six nearest: the very same beam (headOne in gfx.js), only without
  // shadows and only on the road. While a car joins or leaves the six, one fades out as the other fades in.
  const poolG = new THREE.PlaneGeometry(24, 34, 4, 8).rotateX(-Math.PI / 2).translate(0, .04, 17); poolG.setAttribute('lens', new THREE.InstancedBufferAttribute(new Float32Array(600), 4).setUsage(THREE.DynamicDrawUsage));
  const pools = glow(poolG, 150, 'float k=headOne(vec3(w.x,vP.y-vL.x,w.z),vec3(0.,1.,0.),vP,vD); if(k<.0006) discard; gl_FragColor=vec4(BEAM*k*.20*(.55+.9*texture(tN,w.xz*.31).r)*exp(-distance(w,uCam)*.004),1.);', 'attribute vec4 lens; flat varying vec4 vP, vD, vL; void main(){ v=uv; vL=lens; vec4 q=instanceMatrix*vec4(position,1.); w=q.xyz; vec3 o=instanceMatrix[3].xyz; vP=vec4(o.x,o.y+lens.x,o.z,lens.z); vD=vec4(normalize(instanceMatrix[2].xz),lens.y,0.); gl_Position=projectionMatrix*viewMatrix*vec4(warpI(q.xyz,o,instanceMatrix[2].xyz),1.); }', 'flat varying vec4 vP, vD, vL; ');
  const tails = glow(new THREE.PlaneGeometry(7, 7).rotateX(-Math.PI / 2).translate(0, .05, -2.3), 150, 'vec2 q=vec2((v.x-.5)*7.,v.y*7.-1.2); float a=exp(-(q.x*q.x*.32+q.y*q.y*.20))*smoothstep(0.,.18,v.y)*smoothstep(0.,.2,v.x)*smoothstep(1.,.8,v.x)*smoothstep(1.,.6,v.y); gl_FragColor=vec4(vec3(1.,.06,.03)*a*.055*(.6+.7*texture(tN,w.xz*.31).g),1.);');
  // the beam in the wet air: a sheet that always turns its face to the camera round the beam's own axis, brightest along
  // the middle and gone long before its rim, so there is no edge to see; it thins out when looked at end on
  const beams = glow(new THREE.PlaneGeometry(2, 1, 2, 10).rotateX(Math.PI / 2).translate(0, 0, .5), 300, 'float x=v.x*2.-1., h=v.y; float a=exp(-x*x*5.)*smoothstep(1.,.55,abs(x))*smoothstep(0.,.05,h)*pow(max(1.-h,0.),1.7)/(.5+h*2.2)*smoothstep(0.,.45,vG)*(.55+.7*texture(tN,w.xz*.07+uT*.03).g); gl_FragColor=vec4(BEAM*a*vF*vF*.040*uFogK*smoothstep(1.,8.,distance(w,uCam)),1.);',
    'varying float vF, vG; void main(){ v=vec2(position.x*.5+.5,position.z); vec3 o=instanceMatrix[3].xyz, b=normalize(instanceMatrix[2].xyz), e=uCam-(o+b*4.), s=cross(b,normalize(e)); vF=smoothstep(.10,.75,length(s)); s=normalize(s+vec3(1e-4)); w=o+b*position.z*13.+s*position.x*(.30+position.z*3.1); vG=w.y-o.y+.66; gl_Position=projectionMatrix*viewMatrix*vec4(warpI(w,o,b),1.); }');
  const S = new Sculpt(), lampG = (() => { S.grid(12, 4, (u, v) => { const a = u * 6.283, k = [0, 1, 1, .9, 0][Math.round(v * 4)], y = [0, 0, .16, .2, .2][Math.round(v * 4)]; return [spow(Math.sin(a), .3) * .34 * k, y, spow(Math.cos(a), .3) * .11 * k]; }, { c: [4, 2.1, .5], m: 0, r: 1, e: 1 }, 0, true); return toStone(S); })(), roofs = new THREE.InstancedMesh(lampG, stoneMaterial, 22); roofs.count = 0; roofs.frustumCulled = false; scene.add(roofs);
  const M = new THREE.Matrix4(), v = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), ONE = new THREE.Vector3(1, 1, 1);

  // tail lamps, brake lamps and indicators
  const lampN = 640, lamps = pointCloud(lampN, true), la = lamps.geometry.attributes; lamps.renderOrder = 4; scene.add(lamps);
  function near(x, z) { let d = 99; for (const c of moving) d = Math.min(d, hyp(c.x - x, c.z - z)); return d; }

  const X = a => a * PITCH + 23, J = 6.4, LEN = PITCH - J * 2, nodes = [], held = new Map(), roads = new Map(); for (let a = -HALF - 1; a <= HALF; a++) for (let b = -HALF - 1; b <= HALF; b++) if (TRAFFIC.exits(a, b).length) nodes.push([a, b]);
  const rid = (a, b, d) => (a + 20) * 400 + (b + 20) * 4 + d, onto = (a, b, d) => [a + TRAFFIC.H[d][0], b + TRAFFIC.H[d][1]], box = (a, b) => { const k = a * 100 + b; let L = held.get(k); if (!L) held.set(k, L = []); return L; };
  function choose(c) {                             // where next, once the crossing ahead is reached
    const [a, b] = onto(c.a, c.b, c.d), back = (c.d + 2) % 4, w = TRAFFIC.exits(a, b).filter(d => d !== back); if (!w.length) { c.next = back; return; } const on = w.includes(c.d) && R() < .56; c.next = on ? c.d : w[R() * w.length | 0];
  }
  function place(c, P, cam, look, first) {         // set a car down on a street near the player but out of his sight
    for (let k = 0; k < 14; k++) { const [a, b] = nodes[R() * nodes.length | 0], d = R() * 4 | 0; if (!TRAFFIC.open(a, b, d)) continue; const s = R() * (LEN - 8) + 2, h = TRAFFIC.H[d], x = X(a) + h[0] * (J + s), z = X(b) + h[1] * (J + s), D = hyp(x - P.x, z - P.z); if (D > TRAFFIC.reach - 20 || (!first && D < 45)) continue;
      if (!first && D < 190 && world.seen(x, z) && ((x - cam.x) * look.x + (z - cam.z) * look.z) / D > .1) continue; if (moving.some(o => o !== c && o.live && hyp(o.x - x, o.z - z) < 14)) continue; leave(c); Object.assign(c, { a, b, d, s, v: 6, turn: null, go: false, stuck: 0, side: 0, want: 0, x, z, yaw: TRAFFIC.YAW[d], live: true }); choose(c); return true; } return false;
  }
  function leave(c) { if (c.at) { const i = c.at.indexOf(c); if (i >= 0) c.at.splice(i, 1); c.at = null; } }
  // may two cars use the crossing together? the same way in, or both straight on past each other; a turn round in the road is made alone
  const clash = (c, o) => { const back = (c.d + 2) % 4; return !!o.role || !(o.d0 === c.d && c.next !== back && o.d1 !== back || o.d0 === back && c.next === c.d && o.d1 === o.d0); };
  function curve(c, na, nb, s0 = TRAFFIC.side, s1 = s0) { const h = TRAFFIC.H[c.d], g = TRAFFIC.H[c.next], r = (q, S) => [-q[1] * S, q[0] * S], u = r(h, s0), w = r(g, s1), x = X(na), z = X(nb), E = [x - h[0] * J + u[0], z - h[1] * J + u[1]], F = [x + g[0] * J + w[0], z + g[1] * J + w[1]], k = c.next === c.d ? 4 : c.next === (c.d + 2) % 4 ? 7.5 : hyp(E[0] - F[0], E[1] - F[1]) * .4; const p = [E, [E[0] + h[0] * k, E[1] + h[1] * k], [F[0] - g[0] * k, F[1] - g[1] * k], F]; let len = 0, q = E; for (let i = 1; i <= 8; i++) { const n = bez(p, i / 8); len += hyp(n[0] - q[0], n[1] - q[1]); q = n; } return { p, len, u: 0, s1 }; }
  const bez = (p, t) => { const m = 1 - t, a = m * m * m, b = 3 * m * m * t, d = 3 * m * t * t, e = t * t * t; return [p[0][0] * a + p[1][0] * b + p[2][0] * d + p[3][0] * e, p[0][1] * a + p[1][1] * b + p[2][1] * d + p[3][1] * e]; };
  const last = id => { const L = roads.get(id); let s = 1e3, v = 0; if (L) for (const o of L) if (o.s < s) { s = o.s; v = o.v; } return [s, v]; };

  function drive(c, dt, t, P, foes, hit) {
    const [na, nb] = onto(c.a, c.b, c.d), turning = c.next !== c.d, limit = c.next === (c.d + 2) % 4 ? 3 : turning ? TRAFFIC.turn : c.top; let gap = 70, top = c.top; const L = roads.get(rid(c.a, c.b, c.d)) || [];
    if (!c.turn) {
      const alarm = siren(c); for (const o of L) if (o !== c && o.s > c.s && !(o.role && lat(c) - lat(o) >= CLEAR)) gap = Math.min(gap, o.s - c.s - TRAFFIC.space);
      const left = LEN - c.s, Q = box(na, nb);     // distance to the stop line
      if (!c.go && left < 26 && alarm < 2) { let ok = !Q.some(o => clash(c, o)); if (ok && TRAFFIC.signal(na, nb)) { const f = TRAFFIC.phase(na, nb, t); ok = f.go === c.d % 2 && (!f.amber || left < 5); } if (ok) { const [s, v] = last(rid(na, nb, c.next)); ok = s > 9 || v > 4; } if (ok) { c.go = true; c.d0 = c.d; c.d1 = c.next; c.at = Q; Q.push(c); } }
      c.pull = alarm; if (!alarm) c.bay = false; else if (!c.bay) c.bay = roomAtKerb(c, 5 + c.v * 1.2); if (alarm && !(c.go && left < 5 + c.v * c.v / 16)) top = alarm > 1 ? c.bay || left < 11 ? c.bay && Math.abs(c.side - c.want) > .5 ? 2.2 : 0 : squad().some(o => hyp(o.x - c.x, o.z - c.z) < 22 && o.v > .5) ? 0 : 4.5 : 3;      // pull over and wait, or creep past
      if (!c.go) gap = Math.min(gap, left - 4.2); else { for (const o of Q) if (o !== c && o.d0 === c.d && o.turn) gap = Math.min(gap, left + o.turn.u * o.turn.len - TRAFFIC.space); const [s] = last(rid(na, nb, c.next)); gap = Math.min(gap, left + J * 1.7 + s - TRAFFIC.space); }
      if (limit < top) top = Math.min(top, Math.sqrt(limit * limit + 2 * 3.6 * Math.max(0, left - 1)));
    } else { top = Math.min(top, limit); const [s] = last(rid(na, nb, c.next)); gap = Math.min(gap, (1 - c.turn.u) * c.turn.len + s - TRAFFIC.space); for (const o of box(na, nb)) if (o !== c && o.turn && o.d0 === c.d0 && o.d1 === c.d1 && o.turn.u > c.turn.u) gap = Math.min(gap, (o.turn.u - c.turn.u) * c.turn.len - TRAFFIC.space - 1.4); }
    if (c.side > .6 && !c.pull) top = Math.min(top, 2.5);      // out from the kerb at walking pace
    if (chase.on) { const h = TRAFFIC.H[c.d], s_ = c.turn ? Math.sin(c.yaw) : h[0], q_ = c.turn ? Math.cos(c.yaw) : h[1]; for (const o of squad()) { const dx = o.x - c.x, dz = o.z - c.z, f = dx * s_ + dz * q_; if (f > 1 && f < 32 && Math.abs(dz * s_ - dx * q_) < 2.15) gap = Math.min(gap, f - TRAFFIC.space); } }      // whoever is being chased, or chasing, may be on either side of the road
    // people in the way
    const sn = Math.sin(c.yaw), cs = Math.cos(c.yaw); let who = 0, wr = 0, beside = false; const hx = c.turn ? sn : TRAFFIC.H[c.d][0], hz = c.turn ? cs : TRAFFIC.H[c.d][1], look = (x, y, z) => {      // f: metres ahead, r: metres right of the middle of the lane
      if (y > 1.6) return; const dx = x - c.x, dz = z - c.z, f = dx * hx + dz * hz; if (f < -4.6 || f > 9 + c.v * 1.5) return; const r = dz * hx - dx * hz + (c.turn ? 0 : c.side); if (Math.abs(r) > 1.75) return; beside = true; if (f < 11) top = Math.min(top, 3.2); if (f > 0 && Math.abs(r - (c.turn ? 0 : c.side)) < 1.6 && f - 3.2 < gap) { gap = f - 3.2; who = f; wr = r; } }; look(P.x, P.y, P.z); for (const f of foes) if (f.live && Math.abs(f.x - c.x) < 30) look(f.pts[0], f.y, f.pts[2]);
    c.horn -= dt; if (who) { c.wait += dt; if (c.v > 1.2 && gap < 7 || c.wait > 1.4) if (c.horn < 0) { c.horn = 2.5 + R() * 4; cars.honk(c); } if (c.wait > 1.5 && !c.turn) { const clear = !(roads.get(rid(na, nb, (c.d + 2) % 4)) || []).some(o => Math.abs(LEN - o.s - c.s) < 22); if (!c.want) c.want = clear && wr > -1.2 ? -2.6 : wr < -.9 ? .8 : 0; if (c.want) gap = Math.max(gap, Math.abs(wr - c.side) > 1.1 ? .9 : gap); } } else if (!beside) { c.wait = 0; c.want = c.pull && c.bay && !c.turn ? 1.85 : 0; }
    c.side += Math.max(-1.6 * dt, Math.min(1.6 * dt, (c.turn ? 0 : c.want) - c.side)) * Math.min(1, (c.pull ? 1 : .45) + c.v * .3);
    const want = Math.min(top, Math.sqrt(Math.max(0, gap - .5) * 2 * 5)), dv = Math.max(-TRAFFIC.brake * dt, Math.min(TRAFFIC.accel * dt, want - c.v)); c.slow = want < c.v - .25 || c.v < .4; c.v = Math.max(0, c.v + dv); c.tilt += (-dv / Math.max(dt, .001) * .0035 - c.tilt) * Math.min(1, dt * 6); c.stuck = c.v < .3 ? c.stuck + dt : 0; c.blink = turning && (c.turn || LEN - c.s < 24) ? c.next === (c.d + 1) % 4 ? 1 : -1 : 0;
    // move along the lane, or round the curve
    const old = c.yaw; if (c.turn) { const T = c.turn; T.u += c.v * dt / T.len; if (T.u >= 1) { c.a = na; c.b = nb; c.d = c.next; c.s = Math.max(0, (T.u - 1) * T.len); c.turn = null; c.go = false; leave(c); choose(c); } else { const p = bez(T.p, T.u), q = bez(T.p, Math.min(1, T.u + .06)), e = q[0] - p[0], f = q[1] - p[1]; c.x = p[0]; c.z = p[1]; if (e * e + f * f > 1e-5) c.yaw = Math.atan2(e, f); } }
    else { c.s += c.v * dt; if (c.go && c.s >= LEN) { const T = c.turn = curve(c, na, nb); T.u = (c.s - LEN) / T.len; } else c.s = Math.min(c.s, LEN + .2); }
    if (!c.turn) { const h = TRAFFIC.H[c.d], o = TRAFFIC.side + c.side; c.x = X(c.a) + h[0] * (J + c.s) - h[1] * o; c.z = X(c.b) + h[1] * (J + c.s) + h[0] * o; const y = TRAFFIC.YAW[c.d] - ((c.turn ? 0 : c.want) - c.side) * .12 * Math.min(1, c.v); let e = y - c.yaw; e = Math.atan2(Math.sin(e), Math.cos(e)); c.yaw += e * Math.min(1, dt * 7); }
    let r = c.yaw - old; r = Math.atan2(Math.sin(r), Math.cos(r)); c.roll += (Math.max(-.05, Math.min(.05, r / Math.max(dt, .001) * c.v * .006)) - c.roll) * Math.min(1, dt * 5);
    // touching the hero: a push at walking pace, a hit at speed; a near miss drags the air along
    const dx = P.x - c.x, dz = P.z - c.z, f = dx * sn + dz * cs, rr2 = dx * cs - dz * sn; if (P.y < 1.35 && Math.abs(f) < 2.7 && Math.abs(rr2) < 1.25) { if (c.v > 4.5 && f > 0) hit(sn, cs, c.v); else { const e = 1.25 - Math.abs(rr2), g = rr2 < 0 ? -1 : 1; P.x += cs * e * g; P.z -= sn * e * g; } } else if (c.v > 6 && P.y < 3 && Math.abs(f) < 3 && Math.abs(rr2) < 4.2 && (c.passed || 0) < t - 2) { c.passed = t; cars.rush(sn, cs, c.v); }
  }
  // ---------- police chases ----------
  // A runaway car tears through the town and two police cars follow his route with sirens on. They take the middle of
  // the road and ignore red lights; everybody else pulls over, and a crossing they are heading for is kept clear.
  const chase = { on: false, phase: 'idle', wait: 14, t: 0, crook: null, cops: [], trail: [], count: 0, end: false }, squad = () => chase.on ? [chase.crook, ...chase.cops] : [];
  const fresh = kind => ({ kind, top: 11, x: 1e4, z: 1e4, yaw: 0, v: 0, tilt: 0, roll: 0, horn: 0, wait: 0, stuck: 0, side: 0, want: 0, live: false, at: null, turn: null, slip: 0, role: null });
  const lat = c => TRAFFIC.side + c.side, CLEAR = 2.12;
  // room at the kerb beside a car: no parked car from just behind it to `ahead` metres in front, so it can leave its lane altogether
  const kerb = new Map(), cell_ = (x, z) => Math.floor(x / 12) * 4001 + Math.floor(z / 12); for (const p of parked) { const k = cell_(p.x, p.z); if (!kerb.has(k)) kerb.set(k, []); kerb.get(k).push(p); }
  function roomAtKerb(c, ahead) { const h = TRAFFIC.H[c.d]; if (c.s < 4 || c.s + ahead > LEN - 4) return false; for (let f = -8; f <= ahead + 8; f += 8) { const X0 = c.x + h[0] * f - h[1] * 1.8, Z0 = c.z + h[1] * f + h[0] * 1.8; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const p of kerb.get(cell_(X0 + a * 12, Z0 + b * 12)) || []) { const dx = p.x - c.x, dz = p.z - c.z, u = dx * h[0] + dz * h[1], v = dz * h[0] - dx * h[1] + c.side; if (u > -5.8 && u < ahead + 5.8 && v > .3 && v < 4.2) return false; } } return true; }
  function startChase(P, cam, look) {
    for (let k = 0; k < 40; k++) {
      const [a, b] = nodes[R() * nodes.length | 0], d = R() * 4 | 0; if (!TRAFFIC.open(a, b, d)) continue; const h = TRAFFIC.H[d], x = X(a) + h[0] * (J + 17), z = X(b) + h[1] * (J + 17), D = hyp(x - P.x, z - P.z); if (D < 70 || D > 170) continue;
      if (world.seen(x, z) && ((x - cam.x) * look.x + (z - cam.z) * look.z) / D > .1) continue; const e = onto(a, b, d); if (moving.some(o => o.live && hyp(o.x - x, o.z - z) < 30) || TRAFFIC.exits(...e).length < 3) continue;
      const kinds3 = [['coupe50', 'deco', 'saloon50'][R() * 3 | 0], 'police', 'police'], C = kinds3.map((n, i) => Object.assign(fresh(n), { role: i ? 'cop' : 'crook', n: i, a, b, d, s: 27 - i * 9.5, v: 13, top: i ? 20.5 : 19, side: -TRAFFIC.side, x: X(a) + h[0] * (J + 27 - i * 9.5), z: X(b) + h[1] * (J + 27 - i * 9.5), yaw: TRAFFIC.YAW[d], live: true, step: 0, skid: 0 }));
      moving.push(...C); Object.assign(chase, { on: true, phase: 'run', t: 55 + R() * 35, crook: C[0], cops: C.slice(1), trail: [], still: 0, end: false, near: false, base: 0 }); chase.count++; for (const c of C) route(c, P); return true;
    } return false;
  }
  function route(c, P) {                           // the runaway picks streets that keep him around the hero; the police repeat his choices
    if (c.role === 'cop') { const q = chase.trail[c.step++ - chase.base]; c.next = q === undefined ? c.d : q; return; }
    const [a, b] = onto(c.a, c.b, c.d), back = (c.d + 2) % 4, w = TRAFFIC.exits(a, b).filter(d => d !== back); let best = back, bs = 1e9;
    for (const d of w) { const [i, j] = onto(a, b, d), out = TRAFFIC.exits(i, j).length, D = hyp(X(i) - P.x, X(j) - P.z), key = i * 100 + j, s = Math.max(0, D - 45) * 1.1 + (d === c.d ? 0 : 22) + R() * 45 + (out < 2 ? 900 : 0) + ((c.been || []).includes(key) ? 160 : 0); if (s < bs) { bs = s; best = d; } }
    c.next = best; const e = onto(a, b, best); (c.been = c.been || []).push(e[0] * 100 + e[1]); if (c.been.length > 6) c.been.shift(); chase.trail.push(best); if (chase.trail.length > 40) { chase.trail.shift(); chase.base++; }
  }
  // the nearest thing in the way on a street, seen from the middle of it: my lane, the other lane, colleagues
  function ahead(c, a, b, d, from, mine) {
    let gap = 90, v = 0; const see = (f, l, o) => { if (f <= 0 || o === c) return; if (!o.role && Math.abs(l - mine) >= CLEAR) return; const g = f - TRAFFIC.space; if (g < gap) { gap = g; v = o.role && o.d === d ? o.v : 0; } };
    for (const o of roads.get(rid(a, b, d)) || []) see(o.s - from, lat(o), o); const [i, j] = onto(a, b, d); for (const o of roads.get(rid(i, j, (d + 2) % 4)) || []) see(LEN - o.s - from, -lat(o), o); return [gap, v];
  }
  // where across the street to come out of a turn: away from whoever is waiting there
  function slot(a, b, d) { const [i, j] = onto(a, b, d), r = (roads.get(rid(a, b, d)) || []).some(o => !o.role && o.s < 14), l = (roads.get(rid(i, j, (d + 2) % 4)) || []).some(o => !o.role && LEN - o.s < 16); return r && l ? 0 : r ? -.5 : l ? .5 : 0; }
  function race(c, dt, t, P, foes, hit) {
    const [na, nb] = onto(c.a, c.b, c.d), turning = c.next !== c.d, busted = chase.phase === 'bust', lim = c.next === (c.d + 2) % 4 ? 4.5 : turning ? 8.6 : c.top; let top = c.top, gap = 90, gv = 0, r = 0, l = 0; const less = ([g, v]) => { if (g < gap) { gap = g; gv = v; } }, h = TRAFFIC.H[c.d];
    if (!c.turn) {
      const left = LEN - c.s, Q = box(na, nb); less(ahead(c, c.a, c.b, c.d, c.s, lat(c)));
      if (busted && c.role === 'crook' && left > 1) { if (c.go) { c.go = false; leave(c); } less([left - 1.5, 0]); top = c.v > 6 ? 6 : 0; }
      else {
        if (!c.go) { c.go = true; c.d0 = c.d; c.d1 = c.next; c.at = Q; Q.push(c); }
        for (const o of Q) if (o !== c) { if (o.d0 === c.d && o.turn) less([left + o.turn.u * o.turn.len - TRAFFIC.space, o.role ? o.v : 0]); else if (!o.role && (o.turn || LEN - o.s < 5 + o.v * o.v / 16)) { less([left - 4, 0]); if (o.d1 === (c.d + 2) % 4) l = 1; } }
        const [g, v] = ahead(c, na, nb, c.next, 0, slot(na, nb, c.next)); less([left + J * 1.7 + g, v]); if (lim < top) top = Math.min(top, Math.sqrt(lim * lim + 2 * 9 * Math.max(0, left - 1)));
      }
      // which side of the middle: away from whoever has pulled over
      const f0 = o => (o.x - c.x) * h[0] + (o.z - c.z) * h[1], r0 = o => (o.z - X(c.b)) * h[0] - (o.x - X(c.a)) * h[1]; for (const o of moving) if (o.live && !o.role) { const f = f0(o), q = r0(o); if (f > -6 && f < 45 && Math.abs(q) < 2.7) { if (q > 0) r = 1; else l = 1; } } c.want = -TRAFFIC.side + (r && l ? 0 : r ? -.95 : l ? .95 : .4);
    } else { top = Math.min(top, lim); const [g, v] = ahead(c, na, nb, c.next, 0, c.turn.s1); less([(1 - c.turn.u) * c.turn.len + g, v]); for (const o of box(na, nb)) if (o !== c && o.turn && o.role && o.turn.u > c.turn.u) less([(o.turn.u - c.turn.u) * c.turn.len - TRAFFIC.space, o.v]); c.want = -TRAFFIC.side; }
    { const s_ = Math.sin(c.yaw), q_ = Math.cos(c.yaw); for (const o of moving) { if (o === c || !o.live) continue; const dx = o.x - c.x, dz = o.z - c.z, f = dx * s_ + dz * q_; if (f > 1 && f < 7 + c.v * .9 && Math.abs(dz * s_ - dx * q_) < 1.95) less([f - TRAFFIC.space, Math.max(0, o.v * (Math.sin(o.yaw) * s_ + Math.cos(o.yaw) * q_))]); } }      // whatever is right in front of the bonnet, wherever it came from
    // people: the police brake for them, the runaway only leans on the horn and swerves
    const sn = Math.sin(c.yaw), cs = Math.cos(c.yaw), man = (x, y, z, hero) => { if (y > 1.6) return; const dx = x - c.x, dz = z - c.z, f = dx * sn + dz * cs, q = dz * sn - dx * cs; if (f < 0 || f > 8 + c.v * 1.4 || Math.abs(q) > 1.6) return; if (c.horn < 0) { c.horn = 1.2; cars.honk(c); } if (!c.turn) c.want = -TRAFFIC.side + (q > 0 ? -.9 : .9); if (!hero || c.role === 'cop') less([f - 3.4, 0]); }; c.horn -= dt; man(P.x, P.y, P.z, true); for (const f of foes) if (f.live && Math.abs(f.x - c.x) < 40) man(f.pts[0], f.y, f.pts[2], false);
    { let step = Math.max(-3.4 * dt, Math.min(3.4 * dt, c.want - c.side)) * Math.min(1, c.v * .2); const H = TRAFFIC.H[c.d]; if (step && !c.turn) for (const o of moving) { if (o === c || !o.live) continue; const dx = o.x - c.x, dz = o.z - c.z, f = dx * H[0] + dz * H[1], q = dz * H[0] - dx * H[1]; if (Math.abs(f) < 6 && Math.abs(q) < 2.3 && q * step > 0) { step = 0; break; } } c.side += step; }      // never drift into a car that is alongside
    const want = Math.min(top, gv > .5 ? gv + (gap - 3) * 1.1 : Math.sqrt(Math.max(0, gap - .6) * 2 * 8)), dv = Math.max(-14 * dt, Math.min(7.5 * dt, Math.max(0, want) - c.v)); c.slow = want < c.v - .25 || c.v < .4; c.v = Math.max(0, c.v + dv); c.tilt += (-dv / Math.max(dt, .001) * .004 - c.tilt) * Math.min(1, dt * 6); c.stuck = c.v < .3 ? c.stuck + dt : 0; c.blink = 0;
    const old = c.yaw; if (c.turn) { const T = c.turn; T.u += c.v * dt / T.len; if (T.u >= 1) { c.a = na; c.b = nb; c.d = c.next; c.s = Math.max(0, (T.u - 1) * T.len); c.side = T.s1 - TRAFFIC.side; c.turn = null; c.go = false; leave(c); route(c, P); } else { const p = bez(T.p, T.u), q = bez(T.p, Math.min(1, T.u + .06)), e = q[0] - p[0], f = q[1] - p[1]; c.x = p[0]; c.z = p[1]; if (e * e + f * f > 1e-5) c.yaw = Math.atan2(e, f); } }
    else { c.s += c.v * dt; if (c.go && c.s >= LEN) { const T = c.turn = curve(c, na, nb, lat(c), slot(na, nb, c.next)); T.u = (c.s - LEN) / T.len; } else c.s = Math.min(c.s, LEN + .2); }
    if (!c.turn) { const h = TRAFFIC.H[c.d], o = lat(c), y = TRAFFIC.YAW[c.d] - (c.want - c.side) * .13 * Math.min(1, c.v * .3); c.x = X(c.a) + h[0] * (J + c.s) - h[1] * o; c.z = X(c.b) + h[1] * (J + c.s) + h[0] * o; const e = Math.atan2(Math.sin(y - c.yaw), Math.cos(y - c.yaw)); c.yaw += e * Math.min(1, dt * 9); }
    r = c.yaw - old; r = Math.atan2(Math.sin(r), Math.cos(r)) / Math.max(dt, .001); c.roll += (Math.max(-.085, Math.min(.085, r * c.v * .008)) - c.roll) * Math.min(1, dt * 6); const drift = c.turn && turning && c.v > 5 ? Math.max(-.42, Math.min(.42, r * .3)) * Math.min(1, (1 - c.turn.u) * 1.6) : busted && c.role === 'crook' ? .16 : 0; c.slip += (drift - c.slip) * Math.min(1, dt * (busted ? 2.5 : 5)); c.skid = Math.max(Math.abs(c.slip) > .14 && c.v > 3 ? Math.abs(c.slip) * 2.4 : 0, dv < -9 * dt && c.v > 6 ? .7 : 0);
    if (c.skid) cars.smoke(c.x - sn * 1.7, c.z - cs * 1.7, c.skid); else if (busted && c.role === 'crook' && R() < dt * 14) cars.smoke(c.x + sn * 1.8, c.z + cs * 1.8, .5, 1);
    const dx = P.x - c.x, dz = P.z - c.z, f = dx * sn + dz * cs, q = dx * cs - dz * sn; if (P.y < 1.35 && Math.abs(f) < 2.7 && Math.abs(q) < 1.25) { if (c.v > 4.5 && f > 0) hit(sn, cs, Math.min(14, c.v)); else { const e = 1.25 - Math.abs(q), g = q < 0 ? -1 : 1; P.x += cs * e * g; P.z -= sn * e * g; } } else if (c.v > 6 && P.y < 3 && Math.abs(f) < 3 && Math.abs(q) < 5.5 && (c.passed || 0) < t - 2) { c.passed = t; cars.rush(sn, cs, Math.min(16, c.v)); }
  }
  // ordinary drivers: is a siren coming my way, on my street or about to turn into it?
  function siren(c) {
    if (!chase.on) return 0; const h = TRAFFIC.H[c.d]; let k = 0; for (const o of squad()) { const dx = o.x - c.x, dz = o.z - c.z, f = dx * h[0] + dz * h[1], q = Math.abs(dz * h[0] - dx * h[1]), D = hyp(dx, dz); if (D > 85) continue; const still = o.v < 1 && chase.phase === 'bust';
      if (q < 5 && Math.abs(f) < 85) { const to = (o.yaw === undefined ? 1 : -(Math.sin(o.yaw) * dx + Math.cos(o.yaw) * dz) / (D || 1)); if (to > .2 || D < 13) k = Math.max(k, still ? 1 : 2); }
      else if (o.role && o.next !== undefined) { const [i, j] = onto(o.a, o.b, o.d), [m, n] = onto(c.a, c.b, c.d); if (o.next % 2 === c.d % 2 && ((i === c.a && j === c.b && o.next === c.d) || (i === m && j === n && o.next === (c.d + 2) % 4))) k = 2; } } return k;
  }
  function manage(dt, P, cam, look) {
    if (!chase.on) { chase.wait -= dt; if (chase.wait < 0 && started) chase.wait = startChase(P, cam, look) ? 0 : 1; return; }
    const c = chase.crook, D = hyp(c.x - P.x, c.z - P.z), hid = o => hyp(o.x - P.x, o.z - P.z) > 60 && !(world.seen(o.x, o.z) && (o.x - cam.x) * look.x + (o.z - cam.z) * look.z > 0); chase.t -= dt;
    if (!chase.near && D < 85 && chase.phase === 'run') { chase.near = true; cars.news('near'); }
    if (chase.phase === 'run' && chase.t < 0 && !c.turn && c.s < LEN * .4) { chase.phase = 'bust'; chase.t = 60; }
    if (chase.phase === 'bust') { if (c.v < .3) chase.still += dt; if (chase.still > 4) chase.end = true; }      // sirens off, lights still turning
    const stuck = squad().some(o => o.stuck > 9) && chase.phase === 'run', far = squad().every(o => hyp(o.x - P.x, o.z - P.z) > TRAFFIC.reach);
    if (far || (stuck || chase.still > 10) && squad().every(hid)) { for (const o of squad()) { leave(o); moving.splice(moving.indexOf(o), 1); } chase.on = false; chase.phase = 'idle'; chase.wait = far ? 6 : 25 + R() * 25; return; }
    if (chase.still > 26 || (stuck && squad().some(o => o.stuck > 25))) { for (const o of squad()) { leave(o); o.role = null; o.go = false; o.top = rr(...TRAFFIC.top); o.slip = 0; if (!o.turn) choose(o); else { o.at = box(...onto(o.a, o.b, o.d)); o.at.push(o); o.go = true; } } chase.on = false; chase.phase = 'idle'; chase.wait = 30 + R() * 25; }      // it is over: they drive off with the rest
  }
  cars.stop = () => { if (chase.on && chase.phase === 'run') { chase.phase = 'bust'; chase.t = 60; return true; } return false; };
  let started = false, stamp = 0, ids = 0; const heads = Array(6).fill(null); cars.heads = heads;
  function step(dt, t, P, foes, cam, look, tier, hit) {
    const dtr = dt || .016;
    const want = Math.min(TRAFFIC.count[tier], nodes.length * 2); let plain = moving.length - squad().length; while (plain < want) moving.push(Object.assign(fresh(common[plain++ % common.length]), { top: rr(...TRAFFIC.top) })); for (let i = moving.length - 1; plain > want && i >= 0; i--) { const c = moving[i]; if (c.role || (c.kind === 'police' && hyp(c.x - P.x, c.z - P.z) < 80)) continue; leave(c); moving.splice(i, 1); plain--; }
    if (dt > 0) {
      manage(dt, P, cam, look); let moved = 0; for (const c of moving) { if (c.role) continue; const D = Math.max(Math.abs(c.x - P.x), Math.abs(c.z - P.z)), idle = c.stuck > 16 && (D > 60 && !(world.seen(c.x, c.z) && (c.x - cam.x) * look.x + (c.z - cam.z) * look.z > 0)); if ((!c.live || D > TRAFFIC.reach || idle) && (!started || moved < 3)) { moved++; if (!place(c, P, cam, look, !started) && !c.live) { c.x = c.z = 1e4; } } } started = true;
      roads.clear(); for (const c of moving) if (c.live && !c.turn) { const k = rid(c.a, c.b, c.d); let L = roads.get(k); if (!L) roads.set(k, L = []); L.push(c); }
      for (const c of moving) if (c.live) (c.role ? race : drive)(c, dt, t, P, foes, hit);
    }
    if (!ready) return; const by = {}; for (const n of names) by[n] = []; stamp++;
    // One list decides. A car is drawn whole, body, glass and light, or not at all. Distance is measured along the ground, so
    // the streets below stay full however high he flies.
    const range = [80, 110, 145, 175][tier] * DETAIL.k + Math.min(45, cam.y * .4), add = (n, x, y, z, yaw, p, r, m, tint, c) => { const X = x - cam.x, Y = y - cam.y, Z = z - cam.z, d = hyp(X, Y, Z); if (hyp(X, Z) > range || (y < 3 && !world.seen(x, z)) || (d > 12 && (X * look.x + Y * look.y + Z * look.z) / d < -.05)) return; by[n].push([d, x, y, z, yaw, p, r, m, tint, n, c]); };
    for (const p of parked) if (Math.abs(p.x - cam.x) < range && Math.abs(p.z - cam.z) < range) add(p.kind, p.x, p.y, p.z, p.yaw, p.p, p.r, 0, p.tint, p); for (const c of moving) if (c.live) add(c.kind, c.x, 0, c.z, c.yaw + c.slip, c.tilt, c.roll, 1, c.tint || (c.tint = carPaint(PR, c.kind)), c);
    world.skyway.step(dt); for (const c of world.skyway.cars) { if (hyp(c.x - cam.x, c.z - cam.z) > 420) continue; add(c.kind, c.x, c.y, c.z, c.yaw, c.pitch, 0, 1, c.tint, c); const dx = P.x - c.x, dz = P.z - c.z; if (dt > 0 && Math.abs(P.y - c.y) < 1.4 && dx * dx + dz * dz < 5) hit(Math.sin(c.yaw), Math.cos(c.yaw), 11); }
    cars.shown = Object.values(by).flat().sort((a, b) => a[0] - b[0]);
    // the six moving cars nearest to him light the town for real; the first three of them also throw shadows
    { const D = a => a[0] * .4 + hyp(a[1] - P.x, a[2] - P.y, a[3] - P.z), near = cars.shown.filter(a => a[7]).map(a => [D(a), a]).filter(a => a[0] < 95 && P.y < 60).sort((a, b) => a[0] - b[0]).slice(0, 8), rank = new Map(near.map(([d, a], i) => [a[10], [i, d, a]]));
      for (let i = 0; i < 6; i++) { const o = heads[i]; if (!o) continue; const q = rank.get(o.c), stay = q && q[0] < (i < 6 ? 7 : 6); o.k = Math.max(0, Math.min(1, o.k + (stay ? dtr : -dtr) * 3.5)); if (q) { o.a = q[2]; o.d = q[1]; } else o.d = 1e3; if (!stay && o.k <= 0 || !o.c || (o.c.live === false)) heads[i] = null; }
      for (const [d, a] of near.slice(0, 6)) { if (heads.some(o => o && o.c === a[10])) continue; const i = heads.findIndex(o => !o); if (i < 0) break; heads[i] = { c: a[10], a, d, k: 0 }; }
      for (let i = 0; i < 3; i++) for (let j = 3; j < 6; j++) if (heads[j] && (!heads[i] || heads[j].d < heads[i].d - 5)) [heads[i], heads[j]] = [heads[j], heads[i]];
      for (let i = 0; i < 6; i++) { const o = heads[i], h = U.uHP.value[i], g = U.uHD.value[i], S = cars.slots && cars.slots[4 + i]; if (!o || !o.a) { h.w = 0; if (i < 3 && S) S.want = null; continue; } const c = o.c, K = KIND[c.kind], y = c.y || 0, yaw = c.yaw + (c.slip || 0), s = Math.sin(yaw), q = Math.cos(yaw); o.c.lit6 = stamp; o.c.lk = o.k; h.set(c.x + s * K.hz, y + K.lamps[1], c.z + q * K.hz, 22 * o.k); g.set(s, q, K.lamps[0], 0); if (i < 3 && S) S.want = { key: c.id || (c.id = ++ids), head: true, x: h.x + s * .06, y: h.y, z: h.z + q * .06, s, c: q }; } }
    let np = 0, nb = 0, nr = 0, nl = 0; const lamp = (x, y, z, s, r, g, b, a) => { if (nl >= lampN || a < .01) return; la.position.setXYZ(nl, x, y, z); la.size.setX(nl, s); la.tint.setXYZW(nl++, r, g, b, a); };
    for (const n of names) { const k = kinds[n], K = KIND[n], L = by[n], [hx, hy, , tx, ty] = K.lamps; L.sort((a, b) => a[0] - b[0]); const N = Math.min(L.length, Math.ceil(k.max * Math.max(1, DETAIL.k))), T = k.tiers, used = [0, 0, 0]; for (const t_ of T) t_[0].userData.reach.length = 0;
      for (let i = 0; i < N; i++) { const a = L[i], c = a[10]; M.compose(v.set(a[1], a[2], a[3]), Q.setFromEuler(E.set(a[5], a[4], a[6])), ONE); let e = a[0] < T[0][1] ? 0 : a[0] < T[1][1] * DETAIL.k ? 1 : 2; while (e < 2 && used[e] >= T[e][2]) e++; if (used[e] >= T[e][0].instanceMatrix.count) continue; const to = T[e][0], j = used[e]++; to.userData.reach.push(a[0]); to.setMatrixAt(j, M); if (a[8]) to.instanceColor.setXYZ(j, ...a[8]); to.geometry.attributes.lit.setXY(j, a[7] ? 1 : 0, a[7] ? c.slow ? 2.6 : .9 : 0);
        const s = Math.sin(a[4]), q = Math.cos(a[4]); if (n === 'taxi' && Math.abs(a[6]) < .3 && nr < 22) { M.compose(v.set(a[1] - s * .25, a[2] + k.size[1] - .05, a[3] - q * .25), Q.setFromEuler(E.set(0, a[4], 0)), ONE); roofs.setMatrixAt(nr++, M); }
        if (!a[7]) continue; const at = (f, r, y, ...k) => lamp(a[1] + s * f - q * r, a[2] + y - f * Math.sin(a[5]), a[3] + q * f + s * r, ...k), X = cam.x - a[1], Z = cam.z - a[3], d = hyp(X, Z) || 1, f = (X * s + Z * q) / Math.max(d, a[0]), far = Math.min(1, a[0] / 40), big = 1 + Math.max(0, a[0] - 60) * .012;      // glare is what the eye adds: none from the side, little up close, and enough far away to stay a point of light
        for (const e_ of [-1, 1]) { if (f > .1) { at(K.hz + .10, e_ * hx, hy, (.35 + .85 * f * far) * big, 1, .88, .66, .10 + .42 * f * f * far); } if (f < -.05) at(-K.tz - .06, e_ * tx, ty, (c.slow ? .62 : .42) * big, 1, .05, .03, Math.min(1, -f * 1.6) * (c.slow ? .75 : .38)); }
        if (c.blink && t % .8 < .45) at((f > 0 ? K.hz + .06 : -K.tz - .06), c.blink * Math.max(hx, tx), f > 0 ? hy - .16 : ty, .5 * big, 1, .5, .05, .9); if (c.role === 'cop') { const w = U.uCop.value[c.n - 1].w; at(-.1, 0, 1.93, 2.8 * Math.max(0, w) + .3, 1, .06, .05, 1); at(-.1, 0, 1.93, 2.2 * Math.max(0, -w) + .2, .35, .5, 1, 1); }
        const lk = c.lit6 === stamp ? c.lk : 0; if (np < 150) { M.compose(v.set(a[1] - s * K.tz, a[2], a[3] - q * K.tz), Q.setFromEuler(E.set(a[5], a[4], 0)), ONE); tails.setMatrixAt(np, M); M.compose(v.set(a[1] + s * K.hz, a[2], a[3] + q * K.hz), Q.setFromEuler(E.set(a[5], a[4], 0)), ONE); pools.setMatrixAt(np, M); poolG.attributes.lens.setXYZW(np++, hy, hx, 22 * (1 - lk), 0); } if (lk <= 0 || !cars.fogBeams) for (const g of [-hx, hx]) if (nb < 300) { M.compose(v.set(a[1] + s * K.hz + q * g, a[2] + hy, a[3] + q * K.hz - s * g), Q.setFromEuler(E.set(.045, a[4], 0)), ONE); beams.setMatrixAt(nb++, M); } }
      T.forEach((t_, e) => { t_[0].count = used[e]; t_[0].instanceMatrix.needsUpdate = t_[0].instanceColor.needsUpdate = t_[0].geometry.attributes.lit.needsUpdate = true; }); }
    lamps.geometry.setDrawRange(0, nl); la.position.needsUpdate = la.size.needsUpdate = la.tint.needsUpdate = poolG.attributes.lens.needsUpdate = true;
    // the beacon on the roof: red and white take turns, and the two nearest cars light up the street for real
    { const on = chase.on ? chase.cops : [];
      for (let i = 0; i < 2; i++) { const c = on[i], u = U.uCop.value[i]; if (!c) { u.w = 0; continue; } const p = (t * 2.3 + i * .37) % 1, red = p < .5, k = Math.pow(Math.abs(Math.sin(p * Math.PI * 4)), .6); u.set(c.x, 2.15, c.z, red ? k : -k); } }
    pools.count = tails.count = np; beams.count = tier ? nb : 0; roofs.count = nr; for (const m of [pools, tails, beams, roofs]) m.instanceMatrix.needsUpdate = true;
  }
  cars.chase = chase; cars.squad = squad; cars.hide = [beams, pools, tails, lamps]; return cars;
}
