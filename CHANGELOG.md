# Changelog

## [Unreleased]

## [0.3.0]

- Tests clean up the temporary folders they create.
- Open the project memory to every Pi session in the project. Accepted decisions, conventions and constraints appear in the conversation model's context, and the new read-only `controlled_dev_memory` tool searches them, together with lessons and, on request, proposals marked as not rules. The tool is available in every mode, strict included, and only when Pi reports it was registered by this package.
- Generate `Indexes/AGENTS.md` in the memory notes: the current records in the format other coding agents read. Proposals and lessons with stale evidence are left out.
- `/controlled-dev memory` is now one review inbox: proposals waiting for a decision come first, the overview counts them, and each record says who proposed it. A decision can carry an optional reason, recorded with the native confirmation and shown in the notes.
- Add `/controlled-dev memory import`: Git-tracked ADRs in `adr/`, `adrs/`, `decisions/` or `architecture-decisions/` folders become proposals linked to their file by digest, after one confirmation. Superseded or deprecated records and files without a Decision section are skipped and listed.
- A Developer correcting a failed check may propose one technical lesson; the host links it to the debug investigation, so a person can activate it. The result card counts the memory proposals made during the task.
- Add rigour levels. At creation the host proposes **Quick**, **Standard** or **Rigorous** from the editable paths and checks; a person can raise the level, never lower it, and strict mode and Paperclip never offer Quick. The level is an optional, hashed `TaskSpec.rigour` field that must match the gate policy. A Quick task needs two confirmations, to create and start it and to accept the result; corrections and observations of failures run within the budget shown at creation (TR-027). A Rigorous task requires a regression check and keeps Pi read-only while it is open.
- Creating a task now starts it. The creation confirmation shows the level, why it was proposed and the correction and observation budget.
- The debug investigation of a failed check no longer asks for its own confirmation: it changes nothing and uses no correction attempt.
- Add a result card at completion: what changed, how it was verified (regression proven, tests passed, exact content checked, review only or unverified), corrections used, residual risks and next step.
- When the review asks for changes and no correction attempt remains, the package now says so and shows what was learned, as it already did for failed checks.
- Add the debug lab. When a check fails, a read-only Observer proposes temporary traces; the host inserts them into disposable copies of the candidate, runs the same approved check and reports aggregated runtime events and output, for up to three rounds, before the correction is authorized. The candidate and the project never change, no correction attempt is used, and the investigation is recorded as evidence, shown in the correction dialog and given to the Developer. When no correction attempt remains, the package shows what was learned.
- Add `/controlled-dev diagnose [problem]`, which runs the debug lab on disposable copies of the project without a task, for a command the person confirms.
- Add working modes. In the default **free** mode Pi keeps its normal tools and chat; mutating tools pause only while a controlled operation runs or one of its agents is not proven stopped, and direct changes are recorded as unverified. **guided** routes natural-language requests in an opened project to the package dialogs. **strict** keeps the previous read-only parent for the whole session; it is the default outside the terminal UI, the Paperclip adapter forces it, and it cannot be relaxed once set. See `/controlled-dev mode` and `PI_CONTROLLED_DEV_MODE`.
- Add `/controlled-dev continue`, which works out the next operation for saved work (decision, resume, run, recover, reconcile, repair or storage import) and runs it with its existing checks and confirmations. Recovering and resuming an interrupted task are confirmed together.
- After an orderly `/quit`, any Pi session started from the same folder can continue the task: the release is consumed once and the change of owner is recorded in the task history. An unsaved Pi session no longer prevents the orderly release. When a task pauses, the package says how to come back to it.
- Let the parent model use Pi's builtin `grep`, `find` and `ls` besides `read`. Each must carry Pi's canonical builtin metadata; namesakes from extensions or the SDK stay blocked, and mutating tools remain unavailable.
- Give a reworking Developer the full failure evidence the host observed: every runtime event with its data and metrics, the redacted check output, and whether the failure is the same as or different from the previous failed attempt of that check. The approval dialog keeps its short summary.
- Add a stable failure signature that identifies how a check failed, independent of the run that observed it.
- Add a [roadmap](docs/ROADMAP.md) and a [benchmark](benchmark/README.md) comparing the package with plain Pi and a good prompt.

## [0.2.1]

- Reuse the same Paperclip command ID and payload across retries to recover its original result without invoking the native worker again.
- Start the native Paperclip worker shutdown and watchdog after authenticating the assignment. Record remote interaction and monitor cleanup failures alongside local shutdown evidence.

## [0.2.0]

- Add language-independent regression checks. A project-owned adapter runs the approved test against the task baseline and the frozen candidate. The check requires the declared defect on the baseline and a pass on the candidate.
- Link the check to its acceptance criterion and show both attributed outcomes to Reviewer. Promotion and integration rerun the check against the integrated tree.
- Update the Scout and Reviewer guidance on test coverage, reproducibility and incomplete evidence, following the [Craft testing standard](https://github.com/storytold/craft-contrib/blob/main/standards/testing.md).

## [0.1.0] - 2026-11-08

Publish the existing implementation under a release number without a prerelease suffix. Runtime sources, extension, skills, prompts, dependencies and confirmation rules are unchanged from 0.1.0-beta.5. Earlier tags and evidence retain their historical names.

- Update package and lockfile versions, current manual labels and installation examples.
- Add an English Paperclip integration guide covering package selection, agent configuration, skills, instructions, native terminal confirmations and same-session recovery.
- Retain the documented broad-suite failures and recovery limitations. This numbering/documentation release does not claim new full-suite acceptance or production qualification.

See [validation status](docs/VALIDATION.md) for checks performed for this release.

## [0.1.0-beta.5] - 2026-11-06

Development prerelease following the beta.4 package revision. No production
qualification or clean full-suite acceptance is claimed.

### Changes

- Recognize Pi 1.5's canonical builtin read metadata while retaining builtin
  origin checks, write/execute interception and the parent read-only boundary.
- Allow explicitly delegated local Git preparation bound to the exact project
  and commit identity; sensitive decisions retain their applicable confirmations.
- Preserve complete source inventories with compact initial maps and progressive,
  bounded catalog pages, including large and Unicode path sets.
- Clarify ConfirmationChannel as an authorized-operator transport; retain the
  compatible type alias and existing receipt/session/digest/consumption checks.
- Continue a local workflow after orderly quiescent shutdown and explicit reopen
  of the same persisted Pi session, using exact durable release and single
  consumption through native recover/resume.
- Permit native abandonment of eligible BLOCKED attempts with results, recording
  FAILED while preserving candidates, results, logs and counters.
- Update the README with project-local installation, initial session persistence,
  same-ID continuation, native close-attempt and conservative failure limits.

### Verification

TypeScript checking passed for the merged implementation. Focused read,
Git-delegation, catalog and confirmation regressions are documented in the
[validation report](docs/VALIDATION.md). The final continuation/abandonment group
contains 23 distinct passing cases. A real Pi 1.5.0 task persisted its session,
closed normally before Developer, reopened the same ID, recovered/resumed the
same task without replaying Scout, produced the exact output through Developer,
passed both host checks and received Reviewer PASS before COMPLETED.

This release preparation changes documentation and package metadata only; its
additional packaging/documentation checks passed: typecheck, seven product/
language cases, diff checking and npm pack dry-run; see validation for details. No runtime dependency is added. Earlier broad-suite failures remain
explicitly documented; historical beta.4 full-suite results are not beta.5 full
acceptance results.

### Limits

A crash without a completed orderly release, missing original session data,
live/uncertain children or uncertain host commands cannot be treated as a clean
handoff. Process-death recovery remains separate and can be blocked across PID
namespaces. Changed candidates and stale/replayed authority remain rejected.
A terminal confirmation does not establish a named human's presence. The
package's internal Reviewer does not replace external acceptance, operating-system
isolation or production qualification. No private logs or trial bundles are
release assets.
