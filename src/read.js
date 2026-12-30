// Turns reports from HackerOne's customer API (GET /v1/reports) into small flat records.
// It never reads the vulnerability text, so nothing sensitive can end up in the review.
const STATES = ['new', 'pending-program-review', 'triaged', 'needs-more-info', 'retesting',
  'resolved', 'not-applicable', 'informative', 'duplicate', 'spam'];
const OPEN_AND_VALID = ['triaged', 'retesting'];
const CLOSED = ['resolved', 'not-applicable', 'informative', 'duplicate', 'spam'];
const SEVERITIES = ['critical', 'high', 'medium', 'low', 'none'];

const attributesOf = (relation) => (relation && relation.data && relation.data.attributes) || {};

function toDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function readOne(report) {
  const a = report.attributes || {};
  const related = report.relationships || {};
  if (!report.id) return { problem: 'a report without an id' };
  if (!STATES.includes(a.state)) return { problem: `report ${report.id}: state "${a.state}" is not one the API documents` };

  const record = {
    id: String(report.id),
    state: a.state,
    severity: attributesOf(related.severity).rating || 'none',
    asset: attributesOf(related.structured_scope).asset_identifier || null,
    weakness: attributesOf(related.weakness).name || null,
    submittedAt: toDate(a.submitted_at || a.created_at),
    triagedAt: toDate(a.triaged_at),
    closedAt: toDate(a.closed_at),
    firstResponse: { missAt: toDate(a.timer_first_program_response_miss_at), elapsed: a.timer_first_program_response_elapsed_time ?? null },
    triage: { missAt: toDate(a.timer_report_triage_miss_at), elapsed: a.timer_report_triage_elapsed_time ?? null },
  };
  if (!SEVERITIES.includes(record.severity)) return { problem: `report ${report.id}: severity "${record.severity}" is unknown` };
  if (!record.submittedAt) return { problem: `report ${report.id}: no usable submission date` };
  const dates = [record.triagedAt, record.closedAt, record.firstResponse.missAt, record.triage.missAt];
  if (dates.includes(undefined)) return { problem: `report ${report.id}: a date can't be read` };
  if (OPEN_AND_VALID.includes(record.state) && !record.triagedAt) return { problem: `report ${report.id}: ${record.state}, but without a triage date` };
  if (CLOSED.includes(record.state) && !record.closedAt) return { problem: `report ${report.id}: closed as ${record.state}, but without a date` };
  if (record.closedAt && record.closedAt < record.submittedAt) return { problem: `report ${report.id}: closed before it was submitted` };
  return { record };
}

// Returns the usable records and a list of everything that was left out, with the reason.
function read(reports) {
  const records = [];
  const leftOut = [];
  const seen = new Set();
  for (const report of reports) {
    if (((report && report.attributes) || {}).main_state === 'draft') continue; // not submitted yet
    const { record, problem } = readOne(report || {});
    if (problem) leftOut.push(problem);
    else if (!seen.has(record.id)) { seen.add(record.id); records.push(record); } // the same report can come back on two pages
  }
  return { records, leftOut };
}

module.exports = { read };
