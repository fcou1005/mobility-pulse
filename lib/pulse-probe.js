// @ts-check
// Neue Betreiber-Feeds deutscher Städte selbst finden (01.01.2027): Dott, Lime und Bird stellen je Stadt eine Adresse bereit, die in keinem
// Verzeichnis stehen muss. scripts/build-catalog.mjs prüft je Lauf eine kleine Portion (Gemeinden ab minPop Einwohnern, größte zuerst); der Zeiger
// und die Treffer stehen im Katalog (sources.json probe). Gemeinden, in denen der Anbieter schon Fahrzeuge hat, werden nicht geprüft.

export const PROBE = Object.freeze({ minPop: 20000, perRun: 15, minHave: 10 });

/** Schreibweisen der Stadt in Feed-Adressen: ohne Zusätze, Umlaut als Grundbuchstabe und als „ue“ @param {string} name */
export function probeSlugs(name) {
  const base = String(name || '').split(/[,(/]/)[0].replace(/\s+(am|an der|im|in der|vor der|ob der|bei)\s+.*$/i, '').trim().toLowerCase();
  const slug = (/** @type {string} */ x) => x.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const ue = base.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue');
  return [...new Set([slug(base), slug(ue)])].filter((s) => s.length >= 3);
}

/**
 * Alle Kandidaten in fester Reihenfolge. features: Gemeindegrenzen (properties ags, name, pop); direct: lib/pulse-land.js DIRECT.
 * @param {any[]} features @param {Record<string, { operator: string, url: string }>} direct
 */
export function probeList(features, direct) {
  const munis = (features || []).map((f) => f.properties).filter((p) => (p?.pop || 0) >= PROBE.minPop).sort((a, b) => b.pop - a.pop || String(a.ags).localeCompare(String(b.ags)));
  const seen = new Set(), out = [];
  for (const m of munis) for (const c of probeSlugs(m.name)) for (const [k, d] of Object.entries(direct)) {
    const url = d.url.replace('{city}', c); if (seen.has(url)) continue; seen.add(url);
    out.push({ k, c, url, ags: String(m.ags), op: d.operator, status: '' });
  }
  return out;
}

/**
 * Nächste Portion ab dem Zeiger (höchstens einmal rundherum): frühere Treffer werden nachgeprüft, Bekanntes und Abgedecktes übersprungen.
 * @param {ReturnType<typeof probeList>} list
 * @param {{ cursor?: number, n?: number, hits?: any[], covered: (op: string, ags: string) => boolean, known: (url: string) => boolean }} o
 */
export function nextProbes(list, { cursor = 0, n = PROBE.perRun, hits = [], covered, known }) {
  const hit = new Set(hits.map((h) => h.url)), todo = [];
  let i = list.length ? cursor % list.length : 0;
  for (let seen = 0; seen < list.length && todo.length < n; seen++) {
    const x = list[i]; i = (i + 1) % list.length;
    if (hit.has(x.url) || (!known(x.url) && !covered(x.op, x.ags))) todo.push(x);
  }
  return { todo, cursor: i };
}

/** „gibt es nicht“ (404/410) gegen jede andere Störung @param {any} e */
export const statusOf = (e) => (/HTTP (404|410)/.test(String(e?.message || e)) ? 'gone' : 'error');

/**
 * Eine Kandidaten-Adresse prüfen: gbfs.json mit Fahrzeugen oder Stationen → 'ok'. Ein Feed mit leeren Listen zählt nicht (Bird führt solche Städte).
 * @param {string} url @param {(url: string) => Promise<string>} fetchText
 */
export async function probeOne(url, fetchText) {
  try {
    const d = JSON.parse(await fetchText(url))?.data;
    const feeds = Array.isArray(d?.feeds) ? d.feeds : Object.values(d || {}).find((/** @type {any} */ v) => Array.isArray(v?.feeds))?.['feeds'];
    for (const name of ['free_bike_status', 'vehicle_status', 'station_information']) {
      const f = (feeds || []).find((/** @type {any} */ x) => x.name === name); if (!f?.url) continue;
      const x = JSON.parse(await fetchText(f.url))?.data;
      if ((x?.bikes || x?.vehicles || x?.stations || []).length) return 'ok';
    }
    return 'error';
  } catch (e) { return statusOf(e); }
}

/** Treffer fortschreiben: neue dazu, verschwundene (404/410) raus, bei anderen Störungen bleibt alles @param {any[]} prev @param {any[]} tried */
export function mergeHits(prev, tried) {
  const out = new Map((prev || []).map((h) => [h.url, h]));
  for (const x of tried) {
    if (x.status === 'ok') out.set(x.url, out.get(x.url) || { k: x.k, c: x.c, url: x.url });
    else if (x.status === 'gone') out.delete(x.url);
  }
  return [...out.values()];
}
