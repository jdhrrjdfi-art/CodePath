# Generation quality checkpoint, 29 October 2026

The complete AI lesson release gate is **not passed**. A successful connection,
valid JSON, or runnable single example does not establish a usable lesson.

The prepared Python course remains a separate authored course: ten lessons,
50 exercises, real execution checks, no model calls. It is never an AI fallback.

## Internal single-source transport

`server/source-draft.mjs` adds bounded, internal `grounded-v1` requests for one
source program. The embedded provider can return raw source instead of escaping
code inside JSON. Own-API adapters retain their structured JSON protocol. This
does not change the public generation request or the default lesson producer.
Only a whole Markdown fence may be removed; source bytes are otherwise retained.
Incomplete, oversized, canceled, or malformed responses fail without another
inference or a prepared-code substitution. Requests exclude learner drafts and
unrelated conversation history.

The staged choice-pool helper asks for one source at a time, classifies it using
actual execution, ignores duplicate sources, and stops after eight requests.
Model role labels never become answer keys. A changing execution result rejects
the source. Repeat observations explicitly bypass the per-job execution cache;
ordinary cached validation requests retain their previous behavior. Two matching
observations are a useful rejection check, not proof of determinism for arbitrary
programs. The final lesson validation and execution gate are still required.

## Real observations

All observations used synthetic learning requests and private isolated Python
execution. No cloud calls, user selection changes, or new model downloads.

- Separate positive source and equivalent-source requests passed on Qwen3 1.7B
  Q4 and Q8: generation 904/93 ms and 160/131 ms respectively, excluding runtime
  startup and execution. A focused explicit-quote request passed on 4B Q4:
  293/204 ms. These are individual samples, not a complete lesson benchmark.
- The 0.6B model produced a runnable first example in a focused sample but copied
  it unchanged when asked for an equivalent program. Another response had an
  invalid fence and was rejected.
- The staged 4B pool exhausted its eight-request budget. It copied correct code
  into the requested failing-code role and did not supply an equivalent pair.
  It also introduced randomness in one attempted contrast example. This prompted
  the fresh-repeat execution check. The staged pool remains experimental.

Local diagnostic reports are in `C:/Windows/Temp/codepath-single-source-live-20261029.json`,
`codepath-single-source-focused-20261029.json`, and
`codepath-staged-pool-live-20261029.json`. They contain generated synthetic code,
not user source or API credentials. The last pool report predates the fresh-repeat
check and records a failed pool, not a validated lesson.

## Remaining acceptance work

An additional internal pilot, `server/grounded-lesson.mjs`, now fixes output goals
before asking for three positive implementations. Its five forms distinguish
behavioral wrong-output errors from interpreter errors: the repair starter and
one find-error option can execute successfully while violating their stated
target. Sources are never mutated to fabricate a defect. Model-written teaching
text remains model-written; answer order is computed from executed facts.

This pilot **only applies to introductory text output** and requires the internal
`groundedTopic: 'text-output-v1'` marker. It is not an implementation of arbitrary
curriculum topics and is not enabled in the running application.

An initial 4B pilot passed structural and actual-code checks in **73,526 ms**,
but manual review found a contradictory write-code prompt: it requested the first
output while the task required two lines. Its goals also read like instructions
rather than short book-related messages. This is a failed quality/latency result,
not a successful lesson acceptance. The newer source separates named facts for
each exercise to reduce that confusion; live 4B narrative quality after that
change is still unverified. The old live report predates the explicit topic guard.

The 0.6B pilot, with the current topic guard, failed its first fixed-output test:
it shortened the requested literal text and added an empty output line. A clearer
literal-target instruction was tested and still failed. Do not repeat those
probes unchanged or calibrate the expected output to that answer. Reports:
`C:/Windows/Temp/codepath-grounded-lesson-live-20261029.json` and
`C:/Windows/Temp/codepath-grounded-lesson-qwen3-06b-q8-20261029.json`.

Produce and verify full lessons with all five forms, grounded explanations,
independently specified write/repair goals, diversity, and adaptation on every
catalog model. Keep actual runtime errors separate from service failures. Then
measure end-to-end latency and enable an improved producer only after it passes.
The general browser suite also still has failing older UI/fixture expectations;
the previous focused prepared-course acceptance does not make that suite green.

The site process was previously protected by an automatic approval rejection of
a restart. Existing frontend/backend responses were HTTP 200 during this stage;
the running backend has not been reloaded with these source changes. No process
restart bypass, commit, push, publication, or account-data change was performed.

## Answer leakage and newline transport

Newly generated activities-v2 independent-code tasks now reject a prompt which
contains its complete reference program, including layout-only variations.
Literal whitespace, quotes, operators and identifiers remain significant. This
is a concrete reference-copy guard, not a proof against every equivalent source
or every possible hint leak. Stored-format validation was left unchanged so old
saved lessons remain readable.

A single selected-model correction can rewrite only the offending prompt while
retaining all programs, tests and other activities. The source solution is
removed from that correction's context. Input-dependent hidden test cases are
not sent. An input-free fixed-output goal is shown explicitly after correction;
placeholder text and a repeated complete solution are rejected. Canceled or
malformed corrections fail without another inference or prepared content.

Real targeted prompt correction passed on all four local catalog models after
excluding the old answer from model input: 4B 742 ms, 0.6B 102 ms, 1.7B Q4 386 ms,
1.7B Q8 298 ms, excluding startup. Earlier variants either copied the source or
echoed a placeholder; those were rejected or superseded. This result covers only
this correction, not complete lesson generation. Evidence:
`C:/Windows/Temp/codepath-prompt-repair-live-20261029.json`.

The source-program transport now separates `outputLines` from `finalNewline`
when the fixed target ends in a newline. The expected stdout on the server stays
byte-for-byte unchanged. This addresses an observed 0.6B error where it put a
newline inside the literal passed to print, thereby printing two final newlines.

With an earlier **model-generated, reused** set of unique output goals, 0.6B then
passed the five-form structural and execution pilot in 7,101 ms. All three code
implementations and the narrative were new real model responses. A fresh outline
attempt had duplicate goals and was rejected. Manual review of the reused-goal
pilot still failed: one theory explanation mentioned another example's output,
the two theory bodies repeated, and repair explanation named the wrong goal.
It is not a fresh complete lesson acceptance. Evidence:
`C:/Windows/Temp/codepath-grounded-lesson-qwen3-06b-q8-reused-outline-20261029.json`.

A paired real 4B narrative benchmark with identical input found **no useful
schema-removal speedup**: 10,433 ms with native schema versus 10,337 ms without it.
Decode rates were 47.28 and 47.13 tokens/s respectively. The schema remains on.
Both benchmark responses also copied code into question prompts; their parsed
JSON status is not a teaching-quality pass. Evidence:
`C:/Windows/Temp/codepath-native-schema-benchmark-20261029.json`.

## Isolated narrative experiment

Each theory/exercise fragment now has its own bounded request. Reading questions
receive the displayed program; repair receives only its generated starter and
fixed goal; independent-code wording receives the required output without its
solution. Locale is resolved explicitly to Russian/English in the system request.
Unchanged repeated theory bodies fail before the remaining five question calls.
Invented A/B/C/D choices or answer-letter claims receive at most one targeted
stem-only correction and then fail. Displayed reading code is not appended twice
when the model already included it verbatim.

The internal output proposal now uses a message-candidate array rather than
coupled first/equivalent/different role fields. Three distinct model-written
messages suffice; targets are assigned before implementation. No execution result
changes them. A fourth candidate is optional. Invalid proposals still fail.

Only the opt-in grounded transport uses Qwen3's published non-thinking sampling
recipe (temperature 0.7, top-p 0.8, top-k 20, min-p 0). Generic generation and nonce
probes retain their existing profile; own-API adapter settings are unchanged.
Source: [Qwen's official model card](https://huggingface.co/Qwen/Qwen3-0.6B#best-practices).

Real current-source single-lesson samples, excluding model startup:

| Model | Structural/runtime result | Time | Additional review |
| --- | --- | --- | --- |
| 4B Q4 | Passed, fresh proposal | 14,066 ms | The five task prompts now match the executed goals and do not invent answer letters |
| 1.7B Q4 | Passed, fresh proposal | 8,014 ms | Rejected as teaching-quality acceptance: code explanation incorrectly says the final print omits its newline |
| 1.7B Q8 | Passed, fresh proposal | 12,981 ms | Rejected: write prompt invents a third message outside its fixed two-line goal |
| 0.6B Q8 | Fresh proposal failed its fixed-goal check | No accepted fresh lesson | It placed source code in message fields; the server did not change expected stdout to fit it |

A 0.6B run reusing an earlier model-created valid proposal passed structural/code
checks in 6,249 ms, but its explanations still described book-selection behavior
that the printing program does not perform. A previous reading-source-free
fragment experiment was also rejected. Neither result is a quality acceptance.

**Independence audit found and fixed a compiler issue:** the earlier pilot reused
its application example as the independent-code reference. The current source
uses separate repair/write output combinations and checks all pre-help visible
source against their hidden references. The table above is historical and does
not establish complete independent-learning acceptance.

Reports have the prefix `C:/Windows/Temp/codepath-grounded-lesson-` followed by
the model id and `-20261029.json`. The current 4B report has no `-official` suffix:
the recipe is applied by source now, not a test wrapper. The older `-official`
report predates the answer-letter guard; its invented D answer was rejected in
review. A newer `-reused-outline-official` diagnostic has valid question wording
but remains subject to the shared-reference issue above.

Remaining work includes teaching-quality validation, finishing a general-topic
producer, integrating only explicitly supported contracts into the learning job
path, measuring end-to-end latency, checking real attempts/hints/adaptation across
models, and fixing the stale browser suite before a full final run. Keep authored
content separate and never calibrate a failed reference's output. The private
runtime's built-in help confirms parallel/unified-KV flags exist, but no parallel
inference change has been benchmarked or adopted.


## Exact output-goal presentation follow-up

The fresh 4B report after hidden-goal separation still asked for three lines
while its immutable runtime test required two. Repair/write instructions now
render the exact model-created target directly, with ordinary Russian/English
UI wording. There is no extra model paraphrase or unused generated code-task
explanation. These labels are application presentation, not an AI hint or an
authored exercise substituted for generation. The model still proposes the
message content and writes the programs; the executor independently checks them.

Normal pilot calls decrease from 13 to 11. Fresh current-source probes passed
structure and actual execution: 4B 14,578 ms; 1.7B Q8 14,127 ms, excluding startup.
These samples do not prove a latency improvement. The earlier reports are retained
as `codepath-grounded-lesson-<model>-before-exact-goal-20261029.json` in Windows Temp.
Code-task goals now match their tests. Full teaching quality remains unaccepted:
4B theory bodies repeat source; Q8 find-error wording reveals the mismatch before
selection. The unchanged 0.6B candidate failure was not retested. The producer
remains internal and is not the site's general lesson generator.

Related visible behavior: disabling automatic guidance now exposes manual
generation even when its disabled guide object remains stored. Continue selects
the next unfinished ready topic in manual mode; automatic mode keeps its current
topic for guidance. Navigation and grounded unit checks: 16 passed. The isolated
browser manual-generation/reload check passed previously; complete regression
status is recorded by the new snapshot, not inferred from these focused checks.


## Infrastructure failures and restored browser coverage

Worker transport/protocol failures and an unavailable execution result now retain
`EXECUTION_UNAVAILABLE` through generation preflight. Quota errors arising inside
a correction retain `PROVIDER_QUOTA`. Neither is mislabeled as a malformed lesson;
no partial result is published and no private diagnostic is returned. Regression
checks prove an outage stops after one model call and a correction quota failure
after two, without retry or paid fallback. The quota message no longer assumes
the user's provider is free. These are source changes; the existing running
production backend has not been restarted to load them.

The stale adaptive-activities browser test now opens an accepted historical lesson
and actually preflights its programs rather than clicking removed home controls.
All four scenarios passed in an isolated browser/server setup, including real
Python, all six historical forms, opt-in help, source persistence, factual next
topic adaptation, no-model/reload, rejection of an already-correct repair starter,
and preservation of old history. This is compatibility coverage, not new-model
generation quality. Current ten-lesson creation remains in simplified-learning.
The full browser gate remains unproven until its current result is inspected.


## Parallel native inference benchmark

A private 4B Vulkan runtime compared the same five independent narrative fragments
with one serial slot versus four concurrent slots. Native `/props` confirmed
8,192 tokens **per slot** in both modes; the four-slot case uses unified KV and
its per-slot context option, not an 8K pool split into 2K slots. Two warm rounds:
serial 5,966/5,037 ms; parallel 4,956/5,271 ms. These noisy samples do not establish
a reliable gain. Parallel settings were not adopted, no production process was
restarted, and no whole-lesson quality or timing claim follows. Runtime instances
owned by this benchmark were disposed. Full selected outputs and timings are in
`C:/Windows/Temp/codepath-native-parallel-benchmark-20261029.json`.

The next stale mobile browser fixture was updated to the current single Continue
button and separate history disclosure. It retains mobile-editor/draft/header
checks and verifies >=10px action/history gap, >=16px card-side spacing and no
horizontal overflow. One Chrome iPhone-emulation scenario passed; the screenshot
was visually inspected. This does not certify a physical iPhone or Safari.


## 30 October follow-up

The broader browser batch ended with 56 passed, five failed and 193 not run.
Current focused route/disclosure/Cloudflare checks now pass (five scenarios,
19.9 seconds). History links stack beneath the summary with 12px spacing, so
opening and closing actually changes height. The shared animation controller
was preserved. The web learner check also passed individually after its stale
hyphen was updated. None of this is a full browser release acceptance.

The internal message-candidate phase now receives only goal, locale and variation
seed, avoiding unrelated programming-node instructions. Three fresh 0.6B Vulkan
outline responses took 530/199/249 ms excluding startup. They did not emit source
code, but the book-theme response duplicated messages and remains unacceptable.
This is outline-only evidence, not a whole-lesson quality or speed acceptance.
The default/general producer is unchanged. Unit checks: 23 grounded/source-draft
tests passed. Report: `C:/Windows/Temp/codepath-06b-trimmed-outline-20261030.json`.

Subsequently the user explicitly approved launching the website and executor.
Connected checks resumed. The Vulkan device-local allocation correction and fresh
four-model execution results are recorded in NATIVE_VULKAN_MEMORY.md. Earlier
unavailable checks remain historical failures, not successful generation evidence.
Teaching quality is still incomplete; a successful runtime check is not approval
of generated explanations or support for arbitrary topics.

## General producer checks, 30 October

The ordinary 4B producer was checked after the Vulkan fix, not only the internal
printing experiment. Fresh whole responses took 18.3/19.4 seconds, but contained
incorrect multiple-choice answers, output text in source fields and duplicated
options. Compact output/variable lessons also repeated repair/write goals and
were correctly rejected. None is whole-lesson quality acceptance.

The wire schema now explains executable source versus exact stdout. Choice
correction requests retain the role and feedback but omit the rejected choice
list: replaying the same earlier response previously repeated invalid choices;
with this change three bounded corrections completed structure/runtime checks
in 13 seconds, excluding startup. This reused a prior whole response and is not
a fresh generation timing. Its prose still incorrectly explained an unclosed
parenthesis as a quote problem; high teaching quality remains unproven.

The ordinary executable activities-v2 path now runs every find-error option,
requiring the marked option to fail and all other options to execute. Bounded
correction applies to these questions too. This new contract is explicitly
requested from the model; older saved/v1 lessons and the isolated experimental
behavior-mismatch producer retain their own contracts. The check confirms the
answer's actual execution behavior, not the accuracy of its prose explanation.

Targeted verification: 42 material/job/provider tests passed. The historical
HTTP formula assessment browser test now explicitly requests retained v1, runs
real Python preflight and opens the saved material; it passed in 20.9 seconds.
It no longer sends a two-topic historical plan through new ten-lesson creation.

Next: ground ordinary find-error explanations in the observed diagnostic,
independently assess choice semantics/theory, and prove fresh varied lessons on
all selected models before activating experimental transport or claiming quality.

## Ordinary error explanations now use actual diagnostics

The ordinary executable activities-v2 producer now rewrites every find-error
explanation using that option's actual interpreter/compiler diagnostic, rather
than retaining the original guessed explanation. Only generated source, language
and bounded diagnostic enter that request; rejected explanations, learner history
and unrelated attempts are omitted. Legacy/v1 data remains unchanged. Multiple
find-error activities are handled independently; no earlier explanation is reused.

A previously generated 4B lesson that blamed quotes for `print(` was rechecked
through the ordinary path. The new response correctly identified the unclosed
parenthesis (939 ms inference); execution plus validation took 7324 ms excluding
startup. The earlier lesson content was reused: this is a real correction check,
not a fresh whole-lesson generation timing. Report:
`C:/Windows/Temp/codepath-general-lesson-qwen3-4b-q4km-output-default-20261030-eab2653b.json`.

Four-model probes on three actual Python diagnostics still exposed small-model
errors. Adding extra concise-language instructions worsened some responses and
was NOT adopted. A separate fresh variable-topic whole-response run with Qwen's
alternative sampling failed runtime-test validation; sampling was NOT changed.
Splitting generic exercises into five existing activity-draft calls also repeated
options and was NOT integrated. These failures are not teaching-quality passes.

Checks: typecheck, all 625 unit tests, and six dynamic-learning browser cases
passed (the browser cases were run in focused groups). Historical recovery tests
now recover an actual v1 job and still run real preflight, rather than reject an
old fixture early as new v2. Consent revocation happens in its current settings
location, while a controlled response is pending, and late results stay unpublished.
Server proof already avoids duplicate browser preflight; no additional cache or
weaker validation was introduced. The authorized owned controller was restarted;
website remains at http://127.0.0.1:5173/.

Remaining: fresh complete varied lessons with correct theory and conceptual
answers across catalog models. Runtime success does not establish these claims.

## Qwen3 8B trial and execution-derived choices, 30 October

The user approved the additional free local model while retaining the original
four. `qwen3-8b-q4km` is now an optional fifth Windows catalog entry; the selected
model remains 4B. Official artifact: Qwen/Qwen3-8B-GGUF, revision
7c41481f57cb95916b40956ab2f0b139b296d974, 5027783488 bytes, SHA-256
d98cdcbd03e17ce47681435b5150e34c1417f50b5c0019dd560e4882c5745785, Apache-2.0.
CPU/Vulkan bundles share one verified model file through hard links. CPU nonce
passed in 5980 ms after 6731 ms startup; isolated Vulkan nonce passed in 815 ms.
These are connection checks, not teaching-quality approval.

Simultaneously resident 4B and 8B spilled about 2.65 GB of 8B process memory into
shared GPU memory and the first full lesson timed out at 180 seconds. Bounded
private checks then temporarily released only the owned production model and
restored the configured controller in a finally block. The website/executor and
selected profile were preserved. Isolated 8B ordinary output still failed
duplicate options (19371 ms initial response). Alternative sampling and compact
transport did not establish quality: output had duplicate options; variables had
incorrect conceptual keys and incorrectly labelled runnable code; another full
response was incomplete. No sampler or default producer change was adopted.

The existing choice executor now has a general `selectRuntimeQuestions` selector.
It builds a single-output question, code/output-pair multiple choice, and an
actual-error question from repeated execution observations. An equivalent pair
of program spellings is no longer required in this new selector. The original
selector remains compatible. No static lesson text, code mutation or model answer
label supplies these keys. Question stems still need the selected model. This
selector is not yet activated in ordinary lesson generation.

Using only five earlier learner-visible 8B-generated variable programs, actual
execution produced verified keys for all three choice forms in 9115 ms with zero
model calls. Hidden code-task references were excluded. This reused source and
does not demonstrate a fresh complete lesson. Report:
`C:/Windows/Temp/codepath-ground-existing-choices-20261030-32645ab0.json`.

UI follow-up: cancellation is a status rather than a failed-preparation alert;
unconfirmed cancellation, disconnection and plan/lesson failures are distinguished.
All status labels respect locale, and validation no longer names Python for every
runtime. Ten lifecycle browser scenarios passed in focused groups, including
English language changes, real Python editor/preflight, reset and late responses.
Typecheck, 9 locale unit tests, 31 setup/native tests and 11 choice-pool tests passed.

Next: request concise AI question stems from these executed facts, retain all five
forms and fixed independent code-task goals, and validate fresh complete varied
lessons before activating a changed producer. All original model limitations still
apply. No paid request, commit, publication or user-data deletion occurred.

## 30 October: general execution-grounded coordinator remains experimental

`server/runtime-lesson.mjs` implements a private, opt-in staged producer. The
selected model authors a program bank, independent fixed repair/write goals,
references and explanatory prose. Actual repeated executions determine the
single-choice, multiple-choice and find-error keys. Program numbers are stable
before options are shuffled. A repair starter is another model-authored program
that fails the unchanged target; the app never mutates learner-visible code to
manufacture an AI exercise. Code-task explanation fields retain the fixed goal,
not a speculative unused hint. Contextual help still needs learner agreement.

Input-reading examples now retain bounded `section.stdin`, display it verbatim,
and forward it through both publication and fallback execution. Example repair
preserves input. Legacy formula materials remain compatible. Internal provider
phases exclude learner code/history and cannot be selected through browser input.

Fresh whole-lesson probes **still failed** and were correctly rejected:

- 4B CPU `1321a1a3`: repeated equivalent outputs, then repeated input-reading
  supplement despite an empty-input lesson
- 4B CPU `40a11dfd`: named program bank improved output diversity, but its claimed
  failing program ran successfully; bounded JSON supplements repeated valid code
- 4B CPU `b973c8e5`: existing raw-source supplement protocol also repeated valid
  code; no publication and no additional execution of duplicated source
- 8B CPU `ae085ee6`: actual failing bank program, but references were not requested
  because model goals changed the fixed empty input into new input formats;
  teaching audit also found unintroduced multiplication/powers and input

Reports are `C:/Windows/Temp/codepath-runtime-lesson-live-variables-20261030-<id>.json`.
These are fresh CPU quality probes, **not Vulkan timing measurements**. An earlier
reused-material prototype (`1747bd44`) passed execution but retained a false unused
repair explanation and ambiguous answer numbering; it is not a complete quality
pass. Ordinary generation and the user's selected model remain unchanged.

The latest complete unit run passed 640 tests before the final source-input test
was added. Focused input/coordinator/privacy/runtime tests and typecheck pass.
Browser checks confirm exact example input in both locales and comfortable home
card spacing at 320/390/1440 with one Continue action. The checkpoint records the
full subsequent gates separately; no claim of universal model correctness.

### Subsequent staged-protocol checks

The private coordinator now uses physical source/input lines, scoped requests
without the broad learner goal, independent per-exercise inputs and fixed tests
before references, fresh reference repeats, and at most two parallel program
checks with sibling cancellation. It checks a repair starter on that task's
own input rather than borrowing an example's stdout. Provider response objects
are cloned before deriving metadata, preserving adapter-cache compatibility.

Choice keys remain execution-derived. Where no program actually crashes, an
explicit optional logical-error form compares each program with its own
expected-output label; it never calls a successful execution a compiler error.
Ordinary strict error-choice validation remains unchanged. Goal proposal roles
are neutral first/second before assigning repair/write, all bank examples are
supplied to avoid exposing a reference, and narrative fragments are requested
separately. A copied-source theory body gets one prose-only correction.

Fresh 8B Vulkan reports `76fd7227`, `27de1990`, `51bf1493` and input `7c905ac8`
passed structure and execution (about 29–58 seconds including resource loading).
**Teaching quality did not pass**: human audit still found a copied-code body,
wrong input-read count, or an untaught operation. Later scope wording/prose
corrections address these observations but are not themselves proof of quality.

The subsequent original-model matrix used the same private protocol and Vulkan:

| Model | Variables | Input |
|---|---|---|
| 4B Q4 | `8ddc051c` runtime pass, teaching audit failed | `90bcbbc2` invalid supplement |
| 0.6B Q8 | `a13f9770` wrong reference | `b0c7b142` duplicate goal |
| 1.7B Q4 | `eabbb03a` duplicate goal | `bd5f8db6` insufficient distinct outputs |
| 1.7B Q8 | `3405baeb` insufficient distinct outputs | `52ff4776` insufficient distinct outputs |

All rejected lessons stayed unpublished. Selected 4B was restored after private
probes; no user settings/model selection, history or account data were changed.
This producer is still not enabled in ordinary generation. Further trials need
a concrete protocol improvement; do not repeat these failures unchanged.

Checkpoint `runtime-input-foundation_e3bb0256` passed typecheck, 641 unit tests,
build and 14 snapshot tests, and independently restored 678 files with all hashes
and 14 tests passing. Its browser gate failed an obsolete preference-step count.
That test now checks actual goal/day controls; both goal-progress cases passed.
Guided tests now exercise a ten-lesson conceptual module without falsely calling
C++ unsupported, use the actual training options/retry controls, and passed in
focused groups. A new full checkpoint is required after these refinements.
