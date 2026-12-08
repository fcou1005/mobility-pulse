// Prognose › Verlauf: Bänder im Stundenverlauf (aus web/forecast-view.js, 8.12.2026) – Datenausfälle eines Anbieters (latest.dataGaps, orange) und
// Pausen des Sammlers (latest.pauses, grau): beides macht das Ist zu niedrig, aber aus verschiedenen Gründen.
import { t } from './i18n.js';
import { chartExtra } from './charttip.js';
import { gapsFor, pausesFor } from './forecast-data.js';

// Datenausfälle im Stundenverlauf (6.12.2026): oranges Band unten über den Stunden, in denen ein Anbieter weniger als die Hälfte seiner üblichen
// Fahrzeuge geliefert hat (latest.dataGaps) – dort ist das Ist zu niedrig, Abweichungen vom Plan sind zum Teil Messfehler
export function markGaps(el, ctx, rows, sel, L) {
  const svg = el.querySelector('.fv-chart svg[data-pl]'); if (!svg) return;
  const gs = gapsFor(L, sel); if (!gs.length) return;
  const pl = +svg.dataset.pl, bw = +svg.dataset.bw, pt = +svg.dataset.pt, ph = +svg.dataset.ph;
  const at = rows.map(r => gs.filter(g => g.day === r.day && (g.mask >> r.h) & 1).map(g => g.op));
  let html = '', labels = '';
  for (let i = 0; i < at.length; i++) {
    if (!at[i].length || at[i - 1]?.length) continue;
    let j = i; while (j + 1 < at.length && at[j + 1].length) j++;
    const x0 = pl + i * bw, w = (j - i + 1) * bw, ops = [...new Set(at.slice(i, j + 1).flat())];
    html += `<rect class="gap-band" x="${x0.toFixed(1)}" y="${pt}" width="${w.toFixed(1)}" height="${ph}"/><rect class="gap-bar" x="${x0.toFixed(1)}" y="${(pt + ph - 2).toFixed(1)}" width="${w.toFixed(1)}" height="2"/>`;
    if (w > 70) labels += `<text class="gap-t" x="${(x0 + 3).toFixed(1)}" y="${(pt + ph - 6).toFixed(1)}">${ctx.esc(t('fv.gapMark'))}: ${ctx.esc(ops.slice(0, 2).join(', '))}${ops.length > 2 ? ' …' : ''}</text>`;
  }
  if (!html) return;
  svg.insertAdjacentHTML('afterbegin', html); if (labels) svg.insertAdjacentHTML('beforeend', labels); // Name über den Säulen (mit Rand in Panel-Farbe lesbar)
  at.forEach((ops, i) => { if (ops.length) chartExtra(svg, i, { label: `⚠ ${t('fv.gapMark')}: ${ops.join(', ')}`, value: '' }); });
  el.querySelector('.fv-legend')?.insertAdjacentHTML('beforeend', `<span title="${ctx.esc(t('fv.gapLegendTip'))}"><i class="k-gap"></i>${t('fv.gapMark')}</span>`);
}
// Sammler-Pausen (8.12.2026, latest.pauses, lib/pulse-kette.js pauseHours): graues Band über den Stunden, in denen der Sammler mindestens 30 Minuten
// nicht lief – für alle Gebiete und Anbieter gleich; dort fehlen Fahrtbeginne, weil niemand gezählt hat, nicht weil der Anbieter nichts lieferte
/** @param {Element} el @param {any} ctx @param {Array<{ day: string, h: number }>} rows @param {any} L */
export function markPauses(el, ctx, rows, L) {
  const svg = /** @type {SVGSVGElement|null} */ (el.querySelector('.fv-chart svg[data-pl]')); if (!svg) return;
  const ps = pausesFor(L); if (!ps.length) return;
  const pl = +(svg.dataset.pl || 0), bw = +(svg.dataset.bw || 0), pt = +(svg.dataset.pt || 0), ph = +(svg.dataset.ph || 0);
  const on = rows.map(r => ps.some(p => p.day === r.day && (p.mask >> r.h) & 1));
  let html = '', labels = '';
  for (let i = 0; i < on.length; i++) {
    if (!on[i] || on[i - 1]) continue;
    let j = i; while (j + 1 < on.length && on[j + 1]) j++;
    const x0 = pl + i * bw, w = (j - i + 1) * bw;
    html += `<rect class="pause-band" x="${x0.toFixed(1)}" y="${pt}" width="${w.toFixed(1)}" height="${ph}"/><rect class="pause-bar" x="${x0.toFixed(1)}" y="${(pt + ph - 2).toFixed(1)}" width="${w.toFixed(1)}" height="2"/>`;
    if (w > 60) labels += `<text class="gap-t" x="${(x0 + 3).toFixed(1)}" y="${(pt + ph - 6).toFixed(1)}">${ctx.esc(t('fv.pauseMark'))}</text>`;
  }
  if (!html) return;
  svg.insertAdjacentHTML('afterbegin', html); if (labels) svg.insertAdjacentHTML('beforeend', labels);
  on.forEach((x, i) => { if (x) chartExtra(svg, i, { label: `⏸ ${t('fv.pauseMark')}`, value: '' }); });
  el.querySelector('.fv-legend')?.insertAdjacentHTML('beforeend', `<span title="${ctx.esc(t('fv.pauseLegendTip'))}"><i class="k-pause"></i>${t('fv.pauseMark')}</span>`);
}
