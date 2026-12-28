#!/usr/bin/env node
// Baut das Dashboard nach docs/ (GitHub Pages: main, /docs). Seit S3.4/S3.5 (13.11.2026):
//  - esbuild bündelt web/app.js mit Code-Splitting: jede Ansicht (Disposition, Bericht, Prognose, Spots, Ströme, Vergleich, Abdeckung,
//    Status) ist ein eigener Teil, den app.js per import() nachlädt; lib/ wird mitgebündelt (web/ importiert ./pulse-*.js → lib/).
//  - Wörterbuch je Sprache und Bereich: docs/i18n/<de|en>/<Bereich>.json aus web/i18n-dict.js (Bereiche: web/i18n-areas.js; Schlüssel,
//    die Startmodule wörtlich benutzen, kommen nach core).
//  - Prognose-Engine unverändert nach docs/engine/ (Download „Algorithmus herunterladen“ in der Prognose).
//  - Bericht der Größen je Ansicht (gzip) mit Budget: node scripts/build-web.mjs --budget (Exit 1 bei Überschreitung).
import { mkdir, writeFile, readFile, readdir, rm, cp } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { createRequire } from 'node:module';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname), out = path.join(ROOT, 'docs');
const v = Date.now().toString(36);
const require = createRequire(import.meta.url);
let esbuild; try { esbuild = require('esbuild'); } catch { console.error('[web] esbuild fehlt: npm ci (devDependencies)'); process.exit(2); }

// 1. alte Ausgabe weg (nur, was der Build erzeugt; vendor/ bleibt)
await mkdir(out, { recursive: true });
for (const f of await readdir(out)) if (f.endsWith('.js') || f.endsWith('.js.map')) await rm(path.join(out, f));
for (const d of ['js', 'i18n', 'engine']) await rm(path.join(out, d), { recursive: true, force: true });

// 2. Bündeln mit Splitting; web/ importiert lib-Dateien als ./pulse-*.js (wie früher in docs/ nebeneinander)
const libResolve = { name: 'lib', setup(b) { b.onResolve({ filter: /^\.\/pulse-[\w-]+\.js$/ }, (a) => (a.importer.startsWith(path.join(ROOT, 'web')) ? { path: path.join(ROOT, 'lib', a.path.slice(2)) } : undefined)); } };
const res = await esbuild.build({
  entryPoints: [path.join(ROOT, 'web', 'app.js')], bundle: true, splitting: true, format: 'esm', minify: true, target: ['es2022'],
  outdir: out, entryNames: '[name]', chunkNames: 'js/[name]-[hash]', define: { __MP_BUILD__: JSON.stringify(v) }, plugins: [libResolve],
  legalComments: 'none', metafile: true, logLevel: 'warning',
});

// 2b. Fahrermodus (S6.2): eigene kleine Seite ohne Splitting (offline aus einem Stück), Service Worker nur für fahrer.html
await esbuild.build({ entryPoints: [path.join(ROOT, 'web', 'fahrer.js')], bundle: true, format: 'esm', minify: true, target: ['es2022'], outfile: path.join(out, 'fahrer.js'), plugins: [libResolve], legalComments: 'none', logLevel: 'warning' });
await writeFile(path.join(out, 'fahrer.html'), (await readFile(path.join(ROOT, 'web', 'fahrer.html'), 'utf8')).replace('src="fahrer.js"', `src="fahrer.js?v=${v}"`));
await writeFile(path.join(out, 'sw-fahrer.js'), (await readFile(path.join(ROOT, 'web', 'sw-fahrer.js'), 'utf8')).replace('__MP_BUILD__', v));

// 3. index.html mit Versionsanhang für app.js (Teile tragen einen Inhalts-Hash im Namen)
const html = (await readFile(path.join(ROOT, 'web', 'index.html'), 'utf8')).replace('src="app.js"', `src="app.js?v=${v}"`);
await writeFile(path.join(out, 'index.html'), html);

// 3b. AG-4: Service Worker der Startseite – vorab gehalten werden Seite, Einstieg mit seinen festen Teilen, deutsches Kern-Wörterbuch,
// Schriften, Leaflet und Symbole (alles, was die Seite vor dem ersten Datenstand braucht); der Rest kommt beim Laden dazu
{
  const entry = Object.values(res.metafile.outputs).find(o => o.entryPoint && /web[\\/]app\.js$/.test(o.entryPoint));
  const chunks = (entry?.imports || []).filter(i => i.kind === 'import-statement').map(i => path.relative(out, path.resolve(i.path)).split(path.sep).join('/'));
  const links = [...html.matchAll(/(?:src|href)="((?:vendor|icons)\/[^"]+|manifest\.webmanifest)"/g)].map(m => m[1]);
  const fonts = [...(await readFile(path.join(out, 'vendor', 'fonts.css'), 'utf8').catch(() => '')).matchAll(/url\(["']?(fonts\/[^"')]+)["']?\)/g)].map(m => `vendor/${m[1]}`).filter(f => !/-ext-/.test(f)); // nur Latein; Erweiterungen lädt der Browser bei Bedarf
  const core = [...new Set(['./', `app.js?v=${v}`, ...chunks, `i18n/de/core.json?v=${v}`, ...links, ...fonts])];
  const sw = (await readFile(path.join(ROOT, 'web', 'sw.js'), 'utf8')).replace('__MP_BUILD__', v).replace('/*__MP_CORE__*/', core.map(u => JSON.stringify(u)).join(', '));
  await writeFile(path.join(out, 'sw.js'), sw);
}

// 4. Wörterbuch je Sprache und Bereich
const { DE, EN } = await import(path.join(ROOT, 'web', 'i18n-dict.js'));
const { AREAS, areaOfKey } = await import(path.join(ROOT, 'web', 'i18n-areas.js'));
// S3.9: app.js ist in app-*.js geschnitten; alle gehören zum Startpaket
const CORE_FILES = [...(await readdir(path.join(ROOT, 'web'))).filter(f => /^app(-[a-z]+)?\.js$/.test(f)).sort(), 'ui-shared.js', 'i18n.js', 'mapkeys.js', 'weather.js', 'index.html'];
const coreUse = new Set();
for (const f of CORE_FILES) {
  const src = await readFile(path.join(ROOT, 'web', f), 'utf8');
  for (const m of src.matchAll(/\bt(?:In)?\(\s*(?:[a-z]+\s*,\s*)?['"`]([a-zA-Z][\w$-]*(?:\.[\p{L}\w$-]+)+)['"`]/gu)) coreUse.add(m[1]);
  for (const m of src.matchAll(/data-i18n(?:-[a-z-]+)?=["']([^"']+)["']/g)) coreUse.add(m[1]);
}
const areaOf = (k) => (coreUse.has(k) ? 'core' : areaOfKey(k));
// Runde AJ: lib-Texte, die nur tx() über den deutschen Wortlaut findet (nie t('lib.…') im Code), braucht das deutsche Wörterbuch im Browser
// nicht: Deutsch zeigt den Originaltext. Sie stehen dann nur noch als „libde.*“ in den anderen Sprachen (spart Platz im Startpaket).
const libUsed = new Set();
for (const f of (await readdir(path.join(ROOT, 'web'))).filter(f => /\.(js|html)$/.test(f) && !/^i18n-(de|en)-\d+\.js$|^i18n-dict\.js$/.test(f))) {
  for (const m of (await readFile(path.join(ROOT, 'web', f), 'utf8')).matchAll(/['"`](lib\.[\w$-]+)['"`]/g)) libUsed.add(m[1]);
}
// Suche „Springen“ (27.12.2026): die Überschriften aller Ansichten liegen zusätzlich im Bereich „pal“, damit die Suche sie kennt, ohne die
// Ansichten geöffnet zu haben
const { SECTIONS, ALT_KEYS } = await import(path.join(ROOT, 'web', 'search-index.js'));
const palKeys = Object.values(SECTIONS).flat().flatMap(k => [k, ...(ALT_KEYS[k] || [])]);
const sizes = {};
for (const [l, D] of [['de', DE], ['en', EN]]) {
  const by = Object.fromEntries(['core', ...Object.keys(AREAS)].map(a => [a, {}]));
  for (const [k, s] of Object.entries(D)) if (l !== 'de' || !k.startsWith('lib.') || libUsed.has(k)) by[areaOf(k)][k] = s;
  // Runde AJ: tx() erkennt deutsche lib-Texte am deutschen Wortlaut; in anderen Sprachen ist das deutsche Wörterbuch nicht geladen. Darum steht
  // der deutsche Wortlaut fester lib-Texte (ohne Platzhalter) unter „libde.<Name>“ im Kernbereich der Sprache (nur Browser; Node hat beide).
  if (l !== 'de') for (const [k, s] of Object.entries(DE)) if (k.startsWith('lib.') && !/\{/.test(s)) by.core[`libde.${k.slice(4)}`] = s;
  for (const k of palKeys) if (D[k] != null && areaOf(k) !== 'core') by.pal[k] = D[k];
  await mkdir(path.join(out, 'i18n', l), { recursive: true });
  for (const [a, d] of Object.entries(by)) { const j = JSON.stringify(d); await writeFile(path.join(out, 'i18n', l, `${a}.json`), j); sizes[`i18n/${l}/${a}.json`] = gzipSync(j, { level: 9 }).length; }
}

// 5. Prognose-Engine unverändert (Download) und statische Teile
await mkdir(path.join(out, 'engine'), { recursive: true });
// Teile der geschnittenen Module (pulse-forecast-*.js usw.) kommen mit; die Datei selbst ist dann eine Fassade (export * from …)
const ENGINE = ['pulse-forecast', 'pulse-context', 'pulse-econ', 'pulse-track', 'pulse-core', 'pulse-zone'], libFiles = await readdir(path.join(ROOT, 'lib'));
for (const f of libFiles.filter(f => ENGINE.some(e => f === `${e}.js` || (f.startsWith(`${e}-`) && f !== 'pulse-track-next.js')))) await writeFile(path.join(out, 'engine', f), await readFile(path.join(ROOT, 'lib', f), 'utf8'));
await cp(path.join(ROOT, 'web', 'vendor'), path.join(out, 'vendor'), { recursive: true, force: true }); // Schriften, Leaflet (DSGVO, CSP nur 'self')
await cp(path.join(ROOT, 'web', 'icons'), path.join(out, 'icons'), { recursive: true, force: true }); // Browser-Icon (Favicon, Apple-Touch, Manifest; 28.11.2026)
await cp(path.join(ROOT, 'web', 'manifest.webmanifest'), path.join(out, 'manifest.webmanifest'));
// Auffindbarkeit (12.12.2026, R-3, F27): sitemap.xml für die Pages-Adresse (Ansichten liegen im Hash und zählen nicht als Seiten). Eine robots.txt
// unter /mobility-pulse/ läsen Suchmaschinen nicht (sie gilt nur an der Wurzel der Domain); die Sitemap wird in der Search Console eingereicht.
{ const base = 'https://fcou1005.github.io/mobility-pulse/', day = new Date().toISOString().slice(0, 10);
  await writeFile(path.join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['', '?lang=en', 'datenschutz.html'].map(p => `  <url><loc>${base}${p}</loc><lastmod>${day}</lastmod></url>`).join('\n')}\n</urlset>\n`); }
for (const f of ['datenschutz.html', '404.html']) await writeFile(path.join(out, f), await readFile(path.join(ROOT, 'web', f), 'utf8')); // ohne Skript (S0.5)
await writeFile(path.join(out, '.nojekyll'), '');

// 6. Größen je Ansicht: Start (app.js und seine statischen Teile + core) und je Modul (dazu sein Teil, dessen statische Teile, sein Bereich)
const outs = res.metafile.outputs, rel = (p) => path.relative(out, path.resolve(ROOT, p)), gz = new Map();
const gzOf = async (f) => { if (!gz.has(f)) gz.set(f, gzipSync(await readFile(path.join(out, f)), { level: 9 }).length); return gz.get(f); };
const closure = (f, seen = new Set()) => { if (seen.has(f)) return seen; seen.add(f); for (const im of outs[path.relative(ROOT, path.join(out, f))]?.imports || []) if (im.kind === 'import-statement') closure(rel(im.path), seen); return seen; };
// nachgeladene Teile: dynamische Importe aller Dateien des Startpakets (seit 6.12.2026 kann der Router in einem gemeinsamen Teil liegen)
const base0 = closure('app.js'), dyn = Object.fromEntries([...base0].flatMap(f => outs[path.relative(ROOT, path.join(out, f))]?.imports || []).filter(im => im.kind === 'dynamic-import').map(im => [rel(im.path), im.path]));
const entryOf = (name) => Object.keys(dyn).find(f => outs[path.relative(ROOT, path.join(out, f))]?.entryPoint?.endsWith(`web/${name}.js`));
const VIEW_MODS = { start: [null, null], ops: ['ops', 'ops'], bericht: ['report', 'report'], prognose: ['forecast', 'forecast'], spots: ['spots', 'spots'], usage: ['flows', 'flows'], vergleich: ['compare', 'compare'], status: ['status', 'status'], stadt: ['stadt', 'stadt'], zonen: ['zonen', 'zonen'], markt: ['markt', 'markt'], umfeld: ['umfeld', 'umfeld'], oepnv: ['oepnv', 'oepnv'], laden: ['laden', 'laden'], laender: ['welt', 'welt'] };
const BUDGET = { start: 180, ops: 270 }; // KB gzip (S3.5); Fahrermodus ≤ 60 KB (S6.2)
const report = [];
const base = closure('app.js');
for (const [view, [m, area]] of Object.entries(VIEW_MODS)) {
  const files = new Set(base); if (m) { const e = entryOf(m); if (e) closure(e, files); }
  let js = 0; for (const f of files) js += await gzOf(f);
  const i18n = sizes['i18n/de/core.json'] + (area ? sizes[`i18n/de/${area}.json`] : 0);
  report.push([view, js, i18n, js + i18n, BUDGET[view]]);
}
report.push(['fahrer', await gzOf('fahrer.js'), 0, await gzOf('fahrer.js'), 60]); // S6.2: Fahrermodus ohne Wörterbuch-Dateien (Texte im Modul)
const kb = (b) => (b / 1024).toFixed(0).padStart(4);
console.error(`[web] docs/ gebaut (${Object.keys(outs).filter(f => f.endsWith('.js')).length} JS-Dateien, Wörterbuch ${Object.keys(sizes).length} Teile)`);
let over = 0;
for (const [view, js, i18n, tot, b] of report) { const bad = b && tot / 1024 > b; if (bad) over++; if (process.argv.includes('--budget') || bad) console.error(`[web] ${view.padEnd(9)} JS ${kb(js)} KB + Texte ${kb(i18n)} KB = ${kb(tot)} KB gzip${b ? ` (Budget ${b} KB)` : ''}${bad ? ' ✗' : ''}`); }
if (over && process.argv.includes('--budget')) process.exit(1);
