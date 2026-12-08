// @ts-check
// Mobility Pulse — kleines Säulendiagramm für eine Reihe (8.12.2026): Wochen in „Meine Stadt“, Ausfallminuten auf der Status-Seite.
// Säulen an der Grundlinie mit 4 px runden Köpfen, 2 px Abstand, eine Farbe (var(--accent)); beschriftet ist nur die letzte Säule und das Maximum,
// Werte sonst im gemeinsamen Hover-Layer (web/charttip.js) und über „Als Tabelle“.
import { chartSpec, tableButton } from './charttip.js';

const escA = (/** @type {any} */ s) => String(s ?? '').replace(/[&<>"']/g, (c) => /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** Säule mit runden oberen Ecken (r ≤ halbe Breite), Fuß auf der Grundlinie */
const bar = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ base) => {
  const h = base - y; if (h <= 0.5) return ''; const r = Math.min(4, w / 2, h);
  return `<path d="M${x.toFixed(1)} ${base}V${(y + r).toFixed(1)}Q${x.toFixed(1)} ${y.toFixed(1)} ${(x + r).toFixed(1)} ${y.toFixed(1)}H${(x + w - r).toFixed(1)}Q${(x + w).toFixed(1)} ${y.toFixed(1)} ${(x + w).toFixed(1)} ${(y + r).toFixed(1)}V${base}Z" fill="var(--accent)"/>`;
};

/**
 * @param {{ labels: string[], values: (number|null)[], heads?: string[], fmt: (v: number) => string, label: string, colHead: string, col: string, unit?: string, W?: number, H?: number }} o
 * @returns {string} SVG und Knopf „Als Tabelle“
 */
export function smallBars({ labels, values, heads = labels, fmt, label, colHead, col, unit = '', W = 480, H = 170 }) {
  const n = values.length; if (!n) return '';
  const pl = 8, pr = 8, pt = 18, pb = 22, slot = (W - pl - pr) / n, bw = Math.max(2, Math.min(44, slot - 2)), base = H - pb;
  const mx = Math.max(1, ...values.filter(v => v != null).map(Number)), y = (/** @type {number} */ v) => base - (base - pt) * v / mx;
  const iMax = values.reduce((/** @type {number} */ b, v, i) => ((v ?? -1) > (values[b] ?? -1) ? i : b), 0), xc = (/** @type {number} */ i) => pl + slot * i + slot / 2;
  const marks = values.map((v, i) => (v == null ? '' : bar(xc(i) - bw / 2, y(v), bw, base))).join('');
  const val = (/** @type {number} */ i) => (values[i] == null ? '' : `<text x="${xc(i).toFixed(1)}" y="${(y(/** @type {number} */ (values[i])) - 5).toFixed(1)}" text-anchor="middle" font-size="11" fill="currentColor">${escA(fmt(/** @type {number} */ (values[i])))}${unit ? escA(unit) : ''}</text>`);
  const lab = labels.map((l, i) => (n > 8 && i % 2 && i !== n - 1 ? '' : `<text x="${xc(i).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="currentColor" opacity=".6">${escA(l)}</text>`)).join('');
  const sp = chartSpec({ n, x: xc, top: pt, bottom: base, head: (/** @type {number} */ i) => heads[i], label, colHead, cols: [col], cell: (/** @type {number} */ i) => (values[i] == null ? '–' : `${fmt(/** @type {number} */ (values[i]))}${unit}`),
    rows: (/** @type {number} */ i) => [{ color: 'var(--accent)', label: col, value: values[i] == null ? '–' : `${fmt(/** @type {number} */ (values[i]))}${unit}` }] });
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block;max-width:${W}px" role="img" aria-label="${escA(label)}" ${sp.attrs}><line x1="${pl}" x2="${W - pr}" y1="${base}" y2="${base}" stroke="currentColor" opacity=".25"/>${marks}${val(n - 1)}${iMax !== n - 1 ? val(iMax) : ''}${lab}</svg>${tableButton(sp.id)}`;
}

/**
 * Zwei Reihen gegeneinander (8.12.2026, Stundenprofil je Veranstaltungsort): up über der Null (var(--accent)), down darunter (var(--info)), gleiche
 * Skala; Säulen mit runden Köpfen am Ende weg von der Null. Negative Werte (weniger als ohne Termin) werden nicht gezeichnet, stehen aber im Tooltip
 * und in der Tabelle. Legende über dem Diagramm, Werte im Hover-Layer und „Als Tabelle“.
 * @param {{ labels: string[], heads?: string[], up: (number|null)[], down: (number|null)[], upLabel: string, downLabel: string, fmt: (v: number) => string, label: string, colHead: string, mark?: number, W?: number, H?: number }} o
 * @returns {string}
 */
export function divergingBars({ labels, heads = labels, up, down, upLabel, downLabel, fmt, label, colHead, mark = -1, W = 480, H = 200 }) {
  const n = labels.length; if (!n) return '';
  const pl = 8, pr = 8, pt = 10, pb = 22, slot = (W - pl - pr) / n, bw = Math.max(2, Math.min(36, slot - 4)), mid = pt + (H - pt - pb) / 2, half = (H - pt - pb) / 2;
  const mx = Math.max(1, ...[...up, ...down].filter(v => v != null).map(v => Math.max(0, Number(v)))), xc = (/** @type {number} */ i) => pl + slot * i + slot / 2;
  const hgt = (/** @type {number|null} */ v) => (v == null || v <= 0 ? 0 : (half - 2) * v / mx);
  const upBar = (/** @type {number} */ i) => { const h = hgt(up[i]); if (h <= 0.5) return ''; const x = xc(i) - bw / 2, y = mid - 1 - h, r = Math.min(4, bw / 2, h);
    return `<path d="M${x.toFixed(1)} ${(mid - 1).toFixed(1)}V${(y + r).toFixed(1)}Q${x.toFixed(1)} ${y.toFixed(1)} ${(x + r).toFixed(1)} ${y.toFixed(1)}H${(x + bw - r).toFixed(1)}Q${(x + bw).toFixed(1)} ${y.toFixed(1)} ${(x + bw).toFixed(1)} ${(y + r).toFixed(1)}V${(mid - 1).toFixed(1)}Z" fill="var(--accent)"/>`; };
  const dnBar = (/** @type {number} */ i) => { const h = hgt(down[i]); if (h <= 0.5) return ''; const x = xc(i) - bw / 2, y = mid + 1 + h, r = Math.min(4, bw / 2, h);
    return `<path d="M${x.toFixed(1)} ${(mid + 1).toFixed(1)}V${(y - r).toFixed(1)}Q${x.toFixed(1)} ${y.toFixed(1)} ${(x + r).toFixed(1)} ${y.toFixed(1)}H${(x + bw - r).toFixed(1)}Q${(x + bw).toFixed(1)} ${y.toFixed(1)} ${(x + bw).toFixed(1)} ${(y - r).toFixed(1)}V${(mid + 1).toFixed(1)}Z" fill="var(--info)"/>`; };
  const marks = labels.map((_, i) => upBar(i) + dnBar(i)).join('');
  const lab = labels.map((l, i) => `<text x="${xc(i).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="currentColor" opacity="${i === mark ? '.9' : '.6'}"${i === mark ? ' font-weight="600"' : ''}>${escA(l)}</text>`).join('');
  const mk = mark >= 0 ? `<line x1="${(xc(mark) - slot / 2).toFixed(1)}" x2="${(xc(mark) - slot / 2).toFixed(1)}" y1="${pt}" y2="${H - pb}" stroke="currentColor" stroke-dasharray="3 3" opacity=".35"/>` : '';
  const v = (/** @type {number|null} */ x) => (x == null ? '–' : fmt(x));
  const sp = chartSpec({ n, x: xc, top: pt, bottom: H - pb, head: (/** @type {number} */ i) => heads[i], label, colHead, cols: [upLabel, downLabel],
    rows: (/** @type {number} */ i) => [{ color: 'var(--accent)', label: upLabel, value: v(up[i]) }, { color: 'var(--info)', label: downLabel, value: v(down[i]) }] });
  const leg = `<div class="fv-legend" style="margin:0 0 var(--s1)"><span><i style="width:12px;height:12px;border-radius:2px;background:var(--accent)"></i>${escA(upLabel)}</span><span><i style="width:12px;height:12px;border-radius:2px;background:var(--info)"></i>${escA(downLabel)}</span></div>`;
  return `${leg}<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block;max-width:${W}px" role="img" aria-label="${escA(label)}" ${sp.attrs}><line x1="${pl}" x2="${W - pr}" y1="${mid}" y2="${mid}" stroke="currentColor" opacity=".3"/>${mk}${marks}${lab}</svg>${tableButton(sp.id)}`;
}
