const { defineConfig } = require('@playwright/test');

const scope = process.env.E2E_SCOPE || 'all';
const testMatch = scope === 'backend' ? 'backend/**/*.spec.js' : scope === 'frontend' ? 'frontend/**/*.spec.js' : ['backend/**/*.spec.js', 'frontend/**/*.spec.js'];

const progressReporter = require.resolve('./progress-reporter.js');

module.exports = defineConfig({
	testDir: './specs',
	testMatch,
	timeout: 90 * 1000,
	expect: { timeout: 10 * 1000 },
	fullyParallel: false,
	workers: 1,
	retries: 0,
	maxFailures: process.env.E2E_KEEP_GOING === '1' ? 0 : 1,
	globalSetup: require.resolve('./global-setup.js'),
	reporter: [
		['list'],
		[progressReporter, { file: process.env.E2E_PROGRESS_FILE || '' }],
		['html', { outputFolder: process.env.E2E_HTML_REPORT || 'playwright-report', open: 'never' }],
		['json', { outputFile: process.env.E2E_JSON_REPORT || 'playwright-report.json' }]
	],
	outputDir: process.env.E2E_OUTPUT_DIR || 'playwright-artifacts',
	use: {
		baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1/v/fakeuni/',
		headless: process.env.E2E_HEADED !== '1',
		launchOptions: {
			slowMo: Number(process.env.E2E_SLOW_MO || (process.env.E2E_HEADED === '1' ? 15 : 0)),
			args: [
				'--no-sandbox',
				'--disable-setuid-sandbox',
				'--disable-dev-shm-usage',
				...(process.env.E2E_HEADED === '1' ? [
					'--window-position=0,0',
					'--window-size=1440,1000',
					'--start-maximized',
					'--ozone-platform=x11',
					'--disable-gpu',
					'--disable-gpu-compositing',
					'--disable-accelerated-2d-canvas',
					'--disable-session-crashed-bubble',
					'--no-first-run',
					'--no-default-browser-check'
				] : [])
			]
		},
		viewport: { width: 1440, height: 1000 },
		storageState: 'generated/auth.json',
		ignoreHTTPSErrors: true,
		actionTimeout: 15000,
		navigationTimeout: 30000,
		trace: process.env.E2E_TRACE === '1' ? 'retain-on-failure' : 'off',
		screenshot: 'only-on-failure',
		video: process.env.E2E_VIDEO === '1' ? 'retain-on-failure' : 'off'
	}
});
