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
	const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : null;
	const configPath = args.includes('--config') ? args[args.indexOf('--config') + 1] : null;
	const goalText = args.includes('--goal') ? args.slice(args.indexOf('--goal') + 1).find(a => !a.startsWith('--')) : null;
	const goalsFile = args.includes('--goalsFile') ? args[args.indexOf('--goalsFile') + 1] : null;
	const cmd = args[0] || 'run';
	return { cmd, out, configPath, goalText, goalsFile };
}

async function ensureDir(dir) {
	await fs.mkdirp(dir);
}

async function loadGoals({ config, goalText, goalsFile }) {
	if (goalText) {
		const id = goalText.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
		return [{ id: id || 'goal', description: goalText }];
	}
	if (goalsFile) {
		const raw = await fs.readJson(path.resolve(process.cwd(), goalsFile));
		return Array.isArray(raw) ? raw : (raw.goals || []);
	}
	if (Array.isArray(config.goals) && config.goals.length) return config.goals;
	// minimal fallback
	return [
		{ id: 'open-home', description: 'Open app and capture screenshot', successSignals: [] }
	];
}

async function main() {
	const { cmd, out, configPath, goalText, goalsFile } = parseArgs(process.argv);
	const root = path.resolve(__dirname, '..');
	const configFile = configPath ? path.resolve(process.cwd(), configPath) : path.join(root, 'qa.config.json');
	const config = await loadConfig(configFile);

	if (cmd === 'baseline') {
		console.log('Baseline generation is a no-op in v0.1.');
		process.exit(0);
	}

	const runOutDir = out ? path.resolve(path.join(root, out)) : path.join(root, 'artifacts', `run-${Date.now()}`);
	await ensureArtifactsDir(runOutDir);

	const goals = await loadGoals({ config, goalText, goalsFile });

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