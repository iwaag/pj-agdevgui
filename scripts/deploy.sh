#!/bin/sh
# Builds the editor from a committed revision and installs it where the agdev origin serves it,
# without touching the core release.
#
#   scripts/deploy.sh [<commit>]           build that commit (default HEAD), install, make it current
#   scripts/deploy.sh stage [<commit>]     build and install only: current is not changed
#   scripts/deploy.sh status               the current release and the ones installed
#   scripts/deploy.sh activate <commit>    make an installed release current (switch, rollback)
#
# Where it installs: AGDEV_DEPLOY_DIR (set by agdev for the project that fills the editor-page
# role: <area>/editor-page), else AGDEVGUI_DEPLOY_DIR, else deploy.env (AGDEVGUI_DEPLOY_DIR=…) in
# the workspace folder beside this checkout (<workspace>/source; a run's envelope receives a copy:
# project.yaml workspace.run-files), in $AGDEV_WORKSPACE, or in the workspace AGDEVGUI_WORKSPACE
# names. Layout:
#   <dir>/releases/<commit>/            the page (index.html, assets/), embed/graph.js, RELEASE.json
#   <dir>/current -> releases/<commit>  what the agdev origin serves at /wfe/
#
# A complete release of the same commit (index.html, embed/graph.js, RELEASE.json) is reused, not
# rebuilt. A new one is built in a temporary folder, copied to a unique staging folder beside the
# releases and renamed into place in one step, so a release being served is never removed or
# rewritten, also when several stage/activate calls run at once. current moves last, by an atomic
# rename of a new link over the old one: a failed build changes nothing that is served.
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
env_file=""
for d in "$(dirname "$here")" "${AGDEV_WORKSPACE:-}" "${AGDEVGUI_WORKSPACE:-}"; do [ -n "$d" ] && [ -f "$d/deploy.env" ] && { env_file="$d/deploy.env"; break; }; done
if [ -z "${AGDEV_DEPLOY_DIR:-}" ] && [ -n "$env_file" ]; then . "$env_file"; fi
DIR=${AGDEV_DEPLOY_DIR:-${AGDEVGUI_DEPLOY_DIR:?set AGDEV_DEPLOY_DIR or AGDEVGUI_DEPLOY_DIR, or write it in deploy.env beside the checkout}}
mkdir -p "$DIR/releases"

# rename <from> <to>: one rename(2). A folder never lands inside an existing one (it fails instead,
# unlike mv), and a link replaces a link atomically.
rename() { node -e 'require("fs").renameSync(process.argv[1], process.argv[2])' "$1" "$2"; }
complete() { [ -f "$DIR/releases/$1/index.html" ] && [ -f "$DIR/releases/$1/embed/graph.js" ] && [ -f "$DIR/releases/$1/RELEASE.json" ]; }
serving() { readlink "$DIR/current" 2>/dev/null | sed 's#^releases/##' || true; }

activate() {
  complete "$1" || { echo "no complete installed release $1 (index.html, embed/graph.js, RELEASE.json); still serving: $(serving || echo none)" >&2; exit 1; }
  link="$DIR/.current.$$.new"
  ln -sfn "releases/$1" "$link"
  rename "$link" "$DIR/current" || { rm -f "$link"; echo "switching current failed; still serving: $(serving)" >&2; exit 1; }
  echo "current: releases/$1"
}

mode=deploy
case "${1:-}" in
  status)
    echo "current: $(readlink "$DIR/current" 2>/dev/null || echo none)"
    ls -1t "$DIR/releases" | grep -v '^\.' || true
    exit 0 ;;
  activate)
    activate "$(git -C "$here" rev-parse --verify -q "${2:?activate <commit>}^{commit}" 2>/dev/null || echo "$2")"
    exit 0 ;;
  stage) mode=stage; shift ;;
esac

rev=$(git -C "$here" rev-parse --verify "${1:-HEAD}^{commit}")
out="$DIR/releases/$rev"
if complete "$rev"; then
  echo "installed: releases/$rev (complete; reused)"
else
  work=$(mktemp -d)
  staging="$DIR/releases/.staging-$rev-$$"
  trap 'rm -rf "$work" "$staging"' EXIT
  git -C "$here" archive "$rev" editor | tar -x -C "$work"
  cd "$work/editor"
  npm ci --silent --no-audit --no-fund
  npm run --silent build
  [ -f dist/index.html ] && [ -f dist/embed/graph.js ] || { echo "the build has no page or no embed; nothing installed; still serving: $(serving || echo none)" >&2; exit 1; }
  contract=$(sed -n 's/.*"commit": *"\([0-9a-f]*\)".*/\1/p' CONTRACT.json | head -1)
  printf '{"commit":"%s","built":"%s","contract":{"core":"%s"}}\n' "$rev" "$(date -u +%FT%TZ)" "$contract" > dist/RELEASE.json
  cp -R dist "$staging"
  if complete "$rev"; then
    echo "installed: releases/$rev (completed meanwhile by another deployment; reused)"
  else
    # An incomplete folder of this commit (an interrupted older deployment) is set aside, never one
    # that is served: current only ever points at a complete release.
    if [ -e "$out" ] && [ "$(serving)" != "$rev" ]; then rename "$out" "$DIR/releases/.incomplete-$rev-$$" && rm -rf "$DIR/releases/.incomplete-$rev-$$"; fi
    if rename "$staging" "$out" 2>/dev/null; then echo "installed: releases/$rev (core contract ${contract:-unknown})"
    elif complete "$rev"; then echo "installed: releases/$rev (completed meanwhile by another deployment; reused)"
    else echo "installing releases/$rev failed; still serving: $(serving || echo none)" >&2; exit 1
    fi
  fi
fi
[ "$mode" = stage ] && { echo "current: unchanged ($(readlink "$DIR/current" 2>/dev/null || echo none))"; exit 0; }
activate "$rev"
