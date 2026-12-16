const { test, expect } = require('../../fixtures');
const { pages, meta, assertNoPhpFailure, dbQuery } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';
const BAD_RESPONSE = /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|Call to undefined|mysqli_sql_exception|Undefined (array key|variable|property|index)|Trying to access array offset on|Cannot access offset|Attempt to read property|foreach\(\) argument must be of type|count\(\): Argument #1|implode\(\): Argument #1|SQL syntax|You have an error in your SQL|Stack trace:|#0 \/|\/var\/www\//i;
const CSS_MARKER = 'vvz-e2e-css-inject';

function dangerousParam(name) {
	return /^(delete|loeschen|löschen|delete_for_sure|reset|initialdatensatz|new_demo_uni|action|submit|confirm|abmelden|logout)/i.test(String(name));
}
function expectClean(resp, body, label) {
	expect(resp.status(), `${label}: HTTP-Status`).toBeLessThan(500);
	expect(body, `${label}: PHP-/SQL-/Stack-Fehler`).not.toMatch(BAD_RESPONSE);
	expect(body, `${label}: Pfad-Leak`).not.toMatch(/\/var\/www\/|Stack trace:/i);
	expect(body, `${label}: CSS-Injection unescaped`).not.toMatch(new RegExp(`<style[^>]*>[^<]*${CSS_MARKER}`, 'i'));
	expect(body, `${label}: CSS-Injection Markup unescaped`).not.toContain(`<div id="${CSS_MARKER}"`);
	expect(body, `${label}: XSS unescaped`).not.toContain('<script>window.__xss=1</script>');
}

test.describe('Injektionsmatrix: alle änderbaren Parameter aller Admin-Seiten (SQLi + CSS/XSS, auch ohne Login)', () => {
	test('alle Admin-Formularparameter unauth per GET/POST mit SQLi und CSS/XSS angreifen', async ({ browser, page }) => {
		test.setTimeout(1500000);
		const fieldsByPage = [];
		for (const p of pages) {
			await page.goto(`admin?page=${p.id}`, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page);
			const names = await page.evaluate(() => {
				const out = new Set();
				for (const el of document.querySelectorAll('input[name], select[name], textarea[name]')) {
					const type = String(el.getAttribute('type') || '').toLowerCase();
					if (['submit', 'button', 'reset', 'image', 'file'].includes(type)) continue;
					const name = el.getAttribute('name');
					if (name) out.add(name);
				}
				return Array.from(out);
			});
			fieldsByPage.push({ page: p, names: names.filter((n) => !dangerousParam(n)) });
		}

		const payloads = [
			{ label: 'sqli', value: "x'); DROP TABLE users; -- \" OR 1=1 /*" },
			{ label: 'css-xss', value: `"><style>#${CSS_MARKER}{display:none!important}</style><div id="${CSS_MARKER}"><script>window.__xss=1</script></div>` },
			{ label: 'css-textarea', value: `</textarea><style>#${CSS_MARKER}{display:none!important}</style><div id="${CSS_MARKER}">x</div>` }
		];
		const tables = ['gebaeude', 'faq', 'users', 'veranstaltung', 'dozent', 'page', 'role'];
		const counts = async () => {
			const out = {};
			for (const t of tables) {
				const rows = await dbQuery(`SELECT COUNT(*) AS c FROM \`${t}\``);
				out[t] = Number(rows[0] ? rows[0].c : 0);
			}
			return out;
		};
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			const req = ctx.request;
			const before = await counts();
			let requests = 0;
			for (const info of fieldsByPage) {
				for (const name of info.names) {
					for (const pl of payloads) {
						const getUrl = `admin?page=${info.page.id}&${encodeURIComponent(name)}=${encodeURIComponent(pl.value)}`;
						const g = await req.get(getUrl, { failOnStatusCode: false, maxRedirects: 5 });
						const gb = await g.text();
						expectClean(g, gb, `GET ${info.page.file} ${name} ${pl.label}`);
						requests++;
					}
					for (const pl of payloads) {
						const p = await req.post(`admin?page=${info.page.id}`, {
							form: { [name]: pl.value },
							failOnStatusCode: false,
							maxRedirects: 5
						});
						const pb = await p.text();
						expectClean(p, pb, `POST ${info.page.file} ${name} ${pl.label}`);
						requests++;
					}
				}
			}
			// Login-Parameter separat, da beide Felder zusammen den Login-Pfad auslösen.
			for (const pl of payloads.slice(0, 2)) {
				const r = await req.post('admin', {
					form: { try_login: '1', username: pl.value, password: pl.value },
					failOnStatusCode: false,
					maxRedirects: 5
				});
				const b = await r.text();
				expectClean(r, b, `Login ${pl.label}`);
				requests++;
			}
			const after = await counts();
			expect(after, 'Unauth-Injektionen haben DB-Daten verändert').toEqual(before);
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[injection-admin] ${fieldsByPage.reduce((n, x) => n + x.names.length, 0)} Parameter, ${requests} Requests getestet`);
		} finally {
			await ctx.close();
		}
	});

	test('alle Admin-Seiten direkt im Browser mit CSS-/XSS-Payloads in allen Parametern prüfen', async ({ page }) => {
		test.setTimeout(900000);
		const cssPayload = `"><style>#${CSS_MARKER}{display:none!important}</style><img src=x onerror="window.__xss=1"><div id="${CSS_MARKER}">x</div>`;
		let checked = 0;
		for (const p of pages) {
			const names = await (async () => {
				await page.goto(`admin?page=${p.id}`, { waitUntil: 'domcontentloaded' });
				return page.evaluate(() => {
					const out = new Set();
					for (const el of document.querySelectorAll('input[name], select[name], textarea[name]')) {
						const type = String(el.getAttribute('type') || '').toLowerCase();
						if (['submit', 'button', 'reset', 'image', 'file'].includes(type)) continue;
						const name = el.getAttribute('name');
						if (name) out.add(name);
					}
					return Array.from(out);
				});
			})();
			const safeNames = names.filter((n) => !dangerousParam(n));
			const query = safeNames.map((n) => `&${encodeURIComponent(n)}=${encodeURIComponent(cssPayload)}`).join('');
			const resp = await page.goto(`admin?page=${p.id}${query}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp, { allowAlerts: true });
			const state = await page.evaluate((marker) => ({
				xss: window.__xss,
				markerEl: !!document.getElementById(marker),
				markerStyle: Array.from(document.querySelectorAll('style')).some((s) => (s.textContent || '').includes('#' + marker)),
				injectedScript: Array.from(document.querySelectorAll('script')).some((s) => (s.textContent || '').includes('window.__xss=1')),
				injectedImg: !!document.querySelector('img[src="x"]')
			}), CSS_MARKER);
			expect(state, `${p.file}: CSS/XSS-Zustand im DOM nicht sauber: ${JSON.stringify(state)}`).toEqual({ xss: undefined, markerEl: false, markerStyle: false, injectedScript: false, injectedImg: false });
			checked++;
		}
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[injection-admin-browser] ${checked} Admin-Seiten direkt im Browser geprüft`);
	});
});
