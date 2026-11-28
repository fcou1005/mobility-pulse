// Filter „Land“ (28.11.2026): Deutschland (Wurzel des Branches data) oder ein Land Europas bzw. Japan mit eigenem Datenstand unter
// laender/<CC>/ (scripts/land.mjs). Die Wahl steht in der Adresse (?land=FR, lib/pulse-zone.js); ein Wechsel lädt die Seite neu, weil Datenstand,
// Zeitzone und Gemeindeschlüssel sich ändern (Gebiet und Anbieter fallen dabei weg). Nachgeladen nach dem ersten Zeichnen (nicht im Startpaket).
import { LAND } from './pulse-zone.js';
import { lang } from './i18n.js';

/** @param {{ CFG: any, state: any, getJson: Function, populateScope: Function, esc: Function }} ctx */
export async function initLand({ CFG, state, getJson, populateScope, esc }) {
  const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById('sel-land')); if (!sel) return;
  const name = (/** @type {string} */ cc) => { try { return new Intl.DisplayNames([lang()], { type: 'region' }).of(cc) || cc; } catch { return cc; } };
  const fill = (/** @type {string[]} */ list) => { sel.innerHTML = list.map(cc => `<option value="${cc}">${esc(name(cc))}</option>`).join(''); sel.value = LAND; };
  fill([...new Set(['DE', LAND])]);
  sel.addEventListener('change', () => {
    const q = new URLSearchParams(location.search);
    if (sel.value === 'DE') q.delete('land'); else q.set('land', sel.value);
    for (const k of ['scope', 'ags', 'op']) q.delete(k);
    location.assign(`${location.pathname}${q.toString() ? `?${q}` : ''}${location.hash}`);
  });
  const [ix, meta] = await Promise.all([getJson(`${CFG.ROOT}welt/index.json`, { timeout: 30000 }).catch(() => null), LAND !== 'DE' ? getJson(`${CFG.DATA}land.json`, { timeout: 30000 }).catch(() => null) : null]);
  const ok = (ix?.json?.countries || []).filter((/** @type {any} */ c) => c.at && c.avail > 0).map((/** @type {any} */ c) => c.land);
  fill(['DE', ...[...new Set([...ok, LAND])].filter(c => c !== 'DE').sort((a, b) => name(a).localeCompare(name(b), lang()))]);
  if (meta?.json?.regions) { state.landMeta = meta.json; populateScope(); }
}
