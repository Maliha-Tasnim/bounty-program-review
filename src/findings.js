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
