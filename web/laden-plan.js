// Mobility Pulse — Ansicht „Laden“, Teile „Strecke“ und „Ausbau“ (28.12.2026, LD-2): Fahrt mit Ladestopps nach erwarteter Belegung, Autobahn-Strecken mit Lücken
// und Belegung, fehlende Ladepunkte je Gemeinde. Rechnung lib/pulse-laden-plan.js, Daten scripts/energie/. Start und Ziel gehen nur an den Routendienst.
import { t, dateFmt } from './i18n.js';
import { ZONE } from './pulse-zone.js';
import { LADEN, rate } from './pulse-laden.js';
import { FAST, NEED, PLAN, TRIP, alongLine, measured, planStops, siteRate } from './pulse-laden-plan.js';
import { loadEnergie } from './laden-data.js';
import { chartSpec, tableButton } from './charttip.js';
import { seriesColor } from './tokens.js';

const OSRM = 'https://router.project-osrm.org/route/v1/driving/', CLS = ['ac', 'dc', 'hpc'], KEY = 'mp-lad-fahrt', S = { sort: 'gap', cls: 'hpc', more: 15, line: 15 };
const hh = (ms) => dateFmt({ hour: '2-digit', minute: '2-digit', timeZone: ZONE }).format(new Date(ms)), css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const dur = (m) => (m >= 60 ? t('lad.hm', { h: Math.floor(m / 60), m: String(Math.round(m % 60)).padStart(2, '0') }) : t('lad.min', { m: Math.round(m) }));
const kept = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } }, keep = (x) => { try { localStorage.setItem(KEY, JSON.stringify(x)); } catch { /* privates Fenster */ } };
const pc = (f, x) => (x == null ? '–' : `${f(x * 100, 0)} %`), gmaps = (s) => `https://www.google.com/maps/dir/?api=1&destination=${s[0]},${s[1]}`;
const low = (s) => s.toLowerCase();
/** Gemeinden als [Name, Schlüssel, Ladepunkte], die größte zuerst, damit „Hof“ die Stadt meint und nicht das Dorf */
const placeList = (L, G) => Object.entries(G?.g || {}).map(([a, x]) => [x[0], a, Object.values(L.g?.[a] || {}).reduce((s, r) => s + r[0], 0)]).sort((a, b) => b[2] - a[2]);
const findPlace = (P, v) => { const q = low(v.trim()); return q ? P.find(p => low(p[0]) === q) || P.find(p => low(p[0]).startsWith(q)) : null; };

export async function renderStrecke(el, ctx, L, G, makeMap, isNow) {
  const { esc, fmt: f } = ctx, [F, R] = await Promise.all([loadEnergie(ctx, 'laden/schnell.json'), loadEnergie(ctx, 'laden/strecken.json')]); if (!isNow()) return;
  if (!F) { el.innerHTML = `<div class="panel"><div class="empty">${t('lad.planSoon')}</div></div>`; return; }
  const k = kept(), P = placeList(L, G), num = (id, label, val, min, max, step, unit) => `<label>${label}<span class="lad-num"><input id="${id}" type="number" inputmode="numeric" min="${min}" max="${max}" step="${step}" value="${val}"> ${unit}</span></label>`;
  el.innerHTML = `<div class="panel"><div class="panel-head"><div><h2 data-i18n="lad.tripTitle">${t('lad.tripTitle')}</h2><div class="sub">${t('lad.tripSub')}</div></div></div>
    <form id="lad-trip" class="lad-form"><label>${t('lad.from')}<input id="lad-a" list="lad-pl" autocomplete="off" required value="${esc(k.a || '')}"></label><label>${t('lad.to')}<input id="lad-b" list="lad-pl" autocomplete="off" required value="${esc(k.b || '')}"></label><datalist id="lad-pl"></datalist>
      ${num('lad-r', t('lad.range'), k.r || 350, 80, 900, 10, 'km')}${num('lad-s', t('lad.soc'), k.s || 80, 15, 100, 5, '%')}
      <label>${t('lad.depart')}<select id="lad-h">${[0, 1, 2, 3, 4, 6, 8, 10, 12, 16, 20].map(h => `<option value="${h}">${h ? `${hh(Math.ceil((Date.now() + h * 3600e3 - 1800e3) / 1800e3) * 1800e3)}` : t('lad.now')}</option>`).join('')}</select></label>
      <button type="submit" class="btn">${t('lad.plan')}</button></form><p class="small warn-text" id="lad-trip-msg" role="status"></p><div id="lad-trip-out"></div><div class="lad-map" role="region" aria-label="${esc(t('lad.tripTitle'))}"></div><p class="muted small">${t('lad.tripNote', { max: TRIP.max, min: TRIP.min, per: TRIP.per })}</p></div>
    <div class="panel" id="lad-lines"></div>`;
  const M = makeMap(el); if (M) M.map.setView([47, 5], 5);
  const all = (R?.r || []).flatMap(r => { const p = []; for (let i = 0; i < r.linie.length; i += 2) p.push([r.linie[i], r.linie[i + 1]]); return [p]; });
  const drawLines = (fit) => { if (!M) return; M.layer.clearLayers(); all.forEach(p => M.Lf.polyline(p, { color: css('--muted'), weight: 2.5, opacity: 0.6 }).addTo(M.layer)); if (fit && all.length) M.map.fitBounds(all.flat(), { padding: [12, 12] }); };
  drawLines(true); lines(el.querySelector('#lad-lines'), ctx, L, R, G, (r) => { const p = []; for (let i = 0; i < r.linie.length; i += 2) p.push([r.linie[i], r.linie[i + 1]]); drawLines(false); if (!M) return; M.Lf.polyline(p, { color: css('--accent'), weight: 5 }).addTo(M.layer); M.map.fitBounds(p, { padding: [20, 20] });
    for (const h of alongLine(measured(r.linie, r.km), F.o)) if (F.o[h.i][FAST.hpc]) dot(M, ctx, F, F.o[h.i], rateAtNow(L, F.o[h.i])); el.querySelector('.lad-map').scrollIntoView({ block: 'center' }); });
  const form = el.querySelector('#lad-trip'), dl = el.querySelector('#lad-pl'), msg = el.querySelector('#lad-trip-msg'), out = el.querySelector('#lad-trip-out');
  form.addEventListener('input', (e) => { if (e.target.getAttribute('list') !== 'lad-pl') return; const v = low(e.target.value.trim()); dl.innerHTML = v.length < 2 ? '' : P.filter(p => low(p[0]).startsWith(v)).slice(0, 20).map(p => `<option value="${esc(p[0])}"></option>`).join(''); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); const v = (id) => el.querySelector(id).value, a = findPlace(P, v('#lad-a')), b = findPlace(P, v('#lad-b')), range = Math.min(900, Math.max(80, +v('#lad-r') || 350)), soc = Math.min(100, Math.max(15, +v('#lad-s') || 80)), wait = +v('#lad-h'); out.innerHTML = '';
    if (!a || !b || a[1] === b[1]) { msg.textContent = t('lad.tripPlace'); return; } keep({ a: a[0], b: b[0], r: range, s: soc }); msg.textContent = t('lad.tripWait');
    const A = G.g[a[1]], B = G.g[b[1]], res = await ctx.getJson(`${OSRM}${A[2]},${A[1]};${B[2]},${B[1]}?overview=full&geometries=geojson`, { timeout: 20000 }).catch(() => null), rt = res?.json?.routes?.[0]; if (!isNow()) return;
    if (!rt) { msg.textContent = t('lad.tripFail'); return; } msg.textContent = '';
    const line = measured(rt.geometry.coordinates.flatMap(c => [c[1], c[0]]), rt.distance / 1000), trip = { km: rt.distance / 1000, min: rt.duration / 60 }, hits = alongLine(line, F.o, 3), t0 = Date.now() + wait * 3600e3, de = L.prog?.DE?.hpc, deNow = rate(L.sum?.hpc), lag = (t0 - L.at) / 3600e3;
    const plan = planStops(trip, hits, F.o, { range, start: soc }, (s, h) => siteRate(s, de, deNow, h + lag) ?? rateAtNow(L, s)), curve = (de || []).filter(x => x != null).length >= 12;
    if (M) { M.layer.clearLayers(); const p = line.map(x => [x[0], x[1]]); M.Lf.polyline(p, { color: css('--accent'), weight: 4 }).addTo(M.layer); for (const h of hits) if (F.o[h.i][FAST.hpc] >= TRIP.minPoints) dot(M, ctx, F, F.o[h.i], rateAtNow(L, F.o[h.i]));
      plan?.stops.forEach((x, i) => { const s = F.o[x.i]; M.Lf.marker([s[0], s[1]], { title: s[FAST.name], icon: M.Lf.divIcon({ className: 'lad-stop', html: String(i + 1), iconSize: [26, 26] }) }).addTo(M.layer); }); M.map.fitBounds(p, { padding: [20, 20] }); }
    if (!plan) { out.innerHTML = `<p class="warn-text">${t('lad.tripNo', { range: f(range) })}</p>`; return; }
    const mins = plan.stops.reduce((x, y) => x + y.min, 0);
    out.innerHTML = `<p class="lad-lead">${plan.stops.length ? t(plan.stops.length === 1 ? 'lad.trip1' : 'lad.tripN', { n: f(plan.stops.length), min: dur(mins), total: `<b>${dur(plan.total)}</b>`, at: `<b>${hh(t0 + plan.total * 60e3)}</b>`, soc: f(plan.soc), km: f(trip.km, 0) }) : t('lad.trip0', { total: `<b>${dur(plan.total)}</b>`, at: `<b>${hh(t0 + plan.total * 60e3)}</b>`, soc: f(plan.soc), km: f(trip.km, 0) })}</p>
      ${plan.stops.length ? `<ol class="lad-stops">${plan.stops.map(x => { const s = F.o[x.i]; return `<li><div><b>${esc(F.op[s[FAST.op]] || s[FAST.name])}</b>, ${esc(s[FAST.name])} <a href="${gmaps(s)}" target="_blank" rel="noopener">${t('lad.route')}</a></div><div>${t('lad.stopLine', { at: hh(t0 + x.arrive * 60e3), km: f(x.km, 0), a: f(x.soc), b: f(x.to), min: dur(x.min) })}</div><div class="muted small">${t('lad.stopSite', { n: f(s[FAST.hpc]), kw: f(s[FAST.kw]) })} ${x.rate == null ? t('lad.stopNoLive') : !curve ? t('lad.stopNow', { b: f(s[FAST.busy]), n: f(s[FAST.known]) }) : t('lad.stopRate', { p: pc(f, x.rate), full: x.full < 0.01 ? t('lad.under1') : pc(f, x.full) })}</div></li>`; }).join('')}</ol>` : ''}`;
  });
}
const rateAtNow = (L, s) => (s[FAST.known] ? s[FAST.busy] / s[FAST.known] : null);
function dot(M, ctx, F, s, r) {
  const { esc, fmt: f } = ctx, c = r == null ? css('--muted') : r >= 0.8 ? css('--warn') : css('--ok');
  M.Lf.circleMarker([s[0], s[1]], { radius: 3 + Math.min(7, Math.sqrt(s[FAST.hpc])), color: c, weight: 1.5, fillColor: c, fillOpacity: r == null ? 0.15 : 0.6 }).addTo(M.layer).bindPopup(`<b>${esc(F.op[s[FAST.op]])}</b><br>${esc(s[FAST.name])}<br>${t('lad.stopSite', { n: f(s[FAST.hpc]), kw: f(s[FAST.kw]) })}<br>${r == null ? t('lad.stopNoLive') : t('lad.dotBusy', { b: f(s[FAST.busy]), n: f(s[FAST.known]) })}<br><a href="${gmaps(s)}" target="_blank" rel="noopener">${t('lad.route')}</a>`);
}
/** Belegung der Abschnitte: jetzt und höchste der nächsten 12 Stunden (Ausblick des Landes + Niveau des Abschnitts + Abweichung von jetzt) */
function lineRates(L, r) {
  const de = L.prog?.DE?.hpc || [], n0 = rate(L.sum?.hpc); let now = null, peak = null, at = 0;
  for (const a of r.abschnitte) { if (a[4] < 8) continue; const q = a[5] / a[4]; if (now == null || q > now.q) now = { q, a }; de.slice(0, 12).forEach((d, i) => { if (d == null || n0 == null) return; const v = Math.min(1, Math.max(0, d + a[6] + (q - n0 - a[6]) * 0.7 ** (i + 1))); if (peak == null || v > peak.q) { peak = { q: v, a }; at = i + 1; } }); }
  return { now, peak, at };
}
function lines(box, ctx, L, R, G, show) {
  const { esc, fmt: f } = ctx; if (!R?.r?.length) { box.remove(); return; }
  const rows = R.r.map(r => ({ r, g: r.luecke[1] - r.luecke[0], ...lineRates(L, r) })), key = { gap: x => -x.g, busy: x => -(x.now?.q ?? -1), peak: x => -(x.peak?.q ?? -1) };
  const draw = () => { rows.sort((a, b) => key[S.sort](a) - key[S.sort](b)); const top = rows[0];
    box.innerHTML = `<div class="panel-head"><div><h2 data-i18n="lad.linesTitle">${t('lad.linesTitle')}</h2><div class="sub">${t('lad.linesSub', { km: f(PLAN.corridorKm, 1) })}</div></div></div>
    <div class="lad-ctl"><div class="lad-tog" role="group" aria-label="${esc(t('lad.sortAria'))}">${['gap', 'busy', 'peak'].map(k => `<button type="button" data-s="${k}" aria-pressed="${S.sort === k}">${t(`lad.ls_${k}`)}</button>`).join('')}</div></div>
    <div class="tbl" tabindex="0" role="region" aria-label="${esc(t('lad.linesTitle'))}"><table><thead><tr><th>${t('lad.cLine')}</th><th class="n mh">${t('lad.cSites')}</th><th class="n mh">${t('lad.cHpc')}</th><th class="n">${t('lad.cGap')}</th><th class="n">${t('lad.cNow')}</th><th class="n">${t('lad.cPeak')}</th></tr></thead><tbody>${rows.slice(0, S.line).map((x) => `<tr><td class="wrap"><button type="button" class="chip" data-r="${esc(x.r.id)}">${esc(x.r.von)} – ${esc(x.r.nach)}</button><br><span class="muted small">${esc(x.r.bab.join(', '))}${x.r.bab.length ? ', ' : ''}${f(x.r.km, 0)} km</span></td><td class="n mh">${f(x.r.orte)}</td><td class="n mh">${f(x.r.punkte)}</td><td class="n">${f(x.g, 0)} km</td><td class="n">${pc(f, x.now?.q)}</td><td class="n">${x.peak ? `${pc(f, x.peak.q)}<br><span class="muted small">${hh((Math.floor(L.at / 3600e3) + x.at) * 3600e3)}</span>` : '–'}</td></tr>`).join('')}</tbody></table></div>${rows.length > S.line ? `<button type="button" class="chip" id="lad-ml">${t('lad.more', { n: f(rows.length - S.line), all: f(rows.length) })}</button>` : ''}<p class="muted small">${t('lad.linesNote')}</p>`;
    box.querySelectorAll('[data-s]').forEach(b => b.addEventListener('click', () => { S.sort = b.dataset.s; draw(); box.querySelector(`[data-s="${S.sort}"]`)?.focus(); }));
    box.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => show(R.r.find(r => r.id === b.dataset.r)))); box.querySelector('#lad-ml')?.addEventListener('click', () => { S.line = 99; draw(); }); return top; };
  draw();
}

/** nächstgelegene größere Gemeinde zu einem Punkt */
const nearName = (G, la, lo) => { let b = '', bd = Infinity; for (const x of Object.values(G?.g || {})) { const d = (x[1] - la) ** 2 + ((x[2] - lo) * 0.65) ** 2; if (d < bd) { bd = d; b = x[0]; } } return b; };

export async function renderAusbau(el, ctx, L, G, ags, isNow, pick) {
  const { esc, fmt: f } = ctx, [N, R, F] = await Promise.all([loadEnergie(ctx, 'laden/ausbau.json'), loadEnergie(ctx, 'laden/strecken.json'), loadEnergie(ctx, 'laden/schnell.json')]); if (!isNow()) return;
  if (!N) { el.innerHTML = `<div class="panel"><div class="empty">${t('lad.planSoon')}</div></div>`; return; }
  const own = N.g.find(x => x[NEED.ags] === ags), size = (ew) => { let i = 0; while (i < N.groessen.length && ew >= N.groessen[i]) i++; return i; }, sum = (c) => N.g.reduce((a, x) => a + x[NEED.fAc + c], 0);
  const ownHtml = own ? (() => { const med = N.median[size(own[NEED.ew])], any = CLS.some((_, i) => own[NEED.fAc + i] > 0);
    return `<div class="panel"><div class="panel-head"><div><h2>${t('lad.ownTitle', { name: esc(own[NEED.name]) })}</h2><div class="sub">${t('lad.ownSub', { ew: f(own[NEED.ew]) })}</div></div></div><p class="lad-lead">${any ? t('lad.ownLead', { list: CLS.map((c, i) => (own[NEED.fAc + i] ? `<b>${f(own[NEED.fAc + i])}</b> × ${t(`lad.cls_${c}`)}` : '')).filter(Boolean).join(', ') }) : t('lad.ownOk')}</p>
      <div class="tbl" tabindex="0" role="region" aria-label="${esc(t('lad.ownTitle', { name: own[NEED.name] }))}"><table><thead><tr><th>${t('lad.cCls')}</th><th class="n">${t('lad.cHave')}</th><th class="n">${t('lad.cUsual')}</th><th class="n">${t('lad.cPeakH')}</th><th class="n">${t('lad.cMiss')}</th></tr></thead><tbody>${CLS.map((c, i) => `<tr><td class="wrap">${t(`lad.cls_${c}`)}</td><td class="n">${f(own[NEED.ac + i])}</td><td class="n">${f(med[i] * own[NEED.ew] / 1e4, 0)}</td><td class="n">${pc(f, own[NEED.pAc + i])}</td><td class="n"><b>${f(own[NEED.fAc + i])}</b></td></tr>`).join('')}</tbody></table></div></div>`; })() : '';
  const gaps = (R?.r || []).map(r => { const m = (r.luecke[0] + r.luecke[1]) / 2, p = measured(r.linie, r.km).reduce((a, b) => (Math.abs(b[2] - m) < Math.abs(a[2] - m) ? b : a)); return { r, g: r.luecke[1] - r.luecke[0], ort: nearName(G, p[0], p[1]) }; }).filter(x => x.g >= 40).sort((a, b) => b.g - a.g).slice(0, 8);
  const full = (F?.o || []).filter(s => s[FAST.full] != null && s[FAST.full] >= 0.1 && s[FAST.hpc] >= 2).sort((a, b) => b[FAST.full] * Math.sqrt(b[FAST.hpc]) - a[FAST.full] * Math.sqrt(a[FAST.hpc])).slice(0, 12);
  el.innerHTML = `${ownHtml}<div class="panel" id="lad-need"></div>
    ${gaps.length ? `<div class="panel"><div class="panel-head"><div><h2 data-i18n="lad.gapTitle">${t('lad.gapTitle')}</h2><div class="sub">${t('lad.gapSub')}</div></div></div><ul class="lad-list">${gaps.map(x => `<li><b>${esc(x.ort)}</b>: ${t('lad.gapLine', { line: `${esc(x.r.bab.join(', ') || '')} ${esc(x.r.von)} – ${esc(x.r.nach)}`.trim(), g: f(x.g, 0), a: f(x.r.luecke[0], 0), b: f(x.r.luecke[1], 0) })}</li>`).join('')}</ul></div>` : ''}
    <div class="panel"><div class="panel-head"><div><h2 data-i18n="lad.fullTitle">${t('lad.fullTitle')}</h2><div class="sub">${t('lad.fullSub')}</div></div></div>${full.length ? `<ul class="lad-list">${full.map(s => `<li><b>${pc(f, s[FAST.full])}</b> ${esc(F.op[s[FAST.op]])}, ${esc(s[FAST.name])} (${esc(G?.g?.[s[FAST.ags]]?.[0] || '')}), ${t('lad.stopSite', { n: f(s[FAST.hpc]), kw: f(s[FAST.kw]) })}</li>`).join('')}</ul>` : `<div class="empty">${t('lad.fullSoon')}</div>`}</div>
    ${N.zubau ? '<div class="panel" id="lad-grow"></div>' : ''}<p class="muted small">${esc(t('lad.needSrc', { q: N.quelle || '', d: N.stand || '' }))}</p>`;
  const box = el.querySelector('#lad-need'), draw = () => { const c = CLS.indexOf(S.cls), A = N.g.filter(x => x[NEED.fAc + c] > 0).sort((a, b) => b[NEED.fAc + c] - a[NEED.fAc + c]);
    box.innerHTML = `<div class="panel-head"><div><h2 data-i18n="lad.needTitle">${t('lad.needTitle')}</h2><div class="sub">${t('lad.needSub')}</div></div></div><p class="lad-lead">${t('lad.needLead', { ac: f(sum(0)), dc: f(sum(1)), hpc: f(sum(2)), zero: f(N.g.filter(x => !(x[NEED.ac] + x[NEED.dc] + x[NEED.hpc])).length), n: f(N.g.length) })}</p>
      <div class="lad-ctl"><div class="lad-tog" role="group" aria-label="${esc(t('lad.clsAria'))}">${['hpc', 'dc', 'ac'].map(x => `<button type="button" data-c="${x}" aria-pressed="${S.cls === x}">${t(`lad.f_${x}`)}</button>`).join('')}</div></div>
      <div class="tbl" tabindex="0" role="region" aria-label="${esc(t('lad.needTitle'))}"><table><thead><tr><th>${t('lad.cCity')}</th><th class="n">${t('lad.cMiss')}</th><th class="n">${t('lad.cHave')}</th><th class="n">${t('lad.cPeakH')}</th><th class="n mh">${t('lad.cEw')}</th></tr></thead><tbody>${A.slice(0, S.more).map(x => `<tr><td class="wrap"><button type="button" class="chip" data-a="${esc(x[NEED.ags])}">${esc(x[NEED.name])}</button></td><td class="n"><b>${f(x[NEED.fAc + c])}</b></td><td class="n">${f(x[NEED.ac + c])}</td><td class="n">${pc(f, x[NEED.pAc + c])}</td><td class="n mh">${f(x[NEED.ew])}</td></tr>`).join('')}</tbody></table></div>${A.length > S.more ? `<button type="button" class="chip" id="lad-mn">${t('lad.more', { n: f(Math.min(25, A.length - S.more)), all: f(A.length) })}</button>` : ''}
      <p class="muted small">${t('lad.needNote', { ac: f(N.ziel.ac * 100), dc: f(N.ziel.dc * 100), min: LADEN.minPoints })}</p>`;
    box.querySelectorAll('[data-c]').forEach(b => b.addEventListener('click', () => { S.cls = b.dataset.c; S.more = 15; draw(); box.querySelector(`[data-c="${S.cls}"]`)?.focus(); })); box.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => pick(b.dataset.a))); box.querySelector('#lad-mn')?.addEventListener('click', () => { S.more += 25; draw(); }); };
  draw(); if (N.zubau) growth(el.querySelector('#lad-grow'), ctx, N.zubau);
}
/** Zubau je Monat (Schnellladen ab 150 kW und übrige) und Bestand in 12 Monaten */
function growth(box, ctx, Z) {
  const { esc, fmt: f } = ctx, n = Z.monate.length, W = Math.max(320, Math.min(1100, Math.round((box.clientWidth || 800) - 40))), H = 180, pl = 44, pb = 24, pt = 10, v = Z.v.map(x => x[2]), top = Math.max(100, Math.ceil(Math.max(...v) / 500) * 500), bw = (W - pl - 8) / n, y = (q) => pt + (H - pt - pb) * (1 - q / top), c = seriesColor(1), mon = (k, o) => dateFmt({ timeZone: 'UTC', ...o }).format(new Date(`${k}-15T00:00:00Z`));
  const cs = chartSpec({ n, x: (i) => pl + bw * (i + 0.5), top: pt, bottom: H - pb, head: (i) => mon(Z.monate[i], { month: 'long', year: 'numeric' }), label: t('lad.growTitle'), colHead: t('lad.cMonth'), cols: ['hpc', 'dc', 'ac'].map(k => t(`lad.cls_${k}`)), cell: (i, k) => f(Z.v[i][2 - k]), rows: (i) => [2, 1, 0].map(k => ({ color: k === 2 ? c : 'transparent', label: t(`lad.cls_${CLS[k]}`), value: f(Z.v[i][k]) })) });
  box.innerHTML = `<div class="panel-head"><div><h2 data-i18n="lad.growTitle">${t('lad.growTitle')}</h2><div class="sub">${t('lad.growSub')}</div></div></div><p class="lad-lead">${t('lad.growLead', { a: f(Z.letzte[2]), b: f(Z.davor[2]), now: f(Z.bestand[2]), then: `<b>${f(Z.in12[2])}</b>` })}</p>
    <div class="lad-chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t('lad.growTitle'))}" ${cs.attrs}>${[0, 0.5, 1].map(k => `<line class="gl" x1="${pl}" x2="${W - 8}" y1="${y(top * k)}" y2="${y(top * k)}"/><text x="${pl - 5}" y="${y(top * k) + 4}" text-anchor="end">${f(top * k)}</text>`).join('')}${v.map((q, i) => `<rect x="${(pl + bw * i + 1).toFixed(1)}" y="${y(q).toFixed(1)}" width="${Math.max(2, bw - 2).toFixed(1)}" height="${(H - pb - y(q)).toFixed(1)}" rx="2" fill="${c}"/>`).join('')}${Z.monate.map((k, i) => (i % 6 ? '' : `<text x="${(pl + bw * i).toFixed(1)}" y="${H - 7}">${mon(k, { month: 'short', year: '2-digit' })}</text>`)).join('')}</svg></div>${tableButton(cs.id)}<p class="muted small">${t('lad.growNote')}</p>`;
}
