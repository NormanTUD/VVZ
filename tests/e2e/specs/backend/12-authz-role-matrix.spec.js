const crypto = require('crypto');
const { test, expect } = require('../../fixtures');
const { pages, meta, byFile, assertNoPhpFailure, dbQuery, dbLookup } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';

function sqlStr(value) {
	return "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

test.describe('Autorisierungs-Angriffsmatrix: eingeschränkte Rolle auf allen Admin-Seiten', () => {
	test('Rolle mit nur einer Seite darf nur diese Seite sehen/bearbeiten; alle anderen Seiten und POSTs bleiben gesperrt', async ({ browser }) => {
		test.setTimeout(900000);
		const stamp = Date.now().toString(36);
		const roleName = `E2E Limited ${stamp}`;
		const userName = `e2e_limited_${stamp}`;
		const allowedFile = 'gebaeude.php';
		const allowedPageId = byFile[allowedFile];
		expect(allowedPageId, 'gebaeude.php Seite fehlt in pages.json').toBeGreaterThan(0);
		const salt = 'e2esalt';
		const hash = crypto.createHash('sha256').update('test' + salt).digest('hex');
		const markerUnauth = `E2E Authz Blocked ${stamp}`;
		const markerAllowed = `E2E Authz Allowed ${stamp}`;
		let roleId = null;
		let userId = null;
		const cleanup = async () => {
			try {
				if (userId) try { await dbQuery(`DELETE FROM session_ids WHERE user_id = ${Number(userId)}`); } catch (e) {}
				if (userId) try { await dbQuery(`DELETE FROM role_to_user WHERE user_id = ${Number(userId)}`); } catch (e) {}
				if (roleId) try { await dbQuery(`DELETE FROM role_to_page WHERE role_id = ${Number(roleId)}`); } catch (e) {}
				if (userId) try { await dbQuery(`DELETE FROM users WHERE id = ${Number(userId)}`); } catch (e) {}
				if (roleId) try { await dbQuery(`DELETE FROM role WHERE id = ${Number(roleId)}`); } catch (e) {}
			} finally {
				try { await dbQuery(`DELETE FROM gebaeude WHERE name IN (${sqlStr(markerUnauth)}, ${sqlStr(markerAllowed)})`); } catch (e) {}
			}
		};
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const p = await ctx.newPage();
		try {
			await dbQuery(`INSERT INTO role (name, beschreibung) VALUES (${sqlStr(roleName)}, ${sqlStr('E2E nur Gebäude')})`);
			const roleRows = await dbLookup('role', { name: roleName });
			expect(roleRows.length, 'Testrolle nicht angelegt').toBe(1);
			roleId = roleRows[0].id;
			await dbQuery(`INSERT INTO role_to_page (role_id, page_id) VALUES (${Number(roleId)}, ${Number(allowedPageId)})`);
			await dbQuery(`INSERT INTO users (username, password_sha256, salt, dozent_id, institut_id, enabled, barrierefrei, accepted_public_data) VALUES (${sqlStr(userName)}, ${sqlStr(hash)}, ${sqlStr(salt)}, NULL, 1, '1', '1', '1')`);
			const userRows = await dbLookup('users', { username: userName });
			expect(userRows.length, 'Testbenutzer nicht angelegt').toBe(1);
			userId = userRows[0].id;
			await dbQuery(`INSERT INTO role_to_user (role_id, user_id) VALUES (${Number(roleId)}, ${Number(userId)})`);

			await p.goto('admin', { waitUntil: 'domcontentloaded' });
			await p.locator('input[name="username"]').fill(userName);
			await p.locator('input[name="password"]').fill('test');
			await Promise.all([
				p.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				p.locator('input[type="submit"][value="Anmelden"]').click()
			]);
			await p.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(p, null, { allowAlerts: true });
			expect(await p.locator('a[href="logout.php"]').count(), 'Limited-User konnte nicht einloggen').toBeGreaterThan(0);

			for (const pageInfo of pages) {
				const resp = await p.goto(`admin?page=${pageInfo.id}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				await assertNoPhpFailure(p, resp, { allowAlerts: true });
				const controls = await p.locator('input[name^="create_"], input[name^="update_"], input[name="delete"], input[name^="delete_"]').count();
				if (pageInfo.file === allowedFile) {
					expect(controls, `Erlaubte Seite ${pageInfo.file} zeigt keine Bearbeitungsfelder`).toBeGreaterThan(0);
				} else {
					expect(controls, `Nicht erlaubte Seite ${pageInfo.file} leakt Admin-Formularfelder`).toBe(0);
				}
			}

			const req = ctx.request;
			const blockedResp = await req.post(`admin?page=${byFile['faq.php']}`, {
				form: { create_faq: 'faq_update', frage: markerUnauth, antwort: 'blocked', wie_oft_gestellt: '1' },
				failOnStatusCode: false
			});
			const blockedBody = await blockedResp.text();
			expect(blockedResp.status(), 'POST auf gesperrte Seite: HTTP-Status').toBeLessThan(500);
			expect(blockedBody, 'POST auf gesperrte Seite: PHP/SQL-Fehler').not.toMatch(/Fatal error|Warning:|Undefined array|mysqli_sql_exception|SQL syntax/i);
			expect((await dbLookup('faq', { frage: markerUnauth })).length, 'Limited-Rolle konnte FAQ trotz fehlender Rechte anlegen').toBe(0);

			const allowedResp = await req.post(`admin?page=${allowedPageId}`, {
				form: { create_gebaeude: '1', new_gebaeude_name: markerAllowed, new_abkuerzung: `L${stamp.slice(-6).toUpperCase()}` },
				failOnStatusCode: false
			});
			const allowedBody = await allowedResp.text();
			expect(allowedResp.status(), 'POST auf erlaubte Seite: HTTP-Status').toBeLessThan(500);
			expect(allowedBody, 'POST auf erlaubte Seite: PHP/SQL-Fehler').not.toMatch(/Fatal error|Warning:|Undefined array|mysqli_sql_exception|SQL syntax/i);
			expect((await dbLookup('gebaeude', { name: markerAllowed })).length, 'Erlaubte Rolle konnte Gebäude nicht anlegen').toBe(1);
		} finally {
			await ctx.close();
			await cleanup();
		}
	});
});
