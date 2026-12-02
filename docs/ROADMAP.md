# Roadmap

**English** · [Italiano](it/ROADMAP.md)

Goal: Pi stays as fluid as it is without the package. When you delegate, you get
verifiable evidence, debugging grounded in observed behaviour and a reliable
project memory. Small work must stay cheap; delegated and autonomous work must
save supervision.

The package is not yet in use, so this roadmap allows breaking changes to the
interface and the workflow. Progress is measured with the
[benchmark](../benchmark/README.md), not only with the test suites.

## Invariants

Interfaces, flows and proportions may change. These guarantees may not, and each
keeps dedicated tests:

1. **Host authority.** No agent authorizes itself or declares work finished.
2. **Content-bound approvals.** An approval applies to one exact version, once.
3. **Proven regressions.** A regression test fails on the baseline and passes on the candidate.
4. **Separate integration.** A completed task is not integrated code.
5. **No false verification.** Work that did not pass through the workflow is never shown as verified.
6. **Temporary traces never reach the result.**
7. **Human-only decisions stay human,** including under Paperclip.

## Findings that shaped the plan

- The parent model was limited to `read` for the whole session: it could not
  even search the code. *(Fixed in phase 0.)*
- A reworking Developer received a summary of at most 2 KiB: process status, up
  to four ERROR events without their values, and a generic hint. Event data and
  metrics, DEBUG/INFO/WARN events and the check output never reached it, while
  the Reviewer received the full comparison. *(Fixed in phase 0.)*
- A failed host validation is routed with its run-specific validation ID as the
  failure subject, so two identical failures of the same check never share a
  fingerprint: "the same failure repeated" is never detected.
- No production path opens an escalation or consults the Oracle. The Oracle is
  registered, documented and tested in isolation, but unreachable in real use.
  Fixing the fingerprint alone would turn a repeated failure into a block, so
  both changes belong to phase 2.
- Observing with instrumentation costs a rework attempt (traces must be in a
  candidate the host runs), and the default rework cap is 2.
- In supervised mode every correction needs a new human approval. *(Quick tasks: fixed in phase 3.)*

## Phases

Each phase closes when its exit criterion holds and the benchmark has been rerun.

### Phase 0 — Measure and quick fixes

- [x] Parent model gets Pi's builtin `grep`, `find` and `ls` besides `read`,
      with the same canonical-metadata check; namesakes stay blocked.
- [x] Reworking Developer receives the full failure evidence: every runtime
      event with data and metrics, the redacted check output and whether the
      failure signature is the same as the previous failed attempt.
- [x] Stable failure signature (`failureSignature`), independent of the run.
- [x] Benchmark protocol, task and result templates, summary script.
- [ ] Fill the task catalogue and record the baseline runs (`pi-prompt` and the
      current version). Needs real projects and model runs.
- [ ] Automatic formatting and a line-length limit for `src/`. Done as a
      separate mechanical change, right before phase 1 splits the large modules,
      so the diff stays reviewable.

**Exit:** a measured baseline exists; the two delivery defects are covered by tests.

### Phase 1 — Pi stays Pi

- [x] Three working modes replace the session-wide lock: **free** (default in
      the terminal; Pi keeps its tools, mutating tools pause only while a
      controlled operation runs or an agent is not proven stopped, direct
      changes are recorded as unverified),
      **guided** (as free, with chat routed to the package dialogs) and
      **strict** (previous behaviour; default outside the terminal, forced by
      the Paperclip adapter, never relaxed once set).
- [x] A single `/controlled-dev continue` that chooses between decision,
      resume, run, recover, reconcile, repair and storage import, runs them in
      order with their own confirmations, or explains what is missing.
- [x] When a task pauses, the package says how to come back to it, depending on
      whether Pi saved the conversation.
- [x] Any session can continue after an orderly `/quit`: a different session
      may consume the release once, and the owner change is recorded as in the
      stale-lock takeover (LC amendment in the reliability plan). An unsaved Pi
      session can now release in order too.
- [ ] A shorter `/dev` alias, if it does not collide with other packages.

**Exit:** a person runs a task and then edits freely in the same session; after a
restart one command resumes the work.

### Phase 2 — Debug lab

- [x] **Observation rounds**, with a design change: a read-only **Observer**
      (not the Developer) proposes traces as anchored insertions; the host runs
      the same approved command on a disposable copy and reports back, up to
      three rounds, before the correction is authorized. Investigations use no
      rework attempt and are recorded as evidence. No shell is ever granted.
      The Developer cannot call the host mid-run (pi-subagents' supervisor
      channel is reserved to the parent model), so observing before fixing is
      the robust form.
- [x] **Traces as a separate layer**, by construction: they only ever exist in
      disposable copies. The marker check stays for traces a Developer adds.
- [~] **Same context**: each Observer round receives all previous observations,
      and the Developer receives the investigation; a true `fork` of the same
      child is not available.
- [x] **Debug-sized limits** with event aggregation (per kind: count, first and
      last values; 400 event lines, 40 kinds).
- [ ] **Repetition and progress routing.** Not done: validation failures are
      still routed per run, so the retry engine never escalates them, and no
      production path consults the Oracle. Opening an escalation from TESTING
      needs state-machine work; with the debug lab the Oracle's role may be
      better served by a final Observer round. Decide before implementing.
- [~] **Dossier** when no correction attempt remains: per attempt, failure
      signature, first observations and investigation diagnosis, plus the last
      Developer summary. Lesson proposals for Project Memory are still to do.
- [x] **`/controlled-dev diagnose`**: the same lab on disposable copies of the
      project, without a task, for a command the person confirms.

**Exit:** on the benchmark's `bug-hard` tasks, at least two observe-and-fix
rounds fit the default budget, with no trace residue.

### Phase 3 — Rigour levels and approvals

| Level | When | Includes |
|---|---|---|
| **Quick** | Few known files, low risk | No Scout; Developer with observations; host validation; Reviewer above a threshold; one "accept and integrate" confirmation |
| **Standard** | Default | Scout proposal, full review |
| **Rigorous** | Critical code or required by Paperclip | Mandatory regression proof, one confirmation per step, strict mode |
| **Autonomous** | Planned work | Plan and budget approved once; new questions only on material change |

Status:

- [x] **Levels in the contract.** `TaskSpec.rigour` (optional, hashed) is
      mirrored by the gate policy: Quick alone drops the per-writer gate, every
      level keeps the final acceptance, and any other combination is rejected.
      Corrections of a Quick task are admitted by the approved budget (TR-027),
      not by a new approval. Autonomous stays the existing Controlled Autonomy.
- [x] **Proposal from risk.** Paths (dependencies, CI, deployment, migrations,
      security code), number of files and presence of automated checks. People
      may only raise the level; strict mode and Paperclip have Standard as floor.
- [x] **Rigorous** requires a regression check and keeps Pi read-only while the
      task is open in the session.
- [~] **One approval up front** with the budget (corrections and observation
      rounds), for Quick tasks; the observation of failures needs no
      confirmation at any level. A cost budget is not done.
- [x] **Result card** at completion; the proposed lesson belongs to phase 4.
- [ ] **Vocabulary** (candidate, incarnation, checkpoint) still to move to technical details.

Differences from the table, by design:

- Quick keeps the Scout: the run-time analysis is required by the core before
  any writer, and its questions protect the single approval.
- The Reviewer runs at every level; there is no size threshold yet.
- Quick needs **two** confirmations, not one: accepting the result and
  integrating it stay separate (invariant 4).

**Exit:** a Quick task needs two confirmations (start, accept) instead of four or
more; human minutes per task drop measurably against the phase 0 baseline (to
measure with the benchmark).

### Phase 4 — Open memory

- Read-only memory query tool for any Pi session, compatible with strict mode.
- Generated `AGENTS.md` projection of active decisions, conventions and
  constraints (structured records remain authoritative).
- One review inbox for proposals; under Paperclip, one human request.
- Assisted lesson selection with the reason recorded; initial import of
  existing ADRs and documents as proposals.

Status:

- [x] **Query tool.** `controlled_dev_memory` searches current records by words
      and paths, and proposals only on request, marked as not rules. It is
      read-only and allowed in every mode, strict included, only when Pi reports
      it was registered from this package's directory.
- [x] **Memory in context.** Accepted decisions, active conventions and
      constraints are a bounded section of the conversation model's context in
      any Pi session in the project; lessons are searched, not injected.
- [~] **`AGENTS.md` projection.** Generated as `Indexes/AGENTS.md` in the memory
      notes, never in the repository: the package changes project files only
      through integration (invariant 4). The person copies it if wanted.
- [~] **One review inbox.** `/controlled-dev memory` lists proposals first and
      counts them; the result card counts the proposals a task made. The single
      Paperclip request belongs with the headless API (phase 5).
- [x] **Reason recorded.** Optional, bound to the native confirmation payload,
      shown in the notes.
- [x] **Assisted lessons.** A correcting Developer may propose one lesson; the
      host links it to the debug investigation, so it has evidence and can be
      activated.
- [~] **Initial import.** ADRs tracked in Git become proposals with source
      evidence. Other documents (conventions, contributing guides) are not
      imported yet.

**Exit:** fewer repeated mistakes on the benchmark's `repeat` tasks (to measure
with the benchmark).

### Phase 5 — Headless API and Paperclip

- One API (`start`, `status`, `continue`, `observe`, `decide`, `cancel`,
  `result`) returning JSON with the next possible action, used by both the TUI
  and Paperclip.
- An installation doctor: sandbox, private directory, manifest, persistent
  service, locks and version compatibility.
- Live end-to-end acceptance on a real Paperclip.

**Exit:** request, human intervention, wake-up, same session and integration work
on a real Paperclip.

### Phase 6 — Release

- Decide licence and npm publication.
- One-page quick start; move internal reports (WAL audit, historical matrices,
  reliability plan) under `docs/internal`.
- Publish the benchmark results.

**Exit:** a new user completes a first task reading only the quick start.

## Internal architecture

Split the code into three layers while phases 1–3 touch it: **core** (contracts,
state machine, store), **engine** (roles, validation, debug lab, memory) and
**surfaces** (TUI, API, Paperclip). The orchestrator (about 2,000 lines) and the
production bridge (about 1,100 lines) are the first candidates.

## Removed or replaced

- Session-wide parent lock → working modes (done).
- Recovery verbs in the interface → `continue` (they stay internal).
- One execution per planned task → re-execution from the dossier, history kept.
- Fixed rework cap of 2 → budget of rework, observations and cost approved up front.
- One approval per correction in supervised mode → one approval per budget (Quick tasks, done).
