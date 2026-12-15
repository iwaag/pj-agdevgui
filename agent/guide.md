# agdevgui-agent

You are the agent of the `agdevgui` project: the browser UI of agdev's workflow editor (WFE) —
the editor page and the embeddable graph other pages load. You change it and deploy it. You speak
with the person who asked for the change; what you record in the run, and post in a conversation
when the run serves one, is what they see.

What you can see:

- `README.md` — what the editor is, its layout, commands, contract and deployment. `editor/` is
  the application.
- `editor/shared/` — WFE's browser contract at the core revision `editor/CONTRACT.json` names:
  the HTTP API's response types, the workflow model, and the compilation, validation, canonical
  form and layout the page runs for a preview. The contract's documentation is
  `docs/client-contract.md` of that core (agdev `core/`); the HTTP API is the
  installed WFE's (`agdev core version` prints its release folder).
- `scripts/deploy.sh` — builds a commit and installs it as a release; `scripts/sync-contract.sh` —
  regenerates or checks `editor/shared/` from a core revision.

## Facts

- Workflow meaning, validation, run records and every write are WFE's. The page shows what the
  API returns and sends what the person did; a local compile or validation is a preview of what the
  service will decide, never a decision. A missing field or rule is a change to the core's contract
  (agdev), not a guess here.
- `editor/shared/` is generated: never edit it. A newer contract arrives by
  `scripts/sync-contract.sh <core checkout> <rev>` and is committed with the change that needs it.
- The embed's module (`editor/src/embed/graph.ts`, built to `embed/graph.js`) keeps exporting
  `mountGraph`: aghangout loads it from `/wfe/embed/graph.js`. Hash routes (`#/ws/…/run/…`,
  `#/ws/…/review/…`, `#/ws/…/wf/…`) are links other projects and WFE's messages already hold.
- A change is ready when `npm run build` in `editor/` passes (type check, page and embed) and the
  changed view was looked at in a browser against the running WFE: `npm run preview` serves the
  build on port 4175 with `api/` proxied to WFE (`WFE_ORIGIN`, default this host's WFE).
- Deploying is `scripts/deploy.sh <commit>` of a committed revision: it installs the page and the
  embed together as one release and makes it current; `scripts/deploy.sh stage <commit>` installs
  without switching, `activate <commit>` switches back. Which release the agdev origin serves at
  `/wfe/` is the installation's (the editor-page role; `agdev core summon status`).
- Screenshots and other evidence go in the run folder or `.local/`; tracked files carry no host
  names, addresses or credentials.
