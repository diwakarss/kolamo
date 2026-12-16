---
id: inf-troubleshooting
module: inference
order: 4
title: Troubleshooting out-of-memory and slow responses
minutes: 9
difficulty: advanced
sources: VLLM_OPT, HF_OPT, HF_TGI_STREAM
keyPoints:
- Out-of-memory errors at startup mean weights do not fit; errors under load mean the KV cache or activations do not.
- Slow responses split into slow to start (queue, prefill, cold start) and slow to finish (decode speed, long output, contention).
- Reproduce with one request on an idle server, then add concurrency to see where it degrades.
- Reduce context length, concurrency or batch size, or quantize or add devices, in that order of cost.
- Collect version, hardware, model, precision, launch arguments, prompt and output sizes, concurrency, logs and metrics.
---
## Out-of-memory

First ask when it happens.

| When | Likely cause | Typical remedies |
|---|---|---|
| At model load | Weights larger than device memory | Smaller model, quantize, more devices with tensor parallelism |
| On the first long prompt | Prefill activations or cache for that length | Lower maximum context, lower batched tokens |
| After running a while under load | KV cache growth from concurrency, or fragmentation, or another process using the device | Lower concurrency, check other processes, restart and monitor |
| Only with one customer's documents | Very long inputs | Enforce input limits, truncate or summarize |

A representative log:

```text
torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 2.00 GiB.
GPU 0 has a total capacity of 23.65 GiB of which 1.10 GiB is free.
```

Read it: the device has 23.65 GiB, 1.10 free, and the next allocation wanted 2.00. The allocation is one burst, but the real question is what filled the rest. Check what else is on the device with `nvidia-smi` and compare the memory at idle after load with the memory under load.

vLLM's documentation describes a related case: when it runs short of KV cache space it preempts and recomputes requests, which adds latency, and suggests raising `gpu_memory_utilization` or `tensor_parallel_size` for more cache memory, or lowering `max_num_seqs` or `max_num_batched_tokens`. It also points to preemption counts in its metrics as a signal.

## Slow responses

Split the complaint using the phases from the first lesson.

**Slow to start (high TTFT):**
- Queueing: requests waiting because concurrency is saturated.
- Long prompts: prefill cost grows with prompt size, and a RAG system that stuffs 30 passages into every prompt pays for it every time.
- Cold start: model not loaded or first request compiling kernels or loading the cache.
- Network or proxy buffering: a proxy that buffers streaming responses makes TTFT look like total time.

**Slow to finish (low tokens per second):**
- Too many concurrent users sharing the device.
- Memory pressure causing preemption and recompute.
- Quantization format with slow kernels on that hardware, or CPU fallback because the GPU was not detected.
- Very long outputs: a 2,000-token answer at 40 tokens per second takes 50 s. Check `max_tokens` and whether the model rambles.

## A systematic approach

1. Get one concrete slow request: timestamps, prompt tokens, output tokens, request ID.
2. Replay it alone on the same server. Fast alone means contention; slow alone means model, hardware or configuration.
3. Compute tokens per second from output tokens and decode time, and compare with the expected range for the hardware.
4. Check device utilization, memory, and whether the process is on the intended device.
5. Add concurrency step by step (1, 2, 4, 8, 16) and plot TTFT and tokens per second. The knee in the curve is capacity.
6. Change one setting at a time and re-measure.

Example benchmark reading: at 1 user, TTFT 0.7 s and 42 tokens/s; at 16 users, TTFT 6.4 s and 9 tokens/s each, aggregate 144 tokens/s. Aggregate throughput rose from 42 to 144, so the server is working, but each user gets a quarter of the speed. The fix is capacity or a lower concurrency limit with queueing, not a model change.

## What to collect from a customer

- Product and server version, driver and runtime versions.
- Hardware: device model, memory, number of devices, CPU and RAM.
- Model name, size, precision or quantization format.
- Launch command or configuration file, with secrets removed.
- Representative prompt and output token counts, `max_tokens`.
- Concurrency and request rate at the time of the problem.
- Server logs around the incident with timestamps and time zone.
- Metrics screenshots or exports: utilization, memory, queue length, latency percentiles.
- Whether the problem is constant, periodic, or began after a change.
