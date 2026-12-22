// Statische Prüfung der Seitenmodule: kein Code hinter einem Zeilenkommentar (27.11.2026: in web/ops-plan.js stand seit 14.11. ein Kommentar
// vor `.bindPopup(…).addTo(…)` – die Touren der Disposition wurden nie auf die Karte gelegt)
import { readFile, readdir } from 'node:fs/promises';
let ok = 0, bad = 0;
const assert = (c, m) => { if (!c) { bad++; console.error('FEHLER:', m); } else { ok++; console.log('ok:', m); } };
const dir = new URL('../web/', import.meta.url), files = (await readdir(dir)).filter(f => f.endsWith('.js') && !f.startsWith('i18n-'));
const hits = [];
for (const f of files) (await readFile(new URL(f, dir), 'utf8')).split('\n').forEach((line, i) => {
  // Zeilenkommentar außerhalb von Zeichenketten: danach darf kein verketteter Aufruf mehr stehen
  let q = null, cut = -1; for (let k = 0; k < line.length - 1; k++) { const c = line[k]; if (q) { if (c === '\\') k++; else if (c === q) q = null; continue; } if (c === '"' || c === "'" || c === '`') q = c; else if (c === '/' && line[k + 1] === '/' && line[k - 1] !== ':') { cut = k; break; } }
  if (cut >= 0 && /\)\.(addTo|bindPopup|bindTooltip)\(/.test(line.slice(cut))) hits.push(`${f}:${i + 1}`);
});
assert(hits.length === 0, `kein .addTo/.bindPopup hinter einem Zeilenkommentar (${hits.join(', ') || 'keine Fundstelle'}; ${files.length} Dateien)`);

// AF-1 (15.12.2026): Vorschau beim Teilen – Startseite und Fahrermodus nennen ein Bild, das unter web/icons liegt und 1200 × 630 PNG ist
const png = await readFile(new URL('icons/og-card.png', dir));
const pw = png.readUInt32BE(16), ph = png.readUInt32BE(20);
assert(png.subarray(1, 4).toString() === 'PNG' && pw === 1200 && ph === 630 && png.length < 400 * 1024, `Vorschaubild web/icons/og-card.png 1200 × 630 PNG unter 400 KB (${pw} × ${ph}, ${(png.length / 1024).toFixed(0)} KB)`);
for (const f of ['index.html', 'fahrer.html']) {
  const h = await readFile(new URL(f, dir), 'utf8'), meta = (p) => (h.match(new RegExp(`<meta property="${p}" content="([^"]+)"`)) || [])[1] || '';
  assert(meta('og:image') === 'https://fcou1005.github.io/mobility-pulse/icons/og-card.png' && meta('og:image:width') === '1200' && meta('og:image:height') === '630' && meta('og:title') && meta('og:description') && /name="twitter:card" content="summary_large_image"/.test(h), `${f}: Open-Graph-Angaben mit Bild, Titel, Beschreibung und großer Twitter-Karte`);
}
// N7 (21.12.2026): 404-Seite für GitHub Pages – ohne Skript, Verweise mit festem Pfad (erscheint unter beliebig tiefen Adressen), Build kopiert sie
{
  const h = await readFile(new URL('404.html', dir), 'utf8'), build = await readFile(new URL('../scripts/build-web.mjs', dir), 'utf8');
  const rel = [...h.matchAll(/(?:href|src)="([^"]+)"/g)].map(m => m[1]).filter(u => !u.startsWith('/mobility-pulse/'));
  assert(!/<script/i.test(h) && /script-src 'none'/.test(h) && rel.length === 0 && /noindex/.test(h) && build.includes("'404.html'"),
    `404.html ohne Skript, alle Verweise unter /mobility-pulse/ (${rel.join(', ') || 'keine anderen'}), vom Build kopiert`);
}
// A1 (21.12.2026): Kurzbefehle im Manifest zeigen auf Ansichten, die es gibt
{
  const mf = JSON.parse(await readFile(new URL('manifest.webmanifest', dir), 'utf8')), html = await readFile(new URL('index.html', dir), 'utf8');
  const bad = (mf.shortcuts || []).filter((/** @type {any} */ x) => { const m = /^\.\/#([\w-]+)$/.exec(x.url); return m ? !html.includes(`id="view-${m[1]}"`) : x.url !== './fahrer.html'; });
  assert(mf.id && (mf.shortcuts || []).length >= 4 && !bad.length, `Manifest: id und ${mf.shortcuts?.length} Kurzbefehle auf vorhandene Ansichten (${bad.map((/** @type {any} */ x) => x.url).join(', ') || 'alle gültig'})`);
}
console.log(`\n${ok} ok, ${bad} Fehler`);
if (bad) process.exit(1);
