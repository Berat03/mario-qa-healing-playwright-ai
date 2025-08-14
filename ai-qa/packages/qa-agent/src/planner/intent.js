import { healClickByText } from './healer.js';

function normalizeText(s) {
	return (s || '')
		.normalize('NFKD')
		.replace(/[^\p{L}\p{N}\s]/gu, ' ')
		.toLowerCase()
		.replace(/\s+/g, ' ')
		.trim();
}

function scoreCandidate(candidate, targetText = '', hints = {}) {
	const targetN = normalizeText(targetText);
	const candText = candidate.text || candidate.label || candidate.name || '';
	const candN = normalizeText(candText);
	let score = 0;
	if (candN === targetN && candN) score += 40;
	if (candN.includes(targetN) && targetN) score += 20;
	if (targetN) {
		const tTokens = new Set(targetN.split(' '));
		const cTokens = new Set(candN.split(' '));
		let overlap = 0; for (const t of tTokens) if (t && cTokens.has(t)) overlap++;
		score += overlap * 3;
	}
	if (candidate.role === 'button' || candidate.tag === 'button') score += 8;
	if (candidate.role === 'menuitem') score += 7;
	if (candidate.visible) score += 6;
	if (!candidate.disabled) score += 4;
	if (candidate.inDialog) score += 3;
	if (candidate.formOwner) score += 2;
	if (candidate.hasClickHandler) score += 1;
	if (hints?.classNames?.some(c => (candidate.class || '').includes(c))) score += 2;
	if (hints?.buttonTexts?.some(bt => (candText || '').includes(bt))) score += 2;
	return score;
}

export async function clickIntent(page, { targetText = '', scope = null, hints = {} } = {}) {
	// Probe light DOM state here to avoid circular import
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
		const nodes = Array.from(document.querySelectorAll('button, a, [role="button"], [role="link"], [role="menuitem"], [tabindex]'));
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
			const visible = isVisible(n);
			const disabled = n.hasAttribute('disabled');
			const inDialog = !!n.closest('[role="dialog"],dialog');
			const selector = (() => {
				if (id) return `#${id}`;
				if (nameAttr) return `${tag}[name="${nameAttr}"]`;
				return undefined;
			})();
			const bestSelector = (() => {
				if (id) return `#${id}`;
				if (nameAttr) return `${tag}[name="${nameAttr}"]`;
				if (className) {
					const cls = String(className).trim().split(/\s+/).slice(0,3).join('.');
					if (cls) return `${tag}.${cls}`;
				}
				return selector;
			})();
			return { role, tag, text, label, placeholder, class: className, visible, disabled, inDialog, selector, bestSelector };
		});
	});

	const candidates = elements.filter(el => el.visible && !el.disabled);
	candidates.sort((a,b) => scoreCandidate(b, targetText, hints) - scoreCandidate(a, targetText, hints));

	for (const c of candidates) {
		try {
			if (c.bestSelector) {
				const loc = page.locator(c.bestSelector);
				if (await loc.count()) { await loc.first().click(); return true; }
			}
			// Try role + name regex
			if (c.role && (c.text || c.label)) {
				const name = c.text || c.label;
				const byRole = page.getByRole(c.role, { name: new RegExp(normalizeText(name).split(' ').join('.*'), 'i') });
				if (await byRole.count()) { await byRole.first().click(); return true; }
			}
			// Fallback by text
			if (c.text) {
				const byText = page.getByText(c.text, { exact: true });
				if (await byText.count()) { await byText.first().click(); return true; }
			}
		} catch {}
	}

	// As last-resort, try healing with the provided target text
	if (targetText && targetText.trim()) {
		try {
			await healClickByText(page, targetText);
			return true;
		} catch {}
	}
	return false;
} 