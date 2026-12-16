const { test, expect } = require('../../fixtures');
const { meta, assertNoPhpFailure, dbQuery } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';
const BAD_RESPONSE = /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|Call to undefined|mysqli_sql_exception|Undefined (array key|variable|property|index)|Trying to access array offset on|Cannot access offset|Attempt to read property|foreach\(\) argument must be of type|count\(\): Argument #1|implode\(\): Argument #1|SQL syntax|You have an error in your SQL|Stack trace:|#0 \/|\/var\/www\//i;
const CSS_MARKER = 'vvz-e2e-css-inject';
const ROUTES = [
	'startseite', 'faq', 'faq.php', 'docs', 'docs.php', 'kontakt', 'kontakt.php',
	'impressum', 'impressum.php', 'zeitraster', 'zeitraster.php', 'api', 'api.php',
	'search.php', 'event_file.php', 'logo.php', 'pruefungsnummer_info.php',
	'print_graph.php', 'ical.php', 'manifest.webmanifest', 'sw.js', 'offline.html',
	'robots.txt', '404.php', 'error.php'
];
const HTML_ROUTES = ['startseite', 'faq', 'docs', 'kontakt', 'impressum', 'zeitraster', 'api', '404.php', 'error.php'];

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

test.describe('Injektionsmatrix: alle öffentlichen Parameter (SQLi + CSS/XSS, ohne Login)', () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test('alle öffentlichen Formular-/Filterparameter per GET/POST mit SQLi und CSS/XSS angreifen', async ({ browser, request }) => {
		test.setTimeout(1500000);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const page = await ctx.newPage();
		const names = new Set([
			'auth_code', 'term', 'search', 'id', 'veranstaltung', 'semester', 'studiengang',
			'institut', 'vltitel', 'dozent', 'gebaeude', 'raum', 'pruefungsnummer_id',
			'stundenplan_to_be_created', 'alle_pruefungsnummern', 'show_pruefungen'
		]);
		try {
			for (const route of HTML_ROUTES) {
				await page.goto(route, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				const found = await page.evaluate(() => {
					const out = [];
					for (const el of document.querySelectorAll('input[name], select[name], textarea[name]')) {
						const type = String(el.getAttribute('type') || '').toLowerCase();
						if (['submit', 'button', 'reset', 'image', 'file'].includes(type)) continue;
						const name = el.getAttribute('name');
						if (name) out.push(name);
					}
					return out;
				});
				for (const n of found) if (!dangerousParam(n)) names.add(n);
			}
			const params = Array.from(names);
			const payloads = [
				{ label: 'sqli', value: "x'); DROP TABLE users; -- \" OR 1=1 /*" },
				{ label: 'css-xss', value: `"><style>#${CSS_MARKER}{display:none!important}</style><div id="${CSS_MARKER}"><script>window.__xss=1</script></div>` },
				{ label: 'css-textarea', value: `</textarea><style>#${CSS_MARKER}{display:none!important}</style><div id="${CSS_MARKER}">x</div>` }
			];
			const tables = ['gebaeude', 'faq', 'users', 'veranstaltung', 'dozent', 'page', 'role', 'emails'];
			const counts = async () => {
				const out = {};
				for (const t of tables) {
					const rows = await dbQuery(`SELECT COUNT(*) AS c FROM \`${t}\``);
					out[t] = Number(rows[0] ? rows[0].c : 0);
				}
				return out;
			};
			const before = await counts();
			let requests = 0;
			for (const route of ROUTES) {
				for (const name of params) {
					for (const pl of payloads) {
						const url = `${route}?${encodeURIComponent(name)}=${encodeURIComponent(pl.value)}`;
						const g = await request.get(url, { failOnStatusCode: false, maxRedirects: 5 });
						const gb = await g.text();
						expectClean(g, gb, `GET ${url.slice(0, 100)} ${pl.label}`);
						requests++;
					}
					for (const pl of payloads) {
						const p = await request.post(route, {
							form: { [name]: pl.value },
							failOnStatusCode: false,
							maxRedirects: 5
						});
						const pb = await p.text();
						expectClean(p, pb, `POST ${route} ${name} ${pl.label}`);
						requests++;
					}
				}
			}
			const after = await counts();
			expect(after, 'Öffentliche Injektionen haben DB-Daten verändert').toEqual(before);
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[injection-public] ${params.length} Parameter, ${requests} Requests getestet`);
		} finally {
			await ctx.close();
		}
	});

	test('alle öffentlichen HTML-Seiten direkt im Browser mit CSS-/XSS-Payloads in allen Parametern prüfen', async ({ browser }) => {
		test.setTimeout(900000);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const page = await ctx.newPage();
		const params = ['auth_code', 'term', 'search', 'id', 'veranstaltung', 'semester', 'studiengang', 'institut', 'vltitel', 'dozent', 'gebaeude', 'raum', 'pruefungsnummer_id', 'frage_id', 'name', 'email', 'natur', 'nachricht', 'sicherheitsfrage'];
		const cssPayload = `"><style>#${CSS_MARKER}{display:none!important}</style><img src=x onerror="window.__xss=1"><div id="${CSS_MARKER}">x</div>`;
		try {
			for (const route of HTML_ROUTES) {
				const query = params.map((n) => `&${encodeURIComponent(n)}=${encodeURIComponent(cssPayload)}`).join('');
				const resp = await page.goto(`${route}?zz=1${query}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				await assertNoPhpFailure(page, resp, { allowAlerts: true });
				const state = await page.evaluate((marker) => ({
					xss: window.__xss,
					markerEl: !!document.getElementById(marker),
					markerStyle: Array.from(document.querySelectorAll('style')).some((s) => (s.textContent || '').includes('#' + marker)),
					injectedScript: Array.from(document.querySelectorAll('script')).some((s) => (s.textContent || '').includes('window.__xss=1')),
					injectedImg: !!document.querySelector('img[src="x"]')
				}), CSS_MARKER);
				expect(state, `${route}: CSS/XSS-Zustand im DOM nicht sauber: ${JSON.stringify(state)}`).toEqual({ xss: undefined, markerEl: false, markerStyle: false, injectedScript: false, injectedImg: false });
			}
		} finally {
			await ctx.close();
		}
	});
});
