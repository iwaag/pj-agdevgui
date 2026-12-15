// A wait on a project service (big_long_task p1): `agdev core run wait … --external
// service:<project>/<service>[/<path>]` names the service logically — no host
// or port in the record — and the views resolve it to where that service
// answers now (api/services), as a link. An http(s) reference links as it is.
import { api } from './api.ts'
import { h } from './dom.ts'
import { icon } from './icons.ts'

const REF = /^service:([a-z][a-z0-9-]*)\/([a-z][a-z0-9-]{0,31})(\/.*)?$/
let known: Record<string, string> | null = null
let loading: Promise<void> | null = null
let at = 0

function load(): Promise<void> {
  if (loading && Date.now() - at < 60_000) return loading
  at = Date.now()
  loading = api.services().then(v => { known = Object.fromEntries(v.services.filter(s => s.url).map(s => [`${s.project}/${s.service}`, s.url!.replace(/\/$/, '')])) }).catch(() => { loading = null })
  return loading
}

export function isServiceRef(ref: string): boolean { return REF.test(ref) || /^https?:\/\//.test(ref) }

// The link for a reference, or null when it names no service or address.
export function serviceRefLink(ref: string, label?: string): HTMLAnchorElement | null {
  if (/^https?:\/\//.test(ref)) return h('a', { href: ref, target: '_blank', rel: 'noopener' }, label ?? ref, icon('external', 'icon small'))
  const m = REF.exec(ref)
  if (!m) return null
  const key = `${m[1]}/${m[2]}`
  const a = h('a', { target: '_blank', rel: 'noopener', dataset: { serviceRef: ref }, title: ref }, label ?? `Open ${key}`, icon('external', 'icon small'))
  const set = () => { const base = known?.[key]; if (base) a.href = `${base}${m[3] ?? '/'}`; else a.title = `${ref} — the service ${key} is not running now` }
  if (known) set()
  void load().then(set)
  return a
}
