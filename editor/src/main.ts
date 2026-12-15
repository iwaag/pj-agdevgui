import { loadPerson } from './person.ts'
// Hash routes: #/ (projects, create and register), #/nodes (user nodes, p7/ex1), #/ws/<workspace>
// (project editor), #/ws/<workspace>/wf/<file> (the published workflow) and
// #/ws/<workspace>/run/<workflow>/<run>[/at/<devdocs commit>] (run view) and
// #/ws/<workspace>/wf/<file>/draft/<id> (a draft), .../wf/<file>/checkout (what a
// checkout holds), #/ws/<workspace>/run/<workflow>/<run>/definition[/<revision>]
// (what a run started with) (one graph, by source: p20, docs/drafts.md) and
// #/ws/<workspace>/run/<workflow>/<run>/io/<attempt>/<line> (one IO entry in full, p10)
// and #/context[/<workspace>[/<workflow>]] (the scoped context overview, p13)
// and #/cluster (the management relationships this installation knows, improve_multinodes p4)
// and #/execution (how runs are executed: the methods, doer p1)
// and #/usage (subscription windows and what executions used, retire_old_ui p1)
// and #/ws/<workspace>/review/<workflow>/<run>/<rv> (a human review round, p17)
// and #/catalog (the user's catalog: braindumps, reviews and the projects they ground, user_catalog p1;
// #/catalog/braindump/<id> opens that braindump's card)
// and #/shared[/<workflow|fragment>/<id>[/for/<workspace> | /edit]] | #/shared/new/<kind>[/from/<id>] (shared
// workflows and fragments, general_workflow p4).
// A trailing /context on Home (#/home/context), a project or a workflow opens
// that editor's Context section (p13 ex1).
import './styles.css'
import { renderHomeView } from './homeView.ts'
import { renderNodesView } from './nodesView.ts'
import { renderProjectView } from './projectView.ts'
import { renderRunView } from './runView.ts'
import { renderIoEntry } from './ioEntryView.ts'
import { renderReviewView } from './reviewView.ts'
import { renderWorkflowView } from './workflowView.ts'
import { renderContextChooser, renderContextView } from './contextView.ts'
import { renderUsageView } from './usageView.ts'
import { renderExecutionView } from './executionView.ts'
import { renderServesView } from './servesView.ts'
import { renderClusterView } from './clusterView.ts'
import { renderCatalogView } from './catalogView.ts'
import { renderSharedView } from './sharedView.ts'
import { ADOPT_KEY, renderSharedEditor } from './sharedEdit.ts'
import { closeReader } from './contextParts.ts'
import { loadSite, markSiteReady, setWebOrigin } from './site.ts'

const app = document.getElementById('app')!
let dispose: (() => void) | undefined

// A view with unsaved changes can veto navigation away from it.
export interface ViewHandle { dispose: () => void; isDirty: () => boolean }
let current: ViewHandle | undefined
let lastHash = location.hash

function route() {
  if (current?.isDirty() && location.hash !== lastHash) {
    if (!confirm('Discard unsaved changes in this view?')) { history.replaceState(null, '', lastHash); return }
  }
  lastHash = location.hash
  dispose?.(); current = undefined
  closeReader()
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
  app.replaceChildren()
  // smoother_wfe p3: the Catalog page is mounted at once and fills in its installation-specific links
  // later; the other views read the identity when they are built, so they wait for it, and say so.
  if (!siteRead && parts[0] !== 'catalog') {
    const note = document.createElement('p')
    note.className = 'muted boot-note'
    note.textContent = 'Reading this installation\'s identity…'
    app.append(note)
    return
  }
  if (parts[0] === 'ws' && parts[1] && parts[2] === 'run' && parts[3] && parts[4] && parts[5] === 'io' && parts[6] && parts[7]) {
    current = renderIoEntry(app, parts[1], parts[3], parts[4], parts[6], Number(parts[7]))
  } else if (parts[0] === 'ws' && parts[1] && parts[2] === 'review' && parts[3] && parts[4] && parts[5]) {
    current = renderReviewView(app, parts[1], parts[3], parts[4], parts[5])
  } else if (parts[0] === 'ws' && parts[1] && parts[2] === 'run' && parts[3] && parts[4] && parts[5] === 'definition') {
    current = renderWorkflowView(app, parts[1], `${parts[3]}.yaml`, { source: { kind: 'run', workflow: parts[3], run: parts[4], revision: parts[6] } })
  } else if (parts[0] === 'ws' && parts[1] && parts[2] === 'run' && parts[3] && parts[4]) {
    current = renderRunView(app, parts[1], parts[3], parts[4], parts[5] === 'at' ? parts[6] : undefined)
  } else if (parts[0] === 'ws' && parts[1] && parts[2] === 'wf' && parts[3]) {
    current = renderWorkflowView(app, parts[1], parts[3], {
      context: parts[4] === 'context',
      source: parts[4] === 'draft' && parts[5] ? { kind: 'draft', id: parts[5] } : parts[4] === 'checkout' ? { kind: 'checkout' } : { kind: 'published' },
    })
  } else if (parts[0] === 'context') {
    current = parts[1] ? renderContextView(app, parts[1], parts[2]) : renderContextChooser(app)
  } else if (parts[0] === 'cluster') {
    current = renderClusterView(app)
  } else if (parts[0] === 'mind') {
    location.replace('#/catalog') // the page's name before user_catalog p1
    return
  } else if (parts[0] === 'catalog' || parts[0]?.startsWith('catalog?')) {
    // ensure_notification p2: #/catalog?item=<ref> opens the Catalog at that exact item (a request's link)
    const item = /^#\/catalog\?item=([^&]*)/.exec(location.hash)?.[1]
    current = renderCatalogView(app, item ? { item: decodeURIComponent(item) } : parts[1] === 'braindump' && parts[2] ? { braindump: parts.slice(2).join('/') } : {})
  } else if (parts[0] === 'shared' && parts[1] === 'new' && (parts[2] === 'workflow' || parts[2] === 'fragment')) {
    current = renderSharedEditor(app, { kind: parts[2], new: true, ...(parts[3] === 'from' && parts[4] ? { from: parts[4] } : {}) })
  } else if (parts[0] === 'shared' && parts[1] === 'adopt') {
    // general_workflow p5: an imported example prepared on the Catalog page (Adapt…).
    let a: { kind: 'workflow' | 'fragment'; id: string; text: string; base: number; source: string; proposal?: { braindump: string; n: number; reading: string } } | null = null
    try { a = JSON.parse(sessionStorage.getItem(ADOPT_KEY) ?? 'null') } catch { a = null }
    if (a) current = renderSharedEditor(app, { adopt: a })
    else { location.hash = '#/catalog'; return }
  } else if (parts[0] === 'shared' && parts[1] === 'promote' && parts[2] && parts[3]) {
    current = renderSharedEditor(app, { promote: { workspace: parts[2], id: parts[3] } })
  } else if (parts[0] === 'shared' && (parts[1] === 'workflow' || parts[1] === 'fragment') && parts[2] && parts[3] === 'edit') {
    current = renderSharedEditor(app, { kind: parts[1], id: parts[2] })
  } else if (parts[0] === 'shared') {
    current = renderSharedView(app, parts.slice(1))
  } else if (parts[0] === 'serves') {
    current = renderServesView(app) // workflow_oriented p3 ex1
  } else if (parts[0] === 'execution') {
    current = renderExecutionView(app) // doer p1: execution methods
  } else if (parts[0] === 'usage') {
    current = renderUsageView(app)
  } else if (parts[0] === 'nodes') {
    current = renderNodesView(app)
  } else if (parts[0] === 'ws' && parts[1]) {
    current = renderProjectView(app, parts[1], { context: parts[2] === 'context' })
  } else {
    current = renderHomeView(app, { context: parts[0] === 'home' && parts[1] === 'context' })
  }
  dispose = current?.dispose
}

window.addEventListener('hashchange', route)
window.addEventListener('beforeunload', e => { if (current?.isDirty()) e.preventDefault() })
// The aghangout link follows this installation's web origin; without an answer the page still opens.
let siteRead = false
void Promise.all([fetch('api/version').then(r => r.ok ? r.json() : null).then(v => setWebOrigin(v?.webOrigin), () => {}), loadSite()]).finally(() => {
  siteRead = true
  markSiteReady()
  if (!current) route()
})
// expo p1 ex3: the first render waits for the installation's person (short), so no view asks for a name.
void loadPerson().finally(() => { if (!current) route() })
