import assert from 'node:assert/strict';
import test from 'node:test';
import { installSourceLoader } from './load-source.mjs';
installSourceLoader();
const { planContinue, RESUME_INSTRUCTIONS } = await import('../src/continue-plan.ts');

const base = { sessionId: 'session-a', integrationChoices: 0 };
const saved = (resumeAction, more = {}) => ({ ...base, saved: { taskId: 'task-1', resumeAction, storeClassification: 'VALID', storageResume: false, ...more } });

test('continue resumes or decides for the workflow loaded in this session', () => {
  assert.equal(planContinue({ ...base, current: { taskId: 'task-1', state: 'AWAITING_HUMAN' } }).action, 'decision');
  for (const state of ['READY', 'ANALYZING', 'IMPLEMENTING', 'TESTING', 'REVIEWING', 'REWORK', 'BLOCKED'])
    assert.equal(planContinue({ ...base, current: { taskId: 'task-1', state } }).action, 'resume', state);
  const blocked = planContinue({ ...saved('REMAIN_BLOCKED'), current: { taskId: 'task-1', state: 'BLOCKED' } });
  assert.equal(blocked.action, 'none');
  assert.match(blocked.message, /close-attempt/);
});

test('continue maps each saved recovery classification to the one operation that applies', () => {
  const cases = {
    RESUME_FROM_DURABLE_STATE: 'recover', HUMAN_ACTION_REQUIRED: 'recover', REMAIN_BLOCKED: 'recover',
    CHILD_RECONCILIATION_REQUIRED: 'reconcile', OPERATOR_RECONCILIATION_REQUIRED: 'reconcile', P16C_REPAIR_REQUIRED: 'none',
  };
  for (const [resumeAction, action] of Object.entries(cases))
    assert.equal(planContinue(saved(resumeAction)).action, action, resumeAction);
  assert.equal(planContinue(saved('P16C_REPAIR_REQUIRED', { storeClassification: 'REPAIRABLE' })).action, 'repair');
  assert.equal(planContinue(saved('RESUME_FROM_DURABLE_STATE', { storageResume: true })).action, 'import');
  assert.equal(planContinue(saved('SOMETHING_NEW')).action, 'none', 'unknown classifications are never guessed');
});

test('terminal tasks, prepared tasks and pending integrations', () => {
  assert.equal(planContinue({ ...base, prepared: { taskId: 'task-2' } }).action, 'run');
  assert.equal(planContinue({ ...saved('NO_ACTION_TERMINAL'), prepared: { taskId: 'task-2' } }).action, 'run');
  const integrate = planContinue({ ...base, integrationChoices: 2 });
  assert.equal(integrate.action, 'none');
  assert.match(integrate.message, /2 verified results.*integrate/);
  assert.match(planContinue(base).message, /Nothing to continue/);
  assert.equal(planContinue({ ...base, current: { taskId: 'task-1', state: 'COMPLETED' } }).action, 'none');
});

test('resume instructions point to continue from this or any new session', () => {
  assert.match(RESUME_INSTRUCTIONS, /\/controlled-dev continue/);
  assert.match(RESUME_INSTRUCTIONS, /any new Pi session/);
  assert.doesNotMatch(RESUME_INSTRUCTIONS, /pi --session/);
});
