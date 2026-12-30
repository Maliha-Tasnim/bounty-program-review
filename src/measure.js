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
