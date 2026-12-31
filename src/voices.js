// Voices: short spoken lines for the crew, each with a subtitle. The browser's own English voice speaks
// them when it has one. Without one, a muffled mumble is synthesised so there is always a voice in the mask.
'use strict';

const BARKS = {
  idle: ['Cold enough to crack stone tonight.', 'You hear what happened on Cooper Street?', 'Boss says keep the lamps dead. So we keep them dead.', 'My boots have been wet since Tuesday.', 'If I see one more statue looking at me, I swear.', 'Shift ends when the Damper says it ends.', 'They say he climbs like a spider. A spider in a tin suit.', 'Who parks like that? Oh. We did.'],
  hear: ['What was that?', 'Somebody there?', 'Hold on. I heard something.', 'Check that corner.'],
  spot: ['It is him! The Raven!', 'There! Get him!', 'Put his light out!', 'He is right here! Move, move!'],
  body: ['Man down! Eyes up!', 'He got one of ours!', 'Check the beams. Check everything!'],
  lost: ['Where did he go?', 'He was just here.', 'Spread out. Find him.'],
  swing: ['Come here!', 'Hold still!', 'Snuff him!', 'Mine!'],
  shoot: ['I have a shot!', 'Clear the line!', 'Got you now!'],
  hurt: ['Argh!', 'My ribs!', 'Lucky hit!'],
  last: ['No. No, stay back!', 'Just me, then. Great.', 'I am not paid enough for this!'],
  boss: ['Every flame goes out in the end.', 'You bring one lamp to a city of rain?', 'I put out the sun if they pay me.', 'Down in the dark with you!']
};

function makeVoices(getAudio, show, options) {
  const synth = window.speechSynthesis, used = {}; let voices = [], quiet = 0, busy = 0;
  const learn = () => { try { voices = synth.getVoices().filter(v => /^en/i.test(v.lang)); } catch { voices = []; } }; if (synth) { learn(); try { synth.addEventListener('voiceschanged', learn); } catch {} }
  function mumble(text, pitch, gain) {             // buzz through two moving vowel filters, muffled by cloth
    const A = getAudio(); if (!A) return; const { ac, out } = A, n = Math.min(12, Math.max(2, Math.round(text.length / 4.2))), t0 = ac.currentTime + .02, o = ac.createOscillator(), mix = ac.createGain(), low = ac.createBiquadFilter(), V = [[700, 1150], [450, 1800], [320, 2200], [480, 900], [340, 780], [600, 1500]]; o.type = 'sawtooth'; low.type = 'lowpass'; low.frequency.value = 1500; mix.gain.value = 0; const f = [0, 1].map(i => { const b = ac.createBiquadFilter(); b.type = 'bandpass'; b.Q.value = 6 + i * 3; o.connect(b); b.connect(mix); return b; }); mix.connect(low); low.connect(out); const L = .135;
    for (let i = 0; i < n; i++) { const t = t0 + i * L + Math.random() * .02, v = V[Math.random() * V.length | 0]; o.frequency.setTargetAtTime(pitch * (1 + (Math.random() - .5) * .22 - i / n * .12), t, .03); f[0].frequency.setTargetAtTime(v[0], t, .025); f[1].frequency.setTargetAtTime(v[1], t, .025); mix.gain.setTargetAtTime(gain * (i % 4 === 3 ? .5 : 1), t, .015); mix.gain.setTargetAtTime(gain * .12, t + L * .7, .02); } mix.gain.setTargetAtTime(0, t0 + n * L, .03); o.start(t0); o.stop(t0 + n * L + .3);
  }
  return {
    step(dt) { quiet -= dt; busy -= dt; },
    hush() { if (synth) try { synth.cancel(); } catch {} },
    say(e, kind, near, force) {
      if (near > 34 || (busy > 0 && !force) || (quiet > 0 && !force && kind !== 'spot')) return; const L = BARKS[kind], k = used[kind] = ((used[kind] ?? (Math.random() * L.length | 0)) + 1) % L.length, text = L[k], vol = Math.max(.08, 1 - near / 36) * options.volume; busy = .8 + text.length * .062; quiet = busy + (kind === 'idle' ? 9 : 1.4); if (e.pitch === undefined) e.pitch = Math.random();
      show(e.type === 'boss' ? 'The Damper' : e.type === 'gunner' ? 'Rifleman' : e.type === 'brute' ? 'Bruiser' : e.type === 'cutter' ? 'Cutter' : 'Snuffer', text, busy);
      if (options.voices && voices.length && vol > .02) { try { const u = new SpeechSynthesisUtterance(text); u.voice = voices[Math.floor(e.pitch * voices.length)]; u.pitch = e.type === 'boss' ? .1 : e.type === 'brute' ? .3 : .55 + e.pitch * .4; u.rate = kind === 'idle' ? .98 : 1.18; u.volume = Math.min(1, vol); synth.cancel(); synth.speak(u); return; } catch {} } if (options.voices) mumble(text, (e.type === 'boss' ? 62 : e.type === 'brute' ? 76 : 96) + e.pitch * 40, vol * 1.5);
    }
  };
}
