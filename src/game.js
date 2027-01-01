// Game: input, camera, hero, enemies, mission, sound, quality control and main loop.
'use strict';
(async () => {
const $ = id => document.getElementById(id), clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const angDiff = (a, b) => { let d = (a - b) % 6.28319; if (d > 3.14159) d -= 6.28319; if (d < -3.14159) d += 6.28319; return d; };
const flat = (a, b) => hyp(a.x - b.x, a.z - b.z);

// ---------- save ----------
const KEY = SAVE_KEY, OPT = 'lamplighter-options-1';      // reading, repairing and migrating saves: saves.js
const store = (k, v) => k === KEY ? SAVES.write(v) : START.set(k, JSON.stringify(v));
const opt = SAVES.options({ quality: 'auto', sens: 1, volume: .7, invert: false, fps: false, cull: true, weather: 'auto', voices: true, gfx: {}, fov: 68, crewPalette: 'street', crewMask: 'mixed', bloom: 1, grain: .75, vignette: .8, blur: true, area: 1.3 });
if (START.get(START.light)) opt.quality = 'auto';      // after a start that died, the chosen level waits until he picks one again
const fresh = SAVES.fresh, loaded = SAVES.load(); let save = loaded.save;

// ---------- renderer ----------
const canvas = $('view');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); }
catch { BOOT.fail('3D graphics are switched off', 'This game needs WebGL 2. Turn on hardware acceleration in your browser settings, or try an up-to-date Chrome, Edge, Firefox or Safari, then reload the page.'); throw new Error('WebGL is unavailable'); }
// The graphics chip can drop a page (too little memory, a driver restart, a phone in the background). Stop, keep the progress, say so
let lost = false; canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (lost) return; lost = true; store(KEY, save); START.set(START.boot, null); try { Snd.hush(true); } catch {} if (document.exitPointerLock) document.exitPointerLock(); BOOT.fail('The graphics card stopped answering', 'Your progress is saved. This usually means the computer or phone ran out of graphics memory. ' + (LITE ? 'Close other tabs and programs, then reload the page.' : 'Lite mode needs much less.'), !LITE); });
// Shaders read pictures at the lowest precision unless told otherwise. Computers ignore that, phones do not: there far distances
// became a division by nothing, and the sky turned black. So every shader asks for full precision
{ const gl = renderer.getContext(), send = gl.shaderSource; gl.shaderSource = (s, t) => send.call(gl, s, t.replace('precision highp float;', 'precision highp float;\nprecision highp sampler2D;\nprecision highp samplerCube;\nprecision highp sampler2DShadow;')); }
renderer.setClearColor(0); THREE.ColorManagement.enabled = true;
const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(new THREE.Color(...FOG), FOGD); scene.environment = makeEnvironment(renderer);
const cam = new THREE.PerspectiveCamera(62, 1, .2, 1500);
const hemi = new THREE.HemisphereLight(0x7f9cc0, 0x141c28, .13), moon = new THREE.DirectionalLight(0xbfd0e6, 1.3); moon.position.set(...KEYDIR); const boltLight = new THREE.DirectionalLight(0xc4d2ff, 0); scene.add(hemi, moon, boltLight);
// three's own materials (armour, cloak, cars, rope) are bent the same way as the city
THREE.ShaderChunk.uv_pars_vertex += '\n' + WARP; THREE.ShaderChunk.project_vertex = `vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
 mvPosition = instanceMatrix * mvPosition; mvPosition = vec4( warpI( mvPosition.xyz, instanceMatrix[3].xyz,instanceMatrix[2].xyz ), 1.0 );
#else
 mvPosition = modelMatrix * mvPosition; mvPosition.xyz = warp( mvPosition.xyz );
#endif
mvPosition = viewMatrix * mvPosition; gl_Position = projectionMatrix * mvPosition;`;
await new Promise(r => setTimeout(r, 30)); const world = await makeWorld(scene, 7431), actors = (await breath(), makeActorRenderer(scene)), cape = Object.assign((await breath(), makeRaven(scene)), { world }), pipe = makePipeline(renderer, scene), horizon = makeHorizon(90210), hounds = makeHounds(scene, world.hounds); await breath(); const props = makeProps(scene, world, 4242), cars = makeCars(scene, world, props.parked, 77), roofs = (await breath(), await makeRoofs(scene, world, 5151)), parkour = (await breath(), makeParkour(world, scene)), bats = makeBats(scene, world); cars.honk = c => { const d = hyp(c.x - P.x, c.z - P.z); if (d < 45) Snd.play('honk', 1 - d / 50); }; cars.smoke = (x, z, k, dark) => { if (Math.random() < (dark ? 1 : .4) && hyp(x - P.x, z - P.z) < 90) emit(1, x + Math.random() - .5, dark ? .9 : .2, z + Math.random() - .5, Math.random() - .5, dark ? 1.4 : .5, Math.random() - .5, dark ? .7 : .9, dark ? 1.8 : 1, dark ? [.12, .12, .13] : [.42, .45, .5], .3 * k, 0, 1.6); }; cars.news = () => { toast('Police chase nearby'); if (!save.chased) hint('Throw a flint disc (F) at the runaway car to stop it.'); }; cars.rush = (s, c, v) => { gustX = s * v * 1.5; gustZ = c * v * 1.5; Snd.play('pass', v / 13); cape.spread(.35); }; const transit = makeTransit(scene, world); pipe.horizon = horizon; pipe.mirrorDome = world.dome;
let gustX = 0, gustZ = 0; const lampLights = [0, 1, 2].map(() => { const l = new THREE.PointLight(0x9cc8ff, 0, 22, 2); scene.add(l); return l; }); pipe.lights.push(...lampLights);

// Four complete sets, from bare laptop to strong PC. Auto starts at the top and steps down by itself when
// frames take too long. Any single effect can be fixed by hand in the menu and then stays as chosen.
const SETS = [
  { tex: 0, aniso: 1, shader: 0, relief: 0, shadow: 0, ao: 0, gi: 0, ssr: 0, mirror: 0, vol: 0, dof: 0, msaa: 0 },
  { tex: 1, aniso: 2, shader: 1, relief: 0, shadow: 1, ao: 0, gi: 0, ssr: 1, mirror: 0, vol: 1, dof: 0, msaa: 0 },
  { tex: 2, aniso: 8, shader: 1, relief: 1, shadow: 2, ao: 1, gi: 1, ssr: 1, mirror: 1, vol: 1, dof: 1, msaa: 2 },
  { tex: 3, aniso: 16, shader: 1, relief: 1, shadow: 3, ao: 2, gi: 1, ssr: 2, mirror: 1, vol: 2, dof: 1, msaa: 4 }];
const MENU = [['far', 'Building detail distance', [[0, 'Short'], [1, 'Medium'], [2, 'Long'], [3, 'Very long']]], ['tex', 'Texture quality', [[0, 'Low'], [1, 'Medium'], [2, 'High'], [3, 'Ultra']]], ['aniso', 'Anisotropic filtering', [[1, 'Off'], [2, '2x'], [4, '4x'], [8, '8x'], [16, '16x']]], ['shader', 'Shader quality', [[0, 'Simple'], [1, 'Full']]], ['relief', 'Tessellation (surface relief)', [[0, 'Off'], [1, 'On']]], ['shadow', 'Shadow quality', [[0, 'Off'], [1, 'Low'], [2, 'High'], [3, 'Ultra']]], ['ao', 'Ambient occlusion', [[0, 'Off'], [1, 'On'], [2, 'High']]], ['gi', 'Global illumination', [[0, 'Off'], [1, 'On']]], ['ssr', 'Screen-space reflections', [[0, 'Off'], [1, 'On'], [2, 'High']]], ['mirror', 'Street mirror', [[0, 'Off'], [1, 'On']]], ['vol', 'Volumetric light and fog', [[0, 'Off'], [1, 'On'], [2, 'High']]], ['dof', 'Depth of field', [[0, 'Off'], [1, 'On']]], ['msaa', 'Edge smoothing', [[0, 'Off'], [2, '2x'], [4, '4x']]]];
const Q = { height: 1080, scale: 1, ema: 16, wait: 4, tier: 3, fx: {} }; let texWas = 0, texAuto, texTimer = 0;
// "Auto" can only step down, so it should not begin with the heaviest level on a machine that is known to be small: chips that
// share the computer's own memory begin at High, a computer without any graphics chip at Low. Choosing a level by hand is untouched.
// Whatever is not recognised begins at Low: too plain is easily put right in the menu, a frozen first minute is not
const startTier = LITE ? 0 : START.power > 1 ? (navigator.deviceMemory || 8) <= 4 ? 2 : 3 : START.power;
// Looks at the finished picture once after each change of quality. If the sky is black, an effect has gone wrong on this graphics
// chip: they are switched off one at a time until the sky is back, and stay off.
const skyFix = { off: [], wait: 20, tries: 0, busy: false, light: -1 };
function checkSky() {
  if (mode !== 'title' || skyFix.wait <= 0 || --skyFix.wait) return; const look = () => { if (!Q.fx.dof) pipe.look.dof.value = 0; pipe.render(cam); return skyFix.light = pipe.skyLight(); }, dark = v => v < .36 || v < first * 1.5; let first = 0, v = pipe.skyLight(); skyFix.light = v; if (v < 0) { skyFix.wait = skyFix.tries++ < 20 ? 90 : 0; return; } if (!dark(v)) return; first = v;      // the title always shows the same piece of sky: about .68 when all is well
  skyFix.busy = true; const was = skyFix.off.slice(), all = ['vol', 'dof', 'ssr', 'ao', 'msaa', 'mirror', 'shadow'].filter(k => Q.fx[k]); let done = false;
  for (const k of all) { skyFix.off = [...was, k]; resize(); if (!dark(look())) { done = true; break; } }
  if (!done) { skyFix.off = [...was, ...all]; resize(); if (dark(look())) { skyFix.off = was; resize(); look(); } }      // none of them is to blame: leave everything as it was
  skyFix.busy = false; console.warn('Black sky: switched off ' + (skyFix.off.join(', ') || 'nothing'));
}
function applyQuality() { Q.height = { low: 600, medium: 720, high: 1080, ultra: 1440, auto: START.phone ? 600 : [720, 900, 1080, 1080][startTier] }[opt.quality] || 1080; Q.scale = 1; Q.tier = { low: 0, medium: 1, high: 2, ultra: 3, auto: startTier }[opt.quality] ?? 3; Q.wait = 3; Q.ema = 16; resize(); }
function resize() {
  const fx = Object.assign({}, SETS[Q.tier]); for (const [k] of MENU) if (opt.gfx[k] !== undefined && opt.gfx[k] !== 'auto') fx[k] = +opt.gfx[k]; if (START.phone && !(+opt.gfx.msaa)) fx.msaa = 0; for (const k of skyFix.off) fx[k] = 0; if (!skyFix.busy) skyFix.wait = 20; Q.fx = fx; DETAIL.k = LITE || opt.quality === 'auto' && Q.tier < 2 ? Math.min(1, +opt.area) : +opt.area; U.uDet.value = DETAIL.k; U.uPOM.value = fx.relief; U.uSQ.value = fx.shader;
  { const own = opt.gfx.tex, auto = opt.quality === 'auto', l = own !== undefined && own !== 'auto' ? +own : LITE ? 0 : auto ? (texAuto ??= Math.min(2, startTier)) : fx.tex; clearTimeout(texTimer); texTimer = setTimeout(() => TEX.set(l), TEX.open ? 400 : 2500); }      // Auto picks once and never swaps pictures while he plays; Ultra pictures only when asked for
  const w = innerWidth, h = innerHeight, r = Math.min(devicePixelRatio || 1, Q.height / h) * Q.scale; renderer.setPixelRatio(r); renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); pipe.size(canvas.width, canvas.height, fx);
  const want = fx.aniso + (cars.ready ? 100 : 0); if (texWas !== want) { texWas = want; const a = Math.min(fx.aniso, renderer.capabilities.getMaxAnisotropy()); for (const t of [U.tN.value, U.tBrick.value, U.tStone.value, ...cars.textures]) if (t && t.image && t.anisotropy !== a) { t.anisotropy = a; t.needsUpdate = true; } }
  world.rain.geometry.setDrawRange(0, [2200, 4200, 7000, 7600][Q.tier] * 2); world.sheets.geometry.setDrawRange(0, [900, 2200, 4200, 5200][Q.tier] * 2); world.dust.geometry.setDrawRange(0, [400, 800, 1300, 1300][Q.tier] * 2); for (const p of [world.halo, sparks, puffs]) { p.material.uniforms.uH.value = canvas.height * .83; p.material.uniforms.uFar.value = 420; } horizon.beacons.material.uniforms.uH.value = world.marks.material.uniforms.uH.value = canvas.height * .83; horizon.detail(Q.tier); actors.shade.material.uniforms.uK.value = fx.shadow ? .38 : .75; lensLook(); if (Q.live && (mode === 'pause' || mode === 'map')) pipe.render(cam);      // behind a menu nothing else would draw it again
}
function lensLook() { const u = pipe.look; u.k.value = .21 * opt.bloom; u.grain.value = opt.grain; u.vig.value = opt.vignette; }
function tuneQuality(ms, dt) {
  const hitch = ms > 120 && Q.last < 60; Q.last = ms; if (!hitch) Q.ema += (ms - Q.ema) * .06; Q.wait -= dt;      // a single hitch while something loads says nothing about speed
  if (Q.wait > 0) return;
  if (Q.ema > 23 && opt.quality === 'auto') { if (Q.tier === 3) Q.tier = 2; else if (Q.scale > .8) Q.scale = .75; else if (Q.tier === 2) Q.tier = 1; else if (Q.scale > .6) Q.scale = .6; else if (Q.tier === 1 && Q.ema > 28) Q.tier = 0; else if (Q.scale > .5 && Q.ema > 30) Q.scale = .5; else return; }
  else if (Q.ema > 28 && Q.scale > .5) Q.scale = Q.scale > .9 ? .85 : Q.scale > .8 ? .72 : Q.scale > .65 ? .6 : .5;      // a level he chose stays as it is; only the resolution gives way
  else return; Q.wait = 2.2; Q.ema = 19; Q.due = true;      // changing the size wipes the picture: it is done at the start of the next frame, just before that is drawn
}

// ---------- particles ----------
const SP = 420, PU = 190, sparks = pointCloud(SP, true), puffs = pointCloud(PU, false); scene.add(sparks, puffs);
const pool = [sparks, puffs].map((m, k) => ({ m, n: k ? PU : SP, i: 0, d: Array.from({ length: k ? PU : SP }, () => ({ life: 0 })) }));
function emit(k, x, y, z, vx, vy, vz, size, life, c, a, g = 0, grow = 0) { const p = pool[k]; p.i = (p.i + 1) % p.n; Object.assign(p.d[p.i], { x, y, z, vx, vy, vz, size, life, max: life, c, a, g, grow }); }
function burst(x, y, z, n, c = [1, .55, .35], sp = 5) { for (let i = 0; i < n; i++) emit(0, x, y, z, (Math.random() - .5) * sp, Math.random() * sp * .7, (Math.random() - .5) * sp, .3, .25 + Math.random() * .25, c, 1, 12); emit(0, x, y, z, 0, 0, 0, 1.6, .12, c, .9, 0, 6); }
// sparks: short hot streaks that fly off a blow, fall, and skip once on the ground
const STREAK = (() => {
  const n = 260, g = new THREE.InstancedBufferGeometry(), A = k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * k), k).setUsage(THREE.DynamicDrawUsage); return a; }, a0 = A(3), a1 = A(3), ac = A(4); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('a0', a0); g.setAttribute('a1', a1); g.setAttribute('ac', ac); g.instanceCount = 0;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: WARP + 'attribute vec3 a0, a1; attribute vec4 ac; varying vec4 c; varying vec2 v; void main(){ c=ac; v=position.xy; vec4 p=viewMatrix*vec4(warp(a0),1.), q=viewMatrix*vec4(warp(a1),1.); vec2 d=q.xy-p.xy; float l=length(d); vec2 s=l>1e-4?vec2(-d.y,d.x)/l:vec2(1.,0.); vec4 o=mix(p,q,position.x); o.xy+=s*position.y*(.006+.0016*-o.z); gl_Position=projectionMatrix*o; }', fragmentShader: 'varying vec4 c; varying vec2 v; void main(){ float k=(1.-abs(v.y))*smoothstep(0.,.8,v.x); gl_FragColor=vec4(c.rgb*k*c.a,1.); }' })); m.frustumCulled = false; m.renderOrder = 5; scene.add(m);
  const L = []; return { mesh: m, L,
    hit(x, y, z, dx, dz, k, floor) { const N = Math.round(12 + 20 * k); for (let i = 0; i < N; i++) { if (L.length >= n) L.shift(); const a = Math.random() * 6.283, u = Math.random(), s = (2.5 + 8.5 * u * u) * (.7 + .6 * k), side = (Math.random() - .5) * 1.7; L.push({ x, y, z, vx: (dx * (.35 + Math.random()) - dz * side) * s * .8, vy: (Math.random() * 1.15 - .15) * s * .75 + Math.sin(a), vz: (dz * (.35 + Math.random()) + dx * side) * s * .8, t: 0, life: .22 + Math.random() * .5, f: floor, hot: .7 + Math.random() * .6 }); } emit(0, x, y, z, 0, 0, 0, 1.1 + 1.5 * k, .09, [1, .82, .55], 1, 0, 5); if (k > .5) emit(1, x, y, z, dx * .6, .5, dz * .6, .3, .4, [.34, .33, .33], .22, 0, 1.6); },
    step(dt) { let c = 0; for (let i = L.length - 1; i >= 0; i--) { const s = L[i]; s.t += dt; if (s.t > s.life) { L.splice(i, 1); continue; } s.vy -= 13 * dt; const k = Math.exp(-dt * 1.8); s.vx *= k; s.vy *= k; s.vz *= k; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; if (s.y < s.f + .02) { s.y = s.f + .02; s.vy = Math.abs(s.vy) * .38; s.vx *= .6; s.vz *= .6; } const u = s.t / s.life, w = .034; a0.setXYZ(c, s.x - s.vx * w, s.y - s.vy * w, s.z - s.vz * w); a1.setXYZ(c, s.x, s.y, s.z); ac.setXYZW(c++, 4.2 * s.hot, (3.1 - 2.2 * u) * s.hot, (1.7 - 1.7 * u) * s.hot, 1 - u * u); } g.instanceCount = c; if (c) a0.needsUpdate = a1.needsUpdate = ac.needsUpdate = true; } };
})();
// where the blow lands: the fist or boot that is out, else between the two of them
function struck(e, dx, dz, k) { const p = P.pts, J_ = [21, 24, 39, 42]; let x = e.x - dx * .38, y = e.y + 1.35 * e.scale, z = e.z - dz * .38; if (flat(P, e) < 2.6) { let b = .55; for (const i of J_) { const d = hyp(p[i] - e.x, p[i + 2] - e.z) - .15; if (p[i + 1] > e.y + .5 && d < b) { b = d; x = p[i]; y = p[i + 1]; z = p[i + 2]; } } } STREAK.hit(x, y, z, dx, dz, k, world.floorAt(e.x, e.z, e.y + .5)); }
function stepParticles(dt) {
  STREAK.step(dt);
  for (const p of pool) { const a = p.m.geometry.attributes; let live = false; for (let i = 0; i < p.n; i++) { const q = p.d[i]; if (q.life > 0) { live = true; q.life -= dt; q.vy -= q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.size += q.grow * dt; const f = clamp(q.life / q.max, 0, 1); a.position.setXYZ(i, q.x, q.y, q.z); a.size.setX(i, q.size); a.tint.setXYZW(i, q.c[0], q.c[1], q.c[2], q.a * f); } else a.tint.setW(i, 0); } if (live || p.was) a.position.needsUpdate = a.size.needsUpdate = a.tint.needsUpdate = true; p.was = live; p.m.visible = live; }
}

// ---------- sound: all synthesised ----------
const Snd = (() => {
  let muff, dull, clean, under = false; // in raven sight the whole mix goes under water; the pulse stays clear
  function muffle(on) { if (!ac || on === under) return; under = on; const t = ac.currentTime; muff.frequency.cancelScheduledValues(t); muff.frequency.setTargetAtTime(on ? 340 : 21000, t, on ? .10 : .22); muff.Q.setTargetAtTime(on ? 1.1 : .3, t, .1); dull.gain.setTargetAtTime(on ? .62 : 1, t, .15); }
  function pulse(k) { if (!ac) return; const t = ac.currentTime + .01; for (const [at, f, g] of [[0, 62, 1], [.17, 50, .68]]) { const o = ac.createOscillator(), v = ac.createGain(); o.frequency.setValueAtTime(f * 1.5, t + at); o.frequency.exponentialRampToValueAtTime(f * .62, t + at + .13); v.gain.setValueAtTime(.0001, t + at); v.gain.exponentialRampToValueAtTime(.55 * g * k, t + at + .012); v.gain.exponentialRampToValueAtTime(.0006, t + at + .24); o.connect(v); v.connect(clean); o.start(t + at); o.stop(t + at + .28); } }
  let ac, out, noise, howl, hush2, wind, rainG, mus = 0, next = 0, beat = 0;
  function start() {
    if (ac) { ac.resume(); return; } try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    out = ac.createGain(); out.gain.value = opt.volume; const lim = ac.createDynamicsCompressor(); muff = ac.createBiquadFilter(); muff.type = 'lowpass'; muff.frequency.value = 21000; muff.Q.value = .3; dull = ac.createGain(); clean = ac.createGain(); clean.gain.value = opt.volume; out.connect(muff); muff.connect(dull); dull.connect(lim); clean.connect(lim); lim.connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (f, q, g) => { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), v = ac.createGain(); s.buffer = noise; s.loop = true; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; v.gain.value = g; s.connect(b); b.connect(v); v.connect(out); s.start(); return { v, b }; };
    rainG = loop(3800, .3, .035); wind = loop(500, .8, 0); howl = loop(330, 5, 0); hush2 = loop(1500, .5, 0); next = ac.currentTime + .1; loadAll();
  }
  function tone(f0, f1, len, g, type = 'sine', at = 0) { if (!ac) return; const t = ac.currentTime + at, o = ac.createOscillator(), v = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len); v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(.0008, t + len); o.connect(v); v.connect(out); o.start(t); o.stop(t + len + .02); }
  function hiss(f, len, g, q = 1, at = 0, type = 'bandpass') { if (!ac) return; const t = ac.currentTime + at, s = ac.createBufferSource(), b = ac.createBiquadFilter(), v = ac.createGain(); s.buffer = noise; b.type = type; b.frequency.value = f; b.Q.value = q; v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(.0008, t + len); s.connect(b); b.connect(v); v.connect(out); s.start(t, Math.random()); s.stop(t + len + .02); }
  // recorded sounds (CC0, see the controls screen); if one is missing the synthesised version plays instead
  const NAMES = ['grapple-fire', 'grapple-reel', 'grapple-hit', 'cape-flap', 'thunder', 'shot', 'splash', 'crash', 'sea', 'fire', 'traffic', ...['step', 'punch', 'heavy'].flatMap(n => [0, 1, 2, 3].map(i => n + i))], any = n => n + (Math.random() * 4 | 0), buf = {}; let reeling = null;
  const loadAll = () => NAMES.forEach(n => grab('sfx/' + n + '.mp3', 'arrayBuffer', 3).then(b => ac.decodeAudioData(b)).then(b => { buf[n] = b; }).catch(() => {}));
  function sample(n, g, rate = 1, low = 0, loop = false) { if (!ac || !buf[n]) return null; const s = ac.createBufferSource(), v = ac.createGain(); s.buffer = buf[n]; s.playbackRate.value = rate; s.loop = loop; v.gain.value = g; let e = s; if (low) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = low; s.connect(f); e = f; } e.connect(v); v.connect(out); s.start(); return { s, v }; }
  function reel(on) { if (reeling) { const r = reeling; reeling = null; r.v.gain.setTargetAtTime(0, ac.currentTime, .03); r.s.stop(ac.currentTime + .2); } if (on) { reeling = sample('grapple-reel', .5, .9, 0, true); if (reeling) reeling.s.playbackRate.linearRampToValueAtTime(1.7, ac.currentTime + 1.1); } }
  // living city: engines of the three nearest cars, the train, the shore, burning drums
  const motors = []; let beds = null;
  function city(cars, train, shore, fire, low) {
    if (!ac) return; const t = ac.currentTime; if (!motors.length) for (let i = 0; i < 3; i++) { const o = ac.createOscillator(), o2 = ac.createOscillator(), f = ac.createBiquadFilter(), v = ac.createGain(), n = ac.createBufferSource(), nf = ac.createBiquadFilter(), nv = ac.createGain(); o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 260; v.gain.value = 0; n.buffer = noise; n.loop = true; nf.type = 'bandpass'; nf.frequency.value = 900; nv.gain.value = 0; o.connect(f); o2.connect(f); f.connect(v); v.connect(out); n.connect(nf); nf.connect(nv); nv.connect(out); o.start(); o2.start(); n.start(0, i); motors.push({ o, o2, f, v, nf, nv }); }
    motors.forEach((m, i) => { const c = cars[i], g = c ? clamp(1 - c[0] / 42, 0, 1) ** 2 : 0, s = c ? c[1] : 0; m.o.frequency.setTargetAtTime(34 + s * 5.2 % 38, t, .08); m.o2.frequency.setTargetAtTime(17 + s * 2.6 % 19, t, .08); m.f.frequency.setTargetAtTime(170 + s * 34, t, .1); m.v.gain.setTargetAtTime(g * .11, t, .08); m.nf.frequency.setTargetAtTime(500 + s * 95, t, .1); m.nv.gain.setTargetAtTime(g * s * .011, t, .1); });
    if (!beds && buf.sea && buf.fire && buf.traffic) { const L = (n, r, lp) => sample(n, .0001, r, lp, true); beds = { sea: L('sea', .8, 1400), fire: L('fire', 1, 0), traffic: L('traffic', 1, 900), train: null }; const n = ac.createBufferSource(), f = ac.createBiquadFilter(), v = ac.createGain(); n.buffer = noise; n.loop = true; f.type = 'lowpass'; f.frequency.value = 210; v.gain.value = 0; n.connect(f); f.connect(v); v.connect(out); n.start(); beds.train = v; } if (beds) { beds.sea.v.gain.setTargetAtTime(shore * .4, t, .5); beds.fire.v.gain.setTargetAtTime(fire * .5, t, .3); beds.traffic.v.gain.setTargetAtTime(low * .10, t, .8); beds.train.gain.setTargetAtTime(train * 1.3, t, .2); }
  }
  // police sirens: a slow wail for the first car, a quick yelp for the second; pitch bends as they come and go
  const horns = []; let tyre = null;
  function sirens(L, skid) {
    if (!ac) return; const t = ac.currentTime; if (!horns.length) { for (let i = 0; i < 2; i++) { const o = ac.createOscillator(), o2 = ac.createOscillator(), f = ac.createBiquadFilter(), v = ac.createGain(), p = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain(); o.type = 'sawtooth'; o2.type = 'triangle'; f.type = 'lowpass'; f.Q.value = 1.2; v.gain.value = 0; o.connect(f); o2.connect(f); f.connect(v); v.connect(p); p.connect(out); o.start(); o2.start(); horns.push({ o, o2, f, v, p }); } const n = ac.createBufferSource(), b = ac.createBiquadFilter(), v = ac.createGain(); n.buffer = noise; n.loop = true; b.type = 'bandpass'; b.frequency.value = 1750; b.Q.value = 7; v.gain.value = 0; n.connect(b); b.connect(v); v.connect(out); n.start(); tyre = { v, b }; }
    horns.forEach((h, i) => { const c = L[i], u = t * (i ? 2.9 : .32) % 1, w = 610 + 560 * (.5 - .5 * Math.cos(u * 6.283)), q = c ? w * (1 + c.close / 340) : w; h.o.frequency.setTargetAtTime(q, t, .03); h.o2.frequency.setTargetAtTime(q * 1.006, t, .03); h.v.gain.setTargetAtTime(c ? clamp(1 - c.d / 95, 0, 1) ** 2.2 * (c.clear ? 1 : .4) * (i ? .05 : .07) : 0, t, .25); h.f.frequency.setTargetAtTime(c ? 350 + (c.clear ? 3000 : 900) * clamp(1 - c.d / 95, 0, 1) : 350, t, .15); if (c && h.p.pan) h.p.pan.setTargetAtTime(c.pan * .75, t, .08); }); tyre.v.gain.setTargetAtTime(skid * .5, t, .05); tyre.b.frequency.setTargetAtTime(1500 + skid * 700, t, .1);
  }
  const fx = {
    beat: () => { tone(62, 38, .16, .55); tone(56, 34, .18, .42, 'sine', .21); },
    // leather wings: many soft, quick beats that thin out as they leave, and a few thin squeaks
    bats: n => { sample('cape-flap', .13, 2.2); for (let i = 0; i < 9 + n * 3; i++) { const at = Math.pow(Math.random(), 1.4) * 1.5; hiss(620 + Math.random() * 900, .05, .15 * (1 - at / 1.8), 1.1, at); } for (let i = 0; i < 2 + n * .6; i++) { const at = .05 + Math.random() * 1.3, f = 5200 + Math.random() * 1900; for (let k = 0; k < 2; k++) tone(f, f * .68, .04, .022 * (1 - at / 1.8), 'triangle', at + k * .065); } },
    screech: () => { hiss(1900, .9, .5, 7); tone(1250, 760, .8, .05, 'sawtooth'); },
    hit: () => { sample(any('punch'), 1.9, .86 + Math.random() * .22); sample(any('heavy'), .55, 1.15, 900); tone(165, 44, .17, .75); hiss(1500, .07, .42); }, heavy: () => { sample(any('heavy'), 1.95, .78 + Math.random() * .18); sample(any('punch'), .9, .7); tone(112, 28, .42, 1.25); hiss(650, .22, .6); }, bump: () => { sample(any('heavy'), .8, .8 + Math.random() * .2); tone(110, 32, .3, .6); }, plate: () => { tone(640, 380, .12, .1, 'square'); hiss(4200, .06, .2, 2); }, jerk: () => { sample('grapple-hit', .5, .62); tone(150, 52, .22, .6); hiss(2400, .12, .25, 1); }, splash: () => { sample('splash', 1, .8); hiss(700, .9, .5, .4); }, crash: () => sample('crash', .9), honk: k => { for (const f of [392, 494]) tone(f, f * .995, .38, .05 * k, 'sawtooth'); }, chime: k => [659, 523, 392].forEach((f, i) => tone(f, f, 1.3, .07 * k, 'sine', i * .36)), hover: () => tone(880, 940, .05, .025, 'triangle'), press: () => { tone(330, 660, .12, .06, 'triangle'); hiss(5200, .04, .08); }, block: () => { tone(900, 700, .16, .16, 'square'); tone(1340, 1290, .3, .1, 'triangle'); },
    whoosh: () => hiss(900, .16, .2, 1.4), pass: k => { hiss(520, .75, .45 * k, .7); hiss(1700, .4, .2 * k, .8, .08); tone(150, 88, .7, .16 * k, 'sawtooth'); }, counter: () => { hiss(1400, .1, .4); tone(520, 1040, .1, .12, 'triangle'); }, zip: () => { sample('grapple-fire', .95, .96 + Math.random() * .08) || hiss(900, .2, .5); hiss(1800, .16, .3, .6); }, hook: () => { sample('grapple-hit', .8, .94 + Math.random() * .1) || tone(700, 500, .2, .15, 'square'); }, warn: () => tone(980, 980, .09, .1, 'triangle'),
    red: () => { tone(300, 280, .22, .16, 'square'); }, disc: () => hiss(4200, .2, .2, 5), smoke: () => hiss(600, .9, .5, .5), light: () => [262, 392, 523, 659].forEach((f, i) => tone(f, f, 1.4, .12, 'triangle', i * .11)), pick: () => [784, 988, 1319].forEach((f, i) => tone(f, f, .3, .09, 'triangle', i * .06)),
    alert: () => { tone(420, 610, .3, .12, 'sawtooth'); }, shot: () => { sample('shot', .8); hiss(1500, .18, .5, .4); tone(220, 50, .12, .5); }, down: () => tone(200, 60, .9, .4, 'triangle'), stun: () => { hiss(5200, .3, .35, 1); tone(1800, 300, .2, .08, 'square'); }, thunder: (k = .5) => { sample('thunder', .25 + k * .75, .72 + k * .25, 300 + k * k * 6000); hiss(90, 3.4, .25 + k * .4, .4, .1, 'lowpass'); }, step: () => { sample(any('step'), .42, .85 + Math.random() * .3) || hiss(320, .05, .1); }, flap: () => { sample('cape-flap', .7, .9 + Math.random() * .15) || hiss(380, .25, .3, .7); }
  };
  // the wind itself: a low moan that rises with gusts and height, and a hiss of air round corners
  function gale(force, gust, high) { if (!ac) return; const t = ac.currentTime, k = clamp(force / 12, 0, 1.3) * (.35 + .65 * high); howl.v.gain.setTargetAtTime(k * (.05 + gust * .3), t, .5); howl.b.frequency.setTargetAtTime(250 + gust * 230 + high * 90, t, .6); hush2.v.gain.setTargetAtTime(k * (.012 + gust * .05), t, .35); hush2.b.frequency.setTargetAtTime(900 + gust * 1300, t, .4); }
  function tick(speed, fight, hidden) {
    if (!ac) return; const now = ac.currentTime; if (mode === 'title') { next = now + .2; wind.v.gain.setTargetAtTime(.02, now, .4); return; } wind.v.gain.setTargetAtTime(clamp(speed / 34, 0, 1) ** 2 * .3, now, .15); wind.b.frequency.setTargetAtTime(280 + speed * 20, now, .2);
    mus += ((fight ? 1 : hidden ? .35 : 0) - mus) * .03; const roots = [55, 55, 65.4, 49];
    while (next < now + .12) {                     // eight-step bar: low pulse, drums only in a fight
      const at = next - now, r = roots[(beat >> 4) % 4], s = beat % 16;
      if (s === 0) { tone(r, r, 3.6, .09, 'triangle', at); tone(r * 1.498, r * 1.498, 3.6, .035, 'sine', at); }
      if (mus > .25 && s % 4 === 0) tone(r * 2, r, .3, .12 * mus, 'triangle', at);
      if (mus > .6) { if (s % 4 === 0) tone(110, 38, .2, .42 * mus, 'sine', at); if (s % 8 === 4) hiss(1500, .13, .2 * mus, .6, at); if (s % 2) hiss(7000, .035, .06 * mus, 1, at); tone(r * [2, 2, 3, 2, 2.38, 2, 3, 3.56][s % 8], r * 2, .1, .05 * mus, 'sawtooth', at); }
      else if (s === 10 && Math.random() < .6) tone(r * 6, r * 5.94, 1.8, .018, 'sine', at);
      next += mus > .6 ? .13 : .22; beat++;
    }
    if (next < now) next = now;
  }
  return { start, tick, gale, city, sirens, play: (n, k) => fx[n] && fx[n](k), audio: () => ac && { ac, out }, reel, rain: v => { if (ac) rainG.v.gain.setTargetAtTime(.012 + v * .06, ac.currentTime, .6); }, muffle, pulse, vol: () => out && (clean.gain.value = out.gain.value = opt.volume), hush: h => ac && (h ? ac.suspend() : ac.resume()) };
})();

const grapple = makeGrapple(scene, world, { thud: k => { Snd.play(k > .5 ? 'bump' : 'step'); V.shake = Math.max(V.shake, .06 + k * .2); }, bite: a => { Snd.play('hook'); Snd.reel(1); burst(a.x, a.y, a.z, 9, [1, .8, .5], 4); V.shake = .08; }, scrape: (x, y, z) => emit(0, x, y, z, 0, 1, 0, .16, .25, [1, .7, .4], .8, 9), jerk: () => { V.shake = .34; V.punch = -9; Snd.play('jerk'); cape.spread(1.2); }, top: () => Snd.reel(0) });
const voices = makeVoices(() => Snd.audio(), (who, text, len) => { $('barkW').textContent = who; $('barkT').textContent = text; $('bark').className = 'on'; barkT = len; }, opt); let barkT = 0;
const bark = (e, kind, force) => voices.say(e, kind, flat(e, P), force);
const weather = makeWeather(scene, horizon.scene, world, emit, (n, k) => Snd.play(n, k)); weather.set(opt.weather);

// ---------- input ----------
const keys = {}, tap = {}, look = { x: 0, y: 0 }; let locked = false, everLocked = false, freeLook = false, edge = 0;
const BIND = { KeyW: 'fwd', ArrowUp: 'fwd', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', ShiftLeft: 'sprint', ShiftRight: 'sprint', Space: 'jump', KeyC: 'crouch', KeyQ: 'zip', KeyE: 'use', KeyF: 'disc', KeyG: 'smoke', KeyX: 'stun', KeyR: 'finish', KeyV: 'sight', KeyT: 'limp', KeyM: 'map', KeyP: 'pause', Escape: 'pause' };
let jumpAt = -1e9; const press = a => { if (a === 'jump' && !keys.jump) { const n = performance.now(); if (n - jumpAt < 320) { tap.roll = .22; jumpAt = -1e9; } else jumpAt = n; } if (!keys[a]) tap[a] = .22; keys[a] = true; }, release = a => { keys[a] = false; };
addEventListener('keydown', e => { const a = BIND[e.code]; if (!a || e.ctrlKey || e.metaKey) return; if (mode === 'play') e.preventDefault(); else if (mode === 'map' ? !['map', 'pause'].includes(a) : a !== 'pause') return; else if (mode === 'title') { if (e.code === 'Escape' && $('title').hidden) goBack(); return; } if (e.repeat) return; if (a === 'map' || mode === 'map') { chart.toggle(); return; } if (a === 'pause') { if (mode === 'play') pause(); else if (mode === 'pause') $('pause').hidden ? goBack() : resume(); return; } press(a); });
addEventListener('keyup', e => { const a = BIND[e.code]; if (a) release(a); });
addEventListener('mousedown', e => { if (mode !== 'play' || e.target !== canvas) return; if (!locked && !freeLook) return grabMouse(); if (e.button === 0) press('strike'); if (e.button === 2) press('counter'); if (e.button === 1) { e.preventDefault(); press('disc'); } });
addEventListener('mouseup', e => { if (e.button === 0) release('strike'); if (e.button === 2) release('counter'); if (e.button === 1) release('disc'); });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => { if (mode !== 'play') return; if (locked || freeLook) { look.x += clamp(e.movementX, -160, 160); look.y += clamp(e.movementY, -160, 160); } const q = e.clientX / innerWidth; edge = !locked && freeLook ? (q > .92 ? 1 : q < .08 ? -1 : 0) : 0; });
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; if (locked) everLocked = true; else if (everLocked && (mode === 'play' || mode === 'map')) { chart.close(); pause(); } });
document.addEventListener('pointerlockerror', () => { if (!everLocked) freeLook = true; });
function grabMouse() { if (TOUCH.on) return; try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { if (!everLocked) freeLook = true; }); } catch { freeLook = true; } }
// a hidden tab costs nothing: the game pauses, the frame loop idles and the sound stops
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (mode === 'map') chart.close(); pause(); store(KEY, save); Snd.hush(true); } else if (mode !== 'pause' && mode !== 'map') Snd.hush(false); });
addEventListener('blur', () => { if (touch) touch.drop(); for (const k in keys) keys[k] = false; if (mode === 'map') chart.close(); if (mode === 'play') pause(); });
const took = a => { if (tap[a] > 0) { tap[a] = 0; return true; } return false; };
let touch = null; const PADMAP = { 0: 'jump', 1: 'use', 2: 'strike', 3: 'counter', 4: 'disc', 5: 'zip', 6: 'stun', 7: 'sprint', 8: 'smoke', 10: 'crouch', 11: 'finish', 12: 'sight', 13: 'limp', 14: 'map' }, padWas = {}, stick = { x: 0, y: 0 };
function readPad(dt) { padStep(dt); if (touch) touch.step(dt, stick); }
function padStep(dt) {
  const g = navigator.getGamepads && [...navigator.getGamepads()].find(p => p && p.connected); stick.x = stick.y = 0; if (!g) return; const dz = v => Math.abs(v) < .18 ? 0 : v;
  stick.x = dz(g.axes[0] || 0); stick.y = dz(g.axes[1] || 0); look.x += dz(g.axes[2] || 0) * 1300 * dt; look.y += dz(g.axes[3] || 0) * 850 * dt;
  for (const b in PADMAP) { const d = g.buttons[b] && g.buttons[b].pressed; if (d && !padWas[b]) PADMAP[b] === 'map' ? chart.toggle() : press(PADMAP[b]); if (!d && padWas[b]) release(PADMAP[b]); padWas[b] = d; }
  const st = g.buttons[9] && g.buttons[9].pressed; if (st && !padWas[9]) mode === 'play' ? pause() : mode === 'pause' && resume(); padWas[9] = st;
}

// ---------- hero ----------
const P = makeBody({ vx: 0, vy: 0, vz: 0, hp: 100, arm: 60, lean: 0, jolt: 0, state: 'move', t: 0, ground: true, combo: 0, comboT: 0, best: 0, finAt: 8, safe: 0, crouch: false, sail: 0, load: 1, wing: 1, beat: 0, spent: false, opened: false, bank: 0, smokes: 3, discT: 0, stunT: 0, hero: true, own: true, push: 0, heavy: 0, turn: null, calm: 9, airT: 0, top: 0, limpT: 0 });
const V = { yaw: Math.PI * .75, pitch: -.12, dist: 4.6, x: 0, y: 0, z: 0, shake: 0, side: .55, fov: 62, roll: 0, punch: 0 };
const has = k => !!save.up[k], maxHp = () => [100, 125, 150, 180][save.up.hp || 0], maxArm = () => [60, 85, 110, 140][save.up.arm || 0], finCost = () => has('fin') ? 5 : 8;
let mode = 'title', clock = 0, slow = 1, slowT = 0, stop = 0, sight = false, sightK = 0;
const slowmo = (s, t) => { slow = s; slowT = t; };
const go = (s, d) => { P.state = s; P.t = 0; Object.assign(P, d); };

function wish() {                                  // direction asked for, relative to the camera
  let f = (keys.fwd ? 1 : 0) - (keys.back ? 1 : 0) - stick.y, r = (keys.right ? 1 : 0) - (keys.left ? 1 : 0) + stick.x; const n = hyp(f, r); if (n < .1) return null; const m = Math.min(1, n); f /= n; r /= n;
  const s = Math.sin(V.yaw), c = Math.cos(V.yaw); return { x: s * f - c * r, z: c * f + s * r, m };
}
const face = (yaw, k) => { P.yaw += angDiff(yaw, P.yaw) * k; };

let hook = null, hookFar = null, hookT = 0; const solidWorld = { gather: world.gather, clearOf: world.clearOf, floorAt: (x, z, y) => world.heroFloor(x, z, y), pushOut: (o, r, h) => { const w = world.pushOut(o, r, h); world.skin.touch(o, r, h, w); return w; } };
function findHook() {                              // the ledge closest to where you look
  cam.getWorldDirection(lookDir); const dx = lookDir.x, dy = lookDir.y, dz = lookDir.z, best = []; let fa = .972; hookFar = null;
  for (const h of world.hooks) { const x = h[0] - cam.position.x, y = h[1] - cam.position.y, z = h[2] - cam.position.z, d = hyp(x, y, z); if (d > 90 || d < 5 || Math.abs(h[0]) > world.limit - 3 || Math.abs(h[2]) > world.limit - 3) continue; if (h[1] < P.y + 1.6 && hyp(h[0] - P.x, h[2] - P.z) < 7) continue; const a = (x * dx + y * dy + z * dz) / d; if (a < .955) continue; const D = hyp(h[0] - P.x, h[1] - P.y - 1.5, h[2] - P.z); if (D > GRAPPLE.reach) { if (a > fa && D < 68) { fa = a; hookFar = h; hookFar.d = D; } continue; } best.push([a - d * .0006 + (h[1] > P.y ? .004 : 0) + (h[5] ? .011 : 0), h]); }
  best.sort((a, b) => b[0] - a[0]); hook = null;
  for (const [, h] of best.slice(0, 7)) if (world.sees(P.x, P.y + 1.5, P.z, h[0] - h[3] * .4, h[1] + .5, h[2] - h[4] * .4)) { hook = h; break; }
}

const inFight = () => foes.some(e => e.alert && e.hp > 0 && flat(e, P) < 11 && Math.abs(e.y - P.y) < 3);
function aimFoe(range, w) {
  const dx = w ? w.x : Math.sin(V.yaw), dz = w ? w.z : Math.cos(V.yaw); let best = null, bs = 1e9;
  for (const e of foes) { if (e.hp <= 0 || !e.live) continue; const d = flat(e, P); if (d > range || Math.abs(e.y - P.y) > 2.4) continue; const a = ((e.x - P.x) * dx + (e.z - P.z) * dz) / (d || 1); if (a < .1 && d > 2.6 || d > 2.5 && !world.sees(P.x, P.y + 1.2, P.z, e.x, e.y + 1.2, e.z)) continue; const s = d * .55 - a * 5 - (e.stun > 0 ? .8 : 0); if (s < bs) { bs = s; best = e; } }
  return best;
}
function bumpCombo(n = 1) { P.combo += n; P.comboT = has('flow') ? 4 : 2.8; if (P.combo > save.best) save.best = P.combo; }
function dropCombo() { P.combo = P.cycle = 0; P.finAt = finCost(); }

// every fifth blow in a row ends the cycle: he whirls round and lashes the cape across their eyes
function startCloak(e) { P.cycle = 0; go('cloak', { foe: e, sx: P.x, sz: P.z, yaw0: Math.atan2(e.x - P.x, e.z - P.z), endT: 1.05, lashed: false, done: false }); P.safe = 1.1; e.held = Math.max(e.held, .5); if (e.state === 'windup' || e.state === 'lunge') e.state = 'fight'; Snd.play('whoosh'); Snd.play('flap'); }
function lash() {
  slowmo(.32, .4); Snd.play('flap'); Snd.play('whoosh'); V.punch = Math.max(V.punch, 5); let n = 0;
  for (const e of foes) if (e.hp > 0 && e.live && flat(e, P) < 3.5 && Math.abs(e.y - P.y) < 2) { alertGroup(e.group); n++; e.aimT = 0; e.kx = (e.x - P.x) * 1.4; e.kz = (e.z - P.z) * 1.4; if (e.type === 'boss') { e.held = .8; continue; } e.stun = Math.max(e.stun, e.type === 'brute' ? 3.2 : 3.8); e.state = 'daze'; e.t = 0; e.blind = 1; for (let i = 0; i < 5; i++) emit(1, e.x, e.y + 1.62 * e.scale, e.z, (Math.random() - .5) * 3, Math.random() * 1.5, (Math.random() - .5) * 3, .22, .5, [.02, .025, .03], .8, 3, 1); }
  bumpCombo(1); if (n) hint('Blinded by the cape. Hit them while they cannot see.');
}
function startStrike(w) {
  const e = aimFoe(P.combo > 0 ? 9.5 : 6.5, w); Snd.play('whoosh');
  if (!e) { go('strike', { foe: null, kind: P.combo % 2, hitT: .14, endT: .34, done: false }); dropCombo(); return; }
  if ((P.cycle || 0) >= 4 && flat(e, P) < 5) return startCloak(e);
  const d = flat(e, P), crit = P.state === 'strike' && P.done && P.t - P.hitT < .24 && P.t - P.hitT > .06; let k; do k = Math.random() * 5 | 0; while (k === P.kind);
  go('strike', { foe: e, kind: k, hitT: clamp(d / 26, .12, .36), endT: 0, done: false, crit, sx: P.x, sz: P.z }); P.endT = P.hitT + .3; e.held = Math.max(e.held, P.hitT + .05);
}
// flying kick: from a sprint, a jump or the air. Time all but stops just before the boot lands
function kickFoe(near, far) {
  const s = Math.sin(V.yaw), c = Math.cos(V.yaw); let best = null, bs = 1e9; for (const e of foes) { if (e.hp <= 0 || !e.live) continue; const x = e.x - P.x, z = e.z - P.z, d = hyp(x, e.y - P.y, z), f = hyp(x, z) || 1; if (d < near || d > far || (x * s + z * c) / f < .45 || e.y - P.y > 2.5) continue; const q = d - 8 * (x * s + z * c) / f; if (q < bs && world.sees(P.x, P.y + 1.1, P.z, e.x, e.y + 1.2, e.z)) { bs = q; best = e; } } return best;
}
function startKick(e) {
  const d = hyp(e.x - P.x, e.y - P.y, e.z - P.z); e.held = 2.5; if (e.state === 'windup' || e.state === 'lunge') e.state = 'fight'; go('divekick', { foe: e, sx: P.x, sy: P.y, sz: P.z, endT: clamp(d / 18, .3, 1.15), slowed: false, kickLean: 0, hop: P.y < e.y + 1.4 ? clamp(d * .1, .5, 1.25) : .15 }); P.ground = false; P.crouch = false; P.heavy = 0; P.safe = 2; Snd.play('whoosh'); Snd.play('flap'); { const a = Math.atan2(e.x - P.x, e.z - P.z), side = k => world.eye(e.x, e.y + 1.4, e.z, -Math.sin(a + k), 0, -Math.cos(a + k), 6); V.orbTo = side(1.2) > side(-1.2) ? 1.2 : -1.2; }
}
function startCounter() {
  const L = foes.filter(e => e.hp > 0 && (e.state === 'windup' || e.state === 'lunge') && !e.big && flat(e, P) < 6 && Math.abs(e.y - P.y) < 2);
  if (!L.length) { if (P.state === 'move' && inFight()) go('counter', { foe: null, endT: .32, done: true, kind: 0 }); return; }
  L.sort((a, b) => flat(a, P) - flat(b, P)); go('counter', { foe: L[0], group: L.slice(0, 3), endT: .62, done: false, kind: 1 + (Math.random() * 4 | 0) }); P.safe = .7; for (const e of P.group) { e.state = 'caught'; e.t = 0; e.held = .5; } Snd.play('counter'); slowmo(.55, .28);
}

function hurtFoe(e, dmg, dx, dz, o = {}) {
  if (e.hp <= 0) return false; const facing = Math.sin(e.yaw) * -dx + Math.cos(e.yaw) * -dz > .1;
  if (!o.force && e.stun <= 0) {
    if (e.type === 'shield' && facing && e.alert) { Snd.play('block'); struck(e, -dx * .5, -dz * .5, .3); hint('Shields block strikes. Press X to stun him first, or vault past him with Space.'); e.held = .15; return false; }
    if (e.type === 'brute' && e.alert) { Snd.play('block'); hint('Brutes shrug off strikes. Stun him with X, then hit him while he is dazed.'); struck(e, -dx * .5, -dz * .5, .3); return false; }
    if (e.type === 'boss') dmg *= .34;
    if (e.guard > 0 && facing && e.alert && !o.heavy) { e.guard = .5; Snd.play('block'); struck(e, -dx * .5, -dz * .5, .3); hint('He has his guard up. Time a strike just as the last one lands, stun him with X, or counter.'); e.held = .1; return false; }
    if ((e.type === 'thug' || e.type === 'cutter') && (e.took = (e.took || 0) + 1) % 3 === 2) e.guard = 1.3;
  }
  e.hp -= dmg; e.flash = 1; alertGroup(e.group); struck(e, dx, dz, o.heavy ? 1 : .45); Snd.play(o.heavy ? 'heavy' : 'hit'); stop = Math.max(stop, o.heavy ? .07 : .035); V.shake = Math.max(V.shake, o.heavy ? .22 : .1);
  if (e.hp > 0 && Math.random() < .22) bark(e, 'hurt'); if (e.hp <= 0) { knockOut(e, dx, dz, o); const L = e.group.foes.filter(f => f.hp > 0); if (L.length === 1 && L[0].type !== 'boss') bark(L[0], 'last', true); } else if (e.type === 'boss') { if (e.stun <= 0 && e.state !== 'windup' && e.state !== 'lunge') e.held = .12; } else if (e.stun <= 0) { e.state = 'stagger'; e.t = 0; e.held = o.heavy ? 1 : .6; e.kx = dx * (o.heavy ? 6 : 3.2); e.kz = dz * (o.heavy ? 6 : 3.2); }
  return true;
}
function knockOut(e, dx, dz, o = {}) {
  P.arm = Math.min(maxArm(), P.arm + (o.soft ? 14 : 6));
  e.hp = 0; e.state = 'ko'; e.alert = false; e.stun = 0; e.koT = 0; const g = e.group, left = g.foes.filter(f => f.hp > 0).length, last = !left && !g.quiet && g.foes.some(f => f !== e), f = o.soft ? .4 : last ? 9 : o.heavy ? 7 : 4.8;
  goLimp(e, dx * f, o.soft ? .3 : f * .62, dz * f, o.soft ? .6 : 4); save.kos++; { const n = Math.round((e.type === 'thug' ? 20 : e.type === 'boss' ? 250 : e.type === 'brute' ? 50 : 35) * (1 + Math.min(P.combo, 30) * .03)); gainXp(n); popXp(n, e.x, e.y + 1.9 * e.scale, e.z); }
  if (last && !o.soft) { slowmo(.22, .75); V.shake = .3; }
  if (!left) { P.hp = Math.min(maxHp(), P.hp + 45); P.smokes = has('smoke') ? 5 : 3; g.done = true; if (!g.story) toast('Street cleared'); }
}
function throwHero(s, c) { if (['hurt', 'move'].includes(P.state) && P.hp > 0) { goLimp(P, s * 7, 4, c * 7, 4); go('limp', { limpT: .55 }); P.safe = 1.3; } }
let hurtK = 0, beatT = 0, fleeing = false;
// red edges: a hard flash with every blow, then a slow heartbeat for as long as he is badly hurt, with the way out spelled out
// the heartbeat sensor: hearts of the men nearby, drawn as one trace. The nearer they are, and the more of them have seen him, the harder it beats
const ecg = { g: $('ecg').getContext('2d'), at: 0, ph: 0, y: 0, k: 0, tick: 0 };
function sensor(real) {
  let near = 1e9, n = 0, hot = false; for (const e of foes) if (e.live && e.hp > 0) { const d = hyp(e.x - P.x, e.y - P.y, e.z - P.z); if (d < 42) { n++; near = Math.min(near, d); hot = hot || e.alert; } }
  const on = n > 0 && P.state !== 'dead'; ecg.k += ((on ? 1 : 0) - ecg.k) * Math.min(1, real * 6); css('pulse', 'opacity', ecg.k.toFixed(2)); if (ecg.k < .02 || mode !== 'play') return;
  const c = on ? 1 - near / 42 : 0, bpm = on ? 58 + 62 * c + (hot ? 34 : 0) : 58, was = ecg.ph; ecg.ph = (ecg.ph + real * bpm / 60) % 1; if (on && ecg.ph < was) { if (sight) Snd.pulse(.35 + .65 * c); $('pulse').animate([{ '--b': 1 }, { '--b': 0 }], 300); css('heart', 'transform', 'scale(1.28)'); ecg.tick = .12; } if (ecg.tick > 0 && (ecg.tick -= real) <= 0) css('heart', 'transform', 'scale(1)');
  if (on) { put('pulseN', n === 1 ? '1 man' : n + ' men'); put('pulseD', Math.round(near) + ' m'); put('pulseB', Math.round(bpm / 2) * 2); $('pulse').className = hot ? 'hot' : ''; }
  // one trace that sweeps from left to right and wipes the old one in front of it
  const g = ecg.g, W = 300, H = 72, u = ecg.ph, b = (x, a, w) => a * Math.exp(-((u - x) ** 2) / (w * w)), y = b(.10, .13, .028) - b(.185, .16, .010) + b(.215, 1, .013) - b(.245, .34, .012) + b(.42, .20, .045), x1 = ecg.at + real * 92, col = hot ? '#8fc4ff' : '#4fa3ff';
  g.clearRect(ecg.at, 0, 30, H); g.strokeStyle = col; g.shadowColor = col; g.shadowBlur = 5; g.lineWidth = 2.4; g.lineCap = 'round'; const Y = v => H * .66 - v * H * .52 * (.45 + .55 * c); g.beginPath(); g.moveTo(ecg.at, Y(ecg.y)); g.lineTo(x1, Y(y)); g.stroke(); ecg.y = y; ecg.at = x1; if (ecg.at > W) { ecg.at = 0; g.clearRect(0, 0, 30, H); }
}
function hurtStep(dt) {
  const f = P.hp / maxHp(), bad = P.hp > 0 && f < .35, near = fightOn && foes.some(e => e.alert && e.hp > 0 && e.live && flat(e, P) < 32); hurtK = Math.max(0, hurtK - dt * 1.7); beatT = bad ? beatT + dt * (1.05 + (.35 - f) * 2.4) : 0; const b = beatT % 1, pulse = bad ? calm ? .42 : .26 + .40 * Math.max(Math.exp(-b * 9), Math.exp(-Math.abs(b - .22) * 11) * .75) : 0; if (bad && Math.floor(beatT) !== Math.floor(beatT - dt * 1.05)) Snd.play('beat');
  css('hurt', 'opacity', P.state === 'dead' ? '.75' : Math.max(hurtK, pulse).toFixed(3)); if ($('hurt').className !== (hurtK > .35 ? 'hit' : '')) $('hurt').className = hurtK > .35 ? 'hit' : '';
  if (bad && near) fleeing = true; else if (f > .6 || P.hp <= 0) fleeing = false; const show_ = P.hp > 0 && (bad && near || fleeing && !near && f < .6); css('flee', 'opacity', show_ ? '1' : '0'); if (!show_) return; const safe = !near; if ($('flee').className !== (safe ? 'safe' : '')) $('flee').className = safe ? 'safe' : '';
  put('fleeT', safe ? 'You got away' : 'Badly hurt! Escape'); put('fleeS', safe ? 'Keep your distance and your health comes back' : hook ? 'Press Q to grapple up and out of reach' : P.smokes > 0 ? 'Press G to drop smoke, then run with Shift' : 'Hold Shift and run, then press Q at a roof edge');
}
function hurtHero(n, fx, fz) {
  if (P.safe > 0 || P.state === 'dead' || P.state === 'limp') return; n *= has('pad') ? .78 : 1; { const a = Math.min(P.arm, n * .72); P.arm -= a; n -= a; if (a > 0) Snd.play('plate'); } P.hp -= n; P.calm = 0; dropCombo(); Snd.play('heavy'); V.shake = .35; P.flash = .6; hurtK = Math.min(.86, .52 + n / 60); stop = .05; STREAK.hit(P.x - fx * .3, P.y + 1.3, P.z - fz * .3, fx, fz, .25, P.y);
  if (P.hp <= 0) { P.hp = 0; go('dead'); Snd.reel(0); goLimp(P, fx * 5, 3.5, fz * 5, 4); Snd.play('down'); slowmo(.3, 1.2); return; }
  go('hurt', { endT: .42 }); P.vx = fx * 3; P.vz = fz * 3; P.safe = .7;
}

let act = null;                                    // what E or R would do right now
const feather = 'M1.500 9.600 5.200 8.300C6.100 7.100 7.600 6.700 9 7.200L10.200 7.900C10.600 5.400 12.600 2.700 16 1L15.400 2.800 18.300 1.700 17.200 3.500 20.300 3 18.700 4.800 21.600 4.900 19.400 6.400 21.500 7.200 18.700 8.200C17.900 9.700 17 10.900 15.900 11.900L22.500 16.200 19.400 16.300 20.300 18.100 17 17.200 16.800 19 12.800 15.600C11.900 16 11 16.100 10.100 15.900L9.300 18.600 8.900 16.700 7.300 18.300 8 15.200C6.200 14.200 5.300 12.500 5.400 10.600Z', perches = Array.from({ length: 3 }, () => { const d = document.createElement('i'); d.innerHTML = `<svg viewBox="0 0 24 24"><path d="${feather}" fill="currentColor"/></svg><span></span>`; $('leaps').append(d); return d; });
// a mark on whoever a flying kick would reach: bright when a click will do it now, dim when a sprint is still missing
function kickMark() {
  let e = null, on = false; const free = P.state === 'move' || P.state === 'glide'; if (free) { on = P.state === 'glide' || !P.ground || keys.sprint && hyp(P.vx, P.vz) > 6.5; e = P.state === 'glide' ? kickFoe(3, 24) : !P.ground ? kickFoe(2.2, 17) : kickFoe(3.6, 12); if (e && !on && fightOn && flat(e, P) < 4.5) e = null; }
  if (!e) { css('kick', 'opacity', '0'); return; } const q = project(e.x, e.y + 1.15 * e.scale, e.z); css('kick', 'opacity', q.ok ? on ? '1' : '.75' : '0'); css('kick', 'transform', `translate(${q.x | 0}px,${q.y | 0}px)`); if ($('kick').className !== (on ? 'on' : '')) $('kick').className = on ? 'on' : ''; put('kickT', on ? 'Click: flying kick' : 'Shift + click: flying kick');
}
function leapMarks() {
  const L = P.state === 'leap' ? [] : parkour.spots.map(s => [hyp(s.x - P.x, s.y - P.y, s.z - P.z), s]).filter(a => a[0] < 170 && a[0] > 3.5).sort((a, b) => a[0] - b[0]).slice(0, 3); perches.forEach((m, i) => { const a = L[i]; if (!a) { m.style.opacity = 0; return; } const q = project(a[1].x, a[1].y + 1.5, a[1].z), k = q.ok && q.x > 20 && q.x < innerWidth - 20 && q.y > 20 && q.y < innerHeight - 40 && world.sees(cam.position.x, cam.position.y, cam.position.z, a[1].x + a[1].ox * .6, a[1].y + 1.6, a[1].z + a[1].oz * .6); m.style.opacity = k ? a[0] < 60 ? .95 : .55 : 0; if (k) { m.style.transform = `translate(${q.x | 0}px,${q.y | 0}px)`; m.lastChild.textContent = Math.round(a[0]) + ' m'; } });
}
function findAct() {
  act = null; const free = P.state === 'move' || P.state === 'strike' || (P.state === 'glide'); if (!free) return;
  let bs = 1e9;
  if (P.state !== 'strike') for (const e of foes) {
    if (e.hp <= 0 || !e.live || e.type === 'boss') continue; const d = flat(e, P), up = P.y - e.y, fogged = inSmoke(e);
    if (e.alert && !fogged) continue; if (e.type === 'brute' && !fogged && up < 3) continue;
    if (P.state === 'move' && P.ground && up > 3 && up < 13 && d < 6 && world.sees(P.x + (e.x - P.x) * .3, P.y + 1.2, P.z + (e.z - P.z) * .3, e.x, e.y + 1.6, e.z)) { if (d < bs) { bs = d; act = { k: 'drop', e, label: 'Drop takedown' }; } }
    else if (Math.abs(up) < 1.4 && d < 2.5 && P.ground) { if (d < bs) { bs = d; act = { k: 'silent', e, label: fogged ? 'Smoke takedown' : 'Silent takedown' }; } }
  }
  if (!act && P.ground && P.state === 'move') { const h = world.halls.find(h => P.x > h.x0 && P.x < h.x1 && P.z > h.z0 && P.z < h.z1 && P.y > .8 && P.y < 3); if (h) act = { k: 'metro', h, label: 'Take the metro' }; }
  if ((!act || act.k === 'metro') && P.ground && P.state === 'move') { const s = goalSite(); if (s && goal().kind === 'light' && hyp(P.x - s.bx, P.z - s.bz) < 3.6 && Math.abs(P.y - s.y) < 2) act = { k: 'light', s, label: 'Hold to light the beacon' }; }
  if (!act && P.state === 'move') { const s = parkour.at(P); if (s) act = { k: 'leap', s, label: 'Leap of faith' }; }
}
function startTakedown(a) {
  const e = a.e; e.state = 'caught'; e.t = 0; e.held = 3; dropLock(e);
  if (a.k === 'drop') { go('dropkill', { foe: e, sx: P.x, sy: P.y, sz: P.z, endT: clamp(hyp(P.x - e.x, P.y - e.y, P.z - e.z) / 15, .35, .8), done: false }); P.safe = 2; }
  else { go('choke', { foe: e, endT: has('quiet') ? .85 : 1.35, done: false }); P.safe = 0; }
}
const dropLock = e => { e.stun = 0; e.aimT = 0; };

function sink() {                                 // the harbour is cold: he climbs out at the last dry spot
  Snd.play('splash'); for (let i = 0; i < 40; i++) emit(1, P.x, P.y + .3, P.z, (Math.random() - .5) * 7, Math.random() * 7, (Math.random() - .5) * 7, .8, .8, [.45, .6, .68], .5, 9, 1); const d = P.dry || [world.sites.start.x, world.sites.start.y, world.sites.start.z]; P.x = d[0]; P.y = d[1]; P.z = d[2]; P.vx = P.vy = P.vz = 0; P.ground = true; go('move'); P.hp = Math.max(1, P.hp - 10); V.x = 1e4; toast('Pulled from the water');
}
function heroStep(dt) {
  if (P.ground && P.y > SEA + 1 && P.state === 'move' && world.onLand(P.x, P.z)) P.dry = [P.x, P.y, P.z];
  P.t += dt; P.safe -= dt; P.discT -= dt; P.stunT -= dt; P.calm += dt; P.flash = Math.max(0, P.flash - dt * 5); P.comboT -= dt; if (P.combo && P.comboT <= 0) dropCombo();
  if (P.calm > 6 && !fightOn && P.hp < maxHp()) P.hp = Math.min(maxHp(), P.hp + dt * 6);
  const w = wish(), st = P.state, y0 = P.y;
  if (st === 'dead') { if (P.t > 2.4 && mode === 'play') defeat(); return; }
  if (st === 'limp') {                             // go limp with T, or by hitting the street too fast
    stepLimp(P, dt, solidWorld); P.x = P.pts[0]; P.z = P.pts[2]; P.y = world.heroFloor(P.x, P.z, P.pts[1] + .2); P.limpT -= dt;
    if ((P.limpT <= 0 && P.pts[1] - P.y < .9) || (P.t > .5 && (took('jump') || took('limp')))) { P.rag = null; P.vx = P.vz = P.vy = 0; Pose.limp(P); P.cur.set(P.tgt); go('move'); world.pushOut(P, .35, 1.7); P.safe = .5; } return;
  }
  if (took('sight')) { sight = !sight; Snd.play('warn'); }
  if (took('limp') && !['zip', 'dropkill', 'choke'].includes(st)) { goLimp(P, P.vx * 1.1, P.vy + 2.5, P.vz * 1.1, 3); go('limp', { limpT: 1.8 }); return; }

  // actions
  const canAct = st === 'move' || (st === 'strike' && P.done) || (st === 'cloak' && P.t > .92) || (st === 'dodge' && P.t > .3) || (st === 'throw' && P.t > .2);
  // Space twice with a direction held: a roll that way. The first tap has already lifted him (or side-stepped, in a fight), so the hop is
  // pressed back down into the roll. Not at a roof's edge, where a second tap means he wants to fly
  if (tap.roll > 0 && w && (st === 'move' || st === 'dodge' && !P.roll || TOUCH.on && st === 'strike' && P.done) && (P.ground || P.airT < .45 && P.y - world.heroFloor(P.x, P.z, P.y) < 1.9 && P.y - world.heroFloor(P.x + w.x * 3.4, P.z + w.z * 3.4, P.y + .4) < 3.2)) {
    const l = hyp(w.x, w.z) || 1; tap.roll = tap.jump = 0; go('dodge', { dx: w.x / l, dz: w.z / l, endT: .56, roll: true, crouch: false, turn: null, heavy: 0 }); P.yaw = Math.atan2(w.x, w.z); P.safe = Math.max(P.safe, .42); if (!P.ground) P.vy = Math.min(P.vy, -6.5); Snd.play('whoosh'); return;
  }
  if (tap.counter > 0 && ['move', 'strike', 'throw', 'dodge'].includes(st) && P.ground) { tap.counter = 0; startCounter(); }
  else if (canAct && P.ground) {
    if (tap.finish > 0 && P.combo >= P.finAt) { const e = aimFoe(9, w); if (e) { tap.finish = 0; e.held = 2; if (e.state !== 'windup') e.state = 'caught'; go('finish', { foe: e, sx: P.x, sz: P.z, endT: .95, done: false }); P.safe = 1.3; P.finAt = P.combo + finCost(); slowmo(.42, .6); Snd.play('counter'); } }
    else if (act && act.e && st === 'move' && took('use')) startTakedown(act);
    else if (act && act.k === 'metro' && st === 'move' && took('use')) metroMenu(act.h);
    else if (act && act.k === 'leap' && st === 'move' && took('use')) { parkour.jump(P, V, act.s); return; }
    else if (tap.strike > 0) { tap.strike = 0; P.crouch = false; const e = keys.sprint && hyp(P.vx, P.vz) > 6.5 ? kickFoe(3.6, 12) : null; e ? startKick(e) : startStrike(w); }
    else if (tap.stun > 0 && P.stunT <= 0) { tap.stun = 0; P.stunT = 1; go('throw', { what: 'stun', endT: .34, done: false }); const e = aimFoe(5.5, w); if (e) P.yaw = Math.atan2(e.x - P.x, e.z - P.z); }
    else if (tap.disc > 0 && P.discT <= 0) { tap.disc = 0; go('throw', { what: 'disc', endT: .3, done: false }); P.yaw = V.yaw; }
    else if (tap.smoke > 0 && P.smokes > 0) { tap.smoke = 0; P.smokes--; go('throw', { what: 'smoke', endT: .3, done: false }); }
    else if (tap.jump > 0 && w && inFight() && !(keys.sprint && w.x * Math.sin(V.yaw) + w.z * Math.cos(V.yaw) > .5)) { tap.jump = 0; const d = w; go('dodge', { dx: d.x, dz: d.z, endT: .42, roll: false }); P.safe = .42; P.yaw = Math.atan2(d.x, d.z); Snd.play('whoosh'); }
  }
  if (['move', 'glide'].includes(P.state) && tap.zip > 0 && hook) { tap.zip = 0; if (P.ground) P.vx = P.vy = P.vz = 0; P.opened = false; go('zip', { h: hook, sp: 6, reel: 0, onWall: false }); grapple.fire(P, hook); P.crouch = false; Snd.play('zip'); }

  switch (P.state) {
    case 'leap': parkour.leap(P, V, dt); return;
    case 'move': {
      if (took('crouch')) P.crouch = !P.crouch;
      if (P.ground) {
        // a heavy man in armour: the first step is a walk, speed is built up, and stopping takes a stride
        const run = keys.sprint, near = fightOn && inFight(); if (run && w) P.crouch = false; P.heavy = Math.max(0, P.heavy - dt); if (w && P.heavy > 0 && P.heavy < .16) P.heavy = 0; P.push = w && !P.heavy ? Math.min(1, P.push + dt / (run ? .7 : 1.9)) : Math.max(0, P.push - dt / .16); if (near) P.push = 1; P.fight = near;
        const sp = w && !P.heavy ? (P.crouch ? 2.3 : (run ? 9.2 * (.36 + .64 * P.push) : 1.95 + 3.15 * ss(.35, 1, P.push))) * w.m : 0, tx = (w ? w.x * sp : 0) - P.vx, tz = (w ? w.z * sp : 0) - P.vz, l = hyp(tx, tz) || 1, step = Math.min(l, (near ? 60 : P.heavy ? 45 : w ? 21 : 26) * dt); P.vx += tx / l * step; P.vz += tz / l * step; if (w && !P.heavy) { face(Math.atan2(w.x, w.z), 1 - Math.exp(-dt * (near ? 14 : 9.5))); P.turn = null; } else if (P.turn !== null) { face(P.turn, 1 - Math.exp(-dt * 7)); if (Math.abs(angDiff(P.turn, P.yaw)) < .01) P.turn = null; }
        if (tap.jump > 0) { tap.jump = 0; P.vy = 7.6; P.heavy = 0; P.ground = false; P.airT = 0; P.top = P.y; P.crouch = false; Snd.play('whoosh'); }
        const s = hyp(P.vx, P.vz), f = fightOn && inFight(); if (P.heavy > 0) Pose.land(P); else if (s > .6) { Pose.run(P, s, dt, P.crouch); const b = Math.floor(P.phase / Math.PI) & 1; if (b !== P.stepWas && !P.crouch) Snd.play('step'); P.stepWas = b; } else P.crouch ? (P.y > 4 ? Pose.perch(P, clock) : Pose.crouch(P, clock)) : f ? Pose.guard(P, clock) : Pose.idle(P, clock);
      } else {
        P.airT += dt; const k = 1 - Math.exp(-dt * 3); if (w) { P.vx += (w.x * 7.5 - P.vx) * k; P.vz += (w.z * 7.5 - P.vz) * k; face(Math.atan2(w.x, w.z), 1 - Math.exp(-dt * 7)); }
        if (keys.jump && P.airT > .28 && P.y - world.heroFloor(P.x, P.z, P.y) > 2.2) { const s = Math.max(12, hyp(P.vx, P.vz)); go('glide', { sp: s, fresh2: true, dive: false, sprintWas: keys.sprint, tuckK: 0 }); P.yaw = V.yaw; Snd.play('flap'); cape.spread(1.4); break; }
        if (tap.strike > 0) { const e = kickFoe(2.2, 17); if (e) { tap.strike = 0; startKick(e); break; } } P.vy > 1 ? Pose.jump(P) : Pose.fall(P, clock);
      } break;
    }
    case 'glide': {                                // flight: a wing with weight. Lift grows with speed squared, lift costs drag, and height is the only fuel
      if (!keys.sprint) P.sprintWas = false; const F = FLY, tuck = keys.sprint && !P.sprintWas, r = (keys.right ? 1 : 0) - (keys.left ? 1 : 0) + stick.x, pull = (keys.back ? 1 : 0) + Math.max(0, stick.y), push = (keys.fwd ? 1 : 0) + Math.max(0, -stick.y), big = has('sail') ? .82 : 1;
      if (P.fresh2) { P.fresh2 = false; P.lean = 0; P.load = 1; if (!P.opened) { P.opened = true; const s = Math.sin(V.yaw), c = Math.cos(V.yaw), h = Math.max(F.start, hyp(P.vx, P.vz)); P.vx = s * h; P.vz = c * h; } }      // one push off per jump; closing and opening the cape gives nothing back
      let v = Math.max(3, hyp(P.vx, P.vy, P.vz)), yaw = Math.atan2(P.vx, P.vz), pit = Math.asin(clamp(P.vy / v, -1, 1)); V.yaw -= r * F.carve * dt * (tuck ? .6 : 1);
      // back beats the wings and carries him up, as long as his arms last; forward drops the nose. Gliding rests them
      const beat = pull > .2 && !tuck && P.wing > .02 && !P.spent; P.wing = clamp(P.wing + (beat ? -dt / F.climb : dt / (tuck || push ? 5 : 9)), 0, 1); if (P.wing <= .02 && !P.spent) { P.spent = true; hint('His arms are tired. Glide or dive for a moment, then climb again.'); } else if (P.wing > .3) P.spent = false; P.beat += ((beat ? 1 : 0) - P.beat) * Math.min(1, dt * 4);
      let aim = clamp(V.pitch - F.trim + (beat ? .62 : pull * .3) - push * .55 - (tuck ? .3 : 0), -1.42, F.steep - .02); if (v < 16 && P.beat < .3) aim = Math.min(aim, -.26 - (16 - v) * .07); const dy = angDiff(V.yaw, yaw), cp0 = Math.max(.15, Math.cos(pit)), g = F.gravity;
      let side = clamp(dy * 3.4, -2.6, 2.6) * v * cp0, up = Math.max(-.4 * g, clamp((aim - pit) * 3.2, -2.4, 2.4) * v + g * cp0); const most = g * Math.min(F.maxLoad, (v / F.stall) ** 2) * (tuck ? .8 : 1), need = hyp(side, up); if (need > most) { side *= most / need; up *= most / need; }      // too slow and the wing cannot carry him: the nose drops by itself
      const n = hyp(side, up) / g; P.load += (n - P.load) * Math.min(1, dt * 8); yaw += side / (v * cp0) * dt; pit = clamp(pit + (up - g * cp0) / v * dt, -1.5, Math.max(F.steep, pit - 4 * dt));      // 45 degrees is as steep as he can climb; thrown up steeper than that, he rounds off quickly
      v = clamp(v + (P.beat * (Math.max(0, g * Math.sin(pit)) + 3 + (17 - v) * 1.6 + 5 * Math.sin(clock * 6.6)) - g * Math.sin(pit) - (F.drag * (tuck ? .62 : 1) * v * v + F.induced * n * n / (v * v)) * big) * dt, 3, F.top); if (v < F.stall * 1.02 && pit > -.5) hint('Too slow to stay up. Point down to gain speed.');
      const cp = Math.cos(pit); P.vx = Math.sin(yaw) * cp * v; P.vy = Math.sin(pit) * v; P.vz = Math.cos(yaw) * cp * v;
      for (const f of props.fires) if (hyp(f[0] - P.x, f[2] - P.z) < 5 && P.y < 24) { P.y += 4 * dt; hint('Warm air from a burning drum holds you up a little.'); }                              // thermals
      { const k = .2 + .25 * clamp(P.y / 60, 0, 1); P.x += weather.wind.x * dt * k; P.z += weather.wind.z * dt * k; }      // the wind carries him, more so up high
      P.tuckK = (P.tuckK || 0) + ((tuck ? 1 : 0) - (P.tuckK || 0)) * Math.min(1, dt * 7); P.stroke = beat; P.yaw = yaw; P.sp = v; P.lean += (clamp(-Math.atan2(side, g * cp), -1.2, 1.2) - P.lean) * Math.min(1, dt * 5.5); P.bank = P.lean; const buzz = Math.sin(clock * 31) * .012 * clamp((v - 26) / 20, 0, 1);
      Pose.glide(P, tuck, P.lean + buzz); P.tgt[18] = (tuck ? 1.72 : 1.36) - Math.min(pit, F.steep) * .85; if (!tuck) { P.tgt[7] += pull * .16; P.tgt[10] += pull * .16; P.tgt[6] -= Math.max(0, P.lean) * .1; P.tgt[9] -= Math.min(0, P.lean) * .1; }
      if (tap.strike > 0) { tap.strike = 0; const k = kickFoe(3, 24); if (k) { startKick(k); break; } }
      P.auto = keys.jump ? 0 : (P.auto || 0) - dt; if (!keys.jump && P.t > .15 && P.auto <= 0) go('move', { airT: .1 }); break;
    }
    case 'divekick': { const e = P.foe, u = clamp(P.t / P.endT, 0, 1), d = dirTo(P.sx, P.sz, e), r = 1.12 * Math.max(1, e.scale), X = lerp(P.sx, e.x - d.x * r, u), Yy = lerp(P.sy, e.y + .32, u) + Math.sin(u * 3.1416) * P.hop, Zz = lerp(P.sz, e.z - d.z * r, u); face(Math.atan2(d.x, d.z), 1 - Math.exp(-dt * 25)); Pose.strike(P, 2, .8); const o = [P.x, P.y, P.z]; world.sweep(P, X - P.x, Yy - P.y, Zz - P.z, .3, 1.5); P.vx = (P.x - o[0]) / dt; P.vy = (P.y - o[1]) / dt; P.vz = (P.z - o[2]) / dt; const left = hyp(e.x - P.x, e.z - P.z) - r;
      if (!P.slowed && left < 2.9) { P.slowed = true; slowmo(.13, 1.25); V.punch = Math.max(V.punch, 7); Snd.play('counter'); }
      if (hyp(P.x - X, P.z - Zz) > 1.4) { slowT = 0; V.orbTo = 0; go('move', { ground: false, airT: .2 }); return; }      // something solid came between
      if (u >= 1) { slowT = Math.min(slowT, .16); hurtFoe(e, e.type === 'boss' ? 3 : e.type === 'brute' ? 5 : 99, d.x, d.z, { heavy: true, force: true }); if (e.rag) for (let i = 0; i < 45; i += 3) { e.rag.q[i] -= d.x * .07; e.rag.q[i + 1] -= .03; e.rag.q[i + 2] -= d.z * .07; } Snd.play('heavy'); V.shake = .4; bumpCombo(2); V.orbTo = 0; go('move', { ground: false, airT: .1 }); P.vx = -d.x * 1.6; P.vz = -d.z * 1.6; P.vy = 3.4; } return; }
    case 'vault': { const u = clamp(P.t / P.endT, 0, 1); P.y = lerp(P.sy, P.ty, ss(0, .7, u)); P.x = lerp(P.sx, P.tx, ss(.35, 1, u)); P.z = lerp(P.sz, P.tz, ss(.35, 1, u)); u < .55 ? Pose.zip(P) : Pose.land(P); P.tgt[18] = 0; if (u >= 1) { go('move', { ground: true, landed: 1 }); P.vx *= .3; P.vz *= .3; P.vy = 0; P.y = world.heroFloor(P.x, P.z, P.y); cape.land(.5); Snd.play('step'); } return; }
    case 'zip': {                                  // see grapple.js: the cable does the work, the hero hangs on it
      { const h = P.h, d = hyp(h[0] - P.x, h[1] - P.y, h[2] - P.z); if (P.t < .1 || keys.zip || d < P.nearest - .3) { P.nearest = d; P.stuckT = 0; } else if ((P.stuckT += dt) > 1.8) { grapple.release(); Snd.reel(0); go('move', { ground: false, airT: .3 }); P.vy = Math.max(P.vy, 3); return; } }      // caught behind something: let go instead of hanging there
      const h = P.h; if (grapple.phase < 2 && P.t > .12 && took('jump')) { const near = P.reel > .55; grapple.release(); Snd.reel(0); go('move', { ground: false, airT: .3 }); P.vy = Math.max(P.vy + 2.5, near ? 14 : 0); Snd.play('flap'); return; }
      if (grapple.taut) { if (keys.zip && grapple.t > .45 && !grapple.hold) { grapple.hold = true; hint('Swinging. Let go of Q at the top of the arc to be thrown forward.'); } else if (!keys.zip && grapple.hold) { grapple.release(); Snd.reel(0); const s = hyp(P.vx, P.vz) || 1; P.vx *= 1 + 4 / s; P.vz *= 1 + 4 / s; P.vy += 6; go('move', { ground: false, airT: .3 }); P.top = P.y; Snd.play('flap'); cape.spread(1.6); V.punch = Math.max(V.punch, 3); return; } }
      const sp = hyp(P.vx, P.vz); face(sp > 3 ? Math.atan2(P.vx, P.vz) : Math.atan2(h[0] - P.x, h[2] - P.z), Math.min(1, dt * 7)); if (P.onWall && grapple.taut) { Pose.run(P, 9, dt); P.tgt[9] = -.04; P.tgt[10] = .56; P.tgt[11] = .2; P.tgt[18] = -.55; } else { Pose.zip(P); if (grapple.taut) { const s = Math.sin(clock * 7) * .06; P.tgt[13] += s; P.tgt[16] -= s; P.tgt[18] = clamp(P.vy * .018, -.2, .5); P.tgt[5] = clamp((P.vx * Math.cos(P.yaw) - P.vz * Math.sin(P.yaw)) * .04, -.4, .4); } else if (P.ground) { P.tgt[13] = 0; P.tgt[16] = 0; } }
      const went = grapple.step(P, h, dt, w); if (went === 'slip') { Snd.reel(0); go('move', { ground: false, airT: .3 }); P.top = P.y; }
      if (went === 'top') { go('move', { ground: false, airT: .3, landed: 1 }); P.vx = P.vz = 0; P.vy = -1.5; P.top = P.y; land(9); rouse(!!h[5]); if (h[5]) { P.crouch = true; P.turn = V.turn = h[6]; hint('Perched on a stone hound. Look at the next one and press Q, or jump off and hold Space to glide.'); } }
      return;
    }
    case 'strike': {
      const e = P.foe; if (e && !P.done) { const u = clamp(P.t / P.hitT, 0, 1), d = dirTo(P.sx, P.sz, e), r = 1.05 * Math.max(1, e.scale); P.yaw = Math.atan2(d.x, d.z); const q = u * u * (3 - 2 * u); if (flat(P, e) > r || u < 1) { const L = hyp(e.x - P.sx, e.z - P.sz); if (L > r) { P.x = lerp(P.sx, e.x - d.x * r, q); P.z = lerp(P.sz, e.z - d.z * r, q); } } }
      P.vx = P.vz = 0; Pose.strike(P, P.kind, P.done ? .8 : clamp(P.t / P.hitT * .6, 0, .6));
      if (!P.done && P.t >= P.hitT) { P.done = true; if (e && e.hp > 0) { const d = dirTo(P.x, P.z, e), hv = P.crit || P.kind === 4; if (hurtFoe(e, P.crit ? 2 : 1, d.x, d.z, { heavy: hv })) { bumpCombo(P.crit ? 2 : 1); P.cycle = (P.cycle || 0) + 1; } else { bumpCombo(0); } } }
      if (P.t > P.endT) go('move'); break;
    }
    case 'cloak': {                                // one full turn with the cape at arm's length, then a straight blow into the opening
      const e = P.foe, u = clamp((P.t - .06) / .56, 0, 1), d = dirTo(P.sx, P.sz, e), r = 1.25 * Math.max(1, e.scale), L = Math.max(0, hyp(e.x - P.sx, e.z - P.sz) - r), k = ss(0, .3, P.t); P.vx = P.vz = 0; const X = P.sx + d.x * L * k, Z = P.sz + d.z * L * k; world.sweep(P, X - P.x, 0, Z - P.z, .3, 1.5); P.whirl = u < 1 ? 1 : 0;
      P.yaw = u < 1 ? P.yaw0 + 6.2832 * u * u * (3 - 2 * u) : Math.atan2(e.x - P.x, e.z - P.z); if (!P.lashed && u > .52) { P.lashed = true; lash(); }
      if (u < 1) Pose.dodge(P, .3); else { P.cur[18] = 0; Pose.strike(P, 4, clamp((P.t - .62) / .3, 0, 1)); } if (!P.done && P.t > .8) { P.done = true; if (e.hp > 0) { const q = dirTo(P.x, P.z, e); if (hurtFoe(e, 3, q.x, q.z, { heavy: true, force: true })) bumpCombo(2); } }
      if (P.t > P.endT) { P.whirl = 0; go('move'); } break;
    }
    case 'counter': {
      const e = P.foe; P.vx = P.vz = 0; if (e) { const d = dirTo(P.x, P.z, e); P.yaw = Math.atan2(d.x, d.z); if (flat(P, e) > 1.2) { P.x += d.x * dt * 7; P.z += d.z * dt * 7; } } Pose.strike(P, P.kind, P.t / .5);
      if (!P.done && P.t > .22) { P.done = true; P.group.forEach((f, i) => { const d = dirTo(P.x, P.z, f); f.state = 'stagger'; hurtFoe(f, (i ? 1 : 2) + (has('riposte') ? 1 : 0), d.x, d.z, { heavy: !i, force: true }); }); bumpCombo(P.group.length); P.arm = Math.min(maxArm(), P.arm + 8 * P.group.length); }
      if (P.t > P.endT) go('move'); break;
    }
    case 'finish': {
      const e = P.foe, d = dirTo(P.sx, P.sz, e), u = clamp(P.t / .25, 0, 1), r = 1.1 * e.scale; P.yaw = Math.atan2(d.x, d.z); P.vx = P.vz = 0; P.x = lerp(P.sx, e.x - d.x * r, u); P.z = lerp(P.sz, e.z - d.z * r, u); Pose.strike(P, P.t < .5 ? 3 : 4, P.t < .5 ? P.t / .5 * .5 : (P.t - .5) * 2.4);
      if (!P.done && P.t > .62) { P.done = true; hurtFoe(e, e.type === 'boss' ? 7 : 99, d.x, d.z, { heavy: true, force: true }); bumpCombo(2); P.finAt = P.combo + finCost(); if (e.type === 'boss') e.held = 0; } if (P.t > P.endT) go('move'); break;
    }
    case 'dodge': P.vx = P.dx * (P.roll ? 8 : 11.5); P.vz = P.dz * (P.roll ? 8 : 11.5); Pose.dodge(P, P.t / P.endT); if (P.t > P.endT) { P.cur[18] = 0; const r = P.roll; go('move', { roll: false }); P.push = r ? 1 : .3; if (!r) { P.vx *= .4; P.vz *= .4; } } break;
    case 'hurt': P.vx *= .92; P.vz *= .92; Pose.hurt(P); if (P.t > P.endT) go('move'); break;
    case 'throw': P.vx *= .85; P.vz *= .85; Pose.cast(P, P.t / P.endT); if (!P.done && P.t > .13) { P.done = true; ({ disc: throwDisc, smoke: throwSmoke, stun: throwStun })[P.what](); } if (P.t > P.endT) go('move'); break;
    case 'choke': { const e = P.foe; P.vx = P.vz = 0; P.yaw = e.yaw; const bx = e.x - Math.sin(e.yaw) * .42, bz = e.z - Math.cos(e.yaw) * .42; P.x = lerp(P.x, bx, Math.min(1, dt * 14)); P.z = lerp(P.z, bz, Math.min(1, dt * 14)); Pose.grab(P, P.t / P.endT); if (P.t > P.endT) { knockOut(e, 0, 0, { soft: true }); P.crouch = true; go('move'); } break; }
    case 'dropkill': { const e = P.foe, u = clamp(P.t / P.endT, 0, 1); P.x = lerp(P.sx, e.x, u); P.z = lerp(P.sz, e.z, u); P.y = lerp(P.sy, e.y, u * u) + Math.sin(u * 3.14) * 1.1; face(Math.atan2(e.x - P.sx, e.z - P.sz), .4); Pose.drop(P); if (u >= 1) { Snd.play('heavy'); burst(e.x, e.y + .6, e.z, 10); knockOut(e, 0, 0, { soft: true }); noise(e, 9); P.crouch = true; go('move', { ground: true, landed: 1 }); P.vy = 0; world.pushOut(P, .35, 1.7); Pose.land(P); V.shake = .2; } return; }
    case 'light': { P.vx = P.vz = 0; const s = P.site; P.yaw = Math.atan2(s.bx - P.x, s.bz - P.z); Pose.light(P, clock); if (Math.random() < .3) emit(0, s.bx, s.y + 8.6, s.bz, (Math.random() - .5) * 3, 2, (Math.random() - .5) * 3, .5, .6, [1, .6, .35], .9); if (!keys.use) go('move'); else if (P.t > 1.3) { go('move'); lightBeacon(s); } break; }
  }
  if (P.state === 'move' && act && act.k === 'light' && keys.use) go('light', { site: act.s });

  // move and collide
  if (P.state !== 'glide' && !P.ground) P.vy = Math.max(-48, P.vy - 19 * dt);
  const wall = world.sweep(P, P.vx * dt, P.ground ? 0 : P.vy * dt, P.vz * dt, P.state === 'glide' ? .55 : .35, P.crouch ? 1.1 : 1.7); if (wall.on && P.ground) { const v = P.vx * wall.nx + P.vz * wall.nz; if (v < 0) { P.vx -= wall.nx * v; P.vz -= wall.nz * v; } } if (wall.ceil && P.vy > 0) P.vy = 0;
  if (wall.on && !P.ground && wall.top - P.y < 2.3 && wall.top - P.y > .2 && P.vy < 9 && w && w.x * wall.nx + w.z * wall.nz < -.2) { go('vault', { sx: P.x, sy: P.y, sz: P.z, tx: P.x - wall.nx * .85, ty: wall.top + .02, tz: P.z - wall.nz * .85, endT: .2 + (wall.top - P.y) * .09 }); Snd.play('step'); return; }
  else if (wall.on && P.state === 'glide') {       // flying into a wall: turn along it and carry on
    const v = -(P.vx * wall.nx + P.vz * wall.nz), sp = hyp(P.vx, P.vz) || 1; if (v > 0) { let tx = -wall.nz, tz = wall.nx; const lookT = Math.sin(V.yaw) * tx + Math.cos(V.yaw) * tz; if ((Math.abs(lookT) > .08 ? lookT : P.vx * tx + P.vz * tz) < 0) { tx = -tx; tz = -tz; } const hard = v / sp, k = sp * (1 - hard * .4); P.vx = tx * k + wall.nx * 2.5; P.vz = tz * k + wall.nz * 2.5; V.yaw += angDiff(Math.atan2(P.vx, P.vz), V.yaw) * (.12 + hard * .3); if (hard > .35) { V.shake = Math.max(V.shake, .1 + hard * .2); Snd.play('step'); } }
  }
  const fl = world.heroFloor(P.x, P.z, y0); if (P.ground && fl <= SEA - .75) return sink();
  if (P.ground) { if (P.y - fl > .55) { P.ground = false; P.vy = 0; P.airT = .15; P.top = P.y; if (P.state !== 'move') go('move'); } else P.y = fl; }
  else if (P.y <= fl) {
    const v = P.vy, flew = P.state === 'glide', hit = flew ? hyp(P.vx, P.vy, P.vz) * .75 : -P.vy; P.y = fl; P.ground = true; P.vy = 0; if (fl <= SEA - .75) return sink(); if (flew) { go('move'); P.vx *= .5; P.vz *= .5; P.push = .8; }
    const rolling = P.state === 'dodge' && P.roll && P.t > 0; if (hit > 7 && !rolling) land(hit, flew); if (hit > 5 && P.y > 7) rouse(false); if (P.crouch && P.turn !== null) P.t = 0; cape.land(clamp(hit / 13, .4, 1)); if (hit > 13 && v > -29 && !rolling) { if (keys.sprint && w) { go('dodge', { dx: w.x, dz: w.z, endT: .5, roll: true }); P.safe = Math.max(P.safe, .3); } else { P.heavy = flew ? .3 : clamp(hit * .022, .3, .55); P.vx *= .3; P.vz *= .3; } }
    if (v < -29 && !flew) { for (let i = 0; i < 45; i++) P.pts[i] += 0; goLimp(P, P.vx, 3, P.vz, 5); go('limp', { limpT: 1.1 }); Snd.play('heavy'); V.shake = .4; hint('That was a long drop. Hold Space in the air to glide.'); }
    else if ((v < -8 || flew) && !rolling) { P.landed = 1; P.t = flew ? -.25 : 0; for (let i = 0; i < 6; i++) emit(1, P.x, P.y + .1, P.z, (Math.random() - .5) * 4, .5, (Math.random() - .5) * 4, 1, .5, [.55, .6, .62], .3, 0, 2); if (v < -14) noise(P, 12); } else P.landed = 0;
  }
  if (P.t > .2 && P.state === 'move') P.landed = 0; if (P.ground || P.state === 'zip') P.opened = false;
  P.sail += ((P.state === 'glide' ? 1 : 0) - P.sail) * Math.min(1, dt * 9);
}
const FLY = { steep: Math.PI / 4, gravity: 15, drag: .0056, induced: 760, stall: 12.5, maxLoad: 2.8, top: 52, start: 13, climb: 7, trim: .17, carve: 1.35 };      // best glide is about 3.5 m forward for each metre down
// bats that were asleep where he comes down
function rouse(stone) { stone = stone || world.hooks.some(h => h[5] && hyp(h[0] - P.x, h[1] - P.y, h[2] - P.z) < 1.6); const n = bats.startle(P.x, P.y, P.z, V.yaw, stone); if (n) Snd.play('bats', n); }
function land(power, from) {                       // every touchdown: cloak spreads, ground shakes, dust rolls out
  const k = clamp(power / 30, .15, 1.2); cape.spread(1.1 + k * 3.2); V.shake = Math.max(V.shake, .08 + k * .42); V.punch = Math.max(V.punch, k * 5); Snd.play(k > .5 ? 'bump' : 'step'); if (k > .3) Snd.play('flap'); for (let i = 0; i < 8 + k * 22; i++) { const a = Math.random() * 6.283, s = 2 + k * 8; emit(1, P.x, P.y + .12, P.z, Math.cos(a) * s, .5, Math.sin(a) * s, .7 + k, .6, [.34, .37, .4], .32, 0, 2.6); }
  if (from && power > 22) { let n = 0; for (const e of foes) if (e.hp > 0 && e.live && flat(e, P) < 5.5 && Math.abs(e.y - P.y) < 2) { const d = dirTo(P.x, P.z, e); hurtFoe(e, 1, d.x, d.z, { heavy: true, force: true }); n++; } if (n) bumpCombo(n); }
}
const dirTo = (x, z, e) => { const dx = e.x - x, dz = e.z - z, d = hyp(dx, dz) || 1; return { x: dx / d, z: dz / d }; };

// ---------- gadgets ----------
const discs = [], clouds = [];
function throwDisc() {
  P.discT = has('disc') ? .3 : .65; Snd.play('disc'); const cp = Math.cos(V.pitch), dx = Math.sin(V.yaw) * cp, dy = Math.sin(V.pitch), dz = Math.cos(V.yaw) * cp; let best = null, bs = .93;
  for (const e of foes) { if (e.hp <= 0 || !e.live) continue; const x = e.x - P.x, y = e.y + 1 - P.y - 1.4, z = e.z - P.z, d = hyp(x, y, z); if (d > 34) continue; const a = (x * dx + y * dy + z * dz) / d; if (a > bs && world.sees(P.x, P.y + 1.4, P.z, e.x, e.y + 1.3, e.z)) { bs = a; best = e; } }
  const C = cars.chase; if (!best && C.on && C.phase === 'run') { const c = C.crook, x = c.x - P.x, y = .8 - P.y - 1.4, z = c.z - P.z, l = hyp(x, y, z); if (l < 70 && (x * dx + y * dy + z * dz) / l > .9 && world.sees(P.x, P.y + 1.4, P.z, c.x, 1.2, c.z)) { discs.push({ x: P.x, y: P.y + 1.4, z: P.z, dx, dy, dz, car: c, t: 0 }); return; } }
  discs.push({ x: P.x, y: P.y + 1.4, z: P.z, dx, dy, dz, e: best, t: 0 });
}
function throwSmoke() { Snd.play('smoke'); clouds.push({ x: P.x, y: P.y, z: P.z, t: 0, r: 5.5, life: 8 }); for (const e of foes) if (e.hp > 0 && inSmoke(e)) { e.stun = Math.max(e.stun, 2.5); } }
function throwStun() { Snd.play('stun'); const s = Math.sin(P.yaw), c = Math.cos(P.yaw); for (let i = 0; i < 16; i++) emit(0, P.x + s * .7, P.y + 1.35, P.z + c * .7, (s + (Math.random() - .5) * .9) * 9, (Math.random() - .3) * 3, (c + (Math.random() - .5) * .9) * 9, .5, .3, [1, .85, .6], 1); emit(0, P.x + s, P.y + 1.4, P.z + c, 0, 0, 0, 5, .16, [1, .8, .6], 1);
  for (const e of foes) if (e.hp > 0 && flat(e, P) < 4.8 && Math.abs(e.y - P.y) < 2) { const d = dirTo(P.x, P.z, e); if (d.x * s + d.z * c > .35) { if (e.type === 'boss') { hint('The Damper cannot be stunned. Dodge his slam, then hit him while the pole is stuck.'); continue; } e.stun = e.type === 'brute' ? 4 : 3; e.state = 'daze'; alertGroup(e.group); } } }
const inSmoke = e => clouds.some(c => hyp(c.x - e.x, c.z - e.z) < c.r && Math.abs(c.y - e.y) < 4);
function gadgetStep(dt) {
  for (let i = discs.length - 1; i >= 0; i--) { const d = discs[i]; d.t += dt; if (d.car) { const c = d.car, x = c.x - d.x, y = .7 - d.y, z = c.z - d.z, l = hyp(x, y, z) || 1, s = Math.min(l, 62 * dt); d.x += x / l * s; d.y += y / l * s; d.z += z / l * s; emit(0, d.x, d.y, d.z, 0, 0, 0, .55, .13, [1, .5, .3], 1); if (l < 1.6) { burst(d.x, d.y, d.z, 16); Snd.play('screech'); Snd.play('bump'); if (cars.stop()) { save.chased = (save.chased || 0) + 1; toast('Runaway car stopped'); gainXp(40); } } if (l < 1.6 || d.t > 3) discs.splice(i, 1); continue; } if (d.e && d.e.hp > 0) { const x = d.e.x - d.x, y = d.e.y + 1.2 - d.y, z = d.e.z - d.z, l = hyp(x, y, z) || 1; d.dx = x / l; d.dy = y / l; d.dz = z / l; if (l < 1.1) { const e = d.e; if (e.type === 'gunner' && e.tool) { e.tool = null; e.state = 'stagger'; toast('Disarmed'); } if (e.type === 'shield' || e.type === 'brute' || e.type === 'boss') { Snd.play('block'); burst(d.x, d.y, d.z, 5, [.6, .85, .9]); alertGroup(e.group); } else { hurtFoe(e, has('disc') ? 1 : .5, d.dx, d.dz, {}); e.held = 1.2; } if (P.combo) bumpCombo(1); discs.splice(i, 1); continue; } }
    d.x += d.dx * 34 * dt; d.y += d.dy * 34 * dt; d.z += d.dz * 34 * dt; emit(0, d.x, d.y, d.z, 0, 0, 0, .55, .13, [1, .5, .3], 1); if (d.t > 1.2 || (!d.e && world.ray(d.x, d.y, d.z, d.dx, d.dy, d.dz, 1) < .7)) { burst(d.x, d.y, d.z, 5); noise(d, 11); discs.splice(i, 1); } }
  for (let i = clouds.length - 1; i >= 0; i--) { const c = clouds[i]; c.t += dt; if (c.t > c.life) { clouds.splice(i, 1); continue; } if (Math.random() < dt * 11) { const a = Math.random() * 6.3, r = Math.random() * c.r * .8; emit(1, c.x + Math.cos(a) * r, c.y + .8, c.z + Math.sin(a) * r, 0, .35, 0, 5, 2.4, [.52, .5, .52], .5, 0, 1.2); } }
}

// ---------- enemies ----------
let foes = [], groups = [], fightOn = false, director = 1;
const KIT = { cutter: { hp: 5, hat: null, coat: [.3, .3, .3], tool: 'knife' }, thug: { hp: 5, hat: [.62, .46, .3], coat: [.3, .37, .4], tool: 'bat' }, shield: { hp: 6, hat: [.36, .52, .56], coat: [.26, .33, .4], tool: 'shield' }, gunner: { hp: 4, hat: [.75, .72, .66], coat: [.36, .33, .3], tool: 'gun' }, brute: { hp: 15, scale: 1.32, hat: [.5, .28, .42], coat: [.34, .24, .32], tool: null }, boss: { hp: 66, scale: 1.6, hat: [.8, .62, .34], coat: [.22, .2, .24], tool: 'pole' } };
function makeFoe(type, g, x, z) {
  const k = KIT[type], e = makeBody({ type, look: g.foes.filter(f => f.type === type).length + g.look & 3, group: g, x, z, y: g.y, yaw: Math.random() * 6.28, hp: k.hp, max: k.hp, scale: k.scale || .97 + Math.random() * .08, skin: [.5, .43, .39], coat: k.coat, legs: [.17, .19, .22], hat: k.hat, tool: k.tool, state: 'patrol', t: 0, stun: 0, held: 0, aware: 0, alert: false, think: Math.random() * .12, wp: 0, ang: Math.random() * 6.28, kx: 0, kz: 0, aimT: 0, live: false, wait: Math.random() * 2, sees: false, lost: 0, big: false }); foes.push(e); g.foes.push(e); return e;
}
function makeGroup(o, list) {
  const g = Object.assign({ foes: [], quiet: false, story: false, done: false, r: 13, look: Math.random() * 4 | 0 }, o); groups.push(g);
  list.forEach((t, i) => { const a = i / list.length * 6.283 + .5, r = g.r * (g.quiet ? .75 : .45), o2 = { x: g.x + Math.cos(a) * r, y: g.y, z: g.z + Math.sin(a) * r }; world.pushOut(o2, .5, 1.7); const e = makeFoe(t, g, o2.x, o2.z); if (g.route) { e.route = g.route[i % g.route.length]; e.x = e.route[0][0]; e.z = e.route[0][1]; } }); return g;
}
// a street gang: mostly bats, blades and shields, with one gun, or two in the hard parts of the city and later in the story
function gang(n, i, j) { const hard = Math.min(2, (hyp(i, j) > 4 ? 1 : 0) + (save.step >= 5 ? 1 : 0)), guns = hard ? 2 : 1, L = ['thug', 'cutter', hard ? 'shield' : 'thug', hard > 1 ? 'brute' : 'thug', 'cutter', 'thug']; return Array.from({ length: n + hard }, (_, k) => k < guns ? 'gunner' : L[(k - guns) % L.length]); }
function spawnAll() {
  actors.clear(P); foes = []; groups = []; const S = world.sites, st = save.step, G = {};
  if (st <= 1) G.cooper = makeGroup({ id: 'cooper', story: true, x: S.cooper.x, y: S.cooper.y, z: S.cooper.z, r: 13.5 }, ['thug', 'cutter', 'gunner', 'thug', 'cutter']);
  if (st <= 4) { const d = S.depot, q = (...a) => a.map(([x, z]) => [d.x + x, d.z + z]); G.depot = makeGroup({ id: 'depot', story: true, quiet: true, x: d.x, y: 0, z: d.z, r: 17, route: [q([-14, -8], [13, -8]), q([-13, -1], [4, -1]), q([8, 9], [-13, 9]), q([14.5, -5], [14.5, 11]), q([0, 1.5], [6, 1.5], [6, -1]), q([-9, 14], [12, 15])] }, ['gunner', 'thug', 'cutter', 'thug', 'gunner', 'thug']); }
  if (st <= 7) G.plaza = makeGroup({ id: 'plaza', story: true, x: S.plaza.x, y: 0, z: S.plaza.z, r: 16 }, ['thug', 'shield', 'cutter', 'brute', 'gunner', 'shield', 'cutter', 'gunner']);
  if (st <= 10) G.crown = makeGroup({ id: 'crown', story: true, boss: true, x: S.crown.x, y: S.crown.y, z: S.crown.z, r: 14 }, ['boss']);
  for (const [i, j, l] of GANGS) makeGroup({ id: 'street', x: i * PITCH + 23, y: 0, z: j * PITCH + 23, r: 10 }, gang(l, i, j));
}
function alertGroup(g) { let any = false; for (const e of g.foes) if (e.hp > 0 && !e.alert) { e.alert = true; e.aware = 1; e.lost = 0; if (e.state === 'patrol' || e.state === 'check') e.state = 'fight'; e.lx = P.x; e.lz = P.z; any = true; } if (any) { Snd.play('alert'); { const e = g.foes.filter(f => f.hp > 0).sort((a, b) => flat(a, P) - flat(b, P))[0]; if (e) bark(e, e.type === 'boss' ? 'boss' : 'spot', true); } if (g.quiet) hint('Spotted. Break line of sight or drop smoke with G, then grapple back up to the gantries.'); } }
function noise(o, r) { for (const e of foes) if (e.hp > 0 && e.live && !e.alert && hyp(e.x - o.x, e.z - o.z) < r && Math.abs(e.y - o.y) < 12) { e.state = 'check'; e.t = 0; e.cx = o.x; e.cz = o.z; e.aware = Math.max(e.aware, .35); } }

function foeThink(e) {
  const g = e.group, dx = P.x - e.x, dy = P.y - e.y, dz = P.z - e.z, d = hyp(dx, dz), gone = P.state === 'dead'; let vis = 0;
  if (!gone && d < 34 && !inSmoke(e) && !clouds.some(c => hyp(c.x - P.x, c.z - P.z) < c.r)) {
    const a = (Math.sin(e.yaw) * dx + Math.cos(e.yaw) * dz) / (d || 1), cone = e.alert ? -.3 : .5;
    if ((a > cone || d < 1.6) && (e.alert || dy < 4.5 || d > dy * 1.7) && world.sees(e.x, e.y + 1.6, e.z, P.x, P.y + (P.crouch ? .8 : 1.4), P.z)) vis = clamp(1.25 - d / (P.crouch ? 17 : 27), 0, 1) * (dy > 4.5 ? .3 : 1);
  }
  const loud = P.ground && !P.crouch && hyp(P.vx, P.vz) > 7 && d < 8 && Math.abs(dy) < 3; e.sees = vis > 0;
  if (e.alert) { if (vis > 0) { e.lost = 0; e.lx = P.x; e.lz = P.z; } else e.lost += .125; if (g.quiet && g.foes.every(f => f.hp <= 0 || f.lost > 6)) { for (const f of g.foes) if (f.hp > 0) { f.alert = false; f.aware = .3; f.state = 'check'; f.t = 0; f.cx = f.lx; f.cz = f.lz; } bark(e, 'lost', true); toast('They have lost you'); } else if (!g.quiet && (d > 48 || (gone && e.lost > 3))) { e.alert = false; e.aware = 0; e.state = 'patrol'; } return; }
  if (vis > 0 || loud) e.aware += (g.quiet ? .3 : .7) * (vis + (loud ? .25 : 0)); else e.aware = Math.max(0, e.aware - .035);
  if (e.aware >= 1) return alertGroup(g);
  if (e.aware > .45 && e.state === 'patrol') { e.state = 'check'; e.t = 0; e.cx = P.x; e.cz = P.z; bark(e, 'hear'); }
  for (const f of g.foes) if (f.hp <= 0 && !f.found && g.quiet && hyp(f.pts[0] - e.x, f.pts[2] - e.z) < 9 && world.sees(e.x, e.y + 1.6, e.z, f.pts[0], f.pts[1] + .3, f.pts[2])) { f.found = true; bark(e, 'body', true); for (const o of g.foes) if (o.hp > 0) { o.state = 'check'; o.t = 0; o.cx = f.pts[0] + (Math.random() - .5) * 5; o.cz = f.pts[2] + (Math.random() - .5) * 5; o.aware = Math.max(o.aware, .4); } Snd.play('warn'); }
}
function walk(e, tx, tz, sp, dt, faceIt = true) {
  let dx = tx - e.x, dz = tz - e.z; const d = hyp(dx, dz); if (d < .25) { e.sp = 0; return true; } dx /= d; dz /= d;
  if (e.stuck > 6 && !(e.goRound > clock)) { e.goRound = clock + 1.1; e.turn = Math.random() < .5 ? 1 : -1; }   // blocked: slide around the obstacle
  if (e.goRound > clock) { const x = dx; dx = dx * .25 + dz * e.turn; dz = dz * .25 - x * e.turn; }
  for (const o of foes) if (o !== e && o.hp > 0 && o.group === e.group) { const x = e.x - o.x, z = e.z - o.z, q = hyp(x, z); if (q < 1.5 && q > .01) { dx += x / q * (1.5 - q); dz += z / q * (1.5 - q); } }
  const n = hyp(dx, dz) || 1; shift(e, dx / n * sp * dt, dz / n * sp * dt); e.sp = sp; e.dir = Math.sin(e.yaw) * dx + Math.cos(e.yaw) * dz > 0 ? 1 : -1; if (faceIt) e.yaw += angDiff(Math.atan2(dx, dz), e.yaw) * Math.min(1, dt * 7); return false;
}
function shift(e, dx, dz) { const ox = e.x, oz = e.z; e.x += dx; e.z += dz; const h = world.pushOut(e, .35 * e.scale, 1.6); e.stuck = h.on ? (e.stuck || 0) + 1 : 0; const f = world.floorAt(e.x, e.z, e.y); if (e.y - f > .6 || hyp(e.x - e.group.x, e.z - e.group.z) > e.group.r + 6) { e.x = ox; e.z = oz; e.stuck = 9; } else e.y = f; }
const look2 = (e, dt, k = 8) => { e.yaw += angDiff(Math.atan2(P.x - e.x, P.z - e.z), e.yaw) * Math.min(1, dt * k); };

function foeStep(e, dt) {
  const near = hyp(e.x - P.x, e.z - P.z); e.live = near < 95; if (!e.live) { if (e.alert && e.hp > 0) { e.alert = false; e.aware = 0; e.lost = 0; e.state = 'patrol'; } return; }      // left far behind: they give up and go back to their rounds
  e.t += dt; e.flash = Math.max(0, e.flash - dt * 7);
  if (e.hp <= 0) { e.koT += dt; stepLimp(e, dt, world); return; }
  e.think -= dt; if (e.think <= 0) { e.think += .125; foeThink(e); if (e.think < -.2) e.think = 0; }   // decisions 8 times a second
  const T = clock + e.ang; e.sp = 0;
  if (e.stun > 0) { e.stun -= dt; e.held = 0; if (e.state !== 'caught') { e.state = 'daze'; Pose.daze(e, T); if (e.stun <= 0) e.state = e.alert ? 'fight' : 'patrol'; return; } }
  switch (e.state) {
    case 'caught': Pose.held(e, T); e.held -= dt; if (e.held <= 0) e.state = e.alert ? 'fight' : 'patrol'; return;
    case 'stagger': e.kx *= 1 - dt * 6; e.kz *= 1 - dt * 6; shift(e, e.kx * dt, e.kz * dt); Pose.hurt(e); if (e.t > .6) { e.held -= dt * 3; if (e.held <= 0) { e.state = 'fight'; e.t = 0; } } return;
    case 'patrol': {
      if (Math.random() < dt * .06) bark(e, 'idle');
      const g = e.group; if (e.route) { const p = e.route[e.wp % e.route.length]; if (e.wait > 0) { e.wait -= dt; Pose.idle(e, T); e.yaw += Math.sin(T * 1.3) * dt * .6; } else if (walk(e, p[0], p[1], 1.6, dt) || e.stuck > 40) { e.stuck = 0; e.wp++; e.wait = 1.5 + Math.random() * 1.5; } if (e.sp) Pose.run(e, 1.6, dt); }
      else { if (e.wait > 0) { e.wait -= dt; Pose.idle(e, T); if (e.wait <= 0) { const a = Math.random() * 6.3, r = Math.random() * g.r * .6; e.px = g.x + Math.cos(a) * r; e.pz = g.z + Math.sin(a) * r; } } else if (walk(e, e.px ?? e.x, e.pz ?? e.z, 1.4, dt) || e.stuck > 20) { e.stuck = 0; e.wait = 1.5 + Math.random() * 4; } if (e.sp) Pose.run(e, 1.4, dt); }
      return; }
    case 'check': { const far = hyp(e.cx - e.x, e.cz - e.z) > 1.6 && e.t < 9 && !(e.stuck > 30); if (far) { walk(e, e.cx, e.cz, 2.4, dt); Pose.run(e, 2.4, dt); e.gT = 0; } else { e.gT = (e.gT || 0) + dt; e.yaw += Math.sin(e.gT * 1.7) * dt * 1.9; Pose.guard(e, T); if (e.gT > 4) { e.state = 'patrol'; e.stuck = 0; e.gT = 0; } } return; }
  }
  e.guard -= dt; e.held -= dt; if (e.type === 'boss') return bossStep(e, dt, T);
  const dy = Math.abs(P.y - e.y), gone = P.state === 'dead';
  if (e.state === 'windup') { look2(e, dt); Pose.windup(e, e.big); if (near > 2.4) walk(e, P.x, P.z, e.big ? 5 : 4, dt, false); if (e.t > e.wind) { e.state = 'lunge'; e.t = 0; Snd.play('whoosh'); } return; }
  if (e.state === 'lunge') { const s = Math.sin(e.yaw), c = Math.cos(e.yaw); const m = e.move || MOVES.swing; if (m.run) { Pose.run(e, 11, dt); e.tgt[3] = .75; if (e.t < m.run) { const x = e.x, z = e.z; shift(e, s * dt * 13.5, c * dt * 13.5); if (Math.random() < .4) emit(1, e.x, e.y + .1, e.z, 0, .5, 0, .9, .4, [.3, .33, .36], .3, 0, 2); if (!e.hitDone && near < m.reach && dy < 1.6) { e.hitDone = true; hurtHero(m.dmg, s, c); throwHero(s, c); } if (hyp(e.x - x, e.z - z) < dt * 3) { e.stun = 2.4; e.state = 'daze'; V.shake = .25; Snd.play('heavy'); hint('He ran into the wall. Hit him while he is dazed.'); } } else { e.state = 'fight'; e.t = 0; e.held = .7; } return; }
    if (e.t < .16 && near > 1.1 && m.rush) shift(e, s * dt * m.rush, c * dt * m.rush); Pose.blow(e, e.big); if (e.t > .13 && !e.hitDone) { e.hitDone = true; if (m.ring) { V.shake = .4; Snd.play('heavy'); for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283; emit(1, e.x + s, e.y + .2, e.z + c, Math.cos(a) * 7, .6, Math.sin(a) * 7, 1.4, .55, [.3, .33, .36], .5, 0, 3); } if (near < m.reach && P.ground && dy < 1.6) hurtHero(m.dmg, s, c); } else if (near < m.reach && dy < 1.6 && (s * (P.x - e.x) + c * (P.z - e.z)) > 0) { hurtHero(m.dmg, s, c); if (m.throwBack) throwHero(s, c); } } if (m.next && e.t > .26) { if (near < 4.5 && P.state !== 'dead') { startMove(e, m.next); Snd.play('warn'); } else { e.state = 'fight'; e.t = 0; } return; } if (e.t > .5) { e.state = 'fight'; e.t = 0; e.held = .25; } return; }
  if (e.held > 0 || gone || e.guard > 0) { gone ? Pose.idle(e, T) : (look2(e, dt), Pose.guard(e, T)); if (!gone && e.guard > 0) { e.tgt[6] = .1; e.tgt[7] = .2; e.tgt[8] = .3; e.tgt[9] = -.1; e.tgt[10] = .22; e.tgt[11] = .28; } return; }
  if (e.type === 'gunner' && near < 3 && e.sees && Math.random() < dt * .9) { const d = dirTo(P.x, P.z, e); e.kx = d.x * 9; e.kz = d.z * 9; e.state = 'stagger'; e.t = .25; e.held = .1; return; }       // riflemen hop back to make room
  if (e.tool === 'gun' && e.alert) {                // gunners show a sight line before firing
    look2(e, dt, 6); const mx = e.x + Math.sin(e.yaw) * .6, mz = e.z + Math.cos(e.yaw) * .6; if (e.sees && near > 2.2) { Pose.aim(e); if (e.aimT <= 0 && e.aimT + dt > 0) bark(e, 'shoot'); e.aimT += dt; if (e.aimT > 1.7) { e.aimT = -1.2; Snd.play('shot'); burst(mx, e.y + 1.45, mz, 5, [1, .8, .5]); if (P.safe <= 0 && P.state !== 'zip' && hyp(P.vx, P.vz) < 12 && world.sees(e.x, e.y + 1.5, e.z, P.x, P.y + 1, P.z)) { const d = dirTo(e.x, e.z, P); hurtHero(19, d.x, d.z); } } return; }
    e.aimT = Math.min(0, e.aimT + dt); if (near > 2.2) { if (walk(e, e.lx ?? P.x, e.lz ?? P.z, 3.2, dt)) Pose.guard(e, T); else Pose.run(e, 3.2, dt); return; }
  }
  // circle the hero until the director gives this one a turn
  const mine = foes.filter(f => f.hp > 0 && f.alert && f.group === e.group), i = mine.indexOf(e), ring = e.type === 'brute' ? 3.4 : 2.7 + (i % 2) * 1.7, a = i / mine.length * 6.283 + clock * .12;
  const seen = e.sees || e.lost < 1.5, tx = seen ? P.x + Math.cos(a) * ring : e.lx, tz = seen ? P.z + Math.sin(a) * ring : e.lz, far = hyp(tx - e.x, tz - e.z);
  if (dy > 2.6 && near < 10) { look2(e, dt); Pose.guard(e, T); if (far > 6) walk(e, tx, tz, 3, dt); return; }
  const sp = near > 9 ? 6 : 2.7; if (far > .7) { walk(e, tx, tz, sp, dt, near > 9); if (near <= 9) look2(e, dt); Pose.run(e, sp, near <= 9 ? dt * e.dir : dt); } else { look2(e, dt); Pose.guard(e, T); }
}
function bossStep(e, dt, T) {
  const near = flat(e, P); if (!e.alert) { Pose.idle(e, T); return; } const rage = 1 - e.hp / e.max;
  for (const [i, at] of [.68, .36].entries()) if (e.hp / e.max < at && !(e.calls & 1 << i)) { e.calls |= 1 << i; toast('The Damper calls his crew'); Snd.play('alert'); for (const t of i ? ['thug', 'thug', 'shield'] : ['thug', 'thug', 'thug']) { const a = Math.random() * 6.3, f = makeFoe(t, e.group, e.group.x + Math.cos(a) * 11, e.group.z + Math.sin(a) * 11); world.pushOut(f, .5, 1.7); f.alert = true; f.state = 'fight'; f.lx = P.x; f.lz = P.z; } }
  if (P.state === 'dead') return Pose.idle(e, T);
  if (e.state === 'windup') { if (e.t < e.wind * .75) look2(e, dt, 5); Pose.windup(e, e.big); if (near > (e.big ? 3 : 2.4)) walk(e, P.x, P.z, 4.6 + rage * 2, dt, false); if (e.t > e.wind) { e.state = 'lunge'; e.t = 0; Snd.play('whoosh'); } return; }
  if (e.state === 'lunge') { const s = Math.sin(e.yaw), c = Math.cos(e.yaw); Pose.blow(e, e.big); if (e.t < .15 && near > 1.6) shift(e, s * dt * 13, c * dt * 13); if (e.t > .15 && !e.hitDone) { e.hitDone = true; if (e.big) { V.shake = .5; Snd.play('heavy'); for (let i = 0; i < 22; i++) { const a = i / 22 * 6.283; emit(1, e.x + s * 1.5, e.y + .2, e.z + c * 1.5, Math.cos(a) * 8, .6, Math.sin(a) * 8, 1.6, .6, [.6, .55, .5], .55, 0, 3); } if (near < 4.3 && P.ground) hurtHero(26, s, c); else { e.stun = 3.4 - rage; e.state = 'daze'; hint('He is stuck. Hit him now.'); return; } } else if (near < 2.9) hurtHero(17, s, c); } if (e.t > .7) { e.state = 'fight'; e.t = 0; e.held = lerp(1, .35, rage); } return; }
  look2(e, dt, 6); if (near > 3) { walk(e, P.x, P.z, 3.4 + rage * 1.8, dt); Pose.run(e, 3.6, dt); } else Pose.guard(e, T);
  if (e.held <= 0 && near < 6) { e.big = Math.random() < .55; e.state = 'windup'; e.t = 0; e.hitDone = false; e.wind = (e.big ? 1.05 : .8) - rage * .2; Snd.play(e.big ? 'red' : 'warn'); if (Math.random() < .4) bark(e, 'boss'); }
}
// Every type fights its own way. big moves show the red triangle and must be dodged.
const MOVES = {
  swing:  { wind: .74, dmg: 12, reach: 2.1, rush: 10 }, double: { wind: .66, dmg: 10, reach: 2.1, rush: 10, next: 'follow' }, follow: { wind: .34, dmg: 13, reach: 2.3, rush: 12 },
  slash:  { wind: .46, dmg: 9, reach: 2.3, rush: 16, next: 'slash2' }, slash2: { wind: .3, dmg: 9, reach: 2.3, rush: 14, next: 'stab' }, stab: { wind: .4, dmg: 16, reach: 2.5, rush: 20 },
  bash:   { wind: .62, dmg: 15, reach: 2.3, rush: 15, throwBack: true }, butt: { wind: .5, dmg: 11, reach: 2, rush: 9 },
  slam:   { wind: 1, dmg: 26, reach: 3.7, big: true, ring: true }, charge: { wind: .8, dmg: 24, reach: 1.9, big: true, run: 1.05, throwBack: true }
}, STYLE = { thug: ['swing', 'swing', 'double'], cutter: ['slash', 'slash', 'stab'], shield: ['bash', 'swing'], brute: ['slam', 'charge'], gunner: ['butt'] };
function startMove(e, name) { const L = STYLE[e.type] || STYLE.thug, far = flat(e, P); name = name || (e.type === 'brute' ? far > 4 ? 'charge' : 'slam' : L[Math.random() * L.length | 0]); const m = MOVES[name]; e.move = m; e.state = 'windup'; e.t = 0; e.hitDone = false; e.big = !!m.big; e.wind = m.wind; e.guard = 0; }
function directorStep(dt) {                        // hands out attack turns so a crowd stays fair
  fightOn = false; let act2 = 0; const ready = []; for (const e of foes) { if (e.hp <= 0 || !e.alert || !e.live) continue; fightOn = true; if (e.state === 'windup' || e.state === 'lunge') act2++; else if (e.state === 'fight' && e.held <= 0 && e.type !== 'boss' && (e.tool !== 'gun' || flat(e, P) < 2.6) && flat(e, P) < (e.type === 'brute' ? 11 : 7) && Math.abs(e.y - P.y) < 1.5) ready.push(e); }
  director -= dt; if (director > 0 || !ready.length || P.state === 'dead' || P.state === 'limp' || P.state === 'finish') return; const n = ready.length > 4 && Math.random() < .3 ? 2 : 1; if (act2 >= 2) return;
  for (let k = 0; k < n && ready.length; k++) { const e = ready.splice(Math.random() * ready.length | 0, 1)[0]; startMove(e); Snd.play(e.big ? 'red' : 'warn'); if (Math.random() < .3) bark(e, 'swing'); } director = .72 + Math.random() * .75;
}

// ---------- mission ----------
const STEPS = [
  { site: 'cooper', kind: 'reach', text: 'Cross the rooftops to Cooper Street', say: 'From the signal tower you can see the whole island, and every beacon on it is dark. The Snuffers did it, and a man called the Damper gives the orders. Start with Cooper Street.' },
  { site: 'cooper', kind: 'clear', text: 'Knock out the Snuffers on the roof', say: 'Left click to strike. When a round mark shows over a head, right click to counter.' },
  { site: 'cooper', kind: 'light', text: 'Light the Cooper Street beacon', say: 'Good. Now give the street its light back.' },
  { site: 'depot', kind: 'reach', text: 'Get to the tram depot unseen', say: 'The depot guards carry rifles. Stay on the gantries and take them one at a time.' },
  { site: 'depot', kind: 'clear', text: 'Take down the depot guards quietly', say: 'Crouch with C. From above or behind, press E. Press V to see through walls.' },
  { site: 'depot', kind: 'light', text: 'Light the depot beacon', say: 'Not a sound. Light it.' },
  { site: 'plaza', kind: 'reach', text: 'Head for Weighhouse Square', say: 'They know about you now. Weighhouse Square is packed with them.' },
  { site: 'plaza', kind: 'clear', text: 'Clear the square', say: 'Shields and brutes need a stun first. Press X, then strike.' },
  { site: 'plaza', kind: 'light', text: 'Light the Weighhouse beacon', say: 'One more after this.' },
  { site: 'crown', kind: 'reach', text: 'Climb to the Crownworks roof', say: 'The last beacon is on the Crownworks. The Damper is standing next to it.' },
  { site: 'crown', kind: 'clear', text: 'Beat the Damper', say: 'Counter the jab. When he shows a red triangle, dodge with Space and hit him while his pole is stuck.' },
  { site: 'crown', kind: 'light', text: 'Light the last beacon', say: 'It is yours. Finish it.' },
  { site: null, kind: 'free', text: 'The Quay is lit. Clear the streets and find the lost lamps', say: 'All four are burning.' }
];
const goal = () => STEPS[Math.min(save.step, STEPS.length - 1)], goalSite = () => world.sites[goal().site] || null;
function setStep(i, quiet) { save.step = i; store(KEY, save); const g = goal(); $('goal').textContent = g.text; for (const q of Object.values(world.sites)) if (q.beam && !q.lit) q.beam.material.uniforms.a.value = q.id === g.site ? .11 : 0; if (!quiet) say(g.say); }
function missionStep() {
  const g = goal(), s = goalSite(); if (!s) return; const d = hyp(P.x - s.x, P.z - s.z);
  if (g.kind === 'reach' && d < (s.id === 'depot' ? 27 : 17) && (s.y ? Math.abs(P.y - s.y) < 6 : P.y < 90)) setStep(save.step + 1);
  else if (g.kind === 'clear') { const q = groups.find(x => x.id === s.id); if (!q || q.done || q.foes.every(e => e.hp <= 0)) setStep(save.step + 1); else if (q.boss && !q.foes[0].alert && d < 15 && Math.abs(P.y - s.y) < 2) { alertGroup(q); } }
}
function lightBeacon(s) { Snd.play('light'); setLit(s, true); burst(s.bx, s.y + 9, s.bz, 40, [1, .65, .4], 14); gainXp(120); slowmo(.5, .8); P.hp = maxHp(); const last = save.step === STEPS.length - 2; setStep(save.step + 1); if (last) setTimeout(victory, 3200); }
function setLit(s, on) { s.lit = on; s.beam.visible = true; s.beam.material.uniforms.c.value.set(on ? 0xffb060 : PAL.hot); s.beam.material.uniforms.a.value = on ? .085 : 0; world.setGlow(s.glowIndex, on ? .45 : 0, 9); const n = Object.values(world.sites).filter(x => x.lit).length; hemi.intensity = .22 + n * .03; world.dome.material.uniforms.lift.value = n * .2; U.uLift.value = n * .12; }
// xp is money: every foe, beacon and lamp pays, and it is spent on upgrades in the pause menu
const cheapest = () => Math.min(...UPS.filter(u => (save.up[u.k] || 0) < u.cost.length).map(u => u.cost[save.up[u.k] || 0]), 1e9);
function gainXp(n) { const could = save.bank >= cheapest(); save.xp += n; save.bank += n; store(KEY, save); if (!could && save.bank >= cheapest()) { Snd.play('pick'); hintT = 0; seen['up'] = 0; $('hint').textContent = forTouch(`You have ${save.bank} XP. Press P to buy an upgrade.`); $('hint').className = 'on'; lastHint = 'up'; hintT = 6; } }
const pops = Array.from({ length: 6 }, () => { const d = document.createElement('i'); $('gain').append(d); return d; }); let popN = 0;
function popXp(n, x, y, z) { const q = project(x, y, z); if (!q.ok) return; const d = pops[popN++ % pops.length]; d.textContent = `+${n} XP`; d.style.left = (q.x - 24 | 0) + 'px'; d.style.top = (q.y | 0) + 'px'; d.className = ''; void d.offsetWidth; d.className = 'go'; }
const UPS = [
  { k: 'hp', n: 'Health', cost: [120, 240, 400], d: ['Health 100 to 125', 'Health 125 to 150', 'Health 150 to 180', 'Health 180'] }, { k: 'arm', n: 'Armour', cost: [120, 240, 400], d: ['Armour 60 to 85', 'Armour 85 to 110', 'Armour 110 to 140', 'Armour 140'] },
  ...[['pad', 'Plated joints', 'Take 22% less damage', 200], ['fin', 'Quick finisher', 'Finishers need 5 hits, not 8', 250], ['riposte', 'Hard counter', 'Counters hit one point harder', 250], ['flow', 'Steady rhythm', 'Combos last longer between hits', 150], ['disc', 'Weighted disc', 'Flint discs hit harder and reload faster', 150], ['sail', 'Wider wings', 'Glide faster and sink slower', 150], ['quiet', 'Soft hands', 'Silent takedowns are a third faster', 120], ['smoke', 'Deep pockets', 'Carry 5 smoke pots, not 3', 120]].map(([k, n, d, c]) => ({ k, n, cost: [c], d: [d, d] }))];

// ---------- grapple line, rifle sights, guard torches ----------

const laserG = new THREE.BufferGeometry(); laserG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(48), 3)); const laser = new THREE.LineSegments(laserG, new THREE.LineBasicMaterial({ color: 0xff3a24, transparent: true, opacity: .8, blending: THREE.AdditiveBlending })); laser.frustumCulled = false; scene.add(laser);
// torch cones: what a guard can see, drawn so stealth is readable
const CN = 10, cones = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 12, 1, true).translate(0, -.5, 0).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff9a50, transparent: true, opacity: .045, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }), CN); cones.frustumCulled = false; scene.add(cones); const M4 = new THREE.Matrix4(), QT = new THREE.Quaternion(), EU = new THREE.Euler(0, 0, 0, 'YXZ'), V1 = new THREE.Vector3(), V2 = new THREE.Vector3();
function drawAids() {
  let n = 0, m = 0; const a = laserG.attributes.position; for (const e of foes) { if (e.hp <= 0 || !e.live) continue; if (e.tool === 'gun' && e.aimT > .1 && n < 8 && e.state === 'fight') { a.setXYZ(n * 2, e.x + Math.sin(e.yaw) * .5, e.y + 1.45, e.z + Math.cos(e.yaw) * .5); a.setXYZ(n * 2 + 1, P.pts[3], P.pts[4], P.pts[5]); n++; } if (e.group.quiet && !e.alert && m < CN && e.stun <= 0 && e.state !== 'caught') { EU.set(.13, e.yaw, 0); QT.setFromEuler(EU); V1.set(e.x, e.y + 1.35, e.z); V2.set(3.6, 2.2, 9); M4.compose(V1, QT, V2); cones.setMatrixAt(m++, M4); } }
  a.needsUpdate = true; laserG.setDrawRange(0, n * 2); cones.count = m; cones.instanceMatrix.needsUpdate = true;
}

// ---------- camera ----------
// the colour of the light round the hero: signs, lamps and police lights near him, and where it mostly comes from
let aroundT = 0, roofT = 0, dryNow = false; const near_ = { c: new THREE.Vector3(), d: new THREE.Vector3(0, 1, 0) };
function around(real) {
  if ((aroundT -= real) < 0) { aroundT = .1; const c = near_.c.set(.012, .015, .02), d = near_.d.set(0, .02, 0), add = (x, y, z, r, g, b, k) => { const X = x - P.x, Y = y - P.y - 1.1, Z = z - P.z, l2 = X * X + Y * Y + Z * Z; if (l2 > 520) return; const w = k / (l2 + 5) * (1 - l2 / 520), l = Math.sqrt(l2) || 1, m = w * (r + g + b); c.x += r * w; c.y += g * w; c.z += b * w; d.x += X / l * m; d.y += Y / l * m; d.z += Z / l * m; }; for (const g of world.glows) if (Math.abs(g.x - P.x) < 23 && Math.abs(g.z - P.z) < 23) add(g.x, g.y, g.z, g.c.r, g.c.g, g.c.b, g.s * g.a * .55); for (const u of U.uCop.value) if (u.w) add(u.x, u.y, u.z, u.w > 0 ? 1 : .06, .1, u.w > 0 ? .05 : 1, Math.abs(u.w) * 5); if (P.riding) c.set(.1, .094, .08); if (d.lengthSq() < 1e-6) d.y = 1; d.normalize(); }
  world.rain.visible = !(P.riding || (roofT -= real) < 0 && (roofT = .25, dryNow = world.ray(cam.position.x, cam.position.y, cam.position.z, 0, 1, 0, 14) < 13.5) || dryNow);      // no rain under a roof
  const e = 1 - Math.exp(-real * 7); for (const o of [cape.mesh, cape.wing]) { const u = o.material.userData.u; u.uAmb.value.lerp(near_.c, e); u.uAmbD.value.lerp(near_.d, e); }
}
function camStep(dt, real) {
  if (look.x || look.y) { V.still = 0; V.turn = null; } else V.still = (V.still || 0) + real;
  if (P.state === 'zip' && V.still > .3 && P.sp > 6) { const h = hyp(P.vx, P.vz); if (h > 5) V.yaw += angDiff(Math.atan2(P.vx, P.vz), V.yaw) * (1 - Math.exp(-real * 2.1 * Math.min(1, h / 14))); V.pitch += (clamp(P.vy * .016 - .06, -.42, .38) - V.pitch) * (1 - Math.exp(-real * 1.7)); }
  if (V.turn !== null && V.turn !== undefined && P.state !== 'zip') { V.yaw += angDiff(V.turn, V.yaw) * (1 - Math.exp(-real * 3.2)); V.pitch += (-.24 - V.pitch) * (1 - Math.exp(-real * 2.5)); if (Math.abs(angDiff(V.turn, V.yaw)) < .02 || hyp(P.vx, P.vz) > 1) V.turn = null; }
  V.orbTo = P.state === 'divekick' ? V.orbTo || 0 : 0; V.orb = (V.orb || 0) + (V.orbTo - (V.orb || 0)) * (1 - Math.exp(-real * (V.orbTo ? 6 : 3.2)));
  const k = .0023 * opt.sens; V.yaw -= look.x * k + edge * real * 2.2; V.pitch = clamp(V.pitch - look.y * k * (opt.invert ? -1 : 1), -1.25, 1.2); look.x = look.y = 0;
  const f = fightOn && inFight(), s = P.state, dist = s === 'glide' ? 5.5 + P.sp * .03 : s === 'leap' ? 7.4 : s === 'zip' ? 5 + clamp(P.sp * .09, 0, 2.6) : s === 'divekick' ? 5 : s === 'cloak' ? 4.4 : f ? 5.2 : P.crouch ? 2.3 : keys.sprint && hyp(P.vx, P.vz) > 6 ? 3.15 : 2.55, h = s === 'glide' || s === 'leap' ? 1.05 : P.crouch ? 1.2 : f ? 1.72 : 1.66, e = 1 - Math.exp(-real * 5); V.dist += (dist - V.dist) * e; V.side += ((s === 'glide' || s === 'leap' || s === 'zip' ? 0 : f ? .45 : P.ground ? .74 : .4) - V.side) * e; { const on = P.ground && s === 'move' && !f ? clamp(hyp(P.vx, P.vz) / 9, 0, 1) : 0; V.step = (V.step || 0) + (on - (V.step || 0)) * e; }
  // in flight the camera hangs above and behind him: his back and the whole spread cape below, the city and the horizon ahead
  const air = s === 'glide' || s === 'leap'; V.air = (V.air || 0) + ((air ? 1 : 0) - (V.air || 0)) * (1 - Math.exp(-real * (air ? 3.4 : 5))); { const to = s === 'leap' ? (P.ph === 1 && P.t > .25 ? -1.16 : -.5) : clamp(V.pitch * .36 - .90, -1.24, -.5); V.vp = V.vp === undefined ? to : V.vp + (to - V.vp) * (1 - Math.exp(-real * (s === 'leap' ? 3.6 : 4))); if (s === 'leap') V.yaw += angDiff(Math.atan2(P.leap.dx, P.leap.dz), V.yaw) * (1 - Math.exp(-real * 2.4)); } const vp = lerp(V.pitch, V.vp, V.air);
  const oy = V.yaw + V.orb, c = Math.cos(vp), dx = Math.sin(oy) * c, dy = Math.sin(vp), dz = Math.cos(oy) * c, limp = P.rag, lead = s === 'zip' ? .05 : 0, ax = limp ? P.pts[0] : P.x + P.vx * lead, ay = limp ? P.pts[1] + .6 : P.y + h + P.vy * lead * .6, az = limp ? P.pts[2] : P.z + P.vz * lead, g = 1 - Math.exp(-real * (s === 'glide' ? 15 : s === 'zip' ? 10 : 20));
  if (hyp(V.x - ax, V.y - ay, V.z - az) > 25) { V.x = ax; V.y = ay; V.z = az; } V.x += (ax - V.x) * g; V.y += (ay - V.y) * g; V.z += (az - V.z) * g; const rx = -Math.cos(V.yaw) * V.side, rz = Math.sin(V.yaw) * V.side, side = world.eye(V.x, V.y, V.z, rx / (V.side || 1), 0, rz / (V.side || 1), .9) < .85 ? 0 : 1, px = V.x + rx * side, pz = V.z + rz * side, d = Math.max(.5, Math.min(V.dist, world.eye(px, V.y, pz, -dx, -dy, -dz, V.dist + .4) - .35));
  if (P.riding) { V.dist = Math.min(V.dist, 2.7); }
  V.shake = Math.max(0, V.shake - real * .9); const lens = { x: px - dx * d, y: V.y - dy * d, z: pz - dz * d }; if (!P.riding && world.gather(lens.x, lens.y, lens.z, .5, px, V.y, pz)) world.clearOf(lens, .24, px, V.y, pz); { const b = V.step * .035, p = P.phase || 0; lens.y += Math.sin(p * 2) * b; lens.x += Math.cos(V.yaw) * Math.sin(p) * b; lens.z -= Math.sin(V.yaw) * Math.sin(p) * b; } const q = V.shake * .35, r = () => (Math.random() - .5) * q; cam.position.set(lens.x + r(), Math.max(.3, lens.y + r()), lens.z + r()); if (P.riding) { const T = P.riding; cam.position.z = clamp(cam.position.z, T.z - 1.12, T.z + 1.12); cam.position.y = clamp(cam.position.y, T.y + METRO.floor + .3, T.y + 2.9); cam.position.x = clamp(cam.position.x, T.s - T.half + .3, T.s + T.half - .3); }
  if (LAND.paved(cam.position.x, cam.position.z) < .5) cam.position.y = Math.max(cam.position.y, LAND.height(cam.position.x, cam.position.z) + .55); V1.set(px + dx * 9, V.y + dy * 9 + V.air * (s === 'leap' ? 1 : 3.6), pz + dz * 9); cam.lookAt(V1); V.roll += ((s === 'glide' ? P.lean * -.06 : s === 'zip' ? clamp((P.vx * Math.cos(V.yaw) - P.vz * Math.sin(V.yaw)) * .004, -.05, .05) : 0) - V.roll) * (1 - Math.exp(-real * 5)); if (Math.abs(V.roll) > .001) cam.rotateZ(V.roll); V.punch *= Math.exp(-real * 6);
  const run = P.ground && s === 'move' ? clamp((hyp(P.vx, P.vz) - 5) * 1.35, 0, 6.5) : 0, fov = opt.fov + run - V.punch + (s === 'glide' ? clamp((P.sp - 14) * .5, 0, 17) : s === 'zip' ? clamp(P.sp * .45, 0, 15) : s === 'finish' ? -9 : 0); if (Math.abs(fov - V.fov) > .05) { V.fov += (fov - V.fov) * (1 - Math.exp(-real * 5)); cam.fov = V.fov; cam.updateProjectionMatrix(); }
}

// ---------- heads-up display ----------
const marks = Array.from({ length: 14 }, () => { const d = document.createElement('i'); $('marks').append(d); return d; }), last = {};
const put = (id, v) => { if (last[id] !== v) { last[id] = v; $(id).textContent = v; } }, css = (id, p, v) => { const k = id + p; if (last[k] !== v) { last[k] = v; $(id).style[p] = v; } };
function project(x, y, z) { BEND.put(V1.set(x, y, z)).project(pipe.view); return { x: (V1.x * .5 + .5) * innerWidth, y: (-V1.y * .5 + .5) * innerHeight, ok: V1.z < 1 }; }
let toastT = 0, hintT = 0, sayT = 0, lastHint = ''; const seen = {};
function toast(t) { $('toast').textContent = t; $('toast').className = 'on'; toastT = 2.6; }
function hint(t) { if (hintT > 0 && lastHint === t) return; seen[t] = (seen[t] || 0) + 1; if (seen[t] > 4) return; lastHint = t; $('hint').textContent = forTouch(t); $('hint').className = 'on'; hintT = 5; }
function say(t) { $('say').textContent = t = forTouch(t); $('say').className = 'on'; sayT = 3 + t.length * .055; }
const LESSON = [['W A S D to move, mouse to look, Shift to sprint', () => hyp(P.vx, P.vz) > 4], ['Look at a roof edge until the ring appears, then press Q to grapple', () => P.state === 'zip'], ['Jump off a roof with Space, then hold Space to glide', () => P.state === 'glide'], ['In the air, hold S to beat your wings and rise', () => P.state === 'glide' && P.beat > .6], ['Hold W to sink, or Shift to fold up and dive', () => P.state === 'glide' && P.vy < -9]]; let lesson = 0;
const chart = makeChart({ world, P, V, mini: $('mini'), big: $('mapC'), panel: $('map'), goal: () => goalSite(), goalText: () => goal().text, foes: () => foes, chase: () => cars.squad(), leaps: () => parkour.spots, gangs: () => GANGS.map(([i, j]) => ({ x: i * PITCH + 23, z: j * PITCH + 23 })), hounds: () => world.hounds, rounds: () => transit, lamps: () => world.lamps, isLit: s => s.lit, mode: v => { if (v === undefined) return mode; mode = v; for (const k in keys) keys[k] = false; Snd.hush(v === 'map'); Snd.play('hover'); } });
// The HUD sits on curved glass, like an old tube: every panel is bent towards the middle of the screen the further out it
// lies, and its red, green and blue are bent by slightly different amounts, which leaves a faint coloured rim.
const GLASS = { bend: .058, split: .036, ids: ['vital', 'aim', 'kit', 'fly', 'mini'] }, glassWas = {};
// Menus lie behind the same glass (glow: the step that thins the alpha again is left out, because it would dim soft light to a third). Each block of a page is bent on its own, once, when the page opens: far less work than bending
// the whole screen. Pages with sliders and switches are bent less, so that everything stays under the pointer
function curveMenu() {
  const S = [...document.querySelectorAll('.scr')].find(s => !s.hidden); if (!S || S.scrollHeight > S.clientHeight + 4) { if (S) for (const e of S.children) e.style.filter = ''; return; }
  [...S.children].forEach((e, i) => { bend('m' + S.id + i, e, 1, e.matches('h2,nav,#logo') ? { bend: .058, split: .13, glow: true } : { bend: .03, split: .05 }); });
}
function curve() { let any = false; for (const id of GLASS.ids) if (!(any && glassWas[id]) && bend(id, $(id), id === 'mini' ? 1 : .84, GLASS)) any = true; }
const FLAT = START.phone || /^((?!chrome|chromium|android|crios|fxios).)*safari/i.test(navigator.userAgent);      // Safari draws these filters wrongly, and phones cannot spare the time: there the glass is flat
function bend(id, e, z, how) {      // true when a new bend was worked out
  const W2 = innerWidth / 2, H2 = innerHeight / 2; if (FLAT) return false; { const r = e.getBoundingClientRect(); if (r.width < 8 || r.height < 8) return false; const key = [r.left, r.top, r.width, r.height, innerWidth, innerHeight].map(v => Math.round(v / 3)).join(); if (glassWas[id] === key) { if (!e.style.filter) e.style.filter = `url(#gl-${id})`; return false; } glassWas[id] = key;
    const pad = 34, w = r.width + pad * 2, h = r.height + pad * 2, nx = Math.max(8, Math.min(96, w / 5 | 0)), ny = Math.max(8, Math.min(64, h / 5 | 0)), c = document.createElement('canvas'); c.width = nx; c.height = ny; const g = c.getContext('2d'), im = g.createImageData(nx, ny), off = (px, py) => { const x = (px - W2) / W2, y = (py - H2) / H2, q = how.bend * (x * x * .55 + y * y * .45 + x * x * y * y * .9); return [x * W2 * q, y * H2 * q]; }; let most = 1; const D = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const d = off(r.left - pad + (i + .5) / nx * w, r.top - pad + (j + .5) / ny * h); D.push(d); most = Math.max(most, Math.abs(d[0]), Math.abs(d[1])); }
    D.forEach((d, i) => { im.data[i * 4] = Math.round(127.5 + d[0] / most * 127); im.data[i * 4 + 1] = Math.round(127.5 + d[1] / most * 127); im.data[i * 4 + 2] = 128; im.data[i * 4 + 3] = 255; }); g.putImageData(im, 0, 0); const url = c.toDataURL(), S = most * 2 / z, one = (k, m, n) => `<feDisplacementMap in="SourceGraphic" in2="m" scale="${(S * k).toFixed(2)}" xChannelSelector="R" yChannelSelector="G" result="d${n}"/><feColorMatrix in="d${n}" type="matrix" values="${m}" result="${n}"/>`; let f = document.getElementById('gl-' + id); if (!f) { f = document.createElementNS('http://www.w3.org/2000/svg', 'filter'); f.id = 'gl-' + id; $('glass').append(f); } for (const [a, v] of Object.entries({ filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB', x: -pad / z, y: -pad / z, width: w / z, height: h / z })) f.setAttribute(a, v);
    const B = `x="${-pad / z}" y="${-pad / z}" width="${w / z}" height="${h / z}"`; f.innerHTML = `<feImage href="${url}" ${B} preserveAspectRatio="none" result="m"/>` + one(1 + how.split, '1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0', 'r') + one(1, '0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0', 'g') + one(1 - how.split, '0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0', 'b') + '<feBlend in="r" in2="g" mode="screen" result="rg"/><feBlend in="rg" in2="b" mode="screen"/>' + (how.glow ? '' : '<feComponentTransfer><feFuncA type="table" tableValues="' + Array.from({ length: 21 }, (_, i) => (1 - Math.cbrt(1 - i / 20)).toFixed(3)).join(' ') + '"/></feComponentTransfer>') + '<feGaussianBlur stdDeviation=".32"/>'; e.style.filter = `url(#gl-${id})`; return true; }
}
let curveT = 0;
function hudStep(dt) {
  if ((curveT -= dt) < 0) { curveT = .25; curve(); }
  chart.step(dt);
  toastT -= dt; hintT -= dt; sayT -= dt; if (toastT < 0) $('toast').className = ''; if (sayT < 0) $('say').className = ''; hurtStep(dt);
  if (save.step === 0 && lesson < LESSON.length) { if (LESSON[lesson][1]()) { lesson++; hintT = 0; } else if (hintT <= 0) { $('hint').textContent = forTouch(LESSON[lesson][0]); $('hint').className = 'on'; } } else if (hintT < 0) $('hint').className = '';
  css('armfill', 'transform', `scaleX(${(P.arm / maxArm()).toFixed(3)})`); put('hpN', Math.ceil(P.hp)); put('armN', Math.ceil(P.arm)); put('lvl', 1 + Math.floor(save.xp / 250)); { const fly = P.state === 'glide' || P.state === 'zip'; css('fly', 'opacity', fly ? '1' : '0'); if (fly) { put('spd', Math.round(P.sp * 3.6)); put('alt', Math.max(0, Math.round(P.y - Math.max(0, world.floorAt(P.x, P.z, P.y))))); css('spdfill', 'transform', `scaleX(${clamp(P.sp / 52, 0, 1).toFixed(3)})`); } }
  css('hpfill', 'transform', `scaleX(${(P.hp / maxHp()).toFixed(3)})`); css('xpfill', 'transform', `scaleX(${(save.xp % 250 / 250).toFixed(3)})`); put('smokeN', P.smokes); put('bank', save.bank + ' XP' + (save.bank >= cheapest() ? forTouch(', upgrade ready (P)') : '')); { const fly = P.state === 'glide' || P.wing < .98; css('wingB', 'opacity', fly ? '1' : '0'); css('wingF', 'transform', `scaleX(${P.wing.toFixed(3)})`); css('wingF', 'opacity', P.spent ? '.4' : '1'); } css('discB', 'opacity', P.discT > 0 ? '.4' : '1'); css('stunB', 'opacity', P.stunT > 0 ? '.4' : '1');
  css('combo', 'opacity', P.combo > 1 ? '1' : '0'); put('comboN', P.combo > 1 ? P.combo : last.comboN || '0'); put('comboF', P.combo >= P.finAt ? forTouch('Press R to finish one') : ''); put('lampsN', save.lamps.length + ' of ' + world.lamps.length);
  kickMark(); leapMarks(); findAct(); put('actT', act ? act.label : ''); css('act', 'opacity', act ? '1' : '0'); css('actbar', 'transform', `scaleX(${P.state === 'light' ? clamp(P.t / 1.3, 0, 1).toFixed(2) : 0})`);
  if (hook && ['move', 'glide'].includes(P.state)) { const q = project(hook[0], hook[1] + .2, hook[2]); css('hook', 'transform', `translate(${q.x | 0}px,${q.y | 0}px)`); css('hook', 'opacity', q.ok ? '1' : '0'); $('hook').className = ''; } else if (hookFar && (P.state === 'move' || P.state === 'glide')) { const q = project(hookFar[0], hookFar[1] + .2, hookFar[2]); css('hook', 'transform', `translate(${q.x | 0}px,${q.y | 0}px)`); css('hook', 'opacity', q.ok ? '1' : '0'); $('hook').className = 'far'; $('hook').dataset.t = Math.round(hookFar.d) + ' m, too far'; } else css('hook', 'opacity', '0');
  const s = goalSite(); if (s) { const ty = s.y + (goal().kind === 'light' ? 8.7 : 11), q = project(s.bx, ty, s.bz); let x = q.x, y = q.y; if (!q.ok) { x = innerWidth - x; y = innerHeight - 90; } x = clamp(x, 40, innerWidth - 40); y = clamp(y, x < 380 ? 135 : x > innerWidth - 290 && ecg.k > .02 ? 190 : 60, innerHeight - (P.state === 'glide' || P.state === 'zip' ? 215 : 120)); { const r = clamp(Math.min(innerWidth, innerHeight) * .17, 92, 150) + 64; if (x < r + 10 && y > innerHeight - r) y = innerHeight - r; } css('way', 'transform', `translate(${x | 0}px,${y | 0}px)`); { const far = hyp(P.x - s.bx, P.z - s.bz), up = s.y - P.y; put('wayT', Math.round(far) + ' m' + (Math.abs(up) > 9 && far < 120 ? up > 0 ? ' \u2191' : ' \u2193' : '')); } css('way', 'opacity', '1'); } else css('way', 'opacity', '0');
  let i = 0; for (const e of foes) { if (i >= marks.length) break; if (e.hp <= 0 || !e.live) continue; let c = ''; if (e.state === 'windup' || (e.state === 'lunge' && e.t < .13)) c = e.big ? 'red' : 'blue'; else if (e.stun > 0) c = 'daze'; else if (!e.alert && e.aware > .08 && flat(e, P) < 40) c = 'eye'; else if (e.tool === 'gun' && e.aimT > .1) c = 'aim'; if (!c) continue; const q = project(e.x, e.y + 2.35 * e.scale, e.z); if (!q.ok) continue; const m = marks[i++]; if (m.className !== c) m.className = c; m.style.transform = `translate(${q.x | 0}px,${q.y | 0}px)`; if (c === 'eye') m.style.setProperty('--k', clamp(e.aware, 0, 1).toFixed(2)); } for (; i < marks.length; i++) if (marks[i].className) marks[i].className = '';
  const b = groups.find(g => g.boss), bo = b && b.foes[0]; css('boss', 'display', bo && bo.alert && bo.hp > 0 && flat(bo, P) < 40 ? 'block' : 'none'); if (bo) css('bossfill', 'transform', `scaleX(${clamp(bo.hp / bo.max, 0, 1).toFixed(3)})`);
  if (opt.fps) put('fps', `${Math.round(1000 / Q.ema)} fps, ${renderer.info.render.calls} draw calls, ${(renderer.info.render.triangles / 1000).toFixed(0)}k triangles, ${world.stat.hidden} of ${world.stat.total} pieces hidden, ${canvas.width} x ${canvas.height}, preset ${['Low', 'Medium', 'High', 'Ultra'][Q.tier]}`);
}

// ---------- screens ----------
const updates = makeUpdates($('updateB'), () => restart());
const show = id => { for (const s of ['title', 'metro', 'pause', 'over', 'win', 'help', 'upgrades', 'setup', 'news']) $(s).hidden = s !== id; $('hud').hidden = !!id && id !== 'over'; document.body.classList.toggle('playing', !id); if (id === 'title') updates.check(); if (id) curveMenu(); };
function reset() {
  bats.clear();
  Snd.reel(0);
  spawnAll(); discs.length = clouds.length = 0; Object.assign(P, { hp: maxHp(), arm: maxArm(), vx: 0, vy: 0, vz: 0, wing: 1, beat: 0, spent: false, cycle: 0, combo: 0, rag: null, crouch: false, ground: true, fresh: true, smokes: has('smoke') ? 5 : 3, safe: 1, sail: 0 }); P.finAt = finCost(); go('move'); const S = world.sites; Object.values(S).forEach(s => s.beam && setLit(s, false)); STEPS.forEach((q, i) => { if (q.kind === 'light' && i < save.step) setLit(S[q.site], true); });
  let from = S.start; STEPS.forEach((q, i) => { if (q.kind === 'light' && i < save.step) from = S[q.site]; }); const g = goal(); if (g.kind === 'light') { from = S[g.site]; }
  const G = from.id === 'start' ? world.hooks.filter(h => h[5] && hyp(h[0] - from.x, h[2] - from.z) < 12 && Math.abs(h[1] - from.y) < 4).sort((a, b) => Math.sin(b[6]) * .7 - Math.cos(b[6]) * .7 - Math.sin(a[6]) * .7 + Math.cos(a[6]) * .7)[0] : null;
  P.x = from.x + (from.id === 'start' ? 4.7 : 0); P.z = from.z + (from.id === 'start' ? 1.6 : from.id === 'plaza' ? 5 : 0); P.y = from.y; world.pushOut(P, .5, 1.7); P.y = world.floorAt(P.x, P.z, from.y + .1); if (g.kind === 'clear') { const i = STEPS.findIndex(q => q.site === g.site && q.kind === 'reach'); save.step = i; }
  const t = goalSite() || S.cooper; V.yaw = P.yaw = Math.atan2(t.bx - P.x, t.bz - P.z); V.pitch = -.08; if (from.id === 'start') { V.yaw = P.yaw = Math.atan2(40 - P.x, -40 - P.z); V.pitch = -.2; P.crouch = true; if (G) { P.x = G[0]; P.z = G[2]; P.y = G[1]; V.yaw = P.yaw = G[6]; } } V.x = 1e4; world.lamps.forEach((l, i) => { l.got = save.lamps.includes(i); world.setGlow(l.gi, l.got ? 0 : 1); }); sight = false; hook = null; setStep(save.step, true);
}
// for the title picture he always sits on the first gargoyle
function perchHome() { const S = world.sites.start, G = world.hooks.filter(h => h[5] && hyp(h[0] - S.x, h[2] - S.z) < 12 && Math.abs(h[1] - S.y) < 4).sort((a, b) => (Math.sin(b[6]) - Math.cos(b[6])) - (Math.sin(a[6]) - Math.cos(a[6])))[0]; if (!G) return; Object.assign(P, { rag: null, x: G[0], y: G[1], z: G[2], vx: 0, vy: 0, vz: 0, yaw: G[6], ground: true, crouch: true, riding: null }); go('move'); }
// phones: whole screen and sideways, where the browser allows it (iPhones do not; there the game says to turn the phone)
function wide() { const e = document.documentElement; try { if (!document.fullscreenElement && e.requestFullscreen) { const p = e.requestFullscreen({ navigationUI: 'hide' }); if (p && p.then) p.then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape')).catch(() => {}); } } catch {} }
function play(newGame) {                           // the music fades while the city comes up out of black
  Snd.start(); music.stop(4); grabMouse(); if (TOUCH.on) wide(); const start = () => { if (newGame) { save = fresh(); save.tiers = 1; lesson = 0; } reset(); mode = 'play'; show(null); say(goal().say); if (START.crashed) { START.crashed = false; toast('The last start did not finish, so this is the light version'); } canvas.focus(); $('veil').className = ''; }; if (mode !== 'title' || window.__noVeil) return start(); $('veilT').textContent = newGame ? 'Vesper Quay, after midnight' : 'Back to the island'; $('veil').className = 'on'; setTimeout(start, 1500);
}
// metro halls: pick a station, the doors close, and you step out at the other end
function metroMenu(h) {
  mode = 'metro'; for (const k in keys) keys[k] = false; if (document.exitPointerLock) document.exitPointerLock(); $('metroAt').textContent = 'You are at ' + nice(h.name) + '. Where to?'; $('metroL').innerHTML = ''; for (const q of world.halls) { if (q === h) continue; const b = document.createElement('button'), m = Math.round(hyp(q.x - h.x, q.z - h.z)); b.innerHTML = `<b>${nice(q.name)}</b> <span>${m} m</span>`; b.onclick = () => ride(q); $('metroL').append(b); } $('metro').hidden = false; $('metroL').firstChild.focus(); Snd.play('chime', 1);
}
const nice = n => n.toLowerCase().replace(/(^|\s)\w/g, c => c.toUpperCase());
function metroClose() { $('metro').hidden = true; mode = 'play'; grabMouse(); }
function ride(q) { const go_ = () => { Object.assign(P, { x: q.x, y: q.y + .02, z: q.z, vx: 0, vy: 0, vz: 0, ground: true, crouch: false, turn: null }); go('move'); P.yaw = V.yaw = 0; V.pitch = -.05; V.x = 1e4; metroClose(); toast(nice(q.name)); Snd.play('chime', 1); $('veil').className = ''; }; $('metro').hidden = true; Snd.play('pass', 1); if (window.__noVeil) return go_(); $('veilT').textContent = 'To ' + nice(q.name); $('veil').className = 'on'; setTimeout(go_, 1500); }
$('metroX').onclick = metroClose; addEventListener('keydown', e => { if (e.code === 'Escape' && mode === 'metro') metroClose(); });
const music = makeMenuMusic(() => Snd.audio()); const wake = () => { if (mode === 'title') { Snd.start(); music.start(); $('sound').hidden = true; } }; for (const n of ['pointerdown', 'touchend', 'click', 'keydown']) addEventListener(n, wake);      // browsers let sound begin only after a tap, click or key
for (const b of document.querySelectorAll('.scr button')) { b.addEventListener('mouseenter', () => Snd.play('hover')); b.addEventListener('click', () => Snd.play('press')); }
function pause() { if (mode !== 'play') return; voices.hush(); mode = 'pause'; store(KEY, save); for (const k in keys) keys[k] = false; if (document.exitPointerLock) document.exitPointerLock(); show('pause'); Snd.hush(true); $('resume').focus(); }
function resume() { mode = 'play'; show(null); Snd.hush(false); grabMouse(); }
function defeat() { mode = 'over'; show('over'); if (document.exitPointerLock) document.exitPointerLock(); $('retry').focus(); }
function victory() { if (mode !== 'play') return; mode = 'win'; if (document.exitPointerLock) document.exitPointerLock(); const m = Math.floor(save.time / 60); $('stats').textContent = `${m} min ${Math.floor(save.time % 60)} s. ${save.kos} knocked out. Best combo ${save.best}. ${save.lamps.length} of ${world.lamps.length} lost lamps found.`; show('win'); $('roam').focus(); }
function drawUps() {
  $('points').textContent = `${save.bank} XP to spend`; $('ups').innerHTML = UPS.map(u => { const l = save.up[u.k] || 0, full = l >= u.cost.length, c = u.cost[l]; return `<button id="up-${u.k}" ${full ? 'class="own" disabled' : save.bank < c ? 'disabled' : ''}><b>${u.n}</b><span>${u.d[l]}</span><em>${full ? 'Owned' : save.bank < c ? `${c} XP, ${c - save.bank} more needed` : `Buy for ${c} XP`}${u.cost.length > 1 ? `<u>${u.cost.map((_, i) => `<s class="${i < l ? 'on' : ''}"></s>`).join('')}</u>` : ''}</em></button>`; }).join('');
  for (const u of UPS) $('up-' + u.k).onclick = () => { const l = save.up[u.k] || 0, c = u.cost[l]; if (c === undefined || save.bank < c) return; const h = maxHp(), a = maxArm(); save.bank -= c; save.up[u.k] = l + 1; P.hp += maxHp() - h; P.arm += maxArm() - a; if (u.k === 'fin') P.finAt = 5; store(KEY, save); Snd.play('pick'); drawUps(); const b = $('up-' + u.k); (b.disabled ? $('backU') : b).focus(); };
}
$('new').onclick = () => play(true); $('cont').onclick = () => play(false); $('cont').hidden = !(save.step > 0 || save.xp > 0); $('resume').onclick = resume; $('retry').onclick = () => play(false); $('roam').onclick = resume;
for (const b of document.querySelectorAll('.tabs button')) b.onclick = () => { for (const q of document.querySelectorAll('.tabs button')) { const on = q === b; q.setAttribute('aria-selected', on); $(q.dataset.t).hidden = !on; } curveMenu(); };
addEventListener('keydown', e => { const S = [...document.querySelectorAll('.scr')].find(s => !s.hidden); if (!S || !['ArrowDown', 'ArrowUp'].includes(e.code) || ['SELECT', 'INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return; const L = [...S.querySelectorAll('button')].filter(b => b.offsetParent && !b.disabled), i = L.indexOf(document.activeElement), d = e.code === 'ArrowDown' ? 1 : -1; if (!L.length) return; L[i < 0 ? 0 : (i + d + L.length) % L.length].focus(); Snd.play('hover'); e.preventDefault(); });
// every page is opened from the main menu or from the pause menu, and goes back to the one it came from
const goBack = () => { const home = mode === 'pause' ? 'pause' : 'title', was = ['upgrades', 'setup', 'help', 'news'].find(s => !$(s).hidden); show(home); $({ upgrades: 'upsB', setup: 'setB', help: 'how', news: 'newsB' }[was || 'help'] + (home === 'pause' && was !== 'news' ? '2' : '')).focus({ preventScroll: true }); };
for (const n of ['', '2']) { $('upsB' + n).onclick = () => { drawUps(); show('upgrades'); $('backU').focus({ preventScroll: true }); }; $('setB' + n).onclick = () => { about(); show('setup'); $('backS').focus({ preventScroll: true }); }; $('how' + n).onclick = () => { show('help'); $('back').focus({ preventScroll: true }); $('help').scrollTop = 0; }; } $('backU').onclick = $('backS').onclick = $('backN').onclick = $('back').onclick = goBack; $('ver').textContent = 'Version ' + GAME.version; newsPage($('newsL')); $('newsB').onclick = () => { show('news'); $('backN').focus({ preventScroll: true }); };
// progress as text: a save belongs to one browser at one web address, so this is the way to take it along
$('giveB').onclick = async () => { const t = SAVES.give(save); $('codeT').value = t; $('codeT').select(); let ok = false; try { await navigator.clipboard.writeText(t); ok = true; } catch { try { ok = document.execCommand('copy'); } catch {} } $('codeN').textContent = ok ? 'Copied. Paste it here in the other browser, then press Load' : 'Select the text and copy it'; };
$('takeB').onclick = () => { const s = SAVES.take($('codeT').value); if (!s) { $('codeN').textContent = 'That is not a Raven Knightfall save. Copy the whole line, starting with RAVEN1'; return; } if ($('takeB').dataset.sure !== '1') { $('takeB').dataset.sure = '1'; $('takeB').textContent = 'Replace my progress'; $('codeN').textContent = `This save has ${Math.round(s.xp)} XP and ${s.lamps.length} lost lamps. Loading it replaces the progress in this browser`; return; } save = s; restart(); }; $('codeT').oninput = () => { $('takeB').dataset.sure = ''; $('takeB').textContent = 'Load'; };
CREW.palette = opt.crewPalette; CREW.mask = opt.crewMask;
// Lite mode is decided before the city is built, so the switch is noted down and the page starts again
const setLite = on => { START.set(START.lite, on ? 'on' : 'off'); if (!on) START.set(START.light, null); const kept = START.get(START.lite) === (on ? 'on' : 'off'); if (!kept) toast('This browser does not keep settings, so Lite mode cannot be changed'); return kept; }, restart = () => { store(KEY, save); store(OPT, opt); BOOT.progress('Starting again'); $('veil').className = 'on'; START.set(START.boot, null); setTimeout(() => location.reload(), 60); };
const about = () => { const bad = renderer.info.programs.filter(p => p.diagnostics && !p.diagnostics.runnable).length; $('chip').textContent = 'Version ' + GAME.version + ' · ' + (START.gpu.replace(/^ANGLE \(([^,]*, )?|\)$/g, '').slice(0, 90) || 'Unknown graphics chip') + ' · ' + (LITE ? 'Lite' : ['Low', 'Medium', 'High', 'Ultra'][Q.tier]) + ' ' + canvas.width + ' x ' + canvas.height + ' · sky ' + (skyFix.light < 0 ? 'not checked' : Math.round(skyFix.light * 100)) + (skyFix.off.length ? ' · switched off: ' + skyFix.off.join(', ') : '') + (cape.state === 'ready' ? '' : ' · hero ' + cape.state + (cape.error ? ' (' + cape.error + ')' : '')) + (bad ? ' · ' + bad + ' shaders failed' : ''); };
$('liteT').textContent = LITE ? 'On' : 'Off'; $('liteB').setAttribute('aria-pressed', LITE); $('liteB').onclick = () => { if (setLite(!LITE)) restart(); }; $('liteOn').checked = LITE; $('liteOn').oninput = () => { const on = $('liteOn').checked; if (!setLite(on)) { $('liteOn').checked = LITE; return; } $('liteNote').hidden = on === LITE; curveMenu(); }; $('liteGo').onclick = restart;
$('quit').onclick = () => { mode = 'title'; perchHome(); Snd.hush(false); music.start(); $('cont').hidden = false; show('title'); };
for (const [id, k, f] of [['quality', 'quality', () => { applyQuality(); if (LITE && START.get(START.lite) !== 'on' && opt.quality !== 'low' && opt.quality !== 'auto') { START.set(START.light, null); toast('Reload the page to get the full detail'); } }], ['sens', 'sens'], ['volume', 'volume', () => Snd.vol()], ['invert', 'invert'], ['weather', 'weather', () => weather.set(opt.weather)], ['voicesOn', 'voices'], ['blurOn', 'blur'], ['cullOn', 'cull'], ['area', 'area', () => { areaText(); resize(); }], ['fov', 'fov'], ['bloom', 'bloom', lensLook], ['grain', 'grain', lensLook], ['vignette', 'vignette', lensLook], ['showfps', 'fps', () => { $('fps').hidden = !opt.fps; }]]) { const e = $(id), box = e.type === 'checkbox'; box ? e.checked = opt[k] : e.value = opt[k]; e.oninput = () => { opt[k] = box ? e.checked : e.type === 'range' ? +e.value : e.value; store(OPT, opt); f && f(); }; } $('fps').hidden = !opt.fps;
addEventListener('resize', () => setTimeout(curveMenu, 60)); if (document.fonts) document.fonts.ready.then(curveMenu); setTimeout(curveMenu, 0);
function areaText() { $('areaT').textContent = Math.round(opt.area * 100) + '%'; } areaText();
// the brackets widen or narrow the ring of full detail while playing
addEventListener('keydown', e => { const d = e.code === 'BracketRight' ? .1 : e.code === 'BracketLeft' ? -.1 : 0; if (!d || mode !== 'play') return; opt.area = clamp(Math.round((+opt.area + d) * 10) / 10, .6, 2.5); store(OPT, opt); $('area').value = opt.area; areaText(); resize(); const t = 'Area of detail ' + Math.round(opt.area * 100) + '%'; seen[t] = 0; lastHint = ''; hint(t); });
$('gfx').innerHTML = MENU.map(([k, n, o]) => `<label>${n} <select id="g-${k}"><option value="auto">Follow preset</option>${o.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>`).join(''); for (const [k] of MENU) { const e = $('g-' + k); e.value = opt.gfx[k] ?? 'auto'; e.oninput = () => { opt.gfx[k] = e.value; store(OPT, opt); resize(); }; }

// ---------- main loop ----------
const echoOf = e => e.hp <= 0 ? 3 : e.tool === 'gun' ? 0 : e.alert ? 1 : 2;
// the nearest street lamps light the figures; a warm key follows a lit beacon
const LP = [[5.6, 14], [40.4, 32], [14, 40.4], [32, 5.6]], lampPos = []; for (let i = -HALF; i <= HALF; i++) for (let j = -HALF; j <= HALF; j++) for (const [n, [x, z]] of LP.entries()) if (LAND.paved(i * PITCH - 23 + x, j * PITCH - 23 + z) > 6.4) lampPos.push([i * PITCH - 23 + x, 5.3, j * PITCH - 23 + z, n % 2]);
const shade = makeVehicleShade(scene, lampPos), ships = makeAirships(scene); const lampCol = [0x9cc8ff, 0x9cc8ff]; let lampT = 0, nearFire = null; const lampOn = []; cars.slots = pipe.slots; const lookDir = new THREE.Vector3(), camWas = new THREE.Vector3(), calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
function lampStep(real) {
  lampT -= real; if (lampT <= 0) { lampT = .2; const near = lampPos.map(p => [hyp(p[0] - P.x, p[1] - P.y, p[2] - P.z), p]).sort((a, b) => a[0] - b[0]).slice(0, 4); for (const p of lampOn) p.mapped = false; lampOn.length = 0;
    near.forEach(([d, p], i) => { if (i < 2) { lampLights[i].position.set(p[0], p[1], p[2]); lampCol[i] = p[3] ? 0xffa050 : 0x9cc8ff; if (!i) lampLights[0].color.setHex(lampCol[0]); lampLights[i].intensity = d < 24 ? 30 : 0; } const on = d < [0, 34, 60, 75][Q.fx.shadow || 0] && i < [0, 2, 4, 4][Q.fx.shadow || 0]; pipe.slots[i].want = on ? { key: p[0] + ',' + p[2], x: p[0], y: p[1], z: p[2] } : null; if (on) { p.mapped = true; lampOn.push(p); } });      // these lamps throw true shadows; shade.js leaves them alone
    { const s = U.uSg.value[0]; pipe.slots[7].want = Q.fx.shadow > 1 && s.w > .5 && s.y < 48 && hyp(s.x - P.x, s.z - P.z) < 40 ? { key: s.x + ',' + s.y + ',' + s.z, x: s.x, y: s.y, z: s.z } : null; }
    nearFire = null; let fd = 15; for (const f of props.fires) { const d = hyp(f[0] - P.x, f[1] - P.y, f[2] - P.z); if (d < fd) { fd = d; nearFire = f; } } }
  cars.fogBeams = Q.fx.vol > 0; U.uStreet.value = nearFire || P.riding ? 0 : 1; lampLights[1].color.setHex(nearFire ? 0xff8a3c : lampCol[1]); if (nearFire) { lampLights[1].position.set(nearFire[0], 1.7, nearFire[2]); lampLights[1].intensity = 15 + 5 * Math.sin(clock * 17) + 4 * Math.sin(clock * 29); }
  for (const f of props.fires) { const d = hyp(f[0] - cam.position.x, f[2] - cam.position.z); if (d < 55 && cam.position.y < 60) { if (Math.random() < real * 26) emit(0, f[0] + (Math.random() - .5) * .3, f[1] + .1, f[2] + (Math.random() - .5) * .3, weather.wind.x * .1, 1.6 + Math.random(), weather.wind.z * .1, .62, .5, [1, .38 + Math.random() * .2, .08], .95, 0, -.7); if (Math.random() < real * 2.2) emit(1, f[0], f[1] + 1, f[2], weather.wind.x * .2, 1.5, weather.wind.z * .2, 1.1, 2.6, [.12, .11, .11], .5, 0, 1.4); if (Math.random() < real * 3) emit(0, f[0], f[1] + .4, f[2], weather.wind.x * .4, 2.4, weather.wind.z * .4, .07, 1.4, [1, .5, .15], 1, .4); } }
  const s = Math.sin(V.yaw + .9), c = Math.cos(V.yaw + .9); lampLights[2].color.setHex(0x9fc4e8); lampLights[2].position.set(P.x + s * 2.6, P.y + 3.1, P.z + c * 2.6); lampLights[2].intensity = 6.5;           // soft cool rim so the hero never sinks into the dark
  cam.getWorldDirection(lookDir); weather.step(real, clock, cam, lookDir, P, Q.tier); boltLight.intensity = U.uFl.value * 7; boltLight.position.copy(U.uBolt.value); hounds.step(real, cam.position, lookDir, Q.tier); props.step(real, cam.position, lookDir, Q.tier); roofs.step(real, cam.position, lookDir, Q.tier, weather.wind); if (cars.ready && texWas < 100) { resize(); pipe.crowds.push(...cars.meshes); } cars.step(mode === 'play' ? Math.min(.05, real) : 0, clock, P, foes, cam.position, lookDir, Q.tier, (sx, sz, v) => { if (P.safe > 0 || ['limp', 'dead', 'zip'].includes(P.state)) return; hurtHero(14, sx, sz); if (P.state !== 'dead') { Snd.play('crash'); goLimp(P, sx * v * .8, 4.5, sz * v * .8, 6); go('limp', { limpT: 1.2 }); P.safe = 2; } }); transit.step(mode === 'play' ? Math.min(.05, real) : mode === 'title' ? real : 0, clock, P, (sx, sz, v) => { if (P.safe > 0 || ['limp', 'dead'].includes(P.state)) return; hurtHero(30, sx, sz); if (P.state !== 'dead') { goLimp(P, sx * v, 5, sz * v + 5, 6); go('limp', { limpT: 1.3 }); P.safe = 2; } }, x => Snd.play('chime', clamp(1 - hyp(P.x - x, P.z - world.viaduct) / 80, 0, 1) + .001), cam.position, lookDir); if (P.riding) { V.x += P.riding.v * P.riding.dir * real; lampLights[1].color.setHex(0xfff0d8); lampLights[1].position.set(P.x, P.riding.y + 2.9, P.riding.z); lampLights[1].intensity = 2.4; } shade.begin(); for (const c of (cars.shown || []).slice(0, 70)) if (c[0] < 105) { const z = cars.size(c[9]); if (c[9] !== 'coach') shade.add(c[1], c[3], c[4], z[0] * .46, z[1] * .92, z[2] * .485, c[2]); } for (const b of world.buses) if (hyp(b[0] - cam.position.x, b[2] - cam.position.z) < 110) shade.add(b[0], b[2], b[3], 1.24, 3, 5.3, b[1]); for (const t of transit.shown) if (hyp(t[0] - cam.position.x, t[2] - cam.position.z) < 130) shade.add(t[0], t[2], t[3] + Math.PI / 2, 1.42, 3.5, METRO.len / 2, t[1] - .02, false);
  // whatever stands on the pavement, and whoever walks there, throws a shadow away from each of its two lamps
  { let n = 0; for (const [, a, b] of props.shown) { if (a[1] > 1 || n++ > 200) continue; const s = a[6], w = (b.max.x - b.min.x) / 2 * s, l = (b.max.z - b.min.z) / 2 * s, h = b.max.y * s; Math.abs(a[4]) > 1 || Math.abs(a[5]) > 1 ? shade.add(a[0], a[2], a[3], Math.min(w, .45), Math.min(.6, 2 * w), Math.min(l, .45), a[1], true, .82) : shade.add(a[0], a[2], a[3], w * .92, h * .96, l * .92, a[1], true, .82); } for (const L of [transit.poles, lampPos]) for (const p of L) { const x = p[0], z = L === lampPos ? p[2] : p[1]; if (Math.abs(x - cam.position.x) < 48 && Math.abs(z - cam.position.z) < 48) shade.add(x, z, 0, .1, L === lampPos ? 4.6 : 5.2, .1, 0, true, .7); } for (const e of [P, ...foes]) if (e.ground !== false && !e.rag && !e.riding && e.y < 1 && (e === P ? mode === 'play' : e.live && e.hp > 0) && hyp(e.x - cam.position.x, e.z - cam.position.z) < 45 * DETAIL.k) shade.add(e.x, e.z, e.yaw, e === P ? .36 : .23, 1.72, e === P ? .2 : .15, e.y, true, .82); } shade.end(); ships.step(clock); voices.step(real); barkT -= real; if (barkT < 0) $('bark').className = ''; pipe.focus.set(P.x, P.y + 1, P.z); pipe.look.foc.value += (Math.max(2, V.dist) - pipe.look.foc.value) * Math.min(1, real * 4); pipe.look.dof.value = Q.fx.dof ? (P.state === 'finish' || mode !== 'play' ? 1.5 : .8) : 0; world.animate(clock); Snd.rain(weather.now.rain); { const k = opt.gfx.far === undefined || opt.gfx.far === 'auto' ? Q.tier : +opt.gfx.far; world.cull(BEND.put(V2.copy(cam.position)), BEND.put(V1.set(P.x, P.y, P.z)), { fine: [28, 42, 60, 85][Q.tier] * DETAIL.k, full: DETAIL.k * [90, 135, 190, 280][k], on: opt.cull !== false }); }
  pipe.speed.value = !calm && opt.blur && mode === 'play' ? .62 * clamp(.0167 / Math.max(.004, real), .4, 1.6) * (P.state === 'zip' ? 1.2 + clamp(P.sp / 22, 0, 1.1) : P.state === 'glide' ? 1 + P.sp / 60 : P.state === 'divekick' ? 1.7 : 1) : 0;   // shutter: how much of each frame's movement smears
  const v = U.uVel.value; if (real > .001) { v.x += ((cam.position.x - camWas.x) / real - v.x) * .35; v.y += ((cam.position.y - camWas.y) / real - v.y) * .35; v.z += ((cam.position.z - camWas.z) / real - v.z) * .35; if (v.length() > 60) v.setLength(v.length() > 200 ? 0 : 60); } camWas.copy(cam.position);
}
// spray: breakers burst on the sand at random places, and now and then a crest slaps over out at sea
let sprayT = 0, hitN = 0;
function seaSpray(real) {
  const c = cam.position; if (c.y > 95 || (sprayT -= real) > 0) return; sprayT = (.07 + Math.random() * .22) / U.uSea.value; for (let k = 0; k < 9; k++) { const a = Math.random() * 6.283, r = 6 + Math.pow(Math.random(), 1.4) * 105, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r; if (Math.abs(x) > 690 || Math.abs(z) > 690) continue; const off = -LAND.inland(x, z), surf = off > 2 && off < 9; if (!surf && !(off > 14 && Math.random() < .09)) continue; const big = Math.pow(Math.random(), 3) * (surf ? 1 : .55) + .25, n = 6 + big * 22 | 0, W = weather.wind;
    for (let i = 0; i < n; i++) { const s = (Math.random() - .5) * (surf ? 5 : 2.4) * (.5 + big), u = Math.random(); emit(1, x + s, SEA + .25, z + s * (Math.random() - .5), W.x * .16 + (Math.random() - .5) * 2.2, (1.6 + u * 6.5) * (.35 + big), W.z * .16 + (Math.random() - .5) * 2.2, (.16 + Math.random() * .5) * (.5 + big), .55 + Math.random() * .8, [.42, .54, .60], .16 + .22 * u, 9.8, 1.1 + big); }
    if (!surf || big > .5) U.uHit.value[hitN++ % 4].set(x, z, U.uT.value, .4 + big * .7); break; }
}
function sim(dt) {
  clock += dt; save.time += dt; for (const k in tap) tap[k] -= dt; heroStep(dt); directorStep(dt); for (const e of foes) foeStep(e, dt); gadgetStep(dt);
  if (P.state !== 'dead') { missionStep(); world.lamps.forEach((l, i) => { if (!l.got && hyp(l.x - P.x, l.y - P.y - 1, l.z - P.z) < 2.4) { l.got = true; save.lamps.push(i); world.setGlow(l.gi, 0); gainXp(60); Snd.play('pick'); burst(l.x, l.y, l.z, 16, [.6, 1, .8]); toast(`Lost lamp ${save.lamps.length} of ${world.lamps.length}`); store(KEY, save); } }); }
}
let prev = 0, cityT = 0, shown = false, bad = 0;
// runaway physics: a body whose numbers are no longer numbers is put back where it last stood
function sane() { const ok = b => Number.isFinite(b.x + b.y + b.z + (b.vx || 0) + (b.vy || 0) + (b.vz || 0)) && Math.abs(b.x) < 5e3 && Math.abs(b.y) < 5e3 && Math.abs(b.z) < 5e3; if (!ok(P)) { const d = P.dry || [world.sites.start.x, world.sites.start.y, world.sites.start.z]; Object.assign(P, { x: d[0], y: d[1], z: d[2], vx: 0, vy: 0, vz: 0, rag: null, ground: true }); go('move'); V.x = 1e4; if (!Number.isFinite(V.yaw + V.pitch)) { V.yaw = 0; V.pitch = -.1; } } for (const e of foes) if (!ok(e)) { e.x = e.y = e.z = 0; e.rag = null; e.live = false; e.hp = 0; } }
function frame(now) {
  requestAnimationFrame(frame); if (mode === 'title' && prev && now - prev < 30) return; if (!shown && prev) { shown = true; $('veil').className = ''; } const ms = Math.min(200, now - prev || 16), real = Math.min(.05, ms / 1000); prev = now; if (document.hidden || lost) return;
  if (Q.due) { Q.due = false; resize(); }
  try { advance(real); bad = 0; } catch (e) { console.error(e); if (++bad === 1) sane(); if (bad > 20 && !lost) { lost = true; store(KEY, save); BOOT.fail('Something went wrong', 'Your progress is saved. Reload the page to go on. If it keeps happening, please report this: ' + (e && e.message)); } return; } if (mode === 'play') tuneQuality(ms, real);
}
function advance(real) {
  readPad(real); let dt = 0;
  if (mode === 'play' || mode === 'over' || mode === 'win') {
    slowT -= real; const ts = slowT > 0 ? slow : 1; stop -= real; dt = stop > 0 ? real * .06 : real * ts;
    const n = Math.max(1, Math.ceil(dt / .0168)); for (let i = 0; i < n; i++) { sane(); sim(dt / n); } sane();      // short fixed-size steps keep combat timing even at 30 fps
    hookT -= real; if (hookT <= 0 && mode === 'play') { hookT = .14; findHook(); }
  } else if (mode === 'title') { clock += real; Pose.perch(P, clock); }
  if (mode !== 'pause' && mode !== 'map') {
    world.traffic.list = cars.moving; P.others = foes.filter(e => e.live && Math.abs(e.x - P.x) < 3 && Math.abs(e.z - P.z) < 3 && Math.abs(e.y - P.y) < 3).slice(0, 4).map(e => e.pts); if (!P.rag) solvePose(P, dt || real); const list = [P]; for (const e of foes) if (e.live && flat(e, P) < (sight ? 90 : 55) && (sight || e.y > 3 || flat(e, P) < 9 || world.seen(e.x, e.z))) { if (!e.rag) solvePose(e, dt || real); if (e.koT > 25 && flat(e, P) > 20) continue; if (mode === 'play' && hyp(e.x - cam.position.x, e.y + 1.2 - cam.position.y, e.z - cam.position.z) < 1.9) continue;   // nobody blocks the lens
       e.echo = sight ? echoOf(e) : null; list.push(e); }
    if (mode === 'title') { {       // he sits on his gargoyle at the right of the picture, the whole city below him
      const a = P.yaw + Math.PI + .62 + Math.sin(clock * .05) * .10, r = 5.4 + Math.sin(clock * .037) * .5, y = P.y + 1.9 + Math.sin(clock * .06) * .25; cam.position.set(P.x + Math.sin(a) * r, y, P.z + Math.cos(a) * r); const fx = P.x - cam.position.x, fz = P.z - cam.position.z, l = hyp(fx, fz), rx = -fz / l, rz = fx / l; V1.set(P.x - rx * 1.75, P.y + 1.25, P.z - rz * 1.75); cam.lookAt(V1); } if (Math.abs(cam.fov - 52) > .1) { cam.fov = 52; cam.updateProjectionMatrix(); V.fov = 52; } } else camStep(dt, real);
    P.own = cape.state !== 'failed'; if (cape.state === 'ready') { around(real); cape.plume.passes = Q.tier < 2 ? 3 : 5; } if (cape.state === 'ready') cape.step(P, clamp(dt || real, .0008, .034), clock, world.heroFloor, weather); cape.hide(false); lampStep(real); drawAids(); if (P.state !== 'zip' && grapple.phase < 3) grapple.release(); grapple.draw(P, real, cam.position); stepParticles(dt || real); actors.draw(list.slice(0, 40), world.floorAt, sight);
    sightK += ((sight ? 1 : 0) - sightK) * Math.min(1, real * 7); if (Math.abs(sightK - (sight ? 1 : 0)) < .003) sightK = sight ? 1 : 0; pipe.look.sight.value = sightK; Snd.muffle(sight && mode !== 'title'); sensor(real); if (sightK > .5) world.rain.visible = world.dust.visible = false; else world.dust.visible = true; world.sheets.visible = world.rain.visible; world.neon.step(clock, cam.position.x, cam.position.y, cam.position.z); for (const w of [world.rain, world.sheets, world.dust]) { w.material.uniforms.t.value = clock % 1000; w.material.uniforms.cam.value.copy(cam.position); } world.dome.position.set(cam.position.x, 0, cam.position.z); parkour.step(real, clock, cam.position); bats.step(mode === 'title' ? real : dt, cam.position); world.sea.position.x = Math.round(cam.position.x / 2) * 2; world.sea.position.z = Math.round(cam.position.z / 2) * 2; if (mode !== 'title') seaSpray(real);
    pipe.render(cam); checkSky(); if (mode === 'play') hudStep(real);
  }
  { const f = Math.exp(-real * 2.6), high = clamp((P.y - 2) / 55, 0, 1); gustX *= f; gustZ *= f; P.gx = gustX + weather.wind.x * high * .55; P.gz = gustZ + weather.wind.z * high * .55; Snd.gale(mode === 'play' ? weather.now.wind : 0, weather.gust, high); }
  Snd.tick(P.state === 'glide' || P.state === 'zip' ? P.sp : P.ground ? 0 : Math.abs(P.vy), fightOn && mode === 'play', goal().site === 'depot'); cityT -= real; if (cityT <= 0) { cityT = .1; const on = mode === 'play', H = cam.position, C = cars.moving.map(c => [hyp(c.x - H.x, H.y, c.z - H.z), c.v]).sort((a, b) => a[0] - b[0]).slice(0, 3); let sh = 99, fr = 99; for (let k = 0; k < 8; k++) { const a = k * .785; for (const d of [10, 26, 44]) if (!world.onLand(H.x + Math.cos(a) * d, H.z + Math.sin(a) * d)) sh = Math.min(sh, d); } for (const f of props.fires) fr = Math.min(fr, hyp(f[0] - H.x, H.y - 1, f[2] - H.z)); Snd.city(on ? C : [], on ? clamp(1 - transit.train.near / 60, 0, 1) ** 2 * clamp(transit.train.v / 14, .1, 1) : 0, on || mode === 'title' ? clamp(1 - sh / 70, 0, 1) * clamp(1 - H.y / 130, .1, 1) : 0, on ? clamp(1 - fr / 14, 0, 1) : 0, on ? clamp(1 - H.y / 90, .1, 1) : 0); } { const C = cars.chase, on = mode === 'play' && C.on, rx = -Math.cos(V.yaw), rz = Math.sin(V.yaw), H = cam.position; let sk = 0; if (on) for (const c of cars.squad()) sk = Math.max(sk, c.skid * clamp(1 - hyp(c.x - H.x, H.y, c.z - H.z) / 60, 0, 1) ** 2); Snd.sirens(on && !C.end ? C.cops.map(c => { const x = c.x - H.x, z = c.z - H.z, d = hyp(x, H.y, z) || 1; return { d, clear: d < 95 && world.sees(H.x, H.y, H.z, c.x, 1.6, c.z), pan: (x * rx + z * rz) / d, close: -(x * Math.sin(c.yaw) + z * Math.cos(c.yaw)) / d * c.v }; }) : [], Math.min(1, sk)); } if (P.state !== 'zip') Snd.reel(0);
}
parkour.use({ go, face, slowmo, hint, Snd, cape }); // puddles ripple and blur, so buildings well down the street are mirrored from their simpler versions
const lampOff = []; pipe.lampSwap.on = () => { for (const p of world.partsList) { if (p.near && p.far) { if (p.near.visible) { p.near.visible = false; lampOff.push([p.near, true]); } if (!p.far.visible && p.show && p.d < 90) { p.far.visible = true; lampOff.push([p.far, false]); } } else if (p.fine && p.fine.visible) { p.fine.visible = false; lampOff.push([p.fine, true]); } } }; pipe.lampSwap.off = () => { for (const [m, v] of lampOff) m.visible = v; lampOff.length = 0; };
const swapped = []; pipe.beforeMirror = () => { actors.mirror(P, true); for (const p of world.partsList) if (p.near && p.far && p.near.visible && p.d > 55 * DETAIL.k) { p.near.visible = false; p.far.visible = true; swapped.push(p); } }; pipe.afterMirror = () => { actors.mirror(P, false); for (const p of swapped) { p.near.visible = true; p.far.visible = false; } swapped.length = 0; }; pipe.hideInMirror.push(world.sea, ...world.partsList.filter(p => p.land).map(p => p.land), shade.mesh, ...roofs.meshes, world.ground, world.rain, world.dust, actors.shade, cones, laser, puffs, STREAK.mesh, weather.splash, weather.scrap, grapple.cable, ...cars.hide, ...props.meshes.filter(m => m.instanceMatrix.count > 20 * DETAIL.room), ...hounds.meshes, ...world.fine); addEventListener('resize', () => { Q.due = true; }); applyQuality(); reset(); perchHome(); await breath(); pipe.bake(world.partsList, transit.meshes.slice(-2), [props, roofs, hounds]); await breath(); await pipe.prepare(cam); pipe.warm(cam); pipe.crowds.push(...props.meshes, ...roofs.meshes.filter(m => m.isInstancedMesh)); show('title');
renderer.debug.checkShaderErrors = /^(localhost|127\.)/.test(location.hostname);      // asking the driver about every shader stalls the start; only wanted while testing
{ let calm_ = 0; const iv = setInterval(() => { if (document.hidden) return; if (++calm_ > 11) { clearInterval(iv); START.set(START.boot, null); } }, 1000); }      // twelve seconds alive: this start counts as finished
window.__up = performance.now(); window.__game = { bats, renderer, hurtHero, hurtFoe, STREAK, roofs, parkour, transit, music, grapple, props, cars, voices, opt, weather, horizon, hounds, P, V, cape, cam, actors, pipe, scene, U, keys, tap, press, release, world, get foes() { return foes; }, get groups() { return groups; }, get save() { return save; }, get mode() { return mode; }, advance, play, setStep, reset, renderer, Q, go, get hook() { return hook; }, get act() { return act; } };
touch = makeTouch({ press, release, tap, keys, look, state: () => P.state, ground: () => P.ground, act: () => act && P.state === 'move' || P.state === 'light', finish: () => P.combo >= P.finAt, pause, map: () => chart.toggle(), playing: () => mode === 'play' });
{ const up = matchMedia('(orientation:portrait)'), f = () => { if (up.matches && TOUCH.on) pause(); }; up.addEventListener ? up.addEventListener('change', f) : up.addListener(f); }
$('noteT').textContent = loaded.note; $('map').addEventListener('click', () => { if (TOUCH.on) chart.close(); });
if (cape.state === 'loading') { BOOT.progress('Waiting for the raven', .98); await Promise.race([cape.ready, new Promise(r => setTimeout(r, 20000))]); }      // he is there before the curtain opens
Q.live = true; BOOT.done(); requestAnimationFrame(frame); if (cape.state !== 'ready') cape.ready.then(() => { if (cape.state === 'failed') toast('The raven could not be loaded. Reload the page to try again'); });
})().catch(e => { console.error(e); BOOT.fail('The game could not start', 'Reload the page to try again. If that does not help, try Lite mode or another browser. ' + (e && e.message || ''), true); });
