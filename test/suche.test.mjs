// Suche „Springen“ (web/search-index.js): Jeder Abschnitt jeder Ansicht ist von überall auffindbar, auch mit Alltagswörtern
// (Anlass 27.12.2026: „Spots erkennen“ fand die vermuteten Deploy-Spots nicht – die Suche kannte nur die Abschnitte der offenen Seite).
// Dass jede sichtbare Überschrift im Verzeichnis steht, prüft zusätzlich test/browser-suche.mjs an der gebauten Seite.
import { readFileSync, readdirSync } from 'node:fs';
import * as I from '../web/i18n.js';
import { SECTIONS, NOT_SECTIONS, NEEDS, fallbackFor, waitingText, searchSections } from '../web/search-index.js';

const assert = (c, m) => { if (!c) { console.error('FEHLER:', m); process.exitCode = 1; } else console.log('ok:', m); };
const all = Object.entries(SECTIONS).flatMap(([view, keys]) => keys.map(key => `${view}/${key}`));
const top = (q, n = 3) => searchSections(q).slice(0, n).map(x => `${x.view}/${x.key}`);
const finds = (q, want, n = 3) => assert(top(q, n).includes(want), `„${q}“ findet ${want} unter den ersten ${n}${top(q, n).includes(want) ? '' : ` – statt: ${top(q, n).join(', ') || 'nichts'}`}`);

// ---------- Fragen, wie man sie stellt ----------
const groups = 'ops/html.presumedDeploySpotsOf2';
finds('Spots erkennen', groups);
finds('Spot-Erkennung', groups);
finds('wo finde ich die Deploy Spots vom Anbieter', groups);
finds('wie erkennt das System wo Spots der Anbieter sind', groups);
finds('Deployspots', groups, 5);
finds('Anbieter-Spots', groups, 5);
finds('Werkstatt', 'ops/html.planMap');
finds('Akkutausch Karte', 'ops/html.planMap');
finds('Fahrerlink', 'ops/ops.driverLinkTitle');
finds('Schichtplan', 'ops/ops.shiftTitle', 1);
finds('falsch geparkt', 'ops/col.title');
finds('Gebührenrechner', 'bericht/rep.feeCalculator', 1);
finds('Sondernutzungsgebühr', 'bericht/rep.feeCalculator');
finds('Hotspot', 'bericht/rep.hotspotStability');
finds('Regen', 'marktindex/mk.rnTitle');
finds('Pünktlichkeit', 'oepnv/pt.dashTitle');
finds('Verspätung Bahn', 'oepnv/pt.dashTitle', 5);
finds('Ladesäulen', 'stadt/ld.title');
finds('Unfälle', 'umfeld/geo.unfTitle', 1);
finds('CSV exportieren Zonen', 'zonen/zw.exportTitle', 5);
finds('Lizenzen', 'sources/html.licences');
finds('Preise', 'lab/html.prices');
finds('Umsatz', 'usage/html.revenueMetrics', 1);
assert(!searchSections('xyzzyq').length && !searchSections('').length, 'Unsinn und leere Eingabe: kein Abschnitt');
assert(searchSections('spots').every(x => x.label && !/[{}<>]|&amp;/.test(x.label)), 'Namen ohne Platzhalter, HTML und Entities');

I.setLang('en');
finds('detect spots', groups, 5);
finds('fee calculator', 'bericht/rep.feeCalculator', 1);
finds('rain', 'marktindex/mk.rnTitle', 5);
I.setLang('de');

// ---------- Vollständigkeit gegen den Quelltext ----------
const web = new URL('../web/', import.meta.url), found = new Set();
for (const m of readFileSync(new URL('index.html', web), 'utf8').matchAll(/<h[23]\b([^>]*)>([\s\S]*?)<\/h[23]>/g)) for (const k of (m[1] + m[2]).matchAll(/data-i18n(?:-html)?="([^"]+)"/g)) found.add(k[1]);
for (const f of readdirSync(web).filter(f => f.endsWith('.js') && !/^i18n/.test(f))) {
  const s = readFileSync(new URL(f, web), 'utf8');
  for (const m of s.matchAll(/<(h2|h3)\b[^>]*>([^\n]*?)<\/\1>/g)) for (const k of m[2].matchAll(/\bt(?:x)?\(\s*'([\w.-]+)'|data-i18n="([^"]+)"/g)) found.add(k[1] || k[2]);
  for (const m of s.matchAll(/\bhead\(\s*t\('([\w.-]+)'/g)) found.add(m[1]);
}
const listed = new Set(Object.values(SECTIONS).flat());
const missing = [...found].filter(k => !listed.has(k) && !NOT_SECTIONS.includes(k));
assert(found.size > 100 && !missing.length, `${found.size} Überschriften im Quelltext stehen im Suchverzeichnis${missing.length ? ` – fehlen (${missing.length}): ${missing.join(', ')}` : ''}`);
const noText = [...listed].filter(k => !(k in I.DICT.de) || !(k in I.DICT.en));
assert(!noText.length, `jeder Eintrag hat einen Text in de und en${noText.length ? ` – fehlt: ${noText.join(', ')}` : ''}`);
const orphan = Object.keys(I.DICT.de).filter(k => /^pal\.[kn]\./.test(k) && !listed.has(k.slice(6)));
assert(!orphan.length, `jedes Suchwort gehört zu einem Eintrag${orphan.length ? ` – verwaist: ${orphan.join(', ')}` : ''}`);
assert(all.length === new Set(all).size && all.length > 100, `${all.length} Einträge, keiner doppelt`);
const viewOf = (k) => Object.keys(SECTIONS).find(v => SECTIONS[v].includes(k));
const badNeed = Object.entries(NEEDS).filter(([k, [kind, to]]) => !viewOf(k) || !(/^[.#]/.test(to) || SECTIONS[viewOf(k)].includes(to)) || !I.DICT.de[`pal.need.${kind}`] || !I.DICT.en[`pal.need.${kind}`]).map(([k]) => k);
assert(!badNeed.length, `Ausweichziele: Abschnitt bekannt, Ziel in derselben Ansicht, Hinweistext in de und en${badNeed.length ? ` – ${badNeed.join(', ')}` : ''}`);
assert(fallbackFor('fc.topMunis', '08111000')?.[0] === 'land' && fallbackFor('fc.topMunis', 'DE') === null && fallbackFor('pt.boardTitle', 'DE')?.[0] === 'stop' && !fallbackFor('ops.title', 'DE'), 'deutschlandweit wird auf die Abschnitte für Deutschland gewartet statt ausgewichen');
assert(waitingText('fv.title', 'DE') === 'pal.needMuni' && waitingText('ops.title', 'DE') === 'pal.needMuni' && waitingText('fc.topMunis', 'DE') === 'pal.waiting' && waitingText('fv.title', '08111000') === 'pal.waiting', 'ohne Gemeinde: erst wählen; Abschnitte für Deutschland sagen nur, dass sie noch laden');
