(() => {
  'use strict';
  const section = document.getElementById('automation');
  if (!section) return;

  const count = new Intl.NumberFormat('en-US');
  const date = new Intl.DateTimeFormat('en-US', {dateStyle: 'medium', timeZone: 'UTC'});
  const value = number => Number.isFinite(number) ? count.format(number) : '—';
  const day = iso => iso ? date.format(new Date(iso + 'T00:00:00Z')) : '—';
  const element = (tag, text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  };

  function table(headings, rows) {
    const wrap = document.createElement('div');
    wrap.className = 'table-wrap table-scroll';
    const result = document.createElement('table');
    const head = result.createTHead().insertRow();
    headings.forEach(label => {
      const cell = element('th', label);
      cell.scope = 'col';
      head.append(cell);
    });
    const body = result.createTBody();
    rows.forEach(([label, ...cells]) => {
      const row = body.insertRow();
      const title = element('th', label);
      title.scope = 'row';
      row.append(title, ...cells.map(cell => element('td', value(cell))));
    });
    wrap.append(result);
    return wrap;
  }

  function render(data) {
    const target = section.querySelector('[data-make-activity]');
    const smith = data.automation?.smith || {};
    const fresh = data.source?.status === 'current' && Date.now() - Date.parse(data.source?.at) <= 36 * 3600000;
    const lines = [];
    if (smith.start_date && smith.end_date && smith.last_activity) {
      const period = element('p', `${day(smith.start_date)} to ${day(smith.end_date)} · Latest call ${day(smith.last_activity)}${fresh ? '' : ' · Needs refresh'}`);
      period.className = 'caption';
      lines.push(period);
    }
    const doc = data.docusign || {};
    const intake = data.reports?.intake || {};
    const audit = Object.fromEntries(data.reports?.audit || []);
    lines.push(table(['Make-fed activity', 'Count'], [
      ['Smith.ai inbound calls', smith.calls],
      ['Calls classified as booked by Smith.ai', smith.booked],
      ['Message-only calls', smith.message_only],
      ['Calls classified as declined', smith.declined],
      ['Calls without a booking classification', smith.unclassified],
      ['Calls with recorded practice-fit screening', smith.screened],
      ['Calls with a price objection', smith.price_objection],
      ['Calls requesting free or pro bono service', smith.free_service],
      ['Calls with a fetched transcript', smith.transcript_fetched],
      ['Calls linked to a Lawmatics prospect', smith.linked],
      ...(Number.isFinite(smith.calendar_matched) ? [
        ['Linked through a confirmed Lawmatics calendar association', smith.calendar_matched],
        ['Linked through a newly created Lawmatics prospect', smith.intake_matched],
        ['Linked by a prospect ID already recorded on the call', smith.recorded],
        ['Calls with conflicting candidate prospects', smith.ambiguous],
        ['Calls without enough evidence to match', smith.unmatched],
      ] : []),
    ]));
    const notes = element('p', 'Smith.ai dispositions describe call records. New matches require exact name and phone plus a corroborating Lawmatics calendar association or a newly created prospect. The reports publish aggregate counts. Clio verifies payments.');
    notes.className = 'caption';
    if (smith.match_status === 'unavailable') {
      const unavailable = element('p', 'Lawmatics matching could not refresh. The link count shows IDs recorded on the source calls.');
      unavailable.className = 'caption';
      lines.push(unavailable);
    }
    lines.push(notes, table(['Operational queue', 'Count'], [
      ['Upcoming consultations in Pre-Consult Prep', intake.prep_upcoming],
      ['Missed consultations without an audit record', audit['Missed consults without an audit row']],
      ['Off-calendar consultations pending review', audit['Off-calendar consults pending review']],
      ['Prospects awaiting DocuSign signature · last 60 days', doc.awaiting_signature],
      ['DocuSign and CRM mismatches', audit['DocuSign and CRM mismatches']],
    ]));
    const health = data.automation?.health;
    const heading = element('h3', 'Make workflow health');
    lines.push(heading);
    if (health?.status === 'current') {
      lines.push(table(['Workflow area', 'Active', 'Paused', 'Invalid', 'Incomplete runs'],
        health.groups || []));
    } else {
      const status = element('p', health?.status === 'unavailable'
        ? 'The Make API status check could not refresh.' : 'Make workflow health is awaiting API access.');
      status.className = 'caption';
      lines.push(status);
    }
    target.replaceChildren(...lines);
  }

  window.CSLMakeActivity = {render};
  if (section.dataset.scorecardUrl) {
    fetch(section.dataset.scorecardUrl, {cache: 'no-store'})
      .then(response => {
        if (!response.ok) throw new Error('Scorecard unavailable');
        return response.json();
      })
      .then(render)
      .catch(() => {
        section.querySelector('[data-make-activity]').textContent = 'Make activity is unavailable.';
      });
  }
})();
