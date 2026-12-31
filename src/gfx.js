// Graphics: shared noise, light and shadow code, and the city / street / sky / sign shaders. pipeline.js draws the frame.
'use strict';

function makeRng(seed) {
  let a = seed >>> 0;
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

const FOG = [.0050, .0078, .0092], FOGD = .0022, SEARCH = 6, KEYDIR = [.42, .8, -.55];      // KEYDIR: where the moonlight that casts shadows comes from
// uniforms shared by reference between every material
const U = {
  uT: { value: 0 }, uCam: { value: new THREE.Vector3() }, uFl: { value: 0 }, uLift: { value: 0 }, tN: { value: null }, tBrick: { value: null }, tStone: { value: null },
  uSP: { value: Array.from({ length: SEARCH }, () => new THREE.Vector3(0, -999, 0)) }, uSD: { value: Array.from({ length: SEARCH }, () => new THREE.Vector3(0, 1, 0)) },
  tR: { value: null }, uRM: { value: new THREE.Matrix4() }, uRO: { value: 0 }, uVel: { value: new THREE.Vector3() },
  uRain: { value: .8 }, uWet: { value: .8 }, uFogK: { value: 1 }, uDet: { value: 1 }, uTexQ: { value: 0 }, uLens: { value: 0 }, uWind: { value: new THREE.Vector3(3, 0, 1) }, uDrift: { value: new THREE.Vector3() }, uBolt: { value: new THREE.Vector3(0, .3, 1) }      // published by weather.js
  , uCop: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uSg: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, uSgC: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) }, tSh: { value: null }, tAt: { value: null }, uStreet: { value: 1 }, uAM: { value: Array.from({ length: 8 }, () => new THREE.Matrix4()) }, uAL: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uHP: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }, uHD: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }, uSM: { value: new THREE.Matrix4() }, uShOn: { value: 0 }, tLand: { value: null }, uPOM: { value: 0 }, uSQ: { value: 1 }, uSea: { value: .9 }, tSS: { value: null }, uSS: { value: new THREE.Matrix4() }, uHit: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, -99, 0)) }      // shadows and quality switches
};

// ---------- generated textures ----------
function dataTex(n, px) { const t = new THREE.DataTexture(px, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; }
function tileNoise(n, freq, oct, seed) {           // tileable fractal value noise, 0..1
  const out = new Float32Array(n * n); let amp = 1, sum = 0;
  for (let o = 0; o < oct; o++, freq *= 2, amp *= .52) {
    const R = makeRng(seed + o * 77), g = Float32Array.from({ length: freq * freq }, R); sum += amp;
    for (let y = 0; y < n; y++) { const fy = y / n * freq, j = fy | 0, v = fy - j, b = v * v * (3 - 2 * v), j1 = (j + 1) % freq; for (let x = 0; x < n; x++) { const fx = x / n * freq, i = fx | 0, u = fx - i, a = u * u * (3 - 2 * u), i1 = (i + 1) % freq; const p = g[j * freq + i] * (1 - a) + g[j * freq + i1] * a, q = g[j1 * freq + i] * (1 - a) + g[j1 * freq + i1] * a; out[y * n + x] += (p * (1 - b) + q * b) * amp; } }
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum; return out;
}
function heightTex(n, h, alb, k) {                 // R albedo, GB normal, A height
  const px = new Uint8Array(n * n * 4), at = (x, y) => h[(y + n) % n * n + (x + n) % n];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (y * n + x) * 4, dx = (at(x - 1, y) - at(x + 1, y)) * k, dy = (at(x, y - 1) - at(x, y + 1)) * k; px[i] = clamp255(alb[y * n + x]); px[i + 1] = clamp255(dx * .5 + .5); px[i + 2] = clamp255(dy * .5 + .5); px[i + 3] = clamp255(at(x, y)); }
  return dataTex(n, px);
}
const clamp255 = v => Math.max(0, Math.min(255, v * 255));
// How sharp the pictures are: 0 Low, 1 Medium, 2 High, 3 Ultra. Everything that paints or loads a picture says so with
// TEX.on(redo, level it starts at); a new level then redoes them one after another, with a breath between, while the old ones stay on screen.
const TEX = { level: 1, open: false, busy: false, jobs: [],
  on(f, at) { this.jobs.push({ f, at }); if (this.open) this.go(); }, set(l) { U.uTexQ.value = this.level = l; this.open = true; this.go(); },
  async go() { if (this.busy) return; this.busy = true; await new Promise(r => setTimeout(r, 60)); for (let j; j = this.jobs.find(j => j.at !== this.level);) { const l = j.at = this.level; try { await j.f(l); } catch {} await new Promise(r => setTimeout(r, 40)); } this.busy = false; } };
// swaps the picture inside a texture without changing the texture itself
const swapImage = (t, url) => new Promise(done => { const im = new Image(); im.onload = () => { const put = () => { t.dispose(); t.image = im; t.needsUpdate = true; done(); }; im.decode ? im.decode().then(put, put) : put(); }; im.onerror = done; im.src = asset(url); });
const sharperCanvas = (c, K) => { const p = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'shadowBlur'); if (K !== 1) Object.defineProperty(c, 'shadowBlur', { configurable: true, get() { return p.get.call(c) / K; }, set(v) { p.set.call(c, v * K); } }); c.setTransform(K, 0, 0, K, 0, 0); return c; };      // blur is counted in dots, not in drawing units
{
  const n = 256, a = tileNoise(n, 4, 6, 11), b = tileNoise(n, 6, 5, 503), c = tileNoise(n, 16, 4, 907), R = makeRng(5), px = new Uint8Array(n * n * 4), s = v => clamp255((v - .5) * 1.9 + .5);
  for (let i = 0; i < n * n; i++) { px[i * 4] = s(a[i]); px[i * 4 + 1] = s(b[i]); px[i * 4 + 2] = s(c[i]); px[i * 4 + 3] = R() * 255; } U.tN.value = dataTex(n, px);
  const walls = (m, only) => { const Z = m / 512, f = tileNoise(m, 32, 4 + (Z > 1 ? Math.log2(Z) : 0), 31), g = tileNoise(m, 4, 4, 67), wall = (rows, cols, gap, soft) => { gap *= Z; soft *= Z; const h = new Float32Array(m * m), al = new Float32Array(m * m), Q = makeRng(rows), tone = Float32Array.from({ length: rows * cols * 2 }, Q);
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { const r = y / m * rows | 0, off = r % 2 * .5, u = (x / m * cols + off) % cols, c = u | 0, ex = Math.min(u - c, 1 - u + c) * m / cols, v = y / m * rows - r, ey = Math.min(v, 1 - v) * m / rows, e = Math.min(1, Math.max(0, (Math.min(ex, ey) - gap) / soft)), i = y * m + x, t = tone[r * cols + c]; h[i] = e * .55 + t * .08 + f[i] * .25; al[i] = (e * (.55 + t * .3) + (1 - e) * .3) * (.62 + f[i] * .4 + (g[i] - .5) * .7); } return heightTex(m, h, al, 2.6 * Z); };
  for (const [k, ...w] of [['tBrick', 32, 12, 1, 2], ['tStone', 8, 4, 1.2, 4]].filter(q => !only || q[0] === only)) { const t = wall(...w), was = U[k].value; if (was) { t.anisotropy = was.anisotropy; was.dispose(); } U[k].value = t; } };
  walls(512); for (const k of ['tBrick', 'tStone']) { let has = 512; TEX.on(l => { const m = [512, 512, 1024, 2048][l]; if (m !== has) walls(has = m, k); }, 1); }
}

// ---------- shared shader code ----------
const LAMPS = 'vec2(5.6,14.),vec2(40.4,32.),vec2(14.,40.4),vec2(32.,5.6)';
const SHGL = `${LITE ? '\n#define LITE' : ''}
uniform highp sampler2DShadow tSh, tSS, tAt; uniform highp sampler2D tLand; uniform mat4 uSM, uSS, uAM[8]; uniform vec4 uAL[8]; uniform float uShOn; const vec3 KEY = normalize(vec3(${KEYDIR})), LAMP = vec3(.50,.86,.80), SODIUM = vec3(1.,.56,.21);
vec4 landAll(vec2 p){ return textureLod(tLand,(p+702.)/1404.,0.); }      // paved ground (over .5), metres inland, ground height
float landAt(vec2 p){ return landAll(p).r; }
// Every tap is already blended between four texels by the graphics card. The taps lie on a spiral that turns from pixel
// to pixel in an even pattern, so an edge is a smooth ramp and never a row of steps or grains.
float pcf(highp sampler2DShadow t, vec3 p, float bias, float soft){
#ifdef LITE
 return textureLod(t,vec3(p.xy,p.z-bias),0.);
#else
 vec2 r=soft/vec2(textureSize(t,0)); float s=0., n=uShOn>1.5?8.:4., a=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))*6.283; for(int i=0;i<8;i++){ if(float(i)>=n) break; float f=sqrt((float(i)+.5)/n), g=a+float(i)*2.4; s+=textureLod(t,vec3(p.xy+vec2(cos(g),sin(g))*f*r,p.z-bias),0.); } return s/n;
#endif
}
// every building, bridge and raised road of the island, drawn once from the moon, gives the shadows further off
float citySh(vec3 w, vec3 n){ vec3 p=(uSS*vec4(w+n*.42,1.)).xyz, e=abs(p-.5); if(max(e.x,max(e.y,e.z))>.499) return 1.; return pcf(tSS,p,.00042,1.6); }
float moonSh(vec3 w, vec3 n){ float k=0.; vec3 p; if(uShOn>.5){ p=(uSM*vec4(w+n*.09,1.)).xyz; vec3 e=abs(p-.5); k=smoothstep(.5,.40,max(e.x,max(e.y,e.z))); } float s=k<1.?citySh(w,n):1.; if(k>0.) s=mix(s,pcf(tSh,p,.0006,1.9),k); return mix(.035,1.18,s); }
// The eight lights that matter most right now each own one square of a shared shadow picture, seen from the light itself:
// 0-3 street lamps, 4-6 pairs of headlamps, 7 the nearest lantern or sign. uAL holds their places, w is 1 while in use.
// So the length and the angle of a shadow follow from where the light hangs and how tall the thing in its way is.
float slotSh(int i, vec3 w, vec3 n){
#ifdef LITE
 return 1.;
#else
 if(uShOn<.5||uAL[i].w<.5) return 1.; float d=distance(w,uAL[i].xyz); vec4 q=uAM[i]*vec4(w+n*(.025+.007*d),1.); if(q.w<.3) return 1.; vec3 p=q.xyz/q.w; vec2 e=abs(p.xy-.5); if(max(e.x,e.y)>.49||p.z>=1.) return 1.;
  vec2 o=vec2(float(i&3),float(i>>2)); float z=p.z-.010/(q.w*q.w), s=0., m=uShOn>1.5?8.:4., a=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))*6.283, r=(.7+.13*d)/float(textureSize(tAt,0).y/2);      // softer the further the light has travelled
  for(int k=0;k<8;k++){ if(float(k)>=m) break; float f=sqrt((float(k)+.5)/m)*r, g=a+float(k)*2.4; s+=textureLod(tAt,vec3((clamp(p.xy+vec2(cos(g),sin(g))*f,.004,.996)+o)*vec2(.25,.5),z),0.); } return mix(s/m,1.,smoothstep(.44,.49,max(e.x,e.y)));
#endif
}
// Headlamps. uHP: middle between the two lenses and brightness, uHD: heading, half the distance between them. Each lens
// throws a dipped beam: a hot patch just under the horizon, a wide skirt on the road, and next to nothing above it.
uniform vec4 uHP[6], uHD[6]; const vec3 BEAM = vec3(1.,.88,.66);
float dipped(float a, float v){ return (exp(-a*a*30.)*exp(-(v+.045)*(v+.045)*330.)*2.6+exp(-a*a*4.2)*exp(-max(-v-.10,0.)*2.4)*1.05)*smoothstep(.055,-.03,v); }
float headOne(vec3 w, vec3 n, vec4 P, vec4 D){ vec3 r=w-P.xyz; float f=dot(r.xz,D.xy); if(f<.06||f>38.) return 0.; float s=r.x*D.y-r.z*D.x, l=0.; for(int e=0;e<2;e++){ float x=s+(e==0?D.z:-D.z), d2=f*f+x*x+r.y*r.y, i=dipped(x/f,r.y/f); if(i<.002) continue; vec3 to=-vec3(D.y*x+D.x*f,r.y,-D.x*x+D.y*f); l+=i*max(dot(n,to)/sqrt(d2)*.78+.20,0.)/(d2+1.6); } return l*P.w*smoothstep(38.,20.,f); }
vec3 headLight(vec3 w, vec3 n){ float s=0.; for(int i=0;i<6;i++){ if(uHP[i].w<=0.) continue; vec3 r=w-uHP[i].xyz; if(dot(r,r)>1450.) continue; float k=headOne(w,n,uHP[i],uHD[i]); if(k<.0004) continue; if(i<3) k*=slotSh(4+i,w,n); s+=k; } return BEAM*s; }
uniform vec4 uCop[2];      // police lights: place, and red above nothing, blue below it
vec3 copLight(vec3 w, vec3 n){ vec3 s=vec3(0.); for(int i=0;i<2;i++){ float k=uCop[i].w; if(k==0.) continue; vec3 l=uCop[i].xyz-w; float d2=dot(l,l); if(d2>1400.) continue; s+=(k>0.?vec3(1.,.05,.04):vec3(.06,.2,1.))*abs(k)*max(dot(n,l)/sqrt(d2)*.8+.2,0.)/(d2+5.)*smoothstep(1400.,500.,d2); } return s*9.; }
uniform vec4 uSg[4]; uniform vec3 uSgC[4];      // the four nearest big signs and lanterns
vec3 signLight(vec3 w, vec3 n){ vec3 s=vec3(0.); for(int i=0;i<4;i++){ float k=uSg[i].w; if(k<=0.) continue; vec3 l=uSg[i].xyz-w; float d2=dot(l,l); if(d2>1500.) continue; float t=k*max(dot(n,l)/sqrt(d2)*.72+.28,0.)/(d2+14.)*smoothstep(1500.,350.,d2); if(uAL[7].w>.5&&distance(uAL[7].xyz,uSg[i].xyz)<.6) t*=mix(.12,1.,slotSh(7,w,n)); s+=uSgC[i]*t; } return s*.42; }
vec3 lampLight(vec3 w, vec3 n){ vec3 cop=copLight(w,n)+signLight(w,n)+headLight(w,n); if(w.y>17.||landAt(w.xz)<-.4) return cop; vec2 q=mod(w.xz+23.,46.); vec2 L[4]=vec2[4](${LAMPS}); vec3 s=vec3(0.); for(int i=0;i<4;i++){ vec3 l=vec3(L[i].x-q.x,5.3-w.y,L[i].y-q.y); l.xz-=46.*floor(l.xz/46.+.5); float d2=dot(l,l); float t=max(dot(n,l)/sqrt(d2)*.86+.14,0.)/(d2+2.4)*smoothstep(230.,50.,d2); vec2 lw=w.xz+l.xz; if(t<.0003||landAt(lw)<.9) continue; if(t>.0004){ int hit=-1; for(int k=3;k>=0;k--) if(distance(lw,uAL[k].xz)<1.) hit=k; if(hit>=0) t*=slotSh(hit,w,n); } s+=t*((i&1)==1?SODIUM:LAMP); } return s*8.4+cop; }
`;
const LITKEYS = ['tSS', 'uSS', 'tSh', 'tAt', 'uSM', 'uAM', 'uAL', 'uShOn', 'tLand', 'uHP', 'uHD', 'uCop', 'uSg', 'uSgC'];
// lets three's own materials (armour, skin, cloak) receive the same two shadow maps
function receiveShadows(s) {
  for (const k of LITKEYS) s.uniforms[k] = U[k]; s.uniforms.uStreet = U.uStreet;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef USE_INSTANCING\nvWp=(instanceMatrix*vec4(transformed,1.)).xyz;\n#else\nvWp=transformed;\n#endif');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform float uStreet;' + SHGL).replace('#include <lights_fragment_begin>', 'vec3 wNor=normalize((vec4(normal,0.)*viewMatrix).xyz);\n' + THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); if(UNROLLED_LOOP_INDEX==0) directLight.color*=moonSh(vWp,wNor);').replace(/getPointLightInfo\(([^;]*)\);/, 'getPointLightInfo($1); { vec3 kd=reflectedLight.directDiffuse; if(UNROLLED_LOOP_INDEX<2&&(UNROLLED_LOOP_INDEX==0||uStreet>.5)) directLight.color*=slotSh(UNROLLED_LOOP_INDEX,vWp,wNor);').replace('reflectedLight );', 'reflectedLight ); if(UNROLLED_LOOP_INDEX<2&&(UNROLLED_LOOP_INDEX==0||uStreet>.5)) reflectedLight.directDiffuse=kd; }') + '\nreflectedLight.directDiffuse+=lampLight(vWp,wNor)*3.57*BRDF_Lambert(material.diffuseColor);');
}
const GLSL = `
precision highp float;
uniform float uT, uFl, uLift, uRO, uRain, uWet, uFogK, uDet, uTexQ; uniform vec3 uBolt; uniform vec3 uCam; uniform sampler2D tN; ${SHGL}
const vec3 FOGC = vec3(${FOG}); const vec3 MOON = normalize(vec3(.35,.34,-.87));
float h1(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
// Nothing repeats: noise is read twice, turned and shifted, and mixed by a third, slower noise; masonry is dealt out in
// 4 m panels whose bricks are shuffled by whole bricks, so courses still line up, and every single brick gets its own tone.
vec4 rn(vec2 p){
#ifdef LITE
 return texture(tN,p);
#else
 return mix(texture(tN,p),texture(tN,mat2(.8,.6,-.6,.8)*p*1.09+.37),smoothstep(.36,.64,texture(tN,p*.083+.21).b));
#endif
}
vec2 shuffle(vec2 u, vec2 n, out float tone){ float row=floor(u.y*n.y), odd=mod(row,2.)*.5; vec2 id=vec2(floor((u.x*n.x+odd)/n.x),floor(u.y)); tone=h1(vec2(floor(u.x*n.x+odd),row)+.5); return u+vec2(floor(h1(id+3.7)*n.x)/n.x,2.*floor(h1(id+11.3)*n.y*.5)/n.y); }
vec4 masonry(sampler2D t, vec2 u, vec2 n, vec2 dx, vec2 dy, out float tone){ return textureGrad(t,shuffle(u,n,tone),dx,dy); }
// height fog solved along the view ray: thick in the streets, thin above, so towers rise out of it for kilometres
vec3 fogged(vec3 c, vec3 w){ vec3 r=w-uCam; float d=length(r), k=r.y*.027; float a=uFogK*.0021*exp(-max(uCam.y,0.)*.027)*(abs(k)>.002?(1.-exp(-k))/k:1.)+.00012+.0021*smoothstep(70.,640.,d)*mix(1.,.42,smoothstep(40.,150.,max(w.y,uCam.y))); if(d>25.){ vec2 m=mix(uCam.xz,w.xz,.62); a*=mix(1.,.62+.80*texture(tN,m*.0021+uT*.0009).r,smoothstep(25.,90.,d)); }      // banks of haze lie between the blocks, so each row of buildings stands clear of the next
  vec3 f=mix(FOGC,vec3(.0150,.0228,.0270),smoothstep(120.,1000.,d))+vec3(.0150,.0080,.0022)*exp(-max(w.y,0.)*.055)*smoothstep(18.,190.,d)*(1.-.75*smoothstep(500.,1100.,d)); f*=1.+uFl*4.; return mix(c,f,1.-exp(-d*a)); }
vec3 skyish(vec3 r){ float y=max(r.y,0.); vec2 p=r.xz/(y+.3); float n=texture(tN,p*.09+uT*.0015).r; vec3 c=mix(vec3(.013,.020,.024),vec3(.004,.0065,.0085),smoothstep(0.,.55,y))*(.35+1.4*n); c+=vec3(.5,.52,.5)*pow(max(dot(r,MOON),0.),140.)*.6; c+=vec3(.026,.034,.036)*smoothstep(.22,-.1,r.y); return c+uFl*.25; }
// light that spills from shops, bars and doorways and lies along the bottom of the city: amber, with green and teal quarters, slowly breathing
vec3 streetGlow(vec3 w){ float a=texture(tN,w.xz*.0047+.31).r, b=texture(tN,w.xz*.019).g; vec3 c=mix(vec3(.105,.054,.018),mix(vec3(.022,.066,.040),vec3(.022,.056,.066),step(.5,texture(tN,w.xz*.0021).b)),smoothstep(.54,.62,a)); return c*(.08+1.5*b*b)*exp(-max(w.y,0.)*.16)*(.9+.1*sin(uT*.9+a*40.)); }
float drops(vec2 p, out vec2 g){ g=vec2(0.); float a=0.; for(int k=0;k<2;k++){ vec2 q=p*(k==0?1.15:1.9)+float(k)*7.3, i=floor(q), f=fract(q)-.5; float r=h1(i), t=fract(uT*(.9+r*.5)+r*9.); vec2 o=(vec2(h1(i+3.1),h1(i+5.7))-.5)*.5; vec2 v=f-o; float d=length(v), w=sin((d-t*.42)*48.)*smoothstep(.07,0.,abs(d-t*.42))*(1.-t); g+=v/(d+.01)*w; a+=abs(w); } return a; }
`;

// ---------- city: walls with parallax windows and rooms, stone trim, metal, neon tubes ----------
// info = (style, seed, top of wall, metres per window column). style 0 stone, 1 brick, 2 arched stone, 3 modern, 4 metal, 5 glowing
const cityMaterial = new THREE.ShaderMaterial({
  uniforms: U, vertexColors: true,
  vertexShader: WARP + `attribute vec4 info; varying vec3 vW, vN, vC; varying vec2 vU; flat varying vec4 vI; varying float vTop;
    void main(){ vW=position; vN=normal; vC=color; vU=uv; vI=info; vTop=info.z; gl_Position=projectionMatrix*viewMatrix*vec4(warp(position),1.); }`,
  fragmentShader: GLSL + `uniform float uPOM, uSQ; uniform sampler2D tBrick, tStone; varying vec3 vW, vN, vC; varying vec2 vU; flat varying vec4 vI; varying float vTop;
  vec3 amb(vec3 n){ return mix(vec3(.0045,.0050,.0062),vec3(.0125,.0160,.0205),n.y*.5+.5)*(1.+uLift) + streetGlow(vW)*(.85-.4*n.y) + uFl*vec3(.35,.4,.5)*(n.y*.35+.65); }
  vec3 lit(vec3 w, vec3 n){ return uFl*vec3(1.1,1.25,1.6)*max(dot(n,uBolt),0.)*2.+vec3(.150,.185,.235)*max(dot(n,KEY),0.)*moonSh(w,n) + lampLight(w,n); }
  // The light of a room as it falls on its window. u: -1..1 across the pane, q: metres. One lamp hangs somewhere behind the glass;
  // its light thins out towards the corners, the floor and the ceiling and gets warmer as it fades. Furniture and curtains stand in it.
  // Cheap on purpose: every quality level and every distance uses it, so no lit window is ever one flat colour.
  vec3 roomLight(vec2 u, vec2 q, vec3 hue, float r1, float r2, float r3, bool shop, float fine){
    vec2 l=vec2((r2-.5)*1.1,shop?.55:.30+.45*r1*2.), e=(u-l)*(shop?vec2(1.05,1.25):vec2(.95,1.10)); float d=dot(e,e), g=.10+.90/(1.+2.6*d+1.6*d*d);
    g*=mix(.34,1.,smoothstep(-1.15,.35,u.y))*mix(.62,1.,smoothstep(1.05,.55,u.y));
    float wd=shop?.8:.55, k=floor(q.x/wd+r2*7.), top=-1.+(shop?.95:.85)*h1(vec2(k,r1*91.)); g*=mix(1.,.42,fine*smoothstep(.10,-.02,u.y-top));      // chairs, shelves and people as dark shapes along the bottom
    vec3 c=hue*mix(vec3(1.,.82,.62),vec3(1.),smoothstep(.12,.75,g))*g; if(hue.b>hue.r) c=hue*mix(vec3(.62,.80,1.),vec3(1.),smoothstep(.12,.75,g))*g;
    if(!shop){ float a=abs(u.x), w=.18+r2*.62; if(r3<.55){ float cu=smoothstep(w-.05,w+.05,a), fold=.72+.28*sin(q.x*34.+r1*9.)*fine; c=mix(c,hue*vec3(.95,.72,.52)*g*.42*fold,cu); }
      else if(r3>.82) c*=mix(1.,.30+.34*fine*smoothstep(.25,.6,abs(fract(q.y*6.5)-.5)*2.),step(r2*1.6-.6,u.y)); }
    return c; }
  float shape(vec2 p, vec2 h, bool arch){ vec2 d=abs(p)-h; float b=max(d.x,d.y); float sp=h.y-1.732*h.x; if(arch && p.y>sp) b=length(vec2(abs(p.x)+h.x,p.y-sp))-2.*h.x; return b; }
  void main(){
    int st=int(vI.x+.5); float dull=0.; if(st==15){ st=4; dull=1.; } if(st==14) st=0; else if(st==0) st=7; vec3 n=normalize(vN), V=normalize(vW-uCam);
    if(st==5){ float f=vI.y>.9?.72+.28*step(.12,fract(sin(floor(uT*11.)+vI.y*90.)*43.)):1.; if(abs(vI.y-.5)<.02){ vec2 u=vU*2.-1., e=u-vec2(.12,.45); f=(.12+1.05/(1.+2.4*dot(e,e)))*mix(.35,1.,smoothstep(-1.1,.4,u.y))*mix(.08,1.,step(.07,abs(u.x))*step(.05,abs(u.y-.1))); }      // a small lit window: lamp light that fades, and its bars
      gl_FragColor=vec4(fogged(vC*f,vW),1.); return; }
    if(st>=6){ float d6=distance(vW,uCam); vec3 q=vW*vec3(1.9,2.7,1.9); float a=texture(tN,q.xy*.21+q.z*.13).r, b=texture(tN,q.zy*.33+q.x*.11).g; vec3 n6=normalize(n+vec3(a-.5,(b-.5)*.8,b-a)*1.3*smoothstep(70.,6.,d6)); vec3 c6=vC*(.35+1.3*a*b*2.)*mix(1.,.75,uWet); if(st==8){ vec2 bu=abs(n.y)>.6?vW.xz:vec2(abs(n.x)>abs(n.z)?vW.z:vW.x,vW.y); float bd=floor(bu.x*5.), bt=h1(vec2(bd,floor(bu.y*.4+h1(vec2(bd,2.))*3.))), gap=smoothstep(.0,.07,.5-abs(fract(bu.x*5.)-.5)), gr=rn(vec2(bu.x*2.3+bt*7.,bu.y*.11)).g; c6=vC*(.55+.8*bt)*(.5+.9*gr)*mix(1.,mix(.3,1.,gap),smoothstep(60.,8.,d6))*mix(1.,.72,uWet); n6=n; }
      vec2 al=n.y>.97?vW.xz:vec2(dot(vW.xz,normalize(vec2(-n.z,n.x)+1e-5)),vW.y/max(length(n.xz),.12)); float nr=smoothstep(60.,7.,d6);
      if(st==9){ float row=floor(al.y*3.6), sx=al.x*2.9+h1(vec2(row,3.))*.6+mod(row,2.)*.5, tn=h1(vec2(floor(sx),row)), fy=fract(al.y*3.6), fx=abs(fract(sx)-.5), lap=smoothstep(.0,.22,fy), gap=smoothstep(.5,.44,fx); c6=vC*(.5+1.*tn)*mix(vec3(1.),vec3(1.12,.96,.9),step(.8,tn))*(.7+.6*rn(vW.xz*.11).r)*mix(.8,mix(.35,1.,lap*gap),nr)*mix(1.,.68,uWet); c6*=mix(1.,step(.02,tn),nr*.8); n6=normalize(n+vec3(tn-.5,(fy-.5)*.4,h1(vec2(row,floor(sx)))-.5)*.28*nr); }      // shingles, each a little different
      if(st==10){ float a1=rn(vW.xz*.05+vW.y*.09).g, a2=rn(vec2(al.x*.6,al.y*.06)).r; c6=vC*(.72+.5*a1)*(1.-.45*smoothstep(.55,.85,a2)*step(n.y,.6))*mix(1.,.74,uWet); n6=normalize(n+(vec3(a,b,a1)-.5)*.16*nr); }
      if(st==11||st==13){ vec4 r1=rn(vW.xz*.09), r2=rn(vW.xz*.55); float gr=h1(floor(vW.xz*(st==13?17.:26.))); if(st==11){ vec2 pc=vW.xz*.42+r1.rg*.35; float seam=smoothstep(.03,.0,abs(fract(pc.x)-.5))+smoothstep(.02,.0,abs(fract(pc.y*.37+floor(pc.x)*.31)-.5)); c6=vC*(.55+.7*r1.g)*(.8+.45*r2.b)*mix(1.,.8+.5*gr,nr)*mix(1.,.6+.9*h1(floor(vec2(pc.x+.5,pc.y*.37+floor(pc.x)*.31+.5))+4.),.5)*(1.-.45*min(seam,1.)*nr); } else { c6=vC*(.55+.8*r1.r)*(.6+.8*r2.g)*mix(1.,.75+.6*gr,nr); c6=mix(c6,vec3(.05,.048,.045)*(.6+gr),smoothstep(.55,.7,r1.b)*.5); } c6*=mix(1.,.62,uWet); n6=normalize(n+vec3(r2.r-.5,0.,r2.b-.5)*.5*nr); float pd=smoothstep(.60,.70,r1.r*.6+r2.g*.15+uWet*.2); vec2 g; drops(vW.xz,g); vec3 V6=normalize(vW-uCam), q6=normalize(vec3(g.x*.25*nr*uRain,1.,g.y*.25*nr*uRain)); float F6=.04+.96*pow(1.-max(dot(-V6,q6),0.),5.); c6*=mix(1.,.45,pd); vec3 o6=c6*(amb(n6)+lit(vW,n6))*2.1+skyish(reflect(V6,q6))*F6*pd*(st==11?1.2:.5); gl_FragColor=vec4(fogged(o6,vW),1.); return; }      // tar roofs with patches and standing water; bare earth
      if(st==12){ float sm=abs(fract(al.x*1.4)-.5), rb=smoothstep(.06,.0,sm); c6=vC*(.7+.5*rn(vW.xz*.08+vW.y*.05).r)*(1.+.5*rb)*mix(1.,.8,uWet); n6=normalize(n+vec3(rb*.3,0.,-rb*.3)*nr); vec3 V6=normalize(vW-uCam); float F6=.12+.88*pow(1.-max(dot(-V6,n6),0.),4.); c6=c6*(amb(n6)+lit(vW,n6))*2.1+skyish(reflect(V6,n6))*F6*1.2; gl_FragColor=vec4(fogged(c6,vW),1.); return; }      // sheet metal with standing seams
      if(st==7){ float k7=smoothstep(26.,4.,d6), f=rn(vW.xz*.9+vW.y*.7).r, sp=h1(floor(vW.xz*70.)+floor(vW.y*70.)*3.1), run=smoothstep(.5,.8,rn(vec2(vW.x*.8+vW.z*.9,vW.y*.05)).g); n6=normalize(n+vec3(a-.5,(b-.5)*.6,f-.5)*.55*k7); c6=vC*(.62+.7*b)*(.8+.4*f)*mix(1.,.86+.28*sp,k7)*(1.-.5*run*step(n.y,.6)); c6=mix(c6,vec3(.036,.036,.034),smoothstep(.55,.75,a)*smoothstep(.1,.8,n.y)*.6)*mix(1.,.72,uWet); c6+=vec3(.05,.06,.075)*pow(max(dot(reflect(normalize(vW-uCam),n6),MOON),0.),18.)*uWet*.5; } float ao6=abs(n.y)<.6?mix(.55,1.,smoothstep(0.,1.5,vW.y)):n.y<-.5?.55:1.; gl_FragColor=vec4(fogged(c6*(amb(n6)*ao6+lit(vW,n6)*mix(ao6,1.,.4))*2.1,vW),1.); return; }      // leaves and bare rock
    bool up=abs(n.y)>.6; vec3 T=up?vec3(1.,0.,0.):normalize(vec3(n.z,0.,-n.x)), B=up?vec3(0.,0.,1.):vec3(0.,1.,0.);
    float dist=distance(vW,uCam), near=smoothstep(90.,12.,dist/uDet); vec2 wuv=up?vW.xz:abs(n.x)>abs(n.z)?vW.zy:vW.xy;     // flat projection, so curved stone does not swirl
#ifndef LITE
    if(uPOM>.5&&st!=4&&dist<20.){ vec3 Tw=up?vec3(1.,0.,0.):abs(n.x)>abs(n.z)?vec3(0.,0.,1.):vec3(1.,0.,0.); vec2 dx=dFdx(wuv)/4., dy=dFdy(wuv)/4., dv=vec2(dot(V,Tw),dot(V,B))/max(-dot(V,n),.22)*.055*smoothstep(20.,8.,dist); float f=0.; for(int i=0;i<12;i++){ vec2 u=(wuv+dv*f)/4.; float q; float hh=st==1?masonry(tBrick,u,vec2(12.,32.),dx,dy,q).a:masonry(tStone,u,vec2(4.,8.),dx,dy,q).a; if(1.-hh<=f) break; f+=.083; } wuv+=dv*f; }
#endif
     float tone=.5; vec2 mu=wuv/(st==4?1.7:4.), mx=dFdx(mu), my=dFdy(mu); vec4 tx=st==4?vec4(.47+.16*(rn(wuv*.7).g-.5)+.10*(texture(tN,wuv*3.1).b-.5),.5,.5,1.):st==1?masonry(tBrick,mu,vec2(12.,32.),mx,my,tone):masonry(tStone,mu,vec2(4.,8.),mx,my,tone); if(st==4) tone=.5;
    float who=st>0&&st<4?abs(vI.y)*97.:0., fin=fract(who*3.71); if(st>0&&st<4&&fin<.34){ float pa=rn(wuv*.17+who).r, pb=rn(wuv*.9).g, gone=smoothstep(.60,.66,pa+(pb-.5)*.18)*step(.08,fin); vec4 sm=vec4(.60+.22*rn(wuv*.35+who).g,.5+(pb-.5)*.18,.5+(rn(wuv*1.1).b-.5)*.18,1.); float rim=smoothstep(.57,.61,pa+(pb-.5)*.18)*(1.-gone); sm.r*=1.-.35*rim; tx=mix(sm,tx,gone); tone=mix(.5,tone,gone); }      // plaster, flaking off the masonry here and there
    float big=rn(wuv*vec2(.031,.011)+vec2(n.x*.7+floor(vI.y*50.)*.13,n.z*.3)).g, streak=texture(tN,vec2(wuv.x*.17,wuv.y*.040)).b;
    vec3 alb=vC*mix(.5,tx.r,near*.8+.2)*(.62+.75*big); alb*=mix(vec3(1.),mix(vec3(.66,.64,.66),vec3(1.34,1.27,1.2),tone)*(tone>.93?.55:1.),near*(st==1?.85:.6)); if(!up) alb*=mix(1.,.58+.6*streak,.75);
    vec3 nn=normalize(n+(T*(tx.g*2.-1.)+B*(tx.b*2.-1.))*.95*near);
#ifndef LITE
    if(uTexQ>1.5&&st>0&&st<4){ float k=smoothstep(26.,5.,dist); if(k>0.){ vec4 m1=texture(tN,wuv*3.3+who), m2=texture(tN,wuv.yx*9.7+.3); float fine=m1.g*.55+m2.r*.45, pit=smoothstep(.66,.80,m2.b)*smoothstep(.35,.6,m1.r); alb*=mix(1.,(.52+.96*fine)*(1.-.55*pit),k); float o=uTexQ>2.5?1.:.6; nn=normalize(nn+(T*(m1.b-.5+(m2.g-.5)*.8)+B*(m1.r-.5+(m2.b-.5)*.8))*.55*k*o); if(uTexQ>2.5){ vec4 m3=texture(tN,wuv*31.); alb*=mix(1.,.72+.56*m3.b,smoothstep(9.,2.,dist)); } } }      // grain and small pits of the stone itself, on High and Ultra
#endif
    // grunge: blotched soot, rain-washed streaks under every ledge, pale salt, moss in the damp, chipped grain up close
    if(st!=4&&uSQ>.5){ float g1=rn(wuv*vec2(.013,.019)+.3).r, g2=rn(wuv*vec2(.11,.08)).g, g3=texture(tN,wuv*.9).b; float soot=smoothstep(.38,.78,g1*.65+g2*.45); alb*=mix(1.,.34,soot); if(!up){ float run=smoothstep(.55,.85,texture(tN,vec2(wuv.x*.33,wuv.y*.028)).r); alb*=1.-.62*run; alb+=vec3(.035,.036,.034)*smoothstep(.74,.95,texture(tN,vec2(wuv.x*.27+.5,wuv.y*.045)).g)*(1.-soot); } alb=mix(alb,vec3(.027,.028,.026),smoothstep(.62,.8,g2)*smoothstep(26.,0.,vW.y)*.55); alb*=mix(1.,.6+.8*g3,near*.8); }
    alb*=mix(1.,up?.5:.68,uWet);                       // wet stone is darker
    float ao=1.; vec3 glow=vec3(0.), refl=vec3(0.); float gloss=(st==4?mix(.62,.12,dull):.16)*(.45+.95*uWet);
    if(!up){ ao*=mix(.42,1.,smoothstep(0.,2.4,vW.y)); float u=vTop-vW.y; if(st>0&&st<4) ao*=mix(.3,1.,smoothstep(.9,3.2,u)); }
    if(st>0 && st<4){
      vec2 id=floor(vU), f=fract(vU)-.5, S=vec2(vI.w,3.4), p=f*S; float seed=abs(vI.y)*97.; bool shop=vI.y>0.&&id.y<.5; float fw=max(fwidth(vU.x),fwidth(vU.y)), see=smoothstep(.55,.12,fw), det=see*uSQ;
      vec2 h=shop?vec2(S.x*.43,1.18):st==1?vec2(.62,1.02):st==2?vec2(.70,1.46):vec2(S.x*.46,.98); bool arch=st==2&&fract(who*1.31)<.72; if(!shop){ float w1=fract(who*5.17), w2=fract(who*7.93); h*=vec2(mix(.72,1.35,w1),mix(.82,1.16,w2)); h.x=min(h.x,S.x*.4); if(arch) h.y=max(h.y,h.x*1.95); if(id.y>fract(who*2.3)*9.+3.) h*=vec2(.86,.8); } vec2 c=vec2(0.,shop?-.12:.08); p-=c; if(!shop&&!arch&&st!=3&&fract(who*9.41)<.34){ float sx=abs(p.x)-h.x, inS=step(.04,sx)*step(sx,min(.44,S.x*.5-h.x-.03))*step(abs(p.y),h.y); vec3 sc=mix(vec3(.05,.10,.10),vec3(.17,.05,.035),step(.5,fract(who*4.7))); if(fract(who*6.1)<.3) sc=vec3(.12,.12,.13); alb=mix(alb,sc*(.5+.7*step(.35,fract(p.y*9.)))*(.7+.6*big),inS*det); }      // painted shutters
      vec3 d=vec3(dot(V,T),V.y,max(-dot(V,n),.03)); float D=shop?.5:st==3?.22:.42, a=shape(p,h,arch);
      // sill, surround and the shadow under them
      if(!shop&&st!=3){ float e=smoothstep(.17,.15,a)*step(0.,a); alb=mix(alb,vC*1.05*(.75+.4*big),e*.75*det); ao*=1.-.4*smoothstep(.3,.17,a)*step(.17,a)*det; float y=p.y+h.y; float sl=step(abs(p.x),h.x+.22); if(sl>.5){ if(y<-.02&&y>-.2){ alb=vC*1.2; ao=.95; nn=normalize(n+vec3(0.,.7,0.)); } else ao*=mix(1.,.38+.62*smoothstep(-.2,-.95,y),step(y,-.2)*det); } }
      if(a<0.){
        vec2 q=p+d.xy*(D/d.z);
        if(shape(q,h,arch)>0.&&det>.05){     // the thickness of the wall seen at an angle
          float k=clamp(length(q-p)/length(d.xy*(D/d.z)),0.,1.); vec2 g=abs(q)-h; vec3 rn=g.x>g.y?T*-sign(q.x):vec3(0.,-sign(q.y),0.); ao*=.34; nn=normalize(rn+n*.3); alb*=.8;
        } else {
          q=mix(p,q,det); vec2 m=abs(q); vec2 ms=shop?vec2(h.x*.5,h.y*.62):st==3?vec2(h.x*.5,9.):vec2(h.x,h.y*.5); bool bar=abs(m.x-(shop||st==3?0.:0.))<.045||abs(q.y-(shop?h.y*.55:st==3?-9.:.1))<.04||shape(q,h-.07,arch)>0.; float edge=min(h.x-m.x,h.y-m.y);
          float r1=h1(id+seed), r2=h1(id*1.7+seed+4.), r3=h1(id*2.3+seed+9.); bool on=shop?r1<.62:r1<(st==3?.25:.31);
          if(bar&&see>.35){ alb=st==2?vec3(.05,.045,.04):vec3(.035,.045,.05); ao*=.5; gloss=.4; }
          else {
            vec3 R=reflect(V,normalize(n+T*(h1(id+seed+1.)-.5)*.05+B*(h1(id+seed+2.)-.5)*.05)); float F=.05+.95*pow(1.-max(dot(-V,n),0.),5.); refl=skyish(R)*F*1.5; alb=vec3(.004); ao=1.; gloss=0.;
            if(on){                          // a lit room behind the glass
              vec3 hue=shop?(r2<.46?vec3(1.,.74,.46):r2<.80?vec3(.62,.80,1.):r2<.92?vec3(.40,.74,.86):vec3(1.,.70,.42)):r2<.40?vec3(1.,.63,.33):r2<.62?vec3(1.,.77,.52):r2<.90?vec3(.60,.79,1.):vec3(.36,.60,.86);      // tungsten, shaded lamp, cold tube
              // most rooms are dim, a few are bright
              float lv=shop?mix(.13,.34,r3):mix(.09,.40,h1(vec2(r3*53.,r1*17.))*h1(vec2(r1*31.,r2*47.))*1.3+.10); vec3 flat_=mix(hue*.42,roomLight(q/h,q,hue,r1,r2,r3,shop,see),see)*lv*mix(1.,smoothstep(-.02,.20,edge),.65*see);
#ifndef LITE
              vec2 H=vec2(S.x*.5,1.7); float zd=shop?5.:3.6, t=min(min((sign(d.x)*H.x-q.x)/(d.x+sign(d.x)*1e-4),(sign(d.y)*H.y-q.y)/(d.y+sign(d.y)*1e-4)),zd/d.z); vec3 w=vec3(q,0.)+d*t; float back=step(zd-.03,w.z);
              vec3 L=w-vec3(0.,1.35,zd*.45); float il=1./(.35+dot(L,L)*.55); vec3 col=mix(vec3(.55,.5,.45),vec3(.75,.65,.55),r3)*(w.y<-1.6?.35:1.); if(back>.5){ vec2 g=fract(w.xy*vec2(.9,1.1)+r3); col*=.55+.45*step(.3,g.x)*step(.25,g.y); if(shop) col*=.4+.9*step(.35,fract(w.y*1.6))*(.4+h1(floor(w.xy*5.)+seed)); }
              vec2 lq=q+d.xy*(zd*.45/d.z)-vec2((r2-.5)*.9,1.05); float ll=length(lq*vec2(1.,1.35)), lamp=smoothstep(.20,.10,ll)*1.5+.55*exp(-ll*ll*3.5);      // the shade itself and the haze of light round it
              vec3 room=hue*(col*il*1.15*mix(vec3(1.,.80,.62),vec3(1.),smoothstep(.1,.9,il))*mix(.55,1.,smoothstep(zd,zd*.2,w.z))+lamp); if(!shop&&(r3<.55||r3>.82)) room=mix(room,flat_/max(lv,.01),.75);      // drawn curtains and blinds hide most of the room
              flat_=mix(flat_,(room*.62+flat_/max(lv,.01)*.38)*lv*mix(1.,smoothstep(-.02,.16,edge),.5),det);
#endif
              glow=flat_;
            } else glow=vec3(.003,.0035,.004);
          }
        }
      }
    }
    if(up&&n.y>.93){                         // wet roofs: standing water in the low spots
      float w=smoothstep(.62,.72,texture(tN,vW.xz*.037).r+uWet*.14); vec2 g; drops(vW.xz,g); g*=smoothstep(34.,5.,dist)*uRain; vec3 rn=normalize(vec3(g.x*.25,1.,g.y*.25)*w+nn*(1.-w)); float F=.04+.96*pow(1.-max(dot(-V,rn),0.),5.); refl=skyish(reflect(V,rn))*mix(F*.35,F*1.3,w); alb*=mix(1.,.35,w); nn=rn;
    } else if(gloss>0.){ vec3 R=reflect(V,nn); float f0=st==4?mix(.17,.04,dull):.04, F=f0+(1.-f0)*pow(1.-max(dot(-V,nn),0.),5.); refl=skyish(R)*F*gloss*2.2; if(st==4) refl+=(streetGlow(vW)*1.2*smoothstep(.45,-.2,R.y)+${LITE ? 'vec3(0.)' : 'lampLight(vW,R)*.05'})*F*gloss*2.; vec3 Hh=normalize(MOON-V); refl+=vec3(.2,.22,.25)*pow(max(dot(nn,Hh),0.),40.)*gloss; }
    vec3 col=alb*(amb(nn)*ao+lit(vW,nn)*mix(ao,1.,.45))*2.1+refl*mix(ao,1.,.5)+glow; gl_FragColor=vec4(fogged(col,vW),1.);
  }`
});

// the same stone for instanced statues
const stoneMaterial = cityMaterial.clone(); stoneMaterial.uniforms = U; stoneMaterial.vertexShader = WARP + `attribute vec4 info; varying vec3 vW, vN, vC; varying vec2 vU; flat varying vec4 vI; varying float vTop;
    void main(){ vec4 w=instanceMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(instanceMatrix)*normal); vC=color;
#ifdef USE_INSTANCING_COLOR
 if(color.r>.9&&color.b>.9) vC*=instanceColor;
#endif
 vU=uv; vI=info; vTop=info.z; gl_Position=projectionMatrix*viewMatrix*vec4(warpI(w.xyz,instanceMatrix[3].xyz,instanceMatrix[2].xyz),1.); }`;

// ---------- street ----------
// One mesh, three kinds of surface (kind): 0 roadway, 1 pavement, 2 kerb stone. Nothing on it is a picture that repeats:
// flags, setts, cracks, covers and drains are all dealt out by dice that depend on the place.
const streetMaterial = new THREE.ShaderMaterial({
  uniforms: Object.assign({}, U, { tLots: { value: null } }),
  vertexShader: WARP + `attribute float kind; varying vec3 vW; varying vec4 vR; varying float vK; uniform mat4 uRM; void main(){ vK=kind; vW=vec3(position.x,0.,position.z); vR=uRM*vec4(wFlat(vW),1.); vec3 p=warp0(position); if(wOff()) p.y=0.; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
  fragmentShader: GLSL + WARP_FN + `uniform sampler2D tR, tLots; varying vec3 vW; varying vec4 vR; varying float vK;
  #define VIS(s) (1.-smoothstep((s)*.22,(s)*.80,fp))
  float line(float x,float w){ float a=fwidth(x)+.001; return smoothstep(w+a,w-a*.2,abs(x)); }
  float band(float x,float w,float a){ return smoothstep(w+a,w-a*.4,abs(x)); }
  vec2 h2(vec2 p){ return vec2(h1(p+1.7),h1(p*1.3+9.2)); }
  // cracks: the seams between scattered points, broken up so that most of them stop somewhere
  float cracks(vec2 p){
#ifdef LITE
 return 1.;
#else
 vec2 i=floor(p), f=fract(p); float a=9., b=9.; for(int y=-1;y<2;y++) for(int x=-1;x<2;x++){ vec2 g=vec2(float(x),float(y)), o=g+h2(i+g)-f; float d=dot(o,o); if(d<a){ b=a; a=d; } else if(d<b) b=d; } return sqrt(b)-sqrt(a);
#endif
 }
  // an iron lid. p in metres from its middle; gives how much lid there is, and its own height pattern
  float lid(vec2 p, float r, float look, float fp, out float rim, out float pat){ float d=length(p), a=atan(p.y,p.x); rim=band(d-r,.028,fp); pat=look<.33?step(.5,fract(d*13.))*step(.25,fract(a*3.82)):look<.66?step(.42,fract((p.x+p.y)*9.))*step(.42,fract((p.x-p.y)*9.)):max(step(.55,fract(a*2.546+floor(d*9.)*.5)),step(.7,fract(d*9.))); pat=mix(.5,pat,VIS(.13)); return 1.-smoothstep(r-fp*.5,r+fp*.5,d); }
  void main(){ vec4 LA=landAll(vW.xz); if(LA.r<.5) discard; float mk=wM(vW.xz); if(vK<.5&&mk<-.06) discard;
    vec3 V=normalize(vW-uCam); vec2 q=mod(vW.xz+23.,46.), c=abs(q-23.), bk=floor((vW.xz+23.)/46.), e=min(q,46.-q); float pr=(LA.r-.5)*16., dist=distance(vW,uCam), near=smoothstep(70.,8.,dist/uDet), fa=length(dFdx(vW.xz)), fb=length(dFdy(vW.xz)), fp=mix(min(fa,fb),max(fa,fb),.6)/uDet;      // fp: metres of road under one pixel
    bool pave=vK>.5, stone=vK>1.5, prom=!pave&&pr<7.2; vec4 g1=rn(vW.xz*.31), g2=rn(vW.xz*.021); float bh=h1(bk+2.3);
    // u runs along the kerb, v across it; toKerb points from the houses to the road
    bool sx=c.x>c.y; vec2 dir=sx?vec2(sign(q.x-23.),0.):vec2(0.,sign(q.y-23.)); vec2 cn=max(c-14.4,0.); if(min(cn.x,cn.y)>0.) dir=normalize(cn)*sign(q-23.); float u=sx?vW.z:vW.x, side=dot(bk,vec2(7.,13.))+(sx?dir.x:dir.y+3.)*5.; vec2 toRoad=dir;
    float mid=min(e.x,e.y), al=e.x<e.y?q.y:q.x, far=max(e.x,e.y); vec2 sid=e.x<e.y?vec2(floor((vW.x+46.)/46.),bk.y+.5):vec2(bk.x+.5,floor((vW.z+46.)/46.)); float sh=h1(sid*1.7+3.), sh2=h1(sid*2.9+8.); bool cross=far<8.2; float wear=smoothstep(.3,.62,g1.r);
    // storm drains: two or three on each side of every street, never opposite each other. dr: metres along the kerb to the nearest
    float ds=9.6+floor(clamp((al-9.6)/9.2,0.,2.99))*9.2, dseed=ds+dot(sid,vec2(3.,5.))+(e.x<e.y?step(23.,q.x):step(23.,q.y))*31., dpos=ds+1.6+5.4*h1(vec2(dseed,4.1)), dr=al-dpos; bool dOn=!cross&&h1(vec2(dseed,8.8))>.14;
    vec3 alb, n=vec3(0.,1.,0.); vec2 nt=vec2(0.), flow=vec2(0.); float pud=0., gloss=1., ao=1., run_=0.;      // run_: moving water catching the light
    if(pave){
      // ---- pavement: courses of flags of random width and length, or poured concrete, or small setts; sunken, cracked, mended with tar
      float v=mk, kindP=h1(vec2(side,2.)), rowH=kindP<.30?.98:kindP<.62?.72:.52, jt=0., tone=.5, tilt1=0., tilt2=0., brk=0.; vec2 id;
      if(stone){ float L=1.15; float w=abs(fract(u/L)-.5)*L; id=vec2(floor(u/L),side); tone=h1(id); jt=band(.5*L-w,.016,fp); alb=vec3(.092,.090,.085)*(.62+.55*tone)*(.55+.7*g1.g); float chip=smoothstep(.58,.70,rn(vW.xz*1.7+tone).r); alb*=1.-.45*chip*VIS(.2); alb=mix(alb,vec3(.035),smoothstep(.55,.9,g2.g+.25*g1.r)*.5); alb=mix(alb,vec3(.150,.108,.028),step(.945,h1(vec2(side*.37,2.1)))*wear*.42); tilt1=(tone-.5)*.10; brk=chip*.6;      // granite kerb stones, some still with old yellow paint
      }
      else {
        float rj=v/rowH+.12*sin(u*.35+side), row=floor(rj), rf=abs(fract(rj)-.5)*rowH, L=rowH*(1.05+.9*h1(vec2(row,side+.3))), uu=u/L+h1(vec2(row,side))*7., iu=floor(uu), k0=.26*(h1(vec2(iu,row+side))-.5), k1=.26*(h1(vec2(iu+1.,row+side))-.5), fu=fract(uu); if(fu<k0) { iu-=1.; } else if(fu>1.+k1) iu+=1.;
        float ed=min(abs(fu-k0),abs(fu-1.-k1))*L; if(k0<0.) ed=min(ed,abs(fu-1.-k1)*L); id=vec2(iu,row+side*1.7); float s0=h1(id), s1=h1(id+5.1), s2=h1(id+8.7); tone=s0; float jw=.012+.020*s2*s2; jt=max(band(rowH*.5-rf,jw,fp),band(ed,jw,fp))*VIS(.45);
        vec3 base=kindP<.30?vec3(.076,.074,.069):kindP<.62?mix(vec3(.082,.074,.064),vec3(.064,.070,.076),s1):vec3(.064,.063,.061); alb=base*(.55+.75*s0)*(.55+.62*rn(vW.xz*.7+s1*9.).r+.22*texture(tN,vW.xz*2.3).b*VIS(.12));
        tilt1=(s1-.5)*.13; tilt2=(s2-.5)*.13; float sunk=step(.80,s1);      // here and there a flag has sunk and holds water
        // cracks: a broken flag has two or three across it, and finer ones run on over several flags
        vec2 jog=(rn(vW.xz*1.3).rg-.5)*.55+(texture(tN,vW.xz*4.1).gb-.5)*.10; float cr=cracks(vW.xz*(.8+s0*.8)+s1*7.+jog), cb=cracks(vW.xz*.36+3.+jog*.6), wob=rn(vW.xz*.9).g; brk=band(cr,.004+.020*smoothstep(.45,.75,rn(vW.xz*.8+4.).b),fp*1.2)*step(.52,s2)*VIS(.32)+band(cb,.010,fp*.5)*smoothstep(.42,.6,wob)*VIS(.32); alb*=1.-.72*min(brk,1.);
        float gone=step(.955,s0)*VIS(.6); alb=mix(alb,vec3(.026,.024,.021)*(.6+.9*g1.b),gone);      // one flag in twenty is missing: packed dirt
        float tar=smoothstep(.60,.66,rn(vW.xz*.075+side).r+.10*(g1.g-.5)); alb=mix(alb,vec3(.030,.030,.031)*(.6+.8*g1.r),tar*.85); jt*=1.-tar*.9;
        // grime: black along the walls, runs towards the kerb, grease, gum, moss in the joints
        float run=smoothstep(.45,.85,texture(tN,vec2(u*.23,v*.045+side)).r), foul=smoothstep(.35,.75,g2.r*.7+rn(vW.xz*.06+7.).g*.5); alb*=1.-.45*foul; alb*=1.-.35*run; alb*=mix(.50,1.,smoothstep(-4.3,-2.6,v)); alb*=1.-.45*step(.980,h1(floor(vW.xz*6.)))*VIS(.17); alb=mix(alb,vec3(.018,.026,.015),jt*smoothstep(.5,.7,g2.b)*.8);
        pud=smoothstep(.62,.74,uWet*.17+sunk*.16+rn(vW.xz*.11+3.).r*.72+(g1.g-.5)*.12)*(.45+.55*sunk); pud=max(pud,run*.35*uWet);
        // iron in the pavement: pairs of cellar shutters by the walls, barred light wells, small round lids over coal holes
        float cu=floor(u/7.7), r0=h1(vec2(cu,side)+2.2), pu=(cu+.25+.5*h1(vec2(cu,side)+6.))*7.7; vec2 w=vec2(u-pu,v+(r0<.34?2.9:r0<.52?3.1:1.55)); if(max(c.x,c.y)-18.5>-5.&&r0<.78&&min(cn.x,cn.y)<=0.){
          if(r0<.34){ vec2 hb=vec2(.95,.68), a=abs(w)-hb; float in_=1.-smoothstep(-fp*.5,fp*.5,max(a.x,a.y)), fr=band(max(a.x,a.y),.045,fp), lf=band(w.x,.014,fp), hg=step(abs(abs(w.y)-.42),.05)*step(abs(abs(w.x)-.88),.07), di=step(.62,fract((w.x+w.y)*8.))*step(.5,fract((w.x-w.y)*8.)); vec3 ir=vec3(.050,.054,.058)*(.55+.7*rn(vW.xz*.8).r)*mix(.9,.72+.65*di,VIS(.13)); ir=mix(ir,vec3(.105,.045,.018),smoothstep(.50,.72,rn(vW.xz*.45+5.).g)*.75); ir*=1.-.7*max(lf,hg*.6); alb=mix(alb,ir,in_); alb=mix(alb,vec3(.085,.085,.082),fr); alb*=1.-.55*band(max(a.x,a.y)-.06,.03,fp); gloss=mix(gloss,1.7,in_); jt*=1.-in_; brk*=1.-in_; pud*=1.-.6*in_; tilt1=mix(tilt1,(w.x>0.?.05:-.05),in_); nt+=in_*VIS(.13)*(di-.5)*.12; }
          else if(r0<.52){ vec2 a=abs(w)-vec2(1.25,.30); float in_=1.-smoothstep(-fp*.5,fp*.5,max(a.x,a.y)), bar=smoothstep(.20,.34,abs(fract(w.x*7.)-.5)); vec3 ir=mix(vec3(.004),vec3(.055,.057,.06),mix(.45,bar,VIS(.10))); ir+=vec3(.5,.24,.07)*(1.-bar)*step(.55,h1(vec2(cu,side)+13.))*.16; alb=mix(alb,ir,in_); alb=mix(alb,vec3(.09,.088,.083),band(max(a.x,a.y),.05,fp)); jt*=1.-in_; pud*=1.-in_; brk*=1.-in_; }
          else { float rim, pat, in_=lid(w,.24,h1(vec2(cu,side)+17.),fp,rim,pat); alb=mix(alb,vec3(.052,.054,.056)*(.6+.8*pat),in_); alb*=1.-.6*rim; jt*=1.-in_; brk*=1.-in_; gloss=mix(gloss,1.6,in_); } }
        alb*=1.-.70*jt; }
      if(!stone) alb*=1.-.28*smoothstep(-.42,-.36,mk)*step(mk,-.15);      // the back edge of the kerb stones
      nt+=vec2(tilt1,tilt2)+toRoad*.045+(g1.rb-.5)*.34*VIS(.8)*(1.-pud); nt*=1.-.8*pud;
    } else if(prom){ vec2 pc=vW.xz/vec2(1.3,.86); pc.x+=.5*mod(floor(pc.y),2.); vec2 id=floor(pc), f=abs(fract(pc)-.5)*vec2(1.3,.86), g=vec2(.65,.43)-f; float s0=h1(id); alb=vec3(.070,.068,.064)*(.6+.7*s0)*(.55+.7*g1.g)*(1.-.45*smoothstep(.35,.7,g2.r)); float cb=band(cracks(vW.xz*.7+2.),.02,fp)*smoothstep(.45,.6,g1.b); alb*=1.-.7*max(band(min(g.x,g.y),.016,fp)*VIS(.5),cb*VIS(.3)); nt=(h2(id)-.5)*.10+(g1.rb-.5)*.3*VIS(.8); pud=smoothstep(.62,.74,uWet*.15+g2.r+(g1.g-.5)*.16)*.7; }
    else {
      // ---- roadway
      bool cob=sh<.34&&!cross; vec4 pn=rn(vW.xz*.055+4.); alb=vec3(.030,.032,.035)*(.55+.9*mix(.5,g1.b,VIS(.8)))*(.6+.8*g2.g);
      if(cob){ vec2 cu=e.x<e.y?vW.zx:vW.xz; cu*=vec2(5.2,4.1); cu.y+=sin(cu.x*.21)*.25; float rw=floor(cu.x); cu.y+=mod(rw,2.)*.5; vec2 cf=fract(cu)-.5; float ct=h1(vec2(rw,floor(cu.y))), jd=smoothstep(.5,.34,length(max(abs(cf)-.18,0.))+.18); alb=vec3(.062,.060,.058)*mix(1.,.55+.9*ct,VIS(.34))*(.7+.6*g2.g)*mix(.78,mix(.32,1.,jd),VIS(.24))*mix(1.,.62+.76*rn(vW.xz*.13+2.).g,.8); nt+=(e.x<e.y?cf.yx:cf)*.35*VIS(.24)*(.6+.8*ct); }
      else { vec2 pc=vW.xz*vec2(.23,.19)+pn.rg*.8; float ph=h1(floor(pc)+sid); vec2 pe=abs(fract(pc)-.5); float patch_=step(.80,ph)*step(max(pe.x,pe.y),.42); alb*=mix(1.,.55+.35*h1(floor(pc)+1.),patch_*.9); alb*=1.-.35*patch_*smoothstep(.39,.42,max(pe.x,pe.y)); float cr=band(cracks(vW.xz*.42+pn.gb),.013,fp*.6)*smoothstep(.45,.6,pn.b); alb*=1.-.65*cr*VIS(.30);
        // what a street looks like from above: the seam down the middle, joints across it, trenches filled with darker tar, sealed cracks
        float jt=abs(fract(al/7.66+sh)-.5)*7.66, tr=h1(sid*5.3+floor(al/11.5)); alb*=1.-.42*line(jt,.035)*step(mid,8.)*VIS(.35); alb*=1.-.34*line(mid-3.72,.03)*VIS(.35); if(tr>.55){ float tx=abs(al-(floor(al/11.5)+.25+.5*fract(tr*7.))*11.5), in_=1.-smoothstep(.40-fp,.40+fp,tx), rim=line(tx-.42,.03); alb*=1.-(.38*in_+.30*rim)*step(mid,7.6); } vec2 wr=vW.xz*.16+pn.br*1.3; float sn=abs(texture(tN,wr*.37).g-.5); alb*=1.-.55*smoothstep(.010+fp*.02,.0,sn)*step(.5,sh2)*VIS(.5); }
      float track=smoothstep(.55,.0,abs(abs(mid-1.9)-.75)); alb*=1.-.30*track; alb*=1.+.16*smoothstep(.5,.0,abs(mid-1.9))*(1.-track); float oil=smoothstep(.66,.78,rn(vW.xz*.19+9.).g)*smoothstep(3.2,1.4,mid); alb*=1.-.5*oil;
      if(!cross&&!cob&&sh2>.4) alb=mix(alb,vec3(.3,.27,.2),line(mid-(sh2>.8?.12:0.),sh2>.8?.05:.09)*(sh2>.8?1.:smoothstep(.45-fp*.13,.45+fp*.13,fract(al/3.83)))*wear*.7);
      { float zb=step(4.6,far)*step(far,7.); float s=e.x<e.y?e.x:e.y; float z=smoothstep(-fp*.45,.05+fp*.45,abs(fract(s/1.1)-.5)-.24); float stp=line(far-8.1,.16)*step(0.,(q.x<23.?1.:-1.)*(q.y<23.?1.:-1.)*(e.x<e.y?1.:-1.))*step(mid,3.7); if(!cob) alb=mix(alb,vec3(.30,.29,.27),stp*wear*.7); if(mid<4.&&h1(sid*3.1+floor(al/23.)+1.)>.5) alb=mix(alb,vec3(.34,.33,.31),zb*z*wear*.65*smoothstep(.3,.55,rn(vW.xz*.3).g+.12)); }
      pud=smoothstep(.66,.76,uWet*.15+g2.r+(g1.g-.5)*.16);
      // manholes: three to a street, round ones of three patterns and square ones, each in a collar of fresh tar, water creeping in round the rim
      vec2 at=vec2(e.x<e.y?(q.x<23.?q.x:q.x-46.):(q.y<23.?q.y:q.y-46.),al); float seg=clamp(floor((al-8.5)/9.7),0.,2.); vec3 dc=vec3(h1(vec2(seg,2.)+sid),h1(vec2(seg,5.)+sid*1.3),h1(vec2(seg,9.)+sid*2.1)); vec2 ml=at-vec2((dc.x<.5?-1.:1.)*(.35+2.3*dc.y),8.5+(seg+.2+.6*dc.z)*9.7);
      if(dc.z<.86&&dot(ml,ml)<9.&&!cross){ float look=h1(vec2(seg,11.)+sid), rim, pat, in_, d=length(ml), col=1.; if(look<.72){ float r=look<.5?.40:.31; in_=lid(ml,r,fract(look*7.),fp,rim,pat); col=1.-smoothstep(r+.10,r+.16+fp,d+.05*g1.r); } else { vec2 a=abs(ml)-vec2(.44,.36); in_=1.-smoothstep(-fp*.5,fp*.5,max(a.x,a.y)); rim=max(band(max(a.x,a.y),.03,fp),band(ml.x,.015,fp)*in_); pat=mix(.5,step(.5,fract(ml.x*8.))*step(.5,fract(ml.y*8.)),VIS(.12)); d=max(a.x,a.y)+.40; col=1.-smoothstep(.13,.18+fp,max(a.x,a.y)); }
        alb=mix(alb,vec3(.017,.018,.019)*(.7+.6*g1.b),col); vec3 ir=vec3(.060,.062,.066)*(.62+.50*pat)*(1.-.6*band(d-.13,.014,fp))*(.7+.5*rn(vW.xz*.7).g); ir=mix(ir,vec3(.10,.045,.02),smoothstep(.55,.75,rn(vW.xz*.6+2.).r)*.5); alb=mix(alb,ir,in_); alb*=1.-.75*rim; gloss=mix(gloss,1.8,in_); nt+=in_*(pat-.5)*vec2(.16,-.12)*VIS(.12);
        // thin sheets of water run in from uphill and circle the rim before they drop
        float an=atan(ml.y,ml.x), w=smoothstep(2.3,.45,d)*(1.-in_), st=smoothstep(.50,.72,texture(tN,vec2(an*.9+d*.25,d*.35+uT*.30)).r); pud=max(pud*(1.-in_),w*st*uWet*1.1); float mr=texture(tN,vec2(an*1.4+d*.3,d*.9+uT*.75)).g; flow+=normalize(ml+1e-4)*(mr-.5)*w*st*.9; run_+=smoothstep(.56,.74,mr)*w*(.25+.75*st)*.8; }
      // the crown of the road sheds its water: broken sheets slide outwards and gather on the way
      { float lat=mk, t1=texture(tN,vec2(al*.16+sid.x*.3,mid*.10-uT*.085)).r, t2=texture(tN,vec2(al*.43+3.,mid*.21-uT*.17)).g, sheet=smoothstep(.56,.74,t1*.62+t2*.42)*smoothstep(.8,3.6,mid)*uRain; if(!cross){ pud=max(pud,sheet*.85); flow+=(e.x<e.y?vec2(sign(at.x),0.):vec2(0.,sign(at.x)))*(t2-.5)*sheet*.7; float t3=texture(tN,vec2(al*1.1,mid*.33-uT*.42)).b; run_+=smoothstep(.60,.78,t3*.6+t1*.45)*sheet*.35; } }
      // gutter: a channel of stone setts under the kerb. Water runs along it to the nearest drain, faster and deeper the closer it gets
      { float g=1.-smoothstep(.40-fp*.4,.40+fp*.4,mk); if(g>.001){ float sy=u*4.6, sc=floor(sy), sr=step(.20,mk), tn=h1(vec2(sc+sr*.5,side+sr)), jx=max(band(abs(fract(sy+sr*.5)-.5)*.217-.1085,.010,fp),band(mk-.20,.010,fp))*VIS(.2); vec3 gb=vec3(.070,.068,.064)*(.5+.7*tn)*(1.-.6*jx)*(.6+.6*g1.g)*mix(1.,.55,smoothstep(.4,.7,g2.g)); alb=mix(alb,gb,g); alb*=1.-.5*band(mk-.41,.018,fp);
          float sgn=dr>0.?-1.:1., nd=dOn?smoothstep(7.,.4,abs(dr)):.35, deep=smoothstep(.34+.05*g1.r,.05,mk)*(.55+.45*nd)*uWet*1.15; vec2 fu=vec2(u*.55-sgn*uT*(.55+.55*nd),mk*1.6); float w1=texture(tN,fu*vec2(.5,1.)).r, w2=texture(tN,fu*vec2(1.7,2.2)+.3).g, w3=texture(tN,vec2(u*.9-sgn*uT*1.6,mk*3.)).b; deep=clamp(deep,0.,1.); pud=max(pud*(1.-g),deep*g); vec2 al2=e.x<e.y?vec2(0.,1.):vec2(1.,0.); flow+=(al2*(w1-.5)*1.1+toRoad*(w2-.5)*1.3+al2*(w3-.5)*.8)*deep*g*(.6+.6*nd);
          float foam=smoothstep(.62,.80,w2*.6+w3*.5)*deep*g*nd; run_+=g*deep*(smoothstep(.53,.70,w1*.45+w3*.55)*(.45+.75*nd)+foam*.6); alb=mix(alb,vec3(.13,.14,.14),foam*.55); float leaf=step(.972,h1(floor(vec2(u*5.,mk*6.))))*g*VIS(.2); alb=mix(alb,mix(vec3(.05,.035,.02),vec3(.11,.11,.10),h1(floor(vec2(u*5.,3.)))),leaf*.8); }
        // the drain itself: an iron grate across the channel, black between its bars, water breaking over the edge
        if(dOn){ vec2 a=abs(vec2(dr,mk-.23))-vec2(.50,.205); float in_=1.-smoothstep(-fp*.5,fp*.5,max(a.x,a.y)), bar=smoothstep(.17,.30,abs(fract(dr*9.)-.5)), cb=step(abs(mk-.23),.022); float bb=mix(.55,max(bar,cb),VIS(.09)); alb=mix(alb,mix(vec3(.0015),vec3(.066,.069,.073)*(.6+.7*g1.g),bb),in_); alb=mix(alb,vec3(.075,.077,.08),band(max(a.x,a.y),.028,fp)); pud*=1.-in_*.85; gloss=mix(gloss,1.6*bb,in_); float spill=smoothstep(.40,.0,max(a.x,0.))*(1.-in_)*step(mk,.42); run_+=(spill*.55+in_*(1.-bb)*smoothstep(.36,.50,abs(dr))*1.1)*smoothstep(.42,.62,texture(tN,vec2(u*1.3+sign(dr)*uT*1.4,mk*2.7)).g)*uWet; flow*=1.+.8*spill; flow*=1.-.7*in_; ao*=1.-.5*in_*(1.-bb); } }
      ao*=mix(1.,.55,smoothstep(.30,0.,mk));
      nt+=(g1.rb-.5)*.3*(1.-pud)*VIS(.8);
    }
    // a black mouth in the kerb stone over every drain
    if(stone&&dOn&&abs(dr)<.44&&mk>-.02) { alb=vec3(.0015); gloss=0.; pud=0.; nt=vec2(0.); }
    float lot=texture(tLots,(floor((vW.xz+621.)/46.)+.5)/27.).r, od=length(max(c-16.,0.)); ao*=mix(1.,mix(.22,1.,smoothstep(0.,3.4,od)),lot);
#ifndef LITE
    if(uTexQ>1.5){ float k=smoothstep(22.,4.,dist)*(1.-pud*.8); if(k>0.){ vec4 m1=texture(tN,vW.xz*3.7), m2=texture(tN,vW.zx*11.3+.4); alb*=mix(1.,.56+.88*(m1.b*.5+m2.g*.5),k); nt+=(m1.rg-.5+(m2.br-.5)*.7)*.16*k; } }      // grit in the paving
#endif
    vec2 rg; drops(vW.xz,rg); rg*=near*uRain; alb*=mix(1.4,.8,uWet);
    n=normalize(vec3(rg.x*.3*pud+nt.x+flow.x*near*.42,1.,rg.y*.3*pud+nt.y+flow.y*near*.42)); if(stone&&mk>-.02) n=normalize(vec3(toRoad.x,.12,toRoad.y));
    float F=.03+.97*pow(1.-max(dot(-V,n),0.),5.); vec3 R=reflect(V,n); R.y=abs(R.y); vec3 rf=skyish(R);
    if(uRO>.01){ vec3 sk=rf; vec2 uv=vR.xy/vR.w+n.xz*vec2(.12,.2)*mix(1.,.3,smoothstep(5.,60.,dist)); float l=mix(3.4,.4,pud); rf=textureLod(tR,uv,l).rgb; if(pud<.9) rf=(rf+textureLod(tR,uv+vec2(0.,.03),l+.6).rgb+textureLod(tR,uv+vec2(0.,-.03),l+.6).rgb)/3.; rf=mix(sk,rf,uRO); }
    vec3 light=vec3(.0110,.0145,.0175)*(1.+uLift)+streetGlow(vW)*(.55+1.3*smoothstep(7.,0.,length(max(c-16.,0.))))+vec3(.150,.185,.235)*1.25*max(dot(n,KEY),0.)*moonSh(vW,vec3(0.,1.,0.))+lampLight(vW,n)*4.4+uFl*vec3(.35,.4,.5);
    vec3 col=alb*mix(1.,.4,pud)*light*2.*ao + rf*mix(.055+.8*F,.20+1.1*F,pud)*gloss*(.35+.75*uWet)*mix(ao,1.,.55)*(stone&&mk>-.02?.35:1.); run_*=smoothstep(60.,14.,dist)*uRain/(uRain+.15); col+=run_*(light*.085+rf*.55+skyish(vec3(0.,1.,0.))*.35);
    { float hgt=smoothstep(14.,55.,uCam.y); col=mix(col,(alb*light*2.*ao*min(.55+alb*26.,2.4)*1.30+rf*.10*pud),hgt*.8); }      // from high up the eye settles on the street itself: its stones, seams, patches and paint count for more, the shine for less
    gl_FragColor=vec4(fogged(col,vW),1.);
  }`
});

// ---------- the sea round the island ----------
// Eight real waves of different length and heading, whose height swells and dies in drifting groups, move the surface
// itself. Ripples, whitecaps, streaks and the wash on the sand lie on top. No wave length divides another and every
// noise is read twice at different angles, so the pattern never comes round again.
const SWELL = `
const vec4 SW[8]=vec4[8](vec4(.83,.56,73.,.62),vec4(.97,.24,47.3,.46),vec4(.55,.84,31.7,.34),vec4(.99,-.14,21.1,.24),vec4(.70,.71,14.3,.155),vec4(.26,.97,9.7,.10),vec4(.93,-.37,6.9,.066),vec4(.90,.44,4.7,.040));
vec2 swayed(vec2 p){ p+=vec2(sin(p.y*.0047+1.3)+.7*sin(p.x*.0061+p.y*.0029),sin(p.x*.0053+.4)+.7*sin(p.y*.0067-p.x*.0023))*26.; return p+vec2(sin(p.y*.0131+uT*.05)+.6*sin(p.y*.031-p.x*.011),sin(p.x*.0117-uT*.043)+.6*sin(p.x*.027+p.y*.013))*5.; }
float groups(vec2 p){ vec2 g=texture(tN,p*.00173+uT*vec2(.0011,.0007)).rg+texture(tN,mat2(.6,.8,-.8,.6)*p*.0041-uT*vec2(.0009,.0013)).gb; return clamp(g.x*1.25+g.y*.35-.32,.18,1.7); }
void swell(vec2 p0, float d, float calm, out vec3 D, out vec3 N, out float J){ D=vec3(0.); N=vec3(0.,1.,0.); vec2 p=swayed(p0); float g=groups(p0)*calm*uSea, jx=0.; for(int i=0;i<8;i++){ float l=SW[i].z, K=6.28319/l, a=SW[i].w*g*smoothstep(l*16.,l*6.,d*(i<2?.35:1.)); if(a<.002) continue; vec2 e=SW[i].xy; float f=K*dot(e,p)-sqrt(9.8*K)*uT+float(i)*2.4, s=sin(f), c=cos(f); float q=.95; D.xz+=e*a*q*c; D.y+=a*(s+.22*cos(2.*f+3.1416)*a*K*3.); N.xz-=e*K*a*c; jx+=K*a*q*s; } J=1.-jx; }
float surfAt(vec2 p, float off, out float ph){ float wob=texture(tN,p*.017).r*9.+texture(tN,p*.0061+uT*.004).g*7.; ph=fract((off+wob-4.)/14.+uT*.078); return smoothstep(.70,.95,ph)*smoothstep(1.,.965,ph)*smoothstep(34.,9.,off)*smoothstep(1.,5.,off)*(.35+1.1*texture(tN,p*.0093+uT*.006).b); }
`;
const SEAGL = SWELL + `uniform vec4 uHit[4];
vec3 seaCol(vec3 w, vec2 p, float near){ vec3 V=normalize(w-uCam); float d=distance(w,uCam), off=-landAll(p).g; vec3 D,N; float J; swell(p,d,smoothstep(1.,48.,off),D,N,J);
  mat2 R1=mat2(.8,.6,-.6,.8), R2=mat2(.28,.96,-.96,.28); vec2 dr=vec2(.62,.38)*uT, wp=p+D.xz*1.5; float m=smoothstep(.35,.65,texture(tN,p*.0037+.13).r);
  vec2 a=mix(texture(tN,wp*.027+dr*.021).rg,texture(tN,R1*wp*.0213-dr*.017).gb,m)-.5, b=mix(texture(tN,R2*wp*.091+dr*.043).gb,texture(tN,wp*.073+dr.yx*.051).rb,1.-m)-.5, c=texture(tN,R1*wp*.29+dr*.13).rg+texture(tN,wp*.37-dr.yx*.11).br-1.;
  float gst=smoothstep(.35,.75,texture(tN,p*.0052+uT*vec2(.006,.003)).r); vec2 s=(a*.75*smoothstep(1500.,120.,d)+b*(.55+.9*gst)*smoothstep(500.,40.,d)+c*(.3+.6*gst)*smoothstep(110.,8.,d))*(.20+.07*uSea);
  if(d<42.&&uRain>.02){ vec2 g; drops(p*1.3,g); s+=g*.05*uRain*smoothstep(42.,12.,d); }
  float ring=0.; for(int i=0;i<4;i++){ float t=uT-uHit[i].z; if(t<0.||t>7.) continue; vec2 q=p-uHit[i].xy; float l=length(q), r=t*2.6, k=exp(-abs(l-r)*1.6)*exp(-t*.6)*uHit[i].w; s+=q/(l+.1)*sin((l-r)*5.)*k*.30; ring+=k*(.4+texture(tN,p*.4).r)+exp(-l*l/(1.5+t*2.2))*exp(-t*.55)*uHit[i].w*smoothstep(.35,.7,rn(p*.7+t*.05).g); }
  N.xz*=1.-.62*smoothstep(160.,700.,d); vec3 n=normalize(vec3(N.x+s.x,1.,N.z+s.y)); float fc=max(dot(-V,n),0.), F=.02+.98*pow(max(1.-fc,0.),5.); F*=mix(1.,.62,smoothstep(150.,900.,d)); vec3 R=reflect(V,n); R.y=abs(R.y);
  float up=clamp(D.y*.55+.4,0.,1.4); vec3 deep=mix(vec3(.0016,.0052,.0072),vec3(.003,.0145,.0165),up*.7), k=deep+vec3(.004,.026,.027)*pow(clamp(dot(V,normalize(vec3(MOON.x,-.12,MOON.z)))*.5+.5,0.,1.),3.)*up*up*.9;                  // light coming through the crests
  k+=skyish(R)*F*1.2; { vec3 H=normalize(MOON-V); float hn=max(dot(n,H),0.), gl=pow(hn,mix(260.,60.,smoothstep(20.,500.,d))); k+=vec3(.42,.47,.50)*gl*(.35+2.2*smoothstep(.52,.8,texture(tN,p*.83+dr*.2).r))*.55; }            // a broken path of moonlight
  vec3 sh=vec3(0.); if(d<900.) for(int i=1;i<5;i++){ vec2 q=p+R.xz/max(R.y+.08,.12)*float(i)*9.; float l=step(.5,landAt(q)); if(l<.5) continue; vec4 z=rn(vec2(q.x*.043+q.y*.031,.3+float(i)*.17)); sh+=l*mix(vec3(.16,.27,.38),vec3(.46,.24,.09),step(.55,z.g))*pow(z.r,5.)*5./float(i); } k+=sh*F*near;            // shore lights drawn out over the swell
  if(d>1100.) return k;
  // whitecaps where the surface folds, torn into lace and dragged out downwind
  vec2 wd=vec2(.85,.53), st=vec2(dot(p,wd)*.05,dot(p,vec2(-wd.y,wd.x))*.23); float lace=rn(p*.21+D.xz*.05-dr*.012).r*.6+rn(R2*p*.53).g*.4, fold=smoothstep(.86,.48,J+(lace-.5)*.35), old=smoothstep(.60,.80,rn(st+uT*.004).g*.6+lace*.45)*groups(p*1.3+90.)*.33*(.35+uSea*.5);
  float foam=(fold*smoothstep(.34,.62,lace)*1.25+old*smoothstep(.40,.66,lace)*.55)*smoothstep(1000.,120.,d)+ring*1.4;
  if(off<70.&&near>.5){ float ph, crest=surfAt(p,off,ph); k=mix(k,vec3(.012,.026,.028)+k*.6,smoothstep(26.,1.,off)*.75); float wash=smoothstep(.40,.72,lace+ph*.22)*ph; float swash=smoothstep(5.5,.5,off+sin(uT*.55+texture(tN,p*.02).r*7.)*1.7)*(.3+.7*smoothstep(.36,.62,lace)); foam+=(crest*(.55+lace)+wash*.32*smoothstep(44.,8.,off))+swash; }
  foam=clamp(foam,0.,1.5); return mix(k,k*.4,min(foam,1.)*.5)+foam*(vec3(.040,.052,.058)+vec3(.055,.066,.080)*KEY.y+lampLight(w,vec3(0.,1.,0.))*.35+uFl*.25)*(.7+.6*lace); }`;
const seaMaterial = new THREE.ShaderMaterial({ uniforms: U, side: THREE.DoubleSide, vertexShader: WARP + 'uniform float uT, uSea; uniform vec3 uCam; uniform sampler2D tN, tLand; varying vec3 vW; varying vec2 vP;' + SWELL + 'void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xz; float off=-texture(tLand,(w.xz+702.)/1404.).g; if(max(abs(w.x),abs(w.z))>690.) off=200.; vec3 D,N; float J, ph; swell(w.xz,distance(w.xyz,uCam),smoothstep(1.,48.,off),D,N,J); w.xyz+=D; w.y+=surfAt(vP,off,ph)*.75; vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*vec4(warp(w.xyz),1.); }', fragmentShader: GLSL + 'uniform float uSea;' + SEAGL + 'varying vec3 vW; varying vec2 vP; void main(){ gl_FragColor=vec4(fogged(seaCol(vW,vP,1.),vW),1.); }' });
// rings of triangles round the camera: fine at his feet, wide at the horizon
function seaGeometry() { const NR = 150, NA = 200, p = [], ix = []; for (let i = 0; i <= NR; i++) { const r = i < 1 ? .5 : 1900 * Math.pow(i / NR, 3.1) + i * .35; for (let j = 0; j < NA; j++) { const a = (j + (i & 1) * .5) / NA * 6.283185; p.push(Math.cos(a) * r, 0, Math.sin(a) * r); if (i) { const e = (j + 1) % NA, A = (i - 1) * NA + j, B = (i - 1) * NA + e, C = i * NA + j, D = i * NA + e; if (i & 1) ix.push(A, B, C, B, D, C); else ix.push(A, D, C, A, B, D); } } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); return g; }

// ---------- open ground: wet sand, dry sand, dune grass, rock ----------
const landMaterial = new THREE.ShaderMaterial({ uniforms: U, vertexShader: WARP + 'varying vec3 vW, vN; void main(){ vW=position; vN=normal; gl_Position=projectionMatrix*viewMatrix*vec4(warp(position),1.); }',
  fragmentShader: GLSL + `uniform sampler2D tStone; varying vec3 vW, vN;
  void main(){ vec4 L=landAll(vW.xz); if(L.r>.5) discard; vec3 n=normalize(vN), V=normalize(vW-uCam); float d=distance(vW,uCam), near=smoothstep(80.,8.,d/uDet);
    vec4 a=rn(vW.xz*.021), b=rn(vW.xz*.13), c=rn(vW.xz*.9); vec2 sc=floor(vW.xz*11.), so=vec2(h1(sc+1.3),h1(sc+8.1))*.5+.25; float shell=step(.988,h1(sc))*smoothstep(.17,.08,length((fract(vW.xz*11.)-so)*vec2(1.,1.4)))*near;
    vec3 alb=vec3(.150,.135,.108)*(.55+.45*a.g+.3*c.r*near+.18*rn(vW.xz*.0047).r)*mix(vec3(1.),vec3(1.12,1.,.84),b.b)+shell*.10; float tide=smoothstep(.10,.0,abs(L.g-6.5-a.r*5.+b.g*2.)/4.); alb*=1.-.3*tide*c.g;
    float wetline=${SEA.toFixed(1)}+.75+.35*sin(uT*.55+a.r*9.)+(b.r-.5)*.6, wet=smoothstep(wetline+.35,wetline-.15,vW.y); alb*=mix(mix(1.,.72,uWet),.36,wet);
    float verge=smoothstep(.12,.46,L.r); alb*=1.-.3*verge; float rip=sin(dot(vW.xz,vec2(1.7,.9))+a.r*30.+b.g*7.)*(1.-wet); n=normalize(n+vec3((c.r-.5)*.5+rip*.10,0.,(c.b-.5)*.5+rip*.06)*near);
    vec3 light=vec3(.0110,.0145,.0175)*(1.+uLift)+streetGlow(vW)+vec3(.150,.185,.235)*max(dot(n,KEY),0.)*moonSh(vW,n)+lampLight(vW,n)+uFl*vec3(.35,.4,.5); vec3 col=alb*light*2.3;
    if(wet>.01){ vec3 q=normalize(vec3((c.r-.5)*.08,1.,(c.b-.5)*.08)); float F=.05+.95*pow(1.-max(dot(-V,q),0.),5.); col+=skyish(reflect(V,q))*F*wet*.9; }
    gl_FragColor=vec4(fogged(col,vW),1.); }` });

// ---------- storm sky ----------
const skyMaterial = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: Object.assign({ lift: { value: 0 }, uSpot: { value: Array.from({ length: SEARCH }, () => new THREE.Vector2(9e3, 0)) } }, U),
  vertexShader: 'varying vec3 d; void main(){ d=position/300.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: GLSL + `varying vec3 d; uniform float lift; uniform vec2 uSpot[${SEARCH}];
  // the face of the moon: a ball darker towards its rim, a few soft dark seas, a handful of faint craters and one with pale rays
  float moonFace(vec3 r){ vec3 U=normalize(cross(vec3(0.,1.,0.),MOON)), W=cross(MOON,U); vec2 q=vec2(dot(r,U),dot(r,W))/.0655; float l=dot(q,q); if(l>1.1) return 1.; float z=sqrt(max(0.,1.-l)); vec2 s=q*(1.+.25*l);
    float a=textureLod(tN,s*.105+vec2(.31,.62),1.).r*.62+textureLod(tN,s*.27+vec2(.07,.44),1.).g*.38, sea=smoothstep(.44,.62,a+.10*q.y-.05*q.x), f=1.12-.62*sea+.16*(textureLod(tN,s*.9+.2,0.).b-.5);
    vec3 C[6]=vec3[6](vec3(-.12,-.62,.105),vec3(.42,.18,.075),vec3(-.52,.12,.085),vec3(.16,.55,.065),vec3(.55,-.36,.07),vec3(-.30,-.22,.05)); for(int i=0;i<6;i++){ vec2 d=q-C[i].xy; float e=length(d)/C[i].z, w=(e-1.)*3.6, rim=exp(-w*w); f+=rim*(.13+.17*dot(d/(length(d)+1e-4),vec2(-.6,.8)))-.13*smoothstep(1.,.55,e); }
    { vec2 d=q-C[0].xy; float e=length(d), g=atan(d.y,d.x); f+=.16*exp(-e*2.6)*smoothstep(.35,.95,abs(sin(g*4.5+.6)))*smoothstep(.10,.2,e); } return max(.10,f)*(.50+.62*pow(z,.55))*.66; }
  float cl(vec2 p){ vec2 w=vec2(texture(tN,p*.35+uT*.0011).g,texture(tN,p*.35+.4-uT*.0009).r)-.5; p+=w*.24; float a=texture(tN,p*.5+uT*.0018).r*.55+texture(tN,p*1.3-uT*.0014).g*.27+texture(tN,p*3.1+uT*.003).r*.12+texture(tN,p*7.3).b*.06; return a; }
  void main(){ vec3 r=normalize(d); float y=max(r.y,0.); vec2 p=r.xz/(y+.16)*.42; float a=cl(p), b=cl(p+normalize(MOON.xz)*.035/(y+.3)), dn=smoothstep(.3,.72,a), rel=clamp((a-b)*5.+.5,0.,1.);
    float md=max(dot(r,MOON),0.), hz=smoothstep(.42,0.,y);
    float cr=texture(tN,p*2.3+vec2(uT*.0021,0.)).g-.5, lit=clamp(rel+cr*.55,0.,1.); vec3 dark=vec3(.0062,.0108,.0135), mid=vec3(.040,.060,.070); vec3 c=mix(mid,dark,dn)*(.22+1.75*lit*lit); c+=mix(vec3(.026,.041,.047),vec3(.010,.016,.019),dn)*hz*(.5+.9*lit)*(1.+lift);
    { float az=atan(r.z,r.x), am=smoothstep(.45,.75,texture(tN,vec2(az*.21,.37)).r)*smoothstep(.20,.0,y); c+=vec3(.052,.030,.012)*am*(.45+.8*lit); }      // sodium light of the town on the lowest clouds       // city glow under the cloud base
    float thin=1.-smoothstep(.36,.6,a); c+=vec3(.7,.72,.7)*(smoothstep(.99775,.99805,md)*moonFace(r)*(.30+thin)+(pow(md,110.)*.34+pow(md,22.)*.085)*(.10+thin)*(.35+1.3*lit));                                                      // moon behind the overcast
    vec2 g=r.xz/max(y,.02)*330.; for(int i=0;i<${SEARCH};i++){ float s=length(g-uSpot[i]); c+=vec3(.55,.62,.68)*exp(-s*s/900.)*(.25+dn)*.32*step(.05,y); }
    c+=uFl*vec3(.30,.35,.50)*(.2+rel)*(.35+dn)*(.10+1.9*pow(max(dot(r,uBolt),0.),7.)+.5*texture(tN,p*.12+floor(uT)*.17).r); c=mix(vec3(.0195,.0300,.0350)*(1.+uFl*4.),c,smoothstep(-.01,.15,y)); gl_FragColor=vec4(c,1.); }` });

const signMaterial = tex => new THREE.ShaderMaterial({ uniforms: Object.assign({ map: { value: tex } }, U),
  vertexShader: WARP + 'attribute vec4 info; varying vec2 vU; varying vec3 vW; flat varying float vS; void main(){ vU=uv; vW=position; vS=info.y; gl_Position=projectionMatrix*viewMatrix*vec4(warp(position),1.); }',
  fragmentShader: GLSL + 'uniform sampler2D map; varying vec2 vU; varying vec3 vW; flat varying float vS; void main(){ vec3 t=pow(texture(map,vU).rgb,vec3(2.2)); float k=h1(vec2(floor(uT*13.),vS*50.)); float f=vS>.72?(k<.16?.18:1.):1.; f*=.94+.06*sin(uT*50.+vS*20.); gl_FragColor=vec4(fogged(t*5.5*f+.003,vW),1.); }' });

// rain and dust: streaks follow their speed relative to the camera, so fast movement reads as fast
function streaks(n, box, fall, len, width, tint, alpha) {
  const p = new Float32Array(n * 6), e = new Float32Array(n * 2), s = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const x = Math.random() * box[0], y = Math.random() * box[1], z = Math.random() * box[2]; p.set([x, y, z, x, y, z], i * 6); e[i * 2 + 1] = 1; s[i * 2] = s[i * 2 + 1] = Math.random(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('e', new THREE.BufferAttribute(e, 1)); g.setAttribute('s', new THREE.BufferAttribute(s, 1));
  const rainy = fall[1] < -3, m = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: Object.assign({ t: { value: 0 }, cam: { value: new THREE.Vector3() } }, U),
    vertexShader: WARP + `attribute float e, s; uniform float t; uniform vec3 cam, uVel, uWind, uDrift; uniform float uRain; varying float a; varying vec3 w; void main(){ vec3 S=vec3(${box.map(v => v.toFixed(1))}); vec3 v=vec3(${fall.map(x => x.toFixed(2))})*(.8+s*.4); vec3 dr=${fall[1] > -3 ? 'vec3(sin(t*.7+s*40.),cos(t*.5+s*70.),sin(t*.6+s*20.))*.6' : 'vec3(0.)'}; vec3 p=mod(position+v*t+uDrift*(.8+s*.3)+dr-cam,S)-S*.5; v+=uWind; float d=length(p); p+=cam; vec3 rel=v-uVel; ${rainy ? 'float on=smoothstep(s,s+.06,uRain*1.06);' : 'float on=1.;'} p-=e*(rel*${len.toFixed(4)}+vec3(0.,.02,0.)); w=p; a=on*(1.-e*.85)*smoothstep(S.x*.5,S.x*.2,d)*smoothstep(.5,1.6,d); gl_Position=projectionMatrix*viewMatrix*vec4(warp(p),1.); }`,
    fragmentShader: GLSL + `varying float a; varying vec3 w; void main(){ vec3 c=vec3(${tint})+lampLight(w,vec3(0.,1.,0.))*.9; gl_FragColor=vec4(c*a*${alpha.toFixed(3)},1.); }` })); m.frustumCulled = false; m.renderOrder = 3; return m;
}

// a small lit set, blurred into an environment map so armour and cloth have something to reflect
function makeEnvironment(renderer) {
  const s = new THREE.Scene(), add = (c, k, x, y, z, w, h, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), Object.assign(new THREE.MeshBasicMaterial({ color: new THREE.Color(...c).multiplyScalar(k), side: THREE.DoubleSide }), { customProgramCacheKey: () => 'room' })); m.position.set(x, y, z); s.add(m); };
  add([.05, .062, .08], 1, 0, 0, 0, 60, 60, 60); add([.02, .017, .016], 1, 0, -12, 0, 58, 1, 58); add([.55, .68, .85], 5, 10, 20, -20, 12, 5, 2); add([1, .42, .14], 9, -24, -3, 8, 1, 5, 9); add([1, .42, .14], 7, 24, -4, -6, 1, 4, 7); add([.15, .8, .85], 5, 12, 3, 26, 9, 2, 1); add([1, .16, .25], 5, -14, 5, -26, 7, 2, 1); add([.4, .5, .65], 1.6, 0, 28, 6, 24, 1, 14);
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, .02).texture; p.dispose(); return t;
}
