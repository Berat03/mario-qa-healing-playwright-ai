export async function healClickByText(page, text) {
	const candidates = page.getByText(text, { exact: false });
	const count = await candidates.count();
	if (count > 0) {
		await candidates.first().click();
		return;
	}
	throw new Error(`clickByText failed for text: ${text}`);
} 