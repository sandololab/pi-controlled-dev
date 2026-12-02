/**
 * Initial import of existing architecture decision records (ADRs) as Project
 * Memory proposals. Only Git-tracked Markdown is read; nothing becomes current
 * without the usual human decision, and each proposal cites the exact source
 * file by digest, so a later change to the file marks the evidence stale.
 */
import { spawnSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { Buffer } from 'node:buffer';
import { hashBytes } from './contracts.js';
import { validateMemoryProposal } from './project-memory.js';
import type { ProjectMemoryProposal } from './project-memory.js';
import type { MemoryEntry } from './project-memory-repository.js';

export const ADR_IMPORT_LIMITS=Object.freeze({files:64,bytes:256*1024,field:4000,items:16});
/** Conventional ADR locations: adr/, adrs/, decisions/, architecture/decisions/, at any depth. */
const ADR_PATH=/(^|\/)(adrs?|decisions|architecture[-_]decisions?)\/[^/]+\.md$/i;
const NOT_A_RECORD=/^(readme|index|template|adr-template|0000-template)\.md$/i;

export interface AdrCandidate {readonly path:string;readonly proposal:ProjectMemoryProposal}
export interface AdrSkip {readonly path:string;readonly reason:string}
export interface AdrScan {readonly found:readonly AdrCandidate[];readonly skipped:readonly AdrSkip[]}

function trackedMarkdown(repoRoot:string):string[]{
  const result=spawnSync('git',['ls-files','-z','--','*.md'],{cwd:repoRoot,encoding:'utf8',timeout:30000,killSignal:'SIGKILL',maxBuffer:16*1024*1024,shell:false});
  if(result.status!==0)throw new Error('ADR_IMPORT_GIT_UNAVAILABLE');
  return result.stdout.split('\0').filter(Boolean);
}
const clip=(text:string)=>text.length>ADR_IMPORT_LIMITS.field?text.slice(0,ADR_IMPORT_LIMITS.field-1)+'…':text;
const clean=(text:string)=>text.replace(/<!--[\s\S]*?-->/g,'').replace(/\r\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
function items(text:string):string[]{
  const bullets=text.split('\n').filter(l=>/^\s*(?:[-*+]|\d+[.)])\s+/.test(l)).map(l=>l.replace(/^\s*(?:[-*+]|\d+[.)])\s+/,'').trim()).filter(Boolean);
  const list=bullets.length?bullets:text.split(/\n\s*\n/).map(p=>p.trim()).filter(Boolean);
  return list.slice(0,ADR_IMPORT_LIMITS.items).map(clip);
}
const SECTIONS:readonly [keyof Parsed,RegExp][]=[
  ['status',/^status\b/i],['context',/context|background|problem|motivation|forces/i],
  ['alternatives',/alternative|options?\b|considered/i],['decision',/^decision\b|decision outcome|^outcome/i],
  ['rationale',/rationale|reason|justification|^why\b/i],['consequences',/consequence|implication|impact/i]];
interface Parsed {title?:string;status?:string;context?:string;decision?:string;rationale?:string;consequences?:string;alternatives?:string}
/** Common ADR shapes (Nygard, MADR): a title, then sections named by their purpose. */
export function parseAdr(markdown:string):Parsed{
  const text=clean(markdown),parsed:Parsed={};
  const title=/^#\s+(.+)$/m.exec(text)?.[1];
  if(title)parsed.title=title.replace(/^(?:ADR[-\s]?)?\d+\s*[:.\-–—]?\s*/i,'').trim()||title.trim();
  const inlineStatus=/^\s*(?:[-*+]\s+)?(?:\*\*)?status(?:\*\*)?\s*:\s*(?:\*\*)?\s*([^\n]+)$/im.exec(text)?.[1];
  if(inlineStatus)parsed.status=inlineStatus.trim();
  const parts=text.split(/^#{2,3}\s+(.+)$/m);
  for(let i=1;i<parts.length;i+=2){
    const heading=parts[i].trim(),body=(parts[i+1]??'').trim();
    const field=SECTIONS.find(([,pattern])=>pattern.test(heading))?.[0];
    if(field&&body&&parsed[field]===undefined)parsed[field]=body;
  }
  return parsed;
}
const keyFor=(path:string)=>('adr-'+basename(path).replace(/\.md$/i,'').toLowerCase().replace(/[^a-z0-9._-]+/g,'-').replace(/^-+|-+$/g,'')).slice(0,128);

/** Read tracked ADRs and build proposals. Nothing is written. */
export function scanAdrs(repoRoot:string,existing:readonly MemoryEntry[]=[]):AdrScan{
  const imported=new Set(existing.flatMap(e=>e.record.evidenceRefs.filter(r=>r.kind==='repository-source').map(r=>r.relativePath)));
  const found:AdrCandidate[]=[],skipped:AdrSkip[]=[];
  const paths=trackedMarkdown(repoRoot).filter(p=>ADR_PATH.test(p)&&!NOT_A_RECORD.test(basename(p))).sort();
  for(const path of paths){
    if(found.length>=ADR_IMPORT_LIMITS.files){skipped.push({path,reason:"over the import limit for one run"});continue}
    if(imported.has(path)){skipped.push({path,reason:"already imported"});continue}
    let raw:Uint8Array&{toString(encoding:'utf8'):string};
    try{const full=join(repoRoot,path),stat=lstatSync(full);
      if(!stat.isFile()||stat.isSymbolicLink()){skipped.push({path,reason:"not a regular file"});continue}
      if(stat.size>ADR_IMPORT_LIMITS.bytes){skipped.push({path,reason:"file too large"});continue}
      raw=readFileSync(full);}catch{skipped.push({path,reason:"unreadable"});continue}
    const adr=parseAdr(raw.toString('utf8'));
    if(adr.status&&/supersed|deprecat|reject|withdrawn|obsolete/i.test(adr.status)){skipped.push({path,reason:`status is ${adr.status.slice(0,40)}`});continue}
    if(!adr.decision){skipped.push({path,reason:"no Decision section"});continue}
    try{
      const proposal=validateMemoryProposal({recordKind:'software-adr',title:clip(adr.title??basename(path).replace(/\.md$/i,'')),scope:{kind:'repository'},
        content:{decisionKey:keyFor(path),context:clip(adr.context??`Imported from ${path}; the record has no context section.`),decision:clip(adr.decision),
          rationale:clip(adr.rationale??`Recorded in ${path}; the record has no separate rationale section.`),
          consequences:adr.consequences?items(adr.consequences):[`Not documented in ${path}.`],alternatives:adr.alternatives?items(adr.alternatives):[]},
        evidenceRefs:[{kind:'repository-source',id:`source-${hashBytes(Buffer.from(path)).slice(0,16)}`,relativePath:path,digest:hashBytes(raw)}],
        relatedTaskRefs:[],relatedRecordRefs:[]});
      found.push({path,proposal});
    }catch(error){
      const code=error instanceof Error?error.message:'';
      skipped.push({path,reason:code==='PROJECT_MEMORY_ABSOLUTE_PATH'?"contains absolute paths, which memory cannot store":"does not fit the memory format"});
    }
  }
  return Object.freeze({found:Object.freeze(found),skipped:Object.freeze(skipped)});
}
