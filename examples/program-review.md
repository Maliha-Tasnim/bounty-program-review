# example-parcel: program review

2026-09-29 to 2026-12-28, compared with the 90 days before.

**Fixes are faster (45 days, down from 73), but the backlog still grew from 11 to 24.**

| | Now | Before | Healthy |
|---|---|---|---|
| Valid reports fixed | 19 | 16 | Rising |
| Average time to fix | 45 days | 73 days | Falling |
| Fixed for every 100 new valid reports | 59 | 114 | Over 100 |
| Open valid reports | 24 | 11 | Falling |
| Days until the backlog is gone | never, at this pace | 495 | Falling |
| New reports that met both response targets | 96% | 82% | 90% or more |
| High and critical share of submissions | 16% | 21% | 15% or more |

## What to do next

1. 5 of the 24 open reports are "Improper Access Control - Generic" on partners.example.com, and 3 of them are past the limit. Check whether one fix closes them all: #2900101, #2900102, #2900103, #2900104, #2900105. Who: Security lead (nobody owns partners.example.com yet, so agree on that first).
2. 1 other high or critical report is past the limit. Set a date for it, or write down why it needs longer: #2900106. Who: Platform team.
3. 13 of 15 reports closed on www.example.com led to no fix (not applicable, informative or spam). Read those reports together, then make the scope text for www.example.com clearer. Who: Security lead.

## Open past the limit

| Report | Severity | Asset | Days open | Limit |
|---|---|---|---|---|
| #2900101 | critical | partners.example.com | 104 | 90 |
| #2900106 | high | api.example.com | 139 | 120 |
| #2900102 | high | partners.example.com | 131 | 120 |
| #2900103 | high | partners.example.com | 127 | 120 |

This page says where open bugs are. Send it only to people who fix them.

