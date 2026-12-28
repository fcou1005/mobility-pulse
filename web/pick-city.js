// Mobility Pulse — Ansichten, die eine Gemeinde brauchen (Meine Stadt, Datenauflagen, Zonen): die zwölf mit dem größten Bestand zum Antippen
import { t } from './i18n.js';
/** @param {HTMLElement} el @param {any} ctx rpCtx() @param {string} key Textschlüssel der Aufforderung */
export function pickCity(el, ctx, key) {
  const n = (/** @type {any} */ m) => Object.values(m.operators || {}).reduce((/** @type {number} */ s, /** @type {any} */ o) => s + (o.available || 0), 0);
  const munis = Object.entries(ctx.state.latest?.municipalities || {}).map(([ags, m]) => ({ ags, name: m.name || ags, n: n(m) })).filter(x => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 12);
  el.innerHTML = `<div class="empty"><b>${t(key)}</b><div class="pick-chips">${munis.map(x => `<button type="button" class="chip" data-ags="${ctx.esc(x.ags)}">${ctx.esc(x.name)}</button>`).join('')}</div></div>`;
  el.querySelectorAll('button[data-ags]').forEach(b => b.addEventListener('click', () => ctx.setScope?.(/** @type {HTMLElement} */ (b).dataset.ags)));
}
