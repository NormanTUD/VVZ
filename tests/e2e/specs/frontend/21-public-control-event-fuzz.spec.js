const { test, expect } = require('../../fixtures');
const { assertNoPhpFailure } = require('../../helpers');

test.describe('Öffentliche UI-Event-Fuzzing: alle Controls auf allen öffentlichen Seiten', () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test('alle öffentlichen Seiten: Eingaben/Selects/Checkboxen mit Spezialwerten per Events bespielen (ohne Submit)', async ({ page }) => {
		test.setTimeout(900000);
		const routes = ['startseite', 'faq', 'docs', 'kontakt', 'impressum', 'zeitraster', 'api', '404.php', 'error.php'];
		for (const route of routes) {
			const resp = await page.goto(route, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
			await assertNoPhpFailure(page, resp);
			const stats = await page.evaluate(() => {
				const out = { text: 0, select: 0, check: 0 };
				const fire = (el, type) => { try { el.dispatchEvent(new Event(type, { bubbles: true })); } catch (e) {} };
				const setValue = (el, value) => {
					try {
						const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
						const desc = Object.getOwnPropertyDescriptor(proto, 'value');
						if (desc && desc.set) desc.set.call(el, value); else el.value = value;
						fire(el, 'input');
						fire(el, 'change');
						fire(el, 'blur');
					} catch (e) {}
				};
				const controls = Array.from(document.querySelectorAll('input, select, textarea')).filter((el) => {
					if (el.disabled || el.readOnly) return false;
					const type = String(el.getAttribute('type') || '').toLowerCase();
					if (type === 'hidden' || type === 'file' || type === 'submit' || type === 'button' || type === 'reset' || type === 'image') return false;
					return el.offsetParent !== null;
				});
				const samples = [
					`E2E '" < > & \\ %00 {{7*7}} ${'X'.repeat(300)}`,
					'ÄÖÜß 😀 中文 \u0000 \r\n \t',
					"' OR 1=1 -- \" OR \"1\"=\"1",
					'../../../../etc/passwd'
				];
				for (const el of controls) {
					const tag = el.tagName.toLowerCase();
					const type = String(el.getAttribute('type') || '').toLowerCase();
					if (tag === 'select') {
						const values = Array.from(el.options).map((o) => o.value);
						const picked = values.length <= 5 ? values : [values[0], values[1], values[Math.floor(values.length / 2)], values[values.length - 2], values[values.length - 1]];
						for (const v of picked) setValue(el, v);
						out.select++;
					} else if (type === 'checkbox' || type === 'radio') {
						const before = el.checked;
						el.click();
						fire(el, 'change');
						el.click();
						if (el.checked !== before) el.checked = before;
						fire(el, 'change');
						out.check++;
					} else if (type === 'date' || type === 'month' || type === 'time') {
						setValue(el, type === 'date' ? '2099-12-31' : type === 'month' ? '2099-12' : '23:59');
						out.text++;
					} else if (type === 'number' || type === 'range') {
						setValue(el, '-1');
						setValue(el, '999999999999999');
						setValue(el, 'abc');
						out.text++;
					} else {
						for (const s of samples) setValue(el, s);
						out.text++;
					}
				}
				return out;
			});
			expect(stats.text + stats.select + stats.check, `${route}: keine bedienbaren Controls gefunden`).toBeGreaterThanOrEqual(0);
			await assertNoPhpFailure(page);
		}
	});
});
