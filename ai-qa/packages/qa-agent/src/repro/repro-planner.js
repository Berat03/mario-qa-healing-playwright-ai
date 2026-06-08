/**
 * repro-planner.js
 *
 * Given a ParsedTrace and codebase context, uses the LLM to reason backwards
 * from the crash site and produce an ordered list of Playwright act() steps
 * that are likely to reproduce the bug.
 *
 * The output is a plain array of step objects compatible with the existing
 * act() function in tools.js, so all heal/fallback logic is reused for free.
 */

import OpenAI from 'openai';
import { appFrames, readFrameSource } from './stack-parser.js';
import { getCodebaseHints } from '../util/indexer.js';
import { CodebaseAnalyzer } from '../util/codebase-analyzer.js';

const SYSTEM_PROMPT = `You are an expert QA engineer who specialises in reproducing frontend bugs from JavaScript stack traces.

You will receive:
  1. A parsed stack trace — error type, message, and the application-owned frames (third-party frames are already filtered out)
  2. Codebase hints — known routes, button texts, input placeholders, and link texts extracted statically from the source
  3. The base URL of the running application

Your job is to reason backwards from the crash site and produce a minimal, ordered
list of browser actions that a human tester (or a Playwright script) should perform
to trigger the same error.

Guidelines
----------
- Only emit user-visible interactions: navigate, click, fill, check, wait.
- Do NOT include assertions or expectations — only actions.
- If the crash is inside a React component, identify which route renders it and start with a navigate step.
- If the crash is in an event handler, identify which UI element fires it.
- Prefer routes, placeholders, and button texts from the codebase hints when naming elements.
- If you are uncertain which route triggers the component, navigate to the most likely route based on the component name.
- Keep the step count minimal — stop as soon as the error would be triggered.

Supported step shapes (identical to the existing QA agent's act() function):
  { "act": "navigate",          "to": "/path" }
  { "act": "clickByText",       "text": "Save" }
  { "act": "clickByRole",       "role": "button", "name": "Submit" }
  { "act": "typeByPlaceholder", "placeholder": "Email", "value": "test@example.com" }
  { "act": "typeByLabel",       "label": "Password", "value": "secret" }
  { "act": "check",             "label": "Remember me" }
  { "act": "waitForIdle",       "ms": 500 }

Return ONLY a JSON object with this exact shape — no prose, no markdown fences:
{
  "reasoning": "<one or two sentences explaining why these steps should trigger the error>",
  "confidence": "high" | "medium" | "low",
  "steps": [ ...step objects... ]
}`;

export class ReproPlanner {
	/**
	 * @param {object} config  – the loaded qa.config.json object
	 */
	constructor(config) {
		this.config = config;
		this.client = new OpenAI({
			baseURL: process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1',
			apiKey: process.env.OPENROUTER_API_KEY,
			defaultHeaders: {
				'HTTP-Referer': 'https://github.com/Berat03/mario-qa-healing-playwright-ai',
				'X-Title': 'AI QA Repro Agent'
			}
		});
		this.analyzer = new CodebaseAnalyzer(
			config.index?.projectRoot || process.cwd()
		);
	}

	/**
	 * Produce an ordered list of Playwright step objects from a parsed trace.
	 *
	 * @param {import('./stack-parser.js').ParsedTrace} parsedTrace
	 * @returns {Promise<{ steps: object[], reasoning: string, confidence: 'high'|'medium'|'low' }>}
	 */
	async plan(parsedTrace) {
		const userFrames = appFrames(parsedTrace);

		// ── Gather codebase context ──────────────────────────────────────────
		// Use the configured project root as the scan root so hints are always
		// relative to the application source, regardless of where the CLI was invoked.
		const projectRoot = this.config.index?.projectRoot || process.cwd();
		const [hintsResult, changesResult] = await Promise.allSettled([
			getCodebaseHints(projectRoot),
			this.analyzer.getRecentChanges(7, false)
		]);

		const hintData   = hintsResult.status   === 'fulfilled' ? hintsResult.value   : {};
		const changesData = changesResult.status === 'fulfilled' ? changesResult.value : {};

		// ── Build the prompt payload ─────────────────────────────────────────
		const userPayload = {
			error: {
				type:           parsedTrace.errorType,
				message:        parsedTrace.errorMessage,
				reactComponent: parsedTrace.reactComponent ?? null
			},
			applicationFrames: userFrames.slice(0, 10).map(f => {
				const projectRoot = this.config.index?.projectRoot || process.cwd();
				const sourceSnippet = readFrameSource(f, projectRoot, 4);
				return {
					function: f.functionName,
					file:     f.file,
					line:     f.line,
					// Inject the actual source lines around the crash site so the LLM
					// can reason about what the code is doing, not just where it crashed.
					sourceSnippet: sourceSnippet ?? undefined
				};
			}),
			codebaseHints: {
				routes:       hintData.routes       ?? [],
				buttonTexts:  (hintData.buttonTexts  ?? []).slice(0, 30),
				placeholders: (hintData.placeholders ?? []).slice(0, 30),
				linkTexts:    (hintData.linkTexts    ?? []).slice(0, 20)
			},
			recentlyChangedFiles: changesData.changedFiles ?? [],
			baseUrl: this.config.baseUrl ?? 'http://localhost:5173'
		};

		const messages = [
			{ role: 'system', content: SYSTEM_PROMPT },
			{ role: 'user',   content: JSON.stringify(userPayload, null, 2) }
		];

		// ── Call the LLM ─────────────────────────────────────────────────────
		const model =
			process.env.OPENROUTER_MODEL ||
			this.config.planner?.model   ||
			'openai/gpt-4o-mini';

		const response = await this.client.chat.completions.create({
			model,
			temperature: 0.1,
			messages
		});

		const raw = response.choices[0].message.content ?? '{}';

		// Strip markdown code fences if the model wraps its JSON
		const cleaned = raw
			.replace(/^```(?:json)?\s*/i, '')
			.replace(/\s*```$/, '')
			.trim();

		let parsed;
		try {
			parsed = JSON.parse(cleaned);
		} catch {
			// Last-resort: try to pull a JSON array out of the response
			const arrayMatch = cleaned.match(/\[[\s\S]*\]/);
			parsed = arrayMatch ? { steps: JSON.parse(arrayMatch[0]) } : {};
		}

		const steps = Array.isArray(parsed)
			? parsed
			: Array.isArray(parsed.steps)
				? parsed.steps
				: [];

		// Default to 'low' if the LLM omits the field — frame count is not a reliable
		// proxy for reproduction confidence (a deep utility crash may have many frames
		// but still be hard to trigger from the UI).
		const confidence = parsed.confidence ?? 'low';

		const reasoning = parsed.reasoning ?? '';

		return { steps, reasoning, confidence };
	}
}
