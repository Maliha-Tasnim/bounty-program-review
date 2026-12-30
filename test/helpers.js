// Builds one report in the API's shape. Days are counted back from the review date.
const AS_OF = new Date('2026-12-28T23:59:59Z');
const DAY = 24 * 60 * 60 * 1000;
const ago = (days) => new Date(AS_OF - days * DAY).toISOString();
let id = 1;

function report({ state = 'triaged', severity = 'medium', asset = 'api.example.com', weakness = 'Information Disclosure',
  submitted = 30, triaged = submitted - 1, closed = null, first = 3600, triage = 86400, ...attributes } = {}) {
  return {
    id: String(id++),
    type: 'report',
    attributes: {
      state,
      title: 'Secret title',
      vulnerability_information: 'Secret steps to reproduce',
      created_at: ago(submitted),
      submitted_at: ago(submitted),
      triaged_at: triaged === null ? null : ago(triaged),
      closed_at: closed === null ? null : ago(closed),
      timer_first_program_response_miss_at: ago(submitted - 1),
      timer_first_program_response_elapsed_time: first,
      timer_report_triage_miss_at: ago(submitted - 2),
      timer_report_triage_elapsed_time: triage,
      ...attributes,
    },
    relationships: {
      reporter: { data: { attributes: { username: 'secret-researcher' } } },
      severity: { data: { attributes: { rating: severity } } },
      weakness: { data: { attributes: { name: weakness } } },
      structured_scope: { data: { attributes: { asset_identifier: asset } } },
    },
  };
}

module.exports = { AS_OF, report, ago };
