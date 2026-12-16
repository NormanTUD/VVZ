#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
OUT="${E2E_OUT_DIR:-$ROOT/e2e-artifacts}"
HEADED=0
PLAY_ARGS=()
BUILD_ARGS=()

for arg in "$@"; do
	case "$arg" in
		--headed) HEADED=1; PLAY_ARGS+=("$arg") ;;
		--ci) PLAY_ARGS+=("$arg") ;;
		--no-cache) BUILD_ARGS+=("--no-cache") ;;
		*) PLAY_ARGS+=("$arg") ;;
	esac
done

mkdir -p "$OUT"
if [ "${E2E_SKIP_BUILD:-0}" != "1" ]; then
	docker build "${BUILD_ARGS[@]}" -t vvz-e2e -f "$ROOT/tests/e2e/Dockerfile" "$ROOT"
fi

RUN_ARGS=(--rm -v "$OUT:/out")
if [ "$HEADED" = "1" ]; then
	RUN_ARGS+=(-e "DISPLAY=${DISPLAY:-:0}" -e E2E_HEADED=1 -v /tmp/.X11-unix:/tmp/.X11-unix:rw)
	if [ -n "${XAUTHORITY:-}" ] && [ -f "${XAUTHORITY}" ]; then
		RUN_ARGS+=(-v "${XAUTHORITY}:/root/.Xauthority:ro" -e XAUTHORITY=/root/.Xauthority)
	fi
fi

docker run "${RUN_ARGS[@]}" vvz-e2e "${PLAY_ARGS[@]}"
