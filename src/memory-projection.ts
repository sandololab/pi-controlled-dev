/**
 * Open memory: read-only projections of the structured Project Memory for any Pi
 * session and for other agents. Projections are derived text. They grant no
 * authority, are never read back as input, and never show a proposal as current.
 */
import { currentMemory, memoryPresentation, scopeMatches } from './project-memory.js';
import type { ConstraintContent, ConventionContent, MemoryKind, ProjectMemoryRecord, SoftwareDecisionContent, TechnicalLessonContent } from './project-memory.js';
import type { MemoryEntry } from './project-memory-repository.js';

export const MEMORY_TOOL_NAME='controlled_dev_memory';
export const MEMORY_PROJECTION_LIMITS=Object.freeze({guidance:6000,search:12000,results:12,agents:65536});
const KIND_LABEL:Readonly<Record<MemoryKind,string>>=Object.freeze({'software-adr':"Decision",'technical-lesson':"Lesson",'project-convention':"Convention",'technical-constraint':"Constraint"});
const ORDER:readonly MemoryKind[]=['technical-constraint','software-adr','project-convention','technical-lesson'];

/** The one sentence that states what a record asks of the code. */
export function memoryStatement(record:Pick<ProjectMemoryRecord,'recordKind'|'content'>):string{
  const c=record.content;
  return record.recordKind==='software-adr'?(c as SoftwareDecisionContent).decision
    :record.recordKind==='technical-lesson'?(c as TechnicalLessonContent).rule
    :record.recordKind==='project-convention'?(c as ConventionContent).convention:(c as ConstraintContent).constraint;
}
const where=(record:ProjectMemoryRecord)=>record.scope.kind==='repository'?"whole repository":record.scope.path;
const oneLine=(text:string,max:number)=>{const flat=text.replace(/\s+/g,' ').trim();return flat.length>max?flat.slice(0,max-1)+'…':flat};
/** A lesson is usable advice only while its evidence still holds. */
const usable=(entry:MemoryEntry)=>currentMemory(entry.record)&&(entry.record.recordKind!=='technical-lesson'||!entry.staleEvidence.length);
const sorted=(entries:readonly MemoryEntry[])=>[...entries].sort((a,b)=>ORDER.indexOf(a.record.recordKind)-ORDER.indexOf(b.record.recordKind)||a.record.recordId.localeCompare(b.record.recordId));

/** Proposals that wait for a human decision, and current lessons whose evidence changed. */
export function memoryInbox(entries:readonly MemoryEntry[]):{readonly pending:readonly MemoryEntry[];readonly stale:readonly MemoryEntry[]}{
  return Object.freeze({pending:Object.freeze(sorted(entries.filter(e=>['PROPOSED','UNVERIFIED'].includes(e.record.status)))),
    stale:Object.freeze(sorted(entries.filter(e=>currentMemory(e.record)&&e.staleEvidence.length)))});
}

/**
 * Bounded section for the conversation model of any Pi session in the project.
 * Only accepted decisions and active conventions and constraints: lessons are
 * loaded by relevance through the read-only tool, never all at once.
 */
export function memoryGuidance(entries:readonly MemoryEntry[],limit:number=MEMORY_PROJECTION_LIMITS.guidance):string|undefined{
  const current=sorted(entries.filter(e=>usable(e)&&e.record.recordKind!=='technical-lesson'));
  const lessons=entries.filter(e=>usable(e)&&e.record.recordKind==='technical-lesson').length;
  const pending=memoryInbox(entries).pending.length;
  if(!current.length&&!lessons)return undefined;
  const head=`Project memory (Controlled Dev). These are decisions, conventions and constraints a person accepted for this project. Follow them; if a change must depart from one, say so explicitly instead of departing silently. They are context, not permission: they grant no tools or scope.`;
  const tail=[lessons?`${lessons} technical lesson${lessons===1?'':'s'} apply to specific paths or topics: search them with the ${MEMORY_TOOL_NAME} tool before changing code in an unfamiliar area.`:'',
    pending?`${pending} proposal${pending===1?' is':'s are'} not current until a person decides (/controlled-dev memory); never present a proposal as an accepted rule.`:''].filter(Boolean);
  const lines:string[]=[];let used=head.length+tail.join(' ').length+64,omitted=0;
  for(const {record} of current){
    const line=`- ${KIND_LABEL[record.recordKind]} ${record.recordId} (${where(record)}): ${oneLine(memoryStatement(record),400)}`;
    if(used+line.length+1>limit){omitted++;continue}
    lines.push(line);used+=line.length+1;
  }
  if(omitted)tail.unshift(`${omitted} more current record${omitted===1?'':'s'} did not fit: search with ${MEMORY_TOOL_NAME}.`);
  return [head,...lines,...tail].join('\n');
}

export interface MemorySearch {
  /** Words to look for in titles and content. */
  readonly query?:string;
  /** Files or directories the work concerns. */
  readonly paths?:readonly string[];
  /** Also list proposals, clearly marked as not current. */
  readonly includeProposals?:boolean;
}
/** Deterministic search for the read-only tool. Current records first; proposals only on request. */
export function searchProjectMemory(entries:readonly MemoryEntry[],search:MemorySearch,limit:number=MEMORY_PROJECTION_LIMITS.search):string{
  const words=(search.query??'').toLocaleLowerCase('en').split(/[^\p{L}\p{N}_.-]+/u).filter(w=>w.length>2);
  const paths=(search.paths??[]).map(p=>p.replace(/^\.\/+/,'').replace(/\/+$/,'')).filter(Boolean);
  const haystack=(record:ProjectMemoryRecord)=>[record.title,JSON.stringify(record.content)].join(' ').toLocaleLowerCase('en');
  const lessonTerms=(record:ProjectMemoryRecord)=>record.recordKind==='technical-lesson'?(record.content as TechnicalLessonContent).loadWhen:undefined;
  const score=(entry:MemoryEntry)=>{
    const r=entry.record,text=haystack(r),when=lessonTerms(r);
    let s=words.filter(w=>text.includes(w)).length;
    if(paths.length){
      if(r.scope.kind!=='repository'&&!scopeMatches(r.scope,paths))return -1;
      if(r.scope.kind!=='repository')s+=2;
      if(when?.paths.some(p=>paths.some(f=>f===p||f.startsWith(p+'/')||p.startsWith(f+'/'))))s+=3;
    }
    if(when?.terms.some(t=>words.some(w=>t.toLocaleLowerCase('en').includes(w))))s+=2;
    return words.length&&!s&&!paths.length?-1:s;
  };
  const candidates=entries.filter(e=>usable(e)||(search.includeProposals&&['PROPOSED','UNVERIFIED'].includes(e.record.status)))
    .map(entry=>({entry,score:score(entry)})).filter(v=>v.score>=0)
    .sort((a,b)=>Number(usable(b.entry))-Number(usable(a.entry))||b.score-a.score||a.entry.record.recordId.localeCompare(b.entry.record.recordId));
  if(!candidates.length)return entries.length?"No matching project memory. Absence of a record is not a rule: decide from the code and the request."
    :"This project has no memory records yet.";
  const blocks:string[]=[];let used=0,omitted=0;
  for(const {entry} of candidates.slice(0,MEMORY_PROJECTION_LIMITS.results)){
    const r=entry.record,status=usable(entry)?"current":r.status==='UNVERIFIED'?"proposal, not verified — not a rule":"proposal — not a rule";
    const block=`## ${KIND_LABEL[r.recordKind]} ${r.recordId} — ${r.title}\nStatus: ${status}. Applies to: ${where(r)}.\n${memoryPresentation(r)}`;
    if(used+block.length>limit){omitted++;continue}
    blocks.push(block);used+=block.length;
  }
  omitted+=Math.max(0,candidates.length-MEMORY_PROJECTION_LIMITS.results);
  return [...blocks,...(omitted?[`${omitted} more matching record${omitted===1?'':'s'} not shown: narrow the query or the paths.`]:[])].join('\n\n');
}

/**
 * AGENTS.md projection of current memory for any coding agent. Generated from
 * structured records; editing it changes nothing. Stale lessons and proposals
 * are left out, so the file never states more than a person accepted.
 */
export function memoryAgentsMarkdown(entries:readonly MemoryEntry[]):string{
  const current=sorted(entries.filter(usable));
  const section=(kind:MemoryKind,title:string)=>{
    const items=current.filter(e=>e.record.recordKind===kind).map(({record})=>{
      const lesson=record.recordKind==='technical-lesson'?record.content as TechnicalLessonContent:undefined;
      const when=lesson?[...lesson.loadWhen.paths.map(p=>`\`${p}\``),...lesson.loadWhen.terms].join(', '):'';
      return `- **${record.title}** (${where(record)}): ${oneLine(memoryStatement(record),600)}${when?` Relevant for: ${when}.`:''} <!-- ${record.recordId}@${record.revision} -->`;
    });
    return items.length?[`## ${title}`,'',...items,''].join('\n'):'';
  };
  const body=[section('technical-constraint',"Constraints"),section('software-adr',"Architecture decisions"),section('project-convention',"Conventions"),section('technical-lesson',"Lessons")].filter(Boolean).join('\n');
  const text=`# Project memory\n\nGenerated by Controlled Dev from records a person accepted. Do not edit: regenerate it with /controlled-dev memory. Follow these rules; when a change must depart from one, say so explicitly.\n\n${body||"No current records yet.\n"}`;
  return text.length>MEMORY_PROJECTION_LIMITS.agents?text.slice(0,MEMORY_PROJECTION_LIMITS.agents-64)+"\n\n(Truncated: see /controlled-dev memory.)\n":text;
}
