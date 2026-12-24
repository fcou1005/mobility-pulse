// @ts-check
// Mobility Pulse — Suche, Abfahrtstafel und „Linie ausgefallen? Sharing entlang der Strecke“ (18.11.2026, F29/F35) für die Live-Karte im Reiter ÖPNV.
// Rechnet mit lib/pulse-oepnv-tafel.js aus der Live-Datei; Zustand der Karte (Linienfilter, Fokus) steht in M (oepnv-karte.js).
import * as TF from './pulse-oepnv-tafel.js';
import * as AB from './pulse-oepnv-abfahrt.js';
import * as AN from './pulse-oepnv-ankunft.js';
import * as AS from './pulse-oepnv-anschluss.js';
import * as AU from './pulse-oepnv-ausweich.js';
import { t, dateFmt } from './i18n.js';
import { ZONE } from './pulse-zone.js';
import { saveBtn } from './oepnv-meine.js';

const tm = (/** @type {number} */ ms) => dateFmt({ hour: '2-digit', minute: '2-digit', timeZone: ZONE }).format(new Date(ms));
/** E2 (Nacht 5): „in 4 Min.“ neben der Abfahrtszeit; die Uhr der Karte (oepnv-karte.js tick) zählt mit (countdowns) */
const cdText = (/** @type {number} */ at, now = Date.now()) => { const m = Math.round((at - now) / 60e3); return m <= -2 ? t('pt.cdGone') : m <= 0 ? t('pt.cdNow') : m < 60 ? t('pt.cdIn', { m }) : ''; };
export function countdowns(/** @type {ParentNode} */ el) { const now = Date.now(); for (const c of el.querySelectorAll('.pt-cd[data-at]')) { const x = cdText(+(/** @type {HTMLElement} */ (c).dataset.at || 0), now); if (c.textContent !== x) c.textContent = x; } }
const LINE_PREFIX = () => t('pt.findLinePrefix');

/** Suchfeld mit Vorschlägen (Linien und Stationen) und Schnellwahl der Linien mit vielen Ausfällen heute */
/** @param {any} ctx @param {any} live @param {any[][]} lineRows */
export function findHtml(ctx, live, lineRows) {
  const ix = TF.searchIndex(live), cl = TF.cancelledLines(lineRows || []), pct = (/** @type {number} */ x) => `${ctx.fmt(Math.round(x * 100))} %`;
  return `<div class="pt-find"><label for="pt-find">${t('pt.findLabel')}</label> <input type="search" id="pt-find" name="pt-find-search" list="pt-find-list" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" data-1p-ignore data-lpignore="true" data-form-type="other" placeholder="${ctx.esc(t('pt.findPh'))}">
    <datalist id="pt-find-list">${ix.lines.slice(0, 200).map(l => `<option value="${ctx.esc(`${LINE_PREFIX()} ${l.name}`)}"></option>`).join('')}${ix.stations.slice(0, 800).map(s => `<option value="${ctx.esc(s.name)}"></option>`).join('')}</datalist>
    <button type="button" class="chip" id="pt-find-clear" hidden>${t('pt.findClear')}</button>
    ${navigator.geolocation ? `<button type="button" class="chip" id="pt-near">${t('pt.near')}</button><p class="small" id="pt-near-out" role="status"></p>` : ''}
    ${cl.length ? `<p class="small" id="pt-cl">${t('pt.clLead')} ${cl.map(x => `<button type="button" class="chip" data-line="${ctx.esc(x.linie)}">${ctx.esc(x.linie)} (${pct(x.share)})</button>`).join(' ')}</p>` : ''}
    <div id="pt-find-out" aria-live="polite"></div></div>`;
}

/** Prognose-Zelle (11.12.2026, ÖPNV-1): „+3 min · 25 %“, ab 30 % mit ▲ @param {any} ctx @param {{ p: number, min: number }|null} f */
const progCell = (ctx, f) => (f ? `${f.p >= 0.3 ? '▲ ' : ''}${t('pt.progCell', { m: ctx.fmt(Math.max(0, Math.round(f.min))), p: `${ctx.fmt(Math.round(f.p * 100))} %` })}` : '–');
/** Satz zur Selbstprüfung der Abfahrts-Prognose (oepnv/<AGS>.json abfahrt.eval) @param {any} ctx @param {any} city */
function abfEvalNote(ctx, city) {
  const e = city?.abfahrt?.eval;
  if (!e) return t('pt.abfEvalNone');
  return t(e.better ? 'pt.abfEvalBetter' : 'pt.abfEvalNot', { d: ctx.fmt(e.days), n: ctx.fmt(e.n), late: `${ctx.fmt(Math.round(e.late * 100))} %`, p: `${ctx.fmt(Math.round(e.p * 100))} %`, gain: `${ctx.fmt(Math.round((1 - e.brier / e.brierCity) * 100))} %`, mae: ctx.fmt(e.maeMin, 1) })
    + (e.cal != null && Math.abs(e.cal - 1) >= 0.05 ? ` ${t('pt.abfEvalCal', { raw: `${ctx.fmt(Math.round(e.pRaw * 1000) / 10, 1)} %`, cal: ctx.fmt(e.cal, 2) })}` : '')
    + (e.calNacht != null && e.calTag != null && Math.abs(e.calNacht - e.calTag) >= 0.1 ? ` ${t('pt.abfEvalCalParts', { n: ctx.fmt(e.calNacht, 2), d: ctx.fmt(e.calTag, 2) })}` : ''); // nachts/tags getrennt (12.12.2026, N-9)
}

/** Satz zur Selbstprüfung der Ankunfts-Prognose (ankunft.eval, ÖPNV-2) @param {any} ctx @param {any} city */
function arrEvalNote(ctx, city) {
  const e = city?.ankunft?.eval; if (!e) return '';
  return ` ${t(e.better ? 'pt.arrEvalBetter' : 'pt.arrEvalNot', { n: ctx.fmt(e.n), mae: ctx.fmt(e.maeMin, 1), c: ctx.fmt(e.maeConstMin, 1), band: `${ctx.fmt(Math.round(e.band * 100))} %` })}`;
}
/** Prognose-Zelle einer Abfahrt: mit Echtzeit die gemeldete Verspätung plus gelernte Entwicklung (ÖPNV-2), sonst ÖPNV-1 @param {any} ctx @param {any} d @param {any} M @param {any} city @param {string} name */
function progOf(ctx, d, M, city, name) {
  const b = !d.plan && d.verspaetung_s != null && city?.ankunft ? AN.arrivalBand(city.ankunft, d.art, d.verspaetung_s / 60, (d.at - Date.now()) / 60e3) : null;
  if (b && b.p != null) return progCell(ctx, { p: b.p, min: b.mid });
  return !d.plan && (d.verspaetung_s ?? 0) >= 300 ? t('pt.progLive') : progCell(ctx, AB.departureForecast(M, { line: d.linie, art: d.art, station: name, at: d.at }));
}
/** Abfahrtstafel einer Station; seit 11.12.2026 mit Prognose je Abfahrt (lib/pulse-oepnv-abfahrt.js) */
/** @param {any} ctx @param {any} live @param {string} name @param {any} [city] */
function boardHtml(ctx, live, name, city = null, plan = /** @type {any[]|null} */ (null)) {
  const dep = TF.departures(live, name, Date.now()), M = AB.abfModel(city);
  // E6 (Nacht 5): „Plan B“ an Fahrten mit Ausweich-Empfehlung (Sharing im Umkreis, unten in #pt-aus)
  const pb = (/** @type {any} */ d) => (plan?.some(x => x.linie === (d.linie || null) && Math.abs(x.at - d.at) < 90e3) ? ` <button type="button" class="chip pt-planb" data-pt-planb>${t('pt.planB')}</button>` : '');
  if (!dep.length) return `<p class="small">${t('pt.boardNone', { name: ctx.esc(name) })}</p>`;
  const late = (/** @type {{ verspaetung_s: number|null, plan?: boolean }} */ d) => { const s = d.verspaetung_s; return d.plan ? t('pt.planShort') : s == null ? t('pt.noDelay') : s >= 60 ? `+${ctx.fmt(Math.round(s / 60))} min` : t('pt.onTime'); };
  return `<h3>${t('pt.boardTitle', { name: ctx.esc(name) })}</h3><div class="tbl" tabindex="0" role="region" aria-label="${ctx.esc(t('pt.boardTitle', { name }))}"><table><thead><tr><th>${t('pt.colTime')}</th><th>${t('pt.colLine')}</th><th>${t('pt.colDest')}</th><th class="n">${t('pt.colDelay')}</th>${M ? `<th class="n" title="${ctx.esc(t('pt.colProgTip'))}">${t('pt.colProg')}</th>` : ''}</tr></thead><tbody>
    ${dep.map(d => `<tr><td>${tm(d.at)} <span class="pt-cd muted small" data-at="${d.at}">${cdText(d.at)}</span></td><td>${ctx.esc(d.linie || t('pt.noLine'))}${d.endet ? '' : ` ${saveBtn(ctx, name, d)}`}</td><td>${d.endet ? t('pt.boardEnds') : ctx.esc(d.ziel || '–')}</td><td class="n">${late(d)}${pb(d)}</td>${M ? `<td class="n">${progOf(ctx, d, M, city, name)}</td>` : ''}</tr>`).join('')}</tbody></table></div>
    <p class="muted small">${t('pt.boardNote')} ${t('pt.mySaveNote')}${M ? ` ${t('pt.boardProgNote')} ${abfEvalNote(ctx, city)}${city?.ankunft ? ` ${t('pt.boardArrNote')}${arrEvalNote(ctx, city)}` : ''}` : ''}</p>`;
}

/** Ausweich-Empfehlung (11.12.2026, ÖPNV-7): verspätete (≥ 10 Min.) und ausgefallene Fahrten der nächsten Stunde mit Sharing im Umkreis */
const ausOf = (/** @type {any} */ live, /** @type {any} */ st, /** @type {any[]|null} */ fleet) => (fleet && st ? AU.alternatives(live, st, fleet, Date.now()) : null);
/** @param {any} ctx @param {any} A Ergebnis von ausOf */
function ausHtml(ctx, A) {
  if (!A?.items.length) return '';
  const f = ctx.fmt, types = Object.entries(A.near.by).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${t(`type.${k}`)} ${f(n)}`).join(', ');
  const li = A.items.map(x => `<li><b>${tm(x.at)}</b> ${ctx.esc(x.linie || t('pt.noLine'))}${x.ziel ? ` → ${ctx.esc(x.ziel)}` : ''}: ${x.cancelled ? t('pt.ausCancel') : t('pt.ausLate', { m: f(x.delayMin) })}${x.hops.length ? ` – ${x.hops.map(h => t(h.busAt ? 'pt.ausHop' : 'pt.ausHopNoBus', { min: f(h.min), name: ctx.esc(h.name || t('pt.ausNextStop')), bus: h.busAt ? tm(h.busAt) : '' })).join('; ')}` : ''}</li>`).join('');
  return `<h3 id="pt-aus" tabindex="-1">${t('pt.ausTitle')}</h3><p class="small">${t('pt.ausLead', { n: f(A.near.n), r: AU.AUS.radiusM, types, best: t(`type.${A.near.best}`) })}</p><ul class="small">${li}</ul><p class="muted small">${t('pt.ausNote', { detour: f(AU.AUS.detour, 2), unlock: f(AU.AUS.unlockMin) })}</p>`;
}
/** Anschluss-Ampel (11.12.2026, ÖPNV-3): Auswahl der Ankunft und der Umstiegszeit; Liste in #pt-ans-out (ansList) @param {any} ctx @param {any} live @param {string} name */
function ansHtml(ctx, live, name) {
  const now = Date.now(), arr = TF.departures(live, name, now, { max: 60 }).filter(d => d.at <= now + AS.ANS.maxWaitMin * 60e3).sort((a, b) => a.at - b.at);
  if (arr.length < 2) return '';
  return `<h3>${t('pt.ansTitle', { name: ctx.esc(name) })}</h3><p class="small"><label>${t('pt.ansArr')} <select id="pt-ans-arr">${arr.map((d, i) => `<option value="${i}">${tm(d.at)} ${ctx.esc(d.linie || t('pt.noLine'))}${d.ziel ? ` → ${ctx.esc(d.ziel)}` : ''}</option>`).join('')}</select></label>
    <label>${t('pt.ansMinT')} <select id="pt-ans-t">${AS.ANS.choices.map(m => `<option value="${m}"${m === AS.ANS.minT ? ' selected' : ''}>${t('pt.ansMin', { n: m })}</option>`).join('')}</select></label></p><div id="pt-ans-out" aria-live="polite"></div>`;
}
/** @param {any} ctx @param {any} live @param {string} name @param {any} city @param {number} ai @param {number} minT */
function ansList(ctx, live, name, city, ai, minT) {
  const now = Date.now(), deps = TF.departures(live, name, now, { max: 60 }), arr = deps.filter(d => d.at <= now + AS.ANS.maxWaitMin * 60e3).sort((a, b) => a.at - b.at)[ai]; if (!arr) return '';
  const L = AS.connections(city?.ankunft, deps, arr, { now, minT });
  if (!L.length) return `<p class="small">${t('pt.ansNone', { m: AS.ANS.maxWaitMin })}</p>`;
  const lvl = (/** @type {any} */ c) => `<span class="pt-amp ${c.level}">${t(`pt.ans_${c.level}`)}</span> ${c.p != null ? `${ctx.fmt(Math.round(c.p * 100))} %` : t('pt.ansBuf', { m: ctx.fmt(Math.round(c.slack + minT)) })}`;
  return `<ul class="pt-ans small">${L.map(c => `<li>${lvl(c)}<span><b>${tm(c.dep.at)}</b> ${ctx.esc(c.dep.linie || t('pt.noLine'))}${c.dep.ziel ? ` → ${ctx.esc(c.dep.ziel)}` : ''}</span></li>`).join('')}</ul>
    <p class="muted small">${t(L.some(c => c.learned) ? 'pt.ansNote' : 'pt.ansNoteBuf', { g: Math.round(AS.ANS.green * 100), y: Math.round(AS.ANS.yellow * 100) })}</p>`;
}
/** @param {any} ctx @param {Element} out @param {any} live @param {string} name @param {any} city */
function bindAns(ctx, out, live, name, city) {
  const a = /** @type {HTMLSelectElement|null} */ (out.querySelector('#pt-ans-arr')), m = /** @type {HTMLSelectElement|null} */ (out.querySelector('#pt-ans-t')), box = out.querySelector('#pt-ans-out');
  if (!a || !m || !box) return; const draw = () => { box.innerHTML = ansList(ctx, live, name, city, +a.value, +m.value); };
  a.addEventListener('change', draw); m.addEventListener('change', draw); draw();
}

/** Prognose einer Linie für die nächsten 12 Stunden (11.12.2026, ÖPNV-1) @param {any} ctx @param {any} live @param {string} line @param {any} city */
function lineProgHtml(ctx, live, line, city) {
  const art = (live?.trips || []).find((/** @type {any[]} */ r) => r[0] === line)?.[1] ?? null, H = AB.lineHours(AB.abfModel(city), line, art, Date.now(), 12);
  if (!H.length) return '';
  return `<p class="small">${t('pt.lineProg', { l: ctx.esc(line), list: H.map(h => `${t('pt.lineProgHour', { h: ctx.fmt(h.hour) })} ${progCell(ctx, h)}`).join(' · ') })}</p>`;
}

/** Stationen entlang einer Linie mit Sharing-Fahrzeugen im Umkreis */
/** @param {any} ctx @param {any} live @param {string} line @param {any[]|null} fleet @param {any} [city] */
function lineHtml(ctx, live, line, fleet, city = null) {
  const n = (live?.trips || []).filter((/** @type {any[]} */ r) => r[0] === line).length, rows = TF.alongLine(live, line, fleet || []);
  const lead = t('pt.lineLead', { l: ctx.esc(line), n: ctx.fmt(n), s: ctx.fmt(rows.length), low: ctx.fmt(rows.filter(r => r.low).length), r: TF.TAFEL.radiusM });
  if (!rows.length) return `<p class="small">${lead}</p>${lineProgHtml(ctx, live, line, city)}`;
  return `<h3>${t('pt.lineTitle', { l: ctx.esc(line) })}</h3><p class="small">${lead}</p>${lineProgHtml(ctx, live, line, city)}${fleet ? '' : `<p class="muted small">${t('pt.lineNoFleet')}</p>`}
    <div class="tbl" tabindex="0" role="region" aria-label="${ctx.esc(t('pt.lineTitle', { l: line }))}"><table><thead><tr><th>${t('pt.colStation')}</th><th class="n">${t('pt.colShare300')}</th><th>${t('pt.colHint')}</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td>${ctx.esc(r.name || t('pt.lineStop'))}</td><td class="n">${fleet ? ctx.fmt(r.vehicles) : '–'}</td><td>${fleet && r.low ? `▲ ${t('pt.lineLow')}` : ''}</td></tr>`).join('')}</tbody></table></div>`;
}

/**
 * Ereignisse binden. onLine(name|null) setzt den Linienfilter der Karte, onStation({ name, lat, lon }|null) den Fokus.
 * @param {any} ctx @param {HTMLElement} el @param {() => any} liveOf @param {() => any[]|null} fleetOf
 * @param {{ onLine: (l: string|null) => void, onStation: (s: any) => void }} cb @param {() => any} [cityOf] oepnv/<AGS>.json (Prognose, 11.12.2026)
 */
export function bindFind(ctx, el, liveOf, fleetOf, cb, cityOf = () => null) {
  const inp = /** @type {HTMLInputElement | null} */ (el.querySelector('#pt-find')), out = el.querySelector('#pt-find-out'), clr = /** @type {HTMLElement | null} */ (el.querySelector('#pt-find-clear'));
  if (!inp || !out) return;
  // gleiche Eingabe nicht neu zeichnen: Enter und das spätere change beim Verlassen des Feldes (Tippen auf ☆) ersetzten sonst die Tafel unter dem Finger
  let last = /** @type {string|null} */ (null);
  const show = (/** @type {string} */ v) => {
    if (v === last) return; last = v;
    const live = liveOf(), q = v.trim(), pre = `${LINE_PREFIX()} `;
    if (!q) { out.innerHTML = ''; cb.onLine(null); cb.onStation(null); if (clr) clr.hidden = true; return; }
    const ix = TF.searchIndex(live), ln = q.startsWith(pre) ? q.slice(pre.length) : (ix.lines.find(l => l.name.toLowerCase() === q.toLowerCase())?.name ?? null);
    if (ln != null && ix.lines.some(l => l.name === ln)) { cb.onStation(null); cb.onLine(ln); out.innerHTML = lineHtml(ctx, live, ln, fleetOf(), cityOf()); }
    else { const st = ix.stations.find(s => s.name === q) || ix.stations.find(s => s.name.toLowerCase().includes(q.toLowerCase()));
      cb.onLine(null); if (st) { cb.onStation(st); const A = ausOf(live, st, fleetOf()); out.innerHTML = `<div class="pt-board">${boardHtml(ctx, live, st.name, cityOf(), A?.items)}</div>` + ausHtml(ctx, A) + ansHtml(ctx, live, st.name); bindAns(ctx, out, live, st.name, cityOf()); } else { cb.onStation(null); out.innerHTML = `<p class="small">${t('pt.findNone', { q: ctx.esc(q) })}</p>`; } }
    if (clr) clr.hidden = false;
  };
  // E3 (Nacht 5): neue Meldung (die Karte lädt jede Minute nach, nur bei sichtbarer Seite) – nur die Tafel neu, Auswahl und Ampel bleiben
  el.addEventListener('pt-live', () => { const q = last?.trim(), b = out.querySelector('.pt-board'); if (!q || !b) return; const live = liveOf(), st = TF.searchIndex(live).stations.find(s => s.name === q) || TF.searchIndex(live).stations.find(s => s.name.toLowerCase().includes(q.toLowerCase())); if (st) b.innerHTML = boardHtml(ctx, live, st.name, cityOf(), ausOf(live, st, fleetOf())?.items); });
  out.addEventListener('click', (e) => { if (!(/** @type {HTMLElement} */ (e.target)).closest?.('[data-pt-planb]')) return; const h = /** @type {HTMLElement|null} */ (out.querySelector('#pt-aus')); h?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); h?.focus({ preventScroll: true }); });
  // E1 (24.12.2026): nächste Haltestelle zum Standort (nur im Browser verwendet), Tafel dazu
  const nearBtn = el.querySelector('#pt-near'), nearOut = el.querySelector('#pt-near-out');
  nearBtn?.addEventListener('click', () => { if (!nearOut) return; nearOut.textContent = t('pt.nearWait');
    navigator.geolocation.getCurrentPosition((p) => {
      const hit = TF.nearestStation(TF.searchIndex(liveOf()).stations, { lat: p.coords.latitude, lon: p.coords.longitude });
      if (!hit) { nearOut.textContent = t('pt.nearNone'); return; }
      inp.value = hit.station.name; last = null; show(inp.value);
      nearOut.textContent = t('pt.nearHit', { name: hit.station.name, min: ctx.fmt(hit.min), m: ctx.fmt(hit.m) });
    }, () => { nearOut.textContent = t('pt.nearDenied'); }, { maximumAge: 0, timeout: 15000 }); });
  inp.addEventListener('change', () => show(inp.value));
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); show(inp.value); } });
  clr?.addEventListener('click', () => { inp.value = ''; show(''); inp.focus(); });
  for (const b of el.querySelectorAll('#pt-cl [data-line]')) b.addEventListener('click', () => { inp.value = `${LINE_PREFIX()} ${/** @type {HTMLElement} */ (b).dataset.line}`; show(inp.value); });
}
