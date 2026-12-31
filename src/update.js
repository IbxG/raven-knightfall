// Updates. The page knows the version it was built with (GAME.version, written into index.html by build.mjs). version.json on the server
// always names the newest one. It is asked for on load and each time the player comes back to the menu, never from the cache.
// All that happens is that a button appears on the menu: the page reloads only when the player presses it.
'use strict';

const newer = (a, b) => { const A = String(a).split('.').map(Number), B = String(b).split('.').map(Number); if (A.concat(B).some(Number.isNaN)) return false; for (let i = 0; i < Math.max(A.length, B.length); i++) if ((A[i] || 0) !== (B[i] || 0)) return (A[i] || 0) > (B[i] || 0); return false; };
function makeUpdates(button, reload) {
  let last = -1e9, busy = false; button.onclick = reload;
  async function check() {
    if (busy || performance.now() - last < 15000 || !button.hidden) return; busy = true; last = performance.now();
    try { const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' }); if (r.ok) { const d = await r.json(); if (newer(d.version, GAME.version)) { button.textContent = 'Update available: ' + d.version; button.hidden = false; } } } catch {}      // offline, or no such file: play on
    busy = false;
  }
  return { check };
}
// The "What's new" page, from CHANGELOG.md (build.mjs turns it into GAME.news)
function newsPage(box) {
  box.textContent = ''; const el = (t, s) => { const e = document.createElement(t); e.textContent = s; return e; };
  for (const n of GAME.news || []) { const a = document.createElement('article'); a.append(el('h3', n.version)); if (n.date) a.append(el('time', n.date)); const u = document.createElement('ul'); for (const s of n.items) u.append(el('li', s)); a.append(u); box.append(a); } if (!box.firstChild) box.append(el('p', 'Nothing to report yet.'));
}
