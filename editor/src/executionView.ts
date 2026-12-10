// Execution (doer p1, #/execution, docs/execution-methods.md): how workflow runs
// are executed. The fixed part, the same under every method; each method in
// words, from its declaration; which workflows use it; the installation's
// default, chosen here. Everything is generated from the declarations and the
// workflows' published heads (server/methods.ts), not written as prose here.
import type { MethodEntry, MethodsView } from '../shared/views/methods.ts'
import { api } from './api.ts'
import { h, when } from './dom.ts'
import { displayToggle } from './displayMode.ts'
import { icon } from './icons.ts'
import type { ViewHandle } from './main.ts'
import { siteLinks } from './site.ts'

const wfHref = (project: string, workflow: string) => `#/ws/${encodeURIComponent(project)}/wf/${encodeURIComponent(`${workflow}.yaml`)}`

function methodCard(m: MethodEntry, v: MethodsView): HTMLElement {
  const isDefault = m.ref === v.default.value
  const named = m.users.filter(u => u.chosen === 'workflow'), byDefault = m.users.filter(u => u.chosen === 'default')
  const list = (us: MethodEntry['users']) => h('span', ...us.flatMap((u, i) => [i ? ', ' : '', h('a', { href: wfHref(u.project, u.workflow) }, `${u.project}/${u.workflow}`)]))
  return h(`section.card.method-card${m.executable ? '' : '.not-executable'}`, { id: `method-${m.ref.replace(/[^a-z0-9]+/g, '-')}` },
    h('div.card-head', h('h2', m.title), h('code.small', m.ref),
      isDefault ? h('span.chip.ok', 'default') : null,
      m.builtin ? h('span.chip.muted', 'built in') : null,
      m.executable ? null : h('span.chip.warn', { title: 'A workflow that names it is refused: this core does not execute its scope' }, 'not executable')),
    m.about ? h('p', m.about) : null,
    h('ul.method-sentences', ...m.sentences.map(x => h('li', x))),
    h('dl.kv.small',
      h('dt', 'Declared'), h('dd', m.source ? h('span', `${m.source.project}:${m.source.path} at ${m.source.commit.slice(0, 10)} (sha256 ${m.source.sha256.slice(0, 12)})`, m.source.url ? h('span', ' — ', h('a', { href: m.source.url, target: '_blank', rel: 'noopener' }, 'its folder on Gitea')) : null) : 'by the core (shared/method.ts); not a file, not editable'),
      h('dt', 'Named by'), h('dd', named.length ? list(named) : 'no workflow'),
      h('dt', 'By default'), h('dd', isDefault ? (byDefault.length ? h('span', `${byDefault.length} workflow${byDefault.length === 1 ? '' : 's'} that name no method: `, h('span.d-only', list(byDefault)), h('span.s-only', 'see Detail')) : 'no workflow') : '—')),
    m.problems.length ? h('div.banner.error.small', icon('alert', 'icon small'), h('span', 'This declaration cannot be followed: ', m.problems.join('; '))) : null)
}

export function renderExecutionView(root: HTMLElement): ViewHandle {
  let data: MethodsView | null = null
  let loadError = ''
  let notice = ''
  let disposed = false
  const ctrl = new AbortController()
  const header = h('header.topbar', h('div.crumbs', h('a', { href: '#/' }, 'agdev'), h('span.sep', '/'), h('span.muted', 'Execution')),
    h('div.top-actions', ...siteLinks('execution'), h('button.d-only', { onclick: () => void load(true) }, 'Refresh'), displayToggle()))
  const main = h('main.dashboard.execution-view')
  root.append(header, main)

  async function load(fresh = false) {
    try { data = await api.methods(fresh, ctrl.signal); loadError = '' } catch (e) { if (!ctrl.signal.aborted) loadError = (e as Error).message }
    if (!disposed) render()
  }

  async function choose(value: string) {
    try { const r = await api.setExecutionDefault(value); notice = `The default is now ${r.default} (was ${r.previous}). Runs created from now on that name no method follow it; existing runs keep theirs.` } catch (e) { notice = `Not changed: ${(e as Error).message}` }
    await load(true)
  }

  function render() {
    const intro = h('section.card.execution-intro',
      h('div.card-head', h('h2', 'How runs are executed'), data ? h('span.muted.small', `read ${when(data.observed)}`) : null),
      h('p', 'An execution method is how attempts carry a run through its nodes. A workflow chooses one (Workflow settings → Execution); a workflow that names none follows the installation\'s default. A run keeps the method it was created with, and its view shows how its attempts really carried it (Run details → Attempts over nodes).'),
      h('h3', 'Fixed — the same under every method'),
      h('ul.execution-fixed', ...(data?.fixed ?? []).map(x => h('li', x))))
    if (loadError) intro.append(h('div.banner.error', icon('alert', 'icon small'), `The methods cannot be read: ${loadError}`))
    if (!data) { intro.append(h('p.muted', loadError ? '' : 'Reading…')); main.replaceChildren(intro); return }
    const v = data
    const select = h('select.execution-default', { 'aria-label': 'Default execution method', onchange: () => void choose(select.value) },
      ...v.methods.map(m => h('option', { value: m.ref, selected: m.ref === v.default.value, disabled: !m.executable || m.problems.length > 0 }, `${m.title} (${m.ref})${m.executable ? '' : ' — not executable'}`)),
      v.methods.some(m => m.ref === v.default.value) ? null : h('option', { value: v.default.value, selected: true }, `${v.default.value} — not declared`)) as HTMLSelectElement
    const choice = h('section.card.execution-default-card',
      h('div.card-head', h('h2', 'The installation\'s default')),
      h('label.field', h('span', 'Workflows that name no method follow'), select),
      h('p.muted.small', v.default.file ? 'Kept in execution.json of this installation\'s area.' : 'No choice made yet: the core\'s builtin.', ' Recovery and coordination workflows always follow builtin: what repairs execution must not depend on what it repairs.'),
      v.default.problem ? h('div.banner.error.small', v.default.problem) : null,
      notice ? h('p.small.execution-notice', notice) : null,
      h('p.small', `Role ${v.role.name}: `, v.role.holder ? h('a', { href: `#/ws/${encodeURIComponent(v.role.holder)}` }, v.role.holder) : h('span.muted', 'not filled — only builtin exists'), v.role.holder ? ` declares the methods other than builtin (methods/<id>/method.yaml on its default branch).` : ''))
    const problems = v.problems.length ? h('section.card.execution-problems', h('h2', 'Workflows that cannot run as written'), h('ul', ...v.problems.map(x => h('li', x)))) : null
    main.replaceChildren(intro, choice, ...v.methods.map(m => methodCard(m, v)), ...(problems ? [problems] : []))
  }

  render()
  void load()
  return { dispose: () => { disposed = true; ctrl.abort() }, isDirty: () => false }
}
