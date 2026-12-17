# Documentation

**English** · [Italiano](it/README.md)

The README, terminal interface, built-in prompts and generated interface labels are in English. User-provided text and historical evidence retain their original language. Italian documentation uses the same English button and command names as the interface.

| Guide | English | Italiano |
|---|---|---|
| Roadmap and benchmark | [Read](ROADMAP.md) · [Benchmark](../benchmark/README.md) | [Leggi](it/ROADMAP.md) |
| Reliability and implementation plan | [Read](RELIABILITY-PLAN.md) | [Leggi](it/RELIABILITY-PLAN.md) |
| Smaller saved copies | [Read](CANDIDATE-STORAGE.md) | [Leggi](it/CANDIDATE-STORAGE.md) |
| User manual | [Read](../USER-MANUAL.md) | [Leggi](it/USER-MANUAL.md) |
| Current projects and source import | [Read](SOURCE-REFACTORING.md) | [Leggi](it/SOURCE-REFACTORING.md) |
| Project planning | [Read](PROJECT-PLANNING.md) | [Leggi](it/PROJECT-PLANNING.md) |
| Project memory | [Read](PROJECT-MEMORY.md) | [Leggi](it/PROJECT-MEMORY.md) |
| Controlled autonomy | [Read](PROJECT-AUTONOMY.md) | [Leggi](it/PROJECT-AUTONOMY.md) |
| Candidate integration | [Read](CANDIDATE-PROMOTION.md) | [Leggi](it/CANDIDATE-PROMOTION.md) |
| Integration checkpoints | [Read](INTEGRATION-CHECKPOINTS.md) | [Leggi](it/INTEGRATION-CHECKPOINTS.md) |
| New project setup | [Read](GREENFIELD-BOOTSTRAP.md) | [Leggi](it/GREENFIELD-BOOTSTRAP.md) |
| Trusted confirmations | [Read](TRUSTED-CONFIRMATION.md) | [Leggi](it/TRUSTED-CONFIRMATION.md) |
| Systemist composition | [Read](SYSTEMIST-COMPOSITION.md) | [Leggi](it/SYSTEMIST-COMPOSITION.md) |
| Architecture | [Read](ARCHITECTURE.md) | [Leggi](it/ARCHITECTURE.md) |
| Protocol | [Read](PROTOCOL.md) | [Leggi](it/PROTOCOL.md) |
| Protocol test matrix | [Read](TEST-MATRIX.md) | [Leggi](it/TEST-MATRIX.md) |
| Current validation and coverage limits | [Read](VALIDATION.md) | [Leggi](it/VALIDATION.md) |
| Preserved historical evidence | [Read](HISTORICAL-EVIDENCE.md) | [Leggi](it/HISTORICAL-EVIDENCE.md) |
| Historical P15 campaign | [Read](P15-E2E-MATRIX.md) | [Leggi](it/P15-E2E-MATRIX.md) |
| Historical P16C WAL audit | [Read](P16C-WAL-AUDIT.md) | [Leggi](it/P16C-WAL-AUDIT.md) |

Start with the user manual. Architecture, protocol and the protocol test matrix retain their design identifiers and historical phase boundaries. The P15 and P16C reports describe earlier campaigns; only the current validation page describes this publication.

[Example task specification](examples/controlled-dev-task.example.json) · [Project README](../README.md)

## Current release and Paperclip

Release **0.3.0** adds working modes, a single continue command, the debug lab, rigour levels and project memory open to every Pi session. It includes the Paperclip retry and shutdown fixes of 0.2.1 and paired regression checks using a project-owned test runner. See the [runner setup](../README.md#regression-checks-with-the-projects-test-runner). Read the [Paperclip integration and agent setup guide](integrations/paperclip.md), [changelog](../CHANGELOG.md) and [validation status](VALIDATION.md). Historical release records below keep their original identifiers.

## Builtin read compatibility correction

The scoped documentation baseline for this change reuses this index, the
[requirements and design](RELIABILITY-PLAN.md#read-150-requirements-and-design), the
[development plan and traceability](RELIABILITY-PLAN.md#read-150), the
[test descriptions](RELIABILITY-PLAN.md#read-150-test-descriptions), and the
[validation report](VALIDATION.md). This maps the system/software specification,
design, development and test planning responsibilities onto existing documents;
no parallel document set is introduced. No new interfaces, database, installation
or transition plan is needed: only the existing parent-tool metadata check changes.

## Delegated local Git preparation

The scoped [requirements, design, plan and test descriptions](RELIABILITY-PLAN.md#git-delegate-1)
extend the existing current-project host API only. The
[current-project guide](SOURCE-REFACTORING.md) documents its trust boundary;
[validation](VALIDATION.md) distinguishes planned and executed checks. Existing
frozen normative snapshots remain unchanged.

## Progressive source discovery

[INDEX-64 requirements, design, plan and cases](RELIABILITY-PLAN.md#index-64)
describe the bounded views and complete artifact catalog.
[Validation](VALIDATION.md) records observed results separately. The host/runner
interface is an optional existing artifact-store parameter; no new external
service or database is introduced.


Authorized operator semantics: [CONFIRMATION-OPERATOR](RELIABILITY-PLAN.md#confirmation-operator).


## Development prerelease beta.5

[RELEASE-BETA5 requirements, plan and checks](RELIABILITY-PLAN.md#release-beta5)
cover documentation, version metadata and release publication without runtime
changes. [Validation](VALIDATION.md#beta5-release-preparation--6-november-2026) records actual results separately; [release notes](../CHANGELOG.md) describe changes and limits.
