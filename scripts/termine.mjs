// Workflow „Termine“ (Vorlage scripts/termine-workflow.yml): Quellenseiten aus data/termin-quellen.json lesen und künftige Termine herausziehen
// (lib/pulse-termine.js) → termine.json (Branch termine; der Sammler liest sie über TERMINE_URL).
// Aufruf: node scripts/termine.mjs <termin-quellen.json> <termine-vorher.json | -> <termine.json>
// Umgebung: LLM_URL = llama-server (OpenAI-kompatibel, z. B. http://127.0.0.1:8080); ohne LLM_URL oder mit TERMINE_FAKE=1 nur Regeln (schema.org,
// Kalender-Blöcke, einfache Textregel). RENDER=1: Quellen mit statisch: false per Chromium (Playwright) darstellen. MAX_MIN: Zeitbudget (Standard 170);
// wer nicht drankommt, behält seine bisherigen Termine und ist im nächsten Lauf zuerst dran. ONLY: nur diese Quellen-IDs (Komma).
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as TM from '../lib/pulse-termine.js';
import * as VS from '../lib/pulse-venue-scan.js';
import { robotsAllowed } from '../lib/pulse-context.js';
import { dayOf } from '../lib/pulse-track.js';

const [qf, pf, out] = process.argv.slice(2);
if (!qf || !out) { console.error('Aufruf: node scripts/termine.mjs <termin-quellen.json> <termine-vorher.json | -> <termine.json>'); process.exit(2); }
const UA = 'mobility-pulse/1.0 (+https://github.com/fcou1005/mobility-pulse)', now = Date.now(), today = dayOf(now), t0 = Date.now();
const budget = (+process.env.MAX_MIN || 170) * 60e3, only = new Set(String(process.env.ONLY || '').split(',').filter(Boolean));
let llmUrl = process.env.TERMINE_FAKE === '1' ? '' : (process.env.LLM_URL || '').replace(/\/$/, ''), llmFails = 0, llmCalls = 0;
const log = (...a) => console.log('[termine]', ...a);

const { ok: all, bad } = TM.checkSources(JSON.parse(await readFile(qf, 'utf8')));
if (bad.length) log(`${bad.length} Quellen fehlerhaft: ${bad.slice(0, 5).join('; ')}`);
const prevDoc = pf && pf !== '-' && existsSync(pf) ? await readFile(pf, 'utf8').then(s => { try { return JSON.parse(s); } catch { return null; } }) : null;
const prevQ = new Map((prevDoc?.quellen || []).map(x => [x.id, x]));
// zuerst, was am längsten nicht gelesen wurde
const sources = all.filter(q => !only.size || only.has(q.id)).sort((a, b) => (prevQ.get(a.id)?.at || 0) - (prevQ.get(b.id)?.at || 0) || a.id.localeCompare(b.id));

const get = async (url, ms, accept) => { const c = new AbortController(), tm = setTimeout(() => c.abort(), ms); try { return await fetch(url, { headers: { 'User-Agent': UA, accept, 'accept-language': 'de-DE,de;q=0.9' }, signal: c.signal, redirect: 'follow' }); } finally { clearTimeout(tm); } };
const robots = new Map();
async function allowed(u) {
  const x = new URL(u); if (!robots.has(x.origin)) { let txt = ''; try { const r = await get(`${x.origin}/robots.txt`, 10e3, 'text/plain'); if (r.ok) txt = (await r.text()).slice(0, 50e3); } catch {} robots.set(x.origin, txt); }
  return robotsAllowed(robots.get(x.origin), x.pathname + x.search);
}
let browser = null;
async function render(url, ms = 45e3, locale = 'de-DE') {
  if (!browser) { let pw; try { pw = await import('playwright'); } catch { pw = createRequire(import.meta.url)('playwright'); } browser = await pw.chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}); } // global installiert: require (NODE_PATH); lokal CHROME_PATH
  const page = await browser.newPage({ userAgent: UA, locale });
  try { await page.goto(url, { waitUntil: 'networkidle', timeout: ms }).catch(() => {}); await page.waitForTimeout(1500); return await page.content(); } finally { await page.close(); }
}
// Orte (6.12.2026 abends): ORTE_MIN Minuten am Ende des Budgets für Programmseiten großer Orte, die der Sammler nicht lesen kann (lib/pulse-venue-scan.js
// wfCandidates), in Deutschland und allen Ländern; Liste aus den veranstaltungen.json des Branches data (VENUES_BASE). Nur mit RENDER=1, in Actions
// standardmäßig 50 Minuten (lokal und in Tests aus, außer mit ORTE_MIN).
const orteMs = process.env.RENDER === '1' ? (+(process.env.ORTE_MIN ?? (process.env.GITHUB_ACTIONS === 'true' ? 50 : 0))) * 60e3 : 0, venBase = process.env.VENUES_BASE ?? `https://raw.githubusercontent.com/${process.env.GITHUB_REPOSITORY || 'fcou1005/mobility-pulse'}/data/`;
const srcBudget = orteMs > 0 && venBase ? Math.max(budget - orteMs, 0) : budget;
// llama-server mit Streaming: die Antwort kommt Stück für Stück (ohne Streaming schickt der Server erst nach der ganzen Antwort Kopfzeilen – bei
// langen Listen > 5 Minuten, dann bricht fetch ab: „fetch failed“)
async function llm(messages) {
  const c = new AbortController(), tm = setTimeout(() => c.abort(), 9 * 60e3); llmCalls++;
  try {
    const r = await fetch(`${llmUrl}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'text/event-stream' }, signal: c.signal,
      body: JSON.stringify({ messages, temperature: 0, max_tokens: TM.TERMINE.maxTokens, stream: true, response_format: { type: 'json_schema', json_schema: { name: 'termine', schema: TM.TERMIN_SCHEMA } } }) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    let txt = '';
    if (/event-stream/.test(r.headers.get('content-type') || '')) {
      const dec = new TextDecoder(); let buf = '';
      for await (const part of r.body) {
        buf += dec.decode(part, { stream: true }); let i;
        while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line.startsWith('data:')) continue; const d = line.slice(5).trim(); if (d === '[DONE]') continue; try { txt += JSON.parse(d)?.choices?.[0]?.delta?.content || ''; } catch {} }
      }
    } else txt = (await r.json())?.choices?.[0]?.message?.content || '';
    llmFails = 0; return TM.parseLlm(txt);
  } catch (e) { if (++llmFails >= 3) { log(`Sprachmodell antwortet nicht (${e?.message || e}) – weiter nur mit Regeln`); llmUrl = ''; } throw e; } finally { clearTimeout(tm); }
}

const results = [], states = [];
for (const q of sources) {
  const st = { id: q.id, name: q.name, url: q.url, ags: q.ags, art: q.art }, ts = Date.now();
  if (Date.now() - t0 > srcBudget) { states.push({ ...prevQ.get(q.id), ...st, status: 'nicht dran (Zeit)' }); results.push({ q, ok: false, entries: [] }); continue; }
  try {
    if (!(await allowed(q.url))) throw Object.assign(new Error('robots.txt verbietet den Abruf'), { robots: true });
    // Abruf; scheitert er (manche Seiten lehnen einfache Abrufe ab) oder steht kein Datum im Text (Termine per JavaScript), mit Chromium darstellen
    const canRender = process.env.RENDER === '1' && q.format !== 'ics';
    let body = '', rendered = false;
    try { const r = await get(q.url, 30e3, q.format === 'ics' ? 'text/calendar' : 'text/html'); if (!r.ok) throw new Error(`HTTP ${r.status}`); body = (await r.text()).slice(0, 4e6); }
    catch (e) { if (!canRender) throw e; log(`${q.name}: ${e?.message || e} – Darstellung mit Chromium`); body = ''; }
    const noDates = (b) => !TM.dateChunks(TM.pageLines(b)).length && !TM.ldTermine(b, q.url).length;
    if (canRender && (q.statisch === false || !body || noDates(body))) { try { const h = await render(q.url); if (h && (!body || !noDates(h) || q.statisch === false)) { body = h; rendered = true; } } catch (e) { log(`${q.name}: Darstellung fehlgeschlagen (${e?.message || e})`); if (!body) throw e; } }
    const why = {}, accepted = [], beispiele = []; let chunks = 0, antworten = 0;
    // Diagnose: je Quelle Zahl der Ausschnitte und Modell-Antworten, die ersten zwei verworfenen Datumsangaben (nur Datum, Grund)
    const take = (t, chunk) => { const c = TM.checkTermin(t, q, chunk, today); if (c.ok) accepted.push(t); else { why[c.why] = (why[c.why] || 0) + 1; if (beispiele.length < 2) beispiele.push({ datum: String(t?.datumText || '').slice(0, 60), beginn: t?.beginn, ende: t?.ende, grund: c.why }); } };
    let via = 'regel';
    for (const t of TM.ruleTermine(body, q)) take(t, null);
    if (!accepted.length) {
      const lines = TM.pageLines(body);
      if (llmUrl) {
        via = 'modell';
        for (const chunk of TM.dateChunks(lines)) {
          if (Date.now() - t0 > srcBudget || !llmUrl) break;
          chunks++;
          try { const got = await llm(TM.llmMessages(q, chunk, today)); antworten += got.length; for (const t of got) take(t, chunk); } catch (e) { why[`Modell: ${String(e?.message || e).slice(0, 40)}`] = (why[`Modell: ${String(e?.message || e).slice(0, 40)}`] || 0) + 1; }
        }
      }
      if (!accepted.length && !llmUrl) { via = 'textregel'; for (const t of TM.textTermin(lines, q, today)) take(t, t.datumText); }
    }
    // gleiche Termine (Titel und Beginn) nur einmal, höchstens maxPerSource
    const seen = new Set(), uniq = accepted.filter(t => { const k = `${TM.norm(t.titel)}|${t.beginn}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, TM.TERMINE.maxPerSource);
    const entries = uniq.flatMap(t => TM.terminEntries(t, q, { stand: today, via, from: today }));
    results.push({ q, ok: true, entries });
    states.push({ ...st, at: now, status: 'ok', via, ...(rendered ? { dargestellt: true } : {}), termine: uniq.length, tage: entries.length, zeilen: TM.pageLines(body).length, ...(via === 'modell' ? { ausschnitte: chunks, antworten } : {}), ...(Object.keys(why).length ? { verworfen: why, beispiele } : {}), sek: Math.round((Date.now() - ts) / 1000) });
    log(`${q.name}: ${uniq.length} Termine (${via}${rendered ? ', dargestellt' : ''}${via === 'modell' ? `, ${chunks} Ausschnitte, ${antworten} Antworten` : ''})${Object.keys(why).length ? `, verworfen ${JSON.stringify(why)} ${JSON.stringify(beispiele)}` : ''}`);
  } catch (e) {
    results.push({ q, ok: false, entries: [] });
    states.push({ ...prevQ.get(q.id), ...st, at: now, status: 'fehler', fehler: String(e?.message || e).slice(0, 100) });
    log(`${q.name}: ${e?.message || e}`);
  }
}
// Orte mit Chromium: die bisherigen Ergebnisse bleiben, je Ort ersetzt, was dieser Lauf liest
const orte = JSON.parse(JSON.stringify(prevDoc?.orte || {})); let orteN = 0, orteHit = 0;
if (orteMs > 0 && venBase) {
  const docs = {};
  for (const cc of Object.keys(VS.VENUE_QID)) { try { const r = await get(`${venBase}${cc === 'DE' ? '' : `laender/${cc}/`}veranstaltungen.json`, 30e3, 'application/json'); if (r.ok) docs[cc] = await r.json(); } catch {} }
  const LOC = { DE: 'de-DE', AT: 'de-AT', CH: 'de-CH', FR: 'fr-FR', BE: 'fr-BE', ES: 'es-ES', IT: 'it-IT', NL: 'nl-NL', PT: 'pt-PT', JP: 'ja-JP', PL: 'pl-PL', CZ: 'cs-CZ', SE: 'sv-SE', NO: 'nb-NO', DK: 'da-DK', FI: 'fi-FI' };
  const end = t0 + budget;
  for (const { cc, v, prev, ix } of VS.wfCandidates(docs, prevDoc?.orte)) {
    if (Date.now() > end - 30e3) break;
    const io = { now, ix, left: () => end - Date.now(), allowed,
      fetchText: async (url, accept) => { if (/calendar/.test(accept)) { const r = await get(url, 30e3, accept); return { ok: r.ok, status: r.status, text: r.ok ? (await r.text()).slice(0, 2e6) : '' }; } return { ok: true, status: 200, text: await render(url, VS.WF.renderMs, LOC[cc] || 'en-GB') }; } };
    let res; try { res = await VS.scanVenue(v, prev, io); } catch (e) { res = { state: { at: now, n: 0, err: String(e?.message || e).slice(0, 80) }, rows: [] }; }
    const o = orte[cc] ||= { venues: {} }; o.at = now; orteN++; if (res.rows.length) orteHit++;
    o.venues[v.id] = { ...res.state, ...(res.items?.length ? { items: res.items.slice(0, VS.WF.maxItems).map(({ name, start, place, url, type }) => ({ name, start, ...(place ? { place } : {}), ...(url ? { url } : {}), ...(type ? { type } : {}) })) } : {}) };
  }
  log(`Orte mit Chromium: ${orteN} dargestellt, ${orteHit} mit Terminen (${Object.entries(orte).map(([cc, o]) => `${cc} ${Object.values(o.venues).filter(x => x.n > 0).length}`).join(', ')})`);
}
if (browser) await browser.close().catch(() => {});
const termine = TM.mergeTermine(prevDoc, results, { now });
await writeFile(out, JSON.stringify({ version: 1, v: TM.TERMINE.version, at: now, modell: llmCalls ? TM.TERMINE.model : 'ohne Sprachmodell (nur Regeln)', modellAufrufe: llmCalls,
  quelle: 'offizielle Seiten aus data/termin-quellen.json (je Termin verlinkt), gelesen im Workflow „Termine“; robots.txt beachtet',
  felder: 'termine[]: Einträge wie data/ereignisse.json (art veranstaltung | volksfest, kategorie = Art der Quelle, via = regel | modell | textregel, quelleId)',
  sek: Math.round((Date.now() - t0) / 1000), quellen: states.sort((a, b) => a.id.localeCompare(b.id)), fehlerhaft: bad, termine,
  orteFelder: 'orte[Land].venues[Wikidata-ID] = { at, url, how (ld | zeit | text | ics), n, err?, items[] (name, start als Ortszeit-Text, place?, url?, type?) } – Programmseiten großer Orte, mit Chromium dargestellt (lib/pulse-venue-scan.js)', orte }, null, 1));
log(`${termine.length} Einträge (${results.filter(r => r.ok).length}/${sources.length} Quellen gelesen, ${llmCalls} Modellaufrufe, ${Math.round((Date.now() - t0) / 1000)} s)`);
