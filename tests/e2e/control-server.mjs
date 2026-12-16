import http from 'http';
import fs from 'fs';
import { fileURLToPath } from 'url';

const PORT = Number(process.env.E2E_CONTROL_PORT || 6081);
const PROGRESS_FILE = process.env.E2E_PROGRESS_FILE || '/var/www/html/e2e-artifacts/progress.json';
const LIVE_PROGRESS_FILE = process.env.E2E_LIVE_PROGRESS_FILE || '/var/www/html/e2e-artifacts/live-progress.json';
const PID_FILE = '/tmp/vvz-e2e-runner.pid';
const PAUSE_FILE = '/tmp/vvz-e2e-paused';
const FINISH_FILE = '/tmp/vvz-e2e-finish';
const KEEP_OPEN = process.env.E2E_KEEP_OPEN === '1';
const BACKGROUND_FILE = fileURLToPath(new URL('./vnc-background.html', import.meta.url));
let stoppedPid = null;

function cors(res) {
	res.setHeader('Access-Control-Allow-Origin', '*');
	res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
	res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}
function json(res, status, data) {
	cors(res);
	res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
	res.end(JSON.stringify(data));
}
function readProgress() {
	try { return JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf8')); } catch (e) { return null; }
}
function readLiveProgress() {
	try { return JSON.parse(fs.readFileSync(LIVE_PROGRESS_FILE, 'utf8')); } catch (e) { return null; }
}
function stateData(extra = {}) {
	const progress = readProgress();
	if (progress && progress.currentStartedAt) {
		const started = Date.parse(progress.currentStartedAt);
		if (Number.isFinite(started)) {
			progress.currentElapsedMs = Math.max(Number(progress.currentElapsedMs || 0), Math.max(0, Date.now() - started));
		}
	}
	const live = readLiveProgress();
	if (live && live.startedAt) {
		const started = Date.parse(live.startedAt);
		if (Number.isFinite(started)) live.elapsedMs = Math.max(Number(live.elapsedMs || 0), Math.max(0, Date.now() - started));
	}
	return {
		serverTime: new Date().toISOString(),
		paused: isPaused(),
		keepOpen: KEEP_OPEN,
		finished: fs.existsSync(FINISH_FILE),
		progress,
		live,
		...extra
	};
}
function readPid() {
	try { const p = Number(fs.readFileSync(PID_FILE, 'utf8').trim()); return Number.isFinite(p) && p > 0 ? p : null; } catch (e) { return null; }
}
function stopGroup(pid) {
	if (!pid) return;
	try {
		if (stoppedPid !== pid) {
			process.kill(-pid, 'SIGSTOP');
			stoppedPid = pid;
			console.log(`[control] Tests pausiert (PGID ${pid})`);
		}
	} catch (e) {
		try { process.kill(pid, 'SIGSTOP'); stoppedPid = pid; } catch (e2) {}
	}
}
function continueGroup() {
	if (!stoppedPid) return;
	try { process.kill(-stoppedPid, 'SIGCONT'); } catch (e) { try { process.kill(stoppedPid, 'SIGCONT'); } catch (e2) {} }
	console.log(`[control] Tests fortgesetzt (PGID ${stoppedPid})`);
	stoppedPid = null;
}
function isPaused() {
	return fs.existsSync(PAUSE_FILE);
}
function tick() {
	const pid = readPid();
	if (isPaused()) stopGroup(pid);
	else if (stoppedPid) continueGroup();
}
setInterval(tick, 300);

const server = http.createServer((req, res) => {
	const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
	if (req.method === 'OPTIONS') { cors(res); res.writeHead(204); res.end(); return; }
	if (url.pathname === '/state' && req.method === 'GET') {
		json(res, 200, stateData());
		return;
	}
	if (url.pathname === '/background' && req.method === 'GET') {
		try {
			const html = fs.readFileSync(BACKGROUND_FILE, 'utf8');
			res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
			res.end(html);
		} catch (e) {
			res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
			res.end('Background page missing');
		}
		return;
	}
	if (url.pathname === '/finish' && req.method === 'POST') {
		try { fs.writeFileSync(FINISH_FILE, new Date().toISOString()); } catch (e) {}
		try { if (stoppedPid) continueGroup(); } catch (e) {}
		json(res, 200, stateData({ paused: false, finished: true }));
		return;
	}
	if (url.pathname === '/pause' && (req.method === 'POST' || req.method === 'GET')) {
		try { fs.writeFileSync(PAUSE_FILE, new Date().toISOString()); } catch (e) {}
		tick();
		json(res, 200, stateData({ paused: true }));
		return;
	}
	if (url.pathname === '/resume' && (req.method === 'POST' || req.method === 'GET')) {
		try { if (fs.existsSync(PAUSE_FILE)) fs.unlinkSync(PAUSE_FILE); } catch (e) {}
		tick();
		json(res, 200, stateData({ paused: false }));
		return;
	}
	json(res, 404, { error: 'not found' });
});
server.listen(PORT, '0.0.0.0', () => {
	console.log(`[control] Server läuft auf Port ${PORT}`);
});
