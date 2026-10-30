# Implementation checkpoint — 28 October 2026

The approved implementation remains in progress. No commit, push, public deployment, purchase or subscription was added. Existing uncommitted changes remain in the working directory.

## Verified execution and debugging

- All 20 installed language runtimes passed the same seven actual Docker scenarios on FirstVDS: correct program, wrong result, syntax/compiler error, standard input, cancellation, time limit and output limit. Final matrix: `2026-10-28T09:40:49.924Z`, 20/20 languages, 140/140 cases. Local evidence: `C:/Windows/Temp/codepath-live-v2-hvcjvq/execution-verification-20.json`.
- Python and JavaScript debugger API tests traversed the actual application, private execution proxy and container. Both paused at line 2, exposed `x = 3`, continued and printed `6`. Requests without the session receipt were rejected. Evidence: `C:/Windows/Temp/codepath-live-v2-hvcjvq/debugger-http-verification.json`.
- An isolated browser test verified JavaScript project debugger controls, variable display, blocking concurrent project runs and cancellation after source editing. Another verified home search for Zig without an automatic model request.
- Worker runs as the private transient systemd unit `codepath-execution-preview.service`, not attached to SSH stdin. It listens only on loopback. It is not installed as a persistent boot service. App access still uses a local SSH tunnel; no public HTTPS runtime endpoint exists.
- Containers have no network, read-only root, temporary source workspace, fixed installed image IDs and limits for memory, processes, execution time and output. Sources and worker credentials remain outside account storage and Git.

## Account project storage

- Existing account service now uses private release `/srv/projects/codepath-accounts/releases/20261028T_projects_8`. Authentication, external environment files, database and old release were retained.
- Before activation, a new native SQLite backup was created and checked with `PRAGMA quick_check`: `/srv/projects/codepath-accounts/backups/projects-before-20261028T0940.sqlite`, mode 0600. No prior backup was removed.
- First activation failed because the copied release directory had the wrong group. Automatic rollback restored release 7. Corrected source permissions to root/account-service group, directories 0750 and files 0640, then activated release 8 successfully. Anonymous readiness and existing service health passed; anonymous project writes return 401. Both additive project tables exist.
- Atomic revisions, owner separation, conflict copies and five stored versions pass targeted server tests. The new `tests/project-sync.spec.ts` also passed in two isolated browser contexts: initial download, offline concurrent edits, both conflict copies, version restore, reload and account switching. It uses synthetic authentication and the actual SQLite project-storage class; it is not a physical-device or live Google-login test.
- Progress uploads redact student source, model feedback, failed private stdout and compiler diagnostics. Restoring cloud metadata preserves existing local private data. Project source is synchronized separately under the user's explicit authorization.

## Additional project execution verification

Fixed C/C++, Kotlin and Swift compilation of helper sources; Go sibling package files; TypeScript output paths for nested entry files; Python sibling imports in normal execution and debugging; Haskell module search paths; and Java launch of a source entry whose filesystem directory differs from its package. Compiler flags remain fixed server-side and network access remains disabled.

All 20 runtimes passed actual multi-file project fixtures with a nested entry and helper file/module. Both debuggers passed step-in/out, stack and variable checks with imported helper sources. Seven-case regression checks passed for all nine affected runtime definitions (63 cases). Evidence is in `C:/Windows/Temp/codepath-live-v2-hvcjvq/projects-20-verification.json`, `debugger-multifile-verification.json` and `execution-affected-9-verification.json`. Eight related unit tests, TypeScript and production build also passed. The private worker was restarted with these changes. This is targeted regression evidence, not the final full acceptance run.

Home language cards no longer incorrectly say that execution is unimplemented for languages with installed runtimes. Starting an AI program from a single-language course now retains that language in the link.

## AI generation: unfinished

- New lessons request five exercise forms and real per-exercise tests when a runtime is installed. Invalid material is rejected; old saved formats remain readable.
- Added a bounded correction pass: the selected model can regenerate each exercise individually, at most ten additional requests, with smaller context and explicit IDs/test contracts. No fixed exercise or hint content substitutes for the model.
- Native GPU sampling receives its output schema explicitly. CPU and Vulkan tests of the selected Qwen3-4B model still produced duplicate options, false error explanations and incorrect negative references. No new v2 lesson has yet passed complete live generation and execution preflight. Unit tests do not establish model quality.
- Relevant targeted checks passed: 40 generation/provider/practice tests; 25 account/privacy/project tests; TypeScript; home-search and debugger browser scenarios. These are separate targeted runs, not a final full suite.

## Remaining acceptance work

Android preparation now has a real updated preview APK and tested exact-HTTPS-origin configuration. See [ANDROID.md](ANDROID.md) for its path, hash, signature continuity and limitations. It has no configured public server, no physical-device certification and no completed native Google flow. Remote pages cannot use the offline native AI bridge. One Node configuration test and one isolated Android-user-agent browser scenario passed, alongside Java tests, lint and the build.

Account/execution session integration is now implemented and activated privately. The original cp_session cookie remains unchanged; login and me refresh supply the same opaque session in an HttpOnly, SameSite=Lax cp_execution transport cookie scoped to /api/tutor. Its expiry never exceeds the existing database session. Logout revokes the existing session and clears both transports. The execution app verifies identity through the existing account service lightweight session endpoint, rechecking after uploads. Failed or revoked checks do not become guest access. Only the session token is forwarded, not other cookies, source or profile. NPM server commands now load .env.local consistently with Vite, so a configured shared account service does not create a second local account database. Twenty-five targeted HTTP/auth/execution tests and TypeScript passed. Private account release9 is active after a fresh integrity-checked SQLite backup; actual private service health, an invalid-session rejection and both live debugger API probes passed. Synthetic identity tests do not certify a real user login or public capacity.

1. Complete and verify live generated lessons, actual preflight, error help, adaptation and a language from search. Keep rejecting invalid output.
2. Extend old-data and interrupted-write recovery coverage beyond the passed two-context synchronization/conflict/account-switch scenario.
3. Finish public common-server configuration and Windows/Android interaction and device validation. Both unsigned preview packages exist; neither is a connected, certified release. iPhone remains web-only.
4. Measure capacity and infrastructure cost; 3,000 RUB/month is a ceiling, not a confirmed service quote. No paid infrastructure/API was purchased.
5. Complete translation/UI review, one final full verification run and a new verified source snapshot. Current intermediate backup is not final acceptance.

Current account-service rollback: remove only `/etc/systemd/system/codepath-accounts.service.d/zzz-session-20261028.conf`, reload systemd and restart the existing account unit to restore release8. Releases7/8 and both checked database backups remain available; do not delete project tables. A rollback to8 lacks the new session endpoint: coordinate the execution app version or keep its authorization failing closed, never silently assign signed-in requests to guests.

## Windows portable preview: 28 October

Built `../CodePathAI-builds/2026-10-28T12-06-45.278Z_windows-preview_RMZiHo/CodePath-windows.zip` (SHA-256 `5031faa7030a7422c66856d3a688b57b26e5a3f4cb57acbcec55f161006108d5`). Keep the entire extracted CodePath folder. CodePath.exe is a launcher opening the default browser at the existing loopback origin; it is not an embedded browser. It owns only its child runtime process tree. Node, first-party runtime sources, Nodemailer, frontend assets and licenses are bundled; no private configuration, account database, SSH credential or model weights are included.

Public-server origin is intentionally unconfigured. Local AI stays on the device; configured account and execution APIs use the common HTTPS server through the local gateway. The gateway restricts Host, write Origin, API paths and redirects. It removes remote cookie Domain/Secure only for this trusted HTTP loopback transport, preserving HttpOnly, SameSite and paths. Public deployment, real Google login and connected-runtime acceptance remain unverified.

Actual checks: EXE manifest verification and isolated startup; ZIP extracted outside the repository with the same checks; intentional README tampering rejected with exit1; port15173 closed after process shutdown. Four packaging/gateway unit tests, TypeScript and production build passed. The snapshot ZIP policy remains restricted to project_snapshot/; portable binaries use the Windows archive implementation. See external PORTABLE_VERIFICATION.json. No signature, installer, physical interaction or physical-device certification is claimed.

## Selective generation correction

A structurally invalid exercise or runtime reference now triggers one bounded replacement request for that item. Valid activities and their tests remain unchanged. The same selected provider receives its rejected item and exact validation feedback as untrusted data. Whole-set validation/novelty failures still regenerate the set; invalid corrections stop without repeated automatic retries. Runtime test-case validation is shared with the full-lesson validator.22 targeted tests across5 files and TypeScript passed.

A real isolated local Qwen3-4B Vulkan probe with explicit feedback again produced duplicate choices; rejected, no lesson published. Evidence: external C:/Windows/Temp/codepath-correction-feedback-20261028.json. Structural test success is not evidence of pedagogy or full generated-lesson readiness. No cloud API requests or model changes were made. Existing Windows preview predates this source change.

## Legacy compatibility and regression checks

Fixed the first edit of an unscoped legacy library: reads returned the old library, but revision comparison used only the missing scoped copy and incorrectly treated it as revision0. The atomic write now compares against the same owner-only legacy value and writes a scoped copy. Existing raw legacy data is retained; another account cannot read it. The regression test covers revision4 to5, source preservation and account switching.

All487 current unit tests across93 files and TypeScript passed. Android packaging checks now permit exactly INTERNET for the explicitly configured HTTPS server while retaining no-cleartext, file/content access and permission restrictions; the local bridge remains offline-only. Old Python-output browser coverage now loads an actual old-format saved program, runs real Python preflight and checks missing newline rejection, correct output, attempt history, draft and reload without calling the new v2 generator. Onboarding custom-language expectations now match the AI-program entry.

Combined browser compatibility run:4 passed; palette/contrast audit failed at AxeBuilder.analyze with execution-context-destroyed during navigation. This is unresolved; no full-browser acceptance claim. It had passed the earlier run before the unrelated legacy project write change. Retain trace evidence and investigate actual navigation rather than adding blind retries.

## Simplified learning and reported bugs

Continue learning now opens the accepted personal topic or starts a guided ten-lesson plan with the selected provider and saved goal/results. Normal home, language groups and language search use this action instead of separate AI marketing/form buttons. Prepared courses remain in history. Missing providers show a short settings link and never silently substitute fixed tasks. First-plan auto-navigation and custom-language search are browser-tested with controlled provider fixtures, not a claim of live model quality.

The AI settings section is visible independently of the preference editor and owns model/API selection, status checks and data disclosure. Existing verified-switch/rollback behavior is preserved. Lesson help retains the question and per-error acceptance; current task/code/result attach to workbench questions under existing general consent. Answers and pending requests invalidate when language, task, code, output, check, attempt, account or provider changes, but an assistance-level update alone does not erase the answer. Ordinary interface copy, including unknown translation keys, loses separator dashes/final periods; numeric ranges, source and exact console output remain intact.

Root cause of the reported await error: the grading harness ends with a top-level await supported by browser Python, but the common CPython runner parsed it as a regular file. Internal async runs now explicitly compile with PyCF_ALLOW_TOP_LEVEL_AWAIT and execute the coroutine through asyncio; ordinary source is unchanged. The actual private server returned f\nf\n for two print calls, the same output through grading, and SyntaxError for an invalid print. Internal grading failures return a CodePath service error rather than learner diagnostics and are not sent for model error explanation.

Full reset now pauses sync/generation through an account reset intent across tabs, disables Google auto-selection, revokes the original authoritative account session, then performs the existing epoch/version-protected local reset. Server account/history are retained. Failed logout leaves local data intact and reports failure. Account replies/projects and generation publication are guarded during reset. Guest, two-tab and failed-local-storage reset regression cases passed. No real user profile was reset during verification.

Validation:488 unit tests across93 files and final production build passed.19 combined browser scenarios passed; after catalog/search changes6 learning tests passed, and after moving lesson disclosure4 focused regression scenarios passed. Both themes/interface languages, missing model, real browser Python, stale answer cancellation, consent revocation, quota/timeouts, reset/logout failure and custom language search are covered. The local4B live lesson quality remains unverified. Older native previews were not rebuilt for this web-focused task. No commit, push, public deployment or purchase.

## Final audit of the approved simplified-learning bug-fix plan

Fixed additional audit findings: Continue learning now reads the goal and weekly rhythm saved in settings, includes bounded factual attempts/help for the selected language only, skips completed old quiz topics while respecting prerequisites, and preserves the identity/kind of a saved custom topic. No subject silently becomes Python. Provider setup/privacy controls render only in the dedicated AI settings section, including older learning tools.

Generation creation now rechecks reset intent after registry waits, uses an owned abortable POST, and cannot publish a late registry write during reset. A browser test holds the real registry lock, queues the UI action, begins reset intent and releases the lock: no model request is sent.

Final frozen-source validation:488 unit tests across93 files, production build and one combined34-scenario browser acceptance run passed. Tests cover model/API selection and key retention boundaries, local model readiness without prompts, per-error consent and stale reply cancellation, revoked consent with and without BroadcastChannel, both themes/languages, logout failure, two-tab reset/reload, denied/blocked/aborted storage resets, fresh ten-lesson planning with the saved goal/rhythm, old material preflight/reopening, unknown-language search and custom-topic identity. Provider replies in browser contract tests are controlled fixtures; the earlier two-print/async-grading probe used actual private CPython. No real user data was reset.

This completes the latest approved web bug-fix plan. It does not certify local4B lesson quality, the broader20-language product rollout, public hosting or physical native devices. The previous broad product acceptance remains separate and incomplete. No commit, push or publication.

## 29 October: release-mode preparation and measured optimization

User explicitly requested selected local models, own APIs and a prepared course without AI. The previous no-fallback boundary still applies to the generated route: none mode is an explicit choice, not disguised model output. Existing authored courses reopen with real execution checks and zero inference requests; missing authored languages are not silently replaced. Prepared content for all20 languages is not claimed.

Guided preparation now uses one compact surface; raw request/privacy/debug text is collapsed, a failed server response no longer offers a misleading cached-answer action, retry controls have proper panel padding, and a ready lesson does not retain a preparation panel.

Native cache_prompt is enabled and the no-cache startup switch removed. Random variation moved out of system instructions into request data, including old-format dynamic requests. The real Vulkan probe reused678 prefix tokens: prompt evaluation521.091ms cold and47.088ms warm. Generation itself1657.011ms then1786.479ms: no claim of overall11x speedup. Baseline whole-lesson job took20995ms and failed validation. Atomic exercises took2403ms with a grammar and2357ms without it; both duplicated options and were rejected. A recommended-sampling experiment also failed; that sampling change was reverted rather than released as a quality improvement. Sources consulted: official Qwen3-4B model card and llama.cpp server API documentation.

Provider negotiation handles explicit HTTP400/422 schema-format rejection only. One bounded fallback supplies the schema in instructions and requests a JSON object where appropriate, retaining endpoint/authentication/cancellation. Capability state belongs to the provider/model instance. Independent material/nonce/runtime validation remains unchanged. Auth, quota, network and ordinary validation errors are not retried. These are protocol fixtures, not live certification of every external API or model.

Validation:498 unit tests across95 files and production build passed.9 browser scenarios passed, including explicit none-mode navigation and real code grading with zero inference calls. Site/account/tutor health returnedHTTP200 after restarting only the owned local backend/model. No paid API requests, model downloads, commits, pushes or public deployment. The active quality/latency goal remains incomplete; older native previews were not rebuilt.

### 29 October: API compatibility follow-up

All existing adapters now use bounded format negotiation: schema, JSON mode, then schema in instructions only after explicit HTTP400/422 format rejection. Anthropic skips JSON mode. Keeps model, authentication, free-price restrictions, cancellation and strict material/runtime validation. Original error response remains readable.502 unit tests, production build and9 isolated browser scenarios passed; no live API requests or new model downloads. Full E2E and full20 prepared curricula remain unfinished. A1195ms named-field Qwen probe still misexplained a missing parenthesis; no quality success claim.

### 29 October: compact generation experiment and execution reuse

A named-role transport avoids nested answer indices and app-owned metadata; content remains model-authored and expands to the existing lesson format. It is INTERNAL OPT-IN ONLY via lessonTransport=compact-v1: not enabled for configured providers because live Qwen4B quality still fails. Raw generation8070/7509ms versus the earlier20995ms baseline is not a successful validated lesson benchmark. Actual isolated preflight rejected the final sample in3285ms: supposedly incorrect code prints the correct output. No more repeats without a new hypothesis.

Production publication checks now reuse identical source/input executions only within that one check, preserving fresh student grading, cancellation and independent references/negative/starter checks.507 unit tests, build,2 isolated browser cases passed. No claims about full curricula, all API live behavior, native release or full E2E.

### 29 October: server runtime feedback and validation confirmation

Generation jobs with an installed runtime now execute examples, references, deliberately incorrect solutions and repair starters before publishing the server result. Only failing code exercises may receive targeted model feedback, max2 corrections and never twice for the same activity; infrastructure failures do not invoke the model. Worker ownership is generation-job-scoped and cancellation forwards to the private worker.

Successful execution emits server-owned metadata containing the exact content SHA256, runtime and timestamp. After independent content validation the browser verifies that binding, avoiding duplicate preflight; older servers or mismatched/missing confirmations use the original browser execution. No model verdict is substituted for execution.

514 unit tests, build and2 targeted browser scenarios passed. Actual isolated executor reuse:2 calls,1 worker job,778ms,stdout2\n. Native local4B correction attempts2047/2093ms still produced a passing negative: rejected, no quality claim. Development SSH reset required reconnecting the missing link. Full E2E/native builds/provider quality matrix remain unverified.

### 29 October: available provider audit and quota UI

Only Qwen4B CPU/Vulkan weights are installed. Existing free OpenRouter credentials were checked with a synthetic nonce, without student content or paid routing; refused with PROVIDER_QUOTA in1144ms. No provider switch/download/purchase. Further fast-quality verification needs a working capable provider or quota recovery. User choice requested; blind4B retries stopped.

Setup route now preserves quota as HTTP429 and the UI explains it without committing the failed choice or exposing private diagnostics. Successful connection copy matches the already-required nonce verification.515 unit tests, build,2 isolated browser tests passed. Full quality goal not achieved.

### 29 October: user-selected API models and downloaded model verification

User clarified that downloaded local models must be tested and APIs are supplied by the eventual user; do not require another API key to finish generic connection support. Router and worker APIs no longer force one hardcoded model. Every API method shows an editable model ID; compatible APIs accept either base URL or full chat/completions address. Existing local model download/catalog, Ollama/LM Studio/llama.cpp and explicit prepared-course mode remain.

OpenRouter keeps zero-price routes by default for any model ID, no provider fallback; paid requests require explicit confirmation and changing model clears it. Worker free-plan confirmation retained. No paid/cloud calls, downloads, provider switch, commits or publication this stage.

526 unit tests, build,12 browser scenarios passed. Real Qwen3-4B Vulkan connection including startup4553ms; explanation of two correct print calls1293ms, correctly said code has no error. This is basic help verification, not full generated-lesson readiness; previous complete-lesson quality failures remain. Live proprietary/unsupported API protocols and every user model are not certified by controlled tests.

### 29 October: compact grader probes, output transport and executable choice checks

Experimental compact transport no longer asks the model to invent an incorrect reference. Deterministic hidden2/3-output probes use the existing20 runtime examples; they are grader machinery, never AI lessons or hints. Model-owned references, tests and repair starters still execute independently. stdoutLines plus an explicit trailingNewline flag serialize exact expected output without guessing or calibrating to the observed reference. Single/multiple choices carry their generated code into the learner prompt. Repeated theory/examples and identical code test goals are rejected.

Find-error tasks in this transport explicitly ask which complete program fails to execute. All options now execute before publication; a valid-labelled failing option or a broken-labelled successful option is rejected. A different successful output alone is not an execution error. One targeted model correction per failed activity, existing max2 total, infrastructure failures do not trigger model work. Legacy logical question formats are not reinterpreted. Prompt whitespace now remains visible.

551 unit tests and build passed. Native content-only8489ms was still invalid. Compact native12019ms plus2606ms passed code checks only; manual review found duplicates and wrongly labelled choices. New diversity gates reject the actual response, and real isolated execution independently rejects its purported valid snippet (MATERIAL_RUNTIME). Do not reuse the old code-only runtimePassed flag as full quality evidence. Earlier bad-negative code lesson passed new hidden-probe checks in4058ms without changing learning content, but that also does not certify pedagogy. No cloud inference, paid calls, model download or default transport switch. Development SSH reset was observed and only its missing link restored.

### 29 October: grounded explanations and development connection recovery

Internal compact error exercises now obtain a short title/explanation from the selected model AFTER a real interpreter/compiler error is confirmed. Only generated source and the last4000 diagnostic characters enter this500-token request; not previous invented explanation or learner history. Legacy lessons/providers do not incur this extra call. Actual native atomics2320/2379ms passed code execution, but initial missing-parenthesis explanation incorrectly blamed quotes. Actual diagnostic grounding796ms, integrated pipeline673ms corrected the cause; wording still imperfect. This is not proof of whole-lesson quality.

A full staged probe initially failed before any model work because SSH was lost. Fixed launcher/link lifecycle: both missing account18788 and execution18789 forwards are opened, healthy existing links are reused, reconnection backs off up to30s, only owned children are stopped, and site/model processes remain running during a link outage. Connected backend now reads .env.local consistently. No automatic AI retries or account writes. Live supervisor started hidden; controlled tests simulate failures instead of disrupting a real user session.

559 unit tests and production build passed, including6 connection-supervisor tests. After actual connection recovery, full staged probe failed on its first theory example (4213ms): model inserted a physical newline inside a single-quoted Python string. No further parts requested. Full lesson speed/quality remains unfinished; experimental transport stays disabled by default. No cloud inference, purchases, downloads, commits or public deployment.

### 29 October: bounded generated-theory repair and capability audit

Modern generated lessons with an installed executor now may repair a failing theory example once per section, within the SAME max2 section/activity correction budget. Actual compiler diagnostic is attached to the failure. Internal repair request sends only language/outcome/physical codeLines/diagnostic, not old prose or learner history. Model returns corrected physical codeLines and new title/body/explanation; independent bounds and actual re-execution remain mandatory. Legacy v1 is not rewritten, unavailable worker never starts repair, unsuccessful corrections are not published.

568 unit tests and build passed. Narrow explicit two-print repair859ms worked. Generic full-section variants1148/1376/1163ms echoed invalid source; codeLines variant1421ms produced an unclosed parenthesis and failed actual isolated execution. Do not call this reliable local lesson generation or keep repeating identical small-model trials. Installed4B is connected and accelerated, infrastructure is restored; the unresolved blocker is reliable complete teaching content, not connectivity. User API choice support is separate and does not require asking the user to supply another key now. No downloads, paid/cloud calls, commits or publication.


## Catalog preparation 29 October

The Windows preparation CLI now accepts --model and forwards it to the verified installer. CPU inference uses the same native schema endpoint as GPU inference. A source-code repetition penalty was removed; one controlled two-print correction ran successfully in actual CPython in 2243ms before and 1204ms after, without establishing full-lesson quality or a universal latency improvement.

A bounded scripts/native/verify-model-catalog.mjs command now records authenticated responses, ten-lesson planning, all five exercise forms, production corrections and independent runtime tests. It never changes the saved user provider or invokes cloud AI. Real 4B and newly downloaded 0.6B still fail full lesson quality gates; incomplete lessons remain unpublished. Both 1.7B downloads are pending at this checkpoint. All 569 unit tests, 21 focused browser scenarios and production build pass. Full authored curriculum for all twenty languages remains incomplete.
