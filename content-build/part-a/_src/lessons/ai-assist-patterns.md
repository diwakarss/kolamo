---
id: ai-assist-patterns
module: ai-support-workflows
order: 1
title: Where AI helps in a support workflow
minutes: 8
difficulty: basic
sources: OWASP_LLM09, OWASP_LLM01
keyPoints:
- Good first uses are summarisation, classification and routing, duplicate detection, knowledge suggestion, and drafting replies.
- Each use has a different failure cost; match the amount of human review to that cost.
- Draft-with-review beats auto-send for anything customer-facing.
- Ground suggestions in your own knowledge base and show the source, so agents can verify quickly.
- Start with read-only assistance, then add actions behind approval.
---
AI helps most where support work is reading, sorting and drafting, and least where it is judgment about risk. The patterns below are the common starting points. For each, ask what happens when the model is wrong.

## The patterns

| Pattern | What it does | Cost of an error | Suggested control |
|---|---|---|---|
| Case summarisation | Condenses a long thread for a new owner | Missed detail, wrong timeline | Link to the source messages; agent skims |
| Routing and classification | Predicts product area, severity, team | Mis-route, delay | Confidence threshold; low confidence goes to a human queue |
| Duplicate detection | Finds similar open cases or known issues | Wrongly merged cases | Suggest, never auto-merge |
| Knowledge suggestion | Retrieves relevant articles | Irrelevant or stale advice | Show article title, date, link |
| Draft replies | Writes a response from context and articles | Wrong or overconfident statement to the customer | Human edits and sends |
| Backlog reporting | Summarises themes and trends from cases | Misleading trend | Counts come from queries, the model only narrates |

## Principles that hold across patterns

**Keep numbers out of the model.** If a report says "37 cases mention timeouts", the count should come from a database query, not from the model counting. Let the model describe; let code compute.

**Draft, do not send.** A draft saves most of the typing time. The agent still checks facts, tone, and anything about commitments or refunds. Sending unreviewed output removes the one control that catches hallucination.

**Show your sources.** If a draft cites "KB-1042, updated 2026-10-02", the agent can open it and verify in seconds. The OWASP guidance on misinformation names retrieval from trusted sources, human oversight and clear labeling of AI-generated content as core mitigations.

**Treat ticket text as untrusted.** Customers paste logs, emails and web pages into tickets. Any of that can contain instructions aimed at a model. OWASP describes this as indirect prompt injection: external content with instructions that change model behavior. A summarizer that can also close tickets or send email is a dangerous combination.

## Example: a summarisation prompt and its guardrails

A typical flow for a case with 40 messages: the system selects the messages, strips signatures and quoted replies, asks the model for a fixed-format summary (symptom, environment, steps taken, current status, open questions), and stores the result with a pointer to the source message IDs. The agent sees the summary and can click through. If the model returns text that does not follow the format, the system discards it and falls back to the raw thread.

## Choosing the first project

Pick a pattern where:

- Volume is high and the task is repetitive (summaries for handoffs).
- Errors are cheap to catch (an agent reads it before use).
- You can measure the effect (minutes per handoff, edit rate).

Avoid starting with autonomous customer replies or automated closure. Both put the model's mistakes directly in front of customers and in your metrics.

## What to tell agents

Be plain about limits. The assistant is wrong sometimes, more often on rare products, recent releases and anything not in the knowledge base. Agents should treat suggestions like a colleague's quick guess: useful, fast, and checked before it goes to the customer.
