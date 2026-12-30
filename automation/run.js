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
