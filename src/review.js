const { read } = require('./read');
const { measure } = require('./measure');
const { findings } = require('./findings');
const { write } = require('./write');

// reports: the "data" list from the API. asOf: the last moment the review covers.
function review(reports, asOf, config) {
  if (!Array.isArray(reports)) throw new Error('Expected a list of reports: the "data" part of the API response.');
  if (!(asOf instanceof Date) || Number.isNaN(asOf.getTime())) throw new Error('The review date is not a date.');
  const { records, leftOut } = read(reports);
  const numbers = measure(records, asOf, config);
  const result = findings(records, numbers, config);
  return { numbers, ...result, leftOut, text: write(numbers, result, leftOut, config) };
}

module.exports = { review };
