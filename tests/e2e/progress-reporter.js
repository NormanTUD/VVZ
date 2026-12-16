const fs = require('fs');
const path = require('path');

class ProgressReporter {
	constructor(options = {}) {
		this.file = options.file || process.env.E2E_PROGRESS_FILE || path.resolve(__dirname, '../../e2e-artifacts/progress.json');
		this.total = 0;
		this.completed = 0;
		this.current = null;
		this.startedAt = new Date().toISOString();
		this.startedMs = Date.now();
		this.last = null;
		this.status = 'starting';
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
		this.total = suite.allTests().length;
		this.status = 'running';
		this.write();
	}
	onTestBegin(test, result) {
		this.current = test.title;
		this.write();
	}
	onTestEnd(test, result) {
		this.completed++;
		this.last = { title: test.title, status: result.status, duration: result.duration };
		this.current = null;
		this.write();
	}
	onEnd(result) {
		this.status = result && result.status ? result.status : 'finished';
		this.current = null;
		this.write({ done: true });
	}
}

module.exports = ProgressReporter;
