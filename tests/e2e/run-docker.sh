#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
OUT="${E2E_OUT_DIR:-$ROOT/e2e-artifacts}"
HEADED=0
SCOPE=all
SEEN_SCOPE=""
CONTINUE_FROM_FAILED=0
ONLY_FAILED=0
KEEP_OPEN=0
CHANGED=0
CHANGED_BASE="${E2E_CHANGED_BASE:-}"
MAX_INJECTION_REQUESTS="${E2E_MAX_INJECTION_REQUESTS:-}"
MAX_INJECTION_PARAMS="${E2E_MAX_INJECTION_PARAMS:-}"
FORCE_BUILD=0
PLAY_ARGS=()
BUILD_ARGS=()

for arg in "$@"; do
	case "$arg" in
		--headed) HEADED=1; PLAY_ARGS+=("$arg") ;;
		--ci) PLAY_ARGS+=("$arg") ;;
		--frontend) [ -n "$SEEN_SCOPE" ] && [ "$SEEN_SCOPE" != "frontend" ] && { echo "Bitte nur eines von --frontend/--backend angeben." >&2; exit 2; }; SCOPE=frontend; SEEN_SCOPE=frontend ;;
		--backend) [ -n "$SEEN_SCOPE" ] && [ "$SEEN_SCOPE" != "backend" ] && { echo "Bitte nur eines von --frontend/--backend angeben." >&2; exit 2; }; SCOPE=backend; SEEN_SCOPE=backend ;;
		--continue_from_failed|--continue-from-failed|--resume|--resume-from-last|--resume_from_last) CONTINUE_FROM_FAILED=1 ;;
		--only-failed|--only_failed) ONLY_FAILED=1; CONTINUE_FROM_FAILED=1 ;;
		--keep-open) KEEP_OPEN=1 ;;
		--changed|--relevant|--only-changed) CHANGED=1 ;;
		--changed-base=*) CHANGED_BASE="${arg#*=}"; CHANGED=1 ;;
		--max-injection-requests=*|--max_injection_requests=*|--max-injection-reqs=*|--max_injection_reqs=*|--max_nr_of_injection_requests=*|--max-nr-of-injection-requests=*) MAX_INJECTION_REQUESTS="${arg#*=}" ;;
		--max-injection-params=*|--max_injection_params=*|--max_nr_of_injection_params=*|--max-nr-of-injection-params=*) MAX_INJECTION_PARAMS="${arg#*=}" ;;
		--rebuild) FORCE_BUILD=1 ;;
		--no-cache) BUILD_ARGS+=("--no-cache"); FORCE_BUILD=1 ;;
		*) PLAY_ARGS+=("$arg") ;;
	esac
done

mkdir -p "$OUT"
if [ "${E2E_CHANGED:-0}" = "1" ]; then CHANGED=1; fi
if [ "$CHANGED" = "1" ]; then
	CHANGED_FILE="$OUT/changed-files.txt"
	: > "$CHANGED_FILE"
	if git -C "$ROOT" rev-parse --git-dir >/dev/null 2>&1; then
		BASE="$CHANGED_BASE"
		if [ -z "$BASE" ]; then
			for cand in "${CI_MERGE_REQUEST_DIFF_BASE_SHA:-}" "${CI_COMMIT_BEFORE_SHA:-}"; do
				if [ -n "$cand" ] && [ "$cand" != "0000000000000000000000000000000000000000" ]; then BASE="$cand"; break; fi
			done
		fi
		if [ -z "$BASE" ] && { [ -n "${CI:-}" ] || [ -n "${GITHUB_ACTIONS:-}" ]; }; then
			BASE="$(git -C "$ROOT" rev-parse HEAD~1 2>/dev/null || true)"
		fi
		if [ -n "$BASE" ]; then
			git -C "$ROOT" diff --name-only "$BASE" -- >> "$CHANGED_FILE" 2>/dev/null || true
		fi
		git -C "$ROOT" diff --name-only -- >> "$CHANGED_FILE" 2>/dev/null || true
		git -C "$ROOT" diff --cached --name-only -- >> "$CHANGED_FILE" 2>/dev/null || true
		git -C "$ROOT" ls-files --others --exclude-standard >> "$CHANGED_FILE" 2>/dev/null || true
		sort -u -o "$CHANGED_FILE" "$CHANGED_FILE"
	else
		echo "WARN: --changed benötigt ein Git-Repository." >&2
	fi
	echo "[Changed] Geänderte Dateien: $(wc -l < "$CHANGED_FILE" | tr -d ' ') – relevante Tests werden automatisch gewählt."
fi
if [ "$CONTINUE_FROM_FAILED" = "1" ]; then
	if [ ! -f "$OUT/last-failed-test.json" ] && [ -f "$OUT/failure-screenshots/last-failed-test.json" ]; then
		cp "$OUT/failure-screenshots/last-failed-test.json" "$OUT/last-failed-test.json"
	fi
	if [ ! -f "$OUT/last-failed-test.json" ]; then
		echo "WARNUNG: Keine last-failed-test.json gefunden; --continue_from_failed ignoriert, Testlauf startet von Anfang." >&2
		CONTINUE_FROM_FAILED=0
	fi
fi
NEED_BUILD=0
if ! docker image inspect vvz-e2e >/dev/null 2>&1; then
	NEED_BUILD=1
else
	IMG_LAYOUT="$(docker image inspect --format '{{index .Config.Labels "vvz.e2e.layout"}}' vvz-e2e 2>/dev/null || true)"
	if [ "$IMG_LAYOUT" != "2" ]; then NEED_BUILD=1; fi
fi
if [ "$FORCE_BUILD" = "1" ]; then NEED_BUILD=1; fi
if [ "${E2E_SKIP_BUILD:-0}" != "1" ] && [ "$NEED_BUILD" = "1" ]; then
	docker build "${BUILD_ARGS[@]}" -t vvz-e2e -f "$ROOT/tests/e2e/Dockerfile" "$ROOT"
fi

RUN_ARGS=(--rm --init -v "$ROOT:/var/www/html" -v "$OUT:/var/www/html/e2e-artifacts" -v "$ROOT/tests/e2e/docker-entrypoint.sh:/usr/local/bin/vvz-e2e-entrypoint:ro" -e "E2E_SCOPE=${SCOPE}")
if [ "$CHANGED" = "1" ]; then
	RUN_ARGS+=(-e "E2E_CHANGED_FILES_FILE=/var/www/html/e2e-artifacts/changed-files.txt")
fi
if [ "$CONTINUE_FROM_FAILED" = "1" ]; then
	RUN_ARGS+=(-e E2E_CONTINUE_FROM_FAILED=1 -e E2E_RESUME_FILE=/var/www/html/e2e-artifacts/last-failed-test.json)
fi
if [ "$ONLY_FAILED" = "1" ]; then
	RUN_ARGS+=(-e E2E_ONLY_FAILED=1)
fi
if [ "$KEEP_OPEN" = "1" ]; then
	RUN_ARGS+=(-e E2E_KEEP_OPEN=1)
fi
if [ -t 0 ] && [ -t 1 ]; then
	RUN_ARGS+=(-it)
fi
if [ -n "$MAX_INJECTION_REQUESTS" ]; then RUN_ARGS+=(-e "E2E_MAX_INJECTION_REQUESTS=$MAX_INJECTION_REQUESTS"); fi
if [ -n "$MAX_INJECTION_PARAMS" ]; then RUN_ARGS+=(-e "E2E_MAX_INJECTION_PARAMS=$MAX_INJECTION_PARAMS"); fi
for v in E2E_TLS_HOST E2E_TLS_PORT E2E_TLS_TIMEOUT E2E_TLS_REQUIRED E2E_SKIP_TLS_EXTERNAL E2E_INJECTION_CONCURRENCY E2E_INJECTION_SAMPLES_PER_GROUP; do
	if [ -n "${!v:-}" ]; then RUN_ARGS+=(-e "$v=${!v}"); fi
done
if [ "$HEADED" = "1" ]; then
	VNC_PORT="${E2E_VNC_PORT:-6080}"
	CONTROL_PORT="${E2E_CONTROL_PORT:-6081}"
	RUN_ARGS+=(-e E2E_HEADED=1 -e "E2E_HOST_VNC_PORT=${VNC_PORT}" -e "E2E_HOST_CONTROL_PORT=${CONTROL_PORT}" -e "E2E_HOLD_SECONDS=${E2E_HOLD_SECONDS:-30}" -p "127.0.0.1:${VNC_PORT}:6080" -p "127.0.0.1:${CONTROL_PORT}:6081")
	echo "Starte Container... die VNC-URL erscheint, sobald Xvfb/noVNC bereit sind."
fi

echo "E2E-Bereich: ${SCOPE} (backend = Admin/DB/Sicherheit, frontend = Startseite/öffentliche Seiten)"
docker run "${RUN_ARGS[@]}" vvz-e2e "${PLAY_ARGS[@]}"
