// Mobility Pulse – S6.4 Schichtplaner, Stufe 1 (F11; A17 Touren als Pickup-and-Delivery)
// Aus den Touren der Disposition (Umsetzen, Stationsausgleich, Akkutausch, Werkstatt) werden Aufträge: Umsetzen = Paar Abholung → Ausbringung
// (je Tour die Ausbringungen den nächsten Abholungen zugeordnet), Werkstatt = Abholung, abgeladen am Depot, Tausch = Halt ohne Ladung.
// Je Fahrer eine Schicht (Beginn bis Ende) aus einer oder mehreren Fahrten Depot → … → Depot. Einfügen nach Priorität (billigste Stelle,
// Kapazität des Transporters entlang der Fahrt, Abholung vor Ausbringung in derselben Fahrt, Schichtende), danach Verlegen einzelner Aufträge,
// solange die Strecke sinkt. Abholen und Ausbringen dürfen sich abwechseln (Pickup-and-Delivery); Vergleich „heute“: dieselben Aufträge je
// bisheriger Tour mit „erst einsammeln, dann ausbringen“ (orderTour mit zwei Gruppen), Strecke wie in der Disposition (Luftlinie × Umweg).
import { DEFAULTS, dist, sum } from './pulse-ops-model.js';
import { makeCost, needsSwap, orderTour } from './pulse-ops-tours.js';

// balanceM: Ausgleich zwischen Fahrern – je Minute, die eine Schicht schon dauert, zählt eine Einfügung dort balanceM Meter teurer (nur bei der
// Wahl des Fahrers; ohne ihn landet alles beim ersten Fahrer, solange die Zeit reicht). Seit 11.12.2026 zählt Warten auf eine früheste Uhrzeit
// nicht als Arbeitszeit, und weniger Warten macht die Einfügung billiger (wie bei der Stelle) – sonst wartet ein Fahrer, während die anderen arbeiten.
export const SHIFT = Object.freeze({ drivers: 2, startMin: 6 * 60, endMin: 14 * 60, depotMin: 5, passes: 4, balanceM: 15 });
const SERVICE = { P: 'pickupMin', D: 'dropMin', S: 'swapMin', W: 'workshopMin', C: 'pickupMin' }; // C: Einsammeln (Überhang nach Terminen, ins Depot)

/**
 * Aufträge aus einem Plan der Disposition (computePlan: rebalance, station, swaps, workshop). Rückgabe [{ id, kind ('move'|'swap'|'workshop'),
 * run (bisherige Tour), count, prio, p: { lat, lon, info }, d (nur move): { lat, lon, info } }]
 */
export function shiftJobs(plan) {
  const jobs = []; let n = 0;
  const pt = (s) => ({ lat: s.lat, lon: s.lon, type: s.type, ...(s.spotRank != null ? { spotRank: s.spotRank } : {}), ...(s.oepnv ? { oepnv: s.oepnv } : {}), ...(s.event ? { event: s.event, ...(s.eventAt ? { eventAt: s.eventAt } : {}) } : {}), ...(s.afterEvent ? { afterEvent: s.afterEvent } : {}), ...(s.station ? { station: s.station } : {}), ...(s.battery?.length ? { battery: s.battery } : {}), ...(s.idleMaxH != null ? { idleMaxH: s.idleMaxH } : {}) });
  for (const r of [...(plan?.rebalance?.runs || []), ...(plan?.station?.runs || [])]) {
    const picks = r.stops.filter(s => s.type === 'pickup').map(s => ({ s, left: s.count || 1 }));
    for (const d of r.stops.filter(s => s.type === 'drop')) {
      let need = d.count || 1;
      while (need > 0) {
        let best = null, bd = Infinity; for (const p of picks) { if (p.left <= 0) continue; const x = dist(p.s, d); if (x < bd) { bd = x; best = p; } }
        if (!best) break; const k = Math.min(need, best.left); best.left -= k; need -= k;
        jobs.push({ id: `J${++n}`, kind: 'move', run: r.id, count: k, prio: Math.max(best.s.prio ?? 0, d.prio ?? 0), p: pt(best.s), d: pt(d) });
      }
    }
  }
  for (const r of plan?.swaps?.runs || []) for (const s of r.stops) jobs.push({ id: `J${++n}`, kind: 'swap', run: r.id, count: s.count || 1, prio: s.prio ?? 0, p: pt(s) });
  for (const r of plan?.workshop?.runs || []) for (const s of r.stops) jobs.push({ id: `J${++n}`, kind: 'workshop', run: r.id, count: s.count || 1, prio: s.prio ?? 0, p: pt(s) });
  return jobs;
}
/**
 * Vorgemerkte Abholungen (9.12.2026, plan.afterSoon aus pulse-ops-extern.js afterSoon) als Aufträge mit frühester Uhrzeit. Zuerst zu Spots, denen nach
 * dem Umsetzen noch Fahrzeuge fehlen (needs = plan.rebalance.needs mit left, höchstens maxPickupM entfernt, größte Fehlmenge zuerst; kind 'move'),
 * der Rest wird eingesammelt und am Depot abgeladen (kind 'collect'). minOf(ms) = Minuten ab Mitternacht Ortszeit; nur, was in die Schicht
 * [startMin, endMin) fällt (über Mitternacht: + 1440). Rückgabe [{ id, kind, run: 'after', count, prio, notBefore, p: { …, afterEvent }, d? }]
 * @param {any[]|null|undefined} soon @param {{ minOf: (ms: number) => number, startMin: number, endMin: number, needs?: any[], maxPickupM?: number }} o
 */
export function afterJobs(soon, { minOf, startMin, endMin, needs = [], maxPickupM = DEFAULTS.maxPickupM }) {
  const out = [], left = needs.filter(x => x.left > 0 && Number.isFinite(x.lat)).map(x => ({ ...x })); let n = 0;
  for (const a of soon || []) {
    let m = minOf(a.at); if (m < startMin && m + 1440 < endMin) m += 1440;
    if (m < startMin || m >= endMin) continue;
    const p = { lat: a.lat, lon: a.lon, type: 'pickup', afterEvent: a.place }; let rest = a.n;
    for (const x of left.filter(y => y.left > 0 && dist(a, y) <= maxPickupM).sort((y, z) => z.left - y.left || dist(a, y) - dist(a, z))) {
      if (rest <= 0) break; const k = Math.min(rest, x.left); x.left -= k; rest -= k;
      out.push({ id: `A${++n}`, kind: 'move', run: 'after', count: k, prio: 1, notBefore: m, p, d: { lat: x.lat, lon: x.lon, type: 'drop', spotRank: x.rank } });
    }
    if (rest > 0) out.push({ id: `A${++n}`, kind: 'collect', run: 'after', count: rest, prio: 1, notBefore: m, p });
  }
  return out;
}

// Route = Knoten [{ t: 'depot' } | { t: 'P'|'D'|'S'|'W', job }], beginnt und endet am Depot; Depots dazwischen trennen Fahrten (Abladen, neue Akkus).
const nodesOf = (job) => (job.kind === 'move' ? [{ t: 'P', job }, { t: 'D', job }] : [{ t: job.kind === 'swap' ? 'S' : job.kind === 'collect' ? 'C' : 'W', job }]);
const posOf = (nd, depot) => (nd.t === 'depot' ? depot : nd.t === 'D' ? nd.job.d : nd.job.p);

function makeEval(o, depot, cost, startMin = 0) {
  const svc = (nd) => (nd.t === 'depot' ? 0 : (o[SERVICE[nd.t]] ?? 0) * (nd.job.count || 1));
  const minOfM = (m) => (m / 1000) / o.speedKmh * 60;
  /** Kennzahlen einer Route: Strecke m, Minuten (Fahrt + vor Ort + Zwischendepots), Ladung nach jedem Knoten, Fahrtgrenzen, Tausch je Fahrt */
  const stats = (R) => {
    let m = 0, min = 0, load = 0, swaps = 0, wait = 0, timed = false; const L = [], trip = [], swapOf = []; let ti = 0;
    for (let k = 0; k < R.length; k++) {
      const nd = R[k];
      if (k) { const d = cost(posOf(R[k - 1], depot), posOf(nd, depot)); m += d; min += minOfM(d); }
      // früheste Uhrzeit (9.12.2026, afterJobs): vorher warten
      if (nd.job?.notBefore != null && nd.t !== 'D') { timed = true; const w = nd.job.notBefore - (startMin + min); if (w > 0) { min += w; wait += w; } }
      min += svc(nd);
      if (nd.t === 'depot') { if (k && k < R.length - 1) min += o.depotMin; if (k) { swapOf[ti] = swaps; ti++; } load = 0; swaps = 0; }
      else if (nd.t === 'P' || nd.t === 'W' || nd.t === 'C') load += nd.job.count || 1;
      else if (nd.t === 'D') load -= nd.job.count || 1;
      else swaps += nd.job.count || 1;
      L.push(load); trip.push(ti);
    }
    return { m, min, L, trip, swapOf, wait, timed };
  };
  return { svc, minOfM, stats };
}

/** beste Einfügestelle eines Auftrags in Route R (stats st); Rückgabe { dm, dmin, apply: () => neue Route } oder null */
function bestInsert(R, st, job, o, depot, cost, ev, limitMin) {
  const at = (k) => posOf(R[k], depot), k1 = job.count || 1, C = (a, b) => cost(a, b);
  const nodes = nodesOf(job), svcAdd = sum(nodes.map(ev.svc));
  let best = null;
  // mit Uhrzeiten (Auftrag oder Route): Zeit genau über die neue Route, weil Warten sich verschiebt; sonst wie bisher aus dem Umweg
  const exact = job.notBefore != null || st.timed;
  // mit Uhrzeiten zählt zusätzliches Warten wie Strecke (Minuten × Meter je Minute bei speedKmh): Wartezeit lieber mit anderen Aufträgen füllen
  const mpm = o.speedKmh * 1000 / 60;
  const consider = (dm, extraMin, mk) => {
    const s2 = exact ? ev.stats(mk()) : null, dmin = s2 ? s2.min - st.min : ev.minOfM(dm) + svcAdd + extraMin; if (st.min + dmin > limitMin + 1e-9) return;
    const dwait = s2 ? s2.wait - st.wait : 0, key = dm + dwait * mpm; if (!best || key < best.key - 1e-9) best = { dm, dmin, key, dwait, apply: mk }; };
  const n = R.length;
  if (job.kind === 'move') {
    const P = job.p, D = job.d;
    for (let i = 1; i < n; i++) {
      const a = at(i - 1), b = at(i), dP = C(a, P) + C(P, b) - C(a, b);
      // D direkt hinter P (gleiche Lücke)
      let mx = st.L[i - 1];
      if (mx + k1 <= o.vanCapacity) consider(C(a, P) + C(P, D) + C(D, b) - C(a, b), 0, () => [...R.slice(0, i), nodes[0], nodes[1], ...R.slice(i)]);
      // D in einer späteren Lücke j derselben Fahrt (kein Depot zwischen i und j)
      for (let j = i + 1; j < n; j++) {
        if (R[j - 1].t === 'depot') break;
        mx = Math.max(mx, st.L[j - 1]); if (mx + k1 > o.vanCapacity) break;
        const a2 = at(j - 1), b2 = at(j);
        consider(dP + C(a2, D) + C(D, b2) - C(a2, b2), 0, () => [...R.slice(0, i), nodes[0], ...R.slice(i, j), nodes[1], ...R.slice(j)]);
      }
    }
  } else {
    const P = job.p;
    for (let i = 1; i < n; i++) {
      const a = at(i - 1), b = at(i);
      if (job.kind === 'swap') { if ((st.swapOf[st.trip[i - 1]] ?? 0) + k1 > o.swapCapacity) continue; } // Lücke i gehört zur Fahrt von Knoten i − 1
      else { let mx = st.L[i - 1], ok = true; for (let j = i; j < n && R[j].t !== 'depot'; j++) mx = Math.max(mx, st.L[j]); if (mx + k1 > o.vanCapacity) ok = false; if (!ok) continue; }
      consider(C(a, P) + C(P, b) - C(a, b), 0, () => [...R.slice(0, i), nodes[0], ...R.slice(i)]);
    }
  }
  // neue Fahrt am Ende (Zwischendepot + Fahrt): nur, wenn die Route schon Aufträge hat
  if (n > 2 || R.some(x => x.t !== 'depot')) {
    const seq = nodes.map(nd => posOf(nd, depot)); let dm = C(depot, seq[0]) + C(seq[seq.length - 1], depot); for (let k = 1; k < seq.length; k++) dm += C(seq[k - 1], seq[k]);
    consider(dm, o.depotMin, () => [...R, ...nodes, { t: 'depot' }]);
  }
  return best;
}
/** aufeinanderfolgende Depots (leere Fahrt nach dem Herausnehmen) zusammenfassen; Start- und Enddepot bleiben */
function tidy(R) { const out = []; for (const x of R) { if (x.t === 'depot' && out.length && out[out.length - 1].t === 'depot') continue; out.push(x); } if (out.length < 2 || out[out.length - 1].t !== 'depot') out.push({ t: 'depot' }); return out; }

/**
 * Schichtplan. jobs: shiftJobs(plan); drivers: Anzahl; startMin/endMin: Schicht in Minuten ab Mitternacht (Ortszeit); depot { lat, lon };
 * opts: DEFAULTS (vanCapacity, swapCapacity, speedKmh, detour, pickupMin, dropMin, swapMin, workshopMin) und SHIFT (depotMin, passes).
 * Rückgabe { drivers: [{ id, stops: [{ seq, type ('pickup'|'drop'|'swap'|'pickup_disabled'|'depot'), lat, lon, count, eta (Minuten ab
 * Mitternacht), load, trip, job }], km, driveMin, serviceMin, startMin, endMin, trips, jobs }], unplanned: [job], planned, km, baselineKm
 * („erst einsammeln, dann ausbringen“ je bisheriger Tour, nur eingeplante Aufträge), savingKm, overMin (Zeitüberschreitung, soll 0) }
 */
/** @param {any[]} jobs @param {{ drivers?: number, startMin?: number, endMin?: number, depot?: any, cost?: any, [k: string]: any }} [opts] */
export function planShift(jobs, { drivers = SHIFT.drivers, startMin = SHIFT.startMin, endMin = SHIFT.endMin, depot, cost: costIn = null, ...opts } = {}) {
  const o = /** @type {any} */ ({ ...DEFAULTS, ...SHIFT, ...opts }); o.swapCapacity = Math.max(1, Math.min(50, o.swapCapacity));
  const cost = costIn || makeCost(o), ev = makeEval(o, depot, cost, startMin), limit = Math.max(0, endMin - startMin);
  const routes = Array.from({ length: Math.max(1, drivers | 0) }, () => [{ t: 'depot' }, { t: 'depot' }]);
  const order = jobs.slice().sort((a, b) => (b.prio ?? 0) - (a.prio ?? 0) || dist(depot, b.p) - dist(depot, a.p) || (a.id < b.id ? -1 : 1));
  const insert = (job, skip = -1) => {
    /** @type {any} */ let best = null; let bi = -1;
    // onlyDriver (11.12.2026, idleFill): nur dieser Fahrer
    routes.forEach((R, ri) => { if (ri === skip || (job.onlyDriver != null && ri !== job.onlyDriver)) return; const st = ev.stats(R), b = bestInsert(R, st, job, o, depot, cost, ev, limit); if (!b) return; b.score = b.key + o.balanceM * (st.min - st.wait + b.dmin - b.dwait); if (!best || b.score < best.score - 1e-9) { best = b; bi = ri; } });
    return best ? { ...best, ri: bi } : null;
  };
  const unplanned = [];
  for (const job of order) { const b = insert(job); if (b) routes[b.ri] = b.apply(); else unplanned.push(job); }
  // Verbessern: jeden Auftrag herausnehmen und an der besten Stelle wieder einsetzen, solange die Gesamtstrecke sinkt; danach Liegengebliebenes
  for (let pass = 0; pass < o.passes; pass++) {
    let moved = false;
    for (const job of order) {
      const ri = routes.findIndex(R => R.some(x => x.job === job)); if (ri < 0) continue;
      const R0 = routes[ri], m0 = ev.stats(R0).m, without = tidy(R0.filter(x => x.job !== job)), mW = ev.stats(without).m;
      routes[ri] = without;
      const b = insert(job);
      if (b && b.dm < (m0 - mW) - 1) { routes[b.ri] = b.apply(); moved = true; } else routes[ri] = R0;
    }
    for (let k = unplanned.length - 1; k >= 0; k--) { const b = insert(unplanned[k]); if (b) { routes[b.ri] = b.apply(); unplanned.splice(k, 1); moved = true; } }
    if (!moved) break;
  }
  const TYPE = { P: (nd) => (nd.job.p.type === 'pickup_disabled' ? 'pickup_disabled' : 'pickup'), D: () => 'drop', S: () => 'swap', W: () => 'pickup_disabled', C: () => 'pickup', depot: () => 'depot' };
  const out = routes.map((R, ri) => {
    R = tidy(R); const st = ev.stats(R); let t = startMin, drive = 0, service = 0;
    const stops = R.map((nd, k) => {
      if (k) { const dm = ev.minOfM(cost(posOf(R[k - 1], depot), posOf(nd, depot))); t += dm; drive += dm; }
      const nb = nd.job?.notBefore != null && nd.t !== 'D' ? nd.job.notBefore : null, wait = nb != null && t < nb ? nb - t : 0; t += wait; // warten bis zur frühesten Uhrzeit
      const eta = t, s = ev.svc(nd) + (nd.t === 'depot' && k && k < R.length - 1 ? o.depotMin : 0); t += s; service += s;
      const p = posOf(nd, depot);
      return { seq: k, type: TYPE[nd.t](nd), lat: p.lat, lon: p.lon, count: nd.t === 'depot' ? 0 : nd.job.count || 1, eta: Math.round(eta), load: st.L[k], trip: nd.t === 'depot' ? st.trip[k] : st.trip[k] + 1, job: nd.job?.id ?? null, ...(nb != null ? { notBefore: nb, wait: Math.round(wait) } : {}), info: nd.t === 'D' ? nd.job.d : nd.t === 'depot' ? null : nd.job.p };
    });
    const jobsIn = new Set(R.filter(x => x.job).map(x => x.job));
    return { id: `F${ri + 1}`, stops, km: +(st.m / 1000).toFixed(1), driveMin: Math.round(drive), serviceMin: Math.round(service), waitMin: Math.round(st.wait), startMin, endMin: Math.round(t), trips: R.filter(x => x.t === 'depot').length - 1, jobs: jobsIn.size, vehicles: sum([...jobsIn].map(j => j.count || 1)) };
  });
  const plannedSet = new Set(routes.flatMap(R => R.filter(x => x.job).map(x => x.job)));
  const baselineKm = +(baselineM([...plannedSet], depot, cost) / 1000).toFixed(1), km = +sum(out.map(d => d.km)).toFixed(1);
  return { drivers: out, unplanned, planned: plannedSet.size, jobs: jobs.length, km, baselineKm, savingKm: +(baselineKm - km).toFixed(1), overMin: Math.max(0, ...out.map(d => d.endMin - endMin)), startMin, endMin, depot };
}

/**
 * Lange Wartezeit (10.12.2026): je Fahrer ab minWait Minuten Warten auf eine früheste Uhrzeit ein Hinweis – liegt das Warten vor dem ersten Auftrag,
 * kann die Schicht so viel später beginnen (later), sonst ist es Leerlauf mitten in der Schicht (Platz für weitere Aufträge).
 * Rückgabe [{ driver, wait, at (Ankunft am Stopp), later }].
 * @param {any} sp planShift-Ergebnis @param {{ minWait?: number }} [o]
 */
export function shiftWaitHints(sp, { minWait = 30 } = {}) {
  const out = [];
  for (const d of sp?.drivers || []) {
    const work = d.stops.filter((/** @type {any} */ s) => s.type !== 'depot'), k = work.findIndex((/** @type {any} */ s) => (s.wait || 0) >= minWait);
    if (k >= 0) out.push({ driver: d.id, wait: work[k].wait, at: work[k].eta, later: k === 0 });
  }
  return out;
}
/**
 * Gestaffelter Beginn (11.12.2026, Runde M): je Fahrer mit Aufträgen, wie viel später er beginnen könnte und trotzdem bis endMin − bufferMin fertig
 * wäre. Eine spätere Abfahrt verschiebt alle Halte, bis Warten auf eine früheste Uhrzeit sie schluckt: Ende + max(0, Δ − Summe Warten) ≤
 * endMin − bufferMin → Δ höchstens Summe Warten + Puffer zum Schichtende, auf step Minuten abgerundet; ab minLater. Rückgabe [{ driver, later,
 * startAt, endAt }] (endAt: neues Ende). Nur Hinweis – der Plan rechnet weiter mit einem Beginn für alle.
 * @param {any} sp planShift-Ergebnis @param {{ endMin: number, minLater?: number, step?: number, bufferMin?: number }} o
 */
export const STAGGER = Object.freeze({ minLater: 30, step: 15, bufferMin: 10 });
export function staggerHints(sp, { endMin, minLater = STAGGER.minLater, step = STAGGER.step, bufferMin = STAGGER.bufferMin }) {
  const out = [];
  for (const d of sp?.drivers || []) {
    if (!(d.jobs > 0)) continue;
    const W = d.waitMin || 0, later = Math.floor((W + endMin - bufferMin - d.endMin) / step) * step; if (later < minLater) continue;
    out.push({ driver: d.id, later, startAt: d.startMin + later, endAt: d.endMin + Math.max(0, later - W) });
  }
  return out;
}
/**
 * Gestaffelt rechnen (11.12.2026, S-3 der Arbeitsliste): Beginn je Fahrer um later (staggerHints) verschieben. Halte rücken nach, bis Warten auf
 * eine früheste Uhrzeit die Verschiebung schluckt: Ankunft + Rest, Warten = max(0, Warten − Rest), Rest = max(0, Rest − Warten); Ende + Rest am
 * Schluss. Die Reihenfolge bleibt. Rückgabe neues planShift-Ergebnis (staggered: Anzahl verschobener Fahrer); CSV und Kalender lesen startMin/eta.
 * @param {any} sp @param {Array<{ driver: string, later: number }>} hints
 */
export function applyStagger(sp, hints) {
  const L = new Map((hints || []).map(h => [h.driver, h.later])); if (!sp || !L.size) return sp;
  const drivers = sp.drivers.map((/** @type {any} */ d) => {
    const later = L.get(d.id) || 0; if (!(later > 0)) return d; let c = later, waitSum = 0;
    const stops = d.stops.map((/** @type {any} */ x) => { const w = x.wait || 0, eta = x.eta + Math.max(0, c - w), w2 = Math.max(0, w - c); c = Math.max(0, c - w); waitSum += w2; return { ...x, eta, ...(x.wait != null ? { wait: w2 } : {}) }; });
    return { ...d, stops, startMin: d.startMin + later, endMin: d.endMin + c, waitMin: Math.round(waitSum), later };
  });
  return { ...sp, drivers, staggered: drivers.filter((/** @type {any} */ d) => d.later).length, overMin: Math.max(0, ...drivers.map((/** @type {any} */ d) => d.endMin - sp.endMin)) };
}
/**
 * Schichtkosten (11.12.2026, Runde M): Fahrer mit Aufträgen × volle Schicht × perHour + km × perKm (Euro; fehlt ein Satz, zählt der Teil 0).
 * Rückgabe { total, hours, drivers, km, hourCost, kmCost } oder null ohne beide Sätze. Ersparnis gegen eine andere Variante: costDelta.
 * @param {any} sp planShift-Ergebnis @param {{ startMin: number, endMin: number, perHour?: number|null, perKm?: number|null }} o
 */
export function shiftCost(sp, { startMin, endMin, perHour = null, perKm = null }) {
  const ph = Number.isFinite(perHour) && /** @type {number} */ (perHour) > 0 ? /** @type {number} */ (perHour) : 0, pk = Number.isFinite(perKm) && /** @type {number} */ (perKm) > 0 ? /** @type {number} */ (perKm) : 0; if (!ph && !pk) return null;
  const drivers = (sp?.drivers || []).filter((/** @type {any} */ d) => d.jobs > 0).length, hours = drivers * Math.max(0, endMin - startMin) / 60, km = sp?.km || 0;
  const hourCost = Math.round(hours * ph), kmCost = Math.round(km * pk);
  return { total: hourCost + kmCost, hours: +hours.toFixed(1), drivers, km, hourCost, kmCost };
}
/** Gestaffelter Beginn in Euro (11.12.2026): Summe der späteren Beginne in Stunden × perHour (bezahlt nach Arbeitszeit) @param {any[]} hints staggerHints @param {number|null|undefined} perHour */
export const staggerSaving = (hints, perHour) => (Number.isFinite(perHour) && /** @type {number} */ (perHour) > 0 ? Math.round((hints || []).reduce((a, h) => a + h.later, 0) / 60 * /** @type {number} */ (perHour)) : 0);
/**
 * Fahrer sparen (11.12.2026): den Schichtplan mit weniger Fahrern rechnen und den kleinsten zurückgeben, der nicht mehr Aufträge liegen lässt
 * als mit n. Beginnt bei der Zahl der Fahrer, die überhaupt Aufträge haben (höchstens n − 1), dann je einer weniger – höchstens maxTries Läufe,
 * weil ein Lauf bei 120 Aufträgen rund 0,7 s dauert. Rückgabe { drivers, sp } oder null (schon der erste Versuch reicht nicht, oder nur 1 Fahrer).
 * @param {any[]} jobs @param {{ [k: string]: any }} opts wie planShift @param {any} sp planShift-Ergebnis mit opts.drivers @param {{ maxTries?: number }} [o]
 */
export const SAVE_DRIVERS = Object.freeze({ maxTries: 2 });
export function fewerDrivers(jobs, opts, sp, { maxTries = SAVE_DRIVERS.maxTries } = {}) {
  let best = null; const used = sp.drivers.filter((/** @type {any} */ d) => d.jobs > 0).length;
  for (let k = Math.max(1, Math.min(sp.drivers.length - 1, used)), t = 0; k >= 1 && k < sp.drivers.length && t < maxTries; k--, t++) { const s = planShift(jobs, { ...opts, drivers: k }); if (s.unplanned.length > sp.unplanned.length) break; best = { drivers: k, sp: s }; }
  return best;
}
/**
 * Leerlauf füllen (11.12.2026): Akkutausch-Kandidaten außerhalb der Touren (idlePool: Akku unter Schwelle + soonBattery Prozentpunkten bzw.
 * Reichweite unter Schwelle × soonRange, nicht gesperrt, nicht reserviert, nicht schon als Tausch eingeplant – 30 m um einen Tauschstopp) und je
 * Fahrer mit Leerlauf mitten in der Schicht (shiftWaitHints, nicht vor dem ersten Auftrag) die Aufträge, die hineinpassen: von der Stelle vor dem
 * Warten aus jeweils der Kandidat mit dem kleinsten Mehraufwand bis zum wartenden Stopp (Fahrt + Tausch), solange die Summe höchstens Wartezeit
 * minus bufferMin bleibt und die Tauschakkus der Fahrt reichen; jeder Kandidat einmal. Rückgabe [{ driver, wait, at, fillMin, jobs }] mit Aufträgen
 * { kind 'swap', run 'idle', prio −1, onlyDriver (Index des Fahrers) } für planShift (nur bei diesem Fahrer; dort füllen sie die Wartezeit, weil Warten
 * wie Strecke zählt).
 */
export const IDLE_FILL = Object.freeze({ minWait: 30, bufferMin: 5, soonBattery: 10, soonRange: 1.5, nearM: 30, weightMove: 2, weightWorkshop: 1.5 });
/** @param {any[]} vehicles @param {any[]} jobs @param {{ swapThreshold?: number, swapRangeKm?: number }} [o] */
export function idlePool(vehicles, jobs, { swapThreshold = DEFAULTS.swapThreshold, swapRangeKm = DEFAULTS.swapRangeKm } = {}) {
  const sw = (jobs || []).filter(j => j.kind === 'swap').map(j => j.p), soon = { swapThreshold: swapThreshold + IDLE_FILL.soonBattery, swapRangeKm: swapRangeKm * IDLE_FILL.soonRange };
  return (vehicles || []).filter(v => !v.reserved && Number.isFinite(v.lat) && needsSwap(v, soon) && !sw.some(p => dist(p, v) < IDLE_FILL.nearM))
    .sort((a, b) => (a.battery ?? 100) - (b.battery ?? 100) || (a.rangeKm ?? 99) - (b.rangeKm ?? 99));
}
/**
 * Seit 11.12.2026 auch mit Umsetzungen ohne Tour (moves: planRebalance spare [{ lat, lon, to: { lat, lon, rank } }], ohne die schon in jobs):
 * Abholen + Ausbringen zählt wie ein Tausch, aber mit halbem Mehraufwand (weightMove; eine Fehlmenge am Spot wiegt mehr als ein vorgezogener Tausch).
 * Seit 11.12.2026 (S-1) mit Vorfüll-Umsetzungen (pulse-ops-vorfuellen.js prefillMoves, to.prefill): wie Umsetzungen, im Ergebnis als prefill gezählt.
 * Seit 11.12.2026 (Runde M) auch gesperrte Fahrzeuge ohne Werkstatt-Tour (workshop: planWorkshop spare [{ lat, lon }], ohne die schon in jobs):
 * Abholung bis zum nächsten Depot im Wagen, Mehraufwand ÷ weightWorkshop, höchstens workshopCapacity je Lücke.
 * @param {any} sp planShift-Ergebnis @param {any[]} pool idlePool @param {{ moves?: any[], workshop?: any[], jobs?: any[], [k: string]: any }} [opts] DEFAULTS (speedKmh, detour, swapMin, swapCapacity, pickupMin, dropMin, workshopMin, workshopCapacity)
 */
export function idleFill(sp, pool, opts = {}) {
  const o = /** @type {any} */ ({ ...DEFAULTS, ...IDLE_FILL, ...opts }), cost = makeCost(o), mins = (/** @type {any} */ a, /** @type {any} */ b) => cost(a, b) / 1000 / o.speedKmh * 60;
  const inJobs = (o.jobs || []).filter((/** @type {any} */ j) => j.kind === 'move').map((/** @type {any} */ j) => j.p);
  const moves = (o.moves || []).filter((/** @type {any} */ m) => m?.to && !inJobs.some((/** @type {any} */ p) => dist(p, m) < 5));
  const inWs = (o.jobs || []).filter((/** @type {any} */ j) => j.kind === 'workshop').map((/** @type {any} */ j) => j.p), ws = (o.workshop || []).filter((/** @type {any} */ w) => Number.isFinite(w?.lat) && !inWs.some((/** @type {any} */ p) => dist(p, w) < 5));
  const used = new Set(), out = []; let n = 0;
  for (const h of shiftWaitHints(sp, { minWait: o.minWait })) {
    if (h.later) continue;
    const di = sp.drivers.findIndex((/** @type {any} */ x) => x.id === h.driver), d = sp.drivers[di], S = d.stops, k = S.findIndex((/** @type {any} */ x) => x.type !== 'depot' && (x.wait || 0) >= o.minWait); if (k < 1) continue;
    let a = k - 1; while (a > 0 && S[a].type !== 'depot') a--; let b = k; while (b < S.length - 1 && S[b].type !== 'depot') b++;
    let cap = o.swapCapacity - sum(S.slice(a + 1, b).filter((/** @type {any} */ x) => x.type === 'swap').map((/** @type {any} */ x) => x.count || 1));
    const B = S[k], budget = h.wait - o.bufferMin, jobs = []; let cur = S[k - 1], spent = 0, wcap = o.workshopCapacity;
    for (;;) {
      let best = null, bAdd = Infinity, bScore = Infinity;
      if (cap > 0) for (const v of pool || []) { if (used.has(v)) continue; const add = mins(cur, v) + o.swapMin + mins(v, B) - mins(cur, B); if (add < bScore) { bScore = add; bAdd = add; best = v; } }
      for (const m of moves) { if (used.has(m)) continue; const add = mins(cur, m) + o.pickupMin + mins(m, m.to) + o.dropMin + mins(m.to, B) - mins(cur, B); if (add / o.weightMove < bScore) { bScore = add / o.weightMove; bAdd = add; best = m; } }
      if (wcap > 0) for (const w of ws) { if (used.has(w)) continue; const add = mins(cur, w) + o.workshopMin + mins(w, B) - mins(cur, B); if (add / o.weightWorkshop < bScore) { bScore = add / o.weightWorkshop; bAdd = add; best = w; } }
      if (!best || spent + bAdd > budget) break;
      used.add(best); spent += bAdd;
      if (ws.includes(best)) { cur = best; wcap--; jobs.push({ id: `L${++n}`, kind: 'workshop', run: 'idle', count: 1, prio: -1, onlyDriver: di, p: { lat: best.lat, lon: best.lon, type: 'pickup_disabled', idle: true } }); continue; }
      if (best.to) { cur = best.to; jobs.push({ id: `L${++n}`, kind: 'move', run: 'idle', count: 1, prio: -1, onlyDriver: di, p: { lat: best.lat, lon: best.lon, type: 'pickup', idle: true }, d: { lat: best.to.lat, lon: best.to.lon, type: 'drop', ...(best.to.rank != null ? { spotRank: best.to.rank } : {}), ...(best.to.prefill ? { prefill: true } : {}), idle: true } }); continue; }
      cur = best; cap--;
      jobs.push({ id: `L${++n}`, kind: 'swap', run: 'idle', count: 1, prio: -1, onlyDriver: di, p: { lat: best.lat, lon: best.lon, type: 'swap', ...(best.battery != null ? { battery: [best.battery] } : {}), idle: true } });
    }
    if (jobs.length) out.push({ driver: h.driver, wait: h.wait, at: h.at, fillMin: Math.round(spent), moves: jobs.filter(j => j.kind === 'move').length, prefill: jobs.filter(j => /** @type {any} */ (j).d?.prefill).length, swaps: jobs.filter(j => j.kind === 'swap').length, workshop: jobs.filter(j => j.kind === 'workshop').length, jobs });
  }
  return out;
}

/** „Heute“: je bisheriger Tour die eingeplanten Aufträge, erst alle Abholungen (und Tausch/Werkstatt), dann alle Ausbringungen, je Gruppe optimiert */
export function baselineM(jobs, depot, cost) {
  const byRun = new Map(); for (const j of jobs) { const k = `${j.kind === 'move' ? 'm' : j.kind}:${j.run}`; if (!byRun.has(k)) byRun.set(k, []); byRun.get(k).push(j); }
  let m = 0;
  for (const list of byRun.values()) {
    const first = list.map(j => ({ lat: j.p.lat, lon: j.p.lon })), second = list.filter(j => j.kind === 'move').map(j => ({ lat: j.d.lat, lon: j.d.lon }));
    m += orderTour(second.length ? [first, second] : [first], { start: depot, end: depot, cost }).L;
  }
  return m;
}

const hm = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(Math.round(min) % 60).padStart(2, '0')}`;
export const minText = hm;
/** Schichtplan als CSV: je Stopp Fahrer, Fahrt, Reihenfolge, Ankunft, Typ, Lage, Anzahl, Ladung danach */
export function shiftCsv(sp, { lang = 'de' } = {}) {
  const en = lang === 'en', head = en ? ['driver', 'trip', 'stop', 'arrival', 'type', 'lat', 'lng', 'count', 'load_after'] : ['fahrer', 'fahrt', 'stopp', 'ankunft', 'typ', 'lat', 'lng', 'anzahl', 'ladung_danach'];
  const rows = sp.drivers.flatMap(d => d.stops.map(s => [d.id, s.trip, s.seq, hm(s.eta), s.type, s.lat.toFixed(6), s.lon.toFixed(6), s.count || '', s.load]));
  const esc = (v) => { const x = String(v ?? ''); return /[;,"\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; };
  return [head, ...rows].map(r => r.map(esc).join(en ? ',' : ';')).join('\n');
}
/**
 * Wochen-Schichtplan (2.12.2026, Felix): Aufträge und Fahrer je Tag der nächsten Woche. Die Aufträge des heutigen Plans (jobs) wachsen mit den
 * erwarteten Fahrtbeginnen der Gemeinde (trips je Tag ÷ todayTrips heute insgesamt, aus forecast/dispo.json week); Fahrer = Aufträge ÷ Leistung je
 * Fahrer und Schicht (perDriver, aus dem gerechneten Schichtplan; ohne ihn null). Annahme: Anteil des Anbieters und Aufwand je Fahrt bleiben wie heute.
 * @param {{ days: string[], trips: number[], todayTrips: number, jobs: number, perDriver?: number | null, shiftMin?: number, extra?: number[] | null }} o extra (S-5): zusätzliche Aufträge je Tag (Überhang nach Terminen), nicht skaliert
 */
export function weekShift({ days, trips, todayTrips, jobs, perDriver = null, shiftMin = 480, extra = null }) {
  if (!days?.length || !trips?.length || !(todayTrips > 0) || !(jobs >= 0)) return null;
  return days.map((day, i) => {
    const f = (trips[i] || 0) / todayTrips, ex = Math.max(0, Math.round(extra?.[i] || 0)), j = Math.round(jobs * f) + ex, dr = perDriver && perDriver > 0 ? (j > 0 ? Math.max(1, Math.ceil(j / perDriver)) : 0) : null;
    return { day, trips: trips[i] || 0, factor: Math.round(f * 100) / 100, jobs: j, after: ex, drivers: dr, hours: dr == null ? null : Math.round(dr * shiftMin / 6) / 10 };
  });
}
/**
 * Kosten in der 7-Tage-Vorschau (11.12.2026, S-4): je Tag Fahrerstunden × perHour + Strecke × perKm; Strecke = Aufträge × km je Auftrag des heutigen
 * Plans. Rückgabe { rows: [{ …weekShift-Zeile, km, cost }], total } oder null ohne Sätze bzw. ohne Fahrerzahl.
 * @param {any[]|null} rows weekShift @param {{ perHour?: number|null, perKm?: number|null, kmPerJob?: number|null }} o
 */
export function weekCost(rows, { perHour = null, perKm = null, kmPerJob = null }) {
  if (!rows?.length || !(perHour || perKm) || rows.some(r => r.hours == null)) return null;
  const out = rows.map(r => { const km = kmPerJob != null ? Math.round(r.jobs * kmPerJob * 10) / 10 : null; return { ...r, km, cost: Math.round((perHour ? r.hours * perHour : 0) + (perKm && km != null ? km * perKm : 0)) }; });
  return { rows: out, total: out.reduce((a, r) => a + r.cost, 0) };
}
