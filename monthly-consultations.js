(() => {
  'use strict';
  const month = new Intl.DateTimeFormat('en-US', {month: 'short', year: 'numeric', timeZone: 'UTC'});
  const day = new Intl.DateTimeFormat('en-US', {dateStyle: 'medium', timeZone: 'UTC'});
  const metric = value => Number.isFinite(value) ? CSLData.FMT.int(value) : '—';
  const rate = (paid, kept) => kept > 0 && Number.isFinite(paid) ? CSLData.FMT.pct1(paid / kept) : '—';
  const cell = (tag, text) => {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  };

  function render(metrics) {
    const section = document.getElementById('monthly-bookings');
    if (!section) return;
    const status = section.querySelector('[data-calendar-status]');
    const report = metrics.monthly_consultations;
    const source = CSLData.sourceState(metrics, 'monthly_consultations');
    if (source.status === 'unavailable' || !report?.months?.length) {
      status.textContent = 'The monthly calendar report is unavailable.';
      return;
    }
    const asOf = day.format(new Date(report.as_of + 'T00:00:00Z'));
    status.textContent = `As of ${asOf}${source.status === 'stale' ? ' · Needs refresh' : ''}`;
    const table = document.createElement('table');
    const heading = table.createTHead().insertRow();
    for (const label of ['Scheduled month', 'Bookings', 'Kept', 'Paid within 30 days', 'Kept to paid (30 days)',
      'Paid within 90 days', 'Kept to paid (90 days)',
      'Canceled', 'Recorded not kept', 'Attendance unconfirmed', 'Upcoming']) {
      const header = cell('th', label);
      header.scope = 'col';
      heading.append(header);
    }
    const body = table.createTBody();
    for (const row of report.months.slice().reverse()) {
      const line = body.insertRow();
      const period = cell('th', month.format(new Date(row.month + '-01T00:00:00Z')));
      period.scope = 'row';
      line.append(period, ...[metric(row.booked), metric(row.kept), metric(row.paid), rate(row.kept_and_paid, row.kept),
        metric(row.paid_90d), rate(row.kept_and_paid_90d, row.kept),
        metric(row.canceled), metric(row.no_show), metric(row.unconfirmed), metric(row.upcoming)].map(text => cell('td', text)));
    }
    section.querySelector('[data-calendar-months]').replaceChildren(table);
  }

  window.CSLConsultations = {render};
})();
