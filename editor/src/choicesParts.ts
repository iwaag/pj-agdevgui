// workflow_oriented p3: what the reading of choices (GET api/workflows/choices, server/workflowChoices.ts)
// shows in the browser — on a workflow's page (what it serves, its recent requests and how each ended,
// its choices), on a project's page (its workflows' choices) and on #/shared (the two derived lists).
// It shows; it changes nothing.
import type { ChoicesView, ChoiceRunRow, WorkflowChoiceView } from '../shared/views/workflowChoices.ts'
import type { Serves } from '../shared/model.ts'
import { h } from './dom.ts'

async function readChoices(q: { project?: string; workflow?: string }): Promise<ChoicesView> {
  const p = new URLSearchParams()
  if (q.project) p.set('project', q.project)
  if (q.workflow) p.set('workflow', q.workflow)
  const r = await fetch(`api/workflows/choices?${p}`)
  const v = await r.json() as ChoicesView & { error?: string }
  if (!r.ok) throw new Error(v.error ?? r.statusText)
  return v
}

const runLink = (r: ChoiceRunRow) => h('a', { href: r.href }, `${r.workflow}/${r.run}`)
const rowLine = (r: ChoiceRunRow, ...after: (string | HTMLElement | null)[]) => h('li', runLink(r), h('span.small.muted', ` ${r.at.slice(0, 10)} · ${r.from} · `), `“${r.request}”`, ...after)

function workflowRows(w: WorkflowChoiceView, recent: boolean): HTMLElement[] {
  const out: HTMLElement[] = []
  const list = (title: string, items: HTMLElement[]) => { if (items.length) out.push(h('div.small', h('strong', title), h('ul', items))) }
  if (recent) list('Recent requests', w.recent.map(r => rowLine(r, h('span.small', ` — ${r.ended}`))))
  list('Handed back', w.handedBack.map(r => rowLine(r, h('span.small', ` → ${r.to} (${r.answer}; reached ${r.reached}) — because: ${r.because}`))))
  list('Redirected at once', w.redirected.map(r => rowLine(r, h('span.small', ` → ${r.to}, cancelled after ${r.minutes} min`))))
  list('Named another workflow and stayed', w.namedOther.map(r => rowLine(r, h('span.small', ` — named ${r.named.join(', ')} in ${r.where}; ${r.ended}`))))
  list('Kept here on the requester\'s word in the request', (w.preanswered ?? []).map(r => rowLine(r, h('span.small', ` — named ${r.named.join(', ')}, no question asked; ${r.ended}`))))
  list('No workflow named', w.unnamed.map(r => rowLine(r, h('span.small', ` — ${r.became}`))))
  list('Adjusted beyond recognition', w.adjusted.map(r => rowLine(r, h('span.small', ` — ${r.kept} of ${r.of} given nodes kept`))))
  if (w.guided?.nodes) out.push(h('p.small', `Nodes with a guide or expectations, completed: ${w.guided.nodes} — their text given before the work: ${w.guided.before}; through the completion check: ${w.guided.checked}.`))
  list('Through the completion check', (w.checked ?? []).map(r => rowLine(r, h('span.small', ` — ${r.node}: ${r.did}`))))
  if (w.afterwards.length) out.push(h('p.small.muted', `Work done before its node (recorded afterwards, completed within a minute of its start with no note and no check, or its text never given): ${w.afterwards.length} of ${w.requests} runs.`))
  return out
}

// A workflow's page: what it serves, its recent requests, its choices.
export function workflowChoicesCard(project: string, workflow: string, serves: () => Serves | undefined): HTMLElement {
  const box = h('section.card.choices-card', { dataset: { section: 'choices' } }, h('h3', 'Serves and choices'), h('p.small.muted', 'Reading the runs…'))
  void readChoices({ project, workflow }).then(v => {
    const s = serves()
    const w = v.workflows.find(x => x.workflow === workflow)
    box.replaceChildren(...[h('h3', 'Serves and choices'),
      s?.when ? h('p', s.when) : h('p.warn', 'It does not say what it serves (Context → Serves).'),
      s?.not ? h('p.small', h('strong', 'Not: '), s.not) : null,
      s?.needs ? h('p.small', h('strong', 'Needs: '), s.needs) : null,
      ...(w ? [h('p.small.muted', `${w.requests} request${w.requests === 1 ? '' : 's'} recorded.`), ...workflowRows(w, true)] : [h('p.small.muted', 'No run of it yet.')]),
      ...v.servesToCorrect.map(x => h('p.small.warn', `Its serves text may mislead: ${x.away} away, ${x.to} toward it — `, ...x.sentences.slice(0, 3).map(t => h('span', `“${t.slice(0, 140)}” `))))].filter(x => !!x) as HTMLElement[])
  }, e => { box.replaceChildren(h('h3', 'Serves and choices'), h('p.small.error-text', (e as Error).message)) })
  return box
}

// A project's page: its workflows' choices.
export function projectChoicesCard(project: string): HTMLElement {
  const box = h('section.card.choices-card', { dataset: { section: 'choices' } }, h('h3', 'Choices'), h('p.small.muted', 'Reading the runs…'))
  void readChoices({ project }).then(v => {
    const ws = v.workflows.filter(w => workflowRows(w, false).length)
    box.replaceChildren(...[h('h3', 'Choices'),
      h('p.small.muted', `${v.runs} runs read: which workflow each request went to and whether it was the right one (agdev core workflows choices --project ${project}). It changes nothing.`),
      ...(ws.length ? ws.map(w => h('details.small', h('summary', `${w.workflow} — ${w.requests} request${w.requests === 1 ? '' : 's'}`), ...workflowRows(w, false))) : [h('p.small.muted', 'Nothing to show.')]),
      v.servesToCorrect.length ? h('div.small', h('strong', 'Serves texts to correct'), h('ul', v.servesToCorrect.map(x => h('li', `${x.workflow}: ${x.away} away, ${x.to} toward it`)))) : null].filter(x => !!x) as HTMLElement[])
  }, e => { box.replaceChildren(h('h3', 'Choices'), h('p.small.error-text', (e as Error).message)) })
  return box
}

// #/shared, beside Candidates: the two derived lists across projects.
export function sharedChoicesCard(): HTMLElement {
  const box = h('section.card.choices-card', { dataset: { section: 'choices' } }, h('h2', 'Choices'), h('p.small.muted', 'Reading the runs…'))
  void readChoices({}).then(v => {
    box.replaceChildren(h('h2', 'Choices'),
      h('p.small.muted', `From ${v.runs} runs of ${v.projectsRead} projects (agdev core workflows choices). A serves text is corrected by its owner; a kind of request that keeps landing in freework is a case for make-workflow.`),
      h('h3', 'Serves texts to correct'),
      v.servesToCorrect.length ? h('ul.small', v.servesToCorrect.map(x => h('li', h('strong', `${x.project}/${x.workflow}`), ` — ${x.away} handed back away, ${x.to} toward it`, h('ul', x.sentences.map(t => h('li', t.slice(0, 220))))))) : h('p.small.muted', 'None: no workflow was handed back to or away from twice.'),
      h('h3', 'Requests with no workflow'),
      v.noWorkflow.length ? h('ul.small', v.noWorkflow.slice(0, 20).map(r => h('li', `${r.project} `, runLink(r), ` “${r.request}” — ${r.ended}`))) : h('p.small.muted', 'None.'))
  }, e => { box.replaceChildren(h('h2', 'Choices'), h('p.small.error-text', (e as Error).message)) })
  return box
}
