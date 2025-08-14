import fs from 'fs-extra';
import path from 'node:path';
import { healClickByText } from './healer.js';
import { waitForIdle } from '../util/wait-for-idle.js';

export async function probeDom(page) {
	const elements = await page.evaluate(() => {
		function labelFor(el) {
			const id = el.getAttribute('id');
			if (id) {
				const lbl = document.querySelector(`label[for="${id}"]`);
				if (lbl) return lbl.textContent.trim();
			}
			if (el.closest('label')) return el.closest('label').textContent.trim();
			return null;
		}
		const nodes = Array.from(document.querySelectorAll('button, input, select, textarea, a'));
		return nodes.map(n => ({
			role: n.getAttribute('role') || (n.tagName.toLowerCase() === 'a' ? 'link' : undefined) || undefined,
			name: n.textContent && n.textContent.trim() ? n.textContent.trim() : undefined,
			label: labelFor(n),
			text: n.textContent && n.textContent.trim() ? n.textContent.trim() : undefined,
			tag: n.tagName.toLowerCase(),
			selector: (() => {
				if (n.id) return `#${n.id}`;
				if (n.name) return `${n.tagName.toLowerCase()}[name="${n.name}"]`;
				return undefined;
			})()
		}));
	});
	return elements;
}

export async function act(page, step) {
	console.log(`[QA] act: ${step.act}${step.to ? ' -> ' + step.to : ''}${step.text ? ' (' + step.text + ')' : ''}${step.label ? ' [' + step.label + ']' : ''}`);
	switch (step.act) {
		case 'navigate':
			await page.goto(step.to, { waitUntil: 'domcontentloaded' });
			await waitForIdle(page);
			break;
		case 'click': {
			// Prefer exact text/name when provided, then role
			const clickText = step.text || step.name;
			if (clickText) {
				const locator = page.getByText(clickText, { exact: true });
				if (await locator.count()) {
					await locator.first().click();
					await waitForIdle(page);
					break;
				}
				// heal when exact not found
				await healClickByText(page, clickText);
				await waitForIdle(page);
				break;
			}
			const role = step.role || 'button';
			try {
				const byRole = page.getByRole(role, step.name ? { name: step.name } : undefined);
				await byRole.first().click();
				await waitForIdle(page);
			} catch (e) {
				if (step.name) {
					try {
						const byText = page.getByText(step.name, { exact: true });
						if (await byText.count()) {
							await byText.first().click();
							await waitForIdle(page);
							break;
						}
						await healClickByText(page, step.name);
						await waitForIdle(page);
						break;
					} catch {}
				}
				throw e;
			}
			break;
		}
		case 'type': {
			// Alias: map to typeByLabel when label/value are provided
			if (step.label !== undefined) {
				await page.getByLabel(step.label, { exact: true }).fill(step.value ?? '');
				break;
			}
			throw new Error('type requires a label and value');
		}
		case 'clickByRole': {
			const role = step.role || 'button';
			const locator = page.getByRole(role, step.name ? { name: step.name } : undefined);
			try {
				await locator.first().click();
				await waitForIdle(page);
			} catch (e) {
				if (step.name) {
					// Fallback to clicking by text with heal
					const byText = page.getByText(step.name, { exact: true });
					if (await byText.count()) {
						await byText.first().click();
						await waitForIdle(page);
						break;
					}
					await healClickByText(page, step.name);
					await waitForIdle(page);
					break;
				}
				throw e;
			}
			break;
		}
		case 'clickByText': {
			const locator = page.getByText(step.text, { exact: true });
			if (await locator.count()) {
				await locator.first().click();
				await waitForIdle(page);
			} else {
				await healClickByText(page, step.text);
				await waitForIdle(page);
			}
			break;
		}
		case 'typeByLabel':
			await page.getByLabel(step.label, { exact: true }).fill(step.value ?? '');
			break;
		case 'selectByLabel':
			await page.getByLabel(step.label, { exact: true }).selectOption(step.value);
			break;
		case 'waitForIdle':
			await waitForIdle(page, step.ms);
			break;
		case 'snapshotRegion': {
			const el = await page.locator(step.selector || 'main').first();
			await el.screenshot({ path: step.path || path.join(step.outDir, `${Date.now()}-region.png`) });
			break;
		}
		default:
			throw new Error(`Unknown act: ${step.act}`);
	}
}

export async function screenshot(page, outDir, tag) {
	const file = path.join(outDir, `${tag}.png`);
	await fs.mkdirp(outDir);
	await page.screenshot({ path: file, fullPage: true });
	console.log(`[QA] saved screenshot: ${file}`);
	return file;
}

export async function pageContains(page, text, scopeSelector) {
	if (scopeSelector) {
		const locator = page.locator(scopeSelector);
		if (!(await locator.count())) return false;
		return await locator.filter({ hasText: text }).count().then(c => c > 0);
	}
	return (await page.getByText(text).count()) > 0;
} 