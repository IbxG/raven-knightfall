// Menu music: an original slow lofi loop, played live by the browser. Soft electric piano, round bass,
// lazy drums, tape wobble and record crackle. It fades out when the game begins.
'use strict';

function makeMenuMusic(getAudio) {
  const BPM = 71, S = 60 / BPM / 4, CH = [[50, 53, 57, 60, 64], [43, 53, 57, 59, 64], [48, 52, 55, 59, 62], [45, 52, 55, 60, 62], [41, 52, 57, 60, 67], [40, 50, 55, 59, 62], [45, 49, 55, 58, 64], [50, 53, 57, 60, 64]], TUNE = [76, , , 72, , 74, , , 69, , , , 67, , 69, , , , 72, , , 71, , 67, , , 64, , , , , ,], hz = n => 440 * Math.pow(2, (n - 69) / 12);
  let on = false, bus = null, tape = null, wob = null, next = 0, beat = 0, timer = 0, noise = null, A = null;
  function setup() {
    const { ac, out } = A; bus = ac.createGain(); bus.gain.value = 0; tape = ac.createBiquadFilter(); tape.type = 'lowpass'; tape.frequency.value = 2300; tape.Q.value = .4; const lo = ac.createBiquadFilter(); lo.type = 'highpass'; lo.frequency.value = 45; tape.connect(lo); lo.connect(bus); bus.connect(out); wob = ac.createOscillator(); wob.frequency.value = .43; const w = ac.createGain(); w.gain.value = 7; wob.connect(w); wob.start(); wob.depth = w;
    noise = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * .012; for (let k = 0; k < 90; k++) { const p = Math.random() * (d.length - 60) | 0, g = .1 + Math.random() ** 3 * .6; for (let i = 0; i < 40; i++) d[p + i] += (Math.random() * 2 - 1) * g * Math.exp(-i / 7); }
    const s = ac.createBufferSource(), v = ac.createGain(); s.buffer = noise; s.loop = true; v.gain.value = .16; s.connect(v); v.connect(lo); s.start(); setup.src = s;
  }
  const env = (t, g, a, len) => { const v = A.ac.createGain(); v.gain.setValueAtTime(.0001, t); v.gain.linearRampToValueAtTime(g, t + a); v.gain.exponentialRampToValueAtTime(.0004, t + len); v.connect(tape); return v; };
  function key(n, t, g, len) { const v = env(t, g, .012, len), o = A.ac.createOscillator(), h = A.ac.createOscillator(), hv = A.ac.createGain(); o.type = 'triangle'; h.type = 'sine'; o.frequency.value = hz(n); h.frequency.value = hz(n) * 4.01; hv.gain.setValueAtTime(g * .3, t); hv.gain.exponentialRampToValueAtTime(.0004, t + .25); wob.depth.connect(o.detune); o.connect(v); h.connect(hv); hv.connect(tape); for (const q of [o, h]) { q.start(t); q.stop(t + len + .05); } }
  function low(n, t) { const v = env(t, .3, .02, S * 6), o = A.ac.createOscillator(); o.frequency.value = hz(n - 12); o.connect(v); o.start(t); o.stop(t + S * 6.2); }
  function hitN(t, f, q, g, len) { const s = A.ac.createBufferSource(), b = A.ac.createBiquadFilter(), v = env(t, g, .002, len); s.buffer = noise; s.playbackRate.value = 1; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; const boost = A.ac.createGain(); boost.gain.value = 26; s.connect(b); b.connect(boost); boost.connect(v); s.start(t, Math.random() * 3); s.stop(t + len + .02); }
  function kick(t) { const v = env(t, .5, .003, .24), o = A.ac.createOscillator(); o.frequency.setValueAtTime(118, t); o.frequency.exponentialRampToValueAtTime(42, t + .11); o.connect(v); o.start(t); o.stop(t + .27); }
  function tick() {
    if (!on) return; const now = A.ac.currentTime; if (next < now) next = now + .05;
    while (next < now + .35) { const s = beat % 16, bar = (beat >> 4) % 8, c = CH[bar], sw = s % 2 ? S * .24 : 0, t = next + sw + Math.random() * .009; if (s === 0) c.slice(1).forEach((n, i) => key(n, t + i * .021, .075, S * 15)); if (s === 10) c.slice(2).forEach((n, i) => key(n, t + i * .012, .038, S * 5)); if (s === 0 || s === 7 || s === 10) low(c[0], t); if (beat >= 32) { if (s === 0 || s === 7 || (s === 10 && bar % 2)) kick(t); if (s === 4 || s === 12) hitN(t + .012, 1700, .7, .34, .15); if (s % 2 === 0) hitN(t, 7200, 1.2, s % 4 ? .1 : .055, .045); } const m = TUNE[beat % 32]; if (m && beat % 128 >= 64) key(m, t + .02, .06, S * 7); next += S; beat++; }
  }
  return {
    get playing() { return on; },
    start() { if (on) return; A = getAudio(); if (!A) return; if (!bus) setup(); on = true; beat = 0; next = 0; const g = bus.gain, t = A.ac.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(Math.max(.0001, g.value), t); g.linearRampToValueAtTime(.85, t + 2.2); clearInterval(timer); timer = setInterval(tick, 90); tick(); },
    stop(sec = 3.5) { if (!on) return; const g = bus.gain, t = A.ac.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(.0001, t + sec); setTimeout(() => { on = false; clearInterval(timer); }, sec * 1000); }
  };
}
