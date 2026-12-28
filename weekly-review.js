/* Shared complete-period comparison for the Command Desk and Operating Scorecard. */
(() => {
  'use strict';

  const section = document.getElementById('weekly-review');
  if (!section) return;
  const {FMT, sourceState} = CSLData;
  const date = new Intl.DateTimeFormat('en-US', {month:'short', day:'numeric', timeZone:'UTC'});
  const day = value => date.format(new Date(value + 'T00:00:00Z'));
  const span = (start, end) => start && end && start <= end ? `${day(start)}–${day(end)}` : 'No completed days';
  const show = (value, format = 'int') => Number.isFinite(value) ? FMT[format](value) : '—';
  const decimal = value => Number.isFinite(value) ? value.toLocaleString('en-US', {maximumFractionDigits: 2}) : '—';
  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const periods = [['prior_week', 'Previous week'], ['week', 'Last week'], ['last_30', 'Last 30 days'], ['month', 'Month to date']];
  const ratio = (first, second) => Number.isFinite(first) && second > 0 ? first / second : null;
  const plus = (first, second) => Number.isFinite(first) && Number.isFinite(second) ? first + second : null;

  function render(metrics, workbook) {
    const target = section.querySelector('[data-weekly-table]');
    const dates = metrics?._meta?.review_windows;
    if (!dates) {
      section.querySelector('[data-weekly-status]').textContent = 'Waiting for the next daily refresh to calculate complete periods.';
      return;
    }
    const state = key => sourceState(metrics, key).status;
    const available = key => state(key) === 'unavailable' ? null : metrics[key];
    const operation = (source, get, format) => periods.map(([key]) => {
      const row = available(source)?.periods?.[key];
      const [start, end] = dates[key];
      if (!row || row.start_date !== start || row.end_date !== end || start > end) return ['—'];
      return [show(get(row), format), state(source) === 'stale' ? 'Needs refresh' : ''];
    });

    function platform(source, details, getValues, format) {
      return periods.map(([key]) => {
        const [wantedStart, wantedEnd] = dates[key];
        if (!details?.start_date || !details?.end_date || !Array.isArray(details.daily)) return ['—'];
        const start = wantedStart < details.start_date ? details.start_date : wantedStart;
        const end = wantedEnd > details.end_date ? details.end_date : wantedEnd;
        if (start > end) return ['—'];
        const rows = details.daily.filter(row => start <= row.date && row.date <= end);
        const coverage = start !== wantedStart || end !== wantedEnd ? span(start, end) : '';
        return [format(getValues(rows)), [coverage, state(source) === 'stale' ? 'Needs refresh' : ''].filter(Boolean).join(' · ')];
      });
    }
    const sum = (rows, field) => rows.reduce((total, row) => total + (row[field] || 0), 0);
    const total = (source, field, format = 'int') => platform(source, available(source), rows => sum(rows, field), value => show(value, format));
    const ads = available('ads');
    const meta = available('meta_ads');
    const localDetails = Object.values(ads?.lsa || {}).map(account => account.daily_detail);
    const local = localDetails.length && localDetails.every(item => item?.start_date && item?.end_date) ? {
      start_date: localDetails.map(item => item.start_date).sort().at(-1),
      end_date: localDetails.map(item => item.end_date).sort()[0],
      daily: localDetails.flatMap(item => item.daily)
    } : null;
    const metaDetail = meta?.accounts?.length && meta.accounts.every(account => Array.isArray(account.daily))
      ? {...meta, daily: meta.accounts.flatMap(account => account.daily)} : null;
    const media = (source, data, channel, events) => platform(source, data, rows => {
      const selected = channel ? rows.filter(row => row.channel === channel) : rows;
      return [sum(selected, 'spend'), sum(selected, events)];
    }, ([spend, events]) => `${show(spend, 'usd2')} / ${decimal(events)}`);
    const showRate = row => ratio(row.kept, row.booked - row.canceled);
    const definitions = [
      ['Intake and sales', [
        ['New intake leads · Lawmatics', operation('intake', row => row.leads)],
        ['Recorded outbound Dialpad within 24h', operation('intake', row => ratio(row.called_within_24h, row.leads), 'pct1')],
        ['Tracked calls and forms · CallRail', operation('callrail', row => plus(row.calls, row.forms))],
        ['CallRail call answer rate', operation('callrail', row => ratio(row.answered, row.calls), 'pct1')],
        ['Calendar consultations · scheduled date', operation('monthly_consultations', row => row.booked)],
        ['Confirmed kept', operation('monthly_consultations', row => row.kept)],
        ['Confirmed kept / uncanceled', operation('monthly_consultations', showRate, 'pct1')],
        ['Canceled', operation('monthly_consultations', row => row.canceled)],
        ['Attendance unconfirmed', operation('monthly_consultations', row => row.unconfirmed)],
        ['Linked paid sales within 30 days', operation('monthly_consultations', row => row.paid)],
        ['Linked paid sales within 90 days', operation('monthly_consultations', row => row.paid_90d)],
      ]],
      ['Collections and matter delivery', [
        ['Applied collections · Clio', operation('clio', row => row.collections, 'usd2')],
        ['$999 assessment allocations', operation('clio', row => row.assessments)],
        ['Matters receiving a first payment', operation('clio', row => row.first_payers)],
        ['Matters opened', operation('clio', row => row.opened)],
        ['Matters closed', operation('clio', row => row.closed)]
      ]],
      ['Marketing', [
        ['CSL organic search clicks', total('gsc', 'clicks')],
        ['CIL organic search clicks', total('gsc_cil', 'clicks')],
        ['ELL organic search clicks', total('gsc_ell', 'clicks')],
        ['CSL recorded GA4 sessions', total('ga4', 'sessions')],
        ['CSL recorded GA4 page views', total('ga4', 'page_views')],
        ['Google Search · spend / conversions', media('ads', ads?.daily_detail, 'SEARCH', 'conversions')],
        ['Local Services · connected accounts only · spend / conversions', media('ads', local, null, 'conversions')],
        ['YouTube · spend / conversions', media('ads', ads?.daily_detail, 'VIDEO', 'conversions')],
        ['Meta · spend / reported leads', media('meta_ads', metaDetail, null, 'leads')]
      ]]
    ];
    const table = el('table');
    const heading = table.createTHead().insertRow();
    heading.append(el('th', 'Measure'));
    for (const [key, label] of periods) {
      const cell = el('th', label);
      cell.scope = 'col';
      cell.append(el('small', span(...dates[key])));
      heading.append(cell);
    }
    for (const [title, rows] of definitions) {
      const body = table.createTBody();
      const category = el('th', title);
      category.scope = 'rowgroup';
      category.colSpan = periods.length + 1;
      body.insertRow().append(category);
      for (const [label, values] of rows) {
        const row = body.insertRow();
        const metric = el('th', label);
        metric.scope = 'row';
        row.append(metric);
        for (const [value, note] of values) {
          const cell = el('td', value);
          if (note) cell.append(el('small', note));
          row.append(cell);
        }
      }
    }
    const scroll = el('div', null, 'weekly-table');
    scroll.tabIndex = 0;
    scroll.setAttribute('aria-label', 'Weekly operating metrics and reporting periods');
    scroll.append(table);
    target.replaceChildren(scroll);
    const marketing = workbook?.reports?.marketing;
    const localSpend = marketing?.sources?.find(([name]) => name === 'Google LSA')?.[1];
    if (Number.isFinite(localSpend) && workbook.period?.start && workbook.period?.end) {
      const coverage = local ? `Daily Local Services data covers ${localDetails.length} connected ${localDetails.length === 1 ? 'account' : 'accounts'}.`
        : 'Daily Local Services data is unavailable.';
      const note = el('p', `${coverage} The workbook reports ${show(localSpend, 'usd2')} across Local Services accounts for ${span(workbook.period.start, workbook.period.end)}. `, 'caption');
      const link = el('a', 'View spend by account');
      link.href = document.getElementById('workbook-marketing') ? '#workbook-marketing' : 'operations/#workbook-marketing';
      note.append(link);
      target.append(note);
    }
    section.querySelector('[data-weekly-status]').textContent =
      'Pacific calendar dates for operations. Marketing dates follow each platform. A date under a result indicates a shorter reporting window.';

    const calendar = available('consultations') || {};
    const clio = available('clio') || {};
    const sheetAt = Date.parse(workbook?.source?.at);
    const worksheetCurrent = workbook?.source?.kind === 'google_sheets' && workbook.source.status === 'current' &&
      Date.now() - sheetAt < 36 * 3600000;
    const openSignatures = worksheetCurrent ? workbook.docusign?.awaiting_signature : null;
    const missedAttendance = available('monthly_consultations')?.periods?.week?.unconfirmed;
    const unanswered = Object.values(ads?.lsa || {}).map(account => account.responsiveness?.no_reply);
    const lsaQueue = unanswered.length && unanswered.every(Number.isFinite)
      ? unanswered.reduce((total, count) => total + count, 0) : null;
    const pageViews = available('ga4')?.page_views;
    const priorities = [
      ['Move agreements to verified payment', Number.isFinite(openSignatures)
        ? `${show(openSignatures)} prospects await signature. Assign a next action and reconcile each signed assessment against Clio.`
        : 'Assign a next action to each eligible unsigned agreement and reconcile signed assessments against Clio.'],
      ['Close gaps in intake follow-up', [
        Number.isFinite(missedAttendance) ? `${show(missedAttendance)} last-week bookings have unconfirmed attendance.` : '',
        Number.isFinite(lsaQueue) ? `${show(lsaQueue)} Local Services messages in its response window have no logged reply.` : '',
        'Record each outcome and assign unreturned inquiries.'
      ].filter(Boolean).join(' ')],
      ['Tie acquisition spend to paid matters', pageViews === 0
        ? 'GA4 recorded zero page views. Verify a page load and form submission, then carry campaign identifiers through to the Clio receipt.'
        : 'Verify the source and campaign on a test lead, then trace it to the Clio receipt before scaling a channel.']
    ];
    section.querySelector('[data-weekly-priorities]').replaceChildren(...priorities.map(([label, action]) => {
      const item = el('li');
      item.append(el('strong', label), document.createTextNode(` — ${action}`));
      return item;
    }));
    const pace = [
      ['Upcoming consultations', calendar.next_7_days_uncanceled,
        calendar.upcoming_start_date ? span(calendar.upcoming_start_date, calendar.upcoming_end_date) : 'Lawmatics'],
      ['Awaiting signature', openSignatures, 'DocuSign via Make · 60-day audit'],
      ['Outstanding invoices', clio.ar_total, 'Clio snapshot', 'usd2']
    ];
    section.querySelector('[data-weekly-outlook]').replaceChildren(...pace.map(([label, value, basis, format]) => {
      const card = el('div');
      card.append(el('span', label), el('strong', show(value, format)), el('small', basis));
      return card;
    }));
  }

  window.CSLWeekly = {render};
})();
