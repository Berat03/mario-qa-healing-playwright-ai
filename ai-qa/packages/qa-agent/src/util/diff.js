import { execSync } from 'node:child_process';

export function getDemoAppDiff(cwd) {
	try {
		const repoRoot = execSync(`git -C "${cwd}" rev-parse --show-toplevel`, { encoding: 'utf8' }).trim();
		const relPath = 'ai-qa/packages/demo-app';
		const status = execSync(`git -C "${repoRoot}" status --porcelain -- ${relPath}`, { encoding: 'utf8' }).trim();
		const diff = execSync(`git -C "${repoRoot}" diff --no-color --unified=0 -- ${relPath}`, { encoding: 'utf8' }).trim();
		const header = status ? `Changed files (status):\n${status}` : 'Changed files (status):\n(none)';
		const body = diff ? diff.slice(0, 20000) : '(no diff)';
		return `${header}\n\nDiff (truncated):\n${body}`;
	} catch (e) {
		return null;
	}
}

export function getDemoAppHints(cwd) {
	try {
		const repoRoot = execSync(`git -C "${cwd}" rev-parse --show-toplevel`, { encoding: 'utf8' }).trim();
		const relPath = 'ai-qa/packages/demo-app';
		const raw = execSync(`git -C "${repoRoot}" diff --no-color --unified=0 -- ${relPath}`, { encoding: 'utf8' }).trim();
		const lines = raw.split(/\r?\n/);
		const routes = new Set();
		const placeholders = new Set();
		const classNames = new Set();
		const buttonTexts = new Set();
		const linkTexts = new Set();
		for (const ln of lines) {
			if (!ln.startsWith('+')) continue;
			// routes in <Route path="/xyz" ...>
			const routeMatch = ln.match(/path=\"([^\"]+)\"/);
			if (routeMatch) routes.add(routeMatch[1]);
			// placeholders
			const phMatches = [...ln.matchAll(/placeholder=\"([^\"]+)\"/g)];
			for (const m of phMatches) placeholders.add(m[1]);
			// className "xxx"
			const clsMatches = [...ln.matchAll(/className=\"([^\"]+)\"/g)];
			for (const m of clsMatches) classNames.add(m[1]);
			// button texts <button>Text</button>
			const btnText = ln.match(/<button[^>]*>([^<]+)<\/button>/);
			if (btnText) buttonTexts.add(btnText[1].trim());
			// link texts <Link to="/x">Text</Link>
			const linkText = ln.match(/<Link[^>]*>([^<]+)<\/Link>/);
			if (linkText) linkTexts.add(linkText[1].trim());
		}
		return {
			routes: Array.from(routes),
			placeholders: Array.from(placeholders),
			classNames: Array.from(classNames),
			buttonTexts: Array.from(buttonTexts),
			linkTexts: Array.from(linkTexts),
		};
	} catch {
		return null;
	}
} 