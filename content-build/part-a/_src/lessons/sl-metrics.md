---
id: sl-metrics
module: support-lifecycle
order: 4
title: Support metrics and what they can mislead you about
minutes: 7
difficulty: intermediate
sources: SRE_PM
keyPoints:
- First response time measures responsiveness; time to resolve measures outcome; neither says whether the answer was right.
- Report resolution time with percentiles or medians, since a few very old cases skew the mean.
- Backlog size needs an age profile; a flat count can hide a growing tail of old cases.
- Reopen rate and CSAT check the quality of closures; deflection checks self-service, but only if you measure resolved, not just viewed.
- Every metric can be gamed; pair speed metrics with a quality metric.
---
Metrics exist to find problems in the process and to show whether a change helped. They are not a scoreboard for individuals. Know what each one measures and how it fails.

## The core set

| Metric | Definition | Typical failure |
|---|---|---|
| First response time | Case creation to first human reply that is more than an auto-acknowledgment | Gamed by sending "we are looking into it" |
| Time to resolve | Case creation to resolution, often in business hours | Mean skewed by a few very old cases |
| Backlog | Open cases, split by age and severity | Count looks stable while the oldest cases rot |
| Reopen rate | Share of closed cases reopened within a window | Low if customers give up rather than reopen |
| CSAT | Survey score after closure | Low response rate; angry or delighted customers over-respond |
| Deflection | Self-service sessions that resolve an issue without a case | Counting article views as deflections |
| Escalation rate | Share of cases sent to engineering | High can mean weak triage or real defects |

## Worked example: why the mean misleads

Ten cases resolve in these hours: 2, 3, 3, 4, 5, 6, 6, 8, 9, 400. The mean is 44.6 hours. The median is 5.5 hours. The mean says "slow"; the median says "usually fine, with one terrible case". Report the median and the 90th percentile, and review the outlier by hand. The outlier is often a case waiting on the customer or on engineering, which should be shown as a separate waiting state so the clock reflects support's own part.

## Pairing metrics

Pair each speed metric with a quality check:

- First response time with reopen rate.
- Time to resolve with CSAT.
- Backlog size with backlog age.
- Deflection with the rate at which customers who viewed an article then open a case on the same topic within a day.

If response time falls and reopens rise, the team is replying quickly without solving.

## Measuring AI-assisted support

When an assistant drafts replies or suggests articles, you need extra measures: share of drafts sent unchanged, share edited, share rejected, time saved per case, and error reports traced to an AI suggestion. Compare against a baseline period or a control group, otherwise seasonality will be credited to the tool.

## Reading a dashboard

Ask three questions of any chart:

1. What is the denominator? (All cases, one product, one tier.)
2. Which cases are excluded? (Spam, merged cases, waiting on customer.)
3. What would I see if the number were gamed?

## From metrics to action

A metric is useful when it points to a lever. Long time to first response: staffing, routing, or an overloaded queue. High reopen rate: closing without confirmation, or fixes that do not hold. High escalation rate for one product: missing documentation or training, or a real defect trend that should go to engineering as a pattern rather than a stream of tickets. The Google SRE material on postmortems adds the same discipline for incidents: track follow-up actions to completion, since a review without owned actions changes nothing.
