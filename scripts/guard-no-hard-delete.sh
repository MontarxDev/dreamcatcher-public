#!/usr/bin/env bash
# CI guard: user data is never hard-deleted outside the Recycling Bin.
#  - Deletes are soft (deleted_at) with restore. Permanent removal ("Delete forever" / "Empty bin")
#    lives only in the Recycling Bin modules, and the DB/IPC layer refuses to purge a row that isn't binned.
#  - This guard fails if a purge API or a raw DELETE on user tables appears anywhere else.
set -euo pipefail
cd "$(dirname "$0")/.."
fail=0
ALLOWED_TS='^src/(stores/recycleStore\.ts|domain/delete/emptyRecycleBin\.ts|domain/export/exportImport\.ts|domain/import/importManuscript\.ts|domain/projects/(api|memoryApi)\.ts|domain/images/imageRepo\.ts|domain/bible/bibleTrash\.ts)$'
while IFS= read -r hit; do
  f="${hit%%:*}"
  [[ "$f" =~ \.test\.tsx?$ ]] && continue
  [[ "$f" =~ $ALLOWED_TS ]] && continue
  echo "hard-delete call outside the Recycling Bin: $hit"; fail=1
done < <(git grep -nE '\b(purgeProject|purgeDocument|purgeBibleTrashItem|purgeAllBibleTrash|purge_project|purge_document|purge_project_image)\b|imageRepoApi\.purge\b' -- 'src/*.ts' 'src/*.tsx' || true)
# Raw SQL deletes of user tables only inside the guarded purge functions.
while IFS= read -r hit; do
  echo "raw DELETE on a user table outside purge_*: $hit"; fail=1
done < <(git grep -nE 'DELETE FROM (projects|documents|story_bibles)\b' -- crates src-tauri/src | grep -v 'deleted_at IS NOT NULL' || true)
[ "$fail" = 0 ] && echo "guard-no-hard-delete: OK"
exit "$fail"
