import { act, screenshot, pageContains } from './tools.js';
import { waitForIdle } from '../util/wait-for-idle.js';

export class RuleBasedPlanner {
	constructor(config) {
		this.config = config;
		this.stepIndex = 0;
	}

	async run(goal, tools) {
		const { page, outDir } = tools;
		const steps = [];
		const artifacts = [];
		let status = 'ok';

		try {
			console.log(`[QA] Running ${goal.id} - outDir: ${outDir}`);
			
			if (goal.id.includes('login')) {
				console.log(`[QA] Starting login flow`);
				await act(page, { act: 'navigate', to: `${this.config.baseUrl}/login` });
				const ss1 = await screenshot(page, outDir, this._nextTag('navigate'));
				artifacts.push(ss1);
				await waitForIdle(page);

				await act(page, { act: 'typeByLabel', label: 'Email', value: 'user@example.com' });
				const ss2 = await screenshot(page, outDir, this._nextTag('typeByLabel-email'));
				artifacts.push(ss2);
				
				await act(page, { act: 'typeByLabel', label: 'Password', value: 'password123' });
				const ss3 = await screenshot(page, outDir, this._nextTag('typeByLabel-password'));
				artifacts.push(ss3);
				
				await act(page, { act: 'clickByText', text: 'Sign in' });
				const ss4 = await screenshot(page, outDir, this._nextTag('clickByText-sign-in'));
				artifacts.push(ss4);
				
				await act(page, { act: 'waitForIdle' });
				const ss5 = await screenshot(page, outDir, this._nextTag('idle'));
				artifacts.push(ss5);

				steps.push('login flow complete');
				console.log(`[QA] Login flow complete, ${artifacts.length} screenshots saved`);
			} else if (goal.id.includes('checkout')) {
				console.log(`[QA] Starting checkout flow`);
				// ensure logged in
				await act(page, { act: 'navigate', to: `${this.config.baseUrl}/login` });
				const ss1 = await screenshot(page, outDir, this._nextTag('navigate'));
				artifacts.push(ss1);
				
				if (!(await pageContains(page, 'Dashboard'))) {
					await act(page, { act: 'typeByLabel', label: 'Email', value: 'user@example.com' });
					const ss2 = await screenshot(page, outDir, this._nextTag('typeByLabel-email'));
					artifacts.push(ss2);
					
					await act(page, { act: 'typeByLabel', label: 'Password', value: 'password123' });
					const ss3 = await screenshot(page, outDir, this._nextTag('typeByLabel-password'));
					artifacts.push(ss3);
					
					await act(page, { act: 'clickByText', text: 'Sign in' });
					const ss4 = await screenshot(page, outDir, this._nextTag('clickByText-sign-in'));
					artifacts.push(ss4);
					
					await act(page, { act: 'waitForIdle' });
					const ss5 = await screenshot(page, outDir, this._nextTag('idle'));
					artifacts.push(ss5);
				}

				await act(page, { act: 'navigate', to: `${this.config.baseUrl}/checkout` });
				const ss6 = await screenshot(page, outDir, this._nextTag('navigate-checkout'));
				artifacts.push(ss6);
				
				await act(page, { act: 'typeByLabel', label: 'Card', value: '4242424242424242' });
				const ss7 = await screenshot(page, outDir, this._nextTag('typeByLabel-card'));
				artifacts.push(ss7);
				
				await act(page, { act: 'clickByText', text: 'Pay now' });
				const ss8 = await screenshot(page, outDir, this._nextTag('clickByText-pay-now'));
				artifacts.push(ss8);
				
				await act(page, { act: 'waitForIdle' });
				const ss9 = await screenshot(page, outDir, this._nextTag('idle'));
				artifacts.push(ss9);

				steps.push('checkout flow complete');
				console.log(`[QA] Checkout flow complete, ${artifacts.length} screenshots saved`);
			}
		} catch (err) {
			status = 'error';
			steps.push(`error: ${err.message}`);
			console.error(`[QA] Error in ${goal.id}:`, err);
		}

		console.log(`[QA] ${goal.id} final result: ${artifacts.length} artifacts, status: ${status}`);
		return { steps, artifacts, status };
	}

	_nextTag(name) {
		const idx = String(this.stepIndex++).padStart(2, '0');
		return `${idx}-${name}`;
	}
} 