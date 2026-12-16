# Sources for part B (modules 6-9)

All fetched with WebFetch on 2026-12-16. "OK" = page returned content. Note: several Intel documentation pages (compiler guide, VTune user guide, oneMKL guide, OpenVINO docs) returned mostly navigation/table of contents; claims drawn from them are limited to section titles and are flagged as such in the lessons.

## Fetched OK and cited

| URL | Status | Cited by lessons |
|---|---|---|
| https://gcc.gnu.org/onlinedocs/gcc/Overall-Options.html | OK | build-pipeline, compile-errors, repro-and-collect |
| https://www.learncpp.com/cpp-tutorial/introduction-to-the-compiler-linker-and-libraries/ | OK | build-pipeline, objects-symbols-libraries, compile-errors |
| https://www.lurklurk.org/linkers/linkers.html | OK | build-pipeline, objects-symbols-libraries, link-and-load-errors, runtime-crashes |
| https://gcc.gnu.org/onlinedocs/gcc/Link-Options.html | OK | objects-symbols-libraries, search-paths-and-loader, link-and-load-errors |
| https://gcc.gnu.org/onlinedocs/gcc/Directory-Options.html | OK | search-paths-and-loader |
| https://www.intel.com/content/www/us/en/docs/oneapi/programming-guide/2025-1/use-the-setvars-and-oneapi-vars-scripts-with-linux.html | OK | search-paths-and-loader, oneapi-overview-and-env |
| https://gcc.gnu.org/onlinedocs/gcc/Optimize-Options.html | OK | build-types-and-systems, benchmarks-and-regressions |
| https://cmake.org/cmake/help/latest/guide/tutorial/Getting%20Started%20with%20CMake.html | OK | build-types-and-systems, repro-and-collect |
| https://gcc.gnu.org/onlinedocs/gcc/x86-Options.html | OK | runtime-crashes, simd-threads-memory |
| https://docs.python.org/3/tutorial/errors.html | OK | python-failures |
| https://docs.python.org/3/tutorial/venv.html | OK | python-failures |
| https://packaging.python.org/en/latest/tutorials/installing-packages/ | OK | python-failures |
| https://pip.pypa.io/en/stable/topics/dependency-resolution/ | OK | python-failures |
| https://www.intel.com/content/www/us/en/developer/tools/oneapi/vtune-profiler.html | OK | time-and-hotspots, simd-threads-memory, vtune-and-advisor |
| https://www.intel.com/content/www/us/en/docs/vtune-profiler/user-guide/current/overview.html | OK | time-and-hotspots |
| https://www.intel.com/content/www/us/en/developer/tools/oneapi/advisor.html | OK | simd-threads-memory, vtune-and-advisor |
| https://www.intel.com/content/www/us/en/developer/tools/oneapi/onemkl.html | OK | benchmarks-and-regressions, compilers-mkl-python |
| https://www.intel.com/content/www/us/en/developer/articles/release-notes/oneapi-dpcpp/2025.html | OK | benchmarks-and-regressions, support-and-release-notes |
| https://www.intel.com/content/www/us/en/developer/tools/oneapi/oneapi-toolkit.html | OK | oneapi-overview-and-env, vtune-and-advisor |
| https://www.intel.com/content/www/us/en/developer/tools/oneapi/overview.html | OK | oneapi-overview-and-env |
| https://www.intel.com/content/www/us/en/docs/oneapi/programming-guide/current/overview.html | OK | oneapi-overview-and-env |
| https://www.intel.com/content/www/us/en/developer/tools/oneapi/dpc-compiler.html | OK | compilers-mkl-python |
| https://www.intel.com/content/www/us/en/developer/tools/oneapi/fortran-compiler.html | OK | compilers-mkl-python |
| https://www.intel.com/content/www/us/en/developer/tools/oneapi/distribution-for-python.html | OK | compilers-mkl-python |
| https://www.intel.com/content/www/us/en/developer/articles/release-notes/oneapi-toolkit/2026.html | OK | vtune-and-advisor, support-and-release-notes |
| https://github.com/openvinotoolkit/model_server | OK | openvino-opea-rag |
| https://github.com/opea-project/GenAIExamples/tree/main/ChatQnA | OK | openvino-opea-rag |
| https://github.com/opea-project/Enterprise-RAG | OK | openvino-opea-rag |
| https://github.com/intel/enterprise-rag | OK | openvino-opea-rag |
| https://www.intel.com/content/www/us/en/developer/tools/oneapi/support.html | OK | support-and-release-notes |
| https://community.intel.com/t5/Software-Development-Tools/ct-p/software-dev-tools | OK | support-and-release-notes |

## Fetched OK but not cited by any lesson

- https://github.com/opea-project/GenAIExamples (repo landing page), https://opea.dev/, https://docs.openvino.ai/2025/index.html and https://docs.openvino.ai/2025/model-server/ovms_what_is_openvino_model_server.html: read, but not cited (lesson source limit is 4; claims from them were removed from the lesson text)
- https://www.intel.com/content/www/us/en/developer/tools/overview.html (Intel developer tools overview; OK, read only)
- https://docs.openvino.ai/2025/get-started.html and https://docs.openvino.ai/2025/openvino-workflow/running-inference.html (OK, navigation only)
- https://www.intel.com/content/www/us/en/docs/dpcpp-cpp-compiler/developer-guide-reference/current/invoke-the-compiler.html and .../use-the-command-line.html (OK but body truncated; icx/icpx names could NOT be confirmed, so they are not stated anywhere in this half)

## Redirects followed

- https://www.intel.com/content/www/us/en/developer/tools/oneapi/toolkits.html -> 301 -> .../oneapi/oneapi-toolkit.html (cited as the latter)
- https://www.intel.com/content/www/us/en/developer/tools/oneapi/ai-tools.html -> 301 -> .../developer/tools/overview.html

## Failed

- https://community.intel.com/t5/Intel-oneAPI-Toolkits/ct-p/oneapi : HTTP 404 (not cited; the lesson tells learners to copy forum links from the live page)

## Notes on content provenance

- C++/Python error artifacts for compile errors, undefined reference, multiple definition, cannot find -lmkl_rt, missing shared library, segmentation fault with gdb backtrace, ModuleNotFoundError, pip ResolutionImpossible and the -O0/-O2/-O3 benchmark and time outputs were captured live (g++ 13.3.0, clang++ 18.1.3, Python 3.11, pip 24.0, gdb) in /tmp/claude-0/s/702491874858/scratchpad/packb-check/ with paths trimmed. The cannot-find--lmkl_rt case reproduces the linker message with no MKL installed; it is not an Intel product output.
- Written from documented message formats, not captured live: Illegal instruction (core dumped); the venv scenario with system pip; the cron environment case; the cgroup cpu.max container case; the hotspot summary table; thread scaling table; all RAG ticket/log excerpts; the oneAPI ssh scenario.
- Product facts in module 9 and in Intel mentions elsewhere are limited to what the pages above stated on 2026-12-16 and are labeled as such.
