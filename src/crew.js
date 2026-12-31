// The Snuffers: real-looking men, dressed from one palette, with masks, plates and weapons added on.
// Bodies and clothes: Microsoft Rocketbox avatars (MIT licence, see men/LICENSE.txt), re-posed onto this game's skeleton.
const CREW = { palette: 'street', mask: 'mixed', men: {} };
const PALETTES = {
  street:  { name: 'Street', coats: [[.026, .027, .029], [.034, .036, .027], [.06, .045, .032], [.04, .022, .02]], legs: [.027, .031, .039], accent: [.13, .028, .024] },
  ash:     { name: 'Ash', coats: [[.055, .058, .062], [.09, .093, .096], [.03, .032, .035], [.07, .07, .068]], legs: [.022, .023, .025], accent: [.16, .165, .17] },
  harbour: { name: 'Harbour', coats: [[.018, .036, .055], [.026, .05, .06], [.014, .02, .032], [.05, .06, .062]], legs: [.02, .024, .03], accent: [.2, .15, .03] },
  rust:    { name: 'Rust', coats: [[.1, .042, .018], [.065, .035, .022], [.12, .07, .03], [.035, .024, .02]], legs: [.034, .03, .026], accent: [.03, .08, .085] },
  signal:  { name: 'Signal', coats: [[.012, .013, .015], [.018, .019, .022], [.012, .013, .015], [.024, .025, .028]], legs: [.012, .013, .015], accent: [.02, .3, .32] }
};
const MASKS = { mixed: 'Mixed', bandana: 'Bandana', balaclava: 'Balaclava', ski: 'Ski mask', hood: 'Hood and scarf' };
const WARDROBE = { thug: ['hood', 'knit', 'track', 'parka'], cutter: ['track', 'blazer', 'hood', 'knit'], gunner: ['suit', 'parka', 'boss', 'blazer'], shield: ['riot'], brute: ['fire'], boss: ['boss'] };
const unpack = (s, T) => { const t = atob(s), b = new Uint8Array(t.length); for (let i = 0; i < b.length; i++) b[i] = t.charCodeAt(i); return new T(b.buffer); };

function loadMen(ready) {
  const L = new THREE.TextureLoader(), names = [...new Set(Object.values(WARDROBE).flat())]; let left = names.length;
  const tex = (f, color) => { const t = L.load(asset(LITE ? f.replace('men/', 'men/s/') : f)); t.flipY = false; t.anisotropy = 4; if (color) t.colorSpace = THREE.SRGBColorSpace; let has = LITE ? 0 : 1; TEX.on(l => { const w = l < 1 ? 0 : l > 2 || l > 1 && color ? 2 : 1; if (w === has) return; has = w; return swapImage(t, f.replace('men/', ['men/s/', 'men/', 'men/h/'][w])); }, has); return t; };
  for (const id of names) fetch(asset(`men/${id}.json`)).then(r => r.json()).then(d => {
    CREW.men[id] = { p: unpack(d.p, Int16Array), n: unpack(d.n, Int8Array), u: unpack(d.u, Uint16Array), b: unpack(d.b, Uint8Array), w: unpack(d.w, Uint8Array), c: unpack(d.c, Uint8Array), i: unpack(d.i, Uint16Array), top: d.top, leg: d.leg, map: tex(`men/${id}_c.webp`, true), relief: tex(`men/${id}_n.webp`) };
  }).catch(() => {}).finally(() => { if (!--left) ready(); });
}

// Adds one man to a sculpt. kind: 1 own colours, 2 cloth dyed with the colour, 3 bare head, 4-7 head under a mask (see bodyMaterial)
const JOINT_X = [0, 0, 0, .21, -.21, .21, -.21, .21, -.21, .11, -.11, .11, -.11, .11, -.11];
function dress(S, id, o) {
  const M = CREW.men[id]; S.man = id; if (!M) return; const k0 = S.p.length / 3, n = M.c.length, skip = new Set(o.skip || []), uniform = id === 'riot' || id === 'fire', kit = o.kit || [.03, .033, .036], fat = o.fat || 1, dye = (c, avg) => c.map(v => v / Math.max(avg, .012));
  const top = dye(o.coat, M.top), leg = dye(o.legs, M.leg), glove = o.glove || [.3, .3, .3];
  while (S.k.length < k0) S.k.push(0);
  for (let i = 0; i < n; i++) {
    const c = M.c[i], u = M.u[i * 2] / 65535, v = M.u[i * 2 + 1] / 65535, bu = u * 1.5; let x = M.p[i * 3] / 14000, y = M.p[i * 3 + 1] / 14000, z = M.p[i * 3 + 2] / 14000; const nx = M.n[i * 3] / 127, ny = M.n[i * 3 + 1] / 127, nz = M.n[i * 3 + 2] / 127; let kind = 1, col = [1, 1, 1], ro = .86, me = 0, g = 0;
    if (c === 0) { const side = bu < .3 || bu > .7; if (uniform) { kind = 2; col = v < .42 && side ? leg : top; } else if (v < .43 && side) { kind = 2; col = leg; } else if (v > .842 && (bu < .24 || bu > .76)) col = glove; else if (id === 'knit' && v > .7 && side) col = [1, 1, 1]; else if (M.b[i * 4] > 12) { col = [.4, .4, .4]; ro = .6; } else { kind = 2; col = top; } }
    else if (c === 1 && !uniform) { kind = 3 + (o.mask || 0); col = o.wool || [.03, .03, .033]; ro = .62; const m = o.mask || 0, low = y < 1.668 && y > 1.5, high = y > 1.735; if ((m === 1 || m === 4) && low) g = .006 + .002 * Math.sin(Math.atan2(x, z) * 7 + y * 110); else if (m === 1 && high) g = .012; else if (m === 2 || m === 3) { g = .0045; if (Math.abs(x) > .078) x *= .95; } }
    else if (c === 3) { kind = 2; col = kit.map(v => v * 6); ro = .5; me = .25; } else if (c === 2 && id === 'fire') { col = [.05, .06, .06]; ro = .2; me = .4; } else if (c === 4) { col = [.7, .7, .7]; ro = .5; me = .4; }
    if (fat > 1 && c === 0) { let cx = 0; for (let j = 0; j < 4; j++) cx += JOINT_X[M.b[i * 4 + j]] * M.w[i * 4 + j] / 255; x = cx + (x - cx) * fat; z *= fat; }
    S.p.push(x + nx * g, y + ny * g, z + nz * g); S.n.push(nx, ny, nz); S.u.push(u, v); S.c.push(...col); S.m.push(me, ro, 0); S.k.push(kind); const sum = M.w[i * 4] + M.w[i * 4 + 1] + M.w[i * 4 + 2] + M.w[i * 4 + 3]; for (let j = 0; j < 4; j++) { S.si.push(M.b[i * 4 + j]); S.sw.push(M.w[i * 4 + j] / sum); }
  }
  for (let i = 0; i < M.i.length; i += 3) if (!skip.has(M.c[M.i[i]])) S.i.push(k0 + M.i[i], k0 + M.i[i + 1], k0 + M.i[i + 2]);
}

function crewGeometry(type, look, armed) {
  const S = new Sculpt(), PL = PALETTES[CREW.palette] || PALETTES.street, set = WARDROBE[type], id = set[look % set.length], brute = type === 'brute', guard = type === 'shield', gun = type === 'gunner', pick = CREW.mask === 'mixed' ? (look * 3 + type.length) % 4 : ['bandana', 'balaclava', 'ski', 'hood'].indexOf(CREW.mask), mask = id === 'hood' ? [4, 2, 3, 4][pick] : pick + 1;
  const coat = PL.coats[(look * 3 + type.length) % PL.coats.length], light = mask === 1 || mask === 4;
  dress(S, id, { coat: brute || guard ? coat.map(v => v * .8) : coat, legs: PL.legs, mask, wool: light ? PL.accent : [.018, .019, .022], kit: brute ? PL.accent.map(v => v * .35) : undefined, fat: brute ? 1.12 : 1, skip: id !== 'riot' && id !== 'fire' && mask !== 4 && id !== 'parka' ? [2] : [] });
  const steel = { c: [.2, .21, .22], m: .9, r: .38 }, web = { c: [.026, .029, .026], m: 0, r: .8, ru: 5 }, dark = { c: [.02, .021, .023], m: .3, r: .5 };
  if (armed) { const x = -.205, y = .745, wood = { c: [.17, .08, .035], m: 0, r: .5 };
    if (type === 'cutter' && look % 2) { S.tube([[x, y + .05, 0], [x, y - .09, .006]], [.017, .015], { c: [.03, .018, .012], m: 0, r: .6 }, 8, 10); S.grid(4, 12, (u, v) => { const w = (.021 + .012 * v) * (v > .86 ? Math.sqrt(Math.max(.02, 1 - ((v - .86) / .14) ** 2)) : 1); return [x + (u < .5 ? 1 : -1) * .003 * (1 - Math.abs(u * 4 % 2 - 1)), y - .09 - v * .44, .012 + v * .02 + (Math.abs(u * 2 - 1) * 2 - 1) * w]; }, steel, 8, true); }      // machete
    else if (type === 'cutter') { S.tube([[x, y + .03, 0], [x, y - .08, .005]], [.016, .015], { c: [.03, .03, .03], m: 0, r: .6 }, 8, 10); S.grid(4, 8, (u, v) => { const w = (1 - v * v) * .019 + .001; return [x + (u < .5 ? 1 : -1) * .003 * (1 - Math.abs(u * 4 % 2 - 1)), y - .08 - v * .27, .008 + (Math.abs(u * 2 - 1) * 2 - 1) * w]; }, steel, 8, true); S.tube([[x, y - .08, -.03], [x, y - .08, .045]], [.009, .009], steel, 8, 8); }
    if (type === 'thug' && look === 3) { const red = { c: [.12, .018, .014], m: .3, r: .45 }; S.tube([[x, y + .01, -.16], [x, y - .02, .1], [x, y - .06, .5]], [.013, .013, .013], red, 8, 8); S.tube([[x, y - .06, .5], [x, y - .055, .56], [x, y - .1, .6], [x, y - .16, .58]], [.013, .015, .014, .005], steel, 8, 8); S.tube([[x, y + .01, -.16], [x, y + .03, -.24]], [.013, .006], steel, 8, 8, .5); }      // crowbar
    else if (type === 'thug') { S.tube([[x, y, -.13], [x, y - .02, .1], [x, y - .05, .38], [x, y - .08, .62]], look % 2 ? [.016, .016, .017, .017] : [.017, .016, .026, .032], look % 2 ? steel : wood, 8, 14); if (look % 2) S.tube([[x, y - .08, .6], [x, y - .02, .66], [x, y - .09, .69]], [.02, .024, .02], steel, 8, 10); else for (let i = 0; i < 4; i++) S.tube([[x - .04, y - .05 - i * .01, .4 + i * .055], [x + .04, y - .05 - i * .01, .42 + i * .055]], [.004, .002], steel, 8, 5); }
    if (gun) { S.tube([[x, y + .04, .0], [x, y - .12, .01], [x, y - .16, .01]], [.028, .03, .024], steel, 8, 12, .7); S.tube([[x, y - .14, .012], [x, y - .56, .014]], [.011, .01], steel, 8, 12); S.tube([[x, y - .53, .014], [x, y - .6, .014]], [.016, .016], steel, 8, 12); S.tube([[x, y - .16, .008], [x, y - .38, .01]], [.024, .021], wood, 8, 10, .8); S.tube([[x, y - .13, .03], [x, y - .155, .1], [x, y - .2, .16]], [.026, .025, .023], dark, 8, 10, .55); S.tube([[x, y - .51, -.0], [x, y - .515, -.045]], [.006, .003], steel, 8, 6); S.tube([[x, y + .04, -.01], [x, y + .17, -.04], [x, y + .3, -.06]], [.022, .03, .04], wood, 8, 12, .6); S.tube([[x, y - .03, .035], [x, y - .05, .13]], [.017, .015], steel, 8, 8); }
    if (guard) { S.grid(18, 22, (u, v) => { const z = (u - .5) * .58; return [.33 - z * z * .7, .42 + v * 1.02, .04 - z]; }, (q, u, v) => v > .62 && v < .84 && Math.abs(u - .5) < .36 ? { c: [.02, .03, .035], m: .5, r: .08 } : { c: [.022, .026, .031], m: .4, r: .4 }, 5); S.grid(18, 22, (u, v) => { const z = (.5 - u) * .58; return [.315 - z * z * .7, .42 + v * 1.02, .04 - z]; }, web, 5); for (const v of [.6, .86]) S.tube([[.31, .42 + v * 1.02, .22], [.342, .42 + v * 1.02, .04], [.31, .42 + v * 1.02, -.14]], [.009, .009, .009], steel, 5, 6); }
  }
  return S.build();
}
