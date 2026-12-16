---
id: rag-failures-freshness
module: rag
order: 4
title: RAG failures, freshness and access control
minutes: 9
difficulty: advanced
sources: HF_ADV, HF_RAGEVAL, OWASP_LLM09
keyPoints:
- Decide first whether the fault is retrieval (the right text never reached the model) or generation (it did and the model misused it).
- Inspect the retrieved chunks for the failing query; this single step separates most cases.
- Common retrieval faults: missing document, bad parse, poor chunking, wrong filter, embedding mismatch, top k too small.
- Common generation faults: ignoring context, mixing passages, over-confident guessing, wrong version, truncation.
- Freshness needs re-ingestion triggers and version metadata; access control must be enforced at retrieval, not in the prompt.
---
When a customer says "the assistant gave a wrong answer", reproduce the exact query and look at what was retrieved. That one look splits the problem in two.

```mermaid
flowchart TD
  A[Wrong or missing answer] --> B{Is the correct passage in the retrieved set?}
  B -- No --> C[Retrieval fault]
  B -- Yes --> D{Did the answer follow the passage?}
  D -- No --> E[Generation fault]
  D -- Yes --> F[Source content is wrong or outdated]
  C --> G{Does the passage exist in the index?}
  G -- No --> H[Ingestion or coverage fault]
  G -- Yes --> I[Query, embedding, filter, top k or rerank fault]
```

## Retrieval faults

| Symptom | Likely cause | Check |
|---|---|---|
| Answer says "no information" though a page exists | Page never ingested, parse failed, wrong language or version filter | Search the index by document ID |
| Relevant page retrieved but not the section with the fix | Chunk boundary split the heading from the steps | Read the chunks |
| Exact error code not found | Pure vector search misses rare tokens | Try keyword or hybrid |
| Results look random after an upgrade | Query and documents embedded with different models | Compare embedding model versions |
| Right chunk at rank 12, prompt takes 5 | Reranker or cutoff | Inspect ranks before the cutoff |
| Vague question retrieves nothing useful | Follow-up not rewritten | Look at the query actually sent |

## Generation faults

| Symptom | Likely cause | Check |
|---|---|---|
| Correct passage present, answer contradicts it | Model ignored context or instructions too weak | Same prompt with a stronger instruction or different model |
| Answer mixes two products | Two passages for different products in context | Add product and version filters |
| Confident answer where passages are silent | No refusal instruction | Add one; test with unanswerable questions |
| Answer cut off | `max_tokens` too small or context overflow | Check stop reason |
| Cites a passage that does not say that | Weak citation grounding | Verify claims against cited text |

A third case: both stages behaved, but the source document is wrong or out of date. The fix is content, not code; RAG only helps if the retrieved sources are trusted and verified, as OWASP's misinformation guidance notes.

## A diagnostic routine

1. Capture the query, rewritten query, retrieved IDs with scores, final prompt and answer.
2. Could a person given only the retrieved passages write the correct answer? If not, retrieval fault; if yes, generation fault.
3. If retrieval, climb down the ladder: in index, in candidates, after rerank, after cutoff.
4. Fix, then add the query to your evaluation set.

## Freshness

Documents change. Plan for it:

- **Triggers.** Re-ingest on a schedule and on change events. A nightly job misses a hotfix note published at noon.
- **Versioning.** Store product version and last-updated date; filter or boost by the customer's version. Retire old chunks rather than letting them linger.
- **Deletes.** Removing a page from the wiki must remove its chunks. Orphaned chunks are a common source of "ghost" answers.
- **Visibility.** Show the date of each cited source.

## Access control

If some documents are internal-only or customer-specific, enforce permissions at retrieval: store an access group with each chunk and filter by the caller's identity in the query. Do not put restricted text in the prompt and ask the model to hide it. Test with two users and a restricted document; the unauthorized user must see neither the passage nor an answer derived from it. Protect prompt logs too.

## What to ask a customer

The exact question, the answer received, the cited sources, the time, the document set and version, and whether the correct document should be in the index.
