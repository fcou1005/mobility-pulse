// AE-5 (15.12.2026): „Mein Standort“ – von mapkeys.js beim ersten Tipp auf den Knopf nachgeladen. Bestimmt den Standort im Browser
// (map.locate), zeichnet Punkt und Genauigkeitskreis in eine eigene Ebene, holt die Karte dorthin (mindestens Zoom 16) und meldet das
// Ergebnis als kurzen Hinweis oben auf der Karte und in der Live-Region der Tastaturbedienung. Gespeichert und gesendet wird nichts.
import { t } from './i18n.js';
import { NEUTRAL } from './tokens.js';

export function locate(/** @type {any} */ map, /** @type {HTMLElement} */ btn, /** @type {WeakSet<object>} */ own) {
  const L = /** @type {any} */ (window).L, box = map.getContainer();
  let st = map._mkLocState;
  if (!st) {
    const pane = map.getPane('mk-loc') || map.createPane('mk-loc'); pane.style.zIndex = '640'; pane.style.pointerEvents = 'none';
    st = map._mkLocState = { renderer: L.svg({ pane: 'mk-loc', padding: 0.2 }), dot: null, ring: null, tip: null, tm: 0 };
    const done = () => { btn.classList.remove('busy'); btn.removeAttribute('aria-busy'); };
    map.on('locationfound', (/** @type {any} */ e) => {
      done(); btn.classList.add('on');
      const c = (getComputedStyle(box).getPropertyValue('--info') || '').trim() || NEUTRAL.slate;
      if (!st.dot) {
        st.ring = L.circle(e.latlng, { renderer: st.renderer, radius: e.accuracy, color: c, weight: 1, opacity: 0.5, fillColor: c, fillOpacity: 0.12, interactive: false }).addTo(map);
        st.dot = L.circleMarker(e.latlng, { renderer: st.renderer, radius: 7, color: NEUTRAL.white, weight: 2.5, fillColor: c, fillOpacity: 1, interactive: false }).addTo(map);
        own.add(st.ring); own.add(st.dot); // nie Ziel der Tastatur (N/P)
      } else { st.ring.setLatLng(e.latlng).setRadius(e.accuracy); st.dot.setLatLng(e.latlng); }
      map.setView(e.latlng, Math.max(map.getZoom(), 16), { animate: !matchMedia('(prefers-reduced-motion: reduce)').matches });
      say(t('maps.located', { m: Math.round(e.accuracy) }));
    });
    map.on('locationerror', () => { done(); say(t('maps.locateFail')); });
  }
  function say(/** @type {string} */ msg) {
    if (!st.tip) { st.tip = document.createElement('div'); st.tip.className = 'mk-loc-tip'; st.tip.setAttribute('aria-hidden', 'true'); box.appendChild(st.tip); }
    st.tip.textContent = msg; st.tip.classList.add('on'); clearTimeout(st.tm); st.tm = setTimeout(() => st.tip.classList.remove('on'), 2800);
    const live = box.dataset.mkLive ? document.getElementById(box.dataset.mkLive) : null; if (live) live.textContent = msg;
  }
  btn.classList.add('busy'); btn.setAttribute('aria-busy', 'true'); say(t('maps.locating'));
  map.locate({ setView: false, enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
}
