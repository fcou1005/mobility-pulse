// @ts-check
// Mobility Pulse — Fachbegriffe in Spaltenköpfen erklären (Runde AK, 16.12.2026). Nachgeladen über web/app-tidy.js (nicht im Startpaket),
// Erklärungen im Wörterbuch-Bereich „gl“ (gl.<id> = Erklärung, gl.<id>.l = Spaltenköpfe in dieser Sprache, mit | getrennt, gl.<id>.n = Name auf
// der Seite „Begriffe“, falls der Kopf allein mehrdeutig ist). Ein Kopf ohne eigene Erklärung bekommt ein <abbr title> um den Begriff: antippen
// oder Enter zeigt die Erklärung (bindGlossTips in app-router.js), am Rechner auch beim Darüberfahren. Sortierbare Köpfe (Knopf im Kopf) behalten
// den Knopf; die Erklärung steht dort als title am Kopf. Gleiche Wörter mit anderer Bedeutung („Soll“ in Disposition und Spot-Prognose) haben je
// Ansicht einen eigenen Eintrag.
import { DICT, ensureI18n, lang, t } from './i18n.js';

/** [id, Ansichten (leer = alle), Erklärung aus einem vorhandenen Schlüssel statt gl.<id>] */
const TERMS = /** @type {[string, string, string?][]} */ ([
  ['gestoert', 'oepnv'], ['geplatzt', 'oepnv'], ['zuwachs', 'oepnv'], ['intervall', ''],
  ['abw', 'prognose prognose-basis', 'terms.wapeDef'], ['naive', 'prognose prognose-basis', 'terms.naiveDef'], ['plan', 'prognose prognose-basis', 'terms.planDef'],
  ['ist', 'prognose prognose-basis marktindex'], ['vorsprung', 'prognose prognose-basis'], ['verzerrung', 'prognose prognose-basis'], ['freigabe', 'prognose-basis'],
  ['klasse', 'prognose-spots'], ['wichtigkeit', 'prognose-spots'], ['sollspot', 'prognose-spots'], ['istspot', 'prognose-spots'], ['fehltspot', 'prognose-spots'],
  ['sollzelle', 'ops'], ['nachfrage', 'ops'], ['startsangebot', 'ops'], ['stundenangebot', 'ops'], ['ohneumsetzen', 'ops'], ['standzeit', 'ops vergleich'],
  ['physisch', 'lab'], ['buchbar', 'lab staedte bericht vergleich'], ['vermietend', 'lab'], ['sperrquote', 'lab bericht'], ['gemeldet', 'staedte bericht', 'terms.fleetDef'],
  ['prozentpunkte', 'staedte'], ['laeufe', 'bericht'], ['lueckenlaeufe', 'bericht'], ['jaccard', 'bericht'], ['ueberlappung', 'bericht'],
  ['cluster', 'marktindex'], ['kennungen', 'sources'], ['positionen', 'sources'], ['medianabstand', 'sources'], ['ports', 'laender'],
]);
const ARROWS = /[▲▼↑↓→←]/g;
const defOf = (/** @type {[string, string, string?]} */ [id, , ref]) => t(ref || `gl.${id}`);
const opt = (/** @type {string} */ k) => (DICT[lang()]?.[k] ?? DICT.de[k]) != null ? t(k) : null; // ohne Warnung „Schlüssel fehlt“, wenn es den Schlüssel nicht gibt
const labelsOf = (/** @type {string} */ id) => (opt(`gl.${id}.l`) || '').split('|').map(x => x.trim()).filter(Boolean);

/** Kopf-Text → Begriff für eine Ansicht (je Sprache gemerkt) */
const IDX = new Map();
function index(/** @type {string} */ view) {
  const k = `${lang()}|${view}`; let m = IDX.get(k);
  if (!m) {
    m = new Map();
    for (const e of TERMS) if (!e[1] || e[1].split(' ').includes(view)) for (const l of labelsOf(e[0])) if (!m.has(l)) m.set(l, { id: e[0], def: defOf(e) });
    IDX.set(k, m);
  }
  return m;
}
const SKIP = 'button,a,abbr,select,input,label,[title]';
/** Spaltenköpfe einer Ansicht durchgehen; jeder Kopf nur einmal (data-gl), auch ohne Treffer */
export function glossHeads(/** @type {HTMLElement|null} */ view) {
  if (!view) return;
  const heads = /** @type {HTMLElement[]} */ ([...view.querySelectorAll('th:not([data-gl])')]);
  if (!heads.length) return;
  for (const th of heads) th.dataset.gl = '';
  ensureI18n(['gl']).then(() => { const m = index(view.id.replace(/^view-/, '')); for (const th of heads) if (th.isConnected) mark(th, m); }).catch(() => {});
}
// J4 (24.12.2026): am Handy gibt es kein Darüberfahren – ein Fragezeichen neben dem Sortierknopf zeigt die Erklärung (nur bei Finger-Bedienung)
function helpMark(/** @type {HTMLElement} */ th, /** @type {string} */ def) {
  if (th.querySelector('abbr.gl-q')) return;
  const ab = document.createElement('abbr'); ab.className = 'gl-q'; ab.title = def; ab.textContent = '?'; ab.setAttribute('aria-label', def);
  th.append(ab);
}
function mark(/** @type {HTMLElement} */ th, /** @type {Map<string, { id: string, def: string }>} */ m) {
  const b = th.querySelector('button.rp-sort[title]'); if (b) { helpMark(th, b.getAttribute('title') || ''); return; } // Spalte bringt die Erklärung selbst mit
  if (th.title || th.querySelector('abbr,[title]')) return; // schon erklärt
  const w = document.createTreeWalker(th, NodeFilter.SHOW_TEXT);
  for (let n = /** @type {Text|null} */ (w.nextNode()); n; n = /** @type {Text|null} */ (w.nextNode())) {
    const v = n.nodeValue || '', s = v.replace(ARROWS, '').trim(); if (!s) continue;
    const hit = m.has(s) ? s : s.split(/,\s*/).find(p => m.has(p)); // auch „#, Standzeit“
    if (!hit) continue;
    const e = /** @type {{ id: string, def: string }} */ (m.get(hit));
    const ia = n.parentElement?.closest(SKIP);
    if (ia && ia !== th && th.contains(ia)) { th.title = e.def; helpMark(th, e.def); return; } // sortierbarer Kopf: Erklärung am Kopf, der Knopf bleibt Knopf
    const at = v.indexOf(hit), ab = document.createElement('abbr');
    ab.title = e.def; ab.dataset.gl = e.id; ab.textContent = hit;
    n.replaceWith(...[v.slice(0, at), ab, v.slice(at + hit.length)].filter(x => x !== ''));
    return;
  }
}
/** Einträge für die Seite „Begriffe“ (nur mit eigener Erklärung; die übrigen stehen dort schon): [Anker, Begriff, Erklärung] */
export async function glossTerms() {
  if (!(await ensureI18n(['gl']))) return [];
  return TERMS.filter(e => !e[2]).map(e => [`gl-${e[0]}`, opt(`gl.${e[0]}.n`) || labelsOf(e[0])[0], defOf(e)]).filter(x => x[1]);
}
export const GLOSS_TERMS = TERMS; // für Tests
