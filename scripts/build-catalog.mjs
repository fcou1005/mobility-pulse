#!/usr/bin/env node
// Baut data/sources.json aus den öffentlichen Verzeichnissen.
// CATALOG_COUNTRY=<CC> (scripts/land.mjs, Länder-Datenstände): nur MobilityData und CityBikes für dieses Land, ohne die deutschen Landesportale,
// Direktfeed-Kandidaten und Zugänge mit Secrets; Sammelfeeds (z. B. sharedmobility.ch) mit niedrigem Vorrang, die Dublettenprüfung zählt sie nicht doppelt.
// Läuft in GitHub Actions (voller Netzzugang); lokal fällt es auf data/cache/* zurück.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fetchLimited } from '../lib/pulse-core.js';
import { SCHEMA } from '../lib/pulse-schema.js';
import { AGGREGATORS, operatorName } from '../lib/pulse-welt.js';
import { DIRECT, citySlugs } from '../lib/pulse-land.js';
import * as PR from '../lib/pulse-probe.js';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const CACHE = process.env.CATALOG_CACHE || path.join(ROOT, 'data', 'cache');
const OUT = process.env.CATALOG_OUT || path.join(ROOT, 'data', 'sources.json'); // CATALOG_OUT/CATALOG_CACHE nur für Prüfläufe
const COUNTRY = String(process.env.CATALOG_COUNTRY || 'DE').toUpperCase(), DE = COUNTRY === 'DE';
const manual = JSON.parse(await readFile(path.join(ROOT, 'data', 'sources-manual.json'), 'utf8'));

const log = (...a) => console.error('[catalog]', ...a);
// Audit OPS-02: fällt ein Verzeichnis aus (Fehler oder 0 Einträge), bleiben seine Quellen aus dem vorigen Katalog stehen, statt zu verschwinden
// (8.11.2026: MOBIDROM NRW weg → 132 Quellen, −36.000 Fahrzeuge für 80 Min.). Vorlauf: CATALOG_PREV, sonst out/sources.json (Datenstand
// des letzten Laufs, im Workflow vor diesem Schritt geholt), sonst die bisherige Ausgabedatei.
const PREV_FILE = [process.env.CATALOG_PREV, DE ? path.join(ROOT, 'out', 'sources.json') : null, OUT].find(f => f && existsSync(f));
let prevCatalog = null; try { prevCatalog = PREV_FILE ? JSON.parse(await readFile(PREV_FILE, 'utf8')) : null; } catch { prevCatalog = null; }
const dirCount = {}; // Einträge je Verzeichnis in diesem Lauf

// Timeout gilt bis zum Ende des Lesens, Antwort höchstens MAX_BYTES (Standard 50 MB)
const MAX_BYTES = +process.env.MAX_BYTES || 50e6;
async function fetchText(url, cacheName, { timeout = +process.env.FETCH_TIMEOUT || 25000 } = {}) {
  const cacheFile = path.join(CACHE, cacheName);
  try {
    const txt = await fetchLimited(url, { timeout, max: MAX_BYTES, headers: { 'user-agent': 'mobility-pulse/1.0 (+github.com/fcou1005/mobility-pulse)' } });
    await mkdir(CACHE, { recursive: true });
    await writeFile(cacheFile, txt);
    return { text: txt, fromCache: false };
  } catch (e) {
    if (existsSync(cacheFile)) {
      log(`${url}: ${e.message} → Cache ${cacheName}`);
      return { text: await readFile(cacheFile, 'utf8'), fromCache: true };
    }
    throw e;
  }
}

function parseCsv(text) {
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  return body.filter(r => r.length === head.length).map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

const excludeRe = manual.exclude_patterns.map(p => new RegExp(p, 'i'));
// Ausschlüsse gelten nur für den deutschen Katalog (ausländische Systeme in den Landesportalen); ein Länder-Katalog nimmt sie gerade auf
const isExcluded = (s) => {
  if (!DE) return false;
  const parts = [s.id, s.name, (s.url || '').replace(/^https?:\/\//, '')].map(x => String(x || '').toLowerCase());
  return excludeRe.some(re => parts.some(p => re.test(p)));
};

function operatorFor(name, id) {
  const hay = `${name} ${id}`.toLowerCase();
  // längste Alias-Treffer zuerst
  const keys = Object.keys(manual.operator_aliases).sort((a, b) => b.length - a.length);
  for (const k of keys) if (hay.includes(k)) return manual.operator_aliases[k];
  const n = name.replace(/^Gebündelte Daten\s+/i, '').replace(/\s+NRW$/i, '');
  return n.split(/[\s·,-]/)[0] || id;
}

// Anbieter außerhalb Deutschlands: bekannte Marken (lib/pulse-welt.js), dann die deutschen Aliase, sonst der Systemname ohne die Stadt
// („Ryde Oslo“ → Ryde), damit ein Anbieter mit vielen Städten eine Zeile bleibt
function countryOperator(s) {
  const known = operatorName(s.name, ''); if (known !== (s.name || '').trim()) return known;
  const hay = `${s.name} ${s.id}`.toLowerCase(), alias = Object.keys(manual.operator_aliases).sort((a, b) => b.length - a.length).find(k => hay.includes(k));
  if (alias) return manual.operator_aliases[alias];
  const loc = String(s.location || '').trim(), rest = loc ? String(s.name).replace(new RegExp(`\\s*[-–,]?\\s*${loc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'i'), ' ').trim() : '';
  return rest.length >= 3 && rest !== s.name ? rest : String(s.name || s.id).trim();
}
// Marke je System (Vorrang vor Namensregeln): DB Connect betreibt RegioRad Stuttgart, StadtRAD, Call a Bike
const bySystem = Object.fromEntries(Object.entries(manual.operator_by_system || {}).filter(([k]) => !k.startsWith('_')));
const sources = new Map(); // key: System-ID (Verzeichnisse teilen sich IDs) oder URL
const normUrl = (u) => (u || '').replace(/\/$/, '').replace(/\/gbfs\.json$/, '/gbfs');
const add = (s) => {
  s.priority ??= 2;
  for (const d of s.directories || []) dirCount[d] = (dirCount[d] || 0) + 1;
  if (bySystem[s.id]) s.operator = bySystem[s.id];
  const byId = sources.get(s.id);
  const byUrl = [...sources.values()].find(x => normUrl(x.url) === normUrl(s.url));
  const prev = byId || byUrl;
  if (prev) {
    prev.directories = [...new Set([...prev.directories, ...s.directories])];
    if (!prev.license && s.license) prev.license = s.license;
    if (s.priority < prev.priority) { // Landesfeed bevorzugt: dessen URL wird Hauptadresse
      prev.altUrls = [...new Set([...(prev.altUrls || []), prev.url])];
      prev.url = s.url; prev.priority = s.priority; prev.versions = s.versions;
    } else if (normUrl(s.url) !== normUrl(prev.url)) {
      prev.altUrls = [...new Set([...(prev.altUrls || []), s.url])];
    }
    if (!byId) sources.set(s.id, prev);
    return;
  }
  sources.set(s.id, s);
};

// 1) MobilityData systems.csv — alle Systeme des Landes (Standard DE)
{
  let text = '', fromCache = false;
  // CATALOG_SYSTEMS_CSV: schon geholte Datei (Länder-Läufe nutzen die Datei des deutschen Katalogschritts, data/cache/systems.csv)
  const local = process.env.CATALOG_SYSTEMS_CSV;
  if (local && existsSync(local)) { text = await readFile(local, 'utf8'); fromCache = true; }
  else try { ({ text, fromCache } = await fetchText('https://raw.githubusercontent.com/MobilityData/gbfs/master/systems.csv', 'systems.csv')); } catch (e) { log('MobilityData nicht erreichbar:', e.message); }
  const rows = parseCsv(text).filter(r => r['Country Code'] === COUNTRY);
  log(`MobilityData: ${rows.length} ${COUNTRY}-Systeme${fromCache ? ' (Cache)' : ''}`);
  for (const r of rows) {
    const s = {
      id: r['System ID'], name: r['Name'], location: r['Location'], api: 'gbfs',
      url: r['Auto-Discovery URL'], versions: (r['Supported Versions'] || '').split(';').map(v => v.trim()).filter(Boolean),
      auth: r['Authentication Type'] ? { type: r['Authentication Type'], param: r['Authentication Parameter Name'] || null, info: r['Authentication Info URL'] || null } : null,
      directories: ['mobilitydata'], homepage: r['URL'] || null,
    };
    s.operator = DE ? operatorFor(s.name, s.id) : countryOperator(s);
    if (isExcluded(s)) continue;
    if (!DE && AGGREGATORS.includes(s.id)) { s.priority = 3; s.aggregator = true; }
    if (s.auth && s.auth.type) {
      // Zugang über einen bekannten Anbieter (auth_sources, gleicher Host, z. B. DB API für StadtRAD Hamburg/Lüneburg): freigeschaltet, sobald die Secrets gesetzt sind
      const host = (() => { try { return new URL(s.url).host; } catch { return null; } })();
      const prov = Object.entries(manual.auth_sources || {}).find(([k, c]) => !k.startsWith('_') && c.host === host);
      if (prov) { s.auth = { type: 'header', provider: prov[0] }; if (!prov[1].env.every(e => process.env[e])) s.disabled = `Zugangsdaten fehlen (${prov[1].env.join(', ')} als Repository-Secret setzen)`; }
      else s.disabled = `Zugangsdaten erforderlich (${s.auth.type})`;
    }
    add(s);
  }
}

// 2) MobiData BW — Landesindex
if (DE) {
  let systems = [];
  try {
    const { text, fromCache } = await fetchText('https://api.mobidata-bw.de/sharing/gbfs', 'mobidata-bw-index.json');
    systems = JSON.parse(text).systems || [];
    log(`MobiData BW: ${systems.length} Systeme${fromCache ? ' (Cache)' : ''}`);
  } catch (e) { log('MobiData BW Index nicht erreichbar:', e.message); }
  for (const sys of systems) {
    const id = sys.id;
    const s = { id, name: id.replace(/[_-]+/g, ' '), api: 'gbfs', url: sys.url || `https://api.mobidata-bw.de/sharing/gbfs/v2/${id}/gbfs`, versions: ['2.3'], auth: null, directories: ['mobidata_bw'], priority: 1 };
    s.operator = operatorFor(s.name, s.id);
    if (isExcluded(s)) continue;
    add(s);
  }
}

// 3) MOBIDROM NRW — CKAN, konflationierte GBFS-Feeds (OAuth-Dienstzugang laut Datensatzbeschreibung)
if (DE) {
  try {
    const url = 'https://www.mobilitaetsdaten.nrw/api/ckan/api/3/action/package_search?q=systemadapter-gbfs-provider&rows=300';
    const { text, fromCache } = await fetchText(url, 'mobidrom-ckan.json');
    const res = JSON.parse(text).result;
    log(`MOBIDROM NRW: ${res.count} Datensätze${fromCache ? ' (Cache)' : ''}`);
    let tokenUrl = null, clientId = null;
    for (const ds of res.results) {
      const tags = (ds.tags || []).map(t => t.name); // Carsharing-Datensätze seit 08.11.2026 dabei (Fahrzeugart car)
      const notes = ds.notes || '';
      tokenUrl ??= (notes.match(/https:\/\/www\.mobilitaetsdaten\.nrw\/keycloak\/realms\/[^\s`'")]+token/) || [])[0];
      clientId ??= (notes.match(/Client ID:\*\*\s*`?([\w-]+)/i) || [])[1];
      const resources = (ds.resources || []).filter(r => /systemadapter-gbfs-provider/.test(r.url || ''));
      const v2 = resources.find(r => /\/v2\.\d\//.test(r.url));
      const v3 = resources.find(r => /\/v3\.\d\//.test(r.url));
      const pick = v2 || v3;
      if (!pick) continue;
      const license = (resources.map(r => r.license_id).find(Boolean)) || ds.license_id || null;
      const s = {
        id: `mobidrom_${ds.name}`, name: ds.title || ds.name, api: 'gbfs', url: pick.url, versions: [v2 ? '2.3' : '3.0'],
        urlV3: v3?.url || null, auth: { type: 'oauth_client_credentials', tokenUrl: null, clientId: null, secret: 'ckan-notes', datasetUrl: `https://www.mobilitaetsdaten.nrw/api/ckan/dataset/${ds.name}` },
        directories: ['mobidrom_nrw'], license, tags, notesDataset: ds.name,
      };
      s.operator = operatorFor(s.name, s.id);
      if (isExcluded(s)) continue;
      add(s);
    }
    for (const s of sources.values()) if (s.auth?.type === 'oauth_client_credentials') { s.auth.tokenUrl = tokenUrl; s.auth.clientId = clientId; }
  } catch (e) { log('MOBIDROM nicht erreichbar:', e.message); }
}

// 4) CityBikes — Netze des Landes als Ergänzung (eigenes API-Format, geprüfte Zeitstempel)
{
  try {
    const { text, fromCache } = await fetchText('https://api.citybik.es/v2/networks', 'citybikes-networks.json');
    const nets = (JSON.parse(text).networks || []).filter(n => n.location?.country === COUNTRY);
    log(`CityBikes: ${nets.length} ${COUNTRY}-Netze${fromCache ? ' (Cache)' : ''}`);
    for (const n of nets) {
      const s = {
        id: `citybikes_${n.id}`, name: n.name, location: n.location?.city || null, api: 'citybikes',
        url: `https://api.citybik.es/v2/networks/${n.id}`, gbfsHref: n.gbfs_href || null, company: n.company || [],
        directories: ['citybikes'], priority: 3, lat: n.location?.latitude, lon: n.location?.longitude,
      };
      const withCo = `${n.name} ${(n.company || []).join(' ')}`.trim(), knownCo = operatorName(withCo, '');
      s.operator = DE ? operatorFor(withCo, n.id) : knownCo !== withCo ? knownCo : countryOperator({ ...s, name: n.name });
      if (isExcluded(s)) continue;
      // Länder: CityBikes-Netze, die ein GBFS-System des Katalogs noch einmal zeigen (gleicher gbfs_href, oder Anbieter mit landesweitem System –
      // Japan: HELLO CYCLING und docomo je Präfektur bei CityBikes, landesweit im Verzeichnis), zählen sonst doppelt (29.11.2026: Japan 124.591 statt ≈ 74.000)
      if (!DE) {
        const others = [...sources.values()].filter(x => x.api !== 'citybikes');
        if (s.gbfsHref && others.some(x => normUrl(x.url) === normUrl(s.gbfsHref))) continue;
        const national = new Set(others.filter(x => /^(japan|switzerland|schweiz|suisse|norway|sweden|denmark|finland|netherlands|belgium|france|spain|italy|austria|poland|portugal)$/i.test(String(x.location).trim())).map(x => x.operator));
        if (national.has(s.operator)) continue;
      }
      add(s);
    }
  } catch (e) { log('CityBikes nicht erreichbar:', e.message); }
}

// 4b) Länder: Betreiber-Direktfeeds (Dott, Lime, Bird) je Stadt probieren – höchstens einmal je Woche (Ergebnis im Zwischenspeicher), nur Adressen
// mit gültigem gbfs.json kommen in den Katalog (lib/pulse-land.js DIRECT, CITY_SLUGS); CATALOG_PROBE=0 schaltet ab
if (!DE && process.env.CATALOG_PROBE !== '0') {
  const pf = path.join(CACHE, 'direkt-probe.json'); let probe = null; try { probe = JSON.parse(await readFile(pf, 'utf8')); } catch { probe = null; }
  const slugs = citySlugs(COUNTRY, [...new Set([...sources.values()].map(s => s.location).filter(Boolean))]), key = slugs.join(',');
  let hits = probe?.at && Date.now() - probe.at < 7 * 86400e3 && probe.slugs === key && Array.isArray(probe.hits) ? probe.hits : null;
  if (!hits) {
    const known = (url) => [...sources.values()].some(s => normUrl(s.url) === normUrl(url) || (s.altUrls || []).some(u => normUrl(u) === normUrl(url)));
    const todo = Object.entries(DIRECT).flatMap(([k, d]) => slugs.map(c => ({ k, c, url: d.url.replace('{city}', c) }))).filter(x => !known(x.url));
    hits = []; let i = 0;
    await Promise.all(Array.from({ length: 12 }, async () => {
      for (let x = todo[i++]; x; x = todo[i++]) {
        try {
          const d = JSON.parse(await fetchLimited(x.url, { timeout: 6000, max: 300e3, headers: { 'user-agent': 'mobility-pulse/1.0 (+github.com/fcou1005/mobility-pulse)' } }))?.data;
          const feeds = Array.isArray(d?.feeds) ? d.feeds : Object.values(d || {}).find(v => Array.isArray(v?.feeds))?.feeds;
          if (feeds?.length) hits.push({ k: x.k, c: x.c, url: x.url });
        } catch { /* kein Feed in dieser Stadt */ }
      }
    }));
    await mkdir(CACHE, { recursive: true }); await writeFile(pf, JSON.stringify({ at: Date.now(), slugs: key, tried: todo.length, hits }));
    log(`Direktfeeds ${COUNTRY}: ${hits.length} von ${todo.length} Kandidaten mit gbfs.json`);
  }
  for (const h of hits) if (DIRECT[h.k]) add({ id: `${h.k}-${COUNTRY.toLowerCase()}-${h.c}`, name: `${DIRECT[h.k].operator} ${h.c}`, operator: DIRECT[h.k].operator, location: h.c, api: 'gbfs', url: h.url, versions: ['2.3'], auth: null, directories: [`${h.k}_direct`] });
}

// 5) Betreiber-Direktfeeds nach Stadt (Dott, Lime, Zeus, Bird) — Kandidaten, der Sammler bestätigt sie
for (const [key, cfg] of Object.entries(DE ? manual.direct_candidates || {} : {})) {
  if (key.startsWith('_')) continue;
  for (const city of cfg.cities) {
    const url = cfg.url.replace('{city}', city);
    if ([...sources.values()].some(s => normUrl(s.url) === normUrl(url) || (s.altUrls || []).some(u => normUrl(u) === normUrl(url)))) continue;
    add({ id: `${key}-${city}`, name: `${cfg.operator} ${city}`, operator: cfg.operator, api: 'gbfs', url, versions: ['2.3'], auth: null, directories: [`${key}_direct`], candidate: true });
  }
}

// 5b) Deutschland: Direktfeeds neuer Städte selbst suchen (1.01.2027, lib/pulse-probe.js) – je Lauf eine kleine Portion, Zeiger und Treffer stehen im
// Katalog; braucht die Gemeindegrenzen (BOUNDARIES, sonst cache/boundaries.json); CATALOG_PROBE=0 schaltet ab
let probeState = prevCatalog?.probe || null;
const BOUND = process.env.BOUNDARIES || path.join(ROOT, 'cache', 'boundaries.json');
if (DE && process.env.CATALOG_PROBE !== '0' && existsSync(BOUND)) {
  try {
    const features = JSON.parse(await readFile(BOUND, 'utf8')).features;
    // schon abgedeckt: laut letztem Datenstand hat der Anbieter dort Fahrzeuge
    let have = {}; try { have = JSON.parse(await readFile(path.join(ROOT, 'out', 'latest.json'), 'utf8')).municipalities || {}; } catch { have = {}; }
    const known = new Set([...sources.values()].flatMap((x) => [x.url, ...(x.altUrls || [])]).map(normUrl));
    const { todo, cursor } = PR.nextProbes(PR.probeList(features, DIRECT), {
      cursor: probeState?.cursor || 0, hits: probeState?.hits || [],
      covered: (op, ags) => (have[ags]?.operators?.[op]?.total || 0) >= PR.PROBE.minHave, known: (url) => known.has(normUrl(url)),
    });
    let i = 0;
    await Promise.all(Array.from({ length: 8 }, async () => {
      for (let x = todo[i++]; x; x = todo[i++]) x.status = await PR.probeOne(x.url, (u) => fetchLimited(u, { timeout: 6000, max: 5e6, headers: { 'user-agent': 'mobility-pulse/1.0 (+github.com/fcou1005/mobility-pulse)' } }));
    }));
    const hits = PR.mergeHits(probeState?.hits || [], todo);
    const fresh = hits.filter((h) => !(probeState?.hits || []).some((p) => p.url === h.url));
    probeState = { cursor, hits };
    log(`Direktfeed-Suche: ${todo.length} geprüft, ${hits.length} Treffer${fresh.length ? ` (neu: ${fresh.map((h) => `${h.k} ${h.c}`).join(', ')})` : ''}`);
  } catch (e) { log(`Direktfeed-Suche: ${e.message}`); }
}
for (const h of DE ? probeState?.hits || [] : []) {
  if (!DIRECT[h.k] || [...sources.values()].some((x) => normUrl(x.url) === normUrl(h.url) || (x.altUrls || []).some((u) => normUrl(u) === normUrl(h.url)))) continue;
  add({ id: `${h.k}-probe-${h.c}`, name: `${DIRECT[h.k].operator} ${h.c}`, operator: DIRECT[h.k].operator, api: 'gbfs', url: h.url, versions: ['2.3'], auth: null, directories: [`${h.k}_direct`] });
}

// 6) Quellen mit persönlichem Zugang (nur wenn Secrets gesetzt)
for (const [key, cfg] of Object.entries(DE ? manual.auth_sources || {} : {})) {
  if (key.startsWith('_')) continue;
  const ok = cfg.env.every(e => process.env[e]);
  for (const sys of cfg.systems) {
    add({ ...sys, api: 'gbfs', versions: ['2.3'], directories: [`${key}_api`], auth: { type: 'header', provider: key }, disabled: ok ? undefined : `Zugangsdaten fehlen (${cfg.env.join(', ')} als Repository-Secret setzen)` });
  }
}

// Rückfall je Verzeichnis (OPS-02): ausgefallenes Verzeichnis → Einträge aus dem Vorlauf übernehmen und vermerken
const catalogFallback = [];
for (const dir of DE ? ['mobilitydata', 'mobidata_bw', 'mobidrom_nrw', 'citybikes'] : ['mobilitydata', 'citybikes']) {
  if (dirCount[dir] > 0 || !prevCatalog?.sources) continue;
  const old = prevCatalog.sources.filter(x => (x.directories || []).includes(dir));
  if (!old.length) continue;
  for (const x of old) add({ ...x, directories: [...x.directories] });
  const since = prevCatalog.catalogFallback?.find(f => f.dir === dir)?.since || prevCatalog.generatedAt || null;
  catalogFallback.push({ dir, n: old.length, since });
  log(`${dir}: nicht erreichbar oder leer – ${old.length} Quellen aus dem Vorlauf (${since || 'ohne Datum'}) übernommen`);
}
const list = [...new Set(sources.values())].sort((a, b) => a.operator.localeCompare(b.operator) || a.id.localeCompare(b.id));
const out = {
  schemaVersion: SCHEMA.sources, // S3.7 (schemas/sources.schema.json)
  generatedAt: new Date().toISOString(),
  count: list.length,
  ...(catalogFallback.length ? { catalogFallback } : {}),
  ...(DE && probeState ? { probe: probeState } : {}),
  directories: { mobilitydata: 'https://github.com/MobilityData/gbfs/blob/master/systems.csv', mobidata_bw: 'https://api.mobidata-bw.de/sharing/gbfs', mobidrom_nrw: 'https://www.mobilitaetsdaten.nrw/api/ckan/organization/angemeldet', citybikes: 'https://api.citybik.es/v2/networks', dott_direct: 'https://gbfs.api.ridedott.com/public/v2/', lime_direct: 'https://data.lime.bike/api/partners/v2/gbfs/', zeus_direct: 'https://zeus.city/api/v1/mds/gbfs/', bird_direct: 'https://mds.bird.co/gbfs/v2/public/', db_api: 'https://developers.deutschebahn.com/db-api-marketplace/apis/product/shared-mobility-gbfs' },
  auth_sources: Object.fromEntries(Object.entries(manual.auth_sources || {}).filter(([k]) => !k.startsWith('_')).map(([k, v]) => [k, { host: v.host, headers: v.headers, env: v.env }])),
  parking_reference: manual.parking_reference,
  known_gaps: manual.known_gaps,
  mobidata_wfs: manual.mobidata_wfs,
  sources: list,
};
await writeFile(OUT, JSON.stringify(out, null, 1));
log(`→ ${OUT}: ${list.length} Quellen (${[...new Set(list.map(s => s.operator))].length} Anbieter)`);
