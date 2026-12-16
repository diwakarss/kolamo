---
id: ai-agents-mcp
module: ai-support-workflows
order: 2
title: Agents, tool calling and the Model Context Protocol
minutes: 9
difficulty: intermediate
sources: CLAUDE_TOOL, MCP_INTRO, MCP_ARCH, OWASP_LLM01
keyPoints:
- An agent is a loop: the model decides, your code runs a tool, the result goes back to the model, repeat until done.
- The model never executes tools itself for client tools; your application does, so your application enforces permissions.
- MCP standardizes how an application discovers and calls tools, resources and prompts on external servers.
- Give each tool the least privilege it needs and require approval for actions that change things.
- Log every tool call with its arguments, result and who approved it.
---
An agent is a loop around a model. The model reads the conversation and the list of available tools, and either answers or asks for a tool call. Your application runs the tool, appends the result, and calls the model again. The loop ends when the model produces a final answer or hits a limit you set.

## The tool-calling round trip

With Anthropic's API, for a client tool you define, the model replies with `stop_reason: "tool_use"` and one or more `tool_use` blocks naming the tool and its arguments. Your code runs the operation and sends back a `tool_result` block that carries the matching tool use ID. Then the model produces its answer. The documentation is explicit that client tools run in your application; only server tools such as web search run on the provider's infrastructure.

```mermaid
sequenceDiagram
  participant U as Agent user
  participant A as Application
  participant M as Model
  participant T as Ticket system
  U->>A: Summarise case 4471 and find similar cases
  A->>M: Messages plus tool definitions
  M-->>A: tool_use search_cases(query)
  A->>A: Check permission and arguments
  A->>T: Run search (read-only)
  T-->>A: Results
  A->>M: tool_result with results
  M-->>A: Final text answer
  A->>U: Answer with case links
```

The important line is "check permission and arguments". The model proposes; the application decides.

## What the Model Context Protocol adds

MCP is an open standard for connecting AI applications to external systems. Its architecture has a host (the AI application), one client per server connection, and servers that provide context. Servers can expose three primitives: tools (functions the model can invoke), resources (data such as file contents or records), and prompts (reusable templates). Clients discover them with list calls such as `tools/list` and run tools with `tools/call`. It uses JSON-RPC 2.0, and supports a local stdio transport and a Streamable HTTP transport for remote servers.

For a support organization the practical benefit is reuse: one MCP server for the ticket system or the knowledge base can serve several AI applications, instead of each application writing its own integration.

## Designing tools for support work

- **Narrow tools.** `get_case(id)` and `search_cases(query, product)` are better than a generic `run_sql(query)`.
- **Read before write.** Start with read-only tools. A tool that changes state (`add_internal_note`, `change_severity`, `send_reply`) needs approval.
- **Typed arguments.** Validate arguments in code. A model can produce a plausible but wrong ID.
- **Short, useful results.** Large tool results consume context and distract the model. Return the fields needed.
- **Clear descriptions.** The description is the model's only guide to when to use the tool.

## Human in the loop

A simple rule: the more irreversible or externally visible an action, the more review it needs.

| Action | Control |
|---|---|
| Read a case | Auto |
| Add an internal note | Auto with audit log |
| Draft a customer reply | Agent reviews and sends |
| Change severity, close, refund | Explicit approval by a named role |

OWASP's guidance on prompt injection recommends least privilege, handling privileged functions in code rather than through the model, and human approval for high-risk actions. An MCP server you did not write is also an input you should treat with care: review what it exposes before connecting it.

## Loop hygiene

Set a maximum number of iterations, a time budget and a token budget. Stop and hand to a human on repeated tool errors. Record the full trace (messages, tool calls, results) so you can replay a bad run later.
