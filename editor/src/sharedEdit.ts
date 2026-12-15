// Writing a shared workflow or a fragment (general_workflow p4; docs/shared-workflows.md):
// the stored form on the canvas — a written-out node, a template node, the built-in
// consultation and a fragment position are different cards — a side panel for what the
// canvas does not hold, the store's checks as the person edits, *who is affected* always
// in view, and a save that is one catalog commit (PUT, with the revision the edit was
// based on). Nothing is written before Save. Also the opening of a promotion (a project's
// workflow proposed as a shared file) and new files, empty or from an existing one.
import { isMap, parse as parseYaml, parseDocument, stringify } from 'yaml'
import { api, ApiError, type CatalogViewResponse, type NodeCatalogView, type SharedCompare, type SharedKind, type SharedListing } from './api.ts'
import { append, h } from './dom.ts'
import { Canvas, TYPE_LABEL, type Selection } from './canvas.ts'
import { templateCard } from './nodesView.ts'
import { cardNotes, FORM_LABEL, libraryOf, storedGraph, type StoredGraph } from './sharedModel.ts'
import { positionPanel } from './positionPanel.ts'
import { braindumpHref, sharedHref, sourceBanner } from './sharedView.ts'
import { displayToggle, isSimple, onDisplay } from './displayMode.ts'
import { icon } from './icons.ts'
import { checkLibrary, expandGraph, placeholdersIn, sharedFromData, BUILTIN_PARAMETERS, FRAGMENTS_DIR, SHARED_DIR, SHARED_WORKFLOW_SCHEMA, type Library, type SharedDef, type SharedOrigin, type SharedParameter, markOf, MARK_WORDS, ORIGIN_KINDS, type OriginKind } from '../shared/sharedWorkflow.ts'
import { ID_PATTERN, type Edge, type PositionSpec, type Workflow } from '../shared/model.ts'
import { lineDiff } from '../shared/nodeCatalog.ts'
import { WORKFLOW_TALK, WORKFLOW_TALK_INSTRUCTIONS } from '../shared/workflowTalk.ts'
import type { ViewHandle } from './main.ts'

const ACTOR_KEY = 'workflow-editor.actor'
const stored = () => { try { return localStorage.getItem(ACTOR_KEY) ?? '' } catch { return '' } }
const remember = (v: string) => { try { localStorage.setItem(ACTOR_KEY, v) } catch { /* per-viewer convenience only */ } }

// The file being edited, as data (key order is the file's).
interface Doc {
  kind: SharedKind; id: string; name: string; revision: number; scope: 'every-project' | 'on-reference'
  origin: SharedOrigin[]; intent: string; serves: { when: string; not?: string; needs?: string }; documentation: Record<string, unknown>; intake: Record<string, unknown>
  parameters: Record<string, SharedParameter>; guides: string[]; execution: { lane?: string; session?: string }
  nodes: Record<string, Record<string, unknown>>; edges: Edge[]; entry: string; exit: string
}
const emptyDoc = (kind: SharedKind): Doc => ({
  kind, id: '', name: '', revision: 1, scope: 'on-reference', origin: [], intent: '', serves: { when: '' }, documentation: kind === 'workflow' ? { policy: 'custom', plan: false, reports: false, final: true } : {}, intake: kind === 'workflow' ? { requests: true } : {},
  parameters: {}, guides: [], execution: {}, nodes: {}, edges: [], entry: '', exit: '',
})
function docOf(d: Partial<SharedDef> & { kind: SharedKind }): Doc {
  return {
    kind: d.kind, id: d.id ?? '', name: d.name ?? '', revision: d.revision ?? 1, scope: d.scope ?? 'on-reference', origin: structuredClone(d.origin ?? []), intent: d.intent ?? '', serves: structuredClone(d.serves ?? { when: '' }),
    documentation: structuredClone(d.documentation ?? (d.kind === 'workflow' ? { policy: 'default' } : {})), intake: structuredClone(d.intake ?? (d.kind === 'workflow' ? { requests: true } : {})),
    parameters: structuredClone(d.parameters ?? {}), guides: [...(d.guides ?? [])], execution: { ...(d.execution ?? {}) },
    nodes: structuredClone(d.nodes ?? {}), edges: structuredClone(d.edges ?? []), entry: d.entry ?? '', exit: d.exit ?? '',
  }
}
// The file's text: what is written, in a stable order, without empty optional parts. With
// the stored text, the change is applied onto it: comments, key order and the style of
// what did not change are kept (as the project editor's round trip does).
function textOf(d: Doc, storedText?: string): string {
  const plain = plainOf(d)
  if (!storedText) return stringify(plain, { lineWidth: 0 })
  const doc = parseDocument(storedText)
  if (!isMap(doc.contents)) return stringify(plain, { lineWidth: 0 })
  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
  const jsonAt = (path: string[]) => { const n = doc.getIn(path, true) as { toJSON?: () => unknown } | unknown; return n && typeof n === 'object' && 'toJSON' in (n as object) ? (n as { toJSON: () => unknown }).toJSON() : n }
  for (const k of Object.keys(doc.toJSON() as object)) if (!(k in plain)) doc.delete(k)
  for (const [k, v] of Object.entries(plain)) {
    if (same(jsonAt([k]), v)) continue
    if (k === 'nodes' && isMap(doc.get('nodes', true))) {
      const nodes = v as Record<string, Record<string, unknown>>
      for (const id of Object.keys((jsonAt(['nodes']) ?? {}) as object)) if (!(id in nodes)) doc.deleteIn(['nodes', id])
      for (const [id, n] of Object.entries(nodes)) {
        const cur = jsonAt(['nodes', id])
        if (same(cur, n)) continue
        if (cur && typeof cur === 'object' && isMap(doc.getIn(['nodes', id], true))) {
          for (const f of Object.keys(cur as object)) if (!(f in n)) doc.deleteIn(['nodes', id, f])
          for (const [f, x] of Object.entries(n)) if (!same(jsonAt(['nodes', id, f]), x)) doc.setIn(['nodes', id, f], doc.createNode(x))
        } else doc.setIn(['nodes', id], doc.createNode(n))
      }
      continue
    }
    doc.set(k, doc.createNode(v))
  }
  return doc.toString({ lineWidth: 0 })
}
function plainOf(d: Doc): Record<string, unknown> {
  const doc: Record<string, unknown> = { schema: SHARED_WORKFLOW_SCHEMA, id: d.id, name: d.name, revision: d.revision }
  if (d.kind === 'workflow') doc.scope = d.scope
  if (d.origin.length) doc.origin = d.origin.map(o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '' && !(Array.isArray(v) && !v.length))))
  doc.intent = d.intent
  if (d.serves.when || d.serves.not || d.serves.needs) doc.serves = { when: d.serves.when, ...(d.serves.not ? { not: d.serves.not } : {}), ...(d.serves.needs ? { needs: d.serves.needs } : {}) }
  if (Object.keys(d.documentation).length) doc.documentation = d.documentation
  if (Object.keys(d.intake).length) doc.intake = d.intake
  if (Object.keys(d.parameters).length) doc.parameters = Object.fromEntries(Object.entries(d.parameters).map(([k, p]) => [k, { description: p.description, ...(p.required ? { required: true } : {}), ...(p.default !== undefined ? { default: p.default } : {}) }]))
  if (d.guides.length) doc.guides = d.guides
  const ex = Object.fromEntries(Object.entries(d.execution).filter(([, v]) => v))
  if (Object.keys(ex).length) doc.execution = ex
  doc.nodes = d.nodes
  doc.edges = d.edges
  if (d.kind === 'fragment') { doc.entry = d.entry; doc.exit = d.exit }
  return doc
}

// general_workflow p5: `adopt` is an imported example prepared for adaptation (the Catalog page's
// Adapt…): its file with the origin, as a new one (base 0) or as the next revision of the local one.
export type EditorTarget = { kind: SharedKind; id: string } | { kind: SharedKind; new: true; from?: string } | { promote: { workspace: string; id: string } } | { adopt: { kind: SharedKind; id: string; text: string; base: number; source: string; proposal?: { braindump: string; n: number; reading: string } } }
export const ADOPT_KEY = 'workflow-editor.shared-adopt'

export function renderSharedEditor(root: HTMLElement, target: EditorTarget): ViewHandle {
  const kind: SharedKind = 'promote' in target ? 'workflow' : 'adopt' in target ? target.adopt.kind : target.kind
  let isNew = 'adopt' in target ? target.adopt.base === 0 : !('id' in target && !('new' in target))
  let adoptPending = 'adopt' in target
  let disposed = false
  let doc: Doc = emptyDoc(kind)
  let baseRevision = 0 // the stored revision this edit is based on (0: a new file)
  let baseText = ''
  let storedText: string | undefined // the file as stored, which a save changes in place
  let listing: SharedListing | null = null
  let templates: NodeCatalogView | null = null
  let loadError = ''
  let promotion: { taken: string[]; proposed: string[]; project: string; file: string; workspace: string } | null = null
  let selection: Selection = null
  let layout: Workflow['layout'] = { nodes: {} }
  let graph: StoredGraph | null = null
  let affected: SharedCompare | null = null
  let affectedError = ''
  let affectedBusy = false
  let affectedFor = ''
  let compareTimer: ReturnType<typeof setTimeout> | null = null
  let compareAbort: AbortController | null = null
  let saveMessage: HTMLElement | null = null
  let conflict: { revision: number; text: string } | null = null
  let busy = false
  let afterSave: { workspace: string; id: string } | null = null
  const braindumps: { list: { id: string; title: string }[] | null; text: Map<string, string | null> } = { list: null, text: new Map() }
  const offs: (() => void)[] = []

  const lib = (): Library => {
    const frs = listing?.state === 'ok' ? listing.fragments.map(f => f.def) : []
    const L = libraryOf(templates?.state === 'ok' ? templates.catalog.templates : [], frs)
    // A fragment being edited is expanded as it is now.
    if (doc.kind === 'fragment' && doc.id) { const d = draftDef(); if (d) L.fragments.set(doc.id, d) }
    return L
  }
  const text = () => textOf(doc, storedText)
  const dirty = () => !!baseText && text() !== baseText || (isNew && Object.keys(doc.nodes).length > 0 && !afterSave) || adoptPending
  const writable = () => listing?.state === 'ok' && listing.writable

  // ---- the frame -----------------------------------------------------------------------
  const who = h('input.who-input', { placeholder: 'your name', 'aria-label': 'Your name', size: 14, value: stored(), oninput: () => remember(who.value.trim()) }) as HTMLInputElement
  const saveTop = h('button.primary', { onclick: () => reviewSave() }, 'Review and save')
  const crumbs = h('div.crumbs')
  const header = h('header.topbar', crumbs, h('div.top-actions', h('label.small', 'Who edits ', who), saveTop, displayToggle()))
  const banners = h('div.banners')
  const palette = h('div.palette', { hidden: true, role: 'menu', 'aria-label': 'Add node' })
  const addButton = h('button.add-trigger', { 'aria-haspopup': 'menu', onclick: () => { palette.hidden = !palette.hidden; if (!palette.hidden) drawPalette() } }, icon('plus', 'icon small'), 'Add node', icon('caret', 'icon small'))
  const toolbar = h('div.toolbar', h('div.add-wrap', addButton, palette), h('button.d-only', { onclick: () => { layout = { nodes: {} }; update() } }, 'Auto-arrange'), h('button', { onclick: () => { selection = null; update() } }, 'Workflow settings'), h('span.toolbar-fill'), h('span.small.muted', 'Positions are not stored: the graph is arranged when it is opened.'))
  const canvas = new Canvas({
    select: sel => { selection = sel; update(true) },
    move: (id, p) => { layout.nodes[id] = p; update(false) },
    moveMany: pts => { Object.assign(layout.nodes, pts); update(false) },
    connect: (from, to) => connect(from, to),
  })
  canvas.setMode('compact')
  canvas.setSimple(isSimple())
  offs.push(onDisplay(d => { canvas.setSimple(d === 'simple'); update(false) }))
  const issuesEl = h('ul.diagnostics')
  const strip = h('div.affected-strip', { role: 'status' })
  const side = h('div.side-col')
  const affectedBox = h('section.card.shared-affected')
  const main = h('main', banners, h('div.shared-editor', h('div.canvas-col', toolbar, canvas.el, issuesEl, strip), side), h('div.shared-view', affectedBox))
  root.append(header, main)

  // ---- loading ------------------------------------------------------------------------
  async function load() {
    try {
      const [l, t] = await Promise.all([api.sharedList(true), api.nodeCatalog()])
      listing = l; templates = t
      if ('promote' in target) {
        const p = await api.sharedPromote(target.promote.workspace, target.promote.id)
        const raw = parseYaml(p.text) as Record<string, unknown>
        doc = docOf({ ...(sharedFromData(raw, 'workflow', `${SHARED_DIR}/${String(raw.id)}.yaml`).def), kind: 'workflow' })
        doc.origin = doc.origin.filter(g => !Object.values(g).some(v => typeof v === 'string' && v.startsWith('<')))
        promotion = { taken: p.taken, proposed: p.proposed, project: p.project, file: p.file, workspace: p.workspace }
        const stored = l.state === 'ok' ? l.workflows.find(w => w.def.id === doc.id) : undefined
        baseRevision = stored?.def.revision ?? 0
        doc.revision = baseRevision + 1
      } else if ('adopt' in target) {
        const a = target.adopt
        const raw = parseYaml(a.text) as Record<string, unknown>
        doc = docOf({ ...sharedFromData(raw, a.kind, `${a.kind === 'fragment' ? FRAGMENTS_DIR : SHARED_DIR}/${a.id}.yaml`).def, kind: a.kind })
        if (a.base > 0) { const one = await api.sharedOne(a.kind, a.id); storedText = one.def.text; baseRevision = one.def.revision; doc.revision = baseRevision + 1 } else baseRevision = 0
      } else if ('new' in target) {
        if (target.from) {
          const one = await api.sharedOne(target.kind, target.from)
          doc = docOf(one.def); doc.id = ''; doc.name = `${doc.name} (copy)`; doc.revision = 1
        } else doc = emptyDoc(target.kind)
        baseRevision = 0
      } else {
        const one = await api.sharedOne(target.kind, target.id)
        doc = docOf(one.def)
        storedText = one.def.text
        baseRevision = one.def.revision
        doc.revision = baseRevision + 1
      }
      baseText = 'promote' in target || 'new' in target || 'adopt' in target ? '' : text()
      loadError = ''
    } catch (e) { loadError = (e as Error).message }
    if (disposed) return
    update()
    scheduleCompare(0)
    if (doc.origin.some(o => o.kind === 'braindump') || kind === 'workflow') void loadBraindumps()
  }
  async function loadBraindumps() {
    try { const c = await api.catalog() as CatalogViewResponse & { braindumps?: { id: string; title: string }[] }; braindumps.list = (c.braindumps ?? []).map(b => ({ id: b.id, title: b.title })) } catch { braindumps.list = [] }
    for (const g of doc.origin) if (g.kind === 'braindump' && g.braindump) void braindumpText(g.braindump)
    if (!disposed) update(false)
  }
  async function braindumpText(id: string) {
    if (!id || braindumps.text.has(id)) return
    braindumps.text.set(id, null)
    try { braindumps.text.set(id, (await api.catalogBraindump(id)).text ?? '') } catch { braindumps.text.set(id, '') }
    if (!disposed) update(false)
  }

  // ---- the draft, checked ----------------------------------------------------------------
  function draftDef(): SharedDef | null {
    try { return sharedFromData(parseYaml(text()), doc.kind, `${doc.kind === 'fragment' ? FRAGMENTS_DIR : SHARED_DIR}/${doc.id || 'draft'}.yaml`).def } catch { return null }
  }
  function issues(): { severity: 'error' | 'warning'; message: string; node?: string }[] {
    const out: { severity: 'error' | 'warning'; message: string; node?: string }[] = []
    if (!ID_PATTERN.test(doc.id)) out.push({ severity: 'error', message: 'The id is missing or not a valid id (a-z 0-9 . _ -, starting with a letter or digit).' })
    if (isNew && listing?.state === 'ok' && (doc.kind === 'fragment' ? listing.fragments : listing.workflows).some(x => x.def.id === doc.id)) out.push({ severity: doc.kind === 'workflow' && ('promote' in target || 'adopt' in target) ? 'warning' : 'error', message: `A ${doc.kind === 'fragment' ? 'fragment' : 'shared workflow'} "${doc.id}" exists: saving makes revision ${doc.revision} of it.` })
    let raw: unknown
    try { raw = parseYaml(text()) } catch (e) { out.push({ severity: 'error', message: (e as Error).message }); return out }
    const r = sharedFromData(raw, doc.kind, `${doc.kind === 'fragment' ? FRAGMENTS_DIR : SHARED_DIR}/${doc.id || 'draft'}.yaml`)
    for (const i of r.issues) out.push({ severity: 'error', message: `${i.path.replace(/^[^:]*: /, '')}: ${i.message}` })
    if (!r.issues.length && listing?.state === 'ok') {
      const others = [...listing.workflows, ...listing.fragments].map(x => x.def).filter(d => !(d.kind === r.def.kind && d.id === r.def.id) && d.path !== '(built-in freework)')
      const L = lib()
      L.fragments = new Map([...[...L.fragments.values()].filter(f => !(r.def.kind === 'fragment' && f.id === r.def.id)), ...(r.def.kind === 'fragment' ? [r.def] : [])].map(f => [f.id, f]))
      for (const p of checkLibrary([...others, r.def], L)) out.push({ severity: 'error', message: p })
    }
    // A parameter declared and never used is a warning ({{name}} used and not declared is an error above).
    const used = new Set(placeholdersIn({ intent: doc.intent, serves: doc.serves, nodes: doc.nodes }))
    if (doc.name.includes('{{')) for (const m of doc.name.matchAll(/\{\{\s*([a-z][a-z0-9_.]*)\s*\}\}/g)) used.add(m[1])
    for (const k of Object.keys(doc.parameters)) if (!used.has(k)) out.push({ severity: 'warning', message: `parameter ${k} is declared and no text uses {{${k}}}` })
    for (const [i, g] of doc.origin.entries()) {
      if (g.kind !== 'braindump') continue
      if (!g.braindump) { out.push({ severity: 'error', message: `origin ${i + 1}: choose the braindump` }); continue }
      const t = braindumps.text.get(g.braindump)
      if (t === '') out.push({ severity: 'warning', message: `origin ${i + 1}: braindump ${g.braindump} cannot be read here` })
      else if (t && (g.passage ?? '').trim() && !squash(t).includes(squash(g.passage ?? ''))) out.push({ severity: 'error', message: `origin ${i + 1}: the passage is not in braindump ${g.braindump} (the store refuses it)` })
      if (!(g.passage ?? '').trim()) out.push({ severity: 'error', message: `origin ${i + 1}: the passage is empty` })
    }
    const m = markOf({ origin: doc.origin })
    if (m) out.push({ severity: 'warning', message: `${MARK_WORDS[m]}: your save takes it as yours (a wish of yours is added to its origin)` })
    for (const [id, ps] of Object.entries(graph?.problems ?? {})) for (const p of ps) out.push({ severity: 'error', message: `${id}: ${p}`, node: id })
    return out
  }
  const squash = (t: string) => t.replace(/\s+/g, '')

  // ---- editing ------------------------------------------------------------------------
  function uniqueId(base: string): string { let id = base.replace(/[^a-z0-9._-]/g, '-').replace(/^[^a-z0-9]+/, '') || 'node'; for (let i = 2; id in doc.nodes; i++) id = `${base}-${i}`; return id }
  function addNode(id: string, spec: Record<string, unknown>) {
    const k = uniqueId(id)
    doc.nodes[k] = spec
    const sel = selection?.kind === 'node' ? selection.id : null
    if (sel && sel in doc.nodes && sel !== k && !doc.edges.some(e => e.from === sel)) doc.edges.push({ from: sel, to: k })
    if (doc.kind === 'fragment') { if (!doc.entry) doc.entry = k; if (!doc.exit || doc.exit === sel) doc.exit = k }
    selection = { kind: 'node', id: k }
    palette.hidden = true
    update()
  }
  function connect(from: string, to: string) {
    if (from === to || doc.edges.some(e => e.from === from && e.to === to)) return
    doc.edges.push({ from, to })
    update()
  }
  function deleteNode(id: string) {
    delete doc.nodes[id]; delete layout.nodes[id]
    doc.edges = doc.edges.filter(e => e.from !== id && e.to !== id)
    if (doc.entry === id) doc.entry = ''
    if (doc.exit === id) doc.exit = ''
    selection = null
    update()
  }
  function drawPalette() {
    const L = lib()
    const item = (label: string, hint: string, f: () => void, iconName = 'plus') => h('button.add-node', { role: 'menuitem', onclick: f }, icon(iconName, 'icon small'), h('span', h('strong', label), h('span.small.muted', ` ${hint}`)))
    palette.replaceChildren()
    append(palette, [h('div.palette-head', 'Written out (a node of this file)'), h('div.palette-group', ...(['study', 'do', 'talk', 'review', 'delegate'] as const).map(t => item(TYPE_LABEL[t] ?? t, t, () => addNode(t, { type: t, name: TYPE_LABEL[t] ?? t, description: '' }), t))),
      !Object.values(doc.nodes).some(n => n.system === WORKFLOW_TALK) ? h('div.palette-group', item('Workflow talk', 'the core\'s built-in consultation', () => addNode(WORKFLOW_TALK, { system: WORKFLOW_TALK }), 'talk')) : null,
      h('div.palette-head', 'Your node templates (placed by id, at their present revision)'), h('div.palette-group', ...[...L.templates.values()].map(t => item(t.name, `template ${t.id} r${t.revision}`, () => addNode(t.id, { template: t.id }), t.type))),
      h('div.palette-head', 'Fragments (a position its nodes take)'), h('div.palette-group', ...[...L.fragments.values()].filter(f => !(doc.kind === 'fragment' && f.id === doc.id)).map(f => item(f.name || f.id, `fragment ${f.id} r${f.revision}: ${Object.keys(f.nodes).join(' → ')}`, () => addNode(f.id, { fragment: f.id }), 'list')))])
  }

  // ---- the side panel: the selection, or the file's settings --------------------------------
  const field = (label: string, input: HTMLElement, hint?: string) => h('label.field', h('span', label), input, hint ? h('span.small.muted', hint) : null)
  const textInput = (value: string, set: (v: string) => void, o: { rows?: number; placeholder?: string; label: string; disabled?: boolean }) => {
    const el = o.rows ? h('textarea', { rows: o.rows, value, placeholder: o.placeholder ?? '', 'aria-label': o.label, disabled: !!o.disabled }) : h('input', { value, placeholder: o.placeholder ?? '', 'aria-label': o.label, disabled: !!o.disabled })
    el.addEventListener('input', () => { set((el as HTMLInputElement).value); update(false, true) })
    return el
  }
  function nodePanel(id: string): HTMLElement {
    const spec = doc.nodes[id]
    const form = graph?.forms[id] ?? 'written'
    const n = graph?.workflow.nodes[id]
    const card = h('section.card', h('div.row', h('h3', n?.name || id), h('span.chip', FORM_LABEL[form]), h('span.toolbar-fill'), h('button.small', { onclick: () => { selection = null; update(false) } }, 'Close')), h('p.small.muted', h('code', id)))
    const setOrDrop = (k: string, v: string) => { if (v) spec[k] = v; else delete spec[k] }
    if (form === 'written') {
      append(card, [
        field('Type', h('select', { 'aria-label': 'Node type', onchange: (e: Event) => { spec.type = (e.target as HTMLSelectElement).value; update() } }, ['study', 'do', 'talk', 'review', 'delegate'].map(t => h('option', { value: t, selected: spec.type === t }, `${TYPE_LABEL[t]} (${t})`)))),
        field('Name — the card label', textInput(String(spec.name ?? ''), v => { spec.name = v }, { label: 'Node name' })),
        field('Description — for the agent performing it', textInput(String(spec.description ?? ''), v => { spec.description = v }, { rows: 7, label: 'Node description' }), 'Parameters: {{name}}; always {{project}} and {{project.name}}.'),
        field('Guide — given when the node starts (agdev core run start)', textInput(String(spec.guide ?? ''), v => setOrDrop('guide', v), { rows: 4, label: 'Node guide', placeholder: 'a text, or <project>:<path>' }), 'What an agent must know only at this node; parameters as in the description.'),
        spec.type === 'talk' ? field('Confirms', textInput(String(spec.confirms ?? ''), v => setOrDrop('confirms', v), { label: 'Confirms', placeholder: 'result: a talk that confirms the result' })) : null,
        field('Repositories (bindings, comma-separated)', textInput(Array.isArray(spec.repositories) ? (spec.repositories as string[]).join(', ') : '', v => { const l = v.split(',').map(x => x.trim()).filter(Boolean); if (l.length) spec.repositories = l; else delete spec.repositories }, { label: 'Repositories', placeholder: 'none: a do or study node binds all of the project\'s; project: the root' })),
        spec.type === 'delegate' ? field('Delegate to workflow (project/workflow or workflow)', textInput(`${spec.project ? `${String(spec.project)}/` : ''}${String(spec.workflow ?? '')}`, v => { const [a, b] = v.includes('/') ? v.split('/') : ['', v]; setOrDrop('project', a.trim()); setOrDrop('workflow', b.trim()) }, { label: 'Delegate target' })) : null,
      ])
    } else if (form === 'template') {
      const t = lib().templates.get(String(spec.template))
      card.append(t ? h('div.preview-slot', templateCard(t, h('div.small.muted', `template ${t.id} r${t.revision}`))) : h('p.banner.error.small', `The catalog has no template "${String(spec.template)}".`))
      card.append(h('p.small.muted', 'A template node is the template at its present revision. Only what an override may change is this file\'s; empty means the template\'s.'))
      for (const k of ['name', 'description', 'confirms', 'guide'] as const) {
        const own = typeof spec[k] === 'string'
        const input = textInput(own ? String(spec[k]) : '', v => setOrDrop(k, v), { rows: k === 'description' || k === 'guide' ? 6 : undefined, label: `Override ${k}`, placeholder: t ? String((t as unknown as Record<string, unknown>)[k] ?? '') : '' })
        card.append(h('div.field', h('span', `${k}${own ? ' — this file\'s' : ' — the template\'s'}`), input, own ? h('button.small', { onclick: () => { delete spec[k]; update() } }, 'Use the template\'s') : null))
      }
      const reposOwn = Array.isArray(spec.repositories)
      card.append(h('div.field', h('span', `repositories${reposOwn ? ' — this file\'s' : ' — the template\'s (none: a do or study node binds all)'}`), textInput(reposOwn ? (spec.repositories as string[]).join(', ') : '', v => { const l = v.split(',').map(x => x.trim()).filter(Boolean); if (l.length) spec.repositories = l; else delete spec.repositories }, { label: 'Override repositories' }), reposOwn ? h('button.small', { onclick: () => { delete spec.repositories; update() } }, 'Use the template\'s') : null))
      if (Array.isArray(spec.expectations)) card.append(h('div.field', h('span', 'expectations — this file\'s'), h('pre.small', stringify(spec.expectations)), h('button.small', { onclick: () => { delete spec.expectations; update() } }, 'Use the template\'s')))
    } else if (form === 'system') {
      append(card, [
        h('p.small', 'The core\'s built-in consultation: the run graph is presented and agreed here. Its text is the core\'s; this file may append a note.'),
        h('details', h('summary.small', 'Its text'), h('pre.small.pre', WORKFLOW_TALK_INSTRUCTIONS)),
        field('Note (appended)', textInput(String(spec.note ?? ''), v => setOrDrop('note', v), { rows: 4, label: 'Workflow talk note' })),
      ])
    } else {
      const fid = String(spec.fragment)
      const pspec: PositionSpec = { ...(spec.with ? { with: spec.with as PositionSpec['with'] } : {}), ...(spec.replace ? { replace: spec.replace as PositionSpec['replace'] } : {}), ...(spec.omit ? { omit: spec.omit as string[] } : {}) }
      append(card, [
        h('p.small', 'A position the fragment\'s nodes take. ', h('a', { href: sharedHref('fragment', fid), target: '_blank' }, `Fragment ${fid}`), ' — for each of its nodes, what is this workflow\'s own:'),
        positionPanel(fid, pspec, lib(), false, next => { delete spec.with; delete spec.replace; delete spec.omit; Object.assign(spec, next); update(false, true) }),
        h('button.small', { title: 'Replace the position by its nodes, written out in this file; it no longer follows the fragment', onclick: () => { if (confirm(`Write the nodes of ${fid} out in this file? It no longer follows the fragment.`)) ownNodes(id) } }, 'Make these nodes this workflow\'s own'),
      ])
    }
    card.append(h('div.row', h('button.danger.small', { onclick: () => deleteNode(id) }, 'Delete node')))
    return card
  }
  // A position → its expanded nodes, written out (template nodes stay {template} when unchanged).
  function ownNodes(at: string) {
    const spec = doc.nodes[at]
    const L = lib()
    const f = L.fragments.get(String(spec.fragment))
    if (!f) return
    const problems: string[] = []
    const g = expandGraph({ ...f, kind: 'workflow', nodes: { [at]: spec }, edges: [], entry: undefined, exit: undefined, path: 'draft' } as SharedDef, L, problems)
    const inner = Object.entries(g.nodes)
    const entry = inner.find(([, n]) => n.fragment?.entry)?.[0], exit = inner.find(([, n]) => n.fragment?.exit)?.[0]
    delete doc.nodes[at]
    const rename = new Map<string, string>()
    for (const [k, n] of inner) {
      const id = k in doc.nodes ? uniqueId(k) : k
      rename.set(k, id)
      doc.nodes[id] = { type: n.type, name: n.name, description: n.description, ...(n.confirms ? { confirms: n.confirms } : {}), ...(n.repositories.length ? { repositories: n.repositories } : {}) }
    }
    const inside = g.edges.map(e => ({ from: rename.get(e.from)!, to: rename.get(e.to)! }))
    doc.edges = [...doc.edges.flatMap(e => e.from === at ? [{ from: rename.get(exit!)!, to: e.to }] : e.to === at ? [{ from: e.from, to: rename.get(entry!)! }] : [e]), ...inside]
    if (doc.entry === at) doc.entry = rename.get(entry!)!
    if (doc.exit === at) doc.exit = rename.get(exit!)!
    selection = null
    update()
  }
  function edgePanel(i: number): HTMLElement {
    const e = doc.edges[i]
    return h('section.card', h('h3', 'Edge'), h('p', `${e.from} → ${e.to}`), h('div.row', h('button.danger.small', { onclick: () => { doc.edges.splice(i, 1); selection = null; update() } }, 'Delete edge'), h('button.small', { onclick: () => { selection = null; update(false) } }, 'Close')))
  }
  function settingsPanel(): HTMLElement[] {
    const d = doc
    const out: HTMLElement[] = []
    const file = h('section.card', h('h3', d.kind === 'fragment' ? 'Fragment' : 'Shared workflow'),
      isNew ? field('Id (the file name; never reused)', textInput(d.id, v => { d.id = v.trim() }, { label: 'Id', placeholder: d.kind === 'fragment' ? 'review-loop' : 'release-check' })) : h('p.small', h('code', `${d.kind === 'fragment' ? FRAGMENTS_DIR : SHARED_DIR}/${d.id}.yaml`), ` · saving makes revision ${d.revision}`),
      field('Name', textInput(d.name, v => { d.name = v }, { label: 'Name' })),
      field('Intent', textInput(d.intent, v => { d.intent = v }, { rows: 6, label: 'Intent' }), d.kind === 'workflow' ? 'What every run of it is for. {{name}} for a parameter.' : 'What the fragment does where it is put.'),
      field('Serves (required)', textInput(d.serves.when, v => { d.serves.when = v }, { rows: 2, label: 'Serves', placeholder: 'Which requests it is for, in their words; one or two sentences' }), d.kind === 'workflow' ? 'Read by whoever chooses a workflow for a request (agdev core workflows), beside the project\'s other workflows. 300 characters at most.' : 'What it can stand for at freework\'s placeholder or a position.'),
      field('Not', textInput(d.serves.not ?? '', v => { d.serves.not = v || undefined }, { rows: 1, label: 'Serves: not', placeholder: 'Optional: what looks like it and belongs elsewhere (name where)' })),
      field('Needs', textInput(d.serves.needs ?? '', v => { d.serves.needs = v || undefined }, { rows: 1, label: 'Serves: needs', placeholder: 'Optional: what a request must bring' })))
    if (d.kind === 'workflow') file.append(field('Scope', h('select', { 'aria-label': 'Scope', onchange: (e: Event) => { d.scope = (e.target as HTMLSelectElement).value as Doc['scope']; update() } },
      h('option', { value: 'on-reference', selected: d.scope === 'on-reference' }, 'on-reference — projects whose project.yaml names it'), h('option', { value: 'every-project', selected: d.scope === 'every-project' }, 'every-project — every project has it'))))
    else {
      const ids = Object.keys(d.nodes)
      const sel = (cur: string, set: (v: string) => void, label: string) => h('select', { 'aria-label': label, onchange: (e: Event) => { set((e.target as HTMLSelectElement).value); update() } }, h('option', { value: '' }, '—'), ids.map(k => h('option', { value: k, selected: cur === k }, k)))
      file.append(h('div.row', field('Entry', sel(d.entry, v => { d.entry = v }, 'Entry')), field('Exit', sel(d.exit, v => { d.exit = v }, 'Exit'))))
    }
    out.push(file)
    if (d.kind === 'workflow') {
      const params = h('section.card', h('h3', 'Parameters'), h('p.small.muted', 'What differs per project inside the texts: {{name}} in the intent, names and descriptions. {{project}} and {{project.name}} are always there.'))
      for (const [k, p] of Object.entries(d.parameters)) {
        params.append(h('div.param-row',
          h('div.row', h('code', `{{${k}}}`), h('label.check', h('input', { type: 'checkbox', checked: !!p.required, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) p.required = true; else delete p.required; update() } }), h('span', 'required')), h('span.toolbar-fill'), h('button.small.danger', { onclick: () => { delete d.parameters[k]; update() } }, 'Remove')),
          textInput(p.description, v => { p.description = v }, { label: `${k} description`, placeholder: 'what the project gives here' }),
          h('div.row', h('label.check', h('input', { type: 'checkbox', checked: p.default !== undefined, onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) p.default = ''; else delete p.default; update() } }), h('span', 'a default')), p.default !== undefined ? textInput(p.default, v => { p.default = v }, { label: `${k} default` }) : null)))
      }
      const newName = h('input', { placeholder: 'new_parameter', 'aria-label': 'New parameter name', size: 16 }) as HTMLInputElement
      params.append(h('div.row', newName, h('button.small', { onclick: () => { const k = newName.value.trim(); if (!/^[a-z][a-z0-9_]{0,31}$/.test(k) || (BUILTIN_PARAMETERS as readonly string[]).includes(k) || k in d.parameters) { alert('A parameter name is a-z 0-9 _ (starting with a letter), not project, and not used yet.'); return } d.parameters[k] = { description: '' }; update() } }, 'Add parameter')))
      out.push(params)
      const doc2 = d.documentation as { policy?: string; plan?: boolean; reports?: boolean; final?: boolean }
      const steps = (['plan', 'reports', 'final'] as const).map(s => h('label.check', h('input', { type: 'checkbox', checked: !!doc2[s], disabled: doc2.policy !== 'custom', onchange: (e: Event) => { doc2[s] = (e.target as HTMLInputElement).checked; update() } }), h('span', s)))
      out.push(h('section.card', h('h3', 'Guides, execution and intake'),
        field('Guides of the workflow itself (one per line; another project\'s as <project>:<path>)', textInput(d.guides.join('\n'), v => { d.guides = v.split('\n').map(x => x.trim()).filter(Boolean) }, { rows: 3, label: 'Guides' }), 'A project\'s own guides stay in its reference.'),
        h('div.row', field('Lane', textInput(d.execution.lane ?? '', v => { if (v.trim()) d.execution.lane = v.trim(); else delete d.execution.lane }, { label: 'Lane', placeholder: 'the project\'s' })), field('Session', textInput(d.execution.session ?? '', v => { if (v.trim()) d.execution.session = v.trim(); else delete d.execution.session }, { label: 'Session', placeholder: 'the project\'s' }))),
        h('label.check', h('input', { type: 'checkbox', checked: d.intake.requests !== false, onchange: (e: Event) => { d.intake = { ...d.intake, requests: (e.target as HTMLInputElement).checked }; update() } }), h('span', 'Accepts requests (a person\'s, a delegation\'s)')),
        field('Documentation', h('select', { 'aria-label': 'Documentation policy', onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; d.documentation = v === 'custom' ? { policy: 'custom', plan: false, reports: false, final: true } : { policy: v }; update() } }, ['default', 'manual', 'custom'].map(p => h('option', { value: p, selected: doc2.policy === p }, p)))),
        doc2.policy === 'custom' ? h('div.row', ...steps) : null))
    }
    // workflow_oriented p3 ex2: where it comes from — a person's words (wish), a braindump passage, runs,
    // an agent's proposal, an import. A wish is a full origin, of the same rank as a braindump.
    const origin = h('section.card', h('h3', 'Origin'), h('p.small.muted', 'What it stands on. A person\'s own words (wish) and a braindump passage are full origins; from runs and an agent\'s proposal are marked until a person takes it. A passage must be in its braindump; a quote, in the message or request it names.'))
    const blank = (k: OriginKind): SharedOrigin => k === 'wish' ? { kind: 'wish', by: stored(), said: '' } : k === 'braindump' ? { kind: 'braindump', braindump: '', passage: '' } : k === 'runs' ? { kind: 'runs' } : k === 'agent' ? { kind: 'agent', by: '' } : { kind: 'external', repository: '', commit: '', id: '', revision: 1 }
    const set = (o: Record<string, unknown>, k: string, v: string) => { if (v.trim()) o[k] = v; else delete o[k] }
    d.origin.forEach((g, i) => {
      const n = i + 1
      const kindSel = h('select', { 'aria-label': `Origin ${n} kind`, disabled: g.kind === 'external', onchange: (e: Event) => { d.origin[i] = blank((e.target as HTMLSelectElement).value as OriginKind); if (d.origin[i].kind === 'braindump' && !braindumps.list) void loadBraindumps(); update() } }, ...ORIGIN_KINDS.filter(k => k !== 'external' || g.kind === 'external').map(k => h('option', { value: k, selected: k === g.kind }, k)))
      const head = h('div.row', kindSel, h('span.toolbar-fill'), h('button.small.danger', { onclick: () => { d.origin.splice(i, 1); update() } }, 'Remove'))
      const o = g as unknown as Record<string, unknown>
      const fields: (HTMLElement | null)[] = []
      if (g.kind === 'wish') fields.push(
        textInput(g.by, v => { g.by = v }, { label: `Origin ${n} by`, placeholder: 'whose words (a person)' }),
        textInput(g.said ?? '', v => set(o, 'said', v), { label: `Origin ${n} said`, placeholder: '<conversation>#<message>, <project>/<workflow>/<run>, or the words themselves' }),
        textInput(g.quote ?? '', v => set(o, 'quote', v), { rows: 2, label: `Origin ${n} quote`, placeholder: 'the words, as said (checked against the message or request)' }))
      else if (g.kind === 'braindump') {
        const options = braindumps.list ?? []
        const t = g.braindump ? braindumps.text.get(g.braindump) : undefined
        fields.push(
          h('div.row', h('select', { 'aria-label': `Origin ${n} braindump`, onchange: (e: Event) => { g.braindump = (e.target as HTMLSelectElement).value; void braindumpText(g.braindump); update() } }, h('option', { value: '' }, braindumps.list ? '— choose a braindump —' : 'reading the catalog…'), ...options.map(b => h('option', { value: b.id, selected: b.id === g.braindump }, `${b.id} — ${b.title}`)), g.braindump && !options.some(b => b.id === g.braindump) ? h('option', { value: g.braindump, selected: true }, g.braindump) : null),
            g.braindump ? h('a.small', { href: braindumpHref(g.braindump), target: '_blank' }, 'open') : null),
          textInput(g.passage ?? '', v => { g.passage = v }, { rows: 3, label: `Origin ${n} passage`, placeholder: 'the passage, as the braindump has it' }),
          t && (g.passage ?? '').trim() && !squash(t).includes(squash(g.passage ?? '')) ? h('p.small.error', 'Not in the braindump: copy the passage as it is written there.') : null,
          textInput(g.note ?? '', v => set(o, 'note', v), { label: `Origin ${n} note`, placeholder: 'note (optional): how it follows' }))
      } else if (g.kind === 'runs') fields.push(
        textInput((g.sequence ?? []).join(' → '), v => { const x = v.split(/→|->|,/).map(y => y.trim()).filter(Boolean); if (x.length) g.sequence = x; else delete g.sequence }, { label: `Origin ${n} sequence`, placeholder: 'the chain of nodes the runs built (a → b → c)' }),
        textInput(g.runs ? String(g.runs) : '', v => { const x = Number(v); if (Number.isInteger(x) && x > 0) g.runs = x; else delete g.runs }, { label: `Origin ${n} runs`, placeholder: 'how many runs' }),
        textInput((g.projects ?? []).join(', '), v => { const x = v.split(',').map(y => y.trim()).filter(Boolean); if (x.length) g.projects = x; else delete g.projects }, { label: `Origin ${n} projects`, placeholder: 'which projects' }),
        textInput(g.note ?? '', v => set(o, 'note', v), { label: `Origin ${n} note`, placeholder: 'note (optional)' }))
      else if (g.kind === 'agent') fields.push(
        textInput(g.by, v => { g.by = v }, { label: `Origin ${n} agent`, placeholder: 'the agent that proposed it unasked' }),
        textInput(g.run ?? '', v => set(o, 'run', v), { label: `Origin ${n} run`, placeholder: '<project>/<workflow>/<run> (optional)' }),
        textInput(g.note ?? '', v => set(o, 'note', v), { label: `Origin ${n} note`, placeholder: 'note (optional)' }))
      else fields.push(h('p.small', `Imported from ${g.repository} (${g.id} r${g.revision} at ${g.commit.slice(0, 7)})${g.adapted ? ', adapted' : ''}: kept as it is.`))
      origin.append(h('div.ground-row', head, ...fields))
    })
    origin.append(h('button.small', { onclick: () => { d.origin.push(blank('wish')); update() } }, 'Add an origin'))
    out.push(origin)
    out.push(h('details.card', h('summary.small', 'The file as it will be written'), h('pre.small', text())))
    return out
  }

  // ---- who is affected --------------------------------------------------------------------
  function scheduleCompare(ms = 1200) {
    if (compareTimer) clearTimeout(compareTimer)
    compareTimer = setTimeout(() => void compare(), ms)
  }
  async function compare() {
    const t = text()
    if (!doc.id || !ID_PATTERN.test(doc.id) || issues().some(i => i.severity === 'error' && !/is not in braindump|grounds/.test(i.message))) { affected = null; affectedError = 'Fix the problems above to see who is affected.'; drawAffected(); return }
    if (t === affectedFor && affected) return
    compareAbort?.abort()
    compareAbort = new AbortController()
    affectedBusy = true; drawAffected()
    try { affected = await api.sharedCompare(doc.kind, doc.id, t, compareAbort.signal); affectedFor = t; affectedError = '' } catch (e) { if ((e as Error).name === 'AbortError' || /abort/i.test((e as Error).message)) return; affectedError = (e as Error).message; affected = null }
    affectedBusy = false
    if (!disposed) drawAffected()
  }
  const diffPre = (d: string) => h('pre', d.split('\n').map(l => h(`div.diff-line${l.startsWith('+') ? '.add' : l.startsWith('-') ? '.del' : ''}`, l)))
  function drawAffected() {
    strip.replaceChildren()
    affectedBox.replaceChildren()
    const stale = !!affected && affectedFor !== text()
    strip.append(h('strong', 'Who is affected: '))
    if (affectedBusy) strip.append(h('span.muted', 'checking against every project…'))
    if (affectedError) strip.append(h('span.muted', affectedError))
    if (affected) {
      const counts = (states: string[]) => Object.entries(states.reduce<Record<string, number>>((m, s) => { m[s] = (m[s] ?? 0) + 1; return m }, {})).map(([s, n]) => `${n} ${s}`).join(', ')
      if ('projects' in affected && affected.projects) strip.append(h('span', `${affected.projects.length} project${affected.projects.length === 1 ? '' : 's'}${affected.projects.length ? `: ${counts(affected.projects.map(p => p.state))}` : ''}`))
      if ('positions' in affected && affected.positions) strip.append(h('span', `${affected.positions.length} position${affected.positions.length === 1 ? '' : 's'}${affected.positions.length ? `: ${counts(affected.positions.map(p => p.state))}` : ''}`))
      append(strip, [h('span', ` · ${affected.runs.length} run${affected.runs.length === 1 ? '' : 's'} in progress keep${affected.runs.length === 1 ? 's' : ''} ${affected.runs.length ? 'their revision' : '—'}`), stale ? h('span.muted', ' (for an earlier edit; checking again)') : null, h('a.small', { href: '#', onclick: (e: Event) => { e.preventDefault(); affectedBox.scrollIntoView({ behavior: 'smooth' }) } }, ' details')])
    }
    affectedBox.append(h('h2', 'Who is affected, and save'))
    if (!affected) affectedBox.append(h('p.muted', affectedBusy ? 'Checking…' : affectedError || 'Not checked yet.'))
    else {
      if ('projects' in affected && affected.projects) {
        affectedBox.append(h('h3', 'Projects'), affected.projects.length ? h('ul.affected-list', affected.projects.map(p => h(`li.state-${p.state}`, h('a', { href: `#/ws/${encodeURIComponent(p.workspace)}` }, h('strong', p.project)), ` · ${p.state}`,
          p.ownCopy ? h('span.chip.warn', { title: 'Its own file of this id wins: its runs are not affected' }, `own copy ${p.ownCopy}`) : null,
          p.lacking?.length ? h('span.chip.warn', `lacks ${p.lacking.join(', ')}: fill it in the project's Shared workflows`) : null,
          p.problems?.length ? h('ul.small', p.problems.map(x => h('li.error', x))) : null, p.problem ? h('p.small.error', p.problem) : null,
          p.diff ? h('details', h('summary.small', 'What its materialization changes'), diffPre(p.diff)) : null))) : h('p.small.muted', 'No project has it (on-reference: a project refers to it in its Shared workflows).'))
      }
      if ('positions' in affected && affected.positions) {
        affectedBox.append(h('h3', 'Positions that hold it'), affected.positions.length ? h('ul.affected-list', affected.positions.map(p => h(`li.state-${p.state}`, h('strong', p.use.kind === 'shared' ? `${p.use.ownerKind === 'fragment' ? 'fragment' : 'shared workflow'} ${p.use.owner}` : `${p.use.project} · ${p.use.workflow}`), ` @${p.use.at} · ${p.state}`,
          p.problems?.length ? h('ul.small', p.problems.map(x => h('li.error', x))) : null, p.diff ? h('details', h('summary.small', 'What changes there'), diffPre(p.diff)) : null))) : h('p.small.muted', 'No workflow puts it at a position.'))
      }
      affectedBox.append(h('h3', 'Runs in progress'), affected.runs.length ? h('ul.affected-list.small', affected.runs.map(r => h('li', h('a', { href: r.href }, `${r.project} · ${r.workflow}/${r.run}`), ` keeps r${r.revision} (${r.state})`))) : h('p.small.muted', 'None. A run keeps the revision it was made from; a new run gets the new one.'))
      if (affected.check.length) affectedBox.append(h('h3', 'The store with this change'), h('ul.diagnostics', affected.check.map(x => h('li.error', x))))
    }
    affectedBox.append(saveForm())
  }

  // ---- save ------------------------------------------------------------------------------------
  const messageInput = h('input', { placeholder: 'one line: what changes and why', 'aria-label': 'Commit message', size: 60 }) as HTMLInputElement
  function saveForm(): HTMLElement {
    const errs = issues().filter(i => i.severity === 'error')
    const box = h('div.save-form', h('h3', `Save revision ${doc.revision}`),
      listing?.state === 'ok' ? h('p.small.muted', listing.source.kind === 'catalog' ? `One commit of ${listing.source.repository} by ${who.value.trim() || '(your name)'}. Runs in progress keep their revision.` : 'Written to the area\'s workflows/ folder.') : null,
      field('Message', messageInput), saveMessage,
      conflict ? h('div.banner.warn', h('strong', `Someone saved revision ${conflict.revision} meanwhile. `), 'Your edit is kept. What they changed against the revision you started from:', diffPre(lineDiff(baseText, conflict.text).filter((x, i, a) => x.op !== ' ' || a.slice(Math.max(0, i - 2), i + 3).some(y => y.op !== ' ')).map(x => `${x.op} ${x.line}`).join('\n')),
        h('div.row', h('button', { onclick: () => { baseRevision = conflict!.revision; doc.revision = conflict!.revision + 1; baseText = conflict!.text; storedText = conflict!.text; conflict = null; update() } }, `Keep my edit on top of r${conflict.revision}`), h('a.button', { href: sharedHref(doc.kind, doc.id) }, 'Leave and read theirs'))) : null,
      h('div.row', h('button.primary', { disabled: busy || !!errs.length || !writable() || (!dirty() && !isNew), onclick: () => void save() }, `Save revision ${doc.revision}`),
        errs.length ? h('span.small.error', `${errs.length} problem${errs.length === 1 ? '' : 's'} first`) : null,
        !isNew ? h('a.button', { href: sharedHref(doc.kind, doc.id) }, 'Leave without saving') : h('a.button', { href: '#/shared' }, 'Leave without saving')))
    if (afterSave) box.append(adoptOffer())
    return box
  }
  async function save() {
    const by = who.value.trim()
    if (!by) { saveMessage = h('div.banner.error', 'Enter your name (top right): the catalog records who changed what.'); drawAffected(); return }
    busy = true; saveMessage = h('p.muted', 'Saving…'); drawAffected()
    try {
      // general_workflow p5: an adoption says where it came from.
      const adoptMessage = adoptPending && 'adopt' in target ? (target.adopt.proposal ? `Adopt from braindump ${target.adopt.proposal.braindump}, adapted in the editor: ${doc.kind === 'fragment' ? 'fragment' : 'shared workflow'} ${doc.id} revision ${doc.revision}` : target.adopt.source === 'runs' ? `${doc.kind === 'fragment' ? 'Fragment' : 'Shared workflow'} ${doc.id} revision ${doc.revision}, made from a chain runs built by hand (usage reading)` : `Adopt ${doc.kind === 'fragment' ? 'fragment' : 'shared workflow'} example ${doc.id} from ${target.adopt.source}, adapted in the editor, as revision ${doc.revision}`) : undefined
      const r = await api.sharedPut(doc.kind, doc.id, { text: text(), by, message: messageInput.value.trim() || adoptMessage, expectRevision: baseRevision })
      saveMessage = h('div.banner.ok', `${r.message} `, h('a', { href: sharedHref(doc.kind, doc.id) }, 'Open it'))
      // The file as saved is the new base; the next save is the next revision.
      storedText = text(); baseRevision = r.revision; doc.revision = r.revision + 1; baseText = text(); isNew = false
      // general_workflow p5: an adapted proposal from a braindump is recorded as adopted with this commit.
      if (adoptPending && 'adopt' in target && target.adopt.proposal) { const pr = target.adopt.proposal; void api.catalogWorkflowDecide(pr.braindump, pr.n, 'record', by, pr.reading, { ...(r.commit ? { commit: r.commit } : {}), revision: r.revision }).catch(() => {}) }
      adoptPending = false
      conflict = null; messageInput.value = ''
      if (promotion) afterSave = { workspace: promotion.workspace, id: doc.id }
      void api.sharedList(true).then(l => { listing = l; if (!disposed) update(false) })
    } catch (e) {
      const d = (e as ApiError).detail as { code?: string; current?: { revision: number; text: string } | null } | undefined
      if (d?.code === 'shared-stale' && d.current) { conflict = d.current; saveMessage = null }
      else saveMessage = h('div.banner.error', (e as Error).message)
    }
    busy = false
    update(false)
  }
  function reviewSave() { affectedBox.scrollIntoView({ behavior: 'smooth' }); scheduleCompare(0) }

  // step 4: after a promotion is saved, the project's file can become a reference.
  function adoptOffer(): HTMLElement {
    const o = afterSave!
    const values: Record<string, string> = {}
    const params = Object.entries(doc.parameters)
    const box = h('div.banner', h('strong', `Refer to it from ${promotion?.project}? `), `Its own ${promotion?.file} stays until it is removed; a reference in its project.yaml makes the project use the shared one (adopt --refer).`,
      ...params.map(([k, p]) => h('label.field', h('span', `${k}${p.required ? ' (required)' : ''} — ${p.description}`), (() => { const i = h('input', { placeholder: p.default ?? '', 'aria-label': `Value of ${k}` }) as HTMLInputElement; i.addEventListener('input', () => { if (i.value) values[k] = i.value; else delete values[k] }); return i })())),
      h('div.row', h('button.primary', { onclick: () => void (async () => {
        try {
          const r = await api.putSharedReference(o.workspace, o.id, Object.keys(values).length ? { with: values } : {}, who.value.trim())
          saveMessage = h('div.banner.ok', `${r.message} Remove the project's own ${promotion?.file} in its editor (or agdev core workflow shared adopt --refer) for the reference to take effect.`)
        } catch (e) { saveMessage = h('div.banner.error', (e as Error).message) }
        afterSave = null; drawAffected()
      })() }, 'Add the reference'), h('button', { onclick: () => { afterSave = null; drawAffected() } }, 'Not now')))
    return box
  }

  // ---- drawing ----------------------------------------------------------------------------------
  function update(rebuildSide = true, quiet = false) {
    crumbs.replaceChildren(h('a', { href: '#/' }, 'agdev'), h('span.sep', '/'), h('a', { href: '#/shared' }, 'Shared workflows'), h('span.sep', '/'),
      !isNew ? h('a', { href: sharedHref(doc.kind, doc.id) }, doc.name || doc.id) : h('span.muted', 'promote' in target ? `Share ${target.promote.id}` : 'adopt' in target ? (target.adopt.proposal ? `${target.adopt.base ? `Revise ${target.adopt.id}` : `New ${target.adopt.id}`} from braindump ${target.adopt.proposal.braindump}` : (target.adopt.source === 'runs' ? `New fragment ${target.adopt.id} from runs` : `Adopt ${target.adopt.id} from ${target.adopt.source.replace(/\.git$/, '').split('/').slice(-2).join('/')}`)) : `New ${doc.kind === 'fragment' ? 'fragment' : 'shared workflow'}`),
      h('span.sep', '/'), h('span.muted', dirty() ? 'Edit · unsaved' : 'Edit'))
    banners.replaceChildren()
    if (loadError) { banners.append(h('div.banner.error', loadError)); return }
    if (!listing) { banners.append(h('p.muted', 'Reading…')); return }
    if (listing.state !== 'ok') { banners.append(h('div.banner.error', listing.problem)); return }
    if (!listing.writable) banners.append(sourceBanner(listing))
    if (promotion) banners.append(h('div.banner', h('strong', `Proposed from ${promotion.project}/${promotion.file}. `), 'Nothing is written until you save. ',
      promotion.taken.length ? h('details', h('summary.small', `Taken out (the project's, ${promotion.taken.length})`), h('ul.small', promotion.taken.map(t => h('li', t)))) : null,
      promotion.proposed.length ? h('details', h('summary.small', `Proposed (${promotion.proposed.length}): templates and fragments where nodes equal them`), h('ul.small', promotion.proposed.map(t => h('li', t)))) : null,
      h('p.small.muted', 'Give it grounds and, where projects differ, parameters; then save.')))
    const L = lib()
    graph = storedGraph({ id: doc.id, name: doc.name, intent: doc.intent, nodes: doc.nodes, edges: doc.edges }, L, layout)
    layout = graph.workflow.layout
    if (selection?.kind === 'node' && !(selection.id in doc.nodes)) selection = null
    if (selection?.kind === 'edge' && !doc.edges[selection.index]) selection = null
    // The canvas's edges are doc.edges filtered to known nodes; an edge index is the same when all are known.
    const errs = new Set(Object.keys(graph.problems))
    canvas.render(graph.workflow, { repositories: [], workflows: [], errorNodes: errs, readonly: !writable(), positions: graph.positions, notes: cardNotes(graph, { nodes: doc.nodes }, L) }, selection)
    const list = issues()
    issuesEl.replaceChildren(...list.map(i => h(`li.${i.severity}`, i.node ? h('a', { href: '#', onclick: (e: Event) => { e.preventDefault(); selection = { kind: 'node', id: i.node! }; update() } }, i.message) : i.message)))
    if (rebuildSide) side.replaceChildren(...(selection?.kind === 'node' ? [nodePanel(selection.id)] : selection?.kind === 'edge' ? [edgePanel(selection.index)] : settingsPanel()))
    saveTop.disabled = !writable()
    if (!quiet) drawAffected()
    else { const s = side.querySelector('details.card pre'); if (s) s.textContent = text() }
    scheduleCompare()
  }

  void load()
  update()
  return { dispose: () => { disposed = true; if (compareTimer) clearTimeout(compareTimer); compareAbort?.abort(); for (const f of offs) f() }, isDirty: () => dirty() && !disposed }
}
