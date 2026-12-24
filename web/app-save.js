// @ts-check
// Datensparen (24.12.2026, K2): Schalter im Menü; ohne eigene Wahl gilt der Datensparmodus des Browsers (Android). iOS „Weniger Daten“ meldet
// Safari nicht, dort zählt der Schalter. Außerdem die Knöpfe „Was ist neu“ (I4) und der leeren Zustände (B12).
import { t } from './i18n.js';
import { toast } from './app-pwa.js';

const KEY = 'mp-save';
export function saveData() {
  let v = null; try { v = localStorage.getItem(KEY); } catch { /* ohne Speicher */ }
  return v === null ? !!(/** @type {any} */ (navigator).connection?.saveData) : v === '1';
}
/** Kartenkacheln sparsamer laden @returns {Record<string, any>} */
export const tileSaving = () => (saveData() ? { keepBuffer: 0, updateWhenIdle: true } : {});
let told = false;
export function tellSaving() { if (!told) { told = true; toast(t('app.saveDataOn')); } }

export function bindSave() {
  const box = /** @type {HTMLInputElement|null} */ (document.querySelector('#chk-save'));
  if (box) { box.checked = saveData(); box.addEventListener('change', () => { try { localStorage.setItem(KEY, box.checked ? '1' : '0'); } catch { /* nur diese Sitzung */ } told = false; if (box.checked) tellSaving(); }); }
  document.querySelector('#btn-news')?.addEventListener('click', () => { import('./news-view.js').then(m => m.openNews()).catch(() => {}); });
  // leere Zustände (B12): nächster Schritt per Knopf
  document.addEventListener('click', (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest?.('[data-empty]'); if (!b) return;
    const act = b.getAttribute('data-empty');
    if (act === 'reload') location.reload();
    else if (act === 'all-signals') /** @type {HTMLElement|null} */ (document.querySelector('#sig-filter [data-cat="all"]'))?.click();
    else if (act === 'reset-filters') for (const id of ['#sel-operator', '#sel-type']) { const sel = /** @type {HTMLSelectElement|null} */ (document.querySelector(id)); if (sel && sel.value !== 'all') { sel.value = 'all'; sel.dispatchEvent(new Event('change', { bubbles: true })); } }
  });
}
