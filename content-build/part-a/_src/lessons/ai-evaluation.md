---
id: ai-evaluation
module: ai-support-workflows
order: 3
title: Evaluating a support assistant
minutes: 8
difficulty: intermediate
sources: HF_RAGEVAL, OWASP_LLM01
keyPoints:
- Build a golden set of real, anonymized cases with the answer a good agent would give, then replay it on every change.
- For routing, report precision and recall per class, not just overall accuracy.
- Use an LLM judge only with a clear rubric and spot-check it against human grades.
- Run regression checks whenever the model, prompt, retrieval index or tools change.
- Track production signals too: edit rate, rejection rate, escalations traced to the assistant.
---
"It seems to work" is not an evaluation. An assistant changes whenever its prompt, model, retrieved documents or tools change, and each change can break something that worked yesterday. Evaluation is how you find out before the customer does.

## The golden set

A golden set is a collection of inputs with known good outputs. For support:

- 100 to 300 real cases, anonymized, covering common and rare products, difficult and easy cases.
- For classification: the correct label chosen by an experienced agent.
- For drafting: a reference reply or, better, a checklist of facts the reply must contain and statements it must not make.
- For retrieval: the article IDs that should be found.

Keep a separate set of adversarial cases: tickets containing instructions, very long logs, empty descriptions, other languages. Freeze the set, version it, and add new failures as they appear.

## Routing: precision and recall

Accuracy alone hides problems when classes are uneven. Suppose 100 test cases, of which 10 are Sev 1. A router that never predicts Sev 1 is 90% accurate and useless.

For the Sev 1 class, with 8 correct detections, 4 false alarms and 2 misses:

- Precision = 8 / (8 + 4) = 0.67. Two thirds of Sev 1 predictions were right.
- Recall = 8 / (8 + 2) = 0.80. It caught 80% of real Sev 1 cases.

Which matters more depends on cost. Missing a real Sev 1 is expensive, so favor recall and accept some false alarms. For a "known issue, auto-suggest article" label, a false positive wastes the agent's time; favor precision. Show a confusion matrix so you can see which classes are confused with which.

## Judging generated text

Free text cannot be exact-matched. Options:

- **Checklist grading.** Does the reply mention the required fix and the correct version? Does it avoid forbidden claims? Cheap and reliable.
- **Reference comparison with an LLM judge.** Hugging Face's RAG evaluation cookbook uses a stronger model to score answers against a reference on a 1 to 5 rubric, asking for written feedback before the score, then normalizes and averages. Useful, but calibrate it: grade a sample by hand and measure agreement.
- **Human review.** Sample from production weekly.

## Regression checks

Treat the golden set like a test suite. A change is not released unless:

- Overall quality does not drop beyond an agreed margin.
- No previously passing critical case now fails.
- Injection test cases still behave safely.

Record the model version, prompt version and index version with every run so results are comparable.

## Replay

Replay means rerunning stored production inputs through a new version of the system and comparing outputs to the old version or to human outcomes. It requires that you log the full input context. Replay catches problems a small golden set misses, but remember privacy: store and handle logged cases under the same rules as the original tickets.

## Online signals

After launch, watch:

- Share of drafts sent unchanged, edited, or discarded.
- Agent thumbs-up or thumbs-down with reasons.
- Cases where an assistant suggestion preceded a reopen or complaint.
- Latency and cost per case.

Falling acceptance with stable offline scores means your golden set no longer represents real traffic. Refresh it.
