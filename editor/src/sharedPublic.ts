// What of the shared workflows and fragments is published as an example (general_workflow p5;
// docs/shared-workflows.md *Published examples*): read from the catalog's publication facts
// (the same reading as the Catalog page's Public section), per [[workflow]] / [[fragment]] of
// the contract: the revision the public repository holds, the revision the contract selects,
// and why it cannot be built when it cannot. The page writes no contract.
import { api, type PublicationFacts } from './api.ts'
import { h } from './dom.ts'
import type { SharedKind } from './api.ts'

export interface PublishedState {
  kind: SharedKind; id: string
  status: string // the tool's: public, public; source changed since, selected, not published yet, widening
  published: number | null // the revision the last publication holds
  selected: number | null // the revision the contract selects
  problem?: string; text?: string; path: string; change?: string
  destination: string; publicCommit?: string
}
export type PublishedMap = Map<string, PublishedState>
const key = (kind: SharedKind, id: string) => `${kind}:${id}`
const revisionOf = (text?: string | null) => { const m = text ? /^revision:\s*(\d+)/m.exec(text) : null; return m ? Number(m[1]) : null }

let cached: { at: number; map: PublishedMap | null; problem: string } | null = null
export async function publishedMap(fresh = false): Promise<{ map: PublishedMap | null; problem: string }> {
  if (cached && !fresh && Date.now() - cached.at < 60_000) return cached
  let facts: PublicationFacts | null = null, problem = ''
  try { facts = await api.publicationFacts('mycatalog') } catch (e) { problem = (e as Error).message }
  const map: PublishedMap = new Map()
  for (const r of facts?.repositories ?? []) for (const s of r.selections) {
    if (s.kind !== 'workflow' && s.kind !== 'fragment') continue
    const x = s.example
    const published = s.status.startsWith('public') ? revisionOf(x?.previous ?? x?.text) ?? (x?.change === 'unchanged' ? x?.revision ?? null : null) : null
    map.set(key(s.kind, s.id!), { kind: s.kind, id: s.id!, status: s.status, published, selected: s.revision ?? null, ...(x?.problem ? { problem: x.problem } : {}), ...(x?.text ? { text: x.text } : {}), path: x?.path ?? '', ...(x?.change ? { change: x.change } : {}), destination: r.destination, ...(r.public ? { publicCommit: r.public.public_commit } : {}) })
  }
  cached = { at: Date.now(), map: facts ? map : null, problem: facts?.unavailable ?? problem }
  return cached
}
export const publishedOf = (m: PublishedMap | null, kind: SharedKind, id: string) => m?.get(key(kind, id)) ?? null

// The row's chip: published rN, published r2 · now r3, selected rN (not published yet).
export function publishedChip(p: PublishedState | null, present: number): HTMLElement | null {
  if (!p) return null
  if (p.published !== null) return h(`span.chip${p.published === present ? '.ok' : '.warn'}`, { title: `In ${p.destination.replace(/\.git$/, '')} as ${p.path}` }, p.published === present ? `published r${p.published}` : `published r${p.published} · now r${present}`)
  return h('span.chip.warn', { title: p.problem ?? `The contract selects r${p.selected}; no publication has carried it yet` }, p.problem ? 'selected · cannot be built' : `selected r${p.selected} · not published yet`)
}

// The item page's section Published.
export function publishedSection(p: PublishedState | null, present: number, problem: string): HTMLElement {
  const body = !p
    ? h('p.small.muted', problem ? `What is public cannot be read now: ${problem}` : 'Not published: the catalog\'s publication contract (publication/github.toml) does not select it. A [[workflow]] or [[fragment]] line with its id, the revision reviewed and its ground would (agdev docs/external-publication.md).')
    : h('div',
      h('p.small', p.published !== null ? `The public catalog holds revision ${p.published} as ${p.path}${p.published !== present ? `; the store is at r${present}, so the next publication needs the contract to select r${present} after its text was read again` : ''}.` : `The contract selects revision ${p.selected}; no publication has carried it yet (${p.status}).`,
        ' ', h('a', { href: p.destination.replace(/\.git$/, ''), target: '_blank', rel: 'noopener' }, p.destination.replace(/^https?:\/\//, '').replace(/\.git$/, ''))),
      p.problem ? h('div.banner.warn', `The build refuses it as it stands: ${p.problem}`) : null,
      p.text ? h('details.small', h('summary', 'The public text (as the build writes it: no grounds)'), h('pre.pub-text', p.text)) : null,
      h('p.small.muted', 'Where it is selected and why: ', h('a', { href: '#/catalog' }, 'the Catalog page'), ', section Public.'))
  return h('section.card', { dataset: { section: 'published' } }, h('h3', 'Published'), body)
}
