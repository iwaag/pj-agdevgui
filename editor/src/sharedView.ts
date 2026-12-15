// Shared workflows (general_workflow p4, #/shared; docs/shared-workflows.md): the
// workflows of no project and the fragments of the owner's catalog, where they are
// read from, which projects refer to each and where each fragment is put; one of them
// read-only with its graph, parameters, guides, origin and revisions, and its
// materialization for one referring project. Writing is the editor's (sharedEdit.ts).
import { sharedChoicesCard } from './choicesParts.ts'
import { stringify } from 'yaml'
import { api, type NodeCatalogView, type SharedKind, type SharedListing, type SharedMaterialized, type SharedOne, type SharedRuns } from './api.ts'
import { append, h, short, when } from './dom.ts'
import { Canvas, type Selection } from './canvas.ts'
import { templateCard } from './nodesView.ts'
import { cardNotes, chainOrder, FORM_LABEL, libraryOf, storedGraph } from './sharedModel.ts'
import { displayToggle, isSimple, onDisplay } from './displayMode.ts'
import { expandGraph, externalOf, markOf, MARK_WORDS, originLine, saidRef, type Library, type SharedDef } from '../shared/sharedWorkflow.ts'
import { icon } from './icons.ts'
import type { ViewHandle } from './main.ts'
import { publishedChip, publishedMap, publishedOf, publishedSection, type PublishedMap } from './sharedPublic.ts'
import { ADOPT_KEY } from './sharedEdit.ts'
import { stringify as toYaml } from 'yaml'
type UsageView = import('../shared/views/sharedUsage.ts').UsageView

export const sharedHref = (kind: SharedKind, id: string, workspace?: string) => `#/shared/${kind}/${encodeURIComponent(id)}${workspace ? `/for/${encodeURIComponent(workspace)}` : ''}`
export const braindumpHref = (id: string) => `#/catalog/braindump/${id.split('/').map(encodeURIComponent).join('/')}`

type OkListing = Extract<SharedListing, { state: 'ok' }>
type Use = OkListing['fragments'][number]['usedBy'][number]

const useLabel = (u: Use) => u.kind === 'shared' ? `${u.ownerKind === 'fragment' ? 'fragment ' : ''}${u.owner} @${u.at}` : `${u.project} · ${u.workflow} @${u.at}`
const specWords = (u: { with?: string[]; replace?: string[]; omit?: string[] }) => [u.replace?.length ? `own ${u.replace.join(', ')}` : '', u.with?.length ? `own texts of ${u.with.join(', ')}` : '', u.omit?.length ? `without ${u.omit.join(', ')}` : ''].filter(Boolean).join(' · ')
export function useHref(u: Use): string {
  if (u.kind === 'shared') return sharedHref(u.ownerKind, u.owner)
  return `#/ws/${encodeURIComponent(u.workspace)}/wf/${encodeURIComponent(u.file)}`
}

// general_workflow p5: a row adopted from another owner's published example.
export const ownerOf = (repository: string) => repository.replace(/\.git$/, '').split('/').slice(-2, -1)[0] || repository
// workflow_oriented p3 ex2: where it comes from. A person's own words (wish) and a braindump are full
// origins; only what came from below (runs, an agent's proposal) that no person has taken is marked.
export const markChip = (d: SharedDef) => { const m = markOf(d); return m ? h('span.chip.warn', { title: `${MARK_WORDS[m]}. A person takes it as theirs by saving it from here, by approving it in a make-workflow review, or by linking a braindump passage from a braindump's card.` }, m === 'runs' ? 'from runs' : m === 'agent' ? 'agent\'s proposal' : 'origin not recorded') : null }
export function originChip(d: SharedDef): HTMLElement | null {
  const o = externalOf(d)
  if (o) return h('span.chip', { title: `Adopted from ${o.repository} (${o.id} r${o.revision} at ${o.commit.slice(0, 7)})${o.adapted ? ', adapted' : ''}${o.by ? ` by ${o.by}` : ''}. It is this installation's own.` }, `imported from ${ownerOf(o.repository)} · upstream r${o.revision}`)
  if (markOf(d) || d.path === '(built-in freework)') return null
  const kinds = [...new Set(d.origin.map(x => x.kind))]
  return h('span.chip.ok', { title: d.origin.map(originLine).join('\n') }, kinds.join(' · '))
}
// The item's Origin section.
export function originSection(d: SharedDef, child: boolean, braindumpHref: (id: string) => string): HTMLElement {
  const m = markOf(d)
  const box = h('section.card', { dataset: { section: 'origin' } }, h('h3', 'Origin'), m ? h('p.small.warn', `Marked: ${MARK_WORDS[m]}.`) : null)
  if (!d.origin.length) { box.append(h('p.small.muted', d.path === '(built-in freework)' ? 'The core\'s built-in freework.' : 'Not recorded.')); return box }
  for (const o of d.origin) {
    if ('withheld' in o && o.withheld) { box.append(h('div.grounds-item', h('span.chip', o.kind), h('span.small.muted', ` ${originLine(o)}`))); continue }
    if (o.kind === 'wish') box.append(h('div.grounds-item', h('span.chip.ok', 'wish'), ` ${o.by}`, o.said ? h('span.small', ' — ', saidRef(o.said) ? h('code', o.said) : o.said) : null, o.quote ? h('blockquote.small', o.quote) : null, o.review ? h('p.small.muted', `taken in ${o.review}${o.at ? `, ${o.at.slice(0, 10)}` : ''}`) : null))
    else if (o.kind === 'braindump') box.append(h('div.grounds-item', h('span.chip.ok', 'braindump'), ' ', h('a', { href: braindumpHref(o.braindump!) }, o.braindump), h('blockquote.small', o.passage ?? ''), o.note ? h('p.small.muted', o.note) : null))
    else box.append(h('div.grounds-item', h('span.chip', o.kind), h('span.small', ` ${originLine(o)}`)))
  }
  if (child) box.append(h('p.small.muted', 'The texts stay with the parent\'s catalog; the kinds are shown.'))
  return box
}

// Where the store is read from, and on a child that it is the parent's.
export function sourceBanner(v: { source: SharedOne['source']; sourceLine: string; child: SharedOne['child']; writable: boolean }): HTMLElement {
  if (v.child) return h(`div.banner${v.child.stale ? '.warn' : ''}`, h('strong', 'The parent\'s shared workflows: '), `read from ${v.child.web} at ${short(v.child.commit)}${v.child.stale ? ` — stale, the last validated commit (validated ${when(v.child.validatedAt)}): the parent cannot be reached` : ''}. Read-only here: they are changed on the parent. A project here refers to them, or makes its own copy, in its own view. `,
    v.child.page ? h('a', { href: v.child.page, target: '_blank', rel: 'noopener' }, 'Open the parent\'s Shared workflows') : null)
  const s = v.source
  return h('p.small.muted.source', s.kind === 'catalog' ? `Read from the owner's catalog ${s.repository} at ${short(s.last)} (the last commit that changed workflows/ or node-catalog.json). Every save is one commit of the catalog.` : s.kind === 'area' ? `Read from ${s.dir} (this installation's area: no catalog configured). A save writes the file there.` : 'No shared workflow of its own: the core\'s built-in freework. A save writes the area\'s workflows/ folder.')
}

// A small graph of a fragment: its nodes as the template cards of User nodes, entry to
// exit, nested fragments' nodes marked with where they come from.
export function fragmentRow(def: SharedDef, lib: Library): HTMLElement {
  const problems: string[] = []
  const g = expandGraph(def, lib, problems, [def.id])
  const order = chainOrder(g.nodes, g.edges, g.entry)
  const row = h('div.fragment-row')
  order.forEach((k, i) => {
    const n = g.nodes[k]
    const nested = n.fragment && n.fragment.id !== def.id ? n.fragment.id : null
    if (i) row.append(h('span.arrow', { 'aria-hidden': 'true' }, '→'))
    row.append(templateCard(n, h('div.small.muted', h('code', k), k === g.entry ? ' · entry' : k === g.exit ? ' · exit' : '', nested ? h('span.nested-mark', ` · from ${nested}`) : null, n.template ? ` · template ${n.template.id}` : '')))
  })
  return h('div', row, problems.length ? h('ul.diagnostics', problems.map(p => h('li.warning', p))) : null)
}

export function renderSharedView(root: HTMLElement, parts: string[]): ViewHandle {
  const [kindPart, idPart, forPart, wsPart] = parts
  const one = (kindPart === 'workflow' || kindPart === 'fragment') && idPart ? { kind: kindPart as SharedKind, id: idPart } : null
  let disposed = false
  const offs: (() => void)[] = []
  const refresh = h('button.d-only', { onclick: () => void (one ? loadOne(true) : loadList(true)) }, 'Refresh')
  const crumbs = h('div.crumbs', h('a', { href: '#/' }, 'agdev'), h('span.sep', '/'), one ? h('a', { href: '#/shared' }, 'Shared workflows') : h('span.muted', 'Shared workflows'))
  const header = h('header.topbar', crumbs, h('div.top-actions', h('a.button', { href: '#/catalog' }, 'Catalog'), h('a.button', { href: '#/nodes' }, 'User nodes'), refresh, displayToggle()))
  const main = h('main.shared-view')
  root.append(header, main)
  let templates: NodeCatalogView | null = null
  const lib = (fragments: SharedDef[]): Library => libraryOf(templates?.state === 'ok' ? templates.catalog.templates : [], fragments)

  // ---- the list ------------------------------------------------------------------------
  let listing: SharedListing | null = null
  let error = ''
  // general_workflow p5: what is published as an example (read after the list: the facts are slower).
  let pub: { map: PublishedMap | null; problem: string } = { map: null, problem: '' }
  const loadPublished = (fresh = false) => void publishedMap(fresh).then(p => { pub = p; if (!disposed) { if (one) drawOne(); else drawList() } }, () => {})
  // general_workflow p5: what finished runs did with them (slower: read after the list).
  let usage: UsageView | null = null
  let usageError = ''
  const loadUsage = (fresh = false) => void api.sharedUsage({ fresh }).then(u => { usage = u; usageError = '' }, e => { usageError = (e as Error).message }).then(() => { if (!disposed) { if (one) drawOne(); else drawList() } })
  async function loadList(fresh = false) {
    loadPublished(fresh)
    loadUsage(fresh)
    try { [listing, templates] = await Promise.all([api.sharedList(fresh), templates && !fresh ? Promise.resolve(templates) : api.nodeCatalog()]); error = '' } catch (e) { error = (e as Error).message }
    if (!disposed) drawList()
  }
  function drawList() {
    main.replaceChildren()
    const intro = h('section.card', h('h2', 'Shared workflows'),
      h('p.d-only', 'Workflows of no project, and fragments: parts of a graph with one entry and one exit that a workflow puts at a position. A project has every every-project one and the on-reference ones its project.yaml names; a run is given the shared workflow materialized for its project, and keeps the revision it was made from.'),
      h('p.s-only.hero-purpose', 'The common flows every project, or the projects that refer to them, use.'))
    main.append(intro)
    if (error) { main.append(h('div.banner.error', 'The shared workflows cannot be read from the service: ', error)); return }
    if (!listing) { main.append(h('p.muted', 'Reading the shared workflows…')); return }
    if (listing.state !== 'ok') { main.append(h('div.banner.error', h('strong', 'Unavailable: '), listing.problem, ' — nothing else is used instead.')); return }
    const v = listing
    const L = lib(v.fragments.map(f => f.def))
    intro.append(sourceBanner(v))
    if (v.writable) intro.append(h('div.row', h('a.button', { href: '#/shared/new/workflow' }, icon('plus', 'icon small'), 'New shared workflow'), h('a.button', { href: '#/shared/new/fragment' }, icon('plus', 'icon small'), 'New fragment'), h('a.button', { href: '#/serves', title: 'Every workflow\'s serves text, to correct or confirm (workflow_oriented p3 ex1)' }, 'What each workflow serves')))
    else intro.append(h('div.row', h('a.button', { href: '#/serves' }, 'What each workflow serves')))
    if (v.problems.length) intro.append(h('ul.diagnostics', v.problems.map(p => h('li.error', p))))
    // workflow_oriented p3 ex2: what no person has taken yet, with the one thing to do.
    const marked = [...v.workflows, ...v.fragments].map(x => x.def).filter(d => markOf(d))
    if (marked.length && v.writable) main.append(h('div.banner.warn', h('strong', `Waiting for you (${marked.length}): `), 'no person has said these are how they want such work to go. Open each, read it, and press ', h('em', 'Take it as mine'), ' if it is right — or leave it. ', ...marked.map((d, i) => [i ? ', ' : '', h('a', { href: sharedHref(d.kind, d.id) }, d.name || d.id)])))
    main.append(candidatesCard(v.writable))
    main.append(sharedChoicesCard()) // workflow_oriented p3: beside Candidates
    const rows = v.workflows.map(w => {
      const d = w.def
      const lacking = w.referring.filter(r => r.lacking.length)
      const params = Object.entries(d.parameters ?? {})
      return h('tr', { dataset: { shared: d.id } },
        h('td', h('a', { href: sharedHref('workflow', d.id) }, h('strong', d.name)), h('div.small.muted', h('code', d.id)), originChip(d), markChip(d)),
        h('td', `r${d.revision}`, h('div', publishedChip(publishedOf(pub.map, 'workflow', d.id), d.revision))),
        h('td', h(`span.chip${d.scope === 'every-project' ? '.ok' : ''}`, d.scope)),
        h('td.d-only', params.length ? h('div.chips', params.map(([k, p]) => h(`span.chip${p.required ? '.warn' : ''}`, { title: `${p.description}${p.required ? ' (required)' : ''}${p.default !== undefined ? `; default: ${p.default}` : ''}` }, `${k}${p.required ? ' *' : ''}`))) : h('span.muted', '—')),
        h('td', h('span', { title: w.referring.map(r => `${r.project}${r.reference ? ' (refers)' : ''}${r.ownCopy ? ` — own copy ${r.ownCopy} wins` : ''}`).join('\n') }, `${w.referring.length} project${w.referring.length === 1 ? '' : 's'}`),
          lacking.length ? h('div', h('span.chip.warn', { title: lacking.map(r => `${r.project}: ${r.lacking.join(', ')}`).join('\n') }, `${lacking.length} lack a required value`)) : null,
          w.referring.some(r => r.ownCopy) ? h('div.small.muted', `${w.referring.filter(r => r.ownCopy).length} with an own copy`) : null),
        h('td.d-only', w.fragments.length ? h('div.chips', w.fragments.map(f => h('a.chip', { href: sharedHref('fragment', f) }, f))) : h('span.muted', '—')))
    })
    main.append(h('section.card', { dataset: { section: 'workflows' } }, h('h2', `Shared workflows (${v.workflows.length})`),
      h('table.shared-table', h('thead', h('tr', h('th', 'Name'), h('th', 'Revision'), h('th', 'Scope'), h('th.d-only', 'Parameters'), h('th', 'Projects'), h('th.d-only', 'Fragments'))), h('tbody', rows))))
    main.append(h('section.card', { dataset: { section: 'fragments' } }, h('h2', `Fragments (${v.fragments.length})`),
      v.fragments.length ? h('div.fragment-list', v.fragments.map(f => h('div.fragment-item', { dataset: { fragment: f.def.id } },
        h('div.row', h('a', { href: sharedHref('fragment', f.def.id) }, h('strong', f.def.name || f.def.id)), h('code.small', f.def.id), h('span.chip', `r${f.def.revision}`), publishedChip(publishedOf(pub.map, 'fragment', f.def.id), f.def.revision), originChip(f.def), markChip(f.def), h('span.small.muted', `${f.def.entry} … ${f.def.exit}`)),
        fragmentRow(f.def, L),
        h('div.small', h('span.muted', 'Used in: '), f.usedBy.length ? h('span.chips', f.usedBy.map(u => h('a.chip', { href: useHref(u), title: specWords(u) || 'as the fragment has it' }, useLabel(u), specWords(u) ? h('span.small', ` · ${specWords(u)}`) : null))) : h('span.muted', 'no workflow puts it at a position (a run may, with agdev core run adjust --fragment)'))))) : h('p.muted', 'No fragments.')))
    main.append(h('p.small.muted.d-only', `${v.projects.length} projects read here. A project's own workflow file of the same id wins over a shared one (the project's knowledge).`))
  }

  // general_workflow p5: Candidates. Chains of nodes runs built by hand several times, in several
  // projects, that are no fragment: shown, never adopted by themselves. Open as a draft makes a new
  // fragment of one in the editor, its origin `runs` (marked until a person takes it: your save does).
  function candidatesCard(writable: boolean): HTMLElement {
    const box = h('section.card.shared-candidates', { dataset: { section: 'candidates' } }, h('h2', 'Candidates'))
    if (usageError) { box.append(h('p.small.muted', `What runs did cannot be read now: ${usageError}`)); return box }
    if (!usage) { box.append(h('p.small.muted', 'Reading the finished runs…')); return box }
    const cs = usage.candidates.filter(c => !c.like).slice(0, 8)
    const parts = usage.candidates.filter(c => c.like).slice(0, 4)
    box.append(h('p.small.muted', `From ${usage.runs} completed runs of ${usage.projectsRead} projects: chains of nodes built by hand in at least three runs of at least two projects that are no fragment. A candidate comes from below: it becomes a fragment only by your save, which takes it as yours (its origin: from runs, and your wish).`))
    const open = (c: UsageView['candidates'][number]) => {
      const id = c.sequence.join('-').replace(/[^a-z0-9-]/g, '').slice(0, 40)
      const nodes: Record<string, Record<string, unknown>> = {}
      const keys: string[] = []
      for (const n of c.nodes) { let k = n.key.replace(/[^a-z0-9_-]/g, '') || n.type; for (let i = 2; k in nodes; i++) k = `${n.key}-${i}`; keys.push(k); nodes[k] = n.template ? { template: n.template } : { type: n.type, name: n.name, description: n.description } }
      const text = toYaml({ schema: 'ag.shared-workflow.v1', id, name: c.sequence.join(' → '), revision: 1, origin: [{ kind: 'runs', sequence: c.sequence, runs: c.runs, projects: c.projects }], intent: `Made from ${c.runs} runs of ${c.projects.join(', ')} that built ${c.sequence.join(' → ')} by hand (general_workflow p5 usage reading). Say what it is for before saving.`, nodes, edges: keys.slice(1).map((k, i) => ({ from: keys[i], to: k })), entry: keys[0], exit: keys[keys.length - 1] }, { lineWidth: 0 })
      try { sessionStorage.setItem(ADOPT_KEY, JSON.stringify({ kind: 'fragment', id, text, base: 0, source: 'runs' })) } catch { return }
      location.hash = '#/shared/adopt'
    }
    const row = (c: UsageView['candidates'][number]) => h('li.pub-item', h('div.pub-line', h('span.pub-name', h('div.chips', c.sequence.map((x, i) => [i ? h('span.arrow', '→') : null, h('span.chip', x)]))), h('span.small', `${c.runs} runs · ${c.projects.length} projects`),
      writable && !c.like ? h('button.small', { onclick: () => open(c) }, 'Open as a draft') : null),
      h('div.small.muted', c.like ? `${c.like}: built by hand where the fragment exists · ` : '', c.projects.join(', '), ' · e.g. ', ...c.examples.slice(0, 3).map((u, i) => [i ? ', ' : '', h('a', { href: u.href }, `${u.project}/${u.workflow}/${u.run}`)])))
    box.append(cs.length ? h('ul.pub-items', cs.map(row)) : h('p.small.muted', 'None.'))
    if (parts.length) box.append(h('details.small.d-only', h('summary', `Built by hand where a fragment exists (${parts.length})`), h('ul.pub-items', parts.map(row))))
    return box
  }
  // An item's runs (In runs).
  function inRunsSection(kind: SharedKind, id: string): HTMLElement {
    const box = h('section.card', { dataset: { section: 'in-runs' } }, h('h3', 'In runs'))
    if (usageError) { box.append(h('p.small.muted', usageError)); return box }
    if (!usage) { box.append(h('p.small.muted', 'Reading the finished runs…')); return box }
    const x = kind === 'fragment' ? usage.fragments.find(f => f.id === id) : usage.workflows.find(w => w.id === id)
    if (!x) { box.append(h('p.small.muted', 'Not in the reading.')); return box }
    const by = Object.entries(x.byProject).sort((a, b) => b[1] - a[1])
    box.append(h('p.small', `${x.runs.length} completed run${x.runs.length === 1 ? '' : 's'} of ${usage.runs} read${by.length ? `: ${by.map(([p, n]) => `${p} ${n}`).join(', ')}` : ''}.`))
    if ('specs' in x && Object.keys(x.specs).length) box.append(h('p.small', 'Specialized: ', Object.entries(x.specs).map(([k, n]) => `${k} ${n}`).join(' · ')))
    const same = kind === 'fragment' ? usage.sameSpec.find(s => s.fragment === id) : undefined
    if (same) box.append(h('p.small.warn', `Specialized the same way in ${same.uses} of ${same.of} uses (${same.spec}): maybe the default is not the usual case.`))
    if (kind === 'workflow' && id === 'freework' && usage.placeholder.length) box.append(h('div.small', h('strong', 'At the placeholder'), h('ul', usage.placeholder.map(p => h('li', `${p.runs.length} · ${p.label} `, ...p.runs.slice(0, 3).map((u, i) => [i ? ', ' : '(', h('a', { href: u.href }, `${u.project}/${u.run}`), i === Math.min(2, p.runs.length - 1) ? ')' : ''])))))) 
    if (x.runs.length) box.append(h('details.small', h('summary', 'The runs'), h('ul', x.runs.slice(-20).reverse().map(u => h('li', h('a', { href: u.href }, `${u.project} · ${u.workflow}/${u.run}`), ` r${u.revision ?? '?'}${u.spec && u.spec !== 'as it is' ? ` · ${u.spec}` : ''} · ${u.at.slice(0, 10)}`)))))
    else box.append(h('p.small.muted', 'Never used by a completed run yet.'))
    return box
  }

  // ---- one ---------------------------------------------------------------------------------
  let data: SharedOne | null = null
  let runs: SharedRuns | null = null
  let selection: Selection = null
  let previewWs = forPart === 'for' && wsPart ? wsPart : ''
  let preview: SharedMaterialized | null = null
  let previewError = ''
  let previewBusy = false
  let allFragments: SharedDef[] = []
  const canvas = new Canvas({ select: sel => { selection = sel; drawDetail(); drawGraph() }, move: () => {}, connect: () => {} }, { autoHeight: { min: 260, max: 560 } })
  canvas.setMode('compact')
  const pcanvas = new Canvas({ select: () => {}, move: () => {}, connect: () => {} }, { autoHeight: { min: 240, max: 520 } })
  pcanvas.setMode('compact')
  offs.push(onDisplay(d => { canvas.setSimple(d === 'simple'); pcanvas.setSimple(d === 'simple'); drawGraph(); drawPreview() }))
  canvas.setSimple(isSimple()); pcanvas.setSimple(isSimple())
  const detail = h('div.shared-detail')
  const previewBox = h('section.card.shared-preview')
  async function loadOne(fresh = false) {
    if (!one) return
    loadPublished(fresh)
    loadUsage(fresh)
    try {
      const [d, t, l] = await Promise.all([api.sharedOne(one.kind, one.id), templates && !fresh ? Promise.resolve(templates) : api.nodeCatalog(), api.sharedList(fresh)])
      data = d; templates = t; allFragments = l.state === 'ok' ? l.fragments.map(f => f.def) : []; error = ''
    } catch (e) { error = (e as Error).message }
    if (!disposed) drawOne()
    void api.sharedRuns(one.kind, one.id).then(r => { runs = r; if (!disposed) drawOne() }, () => {})
    if (previewWs && one.kind === 'workflow') void loadPreview(previewWs)
  }
  async function loadPreview(ws: string) {
    if (!one) return
    previewWs = ws; preview = null; previewError = ''; previewBusy = true; drawPreview()
    try { preview = await api.sharedMaterialize(one.id, ws) } catch (e) { previewError = (e as Error).message }
    previewBusy = false
    if (!disposed) drawPreview()
  }
  let graph: ReturnType<typeof storedGraph> | null = null
  function drawGraph() {
    if (!data || !graph) return
    canvas.render(graph.workflow, { repositories: [], workflows: [], errorNodes: new Set(Object.keys(graph.problems)), readonly: true, positions: graph.positions, notes: cardNotes(graph, data.def, lib(allFragments)) }, selection)
  }
  function drawDetail() {
    detail.replaceChildren()
    if (!data || !graph || selection?.kind !== 'node') { detail.append(h('p.small.muted', 'Select a card to read how the file states that node.')); return }
    const id = selection.id
    const spec = data.def.nodes[id]
    const n = graph.workflow.nodes[id]
    if (!spec || !n) return
    const form = graph.forms[id]
    append(detail, [
      h('h3', n.name || id, ' ', h('span.chip', FORM_LABEL[form])),
      h('p.small.muted', h('code', id)),
      form === 'fragment' ? h('p.small', 'A position the fragment\'s nodes take. ', h('a', { href: sharedHref('fragment', spec.fragment as string) }, `Open the fragment ${spec.fragment as string}`), graph.positions[id]?.label ? ` — here: ${graph.positions[id].label}` : '') : null,
      form === 'template' ? h('p.small', `The node template ${spec.template as string} of the catalog at its present revision. `, h('a', { href: '#/nodes' }, 'User nodes')) : null,
      form !== 'fragment' ? h('p.small.pre', n.description) : null,
      h('details.d-only', h('summary.small', 'As stored'), h('pre.small', stringify({ [id]: spec }, { lineWidth: 0 }))),
      graph.problems[id] ? h('ul.diagnostics', graph.problems[id].map(p => h('li.error', p))) : null,
    ])
  }
  function drawPreview() {
    previewBox.replaceChildren()
    if (!data || !one || one.kind !== 'workflow' || !data.referring) return
    const refs = data.referring
    const select = h('select', { 'aria-label': 'Project to preview', onchange: (e: Event) => { const v = (e.target as HTMLSelectElement).value; history.replaceState(null, '', v ? sharedHref('workflow', one.id, v) : sharedHref('workflow', one.id)); if (v) void loadPreview(v); else { previewWs = ''; preview = null; drawPreview() } } },
      h('option', { value: '' }, '— choose a referring project —'), ...refs.map(r => h('option', { value: r.workspace, selected: r.workspace === previewWs }, `${r.project}${r.lacking.length ? ' (lacks a required value)' : ''}${r.ownCopy ? ' (own copy wins)' : ''}`)))
    append(previewBox, [h('h2', 'For one project'), h('p.small.muted.d-only', 'What a new run of it is given in that project: parameters filled in, fragments and templates expanded, repositories, execution and guides resolved.'), h('label.field.inline', h('span', 'Project'), select)])
    if (previewBusy) previewBox.append(h('p.muted', 'Materializing…'))
    if (previewError) previewBox.append(h('div.banner.error', previewError))
    if (!preview) return
    const ref = refs.find(r => r.workspace === preview!.workspace)
    append(previewBox, [
      ref?.ownCopy ? h('div.banner.warn', `${preview.project} has its own ${ref.ownCopy}, which wins: its runs use that, not this.`) : null,
      preview.problems.length ? h('ul.diagnostics', preview.problems.map(p => h('li.error', p))) : null,
      h('div.canvas-box', pcanvas.el),
      h('h3', 'How it was resolved'),
      h('ul.preview-notes.small', preview.notes.map(n => h('li', n))),
      preview.reference ? h('details', h('summary.small', 'The project.yaml reference'), h('pre.small', stringify(preview.reference, { lineWidth: 0 }))) : h('p.small.muted', 'No reference in project.yaml: every-project, with what the project resolves.'),
      h('div.row', h('a.button', { href: `#/ws/${encodeURIComponent(preview.workspace)}/wf/${encodeURIComponent(`shared:${one.id}`)}` }, 'Open it in the project'), h('a.button', { href: `#/ws/${encodeURIComponent(preview.workspace)}` }, `Project ${preview.project}`)),
      h('details.d-only', h('summary.small', 'The materialized text'), h('pre.small', preview.text)),
    ])
    pcanvas.render(preview.workflow, { repositories: [], workflows: [], errorNodes: new Set(), readonly: true }, null)
    requestAnimationFrame(() => pcanvas.fit())
  }
  // general_workflow p5: retire (the file removed, the id never reused), refused while it is used.
  let retireNote: HTMLElement | null = null
  async function retire() {
    if (!one || !data) return
    let who = ''
    try { who = localStorage.getItem('workflow-editor.actor') ?? '' } catch { who = '' }
    try {
      const dry = await api.sharedRetire(one.kind, one.id, who || 'someone', { dryRun: true })
      const by = prompt(`${dry.message}\n\nRetire ${one.kind} ${one.id}? Its id is never reused. Your name:`, who)?.trim()
      if (!by) return
      const why = prompt('Why (one line, recorded with it)?', '')?.trim() || undefined
      const r = await api.sharedRetire(one.kind, one.id, by, { ...(why ? { why } : {}) })
      try { localStorage.setItem('workflow-editor.actor', by) } catch { /* per-viewer convenience only */ }
      retireNote = h('div.banner.ok', r.message, ' ', h('a', { href: '#/shared' }, 'Back to the list'))
    } catch (e) { retireNote = h('div.banner.error', (e as Error).message) }
    if (!disposed) drawOne()
  }
  // workflow_oriented p3 ex2: a marked one (from runs, an agent's proposal) is taken by a person as theirs here.
  let takeNote: HTMLElement | null = null
  function takeBox(d: SharedDef): HTMLElement | null {
    if (!markOf(d) || !data || data.child || !data.writable) return takeNote
    let who = ''
    try { who = localStorage.getItem('workflow-editor.actor') ?? '' } catch { who = '' }
    const name = h('input', { type: 'text', value: who, placeholder: 'your name', 'aria-label': 'Your name' }) as HTMLInputElement
    const words = h('textarea', { rows: 2, placeholder: '(optional) in your words, why this is how such work should go', 'aria-label': 'Your words' }) as HTMLTextAreaElement
    const go = async () => {
      const by = name.value.trim()
      if (!by) { takeNote = h('div.banner.error', 'Write your name first.'); drawOne(); return }
      try {
        const r = await api.sharedTake(d.kind, d.id, by, words.value.trim() || undefined)
        try { localStorage.setItem('workflow-editor.actor', by) } catch { /* per-viewer convenience only */ }
        takeNote = h("div.banner.ok", r.message); await loadOne(true)
      } catch (e) { takeNote = h('div.banner.error', (e as Error).message) }
      if (!disposed) drawOne()
    }
    return h('section.card.attention', { dataset: { section: 'take' } },
      h('h3', 'Waiting for you: take it, or leave it'),
      h('p.small', `No person has said this is how they want such work to go: it ${markOf(d) === 'runs' ? 'was found in what runs did' : 'was proposed by an agent'}. Read the graph and Serves above. If it is right as it is, take it as yours: your name (and, if you like, your words) is added to its origin and the mark goes away. Nothing else changes — not the revision, not what runs are given.`),
      h('p.small.muted', 'If it is not right: leave it marked (nothing happens), edit it (your save takes it too), or retire it.'),
      h('div.row', name), words, h('div.row', h('button.primary', { onclick: () => void go() }, 'Take it as mine')), takeNote)
  }
  function drawOne() {
    main.replaceChildren()
    if (!one) return
    crumbs.replaceChildren(h('a', { href: '#/' }, 'agdev'), h('span.sep', '/'), h('a', { href: '#/shared' }, 'Shared workflows'), h('span.sep', '/'), h('span.muted', data?.def.name || one.id))
    if (error) { main.append(h('div.banner.error', error)); return }
    if (!data) { main.append(h('p.muted', 'Reading…')); return }
    const d = data.def
    const L = lib(allFragments)
    graph = storedGraph(d, L)
    const params = Object.entries(d.parameters ?? {})
    const title = h('section.card', h('div.row', h('h2', d.name || d.id), h('span.chip', d.kind === 'fragment' ? 'Fragment' : 'Shared workflow'), h('span.chip', `r${d.revision}`), d.kind === 'workflow' ? h(`span.chip${d.scope === 'every-project' ? '.ok' : ''}`, d.scope) : h('span.chip', `${d.entry} … ${d.exit}`), originChip(d), markChip(d),
      h('span.toolbar-fill'),
      data.writable ? h('a.button.primary', { href: `${sharedHref(one.kind, one.id)}/edit` }, 'Edit') : null,
      data.writable ? h('a.button', { href: `#/shared/new/${one.kind}/from/${encodeURIComponent(one.id)}` }, 'New from this') : null,
      data.web ? h('a.button.d-only', { href: data.web, target: '_blank', rel: 'noopener' }, 'In the catalog') : null,
      data.writable && data.path && d.path !== '(built-in freework)' ? h('button.danger.d-only', { onclick: () => void retire() }, 'Retire') : null),
      retireNote,
      h('p.small.muted', h('code', data.path)),
      sourceBanner(data))
    detail.replaceChildren()
    const side = h('div.shared-side',
      h('section.card', h('h3', 'Serves'), d.serves ? h('div', h('p', d.serves.when), d.serves.not ? h('p.small', h('strong', 'Not: '), d.serves.not) : null, d.serves.needs ? h('p.small', h('strong', 'Needs: '), d.serves.needs) : null) : h('p.warn', 'It does not say what it serves (serves.when).')),
      h('section.card', h('h3', 'Intent'), h('p.pre', d.intent || '—')),
      d.kind === 'workflow' ? h('section.card', h('h3', 'Parameters'), params.length ? h('ul.small', params.map(([k, p]) => h('li', h('code', `{{${k}}}`), p.required ? h('span.chip.warn', 'required') : null, ` ${p.description}`, p.default !== undefined ? h('span.muted', ` — default: ${p.default || '(empty)'}`) : null))) : h('p.small.muted', 'None. {{project}} and {{project.name}} are always there.')) : null,
      d.kind === 'workflow' ? h('section.card', h('h3', 'Guides and traits'), h('ul.small',
        h('li', 'Guides: ', d.guides?.length ? d.guides.join(', ') : h('span.muted', 'none of its own (a project\'s reference adds its own)')),
        h('li', 'Lane: ', d.execution?.lane || h('span.muted', 'the project\'s')), h('li', 'Session: ', d.execution?.session || h('span.muted', 'the project\'s')),
        h('li', 'Documentation: ', JSON.stringify(d.documentation ?? {})), h('li', 'Intake: ', d.intake ? JSON.stringify(d.intake) : 'requests'))) : null,
      originSection(d, !!data.child, braindumpHref),
      h('section.card', h('h3', `Revisions (${data.revisions.length})`), data.revisions.length ? h('ul.revision-list.small', data.revisions.map(r => h('li', data!.commitWeb ? h('a', { href: `${data!.commitWeb}${r.commit}`, target: '_blank', rel: 'noopener' }, h('code', short(r.commit))) : h('code', short(r.commit)), ` ${when(r.at)} · ${r.author}`, h('div.muted', r.subject)))) : h('p.small.muted', 'Not a catalog file here: no commits to show.')),
      data.child ? null : publishedSection(publishedOf(pub.map, one.kind, one.id), d.revision, pub.problem),
      inRunsSection(one.kind, one.id),
    )
    const users = d.kind === 'workflow'
      ? h('section.card', h('h2', `Projects (${data.referring?.length ?? 0})`), h('ul.affected-list', (data.referring ?? []).map(r => h(`li${r.lacking.length ? '.state-problem' : ''}`,
        h('a', { href: `#/ws/${encodeURIComponent(r.workspace)}` }, h('strong', r.project)), r.reference ? h('span.chip', 'refers') : h('span.chip.ok', 'every project'),
        r.ownCopy ? h('span.chip.warn', { title: 'The project\'s own file of this id wins over the shared one' }, `own copy ${r.ownCopy}`) : null,
        r.lacking.length ? h('span.chip.warn', `lacks ${r.lacking.join(', ')}`) : null,
        r.reference?.with ? h('div.small.muted', `with ${Object.entries(r.reference.with).map(([k, v]) => `${k}: ${v.length > 80 ? `${v.slice(0, 80)}…` : v}`).join('; ')}`) : null,
        r.reference?.execution ? h('div.small.muted', `execution ${JSON.stringify(r.reference.execution)}`) : null,
        h('a.small', { href: sharedHref('workflow', one.id, r.workspace), onclick: (e: Event) => { e.preventDefault(); history.replaceState(null, '', sharedHref('workflow', one.id, r.workspace)); void loadPreview(r.workspace); previewBox.scrollIntoView({ behavior: 'smooth' }) } }, ' preview')))))
      : h('section.card', h('h2', `Where it is put (${data.usedBy?.length ?? 0})`), (data.usedBy ?? []).length ? h('ul.affected-list', (data.usedBy ?? []).map(u => h('li', h('a', { href: useHref(u) }, useLabel(u)), specWords(u) ? h('span.small', ` · ${specWords(u)}`) : h('span.small.muted', ' · as the fragment has it')))) : h('p.small.muted', 'No workflow puts it at a position.'))
    const runBox = h('section.card', h('h2', 'Runs in progress'), !runs ? h('p.small.muted', 'Reading the runs…') : runs.runs.length ? h('ul.affected-list.small', runs.runs.map(r => h(`li${r.older ? '.state-changed' : ''}`, h('a', { href: r.href }, `${r.project} · ${r.workflow}/${r.run}`), ` r${r.revision}${r.older ? ` (older: the present revision is r${runs!.revision}; it keeps r${r.revision})` : ''} · ${r.state}`))) : h('p.small.muted', 'None: every run made from it has ended.'))
    append(main, [title, takeBox(d), h('div.shared-one', h('div', h('div.canvas-box', canvas.el), detail), side), users, d.kind === 'workflow' ? previewBox : null, runBox])
    drawGraph(); drawDetail(); drawPreview()
    requestAnimationFrame(() => canvas.fit())
  }

  if (one) { drawOne(); void loadOne() } else { drawList(); void loadList() }
  return { dispose: () => { disposed = true; for (const f of offs) f() }, isDirty: () => false }
}
