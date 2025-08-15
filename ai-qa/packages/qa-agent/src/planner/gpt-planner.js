import OpenAI from 'openai';
import { probeDom, act, screenshot } from './tools.js';
import { getRepoDiffSummary, getCodebaseHints } from '../util/indexer.js';
import { CodebaseAnalyzer } from '../util/codebase-analyzer.js';

const SYSTEM_PROMPT = `You are an autonomous QA planner for a web app with enhanced codebase awareness.

Your capabilities:
- Analyze the current page state and DOM structure
- Understand the codebase structure and recent changes
- Generate intelligent test strategies based on code modifications
- Prioritize testing areas that have been recently changed
- Use semantic understanding to create robust test scenarios

Testing strategy:
1. First, understand the current page context and available elements
2. Consider recent code changes and prioritize testing modified functionality
3. Create test scenarios that cover both happy path and edge cases
4. Use reliable selectors (role, label, placeholder) over brittle CSS
5. Leverage codebase hints to understand component relationships
6. Generate comprehensive test coverage based on the goal description

Reach the goal's success signals using minimal reliable steps.
After each action, probe the DOM and decide the next step.
If an element is missing, try semantically similar text or fallback selectors.
Stop when success signals are met.
Keep steps <= maxSteps. Only return tool calls.`;

export class GPTPlanner {
	constructor(config) {
		this.config = config;
		// Initialize OpenRouter client
		this.client = new OpenAI({
			baseURL: process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1',
			apiKey: process.env.OPENROUTER_API_KEY,
			defaultHeaders: {
				'HTTP-Referer': 'https://github.com/your-repo/mario-qa-healing-playwright-ai',
				'X-Title': 'AI QA Agent'
			}
		});
		
		// Override config model with environment variable if present
		if (process.env.OPENROUTER_MODEL) {
			this.config.planner = this.config.planner || {};
			this.config.planner.model = process.env.OPENROUTER_MODEL;
		}
		
		// Initialize codebase analyzer
		this.codebaseAnalyzer = new CodebaseAnalyzer(this.config.index?.projectRoot || process.cwd());
	}

	async run(goal, tools) {
		const { page, outDir } = tools;
		const artifacts = [];
		const steps = [];
		let status = 'ok';
		const maxSteps = this.config.planner?.maxSteps || 40;

		await act(page, { act: 'navigate', to: `${this.config.baseUrl}/` });
		artifacts.push(await screenshot(page, outDir, this._tag(0, 'navigate')));

		let messages = [
			{ role: 'system', content: SYSTEM_PROMPT },
			{ role: 'user', content: JSON.stringify({ goal, maxSteps }) }
		];

		// Provide enhanced codebase context
		try {
			const initialDom = await probeDom(page);
			messages.push({ role: 'user', content: JSON.stringify({ domPreview: initialDom.slice(0, 40) }) });
		} catch {}
		
		try {
			// Enhanced codebase analysis with better depth and context
			const [codebaseStructure, codebaseOverview, recentChanges, packageInfo] = await Promise.all([
				this.codebaseAnalyzer.getCodebaseStructure(4),
				this.codebaseAnalyzer.getCodebaseOverview(),
				this.codebaseAnalyzer.getRecentChanges(7, true),
				this.codebaseAnalyzer.getPackageInfo()
			]);
			
			// Add enhanced codebase structure context
			if (codebaseStructure) {
				messages.push({ 
					role: 'user', 
					content: JSON.stringify({ 
						hint: 'codebase-structure', 
						structure: codebaseStructure,
						overview: codebaseOverview,
						summary: `Project has ${this._countFiles(codebaseStructure)} files organized in ${this._countDirs(codebaseStructure)} directories`,
						complexity: codebaseOverview.complexity,
						fileTypes: codebaseOverview.fileTypes
					}) 
				});
			}
			
			// Add enhanced recent changes context with diff content
			if (recentChanges && recentChanges.recentDiffFiles.length > 0) {
				const testSuggestions = await this.codebaseAnalyzer.generateTestSuggestions(recentChanges.recentDiffFiles, true);
				messages.push({ 
					role: 'user', 
					content: JSON.stringify({ 
						hint: 'recent-changes', 
						changedFiles: recentChanges.changedFiles,
						recentDiffFiles: recentChanges.recentDiffFiles,
						commits: recentChanges.commits,
						diffContent: recentChanges.diffContent,
						testSuggestions: testSuggestions,
						priority: 'Focus testing on recently modified files',
						timeRange: '7 days'
					}) 
				});
			}
			
			// Add enhanced package information with insights
			if (packageInfo) {
				messages.push({ 
					role: 'user', 
					content: JSON.stringify({ 
						hint: 'package-info', 
						framework: this._detectFramework(packageInfo),
						dependencies: packageInfo.dependencies,
						devDependencies: packageInfo.devDependencies,
						scripts: packageInfo.scripts,
						insights: packageInfo.insights,
						engines: packageInfo.engines,
						packageManager: packageInfo.packageManager
					}) 
				});
			}
			
			// Legacy codebase hints
			const hints = await getCodebaseHints(process.cwd(), { projectRoot: this.config.index?.projectRoot });
			if (hints) messages.push({ role: 'user', content: JSON.stringify({ hint: 'codebase-hints', ...hints }) });
			
			// Enhanced instruction for better targeting with codebase context
			messages.push({ 
				role: 'system', 
				content: `Use the enhanced codebase context to:
				1. Prioritize testing recently modified components and files
				2. Understand the project structure, framework, and complexity
				3. Create more relevant test scenarios based on file types and changes
				4. Use semantic selectors based on the codebase patterns and recent modifications
				5. Consider framework-specific testing patterns (React, Vue, Angular, etc.)
				6. Focus on high-complexity areas that were recently changed
				7. Generate tests that cover the actual modifications shown in the diff`
			});
		} catch {}

		let turn = 1;
		while (turn <= maxSteps) {
			const toolsDef = [
				{ type: 'function', function: { name: 'probeDom', description: 'Probe the DOM for interactive elements', parameters: { type: 'object', properties: {}, additionalProperties: false } } },
				{ type: 'function', function: { name: 'act', description: 'Perform an action', parameters: { type: 'object', properties: { act: { type: 'string' }, to: { type: 'string' }, role: { type: 'string' }, name: { type: 'string' }, text: { type: 'string' }, label: { type: 'string' }, value: {}, ms: { type: 'number' }, selector: { type: 'string' }, placeholder: { type: 'string' }, class: { type: 'string' }, n: { type: 'number' }, option: { type: 'string' }, scope: { type: 'string' }, hints: { type: 'object' } }, required: ['act'] } } },
				{ type: 'function', function: { name: 'screenshot', description: 'Take a screenshot for context', parameters: { type: 'object', properties: {}, additionalProperties: false } } }
			];

			const res = await this.client.chat.completions.create({
				model: process.env.OPENROUTER_MODEL || this.config.planner?.model || 'openai/gpt-4o-mini',
				temperature: this.config.planner?.temperature ?? 0.1,
				messages,
				tools: toolsDef,
				tool_choice: 'auto'
			});

			const msg = res.choices[0].message;
			if (!msg.tool_calls || msg.tool_calls.length === 0) break;

			// Append assistant tool_calls message before tool outputs (OpenAI requirement)
			messages.push(msg);

			for (const tc of msg.tool_calls) {
				if (tc.function.name === 'probeDom') {
					const dom = await probeDom(page);
					messages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(dom) });
					steps.push('probeDom');
				} else if (tc.function.name === 'act') {
					const args = JSON.parse(tc.function.arguments || '{}');
					// Infer missing 'act' from provided fields to make tool calls robust
					if (!args.act) {
						if (args.label && (args.value !== undefined)) args.act = 'typeByLabel';
						else if (args.placeholder && (args.value !== undefined)) args.act = 'typeByPlaceholder';
						else if (args.selector && (args.value !== undefined)) args.act = 'typeBySelector';
						else if (args.name && (args.value !== undefined)) args.act = 'typeByName';
						else if (args.class && (args.value !== undefined)) args.act = 'typeByClass';
						else if (args.selector && !args.value) args.act = 'clickSelector';
						else if (typeof args.n === 'number') args.act = 'clickNth';
						else if (args.text) args.act = 'clickIntent';
						else if (args.to) args.act = 'navigate';
						else if (args.name || args.role) args.act = 'clickByRole';
						else if (args.check === true) args.act = 'check';
						else if (args.uncheck === true) args.act = 'uncheck';
						else if (args.option || (args.selector && args.text)) args.act = 'select';
						else args.act = 'screenshot';
					} else { // Remap ambiguous 'act' to a concrete action
						const raw = String(args.act).toLowerCase();
						if (raw === 'act') {
							if (args.to) args.act = 'navigate';
							else if (args.selector) args.act = 'clickSelector';
							else if (args.text || args.name) args.act = 'clickIntent';
							else args.act = 'screenshot';
						} else if (raw === 'fill') {
							args.act = 'type';
						}
					}
					
					// Validate and fix type actions that are missing required parameters
					if (args.act === 'type' || args.act === 'typeByLabel' || args.act === 'typeByPlaceholder' || 
						args.act === 'typeBySelector' || args.act === 'typeByName' || args.act === 'typeByClass') {
						
						// If missing value, try to infer from context or use default
						if (args.value === undefined) {
							console.log(`[QA] Warning: ${args.act} action missing value, using default`);
							args.value = 'test@example.com';
						}
						
						// If missing target identifier, try to infer from available fields
						if (!args.label && !args.placeholder && !args.selector && !args.name && !args.class) {
							console.log(`[QA] Warning: ${args.act} action missing target identifier, attempting to infer`);
							// This will be handled by the improved error handling in tools.js
						}
					}

					// Normalize relative navigations
					if (args.act === 'navigate' && args.to && /^\//.test(args.to)) {
						args.to = `${this.config.baseUrl}${args.to}`;
					}

					if (args.act === 'screenshot') {
						const f = await screenshot(page, outDir, this._tag(turn, 'shot'));
						messages.push({ role: 'tool', tool_call_id: tc.id, content: f });
						steps.push('screenshot');
					} else {
						await act(page, args);
						artifacts.push(await screenshot(page, outDir, this._tag(turn, args.act)));
						messages.push({ role: 'tool', tool_call_id: tc.id, content: 'ok' });
						steps.push(args.act);
					}
				} else if (tc.function.name === 'screenshot') {
					const f = await screenshot(page, outDir, this._tag(turn, 'shot'));
					messages.push({ role: 'tool', tool_call_id: tc.id, content: f });
					steps.push('screenshot');
				}
			}
			turn++;
		}

		return { steps, artifacts, status };
	}

	_tag(idx, name) {
		const n = String(idx).padStart(2, '0');
		return `${n}-${name}`;
	}

	// Helper methods for codebase analysis
	_countFiles(node) {
		if (node.type === 'file') return 1;
		if (node.children) {
			return node.children.reduce((count, child) => count + this._countFiles(child), 0);
		}
		return 0;
	}

	_countDirs(node) {
		if (node.type === 'directory') return 1;
		if (node.children) {
			return node.children.reduce((count, child) => count + this._countDirs(child), 0);
		}
		return 0;
	}

	_detectFramework(packageInfo) {
		const deps = [...(packageInfo.dependencies || []), ...(packageInfo.devDependencies || [])];
		
		if (deps.some(dep => dep.includes('react'))) return 'React';
		if (deps.some(dep => dep.includes('vue'))) return 'Vue';
		if (deps.some(dep => dep.includes('angular'))) return 'Angular';
		if (deps.some(dep => dep.includes('next'))) return 'Next.js';
		if (deps.some(dep => dep.includes('nuxt'))) return 'Nuxt.js';
		if (deps.some(dep => dep.includes('svelte'))) return 'Svelte';
		
		return 'Unknown';
	}
} 