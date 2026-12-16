const { test, expect } = require('../../fixtures');
const { meta, assertNoPhpFailure, dbQuery, discoverPublicRoutes, discoverPublicParams, discoverParamNames, progressLogger } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';
const BAD_RESPONSE = /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|Call to undefined|mysqli_sql_exception|Undefined (array key|variable|property|index)|Trying to access array offset on|Cannot access offset|Attempt to read property|foreach\(\) argument must be of type|count\(\): Argument #1|implode\(\): Argument #1|SQL syntax|You have an error in your SQL|Stack trace:|#0 \/|\/var\/www\//i;
const CSS_MARKER = 'vvz-e2e-css-inject';
const ROUTES = [
	'startseite', 'faq', 'faq.php', 'docs', 'docs.php', 'kontakt', 'kontakt.php',
	'impressum', 'impressum.php', 'zeitraster', 'zeitraster.php', 'api', 'api.php',
	'search.php', 'event_file.php', 'logo.php', 'pruefungsnummer_info.php',
	'print_graph.php', 'ical.php', 'manifest.webmanifest', 'sw.js', 'offline.html',
	'robots.txt', '404.php'
];
const HTML_ROUTES = ['startseite', 'faq', 'docs', 'kontakt', 'impressum', 'zeitraster', 'api', '404.php'];

function dangerousParam(name) {
	return /^(delete|loeschen|löschen|delete_for_sure|reset|initialdatensatz|new_demo_uni|action|submit|confirm|abmelden|logout)/i.test(String(name));
}
function expectClean(resp, body, label) {
	expect(resp.status(), `${label}: HTTP-Status`).toBeLessThan(500);
	expect(body, `${label}: PHP-/SQL-/Stack-Fehler`).not.toMatch(BAD_RESPONSE);
	expect(body, `${label}: Pfad-Leak`).not.toMatch(/\/var\/www\/|Stack trace:/i);
	expect(body, `${label}: CSS-Injection unescaped`).not.toMatch(new RegExp(`<style[^>]*>[^<]*${CSS_MARKER}`, 'i'));
	expect(body, `${label}: CSS-Injection Markup unescaped`).not.toContain(`<div id="${CSS_MARKER}"`);
	expect(String(body).replace(/="[^"]*"/g, '=""').replace(/='[^']*'/g, "=''"), `${label}: XSS unescaped`).not.toContain('<script>window.__xss=1</script>');
}

test.describe('Injektionsmatrix: alle öffentlichen Parameter (SQLi + CSS/XSS, ohne Login)', () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test('alle öffentlichen Formular-/Filterparameter per GET/POST mit SQLi und CSS/XSS angreifen', async ({ browser, request }) => {
		test.setTimeout(1500000);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const page = await ctx.newPage();
		console.log('[progress] Öffentliche Angriffsmatrix: erkenne Routen und Parameter ...');
		const routes = await discoverPublicRoutes(page, { baseURL, extraSeeds: ROUTES });
		const params = (await discoverPublicParams(page, routes)).filter((n) => !dangerousParam(n));
		for (const extra of ['auth_code', 'term', 'search', 'id', 'veranstaltung', 'semester', 'studiengang', 'institut', 'vltitel', 'dozent', 'gebaeude', 'raum', 'pruefungsnummer_id']) {
			if (!params.includes(extra)) params.push(extra);
		}
		try {
			await page.goto('about:blank').catch(() => {});
			const routesUnused = ROUTES;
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
			const jobs = [];
			for (const route of routes) {
				for (const name of params) {
					for (const pl of payloads) {
						const getJob = async () => {
							const url = `${route}?${encodeURIComponent(name)}=${encodeURIComponent(pl.value)}`;
							const g = await request.get(url, { failOnStatusCode: false, maxRedirects: 5 });
							expectClean(g, await g.text(), `GET ${url.slice(0, 100)} ${pl.label}`);
						};
						getJob.detail = `Öffentliche Seite ${route} · Parameter „${name}“ · GET mit ${pl.label}`;
						jobs.push(getJob);
						const postJob = async () => {
							const p = await request.post(route, {
								form: { [name]: pl.value },
								failOnStatusCode: false,
								maxRedirects: 5
							});
							expectClean(p, await p.text(), `POST ${route} ${name} ${pl.label}`);
						};
						postJob.detail = `Öffentliche Seite ${route} · Parameter „${name}“ · POST mit ${pl.label}`;
						jobs.push(postJob);
					}
				}
			}
			console.log(`[progress] Öffentliche Angriffsmatrix: ${routes.length} Routen × ${params.length} Parameter = ${jobs.length} Requests starten ...`);
			const progress = progressLogger('Öffentliche Injektionen', jobs.length, Math.max(1, Math.ceil(jobs.length / 20)));
			let nextJob = 0;
			let done = 0;
			const worker = async () => {
				while (nextJob < jobs.length) {
					const idx = nextJob++;
					await jobs[idx]();
					done++;
					progress(done, jobs[idx].detail || '');
				}
			};
			await Promise.all(Array.from({ length: Math.min(8, jobs.length) }, () => worker()));
			const after = await counts();
			expect(after, 'Öffentliche Injektionen haben DB-Daten verändert').toEqual(before);
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[injection-public] ${params.length} Parameter, ${jobs.length} Requests getestet`);
		} finally {
			await ctx.close();
		}
	});

	test('alle öffentlichen HTML-Seiten direkt im Browser mit CSS-/XSS-Payloads in allen Parametern prüfen', async ({ browser }) => {
		test.setTimeout(900000);
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const page = await ctx.newPage();
		const cssPayload = `"><style>#${CSS_MARKER}{display:none!important}</style><img src=x onerror="window.__xss=1"><div id="${CSS_MARKER}">x</div>`;
		try {
			const discovered = await discoverPublicRoutes(page, { baseURL, extraSeeds: HTML_ROUTES });
			const params = (await discoverPublicParams(page, discovered)).filter((n) => !dangerousParam(n));
			const htmlRoutes = [];
			for (const route of discovered) {
				const r = await ctx.request.get(route, { failOnStatusCode: false, maxRedirects: 5 });
				const ct = String(r.headers()['content-type'] || '').toLowerCase();
				if (ct.includes('text/html') || ct.includes('application/xhtml')) htmlRoutes.push(route);
			}
			const domProgress = progressLogger('DOM-Injektion öffentliche Seiten', htmlRoutes.length, 1);
			let domDone = 0;
			for (const route of htmlRoutes) {
				domDone++;
				domProgress(domDone, `Öffentliche Seite ${route} · alle Parameter mit CSS/XSS im Browser prüfen`);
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
