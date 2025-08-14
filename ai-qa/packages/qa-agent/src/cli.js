#!/usr/bin/env node
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'fs-extra';
import { chromium } from 'playwright';
import { loadConfig } from './config.js';
import { planAndExecute } from './planner/iface.js';
import { launchExecutor } from './executor/playwright.js';
import { ensureArtifactsDir } from './util/artifacts.js';
import { writeHtmlReport } from './reporters/html-report.js';

// Load environment variables from .env file
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.join(__dirname, '..', '..', '..');
dotenv.config({ path: path.join(projectRoot, '.env') });

function parseArgs(argv) {
	const args = argv.slice(2);
	const cmd = args[0] || 'run';
	const outIdx = args.indexOf('--out');
	const configIdx = args.indexOf('--config');
	const out = outIdx !== -1 ? args[outIdx + 1] : undefined;
	const configPath = configIdx !== -1 ? args[configIdx + 1] : undefined;
	return { cmd, out, configPath };
}

async function ensureDir(dir) {
	await fs.mkdirp(dir);
}

async function main() {
	const { cmd, out, configPath } = parseArgs(process.argv);
	const root = path.resolve(__dirname, '..');
	const configFile = configPath ? path.resolve(process.cwd(), configPath) : path.join(root, 'qa.config.json');
	const config = await loadConfig(configFile);

	if (cmd === 'baseline') {
		console.log('Baseline generation is a no-op in v0.1.');
		process.exit(0);
	}

	const runOutDir = out ? path.resolve(path.join(root, out)) : path.join(root, 'artifacts', `run-${Date.now()}`);
	await ensureArtifactsDir(runOutDir);

	const goals = [
		{ id: 'admin-open', description: 'Open admin panel users tab and see table', successSignals: ['Admin Dashboard', 'Actions'] },
		{ id: 'admin-search', description: 'Search for John in admin users', successSignals: ['John Doe'] },
		{ id: 'admin-sort-combobox', description: 'Open sort combobox and choose email', successSignals: ['Sort by: email'] },
		{ id: 'admin-pagination', description: 'Use pagination next/previous', successSignals: ['Page 1 of', 'Page 2 of'] },
		{ id: 'admin-create', description: 'Create a new user via modal', successSignals: ['User created'] },
		{ id: 'admin-edit', description: 'Edit a user via modal', successSignals: ['User updated'] },
		{ id: 'admin-row-menu', description: 'Use row kebab menu and deactivate a user', successSignals: ['User deactivated'] }
	];

	const { browser, context, page, close } = await launchExecutor({ outDir: runOutDir });

	const tools = {
		page,
		context,
		outDir: runOutDir
	};

	const episodes = [];
	for (const goal of goals) {
		console.log(`[QA] Running goal: ${goal.id}`);
		const episode = await planAndExecute({ goal, tools, config });
		episodes.push({ goal, episode });
	}

	await writeHtmlReport({ outDir: runOutDir, episodes, embedImages: !!(config.report && config.report.embedImages) });

	await close();
	console.log(`[QA] Report written to ${path.join(runOutDir, 'report.html')}`);
	process.exit(0);
}

main().catch(err => {
	console.error('[QA] Fatal error:', err);
	process.exit(1);
}); 