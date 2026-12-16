const fs = require('fs');
const path = require('path');

class ProgressReporter {

	writeResume(test, status = 'running') {
		if (!test) return;
		let specFile = '';
		try {
			specFile = path.relative(path.resolve(__dirname, 'specs'), path.resolve(test.location.file)).replace(/\\/g, '/');
		} catch (e) {
			specFile = String(test.location && test.location.file ? test.location.file : '');
		}
		const titlePath = typeof test.titlePath === 'function' ? test.titlePath() : [];
		const payload = {
			time: new Date().toISOString(),
			scope: process.env.E2E_SCOPE || 'all',
			specFile,
			title: String(test.title || ''),
			titlePath: Array.isArray(titlePath) ? titlePath : [],
			line: test.location && test.location.line ? Number(test.location.line) : '',
			url: '',
			pageTitle: '',
			status
		};
		for (const target of [this.resumeFile, this.resumeFailureFile]) {
			try {
				fs.mkdirSync(path.dirname(target), { recursive: true });
				const tmp = target + '.tmp.' + process.pid;
				fs.writeFileSync(tmp, JSON.stringify(payload, null, 2));
				fs.renameSync(tmp, target);
			} catch (e) {}
		}
	}
	constructor(options = {}) {
		this.file = options.file || process.env.E2E_PROGRESS_FILE || path.resolve(__dirname, '../../e2e-artifacts/progress.json');
		this.total = 0;
		this.completed = 0;
		this.current = null;
		this.startedAt = new Date().toISOString();
		this.startedMs = Date.now();
		this.last = null;
		this.status = 'starting';
		this.tests = [];
		this.currentIndex = -1;
		this.resumeFile = process.env.E2E_RESUME_STATE_FILE || path.join(path.dirname(this.file), 'last-failed-test.json');
		this.resumeFailureFile = path.join(path.dirname(this.file), 'failure-screenshots', 'last-failed-test.json');
	}
	write(extra = {}) {
		const now = Date.now();
		const elapsedMs = Math.max(0, now - this.startedMs);
		const remaining = Math.max(0, this.total - this.completed);
		const averageMs = this.completed > 0 ? elapsedMs / this.completed : 0;
		const etaMs = this.completed > 0 && remaining > 0 && this.total > 0 ? Math.round(averageMs * remaining) : null;
		const data = {
			startedAt: this.startedAt,
			updatedAt: new Date().toISOString(),
			total: this.total,
			completed: this.completed,
			remaining,
			elapsedMs,
			averageMs: Math.round(averageMs),
			etaMs,
			etaSeconds: etaMs !== null ? Math.round(etaMs / 1000) : null,
			current: this.current,
			last: this.last,
			status: this.status,
			...extra
		};
		try {
			fs.mkdirSync(path.dirname(this.file), { recursive: true });
			fs.writeFileSync(this.file, JSON.stringify(data, null, 2));
		} catch (e) {}
	}
	onBegin(config, suite) {
		this.tests = suite.allTests();
		this.total = this.tests.length;
		this.status = 'running';
		this.write();
	}
	onTestBegin(test, result) {
		this.current = test.title;
		this.currentIndex = this.tests.indexOf(test);
		if (this.currentIndex < 0) this.currentIndex = this.tests.findIndex((t) => t && t.location && test && test.location && t.location.file === test.location.file && t.title === test.title);
		this.writeResume(test, 'running');
		this.write();
	}
	onTestEnd(test, result) {
		this.completed++;
		this.last = { title: test.title, status: result.status, duration: result.duration };
		this.current = null;
		if (result.status === 'passed' || result.status === 'skipped') {
			const next = this.currentIndex >= 0 ? this.tests[this.currentIndex + 1] : null;
			if (next) this.writeResume(next, 'pending');
		}
		this.write();
	}
	onEnd(result) {
		this.status = result && result.status ? result.status : 'finished';
		this.current = null;
		this.write({ done: true });
	}
}

module.exports = ProgressReporter;
