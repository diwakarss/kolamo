---
id: sl-updates-closure
module: support-lifecycle
order: 3
title: Customer updates, closure and knowledge capture
minutes: 7
difficulty: basic
sources: SRE_PM, SRE_INC
keyPoints:
- Update on a schedule agreed with the customer, even when the update is "no change".
- A good update says what is known, what is being done, what is needed from the customer, and when you will write next.
- Close only after the customer confirms, or after a stated waiting period with a documented reason.
- Capture the case as knowledge: symptom, cause, fix, how to verify, and what information was needed.
- For significant incidents write a blameless review that ends in owned follow-up actions.
---
Customers forgive a hard problem more easily than silence. Updates are a product of your support process, and they are easy to get wrong in two directions: too vague to be useful, or so speculative that you have to retract them.

## What a good update contains

1. **Status in one sentence.** "We have reproduced the out-of-memory error on our side."
2. **What we know and what we do not.** Facts first, then hypotheses clearly labeled.
3. **What we are doing next.** A concrete action, not "investigating".
4. **What we need from you, if anything.** One specific request with instructions.
5. **When you will hear from us again.** A time, not "soon".

Compare:

- Weak: "We are still looking into this and will update you."
- Strong: "We reproduced the failure with a 13B model at 16 concurrent requests. We believe memory pressure from the KV cache is the cause but have not confirmed it. Next we will run the same test with context limited to 4096. Please send the output of `nvidia-smi` taken while the problem is happening. Next update by 16:00 UTC."

## Cadence

Agree the cadence at intake and tie it to severity: for example every few hours for a production-down case, daily for a major degradation, at milestones for a low-severity case. Write the commitment in the case so a colleague can honor it. If there is nothing new, send the update anyway and say so; Google's SRE material on incident management makes the same point with a dedicated communications role that sends periodic updates to stakeholders.

## Closure

Close a case when the customer's problem is solved and they have confirmed it, or when you have given a clear final answer and waited a stated period. Before closing:

- Confirm the fix works in their environment, not only in yours.
- State what changed and why it fixes the problem.
- Say what to do if it comes back, and how to reopen.
- Record the resolution code accurately (defect, configuration, how-to, not reproducible, customer abandoned). Honest codes make your metrics useful.

Closing early to improve a backlog number produces reopens, and reopens hurt trust more than a slow close.

## Knowledge capture

A solved case that is not written down will be solved again from scratch next month. Write a short article or case note with:

- Symptom in the customer's words and in exact error text.
- Environment where it applies (versions, hardware, deployment).
- Cause.
- Fix or workaround, with commands.
- How to verify the fix.
- What you had to ask for, so next time intake asks it up front.

Search it yourself before publishing: if your own query does not find it, a customer's will not either.

## Reviews after significant incidents

For outages and serious defects, the Google SRE book recommends a blameless postmortem: record the incident and impact, the actions taken, the root causes, and prioritized follow-up actions, and share it with stakeholders. Blameless means focusing on contributing causes and systems, not on punishing people, so that people keep reporting problems honestly. Define triggers in advance, such as data loss, a rollback, or resolution time above a threshold, so the decision to write one is not negotiated each time.

## Checklist before you press Close

- Customer confirmed or waiting period elapsed.
- Resolution code accurate.
- Knowledge article written or updated.
- Product feedback or bug linked, with its ID in the case.
- Any promised follow-up has an owner and a date.
