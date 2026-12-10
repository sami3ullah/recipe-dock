#!/usr/bin/env bash
# Sends a realistic mix of requests to a Recipe Dock stage so its CPU time per
# request can be read from Workers metrics afterwards. Covers the landing page,
# sign-in page, the signed-in shell, the API (signed out and signed in) and
# sign-in/sign-out through Better Auth (test-only sign-in; not on prod).
#
#   scripts/exercise-requests.sh <base-url> <test-signin-secret> [rounds]
set -euo pipefail

base="${1:?usage: exercise-requests.sh <base-url> <test-signin-secret> [rounds]}"
secret="${2:?missing test sign-in secret}"
rounds="${3:-30}"
jar=$(mktemp)
trap 'rm -f "$jar"' EXIT

# hit LABEL CURL_ARGS... prints the status and the label, never the secret.
hit() { local label="$1"; shift; curl -s -o /dev/null -w "%{http_code} %{time_total}s  $label\n" "$@"; }

for i in $(seq 1 "$rounds"); do
  rm -f "$jar"
  hit "GET / (landing)" "$base/"
  hit "GET /sign-in" "$base/sign-in"
  hit "GET /api/health" "$base/api/health"
  hit "GET /api/me (signed out)" "$base/api/me"
  hit "POST /api/auth/test/sign-in" -c "$jar" -X POST "$base/api/auth/test/sign-in" \
    -H "content-type: application/json" -H "origin: $base" -H "x-test-signin-secret: $secret" \
    -d "{\"sub\":\"cpu-$i\",\"name\":\"CPU Check\",\"email\":\"cpu-$i@example.com\"}"
  hit "GET / (signed in)" -b "$jar" "$base/"
  hit "GET /recipes" -b "$jar" "$base/recipes"
  hit "GET /api/me" -b "$jar" "$base/api/me"
  hit "POST /api/auth/sign-out" -b "$jar" -X POST "$base/api/auth/sign-out" -H "origin: $base" \
    -H "content-type: application/json" -d "{}"
done
