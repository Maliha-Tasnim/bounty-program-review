// Built by automation/build.js from src/. Change src/ and run "npm run build", not this file.
// Paste it into a HackerOne custom automation with a monthly schedule.
// It reads reports and emails the review to one member of your organization. It changes nothing.
const modules = {};
const loaded = {};
const load = (name) => {
  if (!loaded[name]) { loaded[name] = { exports: {} }; modules[name](loaded[name], load); }
  return loaded[name].exports;
};

modules['./config'] = (module, require) => {
// Everything a program owner may want to change sits here.
module.exports = {
  program: 'example-parcel',
  periodDays: 90,

  // HackerOne's recommended response targets, in business days. If the program has its own, put those here.
  // https://docs.hackerone.com/en/articles/8505145-response-target-metrics
  targets: { firstResponseDays: 1, triageDays: 2 },

  // The longest a valid report should stay open, in calendar days. The numbers are the upper limits in
  // HackerOne's Bug Bounty Maturity Framework (Competitive tier, "Remediation Timelines").
  // https://docs.hackerone.com/en/articles/14048481-bug-bounty-maturity-framework
  fixWithinDays: { critical: 90, high: 120, medium: 180, low: 180, none: 180 },

  // "The goal for a healthy program is 15% or higher": high and critical reports as a share of all submissions.
  // https://docs.hackerone.com/en/articles/10131438-home
  highShareGoal: 0.15,

  // Who fixes what. An asset without a name here is reported as having no owner.
  owners: {
    'api.example.com': 'Platform team',
    'app.example.com': 'Web team',
    'www.example.com': 'Marketing',
  },
  programOwner: 'Security lead',

  // Used by the automation only. HackerOne sends email to members of your own organization, nobody else.
  sendTo: 'security-lead@example.com',
};
};

modules['./read'] = (module, require) => {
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
};

modules['./measure'] = (module, require) => {
// The numbers. Each one follows a definition in HackerOne's public Help Center, linked in the README.
const DAY = 24 * 60 * 60 * 1000;
const NOISE = ['not-applicable', 'informative', 'spam'];
const SERIOUS = ['critical', 'high'];

const between = (date, from, to) => Boolean(date) && date > from && date <= to;
const daysBetween = (from, to) => (to - from) / DAY;
const mean = (numbers) => (numbers.length ? numbers.reduce((a, b) => a + b, 0) / numbers.length : null);
const share = (part, whole) => (whole ? part / whole : null);

// Valid and not fixed yet on that day. A fix waiting for its retest still counts as open.
const openOn = (r, day) => Boolean(r.triagedAt) && r.triagedAt <= day && !(r.closedAt && r.closedAt <= day);

// The API's own timers skip weekends and pause while the program waits for the researcher.
// true = missed, false = met or still in time, null = the API has no timer for this report.
function missed(timer, targetDays, asOf) {
  if (timer.elapsed !== null) return timer.elapsed > targetDays * 24 * 60 * 60;
  if (timer.missAt) return timer.missAt < asOf;
  return null;
}

function measurePeriod(records, from, to, config) {
  const submitted = records.filter((r) => between(r.submittedAt, from, to));
  const newlyValid = records.filter((r) => between(r.triagedAt, from, to));
  const resolved = records.filter((r) => r.state === 'resolved' && between(r.closedAt, from, to));
  const open = records.filter((r) => openOn(r, to));

  const timed = submitted
    .map((r) => [missed(r.firstResponse, config.targets.firstResponseDays, to), missed(r.triage, config.targets.triageDays, to)])
    .filter((answers) => answers.some((answer) => answer !== null));
  const onTarget = timed.filter((answers) => !answers.includes(true));

  const gainPerDay = (resolved.length - newlyValid.length) / config.periodDays;
  return {
    submitted: submitted.length,
    newlyValid: newlyValid.length,
    resolved: resolved.length,
    open: open.length,
    onTarget: share(onTarget.length, timed.length),
    withoutTimer: submitted.length - timed.length,
    remediationRate: share(resolved.length, newlyValid.length),
    daysToFix: mean(resolved.map((r) => daysBetween(r.submittedAt, r.closedAt))),
    daysToZero: open.length === 0 ? 0 : gainPerDay > 0 ? Math.round(open.length / gainPerDay) : null,
    highShare: share(submitted.filter((r) => SERIOUS.includes(r.severity)).length, submitted.length),
  };
}

function measure(records, asOf, config) {
  const start = new Date(asOf - config.periodDays * DAY);
  const before = new Date(start - config.periodDays * DAY);
  return { now: measurePeriod(records, start, asOf, config), last: measurePeriod(records, before, start, config), start, asOf };
}

module.exports = { measure, openOn, between, daysBetween, share, NOISE, SERIOUS };
};

modules['./findings'] = (module, require) => {
// What the numbers mean, and what to do about it. Three actions at most, the most urgent first:
// a late critical report, then a late high one, then everything else in the order below.
const { openOn, between, daysBetween, NOISE, SERIOUS } = require('./measure');

const ORDER = ['critical', 'high', 'medium', 'low', 'none'];
const worstFirst = (a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity) || a.submittedAt - b.submittedAt;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const list = (ids) => ids.map((id) => `#${id}`).join(', ');

function groupBy(items, keyOf) {
  const groups = new Map();
  for (const item of items) groups.set(keyOf(item), [...(groups.get(keyOf(item)) || []), item]);
  return [...groups.values()].sort((a, b) => b.length - a.length);
}

// Valid reports that have been open longer than the limit for their severity.
function overdue(records, asOf, config) {
  return records
    .filter((r) => openOn(r, asOf))
    .map((r) => ({ ...r, daysOpen: Math.floor(daysBetween(r.submittedAt, asOf)), limit: config.fixWithinDays[r.severity] }))
    .filter((r) => r.daysOpen > r.limit)
    .sort(worstFirst);
}

function findings(records, numbers, config) {
  const { now, asOf, start } = numbers;
  const owner = (asset) => config.owners[asset] || null;
  const found = [];

  const late = overdue(records, asOf, config);
  const seriousLate = late.filter((r) => SERIOUS.includes(r.severity));
  const urgency = (reports) => Math.min(...reports.map((r) => (seriousLate.some((s) => s.id === r.id) ? ORDER.indexOf(r.severity) : ORDER.length)));

  // Several open reports with one weakness on one asset often share a cause.
  const cluster = groupBy(records.filter((r) => openOn(r, asOf) && r.asset && r.weakness), (r) => `${r.asset} ${r.weakness}`)
    .find((group) => group.length >= 3)?.sort(worstFirst);
  if (cluster) {
    const { asset, weakness } = cluster[0];
    const lateHere = cluster.filter((r) => seriousLate.some((s) => s.id === r.id));
    found.push({
      urgency: urgency(cluster),
      what: `${cluster.length} of the ${now.open} open reports are "${weakness}" on ${asset}${lateHere.length ? `, and ${lateHere.length} of them ${lateHere.length === 1 ? 'is' : 'are'} past the limit` : ''}.`,
      action: `Check whether one fix closes them all: ${list(cluster.map((r) => r.id))}.`,
      who: owner(asset) || `${config.programOwner} (nobody owns ${asset} yet, so agree on that first)`,
    });
  }

  const others = seriousLate.filter((r) => !cluster || !cluster.some((c) => c.id === r.id));
  if (others.length) {
    const alreadyNamed = others.length < seriousLate.length && urgency(cluster) <= urgency(others);
    found.push({
      urgency: urgency(others),
      what: `${plural(others.length, alreadyNamed ? 'other high or critical report' : 'high or critical report')} ${others.length === 1 ? 'is' : 'are'} past the limit.`,
      action: `${others.length === 1 ? 'Set a date for it' : 'Set a date for each'}, or write down why it needs longer: ${list(others.map((r) => r.id))}.`,
      who: [...new Set(others.map((r) => owner(r.asset) || config.programOwner))].join(', '),
    });
  }

  const noisy = groupBy(records.filter((r) => r.asset && between(r.closedAt, start, asOf)), (r) => r.asset)
    .map((group) => ({ asset: group[0].asset, all: group.length, noise: group.filter((r) => NOISE.includes(r.state)).length }))
    .filter((g) => g.all >= 5 && g.noise / g.all > 0.5)
    .sort((a, b) => b.noise - a.noise)[0];
  if (noisy) {
    found.push({
      what: `${noisy.noise} of ${noisy.all} reports closed on ${noisy.asset} led to no fix (not applicable, informative or spam).`,
      action: `Read those reports together, then make the scope text for ${noisy.asset} clearer.`,
      who: config.programOwner,
    });
  }

  if (now.onTarget !== null && now.onTarget < 0.9) {
    found.push({
      what: `Only ${Math.round(now.onTarget * 100)}% of new reports met both response targets.`,
      action: 'Look at which weekdays and assets the misses fall on, then change who is on duty.',
      who: config.programOwner,
    });
  }
  if (now.highShare !== null && now.submitted >= 10 && now.highShare < config.highShareGoal) {
    found.push({
      what: `${Math.round(now.highShare * 100)}% of submissions were high or critical. The goal is ${config.highShareGoal * 100}%.`,
      action: 'Compare the bounty table with similar programs and check whether the scope is still interesting.',
      who: config.programOwner,
    });
  }
  const rank = (f) => f.urgency ?? ORDER.length;
  found.sort((a, b) => rank(a) - rank(b)); // the rest keeps its order
  const withoutAsset = records.filter((r) => openOn(r, asOf) && !r.asset).map((r) => r.id);
  return { actions: found.slice(0, 3), more: found.slice(3).map((f) => f.what), late, withoutAsset };
}

module.exports = { findings, overdue };
};

modules['./write'] = (module, require) => {
// Writes the review as Markdown. Report numbers only: no titles, no researcher names, no vulnerability details.
const day = (date) => date.toISOString().slice(0, 10);
const percent = (n) => (n === null ? 'no data' : `${Math.round(n * 100)}%`);
const days = (n) => (n === null ? 'no data' : `${Math.round(n)} days`);
const cell = (text) => String(text).replace(/\|/g, '\\|'); // a "|" in an asset name would break the table
const per100 = (p) => (p.remediationRate === null ? `${p.resolved} fixed, no new ones` : Math.round(p.remediationRate * 100));
const toZero = (p) => (p.daysToZero === null ? 'never, at this pace' : String(p.daysToZero));

// One sentence a security lead can repeat to their boss.
function headline({ now, last }) {
  if (!last.submitted && !now.submitted) return 'No reports in either period.';
  if (now.open === 0) return 'Every valid report is fixed.';
  const faster = now.daysToFix !== null && last.daysToFix !== null && now.daysToFix < last.daysToFix;
  const change = now.open - last.open;
  if (change > 0 && faster) return `Fixes are faster (${days(now.daysToFix)}, down from ${Math.round(last.daysToFix)}), but the backlog still grew from ${last.open} to ${now.open}.`;
  if (change > 0) return `The backlog of valid reports grew from ${last.open} to ${now.open}.`;
  if (change < 0) return `The backlog of valid reports fell from ${last.open} to ${now.open}.`;
  return `The backlog of valid reports stayed at ${now.open}.`;
}

function write(numbers, { actions, more, late, withoutAsset }, leftOut, config) {
  const { now, last, start, asOf } = numbers;
  const rows = [
    ['Valid reports fixed', now.resolved, last.resolved, 'Rising'],
    ['Average time to fix', days(now.daysToFix), days(last.daysToFix), 'Falling'],
    ['Fixed for every 100 new valid reports', per100(now), per100(last), 'Over 100'],
    ['Open valid reports', now.open, last.open, 'Falling'],
    ['Days until the backlog is gone', toZero(now), toZero(last), 'Falling'],
    ['New reports that met both response targets', percent(now.onTarget), percent(last.onTarget), '90% or more'],
    ['High and critical share of submissions', percent(now.highShare), percent(last.highShare), `${config.highShareGoal * 100}% or more`],
  ];
  const out = [
    `# ${config.program}: program review`,
    '',
    `${day(start)} to ${day(asOf)}, compared with the ${config.periodDays} days before.`,
    '',
    `**${headline(numbers)}**`,
    '',
    '| | Now | Before | Healthy |',
    '|---|---|---|---|',
    ...rows.map((row) => `| ${row.join(' | ')} |`),
    '',
    '## What to do next',
    '',
  ];
  if (!actions.length) out.push('Nothing stands out. Keep going.', '');
  actions.forEach((a, i) => out.push(`${i + 1}. ${a.what} ${a.action} Who: ${a.who}.`));
  if (actions.length) out.push('');
  if (more.length) out.push('Also seen, for next month:', '', ...more.map((m) => `- ${m}`), '');
  if (late.length) {
    out.push('## Open past the limit', '', '| Report | Severity | Asset | Days open | Limit |', '|---|---|---|---|---|');
    late.forEach((r) => out.push(`| #${r.id} | ${r.severity} | ${cell(r.asset || 'not set')} | ${r.daysOpen} | ${r.limit} |`));
    out.push('');
  }
  if (now.withoutTimer) out.push(`New reports without a response timer, so not in the target numbers: ${now.withoutTimer}.`, '');
  if (withoutAsset.length) out.push(`Open reports without an asset, so nobody can own them yet: ${withoutAsset.map((id) => `#${id}`).join(', ')}.`, '');
  if (leftOut.length) out.push('Left out, please check:', '', ...leftOut.map((l) => `- ${l}`), '');
  out.push('This page says where open bugs are. Send it only to people who fix them.', '');
  return out.join('\n');
}

module.exports = { write, headline };
};

modules['./review'] = (module, require) => {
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
};

const PAGE_SIZE = 100;
const MAX_PAGES = 100; // An automation may run for 5 minutes. Stop with an error instead of reviewing half a program.

async function allReports(apiGet, program) {
  const reports = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const answer = await apiGet(`/reports?filter[program][]=${encodeURIComponent(program)}&page[size]=${PAGE_SIZE}&page[number]=${page}`);
    if (!answer || !Array.isArray(answer.data)) throw new Error(`Page ${page} of the reports did not arrive. No review sent.`);
    reports.push(...answer.data);
    if (answer.data.length < PAGE_SIZE) return reports;
  }
  throw new Error(`More than ${MAX_PAGES * PAGE_SIZE} reports. No review sent.`);
}

exports.run = async ({ apiGet, apiPost }) => {
  const config = load('./config');
  const now = new Date();
  const reports = await allReports(apiGet, config.program);
  const { numbers, text } = load('./review').review(reports, now, config);
  const attributes = { email: config.sendTo, subject: `Program review: ${config.program}`, markdown_content: text };
  await apiPost('/email', { data: { type: 'email-message', attributes } });
  return { comment: load('./write').headline(numbers).slice(0, 255) };
};
