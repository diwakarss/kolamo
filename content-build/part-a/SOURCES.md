# Sources fetched for part-a

All fetched with WebFetch on 2026-12-16. Lessons cite only URLs marked OK.

## Fetched OK (cited)

| URL | Title | Status | Cited by lessons |
|---|---|---|---|
| https://sre.google/sre-book/managing-incidents/ | Google SRE Book: Managing Incidents | OK | sl-intake-triage, sl-escalation-packets, sl-updates-closure |
| https://sre.google/sre-book/postmortem-culture/ | Google SRE Book: Postmortem Culture | OK | sl-intake-triage, sl-updates-closure, sl-metrics |
| https://genai.owasp.org/llmrisk/llm092025-misinformation/ | OWASP GenAI: LLM09 Misinformation | OK | ai-assist-patterns, ai-failures-rollout, rag-pipeline-chunking, rag-failures-freshness |
| https://genai.owasp.org/llmrisk/llm01-prompt-injection/ | OWASP GenAI: LLM01 Prompt Injection | OK | ai-assist-patterns, ai-agents-mcp, ai-evaluation, ai-failures-rollout, rag-prompt-citations-eval |
| https://platform.claude.com/docs/en/build-with-claude/tool-use/overview | Claude docs: Tool use overview | OK | ai-agents-mcp, api-tools-structured |
| https://modelcontextprotocol.io/docs/getting-started/intro | Model Context Protocol: What is MCP? | OK | ai-agents-mcp |
| https://modelcontextprotocol.io/docs/learn/architecture | Model Context Protocol: Architecture overview | OK | ai-agents-mcp, api-tools-structured |
| https://huggingface.co/learn/cookbook/en/rag_evaluation | Hugging Face Cookbook: RAG evaluation | OK | ai-evaluation, rag-pipeline-chunking, rag-embeddings-retrieval, rag-prompt-citations-eval, rag-failures-freshness |
| https://huggingface.co/learn/cookbook/en/advanced_rag | Hugging Face Cookbook: Advanced RAG | OK | rag-pipeline-chunking, rag-embeddings-retrieval, rag-prompt-citations-eval, rag-failures-freshness |
| https://platform.claude.com/docs/en/build-with-claude/context-windows | Claude docs: Context windows | OK | inf-tokens-latency, api-messages-sampling |
| https://huggingface.co/docs/text-generation-inference/conceptual/streaming | Hugging Face TGI: Streaming | OK | inf-tokens-latency, inf-troubleshooting, api-messages-sampling |
| https://huggingface.co/docs/transformers/en/llm_tutorial_optimization | Hugging Face Transformers: Optimizing LLMs for speed and memory | OK | inf-tokens-latency, inf-memory-kv-quant, inf-troubleshooting |
| https://docs.vllm.ai/en/latest/design/paged_attention/ | vLLM docs: Paged attention design | OK | inf-memory-kv-quant |
| https://docs.vllm.ai/en/latest/configuration/optimization.html | vLLM docs: Optimization and tuning | OK | inf-memory-kv-quant, inf-troubleshooting |
| https://docs.vllm.ai/en/latest/ | vLLM documentation | OK | inf-serving-stacks |
| https://docs.vllm.ai/en/latest/serving/online_serving/ | vLLM docs: OpenAI-compatible online serving | OK | inf-serving-stacks |
| https://docs.openvino.ai/2024/ovms_what_is_openvino_model_server.html | OpenVINO Model Server documentation | OK | inf-serving-stacks |
| https://huggingface.co/docs/text-generation-inference/conceptual/tensor_parallelism | Hugging Face TGI: Tensor parallelism | OK | inf-serving-stacks |
| https://platform.claude.com/docs/en/api/messages-streaming | Claude docs: Streaming messages | OK | api-messages-sampling |
| https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons | Claude docs: Handling stop reasons | OK | api-messages-sampling, api-tools-structured |
| https://platform.claude.com/docs/en/build-with-claude/structured-outputs | Claude docs: Structured outputs | OK | api-tools-structured |
| https://platform.claude.com/docs/en/api/errors | Claude docs: API errors | OK | api-errors-cost-trace |
| https://platform.claude.com/docs/en/api/rate-limits | Claude docs: Rate limits | OK | api-errors-cost-trace |
| https://developers.openai.com/api/docs/guides/error-codes | OpenAI docs: Error codes | OK | api-errors-cost-trace |
| https://developers.openai.com/api/docs/guides/rate-limits | OpenAI docs: Rate limits | OK | api-errors-cost-trace |

## Fetched but not cited

- https://docs.openvino.ai/2024/openvino-workflow/model-server/ovms_docs_llm_reference.html : returned only navigation text (no usable content); not cited.

## Failed or unusable (not cited)

| URL | Result |
|---|---|
| https://www.atlassian.com/incident-management/kpis/common-metrics | Fetched twice; only site navigation returned, no article body |
| https://www.atlassian.com/incident-management/kpis/severity-levels | Only site navigation returned |
| https://www.atlassian.com/incident-management/incident-response/incident-communication | HTTP 404 |
| https://genai.owasp.org/llmrisk/llm062025-excessiveagency/ | HTTP 404 |
| https://docs.vllm.ai/en/latest/serving/openai_compatible_server.html | Redirect stub only; the redirect target (online_serving) was fetched and is cited |
| https://docs.anthropic.com/... and https://platform.openai.com/docs/guides/error-codes | 301 redirects; the redirect targets on platform.claude.com and developers.openai.com were fetched and are cited |

## Notes

- Support-lifecycle lessons on severity levels and support metrics (first response, resolution time, backlog, reopen, CSAT, deflection) rest on uncontroversial practitioner knowledge; no fetched source defined them. Those lessons cite Google SRE pages only for incident roles, communication and postmortems.
- Rules of thumb not in a fetched source: int4 about 0.5 byte per parameter, 10-20 percent runtime overhead, BM25 and reciprocal rank fusion, precision and recall formulas, worked KV-cache arithmetic for a hypothetical model.

## Build

Content is authored in `_src/` (lessons as markdown, items as JS modules) and compiled with `node _src/build.mjs`; `node validate.mjs` checks the output. Re-run both after edits.
