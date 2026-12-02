import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installSourceLoader } from './load-source.mjs';
installSourceLoader();
const extensionModule = await import('../extensions/controlled-dev.ts');
const { default: extension, isolateParentTools, resolveParentMode, describeDirectChange, modeSummary } = extensionModule;

const builtin = name => ({ name, sourceInfo: { source: 'builtin', path: `builtin:${name}` } });
const ALL = ['read', 'grep', 'find', 'ls', 'write', 'edit', 'bash'];

/** Minimal Pi double: hooks, commands, event bus and the active tool set. */
function fakePi() {
  const hooks = new Map(), commands = new Map(), events = new Map();
  let active = [...ALL];
  const pi = {
    on(name, fn) { hooks.set(name, [...(hooks.get(name) ?? []), fn]); return () => {}; },
    registerCommand(name, command) { commands.set(name, command); },
    events: { on(name, fn) { events.set(name, fn); return () => {}; }, emit(name, data) { events.get(name)?.(data); } },
    getAllTools: () => ALL.map(builtin),
    getActiveTools: () => active,
    setActiveTools: names => { active = [...names]; },
  };
  return {
    pi, hooks, commands, events,
    get active() { return active; },
    fire: (name, ...args) => (hooks.get(name) ?? []).map(fn => fn(...args)),
    call: toolName => (hooks.get('tool_call') ?? []).map(fn => fn({ toolName, input: { path: 'src/a.ts' } })).find(Boolean),
  };
}

function withEnv(t, name, value) {
  const previous = process.env[name];
  if (value === undefined) delete process.env[name]; else process.env[name] = value;
  t.after(() => { if (previous === undefined) delete process.env[name]; else process.env[name] = previous; });
}

function project(t) {
  const root = mkdtempSync(join(tmpdir(), 'parent-mode-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const repo = join(root, 'repo'), agent = join(root, 'agent');
  mkdirSync(repo); mkdirSync(agent);
  execFileSync('git', ['-C', repo, 'init', '-q']);
  writeFileSync(join(repo, 'README.md'), 'Demo\n');
  execFileSync('git', ['-C', repo, 'add', '.']);
  execFileSync('git', ['-C', repo, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'base']);
  withEnv(t, 'PI_CODING_AGENT_DIR', agent);
  return repo;
}

function loaded(t, mode = 'tui', cwd = tmpdir()) {
  const f = fakePi(), notifications = [];
  extension(f.pi);
  const ctx = { mode, cwd, sessionManager: { getSessionId: () => 'session' },
    ui: { notify: message => notifications.push(message), async confirm() { return false; }, async select() { return undefined; } } };
  f.fire('session_start', { type: 'session_start', reason: 'startup' }, ctx);
  return { pi: f.pi, hooks: f.hooks, commands: f.commands, events: f.events, fire: f.fire, call: f.call, get active() { return f.active; },
    ctx, notifications, run: text => f.commands.get('controlled-dev').handler(text, ctx) };
}

test('the initial mode never starts below strict outside the terminal UI and fails closed', () => {
  assert.equal(resolveParentMode('tui', undefined), 'free');
  assert.equal(resolveParentMode('tui', 'free'), 'free');
  assert.equal(resolveParentMode('tui', 'guided'), 'guided');
  assert.equal(resolveParentMode('tui', 'strict'), 'strict');
  assert.equal(resolveParentMode('tui', 'relaxed'), 'strict', 'an unknown value fails closed');
  for (const mode of ['rpc', 'json', 'print', 'external-human', undefined])
    for (const requested of [undefined, 'free', 'guided'])
      assert.equal(resolveParentMode(mode, requested), 'strict', `${mode}/${requested}`);
});

test('free policy leaves Pi tools alone, holds them read-only during an operation and restores them after', () => {
  const f = fakePi(); let holding = false; const changes = [];
  const gate = isolateParentTools(f.pi, { mode: () => 'free', holding: () => holding, recordDirectChange: (tool, input) => changes.push([tool, input]) });
  f.fire('session_start', {}, { mode: 'tui' });
  assert.deepEqual(f.active, ALL, 'nothing restricted outside an operation');
  assert.equal(f.call('write'), undefined);
  assert.deepEqual(changes, [['write', { path: 'src/a.ts' }]], 'direct changes are recorded');
  assert.equal(f.call('read'), undefined);
  assert.equal(changes.length, 1, 'read-only tools are not direct changes');
  holding = true; gate.apply();
  assert.deepEqual(f.active, ['read', 'grep', 'find', 'ls']);
  for (const tool of ['write', 'edit', 'bash', 'subagents_enable']) assert.equal(f.call(tool)?.block, true, tool);
  assert.match(f.call('bash').reason, /controlled operation is running/);
  holding = false; f.fire('before_agent_start');
  assert.deepEqual(f.active, ALL, 'the previous tool set comes back when the operation stops');
});

test('the default policy stays strict for probes and hosts that pass none', () => {
  const f = fakePi();
  isolateParentTools(f.pi);
  f.fire('session_start', {}, { mode: 'tui' });
  assert.deepEqual(f.active, ['read', 'grep', 'find', 'ls']);
  assert.equal(f.call('write').block, true);
});

test('in the terminal UI the extension starts free: Pi keeps its tools and chat goes to the model', async t => {
  withEnv(t, 'PI_CONTROLLED_DEV_MODE', undefined);
  const s = loaded(t);
  assert.deepEqual(s.active, ALL);
  assert.equal(s.call('write'), undefined);
  const [boundary] = s.fire('context_with_system', { messages: [{ role: 'system', sections: {} }] });
  assert.match(boundary.messages[0].sections['controlled-dev-boundary'], /not in charge of this conversation/);
  const [routed] = s.fire('input', { text: 'please fix the bug', source: 'interactive' }, s.ctx);
  assert.deepEqual(await routed, { action: 'continue' });
  await s.run('mode');
  assert.match(s.notifications.at(-1), /Mode: free/);
  assert.match(s.notifications.at(-1), /Direct changes in this session, not verified by the package: 1/);
  assert.match(s.notifications.at(-1), /write src\/a\.ts/);
});

test('a person can switch to guided or strict, and strict is never relaxed by a command', async t => {
  withEnv(t, 'PI_CONTROLLED_DEV_MODE', undefined);
  const s = loaded(t);
  await s.run('mode guided');
  assert.match(s.notifications.at(-1), /Mode: guided/);
  assert.equal(s.call('write'), undefined, 'guided keeps tools outside operations');
  await s.run('mode strict');
  assert.deepEqual(s.active, ['read', 'grep', 'find', 'ls']);
  assert.equal(s.call('write').block, true);
  await s.run('mode free');
  assert.match(s.notifications.at(-1), /stays strict/);
  assert.equal(s.call('write').block, true);
  await s.run('mode sloppy');
  assert.match(s.notifications.at(-1), /Unknown mode/);
  const [boundary] = s.fire('context_with_system', { messages: [{ role: 'system', sections: {} }] });
  assert.match(boundary.messages[0].sections['controlled-dev-boundary'], /read, grep, find and ls/);
});

test('hosts outside the terminal UI and an explicit strict setting start strict', async t => {
  withEnv(t, 'PI_CONTROLLED_DEV_MODE', undefined);
  const rpc = loaded(t, 'rpc');
  assert.deepEqual(rpc.active, ['read', 'grep', 'find', 'ls']);
  assert.equal(rpc.call('edit').block, true);
  withEnv(t, 'PI_CONTROLLED_DEV_MODE', 'strict');
  const tui = loaded(t);
  assert.equal(tui.call('edit').block, true);
});

test('registering an external human channel (Paperclip) forces strict before any work', async t => {
  withEnv(t, 'PI_CONTROLLED_DEV_MODE', undefined);
  const s = loaded(t);
  assert.equal(s.call('bash'), undefined);
  try { s.events.get('controlled-dev:human-host-context:v1')({ context: s.ctx, confirm: async () => ({}) }); } catch { /* channel details are not under test */ }
  assert.deepEqual(s.active, ['read', 'grep', 'find', 'ls']);
  assert.equal(s.call('bash').block, true);
  await s.run('mode free');
  assert.match(s.notifications.at(-1), /stays strict/);
});

test('continue with no saved work says so and changes nothing', async t => {
  withEnv(t, 'PI_CONTROLLED_DEV_MODE', undefined);
  const repo = project(t), s = loaded(t, 'tui', repo);
  await s.run('continue');
  assert.match(s.notifications.at(-1), /Nothing to continue/);
  assert.equal(execFileSync('git', ['-C', repo, 'status', '--porcelain'], { encoding: 'utf8' }), '');
});

test('direct changes are described by tool and target, bounded and without newlines', () => {
  assert.deepEqual({ ...describeDirectChange('edit', { path: 'src/a.ts' }), at: 'x' }, { tool: 'edit', target: 'src/a.ts', at: 'x' });
  const bash = describeDirectChange('bash', { command: 'npm test\n&& echo ' + 'x'.repeat(400) });
  assert.ok(bash.target.length <= 160);
  assert.doesNotMatch(bash.target, /\n/);
  assert.equal(describeDirectChange('custom', undefined).target, undefined);
  assert.match(modeSummary('strict', []), /No direct changes/);
  assert.doesNotMatch(modeSummary('strict', []), /Other modes/);
});

test('a Rigorous task keeps the conversation model read-only from creation to its end', () => {
  const { rigorousTaskOpen } = extensionModule;
  const task = (rigour, state, beforeImplementation = true) => ({ spec: { rigour, humanGates: { beforeImplementation } }, state: { state } });
  assert.equal(rigorousTaskOpen(undefined), false);
  assert.equal(rigorousTaskOpen(task('RIGOROUS', 'READY')), true);
  assert.equal(rigorousTaskOpen(task('RIGOROUS', 'AWAITING_HUMAN')), true);
  assert.equal(rigorousTaskOpen(task('RIGOROUS', 'COMPLETED')), false);
  assert.equal(rigorousTaskOpen(task('RIGOROUS', 'FAILED')), false);
  assert.equal(rigorousTaskOpen(task('STANDARD', 'READY')), false);
  assert.equal(rigorousTaskOpen(task(undefined, 'READY')), false, 'tasks created before levels stay Standard');
  assert.equal(rigorousTaskOpen(task('QUICK', 'READY', false)), false);
});
