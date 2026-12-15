// The site's own places outside this app (retire_old_ui p1, workflow_editor
// p15). The dashboard is the site's Home; aghangout, a managed project's
// application where a person talks with the project agents, is served beside
// it on the agdev origin at /hangout/. Through agdev's /wfe/ route that
// is this origin's `/hangout/`; elsewhere (the service's own port, the dev
// server) it is this installation's configured web origin, which the service
// reports on GET api/version (webOrigin, from present.json answerBase).
import type { SiteView } from '../shared/api.ts'
import { h } from './dom.ts'
import { icon } from './icons.ts'

let webOrigin: string | null = null

// Called once at start with the service's reported web origin.
export function setWebOrigin(origin: string | null | undefined) { webOrigin = origin ? origin.replace(/\/+$/, '') : null }

export function hangoutHref(): string {
  if (location.pathname.startsWith('/wfe/') || !webOrigin) return '/hangout/'
  return `${webOrigin}/hangout/`
}

// A discussion's meeting room in aghangout (p16).
export const conversationHref = (id: string) => `${hangoutHref()}?conv=${encodeURIComponent(id)}`

// user_catalog p8: what waits for the owner on the Catalog page, as a count on its link (read at most once a minute).
// ensure_notification p2: the count is the Catalog's required request IDs (the same as in the person's requests). A failed
// read keeps the last count and marks it incomplete — never a false zero.
let waiting: { count: number; at: number; complete: boolean; failed: boolean } | null = null
let waitingRead: Promise<void> | null = null
export function forgetWaiting() { if (waiting) waiting = { ...waiting, at: 0 } }
function catalogLink(): HTMLElement {
  const count = h('span.nav-count', { hidden: true })
  const draw = () => {
    const n = waiting?.count ?? 0, partial = !!waiting && (waiting.failed || !waiting.complete)
    count.textContent = `${n}${partial ? '?' : ''}`; count.hidden = !n && !partial
    a.title = (n ? `${n} decision${n === 1 ? '' : 's'} on the Catalog page wait${n === 1 ? 's' : ''} for you` : 'Your catalog: braindumps, reviews, what is public') + (partial ? ` — ${waiting!.failed ? 'the last read failed; the count shown is from before' : 'a part of the Catalog could not be read'}` : '')
  }
  const a = h('a.button', { href: '#/catalog' }, 'Catalog', count)
  draw()
  if (!waitingRead && (!waiting || Date.now() - waiting.at > 60_000))
    waitingRead = fetch('api/catalog/waiting').then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<{ count: number; complete?: boolean }> })
      .then(x => { waiting = { count: x.count ?? 0, at: Date.now(), complete: x.complete !== false, failed: false } }, () => { waiting = { count: waiting?.count ?? 0, at: Date.now(), complete: waiting?.complete ?? false, failed: true } })
      .finally(() => { waitingRead = null })
  // Every link drawn while the count is read is drawn again when it arrives.
  if (waitingRead) void waitingRead.then(draw)
  return a
}

// The workbench (aggressive_modularization p1): a page of the project that fills the workbench-page role, at
// the address of its service `workbench`. null without the role or while the service does not run.
export const workbenchHref = (project?: string): string | null => site?.workbench ? `${site.workbench.url}${project ? `#/${encodeURIComponent(project)}` : ''}` : null
function workbenchLink(): HTMLElement | null {
  const href = workbenchHref()
  return href ? h('a.button', { href, title: `Work in the tools of every project (the workbench, served by ${site!.workbench!.project})` }, 'Workbench ↗') : null
}

// The links every top-level screen offers beside its own actions.
export function siteLinks(current?: 'usage' | 'catalog' | 'execution'): HTMLElement[] {
  return [
    current === 'catalog' ? null : catalogLink(),
    current === 'execution' ? null : h('a.button', { href: '#/execution', title: 'How workflow runs are executed, and the methods to choose from' }, 'Execution'),
    current === 'usage' ? null : h('a.button', { href: '#/usage', title: 'Subscription windows and what executions used' }, 'Usage'),
    workbenchLink(),
    h('a.button', { href: hangoutHref(), title: 'Talk with the project agents (aghangout)' }, 'aghangout ↗'),
  ].filter((x): x is HTMLAnchorElement => !!x)
}

// ---- this installation's identity (agedev_selfassembly p2, docs/site.md) ----

let site: SiteView | null = null
let siteError = ''

// smoother_wfe p3: a view mounted before the identity was read (the Catalog page on a direct URL)
// fills in what depends on it when it arrives.
let siteReady = false
const siteWaiters: (() => void)[] = []
export function onSiteReady(f: () => void) { if (!siteReady) siteWaiters.push(f) }
export function markSiteReady() { siteReady = true; for (const f of siteWaiters.splice(0)) f() }

// Called once at start, before the first view that needs it. A failure is shown on Home.
export async function loadSite(): Promise<void> {
  try {
    const r = await fetch('api/site')
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    site = await r.json() as SiteView
  } catch (e) { siteError = `This installation's identity could not be read (${(e as Error).message}).` }
  document.title = siteTitle(site)
}

// The links this installation adds to the Catalog page (docs/site.md, catalogLinks): its own pages,
// e.g. a view built on the catalog's reads. None by default; the core names no such page.
export const catalogLinks = (): HTMLElement[] => (site?.catalogLinks ?? []).map(l => h('a.button', { href: l.url, title: `${l.name}: a page this installation adds` }, l.name))

export const siteTitle = (s: SiteView | null) => s?.name ? `${s.name} · Workflow Editor` : 'Workflow Editor'

// The parent to link: the service checks against its configuration, this
// against the address the page was really opened under.
export function parentLink(s: SiteView, origin: string): SiteView['parent'] {
  if (!s.parent) return null
  try { return new URL(s.parent.url).origin === origin ? null : s.parent } catch { return null }
}

const external = (href: string, name: string, label: string, title: string) =>
  h('a.button.site-service', { href, title, rel: 'noopener' }, icon(name, 'icon small'), `${label} ↗`)

// The active release beside the instance id: short commit (a link to it when the source is known),
// the full commit and build time on hover; a plain statement when the service has no release record.
export function releaseBadge(r: SiteView['release']): HTMLElement {
  if (!r) return h('span.site-release', { title: 'This service runs from a source checkout, not an installed release' }, 'no release record')
  const title = `Release ${r.commit}${r.built ? `, built ${r.built}` : ''}`
  const short = r.commit.slice(0, 7)
  return h('span.site-release', {},
    r.commitUrl ? h('a', { href: r.commitUrl, rel: 'noopener', title }, h('code', short)) : h('code', { title }, short))
}

// The band at the top of Home. The name is text: the dashboard links to itself nowhere.
export function siteIdentity(): HTMLElement {
  if (!site) return h('section.site-identity', { 'aria-label': 'This installation' }, h('div.banner.warn', siteError))
  const parent = parentLink(site, location.origin)
  const problems = [...site.problems, ...(site.parent && !parent ? ['No parent link: the configured parent is the address this page was opened under.'] : [])]
  return h('section.site-identity', { 'aria-label': 'This installation' },
    h('div.site-head',
      h('h1.site-name', site.name ?? 'Unnamed agdev'),
      site.instance ? h('code.site-instance', { title: 'The generated instance id' }, site.instance) : null,
      releaseBadge(site.release),
      parent ? h('a.site-parent', { href: parent.url, rel: 'noopener', title: `Open the parent agdev, ${parent.name}. This page is ${site.name ?? 'not it'}.` },
        icon('parent', 'icon small'), h('span.site-parent-label', 'Parent'), h('strong', parent.name), h('span', { 'aria-hidden': 'true' }, '↗')) : null),
    h('nav.site-services', { 'aria-label': 'This installation\'s services' },
      site.gitea ? external(site.gitea, 'gitea', 'Gitea', 'This installation\'s Gitea') : null),
    problems.length ? h('ul.site-problems', problems.map(p => h('li', p))) : null)
}
