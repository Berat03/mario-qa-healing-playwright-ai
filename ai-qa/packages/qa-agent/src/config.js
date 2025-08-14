import fs from 'fs-extra';

const defaults = {
	baseUrl: 'http://localhost:5173',
	entryUrls: ['/', '/login', '/products', '/checkout'],
	report: { embedImages: true },
	planner: { useLLM: false, provider: 'openai', model: 'gpt-4o-mini', temperature: 0.1, maxSteps: 40 },
	timeBudgetMinutes: 5
};

export async function loadConfig(configPath) {
	let user = {};
	if (await fs.pathExists(configPath)) {
		user = await fs.readJSON(configPath);
	} else {
		console.warn(`[QA] Config file not found at ${configPath}, using defaults.`);
	}
	const config = { ...defaults, ...user, report: { ...defaults.report, ...(user.report || {}) }, planner: { ...defaults.planner, ...(user.planner || {}) } };
	if (!config.baseUrl || !/^https?:\/\//.test(config.baseUrl)) {
		throw new Error('Invalid baseUrl in config. Must be an http(s) URL.');
	}
	return config;
} 