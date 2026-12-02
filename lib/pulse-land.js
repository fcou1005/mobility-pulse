// Mobility Pulse — Länder-Datenstände (28.11.2026): jedes Land Europas und Japan bekommt denselben Sammler wie Deutschland, mit eigenem
// Datenstand unter laender/<CC>/ (scripts/land.mjs). Hier die reine Rechenlogik: Gemeindegrenzen aus geoBoundaries (gbOpen, offene Lizenzen je
// Land) ins Format der deutschen Grenzen (scripts/prepare-boundaries.mjs) bringen, stabile achtstellige Schlüssel statt AGS vergeben, Regionen
// (erste Verwaltungsebene) als zweistellige Kürzel, Feiertage als calendar.json (Format lib/pulse-econ.js calendarFromApi).
// Schlüssel: '9' + 7 Ziffern (deutsche AGS beginnen mit 01–16, Bundesland-Zuordnungen über die ersten zwei Ziffern greifen deshalb nie).
// Regionen: Q…W + Buchstabe (keine Überschneidung mit den Kürzeln der Bundesländer, nicht XX = unbekannt in lib/pulse-split.js); ZZ = ohne Region.
import { geomCentroid, buildMunicipalityIndex, assignMunicipality } from './pulse-core.js';
import { LANDS } from './pulse-econ.js';

export const LAND = Object.freeze({
  version: 1,
  gbApi: 'https://www.geoboundaries.org/api/current/gbOpen',
  maxUnits: 40000, // tiefste Verwaltungsebene mit höchstens so vielen Einheiten (Gemeinden; Frankreich ≈ 35 000)
  minUnits: 2,
  refreshDays: 30, // Grenzen neu laden
  unassignedRefresh: 0.03, // Anteil der Fahrzeuge ohne Gemeinde, ab dem die Grenzen vorzeitig (höchstens einmal je Tag) neu geladen werden
  keepDays: 10, // Tagesdateien je Land (events/, cells/, incidents/ …); Deutschland unbegrenzt
  historyDays: 10,
  quant: 1e4, // Koordinaten auf 4 Nachkommastellen (≈ 10 m)
  noRegion: 'ZZ',
  nuts3: 'https://gisco-services.ec.europa.eu/distribution/v2/nuts/geojson/NUTS_RG_01M_2021_4326_LEVL_3.geojson', // Stadtflächen für MERGE (Budapest)
  pickVersion: 2, // Auswahl der Ebene geändert → Grenzen sofort neu laden (scripts/land.mjs)
});
/**
 * Ebene je Land, wo die tiefste Ebene unter der Gemeinde liegt (erster Lauf 28.11.2026: Schweden ADM3 = Kirchspiel-Distrikte, Tschechien ADM4 =
 * Katastralgebiete, Österreich ADM4 = Katastral- und Bezirksteile; zweiter Lauf: Portugal ADM3 = Freguesias, Litauen ADM3 = Seniūnijos, Lettland
 * ADM2 = Gemeindeteile); sonst die tiefste Ebene bis maxUnits.
 */
export const LEVEL = Object.freeze({ SE: 'ADM2', CZ: 'ADM3', AT: 'ADM3', PT: 'ADM2', LT: 'ADM2', LV: 'ADM1', SK: 'ADM3' }); // SK: ADM4 sind Katastergebiete (Žilina in Budatín, Závodie …)
/**
 * Großstädte, die aus mehreren Gemeinden bestehen, als eine Stadt wie Berlin oder Hamburg in Deutschland (Felix 28.11.2026: „Tokyo zu einer
 * Stadt“): Tokio = 23 Bezirke (東京都区部; die Städte der Tama-Region bleiben eigene Städte), London = 32 Boroughs und City of London,
 * Brüssel = 19 Gemeinden der Region Brüssel-Hauptstadt. v erhöhen → Grenzen des Landes werden neu geladen.
 */
export const MERGE = Object.freeze({
  JP: { v: 2, rules: [{ name: 'Tokyo', region: /^tokyo/i, bbox: [139.5, 35.45, 139.95, 35.85], // v2: ohne die Inselgemeinde Toshima (利島, Izu-Inseln) – gleicher Name wie der Bezirk Toshima, zog Rahmen und Depot ins Meer
    members: ['chiyoda', 'chuo', 'minato', 'shinjuku', 'bunkyo', 'taito', 'sumida', 'koto', 'shinagawa', 'meguro', 'ota', 'setagaya', 'shibuya', 'nakano', 'suginami', 'toshima', 'kita', 'arakawa', 'itabashi', 'nerima', 'adachi', 'katsushika', 'edogawa'] }] },
  GB: { v: 1, rules: [{ name: 'London', bbox: [-0.6, 51.25, 0.4, 51.72], members: ['city of london', 'westminster', 'camden', 'islington', 'hackney', 'tower hamlets', 'southwark', 'lambeth', 'kensington and chelsea', 'hammersmith and fulham', 'wandsworth', 'lewisham', 'greenwich', 'newham', 'barking and dagenham', 'redbridge', 'havering', 'bexley', 'bromley', 'croydon', 'sutton', 'merton', 'kingston upon thames', 'richmond upon thames', 'hounslow', 'hillingdon', 'ealing', 'brent', 'harrow', 'barnet', 'enfield', 'haringey', 'waltham forest'] }] },
  BE: { v: 1, rules: [{ name: 'Bruxelles | Brussel', region: /^(brussel|bruxelles|brussels)/i }] },
  // 29.11.2026 abends (Felix: „Städte heißen plötzlich wie Stadtteile“): Budapest (Viertel der OSM-Grenzen) über die NUTS-3-Fläche, Bratislava und Košice
  // über ihre Bezirke (okres I–V) der Ebene ADM2, Dublin aus den Wahlkreisen (LEA) der vier Dubliner Räte, Cork, Galway, Limerick und Waterford aus
  // ihren Stadt-Wahlkreisen, Bukarest aus den Sektoren, Sarajevo aus den vier Stadtgemeinden, die türkischen Großstädte aus ihren Stadtbezirken.
  // lauRe: LAU-Namen der Teile für die Einwohnersumme (lib/pulse-land-pop.js), wo sie nicht wie die Teile heißen.
  HU: { v: 1, rules: [{ name: 'Budapest', nuts: /^budapest$/i, lauRe: /^budapest\b/ }] },
  CY: { v: 1, rules: [] }, GR: { v: 1, rules: [] }, // v1: Grenzen neu (griechische LAU-Namen hatten die lateinischen ersetzt)
  SK: { v: 2, rules: [{ name: 'Bratislava', container: { level: 'ADM2', re: /bratislava\s+[iv]+$/i }, lauRe: /^bratislava\b/ },
    { name: 'Košice', container: { level: 'ADM2', re: /ko.{1,2}ice\s+[iv]+$/i }, lauRe: /^kosice\b/ }] },
  IE: { v: 1, rules: [
    { name: 'Dublin', region: /^dublin/i, members: ['artane whitehall', 'ballyfermot drimnagh', 'ballymun finglas', 'cabra glasnevin', 'clontarf', 'donaghmede', 'kimmage rathmines', 'north inner city', 'pembroke', 'south east inner city', 'south west inner city'] },
    { name: 'Dún Laoghaire-Rathdown', region: /^dublin/i, members: ['blackrock', 'dundrum', 'dun laoghaire', 'glencullen sandyford', 'killiney shankill', 'stillorgan'] },
    { name: 'Fingal', region: /^dublin/i, members: ['balbriggan', 'blanchardstown mulhuddart', 'castleknock', 'howth malahide', 'ongar', 'rush lusk', 'swords'] },
    { name: 'South Dublin', region: /^dublin/i, members: ['clondalkin', 'firhouse bohernabreena', 'lucan', 'palmerstown fonthill', 'rathfarnham templeogue', 'tallaght central', 'tallaght south'] },
    { name: 'Cork', re: /^cork city\b/, lauRe: /^cork city\b/ }, { name: 'Galway', re: /^galway city\b/, lauRe: /^galway city\b/ },
    { name: 'Limerick', re: /^limerick city\b/, lauRe: /^limerick city\b/ }, { name: 'Waterford', re: /\bwaterford city\b/, lauRe: /\bwaterford city\b/ }] },
  RO: { v: 1, rules: [{ name: 'București', region: /^bucure/i, lauRe: /^(bucuresti\b|sector(ul)? [1-6]\b|municipiul bucuresti)/ }] },
  BA: { v: 1, rules: [{ name: 'Sarajevo', bbox: [18.25, 43.78, 18.52, 43.92], members: ['centar', 'novi grad', 'novo sarajevo', 'stari grad'] }] },
  TR: { v: 1, rules: [{ name: 'İstanbul', region: /stanbul$/i },
    { name: 'Ankara', region: /^ankara$/i, members: ['Çankaya', 'Keçiören', 'Yenimahalle', 'Mamak', 'Altındağ', 'Etimesgut', 'Sincan', 'Pursaklar', 'Gölbaşı'] },
    { name: 'İzmir', region: /zmir$/i, members: ['Konak', 'Karşıyaka', 'Bornova', 'Buca', 'Bayraklı', 'Çiğli', 'Karabağlar', 'Gaziemir', 'Balçova', 'Narlıdere'] },
    { name: 'Konya', region: /^konya$/i, members: ['Karatay', 'Selçuklu', 'Meram'] }] },
});
/** Ebenen und Flächen, die eine MERGE-Regel des Landes zusätzlich braucht (scripts/land.mjs lädt sie vor boundariesFrom) @param {string} cc */
export const mergeNeeds = (cc) => { const rules = /** @type {any[]} */ (/** @type {any} */ (MERGE)[cc]?.rules || []); return { levels: [...new Set(rules.map(r => r.container?.level).filter(Boolean))], nuts: rules.some(r => r.nuts) }; };
/**
 * Gemeindename lesbar: doppelt kodiertes UTF-8 („GÃ¶teborg“) zurück, nur Großbuchstaben (Rumänien) in normale Schreibung, Vorsätze „Grad“/„Općina“
 * (Kroatien) und Zusätze „, City of“ (England) weg. Pariser, Lyoner und Marseiller Arrondissements heißen wie die Stadt (boundariesFrom legt sie zusammen).
 */
export function cleanName(/** @type {any} */ s) {
  let n = String(s ?? '').trim();
  if (/Ã.|Ä.|Å./.test(n)) { try { const t = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from([...n].map(ch => ch.charCodeAt(0) & 255))); if (!/Ã/.test(t)) n = t; } catch { /* kein doppelt kodierter Text */ } }
  if (n.length > 3 && n === n.toUpperCase() && /[A-Z]/.test(n)) n = n.toLowerCase().replace(/(^|[\s\-'(])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
  return n.replace(/^(Grad|Općina|Opcina)\s+/i, '').replace(/,\s*(City|County|Borough) of$/i, '').replace(/\s+city municipality$/i, '').replace(/^(.+?)\s+\d+(?:er|e|ème)?\s+Arrondissement$/i, '$1').trim() || String(s ?? '').trim();
}
/**
 * ÖPNV-Echtzeit je Land ohne Anmeldung (GTFS-Realtime TripUpdates + statischer GTFS-Feed mit Teilabruf, Phase „oepnv“ wie in Deutschland), je Land
 * ein Feed (landesweit oder die größte Stadt). Schweden, Dänemark, die Schweiz, Österreich, Tschechien, Irland, Großbritannien und Japan (ODPT)
 * brauchen einen Schlüssel und fehlen deshalb; Frankreich hat nur Feeds je Stadt (der landesweite SNCF-Strom liefert seit 12/2025 nichts).
 * Finnland (HSL) und Spanien (Renfe Cercanías) seit 28.11.2026. Rom (romamobilita.it) liefert den statischen Feed ohne Teilabruf und fehlt deshalb.
 */
export const OEPNV_LAND = Object.freeze({
  NO: { rt: 'https://api.entur.io/realtime/v1/gtfs-rt/trip-updates', static: 'https://storage.googleapis.com/marduk-production/outbound/gtfs/rb_norway-aggregated-gtfs.zip', headers: { 'ET-Client-Name': 'mobilitypulse-dashboard' }, source: 'Entur (NLOD 2.0, https://developer.entur.org)', license: 'NLOD 2.0', plan: true }, // Entur: Halte nur mit Verspätung, ohne Uhrzeit → Zeit aus dem Fahrplan (2.12.2026: 202.534 Halte, keiner mit Zeit)
  NL: { rt: 'https://gtfs.ovapi.nl/nl/tripUpdates.pb', static: 'https://gtfs.ovapi.nl/nl/gtfs-nl.zip', headers: {}, source: 'OVapi (gtfs.ovapi.nl, CC0 1.0)', license: 'CC0 1.0' },
  FI: { rt: 'https://realtime.hsl.fi/realtime/trip-updates/v2/hsl', static: 'https://infopalvelut.storage.hsldev.com/gtfs/hsl.zip', headers: {}, source: 'HSL Helsinki (hsldevcom.github.io/gtfs_rt, CC BY 4.0)', license: 'CC BY 4.0' },
  // Frankreich (1.12.2026): kein landesweiter Strom, je Netz ein Feed aus transport.data.gouv.fr (Licence Ouverte etalab-2.0, ohne Konto; Bordeaux mit dem
  // öffentlich genannten Open-Data-Schlüssel im Adresspfad). Die Sammler-Phase oepnv rechnet je Netz (OEPNV_FEEDS); statischer Feed notfalls am Stück.
  FR: { source: 'transport.data.gouv.fr (Licence Ouverte etalab-2.0): TBM Bordeaux, Fil Bleu Tours', license: 'Licence Ouverte 2.0 (etalab-2.0)', feeds: [
    { id: 'tbm', rt: 'https://bdx.mecatran.com/utw/ws/gtfsfeed/realtime/bordeaux?apiKey=opendata-bordeaux-metropole-flux-gtfs-rt', static: 'https://bdx.mecatran.com/utw/ws/gtfsfeed/static/bordeaux?apiKey=opendata-bordeaux-metropole-flux-gtfs-rt', headers: {}, source: 'TBM Bordeaux Métropole (transport.data.gouv.fr, etalab-2.0)', license: 'Licence Ouverte 2.0 (etalab-2.0)' },
    { id: 'filbleu', rt: 'https://data.filbleu.fr/ws-tr/gtfs-rt/opendata/trip-updates', static: 'https://www.data.gouv.fr/api/1/datasets/r/198b7602-5e74-4d88-b6bc-483af85a2430', headers: {}, source: 'Fil Bleu Tours (transport.data.gouv.fr, etalab-2.0)', license: 'Licence Ouverte 2.0 (etalab-2.0)' }] },
  ES: { rt: 'https://gtfsrt.renfe.com/trip_updates.pb', static: 'https://ssl.renfe.com/ftransit/Fichero_CER_FOMENTO/fomento_transit.zip', headers: {}, source: 'Renfe Cercanías (data.renfe.com, CC BY 4.0)', license: 'CC BY 4.0' },
});
/** Zusätzliche Kopfzeilen je Host für alle Abrufe des Sammlers (Entur: ohne ET-Client-Name antwortet api.entur.io mit 429) */
export const HOST_HEADERS = Object.freeze({ 'api.entur.io': Object.freeze({ 'ET-Client-Name': 'mobilitypulse-dashboard' }) });
/**
 * Betreiber-Direktfeeds ohne Anmeldung (wie data/sources-manual.json → direct_candidates für Deutschland): je Land werden die Städte unten und
 * die Orte aus dem MobilityData-Verzeichnis probiert (scripts/build-catalog.mjs, höchstens einmal je Woche); nur Adressen mit gültigem
 * gbfs.json kommen in den Katalog. Lime nutzt englische Stadtnamen, Dott und Bird die Landessprache ohne Akzente – beide Schreibweisen stehen drin.
 */
export const DIRECT = Object.freeze({
  dott: { operator: 'Dott', url: 'https://gbfs.api.ridedott.com/public/v2/{city}/gbfs.json' },
  lime: { operator: 'Lime', url: 'https://data.lime.bike/api/partners/v2/gbfs/{city}/gbfs.json' },
  bird: { operator: 'Bird', url: 'https://mds.bird.co/gbfs/v2/public/{city}/gbfs.json' },
});
export const CITY_SLUGS = Object.freeze({
  FR: 'paris lyon marseille bordeaux toulouse nice lille nantes strasbourg montpellier rennes grenoble saint-etienne toulon reims le-havre angers dijon nancy metz tours clermont-ferrand',
  BE: 'brussels bruxelles antwerp antwerpen ghent gent liege charleroi leuven bruges brugge namur mechelen ostend oostende hasselt kortrijk',
  NL: 'amsterdam rotterdam the-hague den-haag utrecht eindhoven groningen tilburg almere breda nijmegen enschede haarlem arnhem zwolle leiden delft',
  IT: 'rome roma milan milano turin torino naples napoli florence firenze bologna venice venezia verona genoa genova bari palermo catania padua padova pisa bergamo brescia parma modena rimini pescara',
  ES: 'madrid barcelona valencia seville sevilla malaga zaragoza bilbao palma alicante murcia cordoba valladolid vigo gijon marbella tarragona',
  PT: 'lisbon lisboa porto coimbra braga faro aveiro', AT: 'vienna wien graz linz salzburg innsbruck klagenfurt villach',
  CH: 'zurich geneva geneve basel bern lausanne winterthur lucerne luzern st-gallen',
  PL: 'warsaw warszawa krakow wroclaw poznan gdansk gdynia lodz katowice lublin szczecin bydgoszcz torun rzeszow bialystok',
  CZ: 'prague praha brno ostrava plzen olomouc', SK: 'bratislava kosice', HU: 'budapest debrecen szeged',
  DK: 'copenhagen kobenhavn aarhus odense aalborg', SE: 'stockholm gothenburg goteborg malmo uppsala vasteras orebro linkoping helsingborg jonkoping norrkoping lund',
  NO: 'oslo bergen trondheim stavanger drammen kristiansand tromso', FI: 'helsinki espoo tampere turku oulu vantaa jyvaskyla lahti',
  GB: 'london manchester birmingham liverpool leeds bristol sheffield newcastle nottingham leicester oxford cambridge milton-keynes salford bournemouth southampton portsmouth brighton coventry edinburgh glasgow cardiff belfast',
  IE: 'dublin cork limerick galway', GR: 'athens thessaloniki patras heraklion', RO: 'bucharest bucuresti cluj-napoca timisoara iasi constanta brasov',
  BG: 'sofia plovdiv varna', HR: 'zagreb split rijeka osijek', SI: 'ljubljana maribor', RS: 'belgrade beograd novi-sad', LT: 'vilnius kaunas klaipeda',
  LV: 'riga', EE: 'tallinn tartu', LU: 'luxembourg', MT: 'valletta malta sliema', CY: 'nicosia limassol larnaca', TR: 'istanbul ankara izmir antalya',
  UA: 'kyiv kiev lviv odesa', IS: 'reykjavik', JP: 'tokyo osaka kyoto yokohama fukuoka',
});
/** Kandidaten-Städte eines Landes: Liste oben, dann Orte aus dem Verzeichnis (ohne Akzente, Leerzeichen → '-'), höchstens max @param {string} cc @param {string[]} locations */
export function citySlugs(cc, locations = [], max = 60) {
  const slug = (/** @type {string} */ x) => String(x || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const out = new Set(String(CITY_SLUGS[/** @type {keyof typeof CITY_SLUGS} */ (cc)] || '').split(' ').filter(Boolean));
  for (const l of locations) { const s = slug(String(l).split(/[,/(]/)[0]); if (s.length >= 3 && s.length <= 30 && !/\d/.test(s)) out.add(s); if (out.size >= max) break; }
  return [...out].slice(0, max);
}
/** ISO 3166-1 alpha-2 → alpha-3 (geoBoundaries) */
export const ISO3 = Object.freeze({
  AT: 'AUT', BE: 'BEL', BG: 'BGR', BA: 'BIH', CH: 'CHE', CY: 'CYP', CZ: 'CZE', DK: 'DNK', EE: 'EST', ES: 'ESP', FI: 'FIN', FR: 'FRA', GB: 'GBR', GR: 'GRC',
  HR: 'HRV', HU: 'HUN', IE: 'IRL', IS: 'ISL', IT: 'ITA', LI: 'LIE', LT: 'LTU', LU: 'LUX', LV: 'LVA', MT: 'MLT', NL: 'NLD', NO: 'NOR', PL: 'POL', PT: 'PRT',
  RO: 'ROU', RS: 'SRB', SE: 'SWE', SI: 'SVN', SK: 'SVK', TR: 'TUR', UA: 'UKR', JP: 'JPN',
});
const REGION_LETTERS = 'QRSTUVW';
const geomBbox = (/** @type {any} */ g) => { const a = [180, 90, -180, -90]; const walk = (/** @type {any} */ c) => { if (typeof c[0] === 'number') { if (c[0] < a[0]) a[0] = c[0]; if (c[0] > a[2]) a[2] = c[0]; if (c[1] < a[1]) a[1] = c[1]; if (c[1] > a[3]) a[3] = c[1]; } else c.forEach(walk); }; walk(g.coordinates); return a.map(v => Math.round(v * 1e5) / 1e5); };
/** Mittelpunkt [lon, lat] (lib/pulse-core.js geomCentroid liefert [lat, lon]) */
const center = (/** @type {any} */ g) => { const c = geomCentroid(g); return c ? [c[1], c[0]] : null; };
const GERMAN_STATES = new Set(LANDS);

/** Ebene aus der geoBoundaries-Liste (…/gbOpen/<ISO3>/ALL/): tiefste ADMn (n ≥ 1) mit minUnits…maxUnits Einheiten @param {any[]} list */
export function pickLevel(list, { maxUnits = LAND.maxUnits, minUnits = LAND.minUnits, cc = '' } = {}) {
  const lv = (x) => +(/^ADM(\d)$/.exec(String(x?.boundaryType || ''))?.[1] ?? -1);
  const ok = (Array.isArray(list) ? list : []).filter(x => lv(x) >= 1 && +x.admUnitCount >= minUnits && +x.admUnitCount <= maxUnits && (x.simplifiedGeometryGeoJSON || x.gjDownloadURL));
  const want = LEVEL[/** @type {keyof typeof LEVEL} */ (cc)], hit = want && ok.find(x => x.boundaryType === want); if (hit) return hit;
  return ok.sort((a, b) => lv(b) - lv(a))[0] || null;
}
/** Metadaten einer Ebene für land.json (Quelle, Lizenz, Ebene) @param {any} m */
export const levelInfo = (m) => (m ? { level: m.boundaryType || null, units: +m.admUnitCount || null, canonical: m.boundaryCanonical || null, license: m.boundaryLicense || null, licenseSource: m.licenseSource || null, source: m.boundarySource || null, year: m.boundaryYearRepresented || null, url: m.simplifiedGeometryGeoJSON || m.gjDownloadURL || null } : null);

export const normName = (/** @type {any} */ s) => String(s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9぀-ヿ一-鿿]+/g, ' ').trim();
const fnv = (/** @type {string} */ s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; };
const q = (/** @type {number} */ x) => Math.round(x * LAND.quant) / LAND.quant;
const quantGeom = (/** @type {any} */ g) => { const walk = (/** @type {any} */ c) => (typeof c[0] === 'number' ? [q(c[0]), q(c[1])] : c.map(walk)); return { type: g.type, coordinates: walk(g.coordinates) }; };
const km = (/** @type {number[]} */ a, /** @type {number[]} */ b) => { const dy = (a[1] - b[1]) * 111.2, dx = (a[0] - b[0]) * 111.2 * Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180); return Math.hypot(dx, dy); };

/**
 * Stabile Schlüssel je Gemeinde: gleicher Name im Umkreis von 3 km wie im Register → derselbe Schlüssel; sonst '9' + 7 Ziffern aus dem Namen und
 * der Lage (0,1°-Raster), bei Kollision der nächste freie. reg = { cities: { key: [name, lon, lat] } } (wird ergänzt, nie gekürzt).
 * @param {{cities?: Record<string, [string, number, number]>}} reg @param {Array<{name: string, c: number[]}>} items Mittelpunkt c = [lon, lat]
 * @returns {string[]} Schlüssel in der Reihenfolge von items
 */
export function cityKeys(reg, items) {
  const cities = (reg.cities ??= {}), byName = new Map();
  for (const [k, [n, lon, lat]] of Object.entries(cities)) { const nn = normName(n); (byName.get(nn) || byName.set(nn, []).get(nn)).push({ k, c: [lon, lat] }); }
  const used = new Set(Object.keys(cities)), out = new Array(items.length);
  // erst alle bekannten zuordnen (auch wenn neue Gemeinden dazukommen, behalten die alten ihren Schlüssel)
  const todo = [];
  items.forEach((it, i) => {
    const cand = (byName.get(normName(it.name)) || []).filter(x => !x.taken && km(x.c, it.c) <= 3).sort((a, b) => km(a.c, it.c) - km(b.c, it.c))[0];
    if (cand) { cand.taken = true; out[i] = cand.k; } else todo.push(i);
  });
  todo.sort((a, b) => normName(items[a].name).localeCompare(normName(items[b].name)) || items[a].c[0] - items[b].c[0] || items[a].c[1] - items[b].c[1]);
  for (const i of todo) {
    const it = items[i]; let n = fnv(`${normName(it.name)}|${Math.round(it.c[0] * 10)}|${Math.round(it.c[1] * 10)}`) % 1e7, k = '';
    for (let tries = 0; tries < 1e7; tries++) { k = `9${String(n).padStart(7, '0')}`; if (!used.has(k)) break; n = (n + 1) % 1e7; }
    used.add(k); cities[k] = [String(it.name), q(it.c[0]), q(it.c[1])]; out[i] = k;
  }
  return out;
}
/** Kürzel je Region (sortiert nach Name, Q A … W Z, ohne XX); reg.regions = { kürzel: name } bleibt erhalten @returns {Record<string, string>} Name → Kürzel */
export function regionCodes(reg, names) {
  const regions = (reg.regions ??= {}), byName = Object.fromEntries(Object.entries(regions).map(([k, n]) => [n, k])), used = new Set(Object.keys(regions));
  const pool = [...REGION_LETTERS].flatMap(a => [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(b => a + b)).filter(c => !GERMAN_STATES.has(c) && c !== 'XX' && c !== LAND.noRegion);
  for (const n of [...new Set(names)].filter(Boolean).sort((a, b) => a.localeCompare(b))) { if (byName[n]) continue; const c = pool.find(x => !used.has(x)); if (!c) break; used.add(c); regions[c] = n; byName[n] = c; }
  return byName;
}

/**
 * geoBoundaries-Gemeinden (+ optional Regionen) → FeatureCollection im Format der deutschen Grenzen
 * (properties { ags, name, kind, state, pop }, bbox). Zerfallene Gemeinden (gleicher Schlüssel) werden zu MultiPolygon.
 * @param {any} fc Gemeinden (shapeName, shapeType) @param {any} adm1 Regionen (shapeName, null = ohne) @param {any} reg Register (cities, regions)
 */
export function boundariesFrom(fc, adm1, reg, { attribution = '', license = null, source = null, kind = null, cc = '', containers = /** @type {any} */ (null) } = {}) {
  /** @type {any[]} */ let merged = [];
  const feats = (fc?.features || []).filter((/** @type {any} */ f) => f?.geometry && /Polygon$/.test(f.geometry.type));
  const regs = (adm1?.features || []).filter((/** @type {any} */ f) => f?.geometry && /Polygon$/.test(f.geometry.type)).map((/** @type {any} */ f) => ({ type: 'Feature', properties: { ags: cleanName(f.properties?.shapeName) }, bbox: geomBbox(f.geometry), geometry: f.geometry }));
  const ix = regs.length ? buildMunicipalityIndex({ features: regs }) : null;
  /** Flächen zu einer Gemeinde zusammenlegen (erste behält ihren Platz) @param {any[]} list @param {string} name */
  const fuse = (list, name) => { const polys = list.flatMap((/** @type {any} */ f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates)); feats.splice(feats.indexOf(list[0]), 1, { ...list[0], properties: { ...list[0].properties, shapeName: name }, geometry: { type: 'MultiPolygon', coordinates: polys } }); for (const f of list.slice(1)) feats.splice(feats.indexOf(f), 1); };
  // Großstädte aus mehreren Gemeinden (MERGE): Name in der Liste bzw. nach Muster, Mittelpunkt im Rahmen, in der Region oder in der Fläche (Ebene ADM2, NUTS 3)
  /** Flächen für container/nuts einer Regel als Index (einmal je Regel) @param {any} r */
  const holder = (r) => { const src = r.container ? containers?.[r.container.level] : r.nuts ? containers?.NUTS3 : null, re = r.container?.re || r.nuts; if (!src) return null;
    const fs = (src.features || []).filter((/** @type {any} */ f) => f?.geometry && re.test(cleanName(f.properties?.shapeName ?? f.properties?.NUTS_NAME ?? f.properties?.NAME_LATN ?? '')) && (!r.nuts || !cc || (f.properties?.CNTR_CODE || cc) === cc));
    return fs.length ? buildMunicipalityIndex({ features: fs.map((/** @type {any} */ f) => ({ type: 'Feature', properties: { ags: 'x' }, bbox: geomBbox(f.geometry), geometry: f.geometry })) }) : null; };
  merged = [];
  for (const r of /** @type {any[]} */ (MERGE[/** @type {keyof typeof MERGE} */ (cc)]?.rules || [])) {
    const hx = r.container || r.nuts ? holder(r) : null; if ((r.container || r.nuts) && !hx) { merged.push({ name: r.name, parts: 0, why: 'Fläche fehlt' }); continue; }
    const want = r.members ? new Set(r.members.map((/** @type {string} */ m) => normName(m))) : null;
    const hit = feats.filter((/** @type {any} */ f) => {
      const c = center(f.geometry); if (!c) return false;
      const nn = normName(cleanName(f.properties?.shapeName));
      if (want && !want.has(nn)) return false;
      if (r.re && !r.re.test(nn)) return false;
      if (hx && !assignMunicipality(hx, c[1], c[0])) return false;
      if (r.bbox && !(c[0] >= r.bbox[0] && c[0] <= r.bbox[2] && c[1] >= r.bbox[1] && c[1] <= r.bbox[3])) return false;
      if (r.region) { const p = ix ? assignMunicipality(ix, c[1], c[0]) : null; if (!p || !r.region.test(String(p.ags))) return false; }
      return true;
    });
    if (hit.length >= 2) fuse(hit, r.name);
    merged.push({ name: r.name, parts: hit.length });
  }
  // Arrondissements einer Stadt (Paris, Lyon, Marseille) zu einer Gemeinde zusammenlegen: gleicher bereinigter Name, Muster „… 12e Arrondissement“
  const arr = new Map();
  for (const f of feats) { const raw = String(f.properties?.shapeName ?? ''); if (!/\s\d+(?:er|e|ème)?\s+Arrondissement$/i.test(raw)) continue; const n = cleanName(raw); (arr.get(n) || arr.set(n, []).get(n)).push(f); }
  for (const [n, list] of arr) if (list.length >= 2) fuse(list, n);
  const items = feats.map((/** @type {any} */ f) => ({ name: cleanName(f.properties?.shapeName) || '?', c: center(f.geometry) || [0, 0] }));
  const keys = cityKeys(reg, items);
  const code = regionCodes(reg, regs.map(r => r.properties.ags));
  const regionOf = (/** @type {number[]} */ c) => { if (!ix) return LAND.noRegion; const p = assignMunicipality(ix, c[1], c[0]); if (p) return code[p.ags] || LAND.noRegion; let best = null, d = Infinity; for (const r of regs) { const cc = center(r.geometry); const x = cc ? km(cc, c) : Infinity; if (x < d) { d = x; best = r; } } return best && d < 60 ? code[best.properties.ags] || LAND.noRegion : LAND.noRegion; };
  const byKey = new Map();
  feats.forEach((/** @type {any} */ f, i) => {
    const k = keys[i], g = quantGeom(f.geometry), prev = byKey.get(k);
    if (!prev) { byKey.set(k, { type: 'Feature', properties: { ags: k, name: items[i].name, kind: kind || f.properties?.shapeType || null, state: regionOf(items[i].c), pop: null }, bbox: geomBbox(g), geometry: g }); return; }
    const polys = (/** @type {any} */ x) => (x.type === 'Polygon' ? [x.coordinates] : x.coordinates);
    prev.geometry = { type: 'MultiPolygon', coordinates: [...polys(prev.geometry), ...polys(g)] }; prev.bbox = geomBbox(prev.geometry);
  });
  return { type: 'FeatureCollection', source, license, attribution, generatedAt: new Date().toISOString(), features: [...byKey.values()], merged };
}
/** Gemeinde an einem Punkt (Tests, Prüfung) */
export const inside = (/** @type {any} */ fc, /** @type {number} */ lat, /** @type {number} */ lon) => assignMunicipality(buildMunicipalityIndex(fc), lat, lon);

/**
 * Feiertage eines Landes als calendar.json (Format lib/pulse-econ.js): dieselben landesweiten Tage unter allen 16 Bundesland-Kürzeln, damit
 * dayType(day, null, calendar) – Gemeinden eines Länder-Datenstands haben kein Bundesland – sie als landesweite Feiertage erkennt. Ferien fehlen.
 * @param {string[]} days @param {{from: string, to: string, at?: number, source?: string, school?: string[]}} o (school: Schulferientage, 29.11.2026)
 */
export function calendarDoc(days, { from, to, at = Date.now(), source = '', school = [] }) {
  const h = Object.fromEntries([...new Set(days)].filter(d => d >= from && d <= to).sort().map(d => [d, 'H']));
  for (const d of school) if (d >= from && d <= to && !h[d]) h[d] = 'F'; // Schulferien (F), Feiertag geht vor
  return { version: 1, generatedAt: new Date(at).toISOString(), source, from, to, national: true, states: Object.fromEntries(LANDS.map(l => [l, { ...h }])) };
}

/** Anteil der Fahrzeuge und Stationen ohne Gemeinde im vorigen Lauf (latest.json sources[].counts) */
export function unassignedShare(latest) {
  let a = 0, u = 0;
  for (const s of latest?.sources || []) { const c = s?.counts || {}; a += +c.assigned || 0; u += (+c.unassigned || 0) + (+c.outside || 0); }
  return a + u ? u / (a + u) : 0;
}
/** Namen aus einem Verzeichnis, die älter als keepDays (Ortstag today) sind: Tagesdateien und -ordner 'YYYY-MM-DD…' */
export function staleDayNames(names, today, keepDays = LAND.keepDays) {
  const cut = new Date(Date.parse(`${today}T12:00:00Z`) - keepDays * 86400e3).toISOString().slice(0, 10);
  return names.filter(n => /^\d{4}-\d{2}-\d{2}/.test(n) && n.slice(0, 10) < cut);
}
