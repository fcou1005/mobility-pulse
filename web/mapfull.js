// D1 (24.12.2026): Vollbild-Knopf auf jeder Leaflet-Karte. Die Karte legt sich per CSS über die ganze Seite – die Vollbild-Schnittstelle
// des Browsers kann Safari auf dem iPhone nur für Videos. Zurück mit demselben Knopf, mit Escape oder beim Wechsel des Reiters.
import { t, onLang } from './i18n.js';

const CSS = `.leaflet-container.mp-fs{position:fixed!important;inset:0;width:100vw!important;height:100vh!important;height:100dvh!important;max-width:none!important;max-height:none!important;min-height:0!important;margin:0!important;border:0!important;border-radius:0!important;z-index:150}
.mp-fs .leaflet-top{padding-top:env(safe-area-inset-top,0px)}.mp-fs .leaflet-bottom{padding-bottom:env(safe-area-inset-bottom,0px)}
html.mp-fs-on{overflow:hidden}
.mp-full a{display:flex;align-items:center;justify-content:center;color:var(--fg-2)}
@media print{.mp-full{display:none}}`;
const OPEN = 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', CLOSE = 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5';
const icon = (d) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`;

let open = /** @type {null | (() => void)} */ (null), styled = false;
function setup() {
  if (styled) return; styled = true;
  const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented) open?.(); });
  addEventListener('hashchange', () => open?.());
}

function fullscreenControl(/** @type {any} */ map) {
  const L = /** @type {any} */ (window).L;
  if (map._mpFull) return; map._mpFull = true; setup();
  const Ctl = L.Control.extend({ options: { position: 'topright' }, onAdd() {
    const bar = L.DomUtil.create('div', 'leaflet-bar mp-full'), btn = L.DomUtil.create('a', '', bar), box = map.getContainer();
    btn.href = '#'; btn.setAttribute('role', 'button');
    let on = false, before = /** @type {{drag?: boolean, wheel?: boolean, y: number}} */ ({ y: 0 });
    const paint = () => { const text = t(on ? 'maps.fullExit' : 'maps.full'); btn.title = text; btn.setAttribute('aria-label', text); btn.setAttribute('aria-pressed', String(on)); btn.innerHTML = icon(on ? CLOSE : OPEN); };
    const set = (/** @type {boolean} */ next) => {
      if (next === on) return;
      if (next) open?.(); // nur eine Karte zur Zeit
      on = next;
      if (on) before = { drag: map.dragging?.enabled(), wheel: map.scrollWheelZoom?.enabled(), y: scrollY };
      box.classList.toggle('mp-fs', on); document.documentElement.classList.toggle('mp-fs-on', on);
      // Im Vollbild gibt es keine Seite zum Scrollen: ein Finger verschiebt die Karte, das Rad zoomt
      if (map.dragging) map.dragging[on || before.drag ? 'enable' : 'disable']();
      if (map.scrollWheelZoom) map.scrollWheelZoom[on || before.wheel ? 'enable' : 'disable']();
      open = on ? () => set(false) : null;
      if (!on) scrollTo(0, before.y);
      paint(); map.invalidateSize();
    };
    paint(); onLang(paint);
    L.DomEvent.disableClickPropagation(bar);
    L.DomEvent.on(btn, 'click', (/** @type {Event} */ e) => { L.DomEvent.preventDefault(e); set(!on); });
    L.DomEvent.on(btn, 'keydown', (/** @type {KeyboardEvent} */ e) => { if (e.key === ' ') { L.DomEvent.preventDefault(e); set(!on); } });
    map.on('unload', () => set(false));
    return bar;
  } });
  map.addControl(new Ctl());
}

/** Einmal vor der ersten Karte aufrufen: jede danach erzeugte Leaflet-Karte bekommt den Knopf. */
export function bindMapFullscreen() {
  /** @type {any} */ (window).L?.Map?.addInitHook(function () { fullscreenControl(this); });
}
