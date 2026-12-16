---
id: inf-memory-kv-quant
module: inference
order: 2
title: Memory, KV cache, quantisation and hardware sizing
minutes: 9
difficulty: intermediate
sources: HF_OPT, VLLM_PA, VLLM_OPT
keyPoints:
- Weight memory is roughly parameters times bytes per parameter: about 2 GB per billion parameters in fp16/bf16.
- The KV cache grows with sequence length and with concurrent requests, and often decides how many users fit.
- Quantisation to 8-bit or 4-bit cuts weight memory sharply, may cost some accuracy and sometimes some speed.
- Grouped-query attention and paged KV allocation reduce cache cost.
- Size hardware from weights plus KV cache plus overhead, not from weights alone.
---
## Weights

Hugging Face's guide gives the rule of thumb: loading a model with X billion parameters needs roughly 4 x X GB in float32 and 2 x X GB in bfloat16 or float16. Examples from the guide: Llama-2-70b needs about 140 GB, Falcon-40b about 80 GB, and a 15.5B model about 31 GB in bfloat16.

| Precision | Bytes per parameter | 7B model | 13B model | 70B model |
|---|---|---|---|---|
| fp32 | 4 | 28 GB | 52 GB | 280 GB |
| fp16 / bf16 | 2 | 14 GB | 26 GB | 140 GB |
| int8 | 1 | 7 GB | 13 GB | 70 GB |
| int4 | about 0.5 | about 3.5 GB | about 6.5 GB | about 35 GB |

Real usage is higher than the table. In the guide's measurements, the 15.5B model used 29 GB at bfloat16, 15.2 GB at 8-bit and 9.5 GB at 4-bit.

## Quantisation

Quantisation stores weights in fewer bits. The guide explains the usual flow: weights are quantized, loaded, then dynamically dequantized to a higher precision for the computation. Consequences:

- Memory drops sharply, which can make a model fit on a smaller GPU.
- Output quality can change slightly; 4-bit may give different results from 8-bit or bf16, so test on your own tasks.
- Speed may not improve and can get slower because of the dequantization step, as the guide observed for bitsandbytes. Other formats and kernels behave differently, so measure.

## The KV cache

During decode, the model reuses stored key and value vectors for earlier tokens instead of recomputing them. The guide gives the count: two times sequence length times layers times attention heads times head dimension. For a 16,000-token input on its example model that was about 8 billion values, around 15 GB in float16, roughly half the weights.

A worked example for a hypothetical model with 32 layers, 32 key-value heads and head dimension 128 in fp16:

- Per token: 2 x 32 x 32 x 128 = 262,144 values x 2 bytes = 0.5 MiB.
- For one 4,096-token sequence: 2 GiB.
- For 16 concurrent sequences: 32 GiB.

If the model uses grouped-query attention with 8 key-value heads, the per-token cost falls to 128 KiB, and 16 sequences of 4,096 tokens need 8 GiB. The Hugging Face guide describes multi-query and grouped-query attention as the architectural fix for cache size, and notes Llama-2-70b uses GQA.

So the practical capacity question is: after weights, how much memory remains for cache, and how many tokens of cache does each request consume?

## Paged allocation

vLLM's design stores the KV cache in fixed-size blocks, which lets the server allocate memory as sequences grow instead of reserving the maximum up front. When it runs short of cache space, vLLM preempts requests and recomputes them later, which raises latency, and its documentation lists the remedies: allow more memory to the cache with `gpu_memory_utilization`, reduce `max_num_seqs` or `max_num_batched_tokens`, or increase `tensor_parallel_size` to spread weights across GPUs.

## CPU, GPU and other accelerators

- **GPU or accelerator memory** is the constraint for most large models; weights plus cache must fit there, or be split across devices with tensor or pipeline parallelism.
- **CPU inference** uses system RAM, which is larger but slower per token; it is suitable for small or heavily quantized models and low concurrency.

## A sizing checklist

1. Weights = parameters x bytes per parameter.
2. Add 10 to 20 percent runtime overhead (an estimate; verify on the platform).
3. KV cache = per-token cache x average context x concurrent requests.
4. Compare to usable device memory, leaving headroom.
5. Test with realistic prompt lengths and concurrency.
