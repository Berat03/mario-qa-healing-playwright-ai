export async function waitForIdle(page, ms = 250) {
	try {
		await page.waitForLoadState('networkidle', { timeout: 5000 });
	} catch {}
	await page.waitForTimeout(ms);
} 