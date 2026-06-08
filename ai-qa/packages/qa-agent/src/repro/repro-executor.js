/**
 * repro-executor.js
 *
 * Executes an ordered list of Playwright step objects produced by ReproPlanner,
 * captures a screenshot after every step, and listens for the original error to
 * re-surface in the browser console or as an uncaught exception.
 *
 * Returns a ReproResult that can be fed directly into the existing HTML reporter.
 */

import path from 'node:path';
import fs from 'fs-extra';
import { act, screenshot } from '../planner/tools.js';
import { waitForIdle } from '../util/wait-for-idle.js';

/**
 * @typedef {{
 *   reproduced: boolean,
 *   matchedError: string|null,
 *   steps: string[],
 *   artifacts: string[],
 *   consoleErrors: string[],
 *   uncaughtErrors: string[],
 *   status: 'reproduced'|'not-reproduced'|'partial'|'error'
 * }} ReproResult
 */

/**
 * Attach console-error and uncaught-exception listeners to the Playwright page.
 * Returns a collector with `.drain()`, `.didReproduce()`, and `.matchedMessage()`.
 *
 * @param {import('playwright').Page} page
 * @param {string} targetErrorMessage  – the original error message to watch for
 */
function attachErrorCollectors(page, targetErrorMessage) {
	/** @type {string[]} */
	const consoleErrors = [];
	/** @type {string[]} */
	const uncaughtErrors = [];

	const norm = s => (s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
	const targetNorm = norm(targetErrorMessage);

	page.on('console', msg => {
		if (msg.type() === 'error') consoleErrors.push(msg.text());
	});

	page.on('pageerror', err => {
		uncaughtErrors.push(err.message ?? String(err));
	});

	function isMatch(msg) {
		const n = norm(msg);
		// Direct substring match on the first 60 chars of the target (exact wins)
		if (targetNorm.length > 0 && n.includes(targetNorm.slice(0, 60))) return true;
		// Word-level Jaccard similarity as a fuzzy fallback.
		// Threshold is 0.6 (not lower) to avoid false positives between similar-sounding
		// errors like "cannot read properties of undefined" vs "cannot set properties of null".
		const targetWords = new Set(targetNorm.split(' ').filter(Boolean));
		const msgWords    = new Set(n.split(' ').filter(Boolean));
		const intersection = [...targetWords].filter(w => msgWords.has(w)).length;
		const union = new Set([...targetWords, ...msgWords]).size;
		return union > 0 && intersection / union > 0.6;
	}

	return {
		// Returns a point-in-time snapshot so sidecar JSON is not mutated by later steps
		drain()          { return { consoleErrors: [...consoleErrors], uncaughtErrors: [...uncaughtErrors] }; },
		didReproduce()   { return consoleErrors.some(isMatch) || uncaughtErrors.some(isMatch); },
		matchedMessage() { return consoleErrors.find(isMatch) || uncaughtErrors.find(isMatch) || null; }
	};
}

/**
 * Run a list of Playwright step objects and attempt to reproduce the error.
 *
 * @param {{
 *   page: import('playwright').Page,
 *   outDir: string,
 *   steps: object[],
 *   parsedTrace: import('./stack-parser.js').ParsedTrace,
 *   config: object
 * }} opts
 * @returns {Promise<ReproResult>}
 */
export async function executeRepro({ page, outDir, steps, parsedTrace, config }) {
	const artifacts      = [];
	const executedSteps  = [];
	const baseUrl        = config.baseUrl ?? 'http://localhost:5173';

	// Attach error listeners before any navigation so we catch everything
	const collector = attachErrorCollectors(page, parsedTrace.errorMessage);

	// Normalise relative navigations in the step list
	const normalisedSteps = steps.map(s =>
		s.act === 'navigate' && s.to && /^\//.test(s.to)
			? { ...s, to: `${baseUrl}${s.to}` }
			: s
	);

	// Always start from the base URL so browser state is clean
	try {
		await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
		await waitForIdle(page);
		const initShot = await screenshot(page, outDir, '00-repro-start');
		artifacts.push(initShot);
		executedSteps.push('navigate-to-base');
	} catch (e) {
		console.error('[repro] Failed to load base URL:', e.message);
	}

	// Execute each LLM-generated step
	for (let i = 0; i < normalisedSteps.length; i++) {
		const step = normalisedSteps[i];
		const tag  = `${String(i + 1).padStart(2, '0')}-repro-${step.act ?? 'unknown'}`;

		try {
			console.log(`[repro] Step ${i + 1}/${normalisedSteps.length}: ${step.act}`);
			await act(page, step);
			executedSteps.push(step.act ?? 'unknown');
		} catch (e) {
			console.warn(`[repro] Step failed (${step.act}): ${e.message}`);
			executedSteps.push(`${step.act ?? 'unknown'}:FAILED`);
		}

		// Capture screenshot + sidecar metadata after every step
		try {
			const shotPath = await screenshot(page, outDir, tag);
			artifacts.push(shotPath);

			// Sidecar JSON is picked up automatically by the HTML reporter
			const sidecarPath = path.join(outDir, `${tag}.json`);
			const { consoleErrors: ce, uncaughtErrors: ue } = collector.drain();
			await fs.writeJson(sidecarPath, {
				title: `Repro step ${i + 1}: ${step.act}`,
				url:   page.url(),
				meta: {
					step,
					consoleErrorCount:  ce.length,
					uncaughtErrorCount: ue.length,
					reproduced:         collector.didReproduce()
				}
			});
		} catch { /* screenshot failures are non-fatal */ }

		// Short-circuit as soon as the target error fires
		if (collector.didReproduce()) {
			console.log(`[repro] ✓ Error reproduced at step ${i + 1}`);
			break;
		}
	}

	// Final state screenshot
	try {
		const finalTag  = `${String(normalisedSteps.length + 1).padStart(2, '0')}-repro-final`;
		const finalShot = await screenshot(page, outDir, finalTag);
		artifacts.push(finalShot);
	} catch { /* non-fatal */ }

	const { consoleErrors, uncaughtErrors } = collector.drain();
	const reproduced = collector.didReproduce();

	return {
		reproduced,
		matchedError:  collector.matchedMessage(),
		steps:         executedSteps,
		artifacts,
		consoleErrors,
		uncaughtErrors,
		status: reproduced
			? 'reproduced'
			: executedSteps.some(s => s.endsWith(':FAILED'))
				? 'partial'
				: 'not-reproduced'
	};
}
