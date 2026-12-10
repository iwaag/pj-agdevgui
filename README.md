# agdevgui — the workflow editor's browser UI

This is the browser page of [agdev](https://github.com/iwaag/agdev)'s workflow editor, for people who run an
agdev installation (a headless core, the *workflow editor service* WFE, with managed projects). It is not a
stand-alone application: it needs a running WFE to talk to and shows nothing useful without one. It fills the
installation's optional role `editor-page`; a summoner entry (see agdev's `workflow_editor/docs/summon.md`) looks like

```yaml
- project: agdevgui
  source: https://github.com/iwaag/pj-agdevgui.git
  commit: <an exact commit of this repository>
  roles: {editor-page: true}
```

and `scripts/deploy.sh` then installs the build where the installation serves `/wfe/`. Licence: CC0 1.0.
Where the sources came from: `PROVENANCE.md`.

The page of agdev's workflow editor (WFE) — projects, workflows as graphs, drafts, runs, reviews,
the catalog — and the embeddable graph that other pages of the agdev origin load
(`/wfe/embed/graph.js`, `mountGraph`). It is a managed project of agdev: a change to the UI is
requested, integrated and deployed through agdev, without a release of the core.

WFE owns the HTTP API, the CLI, what a workflow means, validation, run records and all persistent
state. This UI uses only WFE's browser contract: the API's response types and the pure functions
the page runs for a local preview (compile, validate, canonical form, layout), vendored in
`editor/shared/` from a recorded core revision. A local result is a preview; the service decides.

## Layout

| Path | What |
| --- | --- |
| `editor/src/` | the page (`main.ts`, views, `api.ts` the HTTP client, `live.ts` the event stream) and `src/embed/graph.ts`, the embeddable graph |
| `editor/index.html`, `editor/vite.config.ts`, `editor/vite.embed.config.ts` | the two Vite entries: the page, and the embed as one ES module |
| `editor/shared/` | WFE's browser contract, **generated** by `scripts/sync-contract.sh`; never edited here |
| `editor/CONTRACT.json` | the core repository and commit `editor/shared/` came from, with each file's sha256 |
| `scripts/deploy.sh` | build a committed revision and install it as a release |
| `scripts/sync-contract.sh` | regenerate or check `editor/shared/` from a core revision |
| `agent/` | the project agent's guides; `devdocs/workflows/change.yaml`, one change deployed |

## Commands (in `editor/`)

```sh
npm ci
npm run build        # type check, the page (dist/) and the embed (dist/embed/graph.js)
npm run dev          # http://<host>:5175, api/ proxied to WFE_ORIGIN (default http://127.0.0.1:8098)
npm run preview      # the build on :4175, api/ proxied the same way (--outDir <dir> for a staged release)
```

The page uses page-relative URLs (`api/…`, `embed/graph.js`), so a build works at any path that
also routes `api/` to WFE: `/wfe/` on the agdev origin, or the preview server.

## The contract

```sh
scripts/sync-contract.sh <agdev checkout> [<rev>]          # regenerate editor/shared and CONTRACT.json (default: HEAD)
scripts/sync-contract.sh --check <agdev checkout> [<rev>]  # does editor/shared match <rev> (default: the recorded one)?
```

The export is made by the core's own `workflow_editor/scripts/client-surface.ts` at that revision
(agdev `workflow_editor/docs/client-contract.md`). A change to what the API returns or to workflow
semantics is made in the core first; the UI takes it with its next regeneration and commits
`editor/shared/` and `editor/CONTRACT.json` together with the change that needs it.

## Deployment

```sh
scripts/deploy.sh [<commit>]          # build, install releases/<commit>/, make it current
scripts/deploy.sh stage [<commit>]    # build and install only
scripts/deploy.sh activate <commit>   # switch (or roll back) to an installed release
scripts/deploy.sh status
```

The directory is `AGDEV_DEPLOY_DIR` (given by agdev to the project that fills the installation's
editor-page role), else `AGDEVGUI_DEPLOY_DIR`, else a `deploy.env` file (`AGDEVGUI_DEPLOY_DIR=…`) beside the checkout. A release
holds the page, `embed/graph.js` and `RELEASE.json` (UI commit, build time, core contract commit);
it is installed only when both entries built, and `current` moves last.

The agdev origin maps the directory, not the link: `/wfe/` and `/wfe/embed/graph.js` serve
`current/` from the moment it moves (no restart, no core release). A complete release of the same
commit is reused, a new one is renamed into place in one step, and a release being served is never
removed, so `activate <previous commit>` is the rollback. `/wfe/RELEASE.json` says which UI commit
and contract are served; `wfe summon status` (Deployments) says where `current` points. These two paths are an installation's: for a plain build, `npm run build` in `editor/` is enough.
