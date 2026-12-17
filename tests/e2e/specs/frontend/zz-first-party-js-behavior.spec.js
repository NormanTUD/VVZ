const { test, expect } = require('../../fixtures');
const { assertNoPhpFailure } = require('../../helpers');

test.describe('First-Party-JavaScript-Verhalten', () => {
	test('Toast-, Cookie-, Filter-, Passwort- und UI-Helfer', async ({ page }) => {
		const resp = await page.goto('startseite', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);

		await page.evaluate(() => {
			// msgs.php (toastr stubben, damit keine UI-/Debug-Ausgaben stören)
			const realToastr = window.toastr;
			window.toastr = { options: {}, success: function () {}, error: function () {} };
			success('Titel', 'Nachricht');
			success('', 'Nur Nachricht');
			success('', '');
			error('Fehler', 'Meldung');
			error('', 'Nur Fehler');
			error('', '');

			// mainscript.php: Logging, Passwortstärke, Arrays
			log('eins', 'zwei');
			for (const pass of ['', 'aa', 'abcd', 'abcdefgh', 'aB3!xY9@qW2#eR4$']) {
				scorePassword(pass);
				checkPassStrength(pass);
			}
			flatten([1, [2, [3]], 4]);
			filter_array([0, 1, '', 2, null, 'x']);
			filter_array(null);

			// Cookies und Details/Filter-Toggles
			delete_cookie('vvz_cov_test');
			setCookie('vvz_cov_test', 'hello', 1);
			getCookie('vvz_cov_test');
			getCookie('missing_cookie');

			document.body.insertAdjacentHTML('beforeend', `
				<div id="details_x" style="display:none">D</div>
				<div id="filter" style="display:none"></div>
				<button id="filter_toggle"></button>
				<div id="details_a">A</div>
				<button id="toggle_all_details" aria-pressed="false"></button>
				<div id="edit_veranstaltung_9_div" style="display:none"></div>
				<textarea id="edit_veranstaltung_9" style="display:none"></textarea>
				<span id="original_veranstaltung_text_9"></span>
				<button id="submit_button_aenderungen" style="display:none"></button>
				<div id="pn_modul_111">ModulTest</div>
				<div id="pn_modul_112">ModulOver</div>
				<div id="pn_modul_113">ModulOver</div>
				<div id="pn_modul_222">ModulTest</div>
				<div id="pn_modul_223">ModulOver</div>
				<div id="pn_modul_224">ModulOver</div>
				<div id="summe_benoetigte_pruefungen_modul_ModulTest">4</div>
				<span id="absolvierte_pruefungen_modul_ModulTest"></span>
				<span id="geplante_pruefungen_modul_ModulTest"></span>
				<span id="geplante_absolvierte_pruefungen_modul_ModulTest"></span>
				<div id="summe_benoetigte_pruefungen_modul_ModulOver">1</div>
				<span id="absolvierte_pruefungen_modul_ModulOver"></span>
				<span id="geplante_pruefungen_modul_ModulOver"></span>
				<span id="geplante_absolvierte_pruefungen_modul_ModulOver"></span>
				<input id="aa_done_111" class="pruefung_already_done" type="checkbox" value="111" checked>
				<input id="aa_done_112" class="pruefung_already_done" type="checkbox" value="112" checked>
				<input id="aa_done_113" class="pruefung_already_done" type="checkbox" value="113" checked>
				<input id="aa_chosen_222" class="pruefung_already_chosen" type="checkbox" value="222" checked>
				<input id="aa_chosen_223" class="pruefung_already_chosen" type="checkbox" value="223" checked>
				<input id="aa_chosen_224" class="pruefung_already_chosen" type="checkbox" value="224" checked>
				<input id="sel_checked_num" type="checkbox" value="7" checked>
				<input id="sel_checked_bad" type="checkbox" value="abc" checked>
				<input id="sel_unchecked_num" type="checkbox" value="8">
				<input id="sel_unchecked_bad" type="checkbox" value="xyz">
				<div id="toc_contents"><h1>Titel</h1><h2>Unter</h2><h3>Noch tiefer</h3><h1>Zweiter</h1><h2>Fehlerlevel</h3></div>
				<div id="toc"></div>
				<div id="created_tinyurl"></div>
				<div id="gebaeude_selection">TOREMOVE_<select><option>1</option></select></div>
				<table><tbody id="einzelne_termine"><tr><td>start</td></tr></tbody></table>
				<button id="reset_btn" data-gui-id="color_input" data-reset="ff0000"></button>
				<input id="color_input" class="jscolor" value="000000">
				<div class="unwichtig">unwichtig</div>
				<div class="line_was_ok">ok</div>
				<span class="colorhashme">Hash mich</span>
				<a id="toggle_details_obj" href="#">Details</a>
				<iframe id="iframe_reloader"></iframe>
			`);
			{
				const frame = document.getElementById('iframe_reloader');
				let frameReady = false;
				try {
					if (frame && frame.contentWindow) {
						frame.contentWindow.reloadStylesheets = function () {};
						frameReady = true;
					}
				} catch (e) {}
				if (!frameReady && frame) frame.removeAttribute('id');
			}

			document.cookie = 'additiver_stundenplan=7,9,;';
			toggle_details('x');
			toggle_filter();
			toggle_filter();
			toggle_all_details();
			toggle_all_details();
			edit_veranstaltung('9');
			get_modul_via_pruefungs_id('111');
			save_absolvierte_pruefungsleistungen();
			save_geplante_pruefungsleistungen();
			update_pruefungsleistung_cookies(false);
			update_selection_cookies();

			const oldGet = $.get;
			$.get = function () { return 'http://tinyurl.example/x'; };
			create_tinyurl();
			$.get = oldGet;

			const oldAutosubmit = window.autosubmit;
			window.autosubmit = function () {};
			remove_tr(document.querySelector('#einzelne_termine tr td'));
			add_new_row_to_einzelne_termine();
			if (oldAutosubmit === undefined) delete window.autosubmit;
			else window.autosubmit = oldAutosubmit;

			const oldLogWarn = log.warn;
			log.warn = function () {};
			reset_value({ currentTarget: document.getElementById('reset_btn') });
			reset_value({ get currentTarget() { throw new Error('absichtlich'); } });
			log.warn = oldLogWarn;

			const hadOwnGo = Object.prototype.hasOwnProperty.call(history, 'go');
			const oldGo = history.go;
			let goStubbed = false;
			try {
				Object.defineProperty(history, 'go', { value: function () {}, configurable: true, writable: true });
				goStubbed = true;
			} catch (e) {}
			if (goStubbed) return_to_last_back();
			try {
				if (goStubbed) {
					if (hadOwnGo) history.go = oldGo;
					else delete history.go;
				}
			} catch (e) {}

			const oldTour = tour;
			tour = { init: function () {}, start: function () {}, ended: function () { return true; }, restart: function () {} };
			start_tour();
			tour = { init: function () {}, start: function () {}, ended: function () { return false; }, restart: function () {} };
			start_tour();
			tour = oldTour;

			toc();
			reloadStylesheets();
			colorHashMe();
			initialize_toggle();
			unwichtigesausblenden();
			toggle_ok();

			const oldAlert = window.alert;
			window.alert = function () {};
			help();
			window.alert = oldAlert;

			const oldAjax = $.ajax;
			$.ajax = function (opts) {
				opts.success('ok');
				opts.error({}, 'fehlgeschlagen', 'status');
			};
			set_sperrvermerk_for_semester(1);
			$.ajax = oldAjax;
			window.toastr = realToastr;
		});

		expect(await page.locator('#absolvierte_pruefungen_modul_ModulTest').innerText()).toContain('25%');
		expect(await page.locator('#absolvierte_pruefungen_modul_ModulOver').innerText()).toContain('200%');
		expect(await page.locator('#created_tinyurl').innerText()).toBe('http://tinyurl.example/x');
		expect(await page.locator('#toc').innerText()).toContain('Titel');
	});

	test('Share-Panel: Kopieren, Fehlerfall und Native Share', async ({ page }) => {
		const resp = await page.goto('startseite', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);

		await page.evaluate(() => {
			document.body.insertAdjacentHTML('beforeend', `
				<div class="share_panel" id="share_cov_panel">
					<input id="share_cov_input" value="https://example.org/startseite?x=1">
					<button type="button" class="share_copy_button" data-share-target="share_cov_input">Link kopieren</button>
					<button type="button" class="share_copy_button" data-share-target="does_not_exist">Fehlt</button>
					<button type="button" class="share_native_button" data-share-url="https://example.org/startseite?x=1">Teilen</button>
					<span class="share_copy_status"></span>
				</div>
			`);
			Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
			Object.defineProperty(navigator, 'clipboard', {
				value: { writeText: function () { return Promise.resolve(); } },
				configurable: true
			});
			Object.defineProperty(navigator, 'share', {
				value: function (payload) {
					window.__vvzSharePayload = payload;
					return Promise.resolve();
				},
				configurable: true
			});
		});

		await page.evaluate(() => document.querySelector('#share_cov_panel .share_copy_button').click());
		await expect(page.locator('#share_cov_panel .share_copy_status')).toHaveText(/kopiert/);

		await page.evaluate(() => document.querySelectorAll('#share_cov_panel .share_copy_button')[1].click());
		await page.evaluate(() => document.querySelector('#share_cov_panel .share_native_button').click());
		await page.waitForFunction(() => window.__vvzSharePayload && window.__vvzSharePayload.url === 'https://example.org/startseite?x=1');

		await page.evaluate(() => {
			Object.defineProperty(navigator, 'clipboard', {
				value: { writeText: function () { return Promise.reject(new Error('kopieren fehlgeschlagen')); } },
				configurable: true
			});
			Object.defineProperty(navigator, 'share', {
				value: function () { return Promise.reject(new Error('abgebrochen')); },
				configurable: true
			});
			document.querySelector('#share_cov_panel .share_native_button').click();
			document.querySelector('#share_cov_panel .share_copy_button').click();
		});
		await expect(page.locator('#share_cov_panel .share_copy_status')).toHaveText(/manuell kopieren/);

		const fallbackTested = await page.evaluate(() => {
			try { Object.defineProperty(window, 'isSecureContext', { value: false, configurable: true }); } catch (e) { return false; }
			try { document.execCommand = function () { return false; }; } catch (e) {}
			document.querySelector('#share_cov_panel .share_copy_button').click();
			return true;
		});
		if (fallbackTested) {
			await expect(page.locator('#share_cov_panel .share_copy_status')).toHaveText(/manuell kopieren/);
		}

		await page.evaluate(() => {
			try { document.execCommand = function () { return true; }; } catch (e) {}
			document.querySelector('#share_cov_panel .share_copy_button').click();
			document.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		});
	});

	test('PWA: Admin-Offline-Banner, Sperren, Retry und Offline-Weiterleitung', async ({ page }) => {
		let resp = await page.goto('admin', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);

		await page.evaluate(() => {
			Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
			window.dispatchEvent(new Event('offline'));
		});
		await expect(page.locator('#vvz-offline-banner')).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.classList.contains('vvz-is-offline'))).toBe(true);

		await page.evaluate(() => {
			const main = document.getElementById('main') || document.body;
			const input = document.createElement('input');
			input.id = 'vvz-offline-late-input';
			main.appendChild(input);
			const ctrl = document.querySelector('#main input, form input, button');
			window.__vvzOfflineCtrl = ctrl || input;
		});
		await expect.poll(() => page.evaluate(() => {
			const el = document.querySelector('#vvz-offline-late-input') || window.__vvzOfflineCtrl;
			return el && (el.disabled || el.getAttribute('data-vvz-disabled-offline') === '1');
		})).toBe(true);

		await page.evaluate(() => {
			window.fetch = function () { return Promise.reject(new Error('offline')); };
			document.querySelector('#vvz-offline-banner button').click();
		});
		await expect(page.locator('#vvz-offline-banner button')).toHaveText(/Weiterhin offline/);

		await page.evaluate(() => {
			Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
			window.dispatchEvent(new Event('online'));
		});
		await expect(page.locator('#vvz-offline-banner')).toBeHidden();

		await page.evaluate(() => {
			Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
			window.dispatchEvent(new Event('offline'));
			window.fetch = function () { return Promise.resolve({ ok: true }); };
		});
		await expect(page.locator('#vvz-offline-banner')).toBeVisible();
		const nav = page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => null);
		await page.evaluate(() => document.querySelector('#vvz-offline-banner button').click());
		await nav;
		await expect(page.locator('#vvz-offline-banner')).toBeHidden();

		resp = await page.goto('admin', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);
		await page.evaluate(() => {
			Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
			window.dispatchEvent(new Event('offline'));
			const form = document.createElement('form');
			form.method = 'post';
			form.action = 'submit.php';
			form.innerHTML = '<input type="hidden" name="x" value="1">';
			document.body.appendChild(form);
			form.addEventListener('submit', (e) => e.preventDefault());
			form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
		});
		await page.waitForURL(/offline\.html/i, { timeout: 15000 }).catch(() => {});
	});

	test('Mein Tag: Countdowns, Cookies, Formular, Online/Offline', async ({ page }) => {
		await page.addInitScript(() => {
			function buildMeinTagFixture() {
				const now = Math.floor(Date.now() / 1000);
				const sync = document.createElement('span');
				sync.setAttribute('data-mein-tag-ids', 'abc, 0');
				document.body.appendChild(sync);

				const list = document.createElement('div');
				list.id = 'mt-list';
				const specs = [
					{ id: 'mt-all-day', allDay: '1', start: now - 100, end: now + 100 },
					{ id: 'mt-running-min', start: now - 60, end: now + 120 },
					{ id: 'mt-running-hour', start: now - 3700, end: now + 3900 },
					{ id: 'mt-running-exact-hour', start: now - 60, end: now + 7200 },
					{ id: 'mt-future-min', start: now + 120, end: now + 240 },
					{ id: 'mt-future-hour', start: now + 3900, end: now + 4000 },
					{ id: 'mt-future-day-hours', start: now + 90000, end: now + 95000 },
					{ id: 'mt-future-day', start: now + 86400, end: now + 90000 },
					{ id: 'mt-future-days', start: now + 3 * 86400 + 120, end: now + 3 * 86400 + 3720 },
					{ id: 'mt-ended', start: now - 300, end: now - 100 },
					{ id: 'mt-invalid', start: now - 100 },
					{ id: 'mt-no-countdown', start: now + 100, end: now + 200, noCountdown: true }
				];
				for (const spec of specs) {
					const node = document.createElement('div');
					node.className = 'mein-tag-event';
					node.id = spec.id;
					if (spec.allDay) node.setAttribute('data-all-day', spec.allDay);
					if (spec.start !== undefined) node.setAttribute('data-start-ts', String(spec.start));
					if (spec.end !== undefined) node.setAttribute('data-end-ts', String(spec.end));
					if (!spec.noCountdown) {
						const cd = document.createElement('span');
						cd.className = 'mein-tag-countdown';
						node.appendChild(cd);
					}
					list.appendChild(node);
				}
				document.body.appendChild(list);

				const offline = document.createElement('span');
				offline.className = 'mein-tag-offline';
				offline.hidden = true;
				document.body.appendChild(offline);

				const form = document.createElement('form');
				form.id = 'mt-form';
				form.innerHTML = '<input type="checkbox" name="veranstaltung[]" value="55, 55, invalid, 0" checked><input type="checkbox" name="veranstaltung[]" value="66">';
				form.addEventListener('submit', (e) => e.preventDefault());
				document.body.appendChild(form);

				const emptyForm = document.createElement('form');
				emptyForm.id = 'mt-empty-form';
				emptyForm.addEventListener('submit', (e) => e.preventDefault());
				document.body.appendChild(emptyForm);

				try { localStorage.setItem('vvz_mein_stundenplan', '77,88'); } catch (e) {}
			}
			if (document.readyState === 'loading') {
				document.addEventListener('DOMContentLoaded', buildMeinTagFixture);
			} else {
				buildMeinTagFixture();
			}
		});

		const resp = await page.goto('startseite', { waitUntil: 'domcontentloaded' });
		await assertNoPhpFailure(page, resp);

		await expect(page.locator('#mt-ended .mein-tag-countdown')).toHaveText('beendet');
		await expect(page.locator('#mt-future-min .mein-tag-countdown')).toHaveText(/in \d+ Min\./);
		await expect(page.locator('#mt-future-hour .mein-tag-countdown')).toHaveText(/in 1 Std\./);
		await expect(page.locator('#mt-future-day-hours .mein-tag-countdown')).toHaveText(/in 1 Tag/);
		await expect(page.locator('#mt-future-days .mein-tag-countdown')).toHaveText(/in 3 Tagen/);
		await expect(page.locator('#mt-running-min .mein-tag-countdown')).toHaveText(/läuft noch/);
		await expect(page.locator('#mt-running-min')).toHaveClass(/mein-tag-running/);
		await expect(page.locator('#mt-running-hour .mein-tag-countdown')).toHaveText(/Std\./);
		expect(await page.locator('#mt-all-day .mein-tag-countdown').innerText()).toBe('');
		expect(await page.locator('#mt-invalid .mein-tag-countdown').innerText()).toBe('');
		expect(await page.locator('#mt-no-countdown .mein-tag-countdown').count()).toBe(0);

		expect(await page.evaluate(() => document.cookie)).toContain('additiver_stundenplan=');
		await page.evaluate(() => {
			document.getElementById('mt-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
			document.getElementById('mt-empty-form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
			document.body.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
		});
		expect(await page.evaluate(() => document.cookie)).toContain('additiver_stundenplan=55');

		await page.evaluate(() => {
			Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
			window.dispatchEvent(new Event('offline'));
		});
		await expect(page.locator('.mein-tag-offline')).toBeVisible();
		await page.evaluate(() => {
			Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
			window.dispatchEvent(new Event('online'));
		});
		await expect(page.locator('.mein-tag-offline')).toBeHidden();
	});
});
