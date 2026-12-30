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
