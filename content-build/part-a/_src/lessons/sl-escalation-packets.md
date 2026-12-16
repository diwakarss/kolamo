---
id: sl-escalation-packets
module: support-lifecycle
order: 2
title: Escalation packets and engineering handoffs
minutes: 8
difficulty: intermediate
sources: SRE_INC
keyPoints:
- An escalation packet lets an engineer start working without contacting you or the customer first.
- State the symptom, scope, timeline, environment, evidence, what you already tried, and the exact ask.
- Separate facts from hypotheses and label which is which.
- Escalate with incomplete information when impact demands it, and say clearly what is missing.
- Keep one owner of the customer relationship; engineering owns the fix, support owns communication.
---
Escalation fails most often because the packet is thin, not because engineering is unwilling. An engineer who receives "customer says answers are wrong, please investigate" has to start by asking questions, and the case loses a day.

## Anatomy of a packet

1. **One-line summary.** Product, version, symptom, impact.
2. **Impact and urgency.** Who is affected, since when, what deadline.
3. **Environment.** Versions, hardware, deployment, model name and precision, relevant configuration.
4. **Timeline.** Dated events including the last known good state and any change.
5. **Evidence.** Log excerpts with timestamps, request IDs, config files, benchmark output, a minimal reproduction.
6. **Tried so far.** Each step and its result, including negative results.
7. **Hypotheses.** Labeled as such, with the evidence for and against.
8. **The ask.** "Confirm whether this is a known defect in 2.3.1 and provide a workaround", not "please look".
9. **Customer-facing state.** What the customer has been told and when the next update is due.

## A worked example

> **Summary:** Model server v2.3.1 returns `CUDA out of memory` after about 20 minutes under 16 concurrent users; started after the move from 7B to 13B model. Sev 2, pilot demo Friday.
>
> **Environment:** 1 x 24 GB GPU, fp16, max context 8192, `--max-num-seqs 64`, Ubuntu 22.04, driver 535.
>
> **Timeline:** 12-10 stable with 7B. 12-13 switched to 13B. 12-14 09:20 UTC first OOM. Restarts clear it for about 20 minutes.
>
> **Evidence:** server.log lines 4410-4452 (attached), request IDs `req_a1`, `req_a2`; GPU memory sampled every 10 s shows steady climb from 21 to 24 GB.
>
> **Tried:** reduced context to 4096 (OOM took 35 minutes instead of 20); reduced concurrency to 8 (no OOM in 2 hours).
>
> **Hypothesis (unconfirmed):** KV cache plus weights exceed memory at high concurrency; the 13B weights alone use about 26 GB in fp16, so the customer may actually be running a quantized build. Needs confirmation of the actual precision.
>
> **Ask:** Confirm the memory budget for this configuration and recommend safe limits. Customer has not been told a cause; next update due 16:00.

Notice that the packet admits a gap (precision unconfirmed) and still escalates. That is the right call when impact is high.

## Escalating with incomplete information

You often cannot wait for perfect data. Escalate on impact, and be explicit about what is missing and how you are getting it. Writing "Not yet known: exact precision, driver version; requested from customer at 10:15" saves engineering from guessing. Never fill gaps with assumptions presented as facts.

## Roles during a handoff

Google's SRE guidance on incident management stresses clear roles and explicit handoffs: the person who hands off tells the successor, and the successor acknowledges. The same discipline applies to cases. Name the support owner, the engineering owner and the person who writes to the customer. When ownership changes, say so in the case notes.

## After the escalation

Stay in the loop. Check the case at agreed intervals, relay status to the customer in their language, and capture the outcome (root cause, fix version, workaround) in the knowledge base so the next case is faster.

```mermaid
sequenceDiagram
  participant C as Customer
  participant S as Support
  participant E as Engineering
  C->>S: Report with evidence
  S->>S: Reproduce, build packet
  S->>E: Escalation packet with explicit ask
  E->>S: Questions or findings
  S->>C: Update on agreed cadence
  E->>S: Fix or workaround
  S->>C: Verify with customer, close
```
