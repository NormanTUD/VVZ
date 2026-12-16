const { chromium } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { meta, login } = require('./helpers');
const { attachConsole } = require('./fixtures');

module.exports = async function globalSetup() {
	const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1/v/fakeuni/';
	const headed = process.env.E2E_HEADED === '1';
	const slowMo = Number(process.env.E2E_SLOW_MO || (headed ? 300 : 0));
	const browser = await chromium.launch({ headless: !headed, slowMo, args: headed ? ['--window-position=0,0', '--window-size=1440,1000', '--start-maximized', '--ozone-platform=x11', '--disable-gpu'] : [] });
	const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 1000 } });
	const page = await context.newPage();
	attachConsole(page, null);
	try {
		await page.bringToFront();
		await page.evaluate(() => { try { window.focus(); } catch (e) {} });
	} catch (e) {}
	const stepDelay = Number(process.env.E2E_STEP_DELAY || (headed ? 180 : 0));
	const allowAutosubmit = process.env.E2E_ALLOW_AUTOSUBMIT === '1';
	await page.addInitScript(({ d, allow, headed }) => { window.__VVZ_E2E_STEP_DELAY = d; window.__VVZ_E2E_SUPPRESS_AUTOSUBMIT = !allow; window.__VVZ_E2E_HEADED = headed; }, { d: stepDelay, allow: allowAutosubmit, headed });
	await login(page);
	const loggedIn = await page.locator('a[href="logout.php"]').count();
	if (!loggedIn) {
		const text = await page.locator('body').innerText().catch(() => '');
		try {
			const { saveFailureArtifacts } = require('./fixtures');
			await saveFailureArtifacts(page, null, 'global-setup-login-failed');
		} catch (e) {}
		await browser.close();
		throw new Error('E2E global setup login failed. Page text: ' + text.slice(0, 600));
	}
	const dir = path.join(__dirname, 'generated');
	fs.mkdirSync(dir, { recursive: true });
	await context.storageState({ path: path.join(dir, 'auth.json') });
	await browser.close();
};
