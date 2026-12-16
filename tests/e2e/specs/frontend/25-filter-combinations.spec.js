const { test, expect } = require('../../fixtures');
const { meta, assertNoPhpFailure, dbQuery } = require('../../helpers');

const baseURL = process.env.E2E_BASE_URL || meta.baseURL || 'http://127.0.0.1/v/fakeuni/';

function eventIdsFromPage(page) {
	return page.evaluate(() => {
		const ids = new Set();
		document.querySelectorAll('h5[id^="title_vorlesung_id_"], input[name="veranstaltung[]"]').forEach((el) => {
			const m = (el.id || '').match(/title_vorlesung_id_(\d+)/) || String(el.getAttribute('value') || '').match(/^(\d+)$/);
			if (m) ids.add(Number(m[1]));
		});
		return Array.from(ids).sort((a, b) => a - b);
	});
}

test.describe('Startseiten-Filterkombinationen: automatische DB-Konsistenz', () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test('jede Veranstaltung: Einzel- und kombinierte Filter treffen exakt, falsche Werte schließen sie aus', async ({ page }) => {
		test.setTimeout(900000);
		const events = await dbQuery('SELECT * FROM veranstaltung ORDER BY id');
		expect(events.length).toBeGreaterThan(0);
		const allDozenten = await dbQuery('SELECT id FROM dozent ORDER BY id');
		const allTypes = await dbQuery('SELECT id FROM veranstaltungstyp ORDER BY id');
		const allModules = await dbQuery('SELECT id FROM modul ORDER BY id');
		const allGebaeude = await dbQuery('SELECT id FROM gebaeude ORDER BY id');
		for (const ev of events) {
			const metaRows = await dbQuery(`SELECT * FROM veranstaltung_metadaten WHERE veranstaltung_id = ${Number(ev.id)} LIMIT 1`);
			const md = metaRows[0] || {};
			const links = await dbQuery(`
				SELECT DISTINCT s.id AS stg_id, m.id AS modul_id
				FROM view_veranstaltung_nach_studiengang vs
				JOIN studiengang s ON s.id = vs.studiengang_id
				JOIN modul m ON m.id = vs.modul_id
				WHERE vs.veranstaltung_id = ${Number(ev.id)} LIMIT 1
			`);
			if (!links.length) continue;
			const stgId = Number(links[0].stg_id);
			const modulId = Number(links[0].modul_id);
			const sem = Number(ev.semester_id || meta.fake.semesterId);
			const inst = Number(ev.institut_id || meta.fake.instituteId);
			const base = `startseite?studiengang=${stgId}&semester=${sem}&institut=${inst}`;
			async function idsFor(query) {
				const resp = await page.goto(`${base}${query}`, { waitUntil: 'domcontentloaded', failOnStatusCode: false });
				await assertNoPhpFailure(page, resp);
				return eventIdsFromPage(page);
			}
			expect(await idsFor(`&vltitel=${encodeURIComponent(ev.name)}`), `vltitel findet Event #${ev.id} nicht`).toContain(Number(ev.id));
			expect(await idsFor(`&vltitel=${encodeURIComponent(ev.name.toLowerCase())}`), `vltitel lowercase findet Event #${ev.id} nicht`).toContain(Number(ev.id));
			if (ev.dozent_id) {
				expect(await idsFor(`&dozent=${Number(ev.dozent_id)}`), `dozent-Filter findet Event #${ev.id} nicht`).toContain(Number(ev.id));
				const other = allDozenten.find((d) => Number(d.id) !== Number(ev.dozent_id));
				if (other) expect(await idsFor(`&dozent=${Number(other.id)}&vltitel=${encodeURIComponent(ev.name)}`), `falscher Dozent liefert Event #${ev.id}`).not.toContain(Number(ev.id));
			}
			if (ev.veranstaltungstyp_id) {
				expect(await idsFor(`&veranstaltungstyp_id=${Number(ev.veranstaltungstyp_id)}`), `veranstaltungstyp-Filter findet Event #${ev.id} nicht`).toContain(Number(ev.id));
				const other = allTypes.find((t) => Number(t.id) !== Number(ev.veranstaltungstyp_id));
				if (other) expect(await idsFor(`&veranstaltungstyp_id=${Number(other.id)}&vltitel=${encodeURIComponent(ev.name)}`), `falscher Veranstaltungstyp liefert Event #${ev.id}`).not.toContain(Number(ev.id));
			}
			expect(await idsFor(`&modul=${Number(modulId)}`), `modul-Filter findet Event #${ev.id} nicht`).toContain(Number(ev.id));
			const otherMod = allModules.find((m) => Number(m.id) !== modulId);
			if (otherMod) expect(await idsFor(`&modul=${Number(otherMod.id)}&vltitel=${encodeURIComponent(ev.name)}`), `falsches Modul liefert Event #${ev.id}`).not.toContain(Number(ev.id));
			if (md.wochentag) {
				expect(await idsFor(`&wochentag=${encodeURIComponent(md.wochentag)}`), `wochentag-Filter findet Event #${ev.id} nicht`).toContain(Number(ev.id));
				const wrongDay = md.wochentag === 'Di' ? 'Mi' : 'Di';
				expect(await idsFor(`&wochentag=${encodeURIComponent(wrongDay)}&vltitel=${encodeURIComponent(ev.name)}`), `falscher Wochentag liefert Event #${ev.id}`).not.toContain(Number(ev.id));
			}
			if (md.stunde) {
				expect(await idsFor(`&stunde=${encodeURIComponent(md.stunde)}`), `stunde-Filter findet Event #${ev.id} nicht`).toContain(Number(ev.id));
				const wrongHour = String(Number(md.stunde) === 8 ? 7 : Number(md.stunde) + 1);
				expect(await idsFor(`&stunde=${encodeURIComponent(wrongHour)}&vltitel=${encodeURIComponent(ev.name)}`), `falsche Stunde liefert Event #${ev.id}`).not.toContain(Number(ev.id));
			}
			if (ev.gebaeude_id) {
				expect(await idsFor(`&gebaeude=${Number(ev.gebaeude_id)}`), `gebaeude-Filter findet Event #${ev.id} nicht`).toContain(Number(ev.id));
				const other = allGebaeude.find((g) => Number(g.id) !== Number(ev.gebaeude_id));
				if (other) expect(await idsFor(`&gebaeude=${Number(other.id)}&vltitel=${encodeURIComponent(ev.name)}`), `falsches Gebäude liefert Event #${ev.id}`).not.toContain(Number(ev.id));
			}
			// Alle passenden Filter gleichzeitig müssen das Event weiterhin finden.
			const combined = new URLSearchParams({ vltitel: ev.name, semester: String(sem), dozent: String(ev.dozent_id || ''), veranstaltungstyp_id: String(ev.veranstaltungstyp_id || ''), modul: String(modulId), wochentag: md.wochentag || '', stunde: md.stunde || '' });
			const combinedIds = await idsFor('&' + combined.toString());
			expect(combinedIds, `Kombinierte Filter finden Event #${ev.id} nicht`).toContain(Number(ev.id));
			// Opal-Filter darf nur Events mit OPAL-Link zeigen.
			const opalIds = await idsFor(`&opal_zwingend=1&semester=${sem}`);
			for (const id of opalIds) {
				const rows = await dbQuery(`SELECT opal_link FROM veranstaltung_metadaten WHERE veranstaltung_id = ${Number(id)} LIMIT 1`);
				expect(String((rows[0] || {}).opal_link || '').length, `OPAL-Filter liefert Event #${id} ohne OPAL-Link`).toBeGreaterThan(0);
			}
		}
	});
});
