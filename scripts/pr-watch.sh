#!/usr/bin/env bash
# Wait until every check on a PR finishes; exit 0 only when all pass.
#
#   scripts/pr-watch.sh [pr-number]     (defaults to the current branch's PR)
#
# Unlike `gh pr checks --watch` it waits for checks to register after a push,
# survives transient GitHub API errors, polls quietly, and on failure prints
# only the failing jobs' log lines instead of the full logs.
set -uo pipefail

pr="${1:-$(gh pr view --json number -q .number 2>/dev/null)}"
if [ -z "$pr" ]; then
  echo "pr-watch: no PR found for current branch (pass a PR number)" >&2
  exit 2
fi
interval="${PR_WATCH_INTERVAL:-20}"
fields="name,state,bucket,link,workflow"

checks() { gh pr checks "$pr" --json "$fields" 2>/dev/null; }

echo "pr-watch: PR #$pr"
waited=0
until json=$(checks) && [ "$(jq 'length' <<<"$json")" -gt 0 ]; do
  if [ "$waited" -ge 300 ]; then
    echo "pr-watch: no checks registered after 5 min" >&2
    exit 2
  fi
  sleep 10
  waited=$((waited + 10))
done

last=""
while :; do
  if ! json=$(checks); then
    sleep "$interval"
    continue
  fi
  pending=$(jq '[.[] | select(.bucket == "pending")] | length' <<<"$json")
  summary=$(jq -r 'group_by(.bucket) | map("\(.[0].bucket)=\(length)") | join(" ")' <<<"$json")
  if [ "$summary" != "$last" ]; then
    echo "pr-watch: $summary"
    last="$summary"
  fi
  [ "$pending" -eq 0 ] && break
  sleep "$interval"
done

failed=$(jq -c '[.[] | select(.bucket == "fail" or .bucket == "cancel")]' <<<"$json")
if [ "$(jq 'length' <<<"$failed")" -eq 0 ]; then
  echo "pr-watch: all checks passed"
  exit 0
fi

echo "pr-watch: FAILED checks:"
jq -r '.[] | "  - \(.workflow)/\(.name): \(.link)"' <<<"$failed"

# Print the interesting lines of each failing GitHub Actions job once.
jq -r '.[].link' <<<"$failed" | sed -nE 's#.*/actions/runs/([0-9]+)/job/([0-9]+).*#\1 \2#p' | sort -u |
  while read -r run job; do
    echo
    echo "=== run $run job $job (full log: gh run view $run --job $job --log-failed)"
    gh run view "$run" --job "$job" --log-failed 2>/dev/null |
      sed -E 's/^[^\t]*\t[^\t]*\t//; s/^[0-9T:.-]+Z //' |
      grep -E '✘|×|Error|error|FAIL|failed|expect\(|Expected|Received|Timeout|›' |
      grep -vE '^\s*$|npm warn|::group' | tail -n 60
  done
echo
echo "pr-watch: Playwright traces: gh run download <run> -n <artifact> (see artifacts on the run page)"
exit 1
