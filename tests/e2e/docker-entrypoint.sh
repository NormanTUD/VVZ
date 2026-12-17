#!/bin/bash
set -euo pipefail

cleanup() {
	trap - INT TERM
	echo ""
	echo "[Interrupt] Testlauf unterbrochen. Fortsetzen mit:"
	echo "  tests/e2e/run-docker.sh --continue_from_failed   (oder --resume)"
	if [ -f /var/www/html/e2e-artifacts/last-failed-test.json ]; then
		echo "[Interrupt] Resume-Punkt: $(cat /var/www/html/e2e-artifacts/last-failed-test.json | tr '\n' ' ' | cut -c1-240)"
	fi
	echo "E2E abgebrochen, beende Container-Prozesse..."
	if [ -f /tmp/vvz-e2e-runner.pid ]; then
		_RPID="$(cat /tmp/vvz-e2e-runner.pid 2>/dev/null || true)"
		if [ -n "$_RPID" ]; then
			kill -CONT "-$_RPID" 2>/dev/null || true
			kill -TERM "-$_RPID" 2>/dev/null || true
		fi
	fi
	kill 0 2>/dev/null || true
	exit 130
}
trap cleanup INT TERM

mkdir -p /run/mysqld /var/www/html/e2e-artifacts/php-coverage /var/www/html/e2e-artifacts/js-coverage
printf 'post_max_size=32M\nupload_max_filesize=16M\n' > /usr/local/etc/php/conf.d/zz-e2e-uploads.ini
chown -R mysql:mysql /run/mysqld /var/lib/mysql
if [ ! -d /var/lib/mysql/mysql ]; then
	mariadb-install-db --user=mysql --datadir=/var/lib/mysql --skip-test-db >/dev/null
fi

mariadbd --user=mysql --datadir=/var/lib/mysql --socket=/run/mysqld/mysqld.sock --bind-address=127.0.0.1 --port=3306 >/tmp/mariadb.log 2>&1 &
for i in $(seq 1 60); do
	if mariadb-admin --socket=/run/mysqld/mysqld.sock -uroot ping >/dev/null 2>&1; then break; fi
	sleep 1
done
mariadb --socket=/run/mysqld/mysqld.sock -uroot <<'SQL' || true
ALTER USER 'root'@'localhost' IDENTIFIED VIA mysql_native_password USING PASSWORD('rootpw');
CREATE USER IF NOT EXISTS 'root'@'127.0.0.1' IDENTIFIED BY 'rootpw';
GRANT ALL PRIVILEGES ON *.* TO 'root'@'127.0.0.1' WITH GRANT OPTION;
FLUSH PRIVILEGES;
SQL
echo -n rootpw > /etc/vvzdbpw
chown root:www-data /etc/vvzdbpw
chmod 640 /etc/vvzdbpw

XDEBUG_MODE=off php -r '
$dbh = mysqli_connect("127.0.0.1", "root", "rootpw", "", 3306);
if(!$dbh) { fwrite(STDERR, "Cannot connect to MariaDB\n"); exit(1); }
mysqli_query($dbh, "CREATE DATABASE IF NOT EXISTS startpage");
'
XDEBUG_MODE=off php /var/www/html/tests/e2e/seed_fake_uni.php >/tmp/seed.log 2>&1 || { cat /tmp/seed.log; exit 1; }
cat /tmp/seed.log
if [ "${E2E_CONTINUE_FROM_FAILED:-0}" = "1" ] && [ -f /var/www/html/e2e-artifacts/resume-db.sql ]; then
	echo "[Resume] Stelle DB-Zustand vom Teststart aus vorherigem Lauf wieder her..."
	if MYSQL_PWD=rootpw mariadb --socket=/run/mysqld/mysqld.sock -uroot < /var/www/html/e2e-artifacts/resume-db.sql; then
		echo "[Resume] DB-Zustand wiederhergestellt."
	else
		echo "[Resume] WARNUNG: DB-Zustand konnte nicht wiederhergestellt werden; nutze frischen Seed."
	fi
fi
DUMP_BIN_START="$(command -v mariadb-dump || command -v mysqldump || true)"
if [ -n "$DUMP_BIN_START" ]; then
	MYSQL_PWD=rootpw "$DUMP_BIN_START" --socket=/run/mysqld/mysqld.sock -uroot --databases vvz_global db_vvz_fakeuni startpage > /var/www/html/e2e-artifacts/resume-db.sql 2>/tmp/resume-start-dump.log || { echo "[Resume] WARNUNG: Start-DB-Snapshot fehlgeschlagen"; cat /tmp/resume-start-dump.log || true; }
else
	echo "[Resume] WARNUNG: mariadb-dump/mysqldump nicht verfügbar; kein Start-Snapshot."
fi

export VVZ_E2E_MODE=1
export VVZ_E2E_COVERAGE_DIR=/var/www/html/e2e-artifacts/php-coverage
export E2E_JS_COVERAGE_DIR=/var/www/html/e2e-artifacts/js-coverage
export E2E_HTML_REPORT=/var/www/html/e2e-artifacts/playwright-report
export E2E_OUTPUT_DIR=/var/www/html/e2e-artifacts/playwright-artifacts
export E2E_JSON_REPORT=/var/www/html/e2e-artifacts/playwright-report.json
export E2E_BASE_URL=http://127.0.0.1/v/fakeuni/
export REDIRECT_URL=/v/fakeuni/
export XDEBUG_MODE=coverage
chmod -R a+rwX /var/www/html/e2e-artifacts /var/www/html/tests/e2e/generated

wait_for_finish_button() {
	echo "[KeepOpen] Container und VNC bleiben offen. Zum Beenden im VNC-Fenster 'Testlauf beenden' klicken oder Ctrl+C drücken."
	while true; do
		if [ -f /tmp/vvz-e2e-finish ]; then
			echo "[KeepOpen] Beenden-Button gedrückt; Container wird beendet."
			break
		fi
		sleep 0.5
	done
}

generate_test_stats() {
	if [ -f /var/www/html/tests/e2e/test-stats.mjs ] && [ -f /var/www/html/e2e-artifacts/playwright-report.json ]; then
		node /var/www/html/tests/e2e/test-stats.mjs \
			--report=/var/www/html/e2e-artifacts/playwright-report.json \
			--groups=/var/www/html/tests/e2e/spec-groups.json \
			--out-dir=/var/www/html/e2e-artifacts || true
	fi
}

generate_coverage_reports() {
	node js-coverage-report.mjs \
		--dir="$E2E_JS_COVERAGE_DIR" \
		--summary=/var/www/html/e2e-artifacts/js-coverage-summary.md \
		--json=/var/www/html/e2e-artifacts/js-coverage.json || true
	php /var/www/html/tests/coverage/report.php \
		--dir="$VVZ_E2E_COVERAGE_DIR" \
		--js=/var/www/html/e2e-artifacts/js-coverage.json \
		--summary=/var/www/html/e2e-artifacts/e2e-php-coverage-summary.md \
		--html=/var/www/html/e2e-artifacts/e2e-php-html/index.html \
		--json=/var/www/html/e2e-artifacts/e2e-php-coverage.json || true
	if [ -f /var/www/html/e2e-artifacts/e2e-php-coverage-summary.md ]; then cat /var/www/html/e2e-artifacts/e2e-php-coverage-summary.md; fi
}

if [ "${E2E_HEADED:-0}" = "1" ]; then
	export DISPLAY=:99
	Xvfb :99 -screen 0 1600x1100x24 -nolisten tcp -ac >/tmp/xvfb.log 2>&1 &
	XVFB_PID=$!
	for i in $(seq 1 50); do
		if [ -S /tmp/.X11-unix/X99 ]; then break; fi
		sleep 0.2
	done
	sleep 0.5
	DISPLAY=:99 openbox >/tmp/openbox.log 2>&1 &
	x11vnc -display :99 -rfbport 5900 -localhost -forever -shared -nopw -noxdamage -quiet >/tmp/x11vnc.log 2>&1 &
	X11VNC_PID=$!
	VNC_WEB=""
	for cand in /usr/share/novnc /usr/share/novnc-pve /usr/share/javascript/novnc; do
		if [ -f "$cand/vnc.html" ]; then VNC_WEB="$cand"; break; fi
	done
	if [ -z "$VNC_WEB" ]; then
		VNC_WEB="$(find /usr/share -maxdepth 4 -type f -name vnc.html 2>/dev/null | head -1 | xargs -r dirname)"
	fi
	if [ -z "$VNC_WEB" ]; then
		echo "WARN: noVNC Web-Root nicht gefunden"
		VNC_WEB=/usr/share/novnc
	fi
	if [ -f /var/www/html/tests/e2e/vnc-control.html ]; then
		cp /var/www/html/tests/e2e/vnc-control.html "$VNC_WEB/vvz-control.html"
	fi
	websockify --web "$VNC_WEB" 0.0.0.0:6080 127.0.0.1:5900 >/tmp/websockify.log 2>&1 &
	WEBSOCKIFY_PID=$!
	rm -f /tmp/vvz-e2e-paused /tmp/vvz-e2e-finish /tmp/vvz-e2e-runner.pid /var/www/html/e2e-artifacts/progress.json /var/www/html/e2e-artifacts/live-progress.json
	node /var/www/html/tests/e2e/control-server.mjs >/tmp/vvz-control-server.log 2>&1 &
	CONTROL_SERVER_PID=$!
	for i in $(seq 1 20); do
		if curl -fsS http://127.0.0.1:${E2E_CONTROL_PORT:-6081}/state >/dev/null 2>&1; then break; fi
		sleep 0.2
	done
	BG_CHROME="$(find /root/.cache/ms-playwright /ms-playwright /opt/e2e -type f \( -name chrome -o -name chromium \) 2>/dev/null | head -1 || true)"
	if [ -n "$BG_CHROME" ]; then
		DISPLAY=:99 "$BG_CHROME" --user-data-dir=/tmp/vvz-e2e-bg-profile --no-sandbox --disable-setuid-sandbox --no-first-run --no-default-browser-check --disable-gpu --disable-dev-shm-usage --disable-session-crashed-bubble --hide-scrollbars --app="http://127.0.0.1:${E2E_CONTROL_PORT:-6081}/background" --window-position=0,0 --window-size=1600,1100 >/tmp/vvz-e2e-background.log 2>&1 &
	else
		echo "[VNC] Hintergrund-Browser nicht gefunden; Testfenster bleiben trotzdem schnell."
	fi
	VNC_URL="http://127.0.0.1:${E2E_HOST_VNC_PORT:-6080}/vvz-control.html?control_port=${E2E_HOST_CONTROL_PORT:-6081}"
	echo "Headed browser view: $VNC_URL (webroot $VNC_WEB)"
	for i in $(seq 1 30); do
		if curl -fsS http://127.0.0.1:6080/vnc.html >/dev/null 2>&1; then break; fi
		sleep 0.3
	done
	for i in $(seq 1 30); do
		if (exec 3<>/dev/tcp/127.0.0.1/5900) 2>/dev/null; then exec 3>&- 3<&-; break; fi
		sleep 0.3
	done
	if ! curl -fsS http://127.0.0.1:6080/vnc.html >/dev/null 2>&1; then
		echo "WARN: noVNC antwortet nicht"; tail -20 /tmp/websockify.log /tmp/x11vnc.log 2>/dev/null || true
	fi
	kill -0 "$XVFB_PID" 2>/dev/null || { echo "WARN: Xvfb beendet"; tail -20 /tmp/xvfb.log 2>/dev/null || true; }
	kill -0 "$X11VNC_PID" 2>/dev/null || { echo "WARN: x11vnc beendet"; tail -20 /tmp/x11vnc.log 2>/dev/null || true; }
	kill -0 "$WEBSOCKIFY_PID" 2>/dev/null || { echo "WARN: websockify beendet"; tail -20 /tmp/websockify.log 2>/dev/null || true; }
	RFB_BANNER="$(timeout 3 bash -c 'exec 3<>/dev/tcp/127.0.0.1/5900; dd bs=1 count=12 <&3 2>/dev/null' 2>/dev/null || true)"
	echo "VNC RFB-Banner: ${RFB_BANNER}"
	if [[ "$RFB_BANNER" != RFB* ]]; then
		echo "WARN: x11vnc liefert kein RFB-Banner"; tail -40 /tmp/x11vnc.log /tmp/openbox.log 2>/dev/null || true
	fi
	WS_STATUS="$(curl -s -i --max-time 3 -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' http://127.0.0.1:6080/websockify | head -1 | tr -d '\r' || true)"
	echo "VNC WebSocket: ${WS_STATUS}"
	if [[ "$WS_STATUS" != *"101"* ]]; then
		echo "WARN: websockify Handshake fehlgeschlagen"; tail -40 /tmp/websockify.log /tmp/x11vnc.log 2>/dev/null || true
	fi
	echo "VNC bereit. Verbinde dich jetzt mit $VNC_URL - Browser startet in ${E2E_START_DELAY:-5}s..."
	sleep "${E2E_START_DELAY:-5}"
fi

apache2-foreground >/tmp/apache.log 2>&1 &
for i in $(seq 1 60); do
	if curl -fsS http://127.0.0.1/startseite >/dev/null 2>&1; then break; fi
	sleep 1
done

cd /var/www/html/tests/e2e
PLAY_ARGS=("$@")
COMPLETE_LIST_FILE=/tmp/vvz-complete-specs.txt
: > "$COMPLETE_LIST_FILE"
if [ -f /var/www/html/tests/e2e/spec-groups.json ]; then
	node -e 'const fs=require("fs"); const j=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); for (const s of (j.complete||[])) console.log(String(s).replace(/^specs\//,""));' /var/www/html/tests/e2e/spec-groups.json > "$COMPLETE_LIST_FILE" 2>/dev/null || true
fi
is_complete_spec() {
	local rel="${1#specs/}"
	grep -Fxq "$rel" "$COMPLETE_LIST_FILE" 2>/dev/null
}
SELECTED_SPECS=()
HAS_SELECTION=0
if [ -n "${E2E_CHANGED_FILES_FILE:-}" ] && [ -f "$E2E_CHANGED_FILES_FILE" ]; then
	HAS_SELECTION=1
	SELECTED_LIST_FILE=/tmp/vvz-selected-specs.txt
	node select-tests.mjs --files="$E2E_CHANGED_FILES_FILE" > "$SELECTED_LIST_FILE"
	mapfile -t SELECTED_SPECS < "$SELECTED_LIST_FILE"
	if [ "${E2E_SCOPE:-all}" != "all" ] && [ "${#SELECTED_SPECS[@]}" -gt 0 ]; then
		FILTERED_SELECTED=()
		for spec in "${SELECTED_SPECS[@]}"; do
			if [[ "$spec" == specs/$E2E_SCOPE/* ]]; then FILTERED_SELECTED+=("$spec"); fi
		done
		SELECTED_SPECS=("${FILTERED_SELECTED[@]}")
	fi
	if [ "${#SELECTED_SPECS[@]}" -eq 0 ] && [ "${E2E_ONLY_FAILED:-0}" != "1" ]; then
		echo "[Changed] Keine relevanten Tests für die geänderten Dateien – nichts zu tun."
		exit 0
	fi
fi
if [ "${E2E_CONTINUE_FROM_FAILED:-0}" = "1" ]; then
	RESUME_FILE="${E2E_RESUME_FILE:-/var/www/html/e2e-artifacts/last-failed-test.json}"
	if [ ! -f "$RESUME_FILE" ]; then
		echo "FEHLER: Fortsetzungsdatei fehlt: $RESUME_FILE" >&2
		exit 2
	fi
	RESUME_SPEC="$(node -e 'const fs=require("fs"); const j=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); process.stdout.write(String(j.specFile||""));' "$RESUME_FILE")"
	RESUME_TITLE="$(node -e 'const fs=require("fs"); const j=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); process.stdout.write(String(j.title||""));' "$RESUME_FILE")"
	if [ -z "$RESUME_SPEC" ]; then
		echo "FEHLER: Fortsetzungsdatei enthält keine specFile: $RESUME_FILE" >&2
		exit 2
	fi
	RUN_ONLY_FAILED_DONE=0
	if [ "${E2E_ONLY_FAILED:-0}" = "1" ]; then
		GREP_PATTERN="$(node -e 'const fs=require("fs"); const j=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); const t=String(j.title||""); process.stdout.write(t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));' "$RESUME_FILE")"
		echo "[OnlyFailed] Führe nur fehlgeschlagenen Test aus: ${RESUME_SPEC} › ${RESUME_TITLE}"
		PLAY_ARGS+=("specs/$RESUME_SPEC" "--grep" "$GREP_PATTERN")
		RUN_ONLY_FAILED_DONE=1
	fi
	if [ "${RUN_ONLY_FAILED_DONE:-0}" != "1" ]; then
	case "${E2E_SCOPE:-all}" in
		backend) SPEC_ROOT="specs/backend" ;;
		frontend) SPEC_ROOT="specs/frontend" ;;
		*) SPEC_ROOT="specs" ;;
	esac
	if [ "$HAS_SELECTION" = "1" ] && [ "${#SELECTED_SPECS[@]}" -gt 0 ]; then
		ALL_SPECS=("${SELECTED_SPECS[@]}")
	else
		mapfile -t ALL_SPECS < <(find "$SPEC_ROOT" -type f -name '*.spec.js' | LC_ALL=C sort)
	fi
	RESUME_FILES=()
	FOUND=0
	for spec in "${ALL_SPECS[@]}"; do
		if [ "$FOUND" = "1" ] || [ "$spec" = "$SPEC_ROOT/$RESUME_SPEC" ] || [[ "$spec" == *"/$RESUME_SPEC" ]]; then
			FOUND=1
			RESUME_FILES+=("$spec")
		fi
	done
	if [ "${#RESUME_FILES[@]}" -eq 0 ]; then
		if [ "$HAS_SELECTION" = "1" ] && [ "${#SELECTED_SPECS[@]}" -gt 0 ]; then
			echo "[Changed] Letzter Fehler liegt außerhalb der relevanten Auswahl; starte relevante Tests von Anfang."
			RESUME_FILES=("${SELECTED_SPECS[@]}")
		else
			echo "FEHLER: Spec $RESUME_SPEC nicht im Bereich ${E2E_SCOPE:-all} gefunden." >&2
			exit 2
		fi
	fi
	if [ "${E2E_COMPLETE:-0}" != "1" ]; then
		FILTERED_RESUME=()
		SKIPPED_RESUME_COMPLETE=0
		for spec in "${RESUME_FILES[@]}"; do
			if is_complete_spec "$spec"; then
				SKIPPED_RESUME_COMPLETE=$((SKIPPED_RESUME_COMPLETE + 1))
				echo "[Complete] Übersprungen (mit --complete ausführen): $spec"
			else
				FILTERED_RESUME+=("$spec")
			fi
		done
		RESUME_FILES=("${FILTERED_RESUME[@]}")
		if [ "${#RESUME_FILES[@]}" -eq 0 ]; then
			echo "[Complete] Keine schnellen Folge-Specs mehr – zum Fortsetzen inkl. Complete-Specs --complete verwenden."
			exit 0
		fi
	fi
	echo "[Resume] Setze fort ab ${RESUME_SPEC} (${#RESUME_FILES[@]} Spec-Dateien, inkl. fehlgeschlagenem Test: ${RESUME_TITLE})"
	PLAY_ARGS+=("${RESUME_FILES[@]}")
	fi
fi
if [ "${E2E_CONTINUE_FROM_FAILED:-0}" != "1" ] && [ "$HAS_SELECTION" = "1" ] && [ "${#SELECTED_SPECS[@]}" -gt 0 ]; then
	if [ "${E2E_COMPLETE:-0}" != "1" ]; then
		FILTERED_SELECTED=()
		for spec in "${SELECTED_SPECS[@]}"; do
			if is_complete_spec "$spec"; then
				echo "[Complete] Übersprungen (mit --complete ausführen): $spec"
			else
				FILTERED_SELECTED+=("$spec")
			fi
		done
		SELECTED_SPECS=("${FILTERED_SELECTED[@]}")
	fi
	if [ "${#SELECTED_SPECS[@]}" -eq 0 ]; then
		echo "[Complete] Alle relevanten Specs sind als Complete markiert – mit --complete ausführen. Nichts zu tun."
		exit 0
	fi
	echo "[Changed] Führe ${#SELECTED_SPECS[@]} relevante Spec-Datei(en) aus."
	PLAY_ARGS+=("${SELECTED_SPECS[@]}")
fi
if [ "${E2E_CONTINUE_FROM_FAILED:-0}" != "1" ] && [ "$HAS_SELECTION" != "1" ]; then
	HAS_EXPLICIT_SPEC=0
	for arg in "${PLAY_ARGS[@]}"; do
		case "$arg" in
			specs/*|*/specs/*|*.spec.js|*.spec.ts|specs) HAS_EXPLICIT_SPEC=1 ;;
		esac
	done
	if [ "$HAS_EXPLICIT_SPEC" != "1" ]; then
		case "${E2E_SCOPE:-all}" in
			backend) SPEC_ROOT="specs/backend" ;;
			frontend) SPEC_ROOT="specs/frontend" ;;
			*) SPEC_ROOT="specs" ;;
		esac
		mapfile -t DEFAULT_SPECS < <(find "$SPEC_ROOT" -type f -name '*.spec.js' | LC_ALL=C sort)
		if [ "${E2E_COMPLETE:-0}" != "1" ]; then
			FILTERED_DEFAULT=()
			SKIPPED_COMPLETE=0
			for spec in "${DEFAULT_SPECS[@]}"; do
				if is_complete_spec "$spec"; then
					SKIPPED_COMPLETE=$((SKIPPED_COMPLETE + 1))
				else
					FILTERED_DEFAULT+=("$spec")
				fi
			done
			DEFAULT_SPECS=("${FILTERED_DEFAULT[@]}")
			echo "[Complete] ${SKIPPED_COMPLETE} langsame/Complete-Specs übersprungen (mit --complete ausführen)."
		fi
		if [ "${#DEFAULT_SPECS[@]}" -gt 0 ]; then
			echo "[Run] Standard-Suite: ${#DEFAULT_SPECS[@]} relativ schnelle Specs (Scope: ${E2E_SCOPE:-all})."
			PLAY_ARGS+=("${DEFAULT_SPECS[@]}")
		fi
	fi
fi
set +e
rm -f /tmp/vvz-e2e-runner.pid /tmp/vvz-e2e-paused /tmp/vvz-e2e-finish
setsid bash -c 'echo $$ > /tmp/vvz-e2e-runner.pid; exec /opt/e2e/node_modules/.bin/playwright test "$@"' _ "${PLAY_ARGS[@]}" &
RUNNER_PID=$!
wait "$RUNNER_PID"
STATUS=$?
set -e
generate_test_stats

if [ "$STATUS" -ne 0 ]; then
	echo "============================================================"
	echo "E2E FEHLGESCHLAGEN (Exit-Code $STATUS) - Testlauf sofort beendet."
	echo "Details stehen direkt oben in der Playwright-Ausgabe."
	echo "============================================================"
	if [ "${E2E_DEBUG_LOGS:-0}" = "1" ]; then
		echo "--- Apache log (tail, E2E_DEBUG_LOGS=1) ---"
		tail -100 /tmp/apache.log || true
		if [ "${E2E_HEADED:-0}" = "1" ]; then
			echo "--- VNC/TigerVNC logs ---"
			tail -40 /tmp/tigervnc.log /tmp/websockify.log 2>/dev/null || true
		fi
	elif [ -f /tmp/apache.log ] && grep -Eq '" 5[0-9][0-9] |PHP (Fatal|Parse) error|Uncaught ' /tmp/apache.log; then
		echo "--- Apache log (nur harte Serverfehler) ---"
		grep -E '" 5[0-9][0-9] |PHP (Fatal|Parse) error|Uncaught ' /tmp/apache.log | tail -30
	fi
	if [ -f /var/www/html/e2e-artifacts/last-failed-test.json ]; then
		FAILED_SPEC="$(node -e 'const fs=require("fs"); const j=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); process.stdout.write(String(j.specFile||""));' /var/www/html/e2e-artifacts/last-failed-test.json)"
		FAILED_TITLE="$(node -e 'const fs=require("fs"); const j=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); process.stdout.write(String(j.title||""));' /var/www/html/e2e-artifacts/last-failed-test.json)"
		echo "Nur den fehlgeschlagenen Test lokal erneut ausführen:"
		echo "  tests/e2e/run-docker.sh --headed --only-failed"
		echo "Ab dem fehlgeschlagenen Test fortsetzen:"
		echo "  tests/e2e/run-docker.sh --headed --continue_from_failed   (oder --resume)"
		echo "Fehlgeschlagener Test: ${FAILED_SPEC} › ${FAILED_TITLE}"
	fi
	if [ -f /var/www/html/e2e-artifacts/failure-logs/summary.log ]; then
		echo "Fehlerlogs: /var/www/html/e2e-artifacts/failure-logs/summary.log"
	fi
	if [ "${E2E_KEEP_OPEN:-0}" = "1" ]; then
		wait_for_finish_button
	fi
	exit "$STATUS"
fi

generate_coverage_reports

rm -f /var/www/html/e2e-artifacts/last-failed-test.json /var/www/html/e2e-artifacts/failure-screenshots/last-failed-test.json /var/www/html/e2e-artifacts/resume-db.sql

if [ "${E2E_HEADED:-0}" = "1" ]; then
	if [ "${E2E_KEEP_OPEN:-0}" = "1" ]; then
		wait_for_finish_button
	fi
	HOLD="${E2E_HOLD_SECONDS:-30}"
	if [ "$HOLD" != "0" ]; then
		echo "Headed browser bleibt noch ${HOLD}s unter http://localhost:${E2E_HOST_VNC_PORT:-6080}/vvz-control.html sichtbar..."
		sleep "$HOLD"
	fi
fi
exit "$STATUS"
