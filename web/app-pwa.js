// @ts-check
// Mobility Pulse – als App aufs Handy (Nachtrunde 2, 21.12.2026). Alles im Gerät, nichts geht an einen Server.
//  - A2 Installations-Hinweis: ab dem 3. Besuch einmal, als Karte unten. iPhone/iPad: Safari kann nicht selbst fragen, also der Weg „Teilen → Zum Home-Bildschirm“.
//    Android/Chrome: der Knopf „Installieren“ ruft den Dialog des Browsers (beforeinstallprompt). Nicht in der installierten App, nicht eingebettet.
//  - A3 Neue Version: übernimmt ein neuer Service Worker die Seite (neuer Build), Hinweis mit „Neu laden“ – sonst lädt eine lange offene App
//    beim nächsten Ansichtswechsel Teile, die es nicht mehr gibt.
//  - A11/A12 Hintergrund: Uhren laufen nur bei sichtbarer Seite (pausieren spart Akku und Daten); nach über 20 Min. im Hintergrund wird beim
//    Zurückkommen sofort der Stand geprüft und kurz unten „Aktualisiert: Stand 07:42“ gezeigt (ohne die Seite zu verschieben).
import { t } from './i18n.js';
import { DEMO, QS, state, timeText } from './app-core.js';
import { notice } from './app-load.js';

const store = { get: (/** @type {string} */ k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (/** @type {string} */ k, /** @type {string} */ v) => { try { localStorage.setItem(k, v); } catch { /* privates Fenster */ } } };
export const standalone = () => { try { return matchMedia('(display-mode: standalone)').matches || /** @type {any} */ (navigator).standalone === true; } catch { return false; } };
const isIos = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/** @type {any} */ let deferred = null;
let hiddenAt = 0;
const AWAY_MS = 20 * 60e3;

/** A2: Besuch zählen und ab dem 3. Besuch einmal auf die App hinweisen – als Karte unten (oben schöbe der Hinweis die Antwort aus dem ersten
 * Bildschirm, vgl. Runde AN); nie zusammen mit der Erstbesuch-Karte */
function installHint() {
  if (DEMO || QS.has('embed') || standalone() || (navigator.webdriver && !QS.has('pwa'))) return;
  const n = +(store.get('mp-visits') || 0) + 1; store.set('mp-visits', String(n));
  if (n < 3 || store.get('mp-install-hint')) return;
  const card = (/** @type {string} */ text, /** @type {boolean} */ withInstall) => {
    const fv = document.getElementById('first-visit'); if (document.getElementById('pwa-card') || (fv && !fv.hidden)) return;
    const el = document.createElement('div'); el.className = 'panel pwa-card'; el.id = 'pwa-card'; el.setAttribute('role', 'region'); el.setAttribute('aria-label', t('pwa.title'));
    el.innerHTML = `<p>${text}</p><div class="pc-acts">${withInstall ? `<button type="button" class="primary" data-act="pwa-install">${t('pwa.install')}</button>` : ''}<button type="button" data-act="pwa-later">${t('pwa.later')}</button></div>`;
    el.addEventListener('click', onAct); document.body.appendChild(el);
  };
  // erst wenn die Antwort gelesen ist: nach dem Scrollen über einen halben Bildschirm oder beim Wechsel der Ansicht (sonst deckt die Karte
  // die Kennzahlen zu, wie die Erstbesuch-Karte vor Runde AN)
  const later = (/** @type {() => void} */ fn) => {
    const go = () => { removeEventListener('scroll', onScroll); removeEventListener('hashchange', go); fn(); };
    const onScroll = () => { if (scrollY > innerHeight * 0.6) go(); };
    addEventListener('scroll', onScroll, { passive: true }); addEventListener('hashchange', go);
  };
  if (isIos()) { later(() => card(t('pwa.iosHint'), false)); return; }
  const show = () => later(() => card(t('pwa.installHint'), true));
  if (deferred) show(); else window.addEventListener('mp-installable', show, { once: true });
}
const closeCard = () => document.getElementById('pwa-card')?.remove();
async function onAct(/** @type {Event} */ e) {
  const act = /** @type {HTMLElement} */ (e.target).closest('[data-act]')?.getAttribute('data-act');
  if (act === 'pwa-later') { store.set('mp-install-hint', 'später'); closeCard(); }
  else if (act === 'pwa-install' && deferred) { const d = deferred; deferred = null; closeCard(); try { d.prompt(); const r = await d.userChoice; store.set('mp-install-hint', r?.outcome === 'accepted' ? 'installiert' : 'später'); } catch { /* Dialog nicht verfügbar */ } }
}

/** A3: neuer Build übernimmt (controllerchange, nur wenn schon ein Service Worker die Seite hielt) */
function watchSw() {
  if (!('serviceWorker' in navigator)) return;
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had) return; // erste Anmeldung, keine neue Version
    notice(() => `${t('pwa.newVersion')} <button type="button" class="note-act" data-act="reload">${t('net.reload')}</button>`, 'info', 'sw');
  });
}

/** A11/A12: Sichtbarkeit; refresh prüft den Sammler-Stand (app.js checkStatus) */
function watchVisibility(/** @type {() => Promise<any>} */ refresh) {
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (!hiddenAt || Date.now() - hiddenAt < AWAY_MS || DEMO) return;
    hiddenAt = 0;
    navigator.serviceWorker?.getRegistration?.().then(r => r?.update()).catch(() => { /* ohne Service Worker */ });
    const before = state.latest?.at;
    try { await refresh(); } catch { return; }
    const at = state.latest?.at; if (!at || at === before) return;
    toast(t('pwa.updated', { at: timeText(at) }));
  });
}

/** Kurze Meldung unten, ohne die Seite zu verschieben (role=status, 3,5 s) */
export function toast(/** @type {string} */ text) {
  document.getElementById('mp-toast')?.remove();
  const el = document.createElement('div'); el.id = 'mp-toast'; el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = text;
  document.body.appendChild(el); setTimeout(() => el.remove(), 3500);
}

/** Wie setInterval, aber nur bei sichtbarer Seite (A11) */
export const whileVisible = (/** @type {() => any} */ fn, /** @type {number} */ ms) => setInterval(() => { if (!document.hidden) fn(); }, ms);

/** Einmal beim Start (app.js init), nach dem ersten Zeichnen */
export function initPwa(/** @type {{ refresh: () => Promise<any> }} */ h) {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; window.dispatchEvent(new Event('mp-installable')); });
  window.addEventListener('appinstalled', () => { store.set('mp-install-hint', 'installiert'); closeCard(); });
  watchSw(); watchVisibility(h.refresh); installHint();
}
