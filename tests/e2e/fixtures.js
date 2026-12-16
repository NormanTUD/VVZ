const base = require('@playwright/test');
const fs = require('fs');
const path = require('path');

function attachConsole(page, testInfo) {
	const label = testInfo ? testInfo.title : 'setup';
	if (!page.__vvzE2EErrors) page.__vvzE2EErrors = [];
	const fail = (kind, text) => {
		const msg = `[browser ${kind}][${label}] ${text}`;
		console.log(msg);
		page.__vvzE2EErrors.push(msg);
	};
	page.on('console', (msg) => {
		const loc = msg.location ? ` @ ${msg.location().url || ''}:${msg.location().lineNumber || 0}` : '';
		const line = `[browser][${label}][${msg.type()}] ${msg.text()}${loc}`;
		console.log(line);
		if (msg.type() === 'warning' || msg.type() === 'error') {
			fail(msg.type().toUpperCase(), `${msg.text()}${loc}`);
		}
	});
	page.on('pageerror', (err) => fail('ERROR', err && err.stack ? err.stack : String(err)));
	page.on('requestfailed', (req) => fail('REQUESTFAILED', `${req.method()} ${req.url()} ${req.failure() ? req.failure().errorText : ''}`));
}

function assertNoUnexpectedErrors(page) {
	if (page.__vvzE2EErrors && page.__vvzE2EErrors.length && !process.env.E2E_ALLOW_BROWSER_ERRORS) {
		throw new Error(page.__vvzE2EErrors.join('\n'));
	}
}


function failureArtifactDir() {
	return process.env.E2E_FAILURE_DIR || path.resolve(__dirname, '../../e2e-artifacts/failure-screenshots');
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
		bodyText: body.slice(0, 8000),
		screenshot: pngPath,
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

const test = base.test.extend({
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
		const headed = process.env.E2E_HEADED === '1';
		const delay = Number(process.env.E2E_STEP_DELAY || (headed ? 180 : 0));
		await page.addInitScript((d) => { window.__VVZ_E2E_STEP_DELAY = d; }, delay);
		await use();
		if (page.__vvzE2EErrors && page.__vvzE2EErrors.length && !process.env.E2E_ALLOW_BROWSER_ERRORS) {
			throw new Error('Unerwartete Browser-Fehler/Warnungen:\n' + page.__vvzE2EErrors.join('\n'));
		}
	}, { auto: true }],
	_jsCoverage: [async ({ page }, use, testInfo) => {
		const enabled = process.env.E2E_JS_COVERAGE !== '0';
		if (enabled) {
			await page.coverage.startJSCoverage({ resetOnNavigation: false, reportAnonymousScripts: false });
		}
		await use();
		if (enabled) {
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

module.exports = { test, expect: base.expect, attachConsole, assertNoUnexpectedErrors, saveFailureArtifacts };
