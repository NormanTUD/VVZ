const base = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

function attachConsole(page, testInfo) {
	const label = testInfo ? testInfo.title : 'setup';
	if (!page.__vvzE2EErrors) page.__vvzE2EErrors = [];
	if (!page.__vvzE2ERequestFailures) page.__vvzE2ERequestFailures = [];
	const fail = (kind, text) => {
		const msg = `[browser ${kind}][${label}] ${text}`;
		console.log(msg);
		page.__vvzE2EErrors.push(msg);
	};
	page.on('console', (msg) => {
		const type = msg.type();
		const loc = msg.location ? ` @ ${msg.location().url || ''}:${msg.location().lineNumber || 0}` : '';
		const line = `[browser][${label}][${type}] ${msg.text()}${loc}`;
		const isProblem = type === 'warning' || type === 'error';
		const verboseRequested = process.env.E2E_VERBOSE_CONSOLE === '1';
		// Browser info/verbose/log messages are only printed on explicit request;
		// warnings/errors are always shown and handled as test failures.
		if (isProblem || verboseRequested) console.log(line);
		if (isProblem) {
			fail(type.toUpperCase(), `${msg.text()}${loc}`);
		}
	});
	page.on('pageerror', (err) => fail('ERROR', err && err.stack ? err.stack : String(err)));
	page.on('requestfailed', (req) => {
		const failureText = req.failure() ? req.failure().errorText : '';
		const resourceType = String(req.resourceType ? req.resourceType() : '').toLowerCase();
		// Downloads (ICS/PDF/Exporte) und normale Subressourcen (Bild/CSS/JS/Font/Media)
		// brechen bei Seitenwechseln in Chromium regulär mit ERR_ABORTED ab.
		if (/ERR_ABORTED/i.test(failureText) && (
			/(?:event_file\.php|ical\.php|download|export|\.pdf(?:\?|$)|\.ics(?:\?|$)|\.csv(?:\?|$)|\.xlsx?(?:\?|$)|\.zip(?:\?|$))/i.test(req.url())
			|| ['image', 'stylesheet', 'script', 'font', 'media'].includes(resourceType)
		)) {
			return;
		}
		page.__vvzE2ERequestFailures.push(`${req.method()} ${req.url()} ${failureText}`);
		fail('REQUESTFAILED', `${req.method()} ${req.url()} ${failureText}`);
	});
}

function assertNoUnexpectedErrors(page) {
	if (page.__vvzE2EErrors && page.__vvzE2EErrors.length && !process.env.E2E_ALLOW_BROWSER_ERRORS) {
		throw new Error(page.__vvzE2EErrors.join('\n'));
	}
}


function snapshotDb() {
	const target = process.env.E2E_DB_SNAPSHOT_FILE || path.resolve(__dirname, '../../e2e-artifacts/resume-db.sql');
	const tmp = `${target}.tmp.${process.pid}.${Date.now()}`;
	const args = ['--socket=/run/mysqld/mysqld.sock', '-uroot', '--databases', 'vvz_global', 'db_vvz_fakeuni', 'startpage'];
	const env = { ...process.env, MYSQL_PWD: process.env.MYSQL_PWD || 'rootpw' };
	const bins = ['mariadb-dump', 'mysqldump'];
	let lastErr = null;
	for (const bin of bins) {
		try {
			const output = execFileSync(bin, args, { env, maxBuffer: 64 * 1024 * 1024 });
			fs.mkdirSync(path.dirname(target), { recursive: true });
			fs.writeFileSync(tmp, output);
			fs.renameSync(tmp, target);
			return true;
		} catch (e) {
			lastErr = e;
			try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch (e2) {}
		}
	}
	console.log('[db-snapshot] WARNUNG: Snapshot fehlgeschlagen: ' + (lastErr && lastErr.message ? lastErr.message : lastErr));
	return false;
}

function failureArtifactDir() {
	return process.env.E2E_FAILURE_DIR || path.resolve(__dirname, '../../e2e-artifacts/failure-screenshots');
}

async function annotateFailureScreenshot(page, testInfo, context = {}) {
	try {
		await page.evaluate(({ errorText, banner }) => {
			function addBanner() {
				const old = document.getElementById('vvz-failure-banner');
				if (old) old.remove();
				if (!banner) return;
				const box = document.createElement('div');
				box.id = 'vvz-failure-banner';
				box.style.cssText = 'position:fixed;left:10px;right:10px;top:10px;z-index:2147483647;max-height:42vh;overflow:auto;background:#fff5f5;color:#7f1d1d;border:2px solid #dc2626;border-radius:8px;padding:10px 12px;font:13px/1.35 system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.25);white-space:pre-wrap;';
				box.textContent = banner;
				document.body.appendChild(box);
			}
			addBanner();
			const styleId = 'vvz-failure-annotation-style';
			if (!document.getElementById(styleId)) {
				const st = document.createElement('style');
				st.id = styleId;
				st.textContent = '.vvz-failure-mark{position:absolute;z-index:2147483646;pointer-events:none;border:3px solid rgba(220,38,38,.45);background:rgba(220,38,38,.10);border-radius:6px;box-sizing:border-box}.vvz-failure-arrow{position:absolute;z-index:2147483647;pointer-events:none;opacity:.20;filter:drop-shadow(0 2px 4px rgba(0,0,0,.1))}';
				(document.head || document.documentElement).appendChild(st);
			}
			const visible = (el) => {
				if (!el || !el.getBoundingClientRect) return false;
				const r = el.getBoundingClientRect();
				const cs = getComputedStyle(el);
				return r.width > 2 && r.height > 2 && cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity || '1') > 0;
			};
			const errRx = /fatal error|warning:|notice:|deprecated:|exception|mysqli_sql|undefined array|undefined variable|undefined index|darf nicht|konnte nicht|existierte bereits|fehler|error/i;
			let target = null;
			const meaningful = (el) => {
				if (!visible(el)) return false;
				if (el.id === 'vvz-failure-banner' || (el.closest && el.closest('#vvz-failure-banner'))) return false;
				if (el.closest('.warning_studienordnung_div')) return false;
				if (/Trotz aller Sorgfaltsmaßnahmen/i.test(el.innerText || el.textContent || '')) return false;
				return true;
			};
			const candidates = Array.from(document.querySelectorAll('.square, .toast-error, .toast-warning, .password_change_warning, .error_text, .warning_text, .error, .warning, pre, [class*="error"], [class*="warning"]')).filter(meaningful);
			target = candidates.find((el) => errRx.test((el.innerText || el.textContent || '').trim()));
			if (!target && errorText) {
				const selectorPatterns = [
					/not found:\s*([^\s|]+)/i,
					/locator\(["'`]([^"'`]+)["'`]\)/i,
					/waiting for selector\s+["'`]([^"'`]+)["'`]/i,
					/querySelector(?:All)?\(["'`]([^"'`]+)["'`]\)/i
				];
				for (const rx of selectorPatterns) {
					const m = String(errorText).match(rx);
					if (!m) continue;
					try {
						const el = document.querySelector(m[1]);
						if (el && meaningful(el)) { target = el; break; }
					} catch (e) {}
				}
				if (!target) {
					const nodes = Array.from(document.querySelectorAll('h1,h2,h3,p,pre,li,td,div')).filter(meaningful);
					target = nodes.find((el) => errRx.test((el.innerText || '').trim()) && el.getBoundingClientRect().height < window.innerHeight * 0.8);
				}
			}
			if (!target) {
				const active = document.activeElement;
				const activeTag = active && active.tagName ? active.tagName.toLowerCase() : '';
				if (active && ['input', 'select', 'textarea', 'button', 'a'].includes(activeTag) && visible(active)) target = active;
			}
			if (!target) return;
			const rect = target.getBoundingClientRect();
			const sx = window.scrollX || window.pageXOffset || 0;
			const sy = window.scrollY || window.pageYOffset || 0;
			const x = rect.left + sx;
			const y = rect.top + sy;
			const mark = document.createElement('div');
			mark.className = 'vvz-failure-mark';
			mark.style.left = Math.max(0, x - 6) + 'px';
			mark.style.top = Math.max(0, y - 6) + 'px';
			mark.style.width = (rect.width + 12) + 'px';
			mark.style.height = (rect.height + 12) + 'px';
			document.body.appendChild(mark);
			const size = 64;
			const startX = Math.max(8, x - 72);
			const startY = Math.max(8, y - 54);
			const endX = Math.max(0, x);
			const endY = Math.max(0, y);
			const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
			arrow.setAttribute('class', 'vvz-failure-arrow');
			arrow.setAttribute('width', size + 80);
			arrow.setAttribute('height', size + 60);
			arrow.style.left = Math.max(0, Math.min(startX, endX) - 8) + 'px';
			arrow.style.top = Math.max(0, Math.min(startY, endY) - 8) + 'px';
			const ox = 8 + Math.max(0, startX - Math.min(startX, endX));
			const oy = 8 + Math.max(0, startY - Math.min(startY, endY));
			const ex = 8 + Math.max(0, endX - Math.min(startX, endX));
			const ey = 8 + Math.max(0, endY - Math.min(startY, endY));
			const ang = Math.atan2(ey - oy, ex - ox);
			const head = 16;
			const p1x = ex - head * Math.cos(ang - 0.45);
			const p1y = ey - head * Math.sin(ang - 0.45);
			const p2x = ex - head * Math.cos(ang + 0.45);
			const p2y = ey - head * Math.sin(ang + 0.45);
			const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
			path.setAttribute('d', `M ${ox} ${oy} L ${ex} ${ey} M ${ex} ${ey} L ${p1x} ${p1y} M ${ex} ${ey} L ${p2x} ${p2y}`);
			path.setAttribute('fill', 'none');
			path.setAttribute('stroke', '#dc2626');
			path.setAttribute('stroke-width', '6');
			path.setAttribute('stroke-linecap', 'round');
			path.setAttribute('stroke-linejoin', 'round');
			arrow.appendChild(path);
			document.body.appendChild(arrow);
		}, {
			errorText: testInfo && Array.isArray(testInfo.errors) ? testInfo.errors.map((e) => e && (e.message || String(e))).join('\n') : '',
			banner: context.banner || ''
		});
	} catch (e) {}
}

async function saveFailureArtifacts(page, testInfo, label) {
	const dir = failureArtifactDir();
	fs.mkdirSync(dir, { recursive: true });
	const stamp = new Date().toISOString().replace(/[:.]/g, '-');
	const safe = String(label || testInfo.title || 'failure').replace(/[^A-Za-z0-9_.-]+/g, '_').slice(0, 80);
	const base = `${stamp}_${safe}`;
	const pngPath = path.join(dir, `${base}.png`);
	const metaPath = path.join(dir, `${base}.json`);
	const htmlPath = path.join(dir, `${base}.html`);
	const latestPng = path.join(dir, 'latest-failure.png');
	const latestMeta = path.join(dir, 'latest-failure.json');
	let url = '';
	let title = '';
	let body = '';
	let alerts = [];
	let actions = [];
	try { url = page.url(); } catch (e) {}
	try { title = await page.title(); } catch (e) {}
	try {
		const { collectGuiAlerts } = require('./helpers');
		alerts = await collectGuiAlerts(page);
	} catch (e) {}
	try {
		actions = await page.evaluate(() => (window.__VVZ_E2E_ACTIONS || []).slice(-30));
	} catch (e) {}
	try { body = await page.locator('body').innerText(); } catch (e) {}
	let syntheticErrorPage = false;
	if ((!url || url === 'about:blank' || !body.trim())) {
		try {
			const errs = testInfo && Array.isArray(testInfo.errors) ? testInfo.errors.map((e) => e && (e.message || String(e))).join('\n\n') : '';
			const safe = String(errs || 'Kein sichtbarer Seiteninhalt (API-/Request-Test oder Fehler vor der Navigation).').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
			await page.setContent('<!doctype html><html><head><meta charset="utf-8"><title>E2E-Fehler</title><style>body{font-family:system-ui,sans-serif;margin:24px;background:#fff;color:#111}pre{white-space:pre-wrap;background:#f6f8fa;border:1px solid #d0d7de;border-radius:8px;padding:16px}</style></head><body><h1>E2E-Test fehlgeschlagen</h1><p>Die fehlgeschlagene Aktion hatte keine sichtbare HTML-Seite. Fehlerdetails:</p><pre>' + safe + '</pre></body></html>');
			url = page.url();
			title = await page.title();
			body = await page.locator('body').innerText();
			syntheticErrorPage = true;
		} catch (e) {}
	}
	const errorText = testInfo && Array.isArray(testInfo.errors) ? testInfo.errors.map((e) => e && (e.message || String(e))).join('\n') : '';
	const firstErrorLine = errorText.split('\n').map((l) => l.trim()).filter(Boolean)[0] || '';
	const phpErrors = body.split(/\r?\n/).map((l) => l.trim()).filter((l) => /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|mysqli_sql_exception|Undefined (array key|variable|property|index)|SQL syntax|Stack trace:/i.test(l)).slice(0, 10);
	const consoleErrors = Array.isArray(page.__vvzE2EErrors) ? page.__vvzE2EErrors.slice(-20) : [];
	const requestFailures = Array.isArray(page.__vvzE2ERequestFailures) ? page.__vvzE2ERequestFailures.slice(-20) : [];
	let selectorInfo = null;
	const selMatch = errorText.match(/not found:\s*([^\s|]+)/i) || errorText.match(/locator\(["'`]([^"'`]+)["'`]\)/i) || errorText.match(/waiting for selector\s+["'`]([^"'`]+)["'`]/i);
	if (selMatch) {
		try {
			selectorInfo = await page.evaluate((selector) => {
				const visible = (el) => {
					if (!el || !el.getBoundingClientRect) return false;
					const r = el.getBoundingClientRect();
					const cs = getComputedStyle(el);
					return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity || '1') > 0;
				};
				let all = [];
				let qerr = '';
				try { all = Array.from(document.querySelectorAll(selector)); } catch (e) { qerr = String(e && e.message ? e.message : e); }
				const similar = [];
				const tokens = selector.replace(/^[#.]/, '').replace(/\[.*$/, '').split(/[^A-Za-z0-9_]+/).filter((x) => x.length > 2);
				for (const el of document.querySelectorAll('input,select,textarea,button,a')) {
					if (!visible(el)) continue;
					const id = el.id || '';
					const name = el.getAttribute('name') || '';
					const text = (el.innerText || el.value || '').trim().slice(0, 40);
					const hay = (id + ' ' + name + ' ' + text).toLowerCase();
					if (!tokens.length || tokens.some((t) => hay.includes(t.toLowerCase()))) {
						similar.push((el.tagName || '').toLowerCase() + (id ? '#' + id : '') + (name ? '[name="' + name + '"]' : '') + (text ? ' "' + text + '"' : ''));
					}
					if (similar.length >= 12) break;
				}
				return {
					selector,
					queryError: qerr,
					count: all.length,
					visibleCount: all.filter(visible).length,
					exists: all.length > 0,
					visible: all.some(visible),
					similar
				};
			}, selMatch[1]);
		} catch (e) {}
	}
	let visibleControls = [];
	try {
		visibleControls = await page.evaluate(() => {
			const out = [];
			for (const el of document.querySelectorAll('input,select,textarea,button,a')) {
				const r = el.getBoundingClientRect();
				const cs = getComputedStyle(el);
				if (r.width <= 0 || r.height <= 0 || cs.display === 'none' || cs.visibility === 'hidden') continue;
				const tag = (el.tagName || '').toLowerCase();
				const id = el.id ? '#' + el.id : '';
				const name = el.getAttribute('name') ? '[name="' + el.getAttribute('name') + '"]' : '';
				const text = (el.innerText || el.value || '').trim().replace(/\s+/g, ' ').slice(0, 50);
				if (!id && !name && tag !== 'button' && tag !== 'a') continue;
				out.push(tag + id + name + (text ? ' "' + text + '"' : ''));
				if (out.length >= 30) break;
			}
			return out;
		});
	} catch (e) {}
	const hints = [];
	if (selectorInfo) {
		if (!selectorInfo.exists) {
			hints.push(`Element ${selectorInfo.selector} existiert auf dieser Seite nicht. Vermutlich falsche URL/Ansicht oder fehlender Parameter (z. B. Filteransicht statt Studiengangsübersicht).`);
		} else if (!selectorInfo.visible) {
			hints.push(`Element ${selectorInfo.selector} existiert (${selectorInfo.count}x), ist aber unsichtbar/ausgeblendet (z. B. Filter muss über #filter_toggle geöffnet werden).`);
		} else {
			hints.push(`Element ${selectorInfo.selector} ist sichtbar, aber die Aktion/Assertion ist fehlgeschlagen; siehe Fehler oben und DOM-Zustand.`);
		}
		if (selectorInfo.similar && selectorInfo.similar.length) hints.push('Ähnliche sichtbare Felder: ' + selectorInfo.similar.join(', '));
	}
	if (/Execution context was destroyed/i.test(errorText)) {
		hints.push('Während page.evaluate wurde navigiert (z. B. Auto-Submit/onchange). Navigation abwarten oder Control überspringen.');
	}
	if (/Deprecated:|Warning:|Notice:|Fatal error/i.test(errorText)) {
		hints.push('PHP-Meldung in der Seite: genannte Datei/Zeile in phpErrors prüfen; Eingabetyp (z. B. null/array) absichern.');
	}
	if (alerts && alerts.length) hints.push('GUI-Alerts vorhanden: ' + alerts.map((a) => `[${a.kind}] ${a.text}`).join(' | '));
	if (consoleErrors.length) hints.push('Browser-Fehler: ' + consoleErrors.slice(-5).join(' || '));
	if (requestFailures.length) hints.push('Fehlgeschlagene Requests: ' + requestFailures.slice(-5).join(' || '));
	if (actions && actions.length) hints.push('Letzte E2E-Aktionen: ' + actions.slice(-5).map((a) => `${a.type}:${a.target}${a.detail ? '=' + a.detail : ''}`).join(' | '));
	const expectedMatch = errorText.match(/Expected substring:\s*(not\s+)?"([^"]*)"/i) || errorText.match(/Expected pattern:\s*(not\s+)?\/(.+?)\//i);
	if (expectedMatch) {
		const negated = !!expectedMatch[1];
		const needle = String(expectedMatch[2] || '');
		if (negated) {
			hints.push(`Unerwarteter Text "${needle}" wurde auf der Seite gefunden. Prüfe Filter/URL und ob unerwünschte Datensätze oder Admin-Daten sichtbar sind.`);
		} else {
			const hintParts = [`Erwarteter Text "${needle}" fehlt in der gerenderten Seite.`];
			if (!body.includes(needle)) hintParts.push('Prüfe: Datensatz in DB vorhanden, richtige Ansicht/URL gewählt (startseite zeigt ohne studiengang die Übersicht; Filteransicht braucht studiengang=...&semester=...&institut=...), Filter blendet Treffer aus, oder Toggle/Filter ist zugeklappt.');
			hints.push(hintParts.join(' '));
		}
	}
	const contextLines = [];
	contextLines.push(`Fehler: ${firstErrorLine || (label || 'unbekannter Fehler')}`);
	contextLines.push(`Seite: ${url || '(keine URL)'} — ${title || '(kein Titel)'}`);
	if (selectorInfo) contextLines.push(`Gesuchtes Element: ${selectorInfo.selector} (count=${selectorInfo.count}, visible=${selectorInfo.visibleCount})`);
	if (phpErrors.length) contextLines.push(`PHP-Meldungen: ${phpErrors.slice(0, 3).join(' | ')}`);
	for (const h of hints) contextLines.push(`Hinweis: ${h}`);
	contextLines.push(`Details: ${metaPath} (diagnosis + bodyText + HTML-Snapshot)`);
	console.log('[failure-context]\n' + contextLines.join('\n'));

	const bannerLines = [
		'E2E-Test fehlgeschlagen',
		firstErrorLine || String(label || 'Unbekannter Fehler'),
		`URL: ${url || '(keine URL)'} — ${title || '(kein Titel)'}`,
		...(hints.slice(0, 2).map((h) => 'Hinweis: ' + h.slice(0, 500))),
		`Details: ${metaPath}`
	];
	await annotateFailureScreenshot(page, testInfo, { banner: bannerLines.join('\n') });
	try {
		await page.screenshot({ path: pngPath, fullPage: true, timeout: 15000, animations: 'disabled' });
		fs.copyFileSync(pngPath, latestPng);
	} catch (e) {
		console.log('[failure-artifact] Screenshot fehlgeschlagen: ' + (e && e.message ? e.message : e));
	}
	try {
		const content = await page.content();
		if (content.length <= 3 * 1024 * 1024) fs.writeFileSync(htmlPath, content);
	} catch (e) {}
	let specFile = '';
	if (testInfo && testInfo.file) {
		try {
			specFile = path.relative(path.resolve(__dirname, 'specs'), path.resolve(testInfo.file)).replace(/\\/g, '/');
		} catch (e) {
			specFile = String(testInfo.file);
		}
	}
	const meta = {
		time: new Date().toISOString(),
		title: testInfo ? testInfo.title : (label || 'global-setup'),
		file: testInfo ? testInfo.file : '',
		specFile,
		line: testInfo ? testInfo.line : '',
		scope: process.env.E2E_SCOPE || 'all',
		status: testInfo ? testInfo.status : 'failed',
		url,
		pageTitle: title,
		errors: testInfo && Array.isArray(testInfo.errors) ? testInfo.errors.map((e) => e && (e.message || String(e))) : [],
		alerts,
		actions,
		diagnosis: {
			firstErrorLine,
			phpErrors,
			consoleErrors,
			requestFailures,
			selectorInfo,
			visibleControls,
			hints
		},
		bodyText: body.slice(0, 8000),
		screenshot: pngPath,
		syntheticErrorPage,
		html: fs.existsSync(htmlPath) ? htmlPath : ''
	};
	fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
	fs.writeFileSync(latestMeta, JSON.stringify(meta, null, 2));
	if (testInfo) {
		const resume = {
			time: meta.time,
			scope: meta.scope,
			specFile,
			title: meta.title,
			titlePath: Array.isArray(testInfo.titlePath) ? testInfo.titlePath : [],
			line: meta.line,
			url,
			pageTitle: title
		};
		const root = path.resolve(dir, '..');
		fs.mkdirSync(root, { recursive: true });
		fs.writeFileSync(path.join(root, 'last-failed-test.json'), JSON.stringify(resume, null, 2));
		fs.writeFileSync(path.join(dir, 'last-failed-test.json'), JSON.stringify(resume, null, 2));
	}
	try {
		if (testInfo && testInfo.attach) {
			await testInfo.attach('failure-screenshot', { path: pngPath, contentType: 'image/png' });
		}
	} catch (e) {}
	console.log(`[failure-artifact] Screenshot gespeichert: ${pngPath}`);
	return pngPath;
}

let resumeSpecFile = null;
let resumeTitle = null;
let resumeTitlePath = null;
let resumeMatched = false;
let resumeLoaded = false;

function loadResumeState() {
	if (resumeLoaded) return;
	resumeLoaded = true;
	if (process.env.E2E_CONTINUE_FROM_FAILED !== '1') return;
	const file = process.env.E2E_RESUME_FILE;
	if (!file || !fs.existsSync(file)) return;
	try {
		const j = JSON.parse(fs.readFileSync(file, 'utf8'));
		resumeSpecFile = j.specFile || null;
		resumeTitle = j.title || null;
		resumeTitlePath = Array.isArray(j.titlePath) ? j.titlePath : null;
	} catch (e) {
		console.log('[resume] WARNUNG: Resume-Datei nicht lesbar: ' + (e && e.message ? e.message : e));
	}
}

const test = base.test.extend({
	_resumeGate: [async ({}, use, testInfo) => {
		loadResumeState();
		if (resumeSpecFile && resumeTitle) {
			let currentSpec = '';
			try {
				currentSpec = path.relative(path.resolve(__dirname, 'specs'), path.resolve(testInfo.file)).replace(/\\/g, '/');
			} catch (e) {}
			if (currentSpec !== resumeSpecFile || resumeMatched) {
				resumeMatched = true;
			} else {
				const currentTitle = String(testInfo.title || '');
				const currentPath = Array.isArray(testInfo.titlePath) ? testInfo.titlePath : [];
				const matchesTitle = currentTitle === resumeTitle || (resumeTitlePath && resumeTitlePath.length && currentPath.length === resumeTitlePath.length && currentPath.every((v, i) => v === resumeTitlePath[i]));
				if (!matchesTitle) {
					testInfo.skip(true, `Resume: überspringe bereits abgeschlossenen Test (${currentSpec} › ${currentTitle})`);
				} else {
					resumeMatched = true;
				}
			}
		}
		await use();
	}, { auto: true }],
	_dbSnapshot: [async ({ page, _browserConsole }, use, testInfo) => {
		await use();
		const browserErrors = page.__vvzE2EErrors && page.__vvzE2EErrors.length && !process.env.E2E_ALLOW_BROWSER_ERRORS;
		const failed = (testInfo.status && testInfo.status !== testInfo.expectedStatus) || (testInfo.errors && testInfo.errors.length > 0) || browserErrors;
		if (!failed && testInfo.status === 'passed' && process.env.E2E_DB_SNAPSHOT !== '0') {
			snapshotDb();
		}
	}, { auto: true }],
	_failureScreenshot: [async ({ page, _browserConsole }, use, testInfo) => {
		await use();
		const browserErrors = page.__vvzE2EErrors && page.__vvzE2EErrors.length && !process.env.E2E_ALLOW_BROWSER_ERRORS;
		const failed = (testInfo.status && testInfo.status !== testInfo.expectedStatus) || (testInfo.errors && testInfo.errors.length > 0) || browserErrors;
		if (failed) {
			await saveFailureArtifacts(page, testInfo, testInfo.title);
		}
	}, { auto: true }],
	_browserConsole: [async ({ page }, use, testInfo) => {
		attachConsole(page, testInfo);
		try {
			const navLog = process.env.E2E_NAV_LOG || path.resolve(__dirname, '../../e2e-artifacts/page-visits.log');
			fs.mkdirSync(path.dirname(navLog), { recursive: true });
			page.on('request', (req) => {
				try {
					if (req.isNavigationRequest()) {
						fs.appendFileSync(navLog, `${new Date().toISOString()}\t${testInfo.title}\t${req.method()} ${req.url()}\n`);
					}
				} catch (e) {}
			});
			page.on('response', (resp) => {
				try {
					if (resp.request().isNavigationRequest()) {
						fs.appendFileSync(navLog, `${new Date().toISOString()}\t${testInfo.title}\tHTTP ${resp.status()} ${resp.url()}\n`);
					}
				} catch (e) {}
			});
		} catch (e) {}
		const headed = process.env.E2E_HEADED === '1';
		const delay = Number(process.env.E2E_STEP_DELAY || (headed ? 15 : 0));
		const allowAutosubmit = process.env.E2E_ALLOW_AUTOSUBMIT === '1';
		await page.addInitScript(({ d, allow, headed }) => { window.__VVZ_E2E_STEP_DELAY = d; window.__VVZ_E2E_SUPPRESS_AUTOSUBMIT = !allow; window.__VVZ_E2E_HEADED = headed; }, { d: delay, allow: allowAutosubmit, headed });
		try {
			await page.bringToFront();
			await page.evaluate(() => { try { window.focus(); } catch (e) {} });
		} catch (e) {}
		await use();
		if (page.__vvzE2EErrors && page.__vvzE2EErrors.length && !process.env.E2E_ALLOW_BROWSER_ERRORS) {
			throw new Error('Unerwartete Browser-Fehler/Warnungen:\n' + page.__vvzE2EErrors.join('\n'));
		}
	}, { auto: true }],
	_liveScreen: [async ({ page }, use) => {
		if (process.env.E2E_HEADED !== '1' || process.env.E2E_LIVE_SCREEN === '0') {
			await use();
			return;
		}
		const target = process.env.E2E_LIVE_SCREEN_FILE || path.resolve(__dirname, '../../e2e-artifacts/live-screen.jpg');
		const tmp = target + '.tmp';
		let busy = false;
		const writeShot = async () => {
			if (busy) return;
			busy = true;
			try {
				const buf = await page.screenshot({ type: 'jpeg', quality: 55, timeout: 1200, animations: 'disabled' });
				fs.mkdirSync(path.dirname(target), { recursive: true });
				fs.writeFileSync(tmp, buf);
				fs.renameSync(tmp, target);
			} catch (e) {}
			busy = false;
		};
		const timer = setInterval(writeShot, 600);
		if (timer.unref) timer.unref();
		try {
			await use();
		} finally {
			clearInterval(timer);
			try { fs.unlinkSync(target); } catch (e) {}
		}
	}, { auto: true }],
	_jsCoverage: [async ({ page }, use, testInfo) => {
		const specRel = path.relative(path.resolve(__dirname, 'specs'), testInfo.file || '').replace(/\\/g, '/');
		const coverageScope = process.env.E2E_JS_COVERAGE_ALL === '1' || specRel.startsWith('frontend/');
		const enabled = process.env.E2E_JS_COVERAGE !== '0' && coverageScope;
		if (enabled) {
			await page.coverage.startJSCoverage({ resetOnNavigation: false, reportAnonymousScripts: false });
		}
		await use();
		const shouldSaveCoverage = enabled && testInfo.status === 'passed';
		if (enabled && !shouldSaveCoverage) {
			try { await page.coverage.stopJSCoverage(); } catch (e) {}
		}
		if (shouldSaveCoverage) {
			try {
				const entries = await page.coverage.stopJSCoverage();
				const dir = process.env.E2E_JS_COVERAGE_DIR || path.join(__dirname, 'e2e-js-coverage');
				fs.mkdirSync(dir, { recursive: true });
				const safe = String(testInfo.title).replace(/[^A-Za-z0-9_.-]+/g, '_').slice(0, 80);
				fs.writeFileSync(path.join(dir, `${process.pid}_${safe}_${Math.random().toString(36).slice(2, 8)}.json`), JSON.stringify({
					title: testInfo.title,
					file: testInfo.file,
					status: testInfo.status,
					entries: entries.map((e) => ({ url: e.url, source: e.source, functions: e.functions }))
				}));
			} catch (e) {
			}
		}
	}, { auto: true }]
});

module.exports = { test, expect: base.expect, attachConsole, assertNoUnexpectedErrors, saveFailureArtifacts, snapshotDb };
