import fs from 'fs-extra';
import path from 'node:path';
import { healClickByText } from './healer.js';
import { waitForIdle } from '../util/wait-for-idle.js';
import { clickIntent } from './intent.js';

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
		function isVisible(el) {
			const cs = getComputedStyle(el);
			const rect = el.getBoundingClientRect();
			return cs.visibility !== 'hidden' && cs.display !== 'none' && rect.width > 0 && rect.height > 0;
		}
		const nodes = Array.from(document.querySelectorAll('button, a, input, select, textarea, [role="button"], [role="link"], [role="menuitem"], [role="tab"], [role="switch"], [tabindex]'));
		return nodes.map(n => {
			const tag = n.tagName.toLowerCase();
			const id = n.id || undefined;
			const nameAttr = n.getAttribute('name') || undefined;
			const role = n.getAttribute('role') || (tag === 'a' ? 'link' : undefined) || undefined;
			const text = n.textContent && n.textContent.trim() ? n.textContent.trim() : undefined;
			const ariaLabel = n.getAttribute('aria-label') || undefined;
			const label = labelFor(n) || ariaLabel || undefined;
			const placeholder = n.getAttribute('placeholder') || undefined;
			const className = n.className || undefined;
			const href = n.getAttribute('href') || undefined;
			const ariaExpanded = n.getAttribute('aria-expanded') || undefined;
			const ariaControls = n.getAttribute('aria-controls') || undefined;
			const ariaHasPopup = n.getAttribute('aria-haspopup') || undefined;
			const title = n.getAttribute('title') || undefined;
			const tabindex = n.getAttribute('tabindex') || undefined;
			const disabled = n.hasAttribute('disabled');
			const visible = isVisible(n);
			const inDialog = !!n.closest('[role="dialog"],dialog');
			const formOwner = n.closest('form') ? true : false;
			const hasClickHandler = !!(n.getAttribute('onclick'));
			const clickable = (
				tag === 'button' || role === 'button' ||
				tag === 'a' || role === 'link' ||
				n.getAttribute('tabindex') !== null
			);
			const selector = (() => {
				if (id) return `#${id}`;
				if (nameAttr) return `${tag}[name="${nameAttr}"]`;
				if (role) return `${tag}[role="${role}"]`;
				return undefined;
			})();
			const bestSelector = (() => {
				if (id) return `#${id}`;
				if (nameAttr) return `${tag}[name="${nameAttr}"]`;
				if (title) return `${tag}[title="${title}"]`;
				if (placeholder && (tag === 'input' || tag === 'textarea')) return `${tag}[placeholder="${placeholder}"]`;
				if (className) {
					const cls = String(className).trim().split(/\s+/).slice(0,3).join('.');
					if (cls) return `${tag}.${cls}`;
				}
				return selector;
			})();
			return ({
				role,
				name: text,
				label,
				text,
				placeholder,
				nameAttr,
				class: className,
				tag,
				id,
				href,
				ariaExpanded,
				ariaControls,
				ariaHasPopup,
				title,
				tabindex,
				disabled,
				visible,
				inDialog,
				formOwner,
				hasClickHandler,
				clickable,
				selector,
				bestSelector
			});
		});
	});
	return elements;
}

export async function act(page, step) {
	console.log(`[QA] act: ${step.act}${step.to ? ' -> ' + step.to : ''}${step.text ? ' (' + step.text + ')' : ''}${step.label ? ' [' + step.label + ']' : ''}`);
	console.log(`[QA] Debug: Full step object:`, JSON.stringify(step, null, 2));
	switch (step.act) {
		case 'navigate':
			if (!step.to) {
				throw new Error('navigate requires a destination URL');
			}
			await page.goto(step.to, { waitUntil: 'domcontentloaded' });
			await waitForIdle(page);
			break;
		case 'clickIntent': {
			const ok = await clickIntent(page, { targetText: step.text || step.name || '', scope: step.scope, hints: step.hints });
			if (!ok) throw new Error('clickIntent could not find a suitable target');
			await waitForIdle(page);
			break;
		}
		case 'open':
		case 'close':
		case 'click': {
			// Prefer exact text/name when provided, then role
			const clickText = step.text || step.name;
			if (clickText) {
				// Prefer intent-based click to avoid disabled elements
				try {
					const ok = await clickIntent(page, { targetText: clickText, hints: step.hints });
					if (ok) { await waitForIdle(page); break; }
				} catch {}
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
			// alias 'fill'
			// Alias: prefer label, then placeholder, selector, name, class with fallbacks
			
			// Check if we have the minimum required parameters
			const hasTarget = step.label !== undefined || step.placeholder !== undefined || 
							 step.selector !== undefined || step.name !== undefined || step.class !== undefined;
			const hasValue = step.value !== undefined;
			
			console.log(`[QA] Debug: hasTarget=${hasTarget}, hasValue=${hasValue}`);
			console.log(`[QA] Debug: step.placeholder=${step.placeholder}, step.value=${step.value}`);
			
			if (!hasTarget || !hasValue) {
				// Try to find any input field and use a default value
				console.log(`[QA] Warning: type action missing parameters, attempting fallback`);
				
				// Look for any visible input field
				const inputField = await page.locator('input[type="text"], input[type="email"], input[type="password"], textarea').first();
				if (await inputField.count()) {
					const placeholder = await inputField.getAttribute('placeholder');
					const label = await inputField.getAttribute('aria-label');
					console.log(`[QA] Found input field with placeholder: "${placeholder}", label: "${label}"`);
					await inputField.fill('test@example.com');
					break;
				}
				
				// If no input field found, throw a more helpful error
				throw new Error(`type action requires either: label+value, placeholder+value, selector+value, name+value, or class+value. Received: ${JSON.stringify(step)}`);
			}
			
			if (step.label !== undefined) {
				await page.getByLabel(step.label, { exact: false }).first().fill(String(step.value ?? ''));
				break;
			}
			if (step.placeholder !== undefined) {
				const byPh = page.getByPlaceholder(step.placeholder, { exact: false });
				if (await byPh.count()) { await byPh.first().fill(String(step.value ?? '')); break; }
				// fallback: try by label using same text (capitalization differences)
				const byLbl = page.getByLabel(step.placeholder, { exact: false });
				if (await byLbl.count()) { await byLbl.first().fill(String(step.value ?? '')); break; }
				// fallback: role textbox by accessible name
				const byRole = page.getByRole('textbox', { name: new RegExp(step.placeholder, 'i') });
				if (await byRole.count()) { await byRole.first().fill(String(step.value ?? '')); break; }
			}
			if (step.selector !== undefined) {
				await page.locator(step.selector).first().fill(String(step.value ?? ''));
				break;
			}
			if (step.name !== undefined) {
				await page.locator(`[name="${step.name}"]`).first().fill(String(step.value ?? ''));
				break;
			}
			if (step.class !== undefined) {
				const cls = (step.class || '').trim();
				await page.locator(`.${cls.split(' ').join('.')}`).first().fill(String(step.value ?? ''));
				break;
			}
			throw new Error(`type action requires either: label+value, placeholder+value, selector+value, name+value, or class+value. Received: ${JSON.stringify(step)}`);
		}
		case 'fill': {
			// alias to 'type'
			const t = { ...step, act: 'type' };
			await act(page, t);
			break;
		}
		case 'typeByLabel':
			await page.getByLabel(step.label, { exact: false }).first().fill(String(step.value ?? ''));
			break;
		case 'typeByPlaceholder': {
			const byPh = page.getByPlaceholder(step.placeholder, { exact: false });
			if (await byPh.count()) { await byPh.first().fill(String(step.value ?? '')); break; }
			const byLbl = page.getByLabel(step.placeholder, { exact: false });
			if (await byLbl.count()) { await byLbl.first().fill(String(step.value ?? '')); break; }
			const byRole = page.getByRole('textbox', { name: new RegExp(step.placeholder, 'i') });
			if (await byRole.count()) { await byRole.first().fill(String(step.value ?? '')); break; }
			throw new Error('typeByPlaceholder could not find a matching field');
		}
		case 'typeBySelector':
			await page.locator(step.selector).first().fill(String(step.value ?? ''));
			break;
		case 'typeByName':
			await page.locator(`[name="${step.name}"]`).first().fill(String(step.value ?? ''));
			break;
		case 'typeByClass': {
			const cls = (step.class || '').trim();
			if (!cls) throw new Error('typeByClass requires class');
			await page.locator(`.${cls.split(' ').join('.')}`).first().fill(String(step.value ?? ''));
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
			await page.getByLabel(step.label, { exact: false }).selectOption(step.value);
			break;
		case 'select':
		case 'selectOption': {
			// Select option in dropdown by selector, label, or text
			const targetValue = step.value || step.text || step.option || '';
			if (step.selector) {
				const select = page.locator(step.selector);
				// Try exact match first, then case-insensitive
				try {
					await select.selectOption(targetValue);
				} catch {
					// Get all options and find case-insensitive match
					const options = await select.locator('option').allTextContents();
					const match = options.find(opt => opt.toLowerCase().includes(targetValue.toLowerCase()));
					if (match) {
						await select.selectOption({ label: match });
					} else {
						await select.selectOption({ index: 1 }); // Fallback to second option
					}
				}
			} else if (step.label) {
				const select = page.getByLabel(step.label, { exact: false });
				try {
					await select.selectOption(targetValue);
				} catch {
					await select.selectOption({ index: 1 });
				}
			} else if (step.placeholder) {
				// Try to find select by nearby text or aria-label
				const select = page.locator('select').filter({ hasText: new RegExp(step.placeholder, 'i') }).or(
					page.locator('select').filter({ has: page.locator(`text=${step.placeholder}`) })
				);
				if (await select.count()) {
					try {
						await select.first().selectOption(targetValue);
					} catch {
						await select.first().selectOption({ index: 1 });
					}
				} else {
					// Fallback: find any select and try to select
					try {
						await page.locator('select').first().selectOption(targetValue);
					} catch {
						await page.locator('select').first().selectOption({ index: 1 });
					}
				}
			} else {
				// Fallback: select in first available select element
				try {
					await page.locator('select').first().selectOption(targetValue);
				} catch {
					await page.locator('select').first().selectOption({ index: 1 });
				}
			}
			break;
		}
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

export async function screenshot(page, outDir, tag, extraMeta = undefined) {
	const file = path.join(outDir, `${tag}.png`);
	await fs.mkdirp(outDir);
	await page.screenshot({ path: file, fullPage: true });
	try {
		const meta = {
			file,
			tag,
			timestamp: Date.now(),
			url: page.url(),
			title: await page.title(),
			meta: extraMeta || null
		};
		await fs.writeJson(path.join(outDir, `${tag}.json`), meta, { spaces: 2 });
	} catch {}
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