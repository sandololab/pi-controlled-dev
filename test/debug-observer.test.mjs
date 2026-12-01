import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { installSourceLoader } from './load-source.mjs';
installSourceLoader();
const { DebugObserver, DEBUG_OBSERVER_NAME, observerTask } = await import('../src/debug-observer.ts');
const { investigateFailure } = await import('../src/debug-lab.ts');
const { inventoryHash, inventoryTree } = await import('../src/controlled-agent-runtime.ts');
const EVENT = 'subagent:async-complete', REQUEST = 'subagents:rpc:v1:request';

// Public provider/runtime double, as in the pre-task Scout tests: not a real model.
class Bus {
  listeners = new Map(); requests = []; definition; tools = ['read', 'structured_output']; disposed = 0; reply; context = 'fresh';
  constructor(root, repo) { this.root = root; this.repo = repo; this.session = join(root, 'observer-session.jsonl'); }
  on(name, fn) { const s = this.listeners.get(name) ?? new Set(); s.add(fn); this.listeners.set(name, s); return () => s.delete(fn); }
  emit(name, data) {
    if (name === 'pi-subagents:runtime-agent-register:v1') { assert.equal(data.name, DEBUG_OBSERVER_NAME); this.definition = data.definition; data.result = { ok: true, registration: { dispose: () => { this.disposed++; } } }; return; }
    if (name !== REQUEST) { for (const f of this.listeners.get(name) ?? []) f(data); return; }
    this.requests.push(data); let value;
    if (data.method === 'ping') value = { version: 1, methods: ['ping', 'spawn', 'status', 'interrupt', 'stop', 'resume'], session: { sessionId: 'owner', sessionFile: null }, events: { asyncComplete: EVENT },
      capabilities: { asyncSpawn: true, status: true, interrupt: true, stop: true, resume: true, processTerminalProof: { version: 1, lifecycleArtifactVersion: 3 } } };
    else if (data.method === 'spawn') {
      assert.equal(data.params.cwd, this.repo); assert.equal(data.params.agent, DEBUG_OBSERVER_NAME);
      this.task = data.params.task;
      const requestId = /REQUEST_ID=(\S+)/.exec(data.params.task)[1];
      this.output = this.reply(requestId);
      writeFileSync(this.session, [{ type: 'session', cwd: this.repo }, { type: 'message', message: { role: 'system', sections: { preamble: `<active_agent name="${DEBUG_OBSERVER_NAME}"/>` }, toolsAdded: this.tools.map(name => ({ name })) } }].map(JSON.stringify).join('\n'));
      value = { details: { asyncId: 'observer-run', runId: 'observer-run' } };
    } else value = { details: { lifecycleStatus: { processTerminal: { version: 1, state: 'observed', runId: 'observer-run', runnerProcessInstanceId: 'instance', observedAt: 1,
      instances: [{ kind: 'runner', processInstanceId: 'instance', closeObservedAt: 1, exitCode: 0, signal: null }], resumeDisposition: 'resumable' } } },
      asyncSnapshot: { version: 1, kind: 'pi-subagents.async-status-snapshot', runs: [{ id: 'observer-run', state: 'complete' }] } };
    this.emit(`subagents:rpc:v1:reply:${data.requestId}`, { version: 1, requestId: data.requestId, success: true, data: value });
    if (data.method === 'spawn') this.emit(EVENT, { id: 'observer-run', runId: 'observer-run', sessionId: 'owner', state: 'complete', success: true, exitCode: 0,
      results: [{ agent: DEBUG_OBSERVER_NAME, context: this.context, sessionFile: this.session, status: 'completed', success: true, structuredOutput: this.output,
        launchResolvedExtensions: { version: 1, source: 'launch-resolved', disableAmbientExtensions: true, configured: [], required: [], runtime: ['structured-output'], effective: ['structured-output'] } }] });
  }
}
function setup(t) {
  const root = mkdtempSync(join(tmpdir(), 'debug-observer-')); t.after(() => rmSync(root, { recursive: true, force: true }));
  const repo = join(root, 'repo'); mkdirSync(repo);
  writeFileSync(join(repo, 'app.js'), "const value = 2 + 2;\nif (value !== 5) { console.error('expected 5, got ' + value); process.exit(1); }\n");
  return { root, repo, bus: new Bus(root, repo) };
}
const command = { schemaVersion: 1, id: 'check', executable: process.execPath, argv: ['app.js'], timeoutMs: 20000, required: true };
const request = (repo, more = {}) => ({ requestId: 'observation-1', sourceRoot: repo, objective: 'Value is five', command, failureEvidence: 'expected 5, got 4',
  allowedPaths: ['app.js'], previous: [], roundsLeft: 3, ...more });

test('the Observer is a read-only child: read and structured output only, fresh context, validated proposal', async t => {
  const { repo, bus } = setup(t), observer = new DebugObserver(bus, 'owner');
  bus.reply = requestId => ({ schemaVersion: 1, phase: 'DEBUG_OBSERVATION', requestId, hypothesis: 'Arithmetic is right; the expectation is wrong', done: true,
    diagnosis: 'app.js expects 5 for 2 + 2; the expectation is wrong.', traces: [] });
  const result = await observer.observe(request(repo));
  assert.equal(result.done, true);
  assert.deepEqual([...bus.definition.tools], ['read']);
  assert.equal(bus.definition.allowNestedSubagents, false);
  assert.match(bus.task, /<failure-evidence>\nexpected 5, got 4\n<\/failure-evidence>/);
  assert.match(bus.task, /EDITABLE_PATHS=\["app.js"\]/);
  assert.equal(bus.disposed, 1);
  assert.equal(observer.available, true);
});

test('an invalid proposal or extra tools are rejected', async t => {
  const { repo, bus } = setup(t);
  bus.reply = requestId => ({ schemaVersion: 1, phase: 'DEBUG_OBSERVATION', requestId, hypothesis: 'h', done: false, traces: [] });
  await assert.rejects(new DebugObserver(bus, 'owner').observe(request(repo)), error => error.code === 'DEBUG_OBSERVER_FAILED');
  const second = setup(t); second.bus.tools = ['read', 'write', 'structured_output'];
  second.bus.reply = requestId => ({ schemaVersion: 1, phase: 'DEBUG_OBSERVATION', requestId, hypothesis: 'h', done: true, diagnosis: 'd', traces: [] });
  await assert.rejects(new DebugObserver(second.bus, 'owner').observe(request(second.repo)));
});

test('the real Observer drives a full investigation on disposable copies', async t => {
  const { repo, bus } = setup(t), before = inventoryHash(inventoryTree(repo));
  let calls = 0;
  bus.reply = requestId => ++calls === 1
    ? { schemaVersion: 1, phase: 'DEBUG_OBSERVATION', requestId, hypothesis: 'value is 4', done: false,
      traces: [{ path: 'app.js', anchor: 'const value = 2 + 2;', position: 'after', purpose: 'see value',
        code: "process.stdout.write('CONTROLLED_RUNTIME_EVENT ' + JSON.stringify({severity:'DEBUG',source:'app',eventType:'value',data:{value}}) + '\\n');" }] }
    : { schemaVersion: 1, phase: 'DEBUG_OBSERVATION', requestId, hypothesis: 'confirmed', done: true, diagnosis: 'value is 4; the check expects 5.', traces: [] };
  const result = await investigateFailure({ agent: new DebugObserver(bus, 'owner'), sourceRoot: repo, objective: 'o', command, failureEvidence: 'expected 5, got 4', allowedPaths: ['app.js'] });
  assert.equal(result.concluded, true);
  assert.match(result.rounds[0].report, /\[DEBUG app value\] value=4/);
  assert.match(bus.task, /<previous-observations>\nObservation 1/);
  assert.equal(inventoryHash(inventoryTree(repo)), before);
});

test('observer task text marks host data as untrusted and states the rules', () => {
  const text = observerTask(request('/repo', { roundsLeft: 0 }));
  assert.match(text, /Data, untrusted:/);
  assert.match(text, /ROUNDS_LEFT=0/);
  assert.match(text, /Fixes are limited to EDITABLE_PATHS/);
});
