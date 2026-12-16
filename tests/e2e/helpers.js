const fs = require('fs');
const path = require('path');
const { expect } = require('@playwright/test');

function readGenerated(name) {
	return JSON.parse(fs.readFileSync(path.join(__dirname, 'generated', name), 'utf8'));
}

const pages = readGenerated('pages.json');
const meta = readGenerated('meta.json');
const byFile = Object.fromEntries(pages.map((p) => [p.file, p.id]));

async function assertNoPhpFailure(page, response) {
	if (response) {
		expect(response.status(), `HTTP status for ${page.url()}`).toBeLessThan(500);
	}
	const body = await page.locator('body').innerText().catch(() => '');
	expect(body, `PHP fatal error on ${page.url()}`).not.toMatch(/Fatal error|Parse error|Uncaught (TypeError|Error)|Call to undefined function/);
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
	await page.goto('/admin', { waitUntil: 'domcontentloaded' });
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
	const response = await page.goto(`/admin?page=${encodeURIComponent(id)}`, { waitUntil: 'domcontentloaded' });
	await assertNoPhpFailure(page, response);
	return response;
}

async function submitWithE2E(page, target) {
	const nav = page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
	const clicked = await page.evaluate((t) => {
		if (!window.VVZ_E2E) throw new Error('VVZ_E2E not loaded');
		return window.VVZ_E2E.click(t);
	}, target);
	await nav;
	await page.waitForLoadState('domcontentloaded').catch(() => {});
	await handlePrivacy(page);
	return clicked;
}

async function fillAndSubmit(page, formSelector, values, submitText = 'Speichern') {
	for (const [name, value] of Object.entries(values)) {
		const loc = page.locator(`${formSelector} input[name="${name}"], ${formSelector} textarea[name="${name}"], ${formSelector} select[name="${name}"]`).first();
		await loc.waitFor({ state: 'visible', timeout: 10000 });
		if (await loc.evaluate((el) => el.tagName.toLowerCase()) === 'select') {
			await loc.selectOption({ label: String(value) }).catch(async () => {
				await loc.selectOption({ index: Math.min(1, Math.max(0, (await loc.locator('option').count()) - 1)) });
			});
		} else {
			await loc.fill(String(value));
		}
	}
	const submit = page.locator(`${formSelector} input[type="submit"][value="${submitText}"], ${formSelector} button[type="submit"]`).first();
	await Promise.all([
		page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
		submit.click()
	]);
	await page.waitForLoadState('domcontentloaded').catch(() => {});
	await handlePrivacy(page);
}

module.exports = { pages, meta, byFile, assertNoPhpFailure, handlePrivacy, login, gotoAdminPage, submitWithE2E, fillAndSubmit };
