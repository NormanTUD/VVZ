import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const root = path.resolve(new URL('../..', import.meta.url).pathname);
process.chdir(root);
const issues = [];

let tracked = [];
try {
	tracked = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean);
} catch (e) {
	const walk = (dir) => {
		for (const name of fs.readdirSync(dir)) {
			if (['.git', 'node_modules', 'e2e-artifacts', 'vendor'].includes(name)) continue;
			const full = path.join(dir, name);
			const st = fs.statSync(full);
			if (st.isDirectory()) walk(full);
			else tracked.push(path.relative(root, full).replace(/\\/g, '/'));
		}
	};
	walk(root);
}

const skip = /^(?:e2e-artifacts|vendor|Classes|\.git)\//;
const skipPath = /(?:^|\/)(?:node_modules|e2e-artifacts|vendor|Classes|\.git)\//;
for (const rel of tracked) {
	if (skip.test(rel) || skipPath.test(rel)) continue;
	let content;
	try { content = fs.readFileSync(rel, 'utf8'); } catch (e) { continue; }
	if (/^(?:<{7}|={7}|>{7})(?: |$)/m.test(content)) issues.push(`${rel}: Merge-Konfliktmarker gefunden`);
	if (/\.php$/i.test(rel) && !rel.startsWith('tests/')) {
		const dbg = content.match(/\b(?:var_dump|dd|xdebug_break)\s*\(/);
		if (dbg) issues.push(`${rel}: Debug-Aufruf ${dbg[0].trim()} gefunden`);
		const direct = content.match(/\b(?:eval|unserialize|shell_exec|system|exec|passthru|popen|proc_open)\s*\(\s*\$_(?:GET|POST|REQUEST|COOKIE)/i);
		if (direct) issues.push(`${rel}: Superglobal direkt in ${direct[0].trim()} gefunden`);
	}
	if (/\.json$/i.test(rel) && !rel.startsWith('tests/e2e/generated/')) {
		try { JSON.parse(content); } catch (e) { issues.push(`${rel}: ungültiges JSON (${e.message})`); }
	}
	if (/\.php$/i.test(rel) && content.includes('\uFFFD')) issues.push(`${rel}: Ersatzzeichen/Encoding-Schaden gefunden`);
}
if (issues.length) {
	console.error(`[quality] ${issues.length} Problem(e) gefunden:`);
	for (const i of issues) console.error(' - ' + i);
	process.exit(1);
}
console.log(`[quality] Statische Code-Quality-Prüfung OK (${tracked.length} Dateien geprüft)`);
