// Z-2, Z-4 (14.12.2026): Bedienung mit dem Finger. app.js lädt das Modul nur bei Fingerbedienung (pointer:coarse) nach.
import { t } from './i18n.js';

// Z-2: Karten fangen das Scrollen nicht mehr ab. Ein Finger scrollt die Seite, zwei Finger verschieben und zoomen die Karte
// (Leaflets Pinch-Zoom verschiebt dabei mit). Wischt ein Finger über die Karte, sagt ein kurzer Hinweis, wie es geht.
// Tippen (Marker, Zellen, „Depot setzen“) bleibt unverändert. Der Fahrermodus (fahrer.html) lädt dieses Modul nicht.
export function touchGate(/** @type {any} */ map) {
  const box = map?.getContainer?.(); if (!box || box._tg) return; box._tg = true;
  map.dragging?.disable();
  let tip = /** @type {HTMLElement|null} */ (null), tm = 0, x0 = 0, y0 = 0, one = false;
  box.addEventListener('touchstart', (/** @type {TouchEvent} */ e) => { one = e.touches.length === 1; if (one) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; } else tip?.classList.remove('on'); }, { passive: true });
  box.addEventListener('touchmove', (/** @type {TouchEvent} */ e) => {
    if (box.classList.contains('mp-fs') || !one || e.touches.length !== 1 || Math.abs(e.touches[0].clientX - x0) + Math.abs(e.touches[0].clientY - y0) < 14) return;
    if (!tip) { tip = document.createElement('div'); tip.className = 'mk-touch'; tip.setAttribute('aria-hidden', 'true'); box.appendChild(tip); }
    tip.textContent = t('maps.twoFingers'); tip.classList.add('on');
    clearTimeout(tm); tm = window.setTimeout(() => tip?.classList.remove('on'), 1400);
  }, { passive: true });
}

// Z-4: Was am Rechner beim Drüberfahren erscheint (title), zeigt am Telefon ein Tippen – nur auf Elementen, die selbst nichts tun
// (keine Links, Knöpfe, Felder). Begriffe (abbr) haben ihre eigene Erklärung (bindGlossTips in app-router.js).
const ACTIVE = 'a,button,input,select,textarea,label,summary,[role=button],[contenteditable],.leaflet-container,abbr';
let bound = false;
export function bindTouchTips() {
  if (bound) return; bound = true;
  let pop = /** @type {HTMLElement|null} */ (null), owner = /** @type {Element|null} */ (null);
  const close = () => { pop?.remove(); pop = null; owner = null; };
  document.addEventListener('click', (e) => {
    const tgt = /** @type {Element|null} */ (e.target);
    const el = tgt?.closest?.('[title]');
    if (!el || tgt?.closest(ACTIVE) || !el.closest('main') || !(el.getAttribute('title') || '').trim()) { close(); return; }
    if (owner === el) { close(); return; }
    close(); owner = el;
    pop = document.createElement('div'); pop.id = 'title-pop'; pop.setAttribute('role', 'tooltip'); pop.textContent = el.getAttribute('title'); document.body.appendChild(pop);
    const r = el.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left))}px`;
    pop.style.top = `${r.bottom + 6 + h > innerHeight - 70 ? Math.max(8, r.top - h - 6) : r.bottom + 6}px`;
  });
  addEventListener('scroll', () => { if (pop) close(); }, { passive: true });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
}
