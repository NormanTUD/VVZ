const { test, expect } = require('../../fixtures');
const { pages, meta, assertNoPhpFailure, dbQuery, dbLookup } = require('../../helpers');

const BAD_RESPONSE = /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|Call to undefined|mysqli_sql_exception|Undefined (array key|variable|property|index)|Trying to access array offset on|Cannot access offset|Attempt to read property|SQL syntax|Stack trace:|#0 \/|\/var\/www\//i;

function sqlStr(value) {
	return "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

test.describe('HTML-/Form-Invarianten, Linkprüfung und gespeicherte XSS-Angriffe', () => {
	test('alle Admin-Seiten: doppelte IDs, Formular-method, enctype, Button-Typen, Namen', async ({ page }) => {
		test.setTimeout(900000);
		const issues = [];
		for (const p of pages) {
			await page.goto(`admin?page=${p.id}`, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page);
			const pageIssues = await page.evaluate(() => {
				const out = [];
				const ids = new Map();
				for (const el of document.querySelectorAll('[id]')) {
					const id = el.getAttribute('id');
					if (!id) continue;
					if (!ids.has(id)) ids.set(id, []);
					ids.get(id).push(el.tagName.toLowerCase());
				}
				for (const [id, tags] of ids) {
					if (tags.length > 1) out.push(`doppelte DOM-ID "${id}" (${tags.join(', ')})`);
				}
				const forms = Array.from(document.querySelectorAll('form'));
				forms.forEach((form, idx) => {
					const action = form.getAttribute('action') || '';
					const method = (form.getAttribute('method') || '').toLowerCase();
					const hiddenNames = Array.from(form.querySelectorAll('input[type="hidden"]')).map((x) => x.getAttribute('name') || '');
					const text = (form.innerText || '').slice(0, 1500);
					const mutating = hiddenNames.some((n) => /^(create_|update_|delete|new_user|import_|upload|commit_)/.test(n)) || /Speichern|Löschen|Anlegen|Hinzufügen|Importieren|Hochladen|Absenden|Ändern/i.test(text);
					const label = `${form.tagName.toLowerCase()} #${idx} action="${action}"`;
					if (mutating && method !== 'post') out.push(`${label}: veränderndes Formular ohne method=post`);
					if (/^\s*javascript:/i.test(action)) out.push(`${label}: action mit javascript:-URL`);
					if (form.querySelector('input[type="file"]') && !/^multipart\/form-data/i.test(form.getAttribute('enctype') || '')) out.push(`${label}: Datei-Upload ohne enctype=multipart/form-data`);
					form.querySelectorAll('button:not([type])').forEach((b) => out.push(`${label}: <button> ohne type-Attribut (Default submit): "${(b.innerText || b.value || '').trim().slice(0, 60)}"`));
					form.querySelectorAll('button[type], input[type="submit"], input[type="button"], input[type="reset"], input[type="image"]').forEach(() => {});
					form.querySelectorAll('input:not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"]), select, textarea').forEach((el) => {
						if (el.disabled) return;
						if (!el.getAttribute('name')) out.push(`${label}: <${el.tagName.toLowerCase()}> ohne name-Attribut`);
					});
					const nameCounts = new Map();
					form.querySelectorAll('[name]').forEach((el) => {
						const type = String(el.getAttribute('type') || '').toLowerCase();
						if (type === 'checkbox' || type === 'radio') return;
						const name = el.getAttribute('name');
						nameCounts.set(name, (nameCounts.get(name) || 0) + 1);
					});
					for (const [name, n] of nameCounts) {
						if (n > 1) out.push(`${label}: mehrfaches Feld name="${name}" (${n}x, kein Checkbox/Radio)`);
					}
				});
				return out;
			});
			for (const issue of pageIssues) issues.push(`${p.file} (#${p.id}): ${issue}`);
		}
		expect(issues, `HTML-/Formularprobleme auf Admin-Seiten:\n${issues.join('\n')}`).toEqual([]);
	});

	test('alle Admin-Seiten: interne Links und Assets sind erreichbar und fehlerfrei', async ({ page }) => {
		test.setTimeout(900000);
		const req = page.context().request;
		const urls = new Map();
		for (const p of pages) {
			const resp = await page.goto(`admin?page=${p.id}`, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, resp);
			const found = await page.evaluate(() => {
				const out = [];
				const skip = /(?:^#|^javascript:|^mailto:|^tel:)/i;
				for (const el of document.querySelectorAll('a[href], link[href], script[src], img[src], source[src]')) {
					const raw = el.getAttribute('href') || el.getAttribute('src') || '';
					if (!raw || skip.test(raw)) continue;
					try {
						const u = new URL(raw, location.href);
						if (u.origin !== location.origin || !/^https?:$/.test(u.protocol)) continue;
						const rel = u.pathname + u.search;
						if (/logout|abmelden|delete|loeschen|löschen|reset|initialdatensatz|new_demo_uni|backup|export\/delete/i.test(rel)) continue;
						out.push(rel);
					} catch (e) {}
				}
				for (const form of document.querySelectorAll('form[action]')) {
					const action = form.getAttribute('action') || '';
					if (!action || skip.test(action)) continue;
					try {
						const u = new URL(action, location.href);
						if (u.origin === location.origin && /^https?:$/.test(u.protocol)) {
							const rel = u.pathname + u.search;
							if (!/logout|abmelden|delete|loeschen|löschen|reset|initialdatensatz|new_demo_uni/i.test(rel)) out.push(rel);
						}
					} catch (e) {}
				}
				return out;
			});
			for (const url of found) if (!urls.has(url)) urls.set(url, p.file);
		}
		let checked = 0;
		const failures = [];
		for (const [url, from] of urls) {
			const resp = await req.get(url, { failOnStatusCode: false, maxRedirects: 5 });
			const body = await resp.text().catch(() => '');
			checked++;
			if (resp.status() >= 500) failures.push(`${from} -> ${url}: HTTP ${resp.status()}`);
			else if (resp.status() >= 400) failures.push(`${from} -> ${url}: HTTP ${resp.status()} (Link/Asset nicht erreichbar)`);
			const ct = String(resp.headers()['content-type'] || '').toLowerCase();
			const isText = ct.includes('text/html') || ct.includes('application/xhtml') || ct.includes('application/json') || ct.startsWith('text/plain');
			if (isText && BAD_RESPONSE.test(body)) failures.push(`${from} -> ${url}: PHP/SQL/Stack-Fehler im Response`);
			if (isText && /\/var\/www\/|Stack trace:/i.test(body)) failures.push(`${from} -> ${url}: Pfad-/Stack-Leak`);
		}
		expect(failures, `Probleme bei Admin-Links/Assets:\n${failures.slice(0, 60).join('\n')}`).toEqual([]);
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[admin-links] ${urls.size} interne Links/Assets von ${pages.length} Seiten geprüft (${checked})`);
	});

	test('gespeichertes XSS in FAQ, Gebäude und Rolle bleibt in Admin und Öffentlichkeit harmlos', async ({ page }) => {
		test.setTimeout(180000);
		const stamp = Date.now().toString(36);
		const markerFaq = `E2E Matrize FAQ ${stamp}`;
		const markerGeb = `E2E Matrize Geb ${stamp}`;
		const markerRole = `E2E Matrize Rolle ${stamp}`;
		const payload = `"><img src=x onerror="window.__xss=1"><script>window.__xss=1</script>`;
		const abk = `X${stamp.slice(-6).toUpperCase()}`;
		const cleanup = async () => {
			try { await dbQuery(`DELETE FROM faq WHERE frage = ${sqlStr(markerFaq)}`); } catch (e) {}
			try { await dbQuery(`DELETE FROM gebaeude WHERE name = ${sqlStr(markerGeb + ' ' + payload)}`); } catch (e) {}
			try { await dbQuery(`DELETE FROM role WHERE name = ${sqlStr(markerRole + ' ' + payload)}`); } catch (e) {}
		};
		try {
			await dbQuery(`INSERT INTO faq (frage, antwort, wie_oft_gestellt) VALUES (${sqlStr(markerFaq)}, ${sqlStr(payload)}, 0)`);
			await dbQuery(`INSERT INTO gebaeude (abkuerzung, name) VALUES (${sqlStr(abk)}, ${sqlStr(markerGeb + ' ' + payload)})`);
			await dbQuery(`INSERT INTO role (name, beschreibung) VALUES (${sqlStr(markerRole + ' ' + payload)}, ${sqlStr('E2E XSS ' + payload)})`);
			const geb = await dbLookup('gebaeude', { name: markerGeb + ' ' + payload });
			expect(geb.length, 'XSS-Gebäude nicht angelegt').toBe(1);
			const role = await dbLookup('role', { name: markerRole + ' ' + payload });
			expect(role.length, 'XSS-Rolle nicht angelegt').toBe(1);

			const targets = [
				'admin?page=' + encodeURIComponent(String(pages.find((p) => p.file === 'faq.php').id)),
				'admin?page=' + encodeURIComponent(String(pages.find((p) => p.file === 'gebaeude.php').id)),
				'admin?page=' + encodeURIComponent(String(pages.find((p) => p.file === 'roles.php').id)),
				'faq',
				'faq.php',
				'startseite?search=' + encodeURIComponent(markerGeb),
				'startseite?vltitel=' + encodeURIComponent(payload),
				'search.php?term=' + encodeURIComponent(markerGeb)
			];
			for (const url of targets) {
				const resp = await page.goto(url, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				await assertNoPhpFailure(page, resp, { allowAlerts: true });
				const xss = await page.evaluate(() => window.__xss);
				expect(xss, `${url}: XSS wurde ausgeführt`).toBeUndefined();
				expect(await page.locator('img[src="x"]').count(), `${url}: XSS-img im DOM`).toBe(0);
				const html = await page.content();
				expect(html, `${url}: unescaped XSS-Payload im HTML`).not.toContain('<img src=x onerror="window.__xss=1">');
				expect(String(html).replace(/="[^"]*"/g, '=""').replace(/='[^']*'/g, "=''"), `${url}: unescaped script-Payload im HTML`).not.toContain('<script>window.__xss=1</script>');
			}
			const faqPage = await page.goto('faq', { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, faqPage);
			expect(await page.locator('body').innerText()).toContain(markerFaq);
		} finally {
			await cleanup();
		}
	});
});
