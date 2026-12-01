# Benchmark: does the package earn its cost?

The test suites prove technical properties. They do not prove that
pi-controlled-dev is worth using compared with Pi and a good prompt. This
benchmark measures that, on real work, before and after each roadmap phase
(see [ROADMAP](../docs/ROADMAP.md)).

## Arms

| Arm | Setup |
|---|---|
| `pi-prompt` | Plain Pi, same model, with the [reference prompt](#reference-prompt) below. |
| `controlled-<version>` | pi-controlled-dev at a given version or commit, in its default mode. |

Run every task in every arm on the same repository commit, with the same model
and reasoning settings. Reset the repository between runs.

## Task catalogue

Fill [tasks.csv](tasks.csv) with about ten tasks taken from your own projects.
Cover every category, because each one exercises a different claim:

| Category | What it tests | Suggested count |
|---|---|---|
| `small` | One-file change, low risk. The package must not cost much more than plain Pi. | 3 |
| `feature` | Multi-file change with tests. | 2 |
| `bug-hard` | A defect whose cause is not visible from the code alone. Exercises the debug loop and runtime evidence. | 2 |
| `repeat` | A second task on the same repository that depends on an earlier decision or lesson. Exercises Project Memory. | 2 |
| `interrupt` | Any task interrupted once (close Pi mid-run) and resumed. Exercises recovery. | 1 |

Write each task as the request a person would actually type. Record the
acceptance check you will apply yourself, before running any arm.

## What to record

One row per run in [results.csv](results.csv):

| Column | Meaning |
|---|---|
| `run_id` | Unique identifier of the run. |
| `task_id` | Identifier from `tasks.csv`. |
| `arm` | `pi-prompt` or `controlled-<version>`. |
| `model` | Model identifier used for the run. |
| `human_minutes` | Time a person spent reading, answering, approving or fixing. Not waiting time. |
| `interventions` | Number of times a person had to act (answer, approve, correct, restart). |
| `wall_minutes` | Elapsed time from request to accepted or abandoned result. |
| `cost_usd` | Model cost reported by Pi for the whole run. |
| `outcome` | `accepted`, `rejected` (result fails your acceptance check) or `abandoned`. |
| `out_of_scope_files` | Files changed that the task did not require. |
| `debug_iterations` | Fix attempts after the first failing check (0 if none). |
| `interrupted` | `yes` if the run was deliberately interrupted, otherwise `no`. |
| `recovered` | `yes`, `no` or `na`: whether an interrupted run resumed without redoing finished work. |
| `later_defects` | Defects found in the accepted change afterwards (fill in later). |
| `notes` | Free text. Quote it if it contains commas. |

## Summarize

```sh
node benchmark/summarize.mjs benchmark/results.csv benchmark/tasks.csv
```

The script prints, per arm and per category: runs, accepted rate, medians of
human minutes, interventions, wall minutes and cost, out-of-scope files and the
recovery rate. Compare arms within the same category; a small number of runs
gives indications, not statistics.

## Reference prompt

Use this prompt, adapted only by filling the brackets, for the `pi-prompt` arm.
It is deliberately a good prompt: the comparison is with careful use of Pi, not
with a careless one.

```text
Task: [request]
Constraints: change only what the task needs; keep existing conventions and
public interfaces; do not add dependencies unless necessary and say so.
Process: first read the relevant code and state your plan in a few lines.
Reproduce a bug with a failing test before fixing it. Run the project's tests
after the change and fix failures. Remove any temporary debugging code.
Finish with: files changed, tests run with their results, and remaining risks.
```

## Reading the results

The package is worth its cost when, for comparable accepted rates, it reduces
human minutes or interventions on delegated work (`feature`, `bug-hard`,
`repeat`, `interrupt`) without making `small` tasks markedly slower or more
expensive. A phase of the roadmap is complete only when its exit criterion is
visible in these numbers.
