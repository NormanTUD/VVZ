const { test, expect } = require('../../fixtures');
const { gotoAdminPage, assertNoPhpFailure, dbLookup, assertPersistedState, readFormState, selectUnusedDozent } = require('../../helpers');

async function submitForm(page, formSelector, options = {}) {
	const block = page.locator(formSelector).first();
	expect(await block.count(), `Formularblock fehlt: ${formSelector}`).toBeGreaterThan(0);
	const submit = block.locator('input[type="submit"][value="Speichern"], button[type="submit"]').first();
	expect(await submit.count(), `Speichern-Button fehlt in ${formSelector}`).toBeGreaterThan(0);
	await Promise.all([
		page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
		submit.click()
	]);
	await page.waitForLoadState('domcontentloaded').catch(() => {});
	await assertNoPhpFailure(page, null, options);
}

test.describe('Selects und Checkboxen: auswählen, speichern, neu laden, exakt prüfen', () => {
	test('Settings: alle sicheren Ja/Nein-Selects ändern, Reload + DB prüfen, zurücksetzen', async ({ page }) => {
		test.setTimeout(360000);
		await gotoAdminPage(page, 'settings.php');
		const settings = await page.evaluate(() => Array.from(document.querySelectorAll('tr')).map((tr) => {
			const nameInput = tr.querySelector('input[name="name"]');
			const sel = tr.querySelector('select[name="value"]');
			if (!nameInput || !sel) return null;
			return {
				name: nameInput.value || '',
				current: sel.value,
				options: Array.from(sel.options).map((o) => o.value)
			};
		}).filter(Boolean));
		const risky = /(x11|debug|wartung|maintenance|demo|offline|ssl|https|auth|login|passwort|password|privacy|datenschutz|sperr|lock|install|backup|cache|smtp|proxy|superadmin|admin)/i;
		const chosen = settings.filter((s) => !risky.test(s.name)).slice(0, 12);
		expect(chosen.length, 'Keine sicheren Select-Einstellungen gefunden').toBeGreaterThan(0);
		for (const setting of chosen) {
			const selector = `tr:has(input[name="name"][value="${setting.name}"])`;
			const oldVal = setting.current;
			const nextVal = setting.options.find((v) => String(v) !== String(oldVal));
			expect(nextVal, `Keine Alternativoption für ${setting.name}`).toBeDefined();
			await gotoAdminPage(page, 'settings.php');
			await page.locator(selector).first().locator('select[name="value"]').selectOption(String(nextVal));
			await submitForm(page, selector);
			await gotoAdminPage(page, 'settings.php');
			await assertPersistedState(page, selector, { value: String(nextVal) }, `Settings geändert: ${setting.name}`, {
				table: 'config', where: { name: setting.name }, expected: { setting: String(nextVal) }
			});
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[select][settings] ${setting.name}: ${oldVal} -> ${nextVal} gespeichert + Reload + DB OK`);

			await page.locator(selector).first().locator('select[name="value"]').selectOption(String(oldVal));
			await submitForm(page, selector);
			await gotoAdminPage(page, 'settings.php');
			await assertPersistedState(page, selector, { value: String(oldVal) }, `Settings zurückgesetzt: ${setting.name}`, {
				table: 'config', where: { name: setting.name }, expected: { setting: String(oldVal) }
			});
		}
	});

	test('Accounts: Selects + Checkbox markieren, neu laden, DB prüfen, dann umstellen + unmarkieren', async ({ page }) => {
		test.setTimeout(240000);
		const stamp = Date.now().toString(36);
		const user = `e2e_sel_${stamp}`;
		await gotoAdminPage(page, 'accounts.php');
		const createSel = 'tr:has(input[name="new_user"])';
		const createBlock = page.locator(createSel).first();
		await createBlock.locator('input[name="name"]').fill(user);
		await createBlock.locator('input[name="password"]').fill('E2ePass123!');
		const roleSel = createBlock.locator('select[name="role"]');
		const instSel = createBlock.locator('select[name="institut"]');
		const roleOpts = (await roleSel.locator('option').evaluateAll((os) => os.map((o) => ({ value: o.value, disabled: o.disabled })))).filter((o) => o.value && !o.disabled);
		const instOpts = (await instSel.locator('option').evaluateAll((os) => os.map((o) => ({ value: o.value, disabled: o.disabled })))).filter((o) => o.value && !o.disabled);
		expect(roleOpts.length, 'Keine Rollen-Optionen').toBeGreaterThan(0);
		const pickedRole = String(roleOpts[roleOpts.length - 1].value);
		await roleSel.selectOption(pickedRole);
		let pickedInst = '';
		if (instOpts.length) {
			pickedInst = String(instOpts[instOpts.length - 1].value);
			await instSel.selectOption(pickedInst);
		}
		await selectUnusedDozent(page, createBlock);
		const cb = createBlock.locator('input[type="checkbox"][name="barrierefrei"]');
		if (await cb.isChecked()) await cb.uncheck();
		await cb.check();
		await submitForm(page, createSel, { allowAlertRegex: 'Der Dozent hatte bereits einen Account\\.' });
		const text = await page.locator('body').innerText();
		expect(text).toMatch(/erfolgreich|angelegt|eingetragen|Benutzer/i);
		const rows = dbLookup('users', { username: user });
		expect(rows.length, `Benutzer ${user} nicht in DB`).toBeGreaterThan(0);
		const userId = rows[0].id;
		const editSel = `tr:has(input[name="id"][value="${userId}"])`;
		await gotoAdminPage(page, 'accounts.php');
		const expectedCreate = { role: pickedRole, barrierefrei: true };
		if (pickedInst) expectedCreate.institut = pickedInst;
		await assertPersistedState(page, editSel, expectedCreate, `Accounts neu angelegt + Reload: ${user}`, {
			table: 'view_user_to_role', where: { username: user }, expected: { role_id: pickedRole, barrierefrei: '1', ...(pickedInst ? { institut_id: pickedInst } : {}) }
		});
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[select/checkbox][accounts] Anlegen: Rolle=${pickedRole}, Institut=${pickedInst || 'hidden'}, barrierefrei=markiert -> DB/Reload OK`);

		const editBlock = page.locator(editSel).first();
		await editBlock.locator('select[name="role"]').selectOption(roleOpts[0].value);
		const nextRole = String(roleOpts[0].value);
		let nextInst = '';
		if (instOpts.length) {
			const currentInst = await editBlock.locator('select[name="institut"]').inputValue();
			const alt = instOpts.find((o) => String(o.value) !== String(currentInst)) || instOpts[0];
			nextInst = String(alt.value);
			await editBlock.locator('select[name="institut"]').selectOption(nextInst);
		}
		await editBlock.locator('input[name="barrierefrei"]').uncheck();
		await submitForm(page, editSel);
		await gotoAdminPage(page, 'accounts.php');
		const expectedEdit = { role: nextRole, barrierefrei: false };
		if (nextInst) expectedEdit.institut = nextInst;
		await assertPersistedState(page, editSel, expectedEdit, `Accounts bearbeitet + Reload: ${user}`, {
			table: 'view_user_to_role', where: { username: user }, expected: { role_id: nextRole, barrierefrei: '0', ...(nextInst ? { institut_id: nextInst } : {}) }
		});
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[select/checkbox][accounts] Bearbeiten: Rolle=${nextRole}, Institut=${nextInst || 'hidden'}, barrierefrei=unmarkiert -> DB/Reload OK`);
	});
});
