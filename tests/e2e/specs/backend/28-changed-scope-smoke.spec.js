const fs = require('fs');
const { test, expect } = require('../../fixtures');
const { meta, pages, assertNoPhpFailure, dbQuery, discoverParamNames } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';
const CSS_MARKER = 'vvz-e2e-css-inject';
const BAD = /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|Call to statement|Call to undefined|mysqli_sql_exception|Undefined (array key|variable|property|index)|Trying to access array offset on|SQL syntax|Stack trace:|#0 \/|\/var\/www\//i;
const PUBLIC_SAFE = new Set(['faq.php', 'docs.php', 'kontakt.php', 'impressum.php', 'zeitraster.php', 'api.php', 'search.php', 'ical.php', 'event_file.php', 'pruefungsnummer_info.php', 'print_graph.php', 'logo.php', 'startseite.php', 'admin.php']);

function changedFiles() {
	const file = process.env.E2E_CHANGED_FILES_FILE || '';
	if (!file || !fs.existsSync(file)) return [];
	return fs.readFileSync(file, 'utf8').split(/\r?\n/).map((x) => x.trim().replace(/\\/g, '/')).filter(Boolean);
}

function expectClean(resp, body, label) {
	expect(resp.status(), `${label}: HTTP-Status`).toBeLessThan(500);
	expect(body, `${label}: PHP/SQL/Stack-Fehler`).not.toMatch(BAD);
	expect(String(body).replace(/="[^"]*"/g, '=""').replace(/='[^']*'/g, "=''"), `${label}: XSS unescaped`).not.toContain('<script>window.__xss=1</script>');
	expect(body, `${label}: CSS-Injection unescaped`).not.toContain(`<div id="${CSS_MARKER}"`);
}

test.describe('Changed-Scope-Smoke: geänderte Seiten gezielt prüfen', () => {
	test('nur geänderte Admin-Seiten und sichere öffentliche Root-Seiten werden gezielt angegriffen', async ({ browser, page }) => {
		test.setTimeout(600000);
		const files = changedFiles();
		const changedPages = files.filter((f) => /^pages\/[^/]+\.php$/.test(f)).map((f) => f.split('/').pop());
		const changedPublic = files.filter((f) => /^[^/]+\.php$/.test(f) && PUBLIC_SAFE.has(f));
		if (!changedPages.length && !changedPublic.length) {
			test.skip(true, 'Keine relevanten geänderten Seiten in E2E_CHANGED_FILES_FILE');
		}
		const payloads = [
			"x'); DROP TABLE users; -- \" OR 1=1 /*",
			`"><style>#${CSS_MARKER}{display:none!important}</style><div id="${CSS_MARKER}"><script>window.__xss=1</script></div>`,
			`</textarea><style>#${CSS_MARKER}{display:none!important}</style><div id="${CSS_MARKER}">x</div>`
		];
		const authReq = page.context().request;
		const unauthCtx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			const unauthReq = unauthCtx.request;
			for (const file of changedPages) {
				const info = pages.find((p) => p.file === file);
				expect(info, `Geänderte Admin-Seite ${file} fehlt in pages.json (Seed/glob prüfen)`).toBeTruthy();
				const resp = await page.goto(`admin?page=${info.id}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				await assertNoPhpFailure(page, resp);
				const names = await discoverParamNames(page);
				const safeNames = names.filter((n) => !/^(delete|loeschen|löschen|reset|initialdatensatz|new_demo_uni|action|submit|confirm)/i.test(n));
				for (const name of safeNames) {
					for (const pl of payloads) {
						const url = `admin?page=${info.id}&${encodeURIComponent(name)}=${encodeURIComponent(pl)}`;
						const g = await authReq.get(url, { failOnStatusCode: false, maxRedirects: 5 });
						expectClean(g, await g.text(), `auth GET ${file} ${name}`);
						const u = await unauthReq.post(`admin?page=${info.id}`, { form: { [name]: pl }, failOnStatusCode: false, maxRedirects: 5 });
						expectClean(u, await u.text(), `unauth POST ${file} ${name}`);
					}
				}
				const query = safeNames.map((n) => `&${encodeURIComponent(n)}=${encodeURIComponent(payloads[1])}`).join('');
				const browserResp = await page.goto(`admin?page=${info.id}${query}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				await assertNoPhpFailure(page, browserResp, { allowAlerts: true });
				const state = await page.evaluate((marker) => ({
					xss: window.__xss,
					marker: !!document.getElementById(marker),
					script: Array.from(document.querySelectorAll('script')).some((s) => (s.textContent || '').includes('window.__xss=1'))
				}), CSS_MARKER);
				expect(state, `Geänderte Seite ${file}: XSS/CSS im DOM`).toEqual({ xss: undefined, marker: false, script: false });
			}

			for (const file of changedPublic) {
				for (const query of ['?zz_e2e[]=1', '?zz_e2e=%00', `?term=${encodeURIComponent(payloads[1])}`, `?search=${encodeURIComponent(payloads[1])}`]) {
					const url = `${file}${query}`;
					const r = await unauthReq.get(url, { failOnStatusCode: false, maxRedirects: 5 });
					const body = await r.text();
					if (file === 'admin.php') {
						expect(r.status(), `${url}: HTTP-Status`).toBeLessThan(500);
						expect(body).not.toMatch(BAD);
						expect(String(body).replace(/="[^"]*"/g, '=""').replace(/='[^']*'/g, "=''")).not.toContain('<script>window.__xss=1</script>');
					} else {
						expectClean(r, body, url);
					}
				}
				const resp = await page.goto(`${file}${file === 'search.php' ? '?term=E2E' : ''}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				if (!(resp && resp.status() >= 500)) await assertNoPhpFailure(page, resp, { allowAlerts: true });
			}
		} finally {
			await unauthCtx.close();
		}
	});
});
