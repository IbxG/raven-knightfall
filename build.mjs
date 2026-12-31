// Makes the website: src/ -> dist/. No packages needed, only Node 18 or newer.   node build.mjs [--plain]
//   every file except the page itself gets a fingerprint in its name (a/cars.3f9a2b1c.js), so browsers may keep it for good
//   and still never mix two versions. index.html carries the list of names, the version and the news.
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, copyFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, extname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url)), SRC = join(root, 'src'), OUT = join(root, 'dist'), plain = process.argv.includes('--plain'), stop = m => { console.error('\nBUILD STOPPED: ' + m + '\n'); process.exit(1); };
const { version } = JSON.parse(readFileSync(join(root, 'version.json'), 'utf8')); if (!/^\d+\.\d+\.\d+$/.test(version || '')) stop('version.json must look like { "version": "1.2.3" }');

// the news page
const news = []; for (const line of readFileSync(join(root, 'CHANGELOG.md'), 'utf8').split(/\r?\n/)) { const h = line.match(/^##\s+v?(\d+\.\d+\.\d+)(?:\s*[-–]\s*(.+))?/); if (h) news.push({ version: h[1], date: (h[2] || '').trim(), items: [] }); else if (/^- /.test(line) && news.length) news[news.length - 1].items.push(line.slice(2).trim()); else if (/^ {2}\S/.test(line) && news.length && news[news.length - 1].items.length) news[news.length - 1].items[news[news.length - 1].items.length - 1] += ' ' + line.trim(); }
if (!news.length || news[0].version !== version) stop(`version.json says ${version}, but the newest entry in CHANGELOG.md is ${news[0] ? news[0].version : 'missing'}. Add a "## ${version} - date" entry at the top.`);

// the address, for the picture that chat apps and social sites show. SITE_URL wins; on Cloudflare Pages it is worked out
const cf = process.env.CF_PAGES_URL, main = (process.env.CF_PAGES_BRANCH || '') === 'main', site = (process.env.SITE_URL || (cf ? main ? cf.replace(/^https:\/\/[^.]+\./, 'https://') : cf : '')).replace(/\/+$/, '');

const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => e.name.startsWith('.') ? [] : e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]), KEEP = new Set(['index.html', 'favicon.svg', 'icon-32.png', 'icon-180.png', 'icon-512.png', 'preview.jpg', 'site.webmanifest', '404.html']);      // these need a fixed name
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true }); const files = {}, all = walk(SRC).map(f => relative(SRC, f).split('\\').join('/')).sort(); let bytes = 0, most = ['', 0];
for (const f of all) { const data = readFileSync(join(SRC, f)); bytes += data.length; if (data.length > most[1]) most = [f, data.length]; if (data.length > 25 * 1024 * 1024) stop(`${f} is larger than 25 MiB, Cloudflare Pages will refuse it`); if (f === 'index.html' || f === 'guide/index.html') continue; let to = f; if (!KEEP.has(f) && !f.startsWith('guide/') && !plain) { const x = extname(f); to = `a/${f.slice(0, -x.length)}.${createHash('sha256').update(data).digest('hex').slice(0, 10)}${x}`; files[f] = to; } mkdirSync(dirname(join(OUT, to)), { recursive: true }); writeFileSync(join(OUT, to), data); }
if (all.length > 19000) stop('more than 19,000 files; the limit on the free plan is 20,000');

// the page: put in names, version, news and address. A name that does not exist, or differs only in upper and lower case, stops the build
let html = readFileSync(join(SRC, 'index.html'), 'utf8'); const known = new Set(all), check = p => { if (!known.has(p)) { const near = all.find(f => f.toLowerCase() === p.toLowerCase()); stop(`index.html asks for "${p}", which does not exist${near ? `. Did you mean "${near}"? Upper and lower case must match` : ''}`); } return files[p] || p; };
html = html.replace(/(<script src=")([^"]+)(")/g, (_, a, p, c) => a + check(p) + c).replace(/url\((fonts\/[^)]+)\)/g, (_, p) => `url(${check(p)})`).replace(/(<link [^>]*href=")([^":]+)(")/g, (_, a, p, c) => a + check(p) + c);
const mark = "window.GAME = { version: 'dev', news: [], files: {} };"; if (!html.includes(mark)) stop('the GAME line in index.html has changed'); html = html.replace(mark, () => 'window.GAME = ' + JSON.stringify({ version, news, files: Object.fromEntries(Object.entries(files).filter(([f]) => !/\.(js|txt|woff2)$/.test(f))) }).replace(/</g, '\\u003c') + ';');
const stamp = (t, at) => t.replace('<!--CANON-->', site ? `<link rel="canonical" href="${site}${at}">` : '').split('%SITE%').join(site).split('%VERSION%').join(version); html = stamp(html, '/'); if (/(src|href)="https?:\/\/|url\(["']?https?:|@import/.test(html.replace(/<meta[^>]*>|<link rel="canonical"[^>]*>/g, ''))) stop('index.html loads something from another website; everything must be local'); for (const f of all) if (f.endsWith('.js') && !f.startsWith('vendor/')) { const t = readFileSync(join(SRC, f), 'utf8'), m = t.match(/https?:\/\/(?!www\.w3\.org)[^\s'"`]+/); if (m) stop(`${f} mentions ${m[0]}; everything must be local`); const bare = t.match(/(?:fetch|load)\(\s*['"`](?:autos|men|sfx|raven)[^'"`]*/); if (bare) stop(`${f}: write asset(...) around the file name in  ${bare[0]}  or the published game will not find it`); }
writeFileSync(join(OUT, 'index.html'), html); writeFileSync(join(OUT, 'version.json'), JSON.stringify({ version }) + '\n');

// the guide: ordinary text that search engines can read; its pictures keep their names. Then the two files search engines ask for
let guide = readFileSync(join(SRC, 'guide/index.html'), 'utf8').replace(/url\(\.\.\/(fonts\/[^)]+)\)/g, (_, p) => `url(../${check(p)})`); for (const [, p] of guide.matchAll(/<img [^>]*src="([^"]+)"/g)) check('guide/' + p);
writeFileSync(join(OUT, 'guide/index.html'), stamp(guide, '/guide/'));
const day = /^\d{4}-\d\d-\d\d$/.test(news[0].date) ? `<lastmod>${news[0].date}</lastmod>` : '';
writeFileSync(join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\n${site ? `\nSitemap: ${site}/sitemap.xml\n` : ''}`);
if (site) writeFileSync(join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['/', '/guide/'].map(u => `  <url><loc>${site}${u}</loc>${day}</url>`).join('\n')}\n</urlset>\n`);

// what Cloudflare tells browsers: ask again for the page and the version each time, keep fingerprinted files for a year
writeFileSync(join(OUT, '_headers'), `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
/
  Cache-Control: no-cache
/index.html
  Cache-Control: no-cache
/version.json
  Cache-Control: no-cache
${plain ? '' : `/a/*
  Cache-Control: public, max-age=31536000, immutable
`}`);
console.log(`Raven Knightfall ${version}: ${walk(OUT).length} files, ${(bytes / 1048576).toFixed(1)} MiB, largest ${most[0]} (${(most[1] / 1048576).toFixed(1)} MiB)${site ? ', for ' + site : ''} -> dist/`);
