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
		const nodes = Array.from(document.querySelectorAll('button, input, select, textarea, a, [role="button"], [tabindex]'));
		return nodes.map(n => ({
			role: n.getAttribute('role') || (n.tagName.toLowerCase() === 'a' ? 'link' : undefined) || undefined,
			name: n.textContent && n.textContent.trim() ? n.textContent.trim() : undefined,
			label: labelFor(n),
			text: n.textContent && n.textContent.trim() ? n.textContent.trim() : undefined,
			placeholder: n.getAttribute('placeholder') || undefined,
			nameAttr: n.getAttribute('name') || undefined,
			class: n.className || undefined,
			tag: n.tagName.toLowerCase(),
			selector: (() => {
				if (n.id) return `#${n.id}`;
				if (n.getAttribute('name')) return `${n.tagName.toLowerCase()}[name="${n.getAttribute('name')}"]`;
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
		case 'open':
		case 'close':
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
				if (await byRole.count()) {
					await byRole.first().click();
					await waitForIdle(page);
					break;
				}
				// Fallback: primary-ish clickable, then any button-like element
				const primary = page.locator('button, [role="button"], a, [tabindex]')
					.filter({ hasText: /confirm|continue|ok|submit|next|pay|sign in|open modal|×|close/i });
				if (await primary.count()) {
					await primary.first().click();
					await waitForIdle(page);
					break;
				}
				const any = page.locator('button, [role="button"], a, [tabindex]');
				if (await any.count()) {
					await any.first().click();
					await waitForIdle(page);
					break;
				}
				throw new Error('No clickable element found');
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
		case 'clickSelector': {
			const locator = page.locator(step.selector);
			await locator.first().click();
			await waitForIdle(page);
			break;
		}
		case 'clickNth': {
			const selector = step.selector || 'button, [role="button"], a, [tabindex]';
			const n = typeof step.n === 'number' ? step.n : 0;
			await page.locator(selector).nth(n).click();
			await waitForIdle(page);
			break;
		}
		case 'check':
		case 'uncheck':
		case 'toggleCheckbox': {
			const desired = step.act === 'uncheck' ? false : step.act === 'check' ? true : undefined;
			const targetName = step.label || step.text || step.name;
			// 1) Prefer by label
			if (targetName) {
				const byLabel = page.getByLabel(targetName, { exact: false });
				if (await byLabel.count()) {
					if (desired === undefined) {
						await byLabel.first().click();
					} else {
						await byLabel.first().setChecked(desired);
					}
					await waitForIdle(page);
					break;
				}
				const byRole = page.getByRole('checkbox', { name: new RegExp(targetName, 'i') });
				if (await byRole.count()) {
					if (desired === undefined) {
						await byRole.first().click();
					} else {
						await byRole.first().setChecked(desired);
					}
					await waitForIdle(page);
					break;
				}
			}
			// 2) Fallback to first checkbox
			const anyCb = page.locator('input[type="checkbox"]');
			if (await anyCb.count()) {
				if (desired === undefined) {
					await anyCb.first().click();
				} else {
					await anyCb.first().setChecked(desired);
				}
				await waitForIdle(page);
				break;
			}
			throw new Error('No checkbox found to ' + step.act);
		}
		case 'type': {
			// Alias: prefer label, then placeholder, selector, name, class with fallbacks
			if (step.label !== undefined) {
				await page.getByLabel(step.label, { exact: false }).first().fill(step.value ?? '');
				break;
			}
			if (step.placeholder !== undefined) {
				const byPh = page.getByPlaceholder(step.placeholder, { exact: false });
				if (await byPh.count()) { await byPh.first().fill(step.value ?? ''); break; }
				// fallback: try by label using same text (capitalization differences)
				const byLbl = page.getByLabel(step.placeholder, { exact: false });
				if (await byLbl.count()) { await byLbl.first().fill(step.value ?? ''); break; }
				// fallback: role textbox by accessible name
				const byRole = page.getByRole('textbox', { name: new RegExp(step.placeholder, 'i') });
				if (await byRole.count()) { await byRole.first().fill(step.value ?? ''); break; }
			}
			if (step.selector !== undefined) {
				await page.locator(step.selector).first().fill(step.value ?? '');
				break;
			}
			if (step.name !== undefined) {
				await page.locator(`[name="${step.name}"]`).first().fill(step.value ?? '');
				break;
			}
			if (step.class !== undefined) {
				const cls = (step.class || '').trim();
				await page.locator(`.${cls.split(' ').join('.')}`).first().fill(step.value ?? '');
				break;
			}
			throw new Error('type requires a label, placeholder, selector, name, or class plus value');
		}
		case 'typeByLabel':
			await page.getByLabel(step.label, { exact: false }).first().fill(step.value ?? '');
			break;
		case 'typeByPlaceholder': {
			const byPh = page.getByPlaceholder(step.placeholder, { exact: false });
			if (await byPh.count()) { await byPh.first().fill(step.value ?? ''); break; }
			const byLbl = page.getByLabel(step.placeholder, { exact: false });
			if (await byLbl.count()) { await byLbl.first().fill(step.value ?? ''); break; }
			const byRole = page.getByRole('textbox', { name: new RegExp(step.placeholder, 'i') });
			if (await byRole.count()) { await byRole.first().fill(step.value ?? ''); break; }
			throw new Error('typeByPlaceholder could not find a matching field');
		}
		case 'typeBySelector':
			await page.locator(step.selector).first().fill(step.value ?? '');
			break;
		case 'typeByName':
			await page.locator(`[name="${step.name}"]`).first().fill(step.value ?? '');
			break;
		case 'typeByClass': {
			const cls = (step.class || '').trim();
			if (!cls) throw new Error('typeByClass requires class');
			await page.locator(`.${cls.split(' ').join('.')}`).first().fill(step.value ?? '');
			break;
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
			if (!step.text || typeof step.text !== 'string' || !step.text.trim()) {
				// Fallback: click first visible primary-ish button, else first button
				const primary = page.locator('button, [role="button"]').filter({ hasText: /confirm|continue|ok|submit|next|pay|sign in/i });
				if (await primary.count()) {
					await primary.first().click();
					await waitForIdle(page);
					break;
				}
				const anyBtn = page.locator('button, [role="button"]');
				if (await anyBtn.count()) {
					await anyBtn.first().click();
					await waitForIdle(page);
					break;
				}
				throw new Error('clickByText requires text when no clickable buttons are present');
			}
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