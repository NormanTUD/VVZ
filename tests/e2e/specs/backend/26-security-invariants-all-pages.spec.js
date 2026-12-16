const { test, expect } = require('../../fixtures');
const { pages, meta, assertNoPhpFailure, discoverPublicRoutes } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';

function expectNoIssues(issues, label) {
	expect(issues, `${label}:\n${issues.slice(0, 120).join('\n')}`).toEqual([]);
}

test.describe('Automatische Sicherheits-Invarianten über alle Seiten', () => {
	test('alle Admin-/öffentlichen Seiten: target=_blank rel=noopener, keine externen http-Ressourcen, same-origin Form-Actions, sichere Passwortfelder', async ({ browser, page }) => {
		test.setTimeout(1200000);
		const issues = [];
		const publicCtx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			const pub = await publicCtx.newPage();
			const publicRoutes = await discoverPublicRoutes(pub, { baseURL });
			const adminPage = page;
			const targets = [
				...pages.map((p) => ({ label: 'admin/' + p.file, page: adminPage, url: `admin?page=${p.id}` })),
				...publicRoutes.map((r) => ({ label: 'public/' + r, page: pub, url: r }))
			];
			for (const t of targets) {
				const resp = await t.page.goto(t.url, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				if (resp && resp.status() >= 500) continue;
				await assertNoPhpFailure(t.page, resp, { allowAlerts: true });
				const found = await t.page.evaluate(() => {
					const out = [];
					const origin = location.origin;
					const isAllowedAutocomplete = (el) => {
						const ac = (el.getAttribute('autocomplete') || '').toLowerCase().trim();
						return ac === 'off' || ac === 'new-password' || ac === 'current-password' || ac === 'username';
					};
					for (const a of document.querySelectorAll('a[target="_blank"], a[target="_new"]')) {
						const rel = (a.getAttribute('rel') || '').toLowerCase();
						if (!/\bnoopener\b/.test(rel)) out.push(`target=_blank ohne rel=noopener: href="${a.getAttribute('href') || ''}" text="${(a.innerText || '').trim().slice(0, 60)}"`);
					}
					for (const el of document.querySelectorAll('script[src], link[href], img[src], iframe[src], form[action]')) {
						const raw = el.getAttribute('src') || el.getAttribute('href') || el.getAttribute('action') || '';
						if (!raw || /^(?:data:|blob:|#|javascript:|mailto:|tel:)/i.test(raw)) {
							if (/^\s*javascript:/i.test(raw) && el.tagName.toLowerCase() === 'form') out.push(`Form-Action mit javascript:-URL`);
							continue;
						}
						let u;
						try { u = new URL(raw, location.href); } catch (e) { continue; }
						if (el.tagName.toLowerCase() === 'form' && u.origin !== origin) out.push(`Form-Action extern: ${raw}`);
						if (/^http:\/\//i.test(raw) && u.origin !== origin) out.push(`Externe HTTP-Ressource statt HTTPS: ${raw}`);
					}
					for (const el of document.querySelectorAll('input[type="password"]')) {
						if (!isAllowedAutocomplete(el)) out.push(`Passwortfeld ohne sicheres autocomplete: name="${el.getAttribute('name') || ''}"`);
					}
					return out;
				});
				for (const f of found) issues.push(`${t.label}: ${f}`);
			}
		} finally {
			await publicCtx.close();
		}
		expectNoIssues(issues, 'Sicherheits-Invarianten verletzt');
	});

	test('alle Seiten: statische CSS/JS/Bild-Assets liefern korrekten MIME-Typ, nosniff und keine HTML-Fehlerseite', async ({ browser, page }) => {
		test.setTimeout(1200000);
		const issues = [];
		const assets = new Map();
		const publicCtx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			const pub = await publicCtx.newPage();
			const publicRoutes = await discoverPublicRoutes(pub, { baseURL });
			const targets = [
				...pages.map((p) => ({ label: 'admin/' + p.file, page, url: `admin?page=${p.id}` })),
				...publicRoutes.map((r) => ({ label: 'public/' + r, page: pub, url: r }))
			];
			for (const t of targets) {
				const resp = await t.page.goto(t.url, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				if (resp && resp.status() >= 500) continue;
				const list = await t.page.evaluate(() => {
					const out = [];
					const add = (kind, raw) => {
						if (!raw || /^(?:data:|blob:)/i.test(raw)) return;
						try {
							const u = new URL(raw, location.href);
							if (u.origin !== location.origin) return;
							out.push({ kind, url: u.pathname + u.search });
						} catch (e) {}
					};
					for (const el of document.querySelectorAll('link[rel~="stylesheet"][href]')) add('css', el.getAttribute('href'));
					for (const el of document.querySelectorAll('script[src]')) add('js', el.getAttribute('src'));
					for (const el of document.querySelectorAll('img[src], link[rel~="icon"][href], link[rel="apple-touch-icon"][href]')) add('img', el.getAttribute('src') || el.getAttribute('href'));
					return out;
				});
				for (const a of list) {
					if (!assets.has(a.url)) assets.set(a.url, { kind: a.kind, from: t.label });
				}
			}
			const req = publicCtx.request;
			for (const [url, info] of assets) {
				const resp = await req.get(url, { failOnStatusCode: false, maxRedirects: 5 });
				const h = resp.headers();
				const ct = String(h['content-type'] || '').toLowerCase();
				if (resp.status() >= 400) {
					issues.push(`${info.from} -> ${url}: HTTP ${resp.status()} (Asset nicht erreichbar)`);
					continue;
				}
				if (String(h['x-content-type-options'] || '').toLowerCase() !== 'nosniff') issues.push(`${info.from} -> ${url}: X-Content-Type-Options nosniff fehlt`);
				if (/text\/html/i.test(ct)) issues.push(`${info.from} -> ${url}: Asset wird als text/html ausgeliefert (MIME-Fehler)`);
				if (info.kind === 'css' && !/text\/css/i.test(ct)) issues.push(`${info.from} -> ${url}: CSS-Asset hat Content-Type "${ct}"`);
				if (info.kind === 'js' && !/(?:javascript|ecmascript)/i.test(ct)) issues.push(`${info.from} -> ${url}: JS-Asset hat Content-Type "${ct}"`);
				if (info.kind === 'img' && !/^image\//i.test(ct)) issues.push(`${info.from} -> ${url}: Bild-Asset hat Content-Type "${ct}"`);
			}
		} finally {
			await publicCtx.close();
		}
		expectNoIssues(issues, 'Asset-MIME-/nosniff-Probleme');
	});

	test('alle Seiten: Security-Header vollständig, keine unsicheren Set-Cookie-Flags, kein Wildcard-CORS', async ({ browser, page }) => {
		test.setTimeout(1200000);
		const issues = [];
		const publicCtx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			const pub = await publicCtx.newPage();
			const publicRoutes = await discoverPublicRoutes(pub, { baseURL });
			const authReq = page.context().request;
			const unauthReq = publicCtx.request;
			const targets = [
				...pages.map((p) => ({ label: 'admin/' + p.file, url: `admin?page=${p.id}`, req: authReq })),
				...publicRoutes.map((r) => ({ label: 'public/' + r, url: r, req: unauthReq }))
			];
			for (const t of targets) {
				const resp = await t.req.get(t.url, {
					failOnStatusCode: false,
					maxRedirects: 5,
					headers: { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' }
				});
				if (resp.status() >= 500) continue;
				const h = resp.headers();
				if (h['x-content-type-options'] !== 'nosniff') issues.push(`${t.label}: X-Content-Type-Options fehlt/falsch (${h['x-content-type-options'] || ''})`);
				if (h['x-frame-options'] !== 'SAMEORIGIN') issues.push(`${t.label}: X-Frame-Options fehlt/falsch (${h['x-frame-options'] || ''})`);
				if (h['referrer-policy'] !== 'strict-origin-when-cross-origin') issues.push(`${t.label}: Referrer-Policy fehlt/falsch (${h['referrer-policy'] || ''})`);
				if (!String(h['permissions-policy'] || '').includes('geolocation=()')) issues.push(`${t.label}: Permissions-Policy fehlt`);
				if (!/frame-ancestors\s+'self'/i.test(String(h['content-security-policy'] || ''))) issues.push(`${t.label}: Content-Security-Policy frame-ancestors fehlt`);
				if (String(h['x-powered-by'] || '').match(/php/i)) issues.push(`${t.label}: X-Powered-By verrät PHP`);
				const acao = String(h['access-control-allow-origin'] || '');
				if (acao === '*' || /evil\.example/i.test(acao)) issues.push(`${t.label}: unsichere CORS-Origin "${acao}"`);
				if (String(h['access-control-allow-credentials'] || '').toLowerCase() === 'true') issues.push(`${t.label}: CORS erlaubt Credentials`);
				const setCookie = String(h['set-cookie'] || '');
				if (setCookie) {
					if (!/HttpOnly/i.test(setCookie)) issues.push(`${t.label}: Set-Cookie ohne HttpOnly: ${setCookie.slice(0, 160)}`);
					if (!/SameSite=(?:Lax|Strict)/i.test(setCookie)) issues.push(`${t.label}: Set-Cookie ohne SameSite=Lax/Strict: ${setCookie.slice(0, 160)}`);
				}
			}
		} finally {
			await publicCtx.close();
		}
		expectNoIssues(issues, 'Header-/Cookie-/CORS-Probleme');
	});
});
