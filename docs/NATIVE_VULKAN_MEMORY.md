# Native Vulkan memory, 30 October 2026

The pinned llama.cpp b11753 runtime uses `GGML_VK_DISABLE_HOST_VISIBLE_VIDMEM=1`
only in the owned Vulkan child environment. CPU, CUDA, external providers and
the parent environment retain their existing configuration. The upstream UMA
allocator branch precedes this option; integrated devices retain that branch.

Primary implementation:
https://github.com/ggml-org/llama.cpp/blob/b11753/ggml/src/ggml-vulkan/ggml-vulkan-buffers.cpp

On this RX 7700 XT, the same private 4B runtime and nonce request yielded
6.20/6.06 tokens per second with default memory selection and 110.70/110.98
with device-local allocation. All four responses returned the correct nonce.
This is a local paired inference measurement, not a universal speed guarantee
or evidence about website FPS. Native logs confirmed 37/37 layers offloaded.

Fresh experimental text-output lessons passed structure and actual Python
execution on all four Vulkan bundles: 4B 11104 ms, 0.6B 8493 ms, 1.7B Q4
9923 ms, 1.7B Q8 9319 ms, each 11 model requests, excluding startup. No cached
outline, paid/cloud request or prepared-course substitution was used. The three
smaller-model checks ran alongside functional browser checks; these are not
controlled inter-model timing comparisons.

Teaching quality remains incomplete: 0.6B invented an explanation about double
backticks; 1.7B sometimes described literal printed text as an actual book lookup.
The experimental printing-only producer remains separate from general lessons.
Successful execution must never be presented as independent semantic approval.

Reports outside source: `C:/Windows/Temp/codepath-native-device-memory-20261030.json`
and `codepath-grounded-lesson-<model>-device-local-20261030.json`.

Verification: 28 focused tests passed including CPU/CUDA environment exclusion,
private native process boundaries, account errors and appearance presets. Eight
creator and desktop/mobile interface browser scenarios passed. The full release
gate is recorded separately by snapshot CHECKS.json.
