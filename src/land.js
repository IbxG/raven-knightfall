// Land: the shape of the island. One noisy coastline decides everything else: where the water starts, how the
// beach slopes, which street blocks fit, and how tall each block may be.
'use strict';
// ---------- which build of the town ----------
// Old laptops get a light build: the same streets, walls, ledges, people and rules, but no hair-thin trim, smaller pictures and
// shorter shaders. It is chosen here, before anything is built, in this order:
//   1 the Lite mode switch in the menu, once somebody has used it (START.lite: on or off)
//   2 High or Ultra graphics chosen by hand: the full build
//   3 starts that never finished (the page died): one is enough on a small machine, a strong one gets a second try
//   4 otherwise the machine itself: only a small one is given the light build
const START = { opt: 'lamplighter-options-1', boot: 'lamplighter-boot', light: 'lamplighter-light', lite: 'lamplighter-lite', kept: 'lamplighter-power', phone: matchMedia('(hover:none) and (pointer:coarse)').matches && navigator.maxTouchPoints > 0, get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} }, gpu: '', power: 1, speed: 0, crashed: false };
// How strong is this machine? 0 small, 1 middling, 2 strong. The name of the graphics chip settles the clear cases. Many names say
// nothing (browsers hide or round them), so then the chip gets a sum to do for about a tenth of a second. The answer is kept.
function judge(name, cores, memory, measure) {
  if (/swiftshader|llvmpipe|basic render|software/i.test(name)) return 0;
  if (/hd graphics(?! ?\d{3}\b)|\bgma\b|intel.*\b9[46]5|radeon hd [2-6]\d{3}|geforce (gt[sx]? )?([89]\d{3}|[1-4]\d\d)(m|\b)(?!.*480)/i.test(name) && !/uhd/i.test(name)) return 0;      // built before about 2015
  if (/geforce|quadro|rtx|gtx|radeon (rx|pro)|apple m\d|\barc\b.*\b[ab]\d{3}/i.test(name)) return memory <= 2 ? 0 : 2;
  if (cores <= 2 || memory <= 2) return 0; const g = measure(); START.speed = Math.round(g);      // thousand million sums a second
  return !g ? 1 : START.phone ? g < 200 ? 0 : 1 : g < (cores <= 4 || memory <= 4 ? 330 : 200) ? 0 : g > 2200 && memory > 4 ? 2 : 1;      // chips that share the memory of the computer start at Medium
}
function chipSpeed(g) {
  try {
    const W = 1024, H = 512, N = 200, p = g.createProgram(), sh = (t, src) => { const o = g.createShader(t); g.shaderSource(o, src); g.compileShader(o); g.attachShader(p, o); };
    sh(g.VERTEX_SHADER, '#version 300 es\nvoid main(){ vec2 q=vec2((gl_VertexID&1)*4-1,(gl_VertexID>>1)*4-1); gl_Position=vec4(q,0.,1.); }');
    sh(g.FRAGMENT_SHADER, `#version 300 es\nprecision highp float; out vec4 o; void main(){ vec4 a=gl_FragCoord.xyxy*.001, b=a.wzyx+.3; for(int i=0;i<${N / 2};i++){ a=a*b+vec4(.31); b=b*.5+a.yzwx*.25; a=fract(a); } o=a+b; }`);
    g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) return 0; const t = g.createTexture(), f = g.createFramebuffer(), px = new Uint8Array(4); g.bindTexture(g.TEXTURE_2D, t); g.texStorage2D(g.TEXTURE_2D, 1, g.RGBA8, W, H); g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0); g.viewport(0, 0, W, H); g.useProgram(p);
    const once = n => { for (let i = 0; i < n; i++) g.drawArrays(g.TRIANGLES, 0, 3); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); };
    once(1); const t0 = performance.now(); let n = 0, ms = 0; do { once(4); n += 4; ms = performance.now() - t0; } while (ms < 110 && n < 4000);      // long enough for a sleeping chip to wake, and for browsers that only count tenths of a second
    return ms > 0 ? n * W * H * N * 9 / (ms * 1e6) : 0;
  } catch { return 0; }
}
const LITE = (() => {
  const failed = +START.get(START.boot) || 0; START.set(START.boot, failed + 1); addEventListener('pagehide', () => START.set(START.boot, null)); let level = 'auto'; try { level = JSON.parse(START.get(START.opt) || '{}').quality || 'auto'; } catch {}
  const cores = navigator.hardwareConcurrency || 4, memory = navigator.deviceMemory || 8; let g = null;
  try { g = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' }); const e = g.getExtension('WEBGL_debug_renderer_info'); START.gpu = String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER)); } catch {}
  const id = ['2', START.gpu, cores, memory].join('|'), kept = START.get(START.kept) || ''; if (kept.startsWith(id + '=')) START.power = +kept.slice(id.length + 1) || 0; else { START.power = judge(START.gpu, cores, memory, () => g ? chipSpeed(g) : 0); START.set(START.kept, id + '=' + START.power); }
  try { const x = g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch {}
  if (START.get(START.light) === '1' && START.power > 0) START.set(START.light, null);      // a mark left by version 1.0.1 or older, which could not tell a closed tab from a crash
  if (failed >= (START.power > 1 ? 2 : 1)) { START.crashed = true; START.set(START.light, '2'); if (START.get(START.lite) === 'off') START.set(START.lite, null); }
  if (START.get(START.light)) return true; const own = START.get(START.lite); if (own) return own === 'on'; if (level === 'high' || level === 'ultra') return false; return START.phone || START.power < 1;
})();
// Fetch a game file, and do not give up at the first hiccup: phones drop downloads when they are busy or change network. The second
// try and those after it go past the browser's own store, in case a half-finished copy is kept there
const grab = async (path, kind = 'json', tries = 5) => {
  for (let n = 1; ; n++) {
    const stop = typeof AbortController === 'function' ? new AbortController() : null, late = setTimeout(() => stop && stop.abort(), 30000);
    try { const r = await fetch(asset(path), { cache: n > 1 ? 'reload' : 'default', signal: stop ? stop.signal : undefined }); if (!r.ok) throw new Error('answer ' + r.status); return await r[kind](); }
    catch (e) { console.warn('Could not fetch ' + path + ', try ' + n + ': ' + (e && e.message)); if (n >= tries) throw new Error(path + ': ' + (e && e.message)); }
    finally { clearTimeout(late); }
    await new Promise(r => setTimeout(r, 400 * n * n));
  }
};
const HERO_FILE = grab('raven.json'); HERO_FILE.catch(() => {});      // the hero is asked for before anything else
// Long work hands the browser back every 40 ms, so the page never looks dead while the town is built
const breath = (() => { let t = performance.now(); return () => performance.now() - t < 40 ? undefined : new Promise(r => setTimeout(() => { t = performance.now(); r(); }, 0)); })(), progress = (text, k) => BOOT.progress(text, k);      // the loading bar, see index.html
const DETAIL = { k: 1, room: LITE ? 1.2 : 2.6 };      // k widens every ring of detail (buildings, street things, roofs, cars, shadows); room is how much larger the lists may grow


// length of a 2D or 3D vector; Math.hypot does the same with range checks that cost several times as much
const hyp = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z);

const PITCH = 46, LOT = 32, HALF = 13;           // street grid: blocks 46 m apart, 27 x 27 at most; the coast decides which exist
const LIMIT = 690, SEA = -3.2;                   // how far out you can fly, and the water level
const PAL = { lamp: 0x9cc8ff, hot: 0xff4a28 };

const LAND = (() => {
  const h2 = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); }, sm = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
  const noise = (x, z) => { const i = Math.floor(x), j = Math.floor(z), u = sm(0, 1, x - i), v = sm(0, 1, z - j); return (h2(i, j) * (1 - u) + h2(i + 1, j) * u) * (1 - v) + (h2(i, j + 1) * (1 - u) + h2(i + 1, j + 1) * u) * v; }, bump = (x, z, r) => Math.exp(-(x * x + z * z) / (r * r));
  // metres inland from the waterline (negative at sea): long waves make capes and bays, short ones ragged edges
  function coast(x, z) {
    const r = hyp(x, z), a = Math.atan2(z, x), R = 512 + 44 * Math.sin(2 * a + .9) + 36 * Math.sin(3 * a + 2.2) + 24 * Math.sin(5 * a + .7) + 13 * Math.sin(8 * a + 2) + 7 * Math.sin(13 * a + .5);
    return (R - r) * .94 + 30 * (noise(x / 88 + 7, z / 88) - .5) + 11 * (noise(x / 29, z / 29 + 3) - .5) - 190 * bump(x + 270, z - 420, 120) - 120 * bump(x - 455, z - 210, 80);
  }
  const strand = (x, z) => 15 + 9 * (noise(x / 64 + 5, z / 64 + 2) - .5);      // how wide the beach is here

  // whole blocks that fit behind the seafront wall, joined to the middle of town
  const fits = (i, j) => { for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const x = i * PITCH + a * 25, z = j * PITCH + b * 25; if (coast(x, z) < strand(x, z) + 1) return false; } return true; }, city = new Set(), todo = [[0, 0]], k2 = (i, j) => i * 100 + j;
  while (todo.length) { const [i, j] = todo.pop(), k = k2(i, j); if (city.has(k) || Math.abs(i) > HALF || Math.abs(j) > HALF || !fits(i, j)) continue; city.add(k); todo.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]); }
  const isCity = (i, j) => city.has(k2(i, j));

  // What stands on each block. T towers, M mid-rise, L and R low shops and flats,
  // S square, C church, G cemetery, B bus station, U metro, H harbour, * mission block, + cathedral
  const CORE = [1.7, -2.7], fixed = { '-8,-3': 'C', '5,-7': 'C', '-1,8': 'C', '-6,-6': 'C', '-7,0': 'G', '8,1': 'G', '2,7': 'G', '-3,-6': 'G', '9,-1': 'C',  '-3,3': '*', '-1,2': '*', '1,0': '*', '3,-1': '*', '0,-3': '*', '-1,0': '+', '0,-2': 'B', '-2,1': 'U', '2,1': 'U', '-6,2': 'U', '6,-2': 'U', '2,5': 'U', '-3,-1': 'C', '4,1': 'C', '0,4': 'S', '-5,4': 'G', '6,3': 'C', '-5,0': 'S', '4,4': 'S', '7,0': 'S', '-1,7': 'S' };
  const rise = (i, j) => hyp(i - CORE[0], (j - CORE[1]) * 1.1) + (noise(i * .7 + 40, j * .7) - .5) * 1.5;      // distance from downtown, in blocks, with a ragged edge
  let docks = [...city].map(k => [Math.round(k / 100), k - Math.round(k / 100) * 100]).filter(([i, j]) => i < -4 && j > 1 && !fixed[i + ',' + j] && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => !isCity(i + a, j + b))).slice(0, 4).map(v => v.join());
  const cellAt = (i, j) => { if (!isCity(i, j)) return 'W'; const k = i + ',' + j; if (fixed[k]) return fixed[k]; if (docks.includes(k)) return 'H'; const d = rise(i, j), odd = h2(i * 3.1 + 5, j * 7.7); return d < 2.7 ? 'T' : d < 5.6 ? (odd < .1 ? 'L' : 'M') : d < 8 ? (odd < .14 ? 'M' : 'L') : odd < .1 ? 'L' : 'R'; };
  // the skyline is one long slope: about 100 m in the middle of downtown, 45 m three blocks out, then narrow houses of four to eight floors, each block its own height, right down to the sea
  const sky = (i, j) => { const d = rise(i, j); return 12 + 88 * Math.exp(-Math.pow(d / 3.5, 1.3)) + 13 * Math.pow(h2(i * 2.7 + 4, j * 5.1 + 2), 1.6) * sm(3.5, 6, d); };

  // ground on a 4 m net: used by the feet, the drawn terrain and the shaders alike
  const R = 700, GS = 4, N = R * 2 / GS + 1, H = new Float32Array(N * N), S = new Float32Array(N * N), C = new Float32Array(N * N).fill(-99);
  for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) { const x = a * GS - R, z = b * GS - R, n = b * N + a, s = S[n] = coast(x, z), w = strand(x, z); C[n] = s - w; const u = Math.min(1, s / w); H[n] = s < 0 ? SEA + s * .1 : SEA + 1.95 * Math.pow(u, .85) + (noise(x / 9, z / 9) - .5) * .35 * u * (2 - u); }
  function pick(G, x, z) { let u = (x + R) / GS, v = (z + R) / GS; if (!(u > 0 && v > 0 && u < N - 1.001 && v < N - 1.001)) return -99; const a = u | 0, b = v | 0, n = b * N + a; u -= a; v -= b; return (G[n] * (1 - u) + G[n + 1] * u) * (1 - v) + (G[n + N] * (1 - u) + G[n + N + 1] * u) * v; }
  const paved = (x, z) => pick(C, x, z), height = (x, z) => paved(x, z) > 0 ? 0 : pick(H, x, z), inland = (x, z) => pick(S, x, z);
  // unbroken stretch of street along a line, starting from the middle of town: ax 'x' runs east-west at z = at
  function span(ax, at) { const m = (at - 23) / PITCH, ok = k => ax === 'x' ? isCity(k, m) && isCity(k, m + 1) : isCity(m, k) && isCity(m + 1, k); let o = 0; while (o < 5 && !ok(o)) o = o > 0 ? -o : 1 - o; let lo = o, hi = o; while (ok(lo - 1)) lo--; while (ok(hi + 1)) hi++; return ok(o) ? [lo * PITCH - 21, hi * PITCH + 21] : [0, 0]; }
  // the seafront: the line where paving meets sand, as one long chain of points about 3 m apart
  function front() {
    const P = new Map(), link = new Map(), add = (a, b) => { for (const [p, q] of [[a, b], [b, a]]) { if (!link.has(p)) link.set(p, []); link.get(p).push(q); } }, cross = (a, b, c, d) => { const p = b * N + a, q = d * N + c, k = Math.min(p, q) + ':' + Math.max(p, q), t = C[p] / (C[p] - C[q]); P.set(k, [(a + (c - a) * t) * GS - R, (b + (d - b) * t) * GS - R]); return k; };
    for (let b = 0; b < N - 1; b++) for (let a = 0; a < N - 1; a++) { const q = [[a, b], [a + 1, b], [a + 1, b + 1], [a, b + 1]], v = q.map(([x, y]) => C[y * N + x] > 0), E = []; for (let k = 0; k < 4; k++) if (v[k] !== v[(k + 1) % 4]) E.push(cross(...q[k], ...q[(k + 1) % 4])); if (E.length === 2) add(E[0], E[1]); }
    let best = []; const done = new Set(); for (const s of link.keys()) { if (done.has(s)) continue; const L = [s]; done.add(s); let c = s; for (;;) { const n = link.get(c).find(q => !done.has(q)); if (!n) break; done.add(n); L.push(n); c = n; } if (L.length > best.length) best = L; }
    const raw = best.map(k => P.get(k)), out = []; for (const p of raw) { const e = out[out.length - 1]; if (!e || hyp(e[0] - p[0], e[1] - p[1]) > 1.6) out.push(p); } return out;
  }
  function texture() { const d = new Uint16Array(N * N * 4), f = THREE.DataUtils.toHalfFloat; for (let n = 0; n < N * N; n++) { d[n * 4] = f(.5 + C[n] / 16); d[n * 4 + 1] = f(S[n]); d[n * 4 + 2] = f(H[n]); d[n * 4 + 3] = f(1); } const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }
  return { R, GS, N, H, S, C, coast, front, noise, isCity, cellAt, rise, sky, height, inland, paved, span, texture, blocks: city.size };
})();
// The roadway lies one kerb below the pavement. Feet, wheels and shadows are still worked out on one flat floor; the drop is
// made in the bend below, which everything drawn passes through, so whatever stands on a road comes down with it.
const KERB = { drop: .17, inner: 14.4, at: (i, j) => 18.5 + .22 * Math.sin(i * 2.1 + j * 3.7) };      // at: from the middle of a block to its kerb; no two blocks quite the same
const cellAt = LAND.cellAt, isLand = LAND.isCity, onLand = (x, z) => LAND.height(x, z) > SEA + .05;

// ---------- hiding the grid ----------
// Everything that thinks (feet, fists, cars, sight lines, the map of blocks) works on a plain flat grid. Everything that
// is drawn passes through one smooth bend: streets curve, square blocks become crooked parcels and the ground rises
// and dips. Because eye, light and picture all use the same bend, what you see is still exactly what you touch.
const WARP_FN = `
  float wIn(vec2 p){ return 1.-smoothstep(560.,690.,length(p)); }
  vec2 wD(vec2 p){ return wIn(p)*vec2(18.*sin(.0105*p.y+.6)+6.*sin(.015*p.y+.007*p.x+2.1), 18.*sin(.0098*p.x+2.4)+6.*sin(.0145*p.x-.008*p.y+.5)); }
  float wE(vec2 p){ return (1.-smoothstep(220.,430.,length(p)))*(5.2+3.6*sin(.0095*p.x+1.)*cos(.0088*p.y-.6)+2.*sin(.019*p.x-.014*p.y+2.)); }
  float wM(vec2 p){ vec2 b=floor((p+23.)/46.), c=abs(p-b*46.); float m=length(max(c-14.4,0.)); return (m>.001?m+14.4:max(c.x,c.y))-18.5-.22*sin(b.x*2.1+b.y*3.7); }      // metres beyond the kerb, negative on the pavement
  float wS(vec2 p){ return smoothstep(.0,.05,wM(p)); }`;
// in a vertex shader: shadow cameras see the plain world, the street mirror sees it without hills
const WARP = WARP_FN + `
  bool wOff(){ return projectionMatrix[2][3]>-.5||projectionMatrix[1][1]<.48||projectionMatrix[2][2]<-1.005; } float wUp(){ return projectionMatrix[3][2]<-.5?0.:1.; }
  vec3 wFlat(vec3 p){ p.xz+=wD(p.xz); return p; }
  vec3 warp0(vec3 p){ if(wOff()) return p; float e=wE(p.xz)*wUp(); p.xz+=wD(p.xz); p.y+=e; return p; }
  vec3 warp(vec3 p){ if(wOff()) return p; float s=p.y>-.3&&p.y<2.3?.17*wS(p.xz)*(1.-smoothstep(.25,2.3,p.y))*wUp():0.; p=warp0(p); p.y-=s; return p; }
  vec3 warpI(vec3 p, vec3 a, vec3 z){ if(wOff()) return p; vec3 d=p-a; vec2 q=a.xz, u=z.xz; float l=length(u); u=l<.2?vec2(0.,1.):u/l; vec2 v=normalize(u+(wD(q+u*1.5)-wD(q-u*1.5))/3.); float c=dot(u,v), s=u.x*v.y-u.y*v.x, e0=wE(q), gx=wE(q+vec2(2.,0.))-e0, gz=wE(q+vec2(0.,2.))-e0; vec3 o=warp(a); return o+vec3(c*d.x-s*d.z, d.y+(gx*d.x+gz*d.z)*.5*wUp(), s*d.x+c*d.z); }      // solid things are turned as one piece to follow the street they point along, never skewed
`;
const BEND = (() => {
  const ss = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); }, S = Math.sin;
  const dx = (x, z) => (1 - ss(560, 690, hyp(x, z))) * (18 * S(.0105 * z + .6) + 6 * S(.015 * z + .007 * x + 2.1)), dz = (x, z) => (1 - ss(560, 690, hyp(x, z))) * (18 * S(.0098 * x + 2.4) + 6 * S(.0145 * x - .008 * z + .5)), up = (x, z) => (1 - ss(220, 430, hyp(x, z))) * (5.2 + 3.6 * S(.0095 * x + 1) * Math.cos(.0088 * z - .6) + 2 * S(.019 * x - .014 * z + 2));
  const xz = (x, z) => [x + dx(x, z), z + dz(x, z)]; function back(X, Z) { let x = X, z = Z; for (let i = 0; i < 9; i++) { const a = X - dx(x, z), b = Z - dz(x, z); x = (x + a) / 2; z = (z + b) / 2; } return [x, z]; }
  function put(v) { const e = up(v.x, v.z), a = dx(v.x, v.z), b = dz(v.x, v.z); v.x += a; v.z += b; v.y += e; return v; }
  // turn a plain camera into the one that looks at the bent world
  const f = [0, 0, 0], g = [0, 0, 0]; function aim(d, x, z, hills) { const h = 1.5, [a0, b0] = xz(x + h, z), [a1, b1] = xz(x - h, z), [a2, b2] = xz(x, z + h), [a3, b3] = xz(x, z - h), k = 1 / (2 * h), s = hills ? 1 : 0; const X = (a0 - a1) * k * d.x + (a2 - a3) * k * d.z, Z = (b0 - b1) * k * d.x + (b2 - b3) * k * d.z, Y = d.y + s * ((up(x + h, z) - up(x - h, z)) * k * d.x + (up(x, z + h) - up(x, z - h)) * k * d.z); return d.set(X, Y, Z).normalize(); }
  return { xz, back, put, up, aim };
})();

// ---------- gang turf: crossings the crews have closed off, with fires that can be seen from the roofs ----------
const GANGS = [[-2, 1, 3], [0, 2, 4], [2, 1, 4], [2, -2, 4], [-2, -1, 3], [-1, -2, 5], [-5, 2, 4], [5, 2, 4], [5, -4, 4], [0, 6, 4], [-3, 4, 3], [3, 5, 4]];
const TURF = (() => {
  const closed = new Set(), lines = [], fires = [], cones = [], open = (k, a, b) => (k === 'x' ? isLand(a, b) && isLand(a, b + 1) : isLand(a, b) && isLand(a + 1, b)) && !(k === 'x' && b === -1);
  for (const [i, j] of GANGS) { const X = i * PITCH + 23, Z = j * PITCH + 23; for (const [k, a, b, dx, dz] of [['x', i + 1, j, 1, 0], ['x', i, j, -1, 0], ['z', i, j + 1, 0, 1], ['z', i, j, 0, -1]]) { if (!open(k, a, b)) continue; closed.add(k + a + ',' + b); lines.push([X + dx * 15.5, Z + dz * 15.5, dx, dz]); cones.push([X + dx * 38, Z + dz * 38, dx, dz]); } fires.push([X - 2.6, Z + 1.9], [X + 3.1, Z - 2.2]); }
  for (const [i, j] of [[1, 0], [3, -1]]) for (const [k, a, b] of [['x', i, j], ['x', i, j - 1], ['z', i, j], ['z', i - 1, j]]) { if (!open(k, a, b)) continue; const key = k + a + ',' + b; if (closed.has(key)) continue; closed.add(key); const cx = k === 'x' ? a * PITCH : a * PITCH + 23, cz = k === 'x' ? b * PITCH + 23 : b * PITCH, dx = k === 'x' ? 1 : 0, dz = 1 - dx; for (const s of [1, -1]) lines.push([cx + dx * 13 * s, cz + dz * 13 * s, dx * s, dz * s]); }
  for (const [x, z, dx, dz] of lines) fires.push([x + dx * 1.5 - dz * 4.1, z + dz * 1.5 + dx * 4.1], [x + dx * 1.5 + dz * 4.1, z + dz * 1.5 - dx * 4.1]); return { closed, lines, fires, cones };
})();
