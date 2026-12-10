// How the editor names knowledge on a page (moved from shared/knowledge.ts, purify_agdev p1):
// display only; the core keeps the categories and the selection rules.
import { CATEGORY_LABEL } from '../shared/knowledge.ts'

export const categoryLabel = (c?: string) => (c ? CATEGORY_LABEL[c] ?? c : 'No category')

// A short name for a strip: the part of a title before its first qualifier.
export function shortTitle(title: string, max = 22): string {
  const t = (title.split(/\s+(?:-|–|—)\s+|\s*\(|:\s/)[0] || title).trim()
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`
}

// The sections of a free-form body that say where a finding stops. Bodies have
// no required sections, so this finds what is there and promises nothing.
export function limitSections(body: string): { heading: string; text: string }[] {
  const out: { heading: string; text: string }[] = []
  let cur: { heading: string; text: string } | null = null
  for (const line of body.split('\n')) {
    const m = /^#{2,4}\s+(.*)$/.exec(line)
    if (m) { cur = /limit|not established|condition|contrary|uncertain|whose judgement|why the comparison|rejected|worse/i.test(m[1]) ? { heading: m[1].trim(), text: '' } : null; if (cur) out.push(cur) } else if (cur) cur.text += `${line}\n`
  }
  return out.map(s => ({ heading: s.heading, text: s.text.trim() })).filter(s => s.text)
}
