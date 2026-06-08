/**
 * repro/index.js
 *
 * Public entry-point for the "stack trace → Playwright repro" feature.
 *
 * Usage
 * -----
 *   import { runRepro } from './repro/index.js';
 *
 *   const result = await runRepro({
 *     stackTrace: '<raw stack trace string>',
 *     config,     // loaded qa.config.json object
 *     outDir,     // where to write screenshots + HTML report
 *   });
 *
 *   console.log(result.reproduced);   // true / false
 *   console.log(result.reportPath);   // absolute path to report.html
 */

import path from 'node:path';
import fs from 'fs-extra';
import { parseStackTrace } from './stack-parser.js';
import { ReproPlanner } from './repro-planner.js';
import { executeRepro } from './repro-executor.js';
import { launchExecutor } from '../executor/playwright.js';
import { writeHtmlReport } from '../reporters/html-report.js';
import { ensureArtifactsDir } from '../util/artifacts.js';

/**
 * @param {{
 *   stackTrace: string,
 *   config: object,
 *   outDir?: string
 * }} opts
 */
export async function runRepro({ stackTrace, config, outDir }) {
	// ── 1. Parse the raw trace ───────────────────────────────────────────────
	console.log('[repro] Parsing stack trace...');
	const parsedTrace = parseStackTrace(stackTrace);

	const appFrameCount = parsedTrace.frames.filter(f => !f.isThirdParty).length;
	console.log(`[repro] Error type    : ${parsedTrace.errorType ?? 'Unknown'}`);
	console.log(`[repro] Error message : ${parsedTrace.errorMessage}`);
	console.log(`[repro] App frames    : ${appFrameCount}`);
	if (parsedTrace.reactComponent) {
		console.log(`[repro] React component: <${parsedTrace.reactComponent}>`);
	}

	// ── 2. Ask the LLM to plan a repro sequence ──────────────────────────────
	console.log('[repro] Planning reproduction steps via LLM...');
	const planner = new ReproPlanner(config);
	const { steps, reasoning, confidence } = await planner.plan(parsedTrace);

	console.log(`[repro] Confidence : ${confidence}`);
	console.log(`[repro] Steps      : ${steps.length}`);
	if (reasoning) console.log(`[repro] Reasoning  : ${reasoning}`);

	if (steps.length === 0) {
		console.warn('[repro] LLM could not produce any steps — aborting.');
		return { reproduced: false, reportPath: null, steps: [], confidence };
	}

	// ── 3. Execute the steps in a real browser ───────────────────────────────
	const runOutDir = outDir ?? path.join(process.cwd(), 'artifacts', `repro-${Date.now()}`);
	await ensureArtifactsDir(runOutDir);

	// Save the planned steps as JSON alongside the report for debugging
	await fs.writeJson(path.join(runOutDir, 'repro-plan.json'), { parsedTrace, reasoning, confidence, steps }, { spaces: 2 });

	const { page, close } = await launchExecutor({ outDir: runOutDir });

	let result;
	try {
		result = await executeRepro({ page, outDir: runOutDir, steps, parsedTrace, config });
	} finally {
		await close();
	}

	// ── 4. Write an HTML report ──────────────────────────────────────────────
	const goalDescription =
		`Reproduce: ${parsedTrace.errorType ?? 'Error'} — ${parsedTrace.errorMessage.slice(0, 120)}`;

	await writeHtmlReport({
		outDir: runOutDir,
		episodes: [{
			goal:    { id: 'repro', description: goalDescription },
			episode: { steps: result.steps, artifacts: result.artifacts, status: result.status }
		}],
		embedImages: !!(config.report?.embedImages)
	});

	const reportPath = path.join(runOutDir, 'report.html');

	console.log(`\n[repro] ─────────────────────────────────────`);
	console.log(`[repro] Status       : ${result.status.toUpperCase()}`);
	if (result.matchedError) {
		console.log(`[repro] Matched error: ${result.matchedError.slice(0, 120)}`);
	}
	console.log(`[repro] Report       : ${reportPath}`);
	console.log(`[repro] ─────────────────────────────────────\n`);

	return {
		reproduced:    result.reproduced,
		matchedError:  result.matchedError,
		consoleErrors: result.consoleErrors,
		uncaughtErrors: result.uncaughtErrors,
		confidence,
		plannedSteps:  steps,
		reportPath
	};
}
