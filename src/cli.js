// npm run review                                 the made-up program in data/reports.json
// npm run review -- my-reports.json              your own export, up to now
// npm run review -- my-reports.json 2027-01-31   your own export, up to that day
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const { review } = require('./review');

const [file, date] = process.argv.slice(2);
const demo = path.join(__dirname, '..', 'data', 'reports.json');
const day = date || (file ? null : '2026-12-28'); // the made-up reports end on that day
try {
  const json = JSON.parse(fs.readFileSync(file || demo, 'utf8').replace(/^\uFEFF/, ''));
  console.log(review(json.data || json, day ? new Date(`${day}T23:59:59Z`) : new Date(), config).text);
} catch (error) {
  console.error(`Could not write the review: ${error.message}`);
  process.exitCode = 1;
}
