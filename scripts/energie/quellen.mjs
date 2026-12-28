// Abrufe des Energie-Sammlers (28.12.2026): Text und JSON mit Zeitgrenze, ein zweiter Versuch nach einer Pause
const sleep = (/** @type {number} */ ms) => new Promise(r => setTimeout(r, ms));
/** @param {string} url @param {{ ua: string, ms?: number, tries?: number }} o */
export async function getText(url, { ua, ms = 180000, tries = 2 }) {
  let err = /** @type {any} */ (null);
  for (let i = 0; i < tries; i++) { try { const r = await fetch(url, { headers: { 'user-agent': ua }, signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.text(); } catch (e) { err = e; if (i < tries - 1) await sleep(+(process.env.ENERGIE_RETRY_MS ?? 20000)); } }
  throw new Error(`${new URL(url).host}: ${err?.cause?.code || err?.message}`);
}
export const getJson = async (/** @type {string} */ url, /** @type {any} */ o) => JSON.parse(await getText(url, o));
