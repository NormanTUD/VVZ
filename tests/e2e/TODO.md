# VVZ E2E TODO

## Offen (muss noch im echten Docker-/Browser-Lauf verifiziert/abgeschlossen werden)
- [ ] Kompletten Backend-Lauf ausführen: `tests/e2e/run-docker.sh --headed --backend` (bis alle Backend-Specs grün sind).
- [ ] Kompletten Frontend-Lauf ausführen: `tests/e2e/run-docker.sh --headed --frontend`.
- [ ] Gesamtlauf ausführen: `tests/e2e/run-docker.sh --headed` (Backend zuerst, danach Frontend).
- [ ] Bei jedem weiteren Fehlschlag Ursache trennen: Test-Harness vs. echter App-Bug; App-Bugs sauber in Produktion beheben.
- [ ] VNC/Control im echten Fenster prüfen: Live-Bild sofort sichtbar, Maus/Tastatur bis Klick auf „Steuerung aktivieren“, Fortschritt + ETA, Pause/Fortsetzen, Verbindung bleibt erhalten.
- [ ] `--keep-open` im echten Lauf prüfen.
- [ ] `--only-failed` und `--continue_from_failed` mit echtem Fehlerlauf prüfen (Snapshot-Zeitpunkt, übersprungene Tests, Befehlsausgabe am Ende).
- [ ] Coverage-Statistik im echten Lauf prüfen: PHP + Browser-JS + Seitenaufrufe, Reports auch bei Fehlschlag, HTML/JSON/Markdown.
- [ ] CI-Workflow prüfen: E2E-Artefakte, Failure-Screenshots, JS-Coverage-Merge in Hauptreport.
- [x] CI-Reihenfolge: E2E-Job hängt jetzt an `needs: [test]`, schnelle PHP-Tests laufen zuerst.

## Umgesetzt (Code vorhanden; im nächsten Lauf bestätigen)
- [x] Docker-Layout 2: Abhängigkeiten unter `/opt/e2e`, App-Code/Entrypoint/Artefakte live gemountet, kein Rebuild bei Codeänderungen; Auto-Build bei fehlendem/veraltetem Image-Label, `--rebuild`/`--no-cache`.
- [x] VNC `vvz-control.html`: Live-Ansicht sofort, `inert` bis Bestätigung, keine Verbindungs-Neuerstellung.
- [x] VNC-Fortschritt: erledigt/gesamt/offen, Progressbar, aktueller Test, ETA aus Durchschnittsdauer; Pause/Fortsetzen-Button.
- [x] Control-Server Port 6081 + SIGSTOP/SIGCONT der Playwright-Prozessgruppe.
- [x] `--scope`-Schalter `--backend` / `--frontend` / alle; Reihenfolge Backend vor Frontend.
- [x] `--continue_from_failed` mit Resume-Gate (überspringt erledigte Tests), DB-Snapshot nach jedem bestandenen Test, Start-Snapshot; normaler Lauf stellt nichts wieder her.
- [x] `--only-failed` + Copy-Paste-Befehle am Fehlerende; Resume-Dateien werden bei erfolgreichem Gesamtlauf gelöscht.
- [x] Fehler-Screenshot + Metadaten/HTML + `last-failed-test.json` in `e2e-artifacts/failure-screenshots/`.
- [x] Adressleiste: Seite wird per `bringToFront()`/`window.focus()` fokussiert.
- [x] Versions-/Startdaten: Demo-Institut-Studiengang, Modul, Bereich, Veranstaltungstyp, Prüfungstyp, Zeitraum automatisch geseedet; `00-ready-seed.spec.js`.
- [x] Coverage: PHP-Coverage + Browser-JS-Coverage + `page-visits.log`, Merge in Hauptreport, Report auch bei Fehlschlag.
- [x] Random-Bits/Fuzz/SQLi/XSS/Sicherheits-/Konsistenztests sowie echte Veranstaltungsanlage über Admin-UI.
- [x] App-Fixes: Validierungsabbrüche in `create_title`/`create_language`/`create_fach`/`create_pruefungsamt`/`create_pruefung_zeitraum`/`create_api`; Fächer-Handler; Autosubmit-Doppel-POST.
- [x] Test-Fixes: FAQ-Leerfall, API-Leerfall, Accounts wählt freien Dozenten (keine Dozent-Account-Warnung), XSS-DOM-Prüfung, Random-Byte-Längen, ETA, Autosubmit im E2E-Modus unterdrücken.
- [x] CSV-Importe (`gebaeude.php`, `bereiche.php`) mit leer/kaputt/SQLi/XSS/riesigen Daten; große Textareas (`edit_page_info.php`) mit Reload/DB/Restore.
- [x] Zusätzliche Sicherheitsprüfungen: Path-Traversal, API-Datenleck bei ungültigem Auth-Code, SQL-Wildcard-Escaping, CSV-Injection/XSS.
- [x] Weitere App-Fixes: `create_stundenplan()` normalisiert skalare `veranstaltung`-Parameter (verhindert TypeError bei `startseite?veranstaltung=...`); Verzeichnislisting per `.htaccess` (`Options -Indexes`) deaktiviert.

## Zuletzt offen gewordene Test-Fixes (noch Lauf abwarten)
- [ ] Accounts-Test mit freiem Dozenten (`00b`, `00d`) im nächsten Lauf bestätigen.
- [ ] Restliche Specs `00c`–`00h`, `02`, `02b`, `03`, `04` sowie `10`–`16` erstmals vollständig durchlaufen lassen.
