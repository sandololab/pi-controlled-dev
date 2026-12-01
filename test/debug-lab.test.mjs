import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installSourceLoader } from './load-source.mjs';
installSourceLoader();
const lab = await import('../src/debug-lab.ts');
const { inventoryHash, inventoryTree } = await import('../src/controlled-agent-runtime.ts');

// A tiny project whose check fails because of a wrong intermediate value.
function project(t) {
  const root = mkdtempSync(join(tmpdir(), 'debug-lab-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'src')); mkdirSync(join(root, '.git'));
  writeFileSync(join(root, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  writeFileSync(join(root, 'src', 'price.js'), [
    'function total(items) {',
    '  const subtotal = items.reduce((sum, item) => sum + item.price, 0);',
    '  const discount = subtotal > 100 ? 10 : 0;',
    '  return subtotal - discount * 2;',
    '}',
    'module.exports = { total };',
    '',
  ].join('\n'));
  writeFileSync(join(root, 'check.js'), [
    "const { total } = require('./src/price.js');",
    'const value = total([{ price: 60 }, { price: 50 }]);',
    "if (value !== 100) { console.error('AssertionError: expected 100, got ' + value); process.exit(1); }",
    '',
  ].join('\n'));
  return root;
}
const command = { schemaVersion: 1, id: 'check', executable: process.execPath, argv: ['check.js'], timeoutMs: 20000, required: true };
const trace = (more = {}) => ({ path: 'src/price.js', anchor: 'const discount = subtotal > 100 ? 10 : 0;', position: 'after',
  code: "  process.stdout.write('CONTROLLED_RUNTIME_EVENT ' + JSON.stringify({severity:'DEBUG',source:'price',eventType:'discount',data:{subtotal, discount}}) + '\\n');",
  purpose: 'See subtotal and discount', ...more });
const proposal = (requestId, more = {}) => ({ schemaVersion: 1, phase: 'DEBUG_OBSERVATION', requestId, hypothesis: 'The discount is applied twice', done: false, traces: [trace()], ...more });

test('proposals are validated against the real files: anchors must exist once, paths stay inside and out of .git', t => {
  const root = project(t);
  assert.equal(lab.validateObservationProposal(proposal('r1'), 'r1', root).traces.length, 1);
  const rejects = (value, code) => assert.throws(() => lab.validateObservationProposal(value, 'r1', root), error => error.code === code, code);
  rejects(proposal('r2'), 'DEBUG_OBSERVATION_INVALID');
  rejects(proposal('r1', { traces: [] }), 'DEBUG_OBSERVATION_INVALID');
  rejects(proposal('r1', { done: true }), 'DEBUG_OBSERVATION_INVALID');
  rejects(proposal('r1', { extra: 1 }), 'DEBUG_OBSERVATION_INVALID');
  rejects(proposal('r1', { traces: [trace({ anchor: 'not in the file' })] }), 'DEBUG_TRACE_ANCHOR_MISSING');
  writeFileSync(join(root, 'src', 'dup.js'), 'return 1;\nreturn 1;\n');
  rejects(proposal('r1', { traces: [trace({ path: 'src/dup.js', anchor: 'return 1;' })] }), 'DEBUG_TRACE_ANCHOR_AMBIGUOUS');
  rejects(proposal('r1', { traces: [trace({ path: '../outside.js' })] }), 'DEBUG_TRACE_PATH_INVALID');
  rejects(proposal('r1', { traces: [trace({ path: '.git/HEAD', anchor: 'ref: refs/heads/main' })] }), 'DEBUG_TRACE_PATH_INVALID');
  rejects(proposal('r1', { traces: [trace({ path: 'src/missing.js' })] }), 'DEBUG_TRACE_FILE_MISSING');
  rejects(proposal('r1', { traces: [trace({ code: 'x'.repeat(3000) })] }), 'DEBUG_OBSERVATION_INVALID');
  symlinkSync(join(root, 'src', 'price.js'), join(root, 'link.js'));
  rejects(proposal('r1', { traces: [trace({ path: 'link.js' })] }), 'DEBUG_TRACE_PATH_INVALID');
  const done = lab.validateObservationProposal({ schemaVersion: 1, phase: 'DEBUG_OBSERVATION', requestId: 'r1', hypothesis: 'h', done: true, diagnosis: 'Discount doubled in src/price.js', traces: [] }, 'r1', root);
  assert.equal(done.diagnosis, 'Discount doubled in src/price.js');
});

test('an observation runs the approved command on a disposable copy and reports values, never touching the source', async t => {
  const root = project(t), before = inventoryHash(inventoryTree(root));
  const copy = lab.disposableCopy(root);
  t.after(() => rmSync(join(copy, '..'), { recursive: true, force: true }));
  assert.throws(() => readFileSync(join(copy, '.git', 'HEAD')), 'the copy leaves .git out');
  lab.applyTraces(copy, [trace()]);
  const run = await lab.runObservationCommand(command, copy);
  assert.equal(run.exitCode, 1);
  const report = lab.formatObservationReport(1, lab.validateObservationProposal(proposal('r1'), 'r1', root), run);
  assert.match(report, /\[DEBUG price discount\] subtotal=110, discount=10/);
  assert.match(report, /AssertionError: expected 100, got 90/);
  assert.doesNotMatch(report, /CONTROLLED_RUNTIME_EVENT/);
  assert.equal(inventoryHash(inventoryTree(root)), before);
});

test('repeated events are aggregated with first and last values; unreadable lines are counted', () => {
  const lines = Array.from({ length: 50 }, (_, i) => `CONTROLLED_RUNTIME_EVENT ${JSON.stringify({ severity: 'DEBUG', source: 'loop', eventType: 'step', data: { i, token: 'secret-value' } })}`);
  const summary = lab.summarizeObservationEvents([...lines, 'CONTROLLED_RUNTIME_EVENT {broken', 'plain output'].join('\n'), '');
  assert.equal(summary.events, 50); assert.equal(summary.invalid, 1);
  assert.equal(summary.lines.length, 1);
  assert.match(summary.lines[0], /×50; first: i=0, token="\[REDACTED\]"; last: i=49/);
});

test('a slow command is stopped at its approved timeout', async t => {
  const root = project(t);
  const run = await lab.runObservationCommand({ ...command, argv: ['-e', 'setTimeout(()=>{},60000)'], timeoutMs: 300 }, root);
  assert.equal(run.timedOut, true);
});

test('the investigation loop observes, then concludes; traces never reach the source and the report feeds the fix', async t => {
  const root = project(t), before = inventoryHash(inventoryTree(root)), seen = [];
  const agent = { async observe(request) {
    seen.push(request);
    if (request.previous.length === 0) return proposal(request.requestId);
    assert.match(request.previous[0].report, /subtotal=110, discount=10/);
    return { schemaVersion: 1, phase: 'DEBUG_OBSERVATION', requestId: request.requestId, hypothesis: 'Confirmed', done: true,
      diagnosis: 'total() subtracts discount * 2 in src/price.js; subtract discount once.', traces: [] };
  } };
  const result = await lab.investigateFailure({ agent, sourceRoot: root, objective: 'Totals are correct', command,
    failureEvidence: 'AssertionError: expected 100, got 90', allowedPaths: ['src/price.js'] });
  assert.equal(result.concluded, true); assert.equal(result.rounds.length, 1);
  assert.match(result.text, /Diagnosis: total\(\) subtracts discount \* 2/);
  assert.match(result.text, /Observation 1\. Hypothesis: The discount is applied twice/);
  assert.equal(seen[0].roundsLeft, 3); assert.deepEqual(seen[0].allowedPaths, ['src/price.js']);
  assert.equal(inventoryHash(inventoryTree(root)), before);
  assert.match(readFileSync(join(root, 'src', 'price.js'), 'utf8'), /discount \* 2/, 'the source keeps its bug: the lab never fixes');
});

test('the loop stops at its round budget and reports the last hypothesis without a diagnosis', async t => {
  const root = project(t);
  const agent = { async observe(request) { return proposal(request.requestId, { hypothesis: `Guess ${request.previous.length + 1}` }); } };
  const result = await lab.investigateFailure({ agent, sourceRoot: root, objective: 'o', command, failureEvidence: 'f', allowedPaths: [], maxRounds: 2 });
  assert.equal(result.concluded, false); assert.equal(result.rounds.length, 2);
  assert.match(result.text, /did not reach a diagnosis after 2 observations/);
  assert.match(result.text, /Last hypothesis: Guess 3/);
});

test('an invalid proposal stops the investigation with a typed error', async t => {
  const root = project(t);
  const agent = { async observe(request) { return proposal(request.requestId, { traces: [trace({ anchor: 'nope' })] }); } };
  await assert.rejects(lab.investigateFailure({ agent, sourceRoot: root, objective: 'o', command, failureEvidence: 'f', allowedPaths: [] }),
    error => error.code === 'DEBUG_TRACE_ANCHOR_MISSING');
});

test('a typed command line becomes argv without a shell; shell operators are refused', () => {
  assert.deepEqual(lab.splitCommandLine('npm test -- --grep "price total"'), ['npm', 'test', '--', '--grep', 'price total']);
  assert.deepEqual(lab.splitCommandLine("node -e 'console.log(1)'"), ['node', '-e', 'console.log(1)']);
  assert.deepEqual(lab.splitCommandLine('a\\ b ""'), ['a b', '']);
  for (const [line, code] of [['npm test | tee out', 'DEBUG_COMMAND_SHELL_SYNTAX'], ['make && rm -rf x', 'DEBUG_COMMAND_SHELL_SYNTAX'],
    ['echo $HOME', 'DEBUG_COMMAND_SHELL_SYNTAX'], ['echo "open', 'DEBUG_COMMAND_UNTERMINATED_QUOTE'], ['   ', 'DEBUG_COMMAND_EMPTY']])
    assert.throws(() => lab.splitCommandLine(line), error => error.code === code, line);
});

test('the starting report keeps the symptom, the result and the tail of the output', () => {
  const report = lab.formatBaselineReport('Totals are wrong', { exitCode: 1, signal: null, timedOut: false, truncated: false,
    stdout: 'CONTROLLED_RUNTIME_EVENT {"severity":"ERROR","source":"s","eventType":"e"}\nok 1\n', stderr: 'AssertionError: boom\n' });
  assert.match(report, /Reported symptom: Totals are wrong/);
  assert.match(report, /exit code 1/);
  assert.match(report, /\[ERROR s e\]/);
  assert.match(report, /AssertionError: boom/);
});
