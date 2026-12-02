/**
 * Rigour levels: how many human confirmations a task needs and how strongly it
 * must be verified. The level is part of the hashed TaskSpec and is mirrored by
 * its GatePolicy, so a level can never relax a gate it does not show.
 * The proposal is a host heuristic over paths and checks; it grants no authority.
 */
import type { TaskSpec, CommandSpec } from './contracts.js';
import type { TaskWizardDraft } from './pre-task-proposal.js';
import { regressionCommand } from './regression-validation.js';
import { hostValidationRecipeName } from './validation-proposals.js';
import { DEBUG_LAB_LIMITS } from './debug-lab.js';

export const RIGOUR_LEVELS=['QUICK','STANDARD','RIGOROUS'] as const;
export type RigourLevel=typeof RIGOUR_LEVELS[number];
export const RIGOUR_LABELS:Readonly<Record<RigourLevel,string>>=Object.freeze({QUICK:"Quick",STANDARD:"Standard",RIGOROUS:"Rigorous"});
export const RIGOUR_SUMMARIES:Readonly<Record<RigourLevel,string>>=Object.freeze({
  QUICK:"You confirm twice: now, and to accept the result. Development, observations of failures and corrections run without further questions, within the budget below.",
  STANDARD:"You confirm before the Developer changes files, before each correction and to accept the result. Observations of failures run without asking: they only use disposable copies.",
  RIGOROUS:"As Standard, and a regression test must fail on the current version and pass on the result. Pi stays read-only while the task is open."});

export type CheckKind='regression'|'tests'|'content'|'format'|'other';
/** Classify a compiled host command without interpreting prose. */
export function checkKind(command:CommandSpec):CheckKind {
  if(regressionCommand(command))return 'regression';
  const recipe=hostValidationRecipeName(command);
  if(recipe==='git')return 'format';
  if(recipe==='python3'||recipe&&recipe!=='node')return 'tests';
  if(recipe==='node')return 'content';
  return 'other';
}

/** Paths whose changes deserve more scrutiny than a quick task gives them. */
const SENSITIVE:readonly [RegExp,string][]=[
  [/(^|\/)(package\.json|package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|requirements[^/]*\.txt|pyproject\.toml|setup\.(py|cfg)|Pipfile(\.lock)?|poetry\.lock|Cargo\.(toml|lock)|go\.(mod|sum)|Gemfile(\.lock)?|pom\.xml|build\.gradle(\.kts)?)$/,"dependencies or build configuration"],
  [/(^|\/)(\.github|\.gitlab-ci\.yml|\.circleci|Jenkinsfile|azure-pipelines\.yml)(\/|$)/,"continuous integration"],
  [/(^|\/)(Dockerfile|docker-compose[^/]*\.ya?ml|[^/]+\.tf|helm|k8s|kubernetes)(\/|$)/,"deployment or infrastructure"],
  [/(^|\/)migrations?(\/|$)|\.sql$/,"database schema or data"],
  [/(auth|security|crypto|password|secret|token|permission|credential|session)/i,"security-sensitive code"],
];
export interface RigourProposal {
  readonly level:RigourLevel;
  /** Levels a person may choose, proposed level first. Lower levels are never offered. */
  readonly choices:readonly RigourLevel[];
  readonly reasons:readonly string[];
}
const rank=(level:RigourLevel)=>RIGOUR_LEVELS.indexOf(level);
/** Propose the lowest level the risk allows; people may only raise it. */
export function proposeRigour(draft:Pick<TaskWizardDraft,'scope'|'validationPlan'>,options:{readonly floor?:RigourLevel}={}):RigourProposal {
  const reasons:string[]=[];
  const sensitive=[...new Set(draft.scope.flatMap(path=>SENSITIVE.filter(([pattern])=>pattern.test(path)).map(([,label])=>`${label} (${path})`)))];
  const regression=draft.validationPlan.some(v=>v.kind==='REGRESSION'&&v.regression);
  const automated=draft.validationPlan.some(v=>v.kind!=='REVIEW');
  let level:RigourLevel='QUICK';
  if(sensitive.length){level=regression?'RIGOROUS':'STANDARD';reasons.push(`Touches ${sensitive.slice(0,3).join('; ')}${sensitive.length>3?` and ${sensitive.length-3} more`:''}.`);
    if(!regression)reasons.push("Rigorous needs a regression test: ask for one with Request a correction.");}
  else if(draft.scope.length>3){level='STANDARD';reasons.push(`Changes ${draft.scope.length} files.`)}
  else if(!automated){level='STANDARD';reasons.push("Only the independent review checks the result: no automated check runs it.")}
  else reasons.push(`Few files (${draft.scope.length}), no sensitive paths, automated checks.`);
  const floor=options.floor??'QUICK';
  if(rank(level)<rank(floor)){level=floor;reasons.push(`This session requires at least ${RIGOUR_LABELS[floor]}.`)}
  const choices=RIGOUR_LEVELS.filter(l=>rank(l)>=rank(level)&&(l!=='RIGOROUS'||regression));
  return Object.freeze({level,choices:Object.freeze(choices),reasons:Object.freeze(reasons)});
}

/** Gate policy implied by a level. Only Quick drops the per-writer confirmation. */
export function rigourGates(level:RigourLevel):TaskSpec['humanGates'] {
  return {schemaVersion:1,beforeImplementation:level!=='QUICK',onScopeChange:true,onOracleDecision:true,beforeCompletion:true,onRetryExhausted:true};
}
/** Effective level of a spec; tasks created before levels existed are Standard. */
export function rigourOf(spec:Pick<TaskSpec,'humanGates'>&{readonly rigour?:RigourLevel}):RigourLevel {
  return spec.rigour??(spec.humanGates.beforeImplementation?'STANDARD':'QUICK');
}
/** Host check run at creation and before each run: the level must match the gates and checks. */
export function assertRigourConsistent(spec:TaskSpec):void {
  const level=spec.rigour;if(level===undefined)return;
  const gates=rigourGates(level);
  if(spec.humanGates.beforeImplementation!==gates.beforeImplementation||!spec.humanGates.beforeCompletion)throw new Error('RIGOUR_GATES_INCONSISTENT');
  if(level==='RIGOROUS'&&!spec.validationCommands.some(c=>regressionCommand(c)))throw new Error('RIGOUR_REGRESSION_REQUIRED');
  if(level==='QUICK'&&!spec.validationCommands.some(c=>checkKind(c)!=='format'))throw new Error('RIGOUR_AUTOMATED_CHECK_REQUIRED');
}

/** The budget a person approves once, in words. */
export function rigourBudget(level:RigourLevel,policy:TaskSpec['retryPolicy']):string {
  const corrections=policy.maxReworkAttempts;
  return [`Budget: up to ${corrections} correction${corrections===1?'':'s'} after a failed check or review, each preceded by up to ${DEBUG_LAB_LIMITS.rounds} observation rounds on disposable copies.`,
    level==='QUICK'?"Corrections start automatically within this budget. When it is used up, the task stops and shows what was learned."
      :"Each correction asks for your confirmation. When the budget is used up, the task stops and shows what was learned."].join('\n');
}
export function rigourCard(proposal:RigourProposal,level:RigourLevel,policy:TaskSpec['retryPolicy']):string {
  return [`Level: ${RIGOUR_LABELS[level]}${level===proposal.level?" (proposed)":''}`,RIGOUR_SUMMARIES[level],
    ...(level===proposal.level?proposal.reasons.map(r=>`Why: ${r}`):[`Proposed: ${RIGOUR_LABELS[proposal.level]}. ${proposal.reasons.join(' ')}`]),
    rigourBudget(level,policy)].join('\n');
}
