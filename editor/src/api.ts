// Thin client for the local service. Errors carry the service's message.
import type {
  AddSubmoduleResponse, AgdevResult, ManageResponse, CreateProjectResult, DashboardResponse, ProjectResponse, RegisterResponse, RunOpResponse, RunResponse, RunSummary, SaveResponse,
  WorkflowResponse, WorkspacesResponse, PublishedResponse, PublishedSourceView, SyncResultView, DefinitionDescriptor,
} from '../shared/api.ts'
import type { ApplyResult, CompareResponse, DraftMeta, DraftResponse, LocalEditsView } from '../shared/drafts.ts'
import type { RoundView } from '../shared/humanReview.ts'
import type { ServicesView } from '../shared/services.ts'
import type { BudgetBoard, Period, SourceState, UsageResponse } from '../shared/usage.ts'
import type { ApprovalKind, Documentation, Project, Workflow } from '../shared/model.ts'
import type { Catalog, NodeSource, NodeTemplate, TemplateContent } from '../shared/nodeCatalog.ts'
import type { ContextBundle, ContextChange, AttemptContext, BlockKind, BlockRevision, BlockState, EvidenceRef, ScopeTarget } from '../shared/context.ts'

// What a project's knowledge areas hold (improve_workflow p2, docs/knowledge.md).
export interface KnowledgeView {
  gitea?: string
  findings: { qid: string; id: string; title: string; summary: string; categories: string[]; tags: string[]; status?: string; collection: string; kind: string; repository: string; commit: string; path: string; unpublished: boolean; references: { role: string; ref: string; by?: string; note?: string }[] }[]
  collections: { id: string; kind: string; state: string; problem?: string; unstructured: string[]; problems: { path: string; message: string }[]; revision?: { repository: string; commit: string; resolvedBy: string } }[]
}

// improve_workflow p3: types of server/knowledge.ts, as the routes answer them.
export type KnowledgeCandidate = import('../shared/views/knowledge.ts').KnowledgeList['findings'][number]
export type KnowledgeListing = import('../shared/views/knowledge.ts').KnowledgeList
export type KnowledgeDetail = import('../shared/views/knowledge.ts').FindingDetail
export type KnowledgeDecision = import('../shared/views/knowledge.ts').DecisionView
export type KnowledgeDecisions = import('../shared/views/knowledge.ts').DecisionsResult

// One run's execution on this host (server/exec.ts runView).
export interface RunExecView {
  attempts: { id: string; state: string; began: string; ended: string | null; exit_code: number | null; signal: string | null; outcome: string | null; backend: string | null; pid: number | null; alive: boolean | null; stop_requested: string | null; log: string | null; worker?: string | null; host?: string
    activity?: { unit: 'turn' | null; count: number | null; last: string | null; bytes: number; problem?: string } | null }[] // p8/ex2: observed on the host that has the log
  jobs: { id: number; kind: string; state: string; reason: string; created: string; note: string | null; worker?: string | null; decision?: 'start' | 'defer' | null; decision_id?: number | null; defer_until?: string | null }[]
  // improve_wfrun p4: whether this host admits ordinary work by warden's decisions.
  coordinated?: boolean
  // improve_wfrun p4: warden's decisions about this run, latest last.
  decisions?: { id: number; at: string; by: string; action: string; worker: string | null; scope: string; reason: string; state: string; detail: string | null; attempt: string | null; reconsider: string | null }[]
  checkpoints: { id: number; kind: string; state: string; created: string; updated: string; error: string | null; steps: { repo: string; include: string[]; excluded: string[]; conflicts: string[]; commit?: string; pushed?: boolean; branch?: string; error?: string }[] }[]
  // p9: the integration journal of the run's accepted results (server/integrate.ts)
  integrations?: IntegrationView[]
  // fixes/run-status-gaps: an open recovery run submitted about this run
  recovery?: { run: string; state: 'queued' | 'working'; since: string } | null
  // doer p3: what the attempts did against what they were told (docs/execution-methods.md *Adherence*)
  adherence?: { line: string; total: { refused: Record<string, number> } } | null
  executor: { state: string; detail?: string; at?: string }
  // project_migration p7: every execution node, as the coordinator last heard from it.
  workers?: WorkerView[]
}
export interface WorkerView { id: string; label: string; local: boolean; default: boolean; state: 'available' | 'unavailable' | 'unknown'; at: string | null; ageSeconds: number | null; detail: string
  slots?: { attempt: string; workspace: string; workflow: string; run: string; state: string; lane: string; decision?: number | null }[]
  busy: { attempt: string; workspace: string; workflow: string; run: string; state: string; stopRequested: string | null } | null
  queued: { id: number; workspace: string; workflow: string; run: string; kind: string; note: string | null; decision?: string | null; deferUntil?: string | null }[]; profiles: string[] | null; facts: { label?: string; host?: Record<string, string> } | null
  coordination?: boolean; load?: { at: string; cpus?: number; load1?: number; load5?: number; memTotalMB?: number; memFreeMB?: number } | null
  release?: string | null; coordinatorRelease?: string | null; releaseDiffers?: boolean | null
  update?: { state: 'building' | 'waiting' | 'failed' | 'pinned'; target: string; since: string; attempts?: string[]; reason?: string } | null }
export interface IntegrationStepView { repo: string; target: string; branch: string; state: string; method?: string; observed?: string; candidate?: string; result?: string; pushed?: boolean; files?: string[]; error?: string }
export interface IntegrationView { id: number; decision: number; state: string; created: string; updated: string; error: string | null; requested_by: string; steps: IntegrationStepView[] }

// What each presentation's record says and what this host observes (p7,
// server/present.ts view).
export interface PresentationView {
  id: string; title: string; node: string; revision: string; state: string; instance: string | null
  url: string | null; local: boolean; live: boolean; files: number
  observed: { alive: boolean; identity: boolean; detail: string; instance: string; port: number; pid: number | null; state: string } | null
  // fixes/stall p7: a desktop app opened as a window on a display PC (no link), or launched by hand.
  kind?: 'web' | 'native'
  native?: { platform: string; launch: string | null; requires: string[]; opening: NativeOpeningView | null; manual: string } | null
}
// fixes/stall p7 (server/present.ts NativeView): one opening of a native presentation, as recorded beside the
// display worker's latest evidence.
export interface NativeOpeningView {
  instance: string; worker: string; launch: string; receipt: string; state: string; requestedBy: string | null; closer: string | null; expires: string | null
  review: string | null; ready: string | null; stop: { reason: string; at: string; dispatched: string | null } | null; startDispatched: string | null
  closure: { at: string; reason: string; detail: string; launch: string } | null
  evidence: { state: string | null; ready: boolean; workerAgeSeconds: number | null; scanAt: string | null; fresh: boolean; why: string | null }
}
// What a Start review of native subjects may choose (the review route's `native`).
export interface NativeChoices { hosts: string[]; defaultHost: string | null; defaultHours: number; maxHours: number; paused: boolean }

// The result of inspecting or applying an adjustment (p7, server/runs.ts adjustRun).
export interface AdjustView {
  ok: boolean; dryRun: boolean; parent: string; revision?: string
  authored: { added: string[]; removed: string[]; changed: { id: string; fields: string[] }[]; restyled: string[] }
  graph: { added: string[]; removed: string[]; changed: string[]; edgesAdded: [string, string][]; edgesRemoved: [string, string][] }
  problems: { code: string; message: string }[]
  notes?: string[] // p8/ex2: an added node nothing leads to, an unknown node field
}

// The person's node catalog (p7/ex1, server/nodeCatalog.ts readCatalog).
// bd-to-wfnode p2: refresh, on a child reading the parent's templates (read-only there).
export interface NodeRefreshView { stale: boolean; validatedAt?: string; attempt: { at: string; ok: boolean; head?: string; problem?: string }; edit: string | null }
export type NodeCatalogView = ({ state: 'ok'; file: string; catalog: Catalog; initializedNow?: boolean; source: NodeSource; refresh?: NodeRefreshView } | { state: 'unavailable'; file: string; problem: string; source?: NodeSource; refresh?: NodeRefreshView }) & { examples: (TemplateContent & { id: string })[] }
type TemplateBody = TemplateContent & { by: string }

export class ApiError extends Error {
  status: number
  detail?: unknown
  constructor(status: number, message: string, detail?: unknown) { super(message); this.status = status; this.detail = detail }
}

let draftListRead: Promise<CatalogDraftList> | null = null

async function call<T>(method: string, path: string, body?: unknown, okStatuses: number[] = [], signal?: AbortSignal): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    })
  } catch (e) {
    throw new ApiError(0, `The editor service is not reachable (${(e as Error).message}).`)
  }
  const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }))
  if (!res.ok && !okStatuses.includes(res.status)) throw new ApiError(res.status, (data as { error?: string }).error ?? `HTTP ${res.status}`, (data as { detail?: unknown }).detail)
  return data as T
}

// attach_to_braindump p1: a file's bytes as the body (the service reads them as they are).
async function upload<T>(path: string, file: Blob): Promise<T> {
  let res: Response
  try { res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: file }) } catch (e) {
    throw new ApiError(0, `The editor service is not reachable (${(e as Error).message}).`)
  }
  const data = await res.json().catch(() => ({ error: res.status === 413 ? 'the file is larger than the service (or a proxy in front of it) accepts' : `HTTP ${res.status}` }))
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? `HTTP ${res.status}`, (data as { detail?: unknown }).detail)
  return data as T
}

// Paths are relative to the page, so the UI works at the service's root and
// under agdev's same-origin prefix (/wfe/) alike.
const ws = (id: string) => `api/workspaces/${encodeURIComponent(id)}`
const wf = (id: string, file: string) => `${ws(id)}/workflows/${encodeURIComponent(file)}`
const drafts = (id: string) => `${ws(id)}/drafts`

// general_workflow p4: types of server/sharedService.ts.
export type SharedKind = 'workflow' | 'fragment'
export type SharedListing = import('../shared/views/sharedService.ts').SharedListingView
export type SharedOne = import('../shared/views/sharedService.ts').SharedOneView
export type SharedCompare = import('../shared/views/sharedService.ts').SharedCompareView
export type SharedMaterialized = import('../shared/views/sharedService.ts').MaterializedView
export type SharedRuns = import('../shared/views/sharedService.ts').SharedRunsView
export type SharedPromotion = import('../shared/views/sharedService.ts').PromotionView
export type ProjectSharedView = import('../shared/views/sharedService.ts').ProjectSharedView
export type SharedReferenceFacts = import('../shared/views/sharedService.ts').ReferenceFacts
export type SharedReferenceResult = import('../shared/views/sharedService.ts').ReferenceResult
// The user's catalog (user_catalog p1, docs/mycatalog.md): types of server/catalog.ts.
export type CatalogViewResponse = import('../shared/views/catalog.ts').CatalogViewTimed
export type SummonStatusResponse = import('../shared/views/summon.ts').SummonStatus
export type SummonStyle = import('../shared/views/summon.ts').StyleRequestView
export type CatalogView = import('../shared/views/catalog.ts').CatalogView
export type ManifestSummary = import('../shared/views/manifests.ts').ManifestSummary
export type PublicationFacts = import('../shared/views/publicationFacts.ts').PublicationFacts
export type PublicationRequest = import('../shared/views/publicationFacts.ts').PublicationRequest
export type PublisherQuestion = import('../shared/views/publicationFacts.ts').PublisherQuestion
export type CatalogWhy = import('../shared/views/catalog.ts').WhyView
export type CatalogBraindump = import('../shared/views/catalog.ts').BraindumpView
export type CatalogUpkeep = { ok: boolean; kind: string; workspace: string; workflow: string; href: string; run: string; duplicate: boolean }
type CatalogChange = { ok: boolean; message: string; commit: string; changed: boolean }
export type CatalogTagProposal = import('../shared/views/catalog.ts').TagProposalView
export type CatalogDraft = import('../shared/views/catalogDrafts.ts').Draft
export type CatalogDraftAdvice = import('../shared/views/catalogDrafts.ts').Advice
export type CatalogAskAction = import('../shared/views/catalogDrafts.ts').AskAction
export type CatalogDraftList = import('../shared/views/catalogDrafts.ts').DraftListView
export type CatalogDraftRead = import('../shared/views/catalogDrafts.ts').DraftReadView
export type CatalogDraftAttachment = import('../shared/views/catalogDrafts.ts').DraftAttachment
export type CatalogAttachment = import('../shared/views/catalog.ts').AttachmentInfo
export type CatalogDraftPreview = import('../shared/views/catalogDrafts.ts').RegistrationPreview
export type CatalogArchive = import('../shared/views/catalog.ts').ArchiveResult
// A braindump's identity is a folder path: each segment is encoded, the slashes are kept.
const bd = (id: string) => id.split('/').map(encodeURIComponent).join('/')

export const api = {
  // doer p1: execution methods (docs/execution-methods.md).
  methods: (fresh = false, signal?: AbortSignal) => call<import('../shared/views/methods.ts').MethodsView>('GET', `api/methods${fresh ? '?fresh=1' : ''}`, undefined, [], signal),
  setExecutionDefault: (value: string) => call<{ default: string; previous: string }>('PUT', 'api/execution', { default: value }),
  catalog: (refresh = false) => call<CatalogViewResponse>('GET', `api/catalog${refresh ? '?refresh=1' : ''}`),
  summon: () => call<SummonStatusResponse>('GET', 'api/summon'),
  // summoner p5 ex1: a GitHub user's development style, from <user>/mycatalog.
  // A GitHub user, or any catalog's Git URL (bd-to-wfnode p3).
  summonStyle: (user: string, author: string, dryRun = false) => call<SummonStyle & { href?: string; message?: string }>('POST', 'api/summon/style', { ...(/[:/]/.test(user) ? { source: user } : { user }), author, dryRun }),
  summonWorkflowExample: (o: { source: string; commit: string; kind: SharedKind; id: string; op: 'adopt' | 'prepare' | 'skip'; as?: string; revise?: number; text?: string; author: string }) => call<{ ok: boolean; message: string; id?: string; revision?: number; commit?: string; text?: string; base?: number; already?: boolean }>('POST', 'api/summon/style/workflow-example', o),
  summonExample: (o: { source: string; commit: string; template: string; op: 'adopt' | 'skip'; as?: string; revise?: number; wording?: Record<string, string>; braindump?: string; author: string }) => call<{ ok: boolean; message: string; already?: boolean; template?: string; revision?: number; commit?: string }>('POST', 'api/summon/style/example', o),
  // bind_braindump_to_projects p1: the owner's binding of a braindump to a project, with a note.
  catalogBind: (project: string, braindump: string, note: string, author: string, base?: string) => call<{ ok: boolean; message: string }>('PUT', `api/catalog/bound/${encodeURIComponent(project)}/${bd(braindump)}`, { note, author, base }),
  catalogUnbind: (project: string, braindump: string, author: string, base?: string) => call<{ ok: boolean; message: string }>('DELETE', `api/catalog/bound/${encodeURIComponent(project)}/${bd(braindump)}`, { author, base }),
  // p2: every project of the plan.
  catalogBindAll: (braindump: string, note: string, author: string, base?: string) => call<{ ok: boolean; message: string }>('PUT', `api/catalog/bound-all/${bd(braindump)}`, { note, author, base }),
  catalogUnbindAll: (braindump: string, author: string, base?: string) => call<{ ok: boolean; message: string }>('DELETE', `api/catalog/bound-all/${bd(braindump)}`, { author, base }),
  catalogWhy: (project: string) => call<CatalogWhy>('GET', `api/catalog/why/${encodeURIComponent(project)}`),
  catalogBraindump: (id: string) => call<CatalogBraindump>('GET', `api/catalog/braindumps/${bd(id)}`),
  catalogAdd: (id: string, text: string, author: string) => call<CatalogChange>('POST', 'api/catalog/braindumps', { id, text, author }),
  catalogEdit: (id: string, text: string, author: string, base?: string) => call<CatalogChange>('PUT', `api/catalog/braindumps/${bd(id)}`, { text, author, base }),
  catalogPreferencePut: (name: string, text: string, author: string, base?: string) => call<CatalogChange>('PUT', `api/catalog/preferences/${encodeURIComponent(name)}`, { text, author, base }),
  catalogPreferenceRemove: (name: string, author: string) => call<CatalogChange>('DELETE', `api/catalog/preferences/${encodeURIComponent(name)}`, { author }),
  catalogRemove: (id: string, author: string, force = false) => call<CatalogChange>('DELETE', `api/catalog/braindumps/${bd(id)}`, { author, force }),
  // user_catalog p6: archive one braindump (dryRun: what would move and which because lists would change).
  catalogArchive: (path: string, author: string, dryRun = false, note?: string) => call<CatalogArchive>('POST', 'api/catalog/braindumps/archive', { path, author, dryRun, note }),
  // user_catalog p2: the summoner writes reviews and the index on request (its workflows review and index).
  catalogReviewRequest: (author: string, path?: string) => call<CatalogUpkeep>('POST', 'api/catalog/reviews/request', { author, path }),
  catalogIndexRequest: (author: string) => call<CatalogUpkeep>('POST', 'api/catalog/index/request', { author }),
  catalogReviewPut: (id: string, text: string, author: string, base?: string) => call<CatalogChange>('PUT', `api/catalog/reviews/${bd(id)}`, { text, author, base }),
  // user_catalog p6 ex1: drafts outside Git (server/catalogDrafts.ts).
  // smoother_wfe p3: the Catalog page's panels share one read of the list while it is in flight.
  catalogDrafts: () => draftListRead ??= call<CatalogDraftList>('GET', 'api/catalog/drafts').finally(() => { draftListRead = null }),
  catalogDraft: (id: string) => call<CatalogDraftRead>('GET', `api/catalog/drafts/${encodeURIComponent(id)}`),
  catalogDraftCreate: (text: string, tags: string[], author: string, of?: { path: string; base?: string }) => (draftListRead = null, call<{ message: string; draft: CatalogDraft }>('POST', 'api/catalog/drafts', { text, tags, author, ...(of ? { of: of.path, ofBase: of.base } : {}) })),
  // user_catalog p6 ex2: the main button (save, then register as one commit) and renaming.
  catalogDraftPut: (id: string, o: { text: string; base: number; author: string; path?: string; ofBase?: string; reuseArchived?: boolean }) => (draftListRead = null, call<{ message: string; commit: string; path: string; draft: CatalogDraft; unchanged?: boolean }>('POST', `api/catalog/drafts/${encodeURIComponent(id)}/put`, o)),
  catalogMove: (from: string, to: string, author: string) => call<{ message: string; commit: string; from: string; to: string }>('POST', 'api/catalog/braindumps/move', { from, to, author }),
  catalogDraftSave: (id: string, o: { text?: string; tags?: string[]; path?: string; ofBase?: string }, base: number, author: string) => (draftListRead = null, call<{ message: string; draft: CatalogDraft; changed: boolean }>('PUT', `api/catalog/drafts/${encodeURIComponent(id)}`, { ...o, base, author })),
  // attach_to_braindump p1: a draft's files (each add or removal is a new revision), and a braindump's attachment at a commit.
  catalogDraftFileAdd: (id: string, file: File, base: number, author: string) => (draftListRead = null, upload<{ message: string; draft: CatalogDraft }>(`api/catalog/drafts/${encodeURIComponent(id)}/files?name=${encodeURIComponent(file.name)}&base=${base}&author=${encodeURIComponent(author)}`, file)),
  catalogDraftFileRemove: (id: string, name: string, base: number, author: string) => (draftListRead = null, call<{ message: string; draft: CatalogDraft }>('DELETE', `api/catalog/drafts/${encodeURIComponent(id)}/files/${encodeURIComponent(name)}`, { base, author })),
  catalogDraftFileUrl: (id: string, name: string, download = false) => `api/catalog/drafts/${encodeURIComponent(id)}/files/${encodeURIComponent(name)}${download ? '?download=1' : ''}`,
  catalogAttachmentUrl: (id: string, name: string, at?: string, download = false) => `api/catalog/attachments/${bd(id)}/${encodeURIComponent(name)}${[at ? `at=${at}` : '', download ? 'download=1' : ''].filter(Boolean).join('&').replace(/^./, c => `?${c}`)}`,
  catalogDraftRemove: (id: string, author: string) => (draftListRead = null, call<{ message: string }>('DELETE', `api/catalog/drafts/${encodeURIComponent(id)}`, { author })),
  // user_catalog p7: asking the summoner from the field; the actions under its answer; links; rules.
  catalogAsk: (o: { draft: string; base: number; author: string }) => call<{ message: string; href: string; advice: CatalogDraftAdvice; draft: string; duplicate: boolean }>('POST', 'api/catalog/ask', o),
  catalogAskDo: (draft: string, ask: string, action: number, author: string) => call<{ ok: boolean; message: string; advice: CatalogDraftAdvice; commit?: string; href?: string }>('POST', `api/catalog/ask/${encodeURIComponent(draft)}/${encodeURIComponent(ask)}/do`, { action, author }),
  catalogAskDecline: (draft: string, ask: string, action: number, author: string) => call<{ message: string; advice: CatalogDraftAdvice }>('POST', `api/catalog/ask/${encodeURIComponent(draft)}/${encodeURIComponent(ask)}/decline`, { action, author }),
  catalogAskDismiss: (draft: string, ask: string, author: string) => call<{ message: string; removed: boolean }>('POST', `api/catalog/ask/${encodeURIComponent(draft)}/${encodeURIComponent(ask)}/dismiss`, { author }),
  catalogAsked: () => call<{ asked: import('../shared/views/catalogDrafts.ts').AskedLine[] }>('GET', 'api/catalog/ask'),
  catalogLinksRequest: (author: string) => call<CatalogUpkeep>('POST', 'api/catalog/links/request', { author }),
  // ensure_notification p2: bound to the suggestion shown and the exact items reviewed (n with its category), also in bulk.
  catalogLinksAgree: (author: string, suggestion: string, selection: { n: number; kind: 'add' | 'drop' }[]) => call<{ message: string; commit: string | null }>('POST', 'api/catalog/links/agree', { suggestion, selection, author }),
  catalogLinksDecline: (author: string, suggestion: string, selection: { n: number; kind: 'add' | 'drop' }[]) => call<{ message: string }>('POST', 'api/catalog/links/decline', { suggestion, selection, author }),
  catalogRuleRetire: (id: string, author: string) => call<CatalogChange>('POST', 'api/catalog/rules/retire', { id, author }),
  catalogPublicationAdd: (path: string, author: string) => call<CatalogChange>('POST', 'api/catalog/publication/add', { path, author }),
  // improve_publish p3: what is public and why, per project; the two requests; one batch answer; a rule's share.
  publicationFacts: (project: string, o: { runs?: boolean; refresh?: boolean } = {}) => call<PublicationFacts>('GET', `api/catalog/publication/facts/${encodeURIComponent(project)}?${o.runs ? 'runs=1&' : ''}${o.refresh ? 'refresh=1' : ''}`),
  publicationKeepLocal: (o: { project: string; repository?: string; path: string; revision?: string; note?: string; author: string }) => call<{ ok: boolean; duplicate: boolean; message: string; request: PublicationRequest }>('POST', 'api/catalog/publication/keep-local', o),
  publicationWithdraw: (o: { project: string; id: string; reason: string; author: string }) => call<{ ok: boolean; message: string }>('POST', 'api/catalog/publication/withdraw', o),
  publicationPropose: (o: { project: string; items: string[]; note?: string; revision?: string; author: string }) => call<{ ok: boolean; duplicate: boolean; message: string; request: PublicationRequest }>('POST', 'api/catalog/publication/propose', o),
  // fixes/stall p3: one structured choice on the question's binding (version, digest and event as shown), or words on an ordinary question.
  publicationAnswer: (o: { workspace: string; workflow: string; run: string; question: string; mode?: 'approve-all' | 'decline-all' | 'select'; version?: string; digest?: string; event?: number; approve?: string[]; decline?: string[]; text?: string; author: string }) => call<{ ok: boolean; duplicate: boolean; message: string; decision?: import('../shared/scopeChoice.ts').ScopeDecisionRecord | null }>('POST', 'api/catalog/publication/answer', o),
  catalogRuleShare: (id: string, share: 'never' | 'default', author: string) => call<CatalogChange>('POST', 'api/catalog/rules/share', { id, share, author }),
  // user_catalog p8: OK / No on a statement on disclosure or the default licence; asking the publisher; what waits (the navigation's count).
  catalogDisclosureAnswer: (suggestion: string, n: number | 'licence', agree: boolean, author: string) => call<{ message: string }>('POST', 'api/catalog/links/disclosure', { suggestion, n, agree, author }),
  catalogPublicationRequest: (target: string | undefined, author: string) => call<CatalogUpkeep & { target: string }>('POST', 'api/catalog/publication/request', { target, author }),
  catalogWaiting: () => call<{ count: number; required: string[]; optional: number; complete: boolean }>('GET', 'api/catalog/waiting'),
  catalogDraftPreview: (id: string, path: string) => call<CatalogDraftPreview>('POST', `api/catalog/drafts/${encodeURIComponent(id)}/preview`, { path }),
  catalogDraftRegister: (id: string, path: string, base: number, author: string, reuseArchived = false) => call<{ message: string; commit: string; path: string; draft: CatalogDraft }>('POST', `api/catalog/drafts/${encodeURIComponent(id)}/register`, { path, base, author, reuseArchived }),
  // use_braindump_more p2: the owner's operations on a braindump's operating guidance.
  catalogNodes: (path: string) => call<import('../shared/views/nodeProposals.ts').NodeReadingView>('GET', `api/catalog/nodes?path=${encodeURIComponent(path)}`),
  catalogWorkflowDecide: (path: string, n: number, op: 'adopt' | 'decline' | 'record', author: string, reading?: string, o: { commit?: string; revision?: number } = {}) => call<{ ok: boolean; message: string }>('POST', 'api/catalog/workflows/decide', { path, n, op, author, ...(reading ? { reading } : {}), ...o }),
  catalogWorkflowDraft: (path: string, n: number, reading?: string) => call<{ kind: SharedKind; id: string; base: number; text: string; reading: string; n: number }>('GET', `api/catalog/workflows/draft?path=${encodeURIComponent(path)}&n=${n}${reading ? `&reading=${encodeURIComponent(reading)}` : ''}`),
  sharedUsage: (o: { since?: string; project?: string; fresh?: boolean } = {}) => call<import('../shared/views/sharedUsage.ts').UsageView>('GET', `api/shared/usage?${o.since ? `since=${encodeURIComponent(o.since)}&` : ''}${o.project ? `project=${encodeURIComponent(o.project)}&` : ''}${o.fresh ? 'fresh=1' : ''}`),
  sharedTake: (kind: SharedKind, id: string, by: string, words?: string) => call<{ ok: true; message: string; commit?: string }>('POST', `api/shared/${kind}/${encodeURIComponent(id)}/take`, { by, ...(words ? { words } : {}) }),
  sharedRetire: (kind: SharedKind, id: string, by: string, o: { why?: string; dryRun?: boolean } = {}) => call<{ ok: boolean; message: string }>('POST', `api/shared/${kind}/${encodeURIComponent(id)}/retire`, { by, ...o }),
  catalogNodeDecide: (path: string, n: number, op: 'adopt' | 'decline', author: string, reading?: string) => call<{ ok: boolean; message: string }>('POST', 'api/catalog/nodes/decide', { path, n, op, author, ...(reading ? { reading } : {}) }),
  catalogGuidance: (path: string, op: 'apply' | 'set' | 'withdraw' | 'answer', author: string, o: { version?: number; recipients?: unknown[]; answer?: string } = {}) => call<{ ok: boolean; message: string }>('POST', 'api/catalog/guidance/owner', { path, op, author, ...o }),
  // user_catalog p6 ex1: tags (metadata.yaml) and tag proposals.
  catalogTags: (id: string, tags: string[], author: string, base?: string) => call<CatalogChange & { tags: string[] }>('PUT', `api/catalog/braindumps/${bd(id)}?tags=1`, { tags, author, base }),
  catalogTagDecide: (proposal: string, author: string, accept: string[] | null) => call<CatalogChange>('POST', `api/catalog/tag-proposals/${encodeURIComponent(proposal)}`, accept ? { accept, author } : { dismiss: true, author }),
  workspaces: () => call<WorkspacesResponse>('GET', 'api/workspaces'),
  // What a shared:// reference is on this host (p12, server/boast.ts resolveShared).
  shareRef: (ref: string) => call<{ ref: string; state: string; detail: string; url: string | null; download: string | null; host: string; path: string | null; folder: boolean }>('GET', `api/share-ref?ref=${encodeURIComponent(ref)}`),
  dashboard: () => call<DashboardResponse>('GET', 'api/agdev'),
  // The management relationships this installation knows (improve_multinodes p4, docs/management.md).
  manage: (signal?: AbortSignal) => call<ManageResponse>('GET', 'api/manage', undefined, [], signal),
  clusterProjects: (signal?: AbortSignal) => call<import('../shared/api.ts').ClusterProjectsResponse>('GET', 'api/cluster/projects', undefined, [], signal),
  // cluster_building p3: this installation's about (cluster.json), null clears.
  setClusterAbout: (about: string | null) => call<{ ok: boolean; about: string | null; changed: boolean }>('POST', 'api/cluster/about', { about }),
  // Conversations (challenge p2, docs/conversations.md): the recent ordinary ones for
  // Home's entrance, with the counts of every view (argue p4 ex2).
  discussions: (signal?: AbortSignal) => call<{ disabled: string | null; counts: Record<'conversation' | 'check', { open: number; closed: number }> | null; conversations: { id: string; title: string; displayTitle: string | null; updated: string; state: 'open' | 'closed'; count: number; members: string[]; open: number; mode: 'direct' | 'group' | 'facilitated'; conductor?: string | null; activity?: { kind: string; state: string; node: string; run: string; asked: string[] } | null; status: { working: number; owed: number; awaiting: { you: boolean }[] }; archive: { state: string; commit: string | null; through: number | null; url: string | null } }[] }>('GET', 'api/conversations?category=conversation&limit=6', undefined, [], signal),
  // Usage (retire_old_ui p1): the executions' own figures, and the subscription windows apart (a cold read asks the vendors).
  // Every execution node as the coordinator last heard from it (docs/workers.md).
  // Project services (fixes/project-services, docs/services.md): each declared service beside what its node reports.
  services: (signal?: AbortSignal) => call<ServicesView>('GET', 'api/services', undefined, [], signal),
  // bette_gui p1: one project's services, with where its runs are performed by default (`execution`).
  projectServices: (project: string) => call<ServicesView>('GET', `api/services?project=${encodeURIComponent(project)}`),
  workers: (signal?: AbortSignal) => call<{ workers: (WorkerView & { slots?: { attempt: string; workspace: string; workflow: string; run: string; state: string; lane: string }[] })[] }>('GET', 'api/workers', undefined, [], signal),
  usage: (period: Period, signal?: AbortSignal) => call<UsageResponse>('GET', `api/usage?period=${period}`, undefined, [], signal),
  usageBudget: (signal?: AbortSignal) => call<SourceState<BudgetBoard>>('GET', 'api/usage/budget', undefined, [], signal),
  createGiteaProject: (input: { id: string; name: string; intent: string; goals: string[]; devdocs: 'directory' | 'submodule'; resume?: boolean; reuse?: boolean }) =>
    call<CreateProjectResult>('POST', 'api/agdev/projects', input, [422]),
  registerGiteaProject: (owner: string, name: string) => call<AgdevResult>('POST', 'api/agdev/projects/register', { owner, name }),
  obtainWorkspace: (project: string) => call<AgdevResult>('POST', `api/agdev/projects/${encodeURIComponent(project)}/workspaces`),
  registerRepository: (owner: string, name: string, category: string) => call<AgdevResult>('POST', 'api/agdev/repositories', { owner, name, category }),
  createRepository: (name: string, category: string, description: string) => call<AgdevResult>('POST', 'api/agdev/repositories', { create: true, name, category, description }),
  addShared: (id: string, repository: string, path: string) => call<AddSubmoduleResponse & { url?: string }>('POST', `${ws(id)}/shared`, { repository, path }, [422]),
  createProject: (input: { id: string; name: string; intent: string; goals: string[]; dir?: string; devdocsSource?: string; resume?: boolean }) =>
    call<CreateProjectResult>('POST', 'api/projects', input, [422]),
  register: (path: string, id?: string) => call<RegisterResponse>('POST', 'api/workspaces', { path, id }, [422]),
  project: (id: string, refresh = false) => call<ProjectResponse>('GET', `${ws(id)}/project${refresh ? '?refresh=1' : ''}`),
  saveProject: (id: string, project: Project, base?: string | null) => call<SaveResponse>('PUT', `${ws(id)}/project`, { project, ...(base ? { base } : {}) }),
  addSubmodule: (id: string, path: string, url: string) => call<AddSubmoduleResponse>('POST', `${ws(id)}/submodules`, { path, url }, [422]),
  addNewRepository: (id: string, path: string) => call<AddSubmoduleResponse>('POST', `${ws(id)}/submodules`, { path, create: true }, [422]),
  workflowTemplates: (id: string) => call<{ id: string; name: string; description: string; documentation: Documentation }[]>('GET', `${ws(id)}/workflow-templates`),
  workflow: (id: string, file: string, refresh = false) => call<WorkflowResponse>('GET', `${wf(id, file)}${refresh ? '?refresh=1' : ''}`),
  // The newest runs by last change and how many older ones the service left out (x-wfe-runs-omitted).
  runs: async (id: string): Promise<{ runs: RunSummary[]; omitted: number }> => {
    let res: Response
    try { res = await fetch(`${ws(id)}/runs`) } catch (e) { throw new ApiError(0, `The editor service is not reachable (${(e as Error).message}).`) }
    const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }))
    if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? `HTTP ${res.status}`, (data as { detail?: unknown }).detail)
    return { runs: data as RunSummary[], omitted: Number(res.headers.get('x-wfe-runs-omitted') ?? 0) || 0 }
  },
  knowledge: (project: string) => call<KnowledgeView>('GET', `api/knowledge?project=${encodeURIComponent(project)}`),
  // improve_workflow p3: candidates with their bodies, for limits beside the choice; a shared collection at this project's pin.
  knowledgeCandidates: (current?: string) => call<KnowledgeListing>('GET', `api/knowledge?body=1${current ? `&current=${encodeURIComponent(current)}` : ''}`),
  knowledgeFinding: (id: string, o: { rev?: string; current?: string } = {}) => call<KnowledgeDetail>('GET', `api/knowledge/finding?id=${encodeURIComponent(id)}${o.rev ? `&rev=${encodeURIComponent(o.rev)}` : ''}${o.current ? `&current=${encodeURIComponent(o.current)}` : ''}`),
  knowledgeDecisions: (project: string, run: string) => call<KnowledgeDecisions>('GET', `api/knowledge/decisions?project=${encodeURIComponent(project)}&run=${encodeURIComponent(run)}`),
  run: (id: string, workflow: string, run: string, rev?: string, signal?: AbortSignal) =>
    call<RunResponse>('GET', `${ws(id)}/runs/${encodeURIComponent(workflow)}/${encodeURIComponent(run)}${rev ? `?rev=${encodeURIComponent(rev)}` : ''}`, undefined, [], signal),
  runFile: (id: string, workflow: string, run: string, path: string, rev?: string, signal?: AbortSignal) =>
    call<{ path: string; text: string }>('GET', `${ws(id)}/runs/${encodeURIComponent(workflow)}/${encodeURIComponent(run)}/file?path=${encodeURIComponent(path)}${rev ? `&rev=${encodeURIComponent(rev)}` : ''}`, undefined, [], signal),
  // One run operation (docs/runs.md); `by` is the declared actor, `expectSeq` the sequence the view showed.
  runOp: (id: string, workflow: string, run: string, op: Record<string, unknown> & { op: string; by: string; expectSeq?: number; yes?: boolean }) =>
    call<RunOpResponse>('POST', `${ws(id)}/runs/${encodeURIComponent(workflow)}/${encodeURIComponent(run)}/ops`, op),
  runExec: (id: string, workflow: string, run: string, signal?: AbortSignal) => call<RunExecView>('GET', `${ws(id)}/runs/${encodeURIComponent(workflow)}/${encodeURIComponent(run)}/exec`, undefined, [], signal),
  runDelegations: (id: string, workflow: string, run: string, signal?: AbortSignal) => call<DelegationsView>('GET', `${ws(id)}/runs/${encodeURIComponent(workflow)}/${encodeURIComponent(run)}/delegations`, undefined, [], signal),
  runIo: (id: string, workflow: string, run: string, attempt: string, line: number) => call<IoEntryView>('GET', `${ws(id)}/runs/${encodeURIComponent(workflow)}/${encodeURIComponent(run)}/io?attempt=${encodeURIComponent(attempt)}&line=${line}`),
  runPresentations: (id: string, workflow: string, run: string, signal?: AbortSignal) => call<{ presentations: PresentationView[] }>('GET', `${ws(id)}/runs/${encodeURIComponent(workflow)}/${encodeURIComponent(run)}/presentations`, undefined, [], signal),
  // p17 (docs/reviews.md): human review rounds of a run, and the person's operations on one.
  runReviews: (id: string, workflow: string, run: string, signal?: AbortSignal) => call<{ reviews: RoundView[] }>('GET', `${ws(id)}/runs/${encodeURIComponent(workflow)}/${encodeURIComponent(run)}/reviews`, undefined, [], signal),
  review: (id: string, workflow: string, run: string, rv: string, signal?: AbortSignal) => call<{ review: RoundView; run: { project: string; workflow: string; run: string; seq: number }; native?: NativeChoices }>('GET', `${ws(id)}/runs/${encodeURIComponent(workflow)}/${encodeURIComponent(run)}/reviews/${encodeURIComponent(rv)}`, undefined, [], signal),
  reviewAct: (id: string, workflow: string, run: string, rv: string, action: 'start' | 'decide' | 'cleanup', body: { by: string; outcome?: 'approved' | 'changes'; feedback?: string; revisions?: string[]; receipt?: string; display?: string; hours?: number }) => call<{ ok: boolean; review: RoundView }>('POST', `${ws(id)}/runs/${encodeURIComponent(workflow)}/${encodeURIComponent(run)}/reviews/${encodeURIComponent(rv)}/${action}`, body),
  presentation: (id: string, workflow: string, run: string, p: string, action: 'start' | 'stop', by: string) => call<{ ok: boolean }>('POST', `${ws(id)}/runs/${encodeURIComponent(workflow)}/${encodeURIComponent(run)}/presentations/${encodeURIComponent(p)}/${action}`, { by }),
  // fixes/stall p7: open a native presentation as a window on a display PC, for a stated lifetime.
  presentationOpen: (id: string, workflow: string, run: string, p: string, body: { by: string; display: string; hours: number; receipt: string }) => call<{ ok: boolean; reused: boolean; native: NativeOpeningView }>('POST', `${ws(id)}/runs/${encodeURIComponent(workflow)}/${encodeURIComponent(run)}/presentations/${encodeURIComponent(p)}/open`, body),
  // A full check of an input set's or output's bytes (project_migration p6).
  verifyShared: (id: string, workflow: string, run: string, setId: string, by: string) => call<{ ok: boolean; status: string; detail: string }>('POST', `${ws(id)}/runs/${encodeURIComponent(workflow)}/${encodeURIComponent(run)}/verify`, { id: setId, by }),
  adjustRun: (id: string, workflow: string, run: string, body: { text: string; reason: string; by: string; dryRun: boolean; expectRevision?: string; expectSeq?: number }) => call<AdjustView>('POST', `${ws(id)}/runs/${encodeURIComponent(workflow)}/${encodeURIComponent(run)}/adjust`, body, [422]),
  integrate: (id: string, workflow: string, run: string, by: string, dryRun: boolean) => call<{ ok: true; state: string; steps: IntegrationStepView[]; error?: string }>('POST', `${ws(id)}/runs/${encodeURIComponent(workflow)}/${encodeURIComponent(run)}/integration`, { by, dryRun }),
  retryCheckpoint: (id: string, workflow: string, run: string, checkpoint: number) => call<unknown>('POST', `${ws(id)}/runs/${encodeURIComponent(workflow)}/${encodeURIComponent(run)}/checkpoints/${checkpoint}/publish`),
  // improve_wfrun p1: the published workflows with the workspace's relation, one published definition, and the optional fast-forward.
  published: (id: string, refresh = false) => call<PublishedResponse>('GET', `${ws(id)}/published${refresh ? '?refresh=1' : ''}`),
  publishedHead: (id: string) => call<{ source: PublishedSourceView }>('GET', `${ws(id)}/published-head`),
  publishedWorkflow: (id: string, file: string, refresh = false) => call<WorkflowResponse & { source: PublishedSourceView; descriptor: DefinitionDescriptor }>('GET', `${ws(id)}/published/${encodeURIComponent(file)}${refresh ? '?refresh=1' : ''}`),
  // Drafts (p20, docs/drafts.md): saved editing state, published only by applying.
  drafts: (id: string, file?: string) => call<{ drafts: DraftMeta[] }>('GET', `${drafts(id)}${file ? `?file=${encodeURIComponent(file)}` : ''}`),
  draft: (id: string, draft: string) => call<DraftResponse>('GET', `${drafts(id)}/${draft}`),
  startDraft: (id: string, file: string, by: string, another = false) => call<{ draft: DraftMeta }>('POST', drafts(id), { file, by, another }),
  newWorkflowDraft: (id: string, n: { id: string; name: string; template: string; documentation?: string | Documentation }, by: string) => call<{ draft: DraftMeta }>('POST', drafts(id), { new: n, by }),
  importEdit: (id: string, file: string, sha256: string, by: string) => call<{ draft: DraftMeta }>('POST', drafts(id), { import: { file, sha256 }, by }),
  localEdits: (id: string) => call<LocalEditsView>('GET', `${drafts(id)}/local-edits`),
  saveDraft: (id: string, draft: string, input: { revision: number; by: string; workflow?: Workflow; text?: string }) => call<DraftResponse>('PUT', `${drafts(id)}/${draft}`, input),
  discardDraft: (id: string, draft: string, revision: number, by: string) => call<{ draft: DraftMeta }>('DELETE', `${drafts(id)}/${draft}`, { revision, by }),
  compareDraft: (id: string, draft: string) => call<CompareResponse>('POST', `${drafts(id)}/${draft}/compare`, {}),
  approveDraft: (id: string, draft: string, revision: number, kind: ApprovalKind, approver: string) => call<DraftResponse>('POST', `${drafts(id)}/${draft}/approve`, { revision, kind, approver }),
  resolveDraft: (id: string, draft: string, input: { revision: number; by: string; latest: string | null; text?: string; recreate?: boolean; retarget?: string }) => call<DraftResponse>('POST', `${drafts(id)}/${draft}/resolve`, input),
  // Conflicts, invalid results and unknown outcomes come back as an outcome, with the draft intact.
  applyDraft: (id: string, draft: string, input: { revision: number; by: string; key: string }) => call<ApplyResult>('POST', `${drafts(id)}/${draft}/apply`, input, [409, 422, 502]),
  tryDraft: (id: string, draft: string, input: { revision: number; text: string; author: string; receipt: string; by: string }) => call<{ ok: true; ref: { workflow: string; run: string }; job: { id: number; state: string }; duplicate: boolean }>('POST', `${drafts(id)}/${draft}/try`, input),
  syncWorkspace: (id: string, dryRun = false) => call<SyncResultView>('POST', `${ws(id)}/sync`, { dryRun }, [409]),
  // workflow_oriented p3: which of a project's workflows serves what (GET api/workflows/<project>).
  // workflow_oriented p3 ex1: what each workflow serves, for the owner's pass.
  servesPage: (refresh = false) => call<import('../shared/views/servesPage.ts').ServesPage>('GET', `api/workflows/serves${refresh ? '?refresh=1' : ''}`),
  servesConfirm: (key: string, sha256: string, by: string) => call<{ ok: boolean; confirmation: { key: string; by: string; at: string } }>('POST', 'api/workflows/serves/confirm', { key, sha256, by }),
  servesEdit: (key: string, serves: { when: string; not?: string; needs?: string }, by: string, base: string | null) => call<{ ok: boolean; message: string; sha256: string; commit?: string }>('POST', 'api/workflows/serves/edit', { key, serves, by, base }),
  workflowChoices: (project: string) => call<{ projects: { project: string; workflows: { id: string | null; file: string; name: string | null; own: boolean; shared?: { id: string; revision: number }; serves: { when: string; not?: string; needs?: string } | null; unconfirmed?: boolean; requests: boolean; ready: boolean; errors: { message: string }[]; problem: string | null }[]; problem?: string }[] }>('GET', `api/workflows/${encodeURIComponent(project)}`),
  // cites: braindumps of the catalog the request stands on; challenges: challenges it is about (user_catalog p4).
  // workflow_oriented p3: workflow '' — the person did not choose; a freework run whose consultation chooses.
  // big_long_task p4: the manifests (each with its accepted version), for the request form.
  manifests: () => call<{ manifests: ManifestSummary[] }>('GET', 'api/manifests'),
  requestRun: (id: string, input: { workflow: string; text: string; author: string; receipt: string; cites?: string[]; challenges?: string[]; manifest?: string }) =>
    call<{ ok: true; duplicate: boolean; ref: { workflow: string; run: string }; job: { id: number; state: string } }>('POST', `${ws(id)}/runs`, input),
  // general_workflow p4 (docs/shared-workflows.md *Over HTTP*): the shared workflows and fragments.
  sharedList: (fresh = false) => call<SharedListing>('GET', `api/shared${fresh ? '?fresh=1' : ''}`),
  sharedOne: (kind: SharedKind, id: string) => call<SharedOne>('GET', `api/shared/${kind}/${encodeURIComponent(id)}`),
  sharedPut: (kind: SharedKind, id: string, body: { text: string; by: string; message?: string; expectRevision?: number }) => call<{ ok: true; path: string; revision: number; changed: boolean; commit?: string; message: string }>('PUT', `api/shared/${kind}/${encodeURIComponent(id)}`, body),
  sharedCompare: (kind: SharedKind, id: string, text?: string, signal?: AbortSignal) => call<SharedCompare>('POST', `api/shared/${kind}/${encodeURIComponent(id)}/compare`, text === undefined ? {} : { text }, [], signal),
  sharedMaterialize: (id: string, workspace: string) => call<SharedMaterialized>('GET', `api/shared/workflow/${encodeURIComponent(id)}/materialize?workspace=${encodeURIComponent(workspace)}`),
  sharedRuns: (kind: SharedKind, id: string) => call<SharedRuns>('GET', `api/shared/${kind}/${encodeURIComponent(id)}/runs`),
  sharedPromote: (workspace: string, id: string, scope?: string) => call<SharedPromotion>('POST', 'api/shared/promote', { workspace, id, ...(scope ? { scope } : {}) }),
  projectShared: (wsId: string) => call<ProjectSharedView>('GET', `${ws(wsId)}/shared-workflows`),
  sharedCopy: (wsId: string, id: string, body: { as: string; name?: string; by: string }) => call<{ ok: boolean; file: string; commit?: string; pushed?: boolean; publishError?: string; message: string }>('POST', `${ws(wsId)}/shared-workflows/${encodeURIComponent(id)}/copy`, body),
  sharedReference: (wsId: string, id: string) => call<SharedReferenceFacts>('GET', `${ws(wsId)}/shared-references/${encodeURIComponent(id)}`),
  putSharedReference: (wsId: string, id: string, reference: Omit<import('../shared/model.ts').SharedReference, 'id'>, by: string) => call<SharedReferenceResult>('PUT', `${ws(wsId)}/shared-references/${encodeURIComponent(id)}`, { reference, by }),
  removeSharedReference: (wsId: string, id: string, by: string) => call<SharedReferenceResult>('DELETE', `${ws(wsId)}/shared-references/${encodeURIComponent(id)}`, { by }),
  nodeCatalog: () => call<NodeCatalogView>('GET', 'api/nodes'),
  createTemplate: (body: TemplateBody & { id: string }) => call<{ template: NodeTemplate }>('POST', 'api/nodes', body),
  updateTemplate: (id: string, body: TemplateBody & { expectRevision: number }) => call<{ template: NodeTemplate; changed: boolean }>('PUT', `api/nodes/${encodeURIComponent(id)}`, body),
  deleteTemplate: (id: string, revision: number, by: string) => call<{ ok: true }>('DELETE', `api/nodes/${encodeURIComponent(id)}?revision=${revision}&by=${encodeURIComponent(by)}`),
  addExample: (example: string, by: string) => call<{ template: NodeTemplate }>('POST', `api/nodes/examples/${encodeURIComponent(example)}`, { by }),
  // Scoped context (p13, docs/context.md).
  context: (id: string, workflow?: string | null) => call<ContextMatrixView>('GET', `api/context?workspace=${encodeURIComponent(id)}${workflow ? `&workflow=${encodeURIComponent(workflow)}` : ''}`),
  // Local context blocks (p14).
  blocks: (t: ScopeTarget) => call<{ blocks: BlockState[] }>('GET', `api/context/blocks?${scopeQuery(t)}`),
  block: (t: ScopeTarget, id: string) => call<{ state: BlockState; revisions: BlockRevision[] }>('GET', `api/context/block?${scopeQuery(t)}&block=${encodeURIComponent(id)}`),
  putBlock: (body: BlockWrite) => call<{ ok: true; changed: boolean; state: BlockState; revisions: BlockRevision[]; written: string }>('PUT', 'api/context/block', { ...body, via: 'browser' }),
  detailUrl: (ref: string) => `api/context/detail?ref=${encodeURIComponent(ref)}&raw=1`,
  runContext: (id: string, workflow: string, run: string) => call<RunContextView>('GET', `${ws(id)}/runs/${encodeURIComponent(workflow)}/${encodeURIComponent(run)}/context`),
  eventsUrl: (id?: string) => (id ? `${ws(id)}/events` : 'api/events'),
}

// A run's delegations (p10, server/delegate.ts delegationsView).
export interface DelegationView {
  id: string; uid: string; node: string; state: string; target: { project: string; workflow: string; workspace: string; instance?: string }
  requester: string; onBehalfOf: string | null; accepts: string; dispatched: { at: string; by: string }; predecessor?: string
  request: { path: string; sha256: string }; original?: { path: string; sha256: string }
  child: { uid: string; workspace: string; project: string; workflow: string; run: string; instance?: string; url?: string } | null
  // improve_multinodes p1: a delegation to another installation, as the link knows it.
  link?: { request: string; peer: string; delivery: string; acceptance: string; remoteRun: string | null; remoteUrl: string | null; problem: string | null; operations?: { id: string; kind: string; delivery: string; outcome: string }[]; observed?: { execution: string; seq: number; cancelled: boolean; attempt: boolean; questions: string[]; at: string | null } | null; freshness?: string; waiting?: string[]; kept?: string[]; capabilities?: string[] }
  events: { n: number; type: string; at: string; wakes: boolean; text: string; question?: string; confirms?: boolean; plan?: boolean; document?: { path: string; sha256: string }; subject?: { path: string; sha256: string; bytes: number }[]; manifest?: { digest: string; execution: string; outcome: string; report: { path: string; sha256: string; bytes: number } | null; artifacts: { path: string; sha256: string; bytes: number; commit: string | null }[]; decision: { decision: string; by: string } | null; remote?: { instance: string; url: string | null; repository: string | null; commit: string | null; published: boolean | null; integrated: boolean } }; takenUp: { at: string; by: string } | null }[]
  answers: { n: number; question: string; text: string; from: string; by: string; at: string }[]
  instructions: { n: number; text: string; from: string; at: string }[]
  revisions?: { n: number; event: number; manifest: string | null; instruction: string; reason: string; from: string; by: string; at: string }[] // fix6: results returned for correction
  assessment?: import('../shared/assessment.ts').Assessment | null // fix6: the latest result's assessment
  disposition: { kind: string; note: string; manifest: string | null; at: string; by: string } | null
  closed: { reason: string; at: string } | null
  pending: number[]
  childNow: { situation: string; execution: string; seq: number; waiting: { node: string; holder: string }[]; decisions: number; hold?: string | null; status?: import('../shared/status.ts').RunStatus } | null
  // general_workflow p3: the shared workflow a remote child ran, and this installation's present revision of it.
  shared?: { child: { id: string; revision: number; catalog: string; source?: { repository: string } }; here: { revision: number; catalog: string } | null }
  // fixes/stall p1: who acts next on what is not simply the child's (with the delivery journal's facts), and what
  // became of each item this run sent (applied, refused, pending, retrying …).
  transfers?: import('../shared/status.ts').StatusTransfer[]
  items?: { item: string; receipt: string; outcome: string; code?: string | null; correction?: boolean; childSeq?: number | null; reason?: string | null; attempts?: number; firstBlocked?: string | null; nextRetry?: string | null; blocker?: { item: string; code: string | null; since: string | null } | null; next: string; relay: string | null }[]
}
export interface DelegationsView { ref: string; delegations: DelegationView[]; staleRelays?: { question: string; delegation: string; childQuestion: string; why: string }[]; parent: null | { delegation: string; parent: { project: string; workflow: string; run: string; node: string }; accepts: string; workspace: string | null } }
export interface IoEntryView { attempt: string; line: number; entries: { line: number; kind: string; head: string; body?: string }[] }

// Scoped context (p13, p14; server/contextView.ts).
const scopeQuery = (t: ScopeTarget) => `scope=${t.scope}${t.project ? `&project=${encodeURIComponent(t.project)}` : ''}${t.workflow ? `&workflow=${encodeURIComponent(t.workflow)}` : ''}`
export interface BlockWrite extends ScopeTarget { op: 'set' | 'check' | 'refresh' | 'remove'; block: string; base: number; by: string; title?: string; kind?: BlockKind; manager?: string; body?: string; evidence?: EvidenceRef[]; note?: string }
export interface ContextMatrixView {
  project: string; workflow: string | null; workflows: { id: string; name: string }[]
  blocks: { system: BlockState[]; project: BlockState[]; workflow: BlockState[] | null }
  authoring: ContextBundle; execution: ContextBundle | null
  rendered: { authoring: string; execution: string | null }
}
export interface RunContextView {
  run: string
  attempts: { attempt: string; began: string; reason: string; recorded: AttemptContext | null; legacy?: { path: string; sha256: string }[]; delivery: { event: string; at: string; detail?: string } | null; snapshot: (ContextBundle & { rendered: string }) | null; unavailable?: string }[]
  next: ContextBundle; nextRendered: string; changes: ContextChange[]
  session: { policy: string; current: string | null; next: string }
}
