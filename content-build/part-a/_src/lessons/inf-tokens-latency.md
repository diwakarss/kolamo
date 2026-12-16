---
id: inf-tokens-latency
module: inference
order: 1
title: Tokens, context window, latency and throughput
minutes: 8
difficulty: basic
sources: CLAUDE_CTX, HF_TGI_STREAM, HF_OPT
keyPoints:
- Models read and write tokens, not words; context window counts input and output together.
- Generation has two phases: prefill (process the prompt) and decode (produce tokens one at a time).
- Time to first token is dominated by queueing and prefill; tokens per second after that is decode speed.
- Latency is what one user feels; throughput is total tokens per second across all users, and the two trade against each other.
- Streaming does not shorten total time but greatly improves perceived latency.
---
## Tokens and the context window

A tokenizer splits text into tokens, which may be whole words, word pieces or single characters. English prose averages somewhat less than one token per word for common words and much more for code, identifiers, and non-English text, so always count with the model's own tokenizer instead of estimating from characters. Providers expose token counts in the response `usage` field and sometimes offer a counting endpoint.

The context window is the total a model can handle in one request. Anthropic's documentation states that everything counts: system prompt, all messages including tool results, tool definitions, and the output the model generates. Longer is not automatically better; the documentation notes accuracy and recall degrade as token count grows ("context rot"). If input alone exceeds the window, the API returns a 400 "prompt is too long" error.

## Two phases of generation

1. **Prefill.** The server processes the whole prompt in parallel and builds the key-value cache. Cost grows with prompt length. This sets the time to first token (TTFT), along with any time spent waiting in a queue.
2. **Decode.** The model produces one token at a time, each depending on all earlier tokens. Speed is measured in tokens per second, or time per output token (TPOT).

```mermaid
sequenceDiagram
  participant C as Client
  participant S as Server
  C->>S: Request with 3000-token prompt
  Note over S: Queue wait, then prefill
  S-->>C: First token (TTFT)
  loop Decode
    S-->>C: Next token
  end
  S-->>C: Final token and usage
```

## Worked numbers

A request has a 3,000-token prompt and a 300-token answer. Measured: queue plus prefill 0.8 s, decode 40 tokens per second.

- TTFT = 0.8 s.
- Decode time = 300 / 40 = 7.5 s.
- Total = 0.8 + 7.5 = 8.3 s.

Doubling the prompt length might raise TTFT to about 1.5 s but leaves decode almost unchanged. Doubling the answer length adds 7.5 s. So a "slow" complaint needs a question first: slow to start, or slow to finish?

## Latency versus throughput

Suppose one request alone decodes at 40 tokens per second. With 8 requests batched together, each might drop to 25 tokens per second, but the server now produces 8 x 25 = 200 tokens per second in total. Individual latency got worse by 37%, and aggregate throughput rose fivefold. Operators choose a point on this curve: interactive chat wants low per-request latency, offline batch jobs want maximum total throughput.

| Metric | Meaning | Who feels it |
|---|---|---|
| TTFT | Request sent to first token | User waiting for something to appear |
| TPOT or tokens/s | Speed after the first token | User reading a stream |
| End-to-end latency | Request to last token | Calling programs, timeouts |
| Throughput | Total tokens/s or requests/s | Operator, cost per token |
| Queue time | Wait before processing starts | Everyone at high load |

## Streaming

With streaming, the server sends tokens as they are produced, over server-sent events. Hugging Face's text-generation-inference docs give the example of a system generating 100 tokens per second producing 1000 tokens: without streaming the user waits 10 seconds, with streaming they see output immediately and half the answer after five seconds, while end-to-end latency stays the same. That makes streaming a UX tool, not a speedup. It also changes error handling: failures can appear after a 200 response has already started.

## What to measure when a customer says "slow"

Ask for TTFT and tokens per second separately, prompt and output token counts, concurrency at the time, and whether the first request after idle is slower (model loading or cold cache). Compare with the same request on an idle server. If a single request is fast and many concurrent requests are slow, you have a capacity or queueing question, not a model speed question.
