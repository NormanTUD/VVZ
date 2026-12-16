const { test, expect } = require('../../fixtures');
const { gotoAdminPage, assertNoPhpFailure, dbQuery } = require('../../helpers');

test.describe('Backend: Startdaten vollständig (keine fehlenden Stammdaten-Meldungen)', () => {
	test('Admin-Startseite zeigt keine "fehlt/noch keine"-Meldungen und alle Basisdaten existieren', async ({ page }) => {
		await gotoAdminPage(page, 'welcome.php');
		const text = await page.locator('body').innerText().catch(() => '');
		expect(text, `Startmeldung über fehlende Daten auf Admin-Seite:\n${text.slice(0, 1500)}`).not.toMatch(/sind noch keine Studiengänge vorhanden|Es sind keine .* vorhanden|Es sind keine Module vorhanden|Es sind keine Gebäude vorhanden|Es sind keine Prüfungsnummern vorhanden|Es sind keine Bereiche vorhanden/i);
		const counts = await dbQuery(`
			SELECT
				(SELECT COUNT(*) FROM studiengang s JOIN users u ON u.id = 1 AND s.institut_id = u.institut_id) AS admin_studiengaenge,
				(SELECT COUNT(*) FROM studiengang) AS studiengaenge,
				(SELECT COUNT(*) FROM modul) AS module,
				(SELECT COUNT(*) FROM veranstaltungstyp) AS veranstaltungstypen,
				(SELECT COUNT(*) FROM pruefungstyp) AS pruefungstypen,
				(SELECT COUNT(*) FROM bereich) AS bereiche,
				(SELECT COUNT(*) FROM gebaeude) AS gebaeude,
				(SELECT COUNT(*) FROM pruefungsnummer) AS pruefungsnummern,
				(SELECT COUNT(*) FROM pruefung_zeitraum) AS zeitraeume
		`);
		expect(counts.length).toBe(1);
		const c = counts[0];
		for (const key of ['admin_studiengaenge', 'studiengaenge', 'module', 'veranstaltungstypen', 'pruefungstypen', 'bereiche', 'gebaeude', 'pruefungsnummern', 'zeitraeume']) {
			expect(Number(c[key]), `Basisdaten fehlen: ${key} = ${c[key]}`).toBeGreaterThan(0);
		}
		await assertNoPhpFailure(page);
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log('[seed-ready] Alle Basisdaten vorhanden:', JSON.stringify(c));
	});
});
