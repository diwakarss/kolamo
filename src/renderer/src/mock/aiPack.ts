// Mock content: "Supporting AI and developer tools" (4 modules, 10 lessons, 30 items). Realistic enough to design against.
import type { CheatEntry, Difficulty, PackItem, PackLesson, PackManifest, SourceRef } from '../../../shared/pack'

const NOW = '2026-12-10T09:00:00.000Z'
const src = (title: string, url: string, reachable: boolean | null = true): SourceRef => ({ title, url, reachable, checkedAt: reachable === null ? undefined : '2026-12-09T18:20:00.000Z' })

export const AI_MANIFEST: PackManifest = {
  schema: 1,
  id: 'ai-devtools-support',
  title: 'Supporting AI and developer tools',
  subtitle: 'Support lifecycle, AI workflows, builds and reading failures',
  description: 'Prepares you to support engineers who build with AI and developer tooling: triage and reproduce, explain how LLM applications work, read build and runtime failures, and talk about performance.',
  goal: 'interview',
  origin: 'builtin',
  capabilities: [],
  instruments: [{ id: 'numeric', purpose: 'Estimate memory, latency and downtime: the sums a support engineer does on a call.' }],
  accent: '#0d9488',
  icon: 'Cpu',
  createdAt: NOW,
  updatedAt: NOW,
  version: 3,
  modules: [
    { id: 'lifecycle', title: 'Support lifecycle and triage', summary: 'How a case moves from report to resolution, and how to write one that can be reproduced.', order: 1 },
    { id: 'ai-workflows', title: 'AI-assisted support workflows', summary: 'Where language models help, how retrieval grounds them, and what serving looks like.', order: 2 },
    { id: 'builds', title: 'How software gets built', summary: 'Compile, link and load; build systems and libraries.', order: 3 },
    { id: 'failures', title: 'Reading failures and performance', summary: 'Python and C++ failures, and profilers.', order: 4 }
  ]
}

const L = (
  id: string, moduleId: string, order: number, title: string, minutes: number, difficulty: Difficulty,
  bodyMd: string, keyPoints: string[], sources: SourceRef[], verified = true
): PackLesson => ({ id, moduleId, order, title, minutes, difficulty, bodyMd, keyPoints, sources, verified })

export const AI_LESSONS: PackLesson[] = [
  L('case-lifecycle', 'lifecycle', 1, 'From report to resolution', 6, 'basic',
`A support case is a small investigation with a deadline. Every case moves through the same six stages, and most wasted time comes from skipping one.

\`\`\`mermaid
flowchart LR
  A[Intake] --> B[Triage]
  B --> C[Reproduce]
  C --> D[Diagnose]
  D --> E[Resolve]
  E --> F[Follow up]
  C -. cannot reproduce .-> A
\`\`\`

**Triage** decides severity and owner using two questions: how many people are blocked, and is there a workaround? A single developer who cannot compile is lower severity than a CI fleet that cannot publish.

**Reproduce before you theorise.** A reproduction turns an opinion into an experiment. If you cannot reproduce, the next step is to *improve the report*, not to guess.

> Write down what you ruled out. The list is the most valuable thing you hand over on escalation.

**Follow up** closes the loop: confirm the fix worked in the reporter's environment, and decide whether the case taught you something worth adding to documentation.`,
    ['Triage on blast radius and workaround, not on who shouts loudest', 'Reproduce before you theorise', 'Record what you ruled out', 'Confirm the fix in the reporter\'s environment'],
    [src('Effective Troubleshooting (Google SRE book)', 'https://sre.google/sre-book/effective-troubleshooting/'), src('How to report bugs effectively', 'https://www.chiark.greenend.org.uk/~sgtatham/bugs.html')]),
  L('repro-case', 'lifecycle', 2, 'Writing a reproducible case', 5, 'basic',
`A reproducible case lets someone else see the failure in minutes. It has four parts:

1. **Environment**: OS, versions of the tool and of its dependencies, hardware (GPU model, driver) where relevant.
2. **Steps**: numbered, copy-pasteable commands.
3. **Expected versus actual**: what should happen, what happened, verbatim.
4. **Smallest failing input**: delete everything that does not change the outcome.

| Weak report | Strong report |
|---|---|
| "Build is broken" | "\`make -j8\` fails at link step on Ubuntu 22.04, gcc 12.3, after pulling commit \`a1b2c3\`" |
| "Model gives bad answers" | "Prompt X with temperature 0 returns Y; same prompt on version 1.2 returned Z" |

Minimising is a search problem. Halve the input, test, keep the half that still fails. Ten halvings reduce a thousand lines to one.`,
    ['Environment, steps, expected vs actual, smallest input', 'Quote errors verbatim', 'Minimise by halving'],
    [src('Minimal reproducible example', 'https://stackoverflow.com/help/minimal-reproducible-example')]),
  L('llm-help-limits', 'ai-workflows', 3, 'Where language models help, and where they mislead', 7, 'intermediate',
`A language model predicts likely text. That makes it excellent at **summarising a long log**, **drafting a reply**, **classifying a ticket** and **suggesting the next diagnostic step**, and unreliable at anything that needs a verified fact it was not given.

**Failure modes you will meet**

- *Confident invention*: a plausible flag name or API that does not exist.
- *Stale knowledge*: advice for last year's version of a tool.
- *Context loss*: a long conversation drifts and early constraints are dropped.

**Habits that make assisted support safe**

1. Give the model the artifact (log, config, version), not a description of it.
2. Ask for the evidence behind each claim and check it against documentation.
3. Treat output as a hypothesis to test, never as the answer to send.

> The skill being interviewed for is rarely "use AI". It is "know when the output is not to be trusted and how to check".`,
    ['Models are strong at summarising, classifying and drafting', 'Invention, staleness and context loss are the main failure modes', 'Provide artifacts; verify claims'],
    [src('Anthropic: Reduce hallucinations', 'https://docs.anthropic.com/en/docs/test-and-evaluate/strengthen-guardrails/reduce-hallucinations'), src('Anthropic: Prompt engineering overview', 'https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/overview')]),
  L('rag-basics', 'ai-workflows', 4, 'Retrieval-augmented generation for support knowledge', 9, 'intermediate',
`Retrieval-augmented generation (RAG) answers a question by first **looking up** relevant passages from your own documents, then handing them to the model together with the question.

\`\`\`mermaid
sequenceDiagram
  participant U as Engineer
  participant A as App
  participant V as Vector index
  participant M as Model
  U->>A: "Why does the installer fail on ARM?"
  A->>V: embed question, search top-k chunks
  V-->>A: 5 passages + source links
  A->>M: question + passages
  M-->>A: grounded answer with citations
  A-->>U: answer and links
\`\`\`

**Indexing** splits documents into chunks, turns each chunk into an *embedding* (a vector that places similar meaning close together) and stores it. **Retrieval** embeds the question and finds the nearest chunks.

**Where RAG goes wrong**

- Chunks too small lose context; too large dilute relevance.
- The right passage exists but is not retrieved (a *recall* problem).
- The model ignores or contradicts the passage (a *grounding* problem).

Diagnose by looking at what was retrieved **before** blaming the model.`,
    ['Retrieve first, then generate from the retrieved text', 'Embeddings place similar meaning close together', 'Check retrieval before blaming the model'],
    [src('Retrieval-augmented generation (overview)', 'https://en.wikipedia.org/wiki/Retrieval-augmented_generation'), src('Anthropic: Embeddings', 'https://docs.anthropic.com/en/docs/build-with-claude/embeddings')]),
  L('inference-serving', 'ai-workflows', 5, 'Inference and serving basics', 8, 'intermediate',
`**Training** builds a model; **inference** runs it. Supporting inference means understanding what makes a request slow or fail.

- **Latency** has two parts: time to first token (processing the prompt) and tokens per second (generating the answer).
- **Throughput** is requests served per second; batching raises it at the cost of per-request latency.
- **Memory** is the usual wall: model weights plus the *KV cache*, which grows with context length and concurrent users.
- **Quantisation** stores weights in fewer bits (for example 8 or 4) to fit smaller hardware, trading a little accuracy.

| Symptom | First thing to check |
|---|---|
| Out-of-memory at start | Model size vs device memory; quantisation |
| Fine alone, slow under load | Batching, queueing, KV cache pressure |
| Slow first token on long prompts | Prompt length; caching of shared prefixes |

Serving stacks wrap this in an HTTP API with limits on request size, rate and timeouts. Read the server's logs before touching the model.

A quick sum worth being able to do in your head: weights in 16-bit take 2 bytes per parameter, in 4-bit about half a byte. Try one.

\`\`\`instrument
{ "instrument": "numeric", "caption": "Weights only. KV cache and activations come on top.", "config": { "prompt": "How many GB do the weights of a **7 billion** parameter model need in 16-bit (2 bytes per parameter)? Use 1 GB = 10^9 bytes.", "answer": 14, "tolerance": { "abs": 0.1 }, "unit": "GB", "workedSolutionMd": "7 x 10^9 parameters x 2 bytes = 14 x 10^9 bytes = 14 GB." } }
\`\`\``,
    ['Latency = time to first token + generation speed', 'Memory is dominated by weights plus KV cache', 'Quantisation trades accuracy for footprint'],
    [src('Hugging Face: LLM inference optimisation', 'https://huggingface.co/docs/transformers/llm_optims', null), src('Intel oneAPI overview', 'https://www.intel.com/content/www/us/en/developer/tools/oneapi/overview.html')], false),
  L('compile-link-load', 'builds', 6, 'Compile, link, load', 7, 'intermediate',
`A compiled program passes through three distinct steps, and each has its own family of errors.

1. **Compile**: each source file becomes an object file. Errors here are syntax and type errors, or a missing header (\`fatal error: foo.h: No such file or directory\`).
2. **Link**: object files and libraries are joined into one binary. Errors here are *undefined reference* (a symbol was declared but never defined) or *multiple definition*.
3. **Load**: the operating system maps the binary and its shared libraries into memory. Errors here appear at run time, like \`error while loading shared libraries: libfoo.so.2: cannot open shared object file\`.

\`\`\`bash
g++ -c main.cpp -o main.o        # compile
g++ main.o -lfoo -o app          # link
ldd ./app                        # which shared libraries will load?
\`\`\`

Knowing *which* step failed cuts the search space by two thirds.`,
    ['Compile errors are about one file; link errors about symbols; load errors about the environment', '`ldd` shows what will be loaded', 'Name the failing step first'],
    [src('GCC overall options', 'https://gcc.gnu.org/onlinedocs/gcc/Overall-Options.html'), src('ld(1) linker manual', 'https://man7.org/linux/man-pages/man1/ld.1.html')]),
  L('build-systems', 'builds', 7, 'Build systems and libraries', 6, 'intermediate',
`A build system decides **what** to rebuild and **how**. Make uses explicit rules and timestamps; CMake generates build files for other tools; Python projects use \`pip\` with a \`pyproject.toml\`.

**Static vs shared libraries.** A static library (\`.a\`) is copied into the binary: bigger, self-contained. A shared library (\`.so\`, \`.dll\`) is loaded at run time: smaller, shared between programs, but a version mismatch becomes a run-time failure.

**Dependency conflicts** are the most common support cause: two packages need incompatible versions of a third. Isolate with a virtual environment, read the resolver's message, and pin versions in a lock file.

\`\`\`bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
pip check          # reports broken dependency requirements
\`\`\``,
    ['Static libraries are copied in; shared libraries load at run time', 'Version conflicts are the common cause; isolate and pin', '`pip check` reports broken requirements'],
    [src('CMake tutorial', 'https://cmake.org/cmake/help/latest/guide/tutorial/index.html'), src('pip check', 'https://pip.pypa.io/en/stable/cli/pip_check/')]),
  L('python-traceback', 'failures', 8, 'Reading a Python traceback', 6, 'basic',
`Read a traceback **from the bottom**. The last line is the exception type and message; the lines above it are the call chain, with the deepest call last.

\`\`\`text
Traceback (most recent call last):
  File "app.py", line 12, in <module>
    run(config)
  File "app.py", line 8, in run
    return load(config["path"])
  File "loader.py", line 3, in load
    with open(path) as f:
FileNotFoundError: [Errno 2] No such file or directory: 'data/input.csv'
\`\`\`

1. **Exception**: \`FileNotFoundError\`, the path \`data/input.csv\`.
2. **Where**: \`loader.py\` line 3.
3. **Why this path**: it came from \`config["path"]\` in \`app.py\`. The relative path depends on the *working directory*, which is often the real cause.

When one exception is raised while handling another, Python prints both with "During handling of the above exception". The *first* is usually the root cause.`,
    ['Read from the bottom: exception, then location', 'Relative paths depend on the working directory', 'Chained exceptions: start at the first'],
    [src('Python traceback module', 'https://docs.python.org/3/library/traceback.html'), src('Python errors and exceptions', 'https://docs.python.org/3/tutorial/errors.html')]),
  L('cpp-failures', 'failures', 9, 'Reading C++ build and crash output', 8, 'advanced',
`C++ diagnostics are long because templates expand. Find the **first** error, not the last: later ones are often consequences.

**Compiler output.** Look for \`error:\` (not \`note:\`), then the file and line. A wall of \`note: candidate:\` lines means overload resolution failed: compare your argument types with the signatures.

**Linker output.** \`undefined reference to 'foo(int)'\` means a declaration with no definition in any linked object. Check that the source file is in the build, the library is on the command line *after* the objects that need it, and the signature (including \`const\` and namespace) matches.

**Crashes.** A segmentation fault is an invalid memory access. Build with \`-g\`, run under a debugger or sanitiser:

\`\`\`bash
g++ -g -fsanitize=address main.cpp -o app && ./app
\`\`\`

AddressSanitizer prints the access type (read/write), the address, and the allocation and free sites. That report is the case.`,
    ['Fix the first error first', 'Undefined reference: declared but not defined or not linked', 'Sanitizers turn a crash into a report'],
    [src('AddressSanitizer', 'https://github.com/google/sanitizers/wiki/AddressSanitizer'), src('GCC diagnostics options', 'https://gcc.gnu.org/onlinedocs/gcc/Diagnostic-Message-Formatting-Options.html')]),
  L('profilers', 'failures', 10, 'Profilers and performance basics', 7, 'intermediate',
`"It is slow" is not a report. A profiler turns it into numbers.

- **Sampling profilers** (\`perf\`, \`py-spy\`) interrupt the program many times a second and record where it is. Low overhead; shows where time goes.
- **Tracing/instrumenting profilers** (\`cProfile\`) record every call. Exact counts; higher overhead.

\`\`\`bash
python -m cProfile -s cumtime app.py | head -20
\`\`\`

Read the output by **cumulative time** to find the expensive path, then by **own time** to find the function doing the work. Typical culprits: work inside a loop that belongs outside it, repeated I/O, an accidental quadratic algorithm.

Always compare before and after on the *same* input, and measure more than once. A change that "feels faster" is not evidence.`,
    ['Sampling = cheap, tracing = exact', 'Sort by cumulative time, then own time', 'Compare before and after on the same input'],
    [src('Python profilers', 'https://docs.python.org/3/library/profile.html'), src('Intel VTune Profiler', 'https://www.intel.com/content/www/us/en/developer/tools/oneapi/vtune-profiler.html', false)], false)
]

type Base = { moduleId: string; lessonId?: string; difficulty: Difficulty; tags: string[] }
const b = (moduleId: string, lessonId: string, difficulty: Difficulty = 'basic', tags: string[] = []): Base => ({ moduleId, lessonId, difficulty, tags })

export const AI_ITEMS: PackItem[] = [
  // recall (8)
  { id: 'r-triage', type: 'recall', title: 'Two triage questions', ...b('lifecycle', 'case-lifecycle', 'basic', ['triage']), promptMd: 'Which two questions drive **severity** in triage?', answerMd: 'How many people are blocked, and is there a workaround?' },
  { id: 'r-repro', type: 'recall', title: 'Parts of a reproducible case', ...b('lifecycle', 'repro-case'), promptMd: 'Name the four parts of a reproducible case.', answerMd: 'Environment, steps, expected vs actual, smallest failing input.' },
  { id: 'r-rag', type: 'recall', title: 'What RAG does first', ...b('ai-workflows', 'rag-basics', 'intermediate', ['rag']), promptMd: 'In RAG, what happens **before** the model is called?', answerMd: 'The question is embedded and the nearest document chunks are retrieved; they are sent to the model with the question.' },
  { id: 'r-kv', type: 'recall', title: 'KV cache', ...b('ai-workflows', 'inference-serving', 'intermediate', ['inference']), promptMd: 'What grows with context length and concurrent users, and eats accelerator memory besides weights?', answerMd: 'The KV cache.' },
  { id: 'r-link', type: 'recall', title: 'Undefined reference', ...b('builds', 'compile-link-load', 'intermediate', ['linker']), promptMd: 'What does `undefined reference to foo(int)` mean?', answerMd: 'A symbol was declared and used but no linked object or library defines it.' },
  { id: 'r-ldd', type: 'recall', title: 'Which libraries will load', ...b('builds', 'compile-link-load'), promptMd: 'Which command lists the shared libraries a binary needs?', answerMd: '`ldd ./app` (on Linux).' },
  { id: 'r-tb', type: 'recall', title: 'Where to start in a traceback', ...b('failures', 'python-traceback'), promptMd: 'Where do you start reading a Python traceback?', answerMd: 'At the bottom: the exception type and message, then upward through the call chain.' },
  { id: 'r-asan', type: 'recall', title: 'Sanitiser flag', ...b('failures', 'cpp-failures', 'advanced', ['debugging']), promptMd: 'Which GCC/Clang flag enables AddressSanitizer?', answerMd: '`-fsanitize=address` (build with `-g` for readable reports).' },
  // mcq (7)
  { id: 'm-sev', type: 'mcq', title: 'Highest severity', ...b('lifecycle', 'case-lifecycle', 'basic', ['triage']), promptMd: 'Which case deserves the **highest** severity?', choices: ['One developer cannot build locally; a workaround exists', 'The CI fleet cannot publish releases; no workaround', 'A typo in the documentation', 'A feature request for a new flag'], correct: [1], explainMd: 'Blast radius (a whole fleet) with no workaround outranks the rest.' },
  { id: 'm-halluc', type: 'mcq', title: 'Reducing invented answers', ...b('ai-workflows', 'llm-help-limits', 'intermediate', ['llm']), promptMd: 'Which practices reduce invented answers? Select **all** that apply.', choices: ['Provide the log or config verbatim', 'Ask for the evidence behind each claim', 'Raise the temperature', 'Check claims against documentation'], correct: [0, 1, 3], explainMd: 'Grounding, evidence and verification help; higher temperature increases variation, not accuracy.' },
  { id: 'm-chunk', type: 'mcq', title: 'Chunk size', ...b('ai-workflows', 'rag-basics', 'intermediate', ['rag']), promptMd: 'Retrieval returns passages that are on-topic but never contain the answer. A likely cause?', choices: ['Chunks are too large and dilute relevance', 'The model temperature is too low', 'The question was too short to embed', 'The index has too few dimensions'], correct: [0], explainMd: 'Oversized chunks dilute the matching signal; try smaller chunks with overlap.' },
  { id: 'm-quant', type: 'mcq', title: 'Why quantise', ...b('ai-workflows', 'inference-serving', 'intermediate', ['inference']), promptMd: 'What is the main reason to quantise a model?', choices: ['Fit it on smaller hardware at a small accuracy cost', 'Make it learn faster', 'Increase context length for free', 'Remove the need for a GPU driver'], correct: [0], explainMd: 'Fewer bits per weight shrink memory and bandwidth use.' },
  { id: 'm-step', type: 'mcq', title: 'Which build step failed', ...b('builds', 'compile-link-load', 'intermediate', ['linker']), promptMd: '`error while loading shared libraries: libfoo.so.2` happens at which step?', choices: ['Compile', 'Link', 'Load (run time)', 'Preprocess'], correct: [2], explainMd: 'The loader cannot find a shared library when starting the program.' },
  { id: 'm-static', type: 'mcq', title: 'Static vs shared', ...b('builds', 'build-systems', 'intermediate', ['libraries']), promptMd: 'Which is true of **shared** libraries?', choices: ['Copied into every binary', 'Loaded at run time and shared between programs', 'Never subject to version mismatch', 'Only available on Windows'], correct: [1], explainMd: 'Sharing saves space but moves version mismatches to run time.' },
  { id: 'm-prof', type: 'mcq', title: 'Sampling profiler', ...b('failures', 'profilers', 'intermediate', ['performance']), promptMd: 'What is the main advantage of a sampling profiler?', choices: ['Exact call counts', 'Low overhead', 'It fixes the slow code', 'Works only offline'], correct: [1], explainMd: 'Sampling interrupts periodically and costs little; tracing profilers give exact counts at higher cost.' },
  // sequence (4)
  { id: 's-lifecycle', type: 'sequence', title: 'Order the case lifecycle', ...b('lifecycle', 'case-lifecycle'), promptMd: 'Put the stages of a support case in order.', steps: ['Intake', 'Triage', 'Reproduce', 'Diagnose', 'Resolve', 'Follow up'], explainMd: 'Reproduce comes before diagnosis so theories are tested against a real failure.' },
  { id: 's-build', type: 'sequence', title: 'Order a C++ build', ...b('builds', 'compile-link-load', 'intermediate'), promptMd: 'Order the steps from source to a running program.', steps: ['Preprocess', 'Compile to object files', 'Link into a binary', 'OS loads shared libraries', 'main() runs'], explainMd: 'Each step has its own family of errors.' },
  { id: 's-rag', type: 'sequence', title: 'Order a RAG request', ...b('ai-workflows', 'rag-basics', 'intermediate', ['rag']), promptMd: 'Order what happens when an engineer asks a RAG assistant a question.', steps: ['Embed the question', 'Search the vector index', 'Build a prompt with the passages', 'Model generates a cited answer', 'Show answer and links'], explainMd: 'Retrieval must complete before the prompt can be built.' },
  { id: 's-profile', type: 'sequence', title: 'Performance investigation', ...b('failures', 'profilers', 'intermediate', ['performance']), promptMd: 'Order a sound performance investigation.', steps: ['Capture a baseline on a fixed input', 'Profile to find where time goes', 'Change one thing', 'Re-measure on the same input', 'Keep or revert the change'], explainMd: 'Change one thing at a time and compare on the same input.' },
  // explain (6)
  { id: 'e-lifecycle', type: 'explain', title: 'Walk me through a case', ...b('lifecycle', 'case-lifecycle', 'basic', ['interview']), promptMd: 'Walk me through how you would handle a new support case from the first message to closing it.', rubric: [{ point: 'Gathers environment, versions and exact error at intake', weight: 2 }, { point: 'Triages by impact and workaround availability', weight: 2 }, { point: 'Reproduces before diagnosing', weight: 3 }, { point: 'Documents what was ruled out', weight: 1 }, { point: 'Confirms the fix with the reporter', weight: 2 }], modelAnswerMd: 'I start by collecting the environment, versions and the exact error. I triage on how many people are blocked and whether a workaround exists. I reproduce the problem before theorising, keep a list of what I ruled out, and when it is fixed I confirm with the reporter and note anything worth documenting.', followUps: ['What do you do when you cannot reproduce it?', 'How do you decide when to escalate?'], personal: false },
  { id: 'e-rag', type: 'explain', title: 'Explain RAG to a manager', ...b('ai-workflows', 'rag-basics', 'intermediate', ['interview', 'rag']), promptMd: 'Explain retrieval-augmented generation to a manager who has never heard of it, then say where it can fail.', rubric: [{ point: 'Looks up relevant documents before answering', weight: 3 }, { point: 'Gives the model the retrieved text with the question', weight: 2 }, { point: 'Names embeddings or similarity search', weight: 1 }, { point: 'Failure: relevant passage not retrieved', weight: 2 }, { point: 'Failure: model ignores or contradicts the passage', weight: 2 }], modelAnswerMd: 'Instead of relying on what the model remembers, the system first searches our documents for passages related to the question, then gives those passages to the model so it answers from them. It fails when search does not find the right passage, or when the model ignores what it was given.', followUps: ['How would you tell which of the two failures happened?'], personal: false },
  { id: 'e-trust', type: 'explain', title: 'When not to trust AI output', ...b('ai-workflows', 'llm-help-limits', 'intermediate', ['interview']), promptMd: 'A colleague pastes an AI-generated fix into a customer reply. What would you check first, and why?', rubric: [{ point: 'Verifies the command, flag or API exists in the documented version', weight: 3 }, { point: 'Reproduces the fix in an environment matching the customer', weight: 3 }, { point: 'Notes models can invent or use outdated advice', weight: 2 }, { point: 'Suggests citing documentation in the reply', weight: 1 }], modelAnswerMd: 'I would check that the advice is real for the customer\'s version and test it in a matching environment before sending. Models can invent flags or give outdated steps, so I would also link the official documentation.', followUps: ['What would you do if the documentation contradicted the AI?'], personal: false },
  { id: 'e-perf', type: 'explain', title: 'It is slow', ...b('failures', 'profilers', 'intermediate', ['interview', 'performance']), promptMd: 'A customer says "your tool is slow". How do you turn that into something you can act on?', rubric: [{ point: 'Asks what is slow, compared to what, and when it started', weight: 2 }, { point: 'Gets a reproducible input and baseline timing', weight: 2 }, { point: 'Uses a profiler to find where time goes', weight: 3 }, { point: 'Changes one thing and re-measures', weight: 2 }], modelAnswerMd: 'I ask what exactly is slow, compared with what, and since when. I get an input I can reproduce with and a baseline timing, profile to see where the time goes, change one thing at a time and re-measure on the same input.', followUps: ['Sampling or tracing profiler: which first, and why?'], personal: false },
  { id: 'e-story-hard', type: 'explain', title: 'Tell me about a hard case', ...b('lifecycle', 'case-lifecycle', 'intermediate', ['interview', 'behavioural']), promptMd: 'Tell me about a time you diagnosed a problem nobody else could.', rubric: [{ point: 'Clear situation and why it was hard', weight: 2 }, { point: 'Specific actions the candidate took (not "we")', weight: 3 }, { point: 'Concrete result with a measure', weight: 2 }, { point: 'What they learned or changed afterwards', weight: 1 }], modelAnswerMd: 'A strong answer names the situation in two sentences, spends most of the time on your own specific actions, states a measurable result and ends with what you changed afterwards.', followUps: ['What would you do differently?'], personal: true },
  { id: 'e-story-conflict', type: 'explain', title: 'A disagreement with a customer', ...b('lifecycle', 'repro-case', 'basic', ['interview', 'behavioural']), promptMd: 'Tell me about a time a customer disagreed with your diagnosis.', rubric: [{ point: 'Situation and the disagreement stated neutrally', weight: 2 }, { point: 'Used evidence (a reproduction or log) rather than opinion', weight: 3 }, { point: 'Kept the relationship constructive', weight: 2 }, { point: 'Outcome', weight: 1 }], modelAnswerMd: 'Describe the disagreement briefly, show you used evidence to resolve it, keep the tone collaborative and state the outcome.', followUps: ['What if the customer had still disagreed?'], personal: true },
  // diagnose (5)
  { id: 'd-py-path', type: 'diagnose', title: 'FileNotFoundError in a nightly job', ...b('failures', 'python-traceback', 'basic', ['python']), artifact: { kind: 'error', language: 'text', text: 'Traceback (most recent call last):\n  File "/opt/jobs/nightly.py", line 14, in <module>\n    rows = load("data/input.csv")\n  File "/opt/jobs/loader.py", line 3, in load\n    with open(path) as f:\nFileNotFoundError: [Errno 2] No such file or directory: \'data/input.csv\'' }, questionMd: 'The job works when run by hand but fails from cron. What is wrong and what would you ask for?', expectedFindings: [{ point: 'Relative path resolved against the working directory', weight: 3 }, { point: 'Cron runs with a different working directory than the manual run', weight: 3 }, { point: 'Fix: absolute path or set the working directory', weight: 2 }], askFor: ['The cron entry', 'The working directory used by cron', 'Output of `pwd` inside the job'], modelAnswerMd: 'The path is relative, so it depends on the current directory. Cron starts in a different directory than your shell. Use an absolute path or `cd` first.' },
  { id: 'd-link', type: 'diagnose', title: 'Undefined reference at link time', ...b('failures', 'cpp-failures', 'advanced', ['c++']), artifact: { kind: 'log', language: 'text', text: '/usr/bin/ld: main.o: in function `main\':\nmain.cpp:(.text+0x1d): undefined reference to `Codec::decode(std::string const&)\'\ncollect2: error: ld returned 1 exit status\nmake: *** [Makefile:12: app] Error 1\n\nLink line: g++ -L./lib -lcodec main.o -o app' }, questionMd: 'The code compiles but fails to link. Identify the likely cause.', expectedFindings: [{ point: 'Library appears before the object that needs it on the command line', weight: 3 }, { point: 'It is a link-step failure, not a compile error', weight: 2 }, { point: 'Check the library really defines that symbol (nm)', weight: 2 }], askFor: ['Output of `nm -C lib/libcodec.a | grep decode`', 'The compiler version used to build libcodec'], modelAnswerMd: 'This is a link error. The linker resolves libraries in order, and `-lcodec` comes before `main.o`, so symbols from `main.o` are not pulled from it. Move `-lcodec` after the object file.' },
  { id: 'd-ldso', type: 'diagnose', title: 'App will not start after upgrade', ...b('builds', 'compile-link-load', 'intermediate', ['linux']), artifact: { kind: 'error', text: './app: error while loading shared libraries: libssl.so.1.1: cannot open shared object file: No such file or directory' }, questionMd: 'The customer upgraded their OS and the app no longer starts. What happened, and what do you ask for?', expectedFindings: [{ point: 'Load-time failure: a shared library is missing', weight: 3 }, { point: 'OS upgrade replaced libssl 1.1 with a newer major version', weight: 3 }, { point: 'Options: install compat package or rebuild against the new library', weight: 2 }], askFor: ['OS and version before and after', 'Output of `ldd ./app`', 'Which build of the app they installed'], modelAnswerMd: 'The binary was built against OpenSSL 1.1 and the upgrade removed it. Install the compatibility package or use a build for the new OS.' },
  { id: 'd-rag-miss', type: 'diagnose', title: 'Assistant gives an outdated answer', ...b('ai-workflows', 'rag-basics', 'intermediate', ['rag']), artifact: { kind: 'ticket', text: 'Subject: Support bot recommends removed flag --legacy-cache\n\nThe docs bot told a user to run `tool build --legacy-cache`. That flag was removed in 4.0. The 4.x migration guide is in the knowledge base.\n\nRetrieval log for the query:\n  1. release-notes-3.2.md (score 0.83)\n  2. faq-caching-old.md (score 0.81)\n  3. install-guide-3.x.md (score 0.77)' }, questionMd: 'Where is the fault: retrieval or the model? What would you change?', expectedFindings: [{ point: 'Retrieval returned only 3.x material, so the problem is retrieval, not generation', weight: 3 }, { point: 'The 4.x migration guide was not retrieved', weight: 2 }, { point: 'Add version metadata or filter, re-index, boost recent docs', weight: 2 }], askFor: ['Index build date', 'Whether documents carry version metadata'], modelAnswerMd: 'The model faithfully used what it was given. Retrieval surfaced only 3.x documents. Fix retrieval: filter or boost by version, re-index the 4.x guide, and re-test.' },
  { id: 'd-oom', type: 'diagnose', title: 'Model server out of memory', ...b('ai-workflows', 'inference-serving', 'advanced', ['inference']), artifact: { kind: 'log', text: '[server] loading model weights (13.2 GB) ... ok\n[server] max_context=32768 max_batch=16\n[server] allocating KV cache: 21.5 GB\nRuntimeError: CUDA out of memory. Tried to allocate 21.50 GiB (GPU 0; 24.00 GiB total capacity; 13.80 GiB already allocated)' }, questionMd: 'The server dies at startup on a 24 GB GPU. Why, and what can the customer change?', expectedFindings: [{ point: 'Weights fit but the KV cache for the configured context and batch does not', weight: 3 }, { point: 'Lower max_context or max_batch', weight: 2 }, { point: 'Quantise the model or use a larger GPU', weight: 2 }], askFor: ['GPU model and free memory', 'Whether another process holds GPU memory'], modelAnswerMd: 'Weights take 13.2 GB, leaving about 10 GB, but the KV cache for 32k context and batch 16 wants 21.5 GB. Reduce context or batch, or quantise or move to a larger GPU.' }
]

// numeric instrument items (4)
const numericItem = (id: string, title: string, moduleId: string, lessonId: string, difficulty: Difficulty, promptMd: string, config: Record<string, unknown>, tags: string[] = ['numbers']): PackItem => ({
  id, type: 'instrument', instrument: 'numeric', title, moduleId, lessonId, difficulty, tags, promptMd, config
})
AI_ITEMS.push(
  numericItem('n-kv-token', 'KV cache per token', 'ai-workflows', 'inference-serving', 'advanced',
    'A model has **32 layers**, **8 key-value heads** and a head size of **128**, stored in 16-bit (2 bytes). For each token the cache keeps one key and one value vector per layer and head. How many **KiB** of KV cache does one token need?',
    { answer: 128, tolerance: { abs: 0 }, unit: 'KiB', workedSolutionMd: 'Per token: 2 (key and value) x 32 layers x 8 heads x 128 values x 2 bytes = 131,072 bytes.\n\n131,072 / 1,024 = **128 KiB** per token.' }),
  numericItem('n-quant-size', 'Size of a 4-bit model', 'ai-workflows', 'inference-serving', 'intermediate',
    'A **13 billion** parameter model is quantised to **4 bits** per weight. Ignoring overhead, how many **GB** (10^9 bytes) do the weights take?',
    { answer: 6.5, tolerance: { rel: 0.02 }, unit: 'GB', workedSolutionMd: '4 bits = 0.5 bytes. 13 x 10^9 x 0.5 bytes = 6.5 x 10^9 bytes = **6.5 GB**.' }),
  numericItem('n-downtime', 'Downtime at 99.9%', 'lifecycle', 'case-lifecycle', 'basic',
    'A service promises **99.9%** availability. How many **minutes** of downtime per 30-day month does that allow?',
    { answer: 43.2, tolerance: { abs: 0.5 }, unit: 'min', workedSolutionMd: 'A 30-day month has 30 x 24 x 60 = 43,200 minutes. Allowed downtime is 0.1% of that: 43,200 x 0.001 = **43.2 minutes**.' }, ['sla']),
  numericItem('n-latency', 'Time to a full answer', 'ai-workflows', 'inference-serving', 'intermediate',
    'A server takes **0.8 s** to the first token, then generates **40 tokens per second**. How many **seconds** until a **200-token** answer is complete?',
    { answer: 5.8, tolerance: { abs: 0.05 }, unit: 's', workedSolutionMd: 'Generation: 200 tokens / 40 tokens per second = 5 s. Add the wait for the first token: 5 + 0.8 = **5.8 s**.' }, ['latency'])
)

export const AI_CHEATSHEET: CheatEntry[] = [
  { section: 'Triage', term: 'Severity', meaningMd: 'Blast radius (how many are blocked) combined with workaround availability.' },
  { section: 'Triage', term: 'Reproduction', meaningMd: 'A set of steps that reliably shows the failure in a known environment.' },
  { section: 'LLM', term: 'Hallucination', meaningMd: 'Fluent output that states something false as fact. Mitigate with grounding and verification.' },
  { section: 'LLM', term: 'Embedding', meaningMd: 'A vector representing meaning; nearby vectors mean similar text.' },
  { section: 'LLM', term: 'KV cache', meaningMd: 'Per-request attention state that grows with context length; a major memory cost.' },
  { section: 'Build', term: 'Undefined reference', meaningMd: 'Link error: symbol used but not defined in any linked object.', example: 'g++ main.o -lfoo -o app' },
  { section: 'Build', term: 'ldd', meaningMd: 'Lists shared libraries a binary will load.', example: 'ldd ./app' },
  { section: 'Debug', term: 'AddressSanitizer', meaningMd: 'Compiler instrumentation that reports invalid memory accesses.', example: 'g++ -g -fsanitize=address main.cpp' },
  { section: 'Debug', term: 'cProfile', meaningMd: 'Python tracing profiler; sort by cumulative time.', example: 'python -m cProfile -s cumtime app.py' }
]
