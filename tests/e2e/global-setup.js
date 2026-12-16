const { chromium } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { meta, login } = require('./helpers');

module.exports = async function globalSetup() {
	const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1/v/fakeuni/';
	const browser = await chromium.launch({ headless: process.env.E2E_HEADED !== '1' });
	const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 1000 } });
	const page = await context.newPage();
	await login(page);
	const loggedIn = await page.locator('a[href="logout.php"]').count();
	if (!loggedIn) {
		const text = await page.locator('body').innerText().catch(() => '');
		await browser.close();
		throw new Error('E2E global setup login failed. Page text: ' + text.slice(0, 600));
	}
	const dir = path.join(__dirname, 'generated');
	fs.mkdirSync(dir, { recursive: true });
	await context.storageState({ path: path.join(dir, 'auth.json') });
	await browser.close();
};
