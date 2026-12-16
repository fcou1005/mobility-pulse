// Lizenz-Assistent in „Quellen“ (12.12.2026, R-4, F25): Zweck wählen → welche Quellen erlaubt, verboten oder ungeklärt sind, Hinweise
// (gleiche Bedingungen, nur nicht kommerziell) und eine Namensnennung zum Kopieren. Rechnet in lib/pulse-lizenz.js; keine Rechtsberatung.
// U-2 (13.12.2026): Anfragen als „angefragt“ merken (nur in diesem Browser) und gegen die aktuelle Lizenzangabe prüfen.
import { t, lang, dateFmt, tx } from './i18n.js';
import * as LZ from './pulse-lizenz.js';

let purpose = 'oeffentlich', inScope = true;
const USABLE = ['live', 'delayed', 'stale', 'unknown', 'empty'], ASK_KEY = 'mp-lz-angefragt';
/** @returns {Record<string, any>} */
const readAsked = () => { try { const v = JSON.parse(localStorage.getItem(ASK_KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };
const writeAsked = (/** @type {Record<string, any>} */ v) => { try { if (Object.keys(v).length) localStorage.setItem(ASK_KEY, JSON.stringify(v)); else localStorage.removeItem(ASK_KEY); return true; } catch { return false; } };
const todayStr = () => new Intl.DateTimeFormat('sv-SE').format(new Date());
const dayTxt = (/** @type {string} */ d) => dateFmt({ dateStyle: 'medium' }).format(new Date(`${d}T12:00:00`));

/** Namensnennung als ein Absatz: Anbieter mit Lizenz, Gemeindegrenzen, Auswertung @param {string[]} lines */
export const attributionText = (lines) => `${t('lz.attrData')}: ${[...lines, t('lz.attrBkg')].join('; ')}. ${t('lz.attrBy')}`;

/** @param {HTMLElement} el @param {any} ctx */
export function renderLicenceHelper(el, ctx) {
  if (!el) return;
  const { state, esc, fmt, muniName } = ctx, scoped = state.scope && state.scope !== 'DE';
  const all = (state.latest?.sources || []).filter((/** @type {any} */ r) => !(r.candidate && !USABLE.includes(r.status)));
  if (!all.length) { el.innerHTML = ''; el.hidden = true; return; }
  el.hidden = false;
  const recs = scoped && inScope ? all.filter((/** @type {any} */ r) => (r.municipalities || []).includes(state.scope)) : all, A = LZ.licenceAdvice(recs, purpose);
  // Fahrzeuge nach Urteil (S-1): Bestand je Gemeinde und Anbieter, bestes Urteil unter den Quellen des Anbieters dort
  const V = state.latest?.municipalities ? LZ.vehicleCoverage(all, state.latest.municipalities, purpose, { ags: scoped && inScope ? state.scope : null }) : null;
  const vOf = (/** @type {any} */ g) => V?.byOp.filter(x => x.operator === g.operator && x.urteil === g.urteil).reduce((a, x) => a + x.n, 0) ?? null;
  const pc = (/** @type {number} */ a) => (V?.total ? `${fmt(Math.round((a / V.total) * 1000) / 10, 1)} %` : '–');
  const bad = A.groups.filter(g => g.urteil !== 'ok').map(g => ({ ...g, veh: vOf(g) })).sort((a, b) => (b.veh ?? 0) - (a.veh ?? 0) || b.n - a.n), lic = (/** @type {any} */ g) => (g.licence ? (g.url ? `<a href="${esc(g.url)}" target="_blank" rel="noopener">${esc(g.licence)} ↗</a>` : esc(g.licence)) : `<span class="muted">${t('lz.noLicence')}</span>`);
  const asked = readAsked(), AS = LZ.askedStatus(asked, all, { today: todayStr() });
  const askedHtml = AS.length ? `<div class="lz-asked"><h3 style="margin:var(--s3) 0 var(--s2);font-size:1rem">${t('lz.askedTitle')}</h3><ul class="plain">${AS.map(x => `<li>${t('lz.askedLine', { op: esc(x.operator), date: dayTxt(x.at), ago: x.days === 0 ? t('lz.ago0') : x.days === 1 ? t('lz.ago1') : t('lz.agoN', { n: fmt(x.days) }), purpose: t(`lz.p.${x.purpose}`) })} ${x.changed ? `<b>${x.now ? t('lz.askedChanged', { v: t(`lz.v.${x.now.urteil}`), lic: esc(x.now.licence || t('lz.noLicence')) }) : t('lz.askedGone')}</b>` : `<span class="muted">${t('lz.askedSame', { v: t(`lz.v.${x.was.urteil}`) })}</span>`} <button type="button" class="more-rows" data-unask="${esc(x.operator)}">${t('lz.unask')}</button></li>`).join('')}</ul><p class="muted small">${t('lz.askedLocal')}</p></div>` : '';
  const markHtml = (/** @type {string} */ op, /** @type {number} */ i) => (asked[op] ? `<div class="muted small">${t('lz.askedOn', { date: dayTxt(asked[op].at) })}</div>` : `<button type="button" class="more-rows" data-ask="${i}">${t('lz.markAsked')}</button>`);
  const notes = [A.shareAlike ? t('lz.noteSa') : null, A.nc && purpose === 'intern' ? t('lz.noteNc') : null, A.count.fragen ? t('lz.noteAsk') : null].filter(Boolean);
  el.innerHTML = `<div class="panel-head"><div><h2>${t('lz.title')}</h2><div class="sub">${t('lz.sub')}</div></div></div>
    <fieldset class="lz-pick" style="border:0;padding:0;margin:0 0 var(--s3);display:flex;flex-wrap:wrap;gap:var(--s3)"><legend class="vh">${t('lz.purpose')}</legend>
    ${LZ.LZ_PURPOSES.map(p => `<label><input type="radio" name="lz-p" value="${p}"${p === purpose ? ' checked' : ''}> ${t(`lz.p.${p}`)}</label>`).join('')}
    ${scoped ? `<label><input type="checkbox" id="lz-scope"${inScope ? ' checked' : ''}> ${t('lz.onlyScope', { name: esc(muniName(state.scope)) })}</label>` : ''}</fieldset>
    <p>${t('lz.sum', { ok: fmt(A.count.ok), no: fmt(A.count.nein), ask: fmt(A.count.fragen), all: fmt(recs.length) })}</p>
    ${V?.total ? `<p>${t('lz.veh', { ok: pc(V.ok), n: fmt(V.ok), all: fmt(V.total), ask: pc(V.fragen), no: pc(V.nein) })}</p>` : ''}
    ${notes.map(n => `<p class="muted small">${n}</p>`).join('')}${askedHtml}
    ${bad.length ? `<div class="tbl" tabindex="0" role="region" aria-label="${t('lz.tableLabel')}"><table><thead><tr><th>${t('lz.colOp')}</th><th>${t('lz.colLic')}</th><th>${t('lz.colVerdict')}</th><th class="n">${t('lz.colN')}</th><th class="n">${t('lz.colVeh')}</th></tr></thead><tbody>
      ${bad.slice(0, 15).map((g, i) => `<tr><td>${esc(g.operator)}</td><td>${lic(g)}${g.licence || g.why !== 'ohne Angabe' ? `<div class="sub-line">${esc(tx(g.why))}</div>` : ''}</td><td>${t(`lz.v.${g.urteil}`)}${g.feeds.length ? `<details class="lz-req"><summary>${t('lz.request')}</summary><textarea readonly rows="9" style="width:100%;min-width:min(16rem,100%);font:inherit" aria-label="${esc(t('lz.requestFor', { op: g.operator }))}">${esc(LZ.requestText({ operator: g.operator, feeds: g.feeds, why: g.why, purpose, lang: lang() }))}</textarea>${markHtml(g.operator, i)}</details>` : ''}</td><td class="n">${fmt(g.n)}</td><td class="n">${g.veh == null ? '–' : fmt(g.veh)}</td></tr>`).join('')}</tbody></table></div>
      ${bad.length > 15 ? `<div class="muted small">${t('lz.more', { n: fmt(bad.length - 15) })}</div>` : ''}` : ''}
    <label for="lz-attr" style="display:block;margin-top:var(--s3)">${t('lz.attrLabel')}</label>
    <textarea id="lz-attr" readonly rows="4" style="width:100%;font:inherit">${esc(attributionText(A.attribution))}</textarea>
    <div style="display:flex;gap:var(--s2);align-items:center"><button type="button" class="more-rows" id="lz-copy">${t('lz.copy')}</button><span class="muted small" id="lz-copied" role="status"></span></div>
    <p class="muted small">${t('lz.disclaimer')}</p>`;
  el.onchange = (e) => {
    const x = /** @type {HTMLInputElement} */ (e.target);
    if (x.name === 'lz-p') purpose = x.value; else if (x.id === 'lz-scope') inScope = x.checked; else return;
    renderLicenceHelper(el, ctx);
  };
  el.onclick = async (e) => {
    const b = /** @type {HTMLElement|null} */ ((/** @type {HTMLElement} */ (e.target)).closest?.('[data-ask],[data-unask]'));
    if (b) {
      const cur = readAsked(), g = b.dataset.ask != null ? bad[+b.dataset.ask] : null; // Zeile der Tabelle: Urteil, Lizenz und Feeds genau dieser Anfrage
      if (g) cur[g.operator] = { at: todayStr(), purpose, urteil: g.urteil, licence: g.licence || null, feeds: g.feeds }; else if (b.dataset.unask) delete cur[b.dataset.unask]; else return;
      if (writeAsked(cur)) renderLicenceHelper(el, ctx); else b.textContent = t('lz.askedNoStore');
      return;
    }
    if (!(/** @type {HTMLElement} */ (e.target)).closest?.('#lz-copy')) return;
    const ta = /** @type {HTMLTextAreaElement} */ (el.querySelector('#lz-attr')), msg = el.querySelector('#lz-copied');
    try { await navigator.clipboard.writeText(ta.value); if (msg) msg.textContent = t('lz.copied'); } catch { ta.select(); if (msg) msg.textContent = t('lz.copyManual'); }
  };
}
