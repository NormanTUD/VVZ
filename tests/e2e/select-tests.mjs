import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
	const m = a.match(/^--([^=]+)=(.*)$/);
	return m ? [m[1], m[2]] : [a.replace(/^--/, ''), '1'];
}));

function walkSpecs(dir, out = []) {
	if (!fs.existsSync(dir)) return out;
	for (const name of fs.readdirSync(dir).sort()) {
		const full = path.join(dir, name);
		const st = fs.statSync(full);
		if (st.isDirectory()) walkSpecs(full, out);
		else if (name.endsWith('.spec.js')) out.push(full);
	}
	return out;
}

const specFiles = walkSpecs(path.join(__dirname, 'specs'))
	.map((f) => path.relative(__dirname, f).replace(/\\/g, '/'))
	.sort();
const specContents = new Map();
for (const rel of specFiles) {
	try { specContents.set(rel, fs.readFileSync(path.join(__dirname, rel), 'utf8')); } catch (e) { specContents.set(rel, ''); }
}

const changedFile = args.files || process.env.E2E_CHANGED_FILES_FILE || '';
let changed = [];
if (changedFile && fs.existsSync(changedFile)) {
	changed = fs.readFileSync(changedFile, 'utf8').split(/\r?\n/).map((x) => x.trim().replace(/\\/g, '/')).filter(Boolean);
} else if (args['changed-files']) {
	changed = String(args['changed-files']).split(',').map((x) => x.trim().replace(/\\/g, '/')).filter(Boolean);
}
changed = Array.from(new Set(changed));
if (!changed.length) {
	console.error('[Changed] Keine geänderten Dateien gefunden.');
	process.exit(0);
}

const ALL_TRIGGER_RE = [
	/^functions\.php$/,
	/^startseite_functions\.php$/,
	/^config\.php$/,
	/^mysql\.php$/,
	/^kundenkram\.php$/,
	/^header\.php$/,
	/^footer\.php$/,
	/^selftest\.php$/,
	/^sql_datenbanken\.php$/,
	/^initialdatensatz\.php$/,
	/^startseite\.php$/,
	/^admin\.php$/,
	/^share_helpers\.php$/,
	/^mein_tag_helpers\.php$/,
	/^ical_helpers\.php$/,
	/^ical_functions\.php$/,
	/^usability_helpers\.php$/,
	/^\.htaccess$/,
	/^data\//,
	/^js\//,
	/^css\//,
	/^tests\/e2e\/(?:helpers\.js|fixtures\.js|global-setup\.js|playwright\.config\.js|seed_fake_uni\.php|run-docker\.sh|docker-entrypoint\.sh|progress-reporter\.js|control-server\.mjs|vnc-control\.html|vnc-background\.html|select-tests\.mjs|spec-groups\.json|test-stats\.mjs|package\.json|Dockerfile)$/,
	/^tests\/coverage\//
];
const PUBLIC_ROOT_RE = /^(faq|docs|kontakt|impressum|zeitraster|api|search|ical|event_file|pruefungsnummer_info|print_graph|logo)\.php$/;
const SMOKE_SPEC = 'specs/backend/28-changed-scope-smoke.spec.js';

function allSpecs() {
	return specFiles.slice();
}
function addReferencing(token, selected) {
	for (const [rel, content] of specContents) {
		if (rel === SMOKE_SPEC) continue;
		if (content.includes(token)) selected.add(rel);
	}
}
function addReferencingAlias(alias, selected) {
	const esc = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const rx = new RegExp(`['"\`=/]${esc}['"\`?#/&)]`, 'i');
	for (const [rel, content] of specContents) {
		if (rel === SMOKE_SPEC) continue;
		if (rx.test(content)) selected.add(rel);
	}
}

const selected = new Set();
let selectAll = false;
let needsSmoke = false;

for (const file of changed) {
	if (!file) continue;
	const normalized = file.replace(/^\.\//, '');
	if (ALL_TRIGGER_RE.some((rx) => rx.test(normalized))) {
		selectAll = true;
		break;
	}
	if (normalized.startsWith('tests/e2e/specs/') && normalized.endsWith('.spec.js')) {
		const rel = normalized.slice('tests/e2e/'.length);
		if (specFiles.includes(rel)) selected.add(rel);
		continue;
	}
	if (normalized.startsWith('pages/') && normalized.endsWith('.php')) {
		const base = path.basename(normalized);
		addReferencing(base, selected);
		needsSmoke = true;
		continue;
	}
	if (/^[^/]+\.php$/.test(normalized)) {
		addReferencing(normalized, selected);
		if (PUBLIC_ROOT_RE.test(normalized)) needsSmoke = true;
		// Alias-Referenzen (z.B. "faq" statt "faq.php") nur für die wichtigsten öffentlichen Seiten.
		if (/^(faq|docs|kontakt|impressum|zeitraster|api)\.php$/.test(normalized)) {
			addReferencingAlias(normalized.replace(/\.php$/, ''), selected);
		}
		continue;
	}
	if (/\.(?:png|jpe?g|gif|svg|ico|woff2?|ttf|pdf)$/i.test(normalized)) {
		continue;
	}
	// Unbekannte Datei in tests/e2e/ oder app-nahe Datei: konservativ alles testen.
	if (normalized.startsWith('tests/') || /\.(?:php|sh|sql)$/i.test(normalized)) {
		selectAll = true;
		break;
	}
}

if (selectAll) {
	for (const rel of allSpecs()) selected.add(rel);
} else if (needsSmoke && specFiles.includes(SMOKE_SPEC)) {
	selected.add(SMOKE_SPEC);
}

const result = Array.from(selected).sort();
console.error(`[Changed] ${changed.length} geänderte Datei(en) → ${result.length} relevante Spec(s)${selectAll ? ' (alle, wegen gemeinsamer Datei)' : ''}`);
for (const rel of result) console.error(`[Changed]   - ${rel}`);
process.stdout.write(result.join('\n') + (result.length ? '\n' : ''));
