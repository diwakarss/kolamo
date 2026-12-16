---
id: api-messages-sampling
module: llm-apis
order: 1
title: Messages, roles, sampling parameters and streaming
minutes: 8
difficulty: basic
sources: CLAUDE_STREAM, CLAUDE_CTX, CLAUDE_STOP, HF_TGI_STREAM
keyPoints:
- A request is a list of messages with roles; the model is stateless, so you resend the history each turn.
- The system prompt sets behavior and rules; user and assistant messages carry the conversation.
- Temperature and top-p control randomness; max tokens caps the output and a low value truncates answers.
- The stop reason tells you why generation ended and whether the output is complete.
- Streaming sends events as tokens are generated, so errors can arrive after a 200 status.
---
## Messages and roles

Chat-style LLM APIs take a list of messages. Each has a role and content:

- **system** (a separate `system` field in Anthropic's Messages API, a message with role `system` in OpenAI-style APIs): instructions about behavior, format and constraints.
- **user**: what the person or application says.
- **assistant**: earlier model replies, which you send back as history.
- **tool** results: output of tools the model asked for (covered in the next lesson).

The API holds no conversation memory. Every call must include the history you want the model to see. That is why cost and latency rise as a chat grows, and why a "forgot what I said" complaint often means the application stopped sending older messages, or truncated them to fit the context window. Anthropic's documentation states that everything in the request counts toward the window: system prompt, all messages including tool results, tool definitions, and the output.

```json
{
  "model": "example-model",
  "max_tokens": 512,
  "system": "You are a support assistant. Answer from the provided articles only.",
  "messages": [
    {"role": "user", "content": "How do I raise the context limit?"},
    {"role": "assistant", "content": "Which server are you running?"},
    {"role": "user", "content": "vLLM"}
  ]
}
```

## Sampling parameters

At each step the model produces a probability distribution over next tokens, and a token is sampled from it.

| Parameter | Effect | Typical use |
|---|---|---|
| temperature | Scales randomness. Near 0 is nearly deterministic; higher gives more varied output | Low for extraction, classification and support answers; higher for brainstorming |
| top_p | Samples only from the smallest set of tokens whose probabilities sum to p | Often adjust either temperature or top_p, not both |
| max_tokens | Upper bound on generated tokens | Set to a realistic answer size |
| stop sequences | Strings that end generation | Structured delimiters |

Even at temperature 0, outputs are not guaranteed to be identical across runs or providers; the Hugging Face guide notes that results with and without a key-value cache can differ slightly because of numerical kernels. Do not promise customers bit-exact repeatability. Parameter names and valid ranges differ by provider and model, so check the specific API reference; some newer models restrict or ignore some parameters.

## Max tokens and truncation

If the answer reaches `max_tokens` the model stops mid-sentence. Anthropic's documentation lists the stop reasons: `end_turn` (finished naturally), `max_tokens` (hit your limit), `stop_sequence`, `tool_use`, `pause_turn`, `refusal`, and `model_context_window_exceeded`. A stop reason is not an error; it appears in a successful response body. A truncated answer shows `max_tokens`, which is the first thing to check for "answers cut off" tickets. A JSON answer cut off at the limit will not parse.

## Streaming

With `stream: true` the server sends server-sent events as tokens are produced. For Anthropic's API, `stop_reason` is null in the first event and appears only in a later `message_delta` event. Streaming improves perceived latency without shortening total time, as the text-generation-inference docs illustrate: 1000 tokens at 100 tokens per second takes 10 seconds either way, but a streaming user sees half after five.

Streaming consequences for support:

- An error can occur after a 200 response has begun. Anthropic's documentation states this and says the SDK does not retry an error in a stream.
- Proxies and gateways that buffer responses defeat streaming; the symptom is "nothing for 20 seconds, then everything".
- Partial output may already have been shown to the user when a failure arrives, so the client needs a policy: discard, mark incomplete, or retry.

## Quick triage questions

1. Which model and API version?
2. What was the full request body (redacted)?
3. What was the stop reason and the `usage` counts?
4. Was streaming on? Through a proxy?
5. Did anything change: model name, prompt, parameter values?
