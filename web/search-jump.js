// @ts-check
// Sprung aus der Suche „Springen“ in einen Abschnitt (27.12.2026): Ansicht wechseln, warten, bis der Abschnitt gezeichnet ist (Teile und
// Daten laden nach), zugeklappte Abschnitte öffnen, hinscrollen und kurz hervorheben. Kommt er noch nicht, sagt eine Meldung, worauf er
// wartet (z. B. erst eine Gemeinde wählen); er wird dann angesprungen, sobald er da ist.
import { t } from './i18n.js';
import { currentView } from './app-router.js';
import { openSec } from './app.js';
import { toast } from './app-pwa.js';
import { ALT_KEYS, TARGET, fallbackFor, headingPattern, norm, waitingText } from './search-index.js';

const HEAD = 'h2, h3, summary';
/** Zugeklapptes (details) öffnen und prüfen, ob das Element zu sehen ist */
function visible(/** @type {Element} */ el) {
  if (el.closest('[hidden]')) return false;
  for (let d = /** @type {HTMLDetailsElement|null} */ (el.closest('details:not([open])')); d; d = d.parentElement?.closest('details:not([open])') || null) d.open = true;
  return el.getClientRects().length > 0;
}
/** Überschrift (oder festes Ziel) zum Schlüssel in der Ansicht; erst über data-i18n, dann über den Wortlaut (genau vor Wortanfang) */
function target(/** @type {string} */ view, /** @type {string} */ key) {
  const root = document.getElementById(`view-${view}`); if (!root) return null;
  if (TARGET[key]) return nearby(view, TARGET[key]);
  const keys = [key, ...(ALT_KEYS[key] || [])];
  for (const k of keys) {
    const h = root.querySelector(`:is(${HEAD})[data-i18n="${k}"], :is(${HEAD}) [data-i18n="${k}"]`)?.closest(HEAD);
    if (h && visible(h)) return /** @type {HTMLElement} */ (h);
  }
  const heads = [...root.querySelectorAll(HEAD)].map(h => ({ h: /** @type {HTMLElement} */ (h), text: norm(h.textContent || '') }));
  for (const k of keys) {
    const p = headingPattern(k); if (!p) continue;
    const found = heads.map(x => ({ ...x, m: p.exec(x.text)?.[0].length })).filter(x => x.m != null)
      .sort((a, b) => (a.text.length - (a.m || 0)) - (b.text.length - (b.m || 0))).find(x => visible(x.h));
    if (found) return found.h;
  }
  return null;
}
/** Hervorgehoben wird der ganze Abschnitt, wenn die Überschrift seine erste ist, sonst nur die Überschrift */
function boxOf(/** @type {HTMLElement} */ h) {
  if (!h.matches(HEAD)) return h;
  const panel = /** @type {HTMLElement|null} */ (h.closest('.panel'));
  return panel && panel.querySelector(HEAD) === h ? panel : h.tagName === 'SUMMARY' ? /** @type {HTMLElement} */ (h.parentElement) : h;
}

let run = 0;
const scope = () => /** @type {HTMLSelectElement|null} */ (document.querySelector('#sel-scope'))?.value;
/** @param {string} view @param {string} key @param {string} name Name für die Meldung */
export function jumpTo(view, key, name) {
  const id = ++run, t0 = Date.now();
  let arrived = false, told = false, scrolled = false;
  const read = () => { scrolled = true; }; // wer inzwischen selbst scrollt, wird nicht mehr weggezogen
  const end = () => { removeEventListener('wheel', read); removeEventListener('touchmove', read); };
  // Ansichten mit Teilen (Laden) stellen den passenden Teil ein
  /** @type {any} */ (globalThis).mpJump = { view, key, at: t0 }; document.dispatchEvent(new CustomEvent('mp-jump', { detail: { view, key } }));
  if (view !== currentView) location.hash = `#${view}`;
  const tick = () => {
    if (id !== run) return end();
    if (currentView === view) arrived = true; else if (arrived || Date.now() - t0 > 3000) return end(); // Ansicht wieder verlassen
    const noMuni = scope() === 'DE', locked = view === 'ops' && noMuni; // ohne Gemeinde blendet die Disposition ihre Abschnitte erst noch aus
    const h = arrived && !locked ? target(view, key) : null;
    if (h) { end(); return land(id, view, key, h); }
    if (!told && arrived && Date.now() - t0 > 2500) {
      const need = fallbackFor(key, scope()), near = need && (/^[.#]/.test(need[1]) ? nearby(view, need[1]) : target(view, need[1]));
      if (near) { end(); toast(t(`pal.need.${need[0]}`, { name })); return land(id, view, need[1], near); }
      told = true;
      const text = waitingText(key, scope());
      toast(t(text, { name }));
      if (text === 'pal.waiting') { addEventListener('wheel', read, { passive: true }); addEventListener('touchmove', read, { passive: true }); }
    }
    if (!scrolled && Date.now() - t0 < 60000) setTimeout(tick, 150); else end();
  };
  setTimeout(tick, 0); // erst nach der Taste, die die Suche ausgelöst hat
}
const nearby = (/** @type {string} */ view, /** @type {string} */ sel) => { const el = document.querySelector(`#view-${view} ${sel}`); return el && visible(el) ? /** @type {HTMLElement} */ (el) : null; };
function land(/** @type {number} */ id, /** @type {string} */ view, /** @type {string} */ key, /** @type {HTMLElement} */ h) {
  let box = boxOf(h), top = 0;
  const show = (/** @type {HTMLElement} */ head) => {
    head.dataset.keepOpen = '1'; openSec(head); // AD-1: am Telefon zugeklappten Abschnitt öffnen
    document.querySelectorAll('.pal-hit').forEach(e => e.classList.remove('pal-hit'));
    box = boxOf(head); box.classList.add('pal-hit');
  };
  const go = () => { box.scrollIntoView({ block: 'start', behavior: 'instant' }); top = box.getBoundingClientRect().top; };
  show(h); go();
  if (!box.hasAttribute('tabindex')) box.tabIndex = -1;
  box.focus({ preventScroll: true });
  // Inhalt darüber lädt nach: kurz nachführen, außer man scrollt oder tippt selbst
  let own = false; const mine = () => { own = true; }, events = ['wheel', 'touchstart', 'keydown', 'mousedown'];
  for (const e of events) addEventListener(e, mine, { passive: true });
  const until = Date.now() + 8000;
  const follow = () => {
    if (id !== run || own || currentView !== view || Date.now() > until) { for (const e of events) removeEventListener(e, mine); return; }
    if (!box.isConnected || !box.getClientRects().length) { const again = /^[.#]/.test(key) ? nearby(view, key) : target(view, key); if (again) { show(again); go(); } }
    else if (Math.abs(box.getBoundingClientRect().top - top) > 6) go();
    setTimeout(follow, 200);
  };
  setTimeout(follow, 200);
}
