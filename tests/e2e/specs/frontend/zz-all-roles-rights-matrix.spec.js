const crypto = require('crypto');
const { test, expect } = require('../../fixtures');
const { pages, meta, byFile, assertNoPhpFailure, dbQuery, dbLookup, progressLogger, selectUnusedDozent } = require('../../helpers');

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
	for (const roleName of STANDARD_ROLES) {
		test(`jede Standard-Rolle sieht exakt ihre erlaubten Admin-Seiten und keine fremden Daten/Formulare: ${roleName}`, async ({ browser }) => {
			test.setTimeout(600000);
			const stamp = Date.now().toString(36);
			const safeRole = roleName.replace(/[^A-Za-z0-9]+/g, '_');
			const password = 'test';
			const salt = `rolesalt_${stamp}_${safeRole}`;
			const hash = crypto.createHash('sha256').update(password + salt).digest('hex');
			const username = `e2e_roles_${safeRole}_${stamp}`.slice(0, 80);
			const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
			const page = await ctx.newPage();
			let userId = null;
			let roleId = null;
			const cleanup = async () => {
				if (userId) {
					for (const sql of [
						`DELETE FROM session_ids WHERE user_id = ${Number(userId)}`,
						`DELETE FROM role_to_user WHERE user_id = ${Number(userId)}`,
						`DELETE FROM users WHERE id = ${Number(userId)}`
					]) { try { await dbQuery(sql); } catch (e) {} }
				}
			};
			try {
				const roleRows = await dbLookup('role', { name: roleName });
				expect(roleRows.length, `Standard-Rolle ${roleName} fehlt`).toBe(1);
				const role = roleRows[0];
				roleId = Number(role.id);
				await dbQuery(`INSERT INTO users (username, password_sha256, salt, dozent_id, institut_id, enabled, barrierefrei, accepted_public_data) VALUES (${sqlStr(username)}, ${sqlStr(hash)}, ${sqlStr(salt)}, NULL, ${Number(meta.fake.instituteId)}, '1', '1', '0')`);
				const userRows = await dbLookup('users', { username });
				expect(userRows.length, `Testbenutzer für Rolle ${roleName} nicht angelegt`).toBe(1);
				userId = Number(userRows[0].id);
				await dbQuery(`INSERT INTO role_to_user (role_id, user_id) VALUES (${Number(roleId)}, ${Number(userId)})`);
				const pageRows = await dbQuery(`SELECT page_id FROM role_to_page WHERE role_id = ${Number(roleId)}`);
				const allowed = new Set(pageRows.map((r) => Number(r.page_id)));
				const deniedPages = pages.filter((p) => !allowed.has(Number(p.id)));

				const totalSteps = pages.length;
				const progress = progressLogger(`Rechte-Matrix „${roleName}“`, totalSteps, Math.max(1, Math.ceil(totalSteps / 10)));
				let step = 0;

				await page.goto('admin', { waitUntil: 'domcontentloaded' });
				await page.locator('input[name="username"]').fill(username);
				await page.locator('input[name="password"]').fill(password);
				await Promise.all([
					page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
					page.locator('input[type="submit"][value="Anmelden"]').click()
				]);
				await page.waitForLoadState('domcontentloaded').catch(() => {});
				await assertNoPhpFailure(page, null, { allowAlerts: true });
				const privacy = page.locator('form:has(input[name="sdsg_einverstanden"])').first();
				expect(await privacy.count(), `Rolle ${roleName}: Einwilligungsformular beim ersten Login fehlt`).toBeGreaterThan(0);
				await privacy.locator('input[name="sdsg_einverstanden"]').check();
				await Promise.all([
					page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
					privacy.locator('input[type="submit"][value="Akzeptieren"]').click()
				]);
				await page.waitForLoadState('domcontentloaded').catch(() => {});
				await assertNoPhpFailure(page, null, { allowAlerts: true });
				expect(await page.locator('a[href="logout.php"]').count(), `Login als Rolle ${roleName} fehlgeschlagen`).toBeGreaterThan(0);

				// Browser-Gegenprobe für eine gesperrte Seite (der Rest wird per
				// Request geprüft, damit die Matrix nicht 30 Minuten braucht).
				if (deniedPages.length) {
					const sample = deniedPages[0];
					const resp = await page.goto(`admin?page=${Number(sample.id)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
					await assertNoPhpFailure(page, resp, { allowAlerts: true });
					const sampleInfo = await page.evaluate(() => ({
						text: document.body ? document.body.innerText : '',
						title: document.title,
						controls: document.querySelectorAll('input[name^="create_"], input[name^="update_"], input[name="delete"], input[name^="delete_"]').length
					}));
					expect(sampleInfo.title + '\n' + sampleInfo.text, `${roleName}: gesperrte Seite ${sample.file} wurde im Browser angezeigt`).toMatch(/Sie haben kein Recht, auf diese Seite zuzugreifen|Kein Zugriff auf diese Seite/i);
					expect(sampleInfo.controls, `${roleName}: gesperrte Seite ${sample.file} leakt Formularfelder`).toBe(0);
				}

				const req = ctx.request;
				for (const p of pages) {
					step++;
					const isAllowed = allowed.has(Number(p.id));
					progress(step, `Rolle „${roleName}“ · Seite „${p.name}“ (${p.file}) · erwartet: ${isAllowed ? 'erlaubt' : 'gesperrt'}`);
					if (isAllowed) {
						const resp = await page.goto(`admin?page=${Number(p.id)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
						await assertNoPhpFailure(page, resp, { allowAlerts: true });
						const info = await page.evaluate(() => ({
							text: document.body ? document.body.innerText : '',
							title: document.title
						}));
						const denied = /Sie haben kein Recht, auf diese Seite zuzugreifen|Kein Zugriff auf diese Seite/i.test(`${info.title}\n${info.text}`);
						expect(denied, `${roleName}: erlaubte Seite ${p.file} zeigt Kein-Zugriff-Meldung`).toBe(false);
					} else {
						const resp = await req.get(`admin?page=${Number(p.id)}`, { failOnStatusCode: false, maxRedirects: 5 });
						const body = await resp.text();
						expect(resp.status(), `${roleName} / ${p.file}: HTTP-Status`).toBeLessThan(500);
						expect(body, `${roleName} / ${p.file}: PHP-/SQL-/Stack-Fehler`).not.toMatch(BAD);
						expect(body, `${roleName}: gesperrte Seite ${p.file} wurde angezeigt`).toMatch(/Sie haben kein Recht, auf diese Seite zuzugreifen|Kein Zugriff auf diese Seite/i);
						expect(body, `${roleName}: gesperrte Seite ${p.file} leakt Formularfelder`).not.toMatch(/\bname\s*=\s*["'](?:create_|update_|delete)/i);
					}
				}

				for (const p of deniedPages.slice(0, 5)) {
					const name = String(p.name || '').trim();
					if (!name) continue;
					const searchResp = await req.get(`search.php?term=${encodeURIComponent(name)}`, { failOnStatusCode: false, maxRedirects: 5 });
					const searchBody = await searchResp.text();
					expect(searchResp.status(), `${roleName}: Suche nach ${p.name}: HTTP-Status`).toBeLessThan(500);
					expect(searchBody, `${roleName}: Suche nach ${p.name}: PHP-/SQL-Fehler`).not.toMatch(BAD);
					expect(searchBody, `${roleName}: Suche leakt gesperrte Seite ${p.file} (#${p.id})`).not.toContain(`goto_page=admin?page=${Number(p.id)}`);
				}
			} finally {
				await cleanup();
				await ctx.close();
			}
		});
	}

	test('Rollen-UI setzt Rechte exakt, erster Login verlangt Einwilligung und Rechteentzug greift sofort', async ({ page, browser }) => {
		test.setTimeout(600000);
		const stamp = Date.now().toString(36);
		const roleName = `E2E UI Rechte ${stamp}`;
		const username = `e2e_uirechte_${stamp}`;
		const password = 'UiRechte!12345';
		const allowedFiles = ['gebaeude.php', 'faq.php'];
		const deniedFiles = ['accounts.php', 'roles.php', 'veranstaltungen.php'];
		let roleId = null;
		let userId = null;
		let restrictedCtx = null;
		let restrictedPage = null;
		const progress = progressLogger('Rechte-UI + Einwilligung', 7, 1);
		let step = 0;
		const next = (detail) => { step++; progress(step, detail); };
		const cleanup = async () => {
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
		const loginLimited = async () => {
			await restrictedPage.goto('admin', { waitUntil: 'domcontentloaded' });
			await restrictedPage.locator('input[name="username"]').fill(username);
			await restrictedPage.locator('input[name="password"]').fill(password);
			await Promise.all([
				restrictedPage.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				restrictedPage.locator('input[type="submit"][value="Anmelden"]').click()
			]);
			await restrictedPage.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(restrictedPage, null, { allowAlerts: true });
		};
		try {
			next(`Admin legt Rolle „${roleName}“ mit Rechten für Gebäude und FAQ an`);
			await page.goto(`admin?page=${byFile['roles.php']}`, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			const roleForm = page.locator('tr:has(input[name="neue_rolle"]):not(:has(input[name="id"]))').last();
			await roleForm.locator('input[name="neue_rolle"]').fill(roleName);
			await roleForm.locator('input[name="beschreibung"]').fill('E2E UI Rechte');
			for (const file of allowedFiles) {
				await roleForm.locator(`input[name="page[]"][value="${Number(byFile[file])}"]`).check();
			}
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				roleForm.locator('input[type="submit"]').first().click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			const roleRows = await dbLookup('role', { name: roleName });
			expect(roleRows.length, 'Rolle wurde nicht angelegt').toBe(1);
			roleId = Number(roleRows[0].id);
			const pageRows = await dbQuery(`SELECT page_id FROM role_to_page WHERE role_id = ${Number(roleId)} ORDER BY page_id`);
			expect(pageRows.map((r) => Number(r.page_id)), 'Rollen-Seitenrechte stimmen nicht exakt').toEqual(allowedFiles.map((f) => Number(byFile[f])).sort((a, b) => a - b));

			next(`Admin legt Benutzer „${username}“ mit der neuen Rolle an`);
			await page.goto(`admin?page=${byFile['accounts.php']}`, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, null, { allowAlerts: true });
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
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				userForm.locator('input[type="submit"][value="Speichern"]').first().click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page, null, { allowAlertRegex: 'Der Dozent hatte bereits einen Account\\.' });
			const userRows = await dbLookup('users', { username });
			expect(userRows.length, 'Benutzer wurde nicht angelegt').toBe(1);
			userId = Number(userRows[0].id);
			const roleToUser = await dbQuery(`SELECT role_id FROM role_to_user WHERE user_id = ${Number(userId)}`);
			expect(roleToUser.length, 'Rolle wurde dem Benutzer nicht zugeordnet').toBe(1);
			expect(Number(roleToUser[0].role_id)).toBe(Number(roleId));

			next('Neuer Benutzer loggt sich in separatem Kontext ein');
			restrictedCtx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
			restrictedPage = await restrictedCtx.newPage();
			await loginLimited();
			const privacy = restrictedPage.locator('form:has(input[name="sdsg_einverstanden"])').first();
			expect(await privacy.count(), 'Einwilligungsformular beim ersten Login fehlt').toBeGreaterThan(0);
			const privacyText = await privacy.innerText();
			expect(privacyText, 'Hinweistext zum Ankreuzeln fehlt').toMatch(/Ankreuzeln/i);
			await privacy.locator('input[name="sdsg_einverstanden"]').check();
			await Promise.all([
				restrictedPage.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				privacy.locator('input[type="submit"][value="Akzeptieren"]').click()
			]);
			await restrictedPage.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(restrictedPage, null, { allowAlerts: true });
			const accepted = await dbQuery(`SELECT accepted_public_data FROM users WHERE id = ${Number(userId)}`);
			expect(String(accepted[0].accepted_public_data), 'Einwilligung wurde nicht gespeichert').toBe('1');

			next('Erlaubte Seiten sind sichtbar, gesperrte Seiten bleiben dicht');
			for (const file of allowedFiles) {
				const resp = await restrictedPage.goto(`admin?page=${byFile[file]}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				await assertNoPhpFailure(restrictedPage, resp, { allowAlerts: true });
				const text = await restrictedPage.locator('body').innerText();
				expect(text, `Erlaubte Seite ${file} zeigt Kein-Zugriff`).not.toMatch(/Sie haben kein Recht|Kein Zugriff auf diese Seite/i);
				expect(await restrictedPage.locator('input[name^="create_"], input[name^="update_"], input[name="delete"], input[name^="delete_"]').count(), `Erlaubte Seite ${file} zeigt keine Felder`).toBeGreaterThan(0);
			}
			for (const file of deniedFiles) {
				const resp = await restrictedPage.goto(`admin?page=${byFile[file]}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				await assertNoPhpFailure(restrictedPage, resp, { allowAlerts: true });
				const text = await restrictedPage.locator('body').innerText();
				expect(text, `Gesperrte Seite ${file} wurde angezeigt`).toMatch(/Sie haben kein Recht|Kein Zugriff auf diese Seite/i);
				expect(await restrictedPage.locator('input[name^="create_"], input[name^="update_"], input[name="delete"], input[name^="delete_"]').count(), `Gesperrte Seite ${file} leakt Felder`).toBe(0);
			}

			next('Admin entzieht FAQ-Recht, Benutzer verliert Zugriff sofort');
			await dbQuery(`DELETE FROM role_to_page WHERE role_id = ${Number(roleId)} AND page_id = ${Number(byFile['faq.php'])}`);
			const revokedResp = await restrictedPage.goto(`admin?page=${byFile['faq.php']}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(restrictedPage, revokedResp, { allowAlerts: true });
			const revokedText = await restrictedPage.locator('body').innerText();
			expect(revokedText, 'Entzogenes FAQ-Recht greift nicht sofort').toMatch(/Sie haben kein Recht|Kein Zugriff auf diese Seite/i);
			expect(await restrictedPage.locator('input[name^="create_"], input[name^="update_"], input[name="delete"], input[name^="delete_"]').count()).toBe(0);

			const stillAllowed = await restrictedPage.goto(`admin?page=${byFile['gebaeude.php']}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(restrictedPage, stillAllowed, { allowAlerts: true });
			expect(await restrictedPage.locator('body').innerText()).not.toMatch(/Sie haben kein Recht|Kein Zugriff auf diese Seite/i);

			next('Rechte-UI-Test abgeschlossen');
		} finally {
			await cleanup();
			if (restrictedCtx) await restrictedCtx.close().catch(() => {});
		}
	});

	test('Eingeschränkter Account wird bei direkten Seiten-, POST- und Suchzugriffen überall blockiert', async ({ browser }) => {
		test.setTimeout(900000);
		const stamp = Date.now().toString(36);
		const roleName = `E2E Angriff Rechte ${stamp}`;
		const username = `e2e_angriff_${stamp}`;
		const salt = `angriffsalt_${stamp}`;
		const hash = crypto.createHash('sha256').update('test' + salt).digest('hex');
		const allowedFile = 'gebaeude.php';
		const markerUser = `e2e_blocked_user_${stamp}`;
		const markerRole = `E2E Blocked Role ${stamp}`;
		const markerFaq = `E2E Blocked FAQ ${stamp}`;
		const markerEvent = `E2E Blocked Event ${stamp}`;
		let roleId = null;
		let userId = null;
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const page = await ctx.newPage();
		const progress = progressLogger('Rechte-Angriffstest', 7, 1);
		let step = 0;
		const next = (detail) => { step++; progress(step, detail); };
		const cleanup = async () => {
			try { await dbQuery(`DELETE FROM faq WHERE frage = ${sqlStr(markerFaq)}`); } catch (e) {}
			try { await dbQuery(`DELETE FROM veranstaltung WHERE name = ${sqlStr(markerEvent)}`); } catch (e) {}
			try { await dbQuery(`DELETE FROM role WHERE name = ${sqlStr(markerRole)}`); } catch (e) {}
			try { await dbQuery(`DELETE FROM users WHERE username = ${sqlStr(markerUser)}`); } catch (e) {}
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
			next('Temporäre Rolle nur mit Gebäude-Recht und Testaccount anlegen');
			await dbQuery(`INSERT INTO role (name, beschreibung) VALUES (${sqlStr(roleName)}, 'E2E Angriffstest')`);
			const roleRows = await dbLookup('role', { name: roleName });
			expect(roleRows.length, 'Testrolle nicht angelegt').toBe(1);
			roleId = Number(roleRows[0].id);
			await dbQuery(`INSERT INTO role_to_page (role_id, page_id) VALUES (${Number(roleId)}, ${Number(byFile[allowedFile])})`);
			await dbQuery(`INSERT INTO users (username, password_sha256, salt, dozent_id, institut_id, enabled, barrierefrei, accepted_public_data) VALUES (${sqlStr(username)}, ${sqlStr(hash)}, ${sqlStr(salt)}, NULL, ${Number(meta.fake.instituteId)}, '1', '1', '1')`);
			const userRows = await dbLookup('users', { username });
			expect(userRows.length, 'Testbenutzer nicht angelegt').toBe(1);
			userId = Number(userRows[0].id);
			await dbQuery(`INSERT INTO role_to_user (role_id, user_id) VALUES (${Number(roleId)}, ${Number(userId)})`);

			next('Als eingeschränkter Benutzer im Browser anmelden');
			await page.goto('admin', { waitUntil: 'domcontentloaded' });
			await page.locator('input[name="username"]').fill(username);
			await page.locator('input[name="password"]').fill('test');
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				page.locator('input[type="submit"][value="Anmelden"]').click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			expect(await page.locator('a[href="logout.php"]').count(), 'Login als Testaccount fehlgeschlagen').toBeGreaterThan(0);

			next('Direkte Seiten-Dateien und Admin-Seiten ohne Recht prüfen');
			const req = page.context().request;
			const directUrls = ['pages/accounts.php', 'pages/faq.php', 'pages/roles.php', 'pages/veranstaltungen.php', `admin.php?page=${Number(byFile['accounts.php'])}`];
			for (const url of directUrls) {
				const resp = await req.get(url, { failOnStatusCode: false, maxRedirects: 5 });
				const body = await resp.text();
				expect(resp.status(), `${url}: HTTP-Status`).toBeLessThan(500);
				expect(body, `${url}: PHP-/SQL-Fehler`).not.toMatch(BAD);
				expect(body, `${url}: leakt Admin-Formularfelder`).not.toMatch(/name="(?:create_user|new_user|create_faq|create_rolle|neue_rolle)"/i);
			}

			next('Verbotene POST-Aktionen auf Accounts, Rollen, FAQ und Veranstaltungen versuchen');
			const posts = [
				{ url: `admin?page=${Number(byFile['accounts.php'])}`, form: { new_user: '1', name: markerUser, password: 'x', role: '2' }, check: async () => (await dbLookup('users', { username: markerUser })).length },
				{ url: `admin?page=${Number(byFile['roles.php'])}`, form: { neue_rolle: markerRole, beschreibung: 'blocked' }, check: async () => (await dbLookup('role', { name: markerRole })).length },
				{ url: `admin?page=${Number(byFile['faq.php'])}`, form: { create_faq: 'faq_update', frage: markerFaq, antwort: 'blocked', wie_oft_gestellt: '1' }, check: async () => (await dbLookup('faq', { frage: markerFaq })).length },
				{ url: `admin?page=${Number(byFile['veranstaltungen.php'])}`, form: { neue_veranstaltung: '1', name: markerEvent, dozent: String(meta.fake.dozentId), veranstaltungstyp: '1', institut: String(meta.fake.instituteId), semester: String(meta.fake.semesterId) }, check: async () => (await dbLookup('veranstaltung', { name: markerEvent })).length }
			];
			for (const p of posts) {
				const resp = await req.post(p.url, { form: p.form, failOnStatusCode: false, maxRedirects: 5 });
				const body = await resp.text();
				expect(resp.status(), `${p.url}: POST-Status`).toBeLessThan(500);
				expect(body, `${p.url}: POST PHP-/SQL-Fehler`).not.toMatch(BAD);
				expect(await p.check(), `${p.url}: verbotene POST-Aktion hat Daten angelegt`).toBe(0);
			}

			next('Suche darf für alle gesperrten Seiten keine Links leaken');
			for (const p of pages) {
				if (Number(p.id) === Number(byFile[allowedFile])) continue;
				const term = String(p.name || '').trim();
				if (!term) continue;
				const resp = await req.get(`search.php?term=${encodeURIComponent(term)}`, { failOnStatusCode: false, maxRedirects: 5 });
				const body = await resp.text();
				expect(resp.status(), `Suche ${p.name}: HTTP-Status`).toBeLessThan(500);
				expect(body, `Suche ${p.name}: PHP-/SQL-Fehler`).not.toMatch(BAD);
				expect(body, `Suche leakt gesperrte Seite ${p.file}`).not.toContain(`goto_page=admin?page=${Number(p.id)}`);
			}

			next('Erlaubte Gebäude-Seite und verbotene Admin-AJAX-Stages prüfen');
			const okResp = await page.goto(`admin?page=${byFile[allowedFile]}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, okResp, { allowAlerts: true });
			expect(await page.locator('body').innerText(), 'Erlaubte Gebäude-Seite wurde gesperrt').not.toMatch(/Sie haben kein Recht|Kein Zugriff auf diese Seite/i);
			for (const ajaxUrl of ['admin?ajax=1&stage=upload', `admin?ajax=1&stage=upload&page=${Number(byFile['accounts.php'])}`, `admin?ajax=1&stage=analyze&page=${Number(byFile['accounts.php'])}`]) {
				const resp = await req.get(ajaxUrl, { headers: { 'X-Requested-With': 'XMLHttpRequest' }, failOnStatusCode: false, maxRedirects: 5 });
				const body = await resp.text();
				expect(resp.status(), `${ajaxUrl}: HTTP-Status`).toBeLessThan(500);
				expect(body, `${ajaxUrl}: PHP-/SQL-Fehler`).not.toMatch(BAD);
				expect(body, `${ajaxUrl}: Admin-Daten geleakt`).not.toMatch(/logout\.php|Willkommen, Admin|create_|name="neues_logo"/i);
			}

			next('Rechte-Angriffstest abgeschlossen');
		} finally {
			await cleanup();
			await ctx.close().catch(() => {});
		}
	});
});
