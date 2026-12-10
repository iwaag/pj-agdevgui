// A project's *Shared workflows* (general_workflow p4): what it has (every-project ones,
// its references), the on-reference ones it could add, and its project.yaml references —
// added, changed (parameter values, the execution and guides of its runs of one) and
// removed in the browser, each a path-limited commit of project.yaml, pushed.
import { api, type ProjectSharedView } from './api.ts'
import { h } from './dom.ts'
import type { SharedReference } from '../shared/model.ts'

const ACTOR_KEY = 'workflow-editor.actor'
const actor = () => { try { return localStorage.getItem(ACTOR_KEY) ?? '' } catch { return '' } }
const EXEC_KEYS = ['agent', 'profile', 'session', 'lane', 'node'] as const

export function projectSharedCard(wsId: string): { el: HTMLElement; reload: () => void } {
  const el = h('section.card.project-shared', { dataset: { section: 'shared-workflows' } })
  let view: ProjectSharedView | null = null
  let error = ''
  let editing: string | null = null
  let message: HTMLElement | null = null
  let busy = false
  async function load() {
    try { view = await api.projectShared(wsId); error = '' } catch (e) { error = (e as Error).message }
    draw()
  }
  const who = h('input', { placeholder: 'your name', 'aria-label': 'Your name', size: 14, value: actor(), oninput: () => { try { localStorage.setItem(ACTOR_KEY, who.value.trim()) } catch { /* convenience */ } } }) as HTMLInputElement
  async function act(f: () => Promise<{ message: string }>) {
    if (!who.value.trim()) { message = h('div.banner.error', 'Enter your name: project.yaml\'s commit records who changed it.'); draw(); return }
    busy = true; message = h('p.muted', 'Committing project.yaml…'); draw()
    try { const r = await f(); message = h('div.banner.ok', r.message); editing = null } catch (e) { message = h('div.banner.error', (e as Error).message) }
    busy = false
    await load()
  }
  function form(id: string, params: Record<string, { description: string; required?: boolean; default?: string }>, ref: SharedReference | undefined): HTMLElement {
    const values: Record<string, string> = { ...(ref?.with ?? {}) }
    const ex: Record<string, string> = Object.fromEntries(EXEC_KEYS.filter(k => typeof ref?.execution?.[k] === 'string' && ref.execution[k]).map(k => [k, ref!.execution![k] as string]))
    let guides = (ref?.execution?.guides ?? []).join('\n')
    const input = (value: string, set: (v: string) => void, o: { label: string; placeholder?: string; rows?: number }) => {
      const i = o.rows ? h('textarea', { rows: o.rows, value, placeholder: o.placeholder ?? '', 'aria-label': o.label }) : h('input', { value, placeholder: o.placeholder ?? '', 'aria-label': o.label })
      i.addEventListener('input', () => set((i as HTMLInputElement).value))
      return i
    }
    const entries = Object.entries(params)
    return h('div.ref-form',
      entries.length ? h('h4', 'Parameters') : h('p.small.muted', 'It has no parameters.'),
      ...entries.map(([k, p]) => h('label.field', h('span', `${k}${p.required ? ' (required)' : ''} — ${p.description}`), input(values[k] ?? '', v => { if (v) values[k] = v; else delete values[k] }, { label: `Value of ${k}`, placeholder: p.default !== undefined ? `default: ${p.default || '(empty)'}` : p.required ? 'required' : '(empty)', rows: 2 }))),
      h('h4', 'This project\'s runs of it'),
      h('div.row', ...EXEC_KEYS.map(k => h('label.field', h('span', k), input(ex[k] ?? '', v => { if (v.trim()) ex[k] = v.trim(); else delete ex[k] }, { label: `Execution ${k}`, placeholder: 'resolved' })))),
      h('label.field', h('span', 'Guides of this project for it (one per line)'), input(guides, v => { guides = v }, { label: 'Guides', rows: 2, placeholder: 'agent/discuss.md' })),
      ref?.repositories ? h('p.small.muted', `Repositories: ${Object.keys(ref.repositories).join(', ')} (kept as project.yaml has them)`) : null,
      h('div.row', h('button.primary', { disabled: busy, onclick: () => void act(() => api.putSharedReference(wsId, id, {
        ...(Object.keys(values).length ? { with: values } : {}),
        ...(Object.keys(ex).length || guides.trim() ? { execution: { ...ex, ...(guides.trim() ? { guides: guides.split('\n').map(x => x.trim()).filter(Boolean) } : {}) } } : {}),
        ...(ref?.repositories ? { repositories: ref.repositories } : {}),
      }, who.value.trim())) }, ref ? 'Save the reference' : 'Add the reference'), h('button', { onclick: () => { editing = null; draw() } }, 'Cancel')))
  }
  async function remove(id: string) {
    let facts: Awaited<ReturnType<typeof api.sharedReference>> | null = null
    try { facts = await api.sharedReference(wsId, id) } catch { /* asked without the facts */ }
    const named = facts ? [...facts.namedBy.delegations.map(d => `a delegate node: ${d.project}/${d.workflow} node ${d.node}`), ...facts.namedBy.runs.map(r => `a run in progress: ${r.workflow}/${r.run} (keeps its definition)`)] : []
    if (!confirm(`Stop referring to ${id}? Its runs here are no longer offered.${named.length ? `\n\nWhat names it:\n${named.join('\n')}` : '\n\nNo delegate node or run in progress names it.'}`)) return
    await act(() => api.removeSharedReference(wsId, id, who.value.trim()))
  }
  function draw() {
    el.replaceChildren(h('div.card-head', h('h2', 'Shared workflows'), h('a.more-link.small', { href: '#/shared' }, 'All shared workflows')))
    if (error) { el.append(h('p.error.small', error)); return }
    if (!view) { el.append(h('p.muted.small', 'Reading…')); return }
    el.append(h('p.small.muted.d-only', `From ${view.source}. A reference in project.yaml gives an on-reference one to this project, with its parameter values and this project's execution and guides for it.`))
    if (message) el.append(message)
    for (const d of view.dangling) el.append(h('p.banner.warn.small', `project.yaml refers to "${d}", which the store does not have. `, h('button.small', { onclick: () => void remove(d) }, 'Remove the reference')))
    for (const x of view.has) {
      el.append(h('div.wf-row', { dataset: { shared: x.id } },
        h('div.wf-main', h('strong', x.name), h('span.muted.small', ` ${x.id} · r${x.revision}`),
          h('div', x.reference ? h('span.chip', 'referred to in project.yaml') : h('span.chip.ok', 'every project'),
            x.lacking.length ? h('span.chip.warn', `lacks ${x.lacking.join(', ')}`) : null,
            x.ownCopy ? h('span.chip.warn', { title: 'This project\'s own file of that id wins' }, `own copy ${x.ownCopy} wins`) : null,
            x.reference?.with ? h('span.small.muted', ` with ${Object.keys(x.reference.with).join(', ')}`) : null),
          x.problems.length ? h('ul.small', x.problems.map(p => h('li.error', p))) : null),
        h('a.button', { href: `#/shared/workflow/${encodeURIComponent(x.id)}/for/${encodeURIComponent(wsId)}` }, 'Preview'),
        x.scope === 'on-reference' || x.reference ? h('button', { onclick: () => { editing = editing === x.id ? null : x.id; draw() } }, x.reference ? 'Edit reference' : 'Settings for it') : null,
        x.reference ? h('button.danger', { disabled: busy, onclick: () => void remove(x.id) }, 'Remove') : null))
      if (editing === x.id) el.append(form(x.id, x.parameters, x.reference))
    }
    if (view.could.length) {
      el.append(h('h3.small', 'On reference — not used here yet'))
      for (const x of view.could) {
        el.append(h('div.wf-row', { dataset: { could: x.id } }, h('div.wf-main', h('strong', x.name), h('span.muted.small', ` ${x.id} · r${x.revision}`), h('div.small.muted', x.intent.split('\n')[0]), x.ownCopy ? h('span.chip.warn', `own copy ${x.ownCopy}: it would win`) : null),
          h('a.button', { href: `#/shared/workflow/${encodeURIComponent(x.id)}` }, 'Read'), h('button', { onclick: () => { editing = editing === x.id ? null : x.id; draw() } }, 'Add')))
        if (editing === x.id) el.append(form(x.id, x.parameters, undefined))
      }
    }
    el.append(h('label.field.inline.small', h('span', 'Your name'), who))
  }
  draw()
  void load()
  return { el, reload: () => void load() }
}
