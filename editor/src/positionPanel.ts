// general_workflow p4: a fragment position's specialization, edited — for each of the
// fragment's nodes: as the fragment has it, its own texts (`with`), this workflow's own
// node (`replace`), or without it (`omit`; not the entry or the exit). The same panel in a
// project's workflow and in a shared one; the caller writes the spec where it belongs.
import { POSITION_OVERRIDES, type PositionSpec } from '../shared/model.ts'
import { expandGraph, type Library } from '../shared/sharedWorkflow.ts'
import { chainOrder } from './sharedModel.ts'
import { h } from './dom.ts'
import { TYPE_LABEL } from './canvas.ts'

type Choice = 'as' | 'with' | 'replace' | 'omit'
const WRITTEN_TYPES = ['study', 'do', 'talk', 'review', 'delegate'] as const

export function positionPanel(fragmentId: string, spec: PositionSpec | undefined, lib: Library, readonly: boolean, onChange: (next: PositionSpec) => void): HTMLElement {
  const f = lib.fragments.get(fragmentId)
  if (!f) return h('p.banner.error.small', `The catalog has no fragment "${fragmentId}".`)
  const g = expandGraph(f, lib, [], [f.id])
  const order = chainOrder(g.nodes, g.edges, g.entry)
  const cur: PositionSpec = structuredClone(spec ?? {})
  const emit = () => {
    const next: PositionSpec = {}
    if (cur.with && Object.keys(cur.with).length) next.with = cur.with
    if (cur.replace && Object.keys(cur.replace).length) next.replace = cur.replace
    if (cur.omit?.length) next.omit = cur.omit
    onChange(next)
  }
  const choiceOf = (k: string): Choice => cur.replace?.[k] ? 'replace' : cur.with?.[k] ? 'with' : cur.omit?.includes(k) ? 'omit' : 'as'
  const box = h('div.position-panel')
  const draw = () => {
    box.replaceChildren()
    for (const k of order) {
      const n = g.nodes[k]
      const fixed = k === g.entry || k === g.exit
      const choice = choiceOf(k)
      const set = (c: Choice) => {
        if (cur.with) delete cur.with[k]
        if (cur.replace) delete cur.replace[k]
        cur.omit = (cur.omit ?? []).filter(x => x !== k)
        if (c === 'with') (cur.with ??= {})[k] = { description: n.description }
        if (c === 'replace') (cur.replace ??= {})[k] = { type: n.type, name: n.name, description: n.description, ...(n.confirms ? { confirms: n.confirms } : {}) }
        if (c === 'omit') cur.omit.push(k)
        emit(); draw()
      }
      const radio = (c: Choice, label: string, disabled = false) => h('label.check', h('input', { type: 'radio', name: `pos-${fragmentId}-${k}`, checked: choice === c, disabled: readonly || disabled, onchange: () => set(c) }), h('span', label))
      const row = h('div.spec-choice', { dataset: { inner: k } },
        h('div', h('strong', n.name || k), h('span.small.muted', ` ${k} · ${TYPE_LABEL[n.type] ?? n.type}${k === g.entry ? ' · entry' : k === g.exit ? ' · exit' : ''}${n.fragment && n.fragment.id !== f.id ? ` · from ${n.fragment.id}` : ''}`)),
        h('div.choices', radio('as', 'as the fragment has it'), radio('with', 'own texts'), radio('replace', 'this workflow\'s own node'), radio('omit', 'without', fixed)))
      if (choice === 'with') {
        const o = cur.with![k]
        for (const field of POSITION_OVERRIDES.filter(x => x === 'name' || x === 'description' || x === 'confirms')) {
          const v = o[field]
          const input = field === 'description'
            ? h('textarea', { rows: 4, disabled: readonly, value: typeof v === 'string' ? v : '', placeholder: n.description, 'aria-label': `${k} ${field}` })
            : h('input', { disabled: readonly, value: typeof v === 'string' ? v : '', placeholder: field === 'name' ? n.name : n.confirms ?? '', 'aria-label': `${k} ${field}` })
          input.addEventListener('input', () => { const t = (input as HTMLInputElement).value; if (t) o[field] = t; else delete o[field]; emit() })
          row.append(h('label.field', h('span', `${field} — empty: the fragment's`), input))
        }
      }
      if (choice === 'replace') {
        const o = cur.replace![k]
        const type = h('select', { disabled: readonly, 'aria-label': `${k} type`, onchange: (e: Event) => { o.type = (e.target as HTMLSelectElement).value; emit() } }, WRITTEN_TYPES.map(t => h('option', { value: t, selected: o.type === t }, TYPE_LABEL[t] ?? t)))
        row.append(h('label.field', h('span', 'Type'), type))
        for (const field of ['name', 'description', 'confirms'] as const) {
          const v = o[field]
          const input = field === 'description' ? h('textarea', { rows: 4, disabled: readonly, value: typeof v === 'string' ? v : '', 'aria-label': `${k} own ${field}` }) : h('input', { disabled: readonly, value: typeof v === 'string' ? v : '', 'aria-label': `${k} own ${field}`, placeholder: field === 'confirms' ? 'result (a talk that confirms the result)' : '' })
          input.addEventListener('input', () => { const t = (input as HTMLInputElement).value; if (t || field !== 'confirms') o[field] = t; else delete o[field]; emit() })
          row.append(h('label.field', h('span', field), input))
        }
      }
      if (choice === 'omit') row.append(h('p.small.muted', 'Left out here: what goes into it is joined to what comes out of it.'))
      box.append(row)
    }
  }
  draw()
  return box
}
