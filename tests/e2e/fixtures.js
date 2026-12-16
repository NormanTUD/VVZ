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

const test = base.test.extend({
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

module.exports = { test, expect: base.expect, attachConsole, assertNoUnexpectedErrors };
