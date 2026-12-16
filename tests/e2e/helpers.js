const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { expect } = require('@playwright/test');

function readGenerated(name) {
	return JSON.parse(fs.readFileSync(path.join(__dirname, 'generated', name), 'utf8'));
}

const pages = readGenerated('pages.json');
const meta = readGenerated('meta.json');
const byFile = Object.fromEntries(pages.map((p) => [p.file, p.id]));
const SQLI_PAYLOADS = [
	{ name: 'single-quote-drop', value: "x'); DROP TABLE users; --" },
	{ name: 'double-quote-drop', value: 'x"); DROP TABLE users; --' },
	{ name: 'single-quote-or', value: "' OR '1'='1" },
	{ name: 'double-quote-or', value: '" OR "1"="1' },
	{ name: 'union-select', value: "' UNION SELECT NULL, NULL, NULL -- " },
	{ name: 'comment-single', value: "' OR 1=1 /*" },
	{ name: 'double-quote-comment', value: '" OR 1=1 /*' },
	{ name: 'backslash-quote', value: "\\' OR 1=1 -- " },
	{ name: 'paren-or', value: "') OR ('1'='1" },
	{ name: 'semicolon-select', value: '1; SELECT 1 -- ' },
	{ name: 'double-quote-only', value: '"' },
	{ name: 'single-quote-only', value: "'" }
];



const PUBLIC_SEED_ROUTES = [
	'startseite', 'search.php', 'api.php', 'ical.php', 'manifest.webmanifest',
	'sw.js', 'offline.html', 'robots.txt', '404.php'
];

async function discoverPublicRoutes(page, options = {}) {
	const baseUrl = options.baseURL || process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';
	const base = new URL(baseUrl);
	const basePath = base.pathname.endsWith('/') ? base.pathname : base.pathname + '/';
	const dangerous = /(?:logout|abmelden|delete|loeschen|löschen|reset|initialdatensatz|new_demo_uni|backup|restore|import|upload|export|download|rechnung|bezahlen|^admin(?:[/?]|$)|^pages\/)/i;
	const asset = /\.(?:css|js|mjs|map|png|jpe?g|gif|svg|ico|webp|woff2?|ttf|eot|pdf|zip|gz|tar|xlsx?|csv)$/i;
	const seeds = options.seeds || [...PUBLIC_SEED_ROUTES, ...(options.extraSeeds || [])];
	const queue = seeds.slice();
	const seen = new Set();
	const routes = [];
	const max = options.max || 150;
	while (queue.length && routes.length < max) {
		const route = queue.shift();
		if (!route || seen.has(route)) continue;
		seen.add(route);
		const resp = await page.goto(route, { waitUntil: 'domcontentloaded', failOnStatusCode: false }).catch(() => null);
		if (resp && resp.status() >= 500) continue;
		routes.push(route);
		let found = [];
		try {
			found = await page.evaluate((bp) => {
				const out = [];
				const add = (raw) => {
					if (!raw || /^\s*(?:#|javascript:|mailto:|tel:)/i.test(raw)) return;
					try {
						const u = new URL(raw, location.href);
						if (u.origin !== location.origin || !/^https?:$/.test(u.protocol)) return;
						let p = decodeURIComponent(u.pathname);
						if (!p.startsWith(bp)) return;
						p = p.slice(bp.length).replace(/^\/+/, '');
						if (!p) p = 'startseite';
						out.push(p);
					} catch (e) {}
				};
				for (const a of document.querySelectorAll('a[href]')) add(a.getAttribute('href'));
				for (const f of document.querySelectorAll('form[action]')) add(f.getAttribute('action'));
				return out;
			}, basePath).catch(() => []);
		} catch (e) {}
		for (const raw of found) {
			if (!raw || dangerous.test(raw) || asset.test(raw) || raw.includes('..')) continue;
			const clean = raw.replace(/^\/+/, '');
			if (!seen.has(clean) && !queue.includes(clean)) queue.push(clean);
		}
	}
	return routes;
}

async function discoverParamNames(page) {
	return page.evaluate(() => {
		const names = new Set();
		for (const el of document.querySelectorAll('input[name],select[name],textarea[name]')) {
			const type = String(el.getAttribute('type') || '').toLowerCase();
			if (['submit', 'button', 'reset', 'image', 'file'].includes(type)) continue;
			const name = el.getAttribute('name');
			if (name) names.add(name);
		}
		for (const el of document.querySelectorAll('a[href],form[action]')) {
			const raw = el.getAttribute('href') || el.getAttribute('action') || '';
			if (!raw) continue;
			try {
				const u = new URL(raw, location.href);
				for (const k of u.searchParams.keys()) names.add(k);
			} catch (e) {}
		}
		try {
			for (const k of new URL(location.href).searchParams.keys()) names.add(k);
		} catch (e) {}
		return Array.from(names);
	});
}

async function discoverPublicParams(page, routes) {
	const names = new Set();
	for (const route of routes) {
		await page.goto(route, { waitUntil: 'domcontentloaded', failOnStatusCode: false }).catch(() => null);
		try {
			for (const n of await discoverParamNames(page)) names.add(n);
		} catch (e) {}
	}
	return Array.from(names);
}


const LIVE_SPINNER = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
let liveProgressState = null;
let liveProgressTimer = null;
let liveProgressSeq = 0;

function liveProgressEnabled() {
	return !!(process.stdout && process.stdout.isTTY) && !process.env.CI && process.env.E2E_LIVE_PROGRESS !== '0';
}
function formatLiveDuration(ms) {
	const s = Math.max(0, Math.round(Number(ms || 0) / 1000));
	if (s < 60) return `${s}s`;
	const m = Math.floor(s / 60);
	return `${m}m ${String(s % 60).padStart(2, '0')}s`;
}
function drawLiveProgress(force = false) {
	const st = liveProgressState;
	if (!st || !st.enabled) return;
	const now = Date.now();
	if (!force && now - (st.lastDraw || 0) < 80) return;
	st.lastDraw = now;
	const width = Math.max(72, Math.min(180, Number(process.stdout.columns || 120) || 120));
	const pct = Math.max(0, Math.min(100, Math.round((100 * st.current) / st.total)));
	const elapsed = now - st.started;
	const etaMs = st.current > 0 && st.current < st.total && elapsed > 0 ? Math.round((elapsed / st.current) * (st.total - st.current)) : null;
	const spin = st.done ? '✔' : LIVE_SPINNER[Math.floor(now / 90) % LIVE_SPINNER.length];
	let label = String(st.label || '');
	const maxLabel = Math.max(20, Math.floor(width * 0.32));
	if (label.length > maxLabel) label = label.slice(0, maxLabel - 1) + '…';
	const barWidth = Math.max(10, Math.min(24, Math.floor(width * 0.16)));
	const filled = Math.round((barWidth * pct) / 100);
	const barPlain = '█'.repeat(filled) + '░'.repeat(Math.max(0, barWidth - filled));
	const timeText = `${formatLiveDuration(elapsed)}${etaMs !== null ? ` · ETA ${formatLiveDuration(etaMs)}` : ''}`;
	const prefixPlain = `${spin} ${label} ${barPlain} ${st.current}/${st.total} (${pct}%) · ${timeText}`;
	let detail = String(st.detail || '').replace(/\s+/g, ' ').trim();
	const maxDetail = width - prefixPlain.length - 3;
	if (detail && maxDetail > 5) {
		detail = detail.length > maxDetail ? detail.slice(0, maxDetail - 1) + '…' : detail;
	} else {
		detail = '';
	}
	const color = st.done ? '\x1b[32m' : (st.failed ? '\x1b[31m' : '\x1b[36m');
	const barColored = `${color}${'█'.repeat(filled)}\x1b[0m\x1b[2m${'░'.repeat(Math.max(0, barWidth - filled))}\x1b[0m`;
	const line = `${color}${spin}\x1b[0m \x1b[1m${label}\x1b[0m ${barColored} \x1b[2m${st.current}/${st.total} (${pct}%) · ${timeText}\x1b[0m${detail ? ` — ${detail}` : ''}`;
	process.stdout.write(`\r\x1b[2K${line}`);
}
function startLiveProgressTimer() {
	if (liveProgressTimer) return;
	liveProgressTimer = setInterval(() => {
		if (liveProgressState && !liveProgressState.done) drawLiveProgress(true);
		else if (!liveProgressState) {
			clearInterval(liveProgressTimer);
			liveProgressTimer = null;
		}
	}, 200);
	if (liveProgressTimer.unref) liveProgressTimer.unref();
}
function finishLiveProgress(failed = false) {
	if (!liveProgressState) return;
	if (failed) liveProgressState.failed = true;
	drawLiveProgress(true);
	process.stdout.write('\n');
	if (liveProgressTimer) {
		clearInterval(liveProgressTimer);
		liveProgressTimer = null;
	}
	liveProgressState = null;
}
process.on('exit', () => {
	if (liveProgressState) {
		try { process.stdout.write('\n'); } catch (e) {}
	}
});

function progressLogger(label, total, every) {
	const totalSafe = Math.max(1, Number(total) || 1);
	const step = Math.max(1, Number(every) || Math.ceil(totalSafe / 10));
	const owner = ++liveProgressSeq;
	const liveEnabled = liveProgressEnabled();
	let next = Math.min(step, totalSafe);
	const started = Date.now();
	const startedAtIso = new Date(started).toISOString();
	const liveFile = process.env.E2E_LIVE_PROGRESS_FILE || path.resolve(__dirname, '../../e2e-artifacts/live-progress.json');
	let lastFileWrite = 0;
	const writeLive = (current, detail, force = false) => {
		const now = Date.now();
		if (!force && now - lastFileWrite < 350 && current < totalSafe) return;
		lastFileWrite = now;
		const pct = Math.min(100, Math.round((100 * current) / totalSafe));
		const elapsedMs = Math.max(0, now - started);
		const ratePerSecond = current > 0 && elapsedMs > 0 ? current / (elapsedMs / 1000) : 0;
		const etaMs = current > 0 && current < totalSafe && elapsedMs > 0 ? Math.round((elapsedMs / current) * (totalSafe - current)) : null;
		try {
			fs.mkdirSync(path.dirname(liveFile), { recursive: true });
			fs.writeFileSync(liveFile, JSON.stringify({
				label,
				current,
				total: totalSafe,
				percent: pct,
				detail: detail || '',
				elapsedMs,
				ratePerSecond,
				etaMs,
				startedAt: startedAtIso,
				done: current >= totalSafe,
				updatedAt: new Date().toISOString()
			}));
		} catch (e) {}
	};
	writeLive(0, 'startet ...', true);
	const progress = function progress(current, detail = '') {
		const cur = Math.max(0, Math.min(totalSafe, Number(current) || 0));
		const done = cur >= totalSafe;
		writeLive(cur, detail, done);
		if (liveEnabled) {
			if (liveProgressState && liveProgressState.owner !== owner) finishLiveProgress();
			if (!liveProgressState) {
				liveProgressState = { owner, enabled: true, label, total: totalSafe, current: cur, detail, started, done: false, failed: false, lastDraw: 0 };
			} else {
				liveProgressState.current = cur;
				liveProgressState.detail = detail;
				liveProgressState.done = done;
			}
			startLiveProgressTimer();
			drawLiveProgress(done);
			if (done) finishLiveProgress();
			return;
		}
		if (cur >= next || done) {
			const pct = Math.min(100, Math.round((100 * cur) / totalSafe));
			const sec = ((Date.now() - started) / 1000).toFixed(1);
			console.log(`[progress] ${label}: ${cur}/${totalSafe} (${pct}%, ${sec}s)${detail ? ' — ' + detail : ''}`);
			next = Math.max(next + step, cur + 1);
		}
	};
	progress.fail = function fail(detail = '') {
		if (liveEnabled && liveProgressState && liveProgressState.owner === owner) {
			if (detail) liveProgressState.detail = detail;
			finishLiveProgress(true);
		}
	};
	return progress;
}

async function collectGuiAlerts(page) {
	try {
		return await page.evaluate(() => {
			const out = [];
			const seen = new Set();
			const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 600);
			const add = (kind, text, el, extra = '') => {
				const key = kind + '\u0000' + text;
				if (!text || seen.has(key)) return;
				seen.add(key);
				out.push({ kind, text, html: el ? String(el.outerHTML || '').slice(0, 500) : '', extra });
			};
			document.querySelectorAll('.square').forEach((box) => {
				const img = box.querySelector('.one img, img');
				const src = img ? (img.getAttribute('src') || '') : '';
				let kind = '';
				if (/right_issue|error/i.test(src)) kind = 'error';
				else if (/warning/i.test(src)) kind = 'warning';
				if (!kind) return;
				const texts = Array.from(box.querySelectorAll('.message_text')).map((n) => clean(n.innerText));
				add(kind, texts.join(' | ') || clean(box.innerText), box, 'output-box icon=' + src);
			});
			document.querySelectorAll('.toast-error, .toast-warning').forEach((el) => {
				const kind = el.classList.contains('toast-error') ? 'error' : 'warning';
				const title = clean((el.querySelector('.toast-title') || {}).innerText);
				const msg = clean((el.querySelector('.toast-message') || {}).innerText) || clean(el.innerText);
				add(kind, (title ? title + ': ' : '') + msg, el, 'toastr-symbol');
			});
			document.querySelectorAll('.password_change_warning').forEach((el) => {
				add('warning', clean(el.innerText), el, 'password-warning-box');
			});
			document.querySelectorAll('.error_text, .warning_text, .error, .warning').forEach((el) => {
				if (el.closest('.square')) return;
				const cls = String(el.className || '');
				const kind = /error/.test(cls) ? 'error' : 'warning';
				add(kind, clean(el.innerText), el, 'class=' + cls);
			});
			return out;
		});
	} catch (e) {
		return [];
	}
}

async function assertNoPhpFailure(page, response, options = {}) {
	const allowAlerts = !!options.allowAlerts;
	const allowAlertRegex = options.allowAlertRegex ? new RegExp(options.allowAlertRegex, 'i') : null;
	const knownUnavoidable = /Bitte ändern Sie Ihr Passwort|Standard-Passwort|Passwort ändern/i;
	const url = page.url();
	const body = await page.locator('body').innerText().catch(() => '');
	const stack = new Error('Diagnose-Stack').stack || '';
	const diag = await collectPageDiagnostics(page, `assertNoPhpFailure ${url}`);
	if (response && response.status() >= 500) {
		throw new Error(`HTTP ${response.status()} auf ${url}\n${diag}\nMögliche Ursache: PHP-Fatal/Exception oder Apache-Fehler; Apache-Log/PHP-Log prüfen.\nStack:\n${stack}`);
	}
	const bad = body.match(/Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|Call to undefined function|mysqli_sql_exception|Undefined array key|Undefined variable|Undefined property|Undefined index|Trying to access array offset on|Cannot access offset|Attempt to read property|foreach\(\) argument must be of type|count\(\): Argument #1|implode\(\): Argument #1/i);
	if (bad) {
		const lines = body.split(/\r?\n/).filter((line) => /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught|Call to undefined|mysqli_sql_exception|Undefined array key|Undefined variable|Undefined property|Undefined index|array offset|Cannot access offset|Attempt to read property|argument must be of type/i.test(line));
		const loc = (lines.join(' ').match(/(?:in \/|on line )([^\s]+)/i) || [])[0] || '';
		let hint = 'Ursache: PHP-Meldung; die genannte Datei/Zeile und den auslösenden Request prüfen.';
		if (/mysqli_sql|SQL/i.test(bad[0])) hint = 'Ursache: Datenbankfehler/SQL; Query und DB-Schema prüfen (Werte müssen escaped werden).';
		else if (loc) hint = `Ursache: PHP-Meldung in ${loc}; dort Eingabetyp/Prüfung korrigieren.`;
		throw new Error(`Unerwarteter PHP-Fehler/Warnung auf ${url}\nTreffer: ${bad[0]}\n${lines.slice(0, 12).join('\n') || body.slice(0, 1500)}\n${hint}\n${diag}\nStack:\n${stack}`);
	}
	const alerts = await collectGuiAlerts(page);
	const unexpectedAlerts = [];
	for (const alert of alerts) {
		const text = alert.text || '';
		if (knownUnavoidable.test(text)) continue;
		if (allowAlerts) continue;
		if (allowAlertRegex && allowAlertRegex.test(text)) continue;
		unexpectedAlerts.push(alert);
	}
	if (unexpectedAlerts.length) {
		const stack = new Error('GUI-Alert-Stack').stack || '';
		const lines = unexpectedAlerts.map((a) => `- [${a.kind}] (${a.extra}) ${a.text} | HTML: ${a.html}`).join('\n');
		throw new Error(`Unerwartete GUI-Warnung/Fehlermeldung auf ${url}\n${lines}\nUrsache: sichtbares Warn-/Fehlersymbol oder Toastr-Meldung für den Benutzer. Bei absichtlichen Negativtests muss allowAlerts gesetzt werden; unerwartete Alerts sind Fehler.\n${diag}\nStack:\n${stack}`);
	}
	if (typeof page.__vvzE2EErrors !== 'undefined' && page.__vvzE2EErrors.length && !process.env.E2E_ALLOW_BROWSER_ERRORS) {
		throw new Error(`Unerwarteter Browser-Fehler auf ${url}\n${page.__vvzE2EErrors.join('\n')}\nUrsache: Browser-Konsole/JS-Fehler; Stack und URL oben prüfen.\n${diag}\nStack:\n${stack}`);
	}
}


async function collectPageDiagnostics(page, context = '') {
	const info = { url: '', title: '', actions: [], messages: [], snippets: [], html: '' };
	try { info.url = page.url(); } catch (e) {}
	try { info.title = await page.title(); } catch (e) {}
	try {
		info.actions = await page.evaluate(() => (window.__VVZ_E2E_ACTIONS || []).slice(-10));
	} catch (e) {}
	try {
		info.alerts = await collectGuiAlerts(page);
	} catch (e) {}
	try {
		info.messages = await page.evaluate(() => {
			const out = [];
			const nodes = Array.from(document.querySelectorAll('.message_text, .error_text, .warning_text, .class_red, .red_text, .red_large, .error, .warning, .success, [class*="error"], [class*="warning"], [class*="message"]'));
			const seen = new Set();
			for (const n of nodes) {
				if (!n || !n.innerText) continue;
				if (n.closest && n.closest('.warning_studienordnung_div')) continue;
				if (/Trotz aller Sorgfaltsmaßnahmen/i.test(n.innerText)) continue;
				const t = n.innerText.trim().replace(/\s+/g, ' ').slice(0, 500);
				if (!t || seen.has(t)) continue;
				seen.add(t);
				out.push({ tag: n.tagName.toLowerCase(), cls: n.className || '', text: t, html: (n.outerHTML || '').slice(0, 400) });
				if (out.length >= 12) break;
			}
			return out;
		});
	} catch (e) {}
	try {
		const body = await page.locator('body').innerText();
		const lines = body.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
		const rx = /fehler|error|warning|warnung|notice|deprecated|fatal|konnte nicht|darf nicht|existierte|ungültig|nicht gefunden|sql|undefined array|undefined variable|undefined property|undefined index|array offset|attempt to read property/i;
		info.snippets = lines.filter((l) => rx.test(l)).slice(0, 20);
		info.html = body.slice(0, 2500);
	} catch (e) {}
	const parts = [];
	parts.push(`Kontext: ${context || 'unbekannt'}`);
	parts.push(`URL: ${info.url}`);
	parts.push(`Seitentitel: ${info.title}`);
	if (info.alerts && info.alerts.length) {
		parts.push('GUI-Warn-/Fehler-Alerts:');
		for (const a of info.alerts) parts.push(`  - [${a.kind}] ${a.text} (${a.extra}) | HTML: ${a.html}`);
	}
	if (info.messages.length) {
		parts.push('Sichtbare Meldungen:');
		for (const m of info.messages) parts.push(`  - <${m.tag} class="${m.cls}"> ${m.text} | HTML: ${m.html}`);
	}
	if (info.snippets.length) {
		parts.push('Verdächtige Zeilen:');
		for (const l of info.snippets) parts.push(`  - ${l}`);
	}
	if (info.actions.length) {
		parts.push('Letzte E2E-Aktionen:');
		for (const a of info.actions) parts.push(`  - ${a.type}: ${a.target}${a.detail ? ' => ' + a.detail : ''} (${a.path})`);
	}
	if (info.html && !info.messages.length && !info.snippets.length) parts.push('Body-Auszug: ' + info.html.slice(0, 800).replace(/\s+/g, ' '));
	return parts.join('\n');
}

async function logPageReaction(page, context) {
	if (process.env.E2E_VERBOSE_LOGS !== '1') return;
	try {
		const diag = await collectPageDiagnostics(page, context);
		const msgs = diag.split('\n').filter((l) => /Sichtbare Meldungen|^  -|Verdächtige Zeilen/.test(l));
		if (msgs.length) console.log(`[seite][${context}]\n${msgs.join('\n')}`);
	} catch (e) {}
}


async function confirmDeletionIfNeeded(page, options = {}) {
	const sure = page.locator('input[type="submit"][value="Ja, ich bin mir sicher!"], input[type="submit"][name="delete_for_sure"], button:has-text("Ja, ich bin mir sicher!")').first();
	if (!(await sure.count().catch(() => 0))) return false;
	if (!(await sure.isVisible().catch(() => false))) return false;
	await Promise.all([
		page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
		sure.click()
	]);
	await page.waitForLoadState('domcontentloaded').catch(() => {});
	await assertNoPhpFailure(page, null, options);
	return true;
}

async function selectUnusedDozent(page, block) {
	const sel = block.locator('select[name="dozent"]');
	if (!(await sel.count())) return null;
	const usedRows = dbQuery('SELECT dozent_id FROM users WHERE dozent_id IS NOT NULL');
	const used = new Set(usedRows.map((r) => String(r.dozent_id)));
	const opts = (await sel.locator('option').evaluateAll((os) => os.map((o) => ({ value: o.value, disabled: o.disabled })))).filter((o) => o.value && !o.disabled);
	const free = opts.find((o) => !used.has(String(o.value)));
	if (!free) return null;
	await sel.selectOption(String(free.value));
	return String(free.value);
}

async function hasControlValue(page, expected) {
	return page.evaluate((v) => {
		const norm = (x) => String(x == null ? '' : x).replace(/\r\n/g, '\n');
		const want = norm(v);
		return Array.from(document.querySelectorAll('input, textarea, select')).some((el) => norm(el.value) === want || (el.tagName === 'TEXTAREA' && norm(el.textContent) === want));
	}, expected).catch(() => false);
}

async function readFormState(page, formSelector) {
	return page.evaluate((sel) => {
		const form = document.querySelector(sel);
		if (!form) return { found: false, selector: sel, controls: [] };
		const controls = Array.from(form.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="file"]),textarea,select')).map((el) => {
			const tag = el.tagName.toLowerCase();
			const type = (el.getAttribute('type') || '').toLowerCase();
			return {
				name: el.getAttribute('name') || '',
				tag,
				type,
				value: el.value,
				checked: type === 'checkbox' || type === 'radio' ? !!el.checked : undefined,
				selected: tag === 'select' ? { value: el.value, label: el.selectedOptions && el.selectedOptions[0] ? (el.selectedOptions[0].text || '').trim() : '' } : undefined,
				html: (el.outerHTML || '').slice(0, 350)
			};
		});
		return { found: true, selector: sel, controls };
	}, formSelector);
}

async function assertPersistedState(page, formSelector, expected, context, dbInfo) {
	const state = await readFormState(page, formSelector);
	const mismatches = [];
	if (!state.found) {
		mismatches.push(`Formular nicht gefunden: ${formSelector}`);
	} else {
		for (const [name, exp] of Object.entries(expected)) {
			const controls = state.controls.filter((c) => c.name === name);
			if (!controls.length) { mismatches.push(`Feld nicht gefunden: ${name} (erwartet ${JSON.stringify(exp)})`); continue; }
			const c = controls[0];
			if (typeof exp === 'boolean') {
				if (!!c.checked !== exp) mismatches.push(`Checkbox ${name}: erwartet ${exp ? 'markiert' : 'unmarkiert'}, tatsächlich ${c.checked ? 'markiert' : 'unmarkiert'} | HTML: ${c.html}`);
			} else if (exp && typeof exp === 'object' && 'checked' in exp) {
				if (!!c.checked !== !!exp.checked) mismatches.push(`Checkbox ${name}: erwartet ${exp.checked ? 'markiert' : 'unmarkiert'}, tatsächlich ${c.checked ? 'markiert' : 'unmarkiert'} | HTML: ${c.html}`);
				if (exp.value !== undefined && String(c.value) !== String(exp.value)) mismatches.push(`Feld ${name}: erwartet Wert ${JSON.stringify(exp.value)}, tatsächlich ${JSON.stringify(c.value)} | HTML: ${c.html}`);
			} else {
				const actual = c.tag === 'select' ? c.value : c.value;
				if (String(actual) !== String(exp)) mismatches.push(`Feld ${name} (${c.tag}/${c.type}): erwartet ${JSON.stringify(exp)}, tatsächlich ${JSON.stringify(actual)} | sichtbar: ${JSON.stringify(c.selected || c.value)} | HTML: ${c.html}`);
			}
		}
	}
	if (dbInfo && dbInfo.table) {
		try {
			const rows = dbLookup(dbInfo.table, dbInfo.where || {});
			const expectedRow = dbInfo.expected || {};
			if (!rows.length) mismatches.push(`DB: kein Datensatz in ${dbInfo.table} für ${JSON.stringify(dbInfo.where)}`);
			for (const row of rows) {
				for (const [col, val] of Object.entries(expectedRow)) {
					const actual = row[col];
					if (String(actual) != String(val)) mismatches.push(`DB-Spalte ${dbInfo.table}.${col}: erwartet ${JSON.stringify(val)}, tatsächlich ${JSON.stringify(actual)} | Datensatz: ${JSON.stringify(row).slice(0, 700)}`);
				}
			}
		} catch (e) {
			mismatches.push(`DB-Prüfung fehlgeschlagen: ${e.message}`);
		}
	}
	if (mismatches.length) {
		const diag = await collectPageDiagnostics(page, context);
		const formDump = JSON.stringify(state.controls, null, 2).slice(0, 3000);
		throw new Error(`Persistenz-/Feldstatus falsch (${context})\nFehler:\n- ${mismatches.join('\n- ')}\nErwartet: ${JSON.stringify(expected)}\nFormularzustand nach Reload: ${formDump}\n${diag}`);
	}
	return state;
}

async function handlePrivacy(page) {
	const accept = page.locator('input[value="Akzeptieren"], button:has-text("Akzeptieren"), input[name="sdsg_einverstanden"]');
	if (await accept.count().catch(() => 0)) {
		const first = accept.first();
		if (await first.isVisible().catch(() => false)) {
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'domcontentloaded' }).catch(() => {}),
				first.click()
			]);
		}
	}
}

async function login(page, username = meta.credentials.username, password = meta.credentials.password) {
	await page.goto('admin', { waitUntil: 'domcontentloaded' });
	await page.waitForTimeout(150);
	if (await page.locator('input[name="username"]').isVisible().catch(() => false)) {
		await Promise.all([
			page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
			page.evaluate(({ u, p }) => {
				if (!window.VVZ_E2E) throw new Error('VVZ_E2E test mode JS not loaded');
				window.VVZ_E2E.fill('input[name="username"]', u);
				window.VVZ_E2E.fill('input[name="password"]', p);
				window.VVZ_E2E.click('input[value="Anmelden"]');
			}, { u: username, p: password })
		]);
		await page.waitForLoadState('domcontentloaded').catch(() => {});
	}
	await handlePrivacy(page);
}

async function gotoAdminPage(page, pageOrFile) {
	const id = typeof pageOrFile === 'number' ? pageOrFile : byFile[pageOrFile];
	if (!id) throw new Error('Unknown admin page: ' + pageOrFile);
	const response = await page.goto(`admin?page=${encodeURIComponent(id)}`, { waitUntil: 'domcontentloaded' });
	await assertNoPhpFailure(page, response);
	return response;
}

async function submitWithE2E(page, target, options = {}) {
	const nav = page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
	const clicked = await page.evaluate((t) => {
		if (!window.VVZ_E2E) throw new Error('VVZ_E2E not loaded');
		return window.VVZ_E2E.click(t);
	}, target);
	await nav;
	await page.waitForLoadState('domcontentloaded').catch(() => {});
	await handlePrivacy(page);
	await assertNoPhpFailure(page, null, options);
	await logPageReaction(page, 'submitWithE2E ' + target);
	return clicked;
}

async function fillAndSubmit(page, formSelector, values, submitText = 'Speichern', options = {}) {
	const block = page.locator(formSelector).first();
	if (!(await block.count())) {
		const diag = await collectPageDiagnostics(page, `Formular nicht gefunden: ${formSelector}`);
		throw new Error(`Formularblock nicht gefunden: ${formSelector}\n${diag}`);
	}
	for (const [name, value] of Object.entries(values)) {
		const loc = block.locator(`input[name="${name}"], textarea[name="${name}"], select[name="${name}"]`).first();
		await loc.waitFor({ state: 'visible', timeout: 10000 });
		if (await loc.evaluate((el) => el.tagName.toLowerCase()) === 'select') {
			await loc.selectOption({ label: String(value) }).catch(async () => {
				await loc.selectOption({ index: Math.min(1, Math.max(0, (await loc.locator('option').count()) - 1)) });
			});
		} else {
			await loc.fill(String(value));
		}
	}
	const submit = block.locator(`input[type="submit"][value="${submitText}"], button[type="submit"]`).first();
	await Promise.all([
		page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
		submit.click()
	]);
	await page.waitForLoadState('domcontentloaded').catch(() => {});
	await handlePrivacy(page);
	await assertNoPhpFailure(page, null, options);
	const text = await page.locator('body').innerText().catch(() => '');
	await logPageReaction(page, `fillAndSubmit ${formSelector}`);
	return text;
}

function dbCall(payload) {
	const php = process.env.E2E_PHP_BIN || 'php';
	const arg = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
	const out = execFileSync(php, [path.join(__dirname, 'db_query.php'), arg], {
		encoding: 'utf8',
		env: { ...process.env, XDEBUG_MODE: 'off', E2E_DB_NAME: meta.dbname, REDIRECT_URL: '/v/fakeuni/' }
	});
	return JSON.parse(out);
}
function dbLookup(table, where) {
	const res = dbCall({ lookup: { table, where } });
	if (res && res.error) throw new Error('DB lookup failed: ' + res.error);
	return res;
}
function dbQuery(sql) {
	const res = dbCall({ sql });
	if (res && res.error) throw new Error('DB query failed: ' + res.error);
	return res;
}

module.exports = { SQLI_PAYLOADS, pages, meta, byFile, assertNoPhpFailure, handlePrivacy, login, gotoAdminPage, submitWithE2E, fillAndSubmit, dbLookup, dbQuery, collectPageDiagnostics, collectGuiAlerts, logPageReaction, readFormState, assertPersistedState, hasControlValue, selectUnusedDozent, confirmDeletionIfNeeded, discoverPublicRoutes, discoverParamNames, discoverPublicParams, PUBLIC_SEED_ROUTES, progressLogger };
