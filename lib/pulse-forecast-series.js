// @ts-check
// Mobility Pulse — Prognose – Stundenreihen für das Prognose-Dashboard (aus pulse-forecast.js geschnitten; pulse-forecast.js bleibt die Fassade für alle Importe).
import { hourOf, dayOf } from './pulse-track.js';
import { seedFrom } from './pulse-forecast-seed.js';
import * as WA from './pulse-forecast-week.js';
import * as OUT from './pulse-forecast-outage.js';
import { CTX_KEYS, ctxLookup } from './pulse-context.js';
import { BLEND, CONFORMAL, EVAL_VERSION, FEEDBACK, FORECAST_VERSION, GATES, MEMORY, MODELS, NCTX, NOWCAST, PEAK, PTADJ, QBAND_MODELS, SHADOW_ONLY, Z80, bandIx, bandOf80, bandOfQ, buildRows, compactFeedback, compactMemory, conformalUpdate, emptyConformal, emptyFeedback, keepEvals, emptyMemory, envOf, feedbackWeights, fitPooled, learnSummary, memoryAddDays, memoryMerge, memoryPrior, withWxPrior, memoryResize, memorySummary, peakScore, pinball, quantileBands, scoreDay, sum } from './pulse-forecast-model.js';
import { ENSEMBLE, compactEns, emptyEns, ensSummary, klassikLevel, loadEns } from './pulse-forecast-ens.js';
import { BIAS, DECIDE, DM, MIN_VOLUME, agsFactors, aiFreeChoice, chronosEnvChoice, profileEnvChoice, evalsForChoice, assignEras, biasFactorOf, buildFuture, chooseModel, dayFromDoc, evaluateDays, localToUtcMs, nowcastApply, nowcastRatios, nowcastWindow, portableModel, ptApply, ptFactors, ptScoreAdd, corrGate, CORR_GATE, ptUnits, nowcastUnits, predictAll, predictLag, predictNaive, shiftDay, typeFactors, volumeOf, wxLookup } from './pulse-forecast-select.js';
import { ZONE } from './pulse-zone.js';

// ---------- Angekündigte ÖPNV-Einschränkung (Kandidat „einschr“, 11.12.2026, ÖPNV-6b) ----------
// Fährt heute laut Fahrplan ein merklicher Teil der Fahrten einer Gemeinde nicht (oepnv/<AGS>.json einschraenkungen.tage, ab minShare), verschiebt
// der Kandidat die Prognose der Gemeinde für den Rest des Tages um die gelernte Störungswirkung der Stadt (sonst die aller Städte, oepnv/wirkung.json),
// anteilig bis refShare: f = 1 + Wirkung × min(1, Anteil ÷ refShare), begrenzt min–max. Eigene Wirkung geplanter Einschränkungen ist noch nicht
// messbar; deshalb nur angezeigt und gezielt bewertet (wie stoerung) und erst nach Freigabe CORR_GATE.einschr eingerechnet.
export const EINADJ = Object.freeze({ maxLeadH: 24, tauH: Infinity, min: 0.8, max: 1.3, minShare: 0.05, refShare: 0.2 });
/** Faktor je Gemeinde mit Einschränkung heute @param {Record<string, any[][]>|null} ein @param {any} pt @param {string} today */
export function einFactors(ein, pt, today, P = EINADJ) {
  const out = new Map(); if (!ein || !pt) return out;
  for (const [ags, rows] of Object.entries(ein)) { const r = (rows || []).find(x => x[0] === today && x[1] >= P.minShare), e = pt.effect?.[ags] ?? pt.pooled;
    if (r && Number.isFinite(e) && e !== 0) out.set(ags, Math.min(P.max, Math.max(P.min, 1 + e * Math.min(1, r[1] / P.refShare)))); }
  return out;
}

// ---------- Stundenreihen für das Prognose-Dashboard (forecast/series.json) ----------
// Je Gebiet (scope) und Ortstag drei Reihen zu 24 Stunden: p = Plan (Tagesprognose, mit Tagen < Tag gerechnet und beim ersten Lauf des Tags
// eingefroren), a = Ist (gezählte Fahrtbeginne, null = Stunde nicht beobachtet), l = aktuelle Prognose für die noch kommenden Stunden.
export const SERIES_KEEP_DAYS = 8;
export const SERIES_MIN = { ags: 40, group: 80, groupMax: 120 }; // Gemeinden ab 40, Gruppen ab 80 Plan-Fahrtbeginnen je Tag (höchstens 120 Gruppen)
/** Gruppenschlüssel 'ags|op|ty' → Gebietsschlüssel (Deutschland, Anbieter, Art, Gemeinde, Gruppe) */
export const scopesOfKey = (key) => { const [ags, op, ty] = key.split('|'); return ['DE', `op:${op}`, `ty:${ty}`, `ags:${ags}`, `g:${key}`]; };
const rv = (x) => (x == null || !Number.isFinite(x) ? null : x < 10 ? Math.round(x * 10) / 10 : Math.round(x));
/** Zeilen einer Vorhersage (Zukunftszeilen F, Erwartung mu) → Map Gebiet → { [Ortstag]: number[24] } */
function aggregateFuture(R, F, mu, fut) {
  const out = new Map();
  for (let i = 0; i < F.n; i++) {
    const f = fut[F.fh[i]], v = mu[i]; if (!(v > 0)) continue;
    for (const sc of scopesOfKey(R.keys[F.g[i]])) { let d = out.get(sc); if (!d) out.set(sc, d = {}); (d[f.day] || (d[f.day] = new Array(24).fill(0)))[f.h] += v; }
  }
  return out;
}
/** Ist eines Tags: Map Gebiet → number[24] mit null in Stunden ohne ausreichende Beobachtung; nur Gruppen-Stunden mit Fahrzeugminuten (wie buildRows) */
export function actualOfDay(d, { hourMin = GATES.hourMinObserved, per60 = false } = {}) {
  const out = new Map();
  for (const [key, g] of Object.entries((per60 ? d.groups : d.groupsRaw ?? d.groups) || {})) { // gezählt (Verlauf); per60 = je volle Stunde
    if (!Array.isArray(g.start) || !Array.isArray(g.vmin)) continue;
    const scs = scopesOfKey(key);
    for (let h = 0; h < 24; h++) {
      if (!(d.hourMin?.[h] >= hourMin) || !((g.vmin[h] || 0) > 0)) continue;
      for (const sc of scs) { let a = out.get(sc); if (!a) out.set(sc, a = new Array(24).fill(null)); a[h] = (a[h] || 0) + (g.start[h] || 0); }
    }
  }
  return out;
}
/**
 * Erwartete Fahrzeugstunden je Gruppe und Stunde (Flottenannahme für Plan, Live-Prognose und Selbstprüfung), nur Tage mit Index < beforeIdx.
 * mode 'last' = zuletzt beobachteter Wert derselben Stunde; 'class' = dasselbe, aber vom letzten Tag desselben Tagtyps wie der Zieltag
 * (target(ags) → Tagtyp; sonst 'last'); 'mean' = Mittel der letzten EXPOSURE.n beobachteten Werte; 'classMean' = Mittel der letzten EXPOSURE.n
 * Werte desselben Tagtyps (sonst 'mean'). Stunden, die nie beobachtet wurden: Mittel der beobachteten Stunden der Gruppe.
 */
// maxGap (1.12.2026): Gruppen, die in den letzten maxGap Tagen vor dem geplanten Tag kein Fahrzeug hatten, plant die Prognose nicht mehr. Vorher galt der
// zuletzt beobachtete Wert beliebig lange: Lime Essen und Dortmund (Quelle MOBIDROM seit 17.11. ausgefallen) standen bis 30.11. mit je rund 2.000
// Fahrtbeginnen am Tag im Plan, gezählt 0 – Essen und Dortmund lagen jeden Tag 35–48 % unter Plan.
export const EXPOSURE = { mode: 'last', n: 3, maxGap: 2 };
// Angekündigte Ereignisse in latest.env.sources.upcoming: nach Beginn sortiert, höchstens so viele (30.11.2026: vorher 10 in Quellreihenfolge,
// in Großbritannien zehn Spiele eines Abends, in Deutschland konnte ein Streik morgen hinter Terminen in drei Wochen wegfallen); die Seite filtert nach Gebiet
export const UPCOMING_MAX = 40;
/** Wochenausblick: Tage ab morgen, Mindestsumme je Gemeinde und Woche, Grenzen des Faktors auf das Niveau der Live-Prognose */
export const WEEK = Object.freeze({ days: 7, minAgs: 140, calib: [0.7, 1.3] });
/**
 * Abweichung ausgegebener Prognosen (Live-Abgleich) für Ansicht und Bericht aus einer Quelle (Audit MET-08): je Anbieter und Stunde
 * wapeOpHn gegen naiveOpH über dieselben Stunden, Mittel der Prognosen der letzten `days` Tage (Bezug: now oder jüngste Prognose).
 * Rückgabe { a, b, ratio, skill, n, h, targetDays } oder null.
 */
export function liveSummary(live = [], { days = 7, now = null } = {}) {
  const list = (live || []).filter(x => x && x.wapeOpHn != null && x.naiveOpH != null), ref = now ?? Math.max(0, ...list.map(x => x.at || 0));
  const rec = list.filter(x => !ref || !x.at || ref - x.at <= days * 86400e3); if (!rec.length) return null;
  const mean = (f) => rec.reduce((s, x) => s + f(x), 0) / rec.length, a = mean(x => x.wapeOpHn), b = mean(x => x.naiveOpH);
  return { a, b, ratio: b > 0 ? a / b : null, skill: b > 0 ? 1 - a / b : null, n: rec.length, h: mean(x => x.hours ?? 24), targetDays: new Set(rec.map(x => dayOf(x.from ?? x.at))).size };
}
export function lastExposure(days, beforeIdx = days.length, { target = null, mode = EXPOSURE.mode } = {}) {
  const hist = new Map(), seenAt = new Map(), byClass = target && (mode === 'class' || mode === 'classMean'), multi = mode === 'mean' || mode === 'classMean';
  for (let di = 0; di < Math.min(beforeIdx, days.length); di++) { const d = days[di];
    for (const [k, g] of Object.entries(d.groups)) {
      if (!Array.isArray(g.vmin)) continue; let a = hist.get(k); if (!a) hist.set(k, a = Array.from({ length: 24 }, () => []));
      const c = byClass ? d.cls(k.split('|')[0]) : 0;
      const out = d.out?.[k] || 0; // Ausfall- und Lochstunden (28.12.2026): ihre halben Fahrzeugminuten halbierten sonst dieselbe Stunde am nächsten Tag
      for (let h = 0; h < 24; h++) if (!((out >> h) & 1) && d.hourMin[h] >= (h === 23 ? GATES.lastHourMin : GATES.hourMinObserved) && (g.vmin[h] || 0) > 0) { a[h].push([g.vmin[h] / 60, c]); seenAt.set(k, di); }
    }
  }
  const last = new Map(), upto = Math.min(beforeIdx, days.length);
  for (const [k, a] of hist) {
    if (!(upto - (seenAt.get(k) ?? -Infinity) <= EXPOSURE.maxGap)) continue; // seit maxGap Tagen ohne Fahrzeug: nicht mehr planen
    const tc = byClass ? target(k.split('|')[0]) : null;
    const out = a.map(list => {
      if (!list.length) return 0;
      const same = tc != null ? list.filter(x => x[1] === tc) : list, src = same.length ? same : list, take = multi ? src.slice(-EXPOSURE.n) : src.slice(-1);
      return take.reduce((t, x) => t + x[0], 0) / take.length;
    });
    const seen = out.filter(x => x > 0);
    if (seen.length && seen.length < 24) { const m = sum(seen) / seen.length; for (let h = 0; h < 24; h++) if (!(out[h] > 0)) out[h] = m; }
    last.set(k, out);
  }
  return last;
}
/**
 * Plan eines Tags (Index di in days): Modell nur mit Tagen < di, Fahrzeugstunden vom letzten beobachteten Wert vor di, Wetter des Tags.
 * Modellwahl wie im Betrieb: chooseModel über die Auswertungen der Tage < Tag. Rückgabe { model, trainDays, scopes } oder null (zu wenige Tage).
 */
/** Niveau der Kombination ohne KI aus dem jüngsten geprüften Tag vor before (Wertung ensK, KLASSIK) */
const klassikLvOf = (/** @type {any} */ evals, before = '9999') => { const d = Object.keys(evals || {}).sort().reverse().find(x => x < before && evals[x]?.models?.ensK?.byType); return klassikLevel(d ? evals[d].models.ensK.byType : null, undefined, d ?? null); };
export function planDay(R, days, di, day, wx, calendar, evals, fb = null, { mem = null, prior: memPrior = null, ctx = null, live = null, ext = null, fbC = null, fbE = null } = {}) {
  const trainSel = []; for (let i = 0; i < R.n; i++) if (R.day[i] < di) trainSel.push(i);
  const trainDays = new Set(trainSel.map(i => R.day[i])).size;
  if (trainDays < GATES.minTrainDays) return null;
  const prior = Object.fromEntries(Object.entries(evals || {}).filter(([d]) => d < day));
  const env = envOf(R, trainSel, mem, memPrior), envFit = env.on ? { weather: env.weather, ctx: env.ctx, prior: memPrior } : {}, pick = (a) => (a === 'pooledWx' ? (env.on ? 'pooledWx' : 'pooled') : a || 'pooled');
  // Entscheidungsregel wie im Betrieb, mit dem, was vor dem Tag bekannt war (Selbstprüfung bis Vortag, Live-Prognosen, die vor Tagesbeginn ausgewertet waren)
  const dayStart = localToUtcMs(day, 0);
  const gate = []; // S2.3: Chronos/Mischung über den DM-Test in chooseModel (Selbstprüfung bis vor dem Tag)
  const ceP = chronosEnvChoice(prior), peP = profileEnvChoice(prior), priorC = evalsForChoice(prior, ceP, peP); // Chronos und Profil mit oder ohne Einflüsse wie damals entschieden
  let model = pick(chooseModel(priorC, { trainDays, live, untilMs: dayStart, nowMs: dayStart, without: gate }).active);
  // lernendes Modell nur, wenn der Lernstand ausschließlich Tage vor dem geplanten Tag kennt (rückwirkende Pläne sonst ohne Rückkopplung)
  if (model === 'adaptive' && !(fb?.upto && fb.upto < day)) model = pick(chooseModel(priorC, { trainDays, without: ['adaptive', ...gate], live, untilMs: dayStart, nowMs: dayStart }).active);
  if (model === 'blend' && !(fbC?.upto && fbC.upto < day)) model = pick(chooseModel(priorC, { trainDays, without: ['blend', 'adaptive'], live, untilMs: dayStart, nowMs: dayStart }).active);
  if (model === 'ens' && !(fbE?.upto && fbE.upto < day)) model = pick(chooseModel(priorC, { trainDays, without: ['ens', 'blend', 'adaptive'], live, untilMs: dayStart, nowMs: dayStart }).active);
  const rec = dayFromDoc({ day, runs: [], groups: {} }, calendar), fut = Array.from({ length: 24 }, (_, h) => ({ day, h, cls: rec.cls }));
  const last = lastExposure(days, di, { target: rec.cls }), F = buildFuture(R, fut, (k, h) => last.get(k)?.[h] ?? 0, wx, ctx), sel = Array.from({ length: F.n }, (_, i) => i);
  // Chronos für den Plan: Vortagsprognose des Tags, sonst der Lauf, der den Tag abdeckt
  const tH = Array.from({ length: 24 }, (_, h) => localToUtcMs(day, h)), useBack = !!ext?.hasBack(day);
  const chronosOf = ext ? (i) => { const t = tH[F.hr[i]], k = R.keys[F.g[i]]; return useBack ? ext.back(k, t) : ext.live(k, t); } : null;
  let mu = predictAll(R, days, di, trainSel, F, sel, new Set([model]), { envFit: model === 'pooled' ? {} : envFit, fb, dayOfRow: () => day, chronosOf, fbC, fbE, chronosEnv: ceP.on, profileEnv: peP.on, klassikLv: klassikLvOf(prior, day) }).mu.get(model);
  // S2.8: Plan mit derselben Verzerrungskorrektur wie die Veröffentlichung, aus den Prüfungen vor dem Tag
  let bias = null;
  if (BIAS.models.includes(model) && mu) { const tf = typeFactors(prior, model); if (Object.keys(tf).length) { const af = agsFactors(prior, model, tf); bias = { ...tf, ...(Object.keys(af).length ? { ags: af } : {}) }; mu = Float64Array.from(mu, (x, j) => x * biasFactorOf(R.keys[F.g[sel[j]]], tf, af)); } }
  const scopes = new Map(); for (const [sc, d] of aggregateFuture(R, F, mu, fut)) scopes.set(sc, d[day]);
  return { day, model, trainDays, scopes, ...(bias ? { bias } : {}) };
}
/**
 * Reihen des Dashboards. plans: Map Ortstag → planDay-Ergebnis (nur neu gerechnete), live: Map Gebiet → { [Ortstag]: number[24] } (Prognose ab der nächsten
 * vollen Stunde), nowH: erste Stunde der Prognose je Ortstag { [Tag]: ab Stunde }, prev: forecast/series.json des letzten Laufs.
 */
/**
 * S2.1: Faktor von „je volle Stunde“ auf „gezählt“ für Plan, Live-Prognose und Wochenausblick im Verlauf (dort bleibt alles gezählt): mittlere Minuten
 * der Endstunde (obsEnd) aller voll beobachteten Stunden (hourMin ≥ 50) der letzten COUNTED.days Tage vor `day` ÷ 60, für jede Stunde gleich.
 * Bis 6.12.2026 je Stunde h vom letzten Tag mit obsEnd ≥ 50: Welche Stunde 3 Läufe (43–48 Min.) und welche 4 (64–71) zählt, wechselt täglich mit dem
 * Takt; die Regel übersprang die 3-Lauf-Stunden und nahm immer eine 4-Lauf-Stunde → Faktor im Mittel 1,10 statt 1,00, Plan, „Morgen erwartet“ und
 * Wochenausblick gezählt rund 10 % über dem Ist (Deutschland 2.–5.12.: Plan ÷ Ist 1,08–1,14, Modelle je volle Stunde −2 bis −3 %).
 * @param {{ day: string, hourMin?: number[], obsEnd?: number[] }[]} days @param {string} day @param {number} [h] (ohne Wirkung, für Aufrufe je Stunde)
 */
export const COUNTED = Object.freeze({ days: 7 });
export function countedFactor(days, day, h) { // eslint-disable-line no-unused-vars
  let s = 0, n = 0, k = 0;
  for (let i = days.length - 1; i >= 0 && k < COUNTED.days; i--) { const d = days[i]; if (d.day >= day || !Array.isArray(d.obsEnd)) continue; let used = false;
    for (let x = 0; x < 24; x++) if ((d.hourMin?.[x] ?? 60) >= GATES.hourMinObserved) { s += d.obsEnd[x] || 0; n++; used = true; }
    if (used) k++; }
  return n ? s / (60 * n) : 1;
}
export function buildSeries({ days, today, tomorrow, plans, live, liveFrom, prev = null, now, status, active }) {
  const cf = new Map(), toC = (day, arr) => { let f = cf.get(day); if (!f) cf.set(day, f = Array.from({ length: 24 }, (_, h) => countedFactor(days, day, h))); return arr.map((x, h) => (x == null ? x : x * f[h])); };
  const keepFrom = dayOf(now - (SERIES_KEEP_DAYS - 1) * 86400e3), out = { version: 1, generatedAt: new Date(now).toISOString(), tz: ZONE, today, tomorrow, status, active, plans: {}, days: {} };
  const prevDays = prev?.version === 1 ? prev.days || {} : {}, dayBy = new Map(days.map(d => [d.day, d]));
  const dayList = [...new Set([...Object.keys(prevDays), ...plans.keys(), ...days.map(d => d.day), today, tomorrow])].filter(d => d >= keepFrom && d <= tomorrow).sort();
  for (const day of dayList) {
    const old = prevDays[day] || {}, plan = plans.get(day), doc = dayBy.get(day), act = doc ? actualOfDay(doc) : null, entry = {};
    // Gebiete: bereits gespeicherte bleiben (Plan eingefroren), neu geplante Tage wählen nach Größe
    let scopes;
    if (plan && !Object.values(old).some(x => x.p)) {
      scopes = new Set(['DE']); const gs = [];
      for (const [sc, arr] of plan.scopes) { const tot = sum(arr);
        if (sc.startsWith('op:') || sc.startsWith('ty:')) scopes.add(sc); else if (sc.startsWith('ags:') && tot >= SERIES_MIN.ags) scopes.add(sc); else if (sc.startsWith('g:') && tot >= SERIES_MIN.group) gs.push([sc, tot]); }
      for (const [sc] of gs.sort((a, b) => b[1] - a[1]).slice(0, SERIES_MIN.groupMax)) scopes.add(sc);
    } else scopes = new Set(Object.keys(old));
    // ohne Plan (Lernphase, neue Länder): heute und morgen die Gebiete der Live-Prognose, damit Ist und Rest des Tages sichtbar sind (29.11.2026)
    if ((day === tomorrow || day === today) && !scopes.size) for (const sc of live.keys()) { const d = live.get(sc)?.[day]; if (!d) continue; const tot = sum(d);
      if (sc === 'DE' || sc.startsWith('op:') || sc.startsWith('ty:') || (sc.startsWith('ags:') && tot >= SERIES_MIN.ags) || (sc.startsWith('g:') && tot >= SERIES_MIN.group)) scopes.add(sc); }
    for (const sc of scopes) {
      const o = old[sc] || {}, e = {};
      const pn = plan?.scopes.get(sc), p = pn ? toC(day, pn) : o.p ?? null; if (p) e.p = p.map(rv); // neuer Plan je volle Stunde → gezählt; eingefrorene bleiben
      const a = act?.get(sc) ?? (day <= today ? o.a : null); if (a) e.a = a.map(rv);
      const l0 = live.get(sc)?.[day], l = l0 ? toC(day, l0) : null; if (l) { const from = liveFrom[day] ?? 0; e.l = l.map((x, h) => (h >= from ? rv(x) : null)); }
      if (e.p || e.a || e.l) entry[sc] = e;
    }
    if (Object.keys(entry).length) out.days[day] = entry;
    // Herkunft des Plans (Kontrolle im Dashboard): Modell, Trainingstage, Zeitpunkt des Einfrierens; bleibt mit dem Plan stehen
    if (plan) out.plans[day] = { model: plan.model, trainDays: plan.trainDays, at: new Date(now).toISOString(), retro: day < today };
    else if (prev?.plans?.[day] && out.days[day]) out.plans[day] = prev.plans[day];
  }
  return out;
}

const r1 = (x) => Math.round(x * 10) / 10;
const wape = (rows) => { let y = 0, a = 0, m = 0; for (const [yy, mm] of rows) { y += yy; a += Math.abs(yy - mm); m += mm; } return y > 0 ? { wape: a / y, bias: m / y - 1, starts: Math.round(y) } : null; };

/**
 * Prognoselauf. docs: events/<Tag>.json (beliebige Reihenfolge), calendar: calendar.json, weather: weather/<Tag>.json-Dokumente, prevLog: forecast/log.json.
 * Ergebnis { latest, log }: latest = Prognose der nächsten 24 Ortsstunden (Gruppe → Starts je Stunde, Gemeinde-Summen, Modellwahl, Gates),
 * log = Rolling-Origin-Auswertungen je Tag (evals), ausgegebene Prognosen mit Live-Abgleich (issued/live), Verlauf der Modellwahl.
 */
// ext = chronosLookup(chronos.json) aus lib/pulse-chronos.js oder null (ohne Chronos: kein „chronos“, „blend“ = Hybrid)
export function runForecast({ docs, present = null, calendar = null, weather = [], weatherFc = null, breaks = null, incidents = [], curated = [], prevWeekCities = null, prevLog = null, prevSeries = null, now = Date.now(), horizon = 24, minGroupDay = 3, issueEveryMs = 6 * 3600e3, exclude = null, ext = null, pending = [], pendingFrom = null, family = null, pt = null, ein = null, outages = null, ptRisk = null, seed = null }) {
  const days = assignEras((docs || []).filter(d => d?.day && d.groups).map(d => dayFromDoc(d, calendar)).sort((a, b) => (a.day < b.day ? -1 : 1)));
  // Gruppen mit rotem Befund der Ereignis-Ampel (nicht plausibel gezählt) bleiben aus Training und Prognose
  if (exclude?.size) for (const d of days) { const g = {}; for (const [k, v] of Object.entries(d.groups)) if (!exclude.has(k)) g[k] = v; d.groups = g; }
  // S2.8: Strukturbruch je Gruppe (calib.json → breaks: erster Tag mit neuer Zählregel) – Tage davor lernen für diese Gruppe nicht mit (Ist bleibt im Verlauf)
  // Ausfallstunden je Gruppe (outages = { Tag: outageMask(history/<Tag>.json) }): lernen und zählen in der Selbstprüfung nicht mit
  if (outages) for (const d of days) if (outages[d.day]) d.out = outages[d.day];
  let broken = 0; if (breaks) for (const d of days) for (const k of Object.keys(d.groups)) if (breaks[k] && d.day < breaks[k]) { if (d.groups === d.groupsRaw) d.groups = { ...d.groups }; delete d.groups[k]; broken++; }
  const today = dayOf(now), wx = wxLookup(weather);
  let weekCities = null;
  const prev = prevLog?.version === FORECAST_VERSION ? prevLog : null;
  // andere Fassung der Selbstprüfung (EVAL_VERSION): Auswertungen und Lernstand neu aufbauen; ausgegebene Prognosen, Live-Abgleich und Verlauf bleiben
  const evalSame = prev?.evalVersion === EVAL_VERSION;
  const log = { version: FORECAST_VERSION, evalVersion: EVAL_VERSION, evals: keepEvals(prev), issued: { ...(prev?.issued || {}) }, live: { ...(prev?.live || {}) }, liveDropped: prev?.liveDropped || 0, history: [...(prev?.history || [])], activeSince: prev?.activeSince ?? null,
    ptPending: { ...(prev?.ptPending || {}) }, ptScore: { ...(prev?.ptScore || {}) }, einPending: { ...(prev?.einPending || {}) }, einScore: { ...(prev?.einScore || {}) }, gates: { ...(prev?.gates || {}) }, week: { ...(prev?.week || {}) } };
  const ctx = ctxLookup(incidents, curated, { ptRisk }), R = buildRows(days, wx, { ctx });
  const trainDays = new Set(Array.from(R.day)).size;
  // Langzeitgedächtnis (bleibt auch bei neuer Prüffassung): Tage, die das Fenster verlassen haben, übernehmen; Prior für das Fenstermodell
  const pm = prev?.memory?.v === MEMORY.v ? prev.memory : prev?.memory?.v >= 1 && prev.memory.v < MEMORY.v ? { ...prev.memory, days: {} } : null; // ältere Fassung: Fenstertage neu (MEMORY)
  const mem = pm ? memoryResize({ v: MEMORY.v, ...(pm.names ? { names: pm.names } : {}), upto: pm.upto, old: pm.old ? { ...pm.old } : null, days: { ...(pm.days || {}) }, wxDays: { ...(pm.wxDays || {}) }, ...(pm.seed ? { seed: { ...pm.seed } } : {}) }, { drop: pm.v < 6 ? MEMORY.dropV6 : [] }) : emptyMemory();
  if (seed && !mem.seed) { const sd = seedFrom(seed, today); if (sd) mem.seed = sd; } // Länder: Vorwissen aus Deutschland, einmal beim ersten Lauf (lib/pulse-forecast-seed.js)
  if (days.length) memoryMerge(mem, days[0].day);
  const prior = withWxPrior(memoryPrior(mem, today)); // Vorwissen zum Wetter (WX_PRIOR) zusammen mit dem Langzeitgedächtnis
  // Lernstand aus den eigenen Fehlern (log.feedback); fehlt er (erster Lauf, neue Fassung), wird das Fenster neu ausgewertet, damit das lernende
  // Modell sofort Vergleichswerte hat – Tage werden in zeitlicher Reihenfolge bewertet und erst danach in den Lernstand übernommen
  const pfb = evalSame && prev?.feedback?.v === FEEDBACK.v ? prev.feedback : null;
  const fb = pfb ? { ...emptyFeedback(), upto: pfb.upto, days: pfb.days || 0, groups: Object.fromEntries(Object.entries(pfb.groups || {}).map(([k, s]) => [k, [...s]])) } : emptyFeedback();
  // Lernstand der Mischung Chronos/Hybrid: nur fortschreiben, wenn auch der Lernstand von adaptive weiterläuft (sonst beide neu aus dem Fenster)
  const pfbC = pfb && prev?.feedbackC?.v === FEEDBACK.v ? prev.feedbackC : null;
  const fbC = pfbC ? { ...emptyFeedback(), upto: pfbC.upto, days: pfbC.days || 0, groups: Object.fromEntries(Object.entries(pfbC.groups || {}).map(([k, s]) => [k, [...s]])) } : emptyFeedback();
  // Lernstand der Kombination aller Modelle (log.feedbackE, lib/pulse-forecast-ens.js): wie fbC nur mit dem Lernstand von adaptive fortgeschrieben
  const pfbE = pfb ? loadEns(prev?.feedbackE) : null, fbE = pfbE || emptyEns();
  // Rolling Origin: jeder volle, abgeschlossene Tag, der noch nicht ausgewertet ist (ältere Tage ohne Vortraining entfallen von selbst)
  const win = days.map((d, i) => (d.complete && d.day < today ? i : -1)).filter(i => i >= 0).slice(-(GATES.evalWindow + 2));
  const evalIdx = pfb ? win.filter(i => !log.evals[days[i].day]) : win;
  const evOpt = { evalsBefore: log.evals, dayName: (/** @type {number} */ i) => days[i].day, expoBefore: (/** @type {number} */ d) => lastExposure(days, d, { target: days[d].cls }), days, mem, prior, ext, wxTest: weatherFc ? wxLookup(weatherFc) : null };
  // Kombination neu (erster Lauf mit ens, 21.11.2026): die schon ausgewerteten Tage des Fensters noch einmal nur für ens und mittel prüfen, in zeitlicher
  // Reihenfolge – die übrigen Wertungen dieser Tage bleiben, wie sie sind (Lernphase)
  if (pfb && !pfbE) {
    const old = win.filter(i => log.evals[days[i].day] && !evalIdx.includes(i)), evE = evaluateDays(R, old, { ...evOpt, fbE });
    for (const [di, e] of Object.entries(evE)) { const rec = log.evals[days[+di].day]; if (rec?.models) for (const m of [...ENSEMBLE, 'ensK']) if (e.models[m]) rec.models[m] = e.models[m]; }
  }
  // Kombination ohne KI neu (28.11.2026): die schon geprüften Tage einmal mit einem Lernstand nur aus dem Fenster nachrechnen (in zeitlicher Folge,
  // nur ensK und klassik übernommen; der Lernstand von ens bleibt unberührt)
  else if (pfb && !prev?.klassikV) {
    const old = win.filter(i => log.evals[days[i].day] && !evalIdx.includes(i)), evK = evaluateDays(R, old, { ...evOpt, fbE: emptyEns() });
    for (const [di, e] of Object.entries(evK)) { const rec = log.evals[days[+di].day]; if (rec?.models) for (const m of ['ensK', 'klassik']) if (e.models[m]) rec.models[m] = e.models[m]; }
  }
  log.klassikV = 1;
  // Schatten Chronos mit Einflüssen (27.11.2026): die schon ausgewerteten Tage einmal nachprüfen, nur dieses Modell (ohne Lernstände, ändert nichts sonst)
  if (pfb && ext && !prev?.chronosEnvV) {
    const old = win.filter(i => log.evals[days[i].day] && !evalIdx.includes(i)), evC = evaluateDays(R, old, evOpt);
    for (const [di, e] of Object.entries(evC)) { const rec = log.evals[days[+di].day]; if (rec?.models && e.models.chronosEnv) rec.models.chronosEnv = e.models.chronosEnv; }
  }
  log.chronosEnvV = ext ? 1 : prev?.chronosEnvV ?? null;
  // Schatten Profil mit Einflüssen (2.12.2026): ebenso einmal für die schon ausgewerteten Tage, damit der Vergleich nicht erst neu anläuft
  if (pfb && !prev?.profileEnvV) { const old = win.filter(i => log.evals[days[i].day] && !evalIdx.includes(i)), evP = evaluateDays(R, old, evOpt);
    for (const [di, e] of Object.entries(evP)) { const rec = log.evals[days[+di].day]; if (rec?.models && e.models.profileEnv) rec.models.profileEnv = e.models.profileEnv; } }
  log.profileEnvV = 1;
  const ev = evaluateDays(R, evalIdx, { ...evOpt, fb, fbC, fbE });
  for (const [di, e] of Object.entries(ev)) {
    const test = []; for (let i = 0; i < R.n; i++) if (R.day[i] === +di) test.push(i);
    const mk = e.mask; e.models.naive = scoreDay(R, test, predictNaive(R, test, +di), 1, { split: true, mask: mk }); delete e.mask; delete e.maskWeek;
    const wk = days.findIndex(x => x.day === shiftDay(days[+di].day, -7)); if (wk >= 0) e.models.week = scoreDay(R, test, predictLag(R, test, wk), 1, { split: true, mask: mk }); // gleicher Wochentag der Vorwoche (fair mit derselben Maske, S2.2)
    log.evals[days[+di].day] = { trainDays: e.trainDays, wxGate: e.wxGate, ...(e.wxFc != null ? { wxFc: e.wxFc } : {}), ...(e.env ? { env: e.env } : {}), ...(e.expoErr != null ? { expoErr: e.expoErr } : {}), ...(e.expoErrAlt ? { expoErrAlt: e.expoErrAlt } : {}), models: e.models };
  }
  for (const d of Object.keys(log.evals).sort().slice(0, -21)) delete log.evals[d];
  // je Gemeinde nur so lange, wie die Korrektur sie liest (log.json bleibt klein)
  for (const d of Object.keys(log.evals).sort().slice(0, -(BIAS.days + 3))) for (const r of Object.values(log.evals[d]?.models || {})) delete r.byAgsType;
  log.feedback = compactFeedback(fb); log.feedbackC = compactFeedback(fbC); log.feedbackE = compactEns(fbE);
  const all = Array.from({ length: R.n }, (_, i) => i);
  // neue vollständige Tage ins Gedächtnis (Beiträge aus einem Fenstermodell mit allen Wirkungen, die Daten haben; nur Zeilen mit Wetter, sofern vorhanden)
  {
    const withW = all.filter(i => R.hasW[i]), selM = withW.length ? withW : all, hasRows = new Set(selM.map(i => R.day[i]));
    const fresh = days.map((d, i) => (d.complete && d.day < today && !mem.days[d.day] && !(mem.old && d.day <= mem.old.at) && hasRows.has(i) ? i : -1)).filter(i => i >= 0);
    if (fresh.length) { const ctxAny = CTX_KEYS.map((_, k) => k).filter(k => selM.some(i => R.c[k][i])), mM = fitPooled(R, selM, { weather: withW.length > 0, ctx: ctxAny, prior }); memoryAddDays(mem, R, mM, selM, fresh, (i) => days[i].day); }
  }
  log.memory = compactMemory(mem);
  // Abgleich ausgegebener Prognosen (Live-Abgleich): bewertet, sobald die 24 Stunden vorbei sind (3 Stunden Puffer) und mindestens
  // GATES.liveMinHours davon beobachtet sind; Stunden ohne Beobachtung zählen nicht (bis 6.11.2026 mussten alle 24 beobachtet sein – nie bewertet).
  // Seit 6.11.2026 abends (v 2): alle Kandidaten als Schattenprognose (rec.shadow) und zwei faire Vergleichswerte – „wie gestern“ = letzte gleiche
  // Stunde, die zum Zeitpunkt der Ausgabe schon vorbei war (vorher: der Vortag des Zieltags, auch wenn er bei Ausgabe noch nicht vorlag), und gleicher
  // Wochentag der Vorwoche (fehlt er, gilt „wie gestern“). Alle Vergleiche über dieselben Stunden (beobachtet, mit Vergleichswert). Dazu Spitzen
  // (Deutschland-Summe und je Anbieter) und die Trefferquote des 80-%-Bands der veröffentlichten Prognose. lead = Abweichung der Summe je Vorlaufstunde.
  const dayBy = new Map(days.map(d => [d.day, d]));
  const actualOp = (day, h) => { const d = dayBy.get(day); if (!d || !(d.hourMin[h] >= GATES.hourMinObserved)) return null; const m = new Map(); for (const [k, g] of Object.entries(d.groups)) { const op = k.split('|')[1]; m.set(op, (m.get(op) || 0) + (g.start?.[h] || 0)); } return m; };
  // Anbieter mit Ausfallstunde (d.out) zählen in dieser Stunde nicht: Prognose und Ist fallen beide weg (24.11.2026)
  const outOp = (day, h) => { const o = dayBy.get(day)?.out; if (!o) return null; const s = new Set(); for (const [k, m] of Object.entries(o)) if ((m >> h) & 1) s.add(k.split('|')[1]); return s.size ? s : null; };
  let conf = prev?.conformal?.v === CONFORMAL.v ? prev.conformal : emptyConformal();
  for (const [at, rec] of Object.entries(log.issued)) {
    const endAt = rec.local?.length ? localToUtcMs(rec.local.at(-1)[0], rec.local.at(-1)[1]) + 3600e3 : Infinity;
    if (now < endAt + 3 * 3600e3) continue;
    const ops = Object.keys(rec.byOp || {}), comps = { [rec.model]: rec.byOp, ...(rec.shadow || {}) };
    const rows = [], rowsTot = [], lead = [], C = Object.fromEntries([...Object.keys(comps), 'naive', 'week'].map(m => [m, []])), pk = Object.fromEntries(Object.keys(C).map(m => [m, { de: { a: new Map(), f: new Map() }, ops: new Map() }]));
    let hours = 0, inside = 0, nBand = 0, hoursC = 0, pin = 0, pinY = 0; const kB = rec.kBand || conf.k, miss = CONFORMAL.bands.map(() => [0, 0]);
    for (let i = 0; i < rec.local.length; i++) {
      const [day, h] = rec.local[i], a = actualOp(day, h); if (!a) { lead.push(null); continue; }
      hours++;
      // Vergleichswerte, die bei Ausgabe bekannt waren
      let nv = null; for (let k = 1; k <= 7 && !nv; k++) { const pd = shiftDay(day, -k); if (localToUtcMs(pd, h) + 3600e3 <= +at) nv = actualOp(pd, h); }
      const wv = actualOp(shiftDay(day, -7), h) || nv, oo = outOp(day, h), opsH = oo ? ops.filter(op => !oo.has(op)) : ops;
      let tot = 0, totM = 0;
      for (const op of opsH) { const y = a.get(op) || 0, f = rec.byOp[op][i]; rows.push([y, f]); tot += y; totM += f;
        const b = bandIx(h), wq = rec.bandQ?.[op]?.[i], [lo, hi] = wq ? bandOfQ(f, wq, kB[b] ?? 1) : bandOf80(f, rec.phi || 1, kB[b] ?? 1); nBand++; const ok = y >= lo && y <= hi; if (ok) inside++; miss[b][0] += ok ? 0 : 1; miss[b][1]++;
        pin += pinball(0.1, y, lo) + pinball(0.9, y, hi); pinY += y; }
      rowsTot.push([tot, totM]); lead.push(tot > 0 ? +(Math.abs(tot - totM) / tot).toFixed(3) : null);
      if (!nv) continue;
      hoursC++;
      const val = (m, op) => (m === 'naive' ? nv.get(op) || 0 : m === 'week' ? wv.get(op) || 0 : comps[m]?.[op]?.[i] ?? 0);
      for (const m of Object.keys(C)) for (const op of opsH) {
        const y = a.get(op) || 0, f = val(m, op); C[m].push([y, f]);
        const P = pk[m], o = P.ops.get(op) || (P.ops.set(op, { a: new Map(), f: new Map() }), P.ops.get(op));
        for (const x of [P.de, o]) { x.a.set(i, (x.a.get(i) || 0) + y); x.f.set(i, (x.f.get(i) || 0) + f); }
      }
    }
    if (hours >= GATES.liveMinHours) {
      const s0 = wape(rows), t = wape(rowsTot), W = (m) => (C[m].length ? wape(C[m]) : null), nW = W('naive'), wW = W('week'), mW = W(rec.model);
      const models = Object.fromEntries(Object.keys(C).map(m => { const w = W(m), p = peakScore([pk[m].de, ...pk[m].ops.values()], { minHours: PEAK.minHoursLive }); return [m, { w: w && +w.wape.toFixed(4), ...(p ? { peak: p } : {}) }]; }));
      log.live[at] = { v: 2, model: rec.model, from: rec.from, hours, hoursC, wapeOpH: s0 && +s0.wape.toFixed(4), bias: s0 && +s0.bias.toFixed(4), wapeTotalH: t && +t.wape.toFixed(4),
        naiveOpH: nW && +nW.wape.toFixed(4), wapeOpHn: mW && +mW.wape.toFixed(4), weekOpH: wW && +wW.wape.toFixed(4), skill: mW && nW && nW.wape > 0 ? +(1 - mW.wape / nW.wape).toFixed(3) : null,
        cover80: nBand ? +(inside / nBand).toFixed(3) : null, pinball: pinY > 0 ? +(pin / pinY).toFixed(4) : null, kBand: kB, peak: models[rec.model]?.peak ?? null, models, starts: s0?.starts ?? 0, lead, ...(rec.ext ? { ext: rec.ext } : {}) };
      conf = conformalUpdate(conf, miss); // S2.7: Band nachführen
    } else log.liveDropped++; // zu wenige beobachtete Stunden: nicht bewertbar
    delete log.issued[at];
  }
  for (const k of Object.keys(log.live).sort().slice(0, -60)) delete log.live[k];
  log.conformal = conf;
  // Störungskorrektur gezielt (16.11.2026): je gestörter Gemeinde nur die Stunden, in denen sie wirkt – Fehler ohne und mit Korrektur (log.ptScore)
  { const actualAgs = (day, h, ags) => { const d = dayBy.get(day); if (!d || !(d.hourMin[h] >= GATES.hourMinObserved)) return null; let y = 0; for (const [k, g] of Object.entries(d.groups)) if (k.startsWith(`${ags}|`)) y += g.start?.[h] || 0; return y; };
    for (const [at, rec] of Object.entries(log.ptPending)) { if (now < +at + (PTADJ.maxLeadH + 3) * 3600e3) continue; ptScoreAdd(log.ptScore, rec, actualAgs); delete log.ptPending[at]; }
    for (const d of Object.keys(log.ptScore).sort().slice(0, -CORR_GATE.stoerung.keepDays)) delete log.ptScore[d];
    // v 2: Vormerkungen vor dem behobenen Vergleich über den Fahrplanwechsel (11.12.2026, erster Lauf: 104 Städte) nicht bewerten
    for (const [at, rec] of Object.entries(log.einPending)) { if (rec.v !== 2) { delete log.einPending[at]; continue; } if (now < +at + ((rec.local?.length || 0) + 3) * 3600e3) continue; ptScoreAdd(log.einScore, rec, actualAgs, /** @type {any} */ (EINADJ)); delete log.einPending[at]; }
    for (const d of Object.keys(log.einScore).sort().slice(0, -CORR_GATE.einschr.keepDays)) delete log.einScore[d]; }
  // Freigabe: Korrekturen wirken erst, wenn sie im Live-Abgleich nachweislich besser sind (CORR_GATE); Stand bleibt in log.gates
  log.gates = { nowcast: corrGate(nowcastUnits(log.live), CORR_GATE.nowcast, log.gates.nowcast, { now }),
    stoerung: corrGate(ptUnits(log.ptScore), CORR_GATE.stoerung, log.gates.stoerung, { now, ready: !!pt?.until && today >= pt.until }),
    einschr: corrGate(ptUnits(log.einScore), CORR_GATE.einschr, log.gates.einschr, { now }) };
  const prevActive = [...(prev?.history || [])].reverse().find(h => h.active)?.active ?? null;
  // S2.3: seit wann das aktive Modell gilt (log.activeSince, ab 13.11.2026 mitgeschrieben) – höchstens ein Wechsel je DECIDE.minSwitchDays
  const switchedAt = prev?.activeSince?.model && prev.activeSince.model === prevActive ? Date.parse(prev.activeSince.at) : null;
  const ce = chronosEnvChoice(log.evals), pe = profileEnvChoice(log.evals); // Chronos/Profil mit Einflüssen nur, solange der Schatten nicht schlechter ist (CHRONOS_ENV)
  let choice = chooseModel(evalsForChoice(log.evals, ce, pe), { trainDays, live: log.live, prevActive, switchedAt, nowMs: now }); const fbw = feedbackWeights(fb);
  // ohne Chronos-Lauf (fehlt, zu alt oder KI abgeschaltet, data/prognose-optionen.json): statt chronos, blend oder ens die beste Prognose ohne KI
  const chronosNow = !!ext?.usable((Math.floor(now / 3600e3) + 1) * 3600e3), aiFree = aiFreeChoice(log.evals, choice.active);
  if (!chronosNow && ['chronos', 'blend', 'ens'].includes(choice.active) && aiFree) choice = { ...choice, active: aiFree.model, reason: `${choice.reason}; ohne Chronos-Lauf rechnet die beste Prognose ohne KI: ${aiFree.model}`, why: { ...(choice.why || {}), model: aiFree.model, noAi: choice.active } };
  // S2.6: E-Roller und Carsharing erst ab MIN_VOLUME Fahrtbeginnen je Tag (Mittel der letzten 7 vollständigen Tage, gezählt); darunter wird die
  // Vorwoche veröffentlicht (gleicher Wochentag, als Vergleichswert ausgewiesen) oder – ohne Vorwoche – nichts
  const volume = volumeOf(days), small = family && MIN_VOLUME[family] != null && volume != null && volume < MIN_VOLUME[family];
  if (small) { const hasWeek = days.some(d => d.day === shiftDay(today, -7)) || days.some(d => d.day === shiftDay(today, -6));
    choice = { ...choice, active: hasWeek ? 'week' : null, status: 'small', reason: `zu wenig Volumen: ${Math.round(volume)} Fahrtbeginne je Tag (Mittel 7 Tage, nötig ${MIN_VOLUME[family]}) – ${hasWeek ? 'veröffentlicht wird die Vorwoche' : 'keine Prognose'}`, why: { small: true, volume: Math.round(volume), min: MIN_VOLUME[family] } }; }
  const env = envOf(R, all, mem, prior), gate = env.gate;
  // Lernphase (30.11.2026, Felix): vorläufig das gepoolte Modell mit allen schon gelernten Einflüssen (Datenschwellen erreicht), nicht ohne sie
  if (choice.status === 'learning' && choice.active === 'pooled' && env.on) choice = { ...choice, active: 'pooledWx', reason: `${choice.reason}; mit den schon gelernten Einflüssen (pooledWx)` };
  const usesEnv = !!choice.active && choice.active !== 'pooled' && env.on && !(choice.active === 'chronos' && !ce.on) && !(choice.active === 'profile' && !pe.on); // seit 27.11.2026 auch Chronos, blend, ens, seit 2.12.2026 Profil (envRelFactor); nicht, wenn der Schatten dagegen spricht
  const useWx = usesEnv && env.weather, envFit = env.on ? { weather: env.weather, ctx: env.ctx, prior } : {};
  const incSum = { days: incidents.filter(d => d?.ags).length, warnAt: incidents.map(d => d?.sources?.warn?.at).filter(Boolean).sort().at(-1) ?? null, roadAt: incidents.map(d => d?.sources?.road?.at).filter(Boolean).sort().at(-1) ?? null, curated: curated.length,
    upcoming: curated.filter(e => String(e.bis ?? e.von).slice(0, 10) >= today).sort((a, b) => (String(a.von) < String(b.von) ? -1 : String(a.von) > String(b.von) ? 1 : 0)).slice(0, UPCOMING_MAX).map(e => ({ art: e.art, von: e.von, bis: e.bis ?? e.von, gebiet: e.gebiet, titel: e.titel ?? null, quelle: e.quelle })) };
  const support = Object.fromEntries(CTX_KEYS.map(/** @returns {[string, any]} */ (k, j) => { let n = 0; const ds = new Set(); for (const i of all) if (R.c[j][i]) { n++; ds.add(R.day[i]); } return [k, { rows: n, days: ds.size, memRows: Math.round(prior?.n?.[3 + j] || 0), memDays: +(prior?.dk?.[3 + j] || 0).toFixed(1) }]; }));
  // zurückgehaltene Einträge (Lernphase: Veranstaltungen, Sport, Volksfeste erst ab pendingFrom): nur zählen, wie viele Gemeinde-Stunden sie
  // im Training kennzeichnen würden – fließt nicht ins Modell, zeigt im Dashboard „erfasst, wirkt ab …“
  if (pending?.length) {
    const pc = ctxLookup([], pending), agsOf = R.keys.map(k => k.split('|')[0]), pn = CTX_KEYS.map(() => 0), pd = CTX_KEYS.map(() => new Set());
    for (const i of all) { const x = pc(agsOf[R.g[i]], days[R.day[i]].day, R.hr[i]); for (let j = 0; j < NCTX; j++) if (x[j]) { pn[j]++; pd[j].add(R.day[i]); } }
    CTX_KEYS.forEach((k, j) => { if (pn[j]) support[k].pending = { rows: pn[j], days: pd[j].size }; });
  }
  /** @type {any} */ const out = { version: FORECAST_VERSION, generatedAt: new Date(now).toISOString(), status: trainDays < GATES.minTrainDays ? 'insufficient' : choice.status, active: trainDays < GATES.minTrainDays ? null : (choice.active === 'pooledWx' && !env.on ? 'pooled' : choice.active), reason: choice.reason, scores: choice.scores, evalDays: choice.evalDays, trainDays,
    volume: volume == null ? null : Math.round(volume), ...(small ? { minVolume: MIN_VOLUME[family] } : {}),
    excluded: exclude?.size || 0, gates: { ...GATES }, weather: { gate, used: useWx, source: weather.length ? weather[0].source ?? null : null },
    env: { keys: CTX_KEYS, ready: env.ctx.map(k => CTX_KEYS[k]), active: usesEnv ? env.ctx.map(k => CTX_KEYS[k]) : [], support, sources: incSum, ...(pending?.length && pendingFrom ? { pendingFrom } : {}) }, memory: null,
    band: { level: CONFORMAL.target, z: Z80, k: conf.k, bands: CONFORMAL.bands, n: conf.n, source: 'poisson' }, // S2.7: Band je Stunde = k[Band(h)] · z · √(φ·μ) + 0,5; bei Chronos/Mischung aus den Quantilen (source 'chronos')
    decision: { rule: { ...DECIDE, dm: { ...DM } }, live: choice.live || null, combined: choice.combined || null, why: choice.why || null, dm: choice.dm || null },
    learn: fb.upto ? learnSummary(fb, fbw) : null,
    blend: { activeFrom: new Date(BLEND.activeFrom).toISOString(), chronos: ext ? { at: ext.at, model: ext.model, backDays: ext.backDays } : null, learn: fbC.upto ? learnSummary(fbC, feedbackWeights(fbC)) : null },
    ens: ensSummary(fbE),
    horizon: null, totals: null, groups: {}, municipalities: {} };
  // seit wann jeder Einfluss im Algorithmus greift (27.11.2026): bleibt, solange er greift; neu = dieser Lauf (Anzeige „greift seit …“)
  log.envSince = Object.fromEntries([...out.env.active, ...(useWx ? ['weather'] : [])].map(k => [k, prev?.envSince?.[k] ?? out.generatedAt])); out.env.since = log.envSince;
  // Chronos mit und ohne Einflüsse über dieselben reifen Tage der Selbstprüfung (Schatten chronosEnv); on = Faktor im Betrieb, decided ab CHRONOS_ENV.minDays
  out.env.chronos = ce.days ? ce : null; out.env.profile = pe.days ? pe : null; // Profil mit und ohne Einflüsse (Schatten profileEnv, seit 2.12.2026)
  out.aiFree = aiFree ? { ...aiFree, chronos: chronosNow } : null; // Prognose ohne KI: bestes Modell, Selbstprüfung gegen das gewählte (Format 1.13)
  const tomorrow = dayOf(localToUtcMs(today, 12) + 24 * 3600e3);
  let live = new Map(); const liveFrom = {}; let portable = null, ncR = null, ncNow = null, ptNow = null, einNow = null, einF = new Map(), einP = /** @type {any} */ (EINADJ); const corrections = [];
  if (out.active) {
    // Horizont: ab der nächsten vollen Stunde mindestens 24 Ortsstunden, danach bis zum Ende von morgen (Dashboard); die Felder von latest.json
    // (totals, groups, municipalities, horizon) behalten ihre 24 Stunden
    const t0 = (Math.floor(now / 3600e3) + 1) * 3600e3, fut = [];
    const clsCache = new Map();
    for (let k = 0; k < 60; k++) {
      const t = t0 + k * 3600e3, day = dayOf(t); if (k >= horizon && day > tomorrow) break;
      const rec = clsCache.get(day) ?? (clsCache.set(day, dayFromDoc({ day, runs: [], groups: {} }, calendar)), clsCache.get(day)); fut.push({ day, h: hourOf(t), cls: rec.cls, t });
    }
    const HL = fut.length; for (const f of fut) if (liveFrom[f.day] == null) liveFrom[f.day] = f.h;
    // erwartete Fahrzeugstunden: zuletzt beobachteter Wert derselben Stunde je Gruppe
    const last = lastExposure(days), byDay = new Map(), expo = (k, h, f) => { let m = byDay.get(f.day); if (!m) byDay.set(f.day, m = lastExposure(days, days.length, { target: f.cls })); return m.get(k)?.[h] ?? 0; };
    const F = buildFuture(R, fut, expo, wx, ctx), sel = Array.from({ length: F.n }, (_, i) => i);
    // Ausgabe fällig? Dann alle Kandidaten mitrechnen (Schattenprognosen für den Live-Abgleich)
    const lastIssued = Math.max(0, ...Object.keys(log.issued).map(Number)), issuing = now - lastIssued >= issueEveryMs;
    const chronosOn = !!ext?.usable(t0), chronosOf = chronosOn ? (i) => ext.live(R.keys[F.g[i]], fut[F.fh[i]].t) : null;
    const cands = [...MODELS.filter(m => (m !== 'pooledWx' || env.on) && (m !== 'blend' || chronosOn)), ...(chronosOn ? SHADOW_ONLY : []), ...ENSEMBLE], want = new Set([out.active, ...(issuing ? cands : [])]);
    const PA = predictAll(R, days, days.length, all, F, sel, want, { envFit, fb, dayOfRow: (i) => fut[F.fh[i]].day, chronosOf, fbC, fbE, chronosEnv: ce.on, profileEnv: pe.on, klassikLv: klassikLvOf(log.evals) });
    try { portable = portableModel(PA.fitted(), R, { family: family || 'micro', now, trainDays: out.trainDays, active: out.active, days: days.map(d => d.day) }); } catch { portable = null; }
    // S2.8: Verzerrung je Art korrigieren (je Modell aus dessen Selbstprüfung; Vergleichswerte bleiben roh)
    const biasCorr = {}, biasFn = {};
    for (const [m, arr] of PA.mu) { if (!BIAS.models.includes(m)) continue; const tf = typeFactors(log.evals, m); if (!Object.keys(tf).length) continue; const af = agsFactors(log.evals, m, tf);
      biasCorr[m] = { ...tf, ...(Object.keys(af).length ? { ags: af } : {}) }; biasFn[m] = (key) => biasFactorOf(key, tf, af);
      PA.mu.set(m, Float64Array.from(arr, (x, j) => x * biasFactorOf(R.keys[F.g[sel[j]]], tf, af))); }
    out.biasCorr = Object.keys(biasCorr).length ? biasCorr : null; out.breaks = broken;
    let mu = PA.mu.get(out.active), phi = PA.phi(out.active);
    out.phi = +phi.toFixed(2);
    // Korrekturen (CORR_GATE): Tageskorrektur je Gruppe aus den beobachteten Stunden von heute (NOWCAST), Störungskorrektur für gerade gestörte
    // Gemeinden (PTADJ). Immer berechnet und angezeigt, in die veröffentlichte Prognose (muPub) nur mit Freigabe; byOp (Live-Abgleich der Modelle) bleibt roh.
    const keyOf = (j) => R.keys[F.g[sel[j]]], agsOf = (j) => keyOf(j).split('|')[0], leadOf = (j) => F.fh[sel[j]];
    const tRec = dayBy.get(today), nh = fut[0].day === today && NOWCAST.models.includes(out.active) ? nowcastWindow(tRec?.hourMin, fut[0].h) : null;
    if (nh) {
      const Fp = buildFuture(R, nh.map(h => ({ day: today, h, cls: fut[0].cls, t: localToUtcMs(today, h) })), expo, wx, ctx), selP = Array.from({ length: Fp.n }, (_, i) => i);
      const muP = predictAll(R, days, days.length, all, Fp, selP, new Set([out.active]), { envFit, fb, dayOfRow: () => today, fbC, fbE, chronosEnv: ce.on, profileEnv: pe.on, klassikLv: klassikLvOf(log.evals, today) }).mu.get(out.active), bf = biasFn[out.active], pred = new Map(), obs = new Map();
      selP.forEach((i, j) => { const key = R.keys[Fp.g[i]]; pred.set(key, (pred.get(key) || 0) + muP[j] * (bf ? bf(key) : 1)); obs.set(key, (obs.get(key) || 0) + (tRec.groups[key]?.start?.[Fp.hr[i]] || 0)); });
      ncR = nowcastRatios(obs, pred); const so = sum([...obs.values()]), sp = sum([...pred.values()]); ncNow = { hours: nh, groups: ncR.size, ratio: sp > 0 ? +(so / sp).toFixed(3) : null };
    }
    let muPub = mu;
    if (log.gates.nowcast?.on && ncR?.size) { muPub = nowcastApply(muPub, keyOf, leadOf, ncR); corrections.push('nowcast'); }
    const ptF = fut[0].day === today ? ptFactors(pt) : new Map();
    if (ptF.size) { // je gestörter Gemeinde: Faktor und Prognose (ohne Störungskorrektur) der Stunden, in denen sie wirkt – für Anzeige und gezielten Abgleich
      const L0 = Math.min(PTADJ.maxLeadH, fut.length), c = {}; for (const [a, f] of ptF) c[a] = [+f.toFixed(3), ...new Array(L0).fill(0)];
      sel.forEach((i, j) => { const k = F.fh[i]; if (k >= L0) return; const r = c[agsOf(j)]; if (r) r[1 + k] += muPub[j]; });
      for (const r of Object.values(c)) for (let k = 1; k < r.length; k++) r[k] = r1(r[k]);
      ptNow = { from: t0, local: fut.slice(0, L0).map(f => [f.day, f.h]), c };
      if (!log.ptPending[t0]) log.ptPending[t0] = { local: ptNow.local, c };
      if (log.gates.stoerung?.on) { muPub = ptApply(muPub, agsOf, leadOf, ptF); corrections.push('stoerung'); }
    }
    // angekündigte Einschränkung (ÖPNV-6b): nur die Stunden bis Tagesende; Prognose ohne Korrektur je Vorlauf für den gezielten Abgleich (log.einPending)
    einF = fut[0].day === today ? einFactors(ein, pt, today) : new Map();
    if (einF.size) {
      const L0 = Math.min(EINADJ.maxLeadH, fut.filter(f => f.day === today).length); einP = { ...EINADJ, maxLeadH: L0 };
      const c = {}; for (const [a, f] of einF) c[a] = [+f.toFixed(3), ...new Array(L0).fill(0)];
      sel.forEach((i, j) => { const k = F.fh[i]; if (k >= L0) return; const r = c[agsOf(j)]; if (r) r[1 + k] += muPub[j]; });
      for (const r of Object.values(c)) for (let k = 1; k < r.length; k++) r[k] = r1(r[k]);
      einNow = { from: t0, local: fut.slice(0, L0).map(f => [f.day, f.h]), c }; if (L0 && !log.einPending[t0]) log.einPending[t0] = { v: 2, local: einNow.local, c };
      if (log.gates.einschr?.on) { muPub = ptApply(muPub, agsOf, leadOf, einF, einP); corrections.push('einschr'); }
    }
    live = aggregateFuture(R, F, muPub, fut);
    const total = new Array(HL).fill(0), byGroup = new Map(), byMuni = new Map(), byOp = new Map();
    sel.forEach((i, j) => {
      const key = R.keys[F.g[i]], fi = F.fh[i], v = muPub[j]; total[fi] += v;
      let a = byGroup.get(key); if (!a) byGroup.set(key, a = new Array(HL).fill(0)); a[fi] += v;
      const ags = key.split('|')[0], op = key.split('|')[1]; let b = byMuni.get(ags); if (!b) byMuni.set(ags, b = new Array(HL).fill(0)); b[fi] += v;
      let c = byOp.get(op); if (!c) byOp.set(op, c = new Array(HL).fill(0)); c[fi] += mu[j];
    });
    out.horizon = { from: t0, hours: horizon, local: fut.slice(0, horizon).map(f => [f.day, f.h]), hoursLong: HL, tomorrow };
    out.totals = total.slice(0, horizon).map(r1);
    for (const [k, a0] of byGroup) { const a = a0.slice(0, horizon); if (a.reduce((x, y) => x + y, 0) >= minGroupDay) { const fleet = sum(Array.from({ length: 24 }, (_, h) => last.get(k)?.[h] || 0)) / 24, st = a.reduce((x, y) => x + y, 0); out.groups[k] = { start: a.map(r1), fleet: r1(fleet), perVeh: fleet >= 1 ? +(st / fleet).toFixed(2) : null }; } }
    for (const [k, a] of byMuni) out.municipalities[k] = a.slice(0, horizon).map(r1);
    // Wochenausblick (1.12.2026): Tagessummen für morgen bis +WEEK.days, Modell ohne KI (gepoolt mit Wetter und Umgebung, sonst gepoolt), mit der
    // Wettervorhersage bis +7 Tage (Phase kalender-wetter) und angekündigten Ereignissen; morgen aus der Live-Prognose, die Tage danach auf deren Niveau
    // gebracht (Faktor morgen Live ÷ morgen Wochenmodell je Gebiet, begrenzt auf WEEK.calib). Gebiete: DE, Anbieter, Art, Gemeinden ab WEEK.minAgs/Woche.
    // zu wenig Volumen (status small): veröffentlicht wird die Vorwoche, also auch kein Wochenausblick aus dem Modell
    if (out.status === 'small') out.week = null; else try {
      const wm = env.on ? 'pooledWx' : 'pooled', wd = Array.from({ length: WEEK.days }, (_, k) => dayOf(localToUtcMs(today, 12) + (k + 1) * 86400e3)), futW = [];
      for (const day of wd) { const rec = clsCache.get(day) ?? (clsCache.set(day, dayFromDoc({ day, runs: [], groups: {} }, calendar)), clsCache.get(day)); for (let h = 0; h < 24; h++) futW.push({ day, h, cls: rec.cls, t: localToUtcMs(day, h) }); }
      const FW = buildFuture(R, futW, expo, wx, ctx), selW = Array.from({ length: FW.n }, (_, i) => i), bfW = biasFn[wm];
      const muW = predictAll(R, days, days.length, all, FW, selW, new Set([wm]), { envFit: wm === 'pooled' ? {} : envFit, fb, dayOfRow: (i) => futW[FW.fh[i]].day, fbC, fbE, chronosEnv: false, klassikLv: null }).mu.get(wm);
      const acc = new Map(), add = (sc, di, v) => { let a = acc.get(sc); if (!a) acc.set(sc, a = new Array(WEEK.days).fill(0)); a[di] += v; };
      // gezählt wie die Stundenreihen (buildSeries: × countedFactor), damit morgen der Kopfzahl „Morgen erwartet“ (series l) entspricht
      const cfW = new Map(), cfOf = (day, h) => { let f = cfW.get(day); if (!f) cfW.set(day, f = Array.from({ length: 24 }, (_, x) => countedFactor(days, day, x))); return f[h]; };
      selW.forEach((i, j) => { const key = R.keys[FW.g[i]], [ags, op, ty] = key.split('|'), di = Math.floor(FW.fh[i] / 24), fw = futW[FW.fh[i]], v = muW[j] * (bfW ? bfW(key) : 1) * cfOf(fw.day, fw.h); for (const sc of ['DE', `op:${op}`, `ty:${ty}`, `ags:${ags}`]) add(sc, di, v); });
      const liveT = new Map(); sel.forEach((i, j) => { const f = fut[F.fh[i]]; if (f.day !== tomorrow) return; const [ags, op, ty] = R.keys[F.g[i]].split('|'), v = muPub[j] * cfOf(f.day, f.h); for (const sc of ['DE', `op:${op}`, `ty:${ty}`, `ags:${ags}`]) liveT.set(sc, (liveT.get(sc) || 0) + v); });
      const fit = (sc, a) => { const lt = liveT.get(sc), k = lt > 0 && a[0] > 0 ? Math.min(WEEK.calib[1], Math.max(WEEK.calib[0], lt / a[0])) : 1; return a.map((x, di) => Math.round(di === 0 && lt > 0 ? lt : x * k)); };
      const pick = (pre) => Object.fromEntries([...acc].filter(([sc, a]) => sc.startsWith(pre) && (pre !== 'ags:' || sum(a) >= WEEK.minAgs)).map(([sc, a]) => [sc.slice(pre.length), fit(sc, a)]));
      out.week = { model: wm, days: wd, cls: wd.map(d => clsCache.get(d)?.cls?.('') ?? null), DE: fit('DE', acc.get('DE') || new Array(WEEK.days).fill(0)), op: pick('op:'), ty: pick('ty:'), ags: pick('ags:') };
      // Familie zu klein (Mopeds 9.12.2026, status small): das Wochenmodell lieferte NaN, im JSON null gegen das Schema – dann kein Ausblick
      if (!out.week.DE.every(Number.isFinite)) throw new Error('Wochenausblick ohne Zahlen');
      // Treffsicherheit je Vorlauf (lib/pulse-forecast-week.js): Morgenstand je Tag festhalten, gegen vollständige Tage prüfen
      // Fahrzeugstunden, mit denen der Ausblick rechnet (je volle Stunde), und die beobachteten: Tage mit Datenausfall zählen nicht (WEEK_ACC.fleetTol)
      const vhW = new Array(WEEK.days).fill(0), keySet = new Set(R.keys); selW.forEach(i => { vhW[Math.floor(FW.fh[i] / 24)] += FW.e[i] / FW.f[i]; }); // Fahrzeugstunden ohne Feiertagsfaktor
      // je Gemeinde (30.12.2026, Trefferquote je Stadt): erwartete und beobachtete Fahrzeugstunden
      const vhWA = /** @type {Record<string, number[]>} */ ({}); selW.forEach(i => { const a = R.keys[FW.g[i]].split('|')[0]; (vhWA[a] ||= new Array(WEEK.days).fill(0))[Math.floor(FW.fh[i] / 24)] += FW.e[i] / FW.f[i]; });
      for (const a of Object.values(vhWA)) a.forEach((x, k) => { a[k] = Math.round(x); });
      const vaOf = (/** @type {any} */ doc) => { const v = /** @type {Record<string, number>} */ ({}), okH = Array.from({ length: 24 }, (_, h) => doc.hourMin?.[h] >= GATES.hourMinObserved), nH = okH.filter(Boolean).length; for (const [k, g] of Object.entries(doc.groups || {})) { if (!keySet.has(k) || !Array.isArray(g?.vmin)) continue; const a = k.split('|')[0]; for (let h = 0; h < 24; h++) if (okH[h]) v[a] = (v[a] || 0) + (g.vmin[h] || 0) / 60 * 24 / nH; } return v; };
      const vhOf = (/** @type {any} */ doc) => { let v = 0; const okH = Array.from({ length: 24 }, (_, h) => doc.hourMin?.[h] >= GATES.hourMinObserved), nH = okH.filter(Boolean).length; for (const [k, g] of Object.entries(doc.groups || {})) { if (!keySet.has(k) || !Array.isArray(g?.vmin)) continue; for (let h = 0; h < 24; h++) if (okH[h]) v += (g.vmin[h] || 0) / 60; } return nH ? v * 24 / nH : 0; }; // auf 24 Stunden hochgerechnet
      const wk = WA.weekRecord(WA.joinCities(prev?.week, prevWeekCities), out.week, today, hourOf(now), vhW.map(x => Math.round(x)), vhWA), split = WA.splitCities(wk); log.week = split.week; weekCities = split.cities; const dayAt = new Map(days.map(d => [d.day, d]));
      out.week.acc = WA.weekAccuracy(wk, (d) => { const doc = dayAt.get(d); return doc?.complete ? WA.dayTotals(actualOfDay(doc), vhOf(doc), vaOf(doc)) : null; }, today);
      // Flottenannahme (6.12.2026): Fahrzeuge im Tagesmittel, mit denen der Ausblick rechnet, gegen den letzten vollständigen Tag
      { const yd = days.filter(d => d.complete && d.day < today).at(-1); out.week.fleet = { assumed: Math.round((vhW[0] || 0) / 24), seen: yd ? Math.round(vhOf(yd) / 24) : null, seenDay: yd?.day ?? null }; }
    } catch (e) { out.week = null; }
    // Live-Abgleich: ausgegebene Prognose festhalten (höchstens alle issueEveryMs), später gegen die Realität prüfen
    if (issuing) {
      const opOf = (m) => { const o = new Map(); sel.forEach((i, j) => { if (F.fh[i] >= horizon) return; const op = R.keys[F.g[i]].split('|')[1]; let a = o.get(op); if (!a) o.set(op, a = new Array(horizon).fill(0)); a[F.fh[i]] += m[j]; }); return Object.fromEntries([...o].map(([k, a]) => [k, a.map(x => Math.round(x * 10) / 10)])); };
      const shadow = Object.fromEntries([...PA.mu].filter(([m]) => m !== out.active && cands.includes(m)).map(([m, v]) => [m, opOf(v)]));
      // Korrekturen als Schattenprognose gegen das rohe Modell (Tageskorrektur je Gruppe; Störungskorrektur nur, wenn gerade eine Gemeinde mit belegter Wirkung gestört ist)
      if (ncR?.size) shadow.nowcast = opOf(nowcastApply(mu, keyOf, leadOf, ncR));
      if (ptF.size) shadow.stoerung = opOf(ptApply(mu, agsOf, leadOf, ptF));
      if (einF.size) shadow.einschr = opOf(ptApply(mu, agsOf, leadOf, einF, einP));
      // Chronos-Meta: Stand des Laufs, Alter bei Ausgabe, Anteil der Fahrten (aktives Modell) in Gruppen mit Chronos-Wert
      let extMeta = null;
      if (chronosOn) { let cov = 0, tot = 0; sel.forEach((i, j) => { if (F.fh[i] >= horizon) return; tot += mu[j]; if (Number.isFinite(chronosOf(i))) cov += mu[j]; }); extMeta = { chronos: { at: ext.at, ageH: +((t0 - Date.parse(ext.at)) / 3600e3).toFixed(1), cover: tot > 0 ? +(cov / tot).toFixed(3) : 0 } }; }
      const bandQ = chronosOn && QBAND_MODELS.includes(out.active) && typeof ext.quant === 'function' ? quantileBands(R.keys, sel.map(i => [F.g[i], F.fh[i], fut[F.fh[i]].t]), ext.quant, horizon) : null;
      if (bandQ) out.band.source = 'chronos';
      log.issued[now] = { v: 2, model: out.active, from: t0, phi: +phi.toFixed(2), kBand: [...conf.k], ...(bandQ ? { bandQ } : {}), local: out.horizon.local, total: out.totals, byOp: Object.fromEntries([...byOp].map(([k, a]) => [k, a.slice(0, horizon).map(x => Math.round(x * 10) / 10)])), shadow, ...(ptF.size ? { pt: [...ptF.keys()].sort() } : {}), ...(extMeta ? { ext: extMeta } : {}) };
    }
    log.history.push({ at: out.generatedAt, active: out.active, status: out.status, reason: out.reason });
    log.activeSince = prev?.activeSince?.model === out.active ? prev.activeSince : { model: out.active, at: out.generatedAt };
  } else log.history.push({ at: out.generatedAt, active: null, status: out.status, reason: out.status === 'small' ? out.reason : `${trainDays} Tage Daten – zu wenig` });
  log.history = log.history.slice(-60);
  out.memory = memorySummary(mem, today, out.phi ?? 1);
  // Ausfallstunden im Fenster (outageMask): Tage mit Ausfall, Gruppen-Stunden ausgenommen
  if (outages) { const s = days.filter(d => d.out).map(d => Object.values(d.out).reduce((a, m) => { let c = 0; for (let x = m; x; x &= x - 1) c++; return a + c; }, 0)); out.outages = { days: s.filter(n => n > 0).length, groupHours: s.reduce((a, n) => a + n, 0) }; }
  out.dataGaps = OUT.dataGaps(days, { today, gate: GATES.hourMinObserved, present }); // Datenausfälle je Tag, Gebiet und Anbieter (grau in Kurven und Treffsicherheit)
  // Tageskorrektur: Stand im Live-Abgleich (Fehler ÷ Fehler des jeweils veröffentlichten Modells über dieselben Stunden)
  { let a = 0, b = 0, n = 0; for (const v of Object.values(log.live)) { const x = v.models?.nowcast?.w, y = v.models?.[v.model]?.w; if (x != null && y > 0) { a += x; b += y; n++; } }
    out.nowcast = { rule: { ...NOWCAST }, live: { n, ratio: n ? +(a / b).toFixed(4) : null }, gate: { ...log.gates.nowcast, need: { ...CORR_GATE.nowcast } }, now: ncNow, applied: corrections.includes('nowcast') }; }
  // Störungskorrektur: wie oben, nur Ausgaben, bei denen eine Gemeinde gestört war
  { let a = 0, b = 0, n = 0; for (const v of Object.values(log.live)) { const x = v.models?.stoerung?.w, y = v.models?.[v.model]?.w; if (x != null && y > 0) { a += x; b += y; n++; } }
    out.stoerung = { rule: { ...PTADJ }, cities: ptFactors(pt).size, learnSince: pt?.since ?? null, learnUntil: pt?.until ?? null, learned: pt?.effect ? Object.keys(pt.effect).length : 0, live: { n, ratio: n ? +(a / b).toFixed(4) : null },
      gate: { ...log.gates.stoerung, need: { ...CORR_GATE.stoerung } }, now: ptNow, applied: corrections.includes('stoerung') }; }
  // angekündigte Einschränkung (ÖPNV-6b): wie die Störungskorrektur, nur Ausgaben mit eingeschränkter Gemeinde
  { let a = 0, b = 0, n = 0; for (const v of Object.values(log.live)) { const x = v.models?.einschr?.w, y = v.models?.[v.model]?.w; if (x != null && y > 0) { a += x; b += y; n++; } }
    out.einschr = { rule: { ...EINADJ, tauH: null }, cities: einF.size, live: { n, ratio: n ? +(a / b).toFixed(4) : null }, gate: { ...log.gates.einschr, need: { ...CORR_GATE.einschr } }, now: einNow, applied: corrections.includes('einschr') }; }
  out.corrections = corrections; // in die veröffentlichte Prognose eingerechnet (freigegeben und in diesem Lauf anwendbar)
  out.live = Object.entries(log.live).sort((a, b) => +a[0] - +b[0]).slice(-12).map(([at, v]) => ({ at: +at, ...v }));
  // Stundenreihen für das Dashboard: Plan heute (und für noch nicht gespeicherte, abgeschlossene Tage), Ist, Live-Prognose bis Ende morgen
  const plans = new Map(), has = (d) => Object.values(prevSeries?.version === 1 ? prevSeries.days?.[d] || {} : {}).some(x => x.p), keepFrom = dayOf(now - (SERIES_KEEP_DAYS - 1) * 86400e3);
  if (trainDays >= GATES.minTrainDays) {
    days.forEach((d, pi) => { if (d.day >= keepFrom && d.day < today && d.complete && !has(d.day)) { const r = planDay(R, days, pi, d.day, wx, calendar, log.evals, fb, { mem, prior, ctx, live: log.live, ext, fbC, fbE }); if (r) plans.set(d.day, r); } });
    if (!has(today)) { const ti = days.findIndex(d => d.day === today), r = planDay(R, days, ti >= 0 ? ti : days.filter(d => d.day < today).length, today, wx, calendar, log.evals, fb, { mem, prior, ctx, live: log.live, ext, fbC, fbE }); if (r) plans.set(today, r); }
  }
  const series = buildSeries({ days, today, tomorrow, plans, live, liveFrom, prev: prevSeries, now, status: out.status, active: out.active });
  if (family) { out.family = family; series.family = family; }
  return { latest: out, log, series, model: portable, weekCities };
}
