// general_workflow p4: a shared workflow or fragment as the pages show it — the stored
// form, one card per stored node (a written-out node, a template node, the built-in
// consultation, a fragment position), and what a fragment position holds. The store's
// own code (shared/sharedWorkflow.ts) expands and checks; this only arranges for display.
import { FRAGMENT_NODE_TYPE, positionSpecOf, workflowFromData, WORKFLOW_SCHEMA, type Edge, type PositionSpec, type Workflow, type WorkflowNode } from '../shared/model.ts'
import { expandGraph, nodeOfSpec, specialize, type Library, type SharedDef, type TemplateSource } from '../shared/sharedWorkflow.ts'
import { WORKFLOW_TALK } from '../shared/workflowTalk.ts'
import { autoArrange } from '../shared/layout.ts'
import type { NodeTemplate } from '../shared/nodeCatalog.ts'

export type NodeForm = 'written' | 'template' | 'system' | 'fragment'
export const formOf = (spec: Record<string, unknown>): NodeForm => typeof spec.fragment === 'string' ? 'fragment' : typeof spec.template === 'string' ? 'template' : spec.system === WORKFLOW_TALK ? 'system' : 'written'
export const FORM_LABEL: Record<NodeForm, string> = { written: 'Written out', template: 'Template', system: 'Built-in consultation', fragment: 'Fragment' }

export function libraryOf(templates: NodeTemplate[], fragments: SharedDef[]): Library {
  return { templates: new Map(templates.map(t => [t.id, t as TemplateSource])), fragments: new Map(fragments.map(f => [f.id, f])) }
}

// What a fragment position holds, for its one card: the fragment's nodes (its own nested
// fragments expanded), each with what the position makes the workflow's own.
export interface PositionInner { id: string; type: string; name: string; appearance?: WorkflowNode['appearance']; own?: 'with' | 'replace'; omitted?: boolean; entry?: boolean; exit?: boolean; nested?: string }
export interface PositionCard { id: string; revision: number; missing?: string; inner: PositionInner[]; label: string; problems: string[] }
export function positionCard(fragmentId: string, spec: PositionSpec | undefined, lib: Library): PositionCard {
  const f = lib.fragments.get(fragmentId)
  if (!f) return { id: fragmentId, revision: 0, missing: `the catalog has no fragment "${fragmentId}"`, inner: [], label: '', problems: [] }
  const problems: string[] = []
  const g = expandGraph(f, lib, problems, [f.id])
  const order = chainOrder(g.nodes, g.edges, g.entry)
  const base = { nodes: structuredClone(g.nodes), edges: [...g.edges], entry: g.entry ?? '', exit: g.exit ?? '' }
  const after = spec ? specialize({ nodes: structuredClone(g.nodes), edges: [...g.edges], entry: base.entry, exit: base.exit }, spec, lib, problems, `fragment ${f.id}`) : base
  const inner: PositionInner[] = order.map(k => {
    const n = (k in after.nodes ? after.nodes[k] : base.nodes[k])
    return {
      id: k, type: n.type, name: n.name || k, ...(n.appearance ? { appearance: n.appearance } : {}),
      ...(spec?.replace?.[k] ? { own: 'replace' as const } : spec?.with?.[k] ? { own: 'with' as const } : {}),
      ...(k in after.nodes ? {} : { omitted: true }), ...(k === base.entry ? { entry: true } : {}), ...(k === base.exit ? { exit: true } : {}),
      ...(base.nodes[k].fragment && base.nodes[k].fragment!.id !== f.id ? { nested: base.nodes[k].fragment!.id } : {}),
    }
  })
  const lower = (x: PositionInner) => (x.name || x.id).toLowerCase()
  const label = [...inner.filter(x => x.own === 'replace').map(x => `own ${lower(x)}`), ...inner.filter(x => x.own === 'with').map(x => `own texts of ${lower(x)}`), ...inner.filter(x => x.omitted).map(x => `without ${lower(x)}`)].join(' · ')
  return { id: f.id, revision: f.revision, inner, label, problems }
}
// Entry first, then along the edges (a branching fragment keeps the rest in file order).
export function chainOrder(nodes: Record<string, unknown>, edges: Edge[], entry?: string): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  const visit = (k: string) => { if (seen.has(k) || !(k in nodes)) return; seen.add(k); out.push(k); for (const e of edges) if (e.from === k) visit(e.to) }
  if (entry) visit(entry)
  for (const k of Object.keys(nodes)) visit(k)
  return out
}

// A definition's stored nodes as cards (positions as one card each), laid out by rank.
export interface StoredGraph { workflow: Workflow; forms: Record<string, NodeForm>; positions: Record<string, PositionCard>; problems: Record<string, string[]> }
export function storedGraph(def: Pick<SharedDef, 'id' | 'name' | 'intent' | 'nodes' | 'edges'> & Partial<Pick<SharedDef, 'documentation' | 'intake'>>, lib: Library, layout?: Workflow['layout']): StoredGraph {
  const w = workflowFromData({ schema: WORKFLOW_SCHEMA, id: def.id || 'draft', name: def.name, intent: def.intent, documentation: def.documentation ?? { policy: 'default' }, intake: def.intake ?? { requests: true }, repositories: {}, nodes: {}, edges: [] }).workflow
  const forms: Record<string, NodeForm> = {}
  const positions: Record<string, PositionCard> = {}
  const problems: Record<string, string[]> = {}
  for (const [id, spec] of Object.entries(def.nodes)) {
    const form = formOf(spec)
    forms[id] = form
    const bad = (m: string) => { (problems[id] ??= []).push(m) }
    if (form === 'fragment') {
      const pspec = positionSpecOf(spec, bad)
      const card = positionCard(spec.fragment as string, pspec, lib)
      positions[id] = card
      if (card.missing) bad(card.missing)
      for (const p of card.problems) bad(p)
      w.nodes[id] = { type: FRAGMENT_NODE_TYPE, name: `Fragment · ${card.id}`, description: lib.fragments.get(card.id)?.intent ?? '', repositories: [], fragment: { id: card.id, revision: card.revision, at: id, position: true, ...(pspec ? { spec: pspec } : {}) } }
      continue
    }
    const n = nodeOfSpec(spec, lib, bad)
    w.nodes[id] = n ?? { type: typeof spec.type === 'string' ? spec.type : 'do', name: typeof spec.name === 'string' ? spec.name : id, description: typeof spec.description === 'string' ? spec.description : '', repositories: [] }
  }
  w.edges = def.edges.filter(e => e.from in w.nodes && e.to in w.nodes).map(e => ({ ...e }))
  if (layout && Object.keys(def.nodes).every(k => layout.nodes[k])) w.layout = structuredClone(layout)
  else { const keep = layout ? structuredClone(layout) : null; autoArrange(w); if (keep) for (const [k, p] of Object.entries(keep.nodes)) if (k in w.nodes) w.layout.nodes[k] = p }
  return { workflow: w, forms, positions, problems }
}

// The card notes the canvas shows under a card: a template node's template, the built-in.
export function cardNotes(g: StoredGraph, def: Pick<SharedDef, 'nodes'>, lib: Library): Record<string, { label: string; title: string }> {
  const out: Record<string, { label: string; title: string }> = {}
  for (const [id, form] of Object.entries(g.forms)) {
    const spec = def.nodes[id] ?? {}
    if (form === 'template') {
      const t = lib.templates.get(spec.template as string)
      const over = ['name', 'description', 'repositories', 'confirms', 'activity', 'expectations'].filter(k => k in spec)
      out[id] = { label: `Template · ${spec.template as string}${t ? ` r${t.revision}` : ' (missing)'}${over.length ? ` · own ${over.join(', ')}` : ''}`, title: t ? `The node template ${t.id} of the catalog, at its present revision${over.length ? `; this file overrides ${over.join(', ')}` : ''}.` : `The catalog has no template "${spec.template as string}".` }
    } else if (form === 'system') out[id] = { label: 'Built-in consultation', title: `The core's ${WORKFLOW_TALK}${typeof spec.note === 'string' && spec.note ? ', with this file\'s note appended' : ''}.` }
  }
  return out
}
