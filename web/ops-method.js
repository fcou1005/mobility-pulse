// Mobility Pulse — Disposition: Inhalt der Klappe „Methode“ (AC-0). Erst beim Aufklappen geladen (renderMethod in ops-extra.js),
// Texte im Wörterbuch-Bereich „opsm“: Nachfrage, Bedarf, Deploy-Spots (AHP), Unsicherheit, Touren, Grenzen.
import * as O from './pulse-ops.js';
import { t } from './i18n.js';
import { AHP_L, X } from './ops-data.js';

/** HTML der Methode in Spalten mit lesbarer Zeilenlänge; osrmMax: Punkte je Anfrage an OSRM (ops-extra.js) */
export function methodBody(/** @type {number} */ osrmMax) {
  const A = O.AHP, f = (/** @type {number} */ x) => x < 1 ? `1/${Math.round(1 / x)}` : String(x), D = O.DEFAULTS;
  return `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,44ch),1fr));gap:0 var(--s5);margin-top:var(--s2)">
  <section><h3>${t('opsm.measuredDemandNetOutflow')}</h3><p>${t('opsm.perCell250MAndTimeOfDayBand', { prelimH: D.prelimH })}</p>
  <h3>${t('opsm.needFleetShortfall')}</h3><p>${t('opsm.needMax0NetOutflowHHorizon', { horizonH: D.horizonH, baseH: D.baseH, minPerSpot: D.minPerSpot, maxPerSpot: D.maxPerSpot, spotRadiusM: D.spotRadiusM })}</p>
  <h3>${t('opsm.deploySpotsMcda')}</h3><p>${t('opsm.factorsStandardisedTo0195th')}</p>
  <h3>${t('opsm.uncertaintyH')}</h3><p>${t('opsm.uncertaintyText', { z: O.BOOT.z, draws: O.BOOT.draws, minShare: O.BOOT.minShare * 100 })}</p></section>
  <section><h3>${t('opsm.weightsAhp')}</h3><div class="tbl"><table><thead><tr><th>AHP</th>${A.criteria.map(c => `<th class="n">${AHP_L[c]}</th>`).join('')}<th class="n">${t('opsm.weight')}</th></tr></thead><tbody>${A.criteria.map((c, i) => `<tr><td>${AHP_L[c]}</td>${A.matrix[i].map(x => `<td class="n mono">${f(x)}</td>`).join('')}<td class="n mono"><b>${A.weights[c].toFixed(3)}</b></td></tr>`).join('')}</tbody></table></div>
  <p class="small">${t('opsm.saatyScale1EquallyImportant3', { lambdaMax: X.fmt(A.lambdaMax, 3), cr: X.fmt(A.cr, 4) })}</p></section>
  <section><h3>${t('opsm.runs')}</h3><p>${t('opsm.rebalanceSurplusMeans', { minBatteryForMove: D.minBatteryForMove, v1: D.maxPickupM / 1000, swapThreshold: f(D.swapThreshold), swapRangeKm: f(D.swapRangeKm) })}</p>
  <p>${t('opsm.swapRangeRule', { share: Math.round(O.RANGE_LIMIT.share * 100), maxP95: O.RANGE_LIMIT.maxP95Km, minN: O.RANGE_LIMIT.minN, std: f(D.swapRangeKm) })}</p>
  <p>${t('opsm.bundlingByAreaOpenJob', { v0: D.maxRunMin / 60 })}</p>
  <p>${t('opsm.orderPerRunPrio', { levels: O.PRIO_LEVELS.map((l, i) => `${i} = λ ${X.fmt(l, l % 1 ? 1 : 0)}`).join(', '), exactMax: O.EXACT_MAX, osrmMax, detour: X.fmt(D.detour, 2), speedKmh: D.speedKmh })}</p>
  <p>${t('opsm.prioValues', { energyW: X.fmt(O.PRIO.energyW, 1), idleW: X.fmt(O.PRIO.idleW, 1), idleRefH: O.PRIO.idleRefH, longIdleH: O.PRIO.longIdleH, longIdleBonus: X.fmt(O.PRIO.longIdleBonus, 1), needRef: O.PRIO.needRef, emptyBonus: X.fmt(O.PRIO.emptyBonus, 1), fullStation: X.fmt(O.PRIO.fullStation, 1) })}</p></section>
  <section><h3>${t('opsm.limits')}</h3><p>${t('opsm.idleTimeCountsFromFirst')}</p></section>
  </div>`;
}
