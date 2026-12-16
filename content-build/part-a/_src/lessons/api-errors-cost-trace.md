---
id: api-errors-cost-trace
module: llm-apis
order: 3
title: Errors, rate limits, retries, cost and reading a trace
minutes: 10
difficulty: intermediate
sources: CLAUDE_ERR, CLAUDE_RL, OAI_ERR, OAI_RL
keyPoints:
- Read the status code, the error type, the message and the request ID; the body usually names the problem.
- 401 is credentials, 403 permission, 400 a bad request (including too-long prompts), 429 a limit, 5xx and timeouts the provider side.
- Not every 429 is retryable: spend or credit limits will keep failing until someone acts.
- Retry only what is safe: honor retry-after, use exponential backoff with jitter, cap attempts, and avoid duplicate side effects.
- Cost is tokens times price, and input tokens usually dominate in RAG and agent loops.
---
## Reading the error

Anthropic's API returns a JSON error with a type and a request ID:

```json
{
  "type": "error",
  "error": {
    "type": "rate_limit_error",
    "message": "Number of request tokens has exceeded your per-minute rate limit."
  },
  "request_id": "req_018EeWyXxfu5pfWkrYcMdjWG"
}
```

The documented status codes and types include: 400 `invalid_request_error`, 401 `authentication_error`, 402 `billing_error`, 403 `permission_error`, 404 `not_found_error`, 409 `conflict_error`, 413 `request_too_large`, 429 `rate_limit_error`, 500 `api_error`, 504 `timeout_error`, and 529 `overloaded_error`. OpenAI's error guide lists similar families: several 401 causes (incorrect key, wrong organization, IP not authorized), 429 variants, 500 and 503. Always capture the request ID.

| Status | Usual meaning | First check |
|---|---|---|
| 400 | Bad body, or prompt too long | Field names, model name, token count versus context window |
| 401 | Key wrong, revoked, expired, pasted with a space | Key, environment, org or project |
| 403 | Key lacks permission for the resource | Workspace or project settings |
| 404 | Wrong path or model name | URL, base URL, model ID |
| 413 | Request body too large | Attachments, history size |
| 429 | Rate limit, ramp limit, or spend limit | Error code, `retry-after`, usage tier |
| 500, 529, 503 | Provider problem or overload | Status page, retry |
| Timeout | Long generation or network | Use streaming, raise client timeout |

A prompt that exceeds the context window gives a 400 "prompt is too long" in Anthropic's API.

## Not all 429s are alike

Anthropic's documentation says a monthly spend-cap 429 has no `retry-after` header and keeps failing until access resumes, and that a sharp increase in usage can cause a 429 even when you are under your limits ("ramp limits"). The body carries an `error_code` such as `enforced_spend_limit_reached` or `ramp_limit_exceeded` to tell them apart. OpenAI's guide likewise separates rate limit, `slow_down`, spend limit and `credit_balance_exhausted`, and says not to retry billing or quota errors until the limit or balance is fixed. 
Rate limits cover requests per minute and tokens per minute; whichever is reached first throttles you. Anthropic reports remaining capacity in `anthropic-ratelimit-*` response headers; OpenAI uses `x-ratelimit-*` headers.

## Retries and idempotency

Rules of thumb that match both vendors' guidance:

- Retry connection errors, timeouts, 429 (when retryable) and 5xx.
- Honor `retry-after`; otherwise exponential backoff with jitter and a cap on attempts. Anthropic's SDK retries up to two times by default and follows `x-should-retry` if present.
- Do not stack retries: if your worker retries, disable SDK retries so attempts do not multiply.
- A text-generation request is safe to repeat, but a tool call that sends an email or opens a case is not. Retrying an agent step can repeat a side effect, so give such tools an idempotency key or check state before acting.

## Cost and token accounting

Cost is input tokens times input price plus output tokens times output price. In RAG and agent loops the input dominates: each loop iteration resends system prompt, tool definitions, retrieved passages and growing history. Worked example: 6,000 input and 400 output tokens per call, 5 calls per case, 2,000 cases per day gives 60 million input tokens and 4 million output tokens per day. Read prices from the provider's current pricing page. Use the `usage` field in each response for accounting; Anthropic splits input into `input_tokens`, `cache_read_input_tokens` and `cache_creation_input_tokens`, and cache reads do not count toward input-token rate limits.

## Reading an API trace

Given a failed call, walk this checklist:

1. Request: URL, headers (key redacted), model, parameters, message count.
2. Response: status, error type and message, request ID, `retry-after`.
3. Token counts versus the window.
4. Timing: start, headers arrived, failure.
5. Client: SDK version, retry settings, proxy.
6. Pattern: first call or after N minutes; one user or all.
