const { test, expect } = require('../../fixtures');
const { meta, gotoAdminPage, assertNoPhpFailure, dbLookup, dbQuery, collectPageDiagnostics, hasControlValue, SQLI_PAYLOADS } = require('../../helpers');

const configs = [
	{ file: 'gebaeude.php', marker: 'E2E Gebäude' },
	{ file: 'bereiche.php', marker: 'E2E Bereich' },
	{ file: 'pruefungstypen.php', marker: 'E2E Prüfungstyp' },
	{ file: 'titel.php', marker: 'E2E Titel' },
	{ file: 'institute.php', marker: 'E2E Institut' },
	{ file: 'dozenten.php', marker: 'E2E Dozent' },
	{ file: 'sprachen.php', marker: 'E2E Sprache' },
	{ file: 'veranstaltungstypen.php', marker: 'E2E Veranstaltungstyp' },
	{ file: 'faecher.php', marker: 'E2E Fach' },
	{ file: 'pruefung_zeitraum.php', marker: 'E2E Zeitraum' },
	{ file: 'pruefungsaemter.php', marker: 'E2E Prüfungsamt' }
];

function columnFor(field) {
	let f = field.replace(/^new_/, '');
	if (f === 'faculty_name') return 'name';
	f = f.replace(/^(dozent|gebaeude|veranstaltungstyp|pruefungstyp|titel|pruefungsamt)_/, '');
	return f;
}
function hashStr(stamp) {
	let h = 2166136261;
	for (let i = 0; i < stamp.length; i++) {
		h ^= stamp.charCodeAt(i);
		h = Math.imul(h, 16777619) >>> 0;
	}
	return h >>> 0;
}
function shortAbk(stamp, len) {
	const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
	let h = hashStr(stamp);
	let out = '';
	for (let i = 0; i < len; i++) {
		out += chars[h % chars.length];
		h = Math.floor(h / chars.length) + ((h * 33) >>> 0);
	}
	if (len <= 2 && ['DE', 'EN', 'VL', 'SE', 'VO', 'TU'].includes(out)) out = out[0] + 'Q';
	return out;
}
function valueFor(field, type, stamp, abkLen = 9) {
	const f = field.toLowerCase();
	if (f.includes('abkuerzung')) return shortAbk(stamp, abkLen);
	if (f.includes('email')) return `e2e-${stamp}@example.org`;
	if (f.includes('start_nr') || f.includes('startnr') || f.includes('wie_oft') || f.includes('order_key') || f.includes('semester') || f.includes('jahr')) return String(1000 + (hashStr(stamp) % 8000));
	if (f.includes('date') || f.includes('termin')) return '2099-12-31';
	if (f.includes('url')) return 'https://example.org/e2e';
	if (type === 'number') return String(10 + (hashStr(stamp) % 80));
	if (type === 'textarea') return `E2E Textarea ${field} ${stamp}`;
	return `E2E ${field} ${stamp}`;
}
function sqlPayloadFor(field, type, variant = 0) {
	const base = SQLI_PAYLOADS[variant % SQLI_PAYLOADS.length].value;
	if (type === 'number' || /nr$|_nr$|id$/.test(field)) return `1 ${base}`;
	if (type === 'date') return `2099-01-01 ${base}`;
	if (type === 'email') return `${base}@example.org`;
	return `${base} ${field}`;
}

async function getCreateFields(page) {
	return page.evaluate(() => {
		const hidden = document.querySelector('input[name^="create_"]');
		if (!hidden) return null;
		const block = hidden.closest('tr') || hidden.closest('form') || hidden.parentElement;
		const scope = hidden.closest('tr') ? 'tr' : 'form';
		return {
			hiddenName: hidden.getAttribute('name'),
			scope,
			table: hidden.getAttribute('name').replace(/^create_/, ''),
			fields: Array.from(block.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="file"]),textarea,select')).map((el) => ({
				name: el.getAttribute('name'),
				tag: el.tagName.toLowerCase(),
				type: (el.getAttribute('type') || '').toLowerCase(),
				options: el.tagName.toLowerCase() === 'select' ? Array.from(el.options).map((o) => ({ value: o.value, text: (o.text || '').trim() })) : []
			})).filter((f) => f.name)
		};
	});
}

async function submitCreate(page, form, values, options = {}) {
	const block = page.locator(form).first();
	await block.scrollIntoViewIfNeeded().catch(() => {});
	for (const [name, value] of Object.entries(values)) {
		const loc = block.locator(`[name="${name}"]`).first();
		await loc.waitFor({ state: 'visible', timeout: 10000 });
		const info = await loc.evaluate((el) => ({ tag: el.tagName.toLowerCase(), type: (el.getAttribute('type') || '').toLowerCase(), options: el.tagName.toLowerCase() === 'select' ? Array.from(el.options).map((o) => o.value) : [] }));
		if (info.tag === 'select') {
			const opts = info.options.filter(Boolean);
			if (opts.length) await loc.selectOption(opts[Math.min(1, opts.length - 1)]);
		} else {
			await loc.fill(String(value));
		}
	}
	const submit = block.locator('input[type="submit"][value="Speichern"], button[type="submit"]').first();
	expect(await submit.count(), `Speichern-Button fehlt im Block ${form}`).toBeGreaterThan(0);
	await Promise.all([
		page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
		submit.click()
	]);
	await page.waitForLoadState('domcontentloaded').catch(() => {});
	await assertNoPhpFailure(page, null, options);
	return page.locator('body').innerText().catch(() => '');
}

for (const [cfgIndex, cfg] of configs.entries()) {
	test(`Systematische Formprüfung: ${cfg.file} (jedes Feld leer/SQLi/valide/Edit + DB-Prüfung)`, async ({ page }) => {
		test.setTimeout(300000);
		const stamp = Date.now().toString(36);
		await gotoAdminPage(page, cfg.file);
		const info = await getCreateFields(page);
		if (!info) {
			const diag = await collectPageDiagnostics(page, `Create-Formular fehlt auf ${cfg.file}`);
			throw new Error(`Create-Formular auf ${cfg.file} nicht gefunden: kein input[name^="create_"] im DOM.\n${diag}`);
		}
		const form = info.scope === 'tr' ? `tr:has(input[name="${info.hiddenName}"])` : `form:has(input[name="${info.hiddenName}"])`;
		const fields = info.fields;
		expect(fields.length).toBeGreaterThan(0);
		const abkLen = info.table === 'language' ? 2 : 9;
		const valid = {};
		for (const f of fields) valid[f.name] = valueFor(f.name, f.type, stamp, abkLen);
		let uniqueSeq = 0;
		const makeFresh = (tag) => {
			const suffix = `${stamp}_${tag}_${++uniqueSeq}`;
			const fresh = {};
			for (const g of fields) fresh[g.name] = valueFor(g.name, g.type, suffix, abkLen);
			if (fresh.new_faculty_name !== undefined) fresh.new_faculty_name = `E2E Fresh ${suffix}`;
			if (fresh.new_dozent_first_name !== undefined) fresh.new_dozent_first_name = `E2E${uniqueSeq}`;
			return fresh;
		};

		for (let fieldIdx = 0; fieldIdx < fields.length; fieldIdx++) {
			const f = fields[fieldIdx];
			const missingFresh = makeFresh('missing_' + fieldIdx);
			const oneMissing = { ...missingFresh, [f.name]: '' };
			await gotoAdminPage(page, cfg.file);
			const missingText = await submitCreate(page, form, oneMissing, { allowAlerts: true });
			expect(missingText, `SQL-Fehler bei leerem Feld ${cfg.file}.${f.name}`).not.toMatch(/SQL syntax|mysqli_sql_exception|You have an error in your SQL|Duplicate entry/i);
			if (!/erfolgreich|existierte|muss|darf nicht|konnte nicht|Fehler|warning|error|nicht|keine ganze Zahl|ungültig|ungueltig|nicht erlaubt/i.test(missingText)) {
				if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[systematic][${cfg.file}] ${f.name}: leeres Feld wird ohne Meldung ignoriert (kein Datenbank-/PHP-Fehler)`);
			}
			await dbQuery('SHOW TABLES LIKE "users"');

			const injectFresh = makeFresh('inject_' + fieldIdx);
			const inject = { ...injectFresh, [f.name]: sqlPayloadFor(f.name, f.type, cfgIndex * 2 + fieldIdx) };
			await gotoAdminPage(page, cfg.file);
			const injectText = await submitCreate(page, form, inject, { allowAlerts: true });
			expect(injectText).not.toMatch(/SQL syntax|mysqli_sql_exception|You have an error in your SQL/i);
			const usersTables = await dbQuery('SHOW TABLES LIKE "users"');
			expect(usersTables.length).toBeGreaterThan(0);
			expect(injectText, `SQLi-Prüfung ohne erwartete Reaktion: ${cfg.file} Feld ${f.name} Wert ${JSON.stringify(inject[f.name])}\n${await collectPageDiagnostics(page, 'sqli ' + cfg.file + ' ' + f.name)}`).toMatch(/erfolgreich|existierte|muss|darf nicht|konnte nicht|Fehler|warning|error|nicht|keine ganze Zahl|ungültig|ungueltig|nicht erlaubt/i);
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[systematic][${cfg.file}] ${f.name} (${f.tag}/${f.type}) leer+SQLi getestet`);
		}

		await gotoAdminPage(page, cfg.file);
		const createMarker = `${cfg.marker} ${stamp}`;
		const first = fields[0];
		valid[first.name] = valueFor(first.name, first.type, stamp, abkLen);
		if (first.name === 'new_faculty_name') valid[first.name] = createMarker;
		if (first.name === 'new_gebaeude_name') valid[first.name] = createMarker;
		if (first.name === 'new_dozent_first_name') valid[first.name] = 'E2E';
		if (first.name === 'new_titel_abkuerzung') valid[first.name] = 'ET' + stamp.slice(-4);
		const okText = await submitCreate(page, form, valid);
		expect(okText, `Erfolgsmeldung fehlt auf ${cfg.file} beim Anlegen mit ${JSON.stringify(valid)}\n${await collectPageDiagnostics(page, 'anlegen ' + cfg.file)}`).toMatch(/erfolgreich eingetragen|erfolgreich eingefügt|erfolgreich geändert/i);
		const firstCol = columnFor(first.name);
		let lookupVal = valid[first.name];
		if (first.name === 'new_dozent_first_name') {
			const second = fields.find((x) => x.name !== first.name);
			lookupVal = valid[second.name];
			const rows = dbLookup(info.table, { [columnFor(second.name)]: lookupVal });
			expect(rows.length, `DB-Eintrag fehlt für ${cfg.file}`).toBeGreaterThan(0);
			const editVal = `E2E${stamp}`;
			const editBlock = page.locator('tr').filter({ has: page.locator(`input[value="${lookupVal}"]`) }).first();
			const editForm = (await editBlock.count()) ? editBlock : page.locator(`form:has(input[value="${lookupVal}"])`).first();
			expect(await editForm.count(), `Edit-Block für ${lookupVal} fehlt`).toBeGreaterThan(0);
			await editForm.locator(`[name="${second.name.replace(/^new_/, '')}"]`).fill(editVal);
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
				editForm.locator('input[type="submit"][value="Speichern"]').first().click()
			]);
			await page.waitForLoadState('domcontentloaded').catch(() => {});
			await assertNoPhpFailure(page);
			const rows2 = dbLookup(info.table, { [columnFor(second.name)]: editVal });
			expect(rows2.length, `Edit-DB-Eintrag fehlt für ${cfg.file}`).toBeGreaterThan(0);
			expect(await hasControlValue(page, editVal), `Editierter Wert ${editVal} ist nach Reload nicht sichtbar (${cfg.file})`).toBe(true);
			return;
		}
		const rows = dbLookup(info.table, { [firstCol]: lookupVal });
		expect(rows.length, `DB-Eintrag fehlt für ${cfg.file}: ${firstCol}=${lookupVal}; Seite zeigt: ${JSON.stringify((await page.locator('body').innerText()).slice(0, 600))}\n${await collectPageDiagnostics(page, 'DB-Lookup ' + cfg.file)}`).toBeGreaterThan(0);
		expect(await hasControlValue(page, lookupVal), `Angelegter Wert ${lookupVal} ist nach Reload nicht im Formularfeld sichtbar (${cfg.file})`).toBe(true);

		const editVal = `${lookupVal} EDIT`;
		const editRow = page.locator('tr').filter({ has: page.locator(`input[value="${lookupVal}"]`) }).first();
		const editForm = (await editRow.count()) ? editRow : page.locator(`form:has(input[value="${lookupVal}"])`).first();
		expect(await editForm.count(), `Edit-Formular/Zeile fehlt auf ${cfg.file}`).toBeGreaterThan(0);
		const editField = editForm.locator(`[name="${first.name.replace(/^new_/, '')}"]`).first();
		await editField.fill(editVal);
		await Promise.all([
			page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
			editForm.locator('input[type="submit"][value="Speichern"]').first().click()
		]);
		await page.waitForLoadState('domcontentloaded').catch(() => {});
		await assertNoPhpFailure(page);
		const editedRows = dbLookup(info.table, { [firstCol]: editVal });
		expect(editedRows.length, `Edit nicht in DB für ${cfg.file}: ${firstCol}=${editVal}; alter Wert ${lookupVal} noch vorhanden? ${JSON.stringify(dbLookup(info.table, { [firstCol]: lookupVal }).length)}\n${await collectPageDiagnostics(page, 'Edit-DB ' + cfg.file)}`).toBeGreaterThan(0);
		expect(await hasControlValue(page, editVal), `Editierter Wert ${editVal} ist nach Reload nicht im Formularfeld sichtbar (${cfg.file})`).toBe(true);
	});
}
