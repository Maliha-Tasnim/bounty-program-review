# bounty-program-review

Turns the reports of a bug bounty program into a one-page monthly review. It answers three questions: is the backlog shrinking, what stands out, and who does what next. It runs from the command line or as a scheduled HackerOne custom automation that emails the page.

![Tests](https://github.com/Maliha-Tasnim/bounty-program-review/actions/workflows/test.yml/badge.svg)

I built it after reading HackerOne's 2026 research report. Teams fix critical bugs faster than two years ago, and the backlog still grows. A good average can hide that. In my day job I've seen how noise buries the alerts that matter, and a bug bounty inbox has the same problem.

All the data here is made up. This is my own project, not a HackerOne product.

## What it writes

For the made-up program in `data/reports.json` (the full page is in [examples/program-review.md](examples/program-review.md)):

> **Fixes are faster (45 days, down from 73), but the backlog still grew from 11 to 24.**
>
> | | Now | Before | Healthy |
> |---|---|---|---|
> | Valid reports fixed | 19 | 16 | Rising |
> | Average time to fix | 45 days | 73 days | Falling |
> | Fixed for every 100 new valid reports | 59 | 114 | Over 100 |
> | Open valid reports | 24 | 11 | Falling |
>
> 1. 5 of the 24 open reports are "Improper Access Control - Generic" on partners.example.com, and 3 of them are past the limit. Check whether one fix closes them all. Who: Security lead (nobody owns partners.example.com yet, so agree on that first).

## Why not just open the dashboard?

Keep the dashboard. It has the numbers. This page adds what a person would say about them: which number matters this month, which reports belong together, and who should act. The first two rows look good on their own. The next two change the story.

## How it works

```mermaid
flowchart LR
  A[Monthly schedule] --> B[Read the reports from the API] --> C[Measure two periods] --> D[Three actions at most, each with an owner] --> E[Email to the program owner]
```

## The numbers

The definitions follow HackerOne's public Help Center, so the page speaks the same language as the customer's own dashboards.

| Number | How it's counted | Source |
|---|---|---|
| Valid reports fixed | Closed as resolved in the period | [Executive Dashboard](https://docs.hackerone.com/en/articles/11584637-executive-dashboard) |
| Average time to fix | Submission to resolved, in calendar days | [Remediation Dashboard](https://docs.hackerone.com/en/articles/16190141-remediation-dashboard), "Mean time to remediation" |
| Fixed for every 100 new valid reports | Resolved, divided by newly triaged, in the same period | Same page, "Remediation rate" |
| Open valid reports | Triaged and not closed. A fix waiting for its retest still counts. | Same page |
| Days until the backlog is gone | Today's backlog at the pace of the last 90 days | Same page, "Days to zero backlog" |
| Met both response targets | First response within 1 business day and triage within 2, using the API's own timers | [Response Target Metrics](https://docs.hackerone.com/en/articles/8505145-response-target-metrics) |
| High and critical share | High and critical, divided by all submissions. The goal is 15%. | [Home](https://docs.hackerone.com/en/articles/10131438-home) |
| Limits for open reports | Critical 90 days, high 120, medium and low 180 | [Bug Bounty Maturity Framework](https://docs.hackerone.com/en/articles/14048481-bug-bounty-maturity-framework), Competitive tier |

The other thresholds are mine: 90% for response targets, three reports for a shared cause, half for noise. They sit in `src/findings.js`, so they're easy to change.

## Design choices

- **Three actions at most.** Nobody acts on ten. A late critical report always comes first.
- **Every action has a name on it.** If nobody owns an asset, that is the first thing to fix.
- **Several reports can be one bug.** Three open reports with the same weakness on the same asset are read together before anyone fixes them one by one.
- **Duplicates aren't noise.** Someone found a real problem twice.
- **No vulnerability details.** The review uses report numbers only. The code never reads the vulnerability text, the title or the researcher's name.
- **Nothing disappears in silence.** A report with an unknown state or a broken date is listed under "Left out, please check".
- **No AI in the numbers.** The same reports always give the same page. AI helps with the wording afterwards: `hai-play/` holds instructions for a Hai Play that turns the page into a one-minute message for a CISO.

## Run it

Needs Node.js 20 or newer. There is nothing to install.

```bash
npm run review       # the made-up program
npm test             # 46 tests
npm run review -- my-reports.json 2027-01-31   # your own export and date
```

### As a HackerOne custom automation

1. Set the program handle, the asset owners and the email address in `src/config.js`, then run `npm run build`.
2. In your organization's settings, open **Automations**, create a **custom automation** and pick a monthly schedule.
3. Paste in `automation/monthly-review.js`.

It reads reports and sends one email to a member of your organization. It changes nothing in the program. The tests run this file against a stand-in for the API, built from the public documentation. Try it in a [sandbox program](https://api.hackerone.com/getting-started/#api-sandbox) first.

## Files

- `src/`: read the reports, measure, find what stands out, write the page
- `automation/`: the same code as one file, and the script that builds it
- `hai-play/`: instructions for the CISO message
- `data/`: the made-up program and the script that makes it
- `test/`: 46 tests

## What a real version would add

- Bounty spend against the budget
- Researcher sentiment: comments left waiting, mediation requests, reasons for declining an invitation
- A note when a report was reopened, since the API resets its triage date
