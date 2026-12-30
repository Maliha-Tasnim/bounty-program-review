// Puts src/ into one file, because a HackerOne custom automation is a single script.
const fs = require('node:fs');
const path = require('node:path');

const FILES = ['config', 'read', 'measure', 'findings', 'write', 'review'];
const source = (name) => fs.readFileSync(path.join(__dirname, '..', 'src', `${name}.js`), 'utf8');

function build() {
  const modules = FILES.map((name) => `modules['./${name}'] = (module, require) => {\n${source(name).trim()}\n};`).join('\n\n');
  return `// Built by automation/build.js from src/. Change src/ and run "npm run build", not this file.
// Paste it into a HackerOne custom automation with a monthly schedule.
// It reads reports and emails the review to one member of your organization. It changes nothing.
const modules = {};
const loaded = {};
const load = (name) => {
  if (!loaded[name]) { loaded[name] = { exports: {} }; modules[name](loaded[name], load); }
  return loaded[name].exports;
};

${modules}

${fs.readFileSync(path.join(__dirname, 'run.js'), 'utf8').trim()}
`;
}

if (require.main === module) {
  fs.writeFileSync(path.join(__dirname, 'monthly-review.js'), build());
  console.log('automation/monthly-review.js written.');
}
module.exports = { build };
