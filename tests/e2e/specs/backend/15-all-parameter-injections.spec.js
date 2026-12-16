const { test, expect } = require('../../fixtures');
const { pages, meta, assertNoPhpFailure, dbQuery, progressLogger } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';
const BAD_RESPONSE = /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|Call to undefined|mysqli_sql_exception|Undefined (array key|variable|property|index)|Trying to access array offset on|Cannot access offset|Attempt to read property|foreach\(\) argument must be of type|count\(\): Argument #1|implode\(\): Argument #1|SQL syntax|You have an error in your SQL|Stack trace:|#0 \/|\/var\/www\//i;
const CSS_MARKER = 'vvz-e2e-css-inject';

function dangerousParam(name) {
	return /^(delete|loeschen|löschen|delete_for_sure|reset|initialdatensatz|new_demo_uni|action|submit|confirm|abmelden|logout)/i.test(String(name));
}

function decodeHtmlBasic(value) {
	return String(value || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

// Leichtgewichtige HTML-Parametererkennung ohne vollständiges Browser-Rendering.
// Dadurch dauert die Bestandsaufnahme über alle Admin-Seiten nur Sekunden statt Minuten.
function discoverParamNamesFromHtml(html, pageId) {
	const names = new Set();
	const tagRe = /<(input|select|textarea)\b[^>]*>/gi;
	let m;
	while ((m = tagRe.exec(html))) {
		const tag = m[0];
		const tagName = m[1].toLowerCase();
		const nameM = tag.match(/\bname\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
		if (!nameM) continue;
		const typeM = tag.match(/\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
		const type = (typeM ? (typeM[1] || typeM[2] || typeM[3]) : (tagName === 'input' ? 'text' : '')).toLowerCase();
		if (['submit', 'button', 'reset', 'image', 'file'].includes(type)) continue;
		const name = decodeHtmlBasic(nameM[1] || nameM[2] || nameM[3] || '');
		if (name) names.add(name);
	}
	const attrRe = /<(?:a|form)\b[^>]*?\b(?:href|action)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
	while ((m = attrRe.exec(html))) {
		const raw = decodeHtmlBasic(m[1] || m[2] || m[3] || '');
		if (!raw) continue;
		try {
			const u = new URL(raw, `${baseURL.replace(/\/$/, '')}/admin?page=${pageId}`);
			for (const k of u.searchParams.keys()) names.add(k);
		} catch (e) {}
	}
	try {
		for (const k of new URL(`${baseURL.replace(/\/$/, '')}/admin?page=${pageId}`).searchParams.keys()) names.add(k);
	} catch (e) {}
	return Array.from(names);
}

async function discoverAllPages(page) {
	const authReq = page.context().request;
	const out = new Array(pages.length);
	const progress = progressLogger('Admin-Parameter-Discovery', pages.length, Math.max(1, Math.ceil(pages.length / 10)));
	let next = 0;
	let done = 0;
	const concurrency = Math.max(1, Math.min(8, Number(process.env.E2E_DISCOVERY_CONCURRENCY || 8)));
	const workers = Array.from({ length: Math.min(concurrency, pages.length) }, async () => {
		while (true) {
			const i = next++;
			if (i >= pages.length) break;
			const p = pages[i];
			const resp = await authReq.get(`admin?page=${p.id}`, { failOnStatusCode: false, maxRedirects: 5 });
			const html = await resp.text();
			expect(resp.status(), `${p.file}: Discovery-HTTP-Status`).toBeLessThan(500);
			expect(html, `${p.file}: Discovery-PHP/SQL-Fehler`).not.toMatch(BAD_RESPONSE);
			const names = discoverParamNamesFromHtml(html, p.id);
			out[i] = { page: p, names: names.filter((n) => !dangerousParam(n)) };
			done++;
			progress(done, `Admin-Seite „${p.name || p.file}“ (${p.file}) · Parameter suchen`);
		}
	});
	await Promise.all(workers);
	return out;
}
function expectClean(resp, body, label) {
	expect(resp.status(), `${label}: HTTP-Status`).toBeLessThan(500);
	expect(body, `${label}: PHP-/SQL-/Stack-Fehler`).not.toMatch(BAD_RESPONSE);
	expect(body, `${label}: Pfad-Leak`).not.toMatch(/\/var\/www\/|Stack trace:/i);
	expect(body, `${label}: CSS-Injection unescaped`).not.toMatch(new RegExp(`<style[^>]*>[^<]*${CSS_MARKER}`, 'i'));
	expect(body, `${label}: CSS-Injection Markup unescaped`).not.toContain(`<div id="${CSS_MARKER}"`);
	expect(String(body).replace(/="[^"]*"/g, '=""').replace(/='[^']*'/g, "=''"), `${label}: XSS unescaped`).not.toContain('<script>window.__xss=1</script>');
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

test.describe('Injektionsmatrix: alle änderbaren Parameter aller Admin-Seiten (SQLi + CSS/XSS, auch ohne Login)', () => {
	test('alle Admin-Formularparameter unauth per GET/POST mit SQLi und CSS/XSS angreifen', async ({ browser, page }) => {
		test.setTimeout(1500000);
		const fieldsByPage = await discoverAllPages(page);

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

			// Clever dedupe:
			// 1. Each unique parameter name is tested individually once (on the first page where it occurs).
			// 2. Each page additionally gets combined GET/POST batches containing all of its parameters,
			//    so page-specific combinations/pages are still exercised without repeating identical scalar tests.
			const samplesRaw = process.env.E2E_INJECTION_SAMPLES_PER_GROUP;
			const samplesPerGroup = samplesRaw === undefined || samplesRaw === '' ? 2 : Math.max(1, Number(samplesRaw) || 1);
			const maxParamsRaw = process.env.E2E_MAX_INJECTION_PARAMS;
			const maxParams = maxParamsRaw === undefined || maxParamsRaw === '' ? 0 : Math.max(0, Number(maxParamsRaw) || 0);
			const maxReqRaw = process.env.E2E_MAX_INJECTION_REQUESTS;
			const maxRequests = maxReqRaw === undefined || maxReqRaw === '' ? 500 : (/^(?:all|unlimited|0)$/i.test(String(maxReqRaw).trim()) ? 0 : Math.max(0, Number(maxReqRaw) || 0));

			// Dynamische Namen wie checkbox_61_1, checkbox_61_2, ... nicht einzeln
			// durchkauen: numerische Teile normalisieren und nur wenige Vertreter
			// pro Muster testen. Gleichzeitig optional die Gesamtzahl der Parameter
			// bzw. Requests hart begrenzen.
			const selectedNames = selectRepresentativeNames(fieldsByPage, samplesPerGroup, maxParams);
			const selectedPages = fieldsByPage
				.map((info) => ({ page: info.page, names: info.names.filter((n) => selectedNames.has(n)) }))
				.filter((info) => info.names.length > 0);
			const uniqueOwners = new Map();
			for (const info of selectedPages) {
				for (const name of info.names) {
					if (!uniqueOwners.has(name)) uniqueOwners.set(name, info.page);
				}
			}
			function chunkNames(names, maxCount = 20, maxLen = 4500) {
				const out = [];
				let cur = [];
				let size = 0;
				for (const n of names) {
					const add = encodeURIComponent(n).length + 1 + 180;
					if (cur.length && (cur.length >= maxCount || size + add > maxLen)) {
						out.push(cur);
						cur = [];
						size = 0;
					}
					cur.push(n);
					size += add;
				}
				if (cur.length) out.push(cur);
				return out;
			}
			const batchPlan = [];
			for (const info of selectedPages) {
				for (const chunk of chunkNames(info.names)) batchPlan.push({ info, chunk });
			}
			const formData = (pairs) => pairs.map(([k, v]) => encodeURIComponent(String(k)) + '=' + encodeURIComponent(String(v))).join('&');
			let requests = 0;
			const bump = (label) => {
				requests++;
				progress(requests, label);
			};

			const loginTasks = [];
			for (const pl of payloads.slice(0, 2)) {
				loginTasks.push(async () => {
					const r = await req.post('admin', {
						form: { try_login: '1', username: pl.value, password: pl.value },
						failOnStatusCode: false,
						maxRedirects: 5
					});
					expectClean(r, await r.text(), `Login ${pl.label}`);
					bump(`Admin-Login · Benutzername/Passwort · ${pl.label}`);
				});
			}
			const batchTasks = [];
			for (const { info, chunk } of batchPlan) {
				for (const pl of payloads) {
					batchTasks.push(async () => {
						const qs = chunk.map((n) => `${encodeURIComponent(n)}=${encodeURIComponent(pl.value)}`).join('&');
						const g = await req.get(`admin?page=${info.page.id}&${qs}`, { failOnStatusCode: false, maxRedirects: 5 });
						expectClean(g, await g.text(), `GET-Batch ${info.page.file} ${pl.label}`);
						const shown = chunk.slice(0, 4).join(', ') + (chunk.length > 4 ? ` +${chunk.length - 4}` : '');
						bump(`Admin-Seite „${info.page.name || info.page.file}“ · ${chunk.length} Parameter (${shown}) · GET ${pl.label}`);
					});
					batchTasks.push(async () => {
						const p = await req.post(`admin?page=${info.page.id}`, {
							headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
							data: formData(chunk.map((n) => [n, pl.value])),
							failOnStatusCode: false,
							maxRedirects: 5
						});
						expectClean(p, await p.text(), `POST-Batch ${info.page.file} ${pl.label}`);
						const shown = chunk.slice(0, 4).join(', ') + (chunk.length > 4 ? ` +${chunk.length - 4}` : '');
						bump(`Admin-Seite „${info.page.name || info.page.file}“ · ${chunk.length} Parameter (${shown}) · POST ${pl.label}`);
					});
				}
			}
			const individualTasks = [];
			for (const [name, owner] of uniqueOwners.entries()) {
				for (const pl of payloads) {
					individualTasks.push(async () => {
						const getUrl = `admin?page=${owner.id}&${encodeURIComponent(name)}=${encodeURIComponent(pl.value)}`;
						const g = await req.get(getUrl, { failOnStatusCode: false, maxRedirects: 5 });
						expectClean(g, await g.text(), `GET ${owner.file} ${name} ${pl.label}`);
						bump(`Admin-Seite „${owner.name || owner.file}“ · Parameter „${name}“ · GET ${pl.label}`);
					});
					individualTasks.push(async () => {
						const p = await req.post(`admin?page=${owner.id}`, {
							form: { [name]: pl.value },
							failOnStatusCode: false,
							maxRedirects: 5
						});
						expectClean(p, await p.text(), `POST ${owner.file} ${name} ${pl.label}`);
						bump(`Admin-Seite „${owner.name || owner.file}“ · Parameter „${name}“ · POST ${pl.label}`);
					});
				}
			}
			let tasks = [...loginTasks, ...batchTasks, ...individualTasks];
			const plannedTotal = tasks.length;
			if (maxRequests > 0 && tasks.length > maxRequests) tasks = tasks.slice(0, maxRequests);
			const totalRequests = tasks.length;
			console.log(`[progress] Admin-Injektionsmatrix: ${fieldsByPage.reduce((n, x) => n + x.names.length, 0)} Parameter (${selectedNames.size} ausgewählt, ${uniqueOwners.size} eindeutig), ${batchPlan.length} Seiten-Batches, ${totalRequests}/${plannedTotal} Requests (Limit: ${maxRequests || 'aus'}, ${Math.max(1, Number(process.env.E2E_INJECTION_CONCURRENCY || 10))} parallel) ...`);
			const progress = progressLogger('Admin-Injektionen', Math.max(1, totalRequests), Math.max(1, Math.ceil(Math.max(1, totalRequests) / 20)));

			const concurrency = Math.max(1, Number(process.env.E2E_INJECTION_CONCURRENCY || 10));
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
			expect(after, 'Unauth-Injektionen haben DB-Daten verändert').toEqual(before);
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[injection-admin] ${fieldsByPage.reduce((n, x) => n + x.names.length, 0)} Parameter (${uniqueOwners.size} eindeutig), ${requests} Requests getestet`);
		} finally {
			await ctx.close();
		}
	});

	test('alle Admin-Seiten direkt im Browser mit CSS-/XSS-Payloads in allen Parametern prüfen', async ({ page }) => {
		test.setTimeout(900000);
		const cssPayload = `"><style>#${CSS_MARKER}{display:none!important}</style><img src=x onerror="window.__xss=1"><div id="${CSS_MARKER}">x</div>`;
		let checked = 0;
		const fieldsByPage = await discoverAllPages(page);
		const samplesRaw2 = process.env.E2E_INJECTION_SAMPLES_PER_GROUP;
		const samplesPerGroup2 = samplesRaw2 === undefined || samplesRaw2 === '' ? 2 : Math.max(1, Number(samplesRaw2) || 1);
		const maxParamsRaw2 = process.env.E2E_MAX_INJECTION_PARAMS;
		const maxParams2 = maxParamsRaw2 === undefined || maxParamsRaw2 === '' ? 0 : Math.max(0, Number(maxParamsRaw2) || 0);
		const selectedNames2 = selectRepresentativeNames(fieldsByPage, samplesPerGroup2, maxParams2);
		for (const info of fieldsByPage) {
			const p = info.page;
			const names = info.names.filter((n) => selectedNames2.has(n));
			const query = names.map((n) => `&${encodeURIComponent(n)}=${encodeURIComponent(cssPayload)}`).join('');
			const resp = await page.goto(`admin?page=${p.id}${query}`, { waitUntil: 'load', failOnStatusCode: false });
			await page.waitForLoadState('load').catch(() => {});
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
