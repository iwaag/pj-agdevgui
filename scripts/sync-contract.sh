#!/bin/sh
# Regenerates editor/shared/ — WFE's browser contract, vendored — from a core revision, or
# compares the vendored copy with one. editor/shared/ is generated: change the contract in the
# core (agdev core/shared/ — workflow_editor/shared/ before agdev_core_redesign p7 —, docs/client-contract.md),
# then regenerate here.
#
#   scripts/sync-contract.sh <core checkout> [<rev>]          regenerate from <rev> (default: the core's HEAD)
#   scripts/sync-contract.sh --check <core checkout> [<rev>]  exit 1 when editor/shared/ differs from <rev>
#                                                             (default: the revision editor/CONTRACT.json records)
#
# <core checkout> is a local Git checkout of agdev that has <rev>. The export is made by the core's own
# scripts/client-surface.ts at that revision, in a temporary clone, so the checkout is not changed.
# editor/CONTRACT.json records the revision and each file's sha256; commit both with the change.
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
check=0
[ "${1:-}" = --check ] && { check=1; shift; }
core=${1:?usage: sync-contract.sh [--check] <core checkout> [<rev>]}
recorded=$(sed -n 's/.*"commit": *"\([0-9a-f]*\)".*/\1/p' "$here/editor/CONTRACT.json" 2>/dev/null | head -1)
if [ $check = 1 ]; then rev=${2:-$recorded}; else rev=${2:-HEAD}; fi
rev=$(git -C "$core" rev-parse "$rev^{commit}")
[ -d "$here/editor/node_modules/typescript" ] || { echo "run npm ci in editor/ first (the export reads TypeScript)" >&2; exit 1; }
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git clone -q --shared --no-checkout "$core" "$tmp/core"
git -C "$tmp/core" checkout -q --detach "$rev"
origin=$(git -C "$core" remote get-url origin 2>/dev/null || true)
[ -n "$origin" ] && git -C "$tmp/core" remote set-url origin "$origin"
# The core package of that revision: the one top-level folder with a package.json (workflow_editor/ before the
# move to core/, agdev_core_redesign p7). Exactly one, else stop.
pkgs=$(cd "$tmp/core" && ls -d */package.json 2>/dev/null | sed 's#/package.json##')
[ "$(printf '%s\n' $pkgs | grep -c .)" = 1 ] || { echo "core $rev has $(printf '%s ' $pkgs)as packages; expected exactly one" >&2; exit 1; }
pkg="$tmp/core/$pkgs"
ln -s "$here/editor/node_modules" "$pkg/node_modules"
if [ $check = 1 ]; then
  node "$pkg/scripts/client-surface.ts" compare "$here/editor"
else
  node "$pkg/scripts/client-surface.ts" export "$here/editor"
  echo "now: cd editor && npm run check, then commit editor/shared and editor/CONTRACT.json"
fi
