// Home: the agdev dashboard (p4). Every project and every shared repository
// registered on this host, with where each fact was read and when, and the
// entrances for creating and registering them. The Project Editor (#/ws/…)
// is one project's resources; this page is the global view, and the two are
// kept apart. A read failure is shown as such, never as an empty listing.
import type { AgdevResult, CreateProjectResult, DashboardProject, DashboardRepository, DashboardResponse, DashboardWorkspace, Diagnostic, RegisterResponse } from '../shared/api.ts'
import { api } from './api.ts'
import { live } from './live.ts'
import { append, h, when } from './dom.ts'
import { displayToggle, showDetail } from './displayMode.ts'
import { icon } from './icons.ts'
import type { ViewHandle } from './main.ts'
import { ContextSection } from './contextParts.ts'
import type { BudgetBoard, SourceState, UsageResponse } from '../shared/usage.ts'
import { conversationHref, hangoutHref, siteIdentity, siteLinks } from './site.ts'
import { budgetCards, gaps, isoClock, plural, usd } from './usageParts.ts'

export function diagnosticList(diags: Diagnostic[]): HTMLElement | null {
  if (!diags.length) return null
  return h('ul.diagnostics', diags.map(d => h(`li.${d.severity}`, h('span', d.message), d.fix ? h('span.fix', ` — ${d.fix}`) : null)))
}

const CATEGORY_LABEL: Record<string, string> = { devdocs: 'devdocs', study: 'study', wedo: 'wedo', other: 'other' }

export function renderHomeView(root: HTMLElement, opts: { context?: boolean } = {}): ViewHandle {
  let data: DashboardResponse | null = null
  let loadError = ''
  let busy = ''
  let disposed = false
  const results: Record<string, HTMLElement | null> = {}

  // The site's Home (retire_old_ui p1): the projects, what is used and where
  // work runs, and the ways to the other screens.
  const header = h('header.topbar', h('div.crumbs', h('strong', 'agdev'), h('span.sep', '/'), h('span.muted', 'Dashboard')),
    h('div.top-actions', ...siteLinks(), h('a.button', { href: '#/cluster', title: 'This installation, its parent and children over the agdev link, with their state and dashboards' }, 'Cluster'), h('a.button', { href: '#/nodes', title: 'The activities you expect as distinct workflow nodes (your node catalog)' }, 'User nodes'), h('a.button', { href: '#/shared', title: 'Workflows of no project, and fragments: the common flows and who refers to them' }, 'Shared workflows'), h('a.button', { href: '#/serves', title: 'What each workflow serves: every text, to correct or confirm' }, 'What each serves'), h('a.button.d-only', { href: '#/context', title: 'Compare the instructions of every scope side by side' }, 'Context overview'), h('span.live-state.muted.small.d-only'), h('button.d-only', { onclick: () => void load() }, 'Refresh'), displayToggle()))
  // Instructions for all projects (p13 ex1): in both modes, above the
  // projects; kept outside what re-renders so its draft is never replaced.
  const context = new ContextSection({ scope: 'system' })
  const content = h('div.dash-content')
  const main = h('main.dashboard', context.el, content)
  root.append(header, siteIdentity(), main)

  // Inputs outlive re-renders so nothing typed is lost.
  const f = {
    id: h('input', { placeholder: 'release-notes', 'aria-label': 'Project id' }),
    name: h('input', { placeholder: 'Release Notes', 'aria-label': 'Project name' }),
    intent: h('textarea', { rows: 3, 'aria-label': 'Project intent', placeholder: 'Why the project exists.' }),
    goals: h('textarea', { rows: 2, 'aria-label': 'Project goals', placeholder: 'One goal per line.' }),
    devdocs: h('select', { 'aria-label': 'devdocs storage' }, h('option', { value: 'directory', selected: true }, 'directory — a folder of the project root (default)'), h('option', { value: 'submodule' }, 'submodule — a repository of its own')),
    regOwner: h('input', { 'aria-label': 'Project owner on Gitea', placeholder: 'owner' }),
    regName: h('input', { 'aria-label': 'Project repository on Gitea', placeholder: 'pj-existing' }),
    repoOwner: h('input', { 'aria-label': 'Repository owner on Gitea', placeholder: 'owner' }),
    repoName: h('input', { 'aria-label': 'Repository name', placeholder: 'study-rts' }),
    repoCategory: h('select', { 'aria-label': 'Repository category' }, ['study', 'wedo', 'other'].map(c => h('option', { value: c }, c))),
    repoDescription: h('input', { 'aria-label': 'Repository description', placeholder: 'What it accumulates (for a new repository)' }),
    wsPath: h('input', { 'aria-label': 'Workspace path', placeholder: 'an existing project root on this host' }),
  }

  // At a glance (retire_old_ui p1): usage, the windows apart (a cold read asks
  // the vendors), and the execution nodes; their own 20 s refresh, stopped
  // with the view.
  let usage: UsageResponse | null = null
  let usageError = ''
  let budget: SourceState<BudgetBoard> | null = null
  let budgetError = ''
  let nodes: Awaited<ReturnType<typeof api.workers>>['workers'] | null = null
  // bette_gui p1: the project list grouped by execution node; a per-browser convenience, off by default.
  const GROUP_KEY = 'workflow-editor.projects.group-by-node'
  let grouped = (() => { try { return localStorage.getItem(GROUP_KEY) === '1' } catch { return false } })()
  const groupToggle = () => h('label.group-toggle', { title: 'List the projects under the execution node their runs are performed on by default' },
    h('input', { type: 'checkbox', checked: grouped, onchange: (e: Event) => { grouped = (e.target as HTMLInputElement).checked; try { localStorage.setItem(GROUP_KEY, grouped ? '1' : '0') } catch { /* not remembered */ } render() } }), ' Group by node')
  const workerOf = (id: string) => data?.workers?.find(w => w.id === id)
  const nodeName = (id: string) => workerOf(id)?.label || id
  // The projects under each execution node (every worker, in the area's order, also one without projects), then
  // what has no node here: projects whose node is not a worker, and workspaces without a registered project.
  function nodeGroups(): { id: string | null; projects: DashboardProject[] }[] {
    if (!data) return []
    const known = (p: DashboardProject) => !!p.execution && !!workerOf(p.execution.node)
    return [...(data.workers ?? []).map(w => ({ id: w.id as string | null, projects: data!.projects.filter(p => p.execution?.node === w.id) })), { id: null, projects: data.projects.filter(p => !known(p)) }]
  }
  function groupHead(id: string | null, count: number): HTMLElement {
    const w = id ? workerOf(id) : undefined
    if (!w) return h('div.node-group-head', h('h2', 'Other'), h('span.muted.small', 'no execution node of this installation'))
    return h('div.node-group-head', { dataset: { node: w.id } }, h(`span.dot.${w.state === 'available' ? 'on' : 'off'}`), h('h2', w.label || w.id), w.label && w.label !== w.id ? h('code.d-only', w.id) : null,
      w.default ? h('span.chip', { title: 'Projects that name no node run here' }, 'default') : null,
      h(`span.small${w.state === 'available' ? '.muted' : '.warn-text'}`, w.state === 'available' ? plural(count, 'project') : w.state === 'unknown' ? 'never reported' : `contact lost${w.at ? ` (last ${when(w.at)})` : ''}`))
  }
  // A project's services in a line: calm when all run, otherwise how many do not.
  function serviceState(p: DashboardProject): HTMLElement | null {
    const sv = p.services ?? []
    if (!sv.length) return null
    const off = sv.filter(s => s.status !== 'running')
    const title = sv.map(s => `${s.service} on ${s.node}: ${s.status}`).join('\n')
    return off.length ? h(`span.tile-state.${off.some(s => s.status === 'failed' || s.status === 'unhealthy') ? 'error' : 'warn'}`, { title }, icon('alert', 'icon'), `${off.length} of ${plural(sv.length, 'service')} not running`)
      : h('span.tile-state.calm', { title }, icon('check', 'icon'), `${plural(sv.length, 'service')} running`)
  }
  let nodesError = ''
  // Project services (docs/services.md): shown under the node that runs each.
  let services: Awaited<ReturnType<typeof api.services>> | null = null
  const usageCtrl = new AbortController()
  let discussions: Awaited<ReturnType<typeof api.discussions>> | null = null
  let discussionsError = ''
  async function loadUsage() {
    const [u, b, n, d, sv] = await Promise.allSettled([api.usage('7d', usageCtrl.signal), api.usageBudget(usageCtrl.signal), api.workers(usageCtrl.signal), api.discussions(usageCtrl.signal), api.services(usageCtrl.signal)])
    if (sv.status === 'fulfilled') services = sv.value
    if (d.status === 'fulfilled') { discussions = d.value; discussionsError = '' } else discussionsError = (d.reason as Error).message
    if (n.status === 'fulfilled') { nodes = n.value.workers; nodesError = '' } else nodesError = (n.reason as Error).message
    if (u.status === 'fulfilled') { usage = u.value; usageError = '' } else usageError = (u.reason as Error).message
    if (b.status === 'fulfilled') { budget = b.value; budgetError = '' } else budgetError = (b.reason as Error).message
    if (!disposed) render()
  }

  async function load() {
    void context.reload()
    try { data = await api.dashboard(); loadError = '' } catch (e) { loadError = (e as Error).message }
    if (!disposed) render()
  }

  async function act(key: string, f: () => Promise<{ ok: boolean; message: string } & Record<string, unknown>>, after?: (r: Record<string, unknown>) => void) {
    busy = key; results[key] = h('p.muted', 'Working…'); render()
    try {
      const r = await f()
      const steps = (r.steps as { name: string; status: string; detail: string }[] | undefined) ?? []
      results[key] = h('div', h(`div.banner.${r.ok ? 'ok' : 'error'}`, r.message),
        steps.length ? h('ul.steps', steps.map(s => h(`li.${s.status}`, `${s.status} · ${s.name}: ${s.detail}`))) : null,
        (r as Partial<CreateProjectResult>).resumable ? h('button', { onclick: () => void createProject(true) }, 'Continue creation') : null)
      if (r.ok) after?.(r)
    } catch (e) {
      results[key] = h('div.banner.error', (e as Error).message)
    }
    busy = ''
    await load()
  }

  const createProject = (resume = false) => act('create', () => api.createGiteaProject({
    id: f.id.value.trim(), name: f.name.value.trim(), intent: f.intent.value, goals: f.goals.value.split('\n').map(g => g.trim()).filter(Boolean),
    devdocs: f.devdocs.value as 'directory' | 'submodule', resume,
  }) as unknown as Promise<AgdevResult>)

  // ---- projects ------------------------------------------------------------------

  function workspaceLine(w: DashboardWorkspace): HTMLElement {
    const runs = w.runs
    return h('div.ws-row', { dataset: { id: w.id } },
      h(`span.dot.${w.available ? 'on' : 'off'}`),
      h('div.ws-main', h('strong', w.label), h('span.muted.small', `workspace ${w.id} · ${w.host} · `,
        w.available ? (runs ? `${runs.ongoing} ongoing run${runs.ongoing === 1 ? '' : 's'}, ${runs.waitingOnPerson} waiting${runs.problems ? `, ${runs.problems} unreadable` : ''}` : `runs not read: ${w.runsError}`) : `not available: ${w.reason}`),
      ...(runs?.list ?? []).map(r => h('div.small', h('a', { href: `#/ws/${encodeURIComponent(w.id)}/run/${r.ref.split('/').map(encodeURIComponent).join('/')}` }, r.ref), ` ${r.execution}`,
        r.waiting.length ? ` — waiting: ${r.waiting.map(x => `${x.node} → ${x.holder}`).join(', ')}` : ''))),
      w.available ? h('a.button', { href: `#/ws/${encodeURIComponent(w.id)}` }, 'Project editor') : null)
  }

  function projectCard(p: DashboardProject): HTMLElement {
    return h('div.project-entry', { dataset: { project: p.id } },
      h('div.entry-head', h('strong', p.name ?? p.id), h('code', p.id),
        p.devdocs ? h('span.chip', `devdocs: ${p.devdocs}`) : null,
        p.root.htmlUrl ? h('a.small', { href: p.root.htmlUrl, target: '_blank', rel: 'noopener' }, p.root.fullName) : h('span.muted.small', p.root.fullName ?? p.root.key),
        p.root.remote ? h('span.muted.small', { title: `used in place on another Gitea (shared remote): ${p.root.remote.url}, branch ${p.root.remote.branch}` }, ` · shared remote ${new URL(p.root.remote.url).host}`) : null,
        p.root.error ? h('span.chip.error', `root: ${p.root.error}`) : null),
      p.execution ? h('div.small.entry-node', { dataset: { node: p.execution.node } }, 'Runs on ', h('strong', nodeName(p.execution.node)), h('span.muted', p.execution.known ? (p.execution.from === 'project' ? ' (project.yaml)' : p.execution.from === 'recent' ? ' (its recent runs; project.yaml names none)' : ' (the default node)') : ' — not an execution node of this installation'),
        ...(p.services ?? []).map(s => h(`span.chip${s.status === 'running' ? '.ok' : s.status === 'failed' || s.status === 'unhealthy' ? '.error' : '.warn'}`, { title: `service ${s.service} on ${s.node}: ${s.status}` }, s.url ? h('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.service) : s.service, s.status === 'running' ? '' : ` ${s.status}`))) : null,
      p.intent ? h('p.small.intent', p.intent.trim()) : null,
      h('p.muted.small.source', p.definition.error ? h('span.error', `definition not read (${p.definition.source}): ${p.definition.error}`) : `read from ${p.definition.source} at ${when(p.definition.at)}`),
      p.workspaces.length ? h('div.ws-list', p.workspaces.map(workspaceLine)) : h('p.muted.small', 'No workspace on this host.'),
      h('div.row', h('button', { disabled: !!busy || data?.gitea.state !== 'ok', onclick: () => void act(`obtain-${p.id}`, () => api.obtainWorkspace(p.id)) }, p.workspaces.length ? 'Obtain another workspace from Gitea' : 'Obtain a workspace from Gitea')),
      results[`obtain-${p.id}`])
  }

  function renderProjects(): HTMLElement {
    const card = h('section.card.dash-projects', h('div.card-head', h('h2', 'Projects'), groupToggle()))
    if (!data) return card
    if (!data.projects.length) card.append(h('p.muted', data.registry.exists ? 'No project is registered yet.' : 'The registry does not exist yet; create or register a project.'))
    if (grouped) for (const g of nodeGroups()) { if (g.id || g.projects.length) card.append(h('div.node-group', groupHead(g.id, g.projects.length), ...g.projects.map(projectCard))) }
    else for (const p of data.projects) card.append(projectCard(p))
    if (data.unlinkedWorkspaces.length) {
      card.append(h('h3', 'Workspaces without a registered project'),
        h('p.muted.small', 'Local projects registered by path (agdev core register), not known on Gitea.'), ...data.unlinkedWorkspaces.map(workspaceLine))
    }
    return card
  }

  // ---- repositories ----------------------------------------------------------------

  function repoRow(r: DashboardRepository): HTMLElement {
    const name = r.gitea.fullName ?? `${r.registered.owner}/${r.registered.name}`
    return h('div.repo-entry', { dataset: { repo: r.key } },
      h('div.entry-head', h('span.chip', CATEGORY_LABEL[r.category] ?? r.category),
        r.gitea.htmlUrl ? h('a', { href: r.gitea.htmlUrl, target: '_blank', rel: 'noopener' }, name) : h('strong', name),
        r.gitea.state === 'ok' ? null : h(`span.chip.${r.gitea.state === 'missing' ? 'error' : 'warn'}`, r.gitea.state === 'renamed' ? `renamed (registered as ${r.registered.owner}/${r.registered.name})` : r.gitea.state === 'missing' ? 'missing on Gitea' : `not read: ${r.gitea.error ?? ''}`)),
      r.description ? h('p.small', r.description) : null,
      h('div.small', 'Used by: ', r.usedBy.length
        ? r.usedBy.map((u, i) => [i ? ', ' : '', h('span', { title: `read from ${u.source} at ${when(u.at)}` }, `${u.project} (${u.path})`)])
        : r.usageUnknown.length ? h('span.muted', 'no project known to use it') : h('span.muted', 'no project uses it yet')),
      r.usageUnknown.length ? h('div.small.error', `Unknown for ${r.usageUnknown.map(u => `${u.project} (${u.error})`).join(', ')}`) : null)
  }

  function renderRepositories(): HTMLElement {
    const card = h('section.card.dash-repos', h('h2', 'Shared repositories'),
      h('p.muted.small', 'Repositories on Gitea that projects share (study, wedo, other) and devdocs repositories of submodule-mode projects. Listed once, with every project that uses one. A project in directory mode keeps devdocs as a folder of its root; that is a project resource, not a repository here.'))
    if (!data) return card
    if (!data.repositories.length) card.append(h('p.muted', 'No shared repository is registered yet.'))
    for (const r of data.repositories) card.append(repoRow(r))
    return card
  }

  // ---- entrances ---------------------------------------------------------------------

  function renderEntrances(): HTMLElement {
    const gitea = data?.gitea.state === 'ok'
    const create = h('section.card.create-project', h('h2', 'Create project'),
      h('p.muted.small', `Creates the project's repository${f.devdocs.value === 'submodule' ? ' and its devdocs repository' : ''} on Gitea${data?.gitea.owner ? ` under ${data.gitea.owner}` : ''}, a workspace on this host with project.yaml, .gitignore and devdocs, the initial commit with your Git identity, pushes it, and registers the project, its repositories and the workspace. A creation that stops partway continues where it stopped.`),
      h('div.row', h('label.field', h('span', 'Id'), f.id), h('label.field', h('span', 'Name'), f.name)),
      h('label.field', h('span', 'Intent'), f.intent),
      h('label.field', h('span', 'Goals'), f.goals),
      h('label.field', h('span', 'devdocs storage (fixed at creation)'), f.devdocs),
      h('div.save-row', h('button.primary', { disabled: !!busy || !gitea, onclick: () => void createProject() }, busy === 'create' ? 'Working…' : 'Create project')),
      results.create)
    const register = h('section.card.register-project', h('h2', 'Register an existing project'),
      h('p.muted.small', 'A project root that already exists on Gitea (project.yaml, ag.project.v2). Only the registry changes; obtain a workspace afterwards.'),
      h('div.row', h('label.field', h('span', 'Owner'), f.regOwner), h('label.field', h('span', 'Repository'), f.regName),
        h('button', { disabled: !!busy || !gitea, onclick: () => void act('register', () => api.registerGiteaProject(f.regOwner.value.trim(), f.regName.value.trim())) }, 'Register')),
      results.register)
    const repo = h('section.card.register-repo', h('h2', 'Shared repository'),
      h('p.muted.small', 'Register a repository that exists on Gitea, or create a new one (with a README) under the configured owner. Registration needs no project; a project adds it from its Project Editor ("Add existing repository").'),
      h('div.row', h('label.field', h('span', 'Owner (to register)'), f.repoOwner), h('label.field', h('span', 'Name'), f.repoName), h('label.field', h('span', 'Category'), f.repoCategory)),
      h('label.field', h('span', 'Description (new repository)'), f.repoDescription),
      h('div.row',
        h('button', { disabled: !!busy || !gitea, onclick: () => void act('repo', () => api.registerRepository(f.repoOwner.value.trim(), f.repoName.value.trim(), f.repoCategory.value)) }, 'Register existing'),
        h('button', { disabled: !!busy || !gitea, onclick: () => void act('repo', () => api.createRepository(f.repoName.value.trim(), f.repoCategory.value, f.repoDescription.value.trim())) }, 'Create new')),
      results.repo)
    const local = h('details.card.register-local', h('summary', 'Register a local workspace by path'),
      h('p.muted.small', 'For a project root already on the service\'s host, by its path there.'),
      h('div.row', h('label.field', h('span', 'Path'), f.wsPath),
        h('button', { disabled: !!busy, onclick: () => void act('local', async () => { const r: RegisterResponse = await api.register(f.wsPath.value.trim()); return { ...r, steps: r.diagnostics.map(d => ({ name: d.code, status: d.severity === 'error' ? 'failed' : 'kept', detail: `${d.message}${d.fix ? ` — ${d.fix}` : ''}` })) } }) }, 'Register')),
      results.local)
    return h('div.col', create, register, repo, local)
  }

  function renderStatus(): HTMLElement {
    const bar = h('section.dash-status')
    if (loadError) { bar.append(h('div.banner.error', h('strong', 'The dashboard cannot be read: '), loadError, ' — nothing below is current.')); return bar }
    if (!data) { bar.append(h('p.muted', 'Loading…')); return bar }
    const g = data.gitea
    const ex = data.executor
    append(bar, [
      h(`span.chip.${g.state === 'ok' ? 'ok' : 'error'}`, { title: g.error ?? '' }, g.state === 'ok' ? `Gitea ${g.url} (owner ${g.owner})` : g.state === 'unconfigured' ? `Gitea not configured: ${g.error ?? ''}` : `Gitea unreachable: ${g.error ?? ''}`),
      // One chip per execution node when the area has several (p7).
      ...((data.workers?.length ?? 0) > 1 ? data.workers!.map(w => h(`span.chip.worker-chip.${w.state === 'available' ? 'ok' : 'warn'}`, { title: `${w.label}${w.at ? ` · last contact ${when(w.at)}` : ''}`, dataset: { worker: w.id } }, `${w.id}: ${w.state === 'unknown' ? 'never reported' : w.state === 'unavailable' ? `contact lost (${w.at ? when(w.at) : '—'})` : w.detail.replace(`${w.id}; `, '')}`))
        : [h(`span.chip.${ex.state === 'available' ? 'ok' : ex.state === 'not-configured' ? 'muted' : 'warn'}`, { title: ex.detail ?? '' }, `execution host: ${ex.state}${ex.detail ? ` — ${ex.detail}` : ''}`)]),
      h('span.muted.small', `registry ${data.registry.path}${data.registry.exists ? '' : ' (not created yet)'} · read ${when(data.at)}`),
    ])
    return bar
  }

  // ---- at a glance (retire_old_ui p1): usage and the execution nodes -----------------------

  function renderUsageCard(): HTMLElement {
    const card = h('section.card.u-glance', h('div.card-head', h('h2', 'Usage'), h('a.more-link', { href: '#/usage' }, 'Usage details', icon('chevron', 'icon small'))))
    card.append(budgetCards(budget, budgetError, { windows: 2 }))
    if (usageError) card.append(h('div.banner.warn', icon('alert', 'icon small'), `Execution usage cannot be read: ${usageError}`))
    else if (!usage) card.append(h('p.muted.small', 'Reading execution usage…'))
    else {
      const t = usage.periods['7d']
      const usdText = t.withUsd ? `${usd(t.usd['api-equivalent'] + t.usd.reported)} API-equivalent` : 'no USD reported'
      const notCovered = gaps(t)
      card.append(h('p.u-glance-line', h('strong', 'Last 7 days'), ` · ${plural(t.attempts, 'execution')} · ${usdText}`),
        ...(notCovered.length ? [h(`p.small.${t.unknown || t.running ? 'warn-text' : 'muted'}`, notCovered.join(' · '))] : []),
        h('p.muted.small', `API-equivalent: list price under a subscription, not a charge · read ${isoClock(usage.at)}`))
    }
    return card
  }

  // Discussions (workflow_editor p16): the entrance to them and to their
  // durable records — the meeting rooms are aghangout's, the archive is the
  // archive project's repository (ponderer's since argue p4 ex1).
  function renderDiscussionsCard(): HTMLElement {
    const card = h('section.card.u-glance.discussions-glance', h('div.card-head', h('h2', 'Conversations'), h('a.more-link', { href: hangoutHref(), title: 'Talk with project agents and read conversations in aghangout' }, 'aghangout ↗')))
    if (discussionsError) { card.append(h('p.muted.small', `Not read: ${discussionsError}`)); return card }
    if (!discussions) { card.append(h('p.muted.small', 'Reading…')); return card }
    if (discussions.disabled) { card.append(h('p.muted.small', `Not configured: ${discussions.disabled}`)); return card }
    const rows = discussions.conversations.slice(0, 6)
    const c = discussions.counts
    if (c) card.append(h('p.muted.small', `${c.conversation.open + c.conversation.closed} conversations (${c.conversation.open} open) · ${c.check.open + c.check.closed} operational checks, listed apart in aghangout`))
    if (!rows.length) { card.append(h('p.muted.small', 'None yet. Talk with a project agent in aghangout; others can join, and ponderer can lead.')); return card }
    card.append(h('ul.disc-glance', rows.map(d => h('li', { dataset: { conversation: d.id } },
      h('a', { href: conversationHref(d.id), title: d.displayTitle ? d.title : '' }, d.displayTitle ?? d.title),
      h('span.muted.small', ` · ${d.mode === 'facilitated' ? 'led by ponderer' : d.mode === 'group' ? 'several projects' : 'one-to-one'} · ${d.state}${d.status.awaiting.some(a => a.you) ? ' · waiting for you' : ''}${d.status.owed ? ` · ${d.status.owed} owed` : ''} · ${d.members.length} members · ${d.count} messages${d.open ? ` · ${d.open} open request${d.open === 1 ? '' : 's'}` : ''}${d.activity ? ` · ${d.activity.state === 'waiting' ? `now: ${d.activity.kind === 'ask' ? `asking ${d.activity.asked.join(', ')}` : d.activity.kind === 'talk' ? 'asking the requester' : d.activity.kind}` : `last: ${d.activity.kind} ${d.activity.node}`}` : ''} · `,
        d.archive.url && d.archive.state !== 'unverified' ? h('a', { href: d.archive.url, target: '_blank', rel: 'noopener', title: 'The archived record in the archive project\'s repository' }, `archived through #${d.archive.through} (${d.archive.commit!.slice(0, 7)})`) : `archive: ${d.archive.state}`,
        d.archive.state === 'behind' || d.archive.state === 'failed' ? ` — ${d.archive.state}` : '')))))
    return card
  }

  function renderNodesCard(): HTMLElement {
    const card = h('section.card.u-glance.nodes-glance', h('h2', 'Execution nodes'))
    if (nodesError) { card.append(h('div.banner.warn', icon('alert', 'icon small'), `Execution nodes cannot be read: ${nodesError}`)); return card }
    if (!nodes) { card.append(h('p.muted.small', 'Reading…')); return card }
    if (!nodes.length) { card.append(h('p.muted.small', 'No execution node is configured.')); return card }
    for (const x of services?.problems ?? []) card.append(h('div.banner.warn', icon('alert', 'icon small'), `Project service ${x.project}${x.service ? `/${x.service}` : ''}: ${x.detail}`))
    card.append(h('ul.node-list', ...nodes.map(w => {
      const running = w.slots?.length ? w.slots : w.busy ? [{ ...w.busy, lane: 'default' }] : []
      return h('li', { dataset: { worker: w.id } },
        h(`span.dot.${w.state === 'available' ? 'on' : 'off'}`),
        h('div', h('strong', w.label || w.id),
          h('div.small', w.state === 'available' ? (running.length ? null : h('span.muted', 'idle')) : h('span.warn-text', w.state === 'unknown' ? 'never reported' : `contact lost${w.at ? ` (last ${when(w.at)})` : ''}`)),
          ...running.map(r => h('div.small', h('a', { href: runHref(r.workspace, `${r.workflow}/${r.run}`) }, icon('play', 'icon small'), ` ${r.workspace} · ${r.workflow}/${r.run}`), r.lane !== 'default' ? h('span.muted', ` (${r.lane} lane)`) : null)),
          // improve_wfrun p4: what waits, and for what (warden's decision, a deferral, the node).
          w.queued.length ? h('div.small.muted', `${plural(w.queued.length, 'job')} queued${w.coordination !== undefined && w.queued.some(j => j.decision !== undefined) ? ` — ${[w.queued.filter(j => !j.decision).length ? `${w.queued.filter(j => !j.decision).length} awaiting coordination` : '', w.queued.filter(j => j.decision === 'defer').length ? `${w.queued.filter(j => j.decision === 'defer').length} deferred` : '', w.queued.filter(j => j.decision === 'start').length ? `${w.queued.filter(j => j.decision === 'start').length} admitted` : ''].filter(Boolean).join(', ')}` : ''}`) : null,
          // double_layer_network p1: the release the node runs, marked when it is not the coordinator's.
          w.release ? h(`div.small${w.releaseDiffers ? '.warn-text' : '.muted'}`, { title: w.releaseDiffers ? `this node runs ${w.release}; the coordinator runs ${w.coordinatorRelease}` : w.release }, `release ${w.release.slice(0, 7)}${w.releaseDiffers ? ` — not the coordinator's (${(w.coordinatorRelease ?? '').slice(0, 7)})` : ''}`) : w.local ? null : h('div.small.muted', 'release not reported'),
          // double_layer_network p3: what its follower does about that, and since when.
          w.update && w.releaseDiffers !== false ? h(`div.small${w.update.state === 'failed' || w.update.state === 'pinned' ? '.warn-text' : '.muted'}`, { title: w.update.reason ?? `since ${w.update.since}` },
            w.update.state === 'building' ? `building ${w.update.target.slice(0, 7)} (since ${when(w.update.since)})`
              : w.update.state === 'waiting' ? `switching to ${w.update.target.slice(0, 7)}: waiting for ${w.update.attempts?.length ? w.update.attempts.join(', ') : 'live attempts'}; claiming nothing new`
              : w.update.state === 'failed' ? `build failed: ${w.update.reason ?? 'no reason'}` : `pinned by its operator: ${w.update.reason ?? ''}`) : null,
          // Project services this node runs from each project's main; marked when not simply running there.
          ...(services?.services ?? []).filter(x => x.node === w.id).map(x => h(`div.small${x.status === 'running' ? '.muted' : '.warn-text'}`, { title: [x.description, x.detail, x.desired ? `main is ${x.desired.commit}` : '', x.report?.since ? `since ${x.report.since}` : ''].filter(Boolean).join('\n'), dataset: { service: `${x.project}/${x.service}` } },
            icon('play', 'icon small'), ' service ', (ws => ws ? h('a', { href: `#/ws/${encodeURIComponent(ws.id)}` }, `${x.project}/${x.service}`) : `${x.project}/${x.service}`)(data?.projects.find(q => q.id === x.project)?.workspaces.find(w => w.available)), `: ${x.status === 'behind' ? `behind main (${x.report?.commit?.slice(0, 7) ?? '?'}, main is ${x.desired?.commit.slice(0, 7) ?? '?'})` : `${x.status}${x.report?.commit ? ` at ${x.report.commit.slice(0, 7)}` : ''}`}${x.status !== 'running' && x.status !== 'behind' && x.detail ? ` — ${x.detail.slice(0, 140)}` : ''}`)),
          w.load ? h('div.small.muted', `load ${w.load.load1 ?? '?'}${w.load.cpus ? ` of ${w.load.cpus} cpus` : ''}${w.load.memFreeMB !== undefined ? `, ${Math.round(w.load.memFreeMB / 1024)} GB free` : ''}`) : null))
    })))
    return card
  }

  // ---- Simple (p8/ex1): each project's name, purpose, status and opening ----------------

  const runHref = (ws: string, ref: string) => `#/ws/${encodeURIComponent(ws)}/run/${ref.split('/').map(encodeURIComponent).join('/')}`
  function tile(name: string, purpose: string | undefined, workspaces: DashboardWorkspace[], problem: string | null, key: string, p?: DashboardProject): HTMLElement {
    const open = workspaces.find(w => w.available)
    const sum = (k: 'ongoing' | 'waitingOnPerson' | 'problems') => workspaces.reduce((n, w) => n + (w.runs?.[k] ?? 0), 0)
    const waiting = workspaces.flatMap(w => (w.runs?.list ?? []).filter(r => r.waiting.length).map(r => ({ ws: w.id, r })))
    const status: HTMLElement[] = []
    if (problem) status.push(h('span.tile-state.error', icon('alert', 'icon'), problem))
    if (!workspaces.length) status.push(h('span.tile-state.warn', icon('alert', 'icon'), 'No workspace on this host'))
    else if (!open) status.push(h('span.tile-state.warn', icon('alert', 'icon'), 'Its workspace is not available'))
    if (workspaces.some(w => w.available && !w.runs)) status.push(h('span.tile-state.warn', icon('alert', 'icon'), 'Runs could not be read'))
    const ongoing = sum('ongoing'), broken = sum('problems')
    // Runs that wait on someone (the list says who holds the next move).
    if (waiting.length) status.push(h('span.tile-state.attention', icon('question', 'icon'), `${waiting.length} run${waiting.length === 1 ? '' : 's'} waiting`))
    if (ongoing) status.push(h('span.tile-state.active', icon('play', 'icon'), `${ongoing} run${ongoing === 1 ? '' : 's'} in progress`))
    if (broken) status.push(h('span.tile-state.error', icon('alert', 'icon'), `${broken} run${broken === 1 ? '' : 's'} cannot be read`))
    if (!status.length) status.push(h('span.tile-state.calm', icon('check', 'icon'), 'Nothing running'))
    const sv = p ? serviceState(p) : null
    if (sv) status.push(sv)
    // bette_gui p1: where it runs (said by the group's heading when grouped) and its services' links.
    const e = p?.execution
    const others = e ? [...new Set((p!.services ?? []).filter(s => s.node !== e.node).map(s => s.node))] : []
    const links = (p?.services ?? []).filter(s => s.url && s.status === 'running')
    return h('article.project-tile', { dataset: { tile: key } },
      h('div.tile-head', icon('folder', 'icon tile-icon'), h('h2', name)),
      e ? h(`p.tile-node${e.known ? '' : '.warn-text'}`, { dataset: { node: e.node } }, grouped && e.known ? null : ['Runs on ', h('strong', nodeName(e.node)), e.known ? '' : ' — not an execution node here'], others.length ? h('span.muted', `${grouped && e.known ? 'Services' : ' · services'} on ${others.map(nodeName).join(', ')}`) : null) : null,
      purpose ? h('p.tile-purpose', purpose) : null,
      h('div.tile-states', ...status),
      links.length ? h('div.tile-links', ...links.slice(0, 6).map(s => h('a', { href: s.url!, target: '_blank', rel: 'noopener', title: s.url! }, s.service, icon('external', 'icon small')))) : null,
      waiting.length ? h('ul.tile-waits', ...waiting.slice(0, 4).map(({ ws, r }) => h('li', h('a', { href: runHref(ws, r.ref) }, icon('question', 'icon small'), r.ref.split('/').join(' · ')), h('span.muted', ` — next move: ${[...new Set(r.waiting.map(x => x.holder.replace(/\s*\(.*$/, '')))].join(', ')}`)))) : null,
      waiting.length > 4 ? h('p.small.muted', `and ${waiting.length - 4} more in the project`) : null,
      h('div.tile-actions', open ? h('a.button.primary', { href: `#/ws/${encodeURIComponent(open.id)}` }, 'Open project', icon('chevron', 'icon small'))
        : h('button', { onclick: () => showDetail(() => main.querySelector<HTMLElement>(`.project-entry[data-project="${CSS.escape(key)}"]`)?.scrollIntoView({ block: 'center' })) }, 'Workspace options')))
  }

  function renderSimple(): HTMLElement {
    const box = h('section.dash-simple.s-only')
    const createEntry = h('button.primary', { onclick: () => showDetail(() => { const c = main.querySelector<HTMLElement>('.create-project'); c?.scrollIntoView({ block: 'start' }); f.id.focus({ preventScroll: true }) }) }, icon('plus', 'icon small'), 'New project')
    box.append(h('div.simple-head', h('h1', 'Projects'), h('div.simple-head-actions', groupToggle(), createEntry)))
    if (loadError) { box.append(h('div.banner.error', icon('alert', 'icon small'), 'The dashboard cannot be read now. ', h('span.small', loadError))); return box }
    if (!data) { box.append(h('p.muted', 'Loading…')); return box }
    if (data.gitea.state !== 'ok') box.append(h('div.banner.warn', icon('alert', 'icon small'), data.gitea.state === 'unconfigured' ? 'Gitea is not configured: projects cannot be created or obtained here.' : 'Gitea cannot be reached: projects cannot be created or obtained now.'))
    const projectTile = (p: DashboardProject) => tile(p.name ?? p.id, p.intent?.split('\n').map(x => x.trim()).find(Boolean), p.workspaces, p.definition.error ? 'Its definition could not be read' : p.root.error ? 'Its repository could not be read' : null, p.id, p)
    const unlinked = data.unlinkedWorkspaces.map(w => tile(w.label, undefined, [w], null, `ws:${w.id}`))
    const tiles = [...data.projects.map(projectTile), ...unlinked]
    if (!tiles.length) box.append(h('p.empty-note', data.registry.exists ? 'No project is registered yet.' : 'No project yet. Create one, or register an existing one in Detail.'))
    else if (grouped) {
      for (const g of nodeGroups()) {
        const mine = [...g.projects.map(projectTile), ...(g.id ? [] : unlinked)]
        if (!g.id && !mine.length) continue
        box.append(h('section.node-group', groupHead(g.id, g.projects.length), mine.length ? h('div.project-tiles', ...mine) : h('p.muted.small', 'No project runs here.')))
      }
    } else box.append(h('div.project-tiles', ...tiles))
    return box
  }

  // A render re-attaches the forms' inputs (they outlive renders); the one
  // being typed in gets the keyboard back with its selection, so the 20 s
  // refresh never takes it away (found in p8/ex1).
  function render() {
    const active = document.activeElement
    const typing = Object.values(f).find(el => el === active) as HTMLInputElement | HTMLTextAreaElement | undefined
    const sel = typing && 'selectionStart' in typing ? [typing.selectionStart, typing.selectionEnd] as const : null
    renderInto()
    if (typing && document.activeElement !== typing) {
      typing.focus({ preventScroll: true })
      if (sel && sel[0] !== null) try { typing.setSelectionRange(sel[0], sel[1]) } catch { /* not a text control */ }
    }
  }
  function renderInto() {
    content.replaceChildren(h('div.dash-glance', renderUsageCard(), renderNodesCard(), renderDiscussionsCard()), renderSimple(), h('div.dash-detail.d-only', renderStatus(), h('div.dash-grid', h('div.col', renderProjects(), renderRepositories()), renderEntrances())))
  }

  // The registry may change from the CLI or another view; the page follows
  // it, and re-reads Gitea and the workspaces every 20 s.
  const stream = live(api.eventsUrl(), {
    classify: ev => (ev.kind === 'registry' ? ['registry'] : null), flush: () => load(),
    state: s => { const el = header.querySelector('.live-state'); if (el) el.textContent = s ? 'live' : 'not live' },
  })
  const timer = setInterval(() => { if (!busy) void load() }, 20_000)
  const usageTimer = setInterval(() => void loadUsage(), 20_000)

  render()
  void load()
  void loadUsage()
  if (opts.context) requestAnimationFrame(() => context.reveal(true))
  return { dispose: () => { disposed = true; context.dispose(); stream.close(); clearInterval(timer); clearInterval(usageTimer); usageCtrl.abort() }, isDirty: () => context.isDirty() }
}
