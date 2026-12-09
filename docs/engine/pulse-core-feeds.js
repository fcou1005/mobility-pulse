// @ts-check
// Mobility Pulse — Kern – Landes- und Betreiberfeed kombinieren, Fingerabdruck, Qualität, Dubletten (aus pulse-core.js geschnitten; pulse-core.js bleibt die Fassade für alle Importe).
import { DELAYED_MS, GHOST_MS, LIVE_MS, bool, classifyVehicleType, firstLang, hashStr, haversineM, inGermanyBbox, normalizeId, num, parseDiscovery, rentalCode, repairLatLon, toMs, validLatLon } from './pulse-core-base.js';

// ---------- Landesfeed und Betreiberfeed kombinieren (07.11.2026) ----------
// Quellen mit altUrls auf anderem Host (MobiData BW ↔ Zeus direkt, Yoio ↔ MobiData BW …) werden beide gelesen:
// - Hauptfeed ohne Fahrzeuge und Stationen (leer oder Fehler): der Ersatz zählt (sys.viaAlt). zeus_ludwigsburg (MobiData BW) ist seit Beginn der
//   Sammlung leer, Zeus direkt hat rund 150 nicht gesperrte Fahrzeuge.
// - Sonst kommen Fahrzeuge dazu, die nur im Ersatz stehen (altOnlyVehicles, sys.merged): weder gleiche Kennung noch gleiche Fahrzeugnummer
//   (rentalCode) noch ein Fahrzeug des Hauptfeeds ≤ posM m, nicht gesperrt, Meldung höchstens staleH Stunden alt. Geprüft 07.11.2026: Zeus
//   Würzburg direkt 10 frische Fahrzeuge, die MobiData BW nicht führt; in Freiburg, Konstanz, Tuttlingen, Villingen-Schwenningen höchstens 1.
// Der Ersatz liegt in sys.altRead für den Konsistenzvergleich (kein zweiter Abruf), der unveränderte Hauptfeed in sys.primaryVehicles.
export const MERGE = { posM: 10, staleH: 72 };
/** Fahrzeuge aus alt ohne Gegenstück in prim (Kennung, Fahrzeugnummer, Position ≤ posM m), nicht gesperrt und frisch */
export function altOnlyVehicles(prim, alt, { now = Date.now(), opts = MERGE } = {}) {
  const ids = new Set(prim.map(v => normalizeId(v.rawId))), codes = new Set(prim.map(v => v.code).filter(Boolean)), grid = new Map(), cs = 0.001;
  for (const v of prim) if (validLatLon(v.lat, v.lon)) { const k = `${Math.floor(v.lat / cs)}:${Math.floor(v.lon / cs)}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(v); }
  const near = (v) => { const a = Math.floor(v.lat / cs), b = Math.floor(v.lon / cs); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const w of grid.get(`${a + i}:${b + j}`) || []) if (haversineM(v.lat, v.lon, w.lat, w.lon) <= opts.posM) return true; return false; };
  return alt.filter(v => !v.disabled && validLatLon(v.lat, v.lon) && !(v.reportedAt != null && now - v.reportedAt > opts.staleH * 3600e3)
    && !ids.has(normalizeId(v.rawId)) && !(v.code && codes.has(v.code)) && !near(v));
}
export async function readGbfsWithFallback(source, fetchJson, opts = {}) {
  const sys = await readGbfsSystem(source, fetchJson, opts);
  const host = (u) => { try { return new URL(u).host; } catch { return ''; } };
  const alt = (source.altUrls || []).find(u => host(u) && host(u) !== host(source.url)); if (!alt) return sys;
  let s2; try { s2 = await readGbfsSystem({ ...source, url: alt }, fetchJson, opts); } catch { return sys; }
  if (!sys.vehicles.length && !sys.stations.length) { if (s2.vehicles.length || s2.stations.length) { s2.viaAlt = { url: alt, from: source.url, httpStatus: sys.httpStatus }; return s2; } sys.altRead = s2; return sys; }
  sys.altRead = s2; sys.primaryVehicles = sys.vehicles.slice();
  if (sys.vehicles.length && s2.vehicles.length) {
    const add = altOnlyVehicles(sys.vehicles, s2.vehicles, { now: opts.now ?? Date.now() });
    if (add.length) { sys.vehicles.push(...add.map(v => ({ ...v, fromAlt: true }))); sys.merged = { url: alt, added: add.length }; }
  }
  return sys;
}
export async function readGbfsSystem(source, fetchJson, { now = Date.now(), maxVehicles = Infinity } = {}) {
  const t0 = Date.now();
  const errors = [];
  const res = { sourceId: source.id, operator: source.operator, api: 'gbfs', url: source.url, errors, vehicles: [], stations: [], systemInfo: {}, vehicleTypes: {}, feedAges: {}, lastUpdated: null, ttl: null, httpStatus: null, latencyMs: null };
  const disc = await fetchJson(source.url);
  res.httpStatus = disc.status;
  if (!disc.ok || !disc.json) { errors.push(`discovery: HTTP ${disc.status}${disc.error ? ' ' + disc.error : ''}`); res.latencyMs = Date.now() - t0; return res; }
  const { version, feeds, lang } = parseDiscovery(disc.json);
  res.version = version || disc.json?.version || null; res.lang = lang;
  res.lastUpdated = toMs(disc.json.last_updated); res.ttl = num(disc.json.ttl);
  if (!Object.keys(feeds).length) { errors.push('discovery: keine Feeds'); res.latencyMs = Date.now() - t0; return res; }
  res.feeds = feeds;

  const get = async (name) => {
    if (!feeds[name]) return null;
    const r = await fetchJson(feeds[name]);
    if (!r.ok || !r.json) { errors.push(`${name}: HTTP ${r.status}${r.error ? ' ' + r.error : ''}`); return null; }
    const lu = toMs(r.json.last_updated);
    res.feedAges[name] = lu != null ? now - lu : null;
    return r.json;
  };

  const [sysInfo, vtypes, stInfo, stStatus, vehStatus, fbs] = await Promise.all([
    get('system_information'), get('vehicle_types'), get('station_information'), get('station_status'),
    get('vehicle_status'), feeds.vehicle_status ? Promise.resolve(null) : get('free_bike_status'),
  ]);
  const vehicleFeed = vehStatus || fbs;
  const vehicleFeedName = vehStatus ? 'vehicle_status' : 'free_bike_status';

  if (sysInfo?.data) {
    const d = sysInfo.data;
    res.systemInfo = {
      systemId: d.system_id || null, name: firstLang(d.name), operator: firstLang(d.operator), timezone: d.timezone || null,
      licenseId: d.license_id || null, licenseUrl: d.license_url || null, attribution: firstLang(d.attribution_organization_name) || null, attributionUrl: d.attribution_url || null,
      url: d.url || null, feedContact: d.feed_contact_email || null,
    };
  }
  const typeMap = {};
  for (const vt of vtypes?.data?.vehicle_types || []) {
    typeMap[vt.vehicle_type_id] = { type: classifyVehicleType(vt, vt.name ? firstLang(vt.name) : ''), propulsion: vt.propulsion_type || null, maxRangeM: num(vt.max_range_meters), formFactor: vt.form_factor || null };
  }
  res.vehicleTypes = typeMap;
  const hint = `${source.operator} ${source.name || ''} ${res.systemInfo.name || ''}`;
  const fallbackType = classifyVehicleType(null, hint);

  // Stationen
  const stMap = new Map();
  for (const s of stInfo?.data?.stations || []) {
    const lat = num(s.lat), lon = num(s.lon);
    stMap.set(String(s.station_id), { id: String(s.station_id), name: firstLang(s.name) || '', lat, lon, capacity: num(s.capacity), isVirtual: bool(s.is_virtual_station) });
  }
  const stAge = res.feedAges.station_status;
  for (const s of stStatus?.data?.stations || []) {
    const base = stMap.get(String(s.station_id)) || { id: String(s.station_id), name: '', lat: null, lon: null, capacity: null, missingInfo: true };
    const physical = num(s.num_vehicles_available ?? s.num_bikes_available);
    const disabled = num(s.num_vehicles_disabled ?? s.num_bikes_disabled);
    const installed = bool(s.is_installed) ?? true, renting = bool(s.is_renting) ?? true, returning = bool(s.is_returning) ?? true;
    const docks = num(s.num_docks_available);
    const perType = {};
    for (const t of s.vehicle_types_available || []) { const ty = typeMap[t.vehicle_type_id]?.type || fallbackType; perType[ty] = (perType[ty] || 0) + (num(t.count) || 0); }
    // Vélib' Paris (2.12.2026): Arten als num_bikes_available_types [{ mechanical: n }, { ebike: m }] (vor GBFS 2.1), sonst „Fahrzeugart ungeklärt“
    if (!s.vehicle_types_available && Array.isArray(s.num_bikes_available_types)) for (const o of s.num_bikes_available_types) for (const [k, v] of Object.entries(o || {})) { const ty = /e-?bike|electric|assist/i.test(k) ? 'ebike' : /mechanic|classic|bike|bicycle/i.test(k) ? 'bike' : fallbackType; perType[ty] = (perType[ty] || 0) + (num(v) || 0); }
    const reportedAt = toMs(s.last_reported) ?? (stStatus?.last_updated ? toMs(stStatus.last_updated) : null);
    // virtuell (Abstellzone): laut Feed (is_virtual_station); fehlt die Angabe, gilt eine Station ohne num_docks_available als virtuell
    // (GBFS: num_docks_available ist Pflicht außer bei unbegrenzter Rückgabekapazität, also virtuellen Stationen)
    const isVirtual = base.isVirtual ?? (docks == null);
    stMap.set(base.id, { ...base, isVirtual, physicalAvailable: physical, disabled, docksAvailable: docks, installed, renting, returning,
      bookable: installed && renting ? physical : 0, returnable: installed && returning ? (docks ?? null) : 0,
      perType: Object.keys(perType).length ? perType : null, typeHint: fallbackType, reportedAt, feedAgeMs: stAge });
  }
  res.stations = [...stMap.values()];
  // station_status ohne gültiges last_updated (Vélib' Paris, 28.11.2026: Status „unknown“, Verfügbarkeit 0 %): Frische aus der jüngsten Meldung einer Station
  if (stStatus && res.feedAges.station_status == null) { let newest = null; for (const s of stStatus.data?.stations || []) { const r = toMs(s.last_reported); if (r != null && r <= now + 2 * 60e3 && (newest == null || r > newest)) newest = r; } if (newest != null) { res.feedAges.station_status = now - newest; res.feedAgeFromStations = true; } }

  // Fahrzeuge
  const vehAge = res.feedAges[vehicleFeedName];
  const list = vehicleFeed?.data?.vehicles || vehicleFeed?.data?.bikes || [];
  res.vehicleListPresent = !!vehicleFeed;
  // Ladestand-Skala je Quelle: 0..1 (GBFS 2.3) nur, wenn die Quelle insgesamt keine Werte über 1 meldet – sonst würde aus 1 % in einem 0–100-Feed 100 %
  const fuel = list.slice(0, maxVehicles).map(v => num(v.current_fuel_percent)).filter(x => x != null);
  const fuelFraction = fuel.length > 0 && fuel.every(x => x >= 0 && x <= 1);
  let idx = 0;
  for (const v of list) {
    if (idx++ >= maxVehicles) break;
    let lat = num(v.lat), lon = num(v.lon);
    let origin = 'vehicle', repaired = false, geoStatus = 'ok';
    const stationId = v.station_id != null ? String(v.station_id) : null;
    if (lat == null || lon == null) {
      const st = stationId ? stMap.get(stationId) : null;
      if (st && validLatLon(st.lat, st.lon)) { lat = st.lat; lon = st.lon; origin = 'station'; }
    }
    if (lat != null && lon != null) { const r = repairLatLon(lat, lon); lat = r.lat; lon = r.lon; repaired = r.repaired; }
    if (!validLatLon(lat, lon)) geoStatus = 'missing';
    else if (!inGermanyBbox(lat, lon)) geoStatus = 'outside';
    const vt = typeMap[v.vehicle_type_id];
    const type = vt?.type || fallbackType;
    const rangeM = num(v.current_range_meters);
    let battery = num(v.current_fuel_percent), batteryDerived = false;
    if (battery != null && fuelFraction) battery = battery * 100; // 2.3: 0..1
    if (battery == null && rangeM != null && vt?.maxRangeM) { battery = Math.min(100, Math.round((rangeM / vt.maxRangeM) * 100)); batteryDerived = true; } // abgeleitet aus Reichweite ÷ Maximalreichweite
    const reportedAt = toMs(v.last_reported);
    // Verwaiste Einträge: gesperrt und seit über 7 Tagen kein Signal (z. B. Zeus: Hälfte der Flotte seit Monaten stumm).
    // Sie zählen weder als Bestand noch als gesperrt; nur die Anzahl bleibt sichtbar.
    if (bool(v.is_disabled) && reportedAt != null && now - reportedAt > GHOST_MS) { res.ghosts = (res.ghosts || 0) + 1; (res.ghostIds ??= []).push(v.vehicle_id ?? v.bike_id); continue; }
    res.vehicles.push({
      rawId: v.vehicle_id ?? v.bike_id ?? `${source.id}#${idx}`, lat, lon, type, propulsion: vt?.propulsion || null,
      reserved: bool(v.is_reserved) ?? false, disabled: bool(v.is_disabled) ?? false, batteryPct: battery, ...(batteryDerived ? { batteryDerived: true } : {}), rangeKm: rangeM != null ? rangeM / 1000 : null,
      stationId, reportedAt, positionAgeMs: reportedAt != null ? now - reportedAt : null, geoOrigin: origin, geoRepaired: repaired, geoStatus,
      vtId: v.vehicle_type_id != null ? String(v.vehicle_type_id) : null, code: rentalCode(v.rental_uris),
    });
  }
  // Fahrzeugliste vorhanden, aber leer, während die Stationen Autos bzw. E-Roller melden (deer 08.11.2026: free_bike_status leer, 456 Autos an
  // 572 Stationen): dann zählen die Stationen den Bestand wie bei Quellen ohne Fahrzeugliste. Nur Carsharing/E-Roller, Mikromobilität unverändert.
  if (vehicleFeed && !list.length && res.stations.some(st => (st.physicalAvailable ?? 0) > 0)
    && res.stations.every(st => Object.keys(st.perType || { [st.typeHint]: 1 }).every(ty => ty === 'car' || ty === 'moped'))) { res.vehicleListPresent = false; res.vehicleListEmpty = true; }
  // Fahrzeugnummer aus den Ausleih-Links nur, wenn fast alle Fahrzeuge der Quelle eine haben und keine doppelt vorkommt (allgemeine Links zählen nicht)
  { const coded = res.vehicles.filter(x => x.code); if (!(coded.length >= 2 && coded.length >= 0.9 * res.vehicles.length && new Set(coded.map(x => x.code)).size === coded.length)) for (const x of res.vehicles) delete x.code; }
  // Skala unplausibel (z. B. Lime über MOBIDROM/MobiData BW/Dresden: kein Wert über 30–50 %): Ladestand nicht verwenden (Abholung, Akkutausch,
  // Energie) und in der Feed-Prüfung ausweisen; der Wert bleibt nur als Fingerabdruck für den Kennungswechsel-Abgleich (batteryFp). Keine Umrechnung.
  res.batteryScale = batteryScaleCheck(res.vehicles, { fraction: fuelFraction });
  if (res.batteryScale.suspect) for (const v of res.vehicles) { if (v.batteryPct != null) v.batteryFp = v.batteryPct; v.batteryPct = null; }
  res.batteryFloor = batteryFloorCheck(res.vehicles); // Ausblenden bei niedrigem Akku (Z4): sources[].batteryFloor, Verfolgung zählt hide statt Fahrtbeginn
  // Reichweite: konstant (Platzhalter) → v.rangeFlat; aus dem Ladestand gerechnet → v.rangeDerived; kleine Skala → v.rangeLimitKm (applyRangeChecks)
  Object.assign(res, applyRangeChecks(res.vehicles));
  res.checks = checkGbfs({ disc: disc.json, listed: Object.keys(feeds), now, battery: res.batteryScale, range: res.rangeCheck, rangeLimit: res.rangeLimit, rangeFlat: res.rangeFlat,
    docs: { system_information: sysInfo, vehicle_types: vtypes, station_information: stInfo, station_status: stStatus, ...(feeds.vehicle_status ? { vehicle_status: vehStatus } : { free_bike_status: fbs }) } });
  res.latencyMs = Date.now() - t0;
  return res;
}

/**
 * Basisprüfung eines GBFS-Systems (eigene Prüfung von Mobility Pulse, kein MobilityData-Validator): Kopf je Datei (ttl, last_updated,
 * version), Frische der Status-Dateien, Pflichtdateien, Pflichtfelder und gültige Koordinaten.
 * docs: { feedName: JSON | null (gelistet, aber nicht abrufbar) }, listed: Feednamen aus gbfs.json.
 * Rückgabe { label, errors, warnings, items: [{ level, feed, msg, n? }] (höchstens 5, Fehler zuerst) }.
 */
export const CHECKS_LABEL = 'Mobility Pulse Basisprüfung (GBFS-Pflichtfelder; kein MobilityData-Validator)';
// Ladestand-Skala: liegt bei ≥ minN Fahrzeugen mit Ladestand das 99. Perzentil unter maxP99 %, ist die Skala unplausibel (eine ganze Flotte
// unter 60 % gibt es nicht; Lime über MOBIDROM: höchstens 37 %). Rückgabe { n, p99, max, derived, fraction, suspect }.
export const BATTERY_SCALE = { minN: 50, maxP99: 60 };
export const BATTERY_SCALE_MSG = 'Ladestand-Skala unplausibel (99 % der Werte unter 60 %): Ladestand nicht verwendet';
export function batteryScaleCheck(vehicles, { minN = BATTERY_SCALE.minN, maxP99 = BATTERY_SCALE.maxP99, fraction = false } = {}) {
  const b = (vehicles || []).map(v => v.batteryPct).filter(x => x != null && Number.isFinite(x)).sort((x, y) => x - y);
  const n = b.length, p99 = n ? b[Math.floor(0.99 * (n - 1))] : null;
  return { n, p99: p99 != null ? Math.round(p99) : null, max: n ? Math.round(b[n - 1]) : null, derived: (vehicles || []).filter(v => v.batteryDerived).length, fraction: !!fraction, suspect: n >= minN && p99 < maxP99 };
}
// Ausblenden bei niedrigem Akku (Z4, Prüfung 02.11.2026): Manche Betreiber nehmen fast leere Fahrzeuge aus dem Feed, statt sie als gesperrt zu
// melden (Dott meldet nie gesperrte; Dott Stuttgart: 3 von 1.277 unter 15 %, Voi 67 von 1.450, Bolt 77 von 1.056). Ihr Verschwinden sähe aus wie
// eine Ausleihe. Je Quelle mit ≥ minN (500) Fahrzeugen mit absolutem Ladestand (Skala plausibel, nicht abgeleitet; gesperrte zählen mit – wer leere
// Fahrzeuge als gesperrt meldet, blendet nicht aus: ohne Gesperrte läge Voi Köln bei 17 %, Bolt Stuttgart bei 12 %): Untergrenze p005 =
// 0,5-Perzentil; ab minFloor (12 %) blendet die Quelle aus, wenn der Boden sauber ist (0,1-Perzentil p001 ≥ p005 − band): einzelne Fahrzeuge
// mit 1–7 % sprechen gegen eine Ausblendung (Voi Wuppertal 02.11.: p005 13, aber Werte 1, 1, 7, 7). Gemessen 02.11.2026 (ops, je Anbieter und
// Stadt): Dott Stuttgart p005 16 (Minimum 13), Köln 17, München 15, Berlin 14, Düsseldorf 10; nextbike-E-Räder München 23; Voi 2–9, Bolt 0–4.
// Erster Sammler-Lauf mit der Regel (02.11.2026 12:3x): Grenzfälle mit p005 10–11 (Bolt Stuttgart 11/10, Dott Düsseldorf 10, Münster 10,
// Hannover 11) – Bolt meldet leere Fahrzeuge als gesperrt, ein Verschwinden bei 11–16 % ist dort eher eine Ausleihe. Deshalb minFloor 12: nur
// klare Fälle (Dott Berlin 13, München/Stuttgart/Kaiserslautern 15, Köln 17, nextbike-E-Räder 23–25) werden umgedeutet, Grenzfälle bleiben Fahrt.
// Rückgabe { n, p005, p001, hides } (p005/p001 null unter minN).
export const BATTERY_FLOOR = { minN: 500, minFloor: 12, band: 5 };
export function batteryFloorCheck(vehicles, { minN = BATTERY_FLOOR.minN, minFloor = BATTERY_FLOOR.minFloor, band = BATTERY_FLOOR.band } = {}) {
  const b = (vehicles || []).filter(v => !v.batteryDerived).map(v => v.batteryPct).filter(x => x != null && Number.isFinite(x)).sort((x, y) => x - y);
  const n = b.length; if (n < minN) return { n, p005: null, p001: null, hides: false };
  const p005 = Math.round(b[Math.floor(0.005 * (n - 1))]), p001 = Math.round(b[Math.floor(0.001 * (n - 1))]);
  return { n, p005, p001, hides: p005 >= minFloor && p001 >= p005 - band };
}
// Reichweite aus dem Ladestand gerechnet (M-16): je Fahrzeugtyp (vehicle_type_id) mit ≥ minN Fahrzeugen mit eigenem Ladestand ≥ minBattery %
// (nicht aus der Reichweite abgeleitet, Skala plausibel) und Reichweite: Spanne p10–p90 von Reichweite ÷ Ladestand höchstens maxSpread (3 %) des
// Medians → abgeleitet. Gemessen 01.11.2026: Voi, Zeus, Yoio, swabi, Donkey Kiel 0–1 % (Voi 80 km je 100 %), Dott 11 %, Bolt 30–34 %.
// Typen unter minN werden gemeinsam geprüft. Rückgabe { n, derived, derivedTypes: [vtId], types: [{ id, n, kmPer100, spread, derived }] }.
export const RANGE_DERIVED = { minN: 50, minBattery: 20, maxSpread: 0.03 };
export const RANGE_DERIVED_MSG = 'Reichweite aus dem Ladestand gerechnet (Reichweite ÷ Ladestand konstant): für Energie und Akkutausch zählt nur der Ladestand';
export function rangeDerivedCheck(vehicles, { minN = RANGE_DERIVED.minN, minBattery = RANGE_DERIVED.minBattery, maxSpread = RANGE_DERIVED.maxSpread } = {}) {
  const by = new Map();
  for (const v of vehicles || []) {
    if (v.batteryPct == null || v.batteryDerived || v.rangeKm == null || !(v.batteryPct >= minBattery) || !Number.isFinite(v.rangeKm)) continue;
    const k = v.vtId ?? ''; if (!by.has(k)) by.set(k, []); by.get(k).push(v.rangeKm / v.batteryPct);
  }
  const stat = (xs) => { const a = xs.slice().sort((x, y) => x - y), q = (p) => a[Math.floor(p * (a.length - 1))]; const p50 = q(0.5); return { n: a.length, kmPer100: +(p50 * 100).toFixed(1), spread: p50 > 0 ? +((q(0.9) - q(0.1)) / p50).toFixed(4) : null }; };
  const types = [], small = [], smallIds = [];
  for (const [id, xs] of by) { if (xs.length >= minN) { const st = stat(xs); types.push({ id, ...st, derived: st.spread != null && st.spread <= maxSpread }); } else { small.push(...xs); smallIds.push(id); } }
  if (small.length >= minN) { const st = stat(small); const d = st.spread != null && st.spread <= maxSpread; for (const id of smallIds) types.push({ id, ...st, pooled: true, derived: d }); }
  const derivedTypes = types.filter(t => t.derived).map(t => t.id);
  return { n: [...by.values()].reduce((a, x) => a + x.length, 0), derived: derivedTypes.length > 0, derivedTypes, types };
}
// Reichweiten-Schwelle relativ zur Quelle (Nutzerwunsch 02.11.2026): Manche Feeds melden nur kleine Reichweiten (Lime über MobiData BW:
// höchstens ≈ 15 km). Mit der festen Schwelle „Reichweite < 5 km“ gälte dort ein Drittel der Skala als leer (Stuttgart: 601 Lime tauschbedürftig).
// Regel je Quelle: bei ≥ minN (50) Fahrzeugen mit Reichweite und 95. Perzentil p95 < maxP95Km (25 km) ist die Schwelle share (20 %) × p95,
// angewandt als min(eingestellte Schwelle, 20 % × p95); sonst null (Standard). Konstanten: 20 % entspricht bei voller Skala dem Ladestand-
// Grenzwert 20 %; 25 km = Standardschwelle 5 km ÷ 20 %, darüber wäre 20 % × p95 ≥ 5 km und änderte nichts (stetiger Übergang). Gemessen
// 01.11.2026 (.realdata, p95 je Quelle): Lime 11,9 (MobiData BW) bis 18,3 km (Wuppertal), Dott 24,9–26,4, Yoio 25,8, Bolt 29,5–30,2,
// Zeus 29,8–33,6 km, Voi 80 km je 100 %. 95. Perzentil statt Maximum, damit einzelne Ausreißer die Skala nicht bestimmen; p95 = 0 (nextbike:
// Reichweite 0 bei Rädern ohne Motor) bleibt Standard. Gerundet auf 0,1 km. Rückgabe { n, p95Km, limitKm }.
export const RANGE_LIMIT = { minN: 50, maxP95Km: 25, share: 0.2, stdKm: 5 };
const deNum = (x) => String(x).replace('.', ',');
export const rangeLimitMsg = ({ p95Km, limitKm }) => `Reichweite klein (95. Perzentil ${deNum(p95Km)} km < ${RANGE_LIMIT.maxP95Km} km): Reichweiten-Schwelle ${deNum(limitKm)} km (${Math.round(RANGE_LIMIT.share * 100)} % davon) statt ${RANGE_LIMIT.stdKm} km`;
export function rangeLimitCheck(vehicles, { minN = RANGE_LIMIT.minN, maxP95Km = RANGE_LIMIT.maxP95Km, share = RANGE_LIMIT.share } = {}) {
  const r = (vehicles || []).map(v => v.rangeKm).filter(x => x != null && Number.isFinite(x) && x >= 0).sort((a, b) => a - b);
  const n = r.length, p95 = n ? r[Math.floor(0.95 * (n - 1))] : null;
  const limitKm = n >= minN && p95 > 0 && p95 < maxP95Km ? Math.max(0.1, Math.round(share * p95 * 10) / 10) : null;
  return { n, p95Km: p95 != null ? Math.round(p95 * 10) / 10 : null, limitKm };
}
// Konstante Reichweite (Platzhalter, Nachtrag 02.11.2026): Donkey Bayern meldet für jedes Fahrzeug 1 km, nextbike-E-Räder (MOBIDROM, direkt)
// 0 km. Eine solche Reichweite sagt nichts über den Akku: bei ≥ minN (50) Fahrzeugen mit Reichweite und Spanne p5–p95 unter maxSpreadKm (0,1 km)
// oder mehr als maxModeShare (95 %) gleichen Werten (auf 0,1 km) gilt sie für Energie und Akkutausch als unbekannt (v.rangeFlat), wie die
// unplausible Ladestand-Skala. Der Rohwert bleibt (Anzeige, Fingerabdruck, Zähler lowRange). Rückgabe { n, p5Km, p95Km, modeKm, modeShare, flat }.
export const RANGE_FLAT = { minN: 50, maxSpreadKm: 0.1, maxModeShare: 0.95 };
export const RANGE_FLAT_MSG = 'Reichweite konstant (Platzhalter): für Energie und Akkutausch nicht verwendet';
export function rangeFlatCheck(vehicles, { minN = RANGE_FLAT.minN, maxSpreadKm = RANGE_FLAT.maxSpreadKm, maxModeShare = RANGE_FLAT.maxModeShare } = {}) {
  const r = (vehicles || []).map(v => v.rangeKm).filter(x => x != null && Number.isFinite(x) && x >= 0).sort((a, b) => a - b);
  const n = r.length; if (!n) return { n: 0, p5Km: null, p95Km: null, modeKm: null, modeShare: null, flat: false };
  const q = (p) => r[Math.floor(p * (n - 1))], cnt = new Map(); let mode = null, mc = 0;
  for (const x of r) { const k = Math.round(x * 10) / 10, c = (cnt.get(k) || 0) + 1; cnt.set(k, c); if (c > mc) { mc = c; mode = k; } }
  const p5 = q(0.05), p95 = q(0.95), share = mc / n, r1 = (x) => Math.round(x * 10) / 10;
  return { n, p5Km: r1(p5), p95Km: r1(p95), modeKm: mode, modeShare: +share.toFixed(3), flat: n >= minN && (p95 - p5 < maxSpreadKm || share > maxModeShare) };
}
/**
 * Reichweiten-Prüfungen einer Quelle in fester Reihenfolge (Live-Feed im Sammler und im Browser, Schnappschuss im Browser): konstant (rangeFlat,
 * dann keine weiteren Prüfungen), aus dem Ladestand gerechnet (rangeCheck), Schwelle der Quelle (rangeLimit). Markiert die Fahrzeuge
 * (v.rangeFlat, v.rangeDerived, v.rangeLimitKm). Erwartet den Ladestand nach batteryScaleCheck. Rückgabe { rangeFlat, rangeCheck, rangeLimit }.
 */
export function applyRangeChecks(vehicles) {
  const list = vehicles || [];
  const rangeFlat = rangeFlatCheck(list);
  if (rangeFlat.flat) for (const v of list) if (v.rangeKm != null) v.rangeFlat = true;
  const use = rangeFlat.flat ? [] : list;
  // Reichweite aus dem Ladestand gerechnet (M-16, z. B. Voi: Reichweite = Ladestand × 0,8 km): je Fahrzeugtyp konstantes Verhältnis →
  // v.rangeDerived; für Energie/Akkutausch zählt dann nur der Ladestand (lib/pulse-report.js energyLow, lib/pulse-ops.js needsSwap)
  const rangeCheck = rangeDerivedCheck(use);
  if (rangeCheck.derived) { const ty = new Set(rangeCheck.derivedTypes); for (const v of use) if (v.rangeKm != null && ty.has(v.vtId ?? '')) v.rangeDerived = true; }
  // Reichweiten-Schwelle relativ zur Quelle (Nutzerwunsch 02.11.2026): Feed meldet nur kleine Reichweiten (Lime über MobiData BW ≈ 14 km) →
  // v.rangeLimitKm = 20 % des 95. Perzentils; Energie und Akkutausch prüfen dann „Reichweite < min(Schwelle, v.rangeLimitKm)“
  const rangeLimit = rangeLimitCheck(use);
  if (rangeLimit.limitKm != null) for (const v of use) if (v.rangeKm != null) v.rangeLimitKm = rangeLimit.limitKm;
  return { rangeFlat, rangeCheck, rangeLimit };
}
export function checkGbfs({ disc, docs = /** @type {Record<string, any>} */ ({}), listed = [], now = Date.now(), battery = null, range = null, rangeLimit = null, rangeFlat = null }) {
  const all = [];
  const add = (level, feed, msg, n = null) => all.push(n != null ? { level, feed, msg, n } : { level, feed, msg });
  const has = (f) => listed.includes(f);
  const noVersion = [];
  const head = (feed, doc) => {
    if (!doc || typeof doc !== 'object') return;
    const ttl = num(doc.ttl), lu = toMs(doc.last_updated);
    if (ttl == null || ttl < 0) add('error', feed, 'ttl fehlt oder ungültig');
    if (lu == null) add('error', feed, 'last_updated fehlt oder ungültig');
    else if (lu - now > 2 * 60e3) add('error', feed, 'last_updated liegt in der Zukunft');
    else if (/status$/.test(feed) && now - lu > DELAYED_MS + (ttl || 0) * 1000) add('error', feed, `Stand ${Math.round((now - lu) / 60e3)} Min. alt`);
    else if (/status$/.test(feed) && now - lu > LIVE_MS + (ttl || 0) * 1000) add('warning', feed, `Stand ${Math.round((now - lu) / 60e3)} Min. alt (Vorgabe ≤ 5 Min. + ttl)`);
    if (!doc.version) noVersion.push(feed);
    if (!doc.data || typeof doc.data !== 'object') add('error', feed, 'data fehlt');
  };
  head('gbfs', disc);
  for (const [f, d] of Object.entries(docs)) { if (has(f) && d == null) add('error', f, 'gelistet, aber nicht abrufbar'); else head(f, d); }
  if (noVersion.length) add('warning', noVersion.join(', '), 'version fehlt (Pflicht ab GBFS 1.1)');
  // Pflichtdateien
  if (!has('system_information')) add('error', 'gbfs', 'system_information fehlt');
  if (has('station_information') !== has('station_status')) add('error', 'gbfs', 'station_information und station_status nur gemeinsam');
  if (!has('station_status') && !has('free_bike_status') && !has('vehicle_status')) add('error', 'gbfs', 'keine Status-Datei (station_status/vehicle_status)');
  // Pflichtfelder
  const si = docs.system_information?.data;
  if (si) { const miss = ['system_id', 'name', 'timezone'].filter(k => si[k] == null || si[k] === ''); if (miss.length) add('error', 'system_information', `Pflichtfelder fehlen: ${miss.join(', ')}`); }
  const types = new Set((docs.vehicle_types?.data?.vehicle_types || []).map(t => String(t.vehicle_type_id)));
  const count = (list, pred) => list.reduce((a, x) => a + (pred(x) ? 1 : 0), 0);
  const badLL = (x) => { const la = num(x.lat), lo = num(x.lon); return !validLatLon(la, lo); };
  const sInfo = docs.station_information?.data?.stations;
  if (Array.isArray(sInfo)) {
    let n = count(sInfo, s => s.station_id == null || s.name == null || s.lat == null || s.lon == null); if (n) add('error', 'station_information', 'Stationen ohne station_id/name/lat/lon', n);
    n = count(sInfo, s => s.lat != null && s.lon != null && badLL(s)); if (n) add('error', 'station_information', 'ungültige Koordinaten', n);
  }
  const virt = new Set((sInfo || []).filter(s => bool(s.is_virtual_station) === true).map(s => String(s.station_id)));
  const sStat = docs.station_status?.data?.stations;
  if (Array.isArray(sStat)) {
    let n = count(sStat, s => s.station_id == null || (s.num_bikes_available ?? s.num_vehicles_available) == null || s.is_installed == null || s.is_renting == null || s.is_returning == null || s.last_reported == null);
    if (n) add('error', 'station_status', 'Stationen ohne Pflichtfeld (Bestand, is_installed/renting/returning, last_reported)', n);
    n = count(sStat, s => s.num_docks_available == null && !virt.has(String(s.station_id))); if (n) add('warning', 'station_status', 'num_docks_available fehlt (als virtuelle Station gewertet)', n);
  }
  const vf = 'vehicle_status' in docs ? 'vehicle_status' : 'free_bike_status';
  const veh = docs[vf]?.data?.vehicles || docs[vf]?.data?.bikes;
  if (Array.isArray(veh)) {
    let n = count(veh, v => (v.vehicle_id ?? v.bike_id) == null || v.is_reserved == null || v.is_disabled == null); if (n) add('error', vf, 'Fahrzeuge ohne Kennung/is_reserved/is_disabled', n);
    n = count(veh, v => v.station_id == null && (v.lat == null || v.lon == null)); if (n) add('error', vf, 'Fahrzeuge ohne Position und ohne station_id', n);
    n = count(veh, v => v.lat != null && v.lon != null && badLL(v)); if (n) add('error', vf, 'ungültige Koordinaten', n);
    n = count(veh, v => { const la = num(v.lat), lo = num(v.lon); return validLatLon(la, lo) && !inGermanyBbox(la, lo) && inGermanyBbox(lo, la); }); if (n) add('error', vf, 'Koordinaten vertauscht (lat/lon)', n);
    if (vf === 'vehicle_status') { n = count(veh, v => v.last_reported == null); if (n) add('error', vf, 'last_reported fehlt (Pflicht in GBFS 3)', n); }
    n = count(veh, v => v.vehicle_type_id != null && !types.has(String(v.vehicle_type_id))); if (n) add(types.size ? 'warning' : 'error', vf, types.size ? 'vehicle_type_id nicht in vehicle_types' : 'vehicle_type_id ohne vehicle_types', n);
  }
  // Hinweis nur, wenn die Schwelle unter dem Standard liegt (p95 knapp unter 25 km ergibt ≈ 5 km und ändert nichts)
  if (rangeLimit?.limitKm != null && rangeLimit.limitKm < RANGE_LIMIT.stdKm) all.unshift({ level: 'warning', feed: vf, msg: rangeLimitMsg(rangeLimit), n: rangeLimit.n });
  if (rangeFlat?.flat) all.unshift({ level: 'warning', feed: vf, msg: RANGE_FLAT_MSG, n: rangeFlat.n });
  if (range?.derived) all.unshift({ level: 'warning', feed: vf, msg: RANGE_DERIVED_MSG, n: range.n });
  if (battery?.suspect) all.unshift({ level: 'warning', feed: vf, msg: BATTERY_SCALE_MSG, n: battery.n }); // vor den übrigen Warnungen (höchstens 5 Befunde)
  const errors = all.filter(x => x.level === 'error').length;
  return { label: CHECKS_LABEL, errors, warnings: all.length - errors, items: [...all.filter(x => x.level === 'error'), ...all.filter(x => x.level !== 'error')].slice(0, 5) };
}

// CityBikes-Netz lesen (nur Stationszähler, keine Fahrzeugliste)
export async function readCityBikesNetwork(source, fetchJson, { now = Date.now() } = {}) {
  const t0 = Date.now();
  const errors = [];
  const res = { sourceId: source.id, operator: source.operator, api: 'citybikes', url: source.url, errors, vehicles: [], stations: [], systemInfo: {}, vehicleTypes: {}, feedAges: {}, lastUpdated: null, httpStatus: null, latencyMs: null, vehicleListPresent: false };
  const r = await fetchJson(source.url);
  res.httpStatus = r.status;
  if (!r.ok || !r.json?.network) { errors.push(`citybikes: HTTP ${r.status}${r.error ? ' ' + r.error : ''}`); res.latencyMs = Date.now() - t0; return res; }
  const n = r.json.network;
  res.systemInfo = { name: n.name, operator: (n.company || []).join(', ') || null, licenseId: n.license?.name || null, licenseUrl: n.license?.url || null, source: n.source || null };
  const hint = `${source.operator} ${n.name} ${(n.company || []).join(' ')}`;
  const fallbackType = classifyVehicleType(null, hint);
  let newest = null;
  for (const s of n.stations || []) {
    const lat = num(s.latitude), lon = num(s.longitude);
    const ts = toMs(s.timestamp);
    if (ts != null && (newest == null || ts > newest)) newest = ts;
    const ex = s.extra || {};
    const physical = num(s.free_bikes), docks = num(s.empty_slots);
    const renting = bool(ex.renting) ?? true, returning = bool(ex.returning) ?? true, installed = bool(ex.online) ?? true;
    const perType = {};
    if (num(ex.ebikes) != null) perType.ebike = num(ex.ebikes);
    if (num(ex.normal_bikes) != null) perType.bike = num(ex.normal_bikes);
    if (num(ex.scooters) != null) perType.scooter = num(ex.scooters);
    res.stations.push({ id: String(ex.uid ?? s.id), name: s.name || '', lat, lon, capacity: num(ex.slots), physicalAvailable: physical, disabled: null, docksAvailable: docks,
      installed, renting, returning, bookable: installed && renting ? physical : 0, returnable: installed && returning ? docks : 0,
      perType: Object.keys(perType).length ? perType : { [fallbackType]: physical }, typeHint: fallbackType, reportedAt: ts, isVirtual: bool(ex.virtual) ?? (docks == null), feedAgeMs: ts != null ? now - ts : null });
  }
  res.lastUpdated = newest; res.feedAges.station_status = newest != null ? now - newest : null;
  res.latencyMs = Date.now() - t0;
  return res;
}

// ---------- Fingerabdruck & Qualität ----------
export function fingerprint(sys) {
  const feedNames = Object.keys(sys.feeds || {}).sort().join(',');
  const types = Object.values(sys.vehicleTypes || {}).map(t => t.type).sort().join(',');
  return hashStr([sys.url, sys.version, feedNames, types, sys.vehicleListPresent ? 'veh' : 'st'].join('|'));
}

/** Inhalts-Fingerabdruck der Fahrzeugliste (9.12.2026): Kennung, Position auf 5 Stellen, reserviert/gesperrt, Akku, Reichweite – sortiert, FNV-1a. */
export function contentHash(vehicles) {
  return hashStr(vehicles.map(v => `${v.id ?? v.rawId}:${Number(v.lat).toFixed(5)}:${Number(v.lon).toFixed(5)}:${v.reserved ? 1 : 0}${v.disabled ? 1 : 0}:${v.batteryPct ?? ''}:${v.rangeKm ?? ''}`).sort().join('|'));
}
/** Ab so vielen Fahrzeugen und so lange unverändert gilt eine Fahrzeugliste als eingefroren (02-auswertung: Hinweis frozenSince); minFreeShare: Anteil ohne
 * Station, ab dem es ein Free-Floating-Feed ist (eingefroren → Status stale, Fahrzeuge zählen nicht), sonst eine Bestandsliste an Stationen (inventorySince, zählt). */
export const FROZEN = Object.freeze({ minVehicles: 20, ms: 24 * 3600e3, slowMs: 72 * 3600e3, slowTypes: ['car', 'cargo'], minFreeShare: 0.8 }); // slowMs: nur Autos/Lastenräder (stehen auch mal einen Tag)
/**
 * Inhalt der Fahrzeugliste gegen den vorigen Lauf (9.12.2026): { contentHash, sameSince, frozenSince?, inventorySince?, hours }. Eingefroren heißt: ab
 * FROZEN.minVehicles Fahrzeugen FROZEN.ms unverändert (nur Autos und Lastenräder: FROZEN.slowMs) und mindestens FROZEN.minFreeShare ohne Station (stella: 169 Mopeds drei Wochen gleich, 0 Fahrten);
 * an Stationen (Carsharing, z. B. Die Grüne Flotte, teilAuto) dagegen eine Bestandsliste ohne Live-Verfügbarkeit.
 * @param {any[]} vehicles @param {any} prev voriger Quellen-Eintrag (latest.json sources) @param {number} now
 */
export function contentState(vehicles, prev, now) {
  const h = contentHash(vehicles), sameSince = prev?.contentHash === h ? (prev.sameSince ?? now) : now, base = { contentHash: h, sameSince, hours: Math.round((now - sameSince) / 3600e3) };
  const ms = vehicles.every(v => FROZEN.slowTypes.includes(v.type)) ? FROZEN.slowMs : FROZEN.ms;
  if (vehicles.length < FROZEN.minVehicles || now - sameSince < ms) return base;
  const free = vehicles.filter(v => v.stationId == null).length / vehicles.length;
  return free >= FROZEN.minFreeShare ? { ...base, frozenSince: sameSince } : { ...base, inventorySince: sameSince };
}

// Frische nur aus den Status-Dateien (statische Dateien wie system_information haben lange ttl und alte last_updated);
// Energie nur über E-Fahrzeuge bewerten; reine Stationszähler (ohne Fahrzeugpositionen) bekommen 0 für Positionen.
const STATUS_FEEDS = ['vehicle_status', 'free_bike_status', 'station_status'];
export function qualityScore(sys, now = Date.now()) {
  const ages = STATUS_FEEDS.map(f => sys.feedAges?.[f]).filter(a => a != null);
  const age = ages.length ? Math.max(...ages) : (sys.lastUpdated != null ? now - sys.lastUpdated : null);
  let fresh = 0;
  if (age != null) fresh = age <= LIVE_MS ? 100 : age <= DELAYED_MS ? Math.round(100 - ((age - LIVE_MS) / (DELAYED_MS - LIVE_MS)) * 60) : Math.max(0, 40 - Math.round(age / 3600e3) * 10);
  const v = sys.vehicles || [], s = sys.stations || [];
  const n = v.length;
  const share = (list, f) => (list.length ? Math.round((list.filter(f).length / list.length) * 100) : 0);
  const electric = v.filter(x => x.type === 'scooter' || x.type === 'ebike' || /electric/.test(x.propulsion || ''));
  const fields = n
    ? [...(electric.length ? [share(electric, x => x.batteryPct != null || x.rangeKm != null)] : []), share(v, x => x.reportedAt != null), share(v, x => x.type !== 'unknown'), 100]
    : [s.some(x => x.renting != null) ? 100 : 0, s.some(x => x.reportedAt != null) ? 100 : 0, s.some(x => x.perType) ? 60 : 0, s.length ? 100 : 0, 0];
  const feat = Math.round(fields.reduce((a, b) => a + b, 0) / fields.length);
  return { score: Math.round(fresh * 0.7 + feat * 0.3), fresh, feat, ageMs: age };
}

// ---------- Dedupe ----------
// Fahrzeuge desselben Anbieters mit gleicher normalisierter Kennung: jüngster Stand gewinnt (bei Gleichstand direkte Position vor Stationsersatz).
// Gleiche Kennung an weit entfernter Position (> 300 m) bleibt als Prüffall erhalten.
export function dedupeVehicles(vehicles, { reuseDistanceM = 300 } = {}) {
  const groups = new Map();
  for (const v of vehicles) {
    const key = `${v.operator}|${normalizeId(v.rawId)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(v);
  }
  const out = [], stats = { duplicates: 0, prefixVariants: 0, reusedIds: 0 };
  for (const [, g] of groups) {
    if (g.length === 1) { out.push(g[0]); continue; }
    // jüngster Stand, dann direkte Position, dann Priorität und Quellenkennung (gleicher Stand mehrerer Spiegelkopien: fester Sieger)
    g.sort((a, b) => (b.reportedAt ?? 0) - (a.reportedAt ?? 0) || (a.geoOrigin === 'vehicle' ? 0 : 1) - (b.geoOrigin === 'vehicle' ? 0 : 1) || (a.priority ?? 2) - (b.priority ?? 2) || String(a.sourceId ?? '').localeCompare(String(b.sourceId ?? '')));
    const kept = [g[0]];
    for (let i = 1; i < g.length; i++) {
      const v = g[i];
      const near = kept.some(k => validLatLon(k.lat, k.lon) && validLatLon(v.lat, v.lon) ? haversineM(k.lat, k.lon, v.lat, v.lon) <= reuseDistanceM : true);
      if (near) { stats.duplicates++; if (String(v.rawId) !== String(g[0].rawId)) stats.prefixVariants++; }
      else { v.reusedId = true; stats.reusedIds++; kept.push(v); }
    }
    out.push(...kept);
  }
  // Zweite Stufe: gleiche Fahrzeugnummer (rentalCode) desselben Anbieters aus verschiedenen Quellen, höchstens reuseDistanceM auseinander
  // (Zeus Renningen: MobiData BW und Zeus direkt mit verschiedenen Kennungen, 15 Fahrzeuge in beiden). Sieger wie oben; Verlierer in dropped.
  const byCode = new Map(), dropped = [];
  for (const v of out) if (v.code) { const k = `${v.operator}|${v.code}`; if (!byCode.has(k)) byCode.set(k, []); byCode.get(k).push(v); }
  const lose = new Set();
  for (const [, g] of byCode) {
    if (g.length < 2 || new Set(g.map(v => v.sourceId)).size < 2) continue;
    g.sort((a, b) => (b.reportedAt ?? 0) - (a.reportedAt ?? 0) || (a.geoOrigin === 'vehicle' ? 0 : 1) - (b.geoOrigin === 'vehicle' ? 0 : 1) || (a.priority ?? 2) - (b.priority ?? 2) || String(a.sourceId ?? '').localeCompare(String(b.sourceId ?? '')));
    const w = g[0];
    for (const v of g.slice(1)) if (v.sourceId !== w.sourceId && (!validLatLon(w.lat, w.lon) || !validLatLon(v.lat, v.lon) || haversineM(w.lat, w.lon, v.lat, v.lon) <= reuseDistanceM)) { lose.add(v); dropped.push({ v, of: w.sourceId }); }
  }
  stats.codeDuplicates = dropped.length;
  return { vehicles: lose.size ? out.filter(v => !lose.has(v)) : out, stats, dropped };
}
