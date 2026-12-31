// Weather Manager
//
//   presets / storm director --> state (rain, wind, fog, storm, wet), always eased, never snapped
//        |
//        |-- shader uniforms (U.*) --> sky, walls, streets, fog, armour     lighting and wet surfaces
//        |-- particles             --> rain, dust, splashes, mist, steam, embers, scraps
//        |-- lens                  --> droplets in the final image pass
//        |-- wind + wetness        --> cape.step()                          cloth force and weight
//        '-- sound                 --> rain bed, gusts, delayed thunder
//
// Nothing else in the game decides weather. Systems only read the values published here.
'use strict';

const WEATHER = {
  //          rain 0..1   wind m/s   fog density x   storm 0..1 (lightning rate)
  drizzle:  { rain: .26, wind: 5,   fog: 1.7, storm: .04 },
  downpour: { rain: .85, wind: 8.5,  fog: 2.0, storm: .30 },
  thunder:  { rain: 1.0, wind: 13,  fog: 1.5, storm: 1.0 },
  fogbank:  { rain: .24, wind: 1.6, fog: 4.6, storm: 0 }
};
const WEATHER_SET = {
  ease: 7,                         // seconds to blend about 63% of the way to a new preset
  wetUp: 14, wetDown: 60,          // surfaces soak in seconds and dry in minutes
  hold: [55, 95],                  // seconds each preset lasts when the weather is changing by itself
  splash: { count: 110, radius: 10, life: .24, height: .09 },   // about 450 splashes a second at full rain
  scraps: 34, mistEvery: .22, steamEvery: .07, emberEvery: .5,
  bolt: { near: 700, far: 2300, life: .2 }, flash: { peak: .42, fall: 5.5 }, soundSpeed: 343,
  colour: { mist: [.42, .45, .5], steam: [.62, .58, .54], ember: [1, .42, .12], bolt: 0xb9c8ff }
};

function makeWeather(scene, farScene, world, emit, play) {
  const S = WEATHER_SET, now = Object.assign({ wet: .7 }, WEATHER.drizzle), from = {}, wind = new THREE.Vector3(1, 0, .4), drift = U.uDrift.value;
  let goal = WEATHER.drizzle, name = 'drizzle', auto = true, hold = 80, dir = .5, gust = 0, boltT = 6, flash = 0, again = 0, mistT = 0, steamT = 0, emberT = 0, dustT = 0, lens = 0, boltLife = 0;
  const rnd = (a, b) => a + Math.random() * (b - a), calm = matchMedia('(prefers-reduced-motion:reduce)').matches;

  // --- crown splashes: one instanced quad each, animated in the shader ---
  const SN = S.splash.count, sg = new THREE.InstancedBufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); sg.setIndex([0, 1, 2, 0, 2, 3]);
  const at = new THREE.InstancedBufferAttribute(new Float32Array(SN * 4), 4).setUsage(THREE.DynamicDrawUsage); sg.setAttribute('at', at); sg.instanceCount = 0; const born = Float32Array.from({ length: SN }, () => -Math.random() * S.splash.life);
  const splash = new THREE.Mesh(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: U,
    vertexShader: WARP + `attribute vec4 at; varying vec2 v; varying float k; varying vec3 w; void main(){ v=position.xy; k=at.w; vec3 r=normalize(cross(vec3(0.,1.,0.),cameraPosition-at.xyz)); float s=.022+.05*sqrt(k); w=at.xyz+r*position.x*s+vec3(0.,position.y*${S.splash.height.toFixed(2)},0.); gl_Position=projectionMatrix*viewMatrix*vec4(warp(w),1.); }`,
    fragmentShader: GLSL + `varying vec2 v; varying float k; varying vec3 w; void main(){ float x=abs(v.x), h=sin(k*3.1416)*.9; float wall=smoothstep(.16,.0,abs(v.y-h*(.25+.75*x*x)))*(.5+.5*sin(v.x*17.)); float base=smoothstep(.12,.0,v.y)*smoothstep(1.,.7,x)*.6; float a=(wall*.7+base)*(1.-k)*smoothstep(1.,.75,x)*.6; gl_FragColor=vec4((vec3(.10,.115,.135)+lampLight(w,vec3(0.,1.,0.))*1.1+uFl)*a,1.); }` })); splash.frustumCulled = false; splash.renderOrder = 3; scene.add(splash);

  // --- loose scraps of paper and soot tumbling along the wind ---
  const scrap = new THREE.InstancedMesh(new THREE.PlaneGeometry(.13, .09, 2, 1), new THREE.MeshStandardMaterial({ color: 0x6b655c, roughness: .8, side: THREE.DoubleSide }), S.scraps), sc = Array.from({ length: S.scraps }, () => ({ x: 1e5, y: 0, z: 0, a: rnd(0, 6), b: rnd(0, 6) })); scrap.frustumCulled = false; scene.add(scrap); const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P1 = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);

  // --- lightning: a branching ribbon out in the distant city ---
  const BN = 60, bp = new Float32Array(BN * 18), bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(bp, 3).setUsage(THREE.DynamicDrawUsage)); const bolt = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: new THREE.Color(S.colour.bolt).multiplyScalar(9), side: THREE.DoubleSide, fog: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); bolt.frustumCulled = false; bolt.visible = false; farScene.add(bolt);
  function strike(cam, distance) {
    const a = rnd(0, 6.283), d = distance || rnd(S.bolt.near, S.bolt.far), bx = cam.x + Math.cos(a) * d, bz = cam.z + Math.sin(a) * d, sx = -Math.sin(a), sz = Math.cos(a); let n = 0; U.uBolt.value.set(Math.cos(a), .35, Math.sin(a)).normalize();
    const run = (o, y, y1, w, steps, fork) => { for (let i = 0; i < steps && n < BN; i++) { const y2 = y + (y1 - y) / (steps - i), o2 = o + rnd(-1, 1) * d * .021; const q = (u, h) => [bx + sx * u, h, bz + sz * u], A = q(o - w, y), B = q(o + w, y), C = q(o2 + w, y2), D = q(o2 - w, y2); [A, B, C, A, C, D].forEach((v, k) => bp.set(v, n * 18 + k * 3)); n++; if (fork && i > 2 && Math.random() < .28) run(o2, y2, y2 - rnd(50, 150), w * .45, 5, false); o = o2; y = y2; } }; run(0, 430, 10, d * .0011, 20, true);
    bg.setDrawRange(0, n * 6); bg.attributes.position.needsUpdate = true; if (!calm) { boltLife = S.bolt.life; flash = S.flash.peak * (1.25 - d / S.bolt.far * .6); again = Math.random() < .6 ? .13 : 0; }
    setTimeout(() => play('thunder', 1 - d / (S.bolt.far * 1.25)), d / S.soundSpeed * 1000);      // sound arrives late, as it should
  }

  const api = {
    now, wind, splash, scrap, get name() { return name; }, get lens() { return lens; }, get gust() { return gust; }, strike,
    set(k) { auto = k === 'auto'; if (WEATHER[k]) { goal = WEATHER[k]; name = k; } hold = rnd(...S.hold); },
    step(dt, t, cam, look, P, tier) {
      if (auto && (hold -= dt) < 0) { const q = Math.random(); name = name !== 'drizzle' ? 'drizzle' : q < .45 ? 'downpour' : q < .72 ? 'thunder' : 'fogbank'; goal = WEATHER[name]; hold = rnd(...S.hold) * (name === 'drizzle' ? 1.7 : 1); }      // a light rain always falls; now and then it turns into real rain or a storm, and back
      const e = 1 - Math.exp(-dt / S.ease); for (const k in goal) now[k] += (goal[k] - now[k]) * e; const wet = Math.min(1, now.rain * 1.25 + .12); now.wet += (wet - now.wet) * (1 - Math.exp(-dt / (wet > now.wet ? S.wetUp : S.wetDown)));

      // wind: slow swing of direction, plus gusts built from three unrelated rhythms
      dir = .5 + Math.sin(t * .031) * .9; gust = Math.max(0, .5 * Math.sin(t * .43) + .35 * Math.sin(t * 1.07 + 1) + .3 * Math.sin(t * 2.3 + 2)); const w = now.wind * (.55 + gust * 1.1); wind.set(Math.cos(dir) * w, 0, Math.sin(dir) * w); drift.addScaledVector(wind, dt); for (const k of ['x', 'z']) drift[k] %= 4e4;

      // lightning clock: one strike every 7 to 16 s in a full storm, rarer when calmer
      if (now.storm > .02 && (boltT -= dt * now.storm) < 0) { boltT = rnd(7, 16); strike(cam.position); }
      if (again > 0 && (again -= dt) <= 0) flash = Math.max(flash, S.flash.peak * .8); flash *= Math.exp(-dt * S.flash.fall); boltLife -= dt; bolt.visible = boltLife > 0;
      U.uFl.value = flash < .004 ? 0 : flash; U.uT.value = t % 3600; U.uRain.value = now.rain; U.uWet.value = now.wet; U.uFogK.value = now.fog; U.uSea.value = .72 + now.rain * .62 + gust * .12; U.uWind.value.copy(wind);

      // splashes land on whatever is really below: roof, ledge or street
      const live = Math.round(SN * Math.min(1, now.rain * 1.1) * (tier ? 1 : .45)); sg.instanceCount = live; for (let i = 0; i < live; i++) { born[i] += dt; if (born[i] > S.splash.life) { born[i] = rnd(0, .03); const a = rnd(0, 6.283), r = Math.sqrt(Math.random()) * S.splash.radius, x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r; at.setXYZ(i, x, world.floorAt(x, z, P.y + 1.4, 0) + .015, z); } at.setW(i, Math.max(0, born[i] / S.splash.life)); } at.needsUpdate = true;

      if (tier && (mistT -= dt) < 0) { mistT = S.mistEvery / (.4 + now.fog); const a = rnd(0, 6.283), r = rnd(9, 38), x = cam.position.x + Math.cos(a) * r - wind.x * 2, z = cam.position.z + Math.sin(a) * r - wind.z * 2, y = world.floorAt(x, z, cam.position.y + 2, 0) + rnd(.5, 3); emit(1, x, y, z, wind.x * .5, .1, wind.z * .5, rnd(7, 13), 5, S.colour.mist, .16 * now.fog, 0, 1); }
      if ((steamT -= dt) < 0) { steamT = S.steamEvery; for (const v of world.vents) { const d = hyp(v[0] - cam.position.x, v[1] - cam.position.y, v[2] - cam.position.z); if (d < 48 && Math.random() < .4) emit(1, v[0] + rnd(-.2, .2), v[1], v[2] + rnd(-.2, .2), wind.x * .22, rnd(1.3, 2.4), wind.z * .22, .9, 2.4, S.colour.steam, .34, -.2, 1.7); } }
      if ((dustT -= dt) < 0 && cam.position.y < 30) { dustT = .09 / (.3 + gust); if (gust > .35) { const a = rnd(0, 6.283), r = rnd(5, 26), x = cam.position.x + Math.cos(a) * r - wind.x, z = cam.position.z + Math.sin(a) * r - wind.z; emit(1, x, world.floorAt(x, z, cam.position.y + 1, 0) + rnd(.1, .7), z, wind.x * 1.1, .3, wind.z * 1.1, rnd(1.2, 2.6), 1.5, S.colour.mist, .2 * gust, 0, 1.2); } }      // gusts sweep spray along the ground
      if ((emberT -= dt) < 0) { emberT = S.emberEvery * rnd(.4, 1.6); emit(0, cam.position.x + rnd(-14, 14) - wind.x, cam.position.y + rnd(-4, 5), cam.position.z + rnd(-14, 14) - wind.z, wind.x * .8, rnd(.2, 1.4), wind.z * .8, .11, 2.6, S.colour.ember, 1, .3); }
      sc.forEach((s, i) => { s.x += wind.x * dt * (.6 + i % 3 * .2); s.z += wind.z * dt * (.6 + i % 4 * .15); s.y += Math.sin(t * 1.7 + i * 2) * dt * (.4 + gust); s.a += dt * (2 + now.wind * .5); s.b += dt * 3; if (hyp(s.x - cam.position.x, s.z - cam.position.z) > 26 || Math.abs(s.y - cam.position.y) > 14) { const a = Math.atan2(-wind.z, -wind.x) + rnd(-1.1, 1.1); s.x = cam.position.x + Math.cos(a) * 22; s.z = cam.position.z + Math.sin(a) * 22; s.y = cam.position.y + rnd(-5, 5); } M.compose(P1.set(s.x, s.y, s.z), Q.setFromEuler(E.set(s.a, s.b, s.a * .6)), ONE); scrap.setMatrixAt(i, M); }); scrap.instanceMatrix.needsUpdate = true;

      const open = world.ray(cam.position.x, cam.position.y, cam.position.z, 0, 1, 0, 30) > 28 ? 1 : 0, face = Math.min(1, Math.max(0, (look.y + .12) * 1.5)) * open * now.rain; lens += (face - lens) * (1 - Math.exp(-dt / (face > lens ? 1.2 : 3))); U.uLens.value = lens;
      return this;
    }
  };
  return api;
}
