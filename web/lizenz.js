// Lizenz-Assistent in „Quellen“ (12.12.2026, R-4, F25): Zweck wählen → welche Quellen erlaubt, verboten oder ungeklärt sind, Hinweise
// (gleiche Bedingungen, nur nicht kommerziell) und eine Namensnennung zum Kopieren. Rechnet in lib/pulse-lizenz.js; keine Rechtsberatung.
import { t } from './i18n.js';
import * as LZ from './pulse-lizenz.js';

let purpose = 'oeffentlich', inScope = true;
const USABLE = ['live', 'delayed', 'stale', 'unknown', 'empty'];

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
  const bad = A.groups.filter(g => g.urteil !== 'ok'), lic = (/** @type {any} */ g) => (g.licence ? (g.url ? `<a href="${esc(g.url)}" target="_blank" rel="noopener">${esc(g.licence)} ↗</a>` : esc(g.licence)) : `<span class="muted">${t('lz.noLicence')}</span>`);
  const notes = [A.shareAlike ? t('lz.noteSa') : null, A.nc && purpose === 'intern' ? t('lz.noteNc') : null, A.count.fragen ? t('lz.noteAsk') : null].filter(Boolean);
  el.innerHTML = `<div class="panel-head"><div><h2>${t('lz.title')}</h2><div class="sub">${t('lz.sub')}</div></div></div>
    <fieldset class="lz-pick" style="border:0;padding:0;margin:0 0 var(--s3);display:flex;flex-wrap:wrap;gap:var(--s3)"><legend class="vh">${t('lz.purpose')}</legend>
    ${LZ.LZ_PURPOSES.map(p => `<label><input type="radio" name="lz-p" value="${p}"${p === purpose ? ' checked' : ''}> ${t(`lz.p.${p}`)}</label>`).join('')}
    ${scoped ? `<label><input type="checkbox" id="lz-scope"${inScope ? ' checked' : ''}> ${t('lz.onlyScope', { name: esc(muniName(state.scope)) })}</label>` : ''}</fieldset>
    <p>${t('lz.sum', { ok: fmt(A.count.ok), no: fmt(A.count.nein), ask: fmt(A.count.fragen), all: fmt(recs.length) })}</p>
    ${notes.map(n => `<p class="muted small">${n}</p>`).join('')}
    ${bad.length ? `<div class="tbl" tabindex="0" role="region" aria-label="${t('lz.tableLabel')}"><table><thead><tr><th>${t('lz.colOp')}</th><th>${t('lz.colLic')}</th><th>${t('lz.colVerdict')}</th><th class="n">${t('lz.colN')}</th></tr></thead><tbody>
      ${bad.slice(0, 15).map(g => `<tr><td>${esc(g.operator)}</td><td>${lic(g)}${g.licence || g.why !== 'ohne Angabe' ? `<div class="sub-line">${esc(g.why)}</div>` : ''}</td><td>${t(`lz.v.${g.urteil}`)}</td><td class="n">${fmt(g.n)}</td></tr>`).join('')}</tbody></table></div>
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
    if (!(/** @type {HTMLElement} */ (e.target)).closest?.('#lz-copy')) return;
    const ta = /** @type {HTMLTextAreaElement} */ (el.querySelector('#lz-attr')), msg = el.querySelector('#lz-copied');
    try { await navigator.clipboard.writeText(ta.value); if (msg) msg.textContent = t('lz.copied'); } catch { ta.select(); if (msg) msg.textContent = t('lz.copyManual'); }
  };
}
