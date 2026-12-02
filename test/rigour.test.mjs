import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installSourceLoader } from './load-source.mjs';
import { fixtures } from './contract-fixtures.mjs';
import { restartFixture } from './recovery-fixture.mjs';
installSourceLoader();
const api=await import('../src/contracts.ts');
const rigour=await import('../src/rigour.ts');
const { resultCard, verificationStrength } = await import('../src/result-card.ts');
const { compileValidations } = await import('../src/validation-proposals.ts');

const draft=(scope,validationPlan=[{kind:'EXISTING_TEST',mechanism:'NPM_TEST',description:'npm test',paths:[],expectedLines:[]}])=>({scope,validationPlan});
const regression={kind:'REGRESSION',description:'Fails before, passes after',paths:['test/price.test.js'],expectedLines:[],regression:{testId:'price-total',expectedFailure:'AssertionError',criterion:1}};

test('the host proposes the lowest level the risk allows, and a person may only raise it', () => {
  const quick=rigour.proposeRigour(draft(['src/price.js','test/price.test.js']));
  assert.equal(quick.level,'QUICK');assert.deepEqual(quick.choices,['QUICK','STANDARD']);
  assert.match(quick.reasons[0],/Few files \(2\), no sensitive paths/);
  const many=rigour.proposeRigour(draft(['a.js','b.js','c.js','d.js']));
  assert.equal(many.level,'STANDARD');assert.deepEqual(many.choices,['STANDARD'],'Quick is never offered below the proposal');
  const reviewOnly=rigour.proposeRigour(draft(['README.md'],[{kind:'REVIEW',description:'Read it',paths:[],expectedLines:[]}]));
  assert.equal(reviewOnly.level,'STANDARD');assert.match(reviewOnly.reasons[0],/no automated check/);
  const sensitive=rigour.proposeRigour(draft(['src/auth/login.js','package.json']));
  assert.equal(sensitive.level,'STANDARD');assert.match(sensitive.reasons.join(' '),/security-sensitive code \(src\/auth\/login\.js\); dependencies or build configuration \(package\.json\)/);
  assert.match(sensitive.reasons.join(' '),/Rigorous needs a regression test/);
  const proven=rigour.proposeRigour(draft(['src/auth/login.js'],[regression]));
  assert.equal(proven.level,'RIGOROUS');assert.deepEqual(proven.choices,['RIGOROUS']);
  const floored=rigour.proposeRigour(draft(['src/price.js']),{floor:'STANDARD'});
  assert.equal(floored.level,'STANDARD');assert.deepEqual(floored.choices,['STANDARD']);assert.match(floored.reasons.at(-1),/at least Standard/);
  assert.deepEqual(rigour.proposeRigour(draft(['src/price.js'],[regression])).choices,['QUICK','STANDARD','RIGOROUS']);
  for(const path of ['.github/workflows/ci.yml','db/migrations/001.sql','Dockerfile','infra/main.tf','src/crypto.ts'])
    assert.equal(rigour.proposeRigour(draft([path])).level,'STANDARD',path);
});

test('a level is mirrored by its gates in the hashed contract; inconsistent combinations are rejected', () => {
  const f=fixtures(api);
  const spec=(level,beforeImplementation,beforeCompletion=true)=>{const value={...f.TaskSpec,rigour:level,humanGates:{...f.GatePolicy,beforeImplementation,beforeCompletion}};value.specHash=api.hashContract('TaskSpec',value);return value};
  // Other semantic checks (artifact records) are out of scope here: only the level rule is asserted.
  const codes=value=>{const result=api.validateContract('TaskSpec',value,{records:[],modelExtracted:false});return result.ok?[]:result.errors.map(e=>e.code)};
  for(const [level,gate] of [['QUICK',false],['STANDARD',true],['RIGOROUS',true]])assert.ok(!codes(spec(level,gate)).includes('RIGOUR_GATES'),level);
  assert.ok(codes(spec('QUICK',true)).includes('RIGOUR_GATES'));
  assert.ok(codes(spec('STANDARD',false)).includes('RIGOUR_GATES'));
  assert.ok(codes(spec('QUICK',false,false)).includes('RIGOUR_GATES'),'every level keeps the final confirmation');
  assert.deepEqual(rigour.rigourGates('QUICK'),{...f.GatePolicy,beforeImplementation:false,beforeCompletion:true,onOracleDecision:true,onRetryExhausted:true});
  assert.equal(rigour.rigourOf({humanGates:{beforeImplementation:true}}),'STANDARD','tasks created before levels stay Standard');
});

test('the host refuses a Rigorous task without a regression proof and a Quick task without an automated check', () => {
  const f=fixtures(api),resolve=name=>({git:'/usr/bin/git',node:process.execPath,npm:'/usr/bin/npm'})[name];
  const base={...f.TaskSpec,humanGates:rigour.rigourGates('RIGOROUS'),rigour:'RIGOROUS'};
  const withChecks=(plan,more={})=>({...base,...more,validationCommands:compileValidations({criteria:['ok'],validationPlan:plan},resolve)});
  assert.throws(()=>rigour.assertRigourConsistent(withChecks([{kind:'EXISTING_TEST',mechanism:'NPM_TEST',description:'',paths:[],expectedLines:[]}])),/RIGOUR_REGRESSION_REQUIRED/);
  assert.doesNotThrow(()=>rigour.assertRigourConsistent(withChecks([regression])));
  const quick={rigour:'QUICK',humanGates:rigour.rigourGates('QUICK')};
  assert.throws(()=>rigour.assertRigourConsistent(withChecks([{kind:'REVIEW',description:'',paths:[],expectedLines:[]}],quick)),/RIGOUR_AUTOMATED_CHECK_REQUIRED/);
  assert.throws(()=>rigour.assertRigourConsistent(withChecks([regression],{rigour:'QUICK'})),/RIGOUR_GATES_INCONSISTENT/);
  assert.deepEqual(withChecks([regression]).validationCommands.map(rigour.checkKind),['format','regression']);
});

test('the creation card states the level, why it was proposed and the budget approved once', () => {
  const proposal=rigour.proposeRigour(draft(['src/price.js'])),policy={schemaVersion:1,maxReworkAttempts:2,maxInfrastructureRetries:1,maxDispatches:8,maxEscalationEpisodes:1};
  const quick=rigour.rigourCard(proposal,'QUICK',policy);
  assert.match(quick,/^Level: Quick \(proposed\)\nYou confirm twice/);
  assert.match(quick,/up to 2 corrections after a failed check or review, each preceded by up to 3 observation rounds/);
  assert.match(quick,/Corrections start automatically within this budget/);
  const raised=rigour.rigourCard(proposal,'STANDARD',policy);
  assert.match(raised,/^Level: Standard\n/);assert.match(raised,/Proposed: Quick\./);assert.match(raised,/Each correction asks for your confirmation/);
});

test('the result card never claims more verification than was recorded', () => {
  const f=fixtures(api),resolve=name=>({git:'/usr/bin/git',node:process.execPath,npm:'/usr/bin/npm'})[name];
  const commands=compileValidations({criteria:['ok'],validationPlan:[regression,{kind:'EXISTING_TEST',mechanism:'NPM_TEST',description:'',paths:[],expectedLines:[]}]},resolve);
  const spec={...f.TaskSpec,rigour:'QUICK',humanGates:rigour.rigourGates('QUICK'),validationCommands:commands};
  const candidate={...f.Candidate,generation:2};
  const validation=(id,commandId,status,generation=2)=>({id,kind:'ValidationResult',value:{...f.ValidationResult,id,commandId,status,candidateGeneration:generation,candidateDigest:candidate.digest}});
  const records=[validation('v-old','validation-3','FAILED',1),validation('v1','validation-1','PASSED'),validation('v2','validation-2','PASSED'),validation('v3','validation-3','PASSED'),
    {id:'dev',kind:'DeveloperResult',value:{...f.DeveloperResult,residualRisks:[{...f.Risk,text:'Rounding of negative totals untested'}]}},
    {id:'rev',kind:'ReviewResult',value:{...f.ReviewResult,verdict:'PASS',residualRisks:[]}}];
  const state={...f.WorkflowState,candidate,validations:['v-old','v1','v2','v3'],invalidEvidenceIds:[],results:['dev','rev'],counters:{...f.WorkflowState.counters,reworkAttempts:1}};
  const card=resultCard({spec,state,records,changedFiles:['src/price.js','test/price.test.js']});
  assert.match(card,/Level: Quick/);assert.match(card,/What changed:\n  src\/price\.js\n  test\/price\.test\.js/);
  assert.match(card,/Regression proven: the new test fails on the starting version and passes on the result\./);
  assert.match(card,/Independent review: passed\./);
  assert.match(card,/Corrections: 1 of 2 used; 1 failed check along the way/);
  assert.match(card,/- Rounding of negative totals untested/);
  assert.match(card,/integrate it with \/controlled-dev integrate/);
  assert.equal(verificationStrength({spec,state:{...state,validations:['v1','v2']},records}),'UNVERIFIED','a required check without a pass is never shown as verified');
  assert.equal(verificationStrength({spec,state:{...state,invalidEvidenceIds:['v2']},records}),'UNVERIFIED','invalidated evidence does not count');
  const reviewOnly={...spec,validationCommands:[commands[0]]};
  assert.equal(verificationStrength({spec:reviewOnly,state,records}),'REVIEW_ONLY','a formatting check alone verifies nothing about behaviour');
});

const quickSpec=(validation)=>spec=>({rigour:'QUICK',humanGates:{...spec.humanGates,beforeImplementation:false,beforeCompletion:true},
  validationCommands:[{...spec.validationCommands[0],argv:['-e',validation]}]});

test('a Quick task corrects a failed check within its budget, without asking, and asks once to accept the result', async t => {
  const root=mkdtempSync(join(tmpdir(),'rigour-quick-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
  const run=await restartFixture(root,'READY',false,false,undefined,undefined,{productionDriver:true,
    specOverrides:quickSpec("process.exit(require('fs').readFileSync('file.txt','utf8')==='after rework\\n'?0:1)")});
  assert.equal(run.result.outcome,'COMPLETED');assert.equal(run.state.state,'COMPLETED');
  assert.equal(run.state.counters.reworkAttempts,1);
  assert.deepEqual(run.confirmations,['Ready to complete the task'],'only the final acceptance asks the person');
  assert.ok(run.events.some(e=>e.transitionId==='TR-027'),'the correction is admitted by the approved budget, not by a new approval');
  assert.ok(run.notifications.some(m=>/Verification failed\..*Starting a minimal correction within the approved limits\./s.test(m)));
  const card=run.notifications.find(m=>m.startsWith('Result\n'));
  assert.match(card,/Level: Quick/);assert.match(card,/Corrections: 1 of 2 used; 1 failed check along the way/);
  assert.match(card,/Tests passed on the result in the isolated copy\./);
});

test('a Quick task stops with what was learned when the review keeps asking for changes', async t => {
  const root=mkdtempSync(join(tmpdir(),'rigour-quick-exhausted-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
  const run=await restartFixture(root,'REWORK_READY',false,false,undefined,undefined,{productionDriver:true,specOverrides:quickSpec('process.exit(0)')});
  assert.equal(run.result.outcome,'REWORK_REQUIRED');
  assert.equal(run.state.counters.reworkAttempts,2);assert.deepEqual(run.confirmations,[]);
  assert.equal(run.notifications.filter(m=>m.startsWith("The independent review asked for changes. Starting a minimal correction")).length,2);
  assert.match(run.notifications.at(-1),/^The independent review asked for changes and no correction attempt remains within the task's limits\..*What was learned:/s);
});

test('a Standard task still asks before the correction', async t => {
  const root=mkdtempSync(join(tmpdir(),'rigour-standard-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
  const run=await restartFixture(root,'READY',false,false,undefined,undefined,{productionDriver:true,
    specOverrides:spec=>({rigour:'STANDARD',validationCommands:[{...spec.validationCommands[0],argv:['-e',"process.exit(require('fs').readFileSync('file.txt','utf8')==='after rework\\n'?0:1)"]}]})});
  assert.equal(run.result.outcome,'COMPLETED');
  assert.deepEqual(run.confirmations,['Authorize implementation?','Authorize implementation?','Ready to complete the task']);
  assert.ok(!run.events.some(e=>e.transitionId==='TR-027'));
});
