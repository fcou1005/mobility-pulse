// AG: Verbindung. Offline sichtbar machen (Kopfknopf „Offline“, Hinweis mit dem angezeigten Stand), beim Wiederverbinden Stand prüfen und
// fehlgeschlagene Ansichten neu laden, Datenstand ohne Antwort selbst erneut versuchen (mit Knopf „Jetzt erneut versuchen“) und den
// Service Worker der Startseite anmelden (web/sw.js: Seite und zuletzt geladener Datenstand, damit sie ohne Netz öffnet).
import { t, fmtLocale } from './i18n.js';
import { $, CFG, DEMO, QS, state } from './app-core.js';
import { clearNotice, notice, refreshNotices } from './app-load.js';
import { ZONE } from './pulse-zone.js';

export const online = () => navigator.onLine !== false;
/** @type {{ refresh: () => any, retryView: () => any }} */
let hooks = { refresh: () => {}, retryView: () => {} };
let wasOff = false, okTimer = 0, retryN = 0, retryTm = 0;
/** @type {null | (() => Promise<void>)} */
let retryGo = null;

/** Zeitpunkt eines Stands für Hinweise: heute nur die Uhrzeit, sonst mit Datum (Zeitzone der Seite) */
export function standAt(at = state.status?.at || state.latest?.at) {
  if (!at) return '';
  const d = new Date(at), day = (/** @type {Date} */ x) => x.toLocaleDateString('de-DE', { timeZone: ZONE });
  /** @type {Intl.DateTimeFormatOptions} */
  const o = day(d) === day(new Date()) ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' };
  return d.toLocaleString(fmtLocale(), { ...o, timeZone: ZONE });
}

/** Knopf „Live abrufen“ und Hinweis passend zur Verbindung; auch nach einem Sprachwechsel (Texte aus data-i18n) */
export function netUi() {
  const off = !online(), btn = /** @type {HTMLButtonElement|null} */ ($('#btn-live'));
  document.documentElement.classList.toggle('is-offline', off);
  if (btn) {
    if (off) { btn.disabled = true; btn.dataset.off = '1'; btn.textContent = t('net.offBtn'); btn.title = t('net.offTitle'); }
    else if (btn.dataset.off) { delete btn.dataset.off; btn.disabled = false; btn.textContent = t('html.fetchLive'); btn.title = t('html.fetchAllSourcesOfChosenArea'); }
  }
  if (off) { clearTimeout(okTimer); notice(() => t('net.off', { at: standAt() || '–' }), 'warn', 'net'); }
  else if (state.storedAt) notice(() => t('net.stored', { at: standAt() || '–' }), 'warn', 'net');
  else if (!okTimer) clearNotice('net');
}

/** Datenstand nicht erreichbar: von selbst erneut versuchen (20 s, 40 s, 80 s, 160 s, dann alle 5 Min.), ohne Netz erst nach dem Wiederverbinden.
 *  run liefert true, sobald ein Stand geladen ist. */
export function dataRetry(/** @type {() => Promise<boolean>} */ run) {
  if (DEMO) return;
  clearTimeout(retryTm);
  const s = [20, 40, 80, 160, 300][Math.min(retryN++, 4)];
  state.retryAt = Date.now() + s * 1e3;
  retryGo = async () => {
    clearTimeout(retryTm); retryTm = 0;
    if (!online()) { state.retryAt = null; refreshNotices(); return; } // weiter, sobald das Netz zurück ist (Ereignis online)
    state.retryAt = -1; refreshNotices(); // „wird versucht …“
    if (await run()) { retryN = 0; state.retryAt = null; retryGo = null; clearNotice('nolatest'); } else dataRetry(run);
    refreshNotices();
  };
  retryTm = /** @type {any} */ (setTimeout(() => retryGo?.(), s * 1e3));
  refreshNotices();
}
/** Zusatz zum Hinweis „Datenstand nicht erreichbar“: wann der nächste Versuch kommt, und ein Knopf für sofort */
export function retryHtml() {
  const at = state.retryAt;
  if (at == null || DEMO) return online() ? '' : ` ${t('net.retryOnline')}`;
  if (at < 0) return ` ${t('net.retrying')}`;
  return ` ${t('net.retryAt', { at: new Date(at).toLocaleTimeString(fmtLocale(), { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: ZONE }) })} <button type="button" class="note-act" data-act="net-retry">${t('net.retryNow')}</button>`;
}

/** Service Worker der Startseite anmelden: nicht im Demo-Stand, nicht eingebettet, in Browser-Tests nur mit ?sw=1 (eigene Prüfung) */
function registerSw() {
  if (DEMO || QS.has('embed') || !('serviceWorker' in navigator) || !window.isSecureContext) return;
  if (navigator.webdriver && !QS.has('sw')) return;
  const d = new URL(CFG.DATA, location.href).href;
  navigator.serviceWorker.register(`sw.js?d=${encodeURIComponent(d)}`, { scope: './' }).catch(() => { /* ohne Service Worker nur online */ });
}

/** Einmal beim Start: Ereignisse online/offline, Knopf in Hinweisen, Anmeldung des Service Workers nach dem ersten Zeichnen */
export function initNet(/** @type {{ refresh: () => any, retryView: () => any }} */ h) {
  hooks = h;
  wasOff = !online();
  window.addEventListener('offline', () => { wasOff = true; netUi(); });
  window.addEventListener('online', () => {
    state.storedAt = null; netUi();
    if (wasOff) { wasOff = false; notice(() => t('net.back'), 'ok', 'net'); clearTimeout(okTimer); okTimer = /** @type {any} */ (setTimeout(() => { okTimer = 0; clearNotice('net'); }, 4000)); }
    if (retryGo) retryGo(); else hooks.refresh();
    hooks.retryView();
  });
  $('#notice')?.addEventListener('click', (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest('[data-act]'), act = b?.getAttribute('data-act');
    if (act === 'net-retry') retryGo?.(); else if (act === 'reload') location.reload();
  });
  netUi();
  if (document.readyState === 'complete') setTimeout(registerSw, 1500); else window.addEventListener('load', () => setTimeout(registerSw, 1500), { once: true });
}
