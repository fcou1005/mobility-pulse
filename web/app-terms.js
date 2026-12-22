// Mobility Pulse — Begriffe (S4.8) und Erstbesuch-Karte „Wofür nutzen Sie Mobility Pulse?“ (S4.8/S5.6).
// Begriffe: eine Seite mit allen Fachwörtern der Kennzahlen; Erklärungen aus derselben Quelle wie die Glossar-Tooltips (GLOSS).
import { suggestLang, t } from './i18n.js';
import { $, GLOSS, esc } from './app-core.js';
import { ROLE_START } from './app-router.js';

// [Anker, Begriff (Schlüssel), Erklärung (GLOSS-Schlüssel oder Wörterbuch-Schlüssel)]
const TERMS = [
  ['bestand', 'terms.fleet', 'terms.fleetDef'], ['verfuegbar', 'terms.available', 'terms.availableDef'], ['gesperrt', 'terms.disabled', 'terms.disabledDef'],
  ['fahrt', 'terms.trip', 'terms.tripDef'], ['rvd', 'terms.rvd', 'gloss:rvd'], ['auslastung', 'terms.util', 'gloss:util'], ['umsetzung', 'terms.reloc', 'gloss:reloc'],
  ['akkutausch', 'terms.swap', 'gloss:rot'], ['abholung', 'terms.pickup', 'gloss:pickup'], ['zelle', 'terms.cell', 'gloss:cell'], ['leer', 'terms.empty', 'gloss:empty'],
  ['datenalter', 'terms.fresh', 'gloss:fresh'], ['messpunkt', 'terms.point', 'gloss:point'], ['luecke', 'terms.gap', 'gloss:gap'], ['quelle-aktuell', 'terms.sourceCurrent', 'terms.sourceCurrentDef'],
  ['kalibrierung', 'terms.calib', 'terms.calibDef'], ['plan', 'terms.plan', 'terms.planDef'], ['live-prognose', 'terms.live', 'terms.liveDef'], ['wie-gestern', 'terms.naive', 'terms.naiveDef'],
  ['abweichung', 'terms.wape', 'terms.wapeDef'], ['spot', 'terms.spot', 'terms.spotDef'], ['netto-abfluss', 'terms.outflow', 'terms.outflowDef'], ['soll', 'terms.target', 'terms.targetDef'],
  ['obergrenze', 'terms.cap', 'terms.capDef'], ['realisierung', 'terms.real', 'gloss:real'], ['wertung', 'terms.score', 'gloss:score'],
];
const def = (k) => (k.startsWith('gloss:') ? GLOSS[k.slice(6)] : t(k));

// AK-1: dazu die Begriffe aus den Spaltenköpfen (web/app-gloss.js, nachgeladen); erst die feste Liste, dann einmal mit den nachgeladenen
export function renderTerms(/** @type {string[][]|null} */ more = null) {
  const el = $('#terms'); if (!el) return;
  const list = [...TERMS.map(([id, term, d]) => [id, t(term), def(d)]), ...(more || [])].sort((a, b) => a[1].localeCompare(b[1], 'de'));
  el.innerHTML = list.map(([id, term, d]) => `<div class="term" id="b-${id}"><dt>${esc(term)}</dt><dd>${esc(d)}</dd></div>`).join('');
  if (!more) import('./app-gloss.js').then(m => m.glossTerms()).then(x => { if (x.length) renderTerms(x); }).catch(() => {});
}

// Erstbesuch: einmal fragen, wofür die Seite genutzt wird; die Wahl setzt die Startansicht (gemerkt, ?rolle= im Link geht vor).
// AB-2: als Karte am unteren Rand (fest, schiebt nichts) und erst nach der ersten Antwort; × oder Esc = „Nicht jetzt“
export function firstVisit() {
  const box = $('#first-visit'); if (!box) return;
  let seen = false; try { seen = !!localStorage.getItem('mp-rolle') || !!localStorage.getItem('mp-first-done'); } catch { seen = true; }
  if (seen || new URLSearchParams(location.search).has('rolle') || new URLSearchParams(location.search).has('embed')) { box.hidden = true; return; }
  // Steht noch der Sprachvorschlag da (englischer Browser), erst den entscheiden lassen: nie zwei Fragen auf einmal
  const nt = $('#notice'); if (suggestLang() && nt) { const mo = new MutationObserver(() => { if (!suggestLang()) { mo.disconnect(); firstVisit(); } }); mo.observe(nt, { childList: true, subtree: true }); return; }
  box.setAttribute('role', 'region'); box.setAttribute('aria-labelledby', 'fv-q');
  box.innerHTML = `<button type="button" class="fv-x" data-role="" aria-label="${esc(t('ux.firstSkip'))}" title="${esc(t('ux.firstSkip'))}"><span aria-hidden="true">×</span></button>`
    + `<p class="fv-q" id="fv-q"><b>${esc(t('ux.firstQ'))}</b></p><p class="fv-sub">${esc(t('ux.firstSub'))}</p>`
    // AN-3: am Handy kurze Beschriftung in drei Spalten (die Karte deckt sonst die Kennzahlen der Antwort zu); die ausgeblendete zählt nicht zum Namen
    + `<div class="fv-roles">${Object.keys(ROLE_START).map(r => `<button type="button" data-role="${r}"><span class="fv-long">${esc(t(`ux.role.${r}`))}</span><span class="fv-short">${esc(t(`ux.roleShort.${r}`))}</span></button>`).join('')}</div>`;
  box.hidden = false; requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add('in')));
  const done = (/** @type {string} */ r) => {
    try { if (r) localStorage.setItem('mp-rolle', r); localStorage.setItem('mp-first-done', '1'); } catch { /* ohne Speicher: nur diese Sitzung */ }
    box.hidden = true; const sel = /** @type {HTMLSelectElement|null} */ ($('#sel-start')); if (sel) sel.value = r;
    if (r) location.hash = ROLE_START[r];
  };
  box.addEventListener('click', (e) => { const b = /** @type {HTMLElement} */ (e.target).closest('button[data-role]'); if (b instanceof HTMLElement) done(b.dataset.role || ''); });
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); done(''); } });
}
// AB-3: Startansicht später ändern (das versprach die Karte schon vorher, es gab aber keinen Ort dafür): Auswahl „Beim Öffnen“ in Seitenleiste bzw. Menü ⋯
export function bindStartPick() {
  const sel = /** @type {HTMLSelectElement|null} */ ($('#sel-start')); if (!sel) return;
  try { const r = localStorage.getItem('mp-rolle'); sel.value = r && (ROLE_START[r] || r === 'zuletzt') ? r : ''; } catch { /* ohne Speicher: Standard */ }
  sel.addEventListener('change', () => {
    try { if (sel.value) localStorage.setItem('mp-rolle', sel.value); else localStorage.removeItem('mp-rolle'); localStorage.setItem('mp-first-done', '1'); if (sel.value !== 'zuletzt') localStorage.removeItem('mp-last-view'); } catch { /* ohne Speicher */ }
    const fv = $('#first-visit'); if (fv) fv.hidden = true;
  });
}
