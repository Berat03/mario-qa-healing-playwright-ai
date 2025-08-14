import OpenAI from 'openai';
import { probeDom, act, screenshot } from './tools.js';
import { getDemoAppDiff, getDemoAppHints } from '../util/diff.js';

const SYSTEM_PROMPT = `You are an autonomous QA planner for a web app.
Reach the goal’s success signals using minimal reliable steps.
Prefer selectors by role/name, by label, placeholder, or exact text. Avoid brittle CSS when possible.
After each action, probe the DOM and decide the next step.
If an element is missing, try semantically similar text or fallback selectors (placeholder/name/class). Stop when success signals are met.
Keep steps <= maxSteps. Only return tool calls.`;

export class GPTPlanner {
	constructor(config) {
		this.config = config;
		this.client = new OpenAI();
	}

	async run(goal, tools) {
		const { page, outDir } = tools;
		const artifacts = [];
		const steps = [];
		let status = 'ok';
		const maxSteps = this.config.planner?.maxSteps || 40;

		await act(page, { act: 'navigate', to: `${this.config.baseUrl}/` });
		artifacts.push(await screenshot(page, outDir, this._tag(0, 'navigate')));

		// Provide initial DOM context without requiring a tool_call
		try {
			const initialDom = await probeDom(page);
			messages.push({ role: 'user', content: JSON.stringify({ domPreview: initialDom.slice(0, 40) }) });
		} catch {}

		let turn = 1;
		let messages = [
			{ role: 'system', content: SYSTEM_PROMPT },
			{ role: 'user', content: JSON.stringify({ goal, maxSteps }) }
		];

		// Feed a concise diff summary of the demo app changes, if available, to help generalize decisions
		try {
			const diff = getDemoAppDiff(process.cwd());
			if (diff) messages.push({ role: 'user', content: JSON.stringify({ hint: 'demo-app-diff', diff: diff.slice(0, 4000) }) });
			const hints = getDemoAppHints(process.cwd());
			if (hints) messages.push({ role: 'user', content: JSON.stringify({ hint: 'demo-app-hints', ...hints }) });
		} catch {}

		while (turn <= maxSteps) {
			const toolsDef = [
				{ type: 'function', function: { name: 'probeDom', description: 'Probe the DOM for interactive elements', parameters: { type: 'object', properties: {}, additionalProperties: false } } },
				{ type: 'function', function: { name: 'act', description: 'Perform an action', parameters: { type: 'object', properties: { act: { type: 'string' }, to: { type: 'string' }, role: { type: 'string' }, name: { type: 'string' }, text: { type: 'string' }, label: { type: 'string' }, value: {}, ms: { type: 'number' }, selector: { type: 'string' }, placeholder: { type: 'string' }, class: { type: 'string' }, n: { type: 'number' }, option: { type: 'string' }, scope: { type: 'string' } }, required: ['act'] } } },
				{ type: 'function', function: { name: 'screenshot', description: 'Take a screenshot for context', parameters: { type: 'object', properties: {}, additionalProperties: false } } }
			];

			const res = await this.client.chat.completions.create({
				model: this.config.planner?.model || 'gpt-4o-mini',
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
} 