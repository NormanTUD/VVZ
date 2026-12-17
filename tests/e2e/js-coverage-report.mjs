import fs from 'fs';
import path from 'path';

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
	const m = a.match(/^--([^=]+)=(.*)$/);
	return m ? [m[1], m[2]] : [a.replace(/^--/, ''), '1'];
}));
const dir = args.dir || 'e2e-artifacts/js-coverage';
const summaryFile = args.summary || path.join(path.dirname(dir), 'js-coverage-summary.md');
const jsonFile = args.json || path.join(path.dirname(dir), 'js-coverage.json');

// Third-party/default libraries and test-only helpers are not part of the
// application's own coverage. Keep this list explicit so own files that
// happen to live in data/ or js/ are still measured.
const excludedJsFiles = new Set([
	'data/Chart.bundle.js',
	'data/MathJax.js',
	'data/bootstrap-tour-standalone.js',
	'data/clippy.js',
	'data/clippy.min.js',
	'data/color-hash.js',
	'data/f87f2e7625.js',
	'data/jquery-3.6.1.min.js',
	'data/jquery-ui-timepicker-addon.js',
	'data/jquery-ui.js',
	'data/jquery.metadata.js',
	'data/jquery.tablesorter.js',
	'data/jscolor.js',
	'data/loader.js',
	'data/mathjaxlocal.js',
	'data/merlin.js',
	'data/select2.min.js',
	'data/sweetalert2.all.min.js',
	'data/toastr.js',
	'data/toastr.min.js',
	'data/utils.js',
	'js/all.js',
	'js/v4-shims.js',
	'js/v4-shims.min.js',
	'js/conflict-detection.js',
	'js/conflict-detection.min.js',
	// Test infrastructure, not shipped application behavior.
	'data/e2e_test_mode.js',
]);
function isExcludedJs(file) {
	return excludedJsFiles.has(file);
}

const files = new Map();
function collectRanges(fns, out) {
	for (const fn of fns || []) {
		for (const r of fn.ranges || []) out.push(r);
		if (fn.children && fn.children.length) collectRanges(fn.children, out);
	}
}
// V8 ranges are nested: the innermost active range determines whether a byte
// was executed. A flat union of positive ranges would wrongly count uncovered
// holes inside executed functions as covered.
function coveredRanges(entry) {
	const len = String(entry.source || '').length;
	const ranges = [];
	collectRanges(entry.functions, ranges);
	const points = new Map();
	for (const r of ranges) {
		const st = Math.max(0, Math.min(len, Number(r.startOffset ?? r.start ?? 0)));
		const en = Math.max(0, Math.min(len, Number(r.endOffset ?? r.end ?? 0)));
		if (en <= st) continue;
		const range = { start: st, end: en, count: Number(r.count) || 0 };
		if (!points.has(st)) points.set(st, { add: [], remove: [] });
		if (!points.has(en)) points.set(en, { add: [], remove: [] });
		points.get(st).add.push(range);
		points.get(en).remove.push(range);
	}
	const xs = [...points.keys()].sort((a, b) => a - b);
	const active = new Set();
	const covered = [];
	for (let i = 0; i < xs.length; i++) {
		const x = xs[i];
		const ev = points.get(x);
		for (const r of ev.remove) active.delete(r);
		for (const r of ev.add) active.add(r);
		if (i === xs.length - 1) break;
		const nx = xs[i + 1];
		if (nx <= x || !active.size) continue;
		let best = null;
		for (const r of active) {
			if (!best || (r.end - r.start) < (best.end - best.start)) best = r;
		}
		if (best && best.count > 0) {
			if (covered.length && covered[covered.length - 1][1] >= x) covered[covered.length - 1][1] = nx;
			else covered.push([x, nx]);
		}
	}
	return covered;
}
if (fs.existsSync(dir)) {
	for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
		let data;
		try { data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (e) { continue; }
		for (const entry of data.entries || []) {
			let url;
			try { url = new URL(entry.url); } catch (e) { continue; }
			let p = decodeURIComponent(url.pathname).replace(/^\/+/, '');
			// The E2E site is mounted under /v/<urlname>/; normalize it to the
			// repository-relative asset path before matching first-party files.
			p = p.replace(/^v\/[^/]+\//, '');
			if (!(p.startsWith('js/') || p.startsWith('data/'))) continue;
			if (isExcludedJs(p)) continue;
			if (!files.has(p)) files.set(p, { source: entry.source || '', ranges: [] });
			const rec = files.get(p);
			if (!rec.source && entry.source) rec.source = entry.source;
			for (const [start, end] of coveredRanges(entry)) rec.ranges.push({ start, end });
		}
	}
}
let totalBytes = 0;
let coveredBytes = 0;
const rows = [];
for (const [file, rec] of [...files.entries()].sort()) {
	const len = Buffer.byteLength(rec.source, 'utf8');
	const merged = [];
	for (const r of rec.ranges.sort((a, b) => a.start - b.start || a.end - b.end)) {
		if (r.end <= r.start) continue;
		if (!merged.length || r.start > merged[merged.length - 1].end) merged.push({ start: r.start, end: r.end });
		else merged[merged.length - 1].end = Math.max(merged[merged.length - 1].end, r.end);
	}
	const covered = Math.min(len, merged.reduce((s, r) => s + (Math.min(r.end, len) - Math.min(Math.max(r.start, 0), len)), 0));
	totalBytes += len;
	coveredBytes += covered;
	rows.push({ file, total: len, covered, percent: len ? (100 * covered / len) : 100 });
}
const overall = totalBytes ? (100 * coveredBytes / totalBytes) : 0;
const summary = [
	'', '## Browser JS coverage (Playwright)', '',
	`**Overall first-party JS coverage: ${overall.toFixed(1)}%** (${coveredBytes} of ${totalBytes} bytes in ${rows.length} files)`, '',
	'| File | Coverage | Covered / Total |', '|---|---:|---:|',
	...rows.map((r) => `| \`${r.file}\` | ${r.percent.toFixed(1)}% | ${r.covered} / ${r.total} |`),
	''
].join('\n');
fs.mkdirSync(path.dirname(summaryFile), { recursive: true });
fs.writeFileSync(summaryFile, summary);
fs.writeFileSync(jsonFile, JSON.stringify({ overall, totalBytes, coveredBytes, files: rows }, null, 2));
console.log(summary);
