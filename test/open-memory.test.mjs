import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installSourceLoader } from './load-source.mjs';
installSourceLoader();
const { ProjectMemoryRepository } = await import('../src/project-memory-repository.ts');
const { memoryGuidance, searchProjectMemory, memoryAgentsMarkdown, memoryInbox, MEMORY_TOOL_NAME } = await import('../src/memory-projection.ts');
const { scanAdrs, parseAdr } = await import('../src/memory-import.ts');
const { showProjectMemory, importAdrs, IMPORT_ADRS } = await import('../src/project-memory-ui.ts');
const { rebuildProjectMemoryView } = await import('../src/human-repository.ts');
const { resultCard } = await import('../src/result-card.ts');
const { hashBytes } = await import('../src/contracts.ts');
const { default: extension, isolateParentTools, packageOwnedTool } = await import('../extensions/controlled-dev.ts');

const PACKAGE = realpathSync(join(dirname(fileURLToPath(import.meta.url)), '..'));
const human = (answers = {}) => {
  const notes = [], selects = [];
  return { notes, selects, mode: 'tui', sessionManager: { getSessionId: () => 'open-memory-session' }, ui: {
    notify: message => notes.push(message), confirm: async () => answers.confirm ?? true,
    input: async () => answers.reason, select: async (title, options) => { selects.push({ title, options }); return answers.pick?.(title, options); } } };
};
function git(repo, ...args) { return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }); }
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'open-memory-')), data = join(root, 'agent'), repo = join(root, 'repo');
  mkdirSync(data); mkdirSync(repo); git(repo, 'init', '-q');
  mkdirSync(join(repo, 'src', 'storage'), { recursive: true }); writeFileSync(join(repo, 'src', 'storage', 'store.ts'), 'export const x = 1;\n');
  git(repo, 'add', '.'); git(repo, '-c', 'user.name=T', '-c', 'user.email=t@example.invalid', 'commit', '-qm', 'base');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const open = (create = false) => ProjectMemoryRepository.open(data, repo, () => 'ACCEPT', { create });
  return { root, data, repo, open, memory: open(true) };
}
const adr = (patch = {}) => ({ recordKind: 'software-adr', title: 'One storage boundary', scope: { kind: 'repository' },
  content: { decisionKey: 'storage-boundary', context: 'Several modules write data.', decision: 'All writes go through StorageRepository.', rationale: 'One place to check integrity.', consequences: ['New writers reuse the repository.'], alternatives: [] },
  evidenceRefs: [], relatedTaskRefs: [], relatedRecordRefs: [], ...patch });
const convention = { recordKind: 'project-convention', title: 'Explicit names', scope: { kind: 'directory', path: 'src/storage' },
  content: { convention: 'Repository methods name what they persist.', rationale: 'Callers must see what is stored.' }, evidenceRefs: [], relatedTaskRefs: [], relatedRecordRefs: [] };
function lesson(evidence) {
  return { recordKind: 'technical-lesson', title: 'Interrupted saves', scope: { kind: 'component', path: 'src/storage' },
    content: { problemKey: 'atomic-write', problem: 'An interrupted save left partial data.', cause: 'The file was overwritten in place.', rule: 'Write a new file, sync it, then rename.',
      loadWhen: { terms: ['persistence'], paths: ['src/storage'] }, invalidatedWhen: ['The storage engine changes.'] },
    evidenceRefs: evidence ? [evidence] : [], relatedTaskRefs: [], relatedRecordRefs: [] };
}
function sourceEvidence(repo, path) {
  return { kind: 'repository-source', id: 'source-store', relativePath: path, digest: hashBytes(readFileSync(join(repo, path))) };
}
async function accept(memory, proposal, reason) {
  const record = memory.propose(proposal, { role: 'host' });
  await memory.decide(human(), record.recordId, proposal.recordKind === 'software-adr' ? 'ACCEPTED' : 'ACTIVE', undefined, reason);
  return record;
}

test('guidance shows only accepted decisions, conventions and constraints, and counts lessons and proposals', async t => {
  const { memory, repo } = fixture(t);
  assert.equal(memoryGuidance(memory.entries()), undefined, 'nothing current, nothing injected');
  memory.propose(adr({ title: 'Proposed only', content: { ...adr().content, decisionKey: 'other', decision: 'Use a message queue.' } }), { role: 'Developer', taskId: 'task-1' });
  assert.equal(memoryGuidance(memory.entries()), undefined, 'a proposal alone is never guidance');
  const decision = await accept(memory, adr());
  await accept(memory, convention);
  await accept(memory, lesson(sourceEvidence(repo, 'src/storage/store.ts')));
  const text = memoryGuidance(memory.entries());
  assert.match(text, new RegExp(`Decision ${decision.recordId} \\(whole repository\\): All writes go through StorageRepository`));
  assert.match(text, /Convention PC-[^ ]+ \(src\/storage\): Repository methods/);
  assert.doesNotMatch(text, /Write a new file/, 'lessons are not injected wholesale');
  assert.match(text, /1 technical lesson apply/);
  assert.match(text, new RegExp(MEMORY_TOOL_NAME));
  assert.match(text, /1 proposal is not current until a person decides/);
  assert.doesNotMatch(text, /message queue/);
  const tight = memoryGuidance(memory.entries(), 700);
  assert.ok(tight.length <= 700, 'the section stays within its limit');
  assert.match(tight, /did not fit/);
});

test('search finds current records by words and paths; proposals only on request and marked as not rules', async t => {
  const { memory, repo } = fixture(t);
  await accept(memory, adr());
  await accept(memory, lesson(sourceEvidence(repo, 'src/storage/store.ts')));
  memory.propose({ ...convention, title: 'Unreviewed naming idea' }, { role: 'Reviewer', taskId: 'task-2' });
  const byWord = searchProjectMemory(memory.entries(), { query: 'interrupted save persistence' });
  assert.match(byWord, /Lesson TL-.* — Interrupted saves\nStatus: current/);
  const byPath = searchProjectMemory(memory.entries(), { paths: ['src/other/file.ts'] });
  assert.match(byPath, /One storage boundary/, 'repository-wide records apply everywhere');
  assert.doesNotMatch(byPath, /Interrupted saves/, 'scoped records stay out of other paths');
  assert.doesNotMatch(searchProjectMemory(memory.entries(), {}), /Unreviewed naming idea/);
  assert.match(searchProjectMemory(memory.entries(), { includeProposals: true }), /Unreviewed naming idea\nStatus: proposal — not a rule/);
  assert.match(searchProjectMemory(memory.entries(), { query: 'kubernetes' }), /No matching project memory/);
  // A lesson whose evidence changed is no longer offered as current advice.
  const file = join(repo, 'src/storage/store.ts'); chmodSync(file, 0o644); writeFileSync(file, 'changed\n');
  assert.doesNotMatch(searchProjectMemory(memory.entries(), { query: 'interrupted persistence' }), /Interrupted saves/);
  assert.equal(memoryInbox(memory.entries()).stale.length, 1);
});

test('the AGENTS.md projection lists only current records and is regenerated in the notes', async t => {
  const { memory } = fixture(t);
  const decision = await accept(memory, adr(), 'Two writers corrupted data in March.');
  memory.propose({ ...convention, title: 'Pending convention' }, { role: 'Developer', taskId: 'task-3' });
  const agents = memoryAgentsMarkdown(memory.entries());
  assert.match(agents, /^# Project memory\n/);
  assert.match(agents, /## Architecture decisions\n\n- \*\*One storage boundary\*\* \(whole repository\): All writes go through StorageRepository\./);
  assert.match(agents, new RegExp(`<!-- ${decision.recordId}@2 -->`));
  assert.doesNotMatch(agents, /Pending convention/);
  const files = rebuildProjectMemoryView(memory);
  assert.ok(files.includes('Indexes/AGENTS.md'));
  const vault = join(memory.projectRoot, 'human');
  assert.equal(readFileSync(join(vault, 'Indexes', 'AGENTS.md'), 'utf8'), agents);
  const note = readFileSync(join(vault, 'Architecture', `ADR ${decision.recordId}.md`), 'utf8');
  assert.match(note, /## Human decisions\n\n- ACCEPTED on \d{4}-\d\d-\d\d: Two writers corrupted data in March\./);
});

test('a decision records its reason with the native receipt; the memory stays valid', async t => {
  const { memory } = fixture(t);
  const record = await accept(memory, adr(), 'Agreed in the design review.');
  assert.deepEqual(memory.decisions(record.recordId).map(d => [d.revision, d.status, d.reason]), [[2, 'ACCEPTED', 'Agreed in the design review.']]);
  assert.equal(memory.entries()[0].record.status, 'ACCEPTED', 'authority still comes from the receipt');
  const plain = await accept(memory, convention);
  assert.equal(memory.decisions(plain.recordId)[0].reason, undefined);
  const request = memory.prepareDecision(record.recordId, 'DEPRECATED', undefined, `  ${'x'.repeat(1200)}  `);
  assert.equal(request.payload.reason.length, 1000, 'reasons are bounded');
  assert.match(request.presentation.content, /Reason recorded with this decision: x+/);
});

test('the review inbox lists proposals first, asks for a reason and lets Escape cancel', async t => {
  const { memory, open, repo } = fixture(t);
  await accept(memory, convention);
  const proposed = memory.propose(adr(), { role: 'Developer', taskId: 'task-9' });
  const access = { open, repoRoot: repo };
  const cancel = human({ reason: undefined, pick: (title, options) => title.startsWith('Project technical memory') ? options[0] : options[0] });
  await showProjectMemory(cancel, memory, access);
  assert.match(cancel.selects[0].title, /Project technical memory — 1 to review/);
  assert.match(cancel.selects[0].options[0], /^To review: One storage boundary — decision, PROPOSED/);
  assert.ok(cancel.selects[0].options.includes(IMPORT_ADRS));
  assert.match(cancel.selects[1].title, /Proposed by the Developer in task task-9/);
  assert.match(cancel.notes.at(-1), /Decision canceled/);
  assert.equal(memory.entries().find(e => e.record.recordId === proposed.recordId).record.status, 'PROPOSED');
  const decide = human({ reason: 'Matches the storage design.', pick: (title, options) => options[0] });
  await showProjectMemory(decide, memory, access);
  assert.match(decide.notes.at(-1), /Memory decision recorded/);
  assert.equal(memory.decisions(proposed.recordId)[0].reason, 'Matches the storage design.');
  assert.equal(memoryInbox(memory.entries()).pending.length, 0);
});

const NYGARD = `# 1. Use SQLite for local storage

Date: 2024-01-10

## Status

Accepted

## Context

The app runs offline on one machine.

## Decision

Store local data in SQLite through StorageRepository.

## Consequences

- Backups copy one file.
- Concurrent writers need the repository lock.
`;
const MADR = `# Use JSON logs

* Status: superseded by ADR-0004

## Context and Problem Statement

Logs were plain text.

## Decision Outcome

Emit JSON lines.
`;
test('ADR parsing reads Nygard and MADR shapes', () => {
  const a = parseAdr(NYGARD);
  assert.equal(a.title, 'Use SQLite for local storage');
  assert.equal(a.status, 'Accepted');
  assert.match(a.decision, /SQLite through StorageRepository/);
  assert.match(a.consequences, /Backups copy one file/);
  const b = parseAdr(MADR);
  assert.equal(b.title, 'Use JSON logs');
  assert.match(b.status, /superseded/);
  assert.equal(b.decision, 'Emit JSON lines.');
});

test('importing tracked ADRs creates proposals with source evidence, once, after one confirmation', async t => {
  const { repo, open, memory } = fixture(t);
  mkdirSync(join(repo, 'docs', 'adr'), { recursive: true });
  writeFileSync(join(repo, 'docs', 'adr', '0001-use-sqlite.md'), NYGARD);
  writeFileSync(join(repo, 'docs', 'adr', '0002-json-logs.md'), MADR);
  writeFileSync(join(repo, 'docs', 'adr', 'README.md'), '# Decisions\n');
  writeFileSync(join(repo, 'docs', 'adr', '0003-no-decision.md'), '# Something\n\n## Context\n\nOnly context.\n');
  git(repo, 'add', '.'); git(repo, '-c', 'user.name=T', '-c', 'user.email=t@example.invalid', 'commit', '-qm', 'adrs');
  writeFileSync(join(repo, 'docs', 'adr', '0005-untracked.md'), NYGARD);
  const scan = scanAdrs(repo);
  assert.deepEqual(scan.found.map(f => f.path), ['docs/adr/0001-use-sqlite.md']);
  assert.deepEqual(scan.skipped.map(s => [s.path, s.reason]), [
    ['docs/adr/0002-json-logs.md', 'status is superseded by ADR-0004'], ['docs/adr/0003-no-decision.md', 'no Decision section']]);
  const proposal = scan.found[0].proposal;
  assert.equal(proposal.content.decisionKey, 'adr-0001-use-sqlite');
  assert.deepEqual(proposal.content.consequences, ['Backups copy one file.', 'Concurrent writers need the repository lock.']);
  assert.equal(proposal.evidenceRefs[0].kind, 'repository-source');
  assert.equal(proposal.evidenceRefs[0].relativePath, 'docs/adr/0001-use-sqlite.md');

  const declined = human({ confirm: false });
  assert.equal(await importAdrs(declined, { open, repoRoot: repo }), 0);
  assert.equal(memory.entries().length, 0, 'nothing is written without the confirmation');
  const person = human();
  assert.equal(await importAdrs(person, { open, repoRoot: repo }), 1);
  const [entry] = open().entries();
  assert.equal(entry.record.status, 'PROPOSED');
  assert.equal(entry.record.origin.role, 'host');
  assert.equal(entry.staleEvidence.length, 0);
  assert.match(person.notes.at(-1), /1 proposal added/);
  assert.match(scanAdrs(repo, open().entries()).skipped[0].reason, /already imported/);
  assert.equal(memoryGuidance(open().entries()), undefined, 'an import is never current memory');
});

test('the result card points to memory proposals made during the task', () => {
  const spec = { validationCommands: [], humanGates: { beforeImplementation: true }, retryPolicy: { maxReworkAttempts: 2 } };
  const state = { candidate: undefined, validations: [], invalidEvidenceIds: [], results: [], counters: { reworkAttempts: 0 } };
  const ref = { id: 'memory-proposal-TL-1', mediaType: 'application/vnd.pi-controlled-dev.memory-proposal-reference+json' };
  const card = resultCard({ spec, state, records: [{ id: ref.id, kind: 'ArtifactRef', value: ref }], changedFiles: [] });
  assert.match(card, /Memory: 1 proposal from this task waits for your decision in \/controlled-dev memory/);
  assert.doesNotMatch(resultCard({ spec, state, records: [], changedFiles: [] }), /Memory:/);
});

test('only the package-owned memory tool joins the read-only parent tools', () => {
  const own = { name: MEMORY_TOOL_NAME, sourceInfo: { source: 'extension', path: join(PACKAGE, 'extensions', 'controlled-dev.ts') } };
  assert.equal(packageOwnedTool([own], MEMORY_TOOL_NAME, PACKAGE), true);
  assert.equal(packageOwnedTool([{ ...own, sourceInfo: { source: 'extension', path: '/elsewhere/ext.ts' } }], MEMORY_TOOL_NAME, PACKAGE), false);
  assert.equal(packageOwnedTool([{ ...own, sourceInfo: { source: 'extension', path: PACKAGE + '-evil/x.ts' } }], MEMORY_TOOL_NAME, PACKAGE), false);
  assert.equal(packageOwnedTool([own, { ...own, sourceInfo: { source: 'extension', path: '/elsewhere/ext.ts' } }], MEMORY_TOOL_NAME, PACKAGE), false, 'a namesake makes it ambiguous');
  assert.equal(packageOwnedTool([{ ...own, sourceInfo: { source: 'builtin', path: join(PACKAGE, 'x') } }], MEMORY_TOOL_NAME, PACKAGE), false);
  assert.equal(packageOwnedTool([own], MEMORY_TOOL_NAME, ''), false, 'an unknown package root trusts nothing');

  const builtin = name => ({ name, sourceInfo: { source: 'builtin', path: `builtin:${name}` } });
  let active = [], tools = [...['read', 'grep', 'find', 'ls', 'bash'].map(builtin), own];
  const hooks = new Map();
  const pi = { on: (name, fn) => { hooks.set(name, fn); return () => {}; }, getAllTools: () => tools, getActiveTools: () => active, setActiveTools: names => { active = names; } };
  isolateParentTools(pi);
  hooks.get('session_start')({}, { mode: 'rpc' });
  assert.deepEqual(active, ['read', 'grep', 'find', 'ls', MEMORY_TOOL_NAME]);
  assert.equal(hooks.get('tool_call')({ toolName: MEMORY_TOOL_NAME }), undefined, 'allowed in strict mode');
  assert.equal(hooks.get('tool_call')({ toolName: 'bash' }).block, true);
  tools = [...tools.filter(t => t !== own), { ...own, sourceInfo: { source: 'extension', path: '/elsewhere/ext.ts' } }];
  assert.equal(hooks.get('tool_call')({ toolName: MEMORY_TOOL_NAME }).block, true, 'a foreign namesake stays blocked');
});

test('the extension registers the memory tool and answers from the project memory', async t => {
  const { repo, data, memory } = fixture(t);
  await accept(memory, adr());
  const previous = process.env.PI_CODING_AGENT_DIR; process.env.PI_CODING_AGENT_DIR = data;
  t.after(() => { if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR; else process.env.PI_CODING_AGENT_DIR = previous; });
  const registered = [];
  extension({ on() { return () => {}; }, registerCommand() {}, registerTool: tool => registered.push(tool),
    events: { on() { return () => {}; }, emit() {} }, getAllTools: () => [], setActiveTools() {} });
  const tool = registered.find(r => r.name === MEMORY_TOOL_NAME);
  assert.ok(tool, 'registered');
  assert.equal(tool.parameters.additionalProperties, false);
  const found = await tool.execute('call-1', { query: 'storage writes' }, undefined, undefined, { cwd: join(repo, 'src') });
  assert.match(found.content[0].text, /One storage boundary\nStatus: current/);
  const none = await tool.execute('call-2', {}, undefined, undefined, { cwd: tmpdir() });
  assert.match(none.content[0].text, /no memory records yet/);
});

test('a lesson proposed during a correction is linked to the investigation, so a person can activate it', async t => {
  const { restartFixture } = await import('./recovery-fixture.mjs');
  const root = mkdtempSync(join(tmpdir(), 'open-memory-lesson-')); t.after(() => rmSync(root, { recursive: true, force: true }));
  const observer = { available: true, async observe(request) {
    return { schemaVersion: 1, phase: 'DEBUG_OBSERVATION', requestId: request.requestId, hypothesis: 'The first write is incomplete.', done: true,
      diagnosis: 'file.txt keeps the first draft; the correction must write the final text.', traces: [] };
  } };
  const proposal = { ...lesson(), scope: { kind: 'repository' }, content: { ...lesson().content, loadWhen: { terms: ['draft'], paths: ['file.txt'] } } };
  const run = await restartFixture(root, 'READY', false, false, undefined, async () => ({ proposal }), { productionDriver: true, debugObserver: observer,
    specOverrides: spec => ({ rigour: 'QUICK', humanGates: { ...spec.humanGates, beforeImplementation: false, beforeCompletion: true },
      validationCommands: [{ ...spec.validationCommands[0], argv: ['-e', "process.exit(require('fs').readFileSync('file.txt','utf8')==='after rework\\n'?0:1)"] }] }) });
  assert.equal(run.state.state, 'COMPLETED');
  assert.ok(run.notifications.some(m => /^Investigation \(0 observations\): file\.txt keeps the first draft/.test(m)), run.notifications.join('\n---\n'));
  const memory = ProjectMemoryRepository.open(run.data, run.repo, () => 'ACCEPT');
  const lessons = memory.entries().map(e => e.record).sort((a, b) => a.evidenceRefs.length - b.evidenceRefs.length);
  assert.equal(lessons.length, 2, 'one proposal from the first attempt, one from the correction');
  assert.deepEqual(lessons[0].evidenceRefs, [], 'before any investigation nothing is linked');
  const [link] = lessons[1].evidenceRefs;
  assert.equal(link.kind, 'artifact'); assert.match(link.id, /^debug-investigation-/);
  assert.equal(link.relativePath, `tasks/${lessons[1].origin.taskId}/artifacts/${link.id}`);
  assert.equal(memory.entries().find(e => e.record.recordId === lessons[1].recordId).staleEvidence.length, 0);
  assert.throws(() => memory.prepareDecision(lessons[0].recordId, 'ACTIVE'), /EVIDENCE_STALE/, 'an unlinked lesson cannot become active');
  assert.ok(await memory.decide(human(), lessons[1].recordId, 'ACTIVE', undefined, 'Seen in the investigation.'));
  const card = run.notifications.find(m => m.startsWith('Result\n'));
  assert.match(card, /Memory: 2 proposals from this task wait for your decision/);
});
