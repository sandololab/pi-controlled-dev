import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCsv, summarize, formatSummary } from '../benchmark/summarize.mjs';

const tasks = parseCsv('task_id,category\nsmall-1,small\nbug-1,bug-hard\n');
const results = parseCsv([
  'run_id,task_id,arm,human_minutes,interventions,wall_minutes,cost_usd,outcome,out_of_scope_files,debug_iterations,interrupted,recovered,notes',
  'r1,small-1,pi-prompt,2,1,5,0.10,accepted,0,0,no,na,',
  'r2,small-1,controlled-0.2.1,6,4,12,0.40,accepted,0,0,no,na,"slow, many dialogs"',
  'r3,bug-1,pi-prompt,10,3,20,0.50,rejected,2,4,yes,no,"said ""fixed"" but was not"',
  'r4,bug-1,controlled-0.2.1,4,2,25,0.90,accepted,0,2,yes,yes,',
].join('\n') + '\n');

test('benchmark CSV keeps quoted commas and doubled quotes', () => {
  assert.equal(results[1].notes, 'slow, many dialogs');
  assert.equal(results[2].notes, 'said "fixed" but was not');
  assert.equal(results.length, 4);
});

test('benchmark summary groups by category and arm, with an overall row per arm', () => {
  const rows = summarize(results, tasks);
  const find = (category, arm) => rows.find(row => row.category === category && row.arm === arm);
  assert.deepEqual(rows.map(row => `${row.category}/${row.arm}`), [
    'all/controlled-0.2.1', 'all/pi-prompt', 'bug-hard/controlled-0.2.1', 'bug-hard/pi-prompt', 'small/controlled-0.2.1', 'small/pi-prompt']);
  assert.equal(find('all', 'pi-prompt').acceptedRate, 0.5);
  assert.equal(find('all', 'controlled-0.2.1').humanMinutes, 5);
  assert.equal(find('bug-hard', 'pi-prompt').outOfScopeFiles, 2);
  assert.equal(find('bug-hard', 'controlled-0.2.1').recoveryRate, 1);
  assert.equal(find('small', 'pi-prompt').recoveryRate, undefined, 'no interrupted runs means no recovery rate');
  const table = formatSummary(rows);
  assert.match(table, /^category\s+arm\s+runs/);
  assert.match(table, /bug-hard\s+pi-prompt\s+1\s+0%/);
});
