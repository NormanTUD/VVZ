const { test, expect } = require('../../fixtures');
const { meta, byFile, assertNoPhpFailure, dbQuery, dbLookup, gotoAdminPage, confirmDeletionIfNeeded } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';
const BAD = /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|Call to undefined|mysqli_sql_exception|Undefined (array key|variable|property|index)|Trying to access array offset on|Cannot access offset|Attempt to read property|SQL syntax|Stack trace:|#0 \/|\/var\/www\//i;

function sqlStr(value) {
	return "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

function formBody(pairs) {
	return pairs.map(([k, v]) => encodeURIComponent(String(k)) + '=' + encodeURIComponent(String(v))).join('&');
}

async function postPairs(request, file, pairs, options = {}) {
	const url = options.absoluteUrl || `admin?page=${encodeURIComponent(String(byFile[file]))}`;
	const resp = await request.post(url, {
		headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
		data: formBody(pairs),
		failOnStatusCode: false,
		maxRedirects: options.maxRedirects ?? 5
	});
	const body = await resp.text();
	expect(resp.status(), `${file} POST: HTTP-Status`).toBeLessThan(500);
	expect(body, `${file} POST: PHP-/SQL-/Pfad-Fehler`).not.toMatch(BAD);
	return { resp, body, url };
}

async function postForm(request, file, form) {
	return postPairs(request, file, Object.entries(form));
}

async function createDozentRow(tag) {
	const lastName = `MgmtDoz ${tag}`;
	await dbQuery(`INSERT INTO dozent (first_name, last_name, ausgeschieden) VALUES ('E2E', ${sqlStr(lastName)}, 0)`);
	const rows = await dbLookup('dozent', { last_name: lastName });
	expect(rows.length, 'Test-Dozent konnte nicht angelegt werden').toBe(1);
	return Number(rows[0].id);
}

async function rolePageIds(roleId) {
	const rows = await dbQuery(`SELECT page_id FROM role_to_page WHERE role_id = ${Number(roleId)} ORDER BY page_id`);
	return rows.map((r) => Number(r.page_id)).sort((a, b) => a - b);
}

function expectRolePages(actual, fileNames) {
	const expected = fileNames.map((f) => Number(byFile[f])).sort((a, b) => a - b);
	expect(actual, `Rollen-Seitenrechte stimmen nicht (erwartet: ${fileNames.join(', ') || 'keine'})`).toEqual(expected);
}

async function createRoleViaUI(page, name, description, pageFiles = []) {
	await gotoAdminPage(page, 'roles.php');
	const form = page.locator('tr:has(input[name="neue_rolle"]):not(:has(input[name="id"]))').last();
	await form.locator('input[name="neue_rolle"]').fill(name);
	await form.locator('input[name="beschreibung"]').fill(description);
	for (const file of pageFiles) {
		const id = byFile[file];
		expect(id, `Seite fehlt: ${file}`).toBeTruthy();
		await form.locator(`input[name="page[]"][value="${id}"]`).check();
	}
	await Promise.all([
		page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
		form.locator('input[type="submit"]').first().click()
	]);
	await page.waitForLoadState('domcontentloaded').catch(() => {});
	await assertNoPhpFailure(page, null, { allowAlerts: true });
	const rows = await dbLookup('role', { name });
	expect(rows.length, `Rolle ${name} wurde nicht angelegt`).toBe(1);
	return rows[0];
}

async function createUserViaUI(page, username, password, roleId, dozentId) {
	await gotoAdminPage(page, 'accounts.php');
	const form = page.locator('tr:has(input[name="new_user"])').last();
	await form.locator('input[name="name"]').fill(username);
	await form.locator('input[name="password"]').fill(password);
	await form.locator('select[name="role"]').selectOption(String(roleId));
	if (dozentId) {
		const dozentSel = form.locator('select[name="dozent"]');
		if (await dozentSel.count()) await dozentSel.selectOption(String(dozentId));
	}
	const instSel = form.locator('select[name="institut"]');
	if (await instSel.count()) {
		const opts = await instSel.locator('option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
		if (opts.length) await instSel.selectOption(String(opts[0]));
	}
	await Promise.all([
		page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
		form.locator('input[type="submit"][value="Speichern"]').first().click()
	]);
	await page.waitForLoadState('domcontentloaded').catch(() => {});
	await assertNoPhpFailure(page, null, { allowAlerts: true });
	const rows = await dbLookup('users', { username });
	expect(rows.length, `Benutzer ${username} wurde nicht angelegt`).toBe(1);
	return rows[0];
}

async function loginUser(browser, username, password = 'test') {
	const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
	const p = await ctx.newPage();
	await p.goto('admin', { waitUntil: 'domcontentloaded' });
	if (await p.locator('input[name="username"]').isVisible().catch(() => false)) {
		await p.locator('input[name="username"]').fill(username);
		await p.locator('input[name="password"]').fill(password);
		await Promise.all([
			p.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
			p.locator('input[type="submit"][value="Anmelden"]').click()
		]);
		await p.waitForLoadState('domcontentloaded').catch(() => {});
	}
	const privacy = p.locator('form:has(input[name="sdsg_einverstanden"])').first();
	if (await privacy.count().catch(() => 0)) {
		await privacy.locator('input[name="sdsg_einverstanden"]').check().catch(() => {});
		await Promise.all([
			p.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
			privacy.locator('input[type="submit"][value="Akzeptieren"]').click().catch(() => {})
		]);
		await p.waitForLoadState('domcontentloaded').catch(() => {});
	}
	const loggedIn = (await p.locator('a[href="logout.php"]').count().catch(() => 0)) > 0;
	return { ctx, p, loggedIn };
}

async function expectNoAccess(p, file, forbiddenSelectors = []) {
	const resp = await p.goto(`admin?page=${encodeURIComponent(String(byFile[file]))}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
	await assertNoPhpFailure(p, resp, { allowAlerts: true });
	const text = await p.locator('body').innerText().catch(() => '');
	expect(text, `${file}: Seite darf für diese Rolle nicht sichtbar sein`).toMatch(/kein Recht|Berechtigung/i);
	for (const sel of forbiddenSelectors) {
		expect(await p.locator(sel).count(), `${file}: unerwartetes Formular-Element ${sel}`).toBe(0);
	}
	return { resp, text };
}

async function expectAccess(p, file, requiredSelector) {
	const resp = await p.goto(`admin?page=${encodeURIComponent(String(byFile[file]))}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
	await assertNoPhpFailure(p, resp, { allowAlerts: true });
	const text = await p.locator('body').innerText().catch(() => '');
	expect(text, `${file}: Seite sollte erlaubt sein`).not.toMatch(/kein Recht/i);
	if (requiredSelector) {
		expect(await p.locator(requiredSelector).count(), `${file}: erwartetes Formular-Element fehlt (${requiredSelector})`).toBeGreaterThan(0);
	}
}

test.describe('Backend: User-/Rollenmanagement, Rechte und Sicherheit', () => {
	test('Rollen-UI: anlegen, exakte Seitenrechte, umbenennen, Duplikat-Schutz, leere Rolle anlegen und löschen', async ({ page }) => {
		test.setTimeout(420000);
		const stamp = Date.now().toString(36);
		const roleName = `E2E MgmtRole ${stamp}`;
		const renamed = `E2E MgmtRole Neu ${stamp}`;
		const emptyRole = `E2E MgmtEmpty ${stamp}`;
		let roleId = null;
		const cleanup = async () => {
			for (const name of [roleName, renamed, emptyRole]) {
				try { await dbQuery(`DELETE FROM role WHERE name = ${sqlStr(name)}`); } catch (e) {}
			}
		};
		try {
			const role = await createRoleViaUI(page, roleName, 'E2E Rollenbeschreibung', ['accounts.php', 'gebaeude.php', 'password.php']);
			roleId = Number(role.id);
			expectRolePages(await rolePageIds(roleId), ['accounts.php', 'gebaeude.php', 'password.php']);

			await gotoAdminPage(page, 'roles.php');
			let row = page.locator(`tr:has(input[name="id"][value="${roleId}"])`).first();
			expect(await row.count(), 'Neue Rolle nicht in Rollenliste').toBeGreaterThan(0);
			for (const f of ['accounts.php', 'gebaeude.php', 'password.php']) {
				expect(await row.locator(`input[name="page[]"][value="${byFile[f]}"]`).isChecked(), `${f} sollte angehakt sein`).toBe(true);
			}
			expect(await row.locator(`input[name="page[]"][value="${byFile['faq.php']}"]`).isChecked(), 'faq.php sollte nicht angehakt sein').toBe(false);

			const dupForm = page.locator('tr:has(input[name="neue_rolle"]):not(:has(input[name="id"]))').last();
			await dupForm.locator('input[name="neue_rolle"]').fill(roleName);
			await dupForm.locator('input[name="beschreibung"]').fill('Duplikat');
			await dupForm.locator(`input[name="page[]"][value="${byFile['faq.php']}"]`).check();
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				dupForm.locator('input[type="submit"]').first().click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			expect(await page.locator('body').innerText()).toMatch(/existierte bereits|existiert bereits|nicht neu angelegt/i);
			expectRolePages(await rolePageIds(roleId), ['accounts.php', 'gebaeude.php', 'password.php']);

			await gotoAdminPage(page, 'roles.php');
			row = page.locator(`tr:has(input[name="id"][value="${roleId}"])`).first();
			await row.locator('input[name="neue_rolle"]').fill(renamed);
			await row.locator('input[name="beschreibung"]').fill('Neue Beschreibung');
			for (const p of await row.locator('input[name="page[]"]').evaluateAll((els) => els.map((e) => ({ value: e.value, checked: e.checked })))) {
				const cb = row.locator(`input[name="page[]"][value="${p.value}"]`);
				const wanted = [String(byFile['accounts.php']), String(byFile['password.php'])].includes(String(p.value));
				if (wanted && !p.checked) await cb.check();
				if (!wanted && p.checked) await cb.uncheck();
			}
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				row.locator('input[type="submit"][value="Speichern"]').first().click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			const updatedRole = await dbLookup('role', { id: roleId });
			expect(updatedRole.length).toBe(1);
			expect(updatedRole[0].name).toBe(renamed);
			expect(updatedRole[0].beschreibung).toBe('Neue Beschreibung');
			expectRolePages(await rolePageIds(roleId), ['accounts.php', 'password.php']);
			expect((await dbLookup('role', { name: roleName })).length, 'Alter Rollenname darf nicht mehr existieren').toBe(0);

			await gotoAdminPage(page, 'roles.php');
			row = page.locator(`tr:has(input[name="id"][value="${roleId}"])`).first();
			await row.locator('input[name="neue_rolle"]').fill('Dozent');
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				row.locator('input[type="submit"][value="Speichern"]').first().click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			expect(await page.locator('body').innerText()).toMatch(/existierte bereits|existiert bereits|nicht geändert/i);
			expect((await dbLookup('role', { id: roleId }))[0].name).toBe(renamed);
			expectRolePages(await rolePageIds(roleId), ['accounts.php', 'password.php']);

			const empty = await createRoleViaUI(page, emptyRole, 'Rolle ohne Seiten', []);
			expectRolePages(await rolePageIds(empty.id), []);
			await gotoAdminPage(page, 'roles.php');
			const emptyRow = page.locator(`tr:has(input[name="id"][value="${empty.id}"])`).first();
			expect(await emptyRow.count(), 'Leere Rolle nicht sichtbar').toBeGreaterThan(0);
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				emptyRow.locator('input[type="submit"][name="delete"]').first().click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			await confirmDeletionIfNeeded(page);
			await assertNoPhpFailure(page);
			expect((await dbLookup('role', { name: emptyRole })).length, 'Leere Rolle konnte nicht gelöscht werden').toBe(0);
		} finally {
			await cleanup();
		}
	});

	test('Benutzer-UI: anlegen, Duplikat/ungültige Updates, bearbeiten, deaktivieren/reaktivieren, löschen', async ({ browser, page }) => {
		test.setTimeout(480000);
		const stamp = Date.now().toString(36);
		const roleName = `E2E MgmtUserRole ${stamp}`;
		const username = `e2e_mgmt_${stamp}`;
		const renamedUser = `e2e_mgmt_ren_${stamp}`;
		const password = 'e2epass';
		const newPassword = 'E2eNeu!2345';
		let roleId = null;
		let userId = null;
		let dozentId = null;
		const cleanup = async () => {
			let users = [];
			try { users = await dbQuery(`SELECT id FROM users WHERE username IN (${sqlStr(username)}, ${sqlStr(renamedUser)})`); } catch (e) {}
			for (const u of users) {
				try { await dbQuery(`DELETE FROM session_ids WHERE user_id = ${Number(u.id)}`); } catch (e) {}
				try { await dbQuery(`DELETE FROM role_to_user WHERE user_id = ${Number(u.id)}`); } catch (e) {}
				try { await dbQuery(`DELETE FROM users WHERE id = ${Number(u.id)}`); } catch (e) {}
			}
			if (roleId) { try { await dbQuery(`DELETE FROM role WHERE id = ${Number(roleId)}`); } catch (e) {} }
			if (dozentId) { try { await dbQuery(`DELETE FROM users WHERE dozent_id = ${Number(dozentId)}`); } catch (e) {} try { await dbQuery(`DELETE FROM dozent WHERE id = ${Number(dozentId)}`); } catch (e) {} }
		};
		try {
			const role = await createRoleViaUI(page, roleName, 'User-Pflege', ['accounts.php', 'password.php', 'gebaeude.php']);
			roleId = Number(role.id);
			dozentId = await createDozentRow(`user ${stamp}`);
			const user = await createUserViaUI(page, username, password, roleId, dozentId);
			userId = Number(user.id);
			expect(String(user.enabled)).toBe('1');
			expect(String(user.dozent_id)).toBe(String(dozentId));
			expect(String(user.accepted_public_data)).toBe('0');
			const map = await dbQuery(`SELECT role_id FROM role_to_user WHERE user_id = ${userId}`);
			expect(map.map((r) => Number(r.role_id))).toEqual([roleId]);

			const beforeDup = await dbLookup('users', { id: userId });
			await gotoAdminPage(page, 'accounts.php');
			const newForm = page.locator('tr:has(input[name="new_user"])').last();
			await newForm.locator('input[name="name"]').fill(username);
			await newForm.locator('input[name="password"]').fill('different');
			await newForm.locator('select[name="role"]').selectOption(String(roleId));
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				newForm.locator('input[type="submit"][value="Speichern"]').first().click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			expect(await page.locator('body').innerText()).toMatch(/existiert bereits|nicht erneut/i);
			const afterDup = await dbLookup('users', { username });
			expect(afterDup.length).toBe(1);
			expect(afterDup[0].password_sha256).toBe(beforeDup[0].password_sha256);
			expect(afterDup[0].salt).toBe(beforeDup[0].salt);

			const req = page.context().request;
			let r = await postForm(req, 'accounts.php', { update_user: '1', id: String(userId), name: 'Admin', role: String(roleId), dozent: String(dozentId), institut: '1' });
			expect(r.body).toMatch(/bereits an einen anderen|vergeben/i);
			expect((await dbLookup('users', { id: userId }))[0].username).toBe(username);
			r = await postForm(req, 'accounts.php', { update_user: '1', id: String(userId), name: username, role: '999999999', dozent: String(dozentId), institut: '1' });
			expect(r.body).toMatch(/Rolle existiert nicht/i);
			expect((await dbQuery(`SELECT role_id FROM role_to_user WHERE user_id = ${userId}`)).map((x) => Number(x.role_id))).toEqual([roleId]);
			r = await postForm(req, 'accounts.php', { update_user: '1', id: String(userId), name: username, role: String(roleId), dozent: '1', institut: '1' });
			expect(r.body).not.toMatch(BAD);
			const afterDoz = (await dbLookup('users', { id: userId }))[0];
			expect(String(afterDoz.dozent_id)).not.toBe('1');

			await gotoAdminPage(page, 'accounts.php');
			let row = page.locator(`tr:has(input[name="id"][value="${userId}"])`).first();
			await row.locator('input[name="name"]').fill(renamedUser);
			await row.locator('input[name="password"]').fill(newPassword);
			await row.locator('input[name="barrierefrei"]').check();
			await row.locator('input[name="accepted_public_data"]').check();
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				row.locator('input[type="submit"][value="Speichern"]').first().click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			const edited = (await dbLookup('users', { id: userId }))[0];
			expect(edited.username).toBe(renamedUser);
			expect(String(edited.barrierefrei)).toBe('1');
			expect(String(edited.accepted_public_data)).toBe('1');
			expect(edited.password_sha256).not.toBe(beforeDup[0].password_sha256);

			const goodLogin = await loginUser(browser, renamedUser, newPassword);
			expect(goodLogin.loggedIn, 'Benutzer konnte sich nach Passwortwechsel nicht anmelden').toBe(true);
			await goodLogin.ctx.close();

			await gotoAdminPage(page, 'accounts.php');
			row = page.locator(`tr:has(input[name="id"][value="${userId}"])`).first();
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				row.locator('input[name="disable_account"]').click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			expect(String((await dbLookup('users', { id: userId }))[0].enabled)).toBe('0');

			await gotoAdminPage(page, 'accounts.php');
			row = page.locator(`tr:has(input[name="id"][value="${userId}"])`).first();
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				row.locator('input[name="enable_account"]').click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			expect(String((await dbLookup('users', { id: userId }))[0].enabled)).toBe('1');

			await gotoAdminPage(page, 'accounts.php');
			row = page.locator(`tr:has(input[name="id"][value="${userId}"])`).first();
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				row.locator('input[type="submit"][name="delete"]').click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page, null, { allowAlerts: true });
			await confirmDeletionIfNeeded(page);
			await assertNoPhpFailure(page);
			expect((await dbQuery(`SELECT id FROM users WHERE username = ${sqlStr(renamedUser)}`)).length).toBe(0);
			expect((await dbQuery(`SELECT role_id FROM role_to_user WHERE user_id = ${userId}`)).length).toBe(0);
			expect((await dbLookup('role', { id: roleId })).length).toBe(1);

			const selfDelete = await postForm(req, 'accounts.php', { update_user: '1', id: '1', name: 'Admin', role: '1', dozent: '1', institut: '1', delete: 'Löschen', delete_for_sure: '1' });
			expect(selfDelete.body).not.toMatch(BAD);
			expect((await dbLookup('users', { username: 'Admin' })).length, 'Admin darf nicht selbst gelöscht werden').toBe(1);
		} finally {
			await cleanup();
		}
	});

	test('Rechte-Matrix: Rollen sehen und dürfen nur ihre Seiten, POST-Spoofing und Eskalation werden blockiert', async ({ browser, page }) => {
		test.setTimeout(900000);
		const stamp = Date.now().toString(36);
		const roleAccountsName = `E2E PermAccounts ${stamp}`;
		const roleRolesName = `E2E PermRoles ${stamp}`;
		const roleGebName = `E2E PermGeb ${stamp}`;
		const roleNoneName = `E2E PermNone ${stamp}`;
		const marker = `E2E PermBlocked ${stamp}`;
		const created = [];
		const roleIds = {};
		const userIds = {};
		const dozentIds = [];
		const cleanup = async () => {
			for (const u of created) {
				for (const tbl of ['session_ids', 'role_to_user']) { try { await dbQuery(`DELETE FROM ${tbl} WHERE user_id = ${Number(u)}`); } catch (e) {} }
				try { await dbQuery(`DELETE FROM users WHERE id = ${Number(u)}`); } catch (e) {}
			}
			for (const rid of Object.values(roleIds)) { try { await dbQuery(`DELETE FROM role WHERE id = ${Number(rid)}`); } catch (e) {} }
			for (const name of [roleAccountsName, roleRolesName, roleGebName, roleNoneName]) { try { await dbQuery(`DELETE FROM role WHERE name = ${sqlStr(name)}`); } catch (e) {} }
			for (const d of dozentIds) { try { await dbQuery(`DELETE FROM dozent WHERE id = ${Number(d)}`); } catch (e) {} }
			try { await dbQuery(`DELETE FROM gebaeude WHERE name = ${sqlStr(marker + ' Geb')}`); } catch (e) {}
			try { await dbQuery(`DELETE FROM faq WHERE frage = ${sqlStr(marker + ' FAQ')}`); } catch (e) {}
			try { await dbQuery(`DELETE FROM role WHERE name IN (${sqlStr(marker + ' Role')}, ${sqlStr(marker + ' AdminRole')})`); } catch (e) {}
		};
		const contexts = [];
		try {
			const rAccounts = await createRoleViaUI(page, roleAccountsName, 'Benutzer verwalten', ['accounts.php', 'password.php']);
			const rRoles = await createRoleViaUI(page, roleRolesName, 'Rollen verwalten', ['roles.php']);
			const rGeb = await createRoleViaUI(page, roleGebName, 'Gebäude pflegen', ['gebaeude.php', 'password.php']);
			const rNone = await createRoleViaUI(page, roleNoneName, 'Keine Seiten', []);
			roleIds.accounts = Number(rAccounts.id); roleIds.roles = Number(rRoles.id); roleIds.geb = Number(rGeb.id); roleIds.none = Number(rNone.id);
			const specs = [
				['accounts', `e2e_perm_acc_${stamp}`, roleIds.accounts],
				['roles', `e2e_perm_roles_${stamp}`, roleIds.roles],
				['geb', `e2e_perm_geb_${stamp}`, roleIds.geb],
				['none', `e2e_perm_none_${stamp}`, roleIds.none]
			];
			for (const [key, uname, rid] of specs) {
				const did = await createDozentRow(`perm ${key} ${stamp}`);
				dozentIds.push(did);
				const u = await createUserViaUI(page, uname, 'test', rid, did);
				userIds[key] = Number(u.id);
				created.push(Number(u.id));
				await dbQuery(`UPDATE users SET accepted_public_data = '1' WHERE id = ${Number(u.id)}`);
				userIds[key + 'Name'] = uname;
				userIds[key + 'Doz'] = did;
				expectRolePages(await rolePageIds(rid), key === 'accounts' ? ['accounts.php', 'password.php'] : key === 'roles' ? ['roles.php'] : key === 'geb' ? ['gebaeude.php', 'password.php'] : []);
			}

			const adminRole = (await dbQuery("SELECT id FROM role WHERE name = 'Administrator' LIMIT 1"))[0];
			const adminRoleId = Number(adminRole.id);
			const adminPagesBefore = await rolePageIds(adminRoleId);

			const acc = await loginUser(browser, userIds.accountsName, 'test');
			contexts.push(acc.ctx);
			expect(acc.loggedIn, 'Accounts-Rolle konnte sich nicht anmelden').toBe(true);
			await expectAccess(acc.p, 'accounts.php', 'input[name="new_user"]');
			await expectAccess(acc.p, 'password.php', 'input[name="change_own_data"]');
			await expectNoAccess(acc.p, 'roles.php', ['input[name="neue_rolle"]']);
			await expectNoAccess(acc.p, 'gebaeude.php', ['input[name="create_gebaeude"]']);
			await expectNoAccess(acc.p, 'faq.php', ['input[name="create_faq"]']);
			await expectNoAccess(acc.p, 'settings.php', ['input[name="update_setting"]']);

			const accReq = acc.ctx.request;
			let res = await postForm(accReq, 'accounts.php', { new_user: '1', name: marker + ' Child', password: 'test', role: String(roleIds.geb), dozent: String(dozentIds[dozentIds.length - 1]), institut: '1' });
			expect(res.body).not.toMatch(BAD);
			const child = await dbLookup('users', { username: marker + ' Child' });
			expect(child.length, 'Accounts-Rolle konnte keinen Benutzer anlegen').toBe(1);
			created.push(Number(child[0].id));

			await postPairs(accReq, 'accounts.php', [['neue_rolle', marker + ' Role'], ['page[]', String(byFile['faq.php'])], ['beschreibung', 'x']]);
			expect((await dbLookup('role', { name: marker + ' Role' })).length, 'Accounts-Rolle durfte keine Rolle anlegen').toBe(0);
			await postForm(accReq, 'accounts.php', { create_gebaeude: '1', new_gebaeude_name: marker + ' Geb', new_abkuerzung: `P${stamp.slice(-5).toUpperCase()}` });
			expect((await dbLookup('gebaeude', { name: marker + ' Geb' })).length, 'Accounts-Rolle durfte kein Gebäude anlegen').toBe(0);
			await postForm(accReq, 'accounts.php', { create_faq: 'faq_update', frage: marker + ' FAQ', antwort: 'x', wie_oft_gestellt: '1' });
			expect((await dbLookup('faq', { frage: marker + ' FAQ' })).length, 'Accounts-Rolle durfte keine FAQ anlegen').toBe(0);
			await postForm(accReq, 'accounts.php', { update_user: '1', id: '1', name: 'AdminHacked', role: String(roleIds.roles), dozent: '1', institut: '1' });
			expect((await dbLookup('users', { id: 1 }))[0].username, 'Accounts-Rolle durfte Admin nicht ändern').toBe('Admin');
			expect((await dbQuery('SELECT role_id FROM role_to_user WHERE user_id = 1')).map((x) => Number(x.role_id)), 'Admin-Rolle darf nicht geändert werden').toEqual([adminRoleId]);
			await postForm(accReq, 'accounts.php', { new_user: '1', name: marker + ' AdminChild', password: 'test', role: String(adminRoleId), dozent: String(dozentIds[dozentIds.length - 1]), institut: '1' });
			expect((await dbLookup('users', { username: marker + ' AdminChild' })).length, 'Nicht-Admin durfte keinen Administrator anlegen').toBe(0);
			await postForm(accReq, 'accounts.php', { update_user: '1', id: String(userIds.accounts), name: userIds.accountsName, role: String(roleIds.roles), dozent: String(userIds.accountsDoz), institut: '1' });
			expect((await dbQuery(`SELECT role_id FROM role_to_user WHERE user_id = ${userIds.accounts}`)).map((x) => Number(x.role_id)), 'Eigene Rolle darf nicht geändert werden').toEqual([roleIds.accounts]);
			res = await postForm(accReq, 'password.php', { change_own_data: '1', password: 'NewOwnPass!1', password_repeat: 'NewOwnPass!1' });
			expect(res.body).not.toMatch(BAD);
			const accNewLogin = await loginUser(browser, userIds.accountsName, 'NewOwnPass!1');
			expect(accNewLogin.loggedIn, 'Accounts-Rolle konnte eigenes Passwort nicht ändern').toBe(true);
			contexts.push(accNewLogin.ctx);

			const rol = await loginUser(browser, userIds.rolesName, 'test');
			contexts.push(rol.ctx);
			expect(rol.loggedIn, 'Rollen-Rolle konnte sich nicht anmelden').toBe(true);
			await expectAccess(rol.p, 'roles.php', 'input[name="neue_rolle"]');
			await expectNoAccess(rol.p, 'accounts.php', ['input[name="new_user"]']);
			await expectNoAccess(rol.p, 'gebaeude.php', ['input[name="create_gebaeude"]']);
			await expectNoAccess(rol.p, 'faq.php', ['input[name="create_faq"]']);
			const rolReq = rol.ctx.request;
			await postForm(rolReq, 'roles.php', { new_user: '1', name: marker + ' FromRoles', password: 'test', role: String(roleIds.geb), dozent: String(userIds.rolesDoz), institut: '1' });
			expect((await dbLookup('users', { username: marker + ' FromRoles' })).length, 'Rollen-Rolle durfte keinen Benutzer anlegen').toBe(0);
			await postPairs(rolReq, 'roles.php', [['neue_rolle', marker + ' PermRole'], ['page[]', String(byFile['gebaeude.php'])], ['beschreibung', 'ok']]);
			const createdRole = await dbLookup('role', { name: marker + ' PermRole' });
			expect(createdRole.length, 'Rollen-Rolle konnte keine Rolle anlegen').toBe(1);
			roleIds.permCreated = Number(createdRole[0].id);
			expectRolePages(roleIds.permCreated, ['gebaeude.php']);
			const ownBefore = await rolePageIds(roleIds.roles);
			await postPairs(rolReq, 'roles.php', [['id', String(roleIds.roles)], ['neue_rolle', 'E2E OwnHacked ' + stamp], ['beschreibung', 'hacked'], ['page[]', String(byFile['accounts.php'])]], {});
			expect((await dbLookup('role', { id: roleIds.roles }))[0].name, 'Eigene Rolle durfte nicht umbenannt werden').toBe(roleRolesName);
			expect((await rolePageIds(roleIds.roles)), 'Eigene Rollenrechte durften nicht erweitert werden').toEqual(ownBefore);
			await postPairs(rolReq, 'roles.php', [['id', String(adminRoleId)], ['neue_rolle', 'Administrator'], ['beschreibung', 'hacked'], ['page[]', String(byFile['faq.php'])]], {});
			expect((await rolePageIds(adminRoleId)), 'Administrator-Seitenrechte dürfen nicht geändert werden').toEqual(adminPagesBefore);
			await postPairs(rolReq, 'roles.php', [['id', String(roleIds.roles)], ['neue_rolle', roleRolesName], ['delete', 'Löschen'], ['delete_for_sure', '1']], {});
			expect((await dbLookup('role', { id: roleIds.roles })).length, 'Eigene Rolle durfte nicht gelöscht werden').toBe(1);

			const geb = await loginUser(browser, userIds.gebName, 'test');
			contexts.push(geb.ctx);
			expect(geb.loggedIn, 'Gebäude-Rolle konnte sich nicht anmelden').toBe(true);
			await expectAccess(geb.p, 'gebaeude.php', 'input[name="create_gebaeude"]');
			await expectAccess(geb.p, 'password.php', 'input[name="change_own_data"]');
			await expectNoAccess(geb.p, 'accounts.php', ['input[name="new_user"]']);
			await expectNoAccess(geb.p, 'roles.php', ['input[name="neue_rolle"]']);
			await expectNoAccess(geb.p, 'faq.php', ['input[name="create_faq"]']);
			const gebReq = geb.ctx.request;
			await postForm(gebReq, 'gebaeude.php', { create_gebaeude: '1', new_gebaeude_name: marker + ' Geb', new_abkuerzung: `Q${stamp.slice(-5).toUpperCase()}` });
			expect((await dbLookup('gebaeude', { name: marker + ' Geb' })).length, 'Gebäude-Rolle konnte kein Gebäude anlegen').toBe(1);
			await postForm(gebReq, 'gebaeude.php', { update_user: '1', id: '1', name: 'AdminGebHacked', role: String(roleIds.geb), dozent: '1', institut: '1' });
			expect((await dbLookup('users', { id: 1 }))[0].username, 'Gebäude-Rolle durfte Admin nicht ändern').toBe('Admin');
			await postPairs(gebReq, 'gebaeude.php', [['neue_rolle', marker + ' AdminRole'], ['page[]', String(byFile['accounts.php'])], ['beschreibung', 'x']]);
			expect((await dbLookup('role', { name: marker + ' AdminRole' })).length).toBe(0);
			await postForm(gebReq, 'gebaeude.php', { create_faq: 'faq_update', frage: marker + ' FAQ', antwort: 'x', wie_oft_gestellt: '1' });
			expect((await dbLookup('faq', { frage: marker + ' FAQ' })).length).toBe(0);

			const none = await loginUser(browser, userIds.noneName, 'test');
			contexts.push(none.ctx);
			expect(none.loggedIn, 'Rolle ohne Seiten konnte sich nicht anmelden').toBe(true);
			for (const [file, sel] of [['accounts.php', 'input[name="new_user"]'], ['roles.php', 'input[name="neue_rolle"]'], ['gebaeude.php', 'input[name="create_gebaeude"]'], ['faq.php', 'input[name="create_faq"]'], ['password.php', 'input[name="change_own_data"]']]) {
				await expectNoAccess(none.p, file, [sel]);
			}
			const noneReq = none.ctx.request;
			await postForm(noneReq, 'faq.php', { create_faq: 'faq_update', frage: marker + ' FAQ', antwort: 'x', wie_oft_gestellt: '1' });
			expect((await dbLookup('faq', { frage: marker + ' FAQ' })).length).toBe(0);
			await postForm(noneReq, 'password.php', { change_own_data: '1', password: 'Hacked!1', password_repeat: 'Hacked!1' });
			const noneLogin = await loginUser(browser, userIds.noneName, 'Hacked!1');
			expect(noneLogin.loggedIn, 'Rolle ohne Seiten durfte Passwort nicht ändern').toBe(false);
			await noneLogin.ctx.close();

			const anon = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
			contexts.push(anon);
			const anonReq = anon.request;
			await postForm(anonReq, 'faq.php', { create_faq: 'faq_update', frage: marker + ' FAQ', antwort: 'x', wie_oft_gestellt: '1' });
			await postForm(anonReq, 'accounts.php', { new_user: '1', name: marker + ' Anon', password: 'test', role: String(roleIds.geb), dozent: '1', institut: '1' });
			await postPairs(anonReq, 'roles.php', [['neue_rolle', marker + ' AnonRole'], ['page[]', String(byFile['faq.php'])], ['beschreibung', 'x']]);
			expect((await dbLookup('faq', { frage: marker + ' FAQ' })).length, 'Anonymer POST durfte keine FAQ anlegen').toBe(0);
			expect((await dbLookup('users', { username: marker + ' Anon' })).length, 'Anonymer POST durfte keinen Benutzer anlegen').toBe(0);
			expect((await dbLookup('role', { name: marker + ' AnonRole' })).length, 'Anonymer POST durfte keine Rolle anlegen').toBe(0);
		} finally {
			for (const c of contexts) { try { await c.close(); } catch (e) {} }
			await cleanup();
		}
	});

	test('User-/Rollen-Aktionen: Array-/Typchaos und Fremdschlüssel bleiben fehlerfrei und ohne Datenmüll', async ({ page }) => {
		test.setTimeout(300000);
		const stamp = Date.now().toString(36);
		const req = page.context().request;
		const cleanup = async () => {
			try { await dbQuery(`DELETE FROM users WHERE username IN ('Array', ${sqlStr('E2E Fuzz User ' + stamp)})`); } catch (e) {}
			try { await dbQuery(`DELETE FROM role WHERE name IN ('Array', ${sqlStr('E2E Fuzz Role ' + stamp)})`); } catch (e) {}
		};
		try {
			for (const [file, pairs] of [
				['accounts.php', [['new_user', '1'], ['name[]', 'Array'], ['password', 'pw'], ['role[]', '1'], ['institut', '1']]],
				['accounts.php', [['update_user', '1'], ['id[]', '1'], ['name[]', 'Admin'], ['role[]', '1'], ['dozent[]', '1'], ['institut[]', '1']]],
				['accounts.php', [['new_user', '1'], ['name', 'E2E Fuzz User ' + stamp], ['password[]', 'pw'], ['role', '999999'], ['institut', '1']]],
				['roles.php', [['neue_rolle[]', 'Array'], ['page[]', '1'], ['beschreibung[]', 'x']]],
				['roles.php', [['id', '1'], ['neue_rolle[]', 'Array'], ['beschreibung[]', 'x']]]
			]) {
				const res = await postPairs(req, file, pairs);
				expect(res.body).not.toMatch(BAD);
			}
			expect((await dbLookup('users', { username: 'Array' })).length).toBe(0);
			expect((await dbLookup('users', { username: 'E2E Fuzz User ' + stamp })).length).toBe(0);
			expect((await dbLookup('role', { name: 'Array' })).length).toBe(0);
			expect((await dbLookup('users', { id: 1 }))[0].username).toBe('Admin');
			expect((await dbLookup('role', { name: 'Administrator' })).length).toBe(1);
		} finally {
			await cleanup();
		}
	});
});
