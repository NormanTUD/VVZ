const crypto = require('crypto');
const { test, expect } = require('../../fixtures');
const { pages, meta, assertNoPhpFailure, dbQuery, dbLookup, progressLogger } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';
const STANDARD_ROLES = [
	'Administrator',
	'Dozent',
	'Dozent, Raumplanung',
	'Superdozent',
	'Verwalter',
	'Studienverwalter',
	'Raumplanungsverwalter'
];
const BAD = /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|Call to undefined|mysqli_sql_exception|Undefined (array key|variable|property|index)|Trying to access array offset on|Cannot access offset|Attempt to read property|SQL syntax|Stack trace:|#0 \/|\/var\/www\//i;

function sqlStr(value) {
	return "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

test.describe('Rechte-Matrix aller Benutzergruppen im Browser', () => {
	test('jede Standard-Rolle sieht exakt ihre erlaubten Admin-Seiten und keine fremden Daten/Formulare', async ({ page }) => {
		test.setTimeout(1800000);
		const stamp = Date.now().toString(36);
		const password = 'test';
		const salt = `rolesalt_${stamp}`;
		const hash = crypto.createHash('sha256').update(password + salt).digest('hex');
		const createdUserIds = [];
		const roles = [];
		for (const name of STANDARD_ROLES) {
			const rows = await dbLookup('role', { name });
			if (!rows.length) continue;
			const role = rows[0];
			const username = `e2e_roles_${Number(role.id)}_${stamp}`;
			await dbQuery(`INSERT INTO users (username, password_sha256, salt, dozent_id, institut_id, enabled, barrierefrei, accepted_public_data) VALUES (${sqlStr(username)}, ${sqlStr(hash)}, ${sqlStr(salt)}, NULL, ${Number(meta.fake.instituteId)}, '1', '1', '0')`);
			const userRows = await dbLookup('users', { username });
			expect(userRows.length, `Testbenutzer für Rolle ${name} nicht angelegt`).toBe(1);
			const userId = Number(userRows[0].id);
			createdUserIds.push(userId);
			await dbQuery(`INSERT INTO role_to_user (role_id, user_id) VALUES (${Number(role.id)}, ${Number(userId)})`);
			const pageRows = await dbQuery(`SELECT page_id FROM role_to_page WHERE role_id = ${Number(role.id)}`);
			roles.push({
				id: Number(role.id),
				name,
				username,
				allowed: new Set(pageRows.map((r) => Number(r.page_id)))
			});
		}
		expect(roles.length, 'Keine Standard-Rollen gefunden').toBeGreaterThan(0);

		const totalSteps = roles.reduce((n, role) => n + pages.length, 0);
		const progress = progressLogger('Rechte-Matrix aller Rollen', totalSteps, Math.max(1, Math.ceil(totalSteps / 40)));
		let step = 0;
		const cleanup = async () => {
			for (const id of createdUserIds) {
				for (const sql of [
					`DELETE FROM session_ids WHERE user_id = ${Number(id)}`,
					`DELETE FROM role_to_user WHERE user_id = ${Number(id)}`,
					`DELETE FROM users WHERE id = ${Number(id)}`
				]) { try { await dbQuery(sql); } catch (e) {} }
			}
		};

		try {
			await page.goto('logout.php', { waitUntil: 'domcontentloaded' });
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			const req = page.context().request;
			for (const role of roles) {
				await page.goto('admin', { waitUntil: 'domcontentloaded' });
				await page.locator('input[name="username"]').fill(role.username);
				await page.locator('input[name="password"]').fill(password);
				await Promise.all([
					page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
					page.locator('input[type="submit"][value="Anmelden"]').click()
				]);
				await page.waitForLoadState('domcontentloaded').catch(() => {});
				await assertNoPhpFailure(page, null, { allowAlerts: true });
				const privacy = page.locator('form:has(input[name="sdsg_einverstanden"])').first();
				expect(await privacy.count(), `Rolle ${role.name}: Einwilligungsformular beim ersten Login fehlt`).toBeGreaterThan(0);
				await privacy.locator('input[name="sdsg_einverstanden"]').check();
				await Promise.all([
					page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
					privacy.locator('input[type="submit"][value="Akzeptieren"]').click()
				]);
				await page.waitForLoadState('domcontentloaded').catch(() => {});
				await assertNoPhpFailure(page, null, { allowAlerts: true });
				expect(await page.locator('a[href="logout.php"]').count(), `Login als Rolle ${role.name} fehlgeschlagen`).toBeGreaterThan(0);

				for (const p of pages) {
					step++;
					const allowed = role.allowed.has(Number(p.id));
					progress(step, `Rolle „${role.name}“ · Seite „${p.name}“ (${p.file}) · erwartet: ${allowed ? 'erlaubt' : 'gesperrt'}`);
					const resp = await page.goto(`admin?page=${Number(p.id)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
					const body = await resp.text();
					expect(resp.status(), `${role.name} / ${p.file}: HTTP-Status`).toBeLessThan(500);
					expect(body, `${role.name} / ${p.file}: PHP-/SQL-/Stack-Fehler`).not.toMatch(BAD);
					await assertNoPhpFailure(page, resp, { allowAlerts: true });
					const text = await page.locator('body').innerText();
					const title = await page.title();
					const denied = /Sie haben kein Recht, auf diese Seite zuzugreifen|Kein Zugriff auf diese Seite/i.test(`${title}\n${text}`);
					if (allowed) {
						expect(denied, `${role.name}: erlaubte Seite ${p.file} zeigt Kein-Zugriff-Meldung`).toBe(false);
					} else {
						expect(denied, `${role.name}: gesperrte Seite ${p.file} wurde angezeigt`).toBe(true);
						const leakedControls = await page.locator('input[name^="create_"], input[name^="update_"], input[name="delete"], input[name^="delete_"]').count();
						expect(leakedControls, `${role.name}: gesperrte Seite ${p.file} leakt Formularfelder`).toBe(0);
						const name = String(p.name || '').trim();
						if (name) {
							const searchResp = await req.get(`search.php?term=${encodeURIComponent(name)}`, { failOnStatusCode: false, maxRedirects: 5 });
							const searchBody = await searchResp.text();
							expect(searchResp.status(), `${role.name}: Suche nach ${p.name}: HTTP-Status`).toBeLessThan(500);
							expect(searchBody, `${role.name}: Suche nach ${p.name}: PHP-/SQL-Fehler`).not.toMatch(BAD);
							expect(searchBody, `${role.name}: Suche leakt gesperrte Seite ${p.file} (#${p.id})`).not.toContain(`goto_page=admin?page=${Number(p.id)}`);
						}
					}
				}

				await page.goto('logout.php', { waitUntil: 'domcontentloaded' });
				await page.waitForLoadState('domcontentloaded').catch(() => {});
			}
		} finally {
			await cleanup();
		}
	});
});
