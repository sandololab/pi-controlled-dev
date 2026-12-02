/**
 * Result card: what a completed task changed, how strongly that was verified,
 * what it cost and what remains open. Derived only from recorded evidence; it
 * grants no authority and never claims more verification than was recorded.
 */
import type { ContextRecord, DeveloperResult, ReviewResult, TaskSpec, ValidationResult, WorkflowState } from './contracts.js';
import { checkKind, rigourOf, RIGOUR_LABELS } from './rigour.js';
import type { CheckKind } from './rigour.js';
/** Task-store pointer to a memory proposal an agent made during the task. */
export const MEMORY_PROPOSAL_REFERENCE_MEDIA='application/vnd.pi-controlled-dev.memory-proposal-reference+json';

export type VerificationStrength='REGRESSION_PROVEN'|'TESTS_PASSED'|'CONTENT_CHECKED'|'REVIEW_ONLY'|'UNVERIFIED';
export const VERIFICATION_TEXT:Readonly<Record<VerificationStrength,string>>=Object.freeze({
  REGRESSION_PROVEN:"Regression proven: the new test fails on the starting version and passes on the result.",
  TESTS_PASSED:"Tests passed on the result in the isolated copy.",
  CONTENT_CHECKED:"Exact content checked; no test executed the code.",
  REVIEW_ONLY:"Review only: no automated check executed the result.",
  UNVERIFIED:"Unverified: a required check did not pass."});

export interface ResultCardInput {
  readonly spec:TaskSpec;
  readonly state:WorkflowState;
  readonly records:readonly ContextRecord[];
  readonly changedFiles:readonly string[];
  /** Under project autonomy integration follows the approved policy. */
  readonly autonomous?:boolean;
}
const strength=(kinds:ReadonlySet<CheckKind>):VerificationStrength=>
  kinds.has('regression')?'REGRESSION_PROVEN':kinds.has('tests')||kinds.has('other')?'TESTS_PASSED':kinds.has('content')?'CONTENT_CHECKED':'REVIEW_ONLY';

/** Strongest verification recorded for the current version of the result. */
export function verificationStrength(input:Pick<ResultCardInput,'spec'|'state'|'records'>):VerificationStrength {
  const candidate=input.state.candidate,current=new Map<string,ValidationResult>();
  for(const record of input.records)if(record.kind==='ValidationResult'&&input.state.validations.includes(record.id)
    &&!input.state.invalidEvidenceIds.includes(record.id)&&candidate&&record.value.candidateGeneration===candidate.generation
    &&record.value.candidateDigest===candidate.digest)current.set(record.value.commandId,record.value);
  const required=input.spec.validationCommands.filter(c=>c.required);
  if(required.some(c=>current.get(c.id)?.status!=='PASSED'))return 'UNVERIFIED';
  return strength(new Set(input.spec.validationCommands.filter(c=>current.get(c.id)?.status==='PASSED').map(checkKind)));
}

export function resultCard(input:ResultCardInput):string {
  const latest=<K extends 'DeveloperResult'|'ReviewResult'>(kind:K)=>input.records.filter(r=>r.kind===kind&&input.state.results.includes(r.id)).at(-1)?.value as
    (K extends 'DeveloperResult'?DeveloperResult:ReviewResult)|undefined;
  const developer=latest('DeveloperResult'),review=latest('ReviewResult');
  const files=input.changedFiles.length?[...input.changedFiles.slice(0,12).map(f=>`  ${f}`),...(input.changedFiles.length>12?[`  and ${input.changedFiles.length-12} more`]:[])]:["  No file changed"];
  const failedChecks=input.records.filter(r=>r.kind==='ValidationResult'&&input.state.validations.includes(r.id)&&r.value.status!=='PASSED').length;
  const used=input.state.counters.reworkAttempts,budget=input.spec.retryPolicy.maxReworkAttempts;
  const risks=[...(developer?.residualRisks??[]),...(review?.residualRisks??[])].map(r=>r.text);
  const proposals=input.records.filter(r=>r.kind==='ArtifactRef'&&r.value.mediaType===MEMORY_PROPOSAL_REFERENCE_MEDIA).length;
  return ["Result",
    `Level: ${RIGOUR_LABELS[rigourOf(input.spec)]}`,
    "What changed:",...files,
    "How it was verified:",`  ${VERIFICATION_TEXT[verificationStrength(input)]}`,
    `  Independent review: ${review?.verdict==='PASS'?"passed":review?.verdict?.toLowerCase()??"not recorded"}.`,
    `Corrections: ${used} of ${budget} used${failedChecks?`; ${failedChecks} failed check${failedChecks===1?'':'s'} along the way, kept in the evidence`:''}.`,
    "Residual risks:",...(risks.length?[...risks.slice(0,5).map(r=>`  - ${r}`),...(risks.length>5?[`  and ${risks.length-5} more in the task status`]:[])]:["  None reported"]),
    ...(proposals?[`Memory: ${proposals} proposal${proposals===1?'':'s'} from this task wait${proposals===1?'s':''} for your decision in /controlled-dev memory. None is followed until you accept it.`]:[]),
    input.autonomous?"Next: integration follows the approved autonomy policy."
      :"Next: integrate it with /controlled-dev integrate, or leave it aside. The project is unchanged until you integrate."].join('\n');
}
