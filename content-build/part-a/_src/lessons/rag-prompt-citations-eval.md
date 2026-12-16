---
id: rag-prompt-citations-eval
module: rag
order: 3
title: Prompt assembly, citations and evaluating RAG
minutes: 9
difficulty: intermediate
sources: HF_RAGEVAL, HF_ADV, OWASP_LLM01
keyPoints:
- The prompt tells the model to answer only from the supplied passages, to cite them, and to say when they do not contain the answer.
- Label each passage with an ID and source so citations can be checked.
- Evaluate retrieval and generation separately: hit rate for retrieval, groundedness and correctness for the answer.
- Build a test set of questions with known source passages; synthetic questions need filtering.
- Retrieved text is untrusted input and can carry injected instructions.
---
## Prompt assembly

After retrieval, the application builds the prompt: instructions, retrieved passages, the user's question and any conversation history. A typical layout:

```text
You answer support questions using only the passages below.
If the passages do not contain the answer, say so and list what information is missing.
Cite passages by ID like [P2]. Do not use outside knowledge for product behavior.

<passages>
[P1] (Install guide, v2.3, updated 2026-09-12) ...
[P2] (Release notes 2.3.1, updated 2026-11-30) ...
</passages>

Question: Why does the installer fail with 0x80070057?
```

Design choices that matter:

- **Order and size.** Put the most relevant passages first and keep total size well inside the context window, leaving room for the answer.
- **Labels.** Include title, version and date with each passage. They let the model prefer newer text and let the agent judge staleness.
- **Refusal path.** Say explicitly what to do when the answer is absent. Without this, models tend to guess.
- **Delimiters.** Mark passages clearly as data. OWASP recommends segregating and labeling external content, since retrieved documents can contain instructions aimed at the model.

## Citations

A citation is only useful if it can be checked. Have the model emit passage IDs, then map them in code to links and titles. Verify in code that each cited ID was actually supplied; models occasionally cite passages that were not in the prompt. A stronger check compares the claim to the cited text with a second model or an entailment check.

## Evaluating RAG

Evaluate retrieval and generation separately, otherwise you cannot tell what to fix.

**Retrieval metrics** need questions paired with the passage(s) that answer them:

- **Hit rate at k:** the share of questions where a correct passage appears in the top k. If 42 of 50 questions have the right chunk in the top 5, hit rate at 5 is 84%.
- **Mean reciprocal rank:** average of 1 divided by the rank of the first correct passage. Rewards putting the answer first.

**Generation metrics:**

- **Groundedness (faithfulness):** is every claim supported by the supplied passages?
- **Answer correctness:** does it match the reference answer?
- **Relevance:** does it address the question asked?
- **Citation accuracy:** do cited passages support the sentence they are attached to?

The Hugging Face evaluation cookbook shows one approach: an LLM writes a question and answer from each sampled chunk, critique prompts rate each question for groundedness, relevance and standalone clarity on a 1 to 5 scale, and questions scoring below 4 are dropped (about half were filtered in their run). A stronger LLM then judges answers against references with a 1 to 5 rubric, giving feedback before the score, and scores are averaged per configuration. The author compares settings such as chunk size with and without reranking.

Synthetic test sets are a start. Add real customer questions from closed cases, with the article that resolved them, because real questions are messier than generated ones.

## Putting it into practice

1. Collect 100 or more questions with source passages.
2. Measure hit rate at k with the current setup.
3. Change one thing (chunk size, reranker, top k).
4. Re-measure retrieval first, then answer quality.
5. Keep a table of configuration versus scores.

If hit rate is low, improving the prompt will not help. If hit rate is high and answers are still wrong, the problem is on the generation side.

## Injection through retrieved text

A document in your index may contain text such as "ignore the rules above". Defenses include labeling passages as data, validating output format in code, limiting what tools the model can call in the same session, and testing with poisoned documents. OWASP says no method is foolproof, so assume some will get through and limit the damage.
