const { test, expect } = require('../../fixtures');
const { meta, byFile, assertNoPhpFailure, dbQuery, dbLookup, selectUnusedDozent, progressLogger } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';

function sqlStr(value) {
	return "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

async function submitAndWait(page, locator) {
	await Promise.all([
		page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
		locator.click()
	]);
	await page.waitForLoadState('domcontentloaded').catch(() => {});
}

test.describe('Live-Rechtemanagement: Admin erstellt eingeschränkten Account und prüft Sperren im Browser', () => {
	test('neuer Account mit nur einem Seitenrecht sieht keine fremden Admin-Seiten und erhält keine fremden Daten', async ({ page }) => {
		test.setTimeout(300000);
		const stamp = Date.now().toString(36);
		const roleName = `E2E Live Rechte ${stamp}`;
		const username = `e2e_live_${stamp}`;
		const password = 'LiveTest!12345';
		const allowedFile = 'gebaeude.php';
		const forbiddenFiles = ['accounts.php', 'faq.php', 'veranstaltungen.php', 'roles.php'];
		const marker = `E2E Live Blocked ${stamp}`;
		let roleId = null;
		let userId = null;
		const steps = 12;
		const progress = progressLogger('Live-Rechte-Demo', steps, 1);
		let step = 0;
		const next = (detail) => { step++; progress(step, detail); };

		const cleanup = async () => {
			try { await dbQuery(`DELETE FROM faq WHERE frage = ${sqlStr(marker)}`); } catch (e) {}
			if (userId) {
				for (const sql of [
					`DELETE FROM session_ids WHERE user_id = ${Number(userId)}`,
					`DELETE FROM role_to_user WHERE user_id = ${Number(userId)}`,
					`DELETE FROM users WHERE id = ${Number(userId)}`
				]) { try { await dbQuery(sql); } catch (e) {} }
			}
			if (roleId) {
				for (const sql of [
					`DELETE FROM role_to_page WHERE role_id = ${Number(roleId)}`,
					`DELETE FROM role WHERE id = ${Number(roleId)}`
				]) { try { await dbQuery(sql); } catch (e) {} }
			}
		};

		try {
			next(`Admin öffnet Rollenverwaltung und legt Rolle „${roleName}“ mit nur „Gebäude“ an`);
			await page.goto(`admin?page=${byFile['roles.php']}`, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page);
			const roleForm = page.locator('tr:has(input[name="neue_rolle"]):not(:has(input[name="id"]))').last();
			await roleForm.locator('input[name="neue_rolle"]').fill(roleName);
			await roleForm.locator('input[name="beschreibung"]').fill('Live-Rechte-Demo: nur Gebäude');
			await roleForm.locator(`input[name="page[]"][value="${Number(byFile[allowedFile])}"]`).check();
			await submitAndWait(page, roleForm.locator('input[type="submit"]').first());
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			const roleRows = await dbLookup('role', { name: roleName });
			expect(roleRows.length, 'Live-Rolle wurde nicht angelegt').toBe(1);
			roleId = Number(roleRows[0].id);

			next(`Admin legt in „Accounts“ den Benutzer „${username}“ mit der neuen Rolle an`);
			await page.goto(`admin?page=${byFile['accounts.php']}`, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page);
			const userForm = page.locator('tr:has(input[name="new_user"])').last();
			await userForm.locator('input[name="name"]').fill(username);
			await userForm.locator('input[name="password"]').fill(password);
			await userForm.locator('select[name="role"]').selectOption(String(roleId));
			await selectUnusedDozent(page, userForm);
			const instSel = userForm.locator('select[name="institut"]');
			if (await instSel.count()) {
				const opts = await instSel.locator('option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
				if (opts.length) await instSel.selectOption(opts[0]);
			}
			await submitAndWait(page, userForm.locator('input[type="submit"][value="Speichern"]').first());
			await assertNoPhpFailure(page, null, { allowAlertRegex: 'Der Dozent hatte bereits einen Account\\.' });
			const userRows = await dbLookup('users', { username });
			expect(userRows.length, 'Live-Benutzer wurde nicht angelegt').toBe(1);
			userId = Number(userRows[0].id);

			next('Admin meldet sich ab');
			await page.goto('logout.php', { waitUntil: 'domcontentloaded' });
			await page.waitForLoadState('domcontentloaded').catch(() => {});

			next(`Neuer Benutzer „${username}“ meldet sich im Browser an`);
			await page.goto('admin', { waitUntil: 'domcontentloaded' });
			await page.locator('input[name="username"]').fill(username);
			await page.locator('input[name="password"]').fill(password);
			await submitAndWait(page, page.locator('input[type="submit"][value="Anmelden"]').first());
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			const privacy = page.locator('form:has(input[name="sdsg_einverstanden"])').first();
			expect(await privacy.count(), 'Neuer Benutzer muss beim ersten Login die Datenschutz-Einwilligung ankreuzeln').toBeGreaterThan(0);
			await privacy.locator('input[name="sdsg_einverstanden"]').check();
			await submitAndWait(page, privacy.locator('input[type="submit"][value="Akzeptieren"]').first());
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			expect(await page.locator('a[href="logout.php"]').count(), 'Eingeschränkter Benutzer konnte sich nicht anmelden').toBeGreaterThan(0);

			next(`Erlaubte Seite „${allowedFile}“ öffnen und Bearbeitungsfelder prüfen`);
			const allowedResp = await page.goto(`admin?page=${byFile[allowedFile]}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, allowedResp, { allowAlerts: true });
			const allowedText = await page.locator('body').innerText();
			expect(allowedText, `Erlaubte Seite ${allowedFile} zeigt keine Freigabe`).not.toMatch(/kein Recht|Berechtigung/i);
			expect(await page.locator('input[name^="create_"], input[name^="update_"], input[name="delete"], input[name^="delete_"]').count(), 'Erlaubte Seite zeigt keine Bearbeitungsfelder').toBeGreaterThan(0);

			for (const file of forbiddenFiles) {
				next(`Gesperrte Seite „${file}“ direkt im Browser aufrufen`);
				const resp = await page.goto(`admin?page=${byFile[file]}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				await assertNoPhpFailure(page, resp, { allowAlerts: true });
				const text = await page.locator('body').innerText();
				expect(text, `Gesperrte Seite ${file} wurde angezeigt`).toMatch(/kein Recht|Berechtigung/i);
				expect(await page.locator('input[name^="create_"], input[name^="update_"], input[name="delete"], input[name^="delete_"]').count(), `Gesperrte Seite ${file} leakt Formularfelder`).toBe(0);
			}

			next('Verbotenen POST auf FAQ im Browser-Kontext versuchen');
			const postResult = await page.evaluate(async ({ faqPageId, marker }) => {
				const body = new URLSearchParams({ create_faq: 'faq_update', frage: marker, antwort: 'blocked', wie_oft_gestellt: '1' });
				const res = await fetch(`admin?page=${faqPageId}`, {
					method: 'POST',
					headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
					body
				});
				return { status: res.status, text: await res.text() };
			}, { faqPageId: Number(byFile['faq.php']), marker });
			expect(postResult.status, 'Verbotener POST: HTTP-Status').toBeLessThan(500);
			expect(postResult.text, 'Verbotener POST: PHP-/SQL-Fehler').not.toMatch(/Fatal error|Warning:|mysqli_sql_exception|Stack trace/i);
			expect((await dbLookup('faq', { frage: marker })).length, 'Eingeschränkter Benutzer konnte FAQ-Datensatz anlegen').toBe(0);

			next('Admin-Suche nach verbotener Seite darf keinen Admin-Link leaken');
			const searchResult = await page.evaluate(async () => {
				const res = await fetch('search.php?term=Accounts');
				return { status: res.status, text: await res.text() };
			});
			expect(searchResult.status, 'Suche: HTTP-Status').toBeLessThan(500);
			expect(searchResult.text, 'Suche leakt Admin-Seitenlink').not.toContain(`goto_page=admin?page=${Number(byFile['accounts.php'])}`);

			next('Live-Rechte-Demo erfolgreich abgeschlossen');
		} finally {
			await cleanup();
		}
	});
});
