// What each workflow serves (workflow_oriented p3 ex1, #/serves): the owner's one pass over every
// `serves` text — every project's own workflows, the shared workflows and the fragments — with who wrote
// each and when, whether the reading of choices lists it *to correct*, and whether it is confirmed.
// Edit in place (a shared one: a new revision; a project's own: a commit of that workflow file on its
// published head), or Confirm a text that is right as it is. Nothing is refused for an unconfirmed text.
import { api } from './api.ts'
import { h, when } from './dom.ts'
import { displayToggle } from './displayMode.ts'
import type { ViewHandle } from './main.ts'
import { siteLinks } from './site.ts'

type Page = Awaited<ReturnType<typeof api.servesPage>>
type Item = Page['items'][number]
type Filter = 'unconfirmed' | 'to-correct' | 'all'
const AUTHOR_KEY = 'wfe.catalog.author'
const readAuthor = () => { try { return localStorage.getItem(AUTHOR_KEY) ?? '' } catch { return '' } }
const keepAuthor = (a: string) => { try { localStorage.setItem(AUTHOR_KEY, a) } catch { /* not kept */ } }

export function renderServesView(root: HTMLElement): ViewHandle {
  let page: Page | null = null
  let error = ''
  let filter: Filter = 'unconfirmed'
  let disposed = false
  const notes = new Map<string, HTMLElement>()
  const editing = new Set<string>()
  const who = h('input.who-input', { placeholder: 'your name', 'aria-label': 'Your name', size: 14, value: readAuthor(), oninput: () => keepAuthor(who.value.trim()) }) as HTMLInputElement
  const header = h('header.topbar', h('div.crumbs', h('a', { href: '#/' }, 'agdev'), h('span.sep', '/'), h('a', { href: '#/shared' }, 'Shared workflows'), h('span.sep', '/'), h('span.muted', 'What each workflow serves')),
    h('div.top-actions', who, ...siteLinks(), h('button', { onclick: () => void load(true) }, 'Refresh'), displayToggle()))
  const main = h('main.dashboard.serves-view')
  root.append(header, main)

  async function load(refresh = false) {
    try { page = await api.servesPage(refresh); error = '' } catch (e) { error = (e as Error).message }
    if (!disposed) render()
  }

  const by = () => { const v = who.value.trim(); if (!v) { who.focus(); throw new Error('Write your name first (top right).') } return v }
  const note = (key: string, text: string, ok: boolean) => { notes.set(key, h(`div.banner${ok ? '.ok' : '.error'}.small`, text)); render() }

  async function confirm(it: Item) {
    try { const r = await api.servesConfirm(it.key, it.sha256!, by()); it.confirmed = { by: r.confirmation.by, at: r.confirmation.at }; note(it.key, `Confirmed by ${r.confirmation.by}.`, true) } catch (e) { note(it.key, (e as Error).message, false) }
  }
  async function save(it: Item, f: { when: HTMLTextAreaElement; not: HTMLTextAreaElement; needs: HTMLTextAreaElement }) {
    try {
      const r = await api.servesEdit(it.key, { when: f.when.value, not: f.not.value, needs: f.needs.value }, by(), it.sha256)
      editing.delete(it.key)
      notes.set(it.key, h('div.banner.ok.small', r.message))
      await load(true)
    } catch (e) { note(it.key, (e as Error).message, false) }
  }

  function card(it: Item): HTMLElement {
    const where = it.scope === 'shared' ? h('a', { href: `#/shared/${it.kind}/${encodeURIComponent(it.id)}` }, h('code', `${it.kind === 'fragment' ? 'fragment' : 'shared'}/${it.id}`), it.revision ? ` r${it.revision}` : '')
      : h('a', { href: `#/ws/${encodeURIComponent(it.workspace!)}/wf/${encodeURIComponent(it.file!)}` }, h('code', `${it.project}/${it.id}`))
    const state = !it.sha256 ? h('span.chip.warn.small', 'says nothing') : it.confirmed ? h('span.chip.ok.small', `confirmed by ${it.confirmed.by}, ${when(it.confirmed.at)}`) : h('span.chip.small.muted', 'unconfirmed')
    // workflow_oriented p3 ex2: a shared one's origin, and whether it is marked.
    const origin = it.origin ? (it.origin.marked ? h('span.chip.warn.small', { title: it.origin.lines.join('\n') }, it.origin.marked) : h('span.chip.ok.small', { title: it.origin.lines.join('\n') }, it.origin.kinds.join(' · ') || 'origin not recorded')) : null
    const head = h('div.card-head', h('h3', where, ' ', h('span.muted', it.name !== it.id ? it.name : '')), origin, state)
    const body: (HTMLElement | null)[] = []
    if (editing.has(it.key)) {
      const ta = (v: string | undefined, label: string, rows: number) => h('textarea', { rows, 'aria-label': label, placeholder: label, value: v ?? '' }) as HTMLTextAreaElement
      const f = { when: ta(it.serves?.when, 'When — what requests it serves', 3), not: ta(it.serves?.not, 'Not — what it does not serve (optional)', 2), needs: ta(it.serves?.needs, 'Needs — what a request must carry (optional)', 2) }
      body.push(h('div.serves-edit', h('label.small', 'When'), f.when, h('label.small', 'Not'), f.not, h('label.small', 'Needs'), f.needs,
        h('div.row', h('button.primary', { onclick: () => void save(it, f) }, it.scope === 'shared' ? 'Save (new revision)' : 'Save (commit on its head)'), h('button', { onclick: () => { editing.delete(it.key); render() } }, 'Cancel'))))
    } else {
      body.push(it.serves ? h('div.serves-text', h('p', it.serves.when), it.serves.not ? h('p.small', h('strong', 'Not: '), it.serves.not) : null, it.serves.needs ? h('p.small', h('strong', 'Needs: '), it.serves.needs) : null) : h('p.muted', 'It does not say what it serves.'))
      body.push(h('div.row',
        it.sha256 && !it.confirmed ? h('button.primary', { onclick: () => void confirm(it) }, 'Confirm') : null,
        h('button', { onclick: () => { editing.add(it.key); render() } }, it.serves ? 'Edit' : 'Write')))
    }
    if (it.toCorrect.length) body.push(h('div.small.attention', h('strong', 'To correct (reading of choices): '), h('ul', ...it.toCorrect.slice(0, 4).map(s => h('li', s)))))
    body.push(h('p.small.muted', it.author ? `Text last written in ${it.author.commit.slice(0, 10)}, ${when(it.author.at)}, committed as ${it.author.name}: “${it.author.subject.slice(0, 140)}”` : 'Who wrote the text is not known here.'))
    const n = notes.get(it.key)
    return h('section.card.serves-card', { dataset: { key: it.key } }, head, ...body, n ?? null)
  }

  function render() {
    main.replaceChildren()
    if (error) { main.append(h('div.banner.error', error)); return }
    if (!page) { main.append(h('p.muted', 'Reading every workflow…')); return }
    const c = page.counts
    const tab = (f: Filter, label: string) => h(`button${filter === f ? '.primary' : ''}`, { onclick: () => { filter = f; render() } }, label)
    main.append(h('section.card', h('h2', 'What each workflow serves'),
      h('p', 'Each text says which requests a workflow is for; agents choosing a workflow read it, and so does the request form. The texts were written by the Omni Agent from the workflows\' intents and names: read each, correct it where it is wrong, confirm it where it is right. An unconfirmed text is marked with one word and nothing is refused.'),
      h('p.small', `${c.total} texts: ${c.confirmed} confirmed, ${c.unconfirmed} unconfirmed, ${c.none} say nothing; ${c.toCorrect} listed to correct by the reading of choices.`),
      h('div.row', tab('unconfirmed', `Unconfirmed (${c.unconfirmed + c.none})`), tab('to-correct', `To correct (${c.toCorrect})`), tab('all', `All (${c.total})`)),
      page.problems.length ? h('details.small', h('summary', `${page.problems.length} problems while reading`), h('ul', ...page.problems.map(p => h('li', p)))) : null))
    const shown = page.items.filter(i => filter === 'all' ? true : filter === 'to-correct' ? i.toCorrect.length > 0 : !i.confirmed)
    const groups = new Map<string, Item[]>()
    for (const i of shown) { const g = i.scope === 'shared' ? (i.kind === 'fragment' ? 'Fragments' : 'Shared workflows') : `Project ${i.project}`; groups.set(g, [...(groups.get(g) ?? []), i]) }
    if (!shown.length) main.append(h('p.muted', filter === 'unconfirmed' ? 'Every text is confirmed.' : 'Nothing here.'))
    for (const [g, list] of groups) main.append(h('h2.serves-group', g), ...list.map(card))
  }

  render()
  void load()
  return { isDirty: () => editing.size > 0, dispose: () => { disposed = true } }
}
