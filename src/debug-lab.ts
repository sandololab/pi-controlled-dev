/**
 * Debug lab: observe a failing check before fixing it.
 *
 * A read-only Observer proposes temporary traces as text insertions anchored to
 * existing lines. The host applies them to a disposable copy of the candidate,
 * runs the same already-approved command there, summarizes the runtime events and
 * output, and hands the report back for another round. The candidate and the
 * project are never modified, so traces cannot reach the result. No agent gets a
 * shell: the only command executed is one the person already approved.
 */
import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { kill } from 'node:process';
import { setTimeout, clearTimeout } from 'node:timers';
import type { CommandSpec } from './contracts.js';
import { inventoryHash, inventoryTree } from './controlled-agent-runtime.js';
import { RUNTIME_EVENT_PREFIX, redactRuntimeText } from './runtime-observability.js';

/** Media type of a recorded investigation in a task store. */
export const DEBUG_INVESTIGATION_MEDIA='application/vnd.pi-controlled-dev.debug-investigation+json';
export const DEBUG_LAB_LIMITS = Object.freeze({
  rounds: 3, traces: 12, traceBytes: 2048, text: 4000,
  copyBytes: 512 * 1024 * 1024, copyEntries: 100_000,
  outputBytes: 256 * 1024, eventLines: 400, eventKinds: 40,
  report: 12 * 1024, investigation: 16 * 1024,
});

export class DebugLabError extends Error { constructor(readonly code: string) { super(code); } }
const fail = (code: string): never => { throw new DebugLabError(code); };

export interface TraceInsertion {
  readonly path: string;
  /** An existing line, compared after trimming, that occurs exactly once in the file. */
  readonly anchor: string;
  readonly position: 'before' | 'after';
  /** Code inserted verbatim; one or more complete lines. */
  readonly code: string;
  readonly purpose: string;
}
export interface ObservationProposal {
  readonly schemaVersion: 1;
  readonly phase: 'DEBUG_OBSERVATION';
  readonly requestId: string;
  readonly hypothesis: string;
  /** True when the evidence already explains the failure; then no traces are run. */
  readonly done: boolean;
  readonly diagnosis?: string;
  readonly traces: readonly TraceInsertion[];
}
export interface ObservationRound {
  readonly round: number;
  readonly hypothesis: string;
  readonly traces: readonly { readonly path: string; readonly purpose: string }[];
  readonly exitCode: number | null;
  readonly signal: string | null;
  readonly timedOut: boolean;
  readonly report: string;
}
export interface DebugInvestigation {
  readonly schemaVersion: 1;
  readonly commandId: string;
  readonly rounds: readonly ObservationRound[];
  readonly diagnosis: string | null;
  readonly concluded: boolean;
  /** Bounded text given to the person and to the fixing Developer. */
  readonly text: string;
}

/** Structured output the Observer must return. */
export const OBSERVATION_OUTPUT_SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: {
    schemaVersion: { const: 1 }, phase: { const: 'DEBUG_OBSERVATION' },
    requestId: { type: 'string', minLength: 1, maxLength: 128 },
    hypothesis: { type: 'string', minLength: 1, maxLength: DEBUG_LAB_LIMITS.text, description: 'What you think causes the failure and what the next observation should confirm or refute.' },
    done: { type: 'boolean', description: 'true only when the evidence already explains the failure; then give diagnosis and no traces.' },
    diagnosis: { type: 'string', minLength: 1, maxLength: DEBUG_LAB_LIMITS.text, description: 'Required when done: the cause, the evidence that shows it, and the minimal fix, saying whether it lies within the editable paths.' },
    traces: {
      type: 'array', maxItems: DEBUG_LAB_LIMITS.traces,
      items: {
        type: 'object', additionalProperties: false,
        properties: {
          path: { type: 'string', minLength: 1, maxLength: 4096, description: 'Repository-relative path of an existing file.' },
          anchor: { type: 'string', minLength: 1, maxLength: 1000, description: 'An existing line of that file, copied exactly; it must occur once.' },
          position: { enum: ['before', 'after'] },
          code: { type: 'string', minLength: 1, maxLength: DEBUG_LAB_LIMITS.traceBytes, description: 'Complete lines to insert. Emit observations as one JSON object per line prefixed with CONTROLLED_RUNTIME_EVENT on stdout or stderr.' },
          purpose: { type: 'string', minLength: 1, maxLength: 500 },
        },
        required: ['path', 'anchor', 'position', 'code', 'purpose'],
      },
    },
  },
  required: ['schemaVersion', 'phase', 'requestId', 'hypothesis', 'done', 'traces'],
} as const;

const SAFE_PATH = /^(?![A-Za-z]:)(?!\.{1,2}(?:\/|$))(?!.*\/\.{1,2}(?:\/|$))[^/\\\u0000]+(?:\/[^/\\\u0000]+)*$/;
const text = (value: unknown, max: number) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;

/** Path inside the copy root; never .git, never through a symlink. */
function insideFile(root: string, path: string): string {
  if (!SAFE_PATH.test(path) || path.split('/')[0] === '.git') fail('DEBUG_TRACE_PATH_INVALID');
  let current = root;
  for (const part of path.split('/')) {
    current = join(current, part);
    if (!existsSync(current)) fail('DEBUG_TRACE_FILE_MISSING');
    if (lstatSync(current).isSymbolicLink()) fail('DEBUG_TRACE_PATH_INVALID');
  }
  if (!lstatSync(current).isFile()) fail('DEBUG_TRACE_FILE_MISSING');
  const full = resolve(current);
  if (!(full + sep).startsWith(resolve(root) + sep) && full !== resolve(root)) fail('DEBUG_TRACE_PATH_INVALID');
  return full;
}

function anchorIndex(lines: readonly string[], anchor: string): number {
  const wanted = anchor.trim(), found = lines.flatMap((line, index) => line.trim() === wanted ? [index] : []);
  if (found.length !== 1) fail(found.length ? 'DEBUG_TRACE_ANCHOR_AMBIGUOUS' : 'DEBUG_TRACE_ANCHOR_MISSING');
  return found[0]!;
}

/** Validate an Observer proposal against the files it would instrument. */
export function validateObservationProposal(value: unknown, requestId: string, sourceRoot: string): ObservationProposal {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('DEBUG_OBSERVATION_INVALID');
  const v = value as Record<string, unknown>;
  const keys = ['schemaVersion', 'phase', 'requestId', 'hypothesis', 'done', 'diagnosis', 'traces'];
  if (Object.keys(v).some(key => !keys.includes(key)) || v.schemaVersion !== 1 || v.phase !== 'DEBUG_OBSERVATION'
    || v.requestId !== requestId || !text(v.hypothesis, DEBUG_LAB_LIMITS.text) || typeof v.done !== 'boolean'
    || !Array.isArray(v.traces) || v.traces.length > DEBUG_LAB_LIMITS.traces) fail('DEBUG_OBSERVATION_INVALID');
  const traces = v.traces as unknown[];
  if (v.done ? !text(v.diagnosis, DEBUG_LAB_LIMITS.text) || traces.length !== 0 : v.diagnosis !== undefined || traces.length === 0)
    fail('DEBUG_OBSERVATION_INVALID');
  const checked = traces.map(raw => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('DEBUG_OBSERVATION_INVALID');
    const t = raw as Record<string, unknown>;
    if (Object.keys(t).some(key => !['path', 'anchor', 'position', 'code', 'purpose'].includes(key))
      || typeof t.path !== 'string' || !text(t.anchor, 1000) || String(t.anchor).includes('\n')
      || (t.position !== 'before' && t.position !== 'after') || !text(t.purpose, 500)
      || typeof t.code !== 'string' || !t.code.trim() || Buffer.byteLength(t.code, 'utf8') > DEBUG_LAB_LIMITS.traceBytes)
      fail('DEBUG_OBSERVATION_INVALID');
    const file = insideFile(sourceRoot, t.path as string);
    anchorIndex(readFileSync(file).toString('utf8').split('\n'), t.anchor as string);
    return Object.freeze({ path: t.path as string, anchor: t.anchor as string, position: t.position as 'before' | 'after', code: t.code as string, purpose: t.purpose as string });
  });
  return Object.freeze({ schemaVersion: 1, phase: 'DEBUG_OBSERVATION', requestId, hypothesis: v.hypothesis as string, done: v.done as boolean,
    ...(v.done ? { diagnosis: v.diagnosis as string } : {}), traces: Object.freeze(checked) });
}

/** Insert traces into files under root, in order. Anchors are re-checked on the current text. */
export function applyTraces(root: string, traces: readonly TraceInsertion[]): void {
  for (const trace of traces) {
    const file = insideFile(root, trace.path), source = readFileSync(file).toString('utf8');
    const lines = source.split('\n'), index = anchorIndex(lines, trace.anchor);
    const code = trace.code.replace(/\r?\n$/, '').split('\n');
    lines.splice(trace.position === 'after' ? index + 1 : index, 0, ...code);
    writeFileSync(file, lines.join('\n'));
  }
}

/** Copy a tree for one observation, without .git, refusing oversized trees. */
export function disposableCopy(sourceRoot: string): string {
  let bytes = 0, entries = 0;
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      if (dir === sourceRoot && name === '.git') continue;
      const path = join(dir, name), stat = lstatSync(path);
      if (++entries > DEBUG_LAB_LIMITS.copyEntries) fail('DEBUG_COPY_LIMIT');
      if (stat.isDirectory()) walk(path); else bytes += stat.size;
      if (bytes > DEBUG_LAB_LIMITS.copyBytes) fail('DEBUG_COPY_LIMIT');
    }
  };
  walk(sourceRoot);
  const target = join(mkdtempSync(join(tmpdir(), 'controlled-dev-observation-')), 'work');
  cpSync(sourceRoot, target, { recursive: true, verbatimSymlinks: true, errorOnExist: true, force: false,
    filter: source => relative(sourceRoot, source).split(sep)[0] !== '.git' });
  return target;
}

export interface ObservationRun {
  readonly exitCode: number | null; readonly signal: string | null; readonly timedOut: boolean;
  readonly stdout: string; readonly stderr: string; readonly truncated: boolean;
}

/** Run an approved command without a shell; keep only the tail of each stream. */
export function runObservationCommand(command: CommandSpec, cwd: string): Promise<ObservationRun> {
  return new Promise((resolveRun, rejectRun) => {
    const child = spawn(command.executable, [...command.argv], { cwd, shell: false, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const streams = { stdout: [] as Uint8Array[], stderr: [] as Uint8Array[] }, sizes = { stdout: 0, stderr: 0 };
    let truncated = false, timedOut = false, settled = false;
    const collect = (name: 'stdout' | 'stderr') => (chunk: Uint8Array) => {
      streams[name].push(chunk); sizes[name] += chunk.byteLength;
      while (sizes[name] > DEBUG_LAB_LIMITS.outputBytes && streams[name].length > 1) { sizes[name] -= streams[name].shift()!.byteLength; truncated = true; }
    };
    child.stdout?.on('data', collect('stdout')); child.stderr?.on('data', collect('stderr'));
    const stop = () => { try { if (child.pid) kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ } };
    const timer = setTimeout(() => { timedOut = true; stop(); }, command.timeoutMs);
    child.once('error', error => { if (settled) return; settled = true; clearTimeout(timer); rejectRun(new DebugLabError(error.code === 'ENOENT' ? 'DEBUG_COMMAND_UNAVAILABLE' : 'DEBUG_COMMAND_FAILED')); });
    child.once('close', (exitCode, signal) => {
      if (settled) return; settled = true; clearTimeout(timer); stop();
      const decode = (parts: Uint8Array[]) => {
        const all = new Uint8Array(parts.reduce((total, part) => total + part.byteLength, 0));
        let offset = 0; for (const part of parts) { all.set(part, offset); offset += part.byteLength; }
        return redactRuntimeText(Buffer.from(all).toString('utf8')).text;
      };
      resolveRun({ exitCode, signal, timedOut, stdout: decode(streams.stdout), stderr: decode(streams.stderr), truncated });
    });
  });
}

type Scalar = string | number | boolean | null;
const SENSITIVE = /(?:api[_-]?key|auth(?:orization)?|password|secret|token|credential|private[_-]?key|cookie)/i;
function flat(value: unknown): Record<string, Scalar> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const out: Record<string, Scalar> = {};
  for (const [key, item] of Object.entries(value).slice(0, 12)) {
    if (SENSITIVE.test(key)) { out[key] = '[REDACTED]'; continue; }
    if (item === null || typeof item === 'boolean' || typeof item === 'number' && Number.isFinite(item)) out[key] = item as Scalar;
    else if (typeof item === 'string') out[key] = redactRuntimeText(item.slice(0, 200)).text;
    else out[key] = JSON.stringify(item)?.slice(0, 200) ?? null;
  }
  return out;
}
const show = (values: Record<string, Scalar> | undefined) => Object.entries(values ?? {}).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(', ');

/** Aggregate CONTROLLED_RUNTIME_EVENT lines: per kind, count with first and last values. */
export function summarizeObservationEvents(stdout: string, stderr: string): { readonly lines: readonly string[]; readonly events: number; readonly invalid: number } {
  const kinds = new Map<string, { count: number; first: string; last: string }>();
  let events = 0, invalid = 0;
  const raw = [...stdout.split('\n'), ...stderr.split('\n')].filter(line => line.startsWith(RUNTIME_EVENT_PREFIX)).slice(0, DEBUG_LAB_LIMITS.eventLines);
  for (const line of raw) {
    let value: Record<string, unknown>;
    try { value = JSON.parse(line.slice(RUNTIME_EVENT_PREFIX.length)); } catch { invalid++; continue; }
    if (!value || typeof value !== 'object') { invalid++; continue; }
    events++;
    const key = [value.severity, value.source, value.eventType].map(part => typeof part === 'string' ? part.slice(0, 64) : '?').join(' ');
    const detail = [typeof value.message === 'string' ? redactRuntimeText(value.message.slice(0, 200)).text : '', show(flat(value.data)), show(flat(value.metrics))]
      .filter(Boolean).join(' | ');
    const entry = kinds.get(key);
    if (entry) { entry.count++; entry.last = detail; }
    else if (kinds.size < DEBUG_LAB_LIMITS.eventKinds) kinds.set(key, { count: 1, first: detail, last: detail });
  }
  const lines = [...kinds].map(([key, { count, first, last }]) =>
    count === 1 ? `[${key}] ${first}` : `[${key}] ×${count}; first: ${first || '—'}; last: ${last || '—'}`);
  return Object.freeze({ lines: Object.freeze(lines), events, invalid });
}

const tail = (value: string, max: number) => {
  const clean = value.split('\n').filter(line => !line.startsWith(RUNTIME_EVENT_PREFIX)).join('\n').trimEnd();
  return clean.length <= max ? clean : `… earlier output omitted …\n${clean.slice(clean.length - max)}`;
};
const bound = (value: string, max: number) => value.length <= max ? value : `${value.slice(0, max - 40)}\n… truncated to the size limit …`;

export function formatObservationReport(round: number, proposal: ObservationProposal, run: ObservationRun): string {
  const summary = summarizeObservationEvents(run.stdout, run.stderr);
  return bound([
    `Observation ${round}. Hypothesis: ${proposal.hypothesis}`,
    `Traces: ${proposal.traces.map(t => `${t.path} (${t.purpose})`).join('; ')}`,
    `Result: exit code ${run.exitCode ?? 'none'}${run.signal ? `, signal ${run.signal}` : ''}${run.timedOut ? ', TIMED OUT' : ''}${run.truncated ? ', output truncated' : ''}.`,
    `Runtime events: ${summary.events}${summary.invalid ? ` (${summary.invalid} unreadable lines)` : ''}.`,
    ...summary.lines,
    `--- stderr (tail) ---\n${tail(run.stderr, 2500) || '(empty)'}`,
    `--- stdout (tail) ---\n${tail(run.stdout, 2500) || '(empty)'}`,
  ].join('\n'), DEBUG_LAB_LIMITS.report);
}

export interface ObserverRequest {
  readonly requestId: string;
  readonly sourceRoot: string;
  readonly objective: string;
  readonly command: CommandSpec;
  readonly failureEvidence: string;
  readonly allowedPaths: readonly string[];
  readonly previous: readonly ObservationRound[];
  readonly roundsLeft: number;
}
/** The Observer reads sourceRoot only and answers with a proposal. */
export interface ObservationAgent { observe(request: ObserverRequest): Promise<unknown>; }

export interface InvestigationInput {
  readonly agent: ObservationAgent;
  readonly sourceRoot: string;
  readonly objective: string;
  readonly command: CommandSpec;
  readonly failureEvidence: string;
  readonly allowedPaths: readonly string[];
  readonly maxRounds?: number;
  readonly onProgress?: (status: string) => void;
}

/** Observe until the Observer concludes or the round budget ends. sourceRoot must not change. */
export async function investigateFailure(input: InvestigationInput): Promise<DebugInvestigation> {
  const maxRounds = Math.max(1, Math.min(input.maxRounds ?? DEBUG_LAB_LIMITS.rounds, 6));
  const before = inventoryHash(inventoryTree(input.sourceRoot));
  const rounds: ObservationRound[] = [];
  let diagnosis: string | null = null, lastHypothesis = '';
  try {
    for (let round = 1; round <= maxRounds + 1; round++) {
      const requestId = `observation-${round}-${Date.now().toString(36)}`;
      input.onProgress?.(round > maxRounds ? 'Status: Asking the Observer for a diagnosis' : `Status: Planning observation ${round} of ${maxRounds}`);
      const raw = await input.agent.observe({ requestId, sourceRoot: input.sourceRoot, objective: input.objective, command: input.command,
        failureEvidence: input.failureEvidence, allowedPaths: input.allowedPaths, previous: rounds, roundsLeft: maxRounds - rounds.length });
      const proposal = validateObservationProposal(raw, requestId, input.sourceRoot);
      lastHypothesis = proposal.hypothesis;
      if (proposal.done) { diagnosis = proposal.diagnosis!; break; }
      if (round > maxRounds) break;
      input.onProgress?.(`Status: Running observation ${round} of ${maxRounds} on a disposable copy`);
      const copy = disposableCopy(input.sourceRoot);
      try {
        applyTraces(copy, proposal.traces);
        const run = await runObservationCommand(input.command, copy);
        rounds.push(Object.freeze({ round, hypothesis: proposal.hypothesis, traces: Object.freeze(proposal.traces.map(t => Object.freeze({ path: t.path, purpose: t.purpose }))),
          exitCode: run.exitCode, signal: run.signal, timedOut: run.timedOut, report: formatObservationReport(round, proposal, run) }));
      } finally { rmSync(resolve(copy, '..'), { recursive: true, force: true }); }
    }
  } finally {
    if (inventoryHash(inventoryTree(input.sourceRoot)) !== before) fail('DEBUG_SOURCE_CHANGED');
  }
  return Object.freeze({ schemaVersion: 1, commandId: input.command.id, rounds: Object.freeze(rounds), diagnosis, concluded: diagnosis !== null,
    text: investigationText(rounds, diagnosis, lastHypothesis) });
}

export function investigationText(rounds: readonly ObservationRound[], diagnosis: string | null, lastHypothesis: string): string {
  const head = diagnosis
    ? `Investigation concluded after ${rounds.length} observation${rounds.length === 1 ? '' : 's'}.\nDiagnosis: ${diagnosis}`
    : `Investigation did not reach a diagnosis after ${rounds.length} observation${rounds.length === 1 ? '' : 's'}.${lastHypothesis ? `\nLast hypothesis: ${lastHypothesis}` : ''}`;
  const budget = DEBUG_LAB_LIMITS.investigation - head.length - 200, reports: string[] = [];
  let used = 0;
  for (const round of [...rounds].reverse()) {
    if (used + round.report.length > budget) { reports.unshift(`… observation ${round.round} omitted for size …`); continue; }
    used += round.report.length; reports.unshift(round.report);
  }
  return bound([head, ...reports].join('\n\n'), DEBUG_LAB_LIMITS.investigation);
}

/** Split a command line typed by a person into argv, without a shell: whitespace
 * separates arguments, single and double quotes group, backslash escapes outside
 * single quotes. Shell operators are rejected rather than interpreted. */
export function splitCommandLine(line: string): string[] {
  const args: string[] = []; let current = '', quote: '"' | "'" | undefined, started = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i]!;
    if (quote) {
      if (char === quote) quote = undefined;
      else if (char === '\\' && quote === '"' && i + 1 < line.length) current += line[++i];
      else current += char;
    } else if (char === '"' || char === "'") { quote = char; started = true; }
    else if (char === '\\' && i + 1 < line.length) { current += line[++i]; started = true; }
    else if (/\s/.test(char)) { if (started) { args.push(current); current = ''; started = false; } }
    else if ('|&;<>`$'.includes(char)) fail('DEBUG_COMMAND_SHELL_SYNTAX');
    else { current += char; started = true; }
  }
  if (quote) fail('DEBUG_COMMAND_UNTERMINATED_QUOTE');
  if (started) args.push(current);
  if (!args.length) fail('DEBUG_COMMAND_EMPTY');
  return args;
}

/** Report of a run without traces: the starting evidence for an investigation. */
export function formatBaselineReport(symptom: string, run: ObservationRun): string {
  const summary = summarizeObservationEvents(run.stdout, run.stderr);
  return bound([
    `Reported symptom: ${symptom}`,
    `Check run without traces: exit code ${run.exitCode ?? 'none'}${run.signal ? `, signal ${run.signal}` : ''}${run.timedOut ? ', TIMED OUT' : ''}.`,
    ...(summary.events ? [`Runtime events: ${summary.events}.`, ...summary.lines] : []),
    `--- stderr (tail) ---\n${tail(run.stderr, 3000) || '(empty)'}`,
    `--- stdout (tail) ---\n${tail(run.stdout, 3000) || '(empty)'}`,
  ].join('\n'), DEBUG_LAB_LIMITS.report);
}
