const { test, expect } = require('../../fixtures');
const { meta, pages, assertNoPhpFailure, dbQuery, discoverPublicRoutes, progressLogger } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';
const CLICK_SELECTOR = 'a[href], button, input[type="button"], input[type="submit"], [role="button"], summary, [onclick]';
const PUBLIC_ROUTES = [
	'startseite', 'faq', 'faq.php', 'docs', 'docs.php', 'kontakt', 'kontakt.php',
	'impressum', 'impressum.php', 'zeitraster', 'zeitraster.php', 'api', 'api.php',
	'pruefungsnummer_info', '404.php'
];
const PUBLIC_ROUTE_LABELS = {
	'startseite': 'Startseite',
	'startseite.php': 'Startseite',
	'faq': 'FAQ',
	'faq.php': 'FAQ',
	'docs': 'Dokumente',
	'docs.php': 'Dokumente',
	'kontakt': 'Kontakt',
	'kontakt.php': 'Kontakt',
	'impressum': 'Impressum',
	'impressum.php': 'Impressum',
	'zeitraster': 'Zeitraster',
	'zeitraster.php': 'Zeitraster',
	'api': 'API-Übersicht',
	'api.php': 'API',
	'search.php': 'Suche (JSON)',
	'manifest.webmanifest': 'PWA-Manifest',
	'sw.js': 'Service Worker',
	'offline.html': 'Offline-Seite',
	'robots.txt': 'robots.txt',
	'404.php': '404-Fehlerseite',
	'pruefungsnummer_info': 'Prüfungsnummer-Info'
};
function describePublicRoute(url) {
	const rawUrl = String(url || '');
	const path = rawUrl.split(/[?#]/)[0].replace(/^\/+/, '') || 'startseite';
	if (path === 'startseite' && rawUrl.includes('?')) return 'Startseite (gefilterte Ansicht)';
	const label = PUBLIC_ROUTE_LABELS[path];
	return label ? `${label} (${path})` : path;
}

test.describe('Wirklich alles anklicken: alle sicheren Links/Buttons auf allen Seiten mindestens 1x', () => {
	test('alle öffentlichen und Admin-Seiten: jeder eindeutige sichere Link/Button wird angeklickt und geprüft', async ({ browser, page }) => {
		test.setTimeout(2400000);
		const tables = ['gebaeude', 'faq', 'users', 'veranstaltung', 'dozent', 'page', 'role'];
		const counts = async () => {
			const out = {};
			for (const t of tables) {
				const rows = await dbQuery(`SELECT COUNT(*) AS c FROM \`${t}\``);
				out[t] = Number(rows[0] ? rows[0].c : 0);
			}
			return out;
		};
		const before = await counts();
		const seen = new Set();
		let clickedTotal = 0;

		async function clickAllOnPage(targetPage, url, pageLabel, onActivity) {
			const activity = (text) => { if (onActivity) onActivity(text); };
			activity(`Öffne ${pageLabel} …`);
			const baseResp = await targetPage.goto(url, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(targetPage, baseResp);
			const items = await targetPage.evaluate((selector) => {
				const out = [];
				const dangerRx = /(?:delete|löschen|loeschen|abmelden|logout|reset|initialdatensatz|new_demo_uni|backup|wiederherstell|restore|importier|hochladen|export|herunterladen|download|entfernen|remove|leeren|zurücksetzen|rechnung|bezahlen|articel|artikel|speichern|anlegen|hinzufügen|dbdiff|passwort|password)/i;
				const els = Array.from(document.querySelectorAll(selector));
				els.forEach((el, rawIndex) => {
					if (!el || !el.getBoundingClientRect) return;
					const r = el.getBoundingClientRect();
					const cs = getComputedStyle(el);
					if (r.width <= 1 || r.height <= 1 || cs.display === 'none' || cs.visibility === 'hidden' || el.disabled) return;
					const tag = (el.tagName || '').toLowerCase();
					const type = (el.getAttribute('type') || '').toLowerCase();
					const text = (el.innerText || el.value || el.getAttribute('aria-label') || el.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 120);
					const anchor = el.closest('a[href]');
					const href = el.getAttribute('href') || (anchor ? anchor.getAttribute('href') : '') || '';
					const onclick = el.getAttribute('onclick') || (anchor ? anchor.getAttribute('onclick') || '' : '');
					const form = el.closest('form');
					if (tag === 'input' && ['submit', 'reset', 'image'].includes(type)) return;
					if (tag === 'button') {
						if (type === 'submit') return;
						if (!type && form) return; // Default-Submit-Buttons nicht auslösen
						if (form && /(?:create_|update_|delete|delete_for_sure|new_user|neue_rolle|import_|upload)/.test(form.innerHTML || '')) return;
					}
					if (tag === 'a') {
						if (!href) return;
						if (/^\s*#/.test(href)) {
							const allowedHash = el.id === 'filter_toggle' || el.id === 'toggle_all_details' || el.getAttribute('role') === 'button' || onclick;
							if (!allowedHash) return;
						}
						if (/^\s*(?:javascript:|mailto:|tel:)/i.test(href)) {
							if (!onclick && el.getAttribute('role') !== 'button') return;
						} else {
							try {
								const u = new URL(href, location.href);
								if (u.origin !== location.origin || !/^https?:$/.test(u.protocol)) return;
							} catch (e) { return; }
							if (/\.(?:pdf|zip|gz|tar|xlsx?|csv|ics|docx?)$/i.test(href)) return;
						}
					}
					if (dangerRx.test(text) || dangerRx.test(href) || dangerRx.test(onclick)) return;
					if (el.getAttribute('aria-disabled') === 'true') return;
					const target = (anchor ? anchor.getAttribute('target') : el.getAttribute('target')) || '';
					const key = [tag, href, onclick, text, type, el.id || '', target].join('|');
					out.push({ rawIndex, tag, type, text, href, onclick, key, target, isNav: !!href && !/^\s*#/.test(href) && !/^_blank$/i.test(target) });
				});
				return out;
			}, CLICK_SELECTOR);

			activity(`${pageLabel}: ${items.length} sichere Links/Buttons gefunden`);
			let clickedHere = 0;
			for (const item of items) {
				if (seen.has(item.key)) continue;
				seen.add(item.key);
				const targetLabel = item.text ? `„${item.text}“` : (item.tag === 'a' ? 'Link' : item.tag);
				activity(`Klicke auf ${targetLabel} auf ${pageLabel} (${clickedHere + 1}/${items.length}) …`);
				const resp = await targetPage.goto(url, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				await assertNoPhpFailure(targetPage, resp);
				const marked = await targetPage.evaluate(({ selector, rawIndex }) => {
					const el = Array.from(document.querySelectorAll(selector))[rawIndex];
					if (!el) return false;
					el.setAttribute('data-vvz-click-target', '1');
					return true;
				}, { selector: CLICK_SELECTOR, rawIndex: item.rawIndex });
				if (!marked) continue;
				const loc = targetPage.locator('[data-vvz-click-target="1"]').first();
				if (!(await loc.isVisible().catch(() => false)) || await loc.isDisabled().catch(() => true)) continue;
				const blanksTo = /^_blank$/i.test(item.target || '');
				const popupPromise = targetPage.waitForEvent('popup', { timeout: blanksTo ? 3000 : 200 }).catch(() => null);
				const downloadPromise = targetPage.waitForEvent('download', { timeout: 250 }).catch(() => null);
				const navPromise = item.isNav
					? targetPage.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 2500 }).catch(() => null)
					: null;
				try {
					await loc.click({ timeout: 5000 });
				} catch (e) {
					await targetPage.evaluate(({ selector, rawIndex }) => {
						const el = Array.from(document.querySelectorAll(selector))[rawIndex];
						if (el) el.click();
					}, { selector: CLICK_SELECTOR, rawIndex: item.rawIndex }).catch(() => {});
				}
				const popup = await popupPromise;
				if (popup) {
					await popup.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});
					const popupBody = await popup.locator('body').innerText().catch(() => '');
					expect(popupBody, `Popup nach Klick "${item.text}": PHP-Fehler`).not.toMatch(/Fatal error|Parse error|Warning:|Deprecated:|mysqli_sql_exception|Undefined array key/i);
					await popup.close().catch(() => {});
				}
				const download = await downloadPromise;
				if (download) await download.cancel().catch(() => {});
				if (navPromise) await navPromise;
				await targetPage.waitForLoadState('domcontentloaded').catch(() => {});
				await targetPage.waitForTimeout(item.isNav ? 30 : 60);
				await assertNoPhpFailure(targetPage, null, { allowAlerts: true });
				expect(targetPage.url(), `Klick "${item.text}" führte zu unerwartetem Logout/Reset`).not.toMatch(/logout|initialdatensatz|new_demo_uni/i);
				clickedHere++;
				clickedTotal++;
			}
			return clickedHere;
		}

		// Öffentliche Seiten ohne Login
		const publicCtx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		try {
			const pubPage = await publicCtx.newPage();
			const filterUrl = `startseite?studiengang=${encodeURIComponent(meta.fake.studiengangId)}&semester=${encodeURIComponent(meta.fake.semesterId)}&institut=${encodeURIComponent(meta.fake.instituteId)}`;
			const discovered = await discoverPublicRoutes(pubPage, { baseURL, extraSeeds: PUBLIC_ROUTES });
			const publicUrls = [...new Set([...discovered, ...PUBLIC_ROUTES, filterUrl])]
				.filter((url) => !/^(?:ical|event_file)\.php(?:[?#]|$)/i.test(String(url)));
			const totalTargets = publicUrls.length + pages.length;
			const progress = progressLogger('Klick-Tour: sichere Links & Buttons', totalTargets, Math.max(1, Math.ceil(totalTargets / 20)));
			let targetDone = 0;
			for (const url of publicUrls) {
				const label = describePublicRoute(url);
				await clickAllOnPage(pubPage, url, `öffentliche Seite: ${label}`, (detail) => progress(targetDone, detail));
				targetDone++;
				progress(targetDone, `Fertig: ${label} · insgesamt ${clickedTotal} Klicks`);
			}
			for (const p of pages) {
				const label = `Admin-Seite „${p.name || p.file}“ (${p.file})`;
				await clickAllOnPage(page, `admin?page=${p.id}`, label, (detail) => progress(targetDone, detail));
				targetDone++;
				progress(targetDone, `Fertig: ${label} · insgesamt ${clickedTotal} Klicks`);
			}
		} finally {
			await publicCtx.close();
		}


		const after = await counts();
		expect(after, 'Klick-Tour hat DB-Daten verändert').toEqual(before);
		if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[click-all] ${clickedTotal} eindeutige sichere Links/Buttons auf ${pages.length} Admin- und ${PUBLIC_ROUTES.length + 1} öffentlichen Seiten angeklickt`);
	});
});
