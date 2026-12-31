// Saves: progress and settings in localStorage. Loaded first, because the choice of build (land.js) already reads the settings.
//   progress  raven-knightfall-save           what he plays with now, written all the time
//             raven-knightfall-save-backup    the last save that was read without trouble, one start old
//             raven-knightfall-save-damaged   a save that could not be read, kept untouched so nothing is ever thrown away
//   Every save carries a version number (v). To change the shape of a save: raise SAVE_VERSION and add ONE step to MIGRATE.
//   Never edit an old step: somebody out there still has that save.
'use strict';

const SAVE_VERSION = 2, SAVE_KEY = 'raven-knightfall-save', OLD_KEY = 'lamplighter-save-1';
const MIGRATE = {
  // 1 -> 2: saves from before version numbers. The city moved its lost lamps, skill points became XP, health got a second tier
  1: s => { if (s.city !== 7) { s.lamps = []; s.city = 7; } if (s.points > 0) { s.bank = (s.bank || 0) + s.points * 250; s.points = 0; } if (s.up && s.up.hp === 1 && !s.tiers) s.up.hp = 2; s.tiers = 1; }
};
const SAVES = (() => {
  const get = k => { try { return localStorage.getItem(k); } catch { return null; } }, put = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); return true; } catch { return false; } };
  const fresh = () => ({ v: SAVE_VERSION, step: 0, xp: 0, points: 0, up: {}, lamps: [], time: 0, best: 0, kos: 0, city: 7, bank: 0, tiers: 1 });
  const num = (v, hi = 1e9) => Number.isFinite(+v) ? Math.max(0, Math.min(hi, +v)) : 0, plain = o => !!o && typeof o === 'object' && !Array.isArray(o);
  // text -> a save that is safe to play with, or null. A save from a NEWER game (after a roll-back) keeps its number and every field
  // this version does not know, so going forward again loses nothing
  function read(text) {
    let s; try { s = JSON.parse(text); } catch { return null; } if (!plain(s) || !('step' in s || 'xp' in s)) return null;
    s.v = Math.max(1, Math.floor(num(s.v)) || 1); if (!plain(s.up)) s.up = {}; if (!Array.isArray(s.lamps)) s.lamps = [];
    try { while (s.v < SAVE_VERSION) { MIGRATE[s.v](s); s.v++; } } catch { return null; }
    s = Object.assign(fresh(), s); for (const k of ['xp', 'time', 'best', 'kos', 'bank', 'points']) s[k] = num(s[k]); s.step = Math.floor(num(s.step, 999));
    const up = {}; for (const k in s.up) { const l = Math.floor(num(s.up[k], 9)); if (l) up[k] = l; } s.up = up; s.lamps = [...new Set(s.lamps.filter(i => Number.isInteger(i) && i >= 0 && i < 1e4))]; return s;
  }
  function load() {      // { save, note }: note tells the player when something had to be repaired
    const main = get(SAVE_KEY); let broken = false;
    if (main !== null) { const s = read(main); if (s) { put(SAVE_KEY + '-backup', JSON.stringify(s)); return { save: s, note: '' }; } broken = true; put(SAVE_KEY + '-damaged', main); }
    for (const k of [SAVE_KEY + '-backup', OLD_KEY]) { const t = get(k), s = t !== null && read(t); if (s) { if (broken || k === OLD_KEY) put(SAVE_KEY, JSON.stringify(s)); return { save: s, note: broken ? 'Your save was damaged. An earlier copy has been restored' : '' }; } }
    return { save: fresh(), note: broken ? 'Your save could not be read, so this is a new start. The old file has been kept' : '' };
  }
  const write = s => put(SAVE_KEY, JSON.stringify(s));
  // settings: only values of the expected kind are taken over
  function options(def) { let o = null; try { o = JSON.parse(get('lamplighter-options-1') || '{}'); } catch {} const r = Object.assign({}, def); if (plain(o)) for (const k in def) if (o[k] !== undefined && typeof o[k] === typeof def[k] && !(typeof o[k] === 'number' && !Number.isFinite(o[k])) && (typeof def[k] !== 'object' || plain(o[k]))) r[k] = o[k]; return r; }
  // progress as a line of text, to carry it to another browser or another web address
  const HEAD = 'RAVEN1.', give = s => HEAD + btoa(unescape(encodeURIComponent(JSON.stringify(s)))), take = t => { t = String(t).trim(); if (!t.startsWith(HEAD)) return null; try { return read(decodeURIComponent(escape(atob(t.slice(HEAD.length))))); } catch { return null; } };
  return { fresh, read, load, write, options, give, take };
})();
