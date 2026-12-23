#!/usr/bin/env bash
# Run from a trusted main checkout. Never execute code from the data branch.
set -euo pipefail
branch=data/boletin-cl
ref="refs/heads/$branch"
args=()
if [[ -n ${FECHA:-} || -n ${EDICION:-} ]]; then
  if [[ ! ${FECHA:-} =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ || ! ${EDICION:-} =~ ^[0-9]{5,6}$ ]]; then
    echo "Indica fecha y edición juntas." >&2
    exit 2
  fi
  args=("$FECHA" "$EDICION")
fi
directory=$(mktemp -d)
trap 'git worktree remove --force "$directory" 2>/dev/null || rmdir "$directory" || true' EXIT
remote=$(git ls-remote --heads origin "$ref")
if [[ -n $remote ]]; then
  git fetch --no-tags --depth=1 origin "$ref"
  git worktree add --detach "$directory" FETCH_HEAD
else
  git worktree add --detach --no-checkout "$directory" HEAD
  git -C "$directory" switch --orphan "$branch"
fi
BOM_ARCHIVO_PERMANENTE=true node --experimental-strip-types scripts/boletin-respaldo.mjs "$directory" "${args[@]}"
node --experimental-strip-types scripts/boletin-archivo.mjs "$directory"
git -C "$directory" add -- ediciones catalogo.json
if [[ -f "$directory/recientes.json" ]]; then
  git -C "$directory" add -- recientes.json
fi
if git -C "$directory" diff --cached --quiet; then
  echo "La edición ya está respaldada."
  exit 0
fi
git -C "$directory" diff --cached --name-only | while IFS= read -r path; do
  [[ $path == recientes.json || $path == catalogo.json || $path =~ ^ediciones/[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{5,6}\.json$ ]] || exit 1
done
git -C "$directory" -c user.name=github-actions[bot] \
  -c user.email=41898282+github-actions[bot]@users.noreply.github.com \
  commit -m "Boletín Oficial de Minería · ${EDICION:-edición vigente}"
git -C "$directory" push origin "HEAD:$ref"
