const { test, expect } = require('../../fixtures');
const { meta, assertNoPhpFailure } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';
const BAD = /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|Call to undefined|mysqli_sql_exception|Undefined (array key|variable|property|index)|Trying to access array offset on|Cannot access offset|Attempt to read property|SQL syntax|You have an error in your SQL|Stack trace:|#0 \/|\/var\/www\//i;
const FILTER_START = `startseite?studiengang=${encodeURIComponent(meta.fake.studiengangId)}&semester=${encodeURIComponent(meta.fake.semesterId)}&institut=${encodeURIComponent(meta.fake.instituteId)}`;

test.describe('Öffentliche Qualitäts-, PWA- und A11y-Smoke-Tests', () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test('PWA: Manifest, Icons, Service Worker, Offline-Seite, Robots und Cache-Header', async ({ request }) => {
		test.setTimeout(180000);
		const manifestResp = await request.get('manifest.webmanifest', { failOnStatusCode: false });
		expect(manifestResp.status(), 'Manifest HTTP-Status').toBe(200);
		expect(String(manifestResp.headers()['content-type'] || ''), 'Manifest Content-Type').toMatch(/manifest\+json|application\/json/i);
		const manifest = JSON.parse(await manifestResp.text());
		expect(manifest.name, 'Manifest name').toBeTruthy();
		expect(manifest.short_name, 'Manifest short_name').toBeTruthy();
		expect(manifest.start_url, 'Manifest start_url').toBeTruthy();
		expect(manifest.display, 'Manifest display').toBe('standalone');
		expect(Array.isArray(manifest.icons) && manifest.icons.length, 'Manifest icons').toBeTruthy();
		for (const icon of manifest.icons) {
			const ir = await request.get(icon.src, { failOnStatusCode: false });
			expect(ir.status(), `Icon ${icon.src}`).toBe(200);
			expect(String(ir.headers()['content-type'] || ''), `Icon ${icon.src}: Content-Type`).toMatch(/image\/png/i);
		}

		const swResp = await request.get('sw.js', { failOnStatusCode: false });
		expect(swResp.status(), 'sw.js HTTP-Status').toBe(200);
		const swHeaders = swResp.headers();
		expect(String(swHeaders['content-type'] || ''), 'sw.js Content-Type').toMatch(/javascript|ecmascript/i);
		expect(String(swHeaders['cache-control'] || ''), 'sw.js Cache-Control').toMatch(/no-cache|no-store/i);
		expect(String(swHeaders['service-worker-allowed'] || ''), 'sw.js Service-Worker-Allowed').toBe('/');
		const sw = await swResp.text();
		expect(sw, 'sw.js ohne install-Listener').toContain('install');
		expect(sw, 'sw.js ohne fetch-Listener').toContain('fetch');

		const offline = await request.get('offline.html', { failOnStatusCode: false });
		expect(offline.status(), 'offline.html HTTP-Status').toBe(200);
		const offlineBody = await offline.text();
		expect(offlineBody).toContain('offline-retry');
		expect(offlineBody).toContain('offline-headline');
		expect(offlineBody).toContain('admin-warning');

		const robots = await request.get('robots.txt', { failOnStatusCode: false });
		expect(robots.status(), 'robots.txt HTTP-Status').toBe(200);
		const robotsBody = await robots.text();
		expect(robotsBody).toMatch(/Disallow:\s*\/admin/i);

		const notFound = await request.get('gibt-es-nicht-e2e-' + Date.now(), { failOnStatusCode: false, maxRedirects: 5 });
		expect(notFound.status(), 'Unbekannte URL muss 404 liefern').toBe(404);
		const notFoundBody = await notFound.text();
		expect(notFoundBody).not.toMatch(BAD);
		expect(notFoundBody).toMatch(/404|entwischt|nicht gefunden/i);

		const index = await request.get('index.php?foo=bar', { failOnStatusCode: false, maxRedirects: 0 });
		expect([301, 302, 303, 307, 308], 'index.php muss weiterleiten').toContain(index.status());
		expect(String(index.headers()['location'] || ''), 'index.php Location').toMatch(/startseite/i);
	});

	test('A11y-Basis: Sprache, Titel, Skip-Link, Dark-Mode-Button und eindeutige IDs', async ({ page }) => {
		test.setTimeout(180000);
		const pages = ['startseite', 'faq', 'docs', 'kontakt', 'impressum', 'zeitraster'];
		for (const p of pages) {
			const resp = await page.goto(p, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, resp);
			const info = await page.evaluate(() => {
				const ids = Array.from(document.querySelectorAll('[id]')).map((e) => e.id).filter(Boolean);
				const counts = {};
				for (const id of ids) counts[id] = (counts[id] || 0) + 1;
				const duplicates = Object.keys(counts).filter((id) => counts[id] > 1);
				const skip = document.querySelector('a.skip-link[href]');
				return {
					lang: document.documentElement.getAttribute('lang') || '',
					title: (document.title || '').trim(),
					hasSkip: !!skip && /^#/.test(skip.getAttribute('href') || ''),
					darkLabel: (document.querySelector('#darkModeToggle') ? document.querySelector('#darkModeToggle').getAttribute('aria-label') : '') || '',
					duplicates
				};
			});
			expect(info.lang, `${p}: lang fehlt`).toMatch(/^de\b/i);
			expect(info.title.length, `${p}: title leer`).toBeGreaterThan(0);
			expect(info.hasSkip, `${p}: Skip-Link fehlt`).toBe(true);
			expect(info.darkLabel.length, `${p}: Dark-Mode-Button ohne aria-label`).toBeGreaterThan(0);
			expect(info.duplicates, `${p}: doppelte IDs`).toEqual([]);
		}
	});

	test('Hidden-Attribut wird von CSS respektiert (Mein Tag & Native Share)', async ({ page }) => {
		const resp = await page.goto('startseite', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		const result = await page.evaluate(() => {
			const box = document.createElement('div');
			box.innerHTML = `
				<span class="mein-tag-offline" hidden>Offline</span>
				<button type="button" class="button_like share_native_button" hidden>Teilen</button>
				<div class="hidden-probe" hidden>x</div>
			`;
			document.body.appendChild(box);
			const els = Array.from(box.children).map((el) => ({
				cls: el.className,
				hiddenDisplay: getComputedStyle(el).display
			}));
			box.querySelector('.mein-tag-offline').hidden = false;
			els.push({ cls: 'shown', hiddenDisplay: getComputedStyle(box.querySelector('.mein-tag-offline')).display });
			box.remove();
			return els;
		});
		for (const el of result.slice(0, 3)) {
			expect(el.hiddenDisplay, `${el.cls}: hidden wird von CSS überschrieben`).toBe('none');
		}
		expect(result[3].hiddenDisplay, 'Element nach hidden=false sichtbar').not.toBe('none');
	});

	test('Dark Mode: Toggle, localStorage und Persistenz über Reload', async ({ page }) => {
		const resp = await page.goto('startseite', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		await page.evaluate(() => localStorage.setItem('darkModeEnabled', 'false'));
		await page.reload({ waitUntil: 'domcontentloaded' });
		await expect(page.locator('html')).not.toHaveClass(/dark-mode/);
		await page.locator('#darkModeToggle').click();
		await expect(page.locator('html')).toHaveClass(/dark-mode/);
		await expect(page.locator('body')).toHaveClass(/dark-mode/);
		expect(await page.evaluate(() => localStorage.getItem('darkModeEnabled'))).toBe('true');
		await page.reload({ waitUntil: 'domcontentloaded' });
		await expect(page.locator('html')).toHaveClass(/dark-mode/);
		await page.locator('#darkModeToggle').click();
		await expect(page.locator('html')).not.toHaveClass(/dark-mode/);
		expect(await page.evaluate(() => localStorage.getItem('darkModeEnabled'))).toBe('false');
	});

	test('Offline-Seite: Admin-Hinweis, Online/Offline-Zustand und Retry-Fehlerpfad', async ({ page }) => {
		await page.addInitScript(() => {
			Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
		});
		const resp = await page.goto('offline.html', { waitUntil: 'domcontentloaded' });
		expect(resp ? resp.status() : 200).toBeLessThan(400);
		await expect(page.locator('#offline-headline')).toHaveText(/Sie sind offline/i);
		await expect(page.locator('#admin-warning')).toBeHidden();
		await expect(page.locator('#offline-retry')).toBeVisible();
		await expect(page.locator('#offline-back')).toHaveAttribute('href', /\.\//);

		await page.evaluate(() => sessionStorage.setItem('vvz-offline-from-admin', '1'));
		await page.reload({ waitUntil: 'domcontentloaded' });
		await expect(page.locator('#admin-warning')).toBeVisible();
		await expect(page.locator('#offline-description')).toContainText(/Administrationsseite/i);

		await page.evaluate(() => {
			Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
			window.fetch = function () { return Promise.reject(new Error('offline')); };
			window.dispatchEvent(new Event('offline'));
		});
		await expect(page.locator('#offline-headline')).toHaveText(/Sie sind offline/i);
		await page.locator('#offline-retry').click();
		await expect(page.locator('#offline-retry')).toContainText(/Weiterhin offline/i);

		await page.evaluate(() => {
			Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
			window.dispatchEvent(new Event('online'));
		});
		await expect(page.locator('body')).toHaveClass(/is-online/);
		await expect(page.locator('#offline-headline')).toHaveText(/Sie sind wieder online/i);
		await expect(page.locator('#offline-status-text')).toHaveText(/Verbindung wiederhergestellt/i);
	});

	test('Startseite: Filter- und Details-Toggle aktualisieren Sichtbarkeit und ARIA', async ({ page }) => {
		const resp = await page.goto(FILTER_START, { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		const filterToggle = page.locator('#filter_toggle').first();
		await expect(filterToggle).toBeVisible();
		const beforeVisible = await page.locator('#filter').first().isVisible().catch(() => false);
		const beforeAria = await filterToggle.getAttribute('aria-expanded');
		await filterToggle.click();
		await expect.poll(async () => await page.locator('#filter').first().isVisible().catch(() => false)).toBe(!beforeVisible);
		const afterAria = await filterToggle.getAttribute('aria-expanded');
		expect(afterAria, 'aria-expanded muss sich beim Filter-Toggle ändern').not.toBe(beforeAria);

		const detailsToggle = page.locator('#toggle_all_details').first();
		if (await detailsToggle.count()) {
			const beforePressed = await detailsToggle.getAttribute('aria-pressed');
			await detailsToggle.click();
			const afterPressed = await detailsToggle.getAttribute('aria-pressed');
			expect(afterPressed, 'aria-pressed muss sich beim Details-Toggle ändern').not.toBe(beforePressed);
		}
		await assertNoPhpFailure(page);
	});

	test('Startseite: XSS-/SQLi-Suchbegriffe werden sicher verarbeitet', async ({ page }) => {
		test.setTimeout(180000);
		const payloads = ['"><script>window.__xss=1</script>', '"><img src=x onerror="window.__xss=1">', "' OR 1=1 -- ", '%_'];
		for (const payload of payloads) {
			const url = `${FILTER_START}&vltitel=${encodeURIComponent(payload)}`;
			const resp = await page.goto(url, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page, resp, { allowAlerts: true });
			const state = await page.evaluate(() => ({
				xss: window.__xss,
				script: Array.from(document.querySelectorAll('script')).some((s) => (s.textContent || '').includes('window.__xss=1')),
				img: document.querySelectorAll('img[src="x"]').length
			}));
			expect(state.xss, `XSS ausgeführt für ${payload}`).toBeUndefined();
			expect(state.script, `XSS-Script injiziert für ${payload}`).toBe(false);
			expect(state.img, `XSS-Bild injiziert für ${payload}`).toBe(0);
			expect(await page.locator('script:has-text("window.__xss=1")').count(), `Script-Tag mit XSS-Payload für ${payload}`).toBe(0);
		}
	});

	test('Öffentliche Seiten: kaputte Query-Arrays/Nullbytes/Großwerte ohne PHP-Fehler', async ({ request }) => {
		test.setTimeout(180000);
		const urls = [
			'startseite?studiengang[]=x&semester[]=y&institut[]=z',
			'startseite?vltitel[]=x&dozent[]=y',
			'startseite?veranstaltung=%00',
			'faq.php?x[]=1&y[z]=2',
			'docs.php?q=' + 'A'.repeat(1500),
			'kontakt.php?frage_id[]=1',
			'impressum.php?x=%00%FF',
			'zeitraster.php?semester[]=1',
			'ical.php?veranstaltung=999999999999999999999999',
			'pruefungsnummer_info.php?id=' + encodeURIComponent("' OR 1=1 -- "),
			'event_file.php?veranstaltung[]=1'
		];
		for (const url of urls) {
			const resp = await request.get(url, { failOnStatusCode: false, maxRedirects: 5 });
			const body = await resp.text().catch(() => '');
			expect(resp.status(), `${url}: HTTP-Status`).toBeLessThan(500);
			expect(body, `${url}: PHP-/SQL-/Stack-Fehler`).not.toMatch(BAD);
			expect(body, `${url}: Pfad-Leak`).not.toMatch(/\/var\/www\/|root:x:0:0/);
			expect(body, `${url}: XSS unescaped`).not.toMatch(/<script>window\.__xss=1<\/script>/i);
		}
	});
});
