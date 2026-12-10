// One person per installation (expo p1 ex3): the browser is not asked for a
// name. What a page does is recorded as the installation's person
// (conversations.json "person", GET api/person); the server takes any other
// spelling as that person too. The two per-browser name keys the views read
// are set to it at start, so every "Recording as" / author field shows the
// person and no prompt asks.
const KEYS = ['workflow-editor.actor', 'wfe.catalog.author']
let person: string | null = null

export function installationPerson(): string | null { return person }

export async function loadPerson(): Promise<void> {
  try {
    const r = await fetch('api/person')
    const v = r.ok ? await r.json() as { person?: string | null } : null
    if (typeof v?.person === 'string' && v.person) {
      person = v.person
      for (const k of KEYS) { try { localStorage.setItem(k, v.person) } catch { /* the server records the person anyway */ } }
    }
  } catch { /* the server records the person anyway */ }
}
