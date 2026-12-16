const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { test, expect } = require('../../fixtures');
const { meta, pages, assertNoPhpFailure, discoverPublicRoutes, progressLogger } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';
const MARKER = `E2S${Date.now().toString(36)}`;
const CSS_MARKER = 'vvz-e2e-css-inject';
const PAYLOAD = `${MARKER} "><script>window.__xss=1</script><img src=x onerror="window.__xss=1"><svg/onload="window.__xss=1"></svg><style>#${CSS_MARKER}{display:none!important}</style><div id="${CSS_MARKER}">x</div>`;

function hashStr(stamp) {
	let h = 2166136261;
	for (let i = 0; i < stamp.length; i++) {
		h ^= stamp.charCodeAt(i);
		h = Math.imul(h, 16777619) >>> 0;
	}
	return h >>> 0;
}
function shortAbk(stamp, len) {
	const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
	let h = hashStr(stamp);
	let out = '';
	for (let i = 0; i < len; i++) {
		out += chars[h % chars.length];
		h = Math.floor(h / chars.length) + ((h * 33) >>> 0);
	}
	return out || 'X';
}
function sqlStr(value) {
	return "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}
function dumpDb(file) {
	const args = ['--socket=/run/mysqld/mysqld.sock', '-uroot', '--databases', 'db_vvz_fakeuni'];
	const env = { ...process.env, MYSQL_PWD: process.env.MYSQL_PWD || 'rootpw' };
	let lastErr = null;
	for (const bin of ['mariadb-dump', 'mysqldump']) {
		try {
			const out = execFileSync(bin, args, { env, maxBuffer: 128 * 1024 * 1024 });
			fs.writeFileSync(file, out);
			return true;
		} catch (e) { lastErr = e; }
	}
	throw new Error(`DB-Dump fehlgeschlagen: ${lastErr && lastErr.message}`);
}
function restoreDb(file) {
	const env = { ...process.env, MYSQL_PWD: process.env.MYSQL_PWD || 'rootpw' };
	let lastErr = null;
	for (const bin of ['mariadb', 'mysql']) {
		try {
			const r = spawnSync(bin, ['--socket=/run/mysqld/mysqld.sock', '-uroot'], { env, input: fs.readFileSync(file), maxBuffer: 128 * 1024 * 1024 });
			if (r.status === 0) return true;
			lastErr = new Error(String(r.stderr || r.stdout || `exit ${r.status}`));
		} catch (e) { lastErr = e; }
	}
	throw new Error(`DB-Restore fehlgeschlagen: ${lastErr && lastErr.message}`);
}

const FIND_BLOCKS_FN = `
function findSaveBlocks() {
	const submits = Array.from(document.querySelectorAll('input[type="submit"], button[type="submit"], button'));
	const blocks = [];
	const seen = new Set();
	for (const submit of submits) {
		const val = (submit.getAttribute('value') || submit.innerText || '').trim();
		if (!/^(Speichern|Anlegen|Eintragen|Hinzufügen)$/i.test(val)) continue;
		if (submit.disabled) continue;
		let scope = submit.closest('form');
		const hasFieldsInForm = scope && scope.querySelector('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="file"]),textarea,select');
		if (!scope || !hasFieldsInForm) scope = submit.closest('tr') || submit.parentElement;
		if (!scope || seen.has(scope)) continue;
		const hidden = Array.from(scope.querySelectorAll('input[type="hidden"]')).map((e) => e.getAttribute('name') || '');
		if (hidden.some((n) => /^(delete|delete_for_sure|import|upload|backup|restore|reset|commit|action)/i.test(n))) continue;
		if (scope.querySelector('input[type="file"]')) continue;
		const controls = Array.from(scope.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="file"]),textarea,select'))
			.filter((el) => el.getAttribute('name') && !el.disabled);
		if (!controls.length) continue;
		if (controls.some((el) => { const t = (el.getAttribute('type') || '').toLowerCase(); return t === 'submit' || t === 'file'; })) continue;
		seen.add(scope);
		blocks.push(scope);
	}
	return blocks;
}
`;

function safeValue(field, attempt, stamp) {
	const name = String(field.name || '');
	const type = String(field.type || '').toLowerCase();
	const max = Number(field.maxLength || 0);
	const low = name.toLowerCase();
	if (type === 'number' || /\b(number|range)$/.test(type)) return '1';
	if (type === 'date') return '2099-12-31';
	if (type === 'month') return '2099-12';
	if (type === 'time') return '12:00';
	if (type === 'datetime-local') return '2099-12-31T12:00';
	if (type === 'email' || low.includes('email')) return `e2e-${stamp}-${attempt}@example.org`;
	if (low.includes('pass') || type === 'password') return `E2ePass!${stamp}${attempt}`;
	if (low.includes('abkuerzung') || low.includes('abk') || low.includes('kuerzel') || (max > 0 && max <= 10)) {
		const len = max > 0 ? Math.min(max, 10) : 8;
		return shortAbk(`${stamp}-${attempt}-${name}`, len);
	}
	if (low.includes('start_nr')) return String(1000 + (hashStr(`${stamp}${attempt}${name}`) % 8000));
	if (low.includes('order_key') || low.includes('wie_oft') || low.includes('stunde') || low.includes('jahr') || low.includes('semester')) return String(1 + (hashStr(`${stamp}${attempt}${name}`) % 20));
	if (low.includes('url') || low.includes('studienordnung') || low.includes('link')) return `https://example.org/e2e/${stamp}/${attempt}`;
	return `E2E ${name} ${stamp} ${attempt}`;
}

test.describe('Gespeichertes XSS in ALLEN Formularfeldern automatisch', () => {
	test('jedes editierbare Text-/Textarea-Feld aller Formulare mit Script-Payload befüllen, überall auf Ausführung prüfen, DB danach wiederherstellen', async ({ page, browser }) => {
		test.setTimeout(3600000);
		const dumpFile = path.join(os.tmpdir(), `vvz-e2e-xss-sweep-${MARKER}.sql`);
		dumpDb(dumpFile);
		const attempts = [];
		let restored = false;
		const pagesToCheck = new Set(['startseite', 'faq', 'docs', 'kontakt', 'impressum', 'zeitraster', 'api', 'search.php']);
		try {
			const pageForms = [];
			for (const p of pages) {
				const resp = await page.goto(`admin?page=${p.id}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				await assertNoPhpFailure(page, resp);
				const blocks = await page.evaluate(`(() => {
					${FIND_BLOCKS_FN}
					const blocks = findSaveBlocks();
					return blocks.map((scope, bi) => {
						const fields = Array.from(scope.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="file"]),textarea,select'))
							.filter((el) => el.getAttribute('name') && !el.disabled)
							.map((el, fi) => {
								const tag = el.tagName.toLowerCase();
								const type = String(el.getAttribute('type') || (tag === 'textarea' ? 'textarea' : '')).toLowerCase();
								return {
									fi,
									name: el.getAttribute('name'),
									tag,
									type: type || 'text',
									value: el.value || '',
									options: tag === 'select' ? Array.from(el.options).map((o) => o.value) : [],
									maxLength: el.getAttribute('maxlength') ? Number(el.getAttribute('maxlength')) : 0,
									required: !!el.required
								};
							});
						return {
							bi,
							hidden: Array.from(scope.querySelectorAll('input[type="hidden"]')).map((e) => e.getAttribute('name') || ''),
							fields
						};
					});
				})()`);
				const seenSignatures = new Set();
				for (const block of blocks) {
					const targetFields = block.fields.filter((f) => f.tag === 'textarea' || ['text', 'search', 'email', 'url', 'tel', 'password'].includes(f.type));
					if (!targetFields.length) continue;
					const sig = block.fields.map((f) => `${f.tag}:${f.type}:${f.name}`).sort().join('|');
					if (seenSignatures.has(sig)) continue;
					seenSignatures.add(sig);
					pageForms.push({ page: p, pageId: p.id, block, targetFields });
				}
			}

			const totalAttempts = pageForms.reduce((n, item) => n + item.targetFields.length, 0);
			console.log(`[progress] Stored-XSS-Feldmatrix: ${totalAttempts} Feldversuche auf ${pageForms.length} Formularen in ${new Set(pageForms.map((x) => x.page.file)).size} Seiten ...`);
			const attemptProgress = progressLogger('Stored-XSS-Feldversuche', totalAttempts, Math.max(1, Math.ceil(totalAttempts / 20)));
			let attemptNo = 0;
			for (const item of pageForms) {
				for (const target of item.targetFields) {
					attemptNo++;
					attemptProgress(attemptNo - 1, `${item.page.file}.${target.name}`);
					const resp = await page.goto(`admin?page=${item.pageId}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
					await assertNoPhpFailure(page, resp);
					const prepared = await page.evaluate(`(({ bi, fi, targetName, payload, attempt, stamp }) => {
						${FIND_BLOCKS_FN}
						const blocks = findSaveBlocks();
						const scope = blocks[bi];
						if (!scope) return { ok: false, reason: 'block-missing' };
						const controls = Array.from(scope.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="file"]),textarea,select'))
							.filter((el) => el.getAttribute('name') && !el.disabled);
						function hashStr(s) {
							let h = 2166136261;
							for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
							return h >>> 0;
						}
						function shortAbk(s, len) {
							const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let h = hashStr(s); let out = '';
							for (let i = 0; i < len; i++) { out += chars[h % chars.length]; h = Math.floor(h / chars.length) + ((h * 33) >>> 0); }
							return out || 'X';
						}
						function safeValue(name, tag, type, max, attempt, stamp) {
							const low = String(name || '').toLowerCase();
							if (type === 'number' || type === 'range') return '1';
							if (type === 'date') return '2099-12-31';
							if (type === 'month') return '2099-12';
							if (type === 'time') return '12:00';
							if (type === 'datetime-local') return '2099-12-31T12:00';
							if (type === 'email' || low.includes('email')) return 'e2e-' + stamp + '-' + attempt + '@example.org';
							if (low.includes('pass') || type === 'password') return 'E2ePass!' + stamp + attempt;
							if (low.includes('abkuerzung') || low.includes('abk') || low.includes('kuerzel') || (max > 0 && max <= 10)) {
								const len = max > 0 ? Math.min(max, 10) : 8;
								return shortAbk(stamp + '-' + attempt + '-' + name, len);
							}
							if (low.includes('start_nr')) return String(1000 + (hashStr(stamp + attempt + name) % 8000));
							if (low.includes('order_key') || low.includes('wie_oft') || low.includes('stunde') || low.includes('jahr') || low.includes('semester')) return String(1 + (hashStr(stamp + attempt + name) % 20));
							if (low.includes('url') || low.includes('studienordnung') || low.includes('link') || type === 'url') return 'https://example.org/e2e/' + stamp + '/' + attempt;
							if (tag === 'textarea') return 'E2E Textarea ' + name + ' ' + stamp + ' ' + attempt;
							return 'E2E ' + name + ' ' + stamp + ' ' + attempt;
						}
						for (let idx = 0; idx < controls.length; idx++) {
							const el = controls[idx];
							const tag = el.tagName.toLowerCase();
							const type = String(el.getAttribute('type') || (tag === 'textarea' ? 'textarea' : '')).toLowerCase();
							const name = el.getAttribute('name');
							if (tag === 'select') {
								if (!el.value) {
									const opt = Array.from(el.options).find((o) => o.value !== '');
									if (opt) el.value = opt.value;
								}
								continue;
							}
							if (type === 'checkbox' || type === 'radio') continue;
							const max = el.getAttribute('maxlength') ? Number(el.getAttribute('maxlength')) : 0;
							let value;
							if (idx === fi && name === targetName) {
								value = payload;
							} else if (el.value && !/^E2E\s/.test(el.value)) {
								value = el.value;
							} else if (tag === 'textarea' || ['text', 'search', 'email', 'url', 'tel', 'password', 'number', 'date', 'month', 'time', 'datetime-local'].includes(type)) {
								value = safeValue(name, tag, type, max, attempt, stamp);
							}
							if (value !== undefined) {
								const proto = tag === 'textarea' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
								const desc = Object.getOwnPropertyDescriptor(proto, 'value');
								if (desc && desc.set) desc.set.call(el, String(value)); else el.value = String(value);
								el.setAttribute('data-e2e-xss-field', '1');
							}
						}
						const targetEl = controls[fi];
						if (!targetEl || targetEl.getAttribute('name') !== targetName) return { ok: false, reason: 'field-mismatch', got: targetEl ? targetEl.getAttribute('name') : null };
						const submit = Array.from(scope.querySelectorAll('input[type="submit"], button[type="submit"], button'))
							.find((el) => !el.disabled && /^(Speichern|Anlegen|Eintragen|Hinzufügen)$/i.test((el.getAttribute('value') || el.innerText || '').trim()));
						if (!submit) return { ok: false, reason: 'submit-missing' };
						const hiddenNames = Array.from(scope.querySelectorAll('input[type="hidden"]')).map((e) => e.getAttribute('name') || '');
						setTimeout(() => submit.click(), 0);
						return { ok: true, field: targetName, isCreate: hiddenNames.some((n) => /^create_|^new_user$|^api_new$|^new_|^neue_rolle$/.test(n)) };
					})`, { bi: item.block.bi, fi: target.fi, targetName: target.name, payload: PAYLOAD, attempt: attemptNo, stamp: MARKER });
					if (!prepared || !prepared.ok) continue;
					await Promise.race([
						page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 8000 }).catch(() => null),
						page.waitForTimeout(2500)
					]);
					await page.waitForLoadState('domcontentloaded').catch(() => {});
					await assertNoPhpFailure(page, null, { allowAlerts: true });
					const state = await page.evaluate((marker) => ({
						xss: window.__xss,
						markerEl: !!document.getElementById(marker),
						markerStyle: Array.from(document.querySelectorAll('style')).some((s) => (s.textContent || '').includes('#' + marker)),
						injectedScript: Array.from(document.querySelectorAll('script')).some((s) => (s.textContent || '').includes('window.__xss=1')),
						injectedImg: !!document.querySelector('img[src="x"]')
					}), CSS_MARKER);
					expect(state, `XSS ausgeführt/ungesichert nach Eingabe in ${item.page.file}.${target.name} (Versuch #${attemptNo})`).toEqual({ xss: undefined, markerEl: false, markerStyle: false, injectedScript: false, injectedImg: false });
					attempts.push({ page: item.page.file, field: target.name, type: target.type });
					attemptProgress(attemptNo, `${item.page.file}.${target.name}`);
				}
			}

			// Alle Admin- und öffentlichen Seiten prüfen, ob einer der gespeicherten Payloads irgendwo ausgeführt wird.
			const adminCrawlProgress = progressLogger('Stored-XSS Admin-Crawl', pages.length, Math.max(1, Math.ceil(pages.length / 10)));
			let adminCrawlDone = 0;
			for (const p of pages) {
				adminCrawlDone++;
				adminCrawlProgress(adminCrawlDone, p.file);
				const resp = await page.goto(`admin?page=${p.id}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				await assertNoPhpFailure(page, resp, { allowAlerts: true });
				const state = await page.evaluate((marker) => ({
					xss: window.__xss,
					markerEl: !!document.getElementById(marker),
					markerStyle: Array.from(document.querySelectorAll('style')).some((s) => (s.textContent || '').includes('#' + marker)),
					injectedScript: Array.from(document.querySelectorAll('script')).some((s) => (s.textContent || '').includes('window.__xss=1')),
					injectedImg: !!document.querySelector('img[src="x"]')
				}), CSS_MARKER);
				expect(state, `Gespeichertes XSS wird auf Admin-Seite ${p.file} ausgeführt`).toEqual({ xss: undefined, markerEl: false, markerStyle: false, injectedScript: false, injectedImg: false });
			}

			const pubCtx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
			try {
				const pub = await pubCtx.newPage();
				const routes = new Set([...pagesToCheck, ...(await discoverPublicRoutes(pub, { baseURL }))]);
				const pubCrawlProgress = progressLogger('Stored-XSS Public-Crawl', routes.size, Math.max(1, Math.ceil(routes.size / 10)));
				let pubCrawlDone = 0;
				for (const route of routes) {
					pubCrawlDone++;
					pubCrawlProgress(pubCrawlDone, route);
					const resp = await pub.goto(route, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
					await assertNoPhpFailure(pub, resp, { allowAlerts: true });
					const state = await pub.evaluate((marker) => ({
						xss: window.__xss,
						markerEl: !!document.getElementById(marker),
						markerStyle: Array.from(document.querySelectorAll('style')).some((s) => (s.textContent || '').includes('#' + marker)),
						injectedScript: Array.from(document.querySelectorAll('script')).some((s) => (s.textContent || '').includes('window.__xss=1')),
						injectedImg: !!document.querySelector('img[src="x"]')
					}), CSS_MARKER);
					expect(state, `Gespeichertes XSS wird auf öffentlicher Seite ${route} ausgeführt`).toEqual({ xss: undefined, markerEl: false, markerStyle: false, injectedScript: false, injectedImg: false });
				}
				const searchResp = await pubCtx.request.get(`search.php?term=${encodeURIComponent(MARKER)}`, { failOnStatusCode: false });
				expect(searchResp.status(), 'Suche nach XSS-Marker: HTTP-Status').toBeLessThan(500);
				const searchBody = await searchResp.text();
				expect(searchBody, 'Suche nach XSS-Marker: PHP-Fehler').not.toMatch(/Fatal error|Warning:|Deprecated:|mysqli_sql_exception|Undefined array/i);
			} finally {
				await pubCtx.close();
			}
			if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[stored-xss] ${attempts.length} Formularfeld-Versuche in ${new Set(attempts.map((a) => a.page)).size} Seiten geprüft`);
		} finally {
			await page.goto('about:blank').catch(() => {});
			try {
				restoreDb(dumpFile);
				restored = true;
			} finally {
				try { fs.unlinkSync(dumpFile); } catch (e) {}
			}
			if (!restored) console.error('[stored-xss] WARNUNG: DB konnte nicht wiederhergestellt werden');
		}
	});
});
