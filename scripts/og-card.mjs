// Mobility Pulse — Vorschaubild für geteilte Links (AF-1, 15.12.2026): 1200 × 630 PNG für Open Graph und Twitter-Karte
// (LinkedIn, WhatsApp, iMessage, Slack). Links Deutschland aus Punkten: je Gemeinde mit Sharing-Daten ein Punkt am Ortsmittelpunkt,
// Fläche nach Zahl der Fahrzeuge. Rechts Marke und ein Satz. Keine Tageszahlen im Bild (Vorschauen bleiben bei LinkedIn tagelang im
// Zwischenspeicher), nur „über 1.200 Gemeinden“ aus dem Datenstand.
//   node scripts/og-card.mjs <latest-core.json aus dem Branch data> [Ziel, Standard web/icons/og-card.png]
// Braucht Playwright (devDependencies) und die Schriften aus web/vendor/fonts. Läuft von Hand, nicht im Build.
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { CHROME, NEUTRAL } from '../web/tokens.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const [src, out = path.join(ROOT, 'web', 'icons', 'og-card.png')] = process.argv.slice(2);
if (!src) { console.error('Aufruf: node scripts/og-card.mjs <latest-core.json> [Ziel.png]'); process.exit(2); }
const { chromium } = createRequire(path.join(ROOT, 'package.json'))('playwright');

const W = 1200, H = 630;
// Farben wie die Seite im dunklen Thema (index.html: --bg-2, --accent, --fg, --fg-2) und das Symbol (web/icons/icon.svg)
const C = { bg: CHROME.dark, accent: '#49c7b0', brand: '#0f766e', fg: NEUTRAL.white, fg2: '#a9b6c3', fg3: '#7c8a98' };

const latest = JSON.parse(await readFile(src, 'utf8'));
const munis = Object.values(latest.municipalities || {}).map(m => ({ c: m.c, n: Object.values(m.operators || {}).reduce((s, o) => s + (o.total || 0), 0) }))
  .filter(m => Array.isArray(m.c) && m.n > 0);
if (munis.length < 500) throw new Error(`zu wenige Gemeinden mit Fahrzeugen (${munis.length}) – falsche Datei?`);

// Karte: gleichabständig mit cos(51°), eingepasst in den linken Bereich
const box = { x: 36, y: 34, w: 560, h: 562 }, k = Math.cos(51 * Math.PI / 180);
const lat = munis.map(m => m.c[0]), lon = munis.map(m => m.c[1]);
const [la0, la1, lo0, lo1] = [Math.min(...lat), Math.max(...lat), Math.min(...lon), Math.max(...lon)];
const s = Math.min(box.w / ((lo1 - lo0) * k), box.h / (la1 - la0));
const ox = box.x + (box.w - (lo1 - lo0) * k * s) / 2, oy = box.y + (box.h - (la1 - la0) * s) / 2;
const xy = (c) => [ox + (c[1] - lo0) * k * s, oy + (la1 - c[0]) * s];
const r = (n) => Math.min(24, 1.5 + Math.sqrt(n) * 0.135);
const dots = munis.sort((a, b) => a.n - b.n).map((m) => {
  const [x, y] = xy(m.c), rr = r(m.n);
  return `${rr > 7 ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(rr * 2.2).toFixed(1)}" fill="url(#glow)"/>` : ''}<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rr.toFixed(2)}" fill="${C.accent}" fill-opacity="${rr > 7 ? 0.85 : 0.6}"/>`;
}).join('');
const icon = (await readFile(path.join(ROOT, 'web', 'icons', 'icon.svg'), 'utf8')).replace('<svg ', '<svg width="84" height="84" ');
const n100 = Math.floor(munis.length / 100) * 100;
const font = async (w) => `data:font/woff2;base64,${(await readFile(path.join(ROOT, 'web', 'vendor', 'fonts', `ibm-plex-sans-latin-${w}-normal.woff2`))).toString('base64')}`; // eingebettet: setContent darf keine file:-Adressen laden
const [f4, f6, f7] = await Promise.all([font(400), font(600), font(700)]);
const at = latest.generatedAt || latest.at, day = new Date(typeof at === 'number' && at < 1e12 ? at * 1000 : at).toISOString().slice(0, 10);
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:Plex;font-weight:400;src:url(${f4})}@font-face{font-family:Plex;font-weight:600;src:url(${f6})}@font-face{font-family:Plex;font-weight:700;src:url(${f7})}
*{margin:0;box-sizing:border-box}body{width:${W}px;height:${H}px;background:${C.bg};font-family:Plex,sans-serif;color:${C.fg};position:relative;overflow:hidden}
svg.map{position:absolute;left:0;top:0}
.t{position:absolute;left:640px;top:150px;width:520px}
.t .b{display:flex;align-items:center;gap:22px;margin-bottom:34px}.t h1{font-size:62px;font-weight:700;letter-spacing:-.01em;line-height:1}
.t p{font-size:34px;font-weight:600;line-height:1.25;color:${C.fg};margin-bottom:18px}.t p.s{font-size:24px;font-weight:400;line-height:1.4;color:${C.fg2}}
.u{position:absolute;left:640px;bottom:46px;font-size:22px;color:${C.accent};font-weight:600}
.src{position:absolute;left:36px;bottom:14px;font-size:13px;color:${C.fg3}}
</style><body>
<svg class="map" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><radialGradient id="glow"><stop offset="0" stop-color="${C.accent}" stop-opacity=".28"/><stop offset="1" stop-color="${C.accent}" stop-opacity="0"/></radialGradient></defs>${dots}</svg>
<div class="t"><div class="b">${icon}<h1>Mobility Pulse</h1></div>
<p>Sharing in Deutschland aus offenen Daten</p>
<p class="s">Bestand, Fahrten, Prognose und Disposition für E-Scooter, Leihräder und Carsharing in über ${n100.toLocaleString('de-DE')} Gemeinden</p></div>
<div class="u">fcou1005.github.io/mobility-pulse</div>
<div class="src">Ein Punkt je Gemeinde, Fläche nach Fahrzeugen (Stand ${day.split('-').reverse().join('.')}). Mittelpunkte: © GeoBasis-DE / BKG</div>
</body>`;

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await page.setContent(html, { waitUntil: 'load' }); await page.evaluate(() => document.fonts.ready);
const fam = await page.evaluate(() => [...document.fonts].filter(f => f.status === 'loaded').length);
if (fam < 3) throw new Error(`Schriften nicht geladen (${fam} von 3)`);
const png = await page.screenshot({ type: 'png' });
await browser.close();
await writeFile(out, png);
console.log(`Vorschaubild ${path.relative(ROOT, out)}: ${munis.length} Gemeinden, ${(png.length / 1024).toFixed(0)} KB`);
