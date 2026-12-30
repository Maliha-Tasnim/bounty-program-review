// Writes data/reports.json: a made-up program in the same shape as HackerOne's customer API.
// The numbers are drawn with a fixed seed, so everyone gets the same file.
const fs = require('node:fs');
const path = require('node:path');

const DAY = 24 * 60 * 60 * 1000;
const END = Date.parse('2026-12-28T23:59:59Z');
let seed = 20261228;
function random() { // mulberry32
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (from, to) => from + random() * (to - from);
const iso = (time) => new Date(time).toISOString();

const reports = [];
let nextId = 2900101;

// daysAgo: when it was submitted. fixedAfter: days until it was closed, null while it is open.
function add({ asset, weakness, severity, state, daysAgo, fixedAfter = null, slow = false, triaged = false }) {
  const submitted = END - daysAgo * DAY;
  const responded = slow ? pick(1.4, 2.6) : pick(0.1, 0.9);
  const validated = slow ? pick(2.6, 4) : pick(1, 1.9);
  const isTriaged = triaged || ['triaged', 'retesting', 'resolved'].includes(state);
  const closed = fixedAfter === null ? null : submitted + fixedAfter * DAY;
  const seconds = (n) => Math.round(n * 24 * 60 * 60);
  reports.push({
    id: String(nextId++),
    type: 'report',
    attributes: {
      title: 'Made-up report',
      main_state: closed ? 'closed' : 'open',
      state,
      created_at: iso(submitted),
      submitted_at: iso(submitted),
      vulnerability_information: 'Made-up text. The review never reads this field.',
      triaged_at: isTriaged ? iso(submitted + validated * DAY) : null,
      closed_at: closed ? iso(closed) : null,
      timer_first_program_response_miss_at: iso(submitted + DAY),
      timer_first_program_response_elapsed_time: seconds(responded),
      timer_report_triage_miss_at: iso(submitted + 2 * DAY),
      timer_report_triage_elapsed_time: isTriaged ? seconds(validated) : seconds(Math.min(validated, 1.5)),
    },
    relationships: {
      program: { data: { id: '4242', type: 'program', attributes: { handle: 'example-parcel' } } },
      severity: { data: { id: String(nextId), type: 'severity', attributes: { rating: severity } } },
      weakness: { data: { id: '1', type: 'weakness', attributes: { name: weakness } } },
      structured_scope: { data: { id: '1', type: 'structured-scope', attributes: { asset_type: 'URL', asset_identifier: asset } } },
    },
  });
}

const API = 'api.example.com';
const APP = 'app.example.com';
const WWW = 'www.example.com';
const PARTNERS = 'partners.example.com';
const ACCESS = 'Improper Access Control - Generic';
const XSS = 'Cross-site Scripting (XSS) - Stored';
const LEAK = 'Information Disclosure';
const IDOR = 'Insecure Direct Object Reference (IDOR)';
const REDIRECT = 'Open Redirect';

// The five reports that share one cause, on an asset nobody owns.
[['critical', 104], ['high', 131], ['high', 127], ['medium', 62], ['medium', 33]]
  .forEach(([severity, daysAgo]) => add({ asset: PARTNERS, weakness: ACCESS, severity, state: 'triaged', daysAgo }));

// One old high report on the API, and the rest of today's backlog.
add({ asset: API, weakness: IDOR, severity: 'high', state: 'triaged', daysAgo: 139 });
[[API, LEAK, 'medium', 88], [API, IDOR, 'medium', 71], [APP, XSS, 'medium', 80], [APP, XSS, 'medium', 55], [APP, LEAK, 'low', 120],
  [APP, REDIRECT, 'low', 97], [API, LEAK, 'low', 64], [APP, IDOR, 'high', 21], [API, ACCESS, 'high', 12], [APP, LEAK, 'medium', 30],
  [API, IDOR, 'medium', 19], [APP, XSS, 'low', 9], [WWW, REDIRECT, 'low', 44], [WWW, XSS, 'medium', 26], [APP, REDIRECT, 'low', 50],
  [API, LEAK, 'medium', 40], [APP, ACCESS, 'medium', 15]]
  .forEach(([asset, weakness, severity, daysAgo]) => add({ asset, weakness, severity, state: 'triaged', daysAgo }));
add({ asset: APP, weakness: XSS, severity: 'high', state: 'retesting', daysAgo: 36 });

// Fixed in the last 90 days: quicker than before.
const SEVERITIES = ['critical', 'high', 'high', 'medium', 'medium', 'medium', 'medium', 'low', 'low', 'medium'];
for (let i = 0; i < 17; i++) {
  const fixedAfter = pick(22, 66);
  add({ asset: [API, APP][i % 2], weakness: [IDOR, XSS, LEAK][i % 3], severity: SEVERITIES[i % 10], state: 'resolved', daysAgo: fixedAfter + pick(2, 86), fixedAfter });
}
// Fixed in the 90 days before that: slower.
for (let i = 0; i < 16; i++) {
  const fixedAfter = pick(45, 105);
  add({ asset: [APP, API][i % 2], weakness: [XSS, LEAK, IDOR][i % 3], severity: SEVERITIES[(i + 3) % 10], state: 'resolved', daysAgo: fixedAfter + pick(92, 176), fixedAfter });
}

// Two real fixes on the marketing site.
add({ asset: WWW, weakness: XSS, severity: 'medium', state: 'resolved', daysAgo: 61, fixedAfter: 38 });
add({ asset: WWW, weakness: XSS, severity: 'high', state: 'resolved', daysAgo: 79, fixedAfter: 51 });

// Closed without a fix. Most of the noise comes from the marketing site.
const NOISE = ['not-applicable', 'informative', 'not-applicable', 'informative', 'spam', 'not-applicable'];
for (let i = 0; i < 13; i++) add({ asset: WWW, weakness: REDIRECT, severity: ['low', 'none', 'low'][i % 3], state: NOISE[i % 6], daysAgo: pick(8, 86), fixedAfter: pick(1, 5), slow: i === 4 });
for (let i = 0; i < 8; i++) add({ asset: WWW, weakness: REDIRECT, severity: 'low', state: NOISE[i % 6], daysAgo: pick(98, 174), fixedAfter: pick(1, 5), slow: i < 2 });
for (let i = 0; i < 4; i++) add({ asset: [APP, API][i % 2], weakness: LEAK, severity: 'low', state: 'duplicate', daysAgo: pick(10, 84), fixedAfter: pick(1, 4) });
for (let i = 0; i < 7; i++) add({ asset: [API, APP][i % 2], weakness: LEAK, severity: 'low', state: i % 2 ? 'duplicate' : 'informative', daysAgo: pick(98, 174), fixedAfter: pick(1, 4), slow: i < 3 });

// Still being checked.
add({ asset: API, weakness: LEAK, severity: 'medium', state: 'new', daysAgo: 0.6 });
add({ asset: WWW, weakness: REDIRECT, severity: 'low', state: 'needs-more-info', daysAgo: 5, slow: true });

reports.sort((a, b) => b.attributes.submitted_at.localeCompare(a.attributes.submitted_at));
fs.writeFileSync(path.join(__dirname, 'reports.json'), `${JSON.stringify({ data: reports, links: {} }, null, 1)}\n`);
console.log(`${reports.length} made-up reports written.`);
