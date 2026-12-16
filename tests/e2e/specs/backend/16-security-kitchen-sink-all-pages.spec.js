const { test, expect } = require('../../fixtures');
const { pages, meta, assertNoPhpFailure, dbQuery, discoverPublicRoutes, discoverParamNames, discoverPublicParams, progressLogger } = require('../../helpers');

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
	'robots.txt', '404.php'
];

function dangerousParam(name) {
	return /^(delete|loeschen|löschen|delete_for_sure|reset|initialdatensatz|new_demo_uni|action|submit|confirm|abmelden|logout)/i.test(String(name));
}
function selectRepresentativeNames(fieldsByPage, samplesPerGroup = 2, maxParams = 0) {
	const selectedNames = new Set();
	const patternCounts = new Map();
	for (const info of fieldsByPage) {
		for (const name of info.names) {
			const pattern = String(name).replace(/\d+/g, '#');
			const seen = patternCounts.get(pattern) || 0;
			if (seen >= samplesPerGroup) continue;
			patternCounts.set(pattern, seen + 1);
			selectedNames.add(name);
			if (maxParams && selectedNames.size >= maxParams) return selectedNames;
		}
	}
	return selectedNames;
}
function relevantSnippet(body, index, length, radius = 400) {
	const start = Math.max(0, index - radius);
	const end = Math.min(body.length, index + length + radius);
	return `${start > 0 ? '…' : ''}${body.slice(start, end)}${end < body.length ? '…' : ''}`;
}
function expectNotMatch(body, pattern, label) {
	const rx = new RegExp(pattern.source, pattern.flags.replace(/g/g, ''));
	const m = rx.exec(body);
	if (m) {
		const snippet = relevantSnippet(body, m.index, m[0].length);
		expect(snippet, `${label} (Ausschnitt um Treffer, gesamt ${body.length} Zeichen)`).not.toMatch(pattern);
	}
}
function expectNotContain(body, needle, label) {
	const index = body.indexOf(needle);
	if (index !== -1) {
		const snippet = relevantSnippet(body, index, needle.length);
		expect(snippet, `${label} (Ausschnitt um Treffer, gesamt ${body.length} Zeichen)`).not.toContain(needle);
	}
}
function expectSafe(resp, body, label) {
	expect(resp.status(), `${label}: HTTP-Status`).toBeLessThan(500);
	expectNotMatch(body, BAD_RESPONSE, `${label}: PHP-/SQL-/Stack-Fehler`);
	expectNotMatch(body, /root:x:0:0|<\?php|\/var\/www\//i, `${label}: Pfad-/Quellcode-Leak`);
	expectNotMatch(body, /\buid=\d+\(/, `${label}: Command-Injection-Ausgabe`);
	expectNotMatch(body, new RegExp(`<style[^>]*>[^<]*${CSS_MARKER}`, 'i'), `${label}: CSS-Injection unescaped`);
	expectNotContain(body, `<div id="${CSS_MARKER}"`, `${label}: CSS-Injection Markup unescaped`);
	expectNotMatch(body, /<script[^>]*>window\.__xss=1<\/script>|<img src=x onerror="window\.__xss=1"|<svg\/onload="window\.__xss=1"/i, `${label}: XSS unescaped`);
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
			const names = await discoverParamNames(page);
			adminFields.push({ page: p, names: names.filter((n) => !dangerousParam(n)) });
		}
		const authReq = page.context().request;

		const unauth = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const up = await unauth.newPage();
		let publicRoutes = PUBLIC_ROUTES;
		let publicParams = [];
		try {
			publicRoutes = await discoverPublicRoutes(up, { baseURL, extraSeeds: PUBLIC_ROUTES });
			publicParams = (await discoverPublicParams(up, publicRoutes)).filter((n) => !dangerousParam(n));
			for (const extra of ['auth_code', 'term', 'search', 'id', 'veranstaltung', 'semester', 'studiengang', 'institut', 'vltitel', 'dozent', 'gebaeude', 'raum', 'pruefungsnummer_id']) {
				if (!publicParams.includes(extra)) publicParams.push(extra);
			}
		} finally {
			await up.close();
		}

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
			const samplesRaw = process.env.E2E_INJECTION_SAMPLES_PER_GROUP;
			const samplesPerGroup = samplesRaw === undefined || samplesRaw === '' ? 2 : Math.max(1, Number(samplesRaw) || 1);
			const maxParamsRaw = process.env.E2E_MAX_INJECTION_PARAMS;
			const maxParams = maxParamsRaw === undefined || maxParamsRaw === '' ? 0 : Math.max(0, Number(maxParamsRaw) || 0);
			const maxReqRaw = process.env.E2E_MAX_INJECTION_REQUESTS;
			const maxRequests = maxReqRaw === undefined || maxReqRaw === '' ? 500 : (/^(?:all|unlimited|0)$/i.test(String(maxReqRaw).trim()) ? 0 : Math.max(0, Number(maxReqRaw) || 0));
			const selectedAdminNames = selectRepresentativeNames(adminFields, samplesPerGroup, maxParams);
			const selectedAdminFields = adminFields
				.map((info) => ({ page: info.page, names: info.names.filter((n) => selectedAdminNames.has(n)) }))
				.filter((info) => info.names.length > 0);
			const enc = encodeURIComponent(KITCHEN_SINK);
			const groups = [];
			for (const info of selectedAdminFields) {
				const pageTasks = [];
				for (const name of info.names) {
					const url = `admin?page=${info.page.id}&${encodeURIComponent(name)}=${enc}`;
					pageTasks.push(async () => {
						const g = await req.get(url, { failOnStatusCode: false, maxRedirects: 5 });
						expectSafe(g, await g.text(), `unauth GET admin ${info.page.file} ${name}`); requests++; progress(requests, `Admin-Seite „${info.page.name || info.page.file}“ · Parameter „${name}“ · unangemeldet GET`);
					});
					pageTasks.push(async () => {
						const p = await req.post(`admin?page=${info.page.id}`, { form: { [name]: KITCHEN_SINK }, failOnStatusCode: false, maxRedirects: 5 });
						expectSafe(p, await p.text(), `unauth POST admin ${info.page.file} ${name}`); requests++; progress(requests, `Admin-Seite „${info.page.name || info.page.file}“ · Parameter „${name}“ · unangemeldet POST`);
					});
					pageTasks.push(async () => {
						const ag = await authReq.get(url, { failOnStatusCode: false, maxRedirects: 5 });
						expectSafe(ag, await ag.text(), `auth GET admin ${info.page.file} ${name}`); requests++; progress(requests, `Admin-Seite „${info.page.name || info.page.file}“ · Parameter „${name}“ · angemeldet GET`);
					});
				}
				if (pageTasks.length) groups.push(pageTasks);
			}
			for (const route of publicRoutes) {
				const routeTasks = [];
				for (const name of publicParams) {
					const url = `${route}?${encodeURIComponent(name)}=${enc}`;
					routeTasks.push(async () => {
						const g = await req.get(url, { failOnStatusCode: false, maxRedirects: 5 });
						expectSafe(g, await g.text(), `unauth GET ${route} ${name}`); requests++; progress(requests, `Öffentliche Seite ${route} · Parameter „${name}“ · unangemeldet GET`);
					});
					routeTasks.push(async () => {
						const p = await req.post(route, { form: { [name]: KITCHEN_SINK }, failOnStatusCode: false, maxRedirects: 5 });
						expectSafe(p, await p.text(), `unauth POST ${route} ${name}`); requests++; progress(requests, `Öffentliche Seite ${route} · Parameter „${name}“ · unangemeldet POST`);
					});
				}
				if (routeTasks.length) groups.push(routeTasks);
			}
			const interleaved = [];
			let round = 0;
			let more = true;
			while (more) {
				more = false;
				for (const group of groups) {
					if (round < group.length) {
						interleaved.push(group[round]);
						more = true;
					}
				}
				round++;
			}
			const plannedTotal = interleaved.length;
			const tasks = maxRequests > 0 && interleaved.length > maxRequests ? interleaved.slice(0, maxRequests) : interleaved;
			const totalRequests = tasks.length;
			console.log(`[progress] Kitchen-Sink-Matrix: ${totalRequests}/${plannedTotal} Requests über ${pages.length} Admin- und ${publicRoutes.length} öffentliche Seiten (Limit: ${maxRequests || 'aus'}, ${Math.max(1, Number(process.env.E2E_INJECTION_CONCURRENCY || 10))} parallel) ...`);
			const concurrency = Math.max(1, Number(process.env.E2E_INJECTION_CONCURRENCY || 10));
			const progress = progressLogger('Kitchen-Sink-Angriffe', Math.max(1, totalRequests), Math.max(1, Math.ceil(Math.max(1, totalRequests) / 20)));
			let requests = 0;
			let next = 0;
			const failures = [];
			const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, async () => {
				while (true) {
					const my = next++;
					if (my >= tasks.length || failures.length) break;
					try {
						await tasks[my]();
					} catch (e) {
						failures.push(e);
						break;
					}
				}
			});
			await Promise.all(workers);
			if (failures.length) throw failures[0];
			const after = await counts();
			expect(after, 'Kitchen-Sink-Angriffe haben DB-Daten verändert').toEqual(before);
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[kitchen-sink] ${requests} Requests über ausgewählte Admin-/Public-Seiten und Parameter geprüft`);
		} finally {
			await unauth.close();
		}
	});
});
