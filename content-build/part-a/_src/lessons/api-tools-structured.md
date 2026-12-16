---
id: api-tools-structured
module: llm-apis
order: 2
title: Tool calling round trip and structured output
minutes: 8
difficulty: intermediate
sources: CLAUDE_TOOL, CLAUDE_STRUCT, CLAUDE_STOP, MCP_ARCH
keyPoints:
- You declare tools with a name, description and JSON Schema; the model replies with a call, and your code executes it.
- Each tool result must be returned with the matching tool call ID, in the next request, along with the assistant message that contained the call.
- Missing or wrong arguments are usually a description or schema problem; the model may guess a value for a missing required parameter.
- Structured output constrains the response to a schema so downstream code can parse it; check the stop reason before parsing.
- Validate everything in code anyway: schema-valid does not mean correct.
---
## The round trip

Anthropic's tool use documentation shows the sequence for a client tool, one that runs in your application:

1. Send `tools` (each with `name`, `description`, `input_schema`) and the user message.
2. The response has `stop_reason: "tool_use"` and a `tool_use` block with an `id`, the tool `name` and an `input` object.
3. Your code runs the function.
4. Send a new request with the original messages, the assistant message that contained the `tool_use` block, and a user message with a `tool_result` block carrying `tool_use_id` equal to that `id`.
5. The model answers, or asks for another tool; loop until it stops asking.

```json
{"type": "tool_use", "id": "toolu_01A", "name": "get_case",
 "input": {"case_id": "4471"}}
```
```json
{"type": "tool_result", "tool_use_id": "toolu_01A",
 "content": "{\"status\": \"open\", \"severity\": 2}"}
```

OpenAI-style APIs follow the same idea with different field names (a `tool_calls` array on the assistant message and messages with role `tool`); check the reference for the API you support.

```mermaid
sequenceDiagram
  participant App
  participant API as LLM API
  App->>API: messages and tools
  API-->>App: stop_reason tool_use with call id
  App->>App: Run the function
  App->>API: history, assistant message, tool_result with same id
  API-->>App: Final text, stop_reason end_turn
```

## Common failures

| Symptom | Likely cause |
|---|---|
| 400 error mentioning a tool result without a matching call | The assistant message with the `tool_use` block was not included, or IDs do not match |
| Model never calls the tool | Vague description, or tool choice setting; the docs say a system prompt instruction can push the model to use tools more or less |
| Model calls with a guessed argument | Required parameter missing from the user message; the docs note a model may infer a plausible value |
| Same tool called repeatedly | Result unhelpful or error text unclear, or no loop limit |
| Tool call arrives with malformed JSON when streaming | Partial input assembled incorrectly, or truncated by `max_tokens` |
| Tool result very large | Context fills; return only needed fields |

Report tool errors back to the model as results with a clear message instead of crashing the loop; it can then correct arguments or explain to the user.

When the stack uses MCP, the host discovers tools with `tools/list` and runs them with `tools/call`, then feeds the result back to the model in the provider's own format. A failure can occur in either layer, so look at the MCP trace and the model API trace separately.

## Structured output

Free text is hard to parse. Anthropic's structured outputs feature constrains the response to a JSON schema via `output_config.format` with `type: "json_schema"`, and strict tool use (`strict: true`) validates tool names and inputs against the schema. The documentation lists unsupported schema features (for example recursive schemas) and says the first use of a schema adds some latency while the grammar compiles, then it is cached. Other providers offer similar JSON modes or schema-constrained decoding with their own limits.

Practical rules:

- Check `stop_reason`. A response cut off by `max_tokens` can be incomplete JSON.
- Keep schemas simple; use enums for closed sets.
- Validate again in your code, and check business rules: a valid `severity` of 1 for a typo-level case is still wrong.
- Provide a repair or fallback path for parse failures instead of failing the whole workflow.

Example schema for a routing result:

```json
{"type": "object",
 "properties": {
   "product": {"type": "string", "enum": ["server", "sdk", "cli"]},
   "severity": {"type": "integer"},
   "needs_human": {"type": "boolean"}},
 "required": ["product", "severity", "needs_human"],
 "additionalProperties": false}
```
