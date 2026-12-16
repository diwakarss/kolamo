---
id: rag-pipeline-chunking
module: rag
order: 1
title: Why RAG, the pipeline, ingestion and chunking
minutes: 9
difficulty: basic
sources: HF_ADV, HF_RAGEVAL, OWASP_LLM09
keyPoints:
- RAG gives a model your current, private documents at question time instead of relying on what it memorized in training.
- The pipeline is ingest, chunk, embed, index, then at query time retrieve, rerank, assemble the prompt, generate, cite.
- Chunk size is one of the highest-impact settings; measure it rather than guessing.
- Split on document structure, keep some overlap, and store metadata (source, section, version, access group) with every chunk.
- Most RAG quality problems are ingestion problems: bad parsing, bad chunks, missing metadata.
---
A language model knows what was in its training data up to a cutoff, and nothing about your private documentation or last week's release notes. Retrieval-augmented generation (RAG) fixes this by looking up relevant passages when the question arrives and putting them in the prompt. The model then answers from supplied text. OWASP lists retrieval from trusted sources as a mitigation for hallucination.

RAG is not a guarantee. It moves the question from "does the model know it" to "did we retrieve the right text, and did the model use it".

```mermaid
flowchart LR
  subgraph Ingestion
    D[Documents] --> P[Parse and clean]
    P --> C[Chunk]
    C --> E[Embed]
    E --> I[(Index)]
  end
  subgraph Query
    Q[Question] --> QE[Embed query]
    QE --> R[Retrieve top k]
    I --> R
    R --> RR[Rerank]
    RR --> PA[Assemble prompt]
    PA --> G[Generate answer]
    G --> CI[Answer with citations]
  end
```

## Ingestion

Ingestion decides the ceiling of your quality. Typical steps:

1. **Collect** sources: wiki pages, PDFs, release notes, resolved cases.
2. **Parse** to clean text. PDFs and HTML are the usual trouble: tables flattened into nonsense, headers and footers repeated on every page, code blocks losing indentation, navigation menus mixed with content.
3. **Normalize and deduplicate.** Remove boilerplate; drop exact duplicates.
4. **Attach metadata:** source URL, title, section path, product, version, language, last-updated date, and access group.
5. **Chunk, embed, index.**

Spot-check the parsed text by reading it. If a human cannot read a chunk, the model cannot use it.

## Chunking

Embedding models handle limited input, and one vector for a whole document blurs many topics. So documents are split into chunks. Hugging Face's advanced RAG cookbook splits recursively with Markdown-aware separators to preserve structure, measures chunk size in tokens so chunks fit the embedding model's limit (512 tokens in their example), overlaps adjacent chunks by about 10%, and removes duplicates. Their evaluation notes that chunk size tuning was easy and high impact, and that no one configuration is best for every system.

| Strategy | How | Good for | Risk |
|---|---|---|---|
| Fixed size | Every N tokens | Uniform text | Cuts sentences and tables in half |
| Recursive by separators | Paragraph, then sentence | General prose | Tuning needed |
| Structure-aware | By heading, section, function | Docs, code, manuals | Sections may be huge or tiny |
| Semantic | Split where topic shifts | Long narrative | Slower, less predictable |
| Parent-child | Retrieve small, return larger parent | Precision plus context | More complexity |

## Worked example

A troubleshooting page has a heading "Error 507: model failed to load" followed by causes and fixes, around 700 tokens. With 200-token fixed chunks, the heading lands in chunk 1 while the fix lands in chunk 4, which now has no mention of error 507. A query for "507" retrieves chunk 1 (no fix) and misses chunk 4. Structure-aware chunking that prefixes each chunk with its heading path ("Troubleshooting > Error 507 > Fix") keeps the link.

## Practical rules

- Prefix chunks with title and section path.
- Keep code blocks, tables and numbered procedures whole when possible.
- Store the original document ID and chunk position so you can show the source and fetch neighbors.
- Re-ingest when documents change; record the index build date and the document version.
- Keep the chunking configuration under version control. Changing it changes retrieval results, so rerun your evaluation set.
