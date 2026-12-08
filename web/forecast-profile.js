// Mobility Pulse — Prognose › Veranstaltungen: Stundenprofil je Ort (8.12.2026). Zusätzliche Fahrtbeginne (Abreise, über der Null) und Fahrtenden
// (Anreise, darunter) je Stunde rund um die Endstunde, Median der Termine mit stündlichen Werten (veranstaltungen.json wirkung.anreise [3], [4],
// lib/pulse-event-places.js arrivalEffects). Ein Ort zur Zeit, Auswahl über die Liste; dazu der Überhang (Anreise − Abreise danach).
import { t, numFmt } from './i18n.js';
import { divergingBars } from './bars-small.js';

const S = new WeakMap();
const BEFORE = 6; // wie ARRIVAL.profBefore

/** @param {any} ctx @param {any} W wirkung @param {string[]} keys Orte in der Reihenfolge der Tabelle */
export function profileBlock(ctx, W, keys) {
  const ks = keys.filter(k => W?.anreise?.[k]?.[4]?.some((/** @type {any} */ v) => v != null)); if (!ks.length) return '';
  const first = ks.slice().sort((a, b) => (W.anreise[b][1] || 0) - (W.anreise[a][1] || 0))[0], esc = ctx.esc;
  const opts = ks.map(k => `<option value="${esc(k)}"${k === first ? ' selected' : ''}>${esc(W.namen?.[k] || k)}</option>`).join('');
  return `<div class="fv-ev-h">${t('fv.prTitle')}</div><div class="fv-prof" data-prof-first="${esc(first)}"><label class="fv-sub" style="display:block;margin:0 0 var(--s2)">${t('fv.prPick')} <select data-prof>${opts}</select></label><div data-prof-chart>${chart(ctx, W, first)}</div></div><p class="fv-sub">${t('fv.prNote')}</p>`;
}

/** @param {any} ctx @param {any} W @param {string} k */
function chart(ctx, W, k) {
  const a = W?.anreise?.[k]; if (!a) return '';
  const n = a[4].length, labels = Array.from({ length: n }, (_, i) => (i === BEFORE ? t('fv.prEnd') : `${i < BEFORE ? '−' : '+'}${Math.abs(i - BEFORE)}`));
  const heads = Array.from({ length: n }, (_, i) => (i === BEFORE ? t('fv.prEndHour') : t('fv.prHourRel', { h: `${i < BEFORE ? '−' : '+'}${Math.abs(i - BEFORE)}` })));
  const nf = { format: (/** @type {number} */ v) => numFmt(Number.isInteger(v) ? 0 : 1).format(v) }, fmt = (/** @type {number} */ v) => `${v > 0 ? '+' : ''}${nf.format(v)}`;
  const svg = divergingBars({ labels, heads, up: a[3] || Array(n).fill(null), down: a[4], upLabel: t('fv.prUp'), downLabel: t('fv.prDown'), fmt, label: t('fv.prAria', { place: W.namen?.[k] || k }), colHead: t('fv.prColHour'), mark: BEFORE });
  const ov = a[2] == null ? '' : t(a[2] > 0 ? 'fv.prOverPos' : 'fv.prOverNeg', { n: nf.format(Math.abs(a[2])) });
  return `${svg}<p class="fv-sub">${t('fv.prSum', { n: nf.format(a[0]), arr: nf.format(a[1]) })}${ov ? ` ${ov}` : ''}</p>`;
}

/** Auswahl des Orts (nach box.innerHTML = …) @param {Element} box @param {any} ctx @param {any} W */
export function bindProfile(box, ctx, W) {
  const sel = /** @type {HTMLSelectElement|null} */ (box.querySelector('select[data-prof]')), out = box.querySelector('[data-prof-chart]'); if (!sel || !out) return;
  S.set(box, W); sel.addEventListener('change', () => { out.innerHTML = chart(ctx, S.get(box), sel.value); });
}
