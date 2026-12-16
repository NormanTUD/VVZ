const { test, expect } = require('../../fixtures');
const { meta, pages, byFile, assertNoPhpFailure, dbQuery } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';
const cleanTerm = (value) => String(value ?? '').trim();

async function searchJson(req, term) {
	const resp = await req.get(`search.php?term=${encodeURIComponent(term)}`, { failOnStatusCode: false, maxRedirects: 5 });
	expect(resp.status(), `Suche "${term}": HTTP-Status`).toBeLessThan(500);
	const body = await resp.text();
	expect(body, `Suche "${term}": PHP-/SQL-Fehler`).not.toMatch(/Fatal error|Parse error|Warning:|Notice:|Deprecated:|mysqli_sql_exception|Undefined array/i);
	let parsed;
	try { parsed = JSON.parse(body); } catch (e) { throw new Error(`Suche "${term}": ungültiges JSON: ${body.slice(0, 400)}`); }
	expect(Array.isArray(parsed), `Suche "${term}": kein JSON-Array`).toBe(true);
	return parsed;
}

function hasResult(results, { category, needles = [], idPattern = null }) {
	return results.some((item) => {
		if (category && item.category !== category) return false;
		const text = `${item.id || ''} ${item.label || ''} ${item.value || ''} ${item.raw || ''}`.toLowerCase();
		for (const n of needles) if (n !== null && n !== undefined && !text.includes(String(n).toLowerCase())) return false;
		if (idPattern && !idPattern.test(String(item.id || ''))) return false;
		return true;
	});
}

test.describe('Suchvollständigkeit: automatisch alle DB-Datensätze über Suche/Filter finden', () => {
	test('Admin-Suche findet automatisch alle Seiten, Veranstaltungen, Dozenten, Module, Studiengänge, Institute, Prüfungsnummern und Gebäude', async ({ page }) => {
		test.setTimeout(900000);
		await page.goto('admin', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page);
		const req = page.context().request;

		const pageRows = await dbQuery('SELECT id, name FROM page WHERE show_in_navigation = \'1\' ORDER BY id');
		for (const row of pageRows) {
			const term = cleanTerm(row.name);
			if (!term) continue;
			const results = await searchJson(req, term);
			const idPattern = new RegExp(`goto_page=admin\\?(?:page|show_items)=${Number(row.id)}$`);
			expect(hasResult(results, { category: 'Seite', needles: [term], idPattern }), `Admin-Suche findet Seite #${row.id} "${row.name}" nicht`).toBe(true);
		}

		const events = await dbQuery('SELECT id, name FROM veranstaltung ORDER BY id');
		for (const ev of events) {
			const term = cleanTerm(ev.name);
			if (!term) continue;
			const results = await searchJson(req, term);
			expect(hasResult(results, { category: 'Veranstaltung', needles: [term], idPattern: new RegExp(`(?:&|\\?)id=${Number(ev.id)}$`) }), `Admin-Suche findet Veranstaltung #${ev.id} "${ev.name}" nicht`).toBe(true);
		}

		const dozenten = await dbQuery('SELECT id, first_name, last_name FROM dozent ORDER BY id');
		for (const d of dozenten) {
			const candidates = [d.last_name, d.first_name].map(cleanTerm).filter(Boolean);
			let found = false;
			for (const term of candidates) {
				const matchCount = dozenten.filter((x) => String(x.last_name || '').toLowerCase().includes(String(term).toLowerCase()) || String(x.first_name || '').toLowerCase().includes(String(term).toLowerCase())).length;
				if (matchCount > 25) continue; // Suchlimit 25, dann ist ein anderer Name des Dozenten der eindeutige Suchbegriff
				const results = await searchJson(req, term);
				if (hasResult(results, { category: 'Dozent', needles: [d.last_name, d.first_name].map(cleanTerm).filter(Boolean), idPattern: new RegExp(`dozent_id=${Number(d.id)}$`) })) {
					found = true;
					break;
				}
			}
			expect(found, `Admin-Suche findet Dozent #${d.id} "${d.first_name} ${d.last_name}" nicht`).toBe(true);
		}

		const moduleRows = await dbQuery('SELECT id, name FROM modul ORDER BY id');
		for (const m of moduleRows) {
			const term = cleanTerm(m.name);
			if (!term) continue;
			const results = await searchJson(req, term);
			expect(hasResult(results, { category: 'Modul', needles: [term] }), `Admin-Suche findet Modul #${m.id} "${m.name}" nicht`).toBe(true);
		}

		const stgRows = await dbQuery('SELECT id, name FROM studiengang ORDER BY id');
		for (const s of stgRows) {
			const term = cleanTerm(s.name);
			if (!term) continue;
			const results = await searchJson(req, term);
			expect(hasResult(results, { category: 'Studiengang', needles: [term], idPattern: new RegExp(`studiengang=${Number(s.id)}$`) }), `Admin-Suche findet Studiengang #${s.id} "${s.name}" nicht`).toBe(true);
		}

		const instRows = await dbQuery('SELECT id, name FROM institut ORDER BY id');
		for (const i of instRows) {
			const term = cleanTerm(i.name);
			if (!term) continue;
			const results = await searchJson(req, term);
			expect(hasResult(results, { category: 'Institut', needles: [term], idPattern: new RegExp(`institut=${Number(i.id)}$`) }), `Admin-Suche findet Institut #${i.id} "${i.name}" nicht`).toBe(true);
		}

		const pnRows = await dbQuery('SELECT id, pruefungsnummer FROM pruefungsnummer ORDER BY id');
		for (const p of pnRows) {
			const term = cleanTerm(p.pruefungsnummer);
			if (!term) continue;
			const results = await searchJson(req, term);
			expect(hasResult(results, { category: 'Prüfungsnummer', needles: [term], idPattern: new RegExp(`pruefungsnummer_id=${Number(p.id)}$`) }), `Admin-Suche findet Prüfungsnummer #${p.id} "${p.pruefungsnummer}" nicht`).toBe(true);
		}

		const gebRows = await dbQuery('SELECT id, abkuerzung, name FROM gebaeude ORDER BY id');
		for (const g of gebRows) {
			const term = cleanTerm(g.name) || cleanTerm(g.abkuerzung);
			if (!term) continue;
			const results = await searchJson(req, term);
			expect(hasResult(results, { category: 'Gebäude', needles: [term], idPattern: new RegExp(`gebaeude=${Number(g.id)}$`) }), `Admin-Suche findet Gebäude #${g.id} "${term}" nicht`).toBe(true);
		}

		// Groß-/Kleinschreibung darf die Suche nicht verhindern.
		if (events.length) {
			const term = events[0].name.toUpperCase();
			const results = await searchJson(req, term);
			expect(hasResult(results, { category: 'Veranstaltung', needles: [events[0].name] }), 'Admin-Suche ist nicht case-insensitiv').toBe(true);
		}

		// Fantasieterm darf keine Treffer liefern.
		const none = await searchJson(req, `__E2E_SEARCH_${Date.now()}__`);
		expect(none.length, 'Admin-Suche liefert Treffer für Fantasieterm').toBe(0);
	});

	test('öffentliche Suche findet automatisch alle Veranstaltungen, Studiengänge, Prüfungsnummern und Gebäude, ohne Admin-Daten zu leaken', async ({ browser }) => {
		test.setTimeout(600000);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			const req = ctx.request;
			const events = await dbQuery('SELECT id, name FROM veranstaltung ORDER BY id');
			for (const ev of events) {
				const term = cleanTerm(ev.name);
				if (!term) continue;
				const results = await searchJson(req, term);
				expect(hasResult(results, { category: 'Veranstaltung', needles: [term], idPattern: new RegExp(`startseite\\?veranstaltung=${Number(ev.id)}$`) }), `Öffentliche Suche findet Veranstaltung #${ev.id} "${ev.name}" nicht oder verlinkt falsch`).toBe(true);
				expect(results.some((x) => /admin\?page=/.test(String(x.id || ''))), 'Öffentliche Suche leakt Admin-Veranstaltungslink').toBe(false);
			}
			const stgRows = await dbQuery('SELECT id, name FROM studiengang ORDER BY id');
			for (const s of stgRows) {
				const term = cleanTerm(s.name);
				if (!term) continue;
				const results = await searchJson(req, term);
				expect(hasResult(results, { category: 'Studiengang', needles: [term], idPattern: new RegExp(`studiengang=${Number(s.id)}$`) }), `Öffentliche Suche findet Studiengang #${s.id} "${s.name}" nicht`).toBe(true);
			}
			const pnRows = await dbQuery('SELECT id, pruefungsnummer FROM pruefungsnummer ORDER BY id');
			for (const p of pnRows) {
				const term = cleanTerm(p.pruefungsnummer);
				if (!term) continue;
				const results = await searchJson(req, term);
				expect(hasResult(results, { category: 'Prüfungsnummer', needles: [term], idPattern: new RegExp(`pruefungsnummer_id=${Number(p.id)}$`) }), `Öffentliche Suche findet Prüfungsnummer #${p.id} "${p.pruefungsnummer}" nicht`).toBe(true);
			}
			const gebRows = await dbQuery('SELECT id, abkuerzung, name FROM gebaeude ORDER BY id');
			for (const g of gebRows) {
				const term = cleanTerm(g.name) || cleanTerm(g.abkuerzung);
				if (!term) continue;
				const results = await searchJson(req, term);
				expect(hasResult(results, { category: 'Gebäude', needles: [term], idPattern: new RegExp(`gebaeude=${Number(g.id)}$`) }), `Öffentliche Suche findet Gebäude #${g.id} "${term}" nicht`).toBe(true);
			}
			const pagesSample = pages.slice(0, 10);
			for (const p of pagesSample) {
				const results = await searchJson(req, p.name);
				expect(results.some((x) => x.category === 'Seite'), `Öffentliche Suche leakt Admin-Seite "${p.name}"`).toBe(false);
			}
			const wildcard = await searchJson(req, '%');
			for (const item of wildcard) {
				const text = `${item.label || ''} ${item.value || ''} ${item.raw || ''}`;
				expect(text, 'Wildcard-Suche "%" liefert Treffer ohne literal enthaltenes "%"').toContain('%');
			}
		} finally {
			await ctx.close();
		}
	});

	test('Startseiten-Filter finden automatisch jede Veranstaltung über Name, Dozent, Typ, Wochentag, Stunde und Modul', async ({ browser }) => {
		test.setTimeout(900000);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const page = await ctx.newPage();
		try {
			const events = await dbQuery('SELECT * FROM veranstaltung ORDER BY id');
			for (const ev of events) {
				if (!ev.name || !ev.semester_id || !ev.institut_id) continue;
				const metaRows = await dbQuery(`SELECT * FROM veranstaltung_metadaten WHERE veranstaltung_id = ${Number(ev.id)} LIMIT 1`);
				const evMeta = metaRows[0] || {};
				if (!evMeta.wochentag || !evMeta.stunde) continue; // Ohne Terminmetadaten nicht in der Startseitenliste
				const base = `startseite?studiengang=alle&semester=${Number(ev.semester_id)}&institut=${Number(ev.institut_id)}`;
				const cases = [
					{ url: `${base}&vltitel=${encodeURIComponent(ev.name)}`, label: 'vltitel exakt' },
					{ url: `${base}&vltitel=${encodeURIComponent(ev.name.toLowerCase())}`, label: 'vltitel lowercase' },
					{ url: `${base}&dozent=${Number(ev.dozent_id)}`, label: 'dozent' },
					{ url: `${base}&veranstaltungstyp_id=${Number(ev.veranstaltungstyp_id)}`, label: 'veranstaltungstyp' }
				];
				if (evMeta.wochentag) cases.push({ url: `${base}&wochentag=${encodeURIComponent(evMeta.wochentag)}`, label: 'wochentag' });
				if (evMeta.stunde) cases.push({ url: `${base}&stunde=${encodeURIComponent(evMeta.stunde)}`, label: 'stunde' });
				if (ev.gebaeude_id) cases.push({ url: `${base}&gebaeude=${Number(ev.gebaeude_id)}`, label: 'gebaeude' });
				for (const c of cases) {
					const resp = await page.goto(c.url, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
					await assertNoPhpFailure(page, resp);
					const text = await page.locator('body').innerText();
					expect(text, `Startseiten-Filter ${c.label} findet "${ev.name}" (#${ev.id}) nicht`).toContain(ev.name);
				}
				const modRows = await dbQuery(`SELECT DISTINCT modul_id FROM view_veranstaltung_nach_modul WHERE veranstaltung_id = ${Number(ev.id)}`);
				for (const m of modRows) {
					const resp = await page.goto(`${base}&modul=${Number(m.modul_id)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
					await assertNoPhpFailure(page, resp);
					expect(await page.locator('body').innerText(), `Modul-Filter ${m.modul_id} findet Veranstaltung "${ev.name}" nicht`).toContain(ev.name);
				}
			}
			const stgRows = await dbQuery('SELECT id, name FROM studiengang ORDER BY id');
			for (const s of stgRows) {
				const linked = await dbQuery(`SELECT v.id, v.name FROM view_veranstaltung_nach_studiengang vs JOIN veranstaltung v ON v.id = vs.veranstaltung_id WHERE vs.studiengang_id = ${Number(s.id)} LIMIT 10`);
				for (const ev of linked) {
					const resp = await page.goto(`startseite?studiengang=${Number(s.id)}&semester=${Number(ev.semester_id || meta.fake.semesterId)}&institut=${Number(ev.institut_id || meta.fake.instituteId)}&vltitel=${encodeURIComponent(ev.name)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
					await assertNoPhpFailure(page, resp);
					expect(await page.locator('body').innerText(), `Studiengangsfilter ${s.name} findet "${ev.name}" nicht`).toContain(ev.name);
				}
			}
		} finally {
			await ctx.close();
		}
	});

	test('Admin-Filter (Veranstaltungen/Studiengänge/Module) finden automatisch die passenden DB-Datensätze', async ({ page }) => {
		test.setTimeout(900000);
		const pageSearchText = async () => {
			const text = await page.locator('body').innerText();
			const controlValues = await page.locator('input:not([type="hidden"]), textarea, select').evaluateAll((els) => els.map((el) => el.value || '').join('\n'));
			return `${text}\n${controlValues}`;
		};
		const events = await dbQuery('SELECT * FROM veranstaltung ORDER BY id');
		for (const ev of events) {
			const term = cleanTerm(ev.name);
			if (!term || !ev.semester_id || !ev.dozent_id) continue;
			const url = `admin?page=${byFile['veranstaltungen.php']}&semester=${Number(ev.semester_id)}&dozent_id=${Number(ev.dozent_id)}&institut=${Number(ev.institut_id)}`;
			const resp = await page.goto(url, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
			expect(await pageSearchText(), `Admin-Veranstaltungsfilter findet "${ev.name}" nicht`).toContain(term);
		}
		const stgRows = await dbQuery('SELECT id, name, institut_id FROM studiengang ORDER BY id');
		for (const s of stgRows) {
			const term = cleanTerm(s.name);
			if (!s.institut_id || !term) continue;
			const resp = await page.goto(`admin?page=${byFile['studiengang.php']}&institut=${Number(s.institut_id)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
			expect(await pageSearchText(), `Admin-Studiengangsfilter findet "${s.name}" nicht`).toContain(term);
		}
		const modRows = await dbQuery('SELECT DISTINCT ms.studiengang_id, ms.modul_id, ms.name FROM view_modul_semester ms ORDER BY ms.studiengang_id, ms.modul_id');
		for (const m of modRows) {
			const term = cleanTerm(m.name);
			if (!m.studiengang_id || !term) continue;
			const resp = await page.goto(`admin?page=${byFile['modul_nach_semester.php']}&studiengang=${Number(m.studiengang_id)}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
			expect(await pageSearchText(), `Admin-Modulfilter Studiengang ${m.studiengang_id} findet "${m.name}" nicht`).toContain(term);
		}
	});
});
