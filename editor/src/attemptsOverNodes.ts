// Attempts over nodes (doer p1, docs/execution-methods.md): how a run was really
// carried, read from its history alone. One row per attempt — why it began, how
// it ended — with the nodes it started and completed, the seconds between, and
// each --as-guided and passed reminder the record holds. Node reports made
// outside any attempt (a person, WFE itself) are a row of their own.
import type { AttemptChanges, AttemptHead, RunRecord } from '../shared/run.ts'
import { h, when } from './dom.ts'

type Entry = RunRecord['history'][number] & { attempt?: string; node?: string | null; passed?: string[]; asGuided?: { seconds: number }; outcome?: unknown; detail?: string; reason?: string; given?: { node: string; moment: string }[]; heads?: AttemptHead[]; changes?: AttemptChanges; handover?: string }
interface NodeRow { node: string; started?: string; completed?: string; waited?: string; failed?: string; cancelled?: string; asGuided?: number; passed: string[]; checked: boolean; handover?: string }
// begunFor (doer p2): the node the system began the attempt for (null: none; absent: scope run). heads/to: its commit range.
interface AttemptRow { id: string | null; reason: string; began?: string; ended?: string; outcome?: string; detail?: string; hold?: string; nodes: Map<string, NodeRow>; passed: string[]; begunFor?: string | null; heads?: AttemptHead[]; to?: AttemptHead[]; changes?: AttemptChanges }

const secs = (a?: string, b?: string) => a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 1000) : null
const dur = (s: number | null) => s === null ? '' : s < 120 ? `${s} s` : s < 7200 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`

export function attemptRows(rec: RunRecord): AttemptRow[] {
  const rows: AttemptRow[] = []
  const byId = new Map<string, AttemptRow>()
  const outside: AttemptRow = { id: null, reason: 'outside any attempt (a person, WFE, an earlier executor)', nodes: new Map(), passed: [] }
  // An entry without an attempt id, made by the run's own executor while an attempt was open (node.cancel
  // carries none), is that attempt's; anything else without one is outside (run-008: its agent's cancels).
  let open: AttemptRow | null = null
  const rowOf = (e: Entry): AttemptRow => (e.attempt && byId.get(e.attempt)) || (!e.attempt && open && e.by === rec.executor.name ? open : null) || outside
  const nodeOf = (r: AttemptRow, n: string) => { let x = r.nodes.get(n); if (!x) { x = { node: n, passed: [], checked: false }; r.nodes.set(n, x) } return x }
  for (const raw of rec.history) {
    const e = raw as Entry
    if (e.op === 'attempt.begin' && e.attempt) {
      const r: AttemptRow = { id: e.attempt, reason: e.reason ?? '', began: e.at, nodes: new Map(), passed: [], ...(e.node !== undefined ? { begunFor: e.node } : {}), ...(e.heads?.length ? { heads: e.heads } : {}) }
      const prev = rows.filter(x => x.id).at(-1)
      if (prev?.heads && e.heads?.length) prev.to = e.heads
      byId.set(e.attempt, r); rows.push(r); open = r; continue
    }
    if (e.op === 'attempt.end' && e.attempt) {
      const r = byId.get(e.attempt)
      if (r === open) open = null
      if (r) { r.ended = e.at; r.outcome = String(e.outcome ?? ''); r.detail = e.detail; if (e.changes) r.changes = e.changes; const hold = (e.change as { hold?: [unknown, unknown] } | undefined)?.hold?.[1]; if (hold) r.hold = String(hold) }
      continue
    }
    if (e.op === 'node.given' && e.given) { for (const g of e.given) if (g.moment === 'complete-check') nodeOf(rowOf(e), g.node).checked = true; continue }
    const r = rowOf(e)
    if (e.passed?.length) r.passed.push(...e.passed)
    if (!e.node || !e.op.startsWith('node.')) continue
    const n = nodeOf(r, e.node)
    if (e.op === 'node.start') n.started ??= e.at
    else if (e.op === 'node.complete') { n.completed = e.at; if (e.asGuided) n.asGuided = e.asGuided.seconds; if (e.passed?.length) n.passed.push(...e.passed); if (e.handover) n.handover = e.handover }
    else if (e.op === 'node.wait') n.waited ??= e.at
    else if (e.op === 'node.fail') n.failed = e.at
    else if (e.op === 'node.cancel') n.cancelled = e.at
  }
  if (outside.nodes.size || outside.passed.length) rows.push(outside)
  return rows
}

// The seconds the attempt's completions took from the first to the last, when there were several.
function burst(r: AttemptRow): string | null {
  const done = [...r.nodes.values()].map(n => n.completed).filter((x): x is string => !!x).sort()
  if (done.length < 3) return null
  const span = secs(done[0], done[done.length - 1])!
  const attemptSpan = secs(r.began, r.ended ?? undefined)
  return span < 120 || (attemptSpan && span < attemptSpan / 10) ? `${done.length} completions within ${dur(span)}` : null
}

// `adherence` (doer p3): the summary line of agdev core run adherence, from the run's execution view.
export function attemptsOverNodes(rec: RunRecord, label: (id: string) => string, adherence?: string): HTMLElement {
  const rows = attemptRows(rec)
  const m = rec.definition.method
  const head = h('div', h('p.muted.small', m ? `Method ${m.id} (${m.title}${m.scope === 'node' ? `, session ${m.session ?? 'fresh'}` : ''}), frozen at creation. ` : 'Created before execution methods were recorded: carried by builtin. ',
    m?.scope === 'node' ? 'Each attempt was begun by the system for one node; its row says which, what it changed in the copy and its commits. ' : '',
    'Each row is an attempt; its nodes are those it started or completed, with the seconds between. A completion that came too soon and was asked once shows as-guided; a reminder passed with --yes shows its code.'),
    adherence ? h('p.small.aon-adherence', { title: 'agdev core run adherence <run>: refusals by code, untouched or left-running ends, changes outside the run folder where the node has none, tool calls after the node\'s completion, completions under 2 s, talks completed unasked; then the cost' }, h('strong', 'Adherence: '), adherence) : null)
  if (!rows.length) return h('section.attempts-over-nodes', h('h3', 'Attempts over nodes'), head, h('p.muted.small', 'No attempt has begun.'))
  const body = rows.map((r, i) => {
    const nodes = [...r.nodes.values()]
    const b = burst(r)
    return h('tr',
      h('td.small', r.id ? h('span', h('strong', `#${i + 1}`), ' ', h('code', r.id)) : h('em', 'outside'), r.began ? h('div.muted', when(r.began)) : null),
      h('td.small', r.reason || '—', r.begunFor !== undefined ? h('div', 'begun for ', r.begunFor ? h('strong', label(r.begunFor)) : h('em', 'no node'), ' (by the system)') : null),
      h('td.small', r.id ? (r.ended ? h('span', h('strong', r.outcome ?? ''), r.hold ? ` → hold ${r.hold}` : '', r.detail ? h('div.muted', r.detail.slice(0, 160)) : null, h('div.muted', dur(secs(r.began, r.ended)))) : h('span.chip', 'open')) : '—'),
      h('td.small', nodes.length ? h('ul.aon-nodes', ...nodes.map(n => h('li',
        h('span', label(n.node)),
        n.started ? ` · started ${new Date(n.started).toLocaleTimeString()}` : '',
        n.completed ? ` · completed${n.started ? ` after ${dur(secs(n.started, n.completed))}` : ` ${new Date(n.completed).toLocaleTimeString()} (started elsewhere)`}` : n.cancelled ? ` · cancelled ${new Date(n.cancelled).toLocaleTimeString()}` : n.failed ? ' · failed' : n.waited ? ' · waiting' : ' · not completed here',
        n.checked ? h('span.chip.warn.tiny', { title: 'The completion came too soon and the node\'s brief was given once' }, 'asked') : null,
        n.asGuided !== undefined ? h('span.chip.warn.tiny', { title: `Completed with --as-guided, ${n.asGuided} s after its start` }, 'as-guided') : null,
        ...[...new Set(n.passed)].map(c => h('span.chip.warn.tiny', { title: 'A reminder passed with --yes' }, `--yes ${c}`)),
        r.begunFor && n.node !== r.begunFor && n.node !== `_report.${r.begunFor}` ? h('span.chip.warn.tiny', { title: 'Not the node this attempt was begun for' }, 'outside its node') : null,
        n.handover ? h('div.muted', 'hand-over: ', n.handover.slice(0, 240)) : null))) : h('span.muted', 'no node'),
        r.changes ? h('div.small', { title: r.changes.sample.join('\n') }, r.changes.outside ? h('strong', `changed ${r.changes.outside} path${r.changes.outside === 1 ? '' : 's'} outside the run folder`) : 'changed nothing outside the run folder', r.changes.sample.length ? ` (${r.changes.sample.slice(0, 4).join(', ')}${r.changes.outside > 4 ? ', …' : ''})` : '') : null,
        (() => { const moved = (r.heads ?? []).filter(x => r.to?.find(y => y.path === x.path)?.commit !== x.commit); return moved.length ? h('div.muted.small', 'commits: ', moved.map(x => `${x.path === '.' ? '' : `${x.path} `}${x.commit.slice(0, 10)}..${r.to?.find(y => y.path === x.path)?.commit.slice(0, 10) ?? 'head'}`).join('; ')) : null })(),
        b ? h('div.aon-burst.small', b) : null,
        [...new Set(r.passed)].filter(c => !nodes.some(n => n.passed.includes(c))).map(c => h('span.chip.warn.tiny', { title: 'A reminder passed with --yes' }, `--yes ${c}`))))
  })
  return h('section.attempts-over-nodes', h('h3', 'Attempts over nodes'), head,
    h('div.u-scroll', h('table.u-table.aon-table', h('thead', h('tr', h('th', 'Attempt'), h('th', 'Why it began'), h('th', 'How it ended'), h('th', 'Nodes'))), h('tbody', ...body))))
}
