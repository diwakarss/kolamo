---
id: inf-serving-stacks
module: inference
order: 3
title: Serving stacks, batching and scaling
minutes: 8
difficulty: intermediate
sources: VLLM, VLLM_ONLINE, OVMS, HF_TGI_TP
keyPoints:
- An inference server loads the model, schedules requests, batches them, and exposes an API; many expose an OpenAI-compatible one.
- Continuous batching adds and removes requests from the running batch at token boundaries, which keeps the device busy.
- vLLM and OpenVINO Model Server are two serving stacks with different strengths and hardware focus.
- Scale with concurrency limits and queues first, then replicas, then bigger or sharded deployments.
- Client code can often switch between stacks by changing the base URL and model name.
---
## What a serving stack does

A model file is not a service. A serving stack:

1. Loads weights onto the device.
2. Accepts requests over an API.
3. Schedules and batches them.
4. Manages memory for the KV cache.
5. Streams tokens back, reports metrics, and handles errors and limits.

## Batching

Static batching waits for a group of requests and runs them together, so short requests wait for the longest. **Continuous batching** lets requests join and leave the batch each step, so the device stays busy and a finished request frees its slot immediately. vLLM's documentation lists continuous batching, chunked prefill and prefix caching among its features, and OpenVINO Model Server's documentation lists continuous batching under efficient LLM serving. Chunked prefill splits long prompts so they do not stall decoding for other users.

## Stacks at concept level

| Stack | What it is | Notes |
|---|---|---|
| OpenAI-compatible server | Any server implementing the `/v1/chat/completions` style API | Lets existing client libraries work by changing base URL |
| vLLM | Open-source LLM inference and serving library | Documents PagedAttention, continuous batching, quantization formats such as FP8, INT8, INT4, GPTQ, AWQ and GGUF, and an OpenAI-compatible server |
| OpenVINO Model Server (OVMS) | Server for models optimized with OpenVINO | Documents OpenAI-style chat, completions, embeddings and reranking endpoints, plus TensorFlow Serving and KServe APIs, with metrics and dynamic shapes |
| Hugging Face TGI | Text-generation server | Documents streaming over server-sent events and tensor parallelism for supported models |

vLLM's online serving page shows launching with `vllm serve <model>` and lists endpoints such as `/v1/completions`, `/v1/chat/completions` and `/v1/embeddings`. Chat requests require a chat template; without one they fail. A client then looks like:

```python
from openai import OpenAI
client = OpenAI(base_url="http://localhost:8000/v1", api_key="EMPTY")
resp = client.chat.completions.create(
    model="my-model",
    messages=[{"role": "user", "content": "Hello"}],
)
```

The port shown here is an example; check your server's configuration.

When a customer says "it works with the OpenAI client but fails here", compare exact request fields. Compatible does not mean identical: unsupported parameters, differing error bodies and different token limits are the usual causes.

## Scaling and concurrency

- **Concurrency limits.** Servers have settings for maximum simultaneous sequences and batched tokens. Past the limit requests queue, and TTFT rises. TGI exposes `--max_concurrent_requests` and returns an `overloaded` error when exceeded, so clients can retry or show a busy message.
- **Vertical.** Larger device memory, or quantization.
- **Tensor parallelism.** Split each layer across several GPUs so a model larger than one device fits, at the cost of communication.
- **Horizontal.** Multiple replicas behind a load balancer. Route sessions carefully if you rely on prefix caching.
- **Autoscaling** has a cold-start cost: loading a large model can take minutes.

## Observability

Require metrics: requests in flight, queue length, TTFT and per-token latency percentiles, tokens per second, cache utilization, preemption count, error rate by status code. vLLM exposes Prometheus metrics and OVMS lists metrics among its features. Without them every performance case is guesswork.

## Capacity example

A single replica sustains 200 output tokens per second in aggregate. Average answer is 250 tokens. That is about 0.8 requests per second at saturation, or about 48 per minute. A customer who expects 100 requests per minute needs at least three replicas, plus headroom, or a faster configuration. Run the arithmetic before arguing about tuning.
