# Provenance

The editor was developed inside agdev's workflow editor service and moved out into this repository
on 2026-12-10. Its sources came from `workflow_editor/src` of [iwaag/agdev](https://github.com/iwaag/agdev)
(public there up to that repository's publication `939978c`); the history of those files before the move
is that repository's. This repository's own history starts with its first public commit.

| Here | There |
| --- | --- |
| `editor/src/` (with `styles.css`, `knowledge-icons/`, `embed/`) | `workflow_editor/src/` |
| `editor/index.html` | `workflow_editor/index.html` |
| `editor/vite.config.ts`, `editor/vite.embed.config.ts` | the same files, with the dev proxy's target and a preview server changed |
| `editor/shared/`, `editor/CONTRACT.json` | generated from the core's `workflow_editor/shared/` by its `scripts/client-surface.ts`; see below |

Both repositories are CC0 1.0. `editor/src/knowledge-icons/` keeps its own record (`PROVENANCE.md`,
`delivery.json` there).

## The contract manifest

`editor/CONTRACT.json` names the core repository and commit `editor/shared/` was exported from, and the
sha256 of each exported file. In this repository it names `https://github.com/iwaag/agdev.git` at commit
`f46fcf7ad0452fca669632b3d73299c13af831d0`. Regenerate or verify it from a clone of the core:

```sh
git clone https://github.com/iwaag/agdev.git core && git -C core checkout <commit>
(cd editor && npm ci)
scripts/sync-contract.sh core <commit>            # regenerate editor/shared and editor/CONTRACT.json
scripts/sync-contract.sh --check core             # does editor/shared match the recorded commit?
```

The files of `editor/shared/` published here were identical to an export of that commit.
