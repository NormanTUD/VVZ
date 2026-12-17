import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const node = process.execPath;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vvz-quality-'));
let failures = 0;
function ok(condition, message) {
	if (condition) console.log(`[quality-smoke] OK: ${message}`);
	else { console.error(`[quality-smoke] FAIL: ${message}`); failures++; }
}
try {
	// 1) Coverage report: nested uncovered hole must count correctly (not 100%, not 0%).
	const covDir = path.join(tmp, 'cov');
	fs.mkdirSync(covDir, { recursive: true });
	fs.writeFileSync(path.join(covDir, 't.json'), JSON.stringify({
		entries: [{
			url: 'http://127.0.0.1/v/fakeuni/data/demo.js',
			source: '0123456789',
			functions: [{ ranges: [{ startOffset: 0, endOffset: 10, count: 1 }, { startOffset: 2, endOffset: 4, count: 0 }] }]
		}, {
			url: 'http://127.0.0.1/v/fakeuni/data/jquery-ui.js',
			source: '0123456789',
			functions: [{ ranges: [{ startOffset: 0, endOffset: 10, count: 1 }] }]
		}]
	}));
	const outJson = path.join(tmp, 'cov.json');
	const outMd = path.join(tmp, 'cov.md');
	execFileSync(node, [path.join(root, 'tests/e2e/js-coverage-report.mjs'), `--dir=${covDir}`, `--json=${outJson}`, `--summary=${outMd}`], { stdio: 'pipe' });
	const cov = JSON.parse(fs.readFileSync(outJson, 'utf8'));
	ok(Number(cov.coveredBytes) === 8 && Number(cov.totalBytes) === 10, 'Coverage-Report zählt V8-Holes korrekt (8/10)');
	ok(String(fs.readFileSync(outMd, 'utf8')).includes('80.0%'), 'Coverage-Summary zeigt 80.0%');
	ok(cov.files.length === 1 && cov.files[0].file === 'data/demo.js', 'Third-Party-JS ist aus der Coverage ausgeschlossen');

	// 2) Change-aware test selection.
	const changedAll = path.join(tmp, 'changed-all.txt');
	fs.writeFileSync(changedAll, 'functions.php\n');
	const allOut = execFileSync(node, [path.join(root, 'tests/e2e/select-tests.mjs'), `--files=${changedAll}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
	ok(allOut.split(/\r?\n/).filter(Boolean).length > 10, 'functions.php selektiert alle Specs');
	const changedPage = path.join(tmp, 'changed-page.txt');
	fs.writeFileSync(changedPage, 'pages/gebaeude.php\n');
	const pageOut = execFileSync(node, [path.join(root, 'tests/e2e/select-tests.mjs'), `--files=${changedPage}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
	ok(pageOut.includes('specs/backend/28-changed-scope-smoke.spec.js'), 'Seitenänderung selektiert Changed-Scope-Smoke');
	ok(!pageOut.includes('specs/frontend/99-startpage-extensive.spec.js'), 'Seitenänderung selektiert nicht unnötig alle Frontend-Specs');
	const changedSpec = path.join(tmp, 'changed-spec.txt');
	fs.writeFileSync(changedSpec, 'tests/e2e/specs/backend/22-search-completeness.spec.js\n');
	const specOut = execFileSync(node, [path.join(root, 'tests/e2e/select-tests.mjs'), `--files=${changedSpec}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
	ok(specOut.trim() === 'specs/backend/22-search-completeness.spec.js', 'Spec-Änderung selektiert genau diese Spec');
} finally {
	try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
}
if (failures) process.exit(1);
console.log('[quality-smoke] Tooling-Smoke OK');
