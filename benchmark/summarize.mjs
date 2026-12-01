#!/usr/bin/env node
// Summarize benchmark runs per arm and per task category. See benchmark/README.md.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Minimal RFC 4180 parser: quoted fields, doubled quotes, commas and newlines in quotes. */
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(field); field = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += char;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const [header, ...body] = rows.filter(r => r.some(value => value.trim() !== ''));
  if (!header) return [];
  return body.map(values => Object.fromEntries(header.map((name, index) => [name.trim(), (values[index] ?? '').trim()])));
}

const number = value => value === '' || value === undefined ? undefined : Number(value);
function median(values) {
  const sorted = values.filter(value => Number.isFinite(value)).sort((a, b) => a - b);
  if (!sorted.length) return undefined;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
const rate = (part, whole) => whole ? part / whole : undefined;

/** Aggregate runs into one summary per (category, arm), category 'all' included. */
export function summarize(results, tasks) {
  const categoryOf = new Map(tasks.map(task => [task.task_id, task.category || 'uncategorized']));
  const groups = new Map();
  for (const run of results) {
    for (const category of ['all', categoryOf.get(run.task_id) ?? 'uncategorized']) {
      const key = `${category}\u0000${run.arm}`;
      if (!groups.has(key)) groups.set(key, { category, arm: run.arm, runs: [] });
      groups.get(key).runs.push(run);
    }
  }
  return [...groups.values()]
    .sort((a, b) => (a.category === 'all' ? -1 : b.category === 'all' ? 1 : a.category.localeCompare(b.category)) || a.arm.localeCompare(b.arm))
    .map(({ category, arm, runs }) => {
      const interrupted = runs.filter(run => run.interrupted === 'yes');
      return {
        category, arm, runs: runs.length,
        acceptedRate: rate(runs.filter(run => run.outcome === 'accepted').length, runs.length),
        humanMinutes: median(runs.map(run => number(run.human_minutes))),
        interventions: median(runs.map(run => number(run.interventions))),
        wallMinutes: median(runs.map(run => number(run.wall_minutes))),
        costUsd: median(runs.map(run => number(run.cost_usd))),
        outOfScopeFiles: runs.reduce((total, run) => total + (number(run.out_of_scope_files) ?? 0), 0),
        debugIterations: median(runs.map(run => number(run.debug_iterations))),
        recoveryRate: rate(interrupted.filter(run => run.recovered === 'yes').length, interrupted.length),
      };
    });
}

export function formatSummary(rows) {
  const show = (value, digits = 1) => value === undefined ? '—' : Number.isInteger(value) ? String(value) : value.toFixed(digits);
  const percent = value => value === undefined ? '—' : `${Math.round(value * 100)}%`;
  const header = ['category', 'arm', 'runs', 'accepted', 'human min', 'interventions', 'wall min', 'cost $', 'out of scope', 'debug iter', 'recovered'];
  const lines = rows.map(row => [row.category, row.arm, String(row.runs), percent(row.acceptedRate), show(row.humanMinutes),
    show(row.interventions), show(row.wallMinutes), show(row.costUsd, 2), String(row.outOfScopeFiles), show(row.debugIterations), percent(row.recoveryRate)]);
  const widths = header.map((name, index) => Math.max(name.length, ...lines.map(line => line[index].length)));
  const render = line => line.map((value, index) => value.padEnd(widths[index])).join('  ').trimEnd();
  return [render(header), render(widths.map(width => '-'.repeat(width))), ...lines.map(render)].join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [resultsPath = 'benchmark/results.csv', tasksPath = 'benchmark/tasks.csv'] = process.argv.slice(2);
  const results = parseCsv(readFileSync(resultsPath, 'utf8'));
  if (!results.length) { console.log(`No runs recorded in ${resultsPath}.`); process.exit(0); }
  console.log(formatSummary(summarize(results, parseCsv(readFileSync(tasksPath, 'utf8')))));
}
