import { chromium } from 'playwright';

export async function launchExecutor({ outDir }) {
	const browser = await chromium.launch({ headless: true });
	const context = await browser.newContext({
		viewport: { width: 1280, height: 800 },
		timezoneId: 'UTC',
		locale: 'en-US'
	});
	const page = await context.newPage();

	page.on('console', msg => {
		const type = msg.type();
		const text = msg.text();
		if (type === 'error') console.error('[browser]', text);
		else if (type === 'warning') console.warn('[browser]', text);
		else console.log('[browser]', text);
	});

	context.on('request', req => {
		// For future: network capture
	});

	async function close() {
		await context.close();
		await browser.close();
	}

	return { browser, context, page, close };
} 