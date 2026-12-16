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
COMPLETE="${E2E_COMPLETE:-0}"
KEEP_GOING="${E2E_KEEP_GOING:-0}"
CI_MODE=0
FORCE_BUILD=0
HELP=0
PLAY_ARGS=()
BUILD_ARGS=()

show_help() {
	cat <<'EOF'
VVZ E2E Testlauf (Playwright + Docker)

Aufruf:
  tests/e2e/run-docker.sh [Optionen] [Playwright-Argumente]

Optionen:
  --headed                      Browser sichtbar im VNC-Control-Fenster starten
  --backend                     Nur Backend-Specs (Admin/DB/Sicherheit) ausführen
  --frontend                    Nur Frontend-Specs (Startseite/öffentliche Seiten) ausführen
  --ci                          Playwright-CI-Modus (kein interaktives Verhalten)
  --complete                    Auch langsame/aufwändige Complete-Specs ausführen (Standard: nur schnelle Specs)
  --keep-going                  Nach Fehlern weiterlaufen und alle Fehler in failure-logs/ speichern
  --continue_from_failed        Ab dem zuletzt fehlgeschlagenen Test fortsetzen
  --resume                      Alias für --continue_from_failed
  --only-failed                 Nur den zuletzt fehlgeschlagenen Test ausführen
  --changed                     Nur Specs zu geänderten Git-Dateien ausführen
  --relevant                    Alias für --changed
  --only-changed                Alias für --changed
  --changed-base=REF            Git-Basis für --changed (Standard in CI HEAD~1)
  --max-injection-requests=N    Injektionsmatrix auf N Requests begrenzen (0/all = unbegrenzt, Standard 500)
  --max-injection-params=N      Injektionsmatrix auf N Parameter begrenzen (0 = unbegrenzt)
  --rebuild                     Docker-Image neu bauen erzwingen
  --no-cache                    Docker-Image ohne Build-Cache neu bauen
  -h, --help                    Diese Hilfe sofort anzeigen und beenden
  --keep-open                   Container/VNC nach dem Lauf offen halten (Button "Testlauf beenden")

Beispiele:
  tests/e2e/run-docker.sh --headed
  tests/e2e/run-docker.sh --headed --complete
  tests/e2e/run-docker.sh --headed --keep-going
  tests/e2e/run-docker.sh --headed --continue_from_failed
  tests/e2e/run-docker.sh --headed --only-failed
  tests/e2e/run-docker.sh --headed --max-injection-requests=100
  tests/e2e/run-docker.sh --backend --changed
  tests/e2e/run-docker.sh --headed --keep-open
  tests/e2e/run-docker.sh -- /path/to/spec.js --grep "Testname"

Wichtige Umgebungsvariablen:
  E2E_OUT_DIR                   Ausgabeverzeichnis (Standard: ./e2e-artifacts)
  E2E_VNC_PORT                  Host-Port für noVNC/VNC-Control (Standard: 6080)
  E2E_CONTROL_PORT              Host-Port für Control-Server/HUD (Standard: 6081)
  E2E_START_DELAY               Startverzögerung des headed Browsers (Sekunden, Standard: 5)
  E2E_HOLD_SECONDS              Nachlaufzeit im headed Modus (Sekunden, Standard: 30)
  E2E_KEEP_OPEN=1               Container nach Lauf offen halten
  E2E_SKIP_BUILD=1              Vorhandenes Docker-Image verwenden
  E2E_SLOW_MO                   Slow-Motion-Ms pro Aktion (Standard headed: 15)
  E2E_STEP_DELAY                Verzögerung pro Schritt in Ms (Standard headed: 15)
  E2E_VIDEO=1                   Videoaufzeichnung bei Fehlschlag aktivieren
  E2E_TRACE=1                   Trace-Aufzeichnung bei Fehlschlag aktivieren
  E2E_JS_COVERAGE_ALL=1         JS-Coverage auch für Backend-Specs sammeln
  E2E_COMPLETE=1                Entspricht --complete
  E2E_KEEP_GOING=1              Entspricht --keep-going
  E2E_MAX_INJECTION_REQUESTS    Entspricht --max-injection-requests
  E2E_MAX_INJECTION_PARAMS      Entspricht --max-injection-params
  E2E_INJECTION_CONCURRENCY     Parallele Injektions-Requests (Standard: 10)
  E2E_INJECTION_SAMPLES_PER_GROUP  Vertreter pro dynamischem Parameter-Muster (Standard: 2)
  E2E_DEBUG_LOGS=1              Apache-/VNC-Logs bei Fehlern ausgeben
  E2E_VERBOSE_LOGS=1            Ausführlichere Testdiagnosen
  E2E_VERBOSE_CONSOLE=1         Zusätzliche Browser-Konsolenlogs
  E2E_NO_SOUND=1                Kein Sound bei Erfolg/Fehlschlag
  E2E_SKIP_TLS_EXTERNAL=1       Externen TLS-Check überspringen
  E2E_TLS_HOST / E2E_TLS_PORT / E2E_TLS_TIMEOUT / E2E_TLS_REQUIRED
                                Parameter für den TLS-Audit-Test

Hinweis:
  Unbekannte Argumente werden direkt an `playwright test` weitergegeben,
  z. B. Spec-Pfade, --grep, --max-failures oder --list.
EOF
}

play_failure_sound() {
	if [ -n "${CI:-}" ] || [ -n "${GITHUB_ACTIONS:-}" ] || [ -n "${GITLAB_CI:-}" ] || [ -n "${JENKINS_URL:-}" ] || [ "${E2E_NO_SOUND:-0}" = "1" ]; then
		return 0
	fi
	for sound in \
		/usr/share/sounds/freedesktop/stereo/dialog-error.oga \
		/usr/share/sounds/freedesktop/stereo/bell.oga \
		/usr/share/sounds/gnome/default/alerts/drip.ogg \
		/usr/share/sounds/ubuntu/stereo/dialog-error.ogg \
		/usr/share/sounds/ubuntu/stereo/bell.ogg \
		/usr/share/sounds/alsa/Front_Center.wav; do
		[ -f "$sound" ] || continue
		if command -v paplay >/dev/null 2>&1 && paplay "$sound" >/dev/null 2>&1; then return 0; fi
		if command -v pw-play >/dev/null 2>&1 && pw-play "$sound" >/dev/null 2>&1; then return 0; fi
		if command -v aplay >/dev/null 2>&1 && aplay -q "$sound" >/dev/null 2>&1; then return 0; fi
	done
	if command -v canberra-gtk-play >/dev/null 2>&1 && canberra-gtk-play -i dialog-error >/dev/null 2>&1; then return 0; fi
	if command -v play >/dev/null 2>&1 && play -q -n synth 0.18 sin 440 >/dev/null 2>&1; then return 0; fi
	printf '\a' >/dev/tty 2>/dev/null || printf '\a'
	return 0
}

play_success_sound() {
	if [ -n "${CI:-}" ] || [ -n "${GITHUB_ACTIONS:-}" ] || [ -n "${GITLAB_CI:-}" ] || [ -n "${JENKINS_URL:-}" ] || [ "${E2E_NO_SOUND:-0}" = "1" ]; then
		return 0
	fi
	for sound in \
		/usr/share/sounds/freedesktop/stereo/complete.oga \
		/usr/share/sounds/freedesktop/stereo/dialog-ok.oga \
		/usr/share/sounds/freedesktop/stereo/message.oga \
		/usr/share/sounds/ubuntu/stereo/dialog-ok.ogg \
		/usr/share/sounds/ubuntu/stereo/message.ogg; do
		[ -f "$sound" ] || continue
		if command -v paplay >/dev/null 2>&1 && paplay "$sound" >/dev/null 2>&1; then return 0; fi
		if command -v pw-play >/dev/null 2>&1 && pw-play "$sound" >/dev/null 2>&1; then return 0; fi
		if command -v aplay >/dev/null 2>&1 && aplay -q "$sound" >/dev/null 2>&1; then return 0; fi
	done
	if command -v canberra-gtk-play >/dev/null 2>&1 && canberra-gtk-play -i complete >/dev/null 2>&1; then return 0; fi
	if command -v play >/dev/null 2>&1 && play -q -n synth 0.12 sin 523 : synth 0.16 sin 659 >/dev/null 2>&1; then return 0; fi
	printf '\a' >/dev/tty 2>/dev/null || printf '\a'
	return 0
}

for arg in "$@"; do
	case "$arg" in
		-h|--help) HELP=1 ;;
		--headed) HEADED=1; PLAY_ARGS+=("$arg") ;;
		--ci) CI_MODE=1 ;;
		--complete|--complete-all) COMPLETE=1 ;;
		--keep-going|--keep_going|--continue-on-failure|--continue_on_failure) KEEP_GOING=1 ;;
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

if [ "$HELP" = "1" ]; then
	show_help
	exit 0
fi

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
if [ "$CI_MODE" = "1" ]; then
	RUN_ARGS+=(-e CI=1 -e E2E_LIVE_PROGRESS=0 -e E2E_NO_SOUND=1)
fi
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
if [ "$COMPLETE" = "1" ]; then RUN_ARGS+=(-e E2E_COMPLETE=1); fi
if [ "$KEEP_GOING" = "1" ]; then RUN_ARGS+=(-e E2E_KEEP_GOING=1); fi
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
set +e
docker run "${RUN_ARGS[@]}" vvz-e2e "${PLAY_ARGS[@]}"
RUN_EXIT=$?
set -e
if [ "$RUN_EXIT" -eq 0 ]; then
	play_success_sound
elif [ "$RUN_EXIT" -ne 130 ] && [ "$RUN_EXIT" -ne 143 ]; then
	play_failure_sound
fi
exit "$RUN_EXIT"
