# pi-controlled-dev

**0.3.0** — guided development for Pi Coding Agent, with isolated working copies, host-run checks, independent review and explicit confirmations by an authorized operator.

Describe the software result you want. Review the proposed plan, choose supervised execution or approve bounded autonomy, and follow each task through implementation, verification and integration.

**Current release:** 0.3.0 keeps Pi's normal tools by default with [working modes](#working-modes), adds a single `/controlled-dev continue`, a [debug lab](#debug-lab) that observes failed checks on disposable copies, [rigour levels](#rigour-levels) with one approval per budget and a result card, and [project memory](#memory-notes-and-portability) open to every Pi session. It includes the Paperclip retry and shutdown fixes of 0.2.1 and the language-independent regression checks of 0.2.0. See the [runner setup](#regression-checks-with-the-projects-test-runner), [changelog](CHANGELOG.md) and [validation status](docs/VALIDATION.md).

The interface and agent guidance are in English. Documentation is available in [English](docs/README.md) and [Italiano](docs/it/README.md). See the complete [user manual](USER-MANUAL.md) / [manuale italiano](docs/it/USER-MANUAL.md).

## Use with Paperclip

See the [English Paperclip integration guide](docs/integrations/paperclip.md) for agent setup, project-local packages, skill routing, reusable instructions, native session recovery and a small acceptance test. Paperclip owns company assignments and external acceptance; the package owns its controlled development state. Interactive confirmations require a working native Pi terminal or a separately verified supported host interface. Installing a package does not add that interface to a headless adapter.

The [Paperclip adapter guide](integrations/paperclip/README.md#continuation-stop-and-recovery) covers command IDs for safe retries and local shutdown when remote cleanup fails.

## Requirements

- Node.js **>=22.19.0**, npm, Git and Pi Coding Agent.
- A model and credentials configured in the Pi profile you use.
- **pi-subagents installed separately**, exposing the public runtime registration, asynchronous dispatch, structured result and process termination capabilities required by the operation.
- A project folder separate from the installed package and Pi profile. Execution requires a clean Git baseline with at least one commit on a local branch; the package can propose initial Git setup when it is missing.
- A filesystem supporting the required synchronization operations. Verified ownership recovery currently relies on Linux process evidence.

pi-controlled-dev does not bundle or import pi-subagents. Compatibility is determined by advertised public capabilities, not a version number alone. Missing capabilities stop dependent operations. An unproven historical agent remains `UNKNOWN` and `BLOCKED`.

## Working modes

The extension never takes over Pi unless you ask it to. The mode decides how the conversation model coexists with controlled work:

| Mode | Conversation model | Chat in an opened project |
|---|---|---|
| **free** (default in the terminal) | Keeps Pi's normal tools. Mutating tools pause only while a controlled operation runs or one of its agents is not proven stopped. | Goes to the model. Delegate with `/controlled-dev request <description>`. |
| **guided** | As free. | Goes to the package dialogs. |
| **strict** | Only `read`, `grep`, `find` and `ls`, for the whole session. | Goes to the package dialogs. |

`/controlled-dev mode` shows the mode and the direct changes recorded in this session; `/controlled-dev mode free|guided|strict` changes it. Set `PI_CONTROLLED_DEV_MODE` to choose the starting mode. Sessions outside the terminal UI start strict, an unknown value means strict, and a session that becomes strict stays strict: the Paperclip adapter forces it when it registers its human channel.

Changes the conversation model makes directly are recorded and never presented as verified. Tasks start from the committed project state, so uncommitted changes must be committed or set aside before a task is created. If such a change touches a task's project or candidate while the task is paused, the task's own checks detect it and stop.

## Install from GitHub

Use a dedicated Pi profile and install the packages locally from the project folder. In the default free mode Pi keeps working normally; controlled work is delegated explicitly, and the Developer implements it through the controlled workflow.

```sh
export PI_CODING_AGENT_DIR="$HOME/.pi-controlled-dev"
cd /path/to/project
pi install git:github.com/sandololab/pi-controlled-dev@v0.3.0 -l
pi install npm:pi-subagents -l
pi list
```

These commands follow Pi 1.5.0's [package documentation](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/packages.md). Configure your provider and model in this dedicated profile; credentials from another profile are not copied automatically.

The `-l` flag records packages in the project’s `.pi/settings.json`; keep the dedicated profile and credentials outside project sources. Include this non-secret configuration in the clean Git baseline before creating a task, and keep credentials outside the repository. Do not change it underneath an active task.

The example pins release `v0.3.0`. Omitting the suffix follows the default branch; using `@COMMIT_SHA` pins an exact commit. Pinned tags and commits do not advance with later updates. To change a release pin, install the explicitly selected new tag after closing active work.

To update an existing Git installation, close Pi normally, select the same Pi
profile in your terminal, then run:

```sh
pi update git:github.com/sandololab/pi-controlled-dev
```

Restart Pi afterward. Local development edits do not update GitHub or an installed
Git copy automatically. Use the same package version when creating and resuming an orderly local
continuation. Older asynchronous process evidence requires beta.4 or later;
shared saved copies require beta.3 or later.
See [smaller saved copies](docs/CANDIDATE-STORAGE.md) and the
[reliability plan](docs/RELIABILITY-PLAN.md) for the changes since beta.2.

For an offline alternative, build a tarball with `npm pack --pack-destination "$HOME/Downloads"`, then install it:

```sh
npm install --prefix "$HOME/.local/share/pi-controlled-dev" \
  --ignore-scripts --omit=dev --omit=optional \
  "$HOME/Downloads/pi-controlled-dev-0.3.0.tgz"
pi install "$HOME/.local/share/pi-controlled-dev/node_modules/pi-controlled-dev" -l
```

Install pi-subagents separately in this case too. Keep the package, its installation prefix and the Pi profile outside the project being developed.

## Open a project

Start Pi in the folder you want to work on:

```sh
mkdir demo
cd demo
pi
```

Then open:

```text
/controlled-dev
```

The package recognizes the current project and reopens its saved objective, plan and status. Inside a Git subfolder, it opens the repository root. A folder containing one nested repository opens that repository; with multiple repositories, enter the intended project first.

If Git is missing, review the proposed local baseline, file exclusions and commit identity. A trusted host can explicitly delegate only this local preparation for the exact project and identity; absent a valid delegation the ordinary confirmation remains required. This grants no remote Git authority. Existing files keep their location and content. Choose **Start from existing code** only when you want a separate import into a new folder. Existing source code does not imply a refactoring objective: ask for the actual feature, fix or continuation you need.

In free mode, use `/controlled-dev request <description>` to delegate work; in guided and strict modes, natural-language requests in an opened project go to the package's dialogs. Delegated work is implemented by the Developer, not by the conversation model. Large source inventories use a compact initial map and linked, bounded pages; partial views are explicitly marked and the complete eligible catalog remains reachable through read access.

## Plan and execute

The read-only pre-task Scout examines relevant sources and selected Project Memory. It proposes a design, verifiable tasks and justified dependencies. Missing material information is investigated first, then presented as focused questions. A suggested answer must be explicitly submitted; closing the dialog does not accept it.

Review the plan, request corrections in natural language and approve it. **Continue the work** prepares the next ready task; choose among ready tasks when several are available. **Consult the plan** reads the saved plan and linked results without launching agents. Alt+P opens plan consultation; Alt+S opens task status.

A planned task uses one compact proposal covering its objective, editable files, acceptance criteria and checks. **Create the task** freezes the proposal; implementation and completion still require their applicable authorizations. `/controlled-dev new` provides the detailed five-step wizard for a separate request, and `/controlled-dev menu` opens advanced controls.

**Break down the work** or `/controlled-dev project refine` refines one unstarted task into at most three smaller increments while preserving the rest of the plan. Large remaining work stays marked for further refinement. A task already linked to execution, or with linked successors, requires an ordinary plan revision. Changing identities never resets used attempts or establishes completion.

### Rigour levels

Each task has a level, chosen when you create it. The host proposes the lowest level the risk allows, from the editable paths and the checks; you can raise it, never lower it.

| Level | Proposed when | Your confirmations |
| --- | --- | --- |
| **Quick** | Up to three files, no sensitive paths, at least one automated check | Two: create and start, then accept the result. Development, observations of failures and corrections run within the budget shown at creation. |
| **Standard** | More files, no automated check, or sensitive paths without a regression test | Before the Developer writes, before each correction, and to accept the result. |
| **Rigorous** | Sensitive paths (dependencies, CI, deployment, migrations, security code) with a regression test | As Standard. A regression test must fail on the starting version and pass on the result, and Pi stays read-only while the task is open in the session. |

The creation confirmation shows the level, why it was proposed and the budget: up to two corrections, each preceded by up to three observation rounds. The level is part of the hashed task and matches its confirmation rules, so it cannot change silently. Strict mode and Paperclip never offer Quick. Every level ends with your acceptance, and integration stays a separate step.

Choose an execution mode:

- **Supervised mode:** review confirmations at individual checkpoints, as set by each task's level.
- **Controlled Autonomy:** approve the exact plan, allowed and protected paths, checks, budgets and permitted local integrations. The package proceeds sequentially within those limits and stops when another decision is needed.

Autonomy pauses on material plan or architecture changes, additional scope, conflicts, unexpected dependencies, unresolved risks, exhausted budgets or uncertain process identity. It grants no remote Git operations. You can pause or revoke it.

## Roles and authority

| Role | Responsibility |
| --- | --- |
| Scout | Read-only analysis of the assignment and relevant repository context. |
| Developer | Changes within exact authorized paths in an isolated candidate workspace. |
| Reviewer | Independent, read-only assessment of criteria, scope, tests and actual changes. |
| Oracle | Bounded advisory analysis during an authorized escalation. |

The TypeScript host owns task state, scope enforcement, command execution, evidence validation, confirmations and completion. Agents return structured data. They cannot grant themselves permissions or declare durable completion.

Developer has no shell, delegation or authority to modify the original repository. It should reuse existing components, preserve public behavior and choose a design proportionate to the task. Reviewer also assesses architectural consistency, duplication, complexity, naming and unnecessary abstractions.

The twelve packaged skills provide methodology, not authority. The `/controlled-dev-task`, `/controlled-dev-recovery` and `/controlled-dev-result` prompt templates explain or prepare requests; they neither invoke the workflow nor approve a gate. Files under `agents/` document roles and are not independently discoverable agent profiles.

## Checks, confirmations and results

The host compiles proposed checks into fixed recipes: exact file content, configured project tests, candidate Python tests and a diff formatting check. Supported project test mechanisms include npm, pytest, Cargo, Maven, Gradle and Make. Project tests execute repository code in the candidate copy. A diff formatting check alone does not prove correctness.

Candidate Python tests may be created by the current task. The proposal identifies exact test files and supported pytest configuration. The fixed runner disables cache, bytecode, automatic plugin loading and extra environment options; plugins explicitly required by tests remain possible. At least one ordinary test must pass.

### Regression checks with the project's test runner

A bug-fix proposal can require a check named `REGRESSION`. It selects a stable test ID, the expected defect code, an acceptance criterion, and one to eight exact test or fixture files under `test/`, `tests/` or `spec/`. Set up the executable `scripts/controlled-dev-regression` in a separate, committed change before proposing the bug fix. The package uses this adapter unchanged on both versions. The adapter chooses the project's test tooling and can be written in any language available in the approved host environment.

The adapter runs from the project root and receives the test ID followed by the relative input paths as separate arguments. It must run that test and write exactly one JSON result to stdout. Use `{"testId":"the-id","outcome":"PASS"}` for a completed pass, or `{"testId":"the-id","outcome":"FAIL","failure":"the-defect-code"}` for the specific observed failure. Exit zero after reporting either completed outcome. Use a nonzero exit for missing dependencies, build or setup errors, skips, and other cases where no valid result was obtained. The adapter should direct framework output away from its JSON response, avoid modifying the repository, and use the same runner configuration and dependencies on both versions. The adapter is trusted project test code and runs under the same host authority as existing test recipes.

After Developer hands off the frozen candidate, the host materializes a disposable baseline from the task's original Git commit and overlays only the approved test inputs with the same candidate bytes. A required task check passes only when the baseline reports the expected defect and the candidate passes. Reviewer receives the baseline commit, both outcomes and the input digests in the attributed results. Promotion and final integration checks rerun the test on the integrated tree and report that result as a recheck. The first implementation supports regular files in baseline trees up to 2,048 files and 64 MiB, with test inputs limited to 1 MiB per file. Unsupported trees and missing prerequisites leave reproduction inconclusive.

Creating a task starts it. `/controlled-dev run` starts a task that was prepared but not started. Read each native confirmation. The initial selection is **No, go back**. No, Esc, timeout or UI failure do not approve anything. Pending decisions can be opened through:

```text
/controlled-dev decide APPROVE
/controlled-dev decide REJECT
/controlled-dev decide ANSWER Your clarification
```

These commands still require explicit TUI confirmation by an operator authorized for the decision. The terminal channel does not identify a named human or detect physical human presence; attribute decisions to the actual operator, including an agent acting under an explicit external mandate. Model messages, agent outputs and edited files cannot replace it. Confirmations bind the exact subject, payload, presentation and current session and are consumed once.

```text
/controlled-dev status
/controlled-dev status --technical
```

Status provides **Summary**, **Activity**, **Checks** and **Technical details**. Use arrows or Tab to change views, 1–4 as shortcuts, up/down or page keys to scroll, and Esc to close. In text editors, Ctrl+J inserts a newline. Status is a verified snapshot when opened; reopen it to refresh.

When a task completes, a result card shows what changed, how it was verified (regression proven, tests passed, exact content checked, review only), the corrections used, the residual risks and what to do next. It never claims more verification than the evidence records.

A successful test or Reviewer PASS alone does not complete a task. **COMPLETED** requires current, attributed evidence and all applicable confirmations. Completion freezes the verified candidate; integration into the original project is a separate fact.

Failed checks retain bounded logs, attributed runtime observations and a cautious diagnosis. Corrections remain within the approved scope and retry budget, with independent review afterward. Redaction reduces common secret exposure but is not a universal secret detector.

### Debug lab

When a check fails, the package can investigate before the correction. A read-only Observer proposes temporary traces; the package inserts them into a disposable copy of the candidate, runs the same approved check there and reports the observed values and output, for up to three rounds, until the Observer reaches a diagnosis. The candidate and the project never change, no correction attempt is used and the investigation is recorded as evidence. The correction dialog shows what the investigation found, and the Developer receives its diagnosis and observations together with the full failure evidence: every runtime event with its values, the check output, and whether the failure changed since the previous attempt. The investigation runs without its own confirmation, within the observation budget approved at creation: it changes nothing and uses no correction attempt. When no correction attempt remains, the package shows what was learned.

`/controlled-dev diagnose [problem]` runs the same lab without a task: choose an approved check or type a command (no shell operators), confirm it, and read the diagnosis. The command runs with your permissions in temporary copies of the project without `.git`; regression pairs and checks that need Git history are not observable this way.

## Integrate verified work

Choose **Integrate into project** or `/controlled-dev integrate [taskId]`. The host prepares an exact merge against the current destination in isolation, reruns the task's checks and obtains an independent review when the advanced target requires one.

In supervised mode, a trusted confirmation binds branch, commits, tree, files and evidence before the local branch and official folder are updated. Controlled Autonomy may authorize this within its approved policy. Rejection preserves the completed task and candidate.

Dirty targets, stale approvals, unexpected branches, conflicts, failed checks and ambiguous outcomes stop integration. There is no automatic hard reset, stash, rollback or conflict resolution. Historical tasks without a promotion binding are not silently migrated. Manual integration is recognized only through actual candidate commit ancestry.

**Integration verification** checks selected integrated results together on an isolated copy of an exact commit. Proposal approval and execution are separate actions. PASS concerns that commit and selected checks; STALE identifies a result for an earlier version. It does not certify a release, repair code or undo integrations.

## Memory, notes and portability

Project Memory stores software architecture decisions, technical lessons, conventions and constraints across tasks. Proposals require a separate human decision before becoming current. A lesson remains advice; accepted decisions and current constraints require explicit assessment of divergence. `/controlled-dev memory` opens this view: proposals waiting for a decision come first, and each decision can carry a reason that is kept with it. `/controlled-dev memory import` turns existing ADRs tracked in Git into proposals.

The memory is open to any Pi session in the project. Accepted decisions, conventions and constraints are part of the conversation model's context, and the read-only `controlled_dev_memory` tool searches the whole memory, lessons included; it works in strict mode too. The notes also contain `Indexes/AGENTS.md`, the current records in the format other coding agents read, ready to copy into the repository. A Developer that corrects a failed check may propose a lesson; the host links it to the investigation that observed the failure.

The host supplies bounded, relevant memory and records exactly which revisions and digests each role received. Markdown and Obsidian notes explain tasks, scenarios, runs, evidence, reviews, decisions and plans. JSON records retain authority. Personal notes are preserved separately and are not overwritten by regeneration.

Use **Keep the project in its folder** to move existing project documents and state into the project through the verified host path. For transfer or a cleanly closed saved project, use **Resume transferred project** or `/controlled-dev project resume-storage`. Include `.git`, `.controlled-dev` and the existing `Documentazione` folder when transferring. The historical folder name is retained for compatibility; its generated explanations are in English. Credentials and live process permissions are not transferred. Do not rewrite absolute paths inside signed or hashed historical evidence.

## Continue saved work

`/controlled-dev continue` works out what the saved task needs next — a pending decision, resuming, recovering control after Pi was closed, checking an interrupted agent, repairing an interrupted save, or resuming a transferred project — and runs those existing operations in order. Each keeps its own checks and confirmations; recovering and resuming an interrupted task are confirmed together. When a task pauses, the package tells you how to come back to it.

Before leaving, wait for a pause with no agent or check running, then quit Pi normally (`/quit`). The package records an orderly release of the task. Any Pi session you later start from the same folder, with the same profile and installed packages, can continue it with `/controlled-dev continue`: the release is consumed once, and the change of owner is recorded in the task's history. It does not matter whether Pi had saved the conversation. Reopening the old conversation with `pi --session SESSION_ID` is still possible but no longer needed.

After a crash or a forced exit there is no orderly release. `continue` then verifies that the previous Pi process has ended before taking control; across PID namespaces that proof may be impossible, and the task stays blocked. The individual commands below remain available.

## Recover or close a blocked attempt

Recovery, reconciliation, repair and resume are distinct operations. Inspect
status first and use only the path allowed by its saved state:

```text
/controlled-dev recover TASK_ID
/controlled-dev reconcile TASK_ID
/controlled-dev repair TASK_ID
/controlled-dev resume TASK_ID
```

Process-death recovery still requires verifiable ownership and termination.
A session ID, PID, missing lock or reassuring agent message is insufficient.
Repair verifies the existing journal; it does not invent missing effects,
results or approvals. An interrupted independent review can be retried only
with proven prior termination and unchanged candidate evidence; attempts remain
counted.

To abandon an eligible recovered **BLOCKED** attempt, including one with a
Developer result already present, use:

```text
/controlled-dev close-attempt TASK_ID
```

The host requires verified recovery authority, the current candidate and
revision, quiescent children/commands and a native confirmation. It rechecks the
candidate and quiescence around that confirmation. Success records **FAILED**,
preserves the candidate, results, logs, specification and counters, and releases
locks after recording the terminal state. It neither approves the result nor
integrates partial work or claims the objective complete.

A crash or forced exit without a completed release is outside orderly local
continuation. Live or uncertain children, uncertain commands, a changed candidate,
a missing original session or incomplete/mismatched/consumed release remain
blocked unless another existing recovery path proves its requirements. Across
PID namespaces, old-process death may be unprovable. Do not delete locks, alter
saved hashes or classify uncertainty as termination. Preserve the evidence and
diagnose the blocked state rather than starting a competing task.

Most controlled operations have a ten-minute deadline; single-task proposal
analysis has five minutes. Individual discovery responses are bounded; large
inventories use linked pages without silently claiming that a partial view is
complete. Other oversized requests/results produce explicit errors. See the
manual for supported states and limits.

## Update or remove

Close active sessions before updating, and use the same Pi profile:

```sh
pi update git:github.com/sandololab/pi-controlled-dev
```

Restart Pi afterward. Pushing a commit to GitHub does **not** update installations on other computers. In Pi 1.5.0, `pi update` without arguments updates Pi itself; `pi update --extensions` updates all packages. For the tarball alternative, reinstall the new tarball into the same prefix.

From the same project, remove its local Git package registration with:

```sh
pi remove git:github.com/sandololab/pi-controlled-dev -l
```

For the tarball alternative:

```sh
pi remove "$HOME/.local/share/pi-controlled-dev/node_modules/pi-controlled-dev" -l
```

Removal does not cancel an active workflow or erase its data. Preserve profiles, candidates and evidence for as long as needed.

## Development and distribution

The public repository includes sources, tests, synthetic fixtures, reusable examples and documentation. Installed dependencies, profiles, credentials, execution logs and private historical archives are excluded. A Git install downloads the repository; `package.json`'s `files` list separately defines the smaller npm tarball.

```sh
npm ci --ignore-scripts
npm run typecheck
npm test
npm pack --dry-run
```

The installation probe is separate:

```sh
P17_PACKAGE_TARBALL="$HOME/Downloads/pi-controlled-dev-0.3.0.tgz" \
  node --test test/product-install.test.mjs
```

Read [architecture](docs/ARCHITECTURE.md), [protocol](docs/PROTOCOL.md), [test matrix](docs/TEST-MATRIX.md), [historical evidence](docs/HISTORICAL-EVIDENCE.md) and [current validation](docs/VALIDATION.md). The [Systemist composition guide](docs/SYSTEMIST-COMPOSITION.md) describes the host API for domain packages without turning software evidence into system-level acceptance.

Tool restrictions are not an operating-system sandbox and do not protect against malicious host extensions or destructive test programs. Completion proves the specified checks, not absolute software correctness.

## License

The repository is public and currently **UNLICENSED**. No open-source license has been granted. `private: true` prevents accidental publication to the npm registry; it does not make GitHub private or prevent Git installation.
