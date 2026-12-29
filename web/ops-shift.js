// @ts-check
// Disposition, Sprint 6: Schichtplaner (S6.4), Soll je Tageszeit (S6.3), Tour als Link/QR-Code für den Fahrermodus (S6.2)
import { nahSpan } from './nah.js';
import * as O from './pulse-ops.js';
import { encodeTour, makeTour } from './pulse-fahrer.js';
import { t, lang } from './i18n.js';
import { $, DAY_BERLIN, S, X, allRuns, download, slug } from './ops-data.js';
import { renderAkku } from './ops-akku.js';
import { renderPlanCheck } from './ops-check.js';
import { ZONE } from './pulse-zone.js';
import { icsShift } from './pulse-ics.js';
import { oldNoteHtml } from './ops-day.js';

const SH = { plan: null, soll: null, forPlan: null, stagger: false, /** @type {any[]|null} */ fill: null, /** @type {any} */ fillFor: null, /** @type {any[]} */ offer: [], run: 0 };
const minOf = (v, d) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '')); return m ? +m[1] * 60 + +m[2] : d; };
const hm = O.minText;
const COST_KEY = 'mp.shiftCost';
/** Kostensätze aus dem Formular (leer → null) und merken @returns {{ perHour: number|null, perKm: number|null }} */
function costRates() {
  const v = (/** @type {string} */ id) => { const x = parseFloat(String(/** @type {HTMLInputElement|null} */ ($(id))?.value || '').replace(',', '.')); return Number.isFinite(x) && x > 0 ? x : null; };
  const r = { perHour: v('#ops-shift-eh'), perKm: v('#ops-shift-ek') };
  try { localStorage.setItem(COST_KEY, JSON.stringify({ h: r.perHour, k: r.perKm })); } catch { /* privates Fenster */ }
  return r;
}

function ensurePanels() {
  if ($('#ops-shift-panel')) return;
  const after = $('#ops-spots')?.closest('.panel'); if (!after) return;
  const bands = O.BANDS.map(b => `<option value="${b.id}"${b.id === 1 ? ' selected' : ''}>${X.esc(t(`band.${b.id}`))}</option>`).join('');
  after.insertAdjacentHTML('afterend', `
  <div class="panel c12" id="ops-shift-panel"><div class="panel-head"><div><h2>${t('ops.shiftTitle')}</h2><div class="sub" id="ops-shift-sub">${t('ops.shiftSub')}</div></div>
    <form class="inline-form" id="ops-shift-form" novalidate>
      <label>${t('ops.shiftDrivers')}<input type="number" id="ops-shift-n" value="2" min="1" max="12" inputmode="numeric"></label>
      <label>${t('ops.shiftFrom')}<input type="time" id="ops-shift-from" value="06:00"></label>
      <label>${t('ops.shiftTo')}<input type="time" id="ops-shift-to" value="14:00"></label>
      <label>${t('ops.shiftPerHour')}<input type="number" id="ops-shift-eh" min="0" step="0.5" inputmode="decimal" placeholder="${X.esc(t('ops.shiftPerHourPh'))}"></label>
      <label>${t('ops.shiftPerKm')}<input type="number" id="ops-shift-ek" min="0" step="0.05" inputmode="decimal" placeholder="${X.esc(t('ops.shiftPerKmPh'))}"></label>
      <button class="primary" id="ops-shift-run" type="submit">${t('ops.shiftRun')}</button>
      <button id="ops-shift-csv" type="button" disabled>${t('ops.shiftCsv')}</button>
      <button id="ops-shift-ics" type="button" disabled>${t('ops.shiftIcs')}</button>
    </form></div>
    <div id="ops-shift-out" aria-live="polite"></div><div id="ops-shift-week"></div></div>
  <div class="panel c12" id="ops-soll-panel"><div class="panel-head"><div><h2>${t('ops.sollTitle')}</h2><div class="sub" id="ops-soll-sub"></div></div>
    <div class="inline-form"><label>${t('ops.sollBand')}<select id="ops-soll-band">${bands}</select></label>
      <button id="ops-soll-spots" type="button" disabled>${t('ops.sollSpotsCsv')}</button><button id="ops-soll-csv" type="button" disabled>${t('ops.sollCsv')}</button></div></div>
    <div class="tbl" tabindex="0" role="region" aria-label="${X.esc(t('ops.sollTitle'))}"><table id="ops-soll"><thead><tr><th>${t('ops.sollCell')}</th><th class="n">${t('ops.sollTarget')}</th><th class="n">${t('ops.sollRate')}</th><th class="n">${t('ops.sollRaw')}</th><th class="n">${t('ops.sollHours')}</th><th class="n">${t('ops.sollStarts')}</th><th class="n">${t('ops.driftNow')}</th><th class="n">${t('ops.driftExp')}</th></tr></thead><tbody></tbody></table></div><p class="small" id="ops-drift"></p></div>
  <dialog id="ops-driver-dlg" aria-labelledby="ops-driver-h"><h2 id="ops-driver-h">${t('ops.driverLinkTitle')}</h2><p class="small" id="ops-driver-what"></p>
    <div id="ops-driver-qr" class="qr"></div><p><input id="ops-driver-url" readonly aria-label="${X.esc(t('ops.driverLinkTitle'))}" style="width:100%"></p>
    <div class="ops-actions">${typeof navigator.share === 'function' ? `<button id="ops-driver-share" class="primary" type="button">${t('ops.driverShare')}</button>` : ''}<button id="ops-driver-copy" type="button">${t('ops.driverCopy')}</button><a id="ops-driver-open" target="_blank" rel="noopener">${t('ops.driverOpen')}</a><button id="ops-driver-close" type="button">${t('ops.driverClose')}</button></div>
    <p class="muted small">${t('ops.driverHint')}</p></dialog>`);
  // Kostensätze (11.12.2026, Runde M): nur in diesem Browser gemerkt
  try { const c = JSON.parse(localStorage.getItem(COST_KEY) || '{}'); for (const [id, k] of [['#ops-shift-eh', 'h'], ['#ops-shift-ek', 'k']]) if (Number.isFinite(c?.[k])) /** @type {HTMLInputElement} */ ($(id)).value = String(c[k]); } catch { /* privates Fenster */ }
  $('#ops-shift-form').addEventListener('submit', (e) => { e.preventDefault(); SH.fill = null; runShift(); });
  $('#ops-shift-csv').addEventListener('click', () => SH.plan && download(`schicht_${slug()}.csv`, O.shiftCsv(SH.plan, { lang: lang() }), 'text/csv'));
  // Schicht als Kalender (9.12.2026, lib/pulse-ics.js icsShift): Minuten ab Mitternacht Ortszeit des Plans → Zeitpunkt
  $('#ops-shift-ics').addEventListener('click', () => { if (!SH.plan) return; const at = S.plan?.at || Date.now(), base = at - (minOfDay(at) * 60e3 + (at % 60e3));
    const LB = { pickup: t('ops.pickUp'), drop: t('ops.dropOff'), swap: t('ops.swapBattery'), pickup_disabled: t('ops.shiftWorkshop') };
    download(`schicht_${slug()}.ics`, icsShift(SH.plan, { msOf: (m) => base + m * 60e3, title: titleOf(), note: noteOf, label: (s) => LB[/** @type {keyof typeof LB} */ (s.type)] || s.type }), 'text/calendar'); });
  $('#ops-soll-band').addEventListener('change', renderSoll);
  $('#ops-soll-spots').addEventListener('click', () => SH.soll && download(`soll_${slug()}_band${SH.soll.band}.csv`, O.sollSpotsCsv(SH.soll, { name: lang() === 'en' ? 'Target' : 'Soll' }), 'text/csv'));
  $('#ops-soll-csv').addEventListener('click', () => SH.soll && download(`soll_auswertung_${slug()}_band${SH.soll.band}.csv`, O.sollCsv(SH.soll, { lang: lang() }), 'text/csv'));
  $('#ops-shift-out').addEventListener('click', (e) => { if (/** @type {HTMLElement} */ (e.target).closest('[data-shift-ics]')) { $('#ops-shift-ics').click(); return; }
    const b = /** @type {HTMLElement} */ (e.target).closest('[data-shift-driver]'); if (b) openDriver(shiftTour(b.getAttribute('data-shift-driver')));
    // später beginnen (10.12.2026): Beginn um die Wartezeit verschieben (Ende bleibt) und neu rechnen
    const l = /** @type {HTMLElement} */ (e.target).closest('[data-shift-later]'); if (l) { const i = /** @type {HTMLInputElement} */ ($('#ops-shift-from')); i.value = hm(minOf(i.value, 360) + +(l.getAttribute('data-shift-later') || 0)); SH.fill = null; runShift(); }
    // Leerlauf füllen (11.12.2026, idleFill): angebotene Akkutausche zusätzlich einplanen bzw. wieder ohne rechnen
    const dr = /** @type {HTMLElement} */ (e.target).closest('[data-shift-drivers]'); if (dr) { /** @type {HTMLInputElement} */ ($('#ops-shift-n')).value = dr.getAttribute('data-shift-drivers') || '2'; SH.fill = null; runShift(); return; }
    const sg = /** @type {HTMLElement} */ (e.target).closest('[data-shift-stagger]'); if (sg) { SH.stagger = sg.getAttribute('data-shift-stagger') === '1'; runShift(); return; }
    const fl = /** @type {HTMLElement} */ (e.target).closest('[data-shift-fill]'); if (fl) { const prev = SH.fillFor === S.plan && SH.fill ? SH.fill : []; SH.fill = fl.getAttribute('data-shift-fill') === '1' ? [...prev, ...SH.offer.map((j, i) => ({ ...j, id: `L${prev.length + i + 1}` }))] : null; SH.fillFor = S.plan; runShift(); } });
  $('#ops-runs')?.addEventListener('click', (e) => { const b = /** @type {HTMLElement} */ (e.target).closest('[data-driver]'); if (!b) return; e.stopPropagation(); const r = allRuns().find(x => x.id === b.getAttribute('data-driver')); if (r) openDriver(runTour(r)); });
  $('#ops-driver-close').addEventListener('click', () => /** @type {HTMLDialogElement} */ ($('#ops-driver-dlg')).close());
  // Tour teilen (24.12.2026, G3): Blatt des Handys mit dem Link
  $('#ops-driver-share')?.addEventListener('click', () => { const url = /** @type {HTMLInputElement} */ ($('#ops-driver-url')).value; navigator.share({ title: $('#ops-driver-what').dataset.title || 'Mobility Pulse', url }).catch(() => {}); });
  $('#ops-driver-copy').addEventListener('click', async () => { const i = /** @type {HTMLInputElement} */ ($('#ops-driver-url')); try { await navigator.clipboard.writeText(i.value); X.notice?.(t('ops.driverCopied')); } catch { i.select(); } });
}

/** nach jedem Plan: Soll neu, Schichtplan zurücksetzen (er gehört zum alten Plan) */
export function renderShiftPanels() {
  ensurePanels(); if (!$('#ops-shift-panel')) return;
  if (SH.forPlan !== S.plan) { SH.forPlan = S.plan; SH.plan = null; SH.stagger = false; $('#ops-shift-out').innerHTML = ''; /** @type {HTMLButtonElement} */ ($('#ops-shift-csv')).disabled = true; /** @type {HTMLButtonElement} */ ($('#ops-shift-ics')).disabled = true; }
  renderSoll(); renderWeekShift().catch(e => console.error(e));
  renderAkku().catch(e => console.error(e));
  renderPlanCheck();
}

/** Minuten ab Mitternacht Ortszeit (9.12.2026, Zeitfenster im Schichtplan) */
const minOfDay = (/** @type {number} */ ms) => { const q = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: ZONE }).formatToParts(new Date(ms)); return +(q.find(x => x.type === 'hour')?.value || 0) * 60 + +(q.find(x => x.type === 'minute')?.value || 0); };
// Veranstaltung mit Uhrzeit (8.12.2026, lib/pulse-ops-extern.js eventReadyAt): bis wann die Fahrzeuge dort stehen sollen
const evNote = (/** @type {string} */ name, /** @type {number|undefined} */ at) => (at ? t('ops.noteEventAt', { name, at: new Date(at).toLocaleTimeString(lang() === 'en' ? 'en-GB' : 'de-DE', { hour: '2-digit', minute: '2-digit', timeZone: ZONE }) }) : t('ops.noteEvent', { name }));
function noteOf(s) {
  const i = s.info || {};
  if (s.type === 'drop') return i.oepnv ? t('ops.noteOepnv', { name: i.oepnv }) : i.event ? evNote(i.event, i.eventAt) : i.spotRank != null ? `Spot ${i.spotRank}` : '';
  if (s.type === 'swap') return i.battery?.length ? t('ops.noteBattery', { v0: i.battery.slice(0, 4).join('/') }) : '';
  if (s.type === 'pickup_disabled') return i.idleMaxH != null ? t('ops.noteLocked', { v0: X.fmt(i.idleMaxH) }) : '';
  // frühestens (9.12.2026): Überhang nach Terminen, vorher warten
  const nb = s.notBefore != null ? `, ${t('ops.noteNotBefore', { at: hm(s.notBefore) })}${s.wait > 0 ? ` ${t('ops.noteWait', { m: X.fmt(s.wait) })}` : ''}` : '';
  return i.afterEvent ? `${t('ops.noteAfter', { name: i.afterEvent })}${nb}` : i.idleMaxH ? t('ops.noteIdle', { v0: X.fmt(i.idleMaxH) }) : '';
}
const titleOf = () => `${X.muniName(S.plan.ags)} · ${S.plan.op}`;
function shiftTour(id) {
  const d = SH.plan?.drivers.find(x => x.id === id); if (!d) return null;
  return makeTour({ id: d.id, title: titleOf(), at: S.plan.at || Date.now(), day: DAY_BERLIN.format(new Date()), tz: ZONE, stops: d.stops.map(s => ({ ...s, note: s.type === 'depot' ? '' : noteOf(s) })) });
}
function runTour(r) {
  const note = (s) => (s.type === 'drop' && s.oepnv ? t('ops.noteOepnv', { name: s.oepnv }) : s.type === 'drop' && s.event ? evNote(s.event, s.eventAt) : s.type === 'drop' && s.spotRank != null ? `Spot ${s.spotRank}` : s.type === 'swap' && s.battery?.length ? t('ops.noteBattery', { v0: s.battery.slice(0, 4).join('/') }) : s.type === 'pickup' && s.afterEvent ? t('ops.noteAfter', { name: s.afterEvent }) : '');
  return makeTour({ id: r.id, title: titleOf(), at: S.plan.at || Date.now(), day: DAY_BERLIN.format(new Date()), tz: ZONE, depot: S.plan.depot, stops: r.stops.map(s => ({ type: s.type, lat: s.lat, lon: s.lon, count: s.count, note: note(s) })) });
}
async function openDriver(tour) {
  if (!tour) return;
  const url = `${new URL('fahrer.html', location.href).href}#t=${encodeTour(tour)}`, n = tour.stops.filter(s => s.type !== 'depot').length;
  /** @type {HTMLInputElement} */ ($('#ops-driver-url')).value = url; /** @type {HTMLAnchorElement} */ ($('#ops-driver-open')).href = url;
  $('#ops-driver-what').dataset.title = `${tour.id} · ${tour.title}`;
  $('#ops-driver-what').textContent = t('ops.driverWhat', { id: tour.id, n: X.fmt(n), title: tour.title, len: X.fmt(url.length) });
  const box = $('#ops-driver-qr'); box.removeAttribute('role'); box.removeAttribute('aria-label'); box.textContent = t('ops.driverQrLoading');
  const dlg = /** @type {HTMLDialogElement} */ ($('#ops-driver-dlg')); if (!dlg.open) dlg.showModal();
  try {
    // bis 1.273 Zeichen (etwa Version 25) die ganze Tour; darüber ohne Hinweise, bis 1.600 Zeichen (etwa Version 30, am Handy noch lesbar), sonst nur Link
    // zu lang (24.12.2026): QR ohne die Hinweise zu den Stopps, der Link behält sie
    const qrUrl = url.length > 1270 ? `${url.split('#')[0]}#t=${encodeTour({ ...tour, stops: tour.stops.map(s => ({ ...s, note: '' })) })}` : url;
    if (qrUrl.length > 1600) { box.textContent = t('ops.driverQrTooLong'); return; }
    const { default: qrcode } = await import('qrcode-generator');
    const qr = qrcode(0, qrUrl.length > 800 ? 'L' : 'M'); qr.addData(qrUrl, 'Byte'); qr.make();
    box.innerHTML = qr.createSvgTag({ cellSize: 3, margin: 3, scalable: true }) + (qrUrl === url ? '' : `<p class="small muted">${t('ops.driverQrShort')}</p>`); box.setAttribute('role', 'img'); box.setAttribute('aria-label', t('ops.driverQrAlt', { id: tour.id }));
  } catch { box.textContent = t('ops.driverQrTooLong'); }
}

/** Schichtbeginn (Minuten ab Mitternacht, Berlin) mehr als 2 Stunden nach dem Stand des Plans (oder mehr als 1 Stunde davor) */
function shiftLater(fromMin, at) {
  const p = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: ZONE }).formatToParts(new Date(at || Date.now()));
  const nowMin = +(p.find(x => x.type === 'hour')?.value || 0) * 60 + +(p.find(x => x.type === 'minute')?.value || 0), d = ((fromMin - nowMin) % 1440 + 1440) % 1440;
  return d > 120 && d < 1440 - 60;
}
function runShift() {
  const p = S.plan, out = $('#ops-shift-out'); if (!p || !out) return;
  const n = Math.max(1, Math.min(12, +(/** @type {HTMLInputElement} */ ($('#ops-shift-n')).value) || 2));
  const from = minOf(/** @type {HTMLInputElement} */ ($('#ops-shift-from')).value, 360), to0 = minOf(/** @type {HTMLInputElement} */ ($('#ops-shift-to')).value, 840), to = to0 <= from ? to0 + 1440 : to0;
  // ÖPNV-Ziele gelten für die nächsten Stunden: beginnt die Schicht später als 2 Stunden nach dem Plan, ist die Störung bis dahin meist vorbei
  // vorgemerkte Abholungen (9.12.2026, afterSoon → afterJobs): Überhang nach Terminen mit frühester Uhrzeit
  const timed = O.afterJobs(p.afterSoon, { minOf: minOfDay, startMin: from, endMin: to, needs: p.rebalance?.needs || [] });
  const pr = p.params || {}, all = O.shiftJobs(p), late = shiftLater(from, p.at), base = [...(late ? all.filter(j => !j.d?.oepnv) : all), ...timed], dropped = all.length + timed.length - base.length, filled = SH.fillFor === p && SH.fill?.length ? SH.fill : [], jobs = [...base, ...filled];
  if (!jobs.length) { out.innerHTML = `<p class="muted">${t('ops.shiftNoJobs')}</p>`; return; }
  const so = { startMin: from, endMin: to, depot: p.depot, vanCapacity: pr.van ?? O.DEFAULTS.vanCapacity, swapCapacity: pr.swapCapacity ?? O.DEFAULTS.swapCapacity }, sp0 = O.planShift(jobs, { drivers: n, ...so });
  // gestaffelt rechnen (11.12.2026, S-3): Beginn je Fahrer aus staggerHints übernehmen – Halte, CSV und Kalender mit eigener Anfangszeit
  const stg = O.staggerHints(sp0, { endMin: to }), sp = SH.stagger && stg.length ? O.applyStagger(sp0, stg) : sp0;
  SH.plan = sp; /** @type {HTMLButtonElement} */ ($('#ops-shift-csv')).disabled = false; /** @type {HTMLButtonElement} */ ($('#ops-shift-ics')).disabled = false;
  const f = X.fmt, esc = X.esc, LBL = { depot: t('ops.depot'), pickup: t('ops.pickUp'), drop: t('ops.dropOff'), swap: t('ops.swapBattery'), pickup_disabled: t('ops.shiftWorkshop') };
  const head = t('ops.shiftSummary', { planned: f(sp.planned), jobs: f(sp.jobs), km: f(sp.km, 1), base: f(sp.baselineKm, 1), save: f(Math.max(0, sp.savingKm), 1), drivers: f(n), from: hm(from), to: hm(to) });
  const warn = (sp.unplanned.length ? ` <span class="warn-text">${t('ops.shiftUnplanned', { n: f(sp.unplanned.length) })}</span>` : '') + (dropped ? ` ${t('ops.shiftPtDropped', { n: f(dropped) })}` : '');
  // vorgemerkt in dieser Schicht: eingeplant (Fahrer, Uhrzeit) oder nicht untergebracht
  const where = (/** @type {any} */ j) => { const to = j.kind === 'move' ? t('ops.shiftAfterToSpot', { rank: f(j.d.spotRank) }) : t('ops.shiftAfterToDepot');
    for (const d of sp.drivers) { const st = d.stops.find(x => x.job === j.id); if (st) return `${to}, ${t('ops.shiftAfterPlanned', { d: esc(d.id), at: hm(st.eta) })}`; } return `${to}, ${t('ops.shiftAfterUnplanned')}`; };
  const pre = timed.length ? `<p class="small">${t('ops.shiftAfterSoon', { list: timed.map(j => t('ops.shiftAfterSoonOne', { at: hm(j.notBefore), place: esc(j.p.afterEvent), n: f(j.count), where: where(j) })).join('; ') })}</p>` : '';
  // lange Wartezeit (10.12.2026, shiftWaitHints): später beginnen oder Leerlauf für weitere Aufträge
  const hints = O.shiftWaitHints(sp), wh = hints.map(h => t(h.later ? 'ops.shiftWaitLater' : 'ops.shiftWaitIdle', { d: esc(h.driver), m: f(h.wait), at: hm(h.at) })).join(' ');
  const lat = hints.filter(h => h.later).map(h => Math.floor(h.wait / 5) * 5), shift = lat.length ? Math.min(...lat) : 0; // auf 5 min abgerundet; bei mehreren Fahrern die kleinste
  // Leerlauf füllen (11.12.2026): Akkutausch-Kandidaten außerhalb der Touren (Akku bald fällig), die in die Wartezeit passen
  // (auch nach dem Füllen noch einmal anbieten: die Tausche landen oft früher in der Schicht, dann bleibt Warten übrig)
  const offer = O.idleFill(sp, O.idlePool(p.fleet?.vehicles || [], jobs, { swapThreshold: pr.swapThreshold, swapRangeKm: pr.swapRangeKm }), { swapCapacity: pr.swapCapacity ?? O.DEFAULTS.swapCapacity, moves: [...(p.rebalance?.spare || []), ...(p.prefill || [])], workshop: p.workshop?.spare || [], workshopCapacity: pr.van ?? O.DEFAULTS.workshopCapacity, jobs }); SH.offer = offer.flatMap(x => x.jobs);
  // gestaffelter Beginn (11.12.2026, staggerHints): wer früh fertig ist, könnte später beginnen (nur Hinweis)
  const rates = costRates(), cost = O.shiftCost(sp, { startMin: from, endMin: to, ...rates }), eur = (/** @type {number} */ x) => `${f(x)} €`;
  const costTxt = cost ? t('ops.shiftCost', { total: eur(cost.total), d: f(cost.drivers), h: f(+((to - from) / 60).toFixed(1)), km: f(cost.km, 1) }) : '';
  const stgSave = O.staggerSaving(stg, rates.perHour), stgTxt = stg.length ? ` ${t(sp.staggered ? 'ops.shiftStaggered' : 'ops.shiftStagger', { list: stg.slice(0, 4).map(h => t('ops.shiftStaggerOne', { d: esc(h.driver), at: hm(h.startAt), end: hm(h.endAt) })).join(', ') + (stg.length > 4 ? ' …' : '') })}${stgSave ? ` ${t('ops.shiftStaggerSave', { eur: eur(stgSave) })}` : ''} <button class="chip" type="button" data-shift-stagger="${sp.staggered ? 0 : 1}">${t(sp.staggered ? 'ops.shiftStaggerOff' : 'ops.shiftStaggerOn')}</button>` : '';
  const fillTxt = (filled.length ? ` ${t('ops.shiftIdleFilled', { n: f(filled.length) })} <button class="chip" type="button" data-shift-fill="0">${t('ops.shiftIdleUnfill')}</button>` : '')
    + (offer.length ? ` ${offer.map(x => t('ops.shiftIdleFill', { d: esc(x.driver), what: [x.moves ? t('ops.shiftIdleMoves', { n: f(x.moves) }) + (x.prefill ? ` ${t('ops.shiftIdlePrefill', { n: f(x.prefill) })}` : '') : '', x.workshop ? t('ops.shiftIdleWorkshop', { n: f(x.workshop) }) : '', x.swaps ? t('ops.shiftIdleSwaps', { n: f(x.swaps) }) : ''].filter(Boolean).join(t('ops.shiftIdleAnd')), m: f(x.fillMin) })).join(' ')} <button class="chip" type="button" data-shift-fill="1" title="${esc(t('ops.shiftIdleFillTip'))}">${t('ops.shiftIdleFillBtn')}</button>` : '');
  out.innerHTML = `${oldNoteHtml(p.at).replace(/<button[^>]*data-reload[^>]*>[^<]*<\/button>/, '')}<p>${head}${warn}</p><p><button type="button" class="primary" data-shift-ics>${t('ops.shiftCal')}</button></p>${pre}${costTxt ? `<p class="small">${costTxt}</p>` : ''}<p class="small" id="ops-shift-save" hidden></p>${wh || fillTxt || stgTxt ? `<p class="small">${wh}${shift >= 5 ? ` <button class="chip" type="button" data-shift-later="${shift}" title="${esc(t('ops.shiftLaterTip'))}">${t('ops.shiftLaterBtn', { at: hm(from + shift) })}</button>` : ''}${fillTxt}${stgTxt}</p>` : ''}<div class="cards">${sp.drivers.map(d => `<div class="card"><b>${esc(d.id)}</b> · ${hm(d.startMin)}–${hm(d.endMin)} · ${f(d.km, 1)} km · ${t('ops.shiftDriverLine', { jobs: f(d.jobs), veh: f(d.vehicles), trips: f(d.trips) })}
    <details><summary>${t('ops.stopList')}</summary><ol class="small">${d.stops.map(s => `<li><span class="mono">${hm(s.eta)}</span> ${esc(LBL[s.type] || s.type)}${s.count ? ` × ${f(s.count)}` : ''}${s.type !== 'depot' ? ` <span class="muted">${esc(noteOf(s))}</span>` : ''}</li>`).join('')}</ol></details>
    <div class="foot"><button class="chip" type="button" data-shift-driver="${esc(d.id)}"${d.jobs ? '' : ' disabled'}>${t('ops.driverLink')}</button></div></div>`).join('')}</div>`;
  // Fahrer sparen (11.12.2026, fewerDrivers): nach dem Zeichnen rechnen (bis zu 3 weitere Läufe), nur ohne Leerlauf-Zusatz
  const run = ++SH.run; if (n > 1 && !filled.length) setTimeout(() => { if (run !== SH.run) return; const r = O.fewerDrivers(jobs, so, sp), el = /** @type {HTMLElement|null} */ (out.querySelector('#ops-shift-save')); if (!r || !el) return;
    const c2 = cost ? O.shiftCost(r.sp, { startMin: from, endMin: to, ...rates }) : null, dc = c2 && cost ? cost.total - c2.total : 0;
    el.innerHTML = `${t('ops.shiftSave', { k: f(r.drivers), n: f(n), jobs: f(jobs.length - r.sp.unplanned.length), end: hm(Math.max(...r.sp.drivers.map((/** @type {any} */ d) => d.endMin))), km: f(r.sp.km, 1) })}${dc > 0 ? ` ${t('ops.shiftSaveEur', { eur: eur(dc) })}` : ''} <button class="chip" type="button" data-shift-drivers="${r.drivers}">${t(r.drivers === 1 ? 'ops.shiftSaveBtn1' : 'ops.shiftSaveBtn', { k: f(r.drivers) })}</button>`; el.hidden = false; }, 0);
  renderWeekShift().catch(e => console.error(e));
}

/** Wochen-Schichtplan (2.12.2026): Aufträge und Fahrer je Tag aus dem Wochenausblick (forecast/dispo.json week, O.weekShift) */
async function renderWeekShift() {
  const p = S.plan, box = $('#ops-shift-week'); if (!p || !box) return;
  const doc = await X.loadOnce('dispoFc', 'forecast/dispo.json', 20000).catch(() => null), W = doc?.week; if (S.plan !== p) return;
  const trips = W?.ags?.[p.ags], tot = W?.todayTotal?.[p.ags], jobs = O.shiftJobs(p).length;
  if (!trips || !(tot > 0)) { box.innerHTML = `<p class="muted small">${t('ops.weekShiftNone')}</p>`; return; }
  const sp = SH.forPlan === p ? SH.plan : null, n = sp ? sp.drivers.length : 0, per = sp && sp.planned > 0 && n ? sp.planned / n : null;
  const fm = minOf(/** @type {HTMLInputElement} */ ($('#ops-shift-from'))?.value, 360), tm0 = minOf(/** @type {HTMLInputElement} */ ($('#ops-shift-to'))?.value, 840), shiftMin = (tm0 <= fm ? tm0 + 1440 : tm0) - fm; // Schichtlänge wie im Formular
  // Überhang der Woche (11.12.2026, S-5, dispo.json week.after): Abholungen nach Terminen je Tag, mit dem gelernten Anteil des Anbieters
  const extra = W.days.map(() => 0), evs = /** @type {string[][]} */ (W.days.map(() => [])); for (const a of W.after?.[p.ags] || []) { const n = Math.round(a[1] * (a[2]?.[p.op] ?? p.share ?? 1)); if (n > 0 && extra[a[0]] != null) { extra[a[0]] += n; evs[a[0]].push(a[3]); } }
  const rows0 = O.weekShift({ days: W.days, trips, todayTrips: tot, jobs, perDriver: per, shiftMin, extra }) || [], f = X.fmt, esc = X.esc;
  // Kosten je Tag und Woche (11.12.2026, S-4): Sätze aus dem Formular, Strecke je Auftrag aus dem heutigen Plan
  const wc = O.weekCost(rows0, { ...costRates(), kmPerJob: sp && sp.planned > 0 ? sp.km / sp.planned : null }), rows = wc ? wc.rows : rows0, eur = (/** @type {number} */ x) => `${f(x)} €`;
  const day = (/** @type {string} */ d) => new Intl.DateTimeFormat(lang() === 'en' ? 'en-GB' : 'de-DE', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));
  box.innerHTML = `<h3 class="rp-h3" style="margin:var(--s3) 0 var(--s1);font-size:.875rem">${t('ops.weekShiftTitle')}</h3><p class="small muted" style="margin-top:0">${t('ops.weekShiftSub', { jobs: f(jobs), trips: f(tot) })} ${per ? t('ops.weekShiftPer', { per: f(per, 1) }) : t('ops.weekShiftRun')}</p>
    <div class="tbl" tabindex="0" role="region" aria-label="${esc(t('ops.weekShiftTitle'))}"><table><thead><tr><th>${t('ops.weekShiftDay')}</th><th class="n">${t('ops.weekShiftTrips')}</th><th class="n">${t('ops.weekShiftVs')}</th><th class="n">${t('ops.weekShiftJobs')}</th><th class="n">${t('ops.weekShiftDrivers')}</th><th class="n">${t('ops.weekShiftHours')}</th>${wc ? `<th class="n">${t('ops.weekShiftCost')}</th>` : ''}</tr></thead><tbody>
    ${rows.map(r => `<tr><td>${esc(day(r.day))}</td><td class="n">${f(r.trips)}</td><td class="n">×${f(r.factor, 2)}</td><td class="n">${f(r.jobs)}${r.after ? ` <span class="muted" title="${esc(evs[rows.indexOf(r)].join(', '))}">${t('ops.weekShiftAfter', { n: f(r.after) })}</span>` : ''}</td><td class="n">${r.drivers == null ? '–' : f(r.drivers)}</td><td class="n">${r.hours == null ? '–' : f(r.hours, 1)}</td>${wc ? `<td class="n">${eur(/** @type {any} */ (r).cost)}</td>` : ''}</tr>`).join('')}</tbody>${wc ? `<tfoot><tr><td colspan="6">${t('ops.weekShiftCostSum', { km: f(wc.rows.reduce((x, r) => x + (r.km || 0), 0), 0) })}</td><td class="n"><b>${eur(wc.total)}</b></td></tr></tfoot>` : ''}</table></div>${wc ? '' : `<p class="muted small">${t('ops.weekShiftCostHint')}</p>`}`;
}

export function renderSoll() {
  const p = S.plan, body = $('#ops-soll tbody'), sub = $('#ops-soll-sub'); if (!p || !body) return;
  const b = +(/** @type {HTMLSelectElement} */ ($('#ops-soll-band')).value), btn = ['#ops-soll-spots', '#ops-soll-csv'].map(s => /** @type {HTMLButtonElement} */ ($(s)));
  if (p.noDemand || !p.cellDocs?.length) { body.innerHTML = ''; sub.textContent = t('ops.sollNoData'); btn.forEach(x => { x.disabled = true; }); return; }
  const dem = O.censoredDemand(p.cellDocs, p.ags, b), fleet = p.fleet.vehicles.filter(O.isAvailable).length;
  const geoms = O.boxed(p.np?.geoms || []), allow = geoms.length ? (e) => !geoms.some(({ g, b: bb }) => e.lon >= bb[0] && e.lon <= bb[2] && e.lat >= bb[1] && e.lat <= bb[3] && O.geomContains(g, e.lat, e.lon)) : null;
  const sp = O.sollPlan(dem, { fleet, allow }); SH.soll = sp; btn.forEach(x => { x.disabled = !sp.sum; });
  const f = X.fmt, rows = sp.cells.filter(c => c.soll > 0);
  // Nacht-Drift (11.12.2026, S-8): Bestand je Zelle ohne Umsetzen bis zum Beginn des Bands, gegen das Soll
  const D = O.nightDrift(p.cellDocs, p.ags, p.fleet.vehicles, { now: p.at ?? Date.now(), toHour: O.BANDS[b].from, share: p.share ?? 1 }), ex = (/** @type {string} */ c) => Math.round(D.exp.get(c) || 0);
  const need = rows.reduce((a, c) => a + Math.max(0, c.soll - ex(c.cell)), 0), have = rows.reduce((a, c) => a + Math.min(c.soll, ex(c.cell)), 0), dr = $('#ops-drift');
  if (dr) dr.textContent = D.hours ? t('ops.driftSum', { from: f(O.BANDS[b].from), h: f(D.hours), have: f(have), soll: f(sp.sum), need: f(need) }) : t('ops.driftRunning');
  sub.textContent = t('ops.sollSub', { sum: f(sp.sum), fleet: f(sp.fleet), cells: f(rows.length), storage: f(sp.storageExcluded), blocked: f(sp.notAllowed), days: f(sp.days), cens: f(sp.daysCensored) });
  body.innerHTML = rows.slice(0, 40).map(c => `<tr><td><a href="https://www.openstreetmap.org/?mlat=${c.lat.toFixed(5)}&mlon=${c.lon.toFixed(5)}#map=17/${c.lat.toFixed(5)}/${c.lon.toFixed(5)}" target="_blank" rel="noopener">${nahSpan(c.lat, c.lon, S.plan?.ags)}</a></td><td class="n">${f(c.soll)}</td><td class="n">${f(c.rate, 2)}</td><td class="n">${c.rateRaw == null ? '–' : f(c.rateRaw, 2)}</td><td class="n">${f(c.supplyH, 1)}</td><td class="n">${f(c.starts)}</td><td class="n">${f(D.now.get(c.cell) || 0)}</td><td class="n">${f(ex(c.cell))}${ex(c.cell) < c.soll ? ` <span class="muted">(−${f(c.soll - ex(c.cell))})</span>` : ''}</td></tr>`).join('')
    + (rows.length > 40 ? `<tr><td colspan="8" class="muted">${t('ops.sollMore', { n: f(rows.length - 40) })}</td></tr>` : '');
}
