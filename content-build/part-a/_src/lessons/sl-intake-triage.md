---
id: sl-intake-triage
module: support-lifecycle
order: 1
title: Intake, triage, severity and priority
minutes: 8
difficulty: basic
sources: SRE_INC, SRE_PM
keyPoints:
- Intake is about getting a reproducible problem statement, not just a ticket number.
- Severity describes impact on the customer; priority is the order in which you work, which also weighs deadlines, contracts and capacity.
- Collect environment data once, early, with a template, instead of in five round trips.
- Classify the case (how-to, defect, configuration, performance, outage) before choosing a path.
- Reproduce before escalating whenever you can; if you cannot, say exactly what you tried.
---
A good intake turns a vague complaint ("the assistant is slow") into a statement someone else could act on without calling the customer. The goal of the first reply is not to solve the case. It is to collect what you need to classify it and to tell the customer what happens next.

## What every case needs at intake

| Field | Example |
|---|---|
| What happened | "Chat answers take 40 s; last week they took 5 s" |
| What was expected | "Under 8 s, as in the pilot" |
| Scope | One user, one tenant, every tenant |
| Start time and timezone | "Since 2026-12-14 09:20 UTC" |
| Change before it started | Upgrade, new model, new data load, new proxy |
| Environment | Product and version, OS, hardware, deployment type, model name and size |
| Evidence | Log excerpt, request ID, screenshot, a failing request that can be replayed |
| Business impact | "Pilot demo on Friday" |

Ask for the environment block once, in a template, rather than drip-feeding questions. A customer who has answered eight questions in one reply is less irritated than one who has answered two questions four times.

## Severity versus priority

Severity is a statement about impact: how much of the customer's business is affected and whether a workaround exists. Priority is a decision about order of work. A cosmetic defect on a launch-day page can be low severity and high priority; a total outage in a sandbox nobody is using can be high severity and low priority. Keep both fields. Teams that collapse them into one argue about the label instead of the problem.

A common severity scale, which your own organization will define differently:

- Sev 1: production down or data loss, no workaround.
- Sev 2: major feature degraded, workaround is painful.
- Sev 3: limited impact or workaround exists.
- Sev 4: question, request, cosmetic.

## Classify, then route

Most cases fall into a few classes: how-to question, configuration error, defect, performance problem, outage, feature request. The class decides the path. A how-to goes to documentation; a configuration error goes to a guided fix; a suspected defect needs a reproduction and an escalation packet; an outage triggers the incident process, with an incident commander and a communication owner as described in Google's SRE material on managing incidents.

```mermaid
flowchart TD
  A[New case] --> B{Enough detail to reproduce?}
  B -- No --> C[Send environment template and ask for evidence]
  C --> B
  B -- Yes --> D{Class}
  D -- How-to --> E[Answer with doc link and close]
  D -- Config --> F[Guided fix, confirm with customer]
  D -- Defect or performance --> G[Reproduce]
  D -- Outage --> H[Start incident process]
  G --> I{Reproduced?}
  I -- Yes --> J[Escalation packet]
  I -- No --> K[Document attempts, request more data]
```

## Reproduction

Reproduce in the closest environment you can build: same version, same model, same configuration, smallest input that still fails. Record the exact steps and the result. If you cannot reproduce, that is still data: write down what you tried, so the next person does not repeat it. Do not tell a customer "cannot reproduce" as a closing statement; say what you tested and what you need to see differently.

## Common intake mistakes

- Accepting "it does not work" as a problem statement.
- Setting severity from the customer's tone instead of the impact.
- Asking for logs without saying which file, which time window and how to redact secrets.
- Forgetting to confirm the time zone, which turns every log correlation into a guessing game.
