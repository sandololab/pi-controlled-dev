/** One "continue" for the person: the host works out which existing operation
 * (decision, resume, run, recover, repair, reconcile, storage import) applies next.
 * Planning reads saved state only. Every operation it selects keeps its own checks
 * and confirmations; a plan is never authority. */

export type ContinueAction='decision'|'resume'|'run'|'recover'|'repair'|'reconcile'|'import'|'none';

export interface ContinueSituation {
  /** Workflow loaded in this session, if any. */
  readonly current?:{readonly taskId:string;readonly state:string};
  /** Saved task found on disk, with its recovery classification. */
  readonly saved?:{
    readonly taskId:string;
    readonly resumeAction:string;
    readonly storeClassification:string;
    readonly storageResume:boolean;
  };
  /** Prepared task that has never run. */
  readonly prepared?:{readonly taskId:string};
  readonly sessionId:string;
  readonly integrationChoices:number;
}

export interface ContinueStep {
  readonly action:ContinueAction;
  readonly taskId?:string;
  readonly message:string;
}

const TERMINAL=['COMPLETED','FAILED'];

export function planContinue(s:ContinueSituation):ContinueStep{
  const current=s.current&&!TERMINAL.includes(s.current.state)?s.current:undefined;
  if(current){
    if(current.state==='AWAITING_HUMAN')
      return {action:'decision',taskId:current.taskId,message:"A decision is waiting for you."};
    if(current.state==='BLOCKED'&&s.saved?.taskId===current.taskId&&s.saved.resumeAction==='REMAIN_BLOCKED')
      return {action:'none',taskId:current.taskId,message:"The task is blocked and cannot continue as it is. Open /controlled-dev status to see why. To give up this attempt and keep its evidence, use /controlled-dev close-attempt."};
    return {action:'resume',taskId:current.taskId,message:"Continuing the task from its last verified point."};
  }
  const saved=s.saved;
  if(saved){
    if(saved.storageResume)
      return {action:'import',taskId:saved.taskId,message:"The project was saved and released when it was closed. Continuing will check the saved work and ask you to confirm before taking control."};
    if(saved.storeClassification==='REPAIRABLE')
      return {action:'repair',taskId:saved.taskId,message:"Saving was interrupted. Continuing first checks the saved data and rebuilds the interrupted save when the evidence allows it."};
    switch(saved.resumeAction){
      case 'P16C_REPAIR_REQUIRED':
        return {action:'none',taskId:saved.taskId,message:"The saved data is incomplete and cannot be repaired automatically. Open /controlled-dev status --technical to see what is missing. Do not delete locks or saved data."};
      case 'CHILD_RECONCILIATION_REQUIRED':
      case 'OPERATOR_RECONCILIATION_REQUIRED':
        return {action:'reconcile',taskId:saved.taskId,message:"An agent from the previous run must be confirmed as stopped. Continuing asks the agent service for that evidence; it starts nothing new."};
      case 'RESUME_FROM_DURABLE_STATE':
      case 'HUMAN_ACTION_REQUIRED':
      case 'REMAIN_BLOCKED':
        return {action:'recover',taskId:saved.taskId,message:"The task was interrupted. Continuing verifies that the previous Pi process has ended, takes control and resumes from the last verified point."};
      case 'NO_ACTION_TERMINAL':
        break;
      default:
        return {action:'none',taskId:saved.taskId,message:"The saved task is in a state this command does not handle. Open /controlled-dev status."};
    }
  }
  if(s.prepared)return {action:'run',taskId:s.prepared.taskId,message:"A prepared task has not started yet. Continuing starts it; implementation still needs your confirmation."};
  if(s.integrationChoices>0)
    return {action:'none',message:`Nothing is in progress. ${s.integrationChoices===1?"One verified result is":`${s.integrationChoices} verified results are`} waiting to be integrated: use /controlled-dev integrate.`};
  return {action:'none',message:"Nothing to continue. Describe new work with /controlled-dev request <description>."};
}

/** Text shown when a task pauses, so the person knows how to come back to it. */
export const RESUME_INSTRUCTIONS="To continue later, use /controlled-dev continue in this session or, after quitting Pi, in any new Pi session started from this folder.";
