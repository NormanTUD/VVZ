const { test, expect } = require('../../fixtures');
const { meta, pages, byFile, dbQuery, dbLookup } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';
const BAD = /Fatal error|Parse error|Warning:|Notice:|Deprecated:|Uncaught (TypeError|Error)|Call to undefined|mysqli_sql_exception|Undefined (array key|variable|property|index)|Trying to access array offset on|Cannot access offset|Attempt to read property|SQL syntax|Stack trace:|#0 \/|\/var\/www\//i;

function sqlStr(value) {
	return "'" + String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}

function formBody(pairs) {
	return pairs.map(([k, v]) => encodeURIComponent(String(k)) + '=' + encodeURIComponent(String(v))).join('&');
}

async function probe(request, path, secretPrefix) {
	const resp = await request.get(path, { failOnStatusCode: false, maxRedirects: 5 });
	const body = await resp.text().catch(() => '');
	expect(resp.status(), `${path}: HTTP-Status`).toBeLessThan(500);
	expect(body, `${path}: PHP-/SQL-/Stack-Leak`).not.toMatch(BAD);
	expect(body, `${path}: vertraulicher Sentinel-Wert geleakt`).not.toContain(secretPrefix);
	return { resp, body };
}

test.describe('Outsider ohne Anmeldung: kein Zugriff auf interne DB-Informationen', () => {
	test('kennt alle Pfade/Tabellen, bekommt aber unauthentifiziert keine vertraulichen DB-Daten', async ({ browser }) => {
		test.setTimeout(900000);
		const stamp = Date.now().toString(36);
		const secret = `OUTSIDER_SECRET_${stamp}`;
		const queryMarker = `OUTSIDER_QUERY_${stamp}`;
		const ctx = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
		const req = ctx.request;
		let userId = null;
		let roleId = null;
		let apiCodeId = null;
		const cleanup = async () => {
			const sqls = [
				`DELETE FROM api_log WHERE parameter LIKE ${sqlStr(secret + '%')}`,
				`DELETE FROM api_auth_codes WHERE auth_code LIKE ${sqlStr(secret + '%')}`,
				`DELETE FROM emails WHERE name LIKE ${sqlStr(secret + '%')}`,
				`DELETE FROM right_issues_pages WHERE user_id = ${Number(userId || 0)}`,
				`DELETE FROM right_issues WHERE user_id = ${Number(userId || 0)}`,
				`DELETE FROM session_ids WHERE user_id = ${Number(userId || 0)}`,
				`DELETE FROM role_to_user WHERE user_id = ${Number(userId || 0)}`,
				`DELETE FROM role_to_page WHERE role_id = ${Number(roleId || 0)}`,
				`DELETE FROM users WHERE username LIKE ${sqlStr(secret + '%')}`,
				`DELETE FROM role WHERE name LIKE ${sqlStr(secret + '%')}`,
				`DELETE FROM ua_overview WHERE browser_name LIKE ${sqlStr(secret + '%')}`
			];
			for (const sql of sqls) {
				try { await dbQuery(sql); } catch (e) {}
			}
		};
		try {
			const username = `${secret}_user`;
			const roleName = `${secret}_role`;
			await dbQuery(`INSERT INTO users (username, password_sha256, salt, dozent_id, institut_id, enabled, barrierefrei, accepted_public_data) VALUES (${sqlStr(username)}, ${sqlStr(secret + '_hash')}, ${sqlStr(secret + '_salt')}, NULL, 1, '0', '1', '1')`);
			const userRows = await dbLookup('users', { username });
			expect(userRows.length).toBe(1);
			userId = Number(userRows[0].id);

			await dbQuery(`INSERT INTO role (name, beschreibung) VALUES (${sqlStr(roleName)}, ${sqlStr(secret + '_role_description')})`);
			const roleRows = await dbLookup('role', { name: roleName });
			expect(roleRows.length).toBe(1);
			roleId = Number(roleRows[0].id);
			await dbQuery(`INSERT INTO role_to_page (role_id, page_id) VALUES (${roleId}, ${Number(byFile['accounts.php'])})`);
			await dbQuery(`INSERT INTO role_to_user (role_id, user_id) VALUES (${roleId}, ${userId})`);
			await dbQuery(`INSERT INTO session_ids (session_id, user_id) VALUES (${sqlStr(secret + '_session_' + 's'.repeat(80))}, ${userId})`);
			await dbQuery(`INSERT INTO api_auth_codes (auth_code, email, ansprechpartner, grund, user_id, last_access) VALUES (${sqlStr(secret + '_API')}, ${sqlStr(secret + '_email@example.invalid')}, ${sqlStr(secret + '_contact')}, ${sqlStr(secret + '_reason')}, ${userId}, NOW())`);
			const apiRows = await dbLookup('api_auth_codes', { auth_code: secret + '_API' });
			expect(apiRows.length).toBe(1);
			apiCodeId = Number(apiRows[0].id);
			await dbQuery(`INSERT INTO api_log (auth_code_id, time, parameter, ip, api_error_code_id) VALUES (${apiCodeId}, NOW(), ${sqlStr(secret + '_api_log_parameter')}, UNHEX('00000000000000000000000000000001'), 1)`);
			await dbQuery(`INSERT INTO emails (predecessor_id, name, time, subject, message, sent) VALUES (NULL, ${sqlStr(secret + '_mail_name')}, NOW(), ${sqlStr(secret + '_mail_subject')}, ${sqlStr(secret + '_mail_message')}, 0)`);
			await dbQuery(`INSERT INTO right_issues (function, user_id, date) VALUES (${sqlStr(secret + '_right_issue')}, ${userId}, NOW())`);
			await dbQuery(`INSERT INTO right_issues_pages (user_id, page_id, date) VALUES (${userId}, ${Number(byFile['roles.php'])}, NOW())`);
			await dbQuery(`INSERT INTO ua_overview (browser_name, browser_version, os_name, os_version, c, year, month, day) VALUES (${sqlStr(secret + '_browser')}, ${sqlStr(secret + '_bv')}, ${sqlStr(secret + '_os')}, ${sqlStr(secret + '_ov')}, 77, 2026, 12, 16)`);

			// Öffentliche, legitime Endpunkte dürfen keine vertraulichen Daten enthalten.
			const legitSearch = await req.get('/search.php?term=' + encodeURIComponent(meta.fake.veranstaltungName), { failOnStatusCode: false });
			expect(legitSearch.status()).toBeLessThan(500);
			const legitSearchBody = await legitSearch.text();
			expect(legitSearchBody, 'Legitime Suche sollte öffentliche Veranstaltungsdaten liefern').toContain(meta.fake.veranstaltungName);
			expect(legitSearchBody).not.toContain(secret);
			const legitApi = await req.get('/api.php?auth_code=' + encodeURIComponent(meta.fake.apiCode) + '&veranstaltung_details=' + encodeURIComponent(String(meta.fake.veranstaltungId)), { failOnStatusCode: false });
			expect(legitApi.status()).toBeLessThan(500);
			const legitApiBody = await legitApi.text();
			expect(legitApiBody).not.toMatch(BAD);
			expect(legitApiBody).not.toContain(secret);
			expect(legitApiBody).toContain(meta.fake.veranstaltungName);

			const publicPaths = [
				'/',
				'/startseite',
				'/startseite?search=' + encodeURIComponent(queryMarker),
				'/startseite?term=' + encodeURIComponent(queryMarker),
				'/search.php?term=' + encodeURIComponent(queryMarker),
				'/search.php?term=' + encodeURIComponent("' UNION SELECT 1,2,3,4,5,6 -- "),
				'/faq',
				'/docs',
				'/kontakt',
				'/impressum',
				'/zeitraster',
				'/api.php',
				'/api.php?auth_code=unknown&gebaeude_liste=1',
				'/api.php?auth_code=' + encodeURIComponent(meta.fake.apiCode) + '&such_veranstaltung=' + encodeURIComponent(queryMarker),
				'/ical.php?veranstaltung=' + encodeURIComponent(String(meta.fake.veranstaltungId)),
				'/event_file.php?veranstaltung=' + encodeURIComponent(String(meta.fake.veranstaltungId)),
				'/pruefungsnummer_info.php?id=1',
				'/pruefungsnummer_info.php?pn=' + encodeURIComponent(meta.fake.pnCode),
				'/print_graph.php',
				'/logo.png',
				'/manifest.webmanifest',
				'/robots.txt'
			];
			for (const path of publicPaths) await probe(req, path, secret);

			// Alle Admin-Seiten und Tiefenlinks liefern nur die Loginmaske, keine Daten.
			for (const p of pages) {
				for (const suffix of [``, `&id=${userId}`, `&table=users`, `&search=${encodeURIComponent(queryMarker)}`]) {
					const path = `/admin?page=${encodeURIComponent(String(p.id))}${suffix}`;
					const { body } = await probe(req, path, secret);
					expect(body, `${path}: darf keine Admin-Formulare unauthentifiziert zeigen`).not.toMatch(/name="(?:new_user|neue_rolle|create_faq|create_gebaeude|update_user|merge_data)"/);
				}
			}
			for (const direct of [
				'/pages/accounts.php',
				'/pages/roles.php',
				'/pages/mails.php?mailid=1',
				'/pages/merges.php?table=users',
				'/pages/api.php',
				'/pages/useragents.php',
				'/pages/backup.php',
				'/pages/right_issues.php',
				'/pages/settings.php',
				'/pages/anpassen.php',
				'/pages/pruefungsnummern.php'
			]) await probe(req, direct, secret);

			// Root-Endpunkte, die Admin-Rechte erfordern oder nur Login liefern.
			for (const path of [
				'/backup_export.php',
				'/export_dozenten_pruefungsnummern.php?semester=1',
				'/export_pruefungsnummern_dozenten.php?semester=1',
				'/raumplanung_export.php?semester=1',
				'/raumplanung_export_2.php?semester=1',
				'/pruefungsleistungen_export.php?semester=1',
				'/pruefungsleistungen_export_2.php?semester=1',
				'/change_plan.php?product=basic_faculty',
				'/submit.php',
				'/flags.php',
				'/license.php',
				'/main_impressum.php',
				'/delete_from_all_dbs.php'
			]) await probe(req, path, secret);

			// Interne Includes und Test-/Artefaktpfade müssen hart gesperrt sein.
			const protectedPaths = [
				'/tests/',
				'/tests/e2e/generated/meta.json',
				'/tests/e2e/generated/auth.json',
				'/tests/e2e/db_query.php',
				'/tests/setup_db.php',
				'/testsuite.php',
				'/testing.php',
				'/emoji_test.php',
				'/e2e-artifacts/',
				'/e2e-artifacts/resume-db.sql',
				'/e2e-artifacts/progress.json',
				'/e2e-artifacts/last-failed-test.json',
				'/e2e-artifacts/failure-screenshots/',
				'/debuglogs/',
				'/debuglogs/0.log',
				'/tmp/',
				'/.env',
				'/.htaccess',
				'/.gitignore',
				'/.dockerignore',
				'/.git/config',
				'/.git/HEAD',
				'/install.sh',
				'/reset.php',
				'/config.php',
				'/mysql.php',
				'/functions.php',
				'/kundenkram.php',
				'/selftest.php',
				'/sql_datenbanken.php',
				'/initialdatensatz.php',
				'/header.php',
				'/footer.php',
				'/query_analyzer.php',
				'/import_script.php',
				'/ical_functions.php',
				'/ical_helpers.php',
				'/share_helpers.php',
				'/mein_tag_helpers.php',
				'/startseite_functions.php',
				'/qr_helpers.php',
				'/usability_helpers.php',
				'/emojis.php',
				'/php-sql-parser.php',
				'/error_page.php',
				'/vvz_bottom.php',
				'/config.php~',
				'/config.php.bak',
				'/backup.sql',
				'/db_vvz_fakeuni.sql',
				'/pages/',
				'/composer.json'
			];
			for (const path of protectedPaths) {
				const { resp, body } = await probe(req, path, secret);
				expect(resp.status(), `${path}: muss gesperrt oder nicht vorhanden sein`).toBeGreaterThanOrEqual(400);
				expect(body, `${path}: darf keine DB-/Infrastruktur-Daten enthalten`).not.toContain(meta.dbname);
				expect(body, `${path}: darf keinen API-Code enthalten`).not.toContain(meta.fake.apiCode);
			}

			// Unauthentifizierte POSTs dürfen weder lesen noch schreiben/löschen.
			const postMarker = `${secret}_post`;
			const posts = [
				[`/admin?page=${byFile['accounts.php']}`, [['new_user', '1'], ['name', postMarker + '_user'], ['password', 'pw'], ['role', '1'], ['institut', '1']]],
				[`/admin?page=${byFile['roles.php']}`, [['neue_rolle', postMarker + '_role'], ['beschreibung', 'x'], ['page[]', String(byFile['faq.php'])]]],
				[`/admin?page=${byFile['faq.php']}`, [['create_faq', 'faq_update'], ['frage', postMarker + '_faq'], ['antwort', 'x'], ['wie_oft_gestellt', '1']]],
				[`/admin?page=${byFile['merges.php']}&table=users`, [['merge_data', '1'], ['merge_from[]', String(userId)], ['merge_to', '1']]],
				[`/admin?page=${byFile['accounts.php']}`, [['update_user', '1'], ['id', String(userId)], ['name', username], ['role', String(roleId)], ['delete', 'Löschen'], ['delete_for_sure', '1']]],
				['/submit.php', [['create_faq', 'faq_update'], ['frage', postMarker + '_faq_submit'], ['antwort', 'x'], ['wie_oft_gestellt', '1'], ['page', String(byFile['faq.php'])]]]
			];
			for (const [path, pairs] of posts) {
				const resp = await req.post(path, {
					headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
					data: formBody(pairs),
					failOnStatusCode: false,
					maxRedirects: 5
				});
				const body = await resp.text();
				expect(resp.status(), `POST ${path}: Status`).toBeLessThan(500);
				expect(body, `POST ${path}: PHP/SQL/Stack-Fehler`).not.toMatch(BAD);
				expect(body, `POST ${path}: Sentinel-Leak`).not.toContain(secret);
			}
			expect((await dbLookup('users', { username: username })).length, 'Sentinel-Benutzer wurde unauthentifiziert gelöscht').toBe(1);
			expect((await dbLookup('role', { id: roleId })).length, 'Sentinel-Rolle wurde unauthentifiziert gelöscht').toBe(1);
			expect((await dbLookup('users', { username: postMarker + '_user' })).length, 'Anonymer POST hat Benutzer angelegt').toBe(0);
			expect((await dbLookup('role', { name: postMarker + '_role' })).length, 'Anonymer POST hat Rolle angelegt').toBe(0);
			expect((await dbLookup('faq', { frage: postMarker + '_faq' })).length, 'Anonymer POST hat FAQ angelegt').toBe(0);
			expect((await dbLookup('faq', { frage: postMarker + '_faq_submit' })).length, 'Anonymer submit.php-POST hat FAQ angelegt').toBe(0);
		} finally {
			await ctx.close();
			await cleanup();
		}
	});
});
