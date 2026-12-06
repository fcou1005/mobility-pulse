// Zusatz-Fixtures für test/run.mjs (eigener Port, im Prozess von run.mjs): Lizenz/Namensnennung, Tarif mit eingeschleuster Währung,
// virtuelle Stationen, CityBikes-Kopie unter anderem Anbieternamen, Zugangsdaten (nur exakter Host, keine fremden Weiterleitungen),
// langsame und zu große Antworten.
import http from 'node:http';
import { gzipSync } from 'node:zlib';
import { encodeFeed, makeZip } from './gtfs.mjs';

export async function startExtra() {
  const log = []; // { path, host, key }
  const st = { price: 1.0 };
  let base = '', other = '';
  const n = () => Math.floor(Date.now() / 1000);
  const head = (data, extra = {}) => ({ last_updated: n(), ttl: 60, version: '2.3', data, ...extra });
  const SPOTS = [...Array(6)].map((_, i) => ({ id: (i < 3 ? 'z' : 'd') + i, name: `Platz ${i + 1}`, lat: +(48.77 + i * 0.002).toFixed(5), lon: 9.17 }));
  const p = {
    'gbfs.json': () => head({ de: { feeds: ['system_information', 'vehicle_types', 'station_information', 'station_status', 'free_bike_status', 'system_pricing_plans'].map(f => ({ name: f, url: `${base}/p/${f}.json` })) } }),
    'system_information.json': () => head({ system_id: 'p_test', name: 'Rad Test', operator: 'RegioRad Stuttgart', timezone: 'Europe/Berlin', language: 'de', license_id: 'cc-by-sa-40', attribution_organization_name: 'Teststadt Mobil GmbH', attribution_url: 'https://example.org' }),
    'vehicle_types.json': () => head({ vehicle_types: [{ vehicle_type_id: 'bk', form_factor: 'bicycle', propulsion_type: 'human' }] }),
    'station_information.json': () => head({ stations: SPOTS.map(s => ({ station_id: s.id, name: s.name, lat: s.lat, lon: s.lon })) }),
    // z0–z2 ohne num_docks_available (Abstellzonen), d3–d5 mit Docks; d3 leer, d4/d5 je ein Rad
    'station_status.json': () => head({ stations: SPOTS.map((s, i) => ({ station_id: s.id, num_bikes_available: i >= 4 ? 1 : 0, ...(i >= 3 ? { num_docks_available: 5 } : {}), is_installed: true, is_renting: true, is_returning: true, last_reported: n() })) }),
    'free_bike_status.json': () => head({ bikes: [{ bike_id: 'r1', station_id: 'd4', is_reserved: false, is_disabled: false, vehicle_type_id: 'bk', last_reported: n() }, { bike_id: 'r2', station_id: 'd5', is_reserved: false, is_disabled: false, vehicle_type_id: 'bk', last_reported: n() }, { bike_id: 'r3', lat: 48.80, lon: 9.20, is_reserved: false, is_disabled: false, vehicle_type_id: 'bk', last_reported: n() }] }),
    'system_pricing_plans.json': () => head({ plans: [{ plan_id: 'std', name: 'Standard', currency: '<img src=x onerror=alert(1)>', price: st.price, is_taxable: true, description: 'Test', per_min_pricing: [{ start: 0, rate: 0.1, interval: 1 }] }, { plan_id: 'eur', name: 'Euro', currency: 'EUR', price: 0, is_taxable: true, description: 'Test' }] }),
  };
  // CityBikes-Kopie derselben Stationen (≈ 11 m versetzt, gleiche Namen) unter „Deutsche Bahn AG“
  const cb = () => ({ network: { id: 'stadtrad-stuttgart', name: 'RegioRadStuttgart', company: ['Deutsche Bahn AG'], location: { city: 'Stuttgart', country: 'DE' }, stations: SPOTS.map((s, i) => ({ id: 'c' + i, name: s.name, latitude: s.lat + 0.0001, longitude: s.lon, free_bikes: i >= 4 ? 1 : 0, empty_slots: 5, timestamp: new Date().toISOString(), extra: { uid: 'u' + i, renting: 1, returning: 1 } })) } });
  const authFeeds = () => head({ de: { feeds: [
    { name: 'system_information', url: `${base}/auth/system_information.json` },
    { name: 'free_bike_status', url: `${other}/leak/free_bike_status.json?via=${encodeURIComponent(base.replace(/^http:\/\//, ''))}` }, // anderer Host, Host-Name als Text in der URL
    { name: 'vehicle_types', url: `${base}/auth/redir` }, // Weiterleitung auf anderen Host
  ] } });
  // Spiegelquelle mit umgeschlüsselten Kennungen (M-1): /rk/a = Betreiber direkt, /rk/b = Landesfeed, dieselben 30 Räder unter anderen Kennungen.
  // /rk/c = Kind eines Manifests (/mf/manifest.json, abschaltbar über st.manifestUp, M-6) mit 60 E-Scootern, Ladestand höchstens 35 % (M-2).
  st.manifestUp = true;
  // /rk/d = Feed mit kleiner Reichweiten-Skala (wie Lime über MobiData BW): 60 E-Scooter in Stuttgart, kein Ladestand, Reichweite 0–11,8 km
  // in 200-m-Schritten (95. Perzentil 11,2 km → Reichweiten-Schwelle der Quelle 2,2 km; Vielfache von 100 m, damit die Rundung in ops/<Land>.json nichts verschiebt)
  // /rk/e = Platzhalter-Reichweite (wie Donkey Bayern): 60 E-Räder in Stuttgart, Ladestand 0–14 % (Skala unplausibel), Reichweite überall 1 km
  // /rk/z = 250 E-Scooter in Stuttgart (Zeus), nur in Lauf 4: alle Kennungen neu = Standzeit unter einem Laufintervall (Z5 idleUnusable → Ampel)
  const rk = (v) => {
    const veh = v === 'z' ? [...Array(250)].map((_, i) => ({ bike_id: `z-${i}`, lat: +(48.71 + i * 0.0006).toFixed(5), lon: 9.29, is_reserved: false, is_disabled: false, vehicle_type_id: 'sd', current_fuel_percent: 50 + (i % 40), last_reported: n() }))
      : v === 'e' ? [...Array(60)].map((_, i) => ({ bike_id: `e-${i}`, lat: +(48.75 + i * 0.0007).toFixed(5), lon: 9.25, is_reserved: false, is_disabled: false, vehicle_type_id: 'eb', current_fuel_percent: i % 15, current_range_meters: 1000, last_reported: n() }))
      : v === 'c' ? [...Array(60)].map((_, i) => ({ bike_id: `c-${i}`, lat: +(48.50 + i * 0.0007).toFixed(5), lon: 9.02, is_reserved: false, is_disabled: false, vehicle_type_id: 'sc', current_fuel_percent: Math.round(i * 0.6), last_reported: n() }))
      : v === 'd' ? [...Array(60)].map((_, i) => ({ bike_id: `d-${i}`, lat: +(48.75 + i * 0.0007).toFixed(5), lon: 9.20, is_reserved: false, is_disabled: false, vehicle_type_id: 'sd', current_range_meters: i * 200, last_reported: n() }))
      : [...Array(30)].map((_, i) => ({ bike_id: `${v}-${i}`, lat: +(48.50 + i * 0.0015).toFixed(5), lon: 9.10, is_reserved: false, is_disabled: false, vehicle_type_id: 'bk', last_reported: n() }));
    return {
      'gbfs.json': () => head({ de: { feeds: ['system_information', 'vehicle_types', 'free_bike_status'].map(f => ({ name: f, url: `${base}/rk/${v}/${f}.json` })) } }),
      'system_information.json': () => head(v === 'c' ? { system_id: 'mfkid', name: 'Lime Test', operator: 'Lime', timezone: 'Europe/Berlin' } : v === 'd' ? { system_id: 'rl', name: 'Bird Test', operator: 'Bird', timezone: 'Europe/Berlin' } : v === 'e' ? { system_id: 'rf', name: 'Donkey Test', operator: 'Donkey', timezone: 'Europe/Berlin' } : v === 'z' ? { system_id: 'zi', name: 'Zeus Test', operator: 'Zeus', timezone: 'Europe/Berlin' } : { system_id: `rk_${v}`, name: 'nextbike RK', operator: 'nextbike', timezone: 'Europe/Berlin' }),
      'vehicle_types.json': () => head({ vehicle_types: [{ vehicle_type_id: 'bk', form_factor: 'bicycle', propulsion_type: 'human' }, { vehicle_type_id: 'sc', form_factor: 'scooter', propulsion_type: 'electric', max_range_meters: 40000 }, { vehicle_type_id: 'sd', form_factor: 'scooter', propulsion_type: 'electric' }, { vehicle_type_id: 'eb', form_factor: 'bicycle', propulsion_type: 'electric_assist' }] }),
      'free_bike_status.json': () => head({ bikes: veh }),
    };
  };
  // /cs = Carsharing (stationsgebunden, roundtrip_station) und E-Roller frei in Stuttgart (08.11.2026): 6 Autos an 2 Stationen (ohne eigene
  // Koordinaten, Tank 20–90 %, Auto c-1 mit 30 km Reichweite), 4 E-Roller; unverändert in jedem Lauf (Regeln der Verfolgung: test/track.test.mjs)
  const cs = {
    'gbfs.json': () => head({ de: { feeds: ['system_information', 'vehicle_types', 'station_information', 'station_status', 'free_bike_status'].map(f => ({ name: f, url: `${base}/cs/${f}.json` })) } }),
    'system_information.json': () => head({ system_id: 'cs', name: 'Stadtmobil Test', operator: 'stadtmobil', timezone: 'Europe/Berlin' }),
    'vehicle_types.json': () => head({ vehicle_types: [{ vehicle_type_id: 'kw', form_factor: 'car', propulsion_type: 'combustion', max_range_meters: 600000, name: 'Kleinwagen', return_constraint: 'roundtrip_station' }, { vehicle_type_id: 'er', form_factor: 'moped', propulsion_type: 'electric', max_range_meters: 100000, name: 'E-Roller' }] }),
    'station_information.json': () => head({ stations: [{ station_id: 'S1', name: 'Marktplatz', lat: 48.776, lon: 9.177, capacity: 4 }, { station_id: 'S2', name: 'Bahnhof', lat: 48.784, lon: 9.182, capacity: 4 }] }),
    'station_status.json': () => head({ stations: ['S1', 'S2'].map(id => ({ station_id: id, num_bikes_available: 3, num_docks_available: 1, is_installed: true, is_renting: true, is_returning: true, last_reported: n(), vehicle_types_available: [{ vehicle_type_id: 'kw', count: 3 }] })) }),
    'free_bike_status.json': () => head({ bikes: [
      ...[...Array(6)].map((_, i) => ({ bike_id: `c-${i}`, station_id: i < 3 ? 'S1' : 'S2', is_reserved: false, is_disabled: false, vehicle_type_id: 'kw', current_fuel_percent: 0.2 + i * 0.14, current_range_meters: i === 1 ? 30000 : 120000 + i * 60000, last_reported: n() })),
      ...[...Array(4)].map((_, i) => ({ bike_id: `m-${i}`, lat: +(48.770 + i * 0.002).toFixed(5), lon: 9.170, is_reserved: false, is_disabled: false, vehicle_type_id: 'er', current_fuel_percent: 0.4 + i * 0.1, current_range_meters: 40000 + i * 10000, last_reported: n() }))] }),
  };
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'); const key = req.headers['x-api-key'] || null;
    log.push({ path: u.pathname, host: req.headers.host, key, q: Object.fromEntries(u.searchParams) });
    const json = (b, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(b)); };
    const [, kind, file] = u.pathname.split('/');
    if (kind === 'p' && p[file]) return json(p[file]());
    // Chronos-Lauf (Branch tsfm): eine Gruppe, 48 Stunden ab der laufenden Stunde, Vortagsprognose für heute
    if (u.pathname === '/tsfm/chronos.json') { const from = Math.floor(Date.now() / 3600e3) * 3600e3, d0 = new Date(from).toISOString().slice(0, 10); return json({ version: 1, model: 'test', at: '2026-11-07T12:00:00.000Z', from, hours: 48, groups: { '08416041|Bolt|scooter': { m: new Array(48).fill(3) } }, back: { [d0]: { from: from - 3600e3 * 2, hours: 24, groups: { '08416041|Bolt|scooter': new Array(24).fill(4) } } } }); }
    // erster Abruf eines Teilfeeds mit 429 (wie Yoio/rideatom): der Sammler wiederholt einmal
    if (u.pathname === '/rk/d/free_bike_status.json' && !st.flakyServed) { st.flakyServed = true; return json({}, 429); }
    // Tokio (ODPT-GBFS, Phase „tokio“): docomo mit 2 Ports in Tokio (dx ohne Koordinaten fällt weg), HELLO CYCLING mit h1 in Tokio und h2 in Saitama;
    // jeder Abruf von station_status nimmt an d1 ein Rad weg (Abgang) und bringt an h1 eines (Zugang); d2 bleibt leer, h1 ist ab dem zweiten Abruf voll
    if (kind === 'tokio') {
      const [, , feed, f] = u.pathname.split('/'), S = (id, b, d) => ({ station_id: id, num_bikes_available: b, num_docks_available: d, is_installed: true, is_renting: true, is_returning: true, last_reported: n() });
      if (f === 'station_information.json') return json(head(feed === 'hellocycling'
        ? { stations: [{ station_id: 'h1', lat: 35.7, lon: 139.77, name: 'H1', address: '東京都台東区', vehicle_capacity: '8' }, { station_id: 'h2', lat: 35.84, lon: 139.65, name: 'H2', address: '埼玉県さいたま市', vehicle_capacity: '5' }] }
        : { stations: [{ station_id: 'd1', lat: 35.68, lon: 139.76, name: 'D1', capacity: 10 }, { station_id: 'd2', lat: 35.69, lon: 139.7, name: 'D2', capacity: 6 }, { station_id: 'dx', lat: 0, lon: 0, name: 'X' }] }));
      if (f === 'station_status.json') {
        const k = feed === 'hellocycling' ? 'tokioH' : 'tokioD', i = st[k] = (st[k] || 0) + 1;
        return json(head({ stations: feed === 'hellocycling' ? [S('h1', 6 + i, 2 - i), S('h2', 3, 2)] : [S('d1', 9 - i, 1 + i), S('d2', 0, 6)] }));
      }
      return json({}, 404);
    }
    // Länder (Phase „welt“): systems.csv mit Österreich (frei abgestellt + Stationen), einem System mit Zugangsdaten (fällt weg), Deutschland (fällt weg)
    // und Japan (404 → System ohne Daten). Jeder Abruf von /welt/at_ff/free_bike_status.json lässt ein E-Scooter-Fahrzeug weiterfahren (Abgang + Zugang),
    // jeder Abruf von /welt/at_st/station_status.json nimmt an Station s1 ein Rad weg
    if (kind === 'welt') {
      const [, , sysId, f] = u.pathname.split('/');
      if (sysId === 'systems.csv') { res.writeHead(200, { 'content-type': 'text/csv' }); return res.end(['Country Code,Name,Location,System ID,URL,Auto-Discovery URL,Supported Versions,Authentication Info URL,Authentication Type,Authentication Parameter Name',
        `AT,Scoot Wien,Wien,at_ff,https://example.org,${base}/welt/at_ff/gbfs.json,2.3,,,`, `AT,"Rad, Wien",Wien,at_st,https://example.org,${base}/welt/at_st/gbfs.json,2.3,,,`,
        `AT,Geheim,Graz,at_key,https://example.org,${base}/welt/at_key/gbfs.json,2.3,https://example.org,2,key`, `DE,Doppelt,Berlin,de_x,https://example.org,${base}/welt/de_x/gbfs.json,2.3,,,`,
        `JP,Weg,Tokyo,jp_x,https://example.org,${base}/welt/jp_x/gbfs.json,2.3,,,`, `JP,Cycle Tokyo,Tokyo,jp_d,https://example.org,${base}/welt/jp_d/gbfs.json,2.3,,,`].join('\n')); }
      const feedsOf = (id, names) => head({ en: { feeds: names.map(nm => ({ name: nm, url: `${base}/welt/${id}/${nm}.json` })) } });
      if (sysId === 'at_ff') {
        if (f === 'gbfs.json') return json(feedsOf('at_ff', ['system_information', 'vehicle_types', 'free_bike_status']));
        if (f === 'system_information.json') return json(head({ system_id: 'at_ff', name: 'Scoot Wien', operator: 'Lime', timezone: 'Europe/Vienna', language: 'de', license_id: 'CC0-1.0' }));
        if (f === 'vehicle_types.json') return json(head({ vehicle_types: [{ vehicle_type_id: 'sc', form_factor: 'scooter', propulsion_type: 'electric' }] }));
        if (f === 'free_bike_status.json') { const k = st.weltFF = (st.weltFF || 0) + 1;
          return json(head({ bikes: [...Array(5)].map((_, i) => ({ bike_id: `v${k}-${i}`, lat: +(48.20 + i * 0.01).toFixed(5), lon: +(16.37 + (i === 0 ? k * 0.005 : 0)).toFixed(5), is_reserved: false, is_disabled: i === 4, vehicle_type_id: 'sc', last_reported: n() })) })); }
      }
      if (sysId === 'at_st') {
        if (f === 'gbfs.json') return json(feedsOf('at_st', ['system_information', 'station_information', 'station_status']));
        if (f === 'system_information.json') return json(head({ system_id: 'at_st', name: 'Rad Wien', operator: 'nextbike', timezone: 'Europe/Vienna', language: 'de' }));
        if (f === 'station_information.json') return json(head({ stations: [{ station_id: 's1', name: 'S1', lat: 48.21, lon: 16.36, capacity: 10 }, { station_id: 's2', name: 'S2', lat: 48.22, lon: 16.35, capacity: 4 }] }));
        if (f === 'station_status.json') { const k = st.weltST = (st.weltST || 0) + 1;
          return json(head({ stations: [{ station_id: 's1', num_bikes_available: 8 - k, num_docks_available: 2 + k, is_installed: true, is_renting: true, is_returning: true, last_reported: n() }, { station_id: 's2', num_bikes_available: 0, num_docks_available: 4, is_installed: true, is_renting: true, is_returning: true, last_reported: n() }] })); }
      }
      if (sysId === 'jp_d') { // Länder-Datenstand Japan: zwei Ports in Chiyoda und Shibuya (Ortszeit Asia/Tokyo)
        if (f === 'gbfs.json') return json(feedsOf('jp_d', ['system_information', 'station_information', 'station_status']));
        if (f === 'system_information.json') return json(head({ system_id: 'jp_d', name: 'Cycle Tokyo', operator: 'docomo', timezone: 'Asia/Tokyo', language: 'ja' }));
        if (f === 'station_information.json') return json(head({ stations: [{ station_id: 'j1', name: 'J1', lat: 35.685, lon: 139.76, capacity: 10 }, { station_id: 'j2', name: 'J2', lat: 35.67, lon: 139.70, capacity: 6 }] }));
        if (f === 'station_status.json') return json(head({ stations: [{ station_id: 'j1', num_bikes_available: 6, num_docks_available: 4, is_installed: true, is_renting: true, is_returning: true, last_reported: n() }, { station_id: 'j2', num_bikes_available: 2, num_docks_available: 4, is_installed: true, is_renting: true, is_returning: true, last_reported: n() }] }));
      }
      return json({}, 404);
    }
    // geoBoundaries (Länder-Datenstände, scripts/land.mjs): Liste der Ebenen und vereinfachte Flächen; Österreich Wien und Graz in zwei Regionen,
    // Japan Chiyoda und Shibuya in Tokio
    // Open-Meteo (Wetter der Länder-Datenstände): stündlich von start_date bis end_date (UTC), Sonnenschein in Sekunden
    if (kind === 'om') {
      const d0 = Date.parse(`${u.searchParams.get('start_date')}T00:00:00Z`), d1 = Date.parse(`${u.searchParams.get('end_date')}T23:00:00Z`), time = [];
      for (let t = d0; t <= d1; t += 3600e3) time.push(new Date(t).toISOString().slice(0, 16));
      return json({ hourly: { time, temperature_2m: time.map((_, i) => 5 + (i % 24) / 3), precipitation: time.map((_, i) => (i % 24 === 7 ? 0.8 : 0)), wind_speed_10m: time.map(() => 9), sunshine_duration: time.map((_, i) => (i % 24 > 8 && i % 24 < 16 ? 1800 : 0)) } });
    }
    if (kind === 'gb') {
      const [, , iso, f] = u.pathname.split('/'), box = (name, x0, y0, x1, y1) => ({ type: 'Feature', properties: { shapeName: name, shapeType: 'ADM2' }, geometry: { type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] } });
      const G = { AUT: { ADM1: [box('Wien', 16.1, 48.0, 16.6, 48.4), box('Steiermark', 15.0, 46.8, 15.8, 47.3)], ADM2: [box('Wien', 16.30, 48.15, 16.45, 48.30), box('Graz', 15.3, 47.0, 15.6, 47.15)] },
        JPN: { ADM1: [box('Tokyo', 139.5, 35.5, 139.9, 35.9)], ADM2: [box('Chiyoda', 139.74, 35.675, 139.78, 35.70), box('Shibuya', 139.68, 35.65, 139.72, 35.69)] } }[iso];
      if (!G) return json({}, 404);
      if (f === 'ALL') return json(['ADM0', 'ADM1', 'ADM2'].map(t => ({ boundaryType: t, admUnitCount: String(t === 'ADM0' ? 1 : G[t].length), boundaryLicense: 'CC BY 4.0', boundarySource: 'Testamt', simplifiedGeometryGeoJSON: t === 'ADM0' ? '' : `${base}/gb/${iso}/${t}.geojson` })));
      const t = (f || '').replace('.geojson', ''); return G[t] ? json({ type: 'FeatureCollection', features: G[t] }) : json({}, 404);
    }
    if (kind === 'rk') { const [, , v, f] = u.pathname.split('/'); const doc = ['a', 'b', 'c', 'd', 'e', 'z'].includes(v) ? rk(v)[f] : null; return doc ? json(doc()) : json({}, 404); }
    if (kind === 'cs') return cs[file] ? json(cs[file]()) : json({}, 404);
    if (kind === 'mf') return st.manifestUp ? json(head({ datasets: [{ system_id: 'mfkid', versions: [{ version: '2.3', url: `${base}/rk/c/gbfs.json` }] }] })) : json({}, 500);
    if (kind === 'weather') { // Bright-Sky-Format: stündliche Zeilen von date 00:00 bis last_date 00:00 (UTC); ein unplausibler Temperaturwert (999) pro Antwort
      if (st.weatherDown) return json({}, 500);
      const d0 = Date.parse(`${u.searchParams.get('date')}T00:00:00Z`), d1 = Date.parse(`${u.searchParams.get('last_date')}T00:00:00Z`), w = [];
      for (let t = d0, i = 0; t <= d1; t += 3600e3, i++) w.push({ timestamp: new Date(t).toISOString().replace('Z', '+00:00'), temperature: i === 3 ? 999 : 8 + (i % 24) / 2, precipitation: i % 24 === 5 ? 1.2 : 0, wind_speed: 12, sunshine: 0 });
      return json({ weather: w, sources: [] });
    }
    if (kind === 'alerts') { // Bright-Sky-Warnungen: eine schwere ab der nächsten Stunde für 3 Stunden, eine Probewarnung
      const t = Math.floor(Date.now() / 3600e3 + 1) * 3600e3, iso = (x) => new Date(x).toISOString();
      return json({ alerts: [{ id: 1, alert_id: 'a', status: 'actual', severity: 'severe', onset: iso(t), expires: iso(t + 3 * 3600e3), event_de: 'STURMBÖEN', headline_de: 'Text' }, { id: 2, alert_id: 'b', status: 'test', severity: 'extreme', onset: iso(t), expires: iso(t + 3600e3) }], location: null });
    }
    if (kind === 'autobahn') { // Autobahn-API: A8 mit Sperrung und Stau (Stuttgart), Dauer-Baustellenhinweis; A81 nicht erreichbar
      const [, , road, , sv] = u.pathname.split('/');
      if (!road) return json({ roads: ['A8', 'A81 '] });
      if (road !== 'A8') return json({}, 500);
      if (sv === 'closure') return json({ closure: [{ coordinate: { lat: '48.775', long: '9.175' }, future: false, isBlocked: 'true', title: 'A8' }] });
      if (sv === 'warning') return json({ warning: [{ coordinate: { lat: '48.776', long: '9.176' }, future: false, abnormalTrafficType: 'STATIONARY_TRAFFIC' }, { coordinate: { lat: '48.776', long: '9.176' }, future: false, description: ['Baustelle'], startTimestamp: '2025-01-01T00:00:00.000+0100' }] });
      return json({}, 404);
    }
    if (kind === 'sparql') { // Wikidata: Arena in Tübingen (zweimal mit zwei Websites), Friedhof, zu kleine Halle
      const B = (id, l, c, p, t, w) => ({ i: { value: `http://www.wikidata.org/entity/${id}` }, l: { value: l }, c: { value: String(c) }, p: { value: p }, types: { value: t }, ...(w ? { w: { value: w } } : {}) });
      return json({ results: { bindings: [B('Q1', 'Testarena', 8000, 'Point(9.06 48.52)', 'Mehrzweckhalle', 'https://testarena.example/en/'), B('Q1', 'Testarena', 8000, 'Point(9.06 48.52)', 'Mehrzweckhalle', 'https://testarena.example/'),
        B('Q2', 'Waldfriedhof', 20000, 'Point(9.07 48.53)', 'Friedhof'), B('Q3', 'Kleine Halle', 3000, 'Point(9.05 48.51)', 'Mehrzweckhalle'),
        B('Q4', 'Zweite Arena', 12000, 'Point(9.172 48.776)', 'Mehrzweckhalle', `${base}/kal/arena2`)] } }); // Q4 ohne gepflegten Kalender: Scanner (lib/pulse-venue-scan.js)
    }
    if (kind === 'robots.txt') return (res.writeHead(200, { 'content-type': 'text/plain' }), res.end('User-agent: *\nDisallow: /kal/geheim\n'));
    if (kind === 'kal') { // Programmseite der Testarena (Termin morgen 20 Uhr, mehrtägig, Tournee), ICS-Kalender, gesperrte Seite
      // morgen in Ortszeit (nicht UTC): sonst fällt der Termin zwischen 0 und 1 Uhr (Winter) auf heute und deckt sich mit „Heute ohne Zeit“ (gleicher Ort und Beginn)
      const bd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date(Date.now() + 86400e3)), dd = `${bd.slice(8, 10)}.${bd.slice(5, 7)}.${bd.slice(0, 4)}`;
      const ymd = bd.replace(/-/g, '');
      if (file === 'programm') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(`<html><body><div class="e"><span>${dd}, 20:00 Uhr</span><a href="/kal/detail/x">Band X</a></div><div class="e"><h3>Festival</h3><p>01.01.2030 - 31.01.2030</p><a href="/kal/detail/f">Infos</a></div></body></html>`); }
      // Sammelseite wie hallenduo.de: Termin heute ohne Uhrzeit, einziger Link führt zu einer Karte (anderer Host)
      if (file === 'hallen') { const td = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date()); res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(`<html><body><div class="event-item"><div class="event-date">${td}</div><div class="event-title">Heute ohne Zeit</div><span><a href="http://maps.example/?q=Halle+1">Halle 1</a></span></div></body></html>`); }
      // Scanner: Startseite ohne Termine, Link „Programm“ → Unterseite mit schema.org-Event in 10 Tagen (und einem Auswärtsspiel an einem anderen bekannten Ort)
      // Workflow „Termine“: orte.DE mit einem dargestellten Termin für Q1 und einem für Q4 (Q4 hat eigene Scanner-Termine → nicht übernommen)
      if (file === 'orte.json') {
        const d9 = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date(Date.now() + 9 * 86400e3));
        return json({ version: 1, termine: [], orte: { DE: { at: Date.now(), venues: { Q1: { at: Date.now(), url: 'https://testarena.example/programm', how: 'text', n: 1, items: [{ name: 'Gerendertes Konzert', start: `${d9}T19:00` }] }, Q4: { at: Date.now(), url: 'x', how: 'text', n: 1, items: [{ name: 'Doppelt', start: `${d9}T20:00` }] } } }, AT: { venues: {} } } });
      }
      if (file === 'arena2') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end('<html><body><h1>Zweite Arena</h1><a href="/kal/agenda2">Programm</a><a href="/kal/geheim">Intern</a></body></html>'); }
      if (file === 'agenda2') {
        const d10 = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date(Date.now() + 10 * 86400e3));
        const ld = [{ '@type': 'MusicEvent', name: 'Scanner Konzert', startDate: `${d10}T19:30`, location: { name: 'Zweite Arena' }, url: '/kal/agenda2/konzert' }, { '@type': 'SportsEvent', name: 'Auswärts', startDate: `${d10}T15:00`, location: { name: 'Testarena' } }];
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(`<html><head><script type="application/ld+json">${JSON.stringify({ '@graph': ld })}</script></head><body>Programm</body></html>`);
      }
      if (file === 'cal.ics') { res.writeHead(200, { 'content-type': 'text/calendar' }); return res.end(`BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:Messe Test\r\nDTSTART;VALUE=DATE:${ymd}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`); }
      return json({}, 404);
    }
    if (u.pathname === '/termine/termine.json') { // Branch termine: ein Volksfesttag morgen in Tübingen, ein Eintrag ohne Quelle (fällt bei der Prüfung weg)
      const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date(Date.now() + 86400e3));
      return json({ version: 1, at: Date.now(), termine: [{ art: 'volksfest', von: `${d}T11:00`, bis: `${d}T23:00`, beginn: `${d}T11:00`, ohneUhrzeit: true, gebiet: { ags: ['08416041'] }, titel: 'Testfest', kategorie: 'volksfest', quelle: 'https://testfest.example/', id: 'termin:t1', quelleId: 'testfest', auto: true },
        { art: 'veranstaltung', von: `${d}T17:00`, bis: `${d}T23:00`, gebiet: { ags: ['08416041'] }, titel: 'Ohne Quelle', id: 'termin:t2' }] });
    }
    if (kind === 'strike') { // Nachrichtensuche der tagesschau-App: „Warnstreik“ mit Busstreik morgen in Tübingen und Metall-Warnstreik (kein Verkehr); sonst leer
      const q = u.searchParams.get('searchText'), now = new Date().toISOString();
      if (q !== 'Warnstreik') return json({ searchText: q, totalItemCount: 0, searchResults: [] });
      return json({ searchText: q, totalItemCount: 2, searchResults: [
        { title: 'Warnstreik bei den Stadtwerken Tübingen', topline: 'Baden-Württemberg', firstSentence: 'In Tübingen fahren morgen wegen des Warnstreiks keine Busse.', date: now, regionIds: [1], type: 'story', shareURL: 'https://www.swr.de/test-streik', details: `${base}/strike/detail.json` },
        { title: 'IG Metall ruft zu Warnstreiks auf', firstSentence: 'In vielen Betrieben wird morgen gestreikt.', date: now, regionIds: [1], type: 'story', shareURL: 'https://www.swr.de/test-metall' }] });
    }
    if (kind === 'getmatchdata') { // OpenLigaDB: bl1 mit Heimspiel in 2 h (Testverein → Tübingen), unbekanntem Heimverein, altem Spiel, Spiel ohne Anstoß; bl2 leer; bl3 Fehler
      const [, , lg] = u.pathname.split('/'), t = Math.floor(Date.now() / 3600e3 + 2) * 3600e3 + 30 * 60e3, iso = (x) => new Date(x).toISOString().replace('.000Z', 'Z');
      const m = (id, at, h, g) => ({ matchID: id, matchDateTime: null, matchDateTimeUTC: at == null ? null : iso(at), leagueShortcut: lg, team1: { teamName: h, shortName: h }, team2: { teamName: g, shortName: g }, location: null });
      if (lg === 'bl1') return json([m(1, t, 'Testverein', 'Gast FC'), m(2, t, 'Unbekannt FC', 'Gast FC'), m(3, Date.now() - 70 * 86400e3, 'Testverein', 'Alt FC'), m(4, null, 'Testverein', 'Ohne Zeit')]);
      if (lg === 'bl2') return json([]);
      return json({}, 500);
    }
    if (kind === 'cb') return json(cb());
    // /cb2 = CityBikes-Netz ohne andere Quelle (2 Stationen in Stuttgart): erster Abruf liefert, danach HTTP 429 (Kontingent) – der Sammler nimmt den letzten guten Stand
    if (kind === 'cb2') { st.cb2 = (st.cb2 || 0) + 1; if (st.cb2 > 1) return json({ error: 'rate limited' }, 429);
      return json({ network: { id: 'cbsolo', name: 'CB Solo', company: ['CB Solo GmbH'], location: { city: 'Stuttgart', country: 'DE' }, stations: [0, 1].map(i => ({ id: 'z' + i, name: `Solo ${i}`, latitude: 48.7700 + i * 0.002, longitude: 9.1600, free_bikes: 2 + i, empty_slots: 3, timestamp: new Date().toISOString(), extra: { uid: 'zz' + i, renting: 1, returning: 1 } })) } }); }
    if (kind === 'auth') {
      if (key !== 'geheim-123') return json({}, 401);
      if (file === 'gbfs.json') return json(authFeeds());
      if (file === 'system_information.json') return json(head({ system_id: 'auth_test', name: 'Auth', timezone: 'Europe/Berlin' }));
      if (file === 'redir') { res.writeHead(302, { location: `${other}/leak/vehicle_types.json` }); return res.end(); }
    }
    if (kind === 'leak') return json(head(file.startsWith('free_bike') ? { bikes: [{ bike_id: 'x1', lat: 48.79, lon: 9.19, is_reserved: false, is_disabled: false }] } : { vehicle_types: [] }));
    if (kind === 'slow') { res.writeHead(200, { 'content-type': 'application/json' }); res.write('{"data":'); const t = setTimeout(() => { try { res.end('{}}'); } catch {} }, 6000); res.on('close', () => clearTimeout(t)); return; }
    if (kind === 'big') { res.writeHead(200, { 'content-type': 'application/json' }); res.write('{"data":"'); for (let i = 0; i < 30; i++) res.write('x'.repeat(10000)); return res.end('"}'); }
    if (kind === 'oepnv') { // gtfs.de: statischer Feed nur per Range (ganzer Abruf wird gezählt), Echtzeit gzip; Halte in Stuttgart, Tübingen, Berlin
      if (file === 'feed.zip' || file === 'feed-whole.zip') { // feed-whole.zip (1.12.2026): Netz ohne HEAD und ohne Teilabruf (Mecatran, data.gouv.fr-Umleitung)
        // Fahrplan (20.11.2026): s2 auch im Strom (dort nur der Halt in Tübingen, seit 22.11.2026 wie bei gtfs.de nur mit Verspätung), p1 nur im Fahrplan; Zeiten relativ zu jetzt, Betriebstag = Ortsdatum vor einer Stunde
        const sd = Date.now() - 3600e3, ymd = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date(sd)), mid = Date.parse(`${ymd}T00:00:00Z`) - (+new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hour12: false }).format(new Date(Date.parse(`${ymd}T12:00:00Z`))) - 12) * 3600e3;
        const hms = (min) => { const x = Math.round((Date.now() + min * 60e3 - mid) / 60e3); return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}:00`; };
        const z = (st.gtfsZip ||= makeZip({ 'agency.txt': 'agency_id\n1\n', 'stops.txt': 'stop_name,parent_station,stop_id,stop_lat,stop_lon,location_type,platform_code\n"Stuttgart, Mitte",,101,48.772,9.172,,\nStuttgart,,100,48.772,9.172,1,\nTübingen,,102,48.525,9.05,,\nBerlin,,103,52.52,13.40,,\n',
          'routes.txt': 'route_id,route_short_name,route_long_name,route_type\nr5,5,,3\nr9,RB99,,2\n', 'trips.txt': 'route_id,service_id,trip_id,trip_headsign\nr5,all,s2,Stuttgart\nr9,all,p1,Stuttgart Mitte\n',
          'calendar.txt': 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nall,1,1,1,1,1,1,1,20260101,20301231\n',
          'stop_times.txt': `trip_id,arrival_time,departure_time,stop_id,stop_sequence\ns2,${hms(-10)},${hms(-10)},102,1\ns2,${hms(30)},${hms(30)},101,2\np1,${hms(10)},${hms(10)},102,1\np1,${hms(40)},${hms(40)},101,2\n` }));
        if (file === 'feed-whole.zip') { if (req.method === 'HEAD') { res.writeHead(405); return res.end(); } st.gtfsWhole = (st.gtfsWhole || 0) + 1; res.writeHead(200, { 'content-length': z.length }); return res.end(z); }
        if (req.method === 'HEAD') { res.writeHead(200, { 'content-length': z.length, 'last-modified': 'Sat, 07 Nov 2026 09:31:53 GMT', etag: '"t1"', 'accept-ranges': 'bytes' }); return res.end(); }
        const m = /bytes=(\d+)-(\d+)/.exec(req.headers.range || '');
        if (!m) { st.gtfsFull = (st.gtfsFull || 0) + 1; res.writeHead(200, { 'content-length': z.length }); return res.end(z); }
        const a = +m[1], b = Math.min(+m[2], z.length - 1); res.writeHead(206, { 'content-range': `bytes ${a}-${b}/${z.length}`, 'content-length': b - a + 1 }); return res.end(z.subarray(a, b + 1));
      }
      if (file === 'rt.pb') {
        const t = Date.now() - 5 * 60e3, stops = [...Array(25)].map((_, i) => ({ stop: 101, t: i >= 20 ? null : t, skipped: i >= 20, delay: i < 2 ? 600 : 0 }));
        const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date()).replace(/-/g, '');
        const body = gzipSync(encodeFeed([{ id: 's1', stops }, { id: 's2', startDate: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date(Date.now() - 3600e3)).replace(/-/g, ''), stops: [102, 103, 999].map(stop => ({ stop, delay: 300, delayOnly: true })) }, { id: 's3', startDate: today, stops: [{ stop: 101, t: null, skipped: true }, { stop: 101, t: null, skipped: true }] }], { alerts: 1 }));
        res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-encoding': 'gzip', 'content-length': body.length }); return res.end(body);
      }
    }
    res.writeHead(404); res.end('nf');
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  base = `http://127.0.0.1:${port}`; other = `http://localhost:${port}`;
  return { port, base, log, st, close: () => { srv.closeAllConnections?.(); srv.close(); } };
}
