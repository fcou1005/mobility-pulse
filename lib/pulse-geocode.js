// Mobility Pulse – Straße/Stadtteil zu einer Koordinate (Nominatim, OSM): eine Anfrage nach der anderen, höchstens 1 je Sekunde.
// „Keine Adresse“ (Antwort ohne Treffer) wird gemerkt. Ein Ausfall (kein Status, 403, 429, 5xx) nicht: Die Schlange wird geleert,
// die offenen Orte werden als „nicht abrufbar“ gemeldet und erst nach einer Pause wieder angefragt.
export function geoText(j) {
  const a = j?.address || {};
  const street = a.road || a.pedestrian || a.footway || a.square || a.path || a.cycleway || a.place || j?.name || null;
  const area = a.suburb || a.city_district || a.quarter || a.neighbourhood || a.village || a.town || null;
  return [street, area].filter(Boolean).join(', ') || null;
}
const url = (p) => `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&lat=${p.lat.toFixed(6)}&lon=${p.lon.toFixed(6)}&accept-language=de`;
/**
 * cache: Map k → Text oder null (vom Aufrufer, auch zum Lesen); done(k, text) nach jeder Antwort; unavailable(k) je Ort ohne Antwort.
 * Rückgabe: add(points mit { k, lat, lon }) → Promise, das nach Abarbeiten der Schlange erfüllt ist.
 */
export function geoQueue({ getJson, cache, done = (/** @type {string} */ k, /** @type {string|null} */ text) => {}, unavailable = (/** @type {string} */ k) => {}, now = Date.now, wait = (ms) => new Promise(res => setTimeout(res, ms)), gapMs = 1100, pauseMs = 120e3 }) {
  const queue = [];
  let running = null, pausedUntil = 0;
  const giveUp = () => { for (const p of queue.splice(0)) unavailable(p.k); };
  async function pump() {
    while (queue.length) {
      const p = queue.shift(); if (cache.has(p.k)) continue;
      const r = await getJson(url(p), { timeout: 15000 });
      if (!(r.ok && r.json) && r.status !== 400 && r.status !== 404) { pausedUntil = now() + pauseMs; queue.unshift(p); giveUp(); return; }
      cache.set(p.k, r.ok ? geoText(r.json) : null); done(p.k, cache.get(p.k));
      if (queue.length) await wait(gapMs);
    }
  }
  return (points) => {
    for (const p of points) if (!cache.has(p.k) && !queue.some(q => q.k === p.k)) queue.push({ k: p.k, lat: p.lat, lon: p.lon });
    if (now() < pausedUntil) { giveUp(); return Promise.resolve(); }
    running ||= pump().finally(() => { running = null; });
    return running;
  };
}
