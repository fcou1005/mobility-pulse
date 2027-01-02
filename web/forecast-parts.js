// Mobility Pulse — Prognose (Ansicht) – Zeugnis, Lernkurve, Steckbrief, Spots, Kopfleiste (aus forecast.js geschnitten; forecast.js bleibt die Fassade für alle Importe).
import * as FC from './pulse-forecast.js';
import * as CX from './pulse-context.js';
import * as SP from './pulse-spots.js';
import { isWithdrawn } from './pulse-fehlbestand.js';
import { groupPlaces, DEFAULTS as OPS } from './pulse-ops.js';
import { VEHICLE_TYPE_LABEL, familyOf } from './pulse-core.js';
import { toCsv } from './pulse-report.js';
import { homeView } from './home-view.js';
import { LAND } from './pulse-zone.js';
import { t, tMap, lang, dateFmt, numFmt, fcReason } from './i18n.js';
import { mapKeys } from './mapkeys.js';
import { fj, DEMAND_DAYS, FAM, MODEL_COLOR, MODEL_ORDER, SPOT_ROWS, TZ, accRows, allTag, blendTxt, ensTxt, dayTxt, famNow, head, loadDemand, loadFleet, loadGroups, mature, modelName, n0, n1, pc, raceOf, setFam, setLastRated, sg, sum, tile } from './forecast-data.js';
import { renderForecastView, scopeLabel, timeTxt } from './forecast-view.js';
import { HIT } from './tokens.js';
import { CURVE_CSS, cityHitsHtml, longCurve } from './forecast-curve.js';
import { chartSpec, tableButton } from './charttip.js';

// ---------- Zeugnis: wie gut ist die Prognose, besser als „wie gestern“? ----------
export const judge = (a, b) => (a == null || b == null ? null : Math.abs(a - b) <= 0.05 * b ? 'eq' : a < b ? 'better' : 'worse');
/** Drei Ebenen: gewähltes Gebiet je Stunde (Plan gegen Ist), Gruppen je Stunde und je Tag (Selbstprüfung des aktiven Modells) – jeweils gegen „wie gestern“ */
export function gradeOf(S0, sel, G, L) {
  const mean = (a) => (a.length ? sum(a) / a.length : null), rows = S0 ? accRows(S0, sel, G).filter(r => r.naive != null) : [];
  const scope = rows.length ? { a: mean(rows.map(r => r.wape)), b: mean(rows.map(r => r.naive)), n: rows.length, bias: mean(rows.map(r => r.bias)) } : null;
  const ev = G?.evals || {}, act = L?.active || 'pooled', win = L?.gates?.evalWindow ?? FC.GATES.evalWindow;
  const days = Object.keys(ev).sort().filter(d => mature(G, d)).slice(-win).filter(d => ev[d]?.models?.[act] && ev[d]?.models?.naive);
  const gm = (k) => (days.length ? { a: mean(days.map(d => ev[d].models[act][k])), b: mean(days.map(d => ev[d].models.naive[k])), n: days.length } : null);
  // ausgegebene Prognosen (Live-Abgleich, letzte 7 Tage): je Anbieter und Stunde gegen „wie gestern“ über dieselben Stunden
  const liveLv = FC.liveSummary(L?.live, { now: L?.generatedAt ? Date.parse(L.generatedAt) : null }); // eine Quelle mit dem Bericht (Audit MET-08)
  // Audit UXP-07: live, gh und gd gelten für Deutschland gesamt; bei einer Auswahl (Gemeinde, Anbieter, Art) urteilt nur deren eigene Ebene
  const local = !(sel?.ags === 'DE' || !sel?.ags) || (sel?.op && sel.op !== 'all') || (sel?.ty && sel.ty !== 'all');
  const lv = [['live', liveLv], ['scope', scope], ['gh', gm('wapeGH')], ['gd', gm('wapeGD')]].filter(([, x]) => x && x.a != null && x.b != null).map(([k, x]) => ({ k, ...x, j: judge(x.a, x.b), nat: local && k !== 'scope' }));
  const vl = local && lv.some(x => x.k === 'scope') ? lv.filter(x => x.k === 'scope') : lv, main = vl[0] || null;
  const nb = vl.filter(x => x.j === 'better').length, nw = vl.filter(x => x.j === 'worse').length;
  // Audit UXP-06: Haken nur, wenn mindestens eine Ebene besser ist und die Hauptebene unter GRADE_USABLE Abweichung liegt
  const unusable = main != null && main.a >= GRADE_USABLE;
  const lvl = !vl.length ? 'none' : nw === 0 && nb >= 1 && !unusable ? 'ok' : nb === 0 && nw > 0 ? 'bad' : 'near';
  const biasG = days.length ? mean(days.map(d => ev[d].models[act].bias).filter(x => x != null)) : null;
  return { lv, vl, main, local, natOnly: local && !lv.some(x => x.k === 'scope'), unusable, nb, nw, lvl, act, evalDays: days.length, win, bias: scope?.bias ?? biasG };
}
const GRADE_USABLE = 0.5; // Abweichung je Stunde ab 50 %: „nur als Größenordnung lesen“, kein grüner Haken
/** Hauptsatz des Urteils (S4.2: das einzige Prognose-Urteil, aus gradeOf) */
export function verdictMain(g) {
  if (!g.vl?.length) return t('fv.vNone');
  const n = g.vl.length, x = g.main;
  return g.unusable ? t('fv.vUnusable', { a: pc(x.a), b: pc(x.b) })
    : n === 1 ? t(x.j === 'better' ? 'fv.vOne' : x.j === 'worse' ? 'fv.vOneWorse' : 'fv.vOneEq', { a: pc(x.a), b: pc(x.b) })
    : g.nw === 0 ? (g.nb === n ? t('fv.vAll', { n }) : t('fv.vNoWorse', { b: g.nb, n })) : g.nb === 0 ? t('fv.vNotYet', { w: g.nw, n }) : t('fv.vMixed', { b: g.nb, w: g.nw, n });
}
/** Verzerrung, Grundlage und Geltungsbereich des Urteils */
export function verdictMore(g) {
  if (!g.vl?.length) return '';
  const nat = g.natOnly ? ` ${t('fv.vNational')}` : '';
  const basis = g.evalDays < g.win ? t('fv.vBasisEarly', { n: g.evalDays, win: g.win }) : t('fv.vBasis', { n: g.evalDays });
  const bias = g.bias == null ? '' : Math.abs(g.bias) < 0.05 ? t('fv.vBiasNone', { d: sg(g.bias, 0) }) : t(g.bias < 0 ? 'fv.vBiasLow' : 'fv.vBiasHigh', { d: pc(Math.abs(g.bias)) });
  return `${bias} ${basis}${nat}`.trim();
}
function verdictText(ctx, g) {
  if (!g.vl?.length) return t('fv.vNone');
  return `<b>${ctx.esc(verdictMain(g))}</b> ${ctx.esc(verdictMore(g))}`;
}
/** Zeugnis in einer Zeile über dem Diagramm (Audit UXP-05), Details im Panel darunter */
export function gradeLine(ctx, S0, sel, G, L) {
  const g = gradeOf(S0, sel, G, L), ico = g.lvl === 'ok' ? '✓' : g.lvl === 'near' ? '!' : g.lvl === 'bad' ? '✗' : '–';
  return `<p class="fv-verdict fv-gline ${g.lvl}"><i aria-hidden="true">${ico}</i><span>${verdictText(ctx, g)} <a href="#fv-grade">${t('fv.gDetails')}</a></span></p>`;
}
export const jChip = (j) => (j ? `<span class="fv-j ${j}">${t(j === 'better' ? 'fv.gBetter' : j === 'worse' ? 'fv.gWorse' : 'fv.gEqual')}</span>` : '–');
export function gradePanel(ctx, S0, sel, G, L) {
  const g = gradeOf(S0, sel, G, L), scopeTxt = scopeLabel(ctx, sel);
  const label = (x) => (x.k === 'live' ? [t('fv.gRowLive'), t('fv.gRowLiveSub', { n: x.n, h: n0(x.h) })] : x.k === 'scope' ? [t('fv.gRowScope', { s: scopeTxt }), t('fv.gRowScopeSub', { n: x.n })] : x.k === 'gh' ? [t('fv.gRowGH'), t('fv.gRowGroupSub', { n: x.n, model: modelName(g.act) })] : [t('fv.gRowGD'), t('fv.gRowGroupSub', { n: x.n, model: modelName(g.act) })]);
  const tbl = g.lv.length ? `<div class="tbl fv-tbl full" tabindex="0" role="region" aria-label="${ctx.esc(t('fv.gradeTitle'))}"><table><thead><tr><th>${t('fv.gLevel')}</th><th class="n">${t('fv.gModel')}</th><th class="n">${t('fv.gNaive')}</th><th class="mh">${t('fv.gVerdict')}</th></tr></thead><tbody>${g.lv.map(x => { const [l, s] = label(x); return `<tr><td class="wrap"><span class="lv">${ctx.esc(l)}</span>${x.nat ? ` <span class="fv-chip D">${t('fv.gNat')}</span>` : ''}<span class="lvs">${ctx.esc(s)}</span><span class="m-only">${jChip(x.j)}</span></td><td class="n">${pc(x.a)}</td><td class="n">${pc(x.b)}</td><td class="mh">${jChip(x.j)}</td></tr>`; }).join('')}</tbody></table></div>` : '';
  const ico = g.lvl === 'ok' ? '✓' : g.lvl === 'near' ? '!' : g.lvl === 'bad' ? '✗' : '–';
  return `<div class="panel" id="fv-grade">${head(t('fv.gradeTitle'), t('fv.gradeSub'))}<p class="fv-verdict ${g.lvl}"><i aria-hidden="true">${ico}</i><span>${verdictText(ctx, g)}</span></p>${tbl}<div class="fv-sub">${t('fv.gHow')}</div>${dlRow(true)}</div>`;
}

// ---------- Lernkurve: Wertung je Tag und Modell, Modellvergleich, was das lernende Modell gelernt hat ----------
function curveSvg(ctx, G, L, width) {
  const ev = G?.evals || {}, days = Object.keys(ev).sort().slice(-14), ms = MODEL_ORDER.filter(m => days.some(d => FC.scoreOf(ev[d]?.models?.[m]) != null));
  if (days.length < 2 || !ms.length) return '';
  const W = Math.max(320, Math.min(1100, Math.round(width))), H = 230, pl = 40, pr = 16, pt = 14, pb = 30, vals = days.flatMap(d => ms.map(m => FC.scoreOf(ev[d]?.models?.[m]))).filter(Number.isFinite);
  const top = Math.max(0.1, Math.ceil(Math.max(...vals) * 10 + 0.5) / 10), y = (v) => pt + (H - pt - pb) * (1 - v / top), x = (i) => pl + (days.length === 1 ? 0 : i * (W - pl - pr) / (days.length - 1));
  const grid = [0, 0.25, 0.5, 0.75, 1].map(f => `<line class="gl" x1="${pl}" x2="${W - pr}" y1="${y(top * f).toFixed(1)}" y2="${y(top * f).toFixed(1)}"/><text x="${pl - 5}" y="${(y(top * f) + 4).toFixed(1)}" text-anchor="end">${numFmt(0).format(top * f * 100)} %</text>`).join('');
  const every = Math.max(1, Math.ceil(days.length / (W < 520 ? 4 : 8))); // AD: ein Tick unter 56 px vor dem letzten Tag entfällt (überlagerte Daten am Handy)
  const xl = days.map((d, i) => ((i % every === 0 && (i === 0 || x(days.length - 1) - x(i) >= 56)) || i === days.length - 1 ? `<text x="${x(i).toFixed(1)}" y="${H - 10}" text-anchor="${i === 0 ? 'start' : i === days.length - 1 ? 'end' : 'middle'}">${ctx.esc(dayTxt(d, { day: 'numeric', month: 'numeric' }))}</text>` : '')).join('');
  const lines = ms.map(m => { let d = '', open = false, dots = '';
    days.forEach((day, i) => { const v = FC.scoreOf(ev[day]?.models?.[m]); if (v == null) { open = false; return; } d += `${open ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; open = true; dots += `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${m === L?.active ? 3.6 : 2.6}" fill="${MODEL_COLOR[m]}"/>`; });
    return `<path class="${m === L?.active ? 'act' : ''}${m === 'naive' || m === 'week' || m === 'mittel' ? ' nv' : m === 'klassik' ? ' kl' : ''}" style="stroke:${MODEL_COLOR[m]}" d="${d}"/>${dots}`; }).join('');
  const keys = ms.map(m => `<span><i class="${m === 'naive' || m === 'week' || m === 'mittel' ? 'nv' : m === 'klassik' ? 'kl' : ''}" style="border-color:${MODEL_COLOR[m]}"></i>${m === L?.active ? `<b>${ctx.esc(modelName(m))}</b> (${t('fv.activeTag')})` : ctx.esc(modelName(m))}</span>`).join('');
  // S4.5: Werte je Tag im gemeinsamen Hover-Layer statt <title> an 3-px-Punkten
  const cs = chartSpec({ n: days.length, x, top: pt, bottom: H - pb, head: (i) => dayTxt(days[i]), label: t('fv.curveAria'), colHead: t('ct.dayCol'), cols: ms.map(modelName),
    cell: (i, k) => { const v = FC.scoreOf(ev[days[i]]?.models?.[ms[k]]); return v == null ? '–' : pc(v, 1); },
    rows: (i) => ms.map(m => ({ m, v: FC.scoreOf(ev[days[i]]?.models?.[m]) })).filter(r => r.v != null).map(r => ({ color: MODEL_COLOR[r.m], label: modelName(r.m), value: pc(r.v, 1), sort: -r.v })) });
  return `<div class="fv-keys2">${keys}</div><div class="fv-curve"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${ctx.esc(t('fv.curveAria'))}" ${cs.attrs}>${grid}${lines}${xl}</svg></div>${tableButton(cs.id)}`;
}
function curveTrend(ctx, G, L) {
  const ev = G?.evals || {}, act = L?.active, days = Object.keys(ev).sort().slice(-14).filter(d => FC.scoreOf(ev[d]?.models?.[act]) != null);
  if (!act || !days.length) return '';
  if (days.length < 2) return t('fv.curveOne');
  const d1 = days[0], d2 = days.at(-1), a = FC.scoreOf(ev[d1].models[act]), b = FC.scoreOf(ev[d2].models[act]);
  return t('fv.curveTrend', { model: ctx.esc(modelName(act)), a: pc(a), d1: ctx.esc(dayTxt(d1)), t1: ev[d1].trainDays ?? '–', b: pc(b), d2: ctx.esc(dayTxt(d2)), t2: ev[d2].trainDays ?? '–' });
}
const groupLabel = (ctx, key) => { const [ags, op, ty] = String(key).split('|'), tl = tMap('type', VEHICLE_TYPE_LABEL); return `${ctx.muniName?.(ags) || ags}, ${op}, ${tl[ty] || ty}`; };
function learnedHtml(ctx, L) {
  const x = L?.learn, gain = pc(L?.gates?.adGain ?? FC.GATES.adGain);
  if (!x) return `<h3 class="rp-h3" style="margin:var(--s4) 0 var(--s2);font-size:.875rem">${t('fv.learnedTitle')}</h3><p class="fv-sub">${t('fv.learnedNone')}</p>`;
  const lead = t('fv.learnedLead', { days: n1(x.days), own: n0(x.leanOwn), pool: n0(x.leanPool), mixed: n0(x.mixed), judged: n0(x.judged), share: pc(x.ownShare), eo: pc(x.errOwn), ep: pc(x.errPooled) });
  const state = L.active === 'adaptive' ? t('fv.learnedActive') : t('fv.learnedCandidate', { gain });
  const rows = [...(x.own || []).filter(r => r[1] >= 0.55).map(r => ['own', ...r]), ...(x.pool || []).filter(r => r[1] <= 0.45).map(r => ['pool', ...r])];
  const tbl = rows.length ? `<div class="tbl fv-tbl full" tabindex="0" role="region" aria-label="${ctx.esc(t('fv.learnedTitle'))}"><table><thead><tr><th>${t('fv.colGroup')}</th><th>${t('fv.colLearnsFrom')}</th><th class="n">${t('fv.colOwnW')}</th><th class="n mh">${t('fv.colErrOwn')}</th><th class="n mh">${t('fv.colErrPool')}</th><th class="n mh">${t('fv.colStarts')}</th></tr></thead><tbody>${rows.map(([dir, k, w, eo, ep, y]) => `<tr><td class="wrap">${ctx.esc(groupLabel(ctx, k))}</td><td><span class="fv-chip${dir === 'own' ? ' A' : ''}">${t(dir === 'own' ? 'fv.fromOwn' : 'fv.fromAll')}</span></td><td class="n">${pc(w)}</td><td class="n mh">${pc(eo)}</td><td class="n mh">${pc(ep)}</td><td class="n mh">${n0(y)}</td></tr>`).join('')}</tbody></table></div>` : '';
  return `<h3 class="rp-h3" style="margin:var(--s4) 0 var(--s2);font-size:.875rem">${t('fv.learnedTitle')}</h3><p class="fv-sub" style="margin-top:0">${ctx.esc(lead)} ${ctx.esc(state)}</p>${tbl}<div class="fv-sub">${t('fv.learnedNote')}</div>`;
}
/** Letzter reifer Prüftag: aktives Modell gegen „wie gestern“ je Fahrzeugart und Gruppengröße (die Gesamtwertung ist nach Volumen gewichtet) */
function partsHtml(ctx, G, L) {
  const ev = G?.evals || {}, act = L?.active, d = Object.keys(ev).sort().filter(x => mature(G, x) && ev[x]?.models?.[act]?.byType && ev[x]?.models?.naive?.byType).at(-1);
  if (!d) return '';
  const A = ev[d].models[act], N = ev[d].models.naive, tl = tMap('type', VEHICLE_TYPE_LABEL);
  const rows = [...Object.keys(A.byType).filter(k => A.byType[k][2] > 0).sort((a, b) => A.byType[b][2] - A.byType[a][2]).map(k => [tl[k] || k, A.byType[k], N.byType[k]]),
    ...['L', 'M', 'S'].filter(k => A.bySize?.[k]?.[2] > 0).map(k => [t(`fv.size${k}`), A.bySize[k], N.bySize?.[k]])];
  const sc = (x) => (x ? (x[0] + x[1]) / 2 : null);
  return `<h3 class="rp-h3" style="margin:var(--s4) 0 var(--s2);font-size:.875rem">${t('fv.partsTitle')}</h3><div class="tbl fv-tbl full" tabindex="0" role="region" aria-label="${ctx.esc(t('fv.partsTitle'))}"><table><thead><tr><th>${t('fv.colPart')}</th><th class="n mh">${t('fv.colStarts')}</th><th class="n">${t('fv.gModel')}</th><th class="n">${t('fv.gNaive')}</th><th class="mh">${t('fv.gVerdict')}</th></tr></thead><tbody>${rows.map(([l, a, n]) => `<tr><td class="wrap"><span class="lv">${ctx.esc(l)}</span><span class="m-only">${jChip(judge(sc(a), sc(n)))}</span></td><td class="n mh">${n0(a[2])}</td><td class="n"><span class="v2">${pc(a[0])}</span><span class="v2">${pc(a[1])}</span></td><td class="n">${n ? `<span class="v2">${pc(n[0])}</span><span class="v2">${pc(n[1])}</span>` : '–'}</td><td class="mh">${jChip(judge(sc(a), sc(n)))}</td></tr>`).join('')}</tbody></table></div><div class="fv-sub">${t('fv.partsNote', { d: ctx.esc(dayTxt(d)), model: ctx.esc(modelName(act)) })}</div>`;
}
/** Umgebung und Langzeitgedächtnis: was gelernt ist (Faktor mit 90-%-Bereich), wie viel Erfahrung dahintersteht, ob es im Modell ist */
const fx = (x) => (x == null || !Number.isFinite(x) ? '–' : `×${numFmt(2).format(x)}`);
// Einflüsse nach Art gruppiert (24.11.2026); was hier fehlt, landet unter „Sonstiges“
const ENV_GROUPS = /** @type {[string, string[]][]} */ ([['temp', ['frost', 'cold', 'warm', 'warm20', 'heat']], ['wet', ['rain', 'rain1', 'rain4', 'rainPrev', 'snow', 'wind']], ['light', ['dark']],
  ['warnings', ['warn']], ['traffic', ['roadC', 'roadJ', 'works']], ['strike', ['strike', 'rail']], ['disrupt', ['ptOut', 'ptRisk']], ['events', ['event', 'fest', 'sport']], ['calendar', ['semfrei', 'bruecke']]]);
// road = Autobahn-Sperrung oder -Stau zusammen (bis 26.11.2026 nur so erfasst): ersetzt durch roadC und roadJ, nicht mehr angezeigt
// Kurzname eines Einflusses für Fließtext (alle Wettermerkmale zusammen „Wetter“)
const shortName = (/** @type {string} */ k) => t(`fv.envShort.${(FC.WX_NAMES || []).includes(k) ? 'weather' : k}`);
const ENV_HIDE = ['road'], ENV_NEW = { roadC: '26.11.', roadJ: '26.11.' };
const envGroups = (/** @type {string[]} */ keys) => { const seen = new Set([...ENV_GROUPS.flatMap(([, ks]) => ks), ...ENV_HIDE]), out = /** @type {[string, string[]][]} */ (ENV_GROUPS.map(([g, ks]) => [g, ks.filter(k => keys.includes(k))])); out.push(['other', keys.filter(k => !seen.has(k))]); return out.filter(([, ks]) => ks.length); };
export const TEMP_POINTS = [-10, -5, 0, 5, 15, 20, 25, 30, 35];
/** [[°C, Faktor gegenüber 10 °C]] aus den gelernten Wirkungen (memory.effects) oder null */
export function tempCurve(/** @type {Record<string, { b?: number|null }>|undefined} */ eff) {
  const names = FC.WX_NAMES || [], idx = ['cold', 'warm', 'frost', 'warm20', 'heat'].map(n => names.indexOf(n)); if (!eff || idx.some(i => i < 0) || eff.cold?.b == null) return null;
  return TEMP_POINTS.map(tc => { const f = FC.wxFeatures(tc, 0) || []; let s = 0; for (const i of idx) s += (eff[names[i]]?.b ?? 0) * (f[i] || 0); return [tc, Math.exp(s)]; });
}
/** Angekündigt: nach Gebiet gefiltert, je Tag gruppiert („Mi., 2. Dez.: A, B“ statt 2026-12-02T19:00), höchstens 6 und „+ n weitere“ */
export function upcomingTxt(/** @type {(s: string) => string} */ esc, /** @type {any[]|undefined} */ list, /** @type {string|undefined} */ sc) {
  const all = (list || []).filter(e => CX.upcomingInScope(e, sc)), hm = (/** @type {string} */ v) => (v.length > 10 ? v.slice(11, 16) : '');
  const byDay = /** @type {Map<string, string[]>} */ (new Map());
  for (const e of all.slice(0, 6)) {
    const v = String(e.von || ''), b = String(e.bis || v), name = esc(e.titel || t(`fv.envArt.${e.art}`));
    const multi = b.slice(0, 10) > v.slice(0, 10), day = dayTxt(v.slice(0, 10), { weekday: 'short', day: 'numeric', month: 'short' }) + (multi ? ` – ${dayTxt(b.slice(0, 10), /** @type {any} */ ({ day: 'numeric', month: 'short' }))}` : '');
    const time = !multi && hm(v) && !/\d{1,2}:\d{2}/.test(String(e.titel || '')) ? ` (${hm(v)}${hm(b) && hm(b) !== hm(v) ? `–${hm(b)}` : ''})` : ''; // Uhrzeit nur, wenn der Titel keine nennt (Fußball: „Anstoß 20:00“)
    (byDay.get(day) || byDay.set(day, []).get(day) || []).push(name + time);
  }
  return [...byDay].map(([d, xs]) => `${esc(d)}: ${xs.join(', ')}`).join(' · ') + (all.length > 6 ? ` ${t('fv.envMore', { n: n0(all.length - 6) })}` : '');
}
/** Fahrt-Spitzen (latest.spikes, Format 1.16): Zahl und jüngstes Beispiel mit Ort, Anbieter, Stunde */
function spikeTxt(/** @type {any} */ ctx, /** @type {any} */ L) {
  const S = L?.spikes; if (!S?.groupHours) return '';
  const x = S.list?.at(-1), [ags, op] = String(x?.[2] || '').split('|');
  const ex = x ? t('fv.envSpikeEx', { place: ctx.esc(ctx.muniName?.(ags) || ags), op: ctx.esc(op || ''), day: ctx.esc(dayTxt(String(x[0]), /** @type {any} */ ({ day: 'numeric', month: 'numeric' }))), h: x[1], n: n0(x[3]), b: n0(x[4]) }) : '';
  return ` ${t('fv.envSpike', { n: n0(S.groupHours), s: n0(S.starts), ex })}`;
}
export function envHtml(ctx, L, { title = true } = {}) {
  const M = L?.memory, E = L?.env, esc = ctx.esc;
  if (!M && !E) return '';
  const wxUsed = !!L?.weather?.used, act = new Set(E?.active || []), ready = new Set(E?.ready || []), na = new Set(E?.na || []); // na: Länder, Quelle nur in Deutschland
  const rows = (FC.EFFECTS || []).map(k => {
    const e = M?.effects?.[k] || {}, isWx = (FC.WX_NAMES || ['cold', 'warm', 'rain']).includes(k), inv = k === 'cold' || k === 'frost'; // kalt/Frost: Merkmal ≤ 0, „10 K kälter“ = exp(−b)
    const f = e.b == null ? null : Math.exp(inv ? -e.b : e.b), lo = e.b == null ? null : inv ? 1 / e.hi : e.lo, hi = e.b == null ? null : inv ? 1 / e.lo : e.hi;
    const sup = E?.support?.[k], n = isWx ? e.n : (sup ? sup.rows + sup.memRows : e.n), days = isWx ? e.days : (sup ? sup.days + sup.memDays : e.days);
    let st = isWx ? (wxUsed ? (e.fixed ? 'fixed' : 'on') : e.b == null ? 'none' : 'wait') : act.has(k) ? 'on' : ready.has(k) ? 'ready' : (FC.CTX_OFF || []).includes(k) ? (ENV_NEW[k] && !(n >= FC.GATES.ctxMinRows) ? 'newOff' : 'off') : n > 0 ? 'wait' : 'none';
    // Lernphase: erfasst, aber noch zurückgehalten (Sport, Veranstaltungen, Volksfeste ab E.pendingFrom) – Erfahrung = was sie kennzeichnen würden
    if (!isWx && st === 'none' && sup?.pending?.rows) return { k, f, lo, hi, n: sup.pending.rows, days: sup.pending.days, st: 'held' };
    if (na.has(k)) return { k, f: null, lo: null, hi: null, n: 0, days: 0, st: 'na' };
    // Länder: Wetter mit Vorwissen aus Deutschland (memory.seed) – das Tor ist offen, es greift mit dem ersten Plan
    if (isWx && st === 'wait' && L?.weather?.gate?.ok) st = 'ready';
    return { k, f, lo, hi, n, days, st, prior: !!e.prior, seedN: e.seedN || 0, seedDays: e.seedDays || 0 };
  });
  const heldFrom = E?.pendingFrom && Number.isFinite(Date.parse(E.pendingFrom)) ? dateFmt({ day: 'numeric', month: 'numeric', timeZone: TZ }).format(new Date(E.pendingFrom)) : '–';
  // gelernt, aber nicht im Betrieb: pausiert (Chronos-Schatten mehr als tol schlechter) oder aktives Modell ohne Einflüsse (30.11.2026)
  const C0 = L?.active === 'profile' ? E?.profile : E?.chronos, tolTxt = `${n0(Math.round((C0?.tol ?? FC.CHRONOS_ENV?.tol ?? 0.02) * 100))} %`, paused = !!(C0?.decided && !C0.on);
  const chip = (st, k = '') => { const s2 = st === 'ready' && paused ? 'paused' : st; return `<span class="fv-chip${st === 'on' || st === 'fixed' ? ' A' : st === 'ready' || st === 'held' ? ' B' : ''}">${t(`fv.envSt.${s2}`, { d: st === 'newOff' ? ENV_NEW[k] : heldFrom, tol: tolTxt })}</span>`; };
  // Greift es im Algorithmus? Wenn ja seit wann, sonst Fortschritt bis zur Schwelle und voraussichtliches Datum (27.11.2026, lib/pulse-forecast-progress.js)
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ }).format(L?.generatedAt ? new Date(L.generatedAt) : new Date()), tmrw = new Date(Date.parse(`${today}T12:00:00Z`) + 864e5).toISOString().slice(0, 10);
  const when = (/** @type {string} */ d) => (d <= today ? t('fv.envToday') : d === tmrw ? t('fv.envTomorrow') : esc(dayTxt(d, /** @type {any} */ ({ weekday: 'short', day: 'numeric', month: 'numeric' }))));
  const wxP = FC.wxProgress(L?.weather?.gate), isWxK = (/** @type {string} */ k) => (FC.WX_NAMES || []).includes(k);
  const progOf = (/** @type {any} */ r) => /** @type {any} */ (isWxK(r.k) ? wxP : FC.ctxProgress(E?.support?.[r.k], r.k, today, { windowDays: M?.windowDays || 21 }));
  const bar = (/** @type {number} */ share, /** @type {string} */ what) => { const p = Math.round(share * 100); return `<span class="fv-prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}" aria-label="${esc(t('fv.envProgAria', { what }))}"><i style="width:${p}%"></i></span><b>${p} %</b>`; };
  const ctxDetail = (/** @type {any} */ P) => t('fv.envProgCtx', { n: n0(Math.min(P.rows, P.needRows)), need: n0(P.needRows), d: Number.isInteger(P.days) ? n0(Math.min(P.days, P.needDays)) : n1(Math.min(P.days, P.needDays)), nd: P.needDays });
  const stateCell = (/** @type {any} */ r) => {
    if (r.st === 'on' || r.st === 'fixed') { const since = E?.since?.[isWxK(r.k) ? 'weather' : r.k]; return `${chip(r.st, r.k)}${since ? `<div class="fv-sub" style="margin:2px 0 0">${t('fv.envSinceT', { d: esc(dateFmt({ day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(new Date(since))) })}</div>` : ''}`; }
    // zurückgehalten (Lernphase bis pendingFrom): Fortschritt aus dem Vorgemerkten; greift frühestens mit dem Ende der Lernphase
    if (r.st === 'held') { const pf = String(E?.pendingFrom || '').slice(0, 10), P = FC.ctxProgress(E?.support?.[r.k]?.pending, r.k, today, { windowDays: M?.windowDays || 21 }), d = P.eta && P.eta > pf ? P.eta : pf;
      return `<span class="fv-chip">${t('fv.envSt.wait')}</span><div class="fv-progrow">${bar(P.share, shortName(r.k))}</div><div class="fv-sub" style="margin:2px 0 0">${ctxDetail(P)}. ${t(P.share >= 1 ? 'fv.envEtaHeld' : 'fv.envEta', { d: when(d) })}</div>`; }
    if (r.st === 'ready' || r.st === 'na') return chip(r.st, r.k);
    const P = progOf(r); if (!P) return chip(r.st, r.k);
    const what = shortName(r.k), detail = isWxK(r.k) ? t('fv.envProgWx', { t: n1((L?.weather?.gate?.tempRangeK) || 0), tn: FC.GATES.wxTempRangeK, r: n0(L?.weather?.gate?.rainDays || 0), d: n0(L?.weather?.gate?.dryDays || 0), rn: FC.GATES.wxRainDays })
      : ctxDetail(P);
    const eta = isWxK(r.k) ? t('fv.envEtaWx') : P.from ? t('fv.envEtaFrom', { from: when(P.from), d: when(P.eta) }) : P.share >= 1 ? t('fv.envEtaNext') : P.eta ? t('fv.envEta', { d: when(P.eta) }) : t(P.rows > 0 ? 'fv.envEtaSlow' : 'fv.envEtaNone');
    return `<span class="fv-chip">${t('fv.envSt.wait')}</span><div class="fv-progrow">${bar(P.share, what)}</div><div class="fv-sub" style="margin:2px 0 0">${P.from ? '' : `${detail}. `}${eta}</div>`;
  };
  // Vorwissen (WX_PRIOR): ohne eigene Fälle „nur Vorwissen“, sonst eigene Erfahrung + Vorwissen
  // Länder: übernommene Erfahrung der deutschen Prognose (seedN, seedDays) getrennt von der eigenen
  const exp = (r) => (r.st === 'na' ? '–' : r.seedN > 0 ? (r.n > 0 ? `${t('fv.envExp', { n: n0(r.n), d: n1(r.days) })}${t('fv.envExpSeed', { n: n0(r.seedN) })}` : t('fv.envExpSeed0', { n: n0(r.seedN), d: n1(r.seedDays) }))
    : r.prior && !(r.n > 0) ? t('fv.envExpPrior0') : `${t('fv.envExp', { n: n0(r.n), d: n1(r.days) })}${r.prior ? t('fv.envExpPrior') : ''}`);
  const byK = new Map(rows.map(r => [r.k, r])), row = (r) => `<tr><td class="wrap">${t(LAND !== 'DE' && r.k === 'warn' ? 'fv.env.warnLand' : `fv.env.${r.k}`)}</td><td class="n">${fx(r.f)}</td><td class="n mh">${r.lo == null ? '–' : `${fx(r.lo)} – ${fx(r.hi)}`}</td><td class="n mh">${exp(r)}</td><td>${stateCell(r)}</td></tr>`;
  // Temperatur zusammen: Faktor gegenüber 10 °C bei konkreten Temperaturen (Merkmale wie im Modell, FC.wxFeatures; ohne Regen, Wind, Dunkelheit)
  const curve = tempCurve(M?.effects), curveRow = curve ? `<tr><td colspan="5" class="wrap fv-sub" style="margin:0">${t('fv.envTempCurve', { list: curve.map(([tc, f]) => `${String(tc).replace('-', '−')} °C ${fx(f)}`).join(', ') })}</td></tr>` : '';
  const body = envGroups(rows.map(r => r.k)).map(([g, ks]) => `<tbody><tr><th colspan="5" scope="rowgroup" class="fv-grp">${t(`fv.envGrp.${g}`)}</th></tr>${ks.map(k => row(byK.get(k))).join('')}${g === 'temp' ? curveRow : ''}</tbody>`).join('');
  const tbl = `<div class="tbl fv-tbl full" tabindex="0" role="region" aria-label="${esc(t('fv.envTitle'))}"><table><thead><tr><th>${t('fv.envColWhat')}</th><th class="n">${t('fv.envColEffect')}</th><th class="n mh">${t('fv.envColRange')}</th><th class="n mh">${t('fv.envColExp')}</th><th>${t('fv.envColState')}</th></tr></thead>${body}</table></div>`;
  // Kurzfassung: wie viele greifen, was ist neu, was kommt als Nächstes (mit Datum)
  const vis = rows.filter(r => !ENV_HIDE.includes(r.k) && r.st !== 'na'), onR = vis.filter(r => r.st === 'on' || r.st === 'fixed'), dayAgo = Date.parse(L?.generatedAt || '') - 864e5;
  const fresh = onR.filter(r => { const x = Date.parse(E?.since?.[isWxK(r.k) ? 'weather' : r.k] || ''); return Number.isFinite(x) && x > dayAgo; });
  const nextR = vis.filter(r => !['on', 'fixed', 'ready'].includes(r.st)).map(r => ({ r, d: r.st === 'held' ? today < String(E?.pendingFrom || '').slice(0, 10) ? String(E.pendingFrom).slice(0, 10) : today : isWxK(r.k) ? null : progOf(r)?.eta })).filter(x => x.d).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0)).slice(0, 4);
  const nowLine = `<p class="fv-lead" style="margin:var(--s2) 0">${t('fv.envNow', { on: n0(onR.length), all: n0(vis.length) })}${fresh.length ? ` ${t('fv.envNew', { list: [...new Set(fresh.map(r => esc(shortName(r.k))))].join(', ') })}` : ''}${nextR.length ? ` ${t('fv.envNext', { list: nextR.map(x => `${esc(shortName(x.r.k))} (${when(String(x.d))})`).join(', ') })}` : ''}</p>`;
  // Schatten chronosEnv (27.11.2026): hilft das Einrechnen der Einflüsse Chronos? Gleiche Tage der Selbstprüfung, Abweichung kleiner ist besser
  const C = E?.chronos, chronosLine = C?.days ? `<p class="fv-sub" style="margin:0 0 var(--s2)">${t('fv.envChronosCmp', { w: `${n1(C.with * 100)} %`, wo: `${n1(C.without * 100)} %`, d: n0(C.days) })} ${t(!C.decided ? 'fv.envChronosWait' : C.on ? 'fv.envChronosOn' : 'fv.envChronosOff', { n: n0(FC.CHRONOS_ENV?.minDays ?? 7), tol: tolTxt })}</p>` : '';
  // Schatten profileEnv (2.12.2026): dasselbe für das Profil – nur, wenn das Profil das aktive Modell ist
  const Pe = L?.active === 'profile' ? E?.profile : null, profileLine = Pe?.days ? `<p class="fv-sub" style="margin:0 0 var(--s2)">${t('fv.envProfileCmp', { w: `${n1(Pe.with * 100)} %`, wo: `${n1(Pe.without * 100)} %`, d: n0(Pe.days) })} ${t(!Pe.decided ? 'fv.envProfileWait' : Pe.on ? 'fv.envChronosOn' : 'fv.envProfileOff', { n: n0(FC.CHRONOS_ENV?.minDays ?? 7), tol: tolTxt })}</p>` : '';
  const S = E?.sources || {}, up = upcomingTxt(esc, S.upcoming, ctx.state?.scope);
  const lead = M ? t('fv.envLead', { since: M.since ? esc(dayTxt(M.since, { day: 'numeric', month: 'short', year: 'numeric' })) : '–', days: n1(M.days), old: n1(M.oldDays), hl: M.halfLifeDays })
    + (M.seed ? ` ${t('fv.envSeed', { d: n1(M.seed.days), de: n1(M.seed.deDays), at: esc(dayTxt(M.seed.at, /** @type {any} */ ({ day: 'numeric', month: 'short' }))) })}` : '') + (na.size ? ` ${t('fv.envNa', { n: n0(na.size) })}` : '') : '';
  const src = (na.size ? '' : t('fv.envSources', { warn: S.warnAt ? timeTxt(S.warnAt) : t('fv.envNever'), road: S.roadAt ? timeTxt(S.roadAt) : t('fv.envNever'), n: n0(S.curated || 0) })) + (up ? ` ${t('fv.envUpcoming')} ${up}` : ''); // Länder: Angekündigtes (Heimspiele) trotzdem zeigen (30.11.2026)
  return `${title ? `<h3 class="rp-h3" style="margin:var(--s4) 0 var(--s2);font-size:.875rem">${t('fv.envTitle')}</h3>` : ''}<p class="fv-sub" style="margin-top:0">${lead}</p>${nowLine}${chronosLine}${profileLine}${tbl}<div class="fv-sub">${src}</div><div class="fv-sub">${t('fv.envPrior')} ${t('fv.envDays')} ${t('fv.envTested', { rows: n0(FC.GATES.ctxMinRows), days: FC.GATES.ctxMinDays })}${L?.outages?.groupHours ? ` ${t('fv.envOutage', { n: n0(L.outages.groupHours), d: n0(L.outages.days) })}` : '' + spikeTxt(ctx, L)}</div><div class="fv-sub">${t('fv.envNote', { rows: FC.GATES.ctxMinRows, days: FC.GATES.ctxMinDays })}</div>`;
}
export function curvePanel(ctx, G, L, width) {
  const race = raceOf(G, L), cand = race.filter(r => r.m !== 'naive'), best = cand.length ? Math.min(...cand.map(r => r.sc.v)) : null, maxS = Math.max(0.01, ...race.map(r => r.sc.v));
  const raceHtml = race.length ? `<h3 class="rp-h3" style="margin:var(--s4) 0 var(--s2);font-size:.875rem">${t('fv.raceTitle')}</h3><div class="tbl fv-tbl" tabindex="0" role="region" aria-label="${ctx.esc(t('fv.raceTitle'))}"><table><thead><tr><th>${t('fv.colModel')}</th><th class="n">${t('fv.colScore')}</th><th class="n mh">${t('fv.colGD')}</th><th class="n mh">${t('fv.colGH')}</th><th class="n mh">${t('fv.colBias')}</th><th class="n mh">${t('fv.colCover')}</th><th class="n mh">${t('fv.colDays')}</th></tr></thead><tbody>${race.map(r => `<tr><td>${ctx.esc(modelName(r.m))}${r.m === L?.active ? ` <span class="fv-chip B">${t('fv.activeTag')}</span>` : ''}${r.m !== 'naive' && r.sc.v === best ? ` <span class="fv-chip A">${t('fv.bestTag')}</span>` : ''}</td><td class="n bars"><span class="t">${pc(r.sc.v)}</span><span class="fv-bar${r.m === 'naive' ? ' n' : ''}" style="width:${Math.round(r.sc.v / maxS * 110)}px"></span></td><td class="n mh">${pc(r.gd?.v)}</td><td class="n mh">${pc(r.gh?.v)}</td><td class="n mh">${sg(r.bias?.v, 1)}</td><td class="n mh">${pc(r.cov?.v)}</td><td class="n mh">${r.sc.n}</td></tr>`).join('')}</tbody></table></div><div class="fv-sub">${t('fv.raceNote')}</div>` : '';
  const long = longCurve(ctx, G, width), svg = curveSvg(ctx, G, L, width), trend = curveTrend(ctx, G, L), old = `${trend ? `<p class="fv-lead" style="margin-top:var(--s2)">${trend}</p>` : ''}${svg}`;
  return `<div class="panel" id="fv-curve">${head(t('fv.curveTitle'), t('fv.curveSub'), allTag(ctx))}<style>${CURVE_CSS}</style>${long ? `${long}${cityHitsHtml(ctx, G, L)}<details class="fv-data fv-tech"><summary>${t('fv.lcModels')}</summary>${old}</details>` : `${old}${cityHitsHtml(ctx, G, L)}`}${raceHtml ? `<details class="fv-data fv-tech"><summary>${t('fv.raceToggle')}</summary>${raceHtml}</details>` : ''}${partsHtml(ctx, G, L)}${learnedHtml(ctx, L)}${envHtml(ctx, L)}</div>`;
}

// ---------- Algorithmus herunterladen: Steckbrief (Markdown, aus den aktuellen Daten) und Quellcode der Engine ----------
const ENGINE_FILES = ['pulse-forecast.js', 'pulse-context.js', 'pulse-econ.js', 'pulse-track.js', 'pulse-core.js'];
export function dlRow(short = false) {
  const files = short ? ENGINE_FILES.slice(0, 1) : ENGINE_FILES;
  return `<div class="fv-dl"><span>${t('fv.dlLead')}</span><button type="button" class="chip" data-fv-dl="md">${t('fv.dlMd')}</button>${files.map(f => `<button type="button" class="chip" data-fv-dl="code" data-f="${f}">${f === 'pulse-forecast.js' ? t('fv.dlEngine') : f}</button>`).join('')}${short ? `<span>${t('fv.dlMore')} <a href="#prognose-basis">${t('fv.segBasis')}</a></span>` : ''}</div>`;
}
function saveText(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.style.display = 'none';
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
const mdEsc = (v) => String(v ?? '–').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const mdTable = (head, rows) => `| ${head.map(mdEsc).join(' | ')} |\n|${head.map(() => ' --- ').join('|')}|\n${rows.map(r => `| ${r.map(mdEsc).join(' | ')} |`).join('\n')}\n`;
/** Parameter der Prognose (aus dem Code) – Grundlagen-Tabelle und Steckbrief */
export function paramRows(L) {
  const gates = { ...FC.GATES, ...(L?.gates || {}) };
  return [
    ['minTrainDays', gates.minTrainDays, t('fv.pMinTrain')], ['minEvalDays', gates.minEvalDays, t('fv.pMinEval')], ['hourMinObserved', gates.hourMinObserved, t('fv.pHourMin')],
    ['wxTempRangeK', gates.wxTempRangeK, t('fv.pWxRange')], ['wxRainDays', gates.wxRainDays, t('fv.pWxRain')], ['wxMissingMax', gates.wxMissingMax, t('fv.pWxMiss')], ['wxTol', gates.wxTol ?? FC.GATES.wxTol, t('fv.pWxGain')],
    ['adGain', gates.adGain ?? FC.GATES.adGain, t('fv.pAdGain')], ['evalWindow', gates.evalWindow, t('fv.pWindow')], ['minEvalTrainDays', gates.minEvalTrainDays ?? FC.GATES.minEvalTrainDays, t('fv.pMinEvalTrain')],
    ['liveMinHours', gates.liveMinHours ?? FC.GATES.liveMinHours, t('fv.pLiveMin')], ['wxShareDay', gates.wxShareDay ?? FC.GATES.wxShareDay, t('fv.pWxShare')],
    ['HYBRID.k', FC.HYBRID.k, t('fv.pHybK')], ['HYBRID.maxBack', FC.HYBRID.maxBack, t('fv.pHybBack')],
    ['ctxMinRows', gates.ctxMinRows ?? FC.GATES.ctxMinRows, t('fv.pCtxRows')], ['ctxMinDays', gates.ctxMinDays ?? FC.GATES.ctxMinDays, t('fv.pCtxDays')], ['MEMORY.halfLifeDays', FC.MEMORY.halfLifeDays, t('fv.pMemHl')], ['POOLED.typeHour', String(FC.POOLED.typeHour), t('fv.pTypeHour')], ['POOLED.hier', String(FC.POOLED.hier), t('fv.pHier')], ['POOLED.halfLife', FC.POOLED.halfLife, t('fv.pHalfLife7')],
    ['FEEDBACK.halfLifeDays', FC.FEEDBACK.halfLifeDays, t('fv.pHalfLife')], ['FEEDBACK.kBlend', FC.FEEDBACK.kBlend, t('fv.pKBlend')], ['FEEDBACK.sharp', FC.FEEDBACK.sharp, t('fv.pSharp')],
    ['SERIES_KEEP_DAYS', FC.SERIES_KEEP_DAYS, t('fv.pKeep')], ['SERIES_MIN.ags', FC.SERIES_MIN.ags, t('fv.pSerAgs')], ['SERIES_MIN.group', FC.SERIES_MIN.group, t('fv.pSerGroup')], ['SERIES_MIN.groupMax', FC.SERIES_MIN.groupMax, t('fv.pSerMax')],
    ['baseH', OPS.baseH, t('fv.pBase')], ['minPerSpot', OPS.minPerSpot, t('fv.pMinSpot')], ['maxPerSpot', OPS.maxPerSpot, t('fv.pMaxSpot')], ['spotRadiusM', OPS.spotRadiusM, t('fv.pRadius')], ['horizonH', OPS.horizonH, t('fv.pHorizon')], ['prelimH', OPS.prelimH, t('fv.pPrelim')],
    ['RATE.classA', SP.RATE.classA, t('fv.pClassA')], ['RATE.classB', SP.RATE.classB, t('fv.pClassB')], ['RATE.linkM', SP.RATE.linkM, t('fv.pLink')], ['DEMAND_DAYS', DEMAND_DAYS, t('fv.pDemandDays')],
  ];
}
export const NOT_KEYS = ['nTrain', 'nStrike', 'nEvents', 'nRoad', 'nOp', 'nZones'];
// Stand je Einfluss (11.11.2026): erfasst = wird je Tag gesammelt (eingriffe.json, train/), wirkt aber noch nicht; teilweise = nur ein Teil abgedeckt; fehlt = keine offene Quelle
export const NOT_STATE = { nTrain: 'part', nStrike: 'part', nEvents: 'part', nRoad: 'part', nOp: 'done', nZones: 'done' };
export function steckbrief(ctx, S0, L, G, sel) {
  const g = gradeOf(S0, sel, G, L), scopeTxt = scopeLabel(ctx, sel), gates = { ...FC.GATES, ...(L?.gates || {}) }, now = dateFmt({ dateStyle: 'medium', timeStyle: 'short', timeZone: TZ }).format(new Date());
  const strip = (h) => String(h).replace(/<[^>]+>/g, '');
  const levelName = (x) => (x.k === 'live' ? t('fv.gRowLive') : x.k === 'scope' ? t('fv.gRowScope', { s: scopeTxt }) : x.k === 'gh' ? t('fv.gRowGH') : t('fv.gRowGD'));
  const jTxt = (j) => (j ? t(j === 'better' ? 'fv.gBetter' : j === 'worse' ? 'fv.gWorse' : 'fv.gEqual') : '–');
  const out = [];
  out.push(`# ${t('fv.mdTitle')}\n`, `${t('fv.mdStand', { time: now, data: timeTxt(L?.generatedAt), url: location.href.split('#')[0] })}\n`);
  out.push(`## ${t('fv.mdVerdict')}\n`, `${strip(verdictText({ esc: (x) => x }, g))}\n`);
  if (g.lv.length) out.push(mdTable([t('fv.gLevel'), t('fv.gModel'), t('fv.gNaive'), t('fv.gVerdict')], g.lv.map(x => [levelName(x), pc(x.a), pc(x.b), jTxt(x.j)])), `\n${strip(t('fv.gHow'))}\n`);
  out.push(`## ${t('fv.mdWhat')}\n`, `${t('fv.mdWhatTxt', { g: n0(L?.learn?.groups ?? Object.keys(L?.groups || {}).length), m: n0(Object.keys(L?.municipalities || {}).length) })}\n`);
  out.push(`## ${t('fv.mdModels')}\n`, '```\n' + `${t('fv.formula')}\n` + '```\n');
  for (const [m, k] of [['profile', 'fv.mProfile'], ['pooled', 'fv.mPooled'], ['pooledWx', 'fv.mPooledWx'], ['adaptive', 'fv.mAdaptive'], ['hybrid', 'fv.mHybrid'], ['ens', 'fv.mEns'], ['klassik', 'fv.mKlassik'], ['blend', 'fv.mBlend'], ['chronos', 'fv.mChronos'], ['mittel', 'fv.mMittel'], ['naive', 'fv.mNaive']]) out.push(`- **${modelName(m)}**${m === L?.active ? ` (${t('fv.activeTag')})` : ''}: ${m === 'blend' ? blendTxt(L) : m === 'ens' ? ensTxt(L) : t(k, { hl: FC.FEEDBACK.halfLifeDays, k: FC.HYBRID.k, back: FC.HYBRID.maxBack, min: L?.external?.chronos?.minStarts ?? 20 })}`);
  out.push('', `${t('fv.chooseRule', { min: gates.minEvalDays, win: gates.evalWindow, gain: pc(gates.wxTol ?? FC.GATES.wxTol), again: pc(gates.adGain ?? FC.GATES.adGain), mt: gates.minEvalTrainDays ?? FC.GATES.minEvalTrainDays })}\n`, `${t('fv.mdActive', { model: L?.active ? modelName(L.active) : '–', reason: (L?.reason || L?.decision?.why) ? fcReason(L) : '–' })}\n`);
  const x = L?.learn;
  out.push(`## ${t('fv.mdLearn')}\n`, `${t('fv.mAdaptive', { hl: FC.FEEDBACK.halfLifeDays })}\n`);
  if (x) { out.push(`${t('fv.learnedLead', { days: n1(x.days), own: n0(x.leanOwn), pool: n0(x.leanPool), mixed: n0(x.mixed), judged: n0(x.judged), share: pc(x.ownShare), eo: pc(x.errOwn), ep: pc(x.errPooled) })}\n`);
    const rows = [...(x.own || []).map(r => [t('fv.fromOwn'), ...r]), ...(x.pool || []).map(r => [t('fv.fromAll'), ...r])];
    if (rows.length) out.push(mdTable([t('fv.colGroup'), t('fv.colLearnsFrom'), t('fv.colOwnW'), t('fv.colErrOwn'), t('fv.colErrPool'), t('fv.colStarts')], rows.map(([dir, k, w, eo, ep, y]) => [groupLabel(ctx, k), dir, pc(w), pc(eo), pc(ep), n0(y)])));
  } else out.push(`${t('fv.learnedNone')}\n`);
  if (L?.memory) { out.push(`\n## ${t('fv.envTitle')}\n`, `${strip(envHtml({ esc: (x) => x }, L, { title: false }).replace(/<table>[\s\S]*<\/table>/, '').replace(/<\/(p|div)>/g, '\n'))}\n`);
    for (const [g, ks] of envGroups(FC.EFFECTS || [])) out.push(`\n**${t(`fv.envGrp.${g}`)}**\n\n`, mdTable([t('fv.envColWhat'), t('fv.envColEffect'), t('fv.envColRange'), t('fv.envColExp')], ks.map(k => { const e = L.memory.effects?.[k] || {}, inv = k === 'cold' || k === 'frost'; return [t(`fv.env.${k}`), e.b == null ? '–' : fx(Math.exp(inv ? -e.b : e.b)), e.b == null ? '–' : `${fx(inv ? 1 / e.hi : e.lo)} – ${fx(inv ? 1 / e.lo : e.hi)}`, e.prior && !(e.n > 0) ? t('fv.envExpPrior0') : t('fv.envExp', { n: n0(e.n), d: n1(e.days) }) + (e.prior ? t('fv.envExpPrior') : '')]; }))); }
  const ev = G?.evals || {}, evRows = [];
  for (const d of Object.keys(ev).sort()) for (const m of MODEL_ORDER) { const r = ev[d]?.models?.[m]; if (r) evRows.push([d, ev[d].trainDays ?? '–', modelName(m), pc(FC.scoreOf(r), 1), pc(r.wapeGD, 1), pc(r.wapeGH, 1), sg(r.bias, 1), pc(r.cover80)]); }
  out.push(`\n## ${t('fv.mdEval')}\n`, `${strip(t('fv.raceNote'))}\n`, evRows.length ? mdTable([t('fv.colDay'), t('fv.colTrain'), t('fv.colModel'), t('fv.colScore'), t('fv.colGD'), t('fv.colGH'), t('fv.colBias'), t('fv.colCover')], evRows) : `${t('fv.accNone')}\n`);
  const lvAll = (L?.live || []).slice().reverse();
  if (lvAll.length) out.push(`\n## ${t('fv.liveTitle')}\n`, mdTable([t('fv.colIssued'), t('fv.colModel'), t('fv.colHours'), t('fv.colErrOp'), t('fv.colNaive'), t('fv.colSkill')], lvAll.map(x => [dateFmt({ dateStyle: 'short', timeStyle: 'short', timeZone: TZ }).format(new Date(x.at)), x.model ? modelName(x.model) : '–', x.hours ?? 24, pc(x.wapeOpH), pc(x.naiveOpH), x.skill == null ? '–' : sg(x.skill)])), `\n${strip(t('fv.liveNote', { min: FC.GATES.liveMinHours }))}\n`);
  const pr = S0 ? accRows(S0, sel, G) : [];
  out.push(`\n## ${t('fv.mdPlan', { scope: scopeTxt })}\n`, pr.length ? mdTable([t('fv.colDay'), t('fv.colIst'), t('fv.colPlan'), t('fv.colBias'), t('fv.colErr'), t('fv.colNaive'), t('fv.colSkill'), t('fv.colTrain')], pr.map(r => [r.d, n0(r.ist), n0(r.plan), sg(r.bias, 1), pc(r.wape), pc(r.naive), r.skill == null ? '–' : sg(r.skill), r.train ?? '–'])) : `${t('fv.accNone')}\n`, `\n${strip(t('fv.accNote'))}\n`);
  out.push(`\n## ${t('fv.mdParams')}\n`, mdTable([t('fv.colParam'), t('fv.colValue'), t('fv.colEffect')], paramRows(L).map(([k, v, d]) => [k, v, d])));
  out.push(`\n## ${t('fv.mdNot')}\n`, NOT_KEYS.map(k => `- ${t(`fv.${k}`)}`).join('\n'), `\n\n${strip(t('fv.notNote'))}\n`);
  out.push(`\n## ${t('fv.mdCode')}\n`, `${t('fv.mdCodeTxt', { repo: ctx.CFG?.REPO || '' })}\n`);
  return out.join('\n');
}
export function bindDl(el, ctx, S0, L, G, sel) {
  el.querySelectorAll('[data-fv-dl="md"]').forEach(b => b.addEventListener('click', () => saveText(`prognose-algorithmus_${S0?.today || 'stand'}.md`, steckbrief(ctx, S0, L, G, sel), 'text/markdown;charset=utf-8')));
  el.querySelectorAll('[data-fv-dl="code"]').forEach(b => b.addEventListener('click', async () => {
    const f = b.dataset.f; if (!ENGINE_FILES.includes(f)) return;
    try {
      // unverändert kopiert (scripts/build-web.mjs, S3.4); seit dem Schnitt in Teile ist die Datei eine Fassade: die Teile (export * from …) kommen mit
      const get = async (name) => { const r = await fetch(new URL(`engine/${name}`, document.baseURI), { cache: 'no-store' }); if (!r.ok) throw new Error(String(r.status)); return (await r.text()).replace(/(from '\.\/[\w-]+\.js)\?v=[\w]+'/g, "$1'"); }; // Versionsanhang des Builds entfernen = Datei wie im Repo
      const main = await get(f), parts = [...main.matchAll(/^export \* from '\.\/(pulse-[\w-]+\.js)';$/gm)].map(m => m[1]);
      const texts = await Promise.all(parts.map(get));
      saveText(f, main, 'text/javascript;charset=utf-8'); parts.forEach((p, i) => saveText(p, texts[i], 'text/javascript;charset=utf-8'));
    } catch { window.open(`${ctx.CFG?.REPO || ''}/blob/main/lib/${f}`, '_blank', 'noopener'); }
  }));
}

// ---------- Spots ----------
const COLORS = HIT;
// ---------- Wo Fahrzeuge fehlen (forecast/fehlbestand.json, lib/pulse-fehlbestand.js, 26.11.2026) ----------
export const gapsShell = () => `<div class="panel" id="fv-gaps">${head(t('fv.gapsTitle'), t('fv.gapsSub'))}<div class="fv-gaps-body"><div class="note small">${t('fv.loading')}</div></div></div>`;
/** Gemeinden und Anbieter mit dem größten Fehlbestand laut Prognose (Filter Gemeinde und Anbieter); Klick führt zu Prognose › Spots */
export async function fillGaps(box, ctx, sel, n = 8) {
  if (!box) return;
  const doc = await fj(ctx, 'forecast/fehlbestand.json'), op = ctx.state?.operator && ctx.state.operator !== 'all' ? ctx.state.operator : null, esc = ctx.esc;
  const all = (doc?.rows || []).filter(r => (!sel.ags || sel.ags === 'DE' || r.ags === sel.ags) && (!op || r.op === op));
  if (!doc) { box.closest('#fv-gaps')?.remove(); return; }
  if (!all.length) { box.innerHTML = `<p class="fv-sub">${t('fv.gapsNone')}</p>`; return; }
  const sumF = (f) => all.reduce((a, r) => a + (r[f] || 0), 0), hz = all[0].horizonH || 3, rows = all.slice(0, n);
  const nv = (x) => (Number.isInteger(x) ? n0(x) : n1(x)), spotTxt = (r) => r.top.slice(0, 3).map(x => `${esc(x.label || t('fv.gapsNoName'))} (${nv(x.missing)})`).join(', ');
  const single = !!sel.ags && sel.ags !== 'DE', mapH = `<div class="fv-map fv-gaps-map" role="region" aria-label="${esc(t('fv.gapsMapAria'))}"></div><div class="fv-keys">${single ? [...new Set(all.map(r => r.op))].map(o => `<span><i style="background:${ctx.opColor?.(o) || COLORS.miss}"></i>${esc(o)}</span>`).join('') : `<span><i style="background:${COLORS.miss}"></i></span>`}<span>${t(single ? 'fv.gapsKeyCity' : 'fv.gapsKeyDE')}</span></div>`;
  const tbl = `<div class="tbl fv-tbl" tabindex="0" role="region" aria-label="${esc(t('fv.gapsTitle'))}"><table><thead><tr><th>${t('fv.gapsColPlace')}</th><th class="n">${t('fv.gapsColMiss')}</th><th class="n">${t('fv.gapsColAB')}</th><th class="mh">${t('fv.gapsColTop')}</th><th class="mh"></th></tr></thead><tbody>${rows.map(r => `<tr><td class="wrap"><a class="lv" href="#prognose-spots" data-gap-ags="${esc(r.ags)}" data-gap-op="${esc(r.op)}">${esc(single ? r.op : ctx.muniName?.(r.ags) || r.ags)}</a><span class="lvs">${single ? '' : `${esc(r.op)}, `}${t('fv.gapsSpots', { n: n0(r.spotsMissing), of: n0(r.spots) })}</span></td><td class="n">${n0(r.missing)}</td><td class="n">${n0(r.missingAB)}</td><td class="wrap mh">${spotTxt(r)}</td><td class="mh"><button type="button" class="chip" data-gap-ags="${esc(r.ags)}" data-gap-op="${esc(r.op)}">${t('fv.gapsOpen')}</button></td></tr>`).join('')}</tbody></table></div>`;
  box.innerHTML = `<p class="fv-lead">${t('fv.gapsLead', { h: n0(hz), miss: `<b>${n0(sumF('missing'))}</b>`, ab: `<b>${n0(sumF('missingAB'))}</b>`, spots: n0(sumF('spotsMissing')), n: n0(all.length) })}</p>${mapH}${tbl}${all.length > n ? `<button type="button" class="chip" id="fv-gaps-more">${t('fv.gapsMore', { n: n0(Math.min(all.length - n, 10)) })}</button>` : ''}<p class="fv-sub">${t('fv.gapsNote')}${doc.generatedAt ? ` ${t('fv.gapsAsOf', { time: timeTxt(doc.generatedAt) })}` : ''}</p>`;
  const go = (e) => { e.preventDefault(); const b = e.currentTarget; ctx.setFilter?.('scope', b.dataset.gapAgs); ctx.setFilter?.('op', b.dataset.gapOp); location.hash = '#prognose-spots'; };
  box.querySelectorAll('[data-gap-ags]').forEach(b => b.addEventListener('click', go));
  drawGaps(box.querySelector('.fv-gaps-map'), ctx, all, single, go);
  box.querySelector('#fv-gaps-more')?.addEventListener('click', () => fillGaps(box, ctx, sel, n + 10));
}

export function spotsPanelShell(ctx, s0) { return `<div class="panel" id="fv-spots">${head(t('fv.spotsTitle'), t('fv.spotsSub'))}<div id="fv-spots-body">${s0 || ''}</div></div>`; }
export async function paintSpots(el, ctx, s, S0, L, sel) {
  const box = el.querySelector('#fv-spots-body'); if (!box) return; const tok = s.tok;
  const ags = ctx.state.scope, land = ctx.state.latest?.municipalities?.[ags]?.state, csvB = el.querySelector('[data-fv-csv="spots"]');
  s.rated = null; if (csvB) csvB.disabled = true;
  if (!ags || ags === 'DE' || !land) {
    const top = Object.entries(S0.days[S0.tomorrow] || {}).filter(([k]) => k.startsWith('ags:')).map(([k, e]) => [k.slice(4), sum(e.l || e.p || [])]).sort((a, b) => b[1] - a[1]).slice(0, 12);
    box.innerHTML = `<div class="empty"><b>${t('fv.spotsPick')}</b>${t('fv.spotsPickHint')}</div>${top.length ? `<div class="fv-munis">${top.map(([a, v]) => `<button class="chip" data-ags="${ctx.esc(a)}">${ctx.esc(ctx.muniName?.(a) || a)}, ${n0(v)}</button>`).join('')}</div>` : ''}`;
    box.querySelectorAll('button[data-ags]').forEach(b => b.addEventListener('click', () => ctx.setScope?.(b.dataset.ags))); return;
  }
  box.innerHTML = `<div class="note small">${t('fv.spotsLoading')}</div>`;
  const [fleet, dem, grp, quota] = await Promise.all([loadFleet(ctx, land), loadDemand(ctx, land, ags), loadGroups(ctx), Promise.resolve(ctx.loadOnce?.('quota', 'stations-quota.json')).catch(() => null)]);
  if (tok !== s.tok) return;
  if (!fleet) { box.innerHTML = `<div class="empty"><b>${t('fv.spotsNoFleet')}</b>${t('fv.spotsNoFleetHint')}</div>`; return; }
  // nur Anbieter der gewählten Fahrzeugfamilie (Audit 11.11.2026, UXP-04: vorher teilAuto als Standard in Tübingen, „75 Fahrzeuge fehlen“
  // mit Scooter-Nachfrage); Arten je Anbieter aus den Fahrzeugen und den Gruppen des Sammler-Stands (Stationen haben keine Art)
  const fam = famNow(ctx), tys = new Map();
  for (const v of fleet.vehicles) if (v.ags === ags) { let m = tys.get(v.operator); if (!m) tys.set(v.operator, m = new Set()); m.add(v.type); }
  for (const k of Object.keys(ctx.state?.latest?.groups || {})) { const [a, o, y] = k.split('|'); if (a !== ags) continue; let m = tys.get(o); if (!m) tys.set(o, m = new Set()); m.add(y); }
  const famOk = (o) => { const m = tys.get(o); return m ? [...m].some(y => familyOf(y) === fam) : fam === 'micro'; };
  const ops = [...new Set([...fleet.vehicles.filter(v => v.ags === ags).map(v => v.operator), ...fleet.stations.filter(x => x.ags === ags).map(x => x.operator)])].filter(o => o && famOk(o));
  const cnt = (o) => fleet.vehicles.filter(v => v.ags === ags && v.operator === o && familyOf(v.type) === fam).length + fleet.stations.filter(x => x.ags === ags && x.operator === o).length;
  ops.sort((a, b) => cnt(b) - cnt(a) || a.localeCompare(b, 'de'));
  const want = ctx.state.operator !== 'all' ? ctx.state.operator : s.op;
  const op = ops.includes(want) ? want : ops[0]; s.op = op;
  if (!op) { box.innerHTML = `<div class="empty"><b>${t('fv.spotsNoOp')}</b></div>`; return; }
  const gp = groupPlaces(grp?.docs || [], { ags });
  // Prognose des Anbieters in der Gemeinde: Summe der Gruppen (alle Arten oder die gewählte Art) aus latest.json, ab der nächsten vollen Stunde
  const ty = ctx.state.type !== 'all' ? ctx.state.type : null, day24 = new Array(24).fill(0); let hasFc = false;
  for (const [k, g] of Object.entries(L.groups || {})) { const [a, o, y] = k.split('|'); if (a === ags && o === op && (!ty || y === ty)) { hasFc = true; g.start.forEach((v, h) => { day24[h] += v; }); } }
  const R = SP.rateSpots(fleet, { ags, op, demand: dem?.model, groups: gp, quota, fc: hasFc ? { day24 } : null, type: ty || 'all' });
  const T = R.total, opSel = ctx.state.operator !== 'all' ? '' : `<label>${t('fv.operator')} <select id="fv-op">${ops.map(o => `<option value="${ctx.esc(o)}"${o === op ? ' selected' : ''}>${ctx.esc(o)}</option>`).join('')}</select></label>`;
  const bindOp = () => box.querySelector('#fv-op')?.addEventListener('change', (e) => { s.op = e.target.value; s.rows = SPOT_ROWS; paintSpots(el, ctx, s, S0, L, sel); });
  // abgezogene Flotte (01.01.2027, Dott Stuttgart und Ludwigsburg): weder Fehlbestand noch Karte oder CSV, Anbieterwahl bleibt
  if (isWithdrawn(T)) {
    setLastRated(null);
    box.innerHTML = `${opSel ? `<div class="fv-ctl">${opSel}</div>` : ''}<p class="fv-lead">${t('fv.spotsGone', { op: ctx.esc(op), n: n0(T.fleet), spots: n0(T.spots) })}</p>`;
    bindOp(); return;
  }
  s.rated = R; s.ratedAgs = ags; setLastRated({ ags, op, R }); if (csvB) csvB.disabled = !R.items.length;
  const lead = !R.items.length ? t('fv.spotsNone', { op: ctx.esc(op) })
    : `<p class="fv-lead">${t('fv.spotsLead', { spots: `<b>${n0(T.spots)}</b>`, miss: `<b>${n0(T.missing)}</b>`, nMiss: `<b>${n0(T.spotsMissing)}</b>`, imp: `<b>${n0(T.missingAB)}</b>`, op: ctx.esc(op) })}</p>`;
  const tiles = R.items.length ? `<div class="tiles">${tile(t('fv.tSpots'), n0(T.spots), t('fv.tSpotsSub', { d: T.deploy, p: T.park, b: T.both }))}${tile(t('fv.tClasses'), `${T.byCls.A}, ${T.byCls.B}, ${T.byCls.C}`, t('fv.tClassesSub', { d: T.byCls.D }))}${tile(t('fv.tTarget'), n0(T.target), t('fv.tTargetSub', { have: n0(T.have) }), T.missing ? 'warn' : 'ok')}${tile(t('fv.tMissing'), n0(T.missing), t('fv.tMissingSub', { n: T.spotsMissing, ab: T.importantMissing }), T.missing ? 'warn' : 'ok')}</div>` : '';
  const rows = R.items.slice(0, s.rows), maxI = 1;
  const kindTxt = (x) => (x.kind === 'both' ? t('fv.kBoth') : x.kind === 'deploy' ? t('fv.kDeploy') : t('fv.kPark'));
  const info = (x) => [x.deploy ? t(x.deploy.count === 1 ? 'fv.infDeploy1' : 'fv.infDeploy', { n: x.deploy.count, avg: n1(x.deploy.avg) }) : '', x.deploy?.last ? t('fv.infLast', { d: dateFmt({ day: '2-digit', month: '2-digit', timeZone: TZ }).format(new Date(x.deploy.last)) }) : '', x.park?.emptyShare != null && x.park.runs >= SP.MIN_RUNS ? t('fv.infEmpty', { p: pc(x.park.emptyShare) }) : '', x.sharedWith ? t(x.sharedWith === 1 ? 'fv.infShared1' : 'fv.infShared', { n: x.sharedWith }) : ''].filter(Boolean).join(', ');
  const tbl = R.items.length ? `<div class="tbl fv-tbl" tabindex="0" role="region" aria-label="${ctx.esc(t('fv.spotsTitle'))}"><table><thead><tr><th class="n">#</th><th>${t('fv.colSpot')}</th><th>${t('fv.colClass')}</th><th class="n">${t('fv.colImp')}</th><th class="n">${t('fv.colExp')}</th><th class="n">${t('fv.colTarget')}</th><th class="n">${t('fv.colHave')}</th><th class="n">${t('fv.colMissing')}</th><th>${t('fv.colInfo')}</th></tr></thead><tbody>${rows.map(x => `<tr data-i="${x.rank - 1}"><td class="n">${x.rank}</td><td><button class="fv-link" data-i="${x.rank - 1}">${x.label || !ctx.geo ? ctx.esc(x.label || `${x.lat.toFixed(4)}, ${x.lon.toFixed(4)}`) : `<span data-geo="${ctx.geo.geoKey(x.lat, x.lon)}">${ctx.esc(ctx.geo.GEO.get(ctx.geo.geoKey(x.lat, x.lon)) || `${x.lat.toFixed(4)}, ${x.lon.toFixed(4)}`)}</span>`}</button> <span class="fv-chip">${kindTxt(x)}</span></td><td><span class="fv-chip ${x.cls}">${x.cls}</span></td><td class="n bars"><span class="t">${x.cls === 'D' ? '–' : pc(x.importance)}</span><span class="fv-bar" style="width:${Math.round(x.importance / maxI * 80)}px"></span></td><td class="n">${x.expected24 == null ? '–' : n0(x.expected24)}</td><td class="n">${x.cls === 'D' ? '–' : n0(x.targetFc)}</td><td class="n">${n0(x.have)}</td><td class="n"><span class="fv-miss${x.missing ? '' : ' z'}">${x.missing ? n0(x.missing) : '0'}</span></td><td class="sub-line" style="white-space:normal;min-width:18ch">${ctx.esc(info(x))}</td></tr>`).join('')}</tbody></table></div>${R.items.length > rows.length ? `<p><button class="chip" id="fv-more">${t('fv.more', { n: R.items.length - rows.length })}</button></p>` : ''}` : '';
  const notes = [R.prelim ? t('fv.nPrelim', { h: n0(R.hours) }) : '', !R.fc ? t('fv.nNoFc') : '', !dem?.model ? t('fv.nNoDemand') : '', ops.length > 1 ? '' : ''].filter(Boolean).join(' ');
  box.innerHTML = `${opSel ? `<div class="fv-ctl">${opSel}</div>` : ''}${lead}${tiles}${R.items.length ? `<div class="fv-map" id="fv-map" role="region" aria-label="${ctx.esc(t('fv.mapAria'))}"></div><div class="fv-keys"><span><i style="background:${COLORS.miss}"></i>${t('fv.keyMiss')}</span><span><i style="background:transparent;box-shadow:inset 0 0 0 2px ${COLORS.ok}"></i>${t('fv.keyOk')}</span><span><i style="background:${COLORS.over}"></i>${t('fv.keyOver')}</span><span><i style="background:${COLORS.none}"></i>${t('fv.keyNone')}</span><span>${t('fv.keySize')}</span></div>` : ''}${tbl}<div class="fv-sub">${t('fv.spotsNote', { r: R.radiusM, h: R.horizonH })} ${ctx.esc(notes)}</div>`;
  bindOp();
  // Spots ohne Namen im Feed: Straße und Stadtteil wie in der Disposition (Nominatim, höchstens 1 Anfrage je Sekunde, Sitzungs-Cache)
  ctx.geo?.queueGeo(rows.filter(x => !x.label).slice(0, 20).map(x => ({ k: ctx.geo.geoKey(x.lat, x.lon), lat: x.lat, lon: x.lon })));
  box.querySelector('#fv-more')?.addEventListener('click', () => { s.rows += 50; paintSpots(el, ctx, s, S0, L, sel); });
  if (R.items.length) drawMap(box.querySelector('#fv-map'), ctx, s, R, rows);
}
function drawMap(mapEl, ctx, s, R, rows) {
  const Lf = globalThis.L; if (!Lf || !mapEl) return;
  if (s.map) { try { s.map.remove(); } catch { /* weg */ } s.map = null; }
  const map = s.map = Lf.map(mapEl, { zoomControl: true, preferCanvas: true });
  Lf.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: t('app.openstreetmapContributors') }).addTo(map);
  const pts = [], layer = Lf.layerGroup().addTo(map), byRank = new Map();
  for (const x of R.items) {
    const c = x.cls === 'D' ? COLORS.none : x.missing > 0 ? COLORS.miss : x.surplus > 0 ? COLORS.over : COLORS.ok;
    // Runde AM: „passt“ als Ring, damit „fehlt“ (gefüllt, Orange) auch bei Rot-Grün-Schwäche (Orange/Grün ΔE 7,7) sofort heraussticht
    const fine = c === COLORS.ok, m = Lf.circleMarker([x.lat, x.lon], { radius: 5 + Math.round(x.importance * 11), color: c, weight: fine ? 2.5 : 2, fillColor: c, fillOpacity: x.cls === 'D' ? 0.25 : fine ? 0 : 0.55 }).addTo(layer);
    m.bindPopup(`<b>${ctx.esc(x.label || `${x.lat.toFixed(4)}, ${x.lon.toFixed(4)}`)}</b><br>${ctx.esc(t('fv.popup', { cls: x.cls, imp: pc(x.importance), target: x.cls === 'D' ? '–' : n0(x.targetFc), have: n0(x.have), miss: n0(x.missing) }))}`);
    byRank.set(x.rank, m); pts.push([x.lat, x.lon]);
  }
  s.markers = byRank;
  map.invalidateSize();
  if (pts.length) map.fitBounds(pts, { padding: [24, 24], maxZoom: 16, animate: false }); else homeView(map);
  setTimeout(() => { map.invalidateSize(); if (pts.length) map.fitBounds(pts, { padding: [24, 24], maxZoom: 16, animate: false }); }, 150);
  try { mapKeys(map); } catch { /* optional */ }
  mapEl.closest('#fv-spots-body')?.querySelectorAll('button.fv-link[data-i]').forEach(b => b.addEventListener('click', () => { const x = rows[+b.dataset.i]; if (!x) return; map.setView([x.lat, x.lon], Math.max(map.getZoom(), 16)); byRank.get(x.rank)?.openPopup(); mapEl.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); }));
}

/** Karte zu „Wo Fahrzeuge fehlen“: ganz Deutschland ein Kreis je Gemeinde (Fläche ~ Lücken an wichtigen Spots), eine Gemeinde die größten Lücken je Anbieter */
function drawGaps(mapEl, ctx, rows, single, go) {
  const Lf = globalThis.L; if (!Lf || !mapEl) return;
  if (mapEl._map) { try { mapEl._map.remove(); } catch { /* weg */ } }
  const map = mapEl._map = Lf.map(mapEl, { zoomControl: true, preferCanvas: true }), esc = ctx.esc, pts = [];
  Lf.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: t('app.openstreetmapContributors') }).addTo(map);
  const link = (ags, op) => `<a href="#prognose-spots" data-gap-ags="${esc(ags)}" data-gap-op="${esc(op)}">${t('fv.gapsOpen')}</a>`;
  if (single) {
    for (const r of rows) for (const x of r.top || []) {
      const c = ctx.opColor?.(r.op) || COLORS.miss, imp = x.cls === 'A' || x.cls === 'B';
      Lf.circleMarker([x.lat, x.lon], { radius: 5 + Math.min(9, Math.round(x.missing * 2)), color: c, weight: 2, fillColor: c, fillOpacity: imp ? 0.7 : 0.3 }).addTo(map)
        .bindPopup(`<b>${esc(x.label || t('fv.gapsNoName'))}</b><br>${esc(t('fv.gapsPopSpot', { op: r.op, n: n1(x.missing), cls: x.cls }))}<br>${link(r.ags, r.op)}`);
      pts.push([x.lat, x.lon]);
    }
  } else {
    const by = new Map(); for (const r of rows) { let a = by.get(r.ags); if (!a) by.set(r.ags, a = { ags: r.ags, miss: 0, ab: 0, ops: [] }); a.miss += r.missing; a.ab += r.missingAB; a.ops.push(r); }
    const list = [...by.values()].sort((a, b) => b.ab - a.ab), maxAB = Math.max(1, ...list.map(a => a.ab));
    for (const a of list.reverse()) { // große Kreise zuerst, kleine obenauf
      const c0 = ctx.state?.latest?.municipalities?.[a.ags]?.c; if (!Array.isArray(c0) || c0.length < 2) continue; const c = /** @type {[number, number]} */ ([+c0[0], +c0[1]]);
      const ops = a.ops.map(r => `${esc(r.op)} ${n0(r.missing)} (${n0(r.missingAB)}) ${link(r.ags, r.op)}`).join('<br>');
      Lf.circleMarker(c, { radius: 4 + 22 * Math.sqrt(a.ab / maxAB), color: COLORS.miss, weight: 1.5, fillColor: COLORS.miss, fillOpacity: 0.45 }).addTo(map)
        .bindPopup(`<b>${esc(ctx.muniName?.(a.ags) || a.ags)}</b><br>${esc(t('fv.gapsPopMiss', { n: n0(a.miss), ab: n0(a.ab) }))}<br>${ops}`);
      pts.push(c);
    }
  }
  map.on('popupopen', (e) => e.popup.getElement()?.querySelectorAll('[data-gap-ags]').forEach(b => b.addEventListener('click', go)));
  const fit = () => { map.invalidateSize(); if (pts.length) map.fitBounds(pts, { padding: [24, 24], maxZoom: single ? 15 : 9, animate: false }); else homeView(map); };
  fit(); setTimeout(fit, 150);
  try { mapKeys(map); } catch { /* optional */ }
}

// ---------- Kopfleiste: gewählte Filter sichtbar und einzeln lösbar (die Auswahl selbst steht in der Filterleiste oben) ----------
export function topBar(ctx, sel, extra = '') {
  const { esc } = ctx, S1 = ctx.state, ty = tMap('type', VEHICLE_TYPE_LABEL);
  const a = !!sel.ags && sel.ags !== 'DE', o = S1.operator !== 'all', y = S1.type !== 'all', ign = !!sel.ignored;
  const pill = (kind, label, val, off) => `<span class="fv-pill${off ? ' ign' : ''}"${off ? ` title="${esc(t('fv.nIgnored'))}"` : ''}>${label}: <b>${esc(val)}</b><button type="button" data-fv-clear="${kind}" aria-label="${esc(t('fv.clearFilter', { f: label }))}">×</button></span>`;
  const fam = famNow(ctx), famTog = `<div class="fv-tog fv-fam" role="group" aria-label="${esc(t('fv.famAria'))}">${FC.FAMILIES.map(f => `<button type="button" data-fv-fam="${f}" aria-pressed="${f === fam}">${t(`fv.fam.${f}`)}</button>`).join('')}</div>`;
  // 2.1.2027: nur gesetzte Filter zeigen; „alle zurücksetzen“ erst, wenn es mehr als einen gibt
  const pills = (a ? pill('scope', t('fv.fArea'), ctx.muniName?.(sel.ags) || sel.ags, false) : '')
    + (o ? pill('op', t('fv.fOp'), S1.operator, ign) : '') + (y ? pill('type', t('fv.fType'), ty[S1.type] || S1.type, ign) : '');
  return `<div class="fv-top" role="group" aria-label="${esc(t('fv.topAria'))}">${famTog}${pills ? `<span class="lbl">${t('fv.filter')}</span>${pills}` : ''}`
    + (+a + +o + +y > 1 ? `<button type="button" class="chip" data-fv-clear="all">${t('fv.resetAll')}</button>` : '')
    + `<span class="sp"></span>${extra}</div>`;
}
export function bindTop(el, ctx) {
  // Familie wechseln: passt die gewählte Fahrzeugart nicht, wird sie aufgehoben (das rendert alle Ansichten neu), sonst nur dieses Segment
  el.querySelectorAll('[data-fv-fam]').forEach(b => b.addEventListener('click', () => {
    const f = b.dataset.fvFam; if (f === famNow(ctx)) return; setFam(f);
    const ty = ctx.state?.type; if (ty && ty !== 'all' && familyOf(ty) !== f) ctx.setFilter?.('type', 'all'); else renderForecastView(el, ctx, { part: el.dataset.fvPart });
  }));
  el.querySelectorAll('[data-fv-clear]').forEach(b => b.addEventListener('click', () => { const k = b.dataset.fvClear; if (k === 'all') ctx.resetFilters?.(); else ctx.setFilter?.(k, k === 'scope' ? 'DE' : 'all'); }));
}
export function download(name, rows) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + toCsv(rows, lang())], { type: 'text/csv;charset=utf-8' })); a.download = name; a.style.display = 'none';
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
export const fileTag = (ctx, sel) => [FAM !== 'micro' ? FAM : null, sel.ags && sel.ags !== 'DE' ? sel.ags : 'DE', ctx.state.operator !== 'all' ? ctx.state.operator : null, ctx.state.type !== 'all' ? ctx.state.type : null].filter(Boolean).join('_').replace(/[^\w.-]+/g, '-');
export const csvBtn = (key, label, disabled = false) => `<button type="button" class="chip" data-fv-csv="${key}"${disabled ? ' disabled' : ''}>${label}</button>`;
