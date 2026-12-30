const test = require('node:test');
const assert = require('node:assert/strict');
const config = require('../src/config');
const { review } = require('../src/review');
const { AS_OF, report, ago } = require('./helpers');

const run = (reports, own = {}) => review(reports, AS_OF, { ...config, ...own });
const many = (n, options) => Array.from({ length: n }, () => report(options));

test('a valid report is open until it is closed', () => {
  const { now, last } = run([report({ submitted: 120 }), report({ state: 'resolved', submitted: 120, closed: 10 })]).numbers;
  assert.equal(last.open, 2);
  assert.equal(now.open, 1);
});

test('a fix waiting for its retest still counts as open', () => {
  assert.equal(run([report({ state: 'retesting' })]).numbers.now.open, 1);
});

test('a report that was never validated is not in the backlog', () => {
  assert.equal(run([report({ state: 'new', triaged: null })]).numbers.now.open, 0);
});

test('the backlog adds up: before, plus new, minus closed', () => {
  const { now, last } = review(require('../data/reports.json').data, AS_OF, config).numbers;
  assert.equal(last.open + now.newlyValid - now.resolved, now.open);
});

test('only resolved reports count as fixed', () => {
  const { now } = run([report({ state: 'resolved', closed: 5 }), report({ state: 'informative', triaged: null, closed: 5 })]).numbers;
  assert.equal(now.resolved, 1);
});

test('fixing slower than new reports arrive gives no end date', () => {
  const result = run([...many(3), report({ state: 'resolved', submitted: 40, closed: 5 })]);
  assert.equal(result.numbers.now.daysToZero, null);
  assert.match(result.text, /never, at this pace/);
});

test('fixing faster than new reports arrive gives an end date', () => {
  const old = many(4, { submitted: 200 });
  const fixed = many(3, { state: 'resolved', submitted: 200, closed: 10 });
  const { now } = run([...old, ...fixed, report()]).numbers;
  // 5 open, 3 fixed and 1 new in 90 days: 2 fewer every 90 days
  assert.equal(now.daysToZero, 225);
});

test('an empty backlog is gone already', () => {
  const result = run([report({ state: 'resolved', closed: 2 })]);
  assert.equal(result.numbers.now.daysToZero, 0);
  assert.match(result.text, /Every valid report is fixed/);
});

test('time to fix runs from submission to resolved', () => {
  assert.equal(run([report({ state: 'resolved', submitted: 60, closed: 20 })]).numbers.now.daysToFix, 40);
});

test('a slow first response misses the target', () => {
  assert.equal(run([report({ first: 2 * 86400 }), report()]).numbers.now.onTarget, 0.5);
});

test('a slow triage misses the target', () => {
  assert.equal(run([report({ triage: 3 * 86400 }), report()]).numbers.now.onTarget, 0.5);
});

test('exactly on the target is on time', () => {
  assert.equal(run([report({ first: 86400, triage: 2 * 86400 })]).numbers.now.onTarget, 1);
});

test('a timer that still runs is missed only when its moment has passed', () => {
  const waiting = { state: 'new', submitted: 5, triaged: null, first: null, triage: null };
  assert.equal(run([report(waiting)]).numbers.now.onTarget, 0);
  assert.equal(run([report({ ...waiting, submitted: 0.2 })]).numbers.now.onTarget, 1);
});

test('reports without a timer are left out of the target number, and the review says so', () => {
  const none = { first: null, triage: null, timer_first_program_response_miss_at: null, timer_report_triage_miss_at: null };
  const result = run([report(none), report()]);
  assert.equal(result.numbers.now.onTarget, 1);
  assert.match(result.text, /without a response timer, so not in the target numbers: 1/);
});

test('the limit depends on severity', () => {
  const at100 = { submitted: 100 };
  const { late } = run([report({ severity: 'critical', ...at100 }), report({ severity: 'high', ...at100 }), report({ severity: 'low', ...at100 })]);
  assert.deepEqual(late.map((r) => r.severity), ['critical']);
});

test('a report on its last allowed day is not late', () => {
  assert.equal(run([report({ severity: 'critical', submitted: 90 })]).late.length, 0);
});

test('late reports come worst first, then oldest first', () => {
  const { late } = run([report({ severity: 'high', submitted: 130 }), report({ severity: 'critical', submitted: 95 }), report({ severity: 'high', submitted: 150 })]);
  assert.deepEqual(late.map((r) => `${r.severity} ${r.daysOpen}`), ['critical 95', 'high 150', 'high 130']);
});

test('three open reports with one weakness on one asset are read as one problem', () => {
  const { actions } = run(many(3));
  assert.match(actions[0].what, /3 of the 3 open reports/);
  assert.equal(actions[0].who, 'Platform team');
});

test('two are not enough', () => {
  assert.equal(run(many(2)).actions.length, 0);
});

test('the same weakness on two assets is two problems', () => {
  assert.equal(run([...many(2), ...many(2, { asset: 'app.example.com' })]).actions.length, 0);
});

test('an asset nobody owns goes to the program owner, and the review says why', () => {
  const { actions } = run(many(3, { asset: 'new.example.com' }));
  assert.match(actions[0].who, /^Security lead \(nobody owns new\.example\.com yet/);
});

test('a late report is not listed in two actions', () => {
  const { actions } = run([...many(3, { severity: 'high', submitted: 130 }), report({ severity: 'critical', submitted: 95, weakness: 'Other' })]);
  const ids = actions.flatMap((a) => a.action.match(/#\d+/g) || []);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, 4);
});

test('a late critical report comes before a bigger group of smaller ones', () => {
  const { actions } = run([...many(4, { severity: 'low' }), report({ severity: 'critical', submitted: 95, weakness: 'Other' })]);
  assert.match(actions[0].what, /^1 high or critical report is past the limit/);
  assert.match(actions[1].what, /^4 of the 5 open reports/);
});

test('late reports are called "other" only when some were already named', () => {
  assert.match(run([report({ severity: 'high', submitted: 130 })]).actions[0].what, /^1 high or critical report is/);
  assert.match(run([...many(3, { severity: 'high', submitted: 130 }), report({ severity: 'high', submitted: 130, weakness: 'Other' })]).actions[1].what, /^1 other high/);
  assert.match(run([...many(3, { severity: 'high', submitted: 130 }), report({ severity: 'critical', submitted: 95, weakness: 'Other' })]).actions[0].what, /^1 high or critical/);
});

test('open reports without an asset are named, because nobody can own them', () => {
  const lost = report();
  lost.relationships.structured_scope = { data: null };
  const result = run([lost]);
  assert.match(result.text, new RegExp(`without an asset.*#${lost.id}`));
});

test('noise is reported when most closed reports on an asset led to no fix', () => {
  const noise = many(5, { state: 'not-applicable', triaged: null, closed: 3, asset: 'www.example.com' });
  assert.match(run(noise).actions[0].what, /5 of 5 reports closed on www\.example\.com/);
  assert.equal(run(noise.slice(1)).actions.length, 0);
});

test('duplicates are not noise: someone found a real problem twice', () => {
  assert.equal(run(many(6, { state: 'duplicate', triaged: null, closed: 3 })).actions.length, 0);
});

test('never more than three actions, and the rest is still mentioned', () => {
  const result = run([
    ...many(3, { severity: 'low' }),
    report({ severity: 'critical', submitted: 95, weakness: 'Other', first: 9e5 }),
    ...many(8, { state: 'spam', severity: 'low', triaged: null, closed: 3, first: 9e5, asset: 'www.example.com' }),
  ]);
  assert.equal(result.actions.length, 3);
  assert.equal(result.more.length, 2);
  assert.match(result.text, /Also seen, for next month/);
});

test('titles, researcher names and vulnerability text never reach the review', () => {
  assert.doesNotMatch(run([...many(4, { severity: 'critical', submitted: 100 })]).text, /secret/i);
});

test('drafts are ignored, because nobody has submitted them', () => {
  assert.equal(run([report({ main_state: 'draft' })]).numbers.now.open, 0);
});

test('a report that comes back twice counts once', () => {
  const same = report();
  assert.equal(run([same, same]).numbers.now.open, 1);
});

test('nothing is dropped in silence', () => {
  const bad = [
    report({ state: 'on-hold' }),
    report({ severity: 'huge' }),
    report({ submitted_at: null, created_at: null }),
    report({ closed_at: '28/12/2026' }),
    report({ state: 'resolved', submitted: 5, closed: 9 }),
    { attributes: { state: 'new' } },
  ];
  const result = run(bad);
  assert.equal(result.leftOut.length, 6);
  assert.match(result.text, /Left out, please check/);
});

test('a valid report without a triage date is listed, not lost from the backlog', () => {
  assert.match(run([report({ triaged: null })]).leftOut[0], /triaged, but without a triage date/);
});

test('a closed report without a closing date is listed, not counted as open', () => {
  const result = run([report({ state: 'resolved' })]);
  assert.equal(result.numbers.now.open, 0);
  assert.match(result.leftOut[0], /closed as resolved, but without a date/);
});

test('a missing severity, asset or weakness does not stop the review', () => {
  const bare = report();
  bare.relationships = {};
  assert.equal(run([bare]).numbers.now.open, 1);
});

test('older exports without submitted_at use created_at', () => {
  assert.equal(run([report({ submitted_at: undefined, created_at: ago(12) })]).numbers.now.submitted, 1);
});

test('a "|" in an asset name does not break the table', () => {
  const { text } = run([report({ severity: 'critical', submitted: 100, asset: 'a|b' })]);
  assert.match(text, /\| a\\\|b \| 100 \| 90 \|/);
});

test('a quiet period with fixes says so instead of showing a rate', () => {
  assert.match(run([report({ state: 'resolved', submitted: 200, closed: 5 })]).text, /1 fixed, no new ones/);
});

test('no reports gives a calm review, not an error', () => {
  const result = run([]);
  assert.match(result.text, /No reports in either period/);
  assert.match(result.text, /no data/);
});

test('a wrong file or date gives a clear error', () => {
  assert.throws(() => run({ errors: [] }), /Expected a list of reports/);
  assert.throws(() => review([], new Date('soon'), config), /not a date/);
});

test('the README quotes the same numbers', () => {
  const root = require('node:path').join(__dirname, '..');
  const read = (name) => require('node:fs').readFileSync(require('node:path').join(root, name), 'utf8');
  const example = read('examples/program-review.md');
  const quoted = read('README.md').split('\n').filter((line) => /^> (\*\*|\| [A-Z])/.test(line)).map((line) => line.slice(2));
  assert.ok(quoted.length >= 5);
  for (const line of quoted) assert.ok(example.includes(line), line);
});

test('the example in the repository is what the tool writes today', () => {
  const example = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'examples', 'program-review.md'), 'utf8');
  assert.equal(review(require('../data/reports.json').data, AS_OF, config).text.trim(), example.trim());
});
