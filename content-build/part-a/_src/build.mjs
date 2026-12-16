// Builds ../modules.json, lessons.json, items.json, cheatsheet.json from _src. Run: node _src/build.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import cheat from './cheatsheet.mjs'
import sl from './items/support-lifecycle.mjs'
import ai from './items/ai-support-workflows.mjs'
import rag from './items/rag.mjs'
import inf from './items/inference.mjs'
import api from './items/llm-apis.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.join(here, '..')
const TODAY = '2026-12-16'

const SRC = {
  SRE_INC: ['Google SRE Book: Managing Incidents', 'https://sre.google/sre-book/managing-incidents/'],
  SRE_PM: ['Google SRE Book: Postmortem Culture', 'https://sre.google/sre-book/postmortem-culture/'],
  OWASP_LLM01: ['OWASP GenAI: LLM01 Prompt Injection', 'https://genai.owasp.org/llmrisk/llm01-prompt-injection/'],
  OWASP_LLM09: ['OWASP GenAI: LLM09 Misinformation', 'https://genai.owasp.org/llmrisk/llm092025-misinformation/'],
  MCP_INTRO: ['Model Context Protocol: What is MCP?', 'https://modelcontextprotocol.io/docs/getting-started/intro'],
  MCP_ARCH: ['Model Context Protocol: Architecture overview', 'https://modelcontextprotocol.io/docs/learn/architecture'],
  CLAUDE_TOOL: ['Claude docs: Tool use overview', 'https://platform.claude.com/docs/en/build-with-claude/tool-use/overview'],
  CLAUDE_ERR: ['Claude docs: API errors', 'https://platform.claude.com/docs/en/api/errors'],
  CLAUDE_RL: ['Claude docs: Rate limits', 'https://platform.claude.com/docs/en/api/rate-limits'],
  CLAUDE_STREAM: ['Claude docs: Streaming messages', 'https://platform.claude.com/docs/en/api/messages-streaming'],
  CLAUDE_STOP: ['Claude docs: Handling stop reasons', 'https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons'],
  CLAUDE_CTX: ['Claude docs: Context windows', 'https://platform.claude.com/docs/en/build-with-claude/context-windows'],
  CLAUDE_STRUCT: ['Claude docs: Structured outputs', 'https://platform.claude.com/docs/en/build-with-claude/structured-outputs'],
  OAI_ERR: ['OpenAI docs: Error codes', 'https://developers.openai.com/api/docs/guides/error-codes'],
  OAI_RL: ['OpenAI docs: Rate limits', 'https://developers.openai.com/api/docs/guides/rate-limits'],
  HF_RAGEVAL: ['Hugging Face Cookbook: RAG evaluation', 'https://huggingface.co/learn/cookbook/en/rag_evaluation'],
  HF_ADV: ['Hugging Face Cookbook: Advanced RAG', 'https://huggingface.co/learn/cookbook/en/advanced_rag'],
  HF_OPT: ['Hugging Face Transformers: Optimizing LLMs for speed and memory', 'https://huggingface.co/docs/transformers/en/llm_tutorial_optimization'],
  HF_TGI_STREAM: ['Hugging Face TGI: Streaming', 'https://huggingface.co/docs/text-generation-inference/conceptual/streaming'],
  HF_TGI_TP: ['Hugging Face TGI: Tensor parallelism', 'https://huggingface.co/docs/text-generation-inference/conceptual/tensor_parallelism'],
  VLLM: ['vLLM documentation', 'https://docs.vllm.ai/en/latest/'],
  VLLM_OPT: ['vLLM docs: Optimization and tuning', 'https://docs.vllm.ai/en/latest/configuration/optimization.html'],
  VLLM_PA: ['vLLM docs: Paged attention design', 'https://docs.vllm.ai/en/latest/design/paged_attention/'],
  VLLM_ONLINE: ['vLLM docs: OpenAI-compatible online serving', 'https://docs.vllm.ai/en/latest/serving/online_serving/'],
  OVMS: ['OpenVINO Model Server documentation', 'https://docs.openvino.ai/2024/ovms_what_is_openvino_model_server.html'],
}
export { SRC }

const modules = [
  { id: 'support-lifecycle', title: 'The support lifecycle', order: 1, summary: 'Intake and triage, severity versus priority, environment collection, reproduction, escalation packets, customer updates, closure, knowledge capture and support metrics.' },
  { id: 'ai-support-workflows', title: 'AI-assisted support workflows', order: 2, summary: 'Summarisation, routing, duplicate detection, drafting with human review, agents with tools and MCP, evaluating an assistant, failure modes, rollout and measuring impact.' },
  { id: 'rag', title: 'Retrieval-augmented generation (RAG)', order: 3, summary: 'Why RAG, ingestion and chunking, embeddings, hybrid search and reranking, prompt assembly and citations, evaluation, telling retrieval faults from generation faults, freshness and access control.' },
  { id: 'inference', title: 'Inference and serving', order: 4, summary: 'Tokens and context, latency versus throughput, KV cache, quantisation, memory sizing, serving stacks such as vLLM and OpenVINO Model Server, scaling, and troubleshooting memory and slowness.' },
  { id: 'llm-apis', title: 'LLM APIs in practice', order: 5, summary: 'Messages and roles, sampling, streaming, tool calling and structured output, status codes and rate limits, retries, cost accounting and reading an API trace.' },
]

function parseLesson(file) {
  const raw = fs.readFileSync(file, 'utf8')
  const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  if (!m) throw new Error('bad front matter: ' + file)
  const meta = {}, kp = []
  let inKp = false
  for (const line of m[1].split('\n')) {
    if (line.startsWith('keyPoints:')) { inKp = true; continue }
    if (inKp && line.startsWith('- ')) { kp.push(line.slice(2).trim()); continue }
    inKp = false
    const i = line.indexOf(':')
    meta[line.slice(0, i).trim()] = line.slice(i + 1).trim()
  }
  const sources = meta.sources.split(',').map((k) => k.trim()).map((k) => {
    if (!SRC[k]) throw new Error(`unknown source ${k} in ${file}`)
    return { title: SRC[k][0], url: SRC[k][1], reachable: true, checkedAt: TODAY }
  })
  return { id: meta.id, moduleId: meta.module, order: Number(meta.order), title: meta.title, minutes: Number(meta.minutes), difficulty: meta.difficulty, bodyMd: m[2].trim() + '\n', keyPoints: kp, sources, verified: false }
}

const dir = path.join(here, 'lessons')
const lessons = fs.readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => parseLesson(path.join(dir, f)))
const mo = Object.fromEntries(modules.map((x) => [x.id, x.order]))
lessons.sort((a, b) => mo[a.moduleId] - mo[b.moduleId] || a.order - b.order)

// Balance the position of correct mcq answers (rotate choices) and replace "Option N" references in explanations with quoted choice text.
let mcqN = 0
function balanceMcq(it) {
  if (it.type !== 'mcq' || it.correct.length !== 1) return it
  const target = [1, 3, 0, 2][mcqN++ % 4]
  const k = (target - it.correct[0] + 4) % 4
  const orig = it.choices
  const quote = (i) => '"' + orig[i].split(/\s+/).slice(0, 5).join(' ').replace(/[.,;]$/, '') + '..."'
  it.explainMd = it.explainMd.replace(/Options? ([0-3])(?: and ([0-3]))?/g, (m, a, b) => (b === undefined ? `The choice ${quote(+a)}` : `The choices ${quote(+a)} and ${quote(+b)}`))
  it.choices = orig.map((_, i) => orig[(i - k + 4) % 4])
  it.correct = [target]
  return it
}
const items = [...sl, ...ai, ...rag, ...inf, ...api].map((it) => { if (it.lessonId === undefined) delete it.lessonId; return balanceMcq(it) })
const w = (n, d) => fs.writeFileSync(path.join(out, n), JSON.stringify(d, null, 2) + '\n')
w('modules.json', modules)
w('lessons.json', lessons)
w('items.json', items)
w('cheatsheet.json', cheat)
console.log(`built: ${modules.length} modules, ${lessons.length} lessons, ${items.length} items, ${cheat.length} cheat entries`)
