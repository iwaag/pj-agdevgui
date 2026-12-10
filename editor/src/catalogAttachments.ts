// A braindump's attachments on the Catalog page (attach_to_braindump p1, docs/mycatalog.md
// *Attachments*): one row per file with a small preview — an image, the browser's own audio or
// video controls, or the first lines of a text — and otherwise its name with a download link.
// Previews are fetched when a row is drawn (the writing field, an opened card), never for a list.
import { h } from './dom.ts'
import { attachmentKind } from '../shared/catalog.ts'

export interface AttachmentRow {
  name: string; size?: number
  url: string // the bytes for a preview (inline)
  download: string // the same, to save
  missing?: string // why there is nothing to show
  actions?: HTMLElement[]
}
const excerpts = new Map<string, Promise<string>>()
const EXCERPT = 600
function excerpt(url: string): Promise<string> {
  let p = excerpts.get(url)
  if (!p) {
    p = fetch(url, { headers: { range: `bytes=0-${EXCERPT * 4}` } }).then(async r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      const t = new TextDecoder('utf-8').decode((await r.arrayBuffer()).slice(0, EXCERPT * 4))
      return t.length > EXCERPT ? `${t.slice(0, EXCERPT).trimEnd()}…` : t
    })
    p.catch(() => excerpts.delete(url))
    if (excerpts.size > 200) excerpts.clear()
    excerpts.set(url, p)
  }
  return p
}
export const sizeWords = (n: number) => n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KiB` : `${(n / 1024 / 1024).toFixed(1)} MiB`

function preview(a: AttachmentRow): HTMLElement | null {
  if (a.missing) return null
  switch (attachmentKind(a.name)) {
    case 'image': return h('a.catalog-att-preview', { href: a.url, target: '_blank', rel: 'noopener', title: 'Open the image' }, h('img.catalog-att-thumb', { src: a.url, alt: a.name, loading: 'lazy' }))
    case 'audio': return h('audio.catalog-att-media', { controls: true, preload: 'none', src: a.url })
    case 'video': return h('video.catalog-att-media.catalog-att-video', { controls: true, preload: 'metadata', src: a.url })
    case 'text': {
      const pre = h('pre.catalog-att-text', { 'aria-label': `The first lines of ${a.name}` }, 'Reading…')
      excerpt(a.url).then(t => { pre.textContent = t || '(empty)' }, e => { pre.textContent = `(cannot be read: ${(e as Error).message})` })
      return pre
    }
    default: return null
  }
}

export function attachmentRow(a: AttachmentRow): HTMLElement {
  return h('div.catalog-att', { dataset: { attachment: a.name } },
    preview(a),
    h('div.catalog-att-meta',
      a.missing ? h('span.catalog-att-name', a.name) : h('a.catalog-att-name', { href: a.download, title: `Download ${a.name}` }, a.name),
      a.size !== undefined && !a.missing ? h('span.small.muted', sizeWords(a.size)) : null,
      a.missing ? h('span.chip.warn', { title: a.missing }, 'missing') : null,
      ...(a.actions ?? [])))
}

export function attachmentList(rows: AttachmentRow[], title = 'Attached'): HTMLElement | null {
  return rows.length ? h('div.catalog-atts', h('strong.small', title), ...rows.map(attachmentRow)) : null
}
