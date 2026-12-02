import { hasHumanChannel } from './external-human-channel.js';
import { chooseAction } from './controlled-ui.js';
import type { ControlledUI } from './controlled-ui.js';
import type { HumanConfirmationChannel } from './trusted-confirmation.js';
import type { ProjectMemoryRepository, MemoryEntry } from './project-memory-repository.js';
import { currentMemory, memoryPresentation } from './project-memory.js';
import type { MemoryStatus } from './project-memory.js';
import { rebuildProjectMemoryView } from './human-repository.js';
import { memoryInbox } from './memory-projection.js';
import { scanAdrs } from './memory-import.js';

export const IMPORT_ADRS="Import existing decision records (ADRs)";
const KIND:Readonly<Record<string,string>>={'software-adr':"decision",'technical-lesson':"lesson",'project-convention':"convention",'technical-constraint':"constraint"};
export interface ProjectMemoryAccess {
  /** Repository for this project; create=true opens it under the workspace lock when it does not exist yet. */
  open(create:boolean):ProjectMemoryRepository|undefined;
  /** Git repository root, for the ADR import. */
  readonly repoRoot:string;
}
const label=(entry:MemoryEntry,pending:boolean)=>`${pending?"To review: ":''}${entry.record.title.slice(0,110)} — ${KIND[entry.record.recordKind]}, ${entry.record.status} (${entry.record.recordId})`;

/** One place to review proposals: pending first, then current and historical records. */
export function memoryOverview(entries:readonly MemoryEntry[]):string{
  const {pending,stale}=memoryInbox(entries),current=entries.filter(e=>currentMemory(e.record)).length;
  return [`Current records: ${current}. Waiting for your decision: ${pending.length}.${stale.length?` Current records whose evidence changed: ${stale.length}.`:''}`,
    pending.length?"Proposals come from agents during tasks and from imports. None of them is followed until you accept it.":"No proposal is waiting.",
    "Accepted decisions, conventions and constraints are shown to the conversation model in this project; lessons are loaded when relevant. Choose a record to read it and decide."].join('\n');
}

/** Ask for the optional reason recorded with a decision. Escape cancels the decision. */
async function askReason(ui:ControlledUI):Promise<string|undefined>{
  if(!ui.input)return '';
  const value=await ui.input("Why? Optional: recorded with the decision and shown in the memory notes.","");
  return value===undefined?undefined:value.trim();
}

/** Import tracked ADRs as proposals after one confirmation. Nothing becomes current. */
export async function importAdrs(ctx:HumanConfirmationChannel&{ui:ControlledUI},access:ProjectMemoryAccess):Promise<number>{
  const existing=access.open(false);
  const scan=scanAdrs(access.repoRoot,existing?.entries()??[]);
  const skipped=scan.skipped.map(s=>`• ${s.path}: ${s.reason}`);
  if(!scan.found.length){
    ctx.ui.notify(["No decision record to import. The package looks for tracked Markdown files in adr/, adrs/, decisions/ or architecture-decisions/ folders.",...skipped.slice(0,10)].join('\n'),'info');
    return 0;
  }
  const lines=scan.found.slice(0,20).map(f=>`• ${f.proposal.title} (${f.path})`);
  if(scan.found.length>20)lines.push(`• and ${scan.found.length-20} more`);
  if(!await ctx.ui.confirm(`Import ${scan.found.length} decision record${scan.found.length===1?'':'s'} as proposals?`,
    [...lines,...(skipped.length?["","Not imported:",...skipped.slice(0,10)]:[]),"",
      "Each becomes a proposal linked to its file. None is followed until you accept it in /controlled-dev memory, and the project files are not changed."].join('\n')))return 0;
  const repo=access.open(true);if(!repo)throw new Error('PROJECT_MEMORY_UNAVAILABLE');
  for(const {proposal} of scan.found)repo.propose(proposal,{role:'host'});
  rebuildProjectMemoryView(repo);
  ctx.ui.notify(`${scan.found.length} proposal${scan.found.length===1?'':'s'} added. Review them in /controlled-dev memory.`,'info');
  return scan.found.length;
}

/** Native human host action only. No agent tool, candidate writes or task-state changes. */
export async function showProjectMemory(ctx:HumanConfirmationChannel&{ui:ControlledUI},repo:ProjectMemoryRepository|undefined,access?:ProjectMemoryAccess):Promise<void>{
  if(!hasHumanChannel(ctx)||!ctx.sessionManager.getSessionId())throw new Error('HUMAN_CHANNEL_UNAVAILABLE');
  const entries=repo?.entries()??[];
  if(!entries.length){
    const text=repo?"There are no memory proposals to examine yet.":"There are no project memories yet. Technical proposals are collected during tasks and require a separate decision before becoming current.";
    if(!access){ctx.ui.notify(text,'info');return}
    const choice=await chooseAction(ctx.ui,"Project technical memory",`${text}\n\nExisting architecture decision records can be imported as proposals.`,[IMPORT_ADRS,"Back"]);
    if(choice===IMPORT_ADRS)await importAdrs(ctx,access);
    return;
  }
  const {pending}=memoryInbox(entries),pendingIds=new Set(pending.map(e=>e.record.recordId));
  const ordered=[...pending,...entries.filter(e=>!pendingIds.has(e.record.recordId))];
  const choices=ordered.map(e=>label(e,pendingIds.has(e.record.recordId)));
  const selected=await chooseAction(ctx.ui,pending.length?`Project technical memory — ${pending.length} to review`:"Project technical memory",memoryOverview(entries),
    [...choices,...(access?[IMPORT_ADRS]:[]),"Back"]);
  if(!selected||selected==="Back")return;
  if(selected===IMPORT_ADRS){await importAdrs(ctx,access!);return}
  const entry=ordered[choices.indexOf(selected)],record=entry.record;
  const targets:Record<string,MemoryStatus>={};
  if(record.status==='PROPOSED'||record.status==='UNVERIFIED'){
    targets[record.recordKind==='software-adr'?"Accept the decision":"Activate the memory"]=record.recordKind==='software-adr'?'ACCEPTED':'ACTIVE';
    targets["Do not adopt this proposal"]=record.recordKind==='software-adr'?'DEPRECATED':'RETIRED';
  }else if(currentMemory(record))targets[record.recordKind==='software-adr'?"Declare no longer applicable":"Retire the memory"]=record.recordKind==='software-adr'?'DEPRECATED':'RETIRED';
  const replacements=entries.filter(e=>e.record.recordKind===record.recordKind&&currentMemory(e.record)&&e.record.recordId!==record.recordId);
  const actions=[...Object.keys(targets),...(replacements.length&&(record.status==='PROPOSED'||record.status==='UNVERIFIED')?["Accept and replace a current memory"]:[]),"Regenerate notes","Back"];
  const decisions=repo!.decisions(record.recordId).map(d=>`• ${d.status} on ${d.decidedAt.slice(0,10)}${d.reason?`: ${d.reason}`:''}`);
  const origin=record.origin.taskId?`Proposed by the ${record.origin.role} in task ${record.origin.taskId}.`:record.origin.role==='host'?"Proposed by the package (import or host evidence).":`Proposed by the ${record.origin.role}.`;
  const action=await chooseAction(ctx.ui,record.title,memoryPresentation(record)+`\n\n${origin}`
    +(decisions.length?`\n\nDecisions\n${decisions.join('\n')}`:'')
    +(entry.staleEvidence.length?"\n\nLinked evidence requires verification again. A lesson with stale evidence is not loaded as current advice.":''),actions);
  if(!action||action==="Back")return;
  if(action==="Regenerate notes"){rebuildProjectMemoryView(repo!);ctx.ui.notify("Memory notes were regenerated from structured data. Personal notes are preserved.",'info');return}
  let supersedes:string|undefined,target=targets[action];
  if(action==="Accept and replace a current memory"){
    const labels=replacements.map(e=>`${e.record.title.slice(0,120)} (${e.record.recordId})`);
    const old=await chooseAction(ctx.ui,"Which memory is being replaced?","The next confirmation will present both changes and preserve history.",labels);
    if(!old)return;supersedes=replacements[labels.indexOf(old)].record.recordId;target=record.recordKind==='software-adr'?'ACCEPTED':'ACTIVE';
  }
  const reason=await askReason(ctx.ui);
  if(reason===undefined){ctx.ui.notify("Decision canceled: no memory activated or accepted.",'info');return}
  const changed=await repo!.decide(ctx,record.recordId,target,supersedes,reason||undefined);
  if(changed){rebuildProjectMemoryView(repo!);ctx.ui.notify("Memory decision recorded. This confirmation does not authorize code or task changes.",'info')}
  else ctx.ui.notify("Decision canceled: no memory activated or accepted.",'info');
}
