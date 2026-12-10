// Where a project runs and what keeps running for it (bette_gui p1): the
// project's default execution node and its project services (docs/services.md),
// at the top of the project page in both display modes. Simple shows the node,
// each service's state and its link; Detail adds the commits, the process and
// where the node keeps the checkout and the log.
//
// One element for both modes (displayMode.ts): parts are `.d-only`/`.s-only`.
// Services are not in the project's event stream, so the band reads
// `GET api/services?project=` itself, every 20 s while the page is shown.
import type { ServiceStatus, ServicesView, ServiceView, TrialServiceView } from '../shared/services.ts'
import type { WorkflowSummary } from '../shared/api.ts'
import { api } from './api.ts'
import { h } from './dom.ts'
import { icon } from './icons.ts'
import { ago } from './runCommon.ts'
import { workbenchHref } from './site.ts'

const REFRESH_MS = 20_000

// What a person reads for each status, and its tone.
export const SERVICE_STATUS: Record<ServiceStatus, { label: string; tone: 'ok' | 'warn' | 'error' | 'muted' }> = {
  running: { label: 'Running', tone: 'ok' },
  behind: { label: 'Running an older commit', tone: 'warn' },
  starting: { label: 'Starting', tone: 'warn' },
  unhealthy: { label: 'Not answering', tone: 'error' },
  failed: { label: 'Failed', tone: 'error' },
  stopped: { label: 'Stopped', tone: 'muted' },
  'not-reported': { label: 'Not reported yet', tone: 'warn' },
  'node-silent': { label: 'Its node does not report', tone: 'warn' },
  undeclared: { label: 'No longer declared — being stopped', tone: 'muted' },
}

const short = (c?: string | null) => (c ? c.slice(0, 7) : '?')
const until = (iso: string) => { const m = Math.round((Date.parse(iso) - Date.now()) / 60_000); return m <= 0 ? 'ending now' : m < 90 ? `ends in ${m} min` : `ends in ${Math.round(m / 60)} h` }

// A trial of a service (service_needs p2, docs/services.md "Trials"): a run's commit running beside the live one,
// on a port the cluster gave. Listed under its service on the project's page, and on its run's page (`onRun`).
export function trialRow(t: TrialServiceView, o: { onRun?: boolean } = {}): HTMLElement {
  const st = SERVICE_STATUS[t.status]
  const label = t.status === 'not-reported' ? 'Starting at its node\'s next look' : t.status === 'behind' ? 'Moving to the run\'s newer commit' : st.label
  const runLink = h('a', { href: `#/ws/${encodeURIComponent(t.workspace)}/run/${t.ref.split('/').map(encodeURIComponent).join('/')}` }, t.ref)
  return h('li.svc-row.svc-trial', { dataset: { service: t.service, status: t.status, trial: t.id } },
    h(`span.svc-dot.${st.tone}`, { title: label }),
    h('div.svc-main',
      h('div.svc-head', o.onRun ? h('strong', t.service) : null, h('span.chip', 'Trial'), o.onRun ? null : h('span', 'of ', runLink),
        h(`span.svc-status.${st.tone}`, label), h('span.small.muted', `since ${ago(t.asked)} · ${until(t.ends)}`)),
      t.status !== 'running' && t.detail ? h(`div.small.${st.tone === 'error' ? 'error' : 'warn-text'}`, t.detail.slice(0, 400)) : null,
      h('div.small.muted.d-only', `this run's commit ${short(t.commit)} on ${t.node}${t.port ? `, port ${t.port}` : ''} · its data ${t.data === 'copy' ? 'a copy of the live service\'s' : 'empty'}, deleted with the trial${t.report?.pid ? ` · pid ${t.report.pid}` : ''}${t.secrets?.length ? ` · secrets for trials: ${t.secrets.map(x => `${x.name} (${x.set ? 'set' : 'missing'})`).join(', ')}` : ''}`)),
    t.url && (t.status === 'running' || t.status === 'behind' || t.status === 'unhealthy') ? h('a.button.svc-open', { href: t.url, target: '_blank', rel: 'noopener', title: t.url }, 'Open', icon('external', 'icon small')) : null)
}

// The trials of one run, on the run's page: hidden while the run has none.
export class TrialBand {
  readonly el = h('section.card.trial-band', { hidden: true })
  private disposed = false
  private reading = false
  private readonly timer = setInterval(() => { if (!document.hidden) void this.load() }, REFRESH_MS)
  private readonly ws: string
  private readonly ref: string
  constructor(ws: string, ref: string) { this.ws = ws; this.ref = ref; void this.load() }
  async load() {
    if (this.disposed || this.reading) return
    this.reading = true
    try {
      const mine = ((await api.services()).trials ?? []).filter(t => t.workspace === this.ws && t.ref === this.ref)
      this.el.hidden = !mine.length
      this.el.replaceChildren(...(mine.length ? [
        h('h3', 'Trial of this run\'s services', h('span.muted.small', ' — this run\'s commit, running beside the live service. It ends with the run, and its data with it.')),
        h('ul.svc-list', ...mine.map(t => trialRow(t, { onRun: true })))] : []))
    } catch { /* the next reading says */ } finally { this.reading = false }
  }
  dispose() { this.disposed = true; clearInterval(this.timer) }
}

export class PlaceBand {
  readonly el = h('section.card.place-band', { hidden: true })
  private project: string | null = null
  private view: ServicesView | null = null
  private error = ''
  private workflows: WorkflowSummary[] = []
  private elsewhereOpen = false
  private reading = false
  private disposed = false
  private readonly timer = setInterval(() => { if (!document.hidden) void this.load() }, REFRESH_MS)
  // The project the page shows (null: the workspace names none) and its
  // published workflows, which may name a node of their own.
  show(project: string | null, workflows: WorkflowSummary[]) {
    this.workflows = workflows
    if (project !== this.project) { this.project = project; this.view = null; this.error = ''; void this.load() }
    this.render()
  }

  async load() {
    if (this.disposed || this.reading || !this.project) return
    this.reading = true
    const project = this.project
    try {
      const v = await api.projectServices(project)
      if (project === this.project) { this.view = v; this.error = '' }
    } catch (e) { if (project === this.project) this.error = (e as Error).message } finally { this.reading = false }
    this.render()
  }

  dispose() { this.disposed = true; clearInterval(this.timer) }

  private serviceRow(s: ServiceView, defaultNode: string): HTMLElement {
    const st = SERVICE_STATUS[s.status]
    const d = s.desired, r = s.report
    const facts: (string | HTMLElement)[] = []
    if (r?.commit) facts.push(`checkout ${short(r.commit)}${d && r.commit !== d.commit ? ` (main is ${short(d.commit)})` : d ? ' = main' : ''}`)
    else if (d) facts.push(`main is ${short(d.commit)}`)
    if (r?.started && r.started !== r.commit) facts.push(`started from ${short(r.started)}`)
    if (r?.pid) facts.push(`pid ${r.pid}`)
    if (r?.since) facts.push(`since ${ago(r.since)}`)
    if (r?.restarts) facts.push(`${r.restarts} restart${r.restarts === 1 ? '' : 's'}`)
    return h('li.svc-row', { dataset: { service: s.service, status: s.status } },
      h(`span.svc-dot.${st.tone}`, { title: st.label }),
      h('div.svc-main',
        h('div.svc-head', h('strong', s.service),
          h(`span.svc-status.${st.tone}`, st.label),
          s.node !== defaultNode ? h('span.chip', { title: 'This service runs on another node than the project\'s runs' }, `on ${s.node}`) : null),
        s.description ? h('div.small.svc-desc', s.description) : null,
        // The reason, in both modes, whenever it is not simply running.
        s.status !== 'running' && s.detail ? h(`div.small.${st.tone === 'error' ? 'error' : 'warn-text'}`, s.detail.slice(0, 300)) : null,
        h('div.small.muted.d-only', facts.join(' · ')),
        d ? h('div.small.muted.d-only', h('code', d.start), d.cwd && d.cwd !== '.' ? ` in ${d.cwd}` : '', d.port ? ` · port ${d.port}${d.health ? ` (${d.health})` : ''}` : '', d.watch.length ? ` · restarts on changes of ${d.watch.join(', ')}` : '', s.secrets?.length ? ` · secrets: ${s.secrets.map(x => `${x.name} (${x.set ? 'set' : 'missing'})`).join(', ')}` : '') : null,
        s.paths ? h('div.small.muted.d-only.svc-paths', `on ${s.node}: `, h('code', s.paths.checkout), ' · log ', h('code', s.paths.log)) : null),
      s.url ? h('a.button.svc-open', { href: s.url, target: '_blank', rel: 'noopener', title: s.url }, 'Open', icon('external', 'icon small')) : null)
  }

  private render() {
    if (!this.project) { this.el.hidden = true; return }
    this.el.hidden = false
    const v = this.view, e = v?.execution
    const parts: (HTMLElement | null)[] = []
    if (this.error && !v) parts.push(h('div.banner.warn', icon('alert', 'icon small'), `Where this project runs cannot be read: ${this.error}`))
    if (!v && !this.error) parts.push(h('p.muted.small', 'Reading where this project runs…'))
    if (e) {
      const tone = !e.known ? 'error' : e.state === 'available' ? 'ok' : 'warn'
      const contact = !e.known ? 'not an execution node of this area' : e.state === 'available' ? 'available' : e.state === 'unavailable' ? `contact lost${e.at ? ` — last ${ago(e.at)}` : ''}` : 'never reported'
      // Workflows that name a node of their own: their runs are performed there.
      const elsewhere = this.workflows.filter(w => w.node && w.node !== e.node)
      const total = e.recent.reduce((n, r) => n + r.attempts, 0)
      const moved = e.recent.filter(r => r.node !== e.node)
      parts.push(h('div.place-node', { dataset: { node: e.node } },
        h('span.place-label', 'Runs on'),
        h(`span.svc-dot.${tone}`),
        h('strong.place-name', e.label || e.node),
        e.label && e.label !== e.node ? h('code.d-only', e.node) : null,
        h(`span.small.${tone === 'ok' ? 'muted' : tone === 'error' ? 'error' : 'warn-text'}`, contact),
        // Why this node, and what differs from it: a run placed by default may be moved by coordination.
        e.from === 'recent' ? h('span.small.muted', { title: `project.yaml names no node (the default node is ${e.areaDefault}); a run may be moved to another node by coordination, or its request may name one` }, `where its recent runs were performed (${e.recent[0].attempts} of ${total} attempts in 14 days)`) : null,
        e.from === 'project' ? h('span.small.muted.d-only', 'named in project.yaml (execution.node)') : null,
        e.from === 'default' ? h('span.small.muted.d-only', 'the default node of this installation; project.yaml names none, and nothing ran in 14 days') : null,
        e.from === 'recent' ? h('span.small.muted.d-only', `project.yaml names none; the default node is ${e.areaDefault}`) : null,
        moved.length ? h('span.small.warn-text', `recent runs also on ${moved.map(r => `${r.node} (${r.attempts})`).join(', ')}`) : null,
        e.address ? h('span.small.muted.d-only', `host ${e.address}`) : null))
      if (elsewhere.length) parts.push(h('details.small.place-elsewhere', { open: this.elsewhereOpen, ontoggle: (ev: Event) => { this.elsewhereOpen = (ev.target as HTMLDetailsElement).open } },
        h('summary', `${elsewhere.length} workflow${elsewhere.length === 1 ? ' runs' : 's run'} on another node`),
        h('ul', ...elsewhere.map(w => h('li', `${w.name || w.id || w.file} → ${w.node}`)))))
    }
    if (v) {
      const trials = v.trials ?? []
      for (const p of v.problems) parts.push(h('div.banner.warn', icon('alert', 'icon small'), `Service${p.service ? ` ${p.service}` : 's'}: ${p.detail}`))
      if (v.services.length) {
        parts.push(h('div.place-services',
          h('h3', 'Services', h('span.muted.small.d-only', ' — programs this project keeps running, from its default branch (project.yaml, services)'),
            workbenchHref(this.project) ? h('a.button.svc-workbench', { href: workbenchHref(this.project)!, target: '_blank', rel: 'noopener', title: 'This project\'s tools in the workbench, beside every other project\'s' }, 'Open in the workbench', icon('external', 'icon small')) : null),
          h('ul.svc-list', ...v.services.flatMap(s => [this.serviceRow(s, e?.node ?? ''), ...trials.filter(t => t.service === s.service).map(t => trialRow(t))]))))
      } else {
        parts.push(h('p.small.muted.d-only', 'No project service is declared (project.yaml, services; docs/services.md).'))
      }
      // A tried service that is not live: declared only at the run's commit.
      const orphans = trials.filter(t => !v.services.some(s => s.service === t.service))
      if (orphans.length) parts.push(h('div.place-services', h('h3', 'Trials of services that are not live'), h('ul.svc-list', ...orphans.map(t => trialRow(t, { onRun: true })))))
      if (this.error) parts.push(h('p.small.warn-text', `Not refreshed: ${this.error}`))
    }
    this.el.replaceChildren(...parts.filter((x): x is HTMLElement => !!x))
  }
}
