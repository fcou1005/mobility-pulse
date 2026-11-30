// Sammler, Phase „baustellen“ (S3.9: aus scripts/collect.mjs geschnitten; Ablauf und Zeitmessung in scripts/collect.mjs).
// ctx trägt, was Phasen voneinander brauchen; let-Werte stehen nur in ctx, Konstanten und Funktionen werden hier ausgepackt.
import * as C from '../../lib/pulse-core.js';
import * as T from '../../lib/pulse-track.js';
import * as CX from '../../lib/pulse-context.js';
import { gunzipSync } from 'node:zlib';
import { WORKS_LAND, datexClosures } from '../../lib/pulse-works-land.js';
import { LAND } from '../../lib/pulse-zone.js';

/** Datei (gzip oder Text) mit Zeitlimit und Größengrenze @param {string} url @param {number} max */
async function fetchGz(url, max) {
  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 60000);
  try {
    const r = await fetch(url, { signal: ctrl.signal }); if (!r.ok) { await r.body?.cancel?.().catch(() => {}); return { ok: false, error: `HTTP ${r.status}` }; }
    const b = Buffer.from(await r.arrayBuffer()); if (b.length > max) return { ok: false, error: 'zu groß' };
    return { ok: true, text: (b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b, { maxOutputLength: max * 20 }) : b).toString('utf8') };
  } catch (e) { return { ok: false, error: /** @type {any} */ (e).name === 'AbortError' ? 'Timeout' : /** @type {any} */ (e).message }; } finally { clearTimeout(timer); }
}

export async function run(ctx) {
  const { fetchJson, incidentDocs, log, now, writeIncidents } = ctx;
  // Baustellen und Sperrungen in Städten (lib/pulse-context.js WORKS_SOURCES: MobiData BW, Hamburg, München; dl-de/by-2.0): einmal je Ortsstunde,
  // frische Vollsperrungen je Gemeinde → incidents/<Tag>.json ags[].works. Nur gesammelt (nicht in CTX_KEYS), keine Wirkung auf die Prognose.
  // WORKS=0 = aus (Fixture-Test).
  if (process.env.WORKS !== '0' && ctx.index) {
    try {
      const docs = await incidentDocs([T.dayOf(now)]), doc = docs.get(T.dayOf(now)), last = Date.parse(doc.sources?.works?.at || 0);
      if (!(Number.isFinite(last) && T.dayOf(last) === T.dayOf(now) && T.hourOf(last) === T.hourOf(now))) {
        const stats = {}, items = [];
        const land = LAND !== 'DE' ? WORKS_LAND[/** @type {keyof typeof WORKS_LAND} */ (LAND)] : null; // Länder: eigene Quelle (lib/pulse-works-land.js)
        if (land) { const r = await fetchGz(process.env.WORKS_URL || land.url, land.maxBytes); if (!r.ok) stats[land.id] = { error: r.error }; else { const w = datexClosures(r.text, now, { skipSource: land.skipSource }); stats[land.id] = w.stat; items.push(...w.items); } }
        else await Promise.all(CX.WORKS_SOURCES.map(async (src) => { const r = await fetchJson(src.url, { retry: 0 }); if (!r.ok) { stats[src.id] = { error: r.error || `HTTP ${r.status}` }; return; } const w = CX.worksItems(src, r.json, now); stats[src.id] = w.stat; items.push(...w.items); }));
        const n = CX.addWorks(docs, items, (lat, lon) => C.assignMunicipality(ctx.index, lat, lon)?.ags ?? null, now);
        doc.sources.works = { at: new Date(now).toISOString(), items: items.length, src: stats };
        await writeIncidents(docs);
        log(`Baustellen (Städte): ${Object.entries(stats).map(([k, v]) => `${k} ${v.error ? `Fehler (${v.error})` : `${v.fresh}/${v.closed} frische Vollsperrungen von ${v.features}`}`).join(', ')} · ${n} Gemeinden`);
      }
    } catch (e) { log(`Baustellen: ${e.message} – übersprungen`); }
  }
}
