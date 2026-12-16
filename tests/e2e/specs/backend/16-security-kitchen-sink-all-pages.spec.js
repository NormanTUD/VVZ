const { test, expect } = require('../../fixtures');
const { pages, meta, assertNoPhpFailure, dbQuery } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';
const BAD_RESPONSE = /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|Call to undefined|mysqli_sql_exception|Undefined (array key|variable|property|index)|Trying to access array offset on|Cannot access offset|Attempt to read property|foreach\(\) argument must be of type|count\(\): Argument #1|implode\(\): Argument #1|SQL syntax|You have an error in your SQL|Stack trace:|#0 \/|\/var\/www\//i;
const CSS_MARKER = 'vvz-e2e-css-inject';
const KITCHEN_SINK = [
	"x'); DROP TABLE users; -- \" OR 1=1 /*",
	'../../../../etc/passwd',
	'x\r\nSet-Cookie: vvz_e2e_pwn=1\r\nX-E2E-Injected: 1',
	`"><style>#${CSS_MARKER}{display:none!important}</style><img src=x onerror="window.__xss=1"><script>window.__xss=1</script><div id="${CSS_MARKER}">x</div>`,
	'</textarea><style>body{display:none!important}</style><svg/onload="window.__xss=1">',
	'; id; $(id); `id`; | id',
	'{{7*7}} ${7*7} <%= 7*7 %>',
	'file:///etc/passwd',
	'php://filter/convert.base64-encode/resource=config.php',
	'http://127.0.0.1:1/e2e'
].join(' | ');
const PUBLIC_ROUTES = [
	'startseite', 'faq', 'faq.php', 'docs', 'docs.php', 'kontakt', 'kontakt.php',
	'impressum', 'impressum.php', 'zeitraster', 'zeitraster.php', 'api', 'api.php',
	'search.php', 'event_file.php', 'logo.php', 'pruefungsnummer_info.php',
	'print_graph.php', 'ical.php', 'manifest.webmanifest', 'sw.js', 'offline.html',
	'robots.txt', '404.php', 'error.php'
];

function dangerousParam(name) {
	return /^(delete|loeschen|löschen|delete_for_sure|reset|initialdatensatz|new_demo_uni|action|submit|confirm|abmelden|logout)/i.test(String(name));
}
function expectSafe(resp, body, label) {
	expect(resp.status(), `${label}: HTTP-Status`).toBeLessThan(500);
	expect(body, `${label}: PHP-/SQL-/Stack-Fehler`).not.toMatch(BAD_RESPONSE);
	expect(body, `${label}: Pfad-/Quellcode-Leak`).not.toMatch(/root:x:0:0|<\?php|\/var\/www\//i);
	expect(body, `${label}: Command-Injection-Ausgabe`).not.toMatch(/\buid=\d+\(/);
	expect(body, `${label}: CSS-Injection unescaped`).not.toMatch(new RegExp(`<style[^>]*>[^<]*${CSS_MARKER}`, 'i'));
	expect(body, `${label}: CSS-Injection Markup unescaped`).not.toContain(`<div id="${CSS_MARKER}"`);
	expect(body, `${label}: XSS unescaped`).not.toMatch(/<script[^>]*>window\.__xss=1<\/script>|<img src=x onerror="window\.__xss=1"|<svg\/onload="window\.__xss=1"/i);
	const h = resp.headers();
	expect(h['x-e2e-injected'], `${label}: Header-Injection`).toBeUndefined();
	expect(String(h['set-cookie'] || ''), `${label}: Cookie-Injection`).not.toContain('vvz_e2e_pwn=1');
}

test.describe('Security-Kitchen-Sink: alle Seiten und alle Parameter mit kombinierten Angriffsklassen', () => {
	test('alle Admin- und öffentlichen Parameter: SQLi, XSS/CSS, LFI, CRLF, Command, SSTI, SSRF (unauth GET/POST + auth GET)', async ({ browser, page }) => {
		test.setTimeout(1800000);
		const adminFields = [];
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
			adminFields.push({ page: p, names: names.filter((n) => !dangerousParam(n)) });
		}
		const authReq = page.context().request;

		const unauth = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const up = await unauth.newPage();
		const publicNames = new Set([
			'auth_code', 'term', 'search', 'id', 'veranstaltung', 'semester', 'studiengang',
			'institut', 'vltitel', 'dozent', 'gebaeude', 'raum', 'pruefungsnummer_id',
			'stundenplan_to_be_created', 'alle_pruefungsnummern', 'show_pruefungen'
		]);
		try {
			for (const route of PUBLIC_ROUTES.filter((r) => /^(startseite|faq|docs|kontakt|impressum|zeitraster|api|404\.php|error\.php)/.test(r))) {
				await up.goto(route, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				const found = await up.evaluate(() => {
					const out = [];
					for (const el of document.querySelectorAll('input[name], select[name], textarea[name]')) {
						const type = String(el.getAttribute('type') || '').toLowerCase();
						if (['submit', 'button', 'reset', 'image', 'file'].includes(type)) continue;
						const name = el.getAttribute('name');
						if (name) out.push(name);
					}
					return out;
				});
				for (const n of found) if (!dangerousParam(n)) publicNames.add(n);
			}
		} finally {
			await up.close();
		}
		const publicParams = Array.from(publicNames);

		const tables = ['gebaeude', 'faq', 'users', 'veranstaltung', 'dozent', 'page', 'role', 'emails'];
		const counts = async () => {
			const out = {};
			for (const t of tables) {
				const rows = await dbQuery(`SELECT COUNT(*) AS c FROM \`${t}\``);
				out[t] = Number(rows[0] ? rows[0].c : 0);
			}
			return out;
		};
		const req = unauth.request;
		try {
			const before = await counts();
			let requests = 0;
			for (const info of adminFields) {
				for (const name of info.names) {
					const enc = encodeURIComponent(KITCHEN_SINK);
					const url = `admin?page=${info.page.id}&${encodeURIComponent(name)}=${enc}`;
					const g = await req.get(url, { failOnStatusCode: false, maxRedirects: 5 });
					expectSafe(g, await g.text(), `unauth GET admin ${info.page.file} ${name}`); requests++;
					const p = await req.post(`admin?page=${info.page.id}`, { form: { [name]: KITCHEN_SINK }, failOnStatusCode: false, maxRedirects: 5 });
					expectSafe(p, await p.text(), `unauth POST admin ${info.page.file} ${name}`); requests++;
					const ag = await authReq.get(url, { failOnStatusCode: false, maxRedirects: 5 });
					expectSafe(ag, await ag.text(), `auth GET admin ${info.page.file} ${name}`); requests++;
				}
			}
			for (const route of PUBLIC_ROUTES) {
				for (const name of publicParams) {
					const url = `${route}?${encodeURIComponent(name)}=${encodeURIComponent(KITCHEN_SINK)}`;
					const g = await req.get(url, { failOnStatusCode: false, maxRedirects: 5 });
					expectSafe(g, await g.text(), `unauth GET ${route} ${name}`); requests++;
					const p = await req.post(route, { form: { [name]: KITCHEN_SINK }, failOnStatusCode: false, maxRedirects: 5 });
					expectSafe(p, await p.text(), `unauth POST ${route} ${name}`); requests++;
				}
			}
			const after = await counts();
			expect(after, 'Kitchen-Sink-Angriffe haben DB-Daten verändert').toEqual(before);
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[kitchen-sink] ${requests} Requests über alle Admin-/Public-Seiten und Parameter geprüft`);
		} finally {
			await unauth.close();
		}
	});
});
