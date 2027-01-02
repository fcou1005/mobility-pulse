#!/usr/bin/env node
// Browser-Tests mit festem Datenstand (S3.1): docs/ und das Fixture (test/fixtures/web-data, scripts/make-fixture.mjs) lokal ausliefern,
// jede Ansicht öffnen und inhaltlich prüfen. Kein Netz: alles außer 127.0.0.1 wird per page.route abgebrochen (Kacheln, OSRM, Nominatim,
// GBFS, Overpass), die Uhr steht per page.clock.install auf dem Stand des Fixtures. Läufe sind reproduzierbar: je Ansicht ein Prüfwert
// über den Text (Zeitangaben maskiert), BROWSER_RUNS=3 vergleicht drei Läufe.
//   node test/browser.mjs            (Playwright aus node_modules; BROWSER_PORT, Standard 8766 – 8765 gehört test/run.mjs)
// Exit 1 bei Skriptfehlern, fehlenden Inhalten oder abweichenden Läufen.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { startFixtureServer, FIX } from './fixture-server.mjs';
import { openFixturePage, settledText, mask } from './browser-lib.mjs';
import { driverChecks } from './browser-fahrer.mjs';
import { netChecks } from './browser-net.mjs';
import { bigTextChecks } from './browser-gross.mjs';
import { tzChecks } from './browser-tz.mjs';
import { searchChecks } from './browser-suche.mjs';
import { handyChecks, handyChecks2 } from './browser-handy.mjs';

const PORT = +process.env.BROWSER_PORT || 8766, RUNS = Math.max(1, +process.env.BROWSER_RUNS || 1);
const ONLY = process.env.VIEWS ? process.env.VIEWS.split(',') : null;

// Ansicht → Prüfungen am sichtbaren Text (Gebiet Stuttgart, Deutsch). Jede Prüfung: [Beschreibung, RegExp]
const CHECKS = {
  live: [['Antwort mit Bestand', /Verfügbar sind [\d.]+ Fahrzeuge in Stuttgart/], ['Kachel Stationen', /STATIONEN MIT ANGEBOT\s*\d+ \/ \d+/i], ['Kachel Energie', /ENERGIE NIEDRIG\s*[\d,]+ %/i]],
  lab: [['Bestandsverlauf', /Bestandsverlauf/], ['Scorecard', /Anbieter-Scorecard/], ['Quellenqualität mit Zahl', /QUELLENQUALITÄT\s*\d+/i]],
  staedte: [['Gebiet hervorgehoben', /Stuttgart im Kontext/], ['Zeile Stuttgart mit Bestand', /Stuttgart\s*BW\s*[\d.]+\s*[\d,]+/]],
  usage: [['Tag gewählt', /Sammler-Läufe am \d\d\.\d\d\.2026/], ['Fahrten gezählt', /FAHRTEN GEZÄHLT \(ROH\)\s*[\d.]+/i], ['Umsetzungen', /UMSETZUNGEN\s*\d+/i]],
  coverage: [['Anbieter vor Ort', /ANBIETER VOR ORT\s*\d+/i], ['Voi gelistet', /Voi/], ['Neu und abgezogen', /Neu und abgezogen[\s\S]*Abgezogen\s+Dott\s+Stuttgart/i]],
  vergleich: [['Gebiet', /Anbieter-Vergleich: Stuttgart/], ['mehrere Anbieter', /Voi[\s\S]*Lime[\s\S]*Bolt/]],
  laender: [['Überblick der Länder', /Länder im Überblick[\s\S]*Deutschland/], ['Sprung ins Land', /Frankreich[\s\S]*Heute · Prognose · Städte/], ['Tokio darunter', /Tokio: Leihräder nur an Ports/]],
  bericht: [['Gemeindeschlüssel', /AGS 08111000/], ['Einwohner', /609\.365 Einwohner/], ['Zeitraum', /Alle verfügbaren Tage \(3\)/]],
  ops: [['Flotte je Anbieter', /FLOTTE\s*Voi \([\d.]+ Fzg\.\)/i], ['Deploy-Spots', /Deploy-Spots/], ['Schichtplan', /Schichtplan/], ['Prognose im Plan', /\. Prognose: (\d+ % (mehr|weniger) Fahrten als im Schnitt der letzten \d+ Tage|Fahrten wie im Schnitt der letzten \d+ Tage)[\s\S]*gestörte ÖPNV-Stationen ohne Fahrzeug in 300 m als zusätzliche Ziele/], ['Störungskorrektur im Plan', /ÖPNV gestört: Die Störungskorrektur erwartet \+[\d,]+ % Fahrten in den nächsten 3 Stunden \(Probe, nicht im Bedarf\)/], ['Soll je Tageszeit', /[\d.]+ von [\d.]+ verfügbaren Fahrzeugen auf [\d.]+ Zellen/], ['Akku bis morgen 8 Uhr', /Akku bis morgen 8 Uhr[\s\S]*melden keinen Ladestand/], ['Akku: Trefferquote', /Selbstprüfung: \d+ % von [\d.]+ Vorhersagen getroffen in/]],
  spots: [['Gebiet', /Spot-Abgleich: Stuttgart/], ['eigener Anbieter mit Spots', /Mein Anbieter\s*Voi \(\d+ Spots\)/]],
  prognose: [['Prognose für Anbieter und Gebiet', /Prognose für (Voi in Stuttgart|Stuttgart – je Anbieter)/], ['Güte', /Wie gut ist die Prognose\?/]], // seit 21.11.2026 ohne Flotte der Disposition
  'prognose-spots': [['Filter Gebiet', /Gebiet: Stuttgart/], ['Spots bewertet', /Wichtigkeit und Fehlbestand/]],
  'prognose-basis': [['Selbstkontrollen', /Selbstkontrollen/], ['Parameter', /Parameter/], ['Korrekturen', /Korrekturen der Prognose[\s\S]*Tageskorrektur\s*Probe\s*Heute bisher 1,07 × des Modells[\s\S]*Bewertet: 3 von mindestens 12 Ausgaben[\s\S]*Störungskorrektur ÖPNV\s*Probe\s*2 Städte mit gestörtem ÖPNV[\s\S]*Probe bis zum Ende der Lernzeit am 20\. November[\s\S]*Gestörte Städte mit der größten Wirkung/]],
  sources: [['letzter Lauf', /Letzter Lauf \d\d:\d\d/], ['Quellen aktuell', /\d+ von \d+ Quellen im Gebiet sind aktuell/]],
  signals: [['Kopf', /Signale je Anbieter und Gemeinde/], ['Stationshinweis', /Abstellzonen ohne Fahrzeug/]],
  stadt: [['Antwort mit Bestand', /Im Feed gemeldet sind in Stuttgart [\d.]+ E-Scooter bei einer amtlichen Obergrenze von [\d.]+/], ['Feeds', /Alle Themen/], ['Tagesbriefing', /Tagesbriefing[\s\S]*Prognose: [\d.]+ Fahrtbeginne, Spitze 17–18 Uhr/]],
  auflagen: [['Titel', /Datenauflagen in Stuttgart/], ['Ampel', /Verfügbarkeit 2026/]],
  ausschreibungen: [['Kalender', /Fristenkalender/], ['Quelle', /Heidelberg[\s\S]*geprüft/]],
  marktindex: [['Antwort', /Im November 2026 \(vorläufig\) gab es in Stuttgart [\d.]+ Fahrten je Tag/], ['Regen', /Regen: so stark bricht Sharing ein[\s\S]{0,800}In Deutschland beginnen bei Regen 22 % weniger Fahrten \(E-Scooter\) als in trockenen Stunden; 90 % sicher zwischen −\d+ % und −\d+ %, \d+ Städte[\s\S]*Stuttgart: noch zu wenige Regenstunden/], ['Rangliste', /1 Köln [\d.]+/], ['Wirkung', /Wirkung von Ereignissen[\s\S]*(mehr Fahrten|weniger Fahrten|nicht unterscheidbar)/], ['Scout', /Expansions-Scout[\s\S]*Leonberg/], ['Grafik der Woche', /Grafik der Woche/]],
  zonen: [['Antwort', /Dott hat in Stuttgart \d+ Zonen: \d+ Überlappungen/], ['Export geprüft', /Abstellverbot \d+ Zonen, [\d.]+ Stützpunkte ✓ Upload-Prüfung bestanden/], ['Änderungsverlauf', /Änderungsverlauf/]],
  oepnv: [['Geschäftsgebiet', /Als Bedarf an Sharing-Fahrzeugen zählen nur Haltestellen im Geschäftsgebiet der Anbieter: 22 von 24 Stationen mit Echtzeit[\s\S]{0,200}Die übrigen 2 \(darunter Möhringen \(synthetisch\), Zuffenhausen \(synthetisch\)\) stehen weiter in Karte, Suche und Listen/], ['ÖPNV-Prognose', /ÖPNV-Prognose: Verspätungen und Ausfälle, Stuttgart[\s\S]*Die ÖPNV-Prognose lag in den letzten 5 Tagen im Mittel 3,7 Prozentpunkte neben dem Anteil verspäteter Halte, „wie gestern“ 3,9 – 6 % genauer[\s\S]*Vorhersage[\s\S]*In den nächsten drei Stunden erwartet: [\d,]+ % der Halte verspätet[\s\S]*Einfluss auf die Sharing-Prognose: Die ÖPNV-Prognose ist als eigener Einfluss[\s\S]{0,200}Gemessene Wirkung ×0,99 auf die Nachfrage \(17\.788 Fälle\)\. Derzeit passiv/], ['Antwort mit Pünktlichkeit', /In Stuttgart waren am [\s\S]{3,30} bisher [\d,]+ % der [\d.]+ Halte mit Echtzeit pünktlich/], ['Live-Karte', /Live-Karte Stuttgart[\s\S]*Verkehrsmittel[\s\S]*S-Bahn \(\d+\)[\s\S]*Fernverkehr \(\d+\)[\s\S]*Linienwege zeigen[\s\S]*\d+ Fahrzeuge unterwegs, davon \d+ mindestens 5 Minuten verspätet\. Letzte Meldung \d\d:\d\d Uhr, vor \d+ Minuten/], ['Fahrplan auf der Karte', /Fahrten ohne Echtzeit zeigen \(7\)[\s\S]*nach Fahrplan, ohne Echtzeit/], ['Ausfälle auf der Karte', /Ausfälle zeigen[\s\S]*Ausfall:[\s\S]*Halt fällt aus[\s\S]*Fahrt fällt ganz aus[\s\S]*Ganz ausgefallen laut Echtzeit: 5 Fahrten \(U5 \(2\), 42 \(2\), S3\)\. 2 davon[\s\S]*bei 3 nennt der Strom keine Uhrzeit/], ['Streckenverläufe', /Linienwege: \d+ % von \d+ Abschnitten im Streckenverlauf aus OpenStreetMap[\s\S]{0,45}Züge auf Gleisen, Busse auf Straßen mit Einbahnregeln\. \d+ Abschnitte ohne bekannten Verlauf sind nicht gezeichnet[\s\S]*Darüberfahren zeigt Ziel und nächsten Halt/], ['Jetzt gestört', /Jetzt gestört: wo gerade Sharing gefragt sein kann[\s\S]*waren in den letzten 2 Stunden 5 Stationen gestört\. An \d+ davon steht kein Sharing-Fahrzeug in 300 m[\s\S]*Sharing in 300 m/], ['Prognose bei Störung', /Prognose bei dieser Störung: \+8,3 % Sharing-Fahrten in Stuttgart in den nächsten 3 Stunden \(etwa \+120 Fahrtbeginne\)\. Probe: noch nicht eingerechnet, Lernzeit bis 20\.11\./], ['Pünktlichkeit je Tag', /Pünktlichkeit in Stuttgart[\s\S]*gestörte Stunden/], ['Stationen', /Stationen mit den meisten Störungen[\s\S]*\(synthetisch\)/], ['Wirkung', /Was Störungen mit Sharing machen[\s\S]*Über alle Städte: \+11,2 %/], ['Linien', /Linien mit den meisten Störungen[\s\S]*S-Bahn/], ['Tagesgang', /fährt der ÖPNV von \d+ bis \d+ Uhr unter 25 % seines Tageshöchstwerts[\s\S]*Sharing-Fahrten je Tag/], ['Letzte Meile', /Letzte Meile: fern vom ÖPNV und ohne Sharing[\s\S]*In Stuttgart wohnen [\d.]+ Einwohner \([\d,]+ %\) weiter als 400 m von einer Haltestelle[\s\S]*ohne beides/], ['Stationsvorschläge', /Wo eine Sharing-Station sinnvoll wäre[\s\S]*Halte je Tag/]],
  umfeld: [['Antwort mit Versorgung', /In Stuttgart steht für [\d,]+ % der Einwohner im Mittel zwischen 7 und 22 Uhr/], ['Versorgungstabelle', /Versorgung in Stuttgart[\s\S]*in 200 m/], ['Unfall-Schwerpunkte', /Schwerpunkte \(Getis-Ord Gi\*, FDR 5 %\)/], ['Zubringer', /Stuttgart: [\d,]+ Beginne und Enden je 100 Abfahrten/], ['Umwegfaktor', /Mittlerer Umwegfaktor [\d,]+/], ['Planer', /Abstellflächen-Planer[\s\S]*Vorschläge berechnen/]],
  begriffe: [['Begriffe', /Netto-Abfluss/], ['Erklärung', /Fahrtbeginne minus Fahrtenden/]],
  status: [['letzter Lauf', /LETZTER LAUF\s*\d\d:\d\d/i], ['Laufzeit mit Stufe', /LAUFZEIT\s*\d+ s/i], ['Verlauf', /Laufzeit der letzten 7 Tage/]],
};
const VIEWS = Object.keys(CHECKS).filter(v => !ONLY || ONLY.includes(v));
// S4.1: Ansichten mit Antwort-Komponente – genau eine Antwort vor dem ersten Diagramm, drei Kennzahlen, Antwortwert = Tabellenwert,
// auf dem Handy (390 × 844) die Kennzahlen im ersten Bildschirm
const ANSWER_VIEWS = ['live', 'usage', 'ops', 'prognose', 'bericht', 'spots', 'vergleich', 'sources', 'stadt', 'auflagen', 'ausschreibungen', 'zonen', 'marktindex', 'umfeld', 'oepnv', 'laden'];
/** @param {import('playwright').Page} page @param {string} v @param {boolean} mobile */
async function answerProblems(page, v, mobile) {
  return page.evaluate(([x, mob]) => {
    const view = document.getElementById(`view-${x}`), out = [];
    const ans = /** @type {HTMLElement[]} */ ([...(view?.querySelectorAll('.answer') || [])]).filter(a => a.offsetParent !== null);
    if (ans.length !== 1) return [`${ans.length} statt genau einer Antwort`];
    const a = ans[0], kpis = /** @type {NodeListOf<HTMLElement>} */ (a.querySelectorAll('.ans-kpi'));
    if (kpis.length !== 3 && !(kpis.length === 0 && a.classList.contains('ans-none'))) out.push(`${kpis.length} statt drei Kennzahlen`); // AH-3: ohne jeden Wert keine Kennzahlen
    const chart = /** @type {HTMLElement[]} */ ([...view.querySelectorAll('svg.chart, svg[data-ct], .fv-chart svg, .rp-chart svg, .leaflet-container')]).find(c => c.offsetParent !== null);
    if (chart && !(a.compareDocumentPosition(chart) & Node.DOCUMENT_POSITION_FOLLOWING)) out.push('Antwort steht nicht vor dem ersten Diagramm');
    const first = (el) => { const c = el.cloneNode(true); c.querySelectorAll('.sub-line, div').forEach(d => d.remove()); const m = (c.textContent || '').replace(/\./g, '').replace(',', '.').match(/-?\d+(\.\d+)?/); return m ? +m[0] : 0; };
    for (const k of kpis) {
      if (!k.dataset.eq) continue;
      const n = +(/** @type {HTMLElement|null} */ (k.querySelector('.ans-v'))?.dataset.n ?? NaN), cells = [...view.querySelectorAll(k.dataset.eq)];
      if (!cells.length) { out.push(`keine Tabellenzelle für ${k.querySelector('dt')?.textContent}`); continue; }
      const sum = k.dataset.eqSum ? cells.reduce((s, c) => s + first(c), 0) : first(cells[0]);
      if (!(Math.abs(sum - n) <= 0.5 * cells.length + 1e-6)) out.push(`${k.querySelector('dt')?.textContent}: Antwort ${n} ≠ Tabelle ${sum}`);
    }
    // S4.2: höchstens ein Prognose-Urteil je Bildschirm; Quellenzahl der Antwort = Kachel „Quellen“ (ein Nenner, dataHealth)
    const vh = window.innerHeight, verdicts = [...view.querySelectorAll('.fv-verdict, .fv-verdict-in, .fv-gline')].filter(e => /** @type {HTMLElement} */ (e).offsetParent !== null).map(e => e.getBoundingClientRect().top + window.scrollY).sort((p, q) => p - q);
    for (let i = 1; i < verdicts.length; i++) if (verdicts[i] - verdicts[i - 1] < vh) out.push(`zwei Prognose-Urteile auf einem Bildschirm (${Math.round(verdicts[i - 1])} und ${Math.round(verdicts[i])} px)`);
    if (x === 'live') { const nums = (t) => (t.match(/\d[\d.]*/g) || []).map(z => +z.replace(/\./g, '')).join('/'); const hcV = document.querySelector('#filter-count .hc-s');
      const ansV = kpis[2]?.querySelector('.ans-v'); if (hcV && ansV && nums(hcV.textContent) !== nums(ansV.textContent)) out.push(`Quellen: Antwort ${ansV.textContent} ≠ Kopfzeile ${hcV.textContent}`);
      // AN-2: keine Kachel wiederholt eine Kennzahl der Antwort
      const kl = [...kpis].map(k => k.querySelector('dt')?.textContent.trim().split(/\s/)[0]).filter(Boolean), dup = [...view.querySelectorAll('#live-tiles .tile .l')].map(e => e.textContent.trim()).filter(l => kl.some(k => l.startsWith(k)));
      if (dup.length) out.push(`Kacheln wiederholen die Antwort: ${dup.join(', ')}`); }
    if (mob) { window.scrollTo(0, 0); const b = a.querySelector('.ans-k')?.getBoundingClientRect(); if (b && b.bottom + window.scrollY > 844) out.push(`Kennzahlen enden bei ${Math.round(b.bottom + window.scrollY)} px (über 844)`); }
    return out;
  }, [v, mobile]);
}
/** Diagramme aller Ansichten (2.1.2027): keine in eine Form verschachtelten Formen (nicht geschlossenes Tag – im Sammler-Verlauf war nur ein
 * Punkt von 464 zu sehen) und keine Beschriftung, die links oder rechts aus dem SVG ragt @param {import('playwright').Page} page @param {string} v */
async function viewProblems(page, v) {
  return page.evaluate((x) => {
    const view = document.getElementById(`view-${x}`), out = [];
    const nested = view.querySelectorAll('svg :is(circle, rect, line, path, polyline) > :not(title, desc, animate, animateTransform)');
    if (nested.length) out.push(`${nested.length} Formen stecken in einer anderen Form (Tag nicht geschlossen)`);
    for (const svg of view.querySelectorAll('svg[viewBox]')) {
      if (svg.closest('.leaflet-container')) continue;
      const r = svg.getBoundingClientRect(); if (!r.width || !r.height || getComputedStyle(svg).overflow === 'visible') continue;
      const cut = [...svg.querySelectorAll('text')].filter(t => { const b = t.getBoundingClientRect(); return b.width && (b.left < r.left - 2 || b.right > r.right + 2); });
      if (cut.length) out.push(`${cut.length} Beschriftungen abgeschnitten („${(cut[0].textContent || '').slice(0, 40)}“)`);
    }
    // 2.1.2027: lange Web-Adressen gehören hinter einen kurzen Linktext, nicht als Text in Tabelle oder Fließtext
    const walk = document.createTreeWalker(view, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const m = /https?:\/\/\S{30,}/.exec(n.textContent || ''), el = n.parentElement;
      if (m && el && !el.closest('pre, code, textarea, input, option, [hidden]') && el.getClientRects().length) { out.push(`rohe Web-Adresse im Text („${m[0].slice(0, 60)}…“ in #${el.closest('[id]')?.id} ${el.tagName.toLowerCase()})`); break; }
    }
    const doubled = [...view.querySelectorAll('a[href]')].find(a => /^https?:\/\/[^?#]*https?:\/\//.test(a.getAttribute('href') || ''));
    if (doubled) out.push(`kaputter Link, Adresse doppelt („${doubled.getAttribute('href').slice(0, 60)}…“)`);
    return out;
  }, v);
}
const BAD_TEXT = /nicht ladbar|konnte nicht geladen|Fehler beim Laden/i;

const missing = new Set(); // Dateien, die die Seite anfragt und das Fixture nicht hat (Hinweis; optionale Dateien wie incidents/<heute> fehlen erlaubt)
// S3.8 Byte-Budget je Ansicht: Daten (gzip, wie Pages ausliefert), die eine frisch geöffnete Ansicht aus dem Datenstand lädt. Grenzen auf dem
// Fixture (2 Gemeinden, 3 Tage) mit etwa 15 % Luft – wächst eine Ansicht darüber, lädt sie mehr Dateien oder größere als bisher.
const BYTE_BUDGET_KB = { live: 145, ops: 190, bericht: 245, prognose: 220, sources: 140, usage: 140, staedte: 95 };
let byteView = null; const viewBytes = {};
const bytes = { add: (u, n) => { if (byteView && u.startsWith('/d/')) { const v = (viewBytes[byteView] ||= {}); v[u.slice(3)] = (v[u.slice(3)] || 0) + n; } } };
const server = await startFixtureServer(PORT, { missing, bytes });
const { chromium } = await import('playwright').catch(() => { console.error('Playwright fehlt: npm ci (devDependencies) und npx playwright install chromium'); process.exit(2); });
const fx = JSON.parse(await readFile(path.join(FIX, 'FIXTURE.json'), 'utf8'));
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}); // CHROME_PATH: vorhandenes Chrome statt Playwright-Download
let bad = 0;
const fail = (m) => { bad++; console.log(`✗ ${m}`); };
const blocked = new Map();

const TEXTS = new Map(); // Prüfwert → Text (bei abweichenden Läufen die erste Abweichung zeigen)
const i18nMissing = new Set(); // S3.5: Schlüssel, deren Wörterbuchbereich beim Zeichnen nicht geladen war (Debug-Warnung von web/i18n.js)
async function pass(run, { scope, viewport, checks, tag, lang = null, query = '' }) {
  const { page, errs, setCur } = await openFixturePage(browser, { port: PORT, fx, scope, viewport, lang, blocked, query,
    onConsole: (t, cur) => { const w = /\[i18n\] Schlüssel fehlt: (\w+) → (\S+)/.exec(t); if (w) i18nMissing.add(`${w[1]}:${w[2]} (${cur})`); } });
  const sums = {};
  for (const v of VIEWS) {
    setCur(v); await page.evaluate((x) => { location.hash = x; }, v);
    const txt = await settledText(page, v);
    sums[v] = createHash('sha1').update(mask(txt)).digest('hex').slice(0, 10); TEXTS.set(sums[v], mask(txt));
    const res = [];
    if (txt.length < 300) res.push(`zu wenig Inhalt (${txt.length} Zeichen)`);
    if (BAD_TEXT.test(txt)) res.push(`Ladefehler im Text: „${txt.match(BAD_TEXT)[0]}“`);
    // offene Platzhalter aus dem Wörterbuch ({d}, {unit} …): Text mit falschem Schlüssel oder ohne Werte gezeichnet (16.11.2026: Urteil „schlechter“)
    { const ph = txt.match(/\{[a-zA-Z][\w$]{0,20}\}/g); if (ph) res.push(`offene Platzhalter: ${[...new Set(ph)].slice(0, 5).join(' ')}`); }
    if (checks) for (const [name, re] of CHECKS[v]) if (!re.test(txt)) res.push(`fehlt: ${name}`);
    // Runde AJ: feste deutsche Texte aus lib/ und dem Datenstand (Feed-Prüfung, Lizenzen) erscheinen englisch – tx() fand sie im Browser nicht,
    // weil das deutsche Wörterbuch bei englischer Seite fehlt (jetzt „libde.*“ im Kernbereich)
    if (lang === 'en') { const de = /Basisprüfung|Reichweite aus dem Ladestand|Nutzung nur für interne|ohne Lizenzangabe: Dott|eigene Bedingungen des Betreibers|Namensnennung, gleiche/.exec(txt); if (de) res.push(`deutscher lib-Text: „${de[0]}“`); }
    // S4.8: jeder Leerzustand nennt eine Handlung (Knopf, Link, Auswahl) oder eine Zeitangabe
    if (!lang) for (const p of await page.evaluate((x) => [...document.querySelectorAll(`#view-${x} div.empty, #view-${x} p.empty, #view-${x} td.empty[colspan]`)].filter(e => /** @type {HTMLElement} */ (e).offsetParent !== null && !e.querySelector('a, button, select')
      && !/\d+ ?(Min|Minuten|Stunden?|Std|Tagen?|h)\b|nächste[nmr]? (Lauf|Läufen)|morgen|ab \d|um \d\d:\d\d|seit |mit (dem|den) (nächsten|kommenden)/i.test(e.textContent || '')).map(e => (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 90)), v)) res.push(`Leerzustand ohne Handlung/Zeit: „${p}“`);
    for (const p of await viewProblems(page, v)) res.push(`Darstellung: ${p}`);
    if (ANSWER_VIEWS.includes(v) && !lang) for (const p of await answerProblems(page, v, viewport.width < 500)) res.push(`Antwort: ${p}`);
    if (run === 0) { if (res.length) fail(`${tag} ${v}: ${res.join('; ')}`); else console.log(`✓ ${tag} ${v.padEnd(15)} ${String(txt.length).padStart(6)} Zeichen${checks ? `, ${CHECKS[v].length} Prüfungen` : ''}`); }
    else if (res.length) fail(`${tag} ${v} (Lauf ${run + 1}): ${res.join('; ')}`);
  }
  if (errs.length) { bad += errs.length; console.log(`✗ ${tag}: ${errs.length} Skriptfehler\n  ${errs.slice(0, 10).join('\n  ')}`); }
  await page.context().close();
  return sums;
}

const t0 = Date.now(), runs = [];
try {
  for (let run = 0; run < RUNS; run++) {
    const a = await pass(run, { scope: '08111000', viewport: { width: 1440, height: 900 }, checks: true, tag: 'Desktop Stuttgart' });
    const b = await pass(run, { scope: '08416041', viewport: { width: 390, height: 844 }, checks: false, tag: 'Handy Tübingen' });
    if (run === 0) await pass(run, { scope: '08111000', viewport: { width: 1280, height: 900 }, checks: false, tag: 'Englisch Stuttgart', lang: 'en' });
    if (run === 0 && !ONLY) { // Filter „Land“ (28.11.2026): Datenstand laender/AT/ (Fixture-Server spiegelt die Wurzel), alle Ansichten ohne Fehler
      await pass(run, { scope: '08111000', viewport: { width: 1440, height: 900 }, checks: false, tag: 'Land Österreich', query: '&land=AT' });
      const { page, errs, close } = await openFixturePage(browser, { port: PORT, fx, scope: '08111000', viewport: { width: 1440, height: 900 }, query: '&land=AT' });
      const reqs = []; page.on('request', (q) => { const u = new URL(q.url()); if (u.pathname.startsWith('/d/')) reqs.push(u.pathname); });
      await page.reload({ waitUntil: 'load' }); await settledText(page, 'live'); await page.waitForTimeout(800);
      const r = /** @type {any} */ (await page.evaluate(() => ({ brand: document.querySelector('.brand small')?.textContent || '', land: /** @type {HTMLSelectElement} */ (document.getElementById('sel-land'))?.value, opts: [...document.querySelectorAll('#sel-land option')].map(o => o.textContent),
        group: document.querySelector('#sel-scope optgroup')?.getAttribute('label'), first: document.querySelector('#sel-scope option')?.textContent })));
      r.res = reqs.filter(n => /latest(-core)?\.json$/.test(n));
      await close();
      const ok = /Österreich/.test(r.brand) && r.land === 'AT' && r.opts.includes('Deutschland') && r.opts.includes('Österreich') && r.group === 'Testregion Süd' && /Österreich/.test(r.first || '') && r.res.length && r.res.every(n => n.includes('/d/laender/AT/'));
      if (!ok || errs.length) fail(`Land Österreich: ${JSON.stringify(r).slice(0, 400)}${errs.length ? ` · Skriptfehler ${errs.slice(0, 3).join('; ')}` : ''}`);
      else console.log('✓ Land Österreich: Datenstand laender/AT/, Auswahl, Region als Gruppe, „Deutschland“ im Text ersetzt');
    }
    runs.push({ a, b });
  }
  // S3.8: Datenmenge je frisch geöffneter Ansicht (Desktop Stuttgart)
  for (const v of Object.keys(BYTE_BUDGET_KB).filter(x => !ONLY || ONLY.includes(x))) {
    byteView = v;
    const { page, close } = await openFixturePage(browser, { port: PORT, fx, scope: '08111000', viewport: { width: 1440, height: 900 }, hash: v });
    await settledText(page, v); await page.waitForTimeout(500); await close(); byteView = null;
    const files = Object.entries(viewBytes[v] || {}).sort((a, b) => b[1] - a[1]), kb = files.reduce((a, [, n]) => a + n, 0) / 1024, lim = BYTE_BUDGET_KB[v];
    const top = files.slice(0, 4).map(([f, n]) => `${f} ${(n / 1024).toFixed(0)}`).join(', ');
    if (lim && kb > lim) fail(`Datenmenge ${v}: ${kb.toFixed(0)} KB gzip über Budget ${lim} KB (${top})`);
    else console.log(`✓ Datenmenge ${v.padEnd(9)} ${kb.toFixed(0).padStart(4)} KB gzip${lim ? ` (Budget ${lim} KB)` : ' (ohne Budget)'} · ${top}`);
  }
  // S3.8 Rest: Start in der Disposition mit latest-core.json – gleicher Text wie ohne latest-core.json (älterer Datenstand: Start mit latest.json),
  // auch nach dem Wechsel in Ansichten, die latest.json nachladen
  if (!ONLY) {
    const seq = ['ops', 'live', 'sources', 'staedte'], got = {};
    const age = (s) => s.replace(/\b\d+ Min\./g, 'x Min.'); // Spalte „Alter“ läuft mit der Uhr weiter: die beiden Aufrufe können eine Minutengrenze kreuzen
    for (const [tag, missing] of /** @type {Array<[string, string[]]>} */ ([['voll', ['latest-core.json']], ['lite', []]])) {
      byteView = tag;
      const { page, errs, close } = await openFixturePage(browser, { port: PORT, fx, scope: '08111000', viewport: { width: 1440, height: 900 }, hash: 'ops', missing });
      got[tag] = {}; for (const v of seq) { if (v !== 'ops') await page.evaluate((x) => { location.hash = x; }, v); got[tag][v] = createHash('sha1').update(age(mask(await settledText(page, v)))).digest('hex').slice(0, 10); }
      await close(); byteView = null; if (errs.length) fail(`Start in der Disposition (${tag}): Skriptfehler ${errs.slice(0, 3).join('; ')}`);
    }
    const files = Object.keys(viewBytes.lite || {}), diff = seq.filter(v => got.lite[v] !== got.voll[v]);
    if (diff.length || !files.includes('latest-core.json') || !files.includes('latest.json')) fail(`Start in der Disposition: ${diff.length ? `anders als mit latest.json: ${diff.join(', ')}` : ''}${files.includes('latest-core.json') ? '' : ' latest-core.json nicht geladen'}${files.includes('latest.json') ? '' : ' latest.json beim Wechsel nicht nachgeladen'}`);
    else console.log(`✓ Start in der Disposition mit latest-core.json: ${seq.join(', ')} gleich wie mit latest.json, latest.json erst beim Wechsel`);
  }
  // S5.6: jeder alte Link (Ansicht, Alias) landet in der passenden Ansicht; ?rolle= ohne Ansicht startet in der Ansicht der Rolle; S4.8: Erstbesuch-Karte
  if (!ONLY) {
    const src = await readFile(new URL('../web/app-router.js', import.meta.url), 'utf8');
    const views = JSON.parse(src.match(/export const VIEWS = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
    const alias = Object.fromEntries([...src.match(/export const VIEW_ALIAS = \{([^}]*)\}/)[1].matchAll(/'?([\wäöüß-]+)'?: '([\w-]+)'/g)].map(m => [m[1], m[2]]));
    const links = [...views.map(v => [v, v]), ...Object.entries(alias)];
    const { page, close } = await openFixturePage(browser, { port: PORT, fx, scope: '08111000', viewport: { width: 1280, height: 900 } });
    const wrong = [];
    for (const [h, want] of links) { await page.evaluate((x) => { location.hash = x; }, h); await page.waitForFunction((w) => document.querySelector('section.view.active')?.id === w, `view-${want}`, { timeout: 3000 }).catch(() => null); const got = await page.evaluate(() => document.querySelector('section.view.active')?.id); if (got !== `view-${want}`) wrong.push(`#${h} → ${got} statt view-${want}`); }
    await close();
    if (wrong.length) fail(`alte Links: ${wrong.slice(0, 6).join('; ')}`); else console.log(`✓ alte Links: ${links.length} Ansichten und Aliasse landen in der passenden Ansicht`);
    for (const [role, want] of [['betrieb', 'ops'], ['analyse', 'usage'], ['stadt', src.match(/stadt: '([\w-]+)'/)[1]]]) {
      const o = await openFixturePage(browser, { port: PORT, fx, scope: '08111000', viewport: { width: 1280, height: 900 }, hash: '', query: `&rolle=${role}` });
      const got = await o.page.waitForFunction(() => document.querySelector('section.view.active')?.id, null, { timeout: 15000 }).then(h => h.jsonValue()).catch(() => null);
      await o.close(); if (got !== `view-${want}`) fail(`?rolle=${role}: ${got} statt view-${want}`); else console.log(`✓ ?rolle=${role} startet in ${want}`);
    }
    const fv = await openFixturePage(browser, { port: PORT, fx, scope: '08111000', viewport: { width: 390, height: 844 }, firstVisit: true });
    const card = await fv.page.waitForSelector('#first-visit:not([hidden]) button[data-role="betrieb"]', { timeout: 15000 }).catch(() => null);
    // AN-3: die Karte am Handy lässt die Kennzahlen der Antwort frei
    const cov = await fv.page.evaluate(() => { const k = document.querySelector('#view-live .ans-k')?.getBoundingClientRect(), c = document.querySelector('#first-visit:not([hidden])')?.getBoundingClientRect(); return k && c ? Math.round(k.bottom - c.top) : null; });
    if (cov == null || cov > 0) fail(`Erstbesuch-Karte deckt die Kennzahlen zu (${cov} px)`); else console.log(`✓ Erstbesuch-Karte lässt die Kennzahlen frei (${-cov} px Abstand)`);
    if (!card) fail('Erstbesuch-Karte fehlt'); else { await card.click(); await fv.page.waitForTimeout(300); const v = await fv.page.evaluate(() => [location.hash, localStorage.getItem('mp-rolle'), !!document.querySelector('#first-visit[hidden]')]);
      if (v[0] !== '#ops' || v[1] !== 'betrieb' || !v[2]) fail(`Erstbesuch-Karte: ${JSON.stringify(v)}`); else console.log('✓ Erstbesuch-Karte: Wahl „Betrieb“ öffnet die Disposition und wird gemerkt'); }
    await fv.close();
    // 21.11.2026: Flotte und Art der Disposition (?op=, ?type=) dürfen beim Wechsel per Menü nicht zum Filter der Übersicht werden
    const lk = await openFixturePage(browser, { port: PORT, fx, scope: '08111000', viewport: { width: 1280, height: 900 } });
    await lk.page.evaluate(() => { location.hash = 'ops'; }); await lk.page.waitForFunction(() => /[?&]type=/.test(location.search), null, { timeout: 15000 }).catch(() => null);
    const inOps = await lk.page.evaluate(() => location.search);
    await lk.page.click('nav a[href="#live"]'); await lk.page.waitForFunction(() => document.querySelector('section.view.active')?.id === 'view-live', null, { timeout: 5000 }).catch(() => null);
    const after = await lk.page.evaluate(() => [/** @type {HTMLSelectElement} */ (document.querySelector('#sel-type')).value, location.search]);
    await lk.close();
    if (after[0] !== 'all' || /[?&](type|op)=/.test(after[1])) fail(`Disposition → Übersicht: Filter ${after[0]}, Adresse ${after[1]} (in der Disposition ${inOps})`);
    else console.log(`✓ Disposition → Übersicht: Filter bleibt „alle Arten“ (Disposition ${inOps})`);
  }
  // AD-1/AD-2 (15.12.2026): lange Ansichten am Handy – erster Abschnitt offen, Rest zu; Sprungleiste öffnet ihr Ziel; „Alle aufklappen“
  // und zurück; Zustand gemerkt. Bericht und Quellen ohne seitliches Verschieben.
  if (!ONLY) {
    const o = await openFixturePage(browser, { port: PORT, fx, scope: '08111000', viewport: { width: 390, height: 844 }, hash: 'prognose' });
    await settledText(o.page, 'prognose'); await o.page.waitForFunction(() => document.querySelector('#view-prognose .secf-all'), null, { timeout: 8000 }).catch(() => null);
    const r = /** @type {any} */ (await o.page.evaluate(async () => {
      const v = /** @type {HTMLElement} */ (document.getElementById('view-prognose')), ps = [...v.querySelectorAll('.panel.secf')], st = () => ps.map(p => (p.classList.contains('shut') ? 0 : 1)).join('');
      const all = /** @type {HTMLElement|null} */ (v.querySelector('.secf-all')), out = { n: ps.length, start: st(), chip: false, all: '', allTxt: '', none: '', mem: '' };
      const chip = /** @type {HTMLElement|undefined} */ (v.querySelectorAll('.toc [data-toc]')[3]);
      if (chip) { chip.click(); await new Promise((ok) => setTimeout(ok, 300)); out.chip = !document.getElementById(chip.dataset.toc || '')?.closest('.panel')?.classList.contains('shut'); }
      all?.click(); out.all = st(); out.allTxt = all?.textContent || ''; all?.click(); out.none = st(); out.mem = localStorage.getItem('mp-fold') || '';
      return out;
    }));
    const wide = {}; for (const v of ['bericht', 'sources']) { await o.page.evaluate((x) => { location.hash = x; }, v); await settledText(o.page, v); await o.page.waitForTimeout(800); wide[v] = await o.page.evaluate(() => document.documentElement.scrollWidth); }
    await o.close();
    const n = r.n, ok = n >= 4 && r.start === `1${'0'.repeat(n - 1)}` && r.chip && r.all === '1'.repeat(n) && r.allTxt === 'Alle zuklappen' && r.none === '0'.repeat(n) && /view-prognose/.test(r.mem) && wide.bericht <= 390 && wide.sources <= 390;
    if (!ok) fail(`Abschnitte am Handy: ${JSON.stringify({ ...r, mem: r.mem.slice(0, 80), wide })}`);
    else console.log(`✓ Abschnitte am Handy: Prognose ${n} Abschnitte, erster offen, Sprungleiste öffnet, alle auf/zu, gemerkt; Bericht und Quellen ${wide.bericht}/${wide.sources} px breit`);
  }
  // AE (15.12.2026): Gebiet schneller wählen – Schnellwahl oben in der Gebietsliste („In meiner Nähe“, zuletzt gewählt), „Fertig“ unter dem
  // Filter am Handy, „Mein Standort“ auf der Karte, Start ohne Gebiet im Link im zuletzt gewählten Gebiet (das Gebiet aus dem Link,
  // Stuttgart, steht nur in der Schnellwahl)
  if (!ONLY) {
    const o = await openFixturePage(browser, { port: PORT, fx, scope: '08111000', viewport: { width: 390, height: 844 }, hash: 'live' });
    await o.context.grantPermissions(['geolocation']); await o.context.setGeolocation({ latitude: 48.5216, longitude: 9.0576 }); // Tübingen
    await settledText(o.page, 'live');
    const r = /** @type {any} */ (await o.page.evaluate(async () => {
      const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), out = { top: /** @type {string[]} */ ([]), scope: '', stored: /** @type {any[]} */ ([]), closed: false, dots: 0 };
      document.getElementById('filters-sum')?.click(); /** @type {HTMLElement} */ (document.querySelector('label[data-f="scope"] .combo input')).click(); await wait(200);
      out.top = [...document.querySelectorAll('label[data-f="scope"] .combo-pop [role=group] [role=option]')].map(x => (x.textContent || '').trim());
      /** @type {HTMLElement|null} */ (document.querySelector('label[data-f="scope"] .combo-pop .combo-near'))?.click(); await wait(1500);
      out.scope = new URLSearchParams(location.search).get('scope') || ''; out.stored = [localStorage.getItem('mp-scope'), localStorage.getItem('mp-recent')];
      document.getElementById('filters-done')?.click(); out.closed = !document.getElementById('filters')?.classList.contains('open');
      /** @type {HTMLElement|null} */ (document.querySelector('#map .mk-locate a'))?.click(); await wait(1500);
      out.dots = document.querySelectorAll('#map .leaflet-mk-loc-pane path').length;
      return out;
    }));
    await o.page.goto(`http://127.0.0.1:${PORT}/?data=/d/#live`, { waitUntil: 'load' }); await settledText(o.page, 'live');
    const back = await o.page.evaluate(() => new URLSearchParams(location.search).get('scope'));
    await o.close();
    const ok = /In meiner Nähe/.test(r.top[0] || '') && r.scope === '08416041' && r.stored[0] === '08416041' && r.stored[1] === '["08416041","08111000"]' && r.closed && r.dots === 2 && back === '08416041';
    if (!ok) fail(`Gebiet schneller wählen: ${JSON.stringify({ ...r, back })}`);
    else console.log('✓ Gebiet schneller wählen: In meiner Nähe → Tübingen, gemerkt, Fertig klappt zu, Mein Standort auf der Karte, Start ohne Gebiet in Tübingen');
  }
  // AF (15.12.2026): Teilen am Handy – Knopf „Link teilen“, Titel mit Gebiet, Teilen-Dialog mit Antwortsatz ohne Datenzustand
  if (!ONLY) {
    const o = await openFixturePage(browser, { port: PORT, fx, scope: '08111000', viewport: { width: 390, height: 844 }, hash: 'live', touch: true });
    await o.page.addInitScript(() => { /** @type {any} */ (navigator).share = async (/** @type {any} */ d) => { /** @type {any} */ (window).__shared = d; }; });
    await o.page.reload(); await settledText(o.page, 'live');
    const r = /** @type {any} */ (await o.page.evaluate(async () => {
      const lab = document.getElementById('btn-share')?.textContent, title = document.title;
      document.getElementById('btn-share')?.click(); await new Promise((ok) => setTimeout(ok, 300));
      return { lab, title, shared: /** @type {any} */ (window).__shared };
    }));
    await o.close();
    const ok = r.lab === 'Link teilen' && r.title === 'Übersicht – Stuttgart – Mobility Pulse' && r.shared?.title === r.title && /^Verfügbar sind .+ Fahrzeuge in Stuttgart.*\.$/.test(r.shared?.text || '') && /scope=08111000/.test(r.shared?.url || '');
    if (!ok) fail(`Teilen am Handy: ${JSON.stringify(r)}`);
    else console.log(`✓ Teilen am Handy: „${r.lab}“, Titel „${r.title}“, Text „${r.shared.text}“`);
  }
  // AH-2/AH-3 (15.12.2026): Gemeinde ohne eigene Prognose – Ausweg zur nächsten Gemeinde mit Reihe statt Sackgasse, keine Zeile „noch kein Wert“
  if (!ONLY || ONLY.includes('prognose')) {
    const drop = (d) => { for (const day of Object.values(d.days || {})) for (const k of Object.keys(day)) if (k === 'ags:08416041' || k.startsWith('g:08416041|')) delete day[k]; return d; };
    const o = await openFixturePage(browser, { port: PORT, fx, scope: '08416041', viewport: { width: 390, height: 844 }, hash: 'prognose', touch: true, patch: { 'forecast/series.json': drop } });
    await o.page.waitForSelector('#view-prognose .view-answer [data-fv-ags]', { timeout: 30000 }).catch(() => null);
    const r = await o.page.evaluate(() => { const a = document.querySelector('#view-prognose .view-answer .answer'); return { s: a?.querySelector('.ans-s')?.textContent?.replace(/\s+/g, ' ').trim(), k: a?.querySelectorAll('.ans-kpi').length, none: a?.classList.contains('ans-none'), chips: [...(a?.querySelectorAll('[data-fv-ags]') || [])].map(b => b.textContent) }; });
    await o.page.click('#view-prognose .view-answer [data-fv-ags="08111000"]').catch(() => null);
    await o.page.waitForFunction(() => /^Erwartet werden .+ in Stuttgart/.test(document.querySelector('#view-prognose .view-answer .ans-s')?.textContent?.trim() || ''), null, { timeout: 20000 }).catch(() => null);
    const after = await o.page.evaluate(() => document.querySelector('#view-prognose .view-answer .ans-s')?.textContent?.replace(/\s+/g, ' ').trim() || '');
    await o.close();
    const ok = /^Für diese Auswahl gibt es keine eigene Prognose\. .*Nächste Gemeinden mit Prognose:/.test(r.s || '') && r.k === 0 && r.none && r.chips[0] === 'Stuttgart, 29 km' && r.chips.at(-1) === 'Deutschland gesamt' && /^Erwartet werden .+ in Stuttgart/.test(after);
    if (!ok) fail(`Prognose ohne eigene Reihe: ${JSON.stringify(r)} → „${after.slice(0, 80)}“`);
    else console.log(`✓ Prognose ohne eigene Reihe: ${r.chips.join(' | ')}, ohne leere Kennzahlen; Tipp führt nach Stuttgart`);
  }
  // S5.5: Kommunal-Bericht im Druck – Antwort und Kennzahlen vorn, der Kern endet nach höchstens zwei A4-Seiten (Inhalt 186 × 269 mm), Anhang danach
  if (!ONLY) {
    const o = await openFixturePage(browser, { port: PORT, fx, scope: '08111000', viewport: { width: 703, height: 1016 }, hash: 'bericht' });
    await settledText(o.page, 'bericht');
    await o.page.evaluate(() => { window.print = () => {}; });
    await o.page.click('#view-bericht button[data-rp="print"]');
    await o.page.waitForSelector('.rp-print-root .rp-appendix', { state: 'attached', timeout: 20000 }).catch(() => null);
    await o.page.emulateMedia({ media: 'print' });
    const m = await o.page.evaluate(() => { const r = document.querySelector('.rp-print-root'), a = r?.querySelector('.rp-appendix'), ans = r?.querySelector('.answer');
      return r && a ? { core: a.getBoundingClientRect().top - r.getBoundingClientRect().top, answerFirst: !!ans && ans.getBoundingClientRect().top < (r.querySelector('table')?.getBoundingClientRect().top ?? Infinity) } : null; });
    await o.close();
    const page = 269 / 25.4 * 96;
    if (!m) fail('Bericht im Druck: Anhang nicht gefunden');
    else if (!m.answerFirst || m.core > 2 * page) fail(`Bericht im Druck: Kern ${(m.core / page).toFixed(2)} Seiten${m.answerFirst ? '' : ', Antwort nicht vorn'}`);
    else console.log(`✓ Bericht im Druck: Antwort vorn, Kern ${(m.core / page).toFixed(2)} Seiten (höchstens 2), Anhang ab neuer Seite`);
  }
  // Suchfeld der Gebietswahl (web/combo.js, 14.11.2026): Tippen filtert, Enter wählt und setzt das Gebiet, Escape stellt die Wahl wieder her.
  // Ohne Suche steht seit AE-3 (15.12.2026) die Schnellwahl „In meiner Nähe“ oben, dann die ganze Liste
  if (!ONLY) {
    const { page, errs, close } = await openFixturePage(browser, { port: PORT, fx, scope: 'DE', viewport: { width: 1280, height: 900 } });
    await page.waitForSelector('#sel-scope option[value="08416041"]', { state: 'attached', timeout: 30000 });
    const inp = page.locator('label[data-f="scope"] input[role="combobox"]'), opts = () => page.$$eval('label[data-f="scope"] [role="option"]', o => o.map(x => (x.textContent || '').trim()));
    await inp.click(); const all = await opts();
    await inp.pressSequentially('tüb'); const hit = await opts();
    // AI-1: erst ein Bild, dann zeichnen – die Ansicht trägt dazwischen aria-busy, danach nicht mehr
    await page.evaluate(() => { const w = /** @type {any} */ (window); w.__busy = []; new MutationObserver(ms => ms.forEach(m => w.__busy.push(`${/** @type {Element} */ (m.target).id}:${/** @type {Element} */ (m.target).getAttribute('aria-busy')}`))).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['aria-busy'] }); });
    await inp.press('Enter'); const scope = await page.waitForFunction(() => new URL(location.href).searchParams.get('scope') === '08416041', null, { timeout: 5000 }).then(() => '08416041', () => new URL(page.url()).searchParams.get('scope'));
    const busy = await page.waitForFunction(() => !document.querySelector('section.view[aria-busy]') && /** @type {any} */ (window).__busy.length >= 2, null, { timeout: 15000 }).then(() => page.evaluate(() => /** @type {any} */ (window).__busy.join(',')), () => 'Zeitüberschreitung');
    const v1 = await inp.inputValue(), exp = await inp.getAttribute('aria-expanded');
    await inp.click(); await inp.fill('xyz'); const none = await page.$eval('label[data-f="scope"] .combo-note', e => e.textContent || '');
    await inp.press('Escape'); const v2 = await inp.inputValue();
    await close();
    const ok = all.length === 4 && /In meiner Nähe/.test(all[0]) && hit.length === 1 && /^Tübingen/.test(hit[0]) && scope === '08416041' && v1 === 'Tübingen' && exp === 'false' && /Nichts passt zu „xyz“/.test(none) && v2 === 'Tübingen' && busy === 'view-live:true,view-live:null' && !errs.length;
    if (ok) console.log('✓ Suchfeld Gebiet: „tüb“ zeigt nur Tübingen, Enter wählt (scope=08416041), Ansicht kurz aria-busy, kein Treffer mit Hinweis, Escape stellt die Wahl wieder her');
    else fail(`Suchfeld Gebiet: ${JSON.stringify({ all, hit, scope, v1, exp, none, v2, busy, errs: errs.slice(0, 3) })}`);
  }
  // S3.7: passt die MAJOR-Version einer Datei nicht zur Seite, erscheint ein Hinweis (hier status.json mit 9.0)
  if (!ONLY) {
    const { page, close } = await openFixturePage(browser, { port: PORT, fx, scope: '08111000', viewport: { width: 1280, height: 900 }, patch: { 'status.json': (d) => ({ ...d, schemaVersion: '9.0' }) } });
    const ok = await page.waitForFunction(() => /Datenformat passt nicht zur Seite: status\.json hat Version 9\.0/.test(document.getElementById('notice')?.innerText || ''), null, { timeout: 15000 }).then(() => true, () => false);
    if (ok) console.log('✓ Hinweis bei abweichender Formatversion (status.json 9.0)'); else fail('kein Hinweis bei abweichender Formatversion (status.json 9.0)');
    await close();
  }
  // 2.1.2027: sind die nutzbaren Quellen überwiegend älter als 30 Min., sagen Kopfzeile und Antwort das – vorher „Datenlage gut … 0 davon aktuell“
  if (!ONLY || ONLY.includes('live')) {
    const { page, close } = await openFixturePage(browser, { port: PORT, fx, scope: '08111000', viewport: { width: 1280, height: 900 }, patch: { 'latest.json': (d) => ({ ...d, sources: d.sources.map(r => (r.feedAgeMs == null ? r : { ...r, feedAgeMs: r.feedAgeMs + 35 * 60e3 })) }) } });
    await page.waitForSelector('#view-live .answer .health', { state: 'attached', timeout: 30000 });
    const head = await page.evaluate(() => document.getElementById('filter-count')?.textContent || ''), answer = await page.evaluate(() => document.querySelector('#view-live .answer .health')?.textContent || '');
    if (/leicht verzögert/.test(head) && !/0 davon aktuell/.test(head) && /Daten leicht verzögert/.test(answer)) console.log('✓ Verzögerte Quellen: Kopfzeile und Antwort sagen es'); else fail(`Verzögerte Quellen: Kopfzeile „${head}“, Antwort „${answer}“`);
    await close();
  }
  // 2.1.2027: Lizenz als lange Adresse (Bolt) steht in den Datenauflagen als kurzer Link
  if (!ONLY || ONLY.includes('auflagen')) {
    const LIC = 'https://bolt.eu/en/legal/security-gbfs-license/?category=micromobility';
    const patch = { 'latest.json': (j) => { for (const s of j.sources || []) s.license = LIC; return j; } };
    const { page, close } = await openFixturePage(browser, { port: PORT, fx, scope: '08111000', viewport: { width: 1440, height: 900 }, hash: 'auflagen', patch });
    await page.waitForSelector('#auflagen-panel td', { timeout: 30000 });
    const raw = await viewProblems(page, 'auflagen'), links = await page.evaluate(() => [...document.querySelectorAll('#auflagen-panel td a')].map(a => `${a.textContent} ${a.getAttribute('href')}`));
    if (!raw.length && links.some(l => l === `bolt.eu ↗ ${LIC}`)) console.log('✓ Datenauflagen: lange Lizenzadresse als kurzer Link'); else fail(`Datenauflagen Lizenz: ${raw.join('; ')} · Links ${links.slice(0, 2).join(', ') || 'keine'}`);
    await close();
  }
  // 2.1.2027: Die Prognose-Kopfzeile zeigt nur gesetzte Filter (die Auswahl selbst steht in der Filterleiste oben)
  if (!ONLY || ONLY.includes('prognose')) {
    const { page, close } = await openFixturePage(browser, { port: PORT, fx, scope: '08111000', viewport: { width: 1440, height: 900 }, hash: 'prognose' });
    await page.waitForSelector('#view-prognose .fv-top', { timeout: 30000 });
    const bar = () => page.evaluate(() => { const x = document.querySelector('#view-prognose .fv-top'); return { dim: x?.querySelectorAll('.fv-pill.dim').length, pills: [...(x?.querySelectorAll('.fv-pill') || [])].map(p => p.textContent), all: !!x?.querySelector('[data-fv-clear="all"]'), hint: !!x?.querySelector('.hint') }; });
    const b = await bar();
    if (b.dim === 0 && b.pills.length === 1 && /Stuttgart/.test(b.pills[0] || '') && !b.all && !b.hint) console.log('✓ Prognose-Kopfzeile: nur gesetzte Filter'); else fail(`Prognose-Kopfzeile: ${JSON.stringify(b)}`);
    await close();
  }
  // F33: Zeitraffer der Bestandsdichte – Ebene wählen, Band wechselt beim Abspielen, GIF entsteht (GIF89a, mehrere Bilder)
  if (!ONLY || ONLY.includes('live')) {
    const { page, errs, close } = await openFixturePage(browser, { port: PORT, fx, scope: '08111000', viewport: { width: 1280, height: 900 }, hash: 'live' });
    await page.waitForSelector('#sel-layer', { timeout: 20000 }); await page.selectOption('#sel-layer', 'timelapse');
    const lab0 = await page.waitForFunction(() => document.getElementById('tl-label')?.textContent || null, null, { timeout: 30000 }).then(h => h.jsonValue(), () => null);
    const leg = await page.evaluate(() => document.getElementById('map-legend')?.innerText || '');
    await page.click('#tl-play').catch(() => null);
    const lab1 = await page.waitForFunction((a) => { const x = document.getElementById('tl-label')?.textContent; return x && x !== a ? x : null; }, lab0, { timeout: 8000 }).then(h => h.jsonValue(), () => null);
    await page.click('#tl-play').catch(() => null);
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }).catch(() => null), page.click('#tl-gif').catch(() => null)]);
    const buf = dl ? await readFile(await dl.path()) : null, head = buf ? buf.subarray(0, 6).toString('latin1') : '';
    if (!lab0 || !lab1 || !/Mittel verfügbarer Fahrzeuge je Zelle, \d\d\.\d\d\.2026, [\d.]+ Zellen/.test(leg) || head !== 'GIF89a' || buf.length < 2000 || errs.length) fail(`Zeitraffer: ${JSON.stringify({ lab0, lab1, leg: leg.slice(0, 120), head, size: buf?.length, errs: errs.slice(0, 2) })}`);
    else console.log(`✓ Zeitraffer Stuttgart: ${lab0} → ${lab1}, GIF ${Math.round(buf.length / 1024)} KB (${dl.suggestedFilename()})`);
    await close();
  }
  // S6.5: Akku-Prognose für einen Anbieter mit Ladestand (Dott Stuttgart): Satz, Zonen, CSV, Häkchen plant die Tauschtouren neu
  if (!ONLY || ONLY.includes('ops')) {
    const { page, errs, close } = await openFixturePage(browser, { port: PORT, fx, scope: '08111000', viewport: { width: 1280, height: 900 }, hash: 'ops', query: '&op=Dott' });
    const sub = await page.waitForFunction(() => { const x = document.getElementById('ops-akku-sub')?.textContent || ''; return /fallen voraussichtlich/.test(x) ? x : null; }, null, { timeout: 60000 }).then(h => h.jsonValue()).catch(() => null);
    const rows = await page.evaluate(() => document.querySelectorAll('#ops-akku tbody tr').length), csv = await page.evaluate(() => !!document.querySelector('#ops-akku-csv:not([disabled])'));
    const before = await page.evaluate(() => document.getElementById('ops-runs')?.innerText || '');
    await page.click('#ops-akku-swap').catch(() => null);
    const replanned = await page.waitForFunction((b) => (document.getElementById('ops-runs')?.innerText || '') !== b, before, { timeout: 30000 }).then(() => true, () => false);
    const m = /fallen voraussichtlich ([\d.]+) von ([\d.]+) verfügbaren Fahrzeugen mit Ladestand unter 20 %, ([\d.]+) sind schon darunter/.exec(sub || '');
    if (!m || rows < 5 || !csv || !replanned || errs.length) fail(`Akku-Prognose Dott: ${JSON.stringify({ sub, rows, csv, replanned, errs: errs.slice(0, 2) })}`);
    else console.log(`✓ Akku-Prognose Dott Stuttgart: ${m[1]} von ${m[2]} bis 8 Uhr unter 20 % (${m[3]} schon darunter), ${rows} Zonen, Häkchen plant die Tauschtouren neu`);
    await close();
  }
  // F31: Plan merken und Erfolgskontrolle (Disposition Stuttgart, Voi): Zeile mit Gemeinde und Anbieter, Status oder Auswertung, Entfernen
  if (!ONLY || ONLY.includes('ops')) {
    const { page, errs, close } = await openFixturePage(browser, { port: PORT, fx, scope: '08111000', viewport: { width: 1280, height: 900 }, hash: 'ops', query: '&op=Voi' });
    const btn = await page.waitForSelector('#ops-chk-save:not([disabled])', { timeout: 60000 }).catch(() => null);
    if (btn) await btn.click();
    const row = await page.waitForFunction(() => { const r = /** @type {HTMLElement|null} */ (document.querySelector('#ops-chk tbody tr')); return r ? r.innerText : null; }, null, { timeout: 30000 }).then(h => h.jsonValue(), () => null);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('mp-plan-kontrolle') || '[]').length);
    await page.click('#ops-chk button[data-at]').catch(() => null);
    const gone = await page.waitForFunction(() => !document.querySelector('#ops-chk tbody tr') && /Noch kein Plan gemerkt/.test(document.getElementById('ops-chk-out')?.innerText || ''), null, { timeout: 10000 }).then(() => true, () => false);
    if (!btn || !/Stuttgart · Voi/.test(row || '') || !/(wartet auf das nächste Zeitfenster|\d+ von \d+|keine Zelldaten)/.test(row || '') || stored !== 1 || !gone || errs.length) fail(`Plan-Erfolgskontrolle: ${JSON.stringify({ btn: !!btn, row, stored, gone, errs: errs.slice(0, 2) })}`);
    else console.log(`✓ Plan-Erfolgskontrolle: gemerkt (${(row || '').replace(/\s+/g, ' ').trim()}), entfernt`);
    await close();
  }
  // S8.4: Abstellflächen-Planer gegen ein Ersatz-Overpass (Straßenraster mit Gehwegen, Haltestellen an den Kreuzungen, zwei vorhandene Flächen)
  if (!ONLY || ONLY.includes('umfeld')) {
    const { page, errs, close } = await openFixturePage(browser, { port: PORT, fx, scope: '08111000', viewport: { width: 1280, height: 900 }, hash: 'umfeld' });
    await page.route('**/api/interpreter', (route) => {
      const m = /\(([\d.]+),([\d.]+),([\d.]+),([\d.]+)\)/.exec(decodeURIComponent((route.request().postData() || '').replace(/\+/g, ' ')));
      const [s, w, n, e] = m ? m.slice(1).map(Number) : [0, 0, 0, 0], els = []; let id = 1;
      for (let la = s; la <= n; la += 0.0011) els.push({ type: 'way', id: id++, nodes: [id * 10, id * 10 + 1], tags: { highway: 'residential', sidewalk: 'both' }, geometry: [{ lat: la, lon: w }, { lat: la, lon: e }] });
      for (let lo = w; lo <= e; lo += 0.0016) els.push({ type: 'way', id: id++, nodes: [id * 10, id * 10 + 1], tags: { highway: 'residential' }, geometry: [{ lat: s, lon: lo }, { lat: n, lon: lo }] });
      els.push({ type: 'node', id: 9e6, lat: (s + n) / 2, lon: (w + e) / 2, tags: { highway: 'bus_stop' } }, { type: 'node', id: 9e6 + 1, lat: 48.7840, lon: 9.1822, tags: { amenity: 'kick-scooter_parking' } }, { type: 'node', id: 9e6 + 2, lat: 48.7766, lon: 9.1856, tags: { amenity: 'bicycle_rental' } });
      return route.fulfill({ json: { elements: els } });
    });
    const form = await page.waitForSelector('#geo-plan-form', { timeout: 30000 }).then(() => true, () => false);
    if (form) { await page.fill('#geo-plan-k', '12'); await page.click('#geo-plan-form button[type=submit]'); }
    const st = form ? await page.waitForFunction(() => { const x = document.getElementById('geo-plan-status')?.textContent || ''; return /Vorschläge decken/.test(x) ? x : null; }, null, { timeout: 60000 }).then(h => h.jsonValue()).catch(() => null) : null;
    const rows = await page.evaluate(() => document.querySelectorAll('#geo-plan tbody tr').length), csv = await page.evaluate(() => !!document.querySelector('#geo-plan-csv:not([disabled])'));
    const m = /(\d+) Vorschläge decken ([\d.]+) von ([\d.]+) Fahrtenden ab/.exec(String(st || ''));
    if (!m || rows !== +m[1] || !csv || errs.length) fail(`Abstellflächen-Planer: ${JSON.stringify({ st, rows, csv, errs: errs.slice(0, 2) })}`);
    else console.log(`✓ Abstellflächen-Planer Stuttgart (synthetisch): ${m[1]} Vorschläge decken ${m[2]} von ${m[3]} Fahrtenden, CSV bereit`);
    await close();
  }
  // E-Roller ohne Volumen (18.11.2026): keine Schein-Prognose, sondern Stand je Anbieter mit Befund und nächstem Schritt
  if (!ONLY || ONLY.includes('prognose')) {
    const { page, errs, close } = await openFixturePage(browser, { port: PORT, fx, scope: 'DE', viewport: { width: 1280, height: 900 }, hash: 'prognose', query: '&type=moped' });
    const txt = await page.waitForFunction(() => { const x = document.querySelector('#view-prognose')?.textContent || document.body.textContent || ''; return /Warum keine Prognose\?/.test(x) ? x : null; }, null, { timeout: 30000 }).then(h => h.jsonValue()).catch(() => null);
    const x = String(txt || '').replace(/\s+/g, ' ');
    if (!/Für E-Roller gibt es derzeit keine Prognose\. Gezählt wurden in den letzten \d Tagen im Mittel [\d,]+ Fahrtbeginne je Tag/.test(x) || !/Geprüft wird bei jedem Sammler-Lauf, alle 20 Min\./.test(x) || /Erwartet werden bis Tagesende/.test(x) || /moped/.test(x) || errs.length) fail(`E-Roller-Prognose: ${JSON.stringify({ x: x.slice(0, 300), errs: errs.slice(0, 2) })}`);
    else console.log(`✓ E-Roller ohne Volumen: ${(/Für E-Roller[^.]*\.[^.]*\./.exec(x) || [''])[0]}`);
    await close();
  }
  // ÖPNV-Live-Karte: Klick auf ein Fahrzeug zeigt Ziel und die nächsten Halte mit Uhrzeit
  if (!ONLY || ONLY.includes('oepnv')) {
    const { page, errs, close } = await openFixturePage(browser, { port: PORT, fx, scope: '08111000', viewport: { width: 1280, height: 900 }, hash: 'oepnv' });
    const veh = await page.waitForSelector('.pt-veh', { timeout: 30000 }).then(() => true, () => false);
    // Runde AM: Verspätung ab 2 Min. steht im Schild („+7“), nicht nur als Farbe des Rahmens
    const dl = await page.evaluate(() => [...document.querySelectorAll('.pt-veh .pt-dl')].map(e => e.textContent));
    if (!dl.length || !dl.every(x => /^\+\d+$/.test(x || ''))) fail(`ÖPNV-Schild ohne Verspätung als Zahl: ${JSON.stringify(dl.slice(0, 5))}`);
    else console.log(`✓ ÖPNV-Schilder zeigen die Verspätung als Zahl (${dl.length}, z. B. ${dl.slice(0, 3).join(', ')})`);
    if (veh) await page.locator('.pt-veh').first().click({ force: true });
    const pop = veh ? await page.waitForFunction(() => document.querySelector('.leaflet-popup-content')?.textContent || null, null, { timeout: 10000 }).then(h => h.jsonValue()).catch(() => null) : null;
    const p = String(pop || '');
    if (!/ → /.test(p) || !/(Nächste Halte laut (Echtzeit|Fahrplan \(ohne Echtzeit\)):\s*\d{1,2}:\d{2}|Kein weiterer Halt gemeldet)/.test(p) || errs.length) fail(`ÖPNV-Fahrzeug-Popup: ${JSON.stringify({ veh, pop: p.slice(0, 160), errs: errs.slice(0, 2) })}`);
    else console.log(`✓ ÖPNV-Fahrzeug zeigt Ziel und nächste Halte: ${p.replace(/\s+/g, ' ').slice(0, 90)}`);
    // F29/F35: Suche nach Station (Abfahrtstafel) und Linie (Karte gefiltert, Stationen mit Sharing)
    const pick = await page.evaluate(() => { const o = [...document.querySelectorAll('#pt-find-list option')].map(x => /** @type {HTMLOptionElement} */ (x).value); return { line: o.find(v => /^Linie /.test(v)), st: o.find(v => !/^Linie /.test(v)) }; });
    const run = async (v) => { await page.fill('#pt-find', v || ''); await page.dispatchEvent('#pt-find', 'change'); await page.waitForTimeout(300); return page.evaluate(() => ({ out: document.querySelector('#pt-find-out')?.textContent || '', veh: document.querySelectorAll('.pt-veh').length })); };
    const all = await page.evaluate(() => document.querySelectorAll('.pt-veh').length), a = await run(pick.st), b = await run(pick.line);
    if (!/Abfahrten/.test(a.out) || !/Sharing entlang der Strecke/.test(b.out) || !(b.veh > 0 && b.veh < all)) fail(`ÖPNV-Suche: ${JSON.stringify({ pick, a: a.out.slice(0, 80), b: b.out.slice(0, 80), all, veh: b.veh })}`);
    else console.log(`✓ ÖPNV-Suche: Abfahrtstafel ${pick.st}, ${pick.line} zeigt ${b.veh} von ${all} Fahrzeugen und die Stationen mit Sharing`);
    await close();
  }
  // M2: Bericht ohne Anbieter mit ungeklärter kommerzieller Nutzung (?lizenz=1): Hinweis nennt sie, Kopfzahl Flotte sinkt
  if (!ONLY || ONLY.includes('bericht')) {
    const fleetOf = async (q) => { const { page, errs, close } = await openFixturePage(browser, { port: PORT, fx, scope: '08111000', viewport: { width: 1280, height: 900 }, hash: 'bericht', query: q });
      const txt = await page.waitForFunction(() => { const x = document.getElementById('rp-report')?.innerText || ''; return /Quellen in der Gemeinde/.test(x) ? x : null; }, null, { timeout: 60000 }).then(h => h.jsonValue()).catch(() => '');
      await close(); return { txt: String(txt), errs }; };
    const a = await fleetOf(''), b = await fleetOf('&lizenz=1');
    const hid = /Ausgeblendet \(kommerzielle Nutzung ungeklärt\)\s*([^\n]+)/.exec(b.txt)?.[1] || '';
    if (!/Lime/.test(hid) || /Voi/.test(hid) || a.txt === b.txt || /Ausgeblendet/.test(a.txt) || b.errs.length) fail(`Bericht ?lizenz=1: ${JSON.stringify({ hid, same: a.txt === b.txt, errs: b.errs.slice(0, 2) })}`);
    else console.log(`✓ Bericht nur mit kommerziell geklärten Quellen: ausgeblendet ${hid.split(' fehlen')[0]}`);
  }
  // S6.2/S6.6: Fahrermodus mit 20 Stopps im Flugmodus, Trefferflächen, Blatt ohne Sprung
  if (!ONLY || ONLY.includes('fahrer')) await driverChecks(browser, PORT, fail);
  if (!ONLY || ONLY.includes('netz')) await netChecks(browser, PORT, fx, fail); // AG: offline, Datenstand nicht erreichbar, Öffnen ohne Netz
  if (!ONLY || ONLY.includes('gross')) await bigTextChecks(browser, PORT, fx, fail); // AL: große Schrift (260/195 px), Tastatur
  if (!ONLY || ONLY.includes('tz')) await tzChecks(browser, PORT, fx, fail); // Zeitzone des Geräts ändert die Anzeige nicht
  if (!ONLY || ONLY.includes('suche')) await searchChecks(browser, PORT, fx, fail); // Suche „Springen“: jeder Abschnitt auffindbar
  if (!ONLY || ONLY.includes('handy')) await handyChecks(browser, PORT, fx, fail);
  if (!ONLY || ONLY.includes('handy')) await handyChecks2(browser, PORT, fx, fail); // Nacht 2/3: Lupe, Punkte, Startansicht, App-Hinweis, V-1
} finally { await browser.close(); server.close(); }
const firstDiff = (h0, h1) => { const a = (TEXTS.get(h0) || '').split(' '), b = (TEXTS.get(h1) || '').split(' '); let i = 0; while (i < a.length && a[i] === b[i]) i++; return `\n    Lauf 1: …${a.slice(Math.max(0, i - 12), i + 18).join(' ')}…\n    dieser: …${b.slice(Math.max(0, i - 12), i + 18).join(' ')}…`; };
if (RUNS > 1) for (let r = 1; r < RUNS; r++) for (const side of ['a', 'b']) for (const v of VIEWS) if (runs[r][side][v] !== runs[0][side][v]) fail(`Lauf ${r + 1} weicht ab: ${side === 'a' ? 'Desktop' : 'Handy'} ${v} (${runs[0][side][v]} ≠ ${runs[r][side][v]})${firstDiff(runs[0][side][v], runs[r][side][v])}`);
console.log(`Netz: nur 127.0.0.1 erreicht; abgebrochen ${[...blocked].map(([h, n]) => `${h} ×${n}`).join(', ') || 'nichts'}`);
if (missing.size) console.log(`Im Fixture nicht vorhanden (404): ${[...missing].sort().join(', ')}`);
if (i18nMissing.size) fail(`${i18nMissing.size} Texte ohne geladenen Wörterbuchbereich (S3.5): ${[...i18nMissing].slice(0, 12).join(', ')}`);
else console.log('Wörterbuch: 0 fehlende Schlüssel in Deutsch und Englisch');
console.log(`Prüfwerte: ${VIEWS.map(v => `${v}=${runs[0].a[v]}`).join(' ')}`);
console.log(`${bad ? `${bad} Befunde` : 'Browser-Tests grün'} · ${RUNS} Lauf/Läufe · ${((Date.now() - t0) / 1000).toFixed(0)} s · Fixture ${fx.days.join(', ')}`);
process.exit(bad ? 1 : 0);
