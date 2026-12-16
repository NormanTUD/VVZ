# VVZ E2E TODO

- [ ] ETA in `vvz-control.html` anzeigen (aus erledigten Tests, Restzeit, Durchschnitt) und im Progress-Reporter berechnen.

## Neu / gerade umgesetzt (noch im echten Lauf verifizieren)
- [ ] Einmalig neues Docker-Image bauen (Layout 2): Abhängigkeiten liegen unter `/opt/e2e`, App-Code wird live nach `/var/www/html` gemountet; danach kein Rebuild bei Code-/Teständerungen mehr nötig.
- [ ] `run-docker.sh`: automatischer einmaliger Rebuild nur bei fehlendem/veraltetem Image-Label; `--rebuild`/`--no-cache` für manuellen Build.
- [ ] Mounts prüfen: Repo → `/var/www/html`, `e2e-artifacts` → `/var/www/html/e2e-artifacts`, Entrypoint live gemountet.
- [ ] VNC `vvz-control.html`: Live-Bild sofort sichtbar, Maus/Tastatur bis „Steuerung aktivieren“ per `inert` gesperrt, keine Verbindungs-Neuerstellung.
- [ ] VNC-Fortschrittsanzeige: Tests erledigt/gesamt/offen + Progressbar + aktueller Test + ETA aus Durchschnittsdauer; Pause/Fortsetzen-Button.
- [ ] Pause-Steuerung: Control-Server auf Port 6081, `--headed` mappt Port, pausiert/fortsetzt die Playwright-Prozessgruppe per SIGSTOP/SIGCONT.
- [ ] `--keep-open`: Container/VNC nach Lauf offen halten.
- [ ] `--only-failed`: nur fehlgeschlagenen Test mit gespeicherter DB-Snapshot-Basis erneut ausführen; am Laufende klare Copy-Paste-Befehle ausgeben.
- [ ] `--continue_from_failed`: ab letztem erfolgreichen Test fortsetzen (Resume-Gate überspringt bereits erledigte Tests), Start-DB-Snapshot nach jedem bestandenen Test aktualisieren.
- [ ] Frischer normaler Lauf darf keinen alten DB-Snapshot wiederherstellen; erfolgreicher Gesamtlauf löscht Resume-Dateien.
- [ ] Adressleiste: `bringToFront()`/`window.focus()` in Global-Setup und Fixture verifizieren.

## Zu prüfen / nachzuholen
- [ ] Kompletten Backend-Lauf (`run-docker.sh --headed --backend`) bis Ende durchlaufen lassen.
- [ ] Kompletten Frontend-Lauf (`run-docker.sh --headed --frontend`) bis Ende durchlaufen lassen.
- [ ] Gesamtlauf (`run-docker.sh --headed`) mit Backend vor Frontend.
- [ ] Nach jedem Fehler: Ursache unterscheiden Test-Harness vs. echter App-Bug; App-Bugs sauber fixen.
- [ ] Prüfen, dass Startmeldungen (Demo-Institut-Studiengänge, fehlende Bereiche/Typen/Module usw.) nicht mehr erscheinen (`00-ready-seed.spec.js`).
- [ ] `00b-input-types.spec.js`: FAQ/API/Accounts/Settings-Fälle bis Ende verifizieren.
- [ ] `00c` Checkboxen, `00d` Selects/Accounts, `00e` Studiengang/Modul, `00f` SQLi, `00g` Edge/Fuzz, `00h` Random-Bits/APIs laufen lassen.
- [ ] `02-admin-crud`, `02b-navigation`, `03-real-data` (echte Veranstaltung anlegen/bearbeiten), `04-consistency` verifizieren.
- [ ] Frontend: `10-public-features`, `11-test-mode-js`, `12-navigation`, `13-filter-sqli`, `14-security`, `15-edge-filter-fuzz`, `16-consistency`.
- [ ] SQLi-Varianten inkl. doppelter Anführungszeichen, UNION, Kommentare, Backslash; XSS/Path-Traversal/Verzeichnisschutz prüfen.
- [ ] Random-Bits-Tests mit echten `crypto.randomBytes`: Formulare + `search.php` + `api.php` + `ical.php` + `submit.php`.
- [ ] Coverage: PHP-Coverage + Browser-JS-Coverage + Seitenaufruf-Log (`page-visits.log`) in Summary/HTML/JSON; auch bei Fehlschlag Reports erzeugen.
- [ ] CI-Workflow: E2E-Artefakte inkl. `failure-screenshots`, JS-Coverage-Merge in Hauptreport, Fehler-Screenshot-Upload.
- [ ] Fehler-Screenshot + letzter Teststand werden in `e2e-artifacts/failure-screenshots/` bzw. `last-failed-test.json` gespeichert.
- [ ] Sicherstellen, dass `e2e-artifacts/` durch `.gitignore` ignoriert bleibt.

## Behobene App-Bugs (Stichprobe, beim Lauf bestätigen)
- [x] `create_title()`/`create_language()`/`create_fach()`/`create_pruefungsamt()`/`create_pruefung_zeitraum()` brachen bei fehlgeschlagener Validierung nicht ab.
- [x] Fächer-Handler `create_fach` vs. `create_pruefungsnummer_fach`.
- [x] Autosubmit-Doppel-POST beim Klick auf Speichern (`data/autosubmit.js`).
