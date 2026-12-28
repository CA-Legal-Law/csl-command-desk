/* Executive views over the same published aggregates used by the detailed reports. */
(() => {
  'use strict';

  const {FMT, sourceState, dig} = CSLData;
  const $ = id => document.getElementById(id);
  const date = new Intl.DateTimeFormat('en-US', {dateStyle: 'medium', timeZone: 'UTC'});
  const shortDate = new Intl.DateTimeFormat('en-US', {month: 'short', day: 'numeric', timeZone: 'UTC'});
  const month = new Intl.DateTimeFormat('en-US', {month: 'short', year: 'numeric', timeZone: 'UTC'});
  const monthTick = new Intl.DateTimeFormat('en-US', {month: 'short', timeZone: 'UTC'});
  const pacific = new Intl.DateTimeFormat('en-US', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Los_Angeles'});
  const escape = value => String(value ?? '—').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const number = (value, fmt = 'int') => Number.isFinite(value) ? FMT[fmt](value) : '—';
  const displayDate = (value, fmt = date) => {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? fmt.format(parsed) : '—';
  };
  const period = (start, end) => start && end ? `${displayDate(start, shortDate)}–${displayDate(end, shortDate)}` : 'Dates unavailable';
  const sum = values => values.length && values.every(Number.isFinite) ? values.reduce((total, value) => total + value, 0) : null;
  const ratio = (a, b) => Number.isFinite(a) && Number.isFinite(b) && b > 0 ? a / b : null;
  const quality = (metrics, key) => sourceState(metrics, key).status;
  const group = (metrics, key) => quality(metrics, key) === 'unavailable' ? {} : metrics[key];
  const sourceWindow = (data, state) => period(data.start_date, data.end_date) + (state === 'stale' ? ' · Needs refresh' : '');
  const workbookState = sheet => !sheet?.source?.at ? 'Unavailable' : sheet.source.kind === 'saved_workbook' ? 'Saved workbook' :
    sheet.source.status === 'stale' || Date.now() - Date.parse(sheet.source.at) > 36 * 3600000 ? 'Needs refresh' : 'Current';

  function delta(current, previous, basis) {
    const change = ratio(current, previous);
    if (change === null) return '';
    const value = change - 1;
    const sign = value > 0 ? 'up' : value < 0 ? 'down' : 'flat';
    return `<span class="desk-delta" data-sign="${sign}">${value > 0 ? '+' : ''}${FMT.pct1(value)} ${escape(basis)}</span>`;
  }

  function cards(metrics) {
    const clio = group(metrics, 'clio'), intake = group(metrics, 'intake'), consults = group(metrics, 'consultations');
    const collections = clio.collected_by_month || {};
    const priorMonth = Object.keys(collections).filter(key => key < clio.last_complete_month).sort().at(-1);
    const assessments = clio.assessment_payments_30d || {};
    const leadBasis = sourceWindow(intake, quality(metrics, 'intake')) + (intake.current_day_partial ? ' · partial last day' : '');
    const collectionBasis = clio.last_complete_month ? displayDate(clio.last_complete_month, month) : 'Month unavailable';
    const definitions = [
      ['New intake leads', 'intake.leads', 'int', leadBasis, '#lead-to-close'],
      ['Consultations booked', 'consultations.scheduled', 'int', sourceWindow(consults, quality(metrics, 'consultations')), '#monthly-bookings'],
      ['$999 assessment payments', 'clio.assessment_payments_30d.count', 'int', sourceWindow(assessments, quality(metrics, 'clio')), '#cash'],
      ['Collections last full month', 'clio.collected_last_month', 'usd0', collectionBasis + ' · Clio', '#cash',
        delta(clio.collected_last_month, collections[priorMonth], 'vs prior month')]
    ];
    $('scorecard').innerHTML = definitions.map(([label, path, format, dates, href, comparison = '']) =>
      `<a class="desk-stat" href="${href}"><span class="desk-stat-label">${escape(label)} <span aria-hidden="true">↗</span></span>
        <strong data-m="${path}" data-fmt="${format}">${number(dig(metrics, path), format)}</strong>
        <span class="desk-basis">${escape(dates)}</span>${comparison}</a>`).join('');
    $('cash-headlines').innerHTML = [
      ['Open matters', 'clio.matters_open', 'int', 'Current Clio matter status'],
      ['Pending matters', 'clio.matters_pending', 'int', 'Current Clio matter status'],
      ['Collected on new matters', 'clio.new_matter_collected_30d', 'usd0',
        sourceWindow(clio.recent_matters_window || {}, quality(metrics, 'clio')) + ' · matter opening dates' +
        (clio.recent_matters_window?.current_day_partial ? ' · partial last day' : '')],
      ['Collections over 12 months', 'clio.collected_last_12mo', 'usd0', 'Last twelve complete months']
    ].map(([label, path, fmt, note]) => `<article class="metric"><p class="label">${escape(label)}</p>
      <strong data-m="${path}" data-fmt="${fmt}">${number(dig(metrics, path), fmt)}</strong><p>${escape(note)}</p></article>`).join('');
  }

  function bookings(metrics) {
    const report = group(metrics, 'monthly_consultations');
    const selected = $('desk-cohort');
    const asOfMonth = report.as_of?.slice(0, 7);
    const months = (report.months || []).filter(row => row.month <= asOfMonth);
    if (!months.length) {
      $('desk-booking-summary').textContent = 'The monthly calendar report is unavailable.';
      return null;
    }
    const latestComplete = months.filter(row => row.month < asOfMonth).at(-1) || months.at(-1);
    selected.replaceChildren(...months.slice().reverse().map(row =>
      new Option(displayDate(row.month, month) + (row.month === asOfMonth ? ' · current' : ''), row.month)
    ));
    selected.disabled = false;
    selected.value = latestComplete.month;

    const series = [['booked', 'Booked'], ['kept', 'Confirmed kept'], ['paid', 'Paid within 30 days']];
    function renderMonth() {
      const index = months.findIndex(row => row.month === selected.value);
      if (index < 0) return;
      const row = months[index];
      const keptToPaid = ratio(row.kept_and_paid, row.kept);
      const keptToPaid90 = ratio(row.kept_and_paid_90d, row.kept);
      $('desk-booking-summary').innerHTML = `<div class="desk-booking-stats">${[...series.map(([key, label]) =>
        [label, number(row[key])]), ['Kept to paid (30 days)', number(keptToPaid, 'pct1')],
        ['Paid within 90 days', number(row.paid_90d)], ['Kept to paid (90 days)', number(keptToPaid90, 'pct1')]].map(([label, value]) =>
        `<div><strong>${value}</strong>${label}</div>`).join('')}</div>`;
      const graph = months.slice(Math.max(0, index - 5), index + 1);
      const maximum = Math.max(1, ...graph.flatMap(item => series.map(([key]) => item[key]).filter(Number.isFinite)));
      const ceiling = Math.ceil(maximum / 20) * 20;
      const chartLabel = graph.map(item => `${displayDate(item.month, month)}. ${series.map(([key, label]) =>
        `${label} ${number(item[key])}`).join(', ')}`).join('. ');
      $('desk-booking-chart').innerHTML = `<div class="desk-chart" role="img" aria-label="${escape(chartLabel)}">
        <div class="desk-scale" aria-hidden="true"><span>${ceiling}</span><span>${ceiling / 2}</span><span>0</span></div>
        <div class="desk-bars" aria-hidden="true">${graph.map(item => `<div class="desk-month-bars" ${item === row ? 'data-selected' : ''}>${series.map(([key, label]) => {
          const value = Number.isFinite(item[key]) ? Math.max(0, item[key]) : 0;
          return `<i style="height:${value / ceiling * 100}%" title="${escape(label)} ${number(item[key])}"></i>`;
        }).join('')}</div>`).join('')}</div>
        <div class="desk-chart-months" aria-hidden="true">${graph.map(item => `<span>${displayDate(item.month, monthTick)}</span>`).join('')}</div>
        </div><div class="desk-legend">${series.map(([, label]) => `<span>${label}</span>`).join('')}</div>`;
      const [year, monthNumber] = row.month.split('-').map(Number);
      const monthEnd = Date.UTC(year, monthNumber, 0);
      const openWindows = [report.conversion_days || 30, report.extended_conversion_days]
        .filter(days => Number.isFinite(days) && Date.parse(report.as_of) <= monthEnd + days * 86400000);
      const maturity = openWindows.length ? ` · ${openWindows.join('- and ')}-day payment window${openWindows.length > 1 ? 's' : ''} still open` : '';
      const warning = quality(metrics, 'monthly_consultations') === 'stale' ? ' · Needs refresh' : '';
      const unknown = Number.isFinite(row.unconfirmed) ? ` · ${number(row.unconfirmed)} attendance unconfirmed` : '';
      $('desk-cohort-note').textContent = `As of ${displayDate(report.as_of)}${unknown}${maturity}${warning}`;
    }
    selected.addEventListener('change', renderMonth);
    renderMonth();
    return latestComplete;
  }

  function summaryTable(id, headers, rows) {
    $(id).innerHTML = `<div class="table-scroll"><table><thead><tr>${headers.map(label =>
      `<th scope="col">${escape(label)}</th>`).join('')}</tr></thead><tbody>${rows.map(([label, note, ...values]) =>
        `<tr><th scope="row">${escape(label)}${note ? `<small>${escape(note)}</small>` : ''}</th>${values.map(value =>
        `<td>${escape(value)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }

  function acquisition(metrics, sheet) {
    const ads = group(metrics, 'ads'), meta = group(metrics, 'meta_ads'), ga4 = group(metrics, 'ga4');
    const lsa = Object.values(ads.lsa || {}).map(account => account.last_30d || {});
    const video = (ads.other_campaigns_30d || []).filter(campaign => campaign.channel === 'VIDEO');
    const adsDates = sourceWindow(ads, quality(metrics, 'ads'));
    const tracker = sheet?.activity || {};
    const trackerDate = tracker.chatgpt_spend?.latest || tracker.chatgpt_leads?.latest;
    const trackedThrough = trackerDate ? `Workbook · ${period(sheet.period.start, sheet.period.end)} · through ${displayDate(trackerDate, shortDate)}`
      : 'Workbook · no recorded dates';
    const reported = [
      ['Google Paid Search', adsDates, ads.last_30d?.cost, ads.last_30d?.conversions, 'conversions'],
      ['Google Local Services · connected accounts only', adsDates, sum(lsa.map(row => row.cost)), sum(lsa.map(row => row.conversions)), 'conversions'],
      ['YouTube', adsDates, sum(video.map(row => row.cost)), sum(video.map(row => row.conversions)), 'conversions'],
      ['Meta Ads', sourceWindow(meta, quality(metrics, 'meta_ads')), meta.spend, meta.leads, 'leads'],
      ['ChatGPT Ads', trackedThrough, tracker.chatgpt_spend?.total, tracker.chatgpt_leads?.total, 'tracker leads']
    ];
    summaryTable('desk-media', ['Channel', 'Spend', 'Response'], reported.map(([label, basis, spend, count, unit]) =>
      [label, basis, number(spend, 'usd2'), Number.isFinite(count) ? `${number(count)} ${unit}` : '—']));
    const properties = [['gsc', 'Corcoran Smith Law'], ['gsc_cil', 'California Inheritance Law'], ['gsc_ell', 'Employment Labor Law']];
    summaryTable('desk-visibility', ['Website', 'Activity', 'Change / coverage'], properties.map(([key, label]) => {
      const search = group(metrics, key);
      const change = ratio(search.clicks, search.previous?.clicks);
      return [label, sourceWindow(search, quality(metrics, key)), Number.isFinite(search.clicks) ? `${number(search.clicks)} clicks` : '—',
        change === null ? '—' : `${change > 1 ? '+' : ''}${number(change - 1, 'pct1')}`];
    }).concat([['GA4 · CSL', sourceWindow(ga4, quality(metrics, 'ga4')), Number.isFinite(ga4.sessions_total) ?
      `${number(ga4.sessions_total)} sessions` : '—', ga4.pageview_tracking_ok === false ? 'Page views incomplete' : '']]));
  }

  function workbookBrief(sheet) {
    const state = workbookState(sheet);
    const from = sheet?.period || {};
    $('desk-workbook-period').textContent = sheet ? `${period(from.start, from.end)} · ${state}` : 'Workbook data unavailable';
    const funnel = sheet?.funnel || {};
    $('desk-workbook-kpis').innerHTML = [
      ['Consults held', funnel.held], ['Agreements sent', funnel.offers],
      ['Weighted sign-ups', funnel.weighted_signups], ['Signed and matched', sheet?.signed_consult_records]
    ].map(([label, value]) => `<div><strong>${number(value)}</strong>${label}</div>`).join('');
    $('desk-workbook-note').textContent = 'The workbook follows its selected reporting period and tracks sign-ups as weighted units. The calendar report uses scheduled dates and matched Clio payments.';
  }

  function accounting(metrics) {
    const qbo = group(metrics, 'qbo');
    const status = sourceState(metrics, 'qbo');
    $('desk-accounting-period').textContent = `${status.label} · ${status.detail}`;
    $('desk-accounting-kpis').innerHTML = [
      ['Reported revenue', 'qbo.revenue_ytd', 'usd0'], ['Reported expenses', 'qbo.expenses_ytd', 'usd0'],
      ['Reported net income', 'qbo.net_income_ytd', 'usd0'], ['Reported net margin', 'qbo.net_margin_ytd', 'pct1']
    ].map(([label, path, fmt]) => `<div><strong data-m="${path}" data-fmt="${fmt}">${number(dig(metrics, path), fmt)}</strong>${label}</div>`).join('');
    $('desk-accounting-note').textContent = qbo.mode === 'snapshot'
      ? `${qbo.basis || 'Reported accounting'} basis. The saved report includes unresolved reconciliation items. Use Clio above for current receipts and balances.`
      : '';
  }

  function attention(metrics, sheet, latestComplete) {
    const ga4 = group(metrics, 'ga4'), ads = group(metrics, 'ads'), clio = group(metrics, 'clio');
    const intake = group(metrics, 'intake');
    const lsa = Object.values(ads.lsa || {}).map(account => account.responsiveness || {});
    const openOffers = sheet?.docusign?.awaiting_signature;
    const noReply = sum(lsa.map(row => row.no_reply));
    const items = [
      openOffers > 0 && workbookState(sheet) === 'Current' && ['Clear the unsigned agreement queue',
        `${number(openOffers)} prospects awaiting signature in the 60-day audit. Check delivery, next action, and Clio payment before sending a reminder.`, '#automation'],
      noReply > 0 && quality(metrics, 'ads') === 'current' && ['Respond to Local Services messages',
        `${number(noReply)} messages in the LSA response window have no recorded firm reply.`, '#lsa-response'],
      ga4.pageview_tracking_ok === false && quality(metrics, 'ga4') === 'current' && ['Restore GA4 page views',
        `${number(ga4.page_views)} page views across ${number(ga4.sessions_total)} recorded sessions. Verify the tag and a test form submission.`, '#analytics'],
      latestComplete?.unconfirmed > 0 && quality(metrics, 'monthly_consultations') === 'current' && ['Resolve consultation outcomes',
        `${number(latestComplete.unconfirmed)} bookings from ${displayDate(latestComplete.month, month)} still lack attendance evidence.`, '#monthly-bookings'],
      intake.never_called > 0 && quality(metrics, 'intake') === 'current' && ['Review callbacks',
        `${number(intake.never_called)} new leads have no outbound Dialpad call recorded.`, '#lead-to-close'],
      clio.ar_over_90 > 0 && quality(metrics, 'clio') === 'current' && ['Review aged balances',
        `${number(clio.ar_over_90, 'usd2')} in invoices older than 90 days.`, '#cash']
    ].filter(Boolean).slice(0, 3);
    $('growth-actions').innerHTML = items.length ? items.map(([title, evidence, href]) =>
      `<article class="desk-action"><h3><a class="desk-link" href="${href}">${escape(title)} <span aria-hidden="true">↗</span></a></h3>
        <p>${escape(evidence)}</p></article>`).join('') : '<p class="caption">No current alerts from the available sources.</p>';
  }

  function sources(metrics, sheet) {
    const keys = [
      ['gsc', 'Search Console · CSL'], ['gsc_cil', 'Search Console · CIL'], ['gsc_ell', 'Search Console · ELL'],
      ['ga4', 'Google Analytics · CSL'], ['ads', 'Google Ads and Local Services'], ['meta_ads', 'Meta Ads · two accounts'],
      ['lawmatics', 'Lawmatics CRM'], ['intake', 'Lawmatics and Dialpad intake'], ['consultations', 'Lawmatics calendar'],
      ['monthly_consultations', 'Monthly appointments and linked payments'], ['callrail', 'CallRail'], ['clio', 'Clio'],
      ['smith', 'Smith.ai via Lawmatics'], ['qbo', 'QuickBooks']
    ];
    const states = keys.map(([key, label]) => [label, sourceState(metrics, key)]);
    const state = workbookState(sheet);
    const workbookLabel = sheet?.source?.at ? `${displayDate(sheet.source.at, pacific)} PT` : 'No workbook snapshot loaded';
    const make = sheet?.automation?.health?.status;
    states.push(
      ['Operating Scorecard workbook', {label: state, detail: workbookLabel}],
      ['DocuSign via Make', {label: sheet?.docusign?.last_activity ? 'Workbook audit' : 'Unavailable',
        detail: sheet?.docusign?.last_activity ? `Latest recorded activity ${displayDate(sheet.docusign.last_activity)}` : 'No recorded envelope activity'}],
      ['Make scenario health', {label: make === 'current' ? state : 'Unavailable',
        detail: make === 'not_configured' ? 'Direct scenario status is unconfigured' : 'See workflow activity'}],
      ['ChatGPT Ads', {label: 'Workbook tracker', detail: 'Coverage follows recorded rows. Direct reporting is unavailable.'}]
    );
    $('desk-sources').innerHTML = `<ul class="desk-sources">${states.map(([label, state]) =>
      `<li><strong>${escape(label)}</strong><small>${escape(state.label)} · ${escape(state.detail)}</small></li>`).join('')}</ul>`;
  }

  const links = [...document.querySelectorAll('.desk-rail nav a')];
  const markLocation = () => {
    const match = links.find(link => link.hash === location.hash) || (location.hash ? null : links[0]);
    links.forEach(link => link.removeAttribute('aria-current'));
    match?.setAttribute('aria-current', 'location');
  };
  window.addEventListener('hashchange', markLocation);
  markLocation();

  async function render(metrics) {
    cards(metrics);
    accounting(metrics);
    const latest = bookings(metrics);
    const asOf = metrics._meta?.generated_at;
    const stamp = $('desk-updated');
    stamp.textContent = asOf ? `Refreshed ${displayDate(asOf, pacific)} PT` : 'Refresh date unavailable';
    if (Date.now() - Date.parse(asOf) <= 36 * 3600000) stamp.parentElement.dataset.state = 'current';
    let sheet;
    try {
      const response = await fetch('operations/scorecard.json', {cache: 'no-store'});
      if (!response.ok) throw new Error('Workbook data unavailable');
      sheet = await response.json();
      window.CSLMakeActivity?.render(sheet);
    } catch {
      document.querySelector('[data-make-activity]').textContent = 'Workflow activity is unavailable.';
    }
    window.CSLWeekly?.render(metrics, sheet);
    acquisition(metrics, sheet);
    workbookBrief(sheet);
    attention(metrics, sheet, latest);
    sources(metrics, sheet);
    document.body.dataset.deskLoaded = 'true';
  }

  function unavailable() {
    window.CSLWeekly?.render(null);
    $('desk-updated').textContent = 'Metrics unavailable';
    $('desk-booking-summary').textContent = 'Reload to retry.';
    $('desk-workbook-period').textContent = 'Metrics unavailable';
    document.querySelector('[data-make-activity]').textContent = 'Workflow activity is unavailable.';
  }

  window.CSLDesk = {render, unavailable};
})();
