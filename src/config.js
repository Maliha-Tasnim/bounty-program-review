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
