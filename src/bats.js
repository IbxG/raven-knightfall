// Bats: a handful break from under a stone hound or a roof edge when he comes down on it, flutter off over the city and are gone.
// All of them are one draw call; the wings beat in the vertex shader. A spot that has just been emptied stays empty for a while.
'use strict';

function makeBats(scene, world) {
  const MAX = 14, P = [], K = [], ix = [], at = (x, y, z, k) => { P.push(x, y, z); K.push(k); return K.length - 1; };
  { // body: a small spindle with two ears
    const rings = [[-.10, .008], [-.05, .030], [.01, .040], [.06, .032], [.085, .034], [.115, .024], [.14, .006]], N = 6; rings.forEach(([z, r], j) => { for (let i = 0; i < N; i++) { const a = i / N * 6.283; at(Math.cos(a) * r, Math.sin(a) * r, z, 0); } if (j) for (let i = 0; i < N; i++) { const a = (j - 1) * N + i, b = (j - 1) * N + (i + 1) % N; ix.push(a, b, b + N, a, b + N, a + N); } });
    for (const s of [-1, 1]) ix.push(at(s * .006, .024, .095, 0), at(s * .032, .020, .09, 0), at(s * .028, .072, .088, 0)); }
  // wing: skin stretched from the wrist to the finger tips, hollowed out between one tip and the next
  for (const s of [-1, 1]) { const W = [.135, .105], tips = [[.43, -.035], [.325, -.150], [.185, -.165], [.0, -.085]], edge = [[.31, .062], [.385, .020], tips[0]]; for (let t = 0; t < 3; t++) { const [a, b] = [tips[t], tips[t + 1]], c = [(a[0] + b[0]) / 2 * .62 + W[0] * .38, (a[1] + b[1]) / 2 * .62 + W[1] * .38]; for (let q = 1; q <= 5; q++) { const u = q / 5, v = 1 - u; edge.push([0, 1].map(e => a[e] * v * v + 2 * c[e] * u * v + b[e] * u * u)); } } edge.push([0, .05]); const w = at(s * W[0], 0, W[1], 1); let last = -1; for (const [x, z] of edge) { const k = at(s * x, 0, z, 1); if (last >= 0) ix.push(w, last, k); last = k; } }
  const g = new THREE.InstancedBufferGeometry(), A = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage), B = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('k', new THREE.Float32BufferAttribute(K, 1)); g.setIndex(ix); g.setAttribute('at', A); g.setAttribute('turn', B); g.instanceCount = 0;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: U,
    vertexShader: WARP + `attribute float k; attribute vec4 at, turn; varying vec3 vW; varying float vK; void main(){ vec3 p=position; float beat=sin(turn.w);
      if(k>.5){ float s=abs(p.x), sd=sign(p.x), a=.18+.85*beat, b=a-.25+.75*sin(turn.w-1.15), i=min(s,.14), o=max(s-.14,0.); p.x=sd*(cos(a)*i+cos(b)*o); p.y=.012+sin(a)*i+sin(b)*o; p.z-=.05*max(-beat,0.)*s*4.; } else p.y-=.022*beat;
      float c=cos(turn.z), q=sin(turn.z); p.xy=vec2(c*p.x-q*p.y,q*p.x+c*p.y); c=cos(turn.y); q=sin(turn.y); p.yz=vec2(c*p.y+q*p.z,c*p.z-q*p.y); c=cos(turn.x); q=sin(turn.x); p.xz=vec2(c*p.x+q*p.z,c*p.z-q*p.x);
      vW=at.xyz+p*at.w; vK=k; gl_Position=projectionMatrix*viewMatrix*vec4(warp(vW),1.); }`,
    fragmentShader: GLSL + `varying vec3 vW; varying float vK; void main(){ vec3 n=normalize(cross(dFdx(vW),dFdy(vW))), V=normalize(vW-uCam); if(dot(n,V)>0.) n=-n; float thin=vK*max(dot(V,MOON),0.);      // moonlight comes faintly through the skin of the wings
      vec3 c=mix(vec3(.050,.046,.048),vec3(.040,.032,.031),vK)*(vec3(.10,.13,.16)+vec3(.55,.66,.78)*max(dot(n,MOON),0.)+lampLight(vW,n)+uFl)+vec3(.030,.022,.018)*thin*thin; gl_FragColor=vec4(fogged(c,vW),1.); }` })); mesh.frustumCulled = false; mesh.visible = false; scene.add(mesh);

  const live = [], empty = []; let clock = 0, rest = 0; const rnd = (a, b) => a + Math.random() * (b - a);
  // he has come down at x, y, z looking along yaw; returns how many took off
  function startle(x, y, z, yaw, stone) {
    if (rest > clock || empty.some(e => e[3] > clock && hyp(e[0] - x, e[1] - y, e[2] - z) < 9) || !stone && Math.random() < .4) return 0;
    const n = Math.min(MAX - live.length, stone ? 4 + (Math.random() * 3 | 0) : 2 + (Math.random() * 3 | 0)); if (n < 2) return 0; rest = clock + (stone ? 4 : 9); empty.push([x, y, z, clock + 45]); if (empty.length > 24) empty.shift();
    for (let i = 0; i < n; i++) {      // most of them cross in front of him, where they can be seen
      const a = yaw + rnd(-1.35, 1.35), r = stone ? rnd(.5, 1.2) : rnd(1.8, 4.2), X = x + Math.sin(a) * r, Z = z + Math.cos(a) * r; let Y = y + (stone ? rnd(-1, -.3) : .25); if (!stone) { const f = world.floorAt(X, Z, y + 1.2); Y = Math.abs(f - y) < 1.5 ? f + .2 : y - .5; }
      const way = a + rnd(-.5, .5), s = rnd(3.5, 5.5); live.push({ x: X, y: Y, z: Z, vx: Math.sin(way) * s, vy: rnd(2.5, 4.5), vz: Math.cos(way) * s, way, t: -rnd(0, .4), end: rnd(6, 9), size: rnd(.95, 1.35), ph: rnd(0, 6), sd: rnd(0, 90), top: rnd(8, 11), roll: 0, yaw: way });
    } return n;
  }
  function step(dt, cam) {
    clock += dt; if (!live.length) { mesh.visible = false; return; } let n = 0;
    for (let i = live.length - 1; i >= 0; i--) {
      const b = live[i]; b.t += dt; if (b.t < 0) continue; const far = hyp(b.x - cam.x, b.y - cam.y, b.z - cam.z); if (b.t > b.end || far > 150) { live.splice(i, 1); continue; }
      // never a straight line: two waves of different length pull the way about, and every beat lifts a little
      const u = b.t, w = b.way + Math.sin(u * 3.1 + b.sd) * .55 + Math.sin(u * 7.3 + b.sd * 2) * .30, s = Math.min(b.top, 4.5 + u * 2.2), up = (u < 1.1 ? 3.4 : 1.1) + Math.sin(u * 4.3 + b.sd) * 1.7, k = 1 - Math.exp(-dt * 5); b.vx += (Math.sin(w) * s - b.vx) * k; b.vz += (Math.cos(w) * s - b.vz) * k; b.vy += (up - b.vy) * k;
      if (u > .35) {      // a wall ahead: turn to the freer side, or climb over it
        const v = hyp(b.vx, b.vy, b.vz) || 1, look = 5, hit = world.ray(b.x, b.y, b.z, b.vx / v, b.vy / v, b.vz / v, look); if (hit < look) { const h = Math.atan2(b.vx, b.vz), d = q => world.ray(b.x, b.y, b.z, Math.sin(h + q), .12, Math.cos(h + q), 9), L = d(1), R = d(-1); b.way += (L > R ? 1 : -1) * dt * 9; b.vy += dt * 22; if (hit < v * dt + .35) { const f = L > R ? h + 1.9 : h - 1.9; b.way = f; b.vx = Math.sin(f) * 4; b.vz = Math.cos(f) * 4; b.vy = Math.max(b.vy, 1.5); if (world.ray(b.x, b.y, b.z, Math.sin(f), 0, Math.cos(f), 1) < .5) { live.splice(i, 1); continue; } } }
      }
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; const yaw = Math.atan2(b.vx, b.vz), turn = Math.atan2(Math.sin(yaw - b.yaw), Math.cos(yaw - b.yaw)); b.yaw = yaw; b.roll += (Math.max(-1, Math.min(1, -turn / Math.max(dt, .004) * .22)) - b.roll) * Math.min(1, dt * 9); b.ph += dt * (u < 1 ? 74 : 58 + 14 * Math.sin(u * 5 + b.sd));
      const size = b.size * Math.min(1, u / .1) * Math.min(1, (b.end - u) / .7); A.setXYZW(n, b.x, b.y, b.z, size); B.setXYZW(n++, yaw, Math.max(-.6, Math.min(.6, b.vy / 9)), b.roll, b.ph);
    }
    g.instanceCount = n; mesh.visible = n > 0; if (n) A.needsUpdate = B.needsUpdate = true;
  }
  return { mesh, step, startle, live, clear() { live.length = empty.length = 0; rest = 0; mesh.visible = false; } };
}
