// Mobility Pulse — Ansicht „Laden“, Teil „Tanken“ (28.12.2026): Kraftstoffpreise in Frankreich, Preisprognose für 14 Tage und die günstigsten Tankstellen um einen Ort.
// Daten: tanken/ im Branch energie-fr (scripts/energie/tanken-fr.mjs), Rechnung lib/pulse-tanken.js, Handbuch handbuch/laden.md.
import { t, dateFmt } from './i18n.js';
import { ZONE } from './pulse-zone.js';
import { FUELS, PUMP, advice } from './pulse-tanken.js';
import { loadEnergie } from './laden-data.js';
import { putAnswer } from './answer.js';
import { chartSpec, tableButton } from './charttip.js';
import { seriesColor } from './tokens.js';

const S = { fuel: 'gazole', km: 15 }, km = (a, b, c, d) => Math.hypot((a - c) * 111.2, (b - d) * 111.2 * Math.cos(a * Math.PI / 180));
const eur = (f, x) => (x == null ? '–' : `${f(x, 3)} €`), ct = (f, x) => `${x >= 0 ? '+' : '−'}${f(Math.abs(x) * 100, 1)}`;

export async function renderTanken(el, slot, ctx, G, ags, name, isNow) {
  const { esc, fmt: f } = ctx, T = await loadEnergie(ctx, 'tanken/lage.json'); if (!isNow()) return;
  if (!T) { putAnswer(slot, { id: 'laden', sentence: t('lad.tkNone'), kpis: [] }); el.innerHTML = ''; return; }
  const draw = async () => {
    const k = S.fuel, s = T.sum[k], up = T.prog[k], ad = advice(up), city = ags !== 'DE' ? G?.g?.[ags] : null;
    putAnswer(slot, { id: 'laden', sentence: t(`lad.tk_${ad}`, { fuel: `<b>${t(`lad.fu_${k}`)}</b>`, d: `<strong>${ct(f, up[6])}</strong>` }), kpis: [{ label: t('lad.tkNow'), value: eur(f, s.mittel), cmp: t('lad.tkSpan', { a: eur(f, s.p10), b: eur(f, s.p90) }) }, { label: t('lad.tk3'), value: `${ct(f, up[2])} ct`, cmp: T.treffer[k]?.[3] ? t('lad.tkErr', { e: f(T.treffer[k][3].mae * 100, 1), b: f(T.treffer[k][3].naiv * 100, 1) }) : '' }, { label: t('lad.tkOut'), value: f(s.leer), cmp: t('lad.tkOf', { n: f(T.stationen) }) }],
      how: t('lad.tkHow'), asOf: dateFmt({ dateStyle: 'short', timeStyle: 'short', timeZone: ZONE }).format(new Date(T.at)) });
    el.innerHTML = `<div class="lad-ctl"><div class="lad-tog" role="group" aria-label="${esc(t('lad.tkFuel'))}">${FUELS.filter(x => T.sum[x]).map(x => `<button type="button" data-f="${x}" aria-pressed="${x === k}">${t(`lad.fu_${x}`)}</button>`).join('')}</div></div><div class="panel" id="tk-chart"></div><div class="panel" id="tk-near"></div><p class="muted small">${t('lad.tkSrc')}</p>`;
    el.querySelectorAll('[data-f]').forEach(b => b.addEventListener('click', () => { S.fuel = b.dataset.f; draw(); }));
    chart(el.querySelector('#tk-chart'), ctx, T, k); await near(el.querySelector('#tk-near'), ctx, T, G, city, name, k, isNow);
  };
  await draw();
}
function chart(box, ctx, T, k) {
  const { esc, fmt: f } = ctx, hist = T.verlauf.p[k].slice(-45), days = T.verlauf.tage.slice(-hist.length), up = T.prog[k], last = hist.at(-1), n = hist.length + up.length, E = T.treffer[k] || {}, W = Math.max(320, Math.min(1100, Math.round((box.clientWidth || 800) - 40))), H = 220, pl = 46, pr = 10, pt = 12, pb = 26;
  // Spanne, in der 80 % der Rückblicke lagen; zwischen den geprüften Tagen geradlinig
  const at = [[0, 0], ...[1, 3, 7, 14].filter(h => E[h]).map(h => [h, E[h].p80])], err = (h) => { const j = at.findIndex(a => a[0] >= h); if (j <= 0) return at.at(-1)?.[1] || 0; const [a, b] = [at[j - 1], at[j]]; return a[1] + (b[1] - a[1]) * (h - a[0]) / (b[0] - a[0]); };
  const val = (i) => (i < hist.length ? hist[i] : last + up[i - hist.length]), band = up.map((x, i) => [last + x - err(i + 1), last + x + err(i + 1)]), lo = Math.floor(Math.min(...hist, ...band.map(b => b[0])) * 50) / 50, hi = Math.ceil(Math.max(...hist, ...band.map(b => b[1])) * 50) / 50, x = (i) => pl + i * (W - pl - pr) / (n - 1), y = (v) => pt + (H - pt - pb) * (1 - (v - lo) / (hi - lo));
  const dayOf = (i) => Date.parse(`${days.at(-1)}T12:00:00Z`) + (i - hist.length + 1) * 86400e3, dd = (i, o = { day: 'numeric', month: 'short' }) => dateFmt({ timeZone: 'UTC', ...o }).format(new Date(dayOf(i))), c = seriesColor(0), path = (a, b) => { let d = ''; for (let i = a; i <= b; i++) d += `${i === a ? 'M' : 'L'}${x(i).toFixed(1)} ${y(val(i)).toFixed(1)}`; return d; }, h0 = hist.length - 1;
  const cs = chartSpec({ n, x, top: pt, bottom: H - pb, head: (i) => dd(i, { weekday: 'short', day: 'numeric', month: 'short' }), label: t('lad.tkTitle'), colHead: t('lad.cDay'), cols: [t('lad.tkMean'), t('lad.tkRange')], cell: (i, j) => (j ? (i > h0 ? `${eur(f, band[i - h0 - 1][0])} – ${eur(f, band[i - h0 - 1][1])}` : '') : eur(f, val(i))), rows: (i) => [{ color: c, label: t(i > h0 ? 'lad.tkExp' : 'lad.tkMean'), value: eur(f, val(i)) }, ...(i > h0 ? [{ color: 'transparent', label: t('lad.tkRange'), value: `${eur(f, band[i - h0 - 1][0])} – ${eur(f, band[i - h0 - 1][1])}` }] : [])] });
  box.innerHTML = `<div class="panel-head"><div><h2 data-i18n="lad.tkTitle">${t('lad.tkTitle')}</h2><div class="sub">${t('lad.tkSub')}</div></div></div><div class="lad-chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t('lad.tkTitle'))}" ${cs.attrs}>${[lo, (lo + hi) / 2, hi].map(v => `<line class="gl" x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}"/><text x="${pl - 5}" y="${y(v) + 4}" text-anchor="end">${f(v, 2)}</text>`).join('')}
    <polygon points="${[`${x(h0).toFixed(1)},${y(last).toFixed(1)}`, ...band.map((b, i) => `${x(h0 + 1 + i).toFixed(1)},${y(b[1]).toFixed(1)}`), ...band.map((b, i) => `${x(h0 + 1 + i).toFixed(1)},${y(b[0]).toFixed(1)}`).reverse()].join(' ')}" fill="${c}" opacity=".16"/><path style="stroke:${c}" d="${path(0, h0)}"/><path style="stroke:${c};stroke-dasharray:6 4" d="${path(h0, n - 1)}"/>${[0, Math.round(h0 / 2), h0, n - 1].map(i => `<text x="${x(i).toFixed(1)}" y="${H - 7}" text-anchor="${!i ? 'start' : i === n - 1 ? 'end' : 'middle'}">${i === h0 ? t('lad.tkToday') : dd(i)}</text>`).join('')}</svg></div>${tableButton(cs.id)}<p class="muted small">${E[7] ? t('lad.tkCheck', { n: f(E[7].n), a: f(E[7].mae * 100, 1), b: f(E[7].naiv * 100, 1) }) : ''}</p>`;
}
async function near(box, ctx, T, G, city, name, k, isNow) {
  const { esc, fmt: f } = ctx, i = FUELS.indexOf(k), head = (sub) => `<div class="panel-head"><div><h2 data-i18n="lad.tkNear">${t('lad.tkNear')}</h2><div class="sub">${sub}</div></div></div>`;
  if (!city) { const D = Object.entries(T.dep).filter(([, x]) => x[k]).sort((a, b) => a[1][k] - b[1][k]), li = (a) => `<ol class="lad-list">${a.map(([d, x]) => `<li>${esc(T.namen?.[d] || d)}: <b>${eur(f, x[k])}</b></li>`).join('')}</ol>`; box.innerHTML = `${head(t('lad.tkPick'))}<div class="lad-two"><div><h3>${t('lad.tkCheap')}</h3>${li(D.slice(0, 8))}</div><div><h3>${t('lad.tkDear')}</h3>${li(D.slice(-8).reverse())}</div></div>`; return; }
  // Umkreis kann über die Grenze des Départements reichen: alle laden, deren Gemeinden im Umkreis liegen
  const deps = new Set(Object.entries(G.g).filter(([, x]) => km(city[1], city[2], x[1], x[2]) <= S.km + 5).map(([a]) => (/^97/.test(a) ? a.slice(0, 3) : a.slice(0, 2)))), files = await Promise.all([...deps].map(d => loadEnergie(ctx, `tanken/orte/${d}.json`))); if (!isNow()) return;
  const R = files.flatMap(x => x?.o || []).map(r => ({ r, d: km(city[1], city[2], r[0], r[1]), p: r[PUMP.p][i] })).filter(x => x.d <= S.km && x.p > 0).sort((a, b) => a.p - b.p || a.d - b.d);
  if (!R.length) { box.innerHTML = `${head(esc(name))}<div class="empty">${t('lad.tkNoNear', { km: S.km })}</div>`; return; }
  const save = (R.at(Math.floor(R.length / 2)).p - R[0].p) * 50;
  box.innerHTML = `${head(t('lad.tkNearSub', { name: esc(name), km: S.km, n: f(R.length) }))}${save >= 0.5 ? `<p class="lad-lead">${t('lad.tkSave', { e: `<b>${f(save, 2)} €</b>` })}</p>` : ''}<div class="tbl" tabindex="0" role="region" aria-label="${esc(t('lad.tkNear'))}"><table><thead><tr><th>${t('lad.cSite')}</th><th class="n">${t('lad.cPrice')}</th><th class="n">${t('lad.cDist')}</th><th></th></tr></thead><tbody>${R.slice(0, 15).map(x => `<tr><td class="wrap"><b>${esc(x.r[PUMP.name])}</b><br><span class="muted small">${esc(x.r[PUMP.ort])}${x.r[PUMP.auto] ? `, ${t('lad.tkAuto')}` : ''}</span></td><td class="n"><b>${eur(f, x.p)}</b></td><td class="n">${f(x.d, 1)} km</td><td><a href="https://www.google.com/maps/dir/?api=1&destination=${x.r[0]},${x.r[1]}" target="_blank" rel="noopener">${t('lad.route')}</a></td></tr>`).join('')}</tbody></table></div>`;
}
