// Mobility Pulse — Lernkurve und Treffer je Stadt (28.12.2026). Vorher zeigte „Lernt die Prognose dazu?“ zwölf Modelle über 14 Tage; ob die Prognose seit
// November besser wird, war nicht zu sehen. Jetzt: eine Linie (Wochenmittel der veröffentlichten Prognose) seit Beginn, dazu „wie gestern“ und die
// Zufallsgrenze, unter die keine Prognose kommt (log.verlauf, lib/pulse-forecast-verlauf.js). Darunter je Stadt, wo sie trifft (byAgsType der letzten Tage).
import * as FC from './pulse-forecast.js';
import { t, numFmt } from './i18n.js';
import { MODEL_COLOR, dayTxt, modelName, n0, pc, sum } from './forecast-data.js';
import { chartSpec, tableButton } from './charttip.js';

const DM = /** @type {any} */ ({ day: 'numeric', month: 'numeric' });
/** Zeilen des Verlaufs: { d, m, v, naive, rand, holes, fest } @param {any} G forecast/log.json */
export function curveRows(G) {
  return Object.entries(G?.verlauf || {}).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([d, r]) => ({ d, m: r[0], v: r[1], naive: r[2], rand: r[3], holes: r[4] || 0, fest: FC.isFest(d) }));
}
const mean = (/** @type {number[]} */ a) => (a.length ? sum(a) / a.length : null);
/** Vergleich der ersten und der letzten 14 gewöhnlichen Tage (ohne Weihnachten bis Neujahr) nach der Einlernwoche; null unter 21 solchen Tagen @param {ReturnType<typeof curveRows>} rows */
export function curveCompare(rows, n = 14, skip = 5) {
  const ok = rows.filter(r => !r.fest).slice(skip); if (ok.length < n + 7) return null;
  const a = ok.slice(0, n), b = ok.slice(-n), rand = mean(rows.map(r => r.rand).filter(x => x != null));
  return { a: mean(a.map(r => r.v)), b: mean(b.map(r => r.v)), naive: mean(b.map(r => r.naive).filter(x => x != null)), a0: a[0].d, a1: a.at(-1).d, b0: b[0].d, b1: b.at(-1).d, rand };
}
export function longCurve(ctx, G, width) {
  const rows = curveRows(G); if (rows.length < 5) return '';
  const { esc } = ctx, W = Math.max(320, Math.min(1100, Math.round(width))), H = 250, pl = 40, pr = 12, pt = 18, pb = 30;
  const top = 0.6, y = (/** @type {number} */ v) => pt + (H - pt - pb) * (1 - Math.min(v, top) / top), t0 = Date.parse(rows[0].d), t1 = Date.parse(rows.at(-1).d), X = (/** @type {string} */ d) => pl + ((Date.parse(d) - t0) / Math.max(1, t1 - t0)) * (W - pl - pr), x = (/** @type {number} */ i) => X(rows[i].d);
  const avg = FC.rolling(rows.map(r => [r.d, r.v])), avN = FC.rolling(rows.map(r => [r.d, r.naive])), C = curveCompare(rows), rand = mean(rows.map(r => r.rand).filter(z => z != null));
  const grid = [0, 0.2, 0.4, 0.6].map(v => `<line class="gl" x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}"/><text x="${pl - 5}" y="${y(v) + 4}" text-anchor="end">${numFmt(0).format(v * 100)} %</text>`).join('');
  const path = (/** @type {(number|null)[]} */ a) => { let d = '', open = false; a.forEach((v, i) => { if (v == null) { open = false; return; } d += `${open ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; open = true; }); return d; };
  // Weihnachten bis Neujahr als Fläche
  const runs = []; rows.forEach((r, i) => { if (!r.fest) return; const l = runs.at(-1); if (l && l[1] === i - 1) l[1] = i; else runs.push([i, i]); });
  const half = (W - pl - pr) / Math.max(1, (t1 - t0) / 864e5) / 2, shade = runs.map(([a, b]) => { const l = Math.max(pl, x(a) - half), r = Math.min(W - pr, x(b) + half); return `<rect class="fv-fest" x="${l.toFixed(1)}" y="${pt}" width="${(r - l).toFixed(1)}" height="${H - pt - pb}"/><text x="${(r - 3).toFixed(1)}" y="${pt - 5}" text-anchor="end">${esc(t('fv.lcFest'))}</text>`; }).join('');
  const floor = rand == null ? '' : `<rect class="fv-rand" x="${pl}" y="${y(rand).toFixed(1)}" width="${W - pl - pr}" height="${(H - pb - y(rand)).toFixed(1)}"/><text x="${pl + 6}" y="${(y(rand) + 14).toFixed(1)}">${esc(t('fv.lcRandLabel', { p: pc(rand) }))}</text>`;
  const step = Math.max(1, Math.ceil(rows.length / (W < 520 ? 4 : 8))), xl = rows.map((r, i) => ((i % step === 0 && x(rows.length - 1) - x(i) >= 56) || i === rows.length - 1 ? `<text x="${x(i).toFixed(1)}" y="${H - 10}" text-anchor="${i === 0 ? 'start' : i === rows.length - 1 ? 'end' : 'middle'}">${esc(dayTxt(r.d, DM))}</text>` : '')).join('');
  const dots = rows.map((r, i) => `<circle class="fv-dot${r.holes ? ' h' : ''}" cx="${x(i).toFixed(1)}" cy="${y(r.v).toFixed(1)}" r="2.6"/>`).join('');
  const cs = chartSpec({ n: rows.length, x, top: pt, bottom: H - pb, head: (i) => `${dayTxt(rows[i].d)}${rows[i].fest ? `, ${t('fv.lcFest')}` : ''}${rows[i].holes ? `, ${t('fv.lcHoles', { n: rows[i].holes })}` : ''}`, label: t('fv.curveAria'), colHead: t('ct.dayCol'),
    cols: [t('fv.lcDay'), t('fv.lcWeek'), modelName('naive'), t('fv.lcModel')], cell: (i, k) => { const r = rows[i], v = [r.v, avg[i], r.naive][k]; return k === 3 ? modelName(r.m) : v == null ? '–' : pc(v, 1); },
    rows: (i) => [{ color: 'var(--accent)', label: `${t('fv.lcDay')} (${modelName(rows[i].m)})`, value: pc(rows[i].v, 1), sort: 3 }, ...(avg[i] == null ? [] : [{ color: 'var(--accent)', label: t('fv.lcWeek'), value: pc(avg[i], 1), sort: 2 }]), ...(rows[i].naive == null ? [] : [{ color: MODEL_COLOR.naive, label: modelName('naive'), value: pc(rows[i].naive, 1), sort: 1 }])] });
  const lead = C ? `<p class="fv-lead" style="margin-top:var(--s2)">${t(C.b <= C.a * 0.95 ? 'fv.lcBetter' : C.b >= C.a * 1.05 ? 'fv.lcWorse' : 'fv.lcSame', { a: `<b>${pc(C.a)}</b>`, b: `<b>${pc(C.b)}</b>`, a0: esc(dayTxt(C.a0, DM)), a1: esc(dayTxt(C.a1, DM)), b0: esc(dayTxt(C.b0, DM)), b1: esc(dayTxt(C.b1, DM)), n: pc(C.naive) })}${rand == null ? '' : ` ${t('fv.lcRand', { p: `<b>${pc(rand)}</b>` })}`}</p>` : '';
  return `${lead}<div class="fv-keys2"><span><i style="border-color:var(--accent)"></i><b>${t('fv.lcWeek')}</b></span><span><i class="fv-kd"></i>${t('fv.lcDay')}</span><span><i class="nv" style="border-color:${MODEL_COLOR.naive}"></i>${esc(modelName('naive'))} (${t('fv.lcWeek')})</span></div>
    <div class="fv-curve"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t('fv.curveAria'))}" ${cs.attrs}>${shade}${grid}${floor}${dots}<path class="nv" style="stroke:${MODEL_COLOR.naive}" d="${path(avN)}"/><path class="act" style="stroke:var(--accent)" d="${path(avg)}"/>${xl}</svg></div>${tableButton(cs.id)}<div class="fv-sub">${t('fv.lcNote')}</div>`;
}

/** Treffer je Stadt aus der Selbstprüfung: { ags, y (Fahrtbeginne je Tag), err (Tagesabweichung), bias, n } nach Volumen @param {any} G @param {string|null|undefined} act */
export function cityHits(G, act, nDays = 7) {
  const ev = G?.evals || {}, m = ['klassik', act, 'ens', 'pooledWx'].find(k => k && Object.values(ev).some(e => /** @type {any} */ (e)?.models?.[k]?.byAgsType)); if (!m) return { m: null, days: [], rows: [] };
  const days = Object.keys(ev).sort().filter(d => ev[d]?.models?.[m]?.byAgsType).slice(-nDays), A = /** @type {Map<string, number[]>} */ (new Map());
  for (const d of days) { const c = /** @type {Record<string, number[]>} */ ({}); for (const [k, [y, p]] of Object.entries(/** @type {Record<string, number[]>} */ (ev[d].models[m].byAgsType))) { const a = k.split('|')[0], s = (c[a] ||= [0, 0]); s[0] += y; s[1] += p; } for (const [a, [y, p]] of Object.entries(c)) { const s = A.get(a) || [0, 0, 0, 0]; s[0] += y; s[1] += p; s[2] += Math.abs(y - p); s[3]++; A.set(a, s); } }
  return { m, days, rows: [...A].filter(([, s]) => s[0] > 0 && s[3] >= Math.min(3, days.length)).map(([ags, s]) => ({ ags, y: s[0] / s[3], err: s[2] / s[0], bias: s[1] / s[0] - 1, n: s[3] })).sort((a, b) => b.y - a.y) };
}
export function cityHitsHtml(ctx, G, L) {
  const H = cityHits(G, L?.active); if (H.rows.length < 3) return '';
  const { esc } = ctx, sel = ctx.state?.scope, own = H.rows.find(r => r.ags === sel), rows = [...(own ? [own] : []), ...H.rows.filter(r => r !== own)], max = Math.max(...H.rows.map(r => r.err)), good = H.rows.filter(r => r.err <= 0.15).length;
  const tr = (/** @type {typeof rows[number]} */ r) => `<tr${r === own ? ' class="fv-own"' : ''}><td class="wrap"><button type="button" class="fv-lnk" data-fv-ags="${esc(r.ags)}">${esc(ctx.muniName?.(r.ags) || r.ags)}</button></td><td class="n mh">${n0(r.y)}</td><td class="n">${pc(r.err)} <span class="fv-hbar" style="width:${Math.max(2, Math.round(56 * Math.min(1, r.err / Math.max(0.3, Math.min(0.6, max)))))}px"></span></td><td>${Math.abs(r.bias) < 0.05 ? t('fv.whFits') : esc(t(r.bias > 0 ? 'fv.whHigh' : 'fv.whLow', { d: pc(Math.abs(r.bias)) }))}</td></tr>`;
  const table = (/** @type {typeof rows} */ a) => `<div class="tbl fv-tbl full" tabindex="0" role="region" aria-label="${esc(t('fv.whereTitle'))}"><table><thead><tr><th>${t('fv.whCity')}</th><th class="n mh">${t('fv.whStarts')}</th><th class="n">${t('fv.whErr')}</th><th>${t('fv.whBias')}</th></tr></thead><tbody>${a.map(tr).join('')}</tbody></table></div>`;
  return `<h3 class="rp-h3" data-i18n="fv.whereTitle" style="margin:var(--s4) 0 var(--s2);font-size:.875rem">${t('fv.whereTitle')}</h3><p class="fv-sub" style="margin-top:0">${t('fv.whLead', { good: `<b>${n0(good)}</b>`, all: n0(H.rows.length), n: H.days.length, d0: esc(dayTxt(H.days[0], DM)), d1: esc(dayTxt(H.days.at(-1), DM)), model: esc(modelName(H.m)) })}</p>${table(rows.slice(0, 12))}${rows.length > 12 ? `<details class="fv-data"><summary>${t('fv.whMore', { n: n0(rows.length - 12) })}</summary>${table(rows.slice(12))}</details>` : ''}`;
}
export const CURVE_CSS = `.fv-curve .fv-fest{fill:var(--warn);opacity:.12}.fv-curve .fv-rand{fill:var(--fg-2);opacity:.1}.fv-curve .fv-dot{fill:var(--accent);opacity:.45}.fv-curve .fv-dot.h{fill:none;stroke:var(--accent);stroke-width:1.4}
.fv-keys2 i.fv-kd{width:7px;height:7px;border:0;border-radius:50%;background:var(--accent);opacity:.55}.fv-hbar{display:inline-block;height:8px;border-radius:2px;background:var(--accent);vertical-align:middle;margin-left:4px}.fv-own td{font-weight:600}.fv-lnk{all:unset;cursor:pointer;text-decoration:underline;text-underline-offset:2px}.fv-lnk:focus-visible{outline:2px solid var(--accent);outline-offset:2px}`;
