import fs from 'fs-extra';
import path from 'node:path';
import { execSync } from 'node:child_process';

function shouldSkip(p) {
	const base = path.basename(p);
	return (
		base === 'node_modules' ||
		base === '.git' ||
		base === 'dist' ||
		base === 'build' ||
		base === '.next' ||
		base === '.turbo' ||
		base === 'coverage'
	);
}

async function walk(dir, out = []) {
	const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
	for (const e of entries) {
		const p = path.join(dir, e.name);
		if (shouldSkip(p)) continue;
		if (e.isDirectory()) await walk(p, out);
		else if (/\.(jsx?|tsx?|vue|html|svelte)$/.test(e.name)) out.push(p);
	}
	return out;
}

function collectMatches(re, text, group = 1) {
	const out = new Set();
	for (const m of text.matchAll(re)) {
		if (m[group]) out.add(m[group]);
	}
	return out;
}

function discoverRoutes(file, text, acc) {
	// React Router <Route path="/x" ...>
	for (const m of text.matchAll(/<Route[^>]*\spath=["']([^"']+)["']/g)) acc.routes.add(m[1]);
	// Next.js pages/app dirs (best-effort)
	if (/pages\//.test(file)) {
		const rel = file.split(/pages\//)[1];
		if (rel) acc.routes.add('/' + rel
			.replace(/index\.(jsx?|tsx?)$/, '')
			.replace(/\.(jsx?|tsx?)$/, '')
			.replace(/\[\.\.{3}[^\]]+\]/g, '*')
			.replace(/\[[^\]]+\]/g, ':param'));
	}
	if (/app\//.test(file)) {
		const rel = file.split(/app\//)[1];
		if (rel && /page\.(jsx?|tsx?)/.test(rel)) {
			const pathPart = rel.replace(/\/?page\.(jsx?|tsx?)$/, '');
			acc.routes.add('/' + pathPart
				.replace(/\[\.\.{3}[^\]]+\]/g, '*')
				.replace(/\[[^\]]+\]/g, ':param'));
		}
	}
	// Vue Router
	for (const m of text.matchAll(/\bpath\s*:\s*["']([^"']+)["']/g)) acc.routes.add(m[1]);
	// Angular
	for (const m of text.matchAll(/\bpath\s*:\s*["']([^"']+)["']\s*,\s*component\b/g)) acc.routes.add(m[1]);
}

export async function getCodebaseHints(cwd, opts = {}) {
	const projectRoot = opts.projectRoot || cwd;
	const files = await walk(projectRoot);

	const acc = {
		routes: new Set(),
		placeholders: new Set(),
		classNames: new Set(),
		buttonTexts: new Set(),
		linkTexts: new Set(),
		testIds: new Set(),
		dataSelectors: { 'data-testid': new Set(), 'data-cy': new Set(), 'data-qa': new Set() }
	};

	for (const f of files) {
		const txt = await fs.readFile(f, 'utf8').catch(() => '');
		if (!txt) continue;

		discoverRoutes(f, txt, acc);

		for (const v of collectMatches(/placeholder=["']([^"']+)["']/g, txt)) acc.placeholders.add(v);
		for (const v of collectMatches(/\bclass(?:Name)?=["']([^"']+)["']/g, txt)) acc.classNames.add(v);

		for (const v of collectMatches(/<button[^>]*>([^<]+)<\/button>/g, txt)) acc.buttonTexts.add(v.trim());
		for (const v of collectMatches(/<(?:a|Link)[^>]*>([^<]+)<\/(?:a|Link)>/g, txt)) acc.linkTexts.add(v.trim());

		for (const v of collectMatches(/\bdata-testid=["']([^"']+)["']/g, txt)) acc.dataSelectors['data-testid'].add(v);
		for (const v of collectMatches(/\bdata-cy=["']([^"']+)["']/g, txt)) acc.dataSelectors['data-cy'].add(v);
		for (const v of collectMatches(/\bdata-qa=["']([^"']+)["']/g, txt)) acc.dataSelectors['data-qa'].add(v);

		for (const v of collectMatches(/\b(?:data-testid|data-cy|data-qa)=["']([^"']+)["']/g, txt)) acc.testIds.add(v);
	}

	return {
		routes: Array.from(acc.routes),
		placeholders: Array.from(acc.placeholders),
		classNames: Array.from(acc.classNames),
		buttonTexts: Array.from(acc.buttonTexts),
		linkTexts: Array.from(acc.linkTexts),
		testIds: Array.from(acc.testIds),
		dataSelectors: Object.fromEntries(Object.entries(acc.dataSelectors).map(([k, s]) => [k, Array.from(s)]))
	};
}

export function getRepoDiffSummary(cwd) {
	try {
		const root = execSync(`git -C "${cwd}" rev-parse --show-toplevel`, { encoding: 'utf8' }).trim();
		const status = execSync(`git -C "${root}" status --porcelain`, { encoding: 'utf8' }).trim();
		const diff = execSync(`git -C "${root}" diff --no-color --unified=0`, { encoding: 'utf8' }).trim();
		const header = status ? `Changed files (status):\n${status}` : 'Changed files (status):\n(none)';
		const body = diff ? diff.slice(0, 20000) : '(no diff)';
		return `${header}\n\nDiff (truncated):\n${body}`;
	} catch {
		return null;
	}
} 