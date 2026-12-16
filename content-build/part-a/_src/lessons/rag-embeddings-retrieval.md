---
id: rag-embeddings-retrieval
module: rag
order: 2
title: Embeddings, vector search, hybrid search and reranking
minutes: 8
difficulty: intermediate
sources: HF_ADV, HF_RAGEVAL
keyPoints:
- An embedding maps text to a vector so that similar meaning gives nearby vectors; you search by distance or cosine similarity.
- Use the same embedding model for documents and queries; changing it means re-embedding everything.
- Vector search finds meaning but can miss exact tokens (error codes, IDs); keyword search is the opposite, so hybrid search combines them.
- A reranker rescoring a larger candidate set (for example 30 down to 5) often improves precision.
- Tune top k: too small misses the answer, too large floods the prompt.
---
## Embeddings

An embedding model turns a piece of text into a list of numbers (a vector) such that texts with similar meaning land close together. "How do I reset my password" and "forgot login credentials" end up near each other even though they share few words. At query time you embed the question with the same model and find the nearest chunk vectors. Cosine similarity is a common measure; the Hugging Face cookbook uses a FAISS index with cosine similarity.

Facts that matter in support:

- The embedding model has an input limit (512 tokens in the cookbook's example model). Longer text is truncated or must be chunked.
- Documents and queries must use the same model and settings. If someone upgrades the embedding model without re-embedding the index, results become nonsense, not an error message.
- Some models expect prefixes or instructions for queries versus documents; check the model card.
- Embeddings capture topic well and exact strings poorly.

## Vector, keyword and hybrid search

| Method | Strength | Weakness |
|---|---|---|
| Vector (dense) | Paraphrases, synonyms, natural-language questions | Rare tokens: `ERR_507`, version numbers, product names |
| Keyword (BM25-style) | Exact terms, identifiers, acronyms | Misses paraphrases |
| Hybrid | Combines both result lists | More moving parts to tune |

Example: the user asks "why does error 0x80070057 appear on install". Keyword search finds the page that contains that code; vector search may return general install troubleshooting. A hybrid system takes the top results of each and merges them, for example with reciprocal rank fusion, which rewards documents ranked highly by either method.

Metadata filters belong here too: restrict to the customer's product version and language, and to documents the user is allowed to see, before or during retrieval.

## Reranking

First-stage retrieval is fast and approximate. A reranker, typically a cross-encoder, reads the query and each candidate together and scores them more precisely, but it is too slow to run on the whole corpus. The Hugging Face advanced RAG notebook retrieves 30 candidates, reranks with ColBERTv2, and passes the top 5 to the reader. In their evaluation, results were compared with and without reranking, as a tunable component.

## Choosing top k

Retrieving more chunks raises the chance the answer is among them, but the prompt has finite room and extra irrelevant text can distract the model. The cookbook notes that total context must stay small enough that the reader is not overwhelmed. A common pattern: retrieve 20 to 50, rerank, keep 3 to 8.

## Query reformulation

Users write short or vague questions. Reformulating them can help: expand abbreviations, add the product name from the case, or generate several paraphrases and merge results. The cookbook lists query expansion as a next step. In multi-turn chat, rewrite a follow-up like "and on Linux?" into a standalone question before retrieval, otherwise the retriever has nothing to match.

## A debugging view

When retrieval looks wrong, examine in order:

1. Does the right chunk exist in the index at all?
2. Is it in the first-stage candidate list (say top 50)?
3. Does the reranker promote it?
4. Does it survive the final cut to the prompt?

The stage where it disappears tells you what to fix: ingestion, embedding or query, reranker, or the cutoff. Keep this ladder in mind; it is the basis of the next lessons on faults.
