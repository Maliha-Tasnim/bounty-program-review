// Runs the built script the way a custom automation is described in HackerOne's Help Center,
// with a stand-in for the API. It has not been run on the platform itself.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { build } = require('../automation/build');
const { run } = require('../automation/monthly-review');
const { report } = require('./helpers');

function fakeApi(pages) {
  const asked = [];
  const sent = [];
  return {
    asked,
    sent,
    apiGet: async (url) => { asked.push(url); return pages[asked.length - 1]; },
    apiPost: async (url, body) => { sent.push({ url, body }); return {}; },
  };
}

test('the built file matches src/', () => {
  assert.equal(fs.readFileSync(path.join(__dirname, '..', 'automation', 'monthly-review.js'), 'utf8'), build());
});

test('it reads every page and sends one email to the configured person', async () => {
  const api = fakeApi([{ data: Array.from({ length: 100 }, () => report()) }, { data: [report()] }]);
  const result = await run({ data: null, config: {}, ...api });
  assert.equal(api.asked.length, 2);
  assert.match(api.asked[1], /filter\[program\]\[\]=example-parcel&page\[size\]=100&page\[number\]=2/);
  assert.equal(api.sent.length, 1);
  assert.equal(api.sent[0].url, '/email');
  const { type, attributes } = api.sent[0].body.data;
  assert.equal(type, 'email-message');
  assert.equal(attributes.email, 'security-lead@example.com');
  assert.match(attributes.markdown_content, /# example-parcel: program review/);
  assert.ok(result.comment.length <= 255);
});

test('it sends nothing when a page is missing', async () => {
  const api = fakeApi([{ data: Array.from({ length: 100 }, () => report()) }, { errors: [{ status: 403 }] }]);
  await assert.rejects(run({ data: null, config: {}, ...api }), /Page 2 of the reports did not arrive/);
  assert.equal(api.sent.length, 0);
});

test('it stops with an error when the program is too large for one run', async () => {
  const full = { data: Array.from({ length: 100 }, () => report()) };
  const api = fakeApi(Array.from({ length: 101 }, () => full));
  await assert.rejects(run({ data: null, config: {}, ...api }), /More than 10000 reports/);
  assert.equal(api.asked.length, 100);
  assert.equal(api.sent.length, 0);
});
