// @ts-check
// Mobility Pulse — Reiter ÖPNV, Live-Karte: Fahrzeuge als Schildchen mit Liniennamen, Farbe nach Verspätung, Filter je Verkehrsmittel,
// Linienwege (Station → Station im Streckenverlauf aus wege/<AGS>.json, sonst Luftlinie) und Sharing-Fahrzeuge als zweite Ebene. Die Lage rechnet die
// Seite jede Sekunde aus den zuletzt gemeldeten Haltezeiten neu (lib/pulse-oepnv-wege.js positionAlong); jede Minute fragt sie nach einer neueren
// Meldung des Sammlers. Ausfälle (seit 17.11.2026) getrennt von Verspätungen: ausgefallene Halte (×), Fahrten mit ausgefallenen Halten (Ring),
// ganz ausgefallene Fahrten (gestrichelt) und Stationen mit Ausfällen in eigener Farbe (tokens.js PT_CANCEL). Seit 20.11.2026 (Format 1.9) auch Fahrten
// ohne Echtzeit nach Fahrplan (Quelle 'fahrplan', Schild gestrichelt, abschaltbar); Fahrten im Strom haben die Halte zwischen den gemeldeten aus dem Fahrplan.
import * as NZ from './pulse-oepnv-karte.js';
import * as WG from './pulse-oepnv-wege.js';
import * as AN from './pulse-oepnv-ankunft.js';
import { HIT, DELAY, seriesColor, moreColor, ptCancelColor, delayColor, themed } from './tokens.js';
import { t, dateFmt } from './i18n.js';
import { findHtml, bindFind, countdowns } from './oepnv-tafel.js';
import { bindMeine } from './oepnv-meine.js';
import { ZONE } from './pulse-zone.js';

/** Zustand der Karte; web/oepnv.js setzt live und fleet vor setupMap */
export const M = { city: /** @type {any} */ (null), map: /** @type {any} */ (null), veh: /** @type {any} */ (null), share: /** @type {any} */ (null), paths: /** @type {any} */ (null), hi: /** @type {any} */ (null), timer: 0, live: /** @type {any} */ (null), fleet: /** @type {any[] | null} */ (null),
  hot: /** @type {any[]} */ ([]), showShare: false, showPaths: true, showCancel: true, showPlan: true, off: /** @type {Set<string>} */ (new Set()), marks: /** @type {any[]} */ ([]), status: '',
  wege: /** @type {ReturnType<typeof WG.wegeLookup> | null} */ (null), cover: /** @type {{ hit: number, miss: number } | null} */ (null), skipShare: 0.15,
  onlyLine: /** @type {string | null} */ (null), focus: /** @type {any} */ (null), fx: /** @type {any} */ (null) };
const MODE_KEY = { bus: 'pt.artBus', tram: 'pt.artTram', ubahn: 'pt.artUbahn', sbahn: 'pt.artSbahn', regio: 'pt.artRegio', fern: 'pt.artFern', bahn: 'pt.artBahn', sonst: 'pt.artSonst' };
export const modeTxt = (/** @type {string} */ a) => t(MODE_KEY[/** @type {keyof typeof MODE_KEY} */ (a)] || 'pt.artSonst');
const MODE_ORDER = ['bus', 'tram', 'ubahn', 'sbahn', 'regio', 'fern', 'bahn', 'sonst'];
const modeColor = (/** @type {string} */ a) => { const i = MODE_ORDER.indexOf(a); return i >= 0 && i < 6 ? seriesColor(i) : moreColor(); };
/** Verspätung im Schild ab 2 Min. („+7“): trägt die Stufe auch ohne Farbe (Runde AM) */
const delayTag = (/** @type {number | null} */ d) => (d != null && d >= 120 ? `<b class="pt-dl">+${Math.round(d / 60)}</b>` : '');
/** Fahrt ohne Echtzeit, nach Fahrplan (Format 1.9, achtes Feld) */
const isPlan = (/** @type {any[]} */ r) => r[7] === 'fahrplan';
const timeTxt = (/** @type {number} */ ms) => (ms ? dateFmt({ hour: '2-digit', minute: '2-digit', timeZone: ZONE }).format(new Date(ms)) : '–');
const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
export const KARTE_CSS = `#pt-prog .fv-bar{display:inline-block;height:.5rem;background:var(--accent);border-radius:2px;margin-left:var(--s2);vertical-align:middle}#pt-prog .bars .t{display:inline-block;min-width:3.5rem}#pt-prog .fv-keys{display:flex;flex-wrap:wrap;gap:var(--s1) var(--s4);font-size:.75rem;color:var(--fg-2);margin-top:var(--s2)}#pt-prog .fv-keys i{display:inline-block;width:14px;height:3px;border-radius:2px;margin-right:5px;vertical-align:3px}#pt-prog .pt-prog-chart{margin:var(--s3) 0}#pt-prog .chart text{font-size:11px;fill:var(--fg-2)}#pt-prog .chart .grid{stroke:var(--line);stroke-width:1}#pt-prog .pt-infl{border-left:3px solid var(--accent);padding-left:var(--s3)}
.pt-find{margin:var(--s2) 0}.pt-find input{min-width:min(16rem,100%);max-width:100%;-webkit-appearance:none;appearance:none}.pt-find h3{margin:var(--s3) 0 var(--s2)}
.pt-veh{display:inline-block;transform:translate(-50%,-50%);white-space:nowrap;font-weight:600;font-size:.6875rem;line-height:1;padding:3px 5px;border-radius:9px;background:var(--panel);color:var(--fg);border:2px solid var(--c);box-shadow:0 1px 2px rgba(0,0,0,.25)}
.pt-veh.rail{border-radius:3px}
.pt-veh.plan{border-style:dashed;color:var(--muted)}
.pt-far .pt-veh.plan{background:var(--panel);border:2px dashed var(--c)}
.pt-legend i.plan{background:transparent!important;border:2px dashed var(--c)}
.pt-far .pt-veh{font-size:0;padding:0;width:10px;height:10px;border-radius:50%;background:var(--c);border-color:var(--panel)}
.pt-far .pt-veh.rail{border-radius:2px}
.pt-modes{display:flex;flex-wrap:wrap;gap:var(--s2) var(--s3);margin:var(--s2) 0;font-size:.875rem}
.pt-modes label{display:inline-flex;align-items:center;gap:6px}
.pt-modes i{display:inline-block;width:14px;height:3px;border-radius:2px}
.pt-veh.skip{box-shadow:0 0 0 2px var(--panel),0 0 0 4px var(--x)}
.pt-far .pt-veh.skip{box-shadow:0 0 0 2px var(--x)}
.pt-x{display:inline-block;transform:translate(-50%,-50%);font-weight:700;font-size:.875rem;line-height:1;color:var(--x);text-shadow:0 0 2px var(--panel),0 0 2px var(--panel)}
.pt-legend i.ring{background:transparent!important;border:2px solid var(--x)}
.pt-legend i.dash{width:16px;height:0;border-radius:0;border-top:2px dashed var(--x);background:transparent!important}
.pt-legend b.x{color:var(--x);margin-right:6px}
.pt-dest{display:none;font-weight:500}
.pt-dl{margin-left:3px;font-weight:700;color:color-mix(in srgb,var(--c) 70%,var(--fg))}
.pt-near .pt-dest{display:inline}
.pt-pop{font-size:.8125rem;line-height:1.4}
.pt-pop ol{margin:4px 0 0;padding-left:0;list-style:none}
.pt-pop li{display:flex;gap:8px}
.pt-pop li b{font-variant-numeric:tabular-nums;min-width:3.2em}
.pt-ans{margin:0;padding-left:0;list-style:none}
.pt-ans li{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}
.pt-amp{font-weight:600;white-space:nowrap}
.pt-amp::before{content:'●';margin-right:4px}
.pt-amp.ok::before{content:'✓';color:var(--ok)}
.pt-amp.knapp::before{content:'!';color:var(--warn)}
.pt-amp.wackelt::before{content:'✕';color:var(--bad)}
.pt-save{border:0;background:none;color:var(--accent);cursor:pointer;font-size:1em;padding:0 2px;min-width:24px;min-height:24px}`;

/** Abschnitte mit Verspätungszuwachs (11.12.2026, ÖPNV-4) als rote Linien; rows = abschnitte.tag bzw. bands[b], leer = entfernen @param {any[][]} rows */
export function showSegs(rows) {
  if (!M.map || typeof L === 'undefined') return false; M.segs ||= L.layerGroup().addTo(M.map); M.segs.clearLayers(); if (!rows?.length) return true;
  const c = getComputedStyle(document.documentElement).getPropertyValue('--bad').trim() || HIT.miss, mx = Math.max(...rows.map(r => r[10]));
  for (const r of rows) L.polyline(/** @type {any} */ ([[r[4], r[5]], [r[6], r[7]]]), { color: c, weight: 3 + 5 * (r[10] / mx), opacity: 0.9 }).bindTooltip(`${r[0]}: ${r[2]} → ${r[3]}`).addTo(M.segs);
  M.map.fitBounds(/** @type {any} */ (rows.flatMap(r => [[r[4], r[5]], [r[6], r[7]]])), { padding: [30, 30], maxZoom: 15 }); return true;
}
/** Anschluss-Hotspots (12.12.2026, N-5): Stationen, Größe nach Anteil geplatzter Umstiege @param {any[][]} rows */
export function showHot(rows) {
  if (!M.map || typeof L === 'undefined') return false; M.gaps ||= L.layerGroup().addTo(M.map); M.gaps.clearLayers(); if (!rows?.length) return true;
  const c = getComputedStyle(document.documentElement).getPropertyValue('--bad').trim() || HIT.miss;
  for (const r of rows) L.circleMarker([r[1], r[2]], { radius: 5 + Math.min(12, r[5] * 60), weight: 2, color: c, fillColor: c, fillOpacity: 0.45 }).bindTooltip(`${r[0]}: ${Math.round(r[5] * 1000) / 10} %`).addTo(M.gaps);
  M.map.fitBounds(/** @type {any} */ (rows.map(r => [r[1], r[2]])), { padding: [30, 30], maxZoom: 15 }); return true;
}
/** Lückenfüller (11.12.2026, ÖPNV-9): Haltestellen mit Taktlücke nach Sharing in der Lücke – meist keins (unter 50 % der Läufe): gefüllter Kreis,
 * meist da: Ring, unbeobachtet: grau gestrichelt. Seit Runde AM trägt die Form die Aussage, die Farbe (rot/grün) nur zusätzlich. @param {any[][]} rows */
export function showGaps(rows) {
  if (!M.map || typeof L === 'undefined') return false; M.gaps ||= L.layerGroup().addTo(M.map); M.gaps.clearLayers(); if (!rows?.length) return true;
  const css = (/** @type {string} */ v, /** @type {string} */ fb) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || fb, seen = new Set();
  for (const r of rows) { const k = `${r[1]},${r[2]}`; if (seen.has(k)) continue; seen.add(k); const unk = r[8] == null, has = !unk && r[8] >= 0.5, c = unk ? HIT.none : has ? css('--ok', HIT.ok) : css('--bad', HIT.miss);
    L.circleMarker([r[1], r[2]], { radius: has ? 6 : 7, weight: has ? 3 : 2, color: c, fillColor: c, fillOpacity: unk ? 0.15 : has ? 0 : 0.75, dashArray: unk ? '3 3' : undefined }).bindTooltip(`${r[0]}: ${String(Math.floor(r[4] / 60)).padStart(2, '0')}:${String(r[4] % 60).padStart(2, '0')}–${String(Math.floor(r[5] / 60) % 24).padStart(2, '0')}:${String(r[5] % 60).padStart(2, '0')}`).addTo(M.gaps); }
  M.map.fitBounds(/** @type {any} */ (rows.map(r => [r[1], r[2]])), { padding: [30, 30], maxZoom: 15 }); return true;
}
export function stopTimer() { if (M.timer) { clearInterval(M.timer); M.timer = 0; } }
/** Tafel der Karte: Schalter, Legende, Kasten, Statuszeile */
/** @param {any} ctx @param {string} name @param {any} live */
export function mapPanel(ctx, name, live, lineRows = []) {
  if (!live) return `<div class="panel"><div class="panel-head"><div><h2>${t('pt.mapTitle', { name })}</h2><div class="sub">${t('pt.mapSub')}</div></div></div><div class="empty">${t('pt.mapEmpty')}</div></div>`;
  const cnt = /** @type {Record<string, number>} */ ({}); let nPlan = 0; for (const r of live.trips || []) { cnt[r[1]] = (cnt[r[1]] || 0) + 1; if (isPlan(r)) nPlan++; }
  const modes = MODE_ORDER.filter(a => cnt[a]), cc = ptCancelColor();
  return `<div class="panel"><div class="panel-head"><div><h2>${t('pt.mapTitle', { name })}</h2><div class="sub">${t('pt.mapSub')}</div></div></div>
    <div id="pt-meine" aria-live="polite"></div>
    <fieldset class="pt-modes" id="pt-modes"><legend class="small muted">${t('pt.modesLegend')}</legend>${modes.map(a => `<label><input type="checkbox" data-mode="${a}"${M.off.has(a) ? '' : ' checked'}><i style="background:${modeColor(a)}"></i>${modeTxt(a)} (${ctx.fmt(cnt[a])})</label>`).join('')}</fieldset>
    <div class="pt-bar"><label><input type="checkbox" id="pt-paths"${M.showPaths ? ' checked' : ''}> ${t('pt.pathsToggle')}</label><label><input type="checkbox" id="pt-cancel"${M.showCancel ? ' checked' : ''}> ${t('pt.cancelToggle')}</label>${nPlan ? `<label><input type="checkbox" id="pt-plan"${M.showPlan ? ' checked' : ''}> ${t('pt.planToggle', { n: ctx.fmt(nPlan) })}</label>` : ''}<label><input type="checkbox" id="pt-share"${M.showShare ? ' checked' : ''}${M.fleet ? '' : ' disabled'}> ${t('pt.shareToggle')}</label></div>
    <div class="pt-legend" style="--x:${cc}"><span class="small muted">${t('pt.legDelay')}</span><span><i style="background:${themed(DELAY.ok)}"></i>${t('pt.legOk')}</span><span><i style="background:${themed(DELAY.late2)}"></i>${t('pt.legLate2')}</span><span><i style="background:${themed(DELAY.late5)}"></i>${t('pt.legLate5')}</span><span><i style="background:${themed(DELAY.none)}"></i>${t('pt.legNone')}</span>${nPlan ? `<span><i class="plan" style="--c:${themed(DELAY.none)}"></i>${t('pt.legPlan')}</span>` : ''}<span><i style="background:transparent;border:2px solid ${themed(DELAY.late5)}"></i>${t('pt.legHotLate')}</span></div>
    <div class="pt-legend" style="--x:${cc};margin-top:var(--s2)"><span class="small muted">${t('pt.legCancelHead')}</span><span><b class="x" aria-hidden="true">×</b>${t('pt.legSkipStop')}</span><span><i class="ring"></i>${t('pt.legSkipVeh')}</span><span><i class="dash"></i>${t('pt.legCancel')}</span><span><i class="ring"></i>${t('pt.legHotSkip')}</span><span><i class="sq" style="background:${HIT.over}"></i>${t('pt.legShare')}</span></div>
    ${findHtml(ctx, live, lineRows)}
    <div id="pt-map" class="pt-map" role="application" aria-label="${ctx.esc(t('pt.mapTitle', { name }))}"></div><p class="small" id="pt-map-status" aria-live="polite"></p>
    <p class="small" id="pt-cancel-sum">${cancelSummary(ctx, live)}</p>
    <p class="muted small" id="pt-paths-note">${pathsNote(ctx, name)}</p>
    <p class="muted small">${t('pt.mapNote', { min: live.aheadMin || 45 })}</p></div>`;
}
/** Satz zu den ganz ausgefallenen Fahrten (Live-Datei ausfall, gefiltert nach den gewählten Verkehrsmitteln) */
/** @param {any} ctx @param {any} live */
function cancelSummary(ctx, live) {
  const A = live?.ausfall; if (!A) return '';
  const lines = (A.lines || []).filter((/** @type {any[]} */ l) => !M.off.has(l[1])), rows = (A.rows || []).filter((/** @type {any[]} */ r) => !M.off.has(r[1]));
  const n = lines.reduce((x, l) => x + l[2], 0), nt = lines.reduce((x, l) => x + l[3], 0); if (!n) return t('pt.cancelNone');
  const list = lines.slice(0, 8).map((/** @type {any[]} */ l) => `${ctx.esc(l[0] || t('pt.noLine'))}${l[2] > 1 ? ` (${ctx.fmt(l[2])})` : ''}`).join(', ') + (lines.length > 8 ? `, ${t('pt.cancelMore', { n: ctx.fmt(lines.length - 8) })}` : '');
  return t(rows.length ? 'pt.cancelSum' : 'pt.cancelSumNoTime', { n: `<b>${ctx.fmt(n)}</b>`, list, w: ctx.fmt(rows.length), min: ctx.fmt(live.aheadMin || 45), nt: ctx.fmt(nt) });
}
/** Satz zu den Linienwegen: Anteil im Streckenverlauf (gezählt beim Zeichnen) oder Luftlinie */
/** @param {any} ctx @param {string} name */
function pathsNote(ctx, name) {
  const c = M.cover;
  if (!M.wege) return t('pt.pathsAir', { name });
  if (!c || !(c.hit + c.miss)) return t('pt.pathsGeo');
  return t('pt.pathsShare', { p: ctx.fmt(Math.round(100 * c.hit / (c.hit + c.miss))), n: ctx.fmt(c.hit + c.miss) }) + (c.miss ? ` ${t('pt.pathsHidden', { n: ctx.fmt(c.miss) })}` : '');
}
/** Streckenverlauf je Abschnitt eines Wegs [lat, lon, dt, …] (Index i = Abschnitt von Station i−1 nach i) oder null */
/** @param {string} art @param {number[]} w */
function geomOf(art, w) {
  const n = w.length / 3, out = /** @type {Array<{ pts: number[][], cum: number[] } | null>} */ ([null]);
  for (let i = 1; i < n; i++) { const g = M.wege ? M.wege.get(art, w[3 * i - 3], w[3 * i - 2], w[3 * i], w[3 * i + 1]) : null; out.push(g ? { pts: g, cum: WG.cumLen(g) } : null); }
  return out;
}
/** Index des nächsten Halts eines Wegs zum jetzigen Zeitpunkt (erster Punkt nach jetzt) oder −1 */
/** @param {number[]} w */
const nextIx = (w) => { const dt = (Date.now() - (M.live?.at || 0)) / 1000; for (let i = 0; i < w.length / 3; i++) if (w[3 * i + 2] > dt) return i; return -1; };
/** Kopfzeile eines Fahrzeugs: Linie, Ziel, Verkehrsmittel */
/** @param {any} ctx @param {any[]} r */
const vehHead = (ctx, r) => `<b>${ctx.esc(r[0] || t('pt.noLine'))}</b>${r[5] ? ` → ${ctx.esc(r[5])}` : ''} (${modeTxt(r[1])})`;
/** Hinweis beim Darüberfahren: Ziel, nächster Halt mit Uhrzeit, Verspätung, ausgefallene Halte */
/** @param {any} ctx @param {any[]} r */
function vehTip(ctx, r) {
  const [, , delay, w, skipped, , hix] = r, names = M.live?.names || [], i = nextIx(w), ns = skipped ? skipped.length / 2 : 0;
  const next = i >= 0 ? t('pt.vehNext', { name: ctx.esc(names[hix?.[i]] ?? '?'), time: timeTxt((M.live?.at || 0) + w[3 * i + 2] * 1000) }) : t('pt.vehEnd');
  const late = isPlan(r) ? t('pt.planTip') : delay == null ? t('pt.noDelay') : delay >= 60 ? t('pt.delayMin', { n: ctx.fmt(Math.round(delay / 60)) }) : t('pt.onTime');
  return `${vehHead(ctx, r)}<br>${next}<br>${late}${ns ? `<br>${t('pt.skipTip', { n: ctx.fmt(ns) })}` : ''}`;
}
/** Klick: die nächsten Halte mit Uhrzeit (aus den gemeldeten Haltezeiten, Verspätung eingerechnet) */
/** @param {any} ctx @param {any[]} r */
function vehPopup(ctx, r) {
  const w = r[3], hix = r[6] || [], names = M.live?.names || [], i0 = nextIx(w), rows = [];
  if (i0 < 0) return `<div class="pt-pop">${vehHead(ctx, r)}<div class="muted small">${t('pt.vehEnd')}</div></div>`;
  // Ankunfts-Prognose (11.12.2026, ÖPNV-2): gemeldete Zeit + gelernte Änderung der Verspätung bis zu diesem Halt, Band p10–p90; nur mit Echtzeit
  const doc = !isPlan(r) && r[2] != null ? M.city?.ankunft : null, now = Date.now(); let land = false;
  for (let i = i0; i < w.length / 3 && rows.length < 10; i++) {
    const at = (M.live?.at || 0) + w[3 * i + 2] * 1000, d0 = r[2] / 60, b = doc ? AN.arrivalBand(doc, r[1], d0, (at - now) / 60e3) : null; if (b?.src === 'land') land = true;
    const arr = b ? ` <span class="muted">${t('pt.vehArr', { time: timeTxt(at + (b.mid - d0) * 60e3), lo: timeTxt(at + (b.lo - d0) * 60e3), hi: timeTxt(at + (b.hi - d0) * 60e3) })}</span>` : '';
    rows.push(`<li><b>${timeTxt(at)}</b><span>${ctx.esc(names[hix[i]] ?? '?')}${arr}</span></li>`);
  }
  const note = doc && rows.some(x => x.includes('class="muted"')) ? `<div class="muted small">${t('pt.vehArrNote')}${land ? ` ${t('pt.vehArrLand')}` : ''}</div>` : '';
  return `<div class="pt-pop">${vehHead(ctx, r)}<div class="muted small">${t(isPlan(r) ? 'pt.vehStopsPlan' : 'pt.vehStops')}</div><ol>${rows.join('')}</ol>${note}</div>`;
}
/** Schildchen, Linienwege und Ausfälle aus M.live neu aufbauen (neue Meldung, Filter geändert) */
/** @param {any} ctx */
function rebuild(ctx) {
  if (!M.map) return; M.veh.clearLayers(); M.paths.clearLayers(); M.hi.clearLayers(); M.marks = [];
  const trips = (M.live?.trips || []).filter((/** @type {any[]} */ r) => !M.off.has(r[1]) && (!M.onlyLine || r[0] === M.onlyLine) && (M.showPlan || !isPlan(r))), cc = ptCancelColor();
  if (M.showPaths) {
    // nur im Streckenverlauf (Gleise, für Busse Straßen); Luftlinien von Halt zu Halt ergaben ein unlesbares Strichgewirr, die Fahrzeuge fahren dort trotzdem
    let hit = 0, miss = 0;
    for (const [art, segs] of NZ.segmentsOf(trips)) for (const s of segs) {
      const g = M.wege ? M.wege.get(art, s.a[0], s.a[1], s.b[0], s.b[1]) : null; if (!g) { miss++; continue; } hit++;
      L.polyline(/** @type {any} */ (g), { color: modeColor(art), weight: art === 'bus' ? 2 : 3, opacity: art === 'bus' ? 0.55 : 0.75, interactive: false }).addTo(M.paths);
    }
    M.cover = { hit, miss };
  }
  // gestörte Stationen der letzten Stunden: Kreis mit 300 m, Farbe nach Ursache (Ausfälle oder Verspätungen), kräftiger, wenn kein Sharing-Fahrzeug in der Nähe steht
  for (const h of M.hot || []) {
    // außerhalb des Geschäftsgebiets (level out): grau, dort kann kein Sharing einspringen
    const skip = h.n > 0 && h.skip >= M.skipShare * h.n, out = h.level === 'out', col = out ? themed(DELAY.none) : skip ? cc : themed(DELAY.late5);
    L.circle(/** @type {any} */ ([h.lat, h.lon]), { radius: 300, color: col, weight: h.level === 'none' ? 3 : 1.5, dashArray: h.level === 'none' ? undefined : '4 4', fillOpacity: h.level === 'none' ? 0.18 : out ? 0.03 : 0.06 })
      .bindTooltip(`${ctx.esc(h.name)}: ${t(skip ? 'pt.nowTipSkip' : 'pt.nowTipLate', { skip: ctx.fmt(h.skip), late: ctx.fmt(h.late), n: ctx.fmt(h.n) })}${out ? ` · ${t('pt.nowOut')}` : ''}`).addTo(M.paths);
  }
  // ganz ausgefallene Fahrten mit Zeit im Fenster: gestrichelt auf ihrem Weg
  if (M.showCancel) for (const [line, art, w, ziel] of (M.live?.ausfall?.rows || []).filter((/** @type {any[]} */ r) => !M.off.has(r[1]) && (!M.onlyLine || r[0] === M.onlyLine))) {
    if (!w || w.length < 6) continue; const geo = geomOf(art, w);
    L.polyline(/** @type {any} */ (WG.pathPoints(w, (i) => geo[i])), { color: cc, weight: 3, opacity: 0.85, dashArray: '6 6' }).bindTooltip(t('pt.cancelTip', { line: `${ctx.esc(line || t('pt.noLine'))}${ziel ? ` → ${ctx.esc(ziel)}` : ''}`, art: modeTxt(art), time: timeTxt((M.live.at || 0) + w[2] * 1000) })).addTo(M.paths);
  }
  /** @type {Map<string, { p: number[], lines: Set<string> }>} */ const gone = new Map();
  for (const r of trips) {
    const [line, kind, delay, w, skipped, ziel] = r, rail = kind !== 'bus' && kind !== 'tram', ns = skipped ? skipped.length / 2 : 0;
    const mk = L.marker(/** @type {any} */ ([w[0], w[1]]), { icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<span class="pt-veh${rail ? ' rail' : ''}${ns ? ' skip' : ''}${isPlan(r) ? ' plan' : ''}" style="--c:${delayColor(delay)};--x:${cc}">${ctx.esc(line || '?')}${delayTag(delay)}${ziel ? `<span class="pt-dest"> → ${ctx.esc(ziel)}</span>` : ''}</span>` }), keyboard: false, zIndexOffset: rail ? 200 : 0 })
      .bindTooltip(() => vehTip(ctx, r)).bindPopup(() => vehPopup(ctx, r), { maxWidth: 300 });
    const geo = geomOf(kind, w);
    // Klick: Weg dieses Fahrzeugs hervorheben (bis zu den gemeldeten nächsten Halten, im Streckenverlauf)
    mk.on('click', () => { mk.closeTooltip(); M.hi.clearLayers(); L.polyline(/** @type {any} */ (WG.pathPoints(w, (i) => geo[i])), { color: delayColor(delay), weight: 5, opacity: 0.9, interactive: false }).addTo(M.hi); for (let i = 0; i + 2 < w.length; i += 3) L.circleMarker(/** @type {any} */ ([w[i], w[i + 1]]), { radius: 3, color: delayColor(delay), weight: 2, fillOpacity: 1, interactive: false }).addTo(M.hi); });
    M.marks.push({ mk, w, geo, delay, plan: isPlan(r), on: false });
    if (skipped) for (let i = 0; i + 1 < skipped.length; i += 2) { const k = `${skipped[i]},${skipped[i + 1]}`; let g = gone.get(k); if (!g) gone.set(k, g = { p: [skipped[i], skipped[i + 1]], lines: new Set() }); g.lines.add(line || t('pt.noLine')); }
  }
  // ausgefallene Halte fahrender Fahrten: × an der Station
  if (M.showCancel) for (const g of gone.values()) L.marker(/** @type {any} */ (g.p), { icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<span class="pt-x" style="--x:${cc}">×</span>` }), keyboard: false, zIndexOffset: 300 }).bindTooltip(t('pt.skipStopTip', { lines: ctx.esc([...g.lines].slice(0, 6).join(', ')) })).addTo(M.paths);
}
/** Lage aller Fahrzeuge zum jetzigen Zeitpunkt setzen; Statuszeile nur schreiben, wenn sich ihr Text ändert */
/** @param {any} ctx @param {HTMLElement} el */
export function tick(ctx, el) {
  const live = M.live, st = el.querySelector('#pt-map-status'); if (!M.map) return;
  const dt = live ? (Date.now() - live.at) / 1000 : Infinity, stale = !live || dt > (live.aheadMin || 45) * 60; let n = 0, late = 0, plan = 0;
  for (const x of M.marks) {
    const p = stale ? null : WG.positionAlong(x.w, dt, (i) => x.geo[i], 120, true);
    if (!p) { if (x.on) { M.veh.removeLayer(x.mk); x.on = false; } continue; }
    x.mk.setLatLng(p); if (!x.on) { x.mk.addTo(M.veh); x.on = true; } n++; if (x.plan) plan++; else if (x.delay != null && x.delay >= 300) late++;
  }
  const txt = !live ? t('pt.mapNone') : stale ? t('pt.mapStale', { time: timeTxt(live.at), min: live.aheadMin || 45 }) : t('pt.mapStatus2', { n: ctx.fmt(n), late: ctx.fmt(late), time: timeTxt(live.at), age: ctx.fmt(Math.max(0, Math.round(dt / 60))), share: M.showShare && M.fleet ? t('pt.mapShare', { n: ctx.fmt(M.fleet.length) }) : '' }) + (plan ? ` ${t('pt.mapPlan', { n: ctx.fmt(plan) })}` : '');
  if (st && txt !== M.status) { st.textContent = txt; M.status = txt; }
}
function drawShare() { if (!M.share) return; M.share.clearLayers(); if (M.showShare && M.fleet) for (const v of M.fleet) L.rectangle([[v.lat - 0.00006, v.lon - 0.00009], [v.lat + 0.00006, v.lon + 0.00009]], { color: HIT.over, weight: 1, fillOpacity: 0.7, interactive: false }).addTo(M.share); }
/** Karte anlegen und laufen lassen. reload(): lädt die Datei der Fahrzeugwege neu (Rückgabe Dokument oder null) */
/** @param {any} ctx @param {HTMLElement} el @param {any[][]} rows @param {() => Promise<any>} reload */
export function setupMap(ctx, el, rows, reload) {
  const box = /** @type {HTMLElement | null} */ (el.querySelector('#pt-map')); if (!box || typeof L === 'undefined') return;
  M.map?.remove(); M.map = null; M.status = ''; M.segs = null; M.gaps = null; // Ebenen der alten Karte (Abschnitte, Lückenfüller) nicht weiterverwenden
  const still = reduced();
  M.map = L.map(box, { zoomControl: false, zoomAnimation: !still, fadeAnimation: !still, markerZoomAnimation: !still, preferCanvas: true });
  L.control.zoom({ zoomInTitle: t('common.zoomIn'), zoomOutTitle: t('common.zoomOut') }).addTo(M.map);
  M.map.attributionControl?.setPrefix(`<a href="https://leafletjs.com" title="${t('common.leafletTitle')}" lang="en">Leaflet</a>`);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: `${t('app.openstreetmapContributors')}, ${ctx.esc(M.live?.attribution || NZ.NETZ_ATTRIBUTION)}` }).addTo(M.map);
  M.paths = L.layerGroup().addTo(M.map); M.share = L.layerGroup().addTo(M.map); M.hi = L.layerGroup().addTo(M.map); M.fx = L.layerGroup().addTo(M.map); M.veh = L.layerGroup().addTo(M.map);
  M.onlyLine = null; M.focus = null;
  const far = () => { box.classList.toggle('pt-far', M.map.getZoom() < 13); box.classList.toggle('pt-near', M.map.getZoom() >= 15); }; M.map.on('zoomend', far);
  const pts = /** @type {any[]} */ ((rows || []).slice(0, 60).map(r => [r[2], r[3]]));
  if (pts.length) M.map.fitBounds(L.latLngBounds(pts).pad(0.05)); else M.map.setView([51.2, 10.4], 6);
  const meine = bindMeine(ctx, el, () => M.live, () => M.city); // Meine Verbindungen (11.12.2026, ÖPNV-8)
  const notes = () => { const a = el.querySelector('#pt-cancel-sum'), b = el.querySelector('#pt-paths-note'), nm = ctx.muniName?.(ctx.state.scope) || ctx.state.scope; if (a) a.innerHTML = cancelSummary(ctx, M.live); if (b) b.textContent = pathsNote(ctx, nm); meine(); };
  far(); rebuild(ctx); notes(); drawShare(); tick(ctx, el); stopTimer();
  el.querySelector('#pt-share')?.addEventListener('change', (e) => { M.showShare = /** @type {HTMLInputElement} */ (e.target).checked; drawShare(); tick(ctx, el); });
  el.querySelector('#pt-paths')?.addEventListener('change', (e) => { M.showPaths = /** @type {HTMLInputElement} */ (e.target).checked; rebuild(ctx); tick(ctx, el); });
  el.querySelector('#pt-cancel')?.addEventListener('change', (e) => { M.showCancel = /** @type {HTMLInputElement} */ (e.target).checked; rebuild(ctx); tick(ctx, el); });
  el.querySelector('#pt-plan')?.addEventListener('change', (e) => { M.showPlan = /** @type {HTMLInputElement} */ (e.target).checked; rebuild(ctx); notes(); tick(ctx, el); });
  // Suche: Linie filtert die Karte, Station zeigt die Abfahrtstafel und rückt sie in die Mitte (F29/F35)
  bindFind(ctx, el, () => M.live, () => M.fleet, {
    onLine: (l) => { M.onlyLine = l; rebuild(ctx); tick(ctx, el); },
    onStation: (st) => { M.focus = st; M.fx.clearLayers(); if (st && Number.isFinite(st.lat)) { L.circleMarker([st.lat, st.lon], { radius: 14, weight: 3, color: HIT.none, fill: false, interactive: false }).addTo(M.fx); M.map.setView([st.lat, st.lon], Math.max(M.map.getZoom(), 15)); } },
  }, () => M.city);
  for (const c of el.querySelectorAll('#pt-modes input')) c.addEventListener('change', () => { const a = /** @type {HTMLElement} */ (c).dataset.mode || ''; if (/** @type {HTMLInputElement} */ (c).checked) M.off.delete(a); else M.off.add(a); rebuild(ctx); notes(); tick(ctx, el); });
  // Lage jede Sekunde (ruhig gestellt: alle 15 s), neue Meldung jede Minute; endet, wenn die Ansicht den Kasten nicht mehr zeigt
  let ticks = 0, busy = false; const every = still ? 15000 : 1000, ags = ctx.state.scope;
  M.timer = window.setInterval(async () => {
    if (!document.body.contains(box) || ctx.state.scope !== ags) { stopTimer(); return; }
    if (box.offsetParent === null || document.hidden) return;
    if (++ticks % Math.round(60000 / every) === 0 && !busy) { busy = true; try { const nl = await reload(); if (nl?.at > (M.live?.at || 0)) { M.live = nl; rebuild(ctx); notes(); el.dispatchEvent(new Event('pt-live')); } } finally { busy = false; } }
    tick(ctx, el); if (ticks % Math.round(15000 / every) === 0) countdowns(el); if (ticks % Math.round(300000 / every) === 0) el.dispatchEvent(new Event('pt-live')); // Tafel alle 5 Min. ohne Abgefahrene
  }, every);
}
