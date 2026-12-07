#!/usr/bin/env bash
# Alchemy applies D1 migrations in order and rejects history that is not
# linear. Fail if a migration added on this branch sorts before the newest
# migration on the base branch: regenerate it after rebasing.
set -euo pipefail

base="${1:?usage: check-migration-order.sh <base-ref>}"
dir="packages/server/drizzle"

newest_on_base=$(git ls-tree --name-only "$base" "$dir/" 2>/dev/null | xargs -n1 basename 2>/dev/null | sort | tail -n1 || true)
added=$(git diff --name-only --diff-filter=A "$base...HEAD" -- "$dir" | awk -F/ '{print $4}' | sort -u)

status=0
for migration in $added; do
  if [[ -n "$newest_on_base" && "$migration" < "$newest_on_base" ]]; then
    echo "Migration $migration sorts before $newest_on_base on $base. Regenerate it after rebasing."
    status=1
  fi
done
exit "$status"
