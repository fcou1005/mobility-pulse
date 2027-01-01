// @ts-check
// Mobility Pulse — Verzeichnis für die Suche „Springen“ (27.12.2026): jeder Abschnitt jeder Ansicht mit dem Wörterbuch-Schlüssel seiner
// Überschrift. Alltagswörter dazu stehen im Wörterbuch unter pal.k.<Schlüssel> (web/i18n-*-12.js), ein eigener Name (Überschrift mit
// Platzhaltern) unter pal.n.<Schlüssel>. Rein rechnend (kein DOM), damit test/suche.test.mjs es in Node prüfen kann. scripts/build-web.mjs
// legt die Überschriften mit in den Wörterbuch-Bereich „pal“. Neue Überschrift → hier eintragen (die Tests sagen es).
import { has, t } from './i18n.js';

export const SECTIONS = Object.freeze(/** @type {Record<string, string[]>} */ ({
  live: ['html.map', 'html.operationsBriefing', 'html.operatorsOnSite'],
  lab: ['html.fleetHistory', 'html.comparisonByVehicleType', 'html.stations', 'html.operatorScorecard', 'html.prices', 'app.shareOfRecordedVehicles', 'html.coverageAtTransitStops'],
  staedte: ['html.cityAndAreaComparison', 'rep.availabilityPerCity', 'rep.historyIn', 'rep.cityRanking', 'rep.wrTitle', 'rep.ptTitle', 'rep.densityVersusUsage'],
  usage: ['html.dailyProfile', 'html.idleTimes', 'html.operatorsComparedForDay', 'html.revenueMetrics', 'html.demandAreas', 'html.stationsAvailabilityRate', 'flows.presumedTripRoutes'],
  ops: ['html.planMap', 'html.runs2', 'col.title', 'html.deploySpots', 'ops.shiftTitle', 'ops.weekShiftTitle', 'ops.driverLinkTitle', 'ops.sollTitle', 'ops.chkTitle', 'ops.akkuTitle', 'html.presumedDeploySpotsOf2', 'ops.method'],
  prognose: ['fv.chartAhead', 'fv.weekTitle', 'fv.gradeTitle', 'fv.gapsTitle', 'fv.scTitleOp', 'fv.evMainTitle', 'fv.accTitle', 'fv.decTitle', 'fv.liveTitle', 'fv.curveTitle', 'fv.whereTitle', 'fv.learnedTitle', 'fv.partsTitle', 'fv.raceTitle', 'fv.learnTitle', 'fv.smallTitle'],
  'prognose-spots': ['fv.spotsTitle'],
  'prognose-basis': ['fv.checksTitle', 'fv.inTitle', 'fv.provTitle', 'fv.modelTitle', 'fv.cTitle', 'fv.envTitle', 'fv.evTitle', 'fv.pmTitle', 'fv.pmCalc', 'fv.opsTitle', 'fv.dlTitle', 'fv.assumeTitle', 'fv.paramTitle', 'fv.notTitle', 'fv.rawTitle'],
  spots: ['spots.title', 'spots.ovTitle'],
  signals: ['html.fleetStability'],
  coverage: ['cov.angTitle', 'html.operatorsByPlace', 'html.knownDataGaps'],
  vergleich: ['cmp.title', 'cmp.mapTitle', 'cmp.mxTitle', 'cmp.stTitle'],
  bericht: ['rep.municipalReport2', 'rep.metrics', 'rep.perOperatorAndVehicleType', 'rep.contextPublicReferenceValues', 'rep.places', 'rep.placesStartAndDestination', 'rep.strongestPlaces', 'rep.weakestPlaces',
    'fc.title', 'fc.tableTitle', 'fc.topMunis', 'fc.topHigh', 'fc.topLow', 'rep.regulationProfile', 'rep.fleetCapMonitor', 'rep.zwTitle', 'rep.violationsInLast30Days',
    'rep.feeCalculator', 'rep.ownRate', 'rep.tripsByHourAndWeekday', 'rep.hotspotStability', 'rep.appendix', 'rep.dataQuality', 'rep.dailyValues', 'rep.method'],
  sources: ['html.collectorMonitor', 'html.dataQuality', 'html.licences', 'lz.title', 'lz.askedTitle', 'html.consistencyBetweenSources', 'cov.title', 'html.individualSources', 'rep.feedCheck', 'mb.ampelTitle', 'rep.priceChanges',
    'app.calibration', 'app.analysisInDetail', 'app.counting', 'app.freshness', 'app.geoCheckAndPlaceAssignment', 'app.duplicatesAndSourceChanges', 'app.energy', 'app.history', 'app.quality', 'app.usageAndMovement', 'app.cellsZonesPrices', 'app.consistencyAndWalkingRoutes', 'app.limits'],
  status: ['st.phasesTitle', 'st.runsTitle', 'st.pauseTitle'],
  stadt: ['sd.briefTitle', 'sd.kind_woche', 'sd.alarmsTitle', 'sd.feedsTitle', 'sd.embedTitle', 'ld.title'],
  auflagen: ['aufl.title'],
  ausschreibungen: ['aus.title', 'aus.past'],
  zonen: ['zw.title', 'zw.exportTitle', 'zw.historyTitle'],
  marktindex: ['mk.indexTitle', 'mk.weekTitle', 'mk.openTitle', 'mk.rnTitle', 'mk.evTitle', 'mk.prTitle', 'mk.scTitle', 'mk.opgTitle'],
  umfeld: ['geo.verTitle', 'geo.lowCells', 'geo.verTop', 'geo.unfTitle', 'geo.hotTitle', 'geo.zubTitle', 'geo.umwTitle', 'geo.planTitle'],
  laden: ['lad.faultTitle', 'lad.mapTitle', 'lad.fcTitle', 'lad.sitesTitle', 'lad.rankTitle', 'lad.opTitle', 'lad.wkTitle', 'lad.tripTitle', 'lad.linesTitle', 'lad.needTitle', 'lad.gapTitle', 'lad.fullTitle', 'lad.growTitle'],
  oepnv: ['pt.mapTitle', 'pt.nowTitle', 'pt.pgTitle', 'pt.pgLines', 'pt.einTitle', 'pt.myTitle', 'pt.boardTitle', 'pt.ansTitle', 'pt.ausTitle', 'pt.lineTitle', 'pt.asTitle', 'pt.dashTitle', 'pt.hoursTitle', 'pt.stTitle', 'pt.lnTitle',
    'pt.segTitle', 'pt.umsTitle', 'pt.fpwTitle', 'pt.lueTitle', 'pt.effTitle', 'pt.pfTitle', 'pt.lmTitle', 'pt.hubTitle', 'pt.dlTitle', 'pt.listTitle'],
  laender: ['wl.ovTitle', 'tk.title', 'tk.mapTitle', 'tk.dayTitle', 'tk.chartBikes', 'tk.chartOut', 'tk.chartEmpty', 'tk.vsTitle'],
}));
/** Überschriften, die kein eigener Abschnitt sind: Zusatzschild, Dialog, Gemeindewahl, Teil einer anderen Überschrift, Teile der „Methode“ */
export const NOT_SECTIONS = Object.freeze(['html.preliminary', 'news.title', 'ops.chooseMunicipality', 'rep.ags', 'rep.residents',
  'lad.ownTitle', 'lad.tkTitle', 'lad.tkNear', 'lad.tkCheap', 'lad.tkDear', 'lad.tkPick', 'lad.tkNearSub', // Karte des gewählten Orts; Tanken gibt es nur mit ?land=FR
  'opsm.measuredDemandNetOutflow', 'opsm.needFleetShortfall', 'opsm.deploySpotsMcda', 'opsm.uncertaintyH', 'opsm.weightsAhp', 'opsm.runs', 'opsm.limits']);
/** Panels, deren Überschrift je nach Auswahl wechselt: weitere Schlüssel oder feste Kennung des Ziels */
export const ALT_KEYS = Object.freeze(/** @type {Record<string, string[]>} */ ({ 'fv.chartAhead': ['fv.chartDay'], 'fv.scTitleOp': ['fv.scTitleCity', 'fv.scTitleCityOp'] }));
export const TARGET = Object.freeze(/** @type {Record<string, string>} */ ({ 'fv.scTitleOp': '#fv-scope', 'fv.evMainTitle': '#fv-ev-main', 'sd.kind_woche': '#sd-weekly',
  'ops.driverLinkTitle': '.ops-runs-panel' })); // der Fahrerlink ist ein Fenster, geöffnet bei den Touren
/** Abschnitte, die erst nach einer Auswahl oder mit passenden Daten erscheinen: was dann fehlt (pal.need.<Art>) und wohin bis dahin
 *  (Schlüssel eines Abschnitts derselben Ansicht oder ein Selektor) */
export const NEEDS = Object.freeze(/** @type {Record<string, [string, string]>} */ ({
  'pt.boardTitle': ['stop', '.pt-find'], 'pt.ansTitle': ['stop', '.pt-find'], 'pt.ausTitle': ['stop', '.pt-find'], 'pt.lineTitle': ['line', '.pt-find'], 'pt.myTitle': ['saved', '.pt-find'],
  'pt.dlTitle': ['land', 'pt.mapTitle'], 'pt.listTitle': ['land', 'pt.mapTitle'], 'geo.verTop': ['land', 'geo.verTitle'],
  'fc.topMunis': ['land', 'fc.title'], 'fc.topHigh': ['land', 'fc.title'], 'fc.topLow': ['land', 'fc.title'],
  'fv.smallTitle': ['small', 'fv.chartAhead'], 'lz.askedTitle': ['data', 'lz.title'], 'rep.contextPublicReferenceValues': ['data', 'rep.metrics'],
}));
/** Ausweichziel eines Abschnitts beim Gebiet `scope` (null = warten): deutschlandweit kommen die Abschnitte für Deutschland noch */
export const fallbackFor = (/** @type {string} */ key, /** @type {string|undefined} */ scope) => { const n = NEEDS[key]; return !n || (n[0] === 'land' && scope === 'DE') ? null : n; };
/** Meldung, während auf einen Abschnitt gewartet wird: ohne Gemeinde fehlt meist die Wahl, außer bei Abschnitten für ganz Deutschland */
export const waitingText = (/** @type {string} */ key, /** @type {string|undefined} */ scope) => (scope === 'DE' && NEEDS[key]?.[0] !== 'land' ? 'pal.needMuni' : 'pal.waiting');

export const norm = (/** @type {string} */ s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim();
/** Wörterbuchtext ohne HTML, Entities und (leer gewordene) Platzhalter */
export function cleanLabel(/** @type {string} */ s) {
  return s.replace(/<small>[\s\S]*?<\/small>|<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\{[^{}]*\}/g, '').replace(/\(\s*[,;]?\s*\)/g, '')
    .replace(/\s+/g, ' ').replace(/\s+([,:;.])/g, '$1').trim().replace(/[\s,:;–-]+$/, '').replace(/\s(in|von|am|für|bis|on|of|for)$/i, '').trim();
}
export const labelOf = (/** @type {string} */ key) => cleanLabel(t(has(`pal.n.${key}`) ? `pal.n.${key}` : key));

// Füllwörter aus gesprochenen oder getippten Fragen („wo finde ich …“)
const STOP = new Set(('wo wie was ich du er es man wir der die das den dem des ein eine einen einem einer ist sind wird werden kann konnen finde finden findet sehe sehen sieht zeig zeige zeigen zeigt ' +
  'mir mein meine gibt von vom fur im in am an auf zu zum zur mit und oder bei nach halt mal the a an of for on to where how do can i find show see is are').split(' '));
export function queryWords(/** @type {string} */ raw) {
  const all = norm(raw).split(' ').filter(Boolean), some = all.filter(w => !STOP.has(w));
  return some.length ? some : all;
}
/** „erkennen“ findet auch „Erkennung“: Wort und ohne häufige Endung (Stamm mindestens 4 Zeichen) */
function stems(/** @type {string} */ w) {
  const out = [];
  if (w.length >= 6) for (const end of ['ungen', 'ung', 'en', 'er', 'es', 'e', 'n', 's', 't']) if (w.endsWith(end) && w.length - end.length >= 4) out.push(w.slice(0, -end.length));
  return out;
}
const at = (/** @type {string} */ hay, /** @type {string} */ w, /** @type {number} */ start, /** @type {number} */ inner) => { const i = hay.indexOf(w); return i < 0 ? 0 : (i === 0 || hay[i - 1] === ' ' || hay.includes(` ${w}`) ? start : inner); };
/** Punkte eines Worts: im Namen mehr als in den Suchwörtern, dort mehr als im Ansichtsnamen */
function wordScore(/** @type {string} */ w, /** @type {{ label: string, extra: string, context: string }} */ h) {
  const direct = (/** @type {string} */ x) => at(h.label, x, 4, 2) || at(h.extra, x, 2.5, 1) || at(h.context, x, 1, 0.5);
  let s = direct(w); if (s) return s;
  for (const x of stems(w)) { s = direct(x); if (s) return s / 2; }
  return w.length >= 6 && (h.label.replace(/ /g, '').includes(w) || h.extra.replace(/ /g, '').includes(w)) ? 1 : 0; // zusammengeschrieben
}
/** @returns {{ hits: number, score: number }} Treffer je Wort und Punkte; hits < words.length = nicht alle Wörter gefunden */
export function match(/** @type {string[]} */ words, /** @type {{ label: string, extra?: string, context?: string }} */ it) {
  const h = { label: norm(it.label), extra: norm(it.extra || ''), context: norm(it.context || '') };
  let hits = 0, score = 0, inLabel = 0;
  for (const w of words) { const s = wordScore(w, h); if (s) { hits++; score += s; if (h.label.includes(w)) inLabel++; } }
  if (words.length && inLabel === words.length) score += 3;
  return { hits, score: hits ? score + 1 / (1 + h.label.length / 40) : 0 };
}
/** Alle Wörter müssen passen; findet so nichts, genügt die Hälfte (ganze Sätze). */
export function best(/** @type {string[]} */ words, /** @type {{ hits: number, score: number }[]} */ rows) {
  const full = rows.filter(r => r.hits === words.length);
  if (full.length) return full;
  const min = Math.max(2, Math.ceil(words.length / 2)), most = Math.max(0, ...rows.map(r => r.hits));
  return words.length > 1 && most >= min ? rows.filter(r => r.hits === most) : [];
}
/** Abschnitte aller Ansichten zur Eingabe, beste zuerst */
export function searchSections(/** @type {string} */ raw) {
  const words = queryWords(raw); if (!words.length) return [];
  const rows = Object.entries(SECTIONS).flatMap(([view, keys]) => keys.map(key => {
    const label = labelOf(key), extra = [has(`pal.k.${key}`) ? t(`pal.k.${key}`) : '', has(`pal.n.${key}`) ? cleanLabel(t(key)) : ''].join(' ');
    return { view, key, label, ...match(words, { label, extra, context: has(`pal.v.${view}`) ? t(`pal.v.${view}`) : view }) };
  }));
  return best(words, rows).sort((a, b) => b.score - a.score).map(r => /** @type {typeof rows[number]} */ (r));
}
/** Muster zur Überschrift eines Schlüssels (Platzhalter beliebig), für Abschnitte ohne data-i18n */
export function headingPattern(/** @type {string} */ key) {
  if (!has(key)) return null;
  const parts = t(key).replace(/<small>|<\/small>|<[^>]+>/g, ' ').replace(/&amp;/g, '&').split(/\{[^{}]*\}/).map(norm);
  return parts.some(Boolean) ? new RegExp(`^${parts.join(' ?.*? ?')}`) : null;
}
