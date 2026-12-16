#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
OUT="${E2E_OUT_DIR:-$ROOT/e2e-artifacts}"
HEADED=0
SCOPE=all
SEEN_SCOPE=""
PLAY_ARGS=()
BUILD_ARGS=()

for arg in "$@"; do
	case "$arg" in
		--headed) HEADED=1; PLAY_ARGS+=("$arg") ;;
		--ci) PLAY_ARGS+=("$arg") ;;
		--frontend) [ -n "$SEEN_SCOPE" ] && [ "$SEEN_SCOPE" != "frontend" ] && { echo "Bitte nur eines von --frontend/--backend angeben." >&2; exit 2; }; SCOPE=frontend; SEEN_SCOPE=frontend ;;
		--backend) [ -n "$SEEN_SCOPE" ] && [ "$SEEN_SCOPE" != "backend" ] && { echo "Bitte nur eines von --frontend/--backend angeben." >&2; exit 2; }; SCOPE=backend; SEEN_SCOPE=backend ;;
		--no-cache) BUILD_ARGS+=("--no-cache") ;;
		*) PLAY_ARGS+=("$arg") ;;
	esac
done

mkdir -p "$OUT"
if [ "${E2E_SKIP_BUILD:-0}" != "1" ]; then
	docker build "${BUILD_ARGS[@]}" -t vvz-e2e -f "$ROOT/tests/e2e/Dockerfile" "$ROOT"
fi

RUN_ARGS=(--rm --init -v "$OUT:/out" -e "E2E_SCOPE=${SCOPE}")
if [ -t 0 ] && [ -t 1 ]; then
	RUN_ARGS+=(-it)
fi
if [ "$HEADED" = "1" ]; then
	VNC_PORT="${E2E_VNC_PORT:-6080}"
	RUN_ARGS+=(-e E2E_HEADED=1 -e "E2E_HOST_VNC_PORT=${VNC_PORT}" -e "E2E_HOLD_SECONDS=${E2E_HOLD_SECONDS:-30}" -p "127.0.0.1:${VNC_PORT}:6080")
	echo "Starte Container... die VNC-URL erscheint, sobald Xvfb/noVNC bereit sind."
fi

echo "E2E-Bereich: ${SCOPE} (backend = Admin/DB/Sicherheit, frontend = Startseite/öffentliche Seiten)"
docker run "${RUN_ARGS[@]}" vvz-e2e "${PLAY_ARGS[@]}"
