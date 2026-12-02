/* Meta reporting shared by the Command Desk, review, and Operating Scorecard. */
(() => {
  'use strict';
  const esc = value => String(value).replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
  const count = value => Number.isFinite(value) ? value.toLocaleString('en-US', {maximumFractionDigits: 2}) : '—';
  const price = (value, account) => Number.isFinite(value) && /^[A-Z]{3}$/.test(account.currency)
    ? new Intl.NumberFormat('en-US', {style:'currency', currency:account.currency}).format(value) : '—';
  const windowLabel = account => `${account.start_date} to ${account.end_date}`;
  const change = (current, prior) => Number.isFinite(current) && Number.isFinite(prior) && prior > 0
    ? `${((current - prior) / prior * 100).toFixed(1)}% vs prior 30 days` : 'No comparable prior-period rate';

  function render(metrics) {
    const target = document.getElementById('meta-ads');
    if (!target) return;
    const state = CSLData.sourceState(metrics, 'meta_ads');
    if (state.status === 'unavailable') {
      const message = metrics?._meta?.sources?.meta_ads?.status === 'failed'
        ? 'Meta Ads reporting is unavailable. Check the two account assignments and the reporting credential.'
        : 'Awaiting reporting access to both CSL Meta ad accounts.';
      target.innerHTML = `<section class="panel" aria-labelledby="meta-heading"><h3 id="meta-heading">Meta Ads</h3><p class="muted meta-status">${esc(message)}</p></section>`;
      return;
    }

    const meta = metrics.meta_ads;
    const accounts = meta.accounts || [];
    const definitions = [['Spend', 'spend', price], ['Link clicks', 'link_clicks', count],
      ['Meta-attributed lead conversions', 'leads', count], ['Cost per lead conversion', 'cost_per_lead', price]];
    const cards = meta.currency ? `<div class="cards meta-metrics">${definitions.map(([label, key, format]) =>
      `<article class="metric"><p class="label">${esc(label)}</p><strong>${esc(format(meta[key], meta))}</strong>
      <p>${esc(change(meta[key], meta.previous?.[key]))}</p></article>`).join('')}</div>` : '';
    const breakdown = accounts.length ? `<div class="table-scroll"><table><thead><tr>${['Ad account', 'Completed 30 days',
      'Spend', 'Link clicks', 'Lead conversions', 'Cost per lead conversion'].map(label => `<th scope="col">${esc(label)}</th>`).join('')}</tr></thead>
      <tbody>${accounts.map(account => `<tr><th scope="row">${esc(account.label)}</th><td>${esc(windowLabel(account))}</td>
      ${definitions.map(([, key, format]) => `<td>${esc(format(account[key], account))}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div><div id="meta-ads-trend"></div>` : '';
    const period = meta.currency ? windowLabel(meta) : 'Reporting periods and currencies are shown by account';
    const context = [period, state.detail, ...(state.status === 'stale' ? [state.label] : [])].join(' · ');
    target.innerHTML = `<section class="panel" aria-labelledby="meta-heading"><h3 id="meta-heading">Meta Ads</h3>
      <p class="muted">${esc(context)}</p>${cards}${breakdown}
      <p class="caption">Lead conversions are events attributed by Meta. Booked consultations and paid matters are tracked in Lawmatics and Clio.</p></section>`;
    if (accounts.length) {
      CSLTrends.renderTrend('meta-ads-trend', 'Daily Meta ad performance',
        accounts.map((account, index) => [index.toString(), account.label, account, state]),
        [['spend', 'Spend', price], ['leads', 'Lead conversions', count]], false, 'Account');
    }
  }

  window.CSLMetaAds = {render};
})();
