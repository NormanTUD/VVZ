const { test, expect } = require('../../fixtures');
const { pages, assertNoPhpFailure, collectPageDiagnostics } = require('../../helpers');

const nonSystemPages = pages.filter((p) => !p.isSystem);

async function checkboxState(page, formIdx) {
	return page.evaluate((idx) => {
		const form = document.forms[idx];
		if (!form) return null;
		const boxes = Array.from(document.querySelectorAll('input[type="checkbox"]')).filter((el) => el.form === form && !el.disabled && el.getClientRects().length);
		const counts = {};
		return boxes.map((el) => {
			const name = el.getAttribute('name') || '';
			const value = el.getAttribute('value') || '';
			const base = name + '\u0000' + value;
			counts[base] = (counts[base] || 0) + 1;
			return { key: base + '\u0000' + counts[base], name, value, checked: !!el.checked };
		});
	}, formIdx);
}

test.describe('Checkboxen systematisch: markieren/unmarkieren, speichern, neu laden, Zustand prüfen', () => {
	for (const entry of nonSystemPages) {
		test(`Checkboxen auf ${entry.file}`, async ({ page }) => {
			test.setTimeout(120000);
			await page.goto(`admin?page=${entry.id}`, { waitUntil: 'domcontentloaded' });
			await assertNoPhpFailure(page);
			const candidates = await page.evaluate(() => {
				const out = [];
				Array.from(document.forms).forEach((form, idx) => {
					const boxes = Array.from(document.querySelectorAll('input[type="checkbox"]')).filter((el) => el.form === form && !el.disabled && el.getClientRects().length);
					if (boxes.length >= 3 && boxes.some((b) => b.checked)) out.push({ idx, total: boxes.length });
				});
				return out;
			});
			if (!candidates.length) return;
			for (const f of candidates.slice(0, 2)) {
				await page.goto(`admin?page=${entry.id}`, { waitUntil: 'domcontentloaded' });
				await assertNoPhpFailure(page);
				const state = await checkboxState(page, f.idx);
				expect(state, `Formular ${f.idx} auf ${entry.file} nach Reload nicht gefunden`).not.toBeNull();
				const plans = [];
				const checked = state.filter((s) => s.checked);
				const unchecked = state.filter((s) => !s.checked);
				if (checked.length) plans.push({ key: checked[0].key, checked: false });
				if (unchecked.length) plans.push({ key: unchecked[unchecked.length - 1].key, checked: true });
				if (plans.length < 2 && checked.length > 1) plans.push({ key: checked[checked.length - 1].key, checked: false });
				if (!plans.length) continue;
				const expected = {};
				for (const p of plans) expected[p.key] = p.checked;
				await page.evaluate(({ idx, plans }) => {
					const form = document.forms[idx];
					const boxes = Array.from(document.querySelectorAll('input[type="checkbox"]')).filter((el) => el.form === form && !el.disabled && el.getClientRects().length);
					const counts = {};
					const byKey = new Map();
					boxes.forEach((el) => {
						const base = (el.getAttribute('name') || '') + '\u0000' + (el.getAttribute('value') || '');
						counts[base] = (counts[base] || 0) + 1;
						byKey.set(base + '\u0000' + counts[base], el);
					});
					plans.forEach((p, n) => {
						const el = byKey.get(p.key);
						if (el) el.setAttribute('data-e2e-pick', String(n));
					});
					const submit = Array.from(document.querySelectorAll('input[type="submit"],button[type="submit"]')).find((b) => b.form === form && b.getAttribute('name') !== 'delete' && !/Löschen/i.test(b.value || b.textContent || ''));
					if (submit) submit.setAttribute('data-e2e-submit', String(idx));
				}, { idx: f.idx, plans });
				for (let n = 0; n < plans.length; n++) {
					const box = page.locator(`[data-e2e-pick="${n}"]`);
					expect(await box.count(), `Checkbox ${plans[n].key} konnte nicht markiert werden (${entry.file})`).toBe(1);
					if (plans[n].checked) await box.check();
					else await box.uncheck();
				}
				const submit = page.locator(`[data-e2e-submit="${f.idx}"]`);
				expect(await submit.count(), `Speichern-Button für Checkbox-Formular fehlt (${entry.file})`).toBeGreaterThan(0);
				await Promise.all([
					page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null),
					submit.click()
				]);
				await page.waitForLoadState('domcontentloaded').catch(() => {});
				await assertNoPhpFailure(page);
				const text = await page.locator('body').innerText().catch(() => '');
				expect(text).toMatch(/erfolgreich|geändert|gespeichert|existierte|konnte nicht|Fehler|warning|error/i);

				await page.goto(`admin?page=${entry.id}`, { waitUntil: 'domcontentloaded' });
				await assertNoPhpFailure(page);
				const after = await checkboxState(page, f.idx);
				const actualMap = Object.fromEntries((after || []).map((s) => [s.key, s.checked]));
				const wrong = Object.entries(expected).filter(([key, val]) => actualMap[key] !== val).map(([key, val]) => ({ key: key.replace(/\u0000/g, ' | '), expected: val, actual: actualMap[key] }));
				if (!after || wrong.length) {
					const diag = await collectPageDiagnostics(page, `Checkbox-Reload-Prüfung ${entry.file} Formular ${f.idx}`);
					throw new Error(`Checkbox-Zustand nach Speichern+Reload falsch auf ${entry.file} (Formular ${f.idx})\nErwartet: ${JSON.stringify(expected)}\nTatsächlich: ${JSON.stringify(actualMap)}\nAbweichungen: ${JSON.stringify(wrong, null, 2)}\nFormularzustand: ${JSON.stringify(after, null, 2)}\n${diag}`);
				}
				if (process.env.E2E_VERBOSE_LOGS === '1') console.log(`[checkbox][${entry.file}] ${plans.map((p) => p.key.split('\u0000').slice(0, 2).join('/') + '=' + (p.checked ? 'an' : 'aus')).join(', ')} -> gespeichert + Reload exakt OK`);
			}
		});
	}
});
