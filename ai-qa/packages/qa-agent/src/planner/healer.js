import { waitForIdle } from "../util/wait-for-idle.js";

const DESTRUCTIVE_RE = /\b(delete|remove|discard|reset|sign out|log out|deactivate|erase)\b/i;

const CLICKABLE_SEL = [
	'button', '[role="button"]',
	'a[href]', '[role="link"]',
	'[role="menuitem"]', '[role="tab"]', '[role="switch"]'
].join(',');

// small helpers
const norm = s => (s || '').toLowerCase().replace(/\s+/g,' ').trim();
const like = (a,b) => norm(a).includes(norm(b));

async function firstVisibleEnabled(locator) {
	const n = await locator.count();
	for (let i = 0; i < n; i++) {
		const el = locator.nth(i);
		if (await el.isVisible().catch(()=>false)) {
			try { if (await el.isEnabled()) return el; } catch {}
		}
	}
	return null;
}

async function firstVisibleDialog(page) {
	const dialogs = page.locator("[role='dialog']");
	const count = await dialogs.count();
	for (let i = 0; i < count; i++) {
		const d = dialogs.nth(i);
		if (await d.isVisible().catch(()=>false)) return d;
	}
	return null;
}

export async function healClickByText(page, text, opts = {}) {
	const {
		scope = null,           // e.g. "[role='dialog']"
		allowDestructive = false,
		timeoutMs = 4000,
		idleMs = 300
	} = opts;

	if (!allowDestructive && DESTRUCTIVE_RE.test(text)) {
		throw new Error(`Blocked potentially destructive click: "${text}"`);
	}

	const deadline = Date.now() + timeoutMs;

	// prefer visible dialog scope if present (or provided)
	let root;
	if (scope) {
		root = page.locator(scope);
	} else {
		const visDialog = await firstVisibleDialog(page);
		root = visDialog || page;
	}

	// 0) settle
	await waitForIdle(page, idleMs);

	// 1) exact role+name (button / link)
	for (const role of ['button','link']) {
		try {
			const loc = root.getByRole(role, { name: text, exact: true });
			const el = await firstVisibleEnabled(loc);
			if (el) { await el.scrollIntoViewIfNeeded(); await el.click(); await waitForIdle(page, idleMs); return { ok:true, healed:'role+name exact', role }; }
		} catch {}
	}

	// 2) exact clickable by text
	try {
		const loc = root.locator(CLICKABLE_SEL).filter({ hasText: text });
		const el = await firstVisibleEnabled(loc);
		if (el) { await el.scrollIntoViewIfNeeded(); await el.click(); await waitForIdle(page, idleMs); return { ok:true, healed:'clickable exact' }; }
	} catch {}

	// 3) regex (case-insensitive) role+name
	const re = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
	for (const role of ['button','link']) {
		try {
			const loc = root.getByRole(role, { name: re });
			const el = await firstVisibleEnabled(loc);
			if (el) { await el.scrollIntoViewIfNeeded(); await el.click(); await waitForIdle(page, idleMs); return { ok:true, healed:'role+name regex', role }; }
		} catch {}
	}

	// 4) fuzzy contains text among clickable candidates (no demo aliases)
	try {
		const candidates = await root.locator(CLICKABLE_SEL).all();
		const scored = [];
		for (const el of candidates) {
			let t = '';
			try { t = await el.innerText(); } catch {}
			const txt = (t || '').trim();
			const score =
				(norm(txt) === norm(text) ? 2 : 0) +
				(like(txt, text) ? 1 : 0);
			if (score > 0 && await el.isVisible().catch(()=>false) && await el.isEnabled().catch(()=>false)) {
				scored.push({ el, txt, score });
			}
		}
		scored.sort((a,b) => b.score - a.score);
		if (scored[0]) {
			await scored[0].el.scrollIntoViewIfNeeded();
			await scored[0].el.click();
			await waitForIdle(page, idleMs);
			return { ok:true, healed:'fuzzy contains', match: scored[0].txt };
		}
	} catch {}

	// 5) submit the nearest form if we're clearly inside one
	try {
		const form = root.locator('form');
		if (await form.count()) {
			const submit = form.locator('button[type="submit"], input[type="submit"]');
			const el = await firstVisibleEnabled(submit);
			if (el) { await el.click(); await waitForIdle(page, idleMs); return { ok:true, healed:'form submit (scoped)' }; }
		}
	} catch {}

	// 5b) page-level form submit as fallback if scope was too narrow
	try {
		const submit = page.locator('form button[type="submit"], form input[type="submit"]');
		const el = await firstVisibleEnabled(submit);
		if (el) { await el.click(); await waitForIdle(page, idleMs); return { ok:true, healed:'form submit (page)' }; }
	} catch {}

	// 6) last controlled fallback: primary-ish buttons (avoid "any button")
	if (Date.now() < deadline) {
		const primary = root.locator('button, [role="button"]').filter({ hasText: /confirm|continue|ok|submit|next/i });
		const el = await firstVisibleEnabled(primary);
		if (el) { await el.scrollIntoViewIfNeeded(); await el.click(); await waitForIdle(page, idleMs); return { ok:true, healed:'primary-ish fallback' }; }
	}

	throw new Error(`healClickByText failed for text: "${text}"`);
} 