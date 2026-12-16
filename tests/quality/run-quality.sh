#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

echo "=========================================="
echo "  Code Quality & Smoke Checks"
echo "=========================================="

echo "== PHP syntax lint =="
TMP_LINT="$(mktemp)"
find . -type f -name '*.php' \
	-not -path './.git/*' -not -path './Classes/*' -not -path './vendor/*' \
	-not -path './node_modules/*' -not -path './e2e-artifacts/*' -print0 \
	| xargs -0 -n1 php -l >"$TMP_LINT" 2>&1 || true
if grep -q "Errors parsing" "$TMP_LINT"; then
	cat "$TMP_LINT"
	rm -f "$TMP_LINT"
	echo "::error::PHP lint errors found"
	exit 1
fi
echo "PHP lint OK ($(grep -c 'No syntax errors' "$TMP_LINT") Dateien)"
rm -f "$TMP_LINT"

echo "== JavaScript syntax =="
JS_COUNT=0
while IFS= read -r -d '' file; do
	node --check "$file"
	JS_COUNT=$((JS_COUNT + 1))
done < <(find data js tests/e2e tests/quality -type f \( -name '*.js' -o -name '*.mjs' \) \
	-not -path '*/node_modules/*' -not -path '*/generated/*' \
	-not -path '*/playwright-artifacts/*' -not -path '*/playwright-report/*' -print0)
echo "JavaScript-Syntax OK ($JS_COUNT Dateien)"

echo "== Shell syntax =="
SH_COUNT=0
while IFS= read -r -d '' file; do
	bash -n "$file"
	SH_COUNT=$((SH_COUNT + 1))
done < <(find . -type f -name '*.sh' -not -path './.git/*' -not -path './e2e-artifacts/*' -not -path './node_modules/*' -print0)
echo "Shell-Syntax OK ($SH_COUNT Dateien)"

echo "== Statische Quality-/Security-Smoke =="
node tests/quality/static-check.mjs

echo "== Tooling-Smoke (Coverage-Report + Testauswahl) =="
node tests/quality/tooling-smoke.mjs

echo "== PHP Pure Smoke =="
php tests/run_pure_tests.php

echo "=========================================="
echo "  Code Quality & Smoke Checks OK"
echo "=========================================="
