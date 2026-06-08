#!/usr/bin/env node
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'fs-extra';
import { chromium } from 'playwright';
import readline from 'node:readline';
import { loadConfig } from './config.js';
import { planAndExecute } from './planner/iface.js';
import { launchExecutor } from './executor/playwright.js';
import { ensureArtifactsDir } from './util/artifacts.js';
import { writeHtmlReport } from './reporters/html-report.js';
import { CodebaseAnalyzer } from './util/codebase-analyzer.js';
import { runRepro } from './repro/index.js';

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
	const menu = args.includes('--menu') || args.includes('-m');
	const traceFile = args.includes('--trace') ? args[args.indexOf('--trace') + 1] : null;
	return { cmd, out, configPath, goalText, goalsFile, menu, traceFile };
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
	const { cmd, out, configPath, goalText, goalsFile, menu, traceFile } = parseArgs(process.argv);
	const root = path.resolve(__dirname, '..');
	const configFile = configPath ? path.resolve(process.cwd(), configPath) : path.join(root, 'qa.config.json');
	const config = await loadConfig(configFile);

	// Handle menu mode
	if (cmd === 'menu' || menu) {
		await showMainMenu(config);
		return;
	}

	// ── Stack-trace repro mode ────────────────────────────────────────────
	if (traceFile || cmd === 'repro') {
		const traceArg = traceFile || process.argv[process.argv.indexOf('repro') + 1];
		if (!traceArg) {
			console.error('[repro] Usage: pnpm repro --trace <path-to-trace-file>');
			process.exit(1);
		}
		const rawTrace = await fs.readFile(path.resolve(process.cwd(), traceArg), 'utf8');
		const reproOutDir = out
			? path.resolve(path.join(root, out))
			: path.join(root, 'artifacts', `repro-${Date.now()}`);
		await runRepro({ stackTrace: rawTrace, config, outDir: reproOutDir });
		process.exit(0);
	}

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

// Main menu function
async function showMainMenu(config) {
	console.log('\n🚀 AI QA Agent - Enhanced Features Menu');
	console.log('=====================================\n');
	
	const rl = readline.createInterface({
		input: process.stdin,
		output: process.stdout
	});
	
	try {
		// First, let user select project path
		await selectProjectPath(rl, config);
		
		while (true) {
			console.log('\n📋 Available Options:');
			console.log('1. 🎯 Generate Test Goals from Recent Changes');
			console.log('2. ✏️  Create Custom Test Goals');
			console.log('3. 🚀 Run Tests (Default Mode)');
			console.log('4. 📊 View Project Overview');
			console.log('5. 🔄 Change Project Path');
			console.log('6. 📚 View Test History & Artifacts');
			console.log('7. ❌ Exit\n');
			
			const choice = await question(rl, 'Select an option (1-7): ');
			
			switch (choice.trim()) {
				case '1':
					await createGoalsFromDiff(config, rl);
					break;
				case '2':
					await interactiveGoalCreation(config, rl);
					break;
				case '3':
					console.log('\n🚀 Running tests in default mode...');
					await runDefaultTests(config);
					return; // Exit menu after running tests
				case '4':
					await showProjectOverview(config);
					break;
				case '5':
					await selectProjectPath(rl, config);
					break;
				case '6':
					await showTestHistory(config, rl);
					break;
				case '7':
					console.log('\n👋 Goodbye!');
					return;
				default:
					console.log('\n❌ Invalid option. Please select 1-7.\n');
			}
			
			// Ask if user wants to continue
			const continueMenu = await question(rl, '\n🔙 Return to main menu? (y/n): ');
			if (continueMenu !== 'y') {
				console.log('\n👋 Goodbye!');
				break;
			}
			console.log('\n' + '='.repeat(50) + '\n');
		}
	} catch (error) {
		console.error('❌ Error in menu:', error);
	} finally {
		rl.close();
	}
}

// Project path selection function
async function selectProjectPath(rl, config) {
	console.log('\n📁 Project Path Selection');
	console.log('==========================\n');
	
	const analyzer = new CodebaseAnalyzer(process.cwd());
	const availablePaths = await analyzer.getAvailablePaths();
	
	if (availablePaths.length === 0) {
		console.log('❌ No valid project paths found.');
		console.log('Please navigate to a directory with package.json, .git, or src folder.\n');
		return;
	}
	
	console.log('📍 Available Project Paths:');
	availablePaths.forEach((pathInfo, index) => {
		const icon = pathInfo.type === 'current' ? '📍' : pathInfo.type === 'parent' ? '⬆️' : '📁';
		console.log(`${index + 1}. ${icon} ${pathInfo.name} (${pathInfo.path})`);
	});
	
	console.log(`${availablePaths.length + 1}. 📝 Enter custom path manually`);
	console.log(`${availablePaths.length + 2}. 🔄 Use current directory\n`);
	
	const choice = await question(rl, `Select project path (1-${availablePaths.length + 2}): `);
	const choiceNum = parseInt(choice.trim());
	
	let selectedPath;
	
	if (choiceNum >= 1 && choiceNum <= availablePaths.length) {
		selectedPath = availablePaths[choiceNum - 1].path;
		console.log(`✅ Selected: ${selectedPath}`);
	} else if (choiceNum === availablePaths.length + 1) {
		selectedPath = await question(rl, 'Enter custom path: ');
		if (!await fs.pathExists(selectedPath)) {
			console.log('❌ Path does not exist. Using current directory.');
			selectedPath = process.cwd();
		}
	} else if (choiceNum === availablePaths.length + 2) {
		selectedPath = process.cwd();
		console.log('✅ Using current directory');
	} else {
		console.log('❌ Invalid choice. Using current directory.');
		selectedPath = process.cwd();
	}
	
	// Update config and analyzer
	config.index = config.index || {};
	config.index.projectRoot = selectedPath;
	analyzer.setProjectRoot(selectedPath);
	
	console.log(`\n🎯 Project root set to: ${selectedPath}`);
	
	// Show quick project info
	try {
		const packageInfo = await analyzer.getPackageInfo();
		if (packageInfo) {
			console.log(`📦 Project: ${packageInfo.name} v${packageInfo.version}`);
			console.log(`🏗️  Framework: ${packageInfo.scripts?.insights?.framework || 'Unknown'}`);
		}
	} catch (error) {
		console.log('ℹ️  Could not read project information');
	}
}

// Utility functions - LLM-powered test goal generation

// Helper function to display structure tree
function displayStructure(node, depth) {
	const indent = '  '.repeat(depth);
	const icon = node.type === 'directory' ? '📁' : '📄';
	const size = node.type === 'file' ? ` (${formatBytes(node.size)})` : '';
	
	console.log(`${indent}${icon} ${node.name}${size}`);
	
	if (node.children && node.children.length > 0) {
		node.children.forEach(child => displayStructure(child, depth + 1));
	}
}

// Helper function to display overview
function displayOverview(overview) {
	if (overview.error) {
		console.log(`❌ Error: ${overview.error}`);
		return;
	}
	
	console.log(`📊 Total Files: ${overview.totalFiles}`);
	console.log(`📁 Directories: ${overview.byType.directories}`);
	console.log(`📄 Files: ${overview.byType.files}`);
	console.log(`💾 Total Size: ${formatBytes(overview.totalSize)}`);
	
	if (overview.complexity) {
		console.log(`🧠 Complexity Score: ${overview.complexity.complexityScore}`);
		console.log(`📝 Code Files: ${overview.complexity.totalFiles}`);
		console.log(`📏 Total Lines: ${overview.complexity.totalLines}`);
	}
	
	if (overview.fileTypes) {
		console.log('\n📋 File Types:');
		Object.entries(overview.fileTypes)
			.sort(([,a], [,b]) => b - a)
			.slice(0, 10)
			.forEach(([ext, count]) => {
				console.log(`   ${ext}: ${count}`);
			});
	}
}

// Helper function to display package info
function displayPackageInfo(packageInfo) {
	console.log(`📦 Name: ${packageInfo.name}`);
	console.log(`🏷️  Version: ${packageInfo.version}`);
	console.log(`📝 License: ${packageInfo.license}`);
	console.log(`📦 Package Manager: ${packageInfo.packageManager}`);
	
	if (packageInfo.scripts) {
		console.log('\n🚀 Scripts:');
		Object.entries(packageInfo.scripts).forEach(([name, info]) => {
			console.log(`   ${name}: ${info.description} (${info.type})`);
		});
	}
	
	if (packageInfo.dependencies) {
		console.log(`\n📚 Dependencies: ${packageInfo.dependencies.length}`);
		if (packageInfo.dependencies.length > 0) {
			console.log(`   ${packageInfo.dependencies.slice(0, 5).join(', ')}${packageInfo.dependencies.length > 5 ? '...' : ''}`);
		}
	}
	
	if (packageInfo.devDependencies) {
		console.log(`\n🔧 Dev Dependencies: ${packageInfo.devDependencies.length}`);
		if (packageInfo.devDependencies.length > 0) {
			console.log(`   ${packageInfo.devDependencies.slice(0, 5).join(', ')}${packageInfo.devDependencies.length > 5 ? '...' : ''}`);
		}
	}
}

// Helper function to display recent changes
function displayRecentChanges(recentChanges) {
	if (recentChanges.changedFiles.length === 0) {
		console.log('📭 No recent changes detected');
		return;
	}
	
	console.log(`📝 Changed Files: ${recentChanges.changedFiles.length}`);
	recentChanges.changedFiles.slice(0, 10).forEach(file => {
		console.log(`   📄 ${file}`);
	});
	
	if (recentChanges.recentDiffFiles.length > 0) {
		console.log(`\n🔄 Last Commit Changes: ${recentChanges.recentDiffFiles.length}`);
		recentChanges.recentDiffFiles.forEach(file => {
			console.log(`   📄 ${file}`);
		});
	}
	
	if (recentChanges.commits && recentChanges.commits.length > 0) {
		console.log('\n📋 Recent Commits:');
		recentChanges.commits.slice(0, 5).forEach(commit => {
			console.log(`   ${commit.hash} - ${commit.author} (${commit.date}): ${commit.subject}`);
		});
	}
	
	if (recentChanges.diffContent) {
		console.log('\n🔍 Diff Content Preview:');
		const preview = recentChanges.diffContent.split('\n').slice(0, 20).join('\n');
		console.log(preview);
		if (recentChanges.diffContent.split('\n').length > 20) {
			console.log('... (truncated)');
		}
	}
}

// Helper function to format bytes
function formatBytes(bytes) {
	if (bytes === 0) return '0 Bytes';
	const k = 1024;
	const sizes = ['Bytes', 'KB', 'MB', 'GB'];
	const i = Math.floor(Math.log(bytes) / Math.log(k));
	return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// Helper function to save goals to qa.config.json
async function saveGoalsToConfig(config, goals, source) {
	try {
		// Find the qa.config.json file
		const configPath = path.resolve(config.index?.projectRoot || process.cwd(), 'qa.config.json');
		
		if (!await fs.pathExists(configPath)) {
			console.log('❌ qa.config.json not found in project root');
			return;
		}
		
		// Read current config
		const currentConfig = await fs.readJson(configPath);
		
		// Initialize goals array if it doesn't exist
		if (!currentConfig.goals) {
			currentConfig.goals = [];
		}
		
		// Add new goals with source metadata
		const goalsToAdd = goals.map(goal => ({
			...goal,
			addedToConfig: new Date().toISOString(),
			source: source
		}));
		
		// Append new goals to existing ones
		currentConfig.goals.push(...goalsToAdd);
		
		// Save updated config
		await fs.writeJson(configPath, currentConfig, { spaces: 2 });
		
		console.log(`✅ ${goals.length} goals saved to qa.config.json`);
		console.log(`📝 Total goals in config: ${currentConfig.goals.length}`);
		
	} catch (error) {
		console.log('❌ Could not save to config:', error.message);
	}
}

async function createGoalsFromDiff(config, rl) {
	console.log('🎯 Generating test goals from current commit...');
	
	const projectRoot = config.index?.projectRoot || process.cwd();
	const analyzer = new CodebaseAnalyzer(projectRoot);
	
	try {
		console.log(`📁 Analyzing current commit in: ${projectRoot}\n`);
		
		// Get diff between current commit and previous commit
		const [recentChanges, codebaseStructure, codebaseOverview, packageInfo] = await Promise.all([
			analyzer.getRecentChanges(2, true), // Get last 2 commits to compare
			analyzer.getCodebaseStructure(3),   // Shallow structure for context
			analyzer.getCodebaseOverview(),
			analyzer.getPackageInfo()
		]);
		
		if (recentChanges.recentDiffFiles.length === 0) {
			console.log('📭 No changes detected between current and previous commit. Make sure you have committed your changes.');
			return;
		}
		
		console.log(`🔄 Diff between current and previous commit: ${recentChanges.recentDiffFiles.length} files changed`);
		console.log(`🌿 Branch: ${recentChanges.branch || 'unknown'}`);
		console.log(`📝 Commit Range: ${recentChanges.commitRange || 'unknown'}`);
		console.log(`📝 Changed files: ${recentChanges.recentDiffFiles.join(', ')}\n`);
		
		// Show what we're sending to the LLM
		console.log('🧠 Sending to LLM for analysis:');
		console.log('   • File structure and project overview');
		console.log('   • Diff between current and previous commit');
		console.log('   • Package information and framework details');
		console.log(`   • Branch context: ${recentChanges.branch || 'unknown'}\n`);
		
		// Generate test suggestions using LLM context
		const testSuggestions = await analyzer.generateTestSuggestions(recentChanges.recentDiffFiles, true);
		
		if (testSuggestions.length === 0) {
			console.log('❌ No test suggestions generated. The changed files may not be testable components.');
			return;
		}
		
		console.log('🎯 LLM-Generated Test Goals:');
		console.log('=============================\n');
		
		const goals = [];
		for (const suggestion of testSuggestions) {
			const goal = {
				id: `test-${suggestion.file.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase()}`,
				description: `Test ${suggestion.type} functionality in ${suggestion.file}`,
				successSignals: suggestion.suggestions.map(s => s.toLowerCase()),
				file: suggestion.file,
				type: suggestion.type,
				framework: suggestion.framework,
				complexity: suggestion.complexity,
				context: suggestion.context,
				generatedAt: new Date().toISOString(),
				source: 'llm-diff-analysis'
			};
			
			goals.push(goal);
			
			// Display enhanced goal information
			console.log(`🎯 ${goal.id}:`);
			console.log(`   📄 File: ${goal.file}`);
			console.log(`   🏗️  Type: ${goal.type} (${goal.framework})`);
			console.log(`   🧠 Complexity: ${goal.complexity}`);
			console.log(`   📝 Description: ${goal.description}`);
			console.log(`   ✅ Success Signals: ${goal.successSignals.join(', ')}`);
			
			if (goal.context && Object.keys(goal.context).length > 0) {
				console.log(`   🔍 Context: ${Object.entries(goal.context).map(([k, v]) => `${k}: ${v}`).join(', ')}`);
			}
			console.log('');
		}
		
		// Create enhanced output with LLM analysis metadata
		const outputData = {
			metadata: {
				generatedAt: new Date().toISOString(),
				projectRoot,
				totalGoals: goals.length,
				source: 'llm-diff-analysis',
				analysisMethod: 'LLM with codebase context',
				gitInfo: {
					changedFiles: recentChanges.recentDiffFiles.length,
					lastCommit: recentChanges.lastCommit,
					branch: recentChanges.branch,
					commitRange: recentChanges.commitRange,
					diffContent: recentChanges.diffContent ? 'Included' : 'Not available',
					timeRange: 'Diff between current and previous commit'
				},
				codebaseContext: {
					structureDepth: 3,
					overview: 'Included',
					packageInfo: 'Included',
					framework: packageInfo?.scripts?.insights?.framework || 'Unknown'
				}
			},
			goals,
			analysisContext: {
				recentChanges: {
					summary: recentChanges.summary,
					changedFiles: recentChanges.recentDiffFiles,
					commits: recentChanges.commits.slice(0, 1)
				},
				codebaseStructure: codebaseStructure,
				codebaseOverview: codebaseOverview,
				packageInfo: packageInfo
			}
		};
		
		// Save to file
		const outputFile = `llm-generated-goals-${Date.now()}.json`;
		await fs.writeJson(outputFile, outputData, { spaces: 2 });
		
		console.log(`\n💾 LLM analysis and goals saved to: ${outputFile}`);
		console.log(`📊 Generated ${goals.length} test goals using LLM analysis`);
		console.log(`🧠 Analysis included: File structure + Diff between commits + Package context\n`);
		
		// Offer to run the goals immediately
		const runNow = await question(rl, '\n🚀 Run these LLM-generated goals now? (y/n): ');
		if (runNow === 'y') {
			console.log('\n🚀 Running LLM-generated goals...');
			const tempConfig = { ...config, goals };
			await runGoals(tempConfig, goals);
		}
		
		// Offer to save to config
		const saveToConfig = await question(rl, '\n💾 Save these goals to your qa.config.json? (y/n): ');
		if (saveToConfig === 'y') {
			await saveGoalsToConfig(config, goals, 'LLM-generated');
		}
		
	} catch (error) {
		console.error('❌ Error generating goals with LLM:', error);
	}
}

async function interactiveGoalCreation(config, rl) {
	console.log('🎯 Interactive Goal Creation Mode');
	console.log('Press Ctrl+C to exit\n');
	
	try {
		const goals = [];
		let goalCount = 0;
		
		while (true) {
			goalCount++;
			console.log(`\n📝 Creating Goal #${goalCount}:`);
			
			const id = await question(rl, 'Goal ID (e.g., test-login): ');
			const description = await question(rl, 'Description: ');
			const successSignals = await question(rl, 'Success signals (comma-separated): ');
			
			const goal = {
				id: id || `goal-${goalCount}`,
				description: description || `Goal ${goalCount}`,
				successSignals: successSignals ? successSignals.split(',').map(s => s.trim()) : []
			};
			
			goals.push(goal);
			
			const continueCreating = await question(rl, 'Create another goal? (y/n): ');
			if (continueCreating !== 'y') break;
		}
		
		// Save goals
		const outputFile = `interactive-goals-${Date.now()}.json`;
		await fs.writeJson(outputFile, goals, { spaces: 2 });
		console.log(`\n💾 Goals saved to: ${outputFile}`);
		
		// Option to run immediately
		const runNow = await question(rl, 'Run these goals now? (y/n): ');
		if (runNow === 'y') {
			console.log('\n🚀 Running generated goals...');
			// Save to temp config and run
			const tempConfig = { ...config, goals };
			await runGoals(tempConfig, goals);
		}
		
		// Option to save to config
		const saveToConfig = await question(rl, 'Save these goals to your qa.config.json? (y/n): ');
		if (saveToConfig === 'y') {
			await saveGoalsToConfig(config, goals, 'interactive-creation');
		}
		
	} catch (error) {
		console.error('❌ Error in interactive mode:', error);
	}
}

async function question(rl, prompt) {
	return new Promise((resolve) => {
		// Use the existing readline interface for all questions
		rl.question(prompt, (answer) => {
			// For y/n questions, validate and retry if needed
			if (prompt.includes('(y/n)')) {
				const cleanAnswer = answer.trim().toLowerCase();
				
				if (cleanAnswer === 'y' || cleanAnswer === 'yes') {
					resolve('y');
				} else if (cleanAnswer === 'n' || cleanAnswer === 'no') {
					resolve('n');
				} else {
					// Invalid input, ask again
					console.log('❌ Please enter "y" for yes or "n" for no.');
					// Recursively ask the same question with a small delay
					setTimeout(() => {
						question(rl, prompt).then(resolve);
					}, 100);
				}
			} else {
				// For non-y/n questions, return the answer as-is
				resolve(answer);
			}
		});
	});
}

async function runGoals(config, goals) {
	// INTERACTIVE TEST EXECUTION FUNCTION
	console.log('\n🚀 Starting interactive test execution...');
	console.log(`🌐 Target URL: ${config.baseUrl || 'Not configured'}`);
	
	// Check if demo app is running
	if (config.baseUrl && config.baseUrl.includes('localhost')) {
		console.log('\n⚠️  IMPORTANT: Make sure your demo app is running first!');
		console.log('   To start the demo app, run:');
		console.log('   cd ai-qa');
		console.log('   pnpm --filter @ai-qa/demo-app dev');
		console.log('   Then wait for it to start and try again.\n');
	}
	
	const root = path.resolve(__dirname, '..');
	const runOutDir = path.join(root, 'artifacts', `interactive-run-${Date.now()}`);
	await ensureArtifactsDir(runOutDir);

	try {
		const { browser, context, page, close } = await launchExecutor({ outDir: runOutDir });

		const tools = {
			page,
			context,
			outDir: runOutDir
		};

		const episodes = [];
		for (const goal of goals) {
			console.log(`[QA] Running goal: ${goal.id}`);
			try {
				const episode = await planAndExecute({ goal, tools, config });
				episodes.push({ goal, episode });
			} catch (error) {
				console.error(`❌ Error running goal ${goal.id}:`, error.message);
				if (error.message.includes('ERR_CONNECTION_REFUSED')) {
					console.log('\n🔌 Connection refused! This usually means:');
					console.log('   1. The demo app is not running');
					console.log('   2. The demo app is running on a different port');
					console.log('   3. The demo app crashed');
					console.log('\n💡 Solution: Start the demo app first with:');
					console.log('   cd ai-qa');
					console.log('   pnpm --filter @ai-qa/demo-app dev');
					console.log('   Then wait for it to start and try again.\n');
				}
				break;
			}
		}

		if (episodes.length > 0) {
			await writeHtmlReport({ outDir: runOutDir, episodes, embedImages: !!(config.report && config.report.embedImages) });
			console.log(`[QA] Report written to ${path.join(runOutDir, 'report.html')}`);
			
			// Save goals for potential rerun
			try {
				await fs.writeJson(path.join(runOutDir, 'goals.json'), goals, { spaces: 2 });
				console.log(`[QA] Goals saved for potential rerun`);
			} catch (error) {
				console.log(`[QA] Warning: Could not save goals for rerun: ${error.message}`);
			}
		}
		
		await close();
	} catch (error) {
		console.error('❌ Failed to launch browser:', error.message);
		if (error.message.includes('ERR_CONNECTION_REFUSED')) {
			console.log('\n🔌 Connection refused! This usually means:');
			console.log('   1. The demo app is not running');
			console.log('   2. The demo app is running on a different port');
			console.log('   3. The demo app crashed');
			console.log('\n💡 Solution: Start the demo app first with:');
			console.log('   cd ai-qa');
			console.log('   pnpm --filter @ai-qa/demo-app dev');
			console.log('   Then wait for it to start and try again.\n');
		}
	}
}

async function runDefaultTests(config) {
	// DEFAULT TEST EXECUTION FUNCTION
	console.log('\n🚀 Starting test execution...');
	console.log(`🌐 Target URL: ${config.baseUrl || 'Not configured'}`);
	
	// Check if demo app is running
	if (config.baseUrl && config.baseUrl.includes('localhost')) {
		console.log('\n⚠️  IMPORTANT: Make sure your demo app is running first!');
		console.log('   To start the demo app, run:');
		console.log('   cd ai-qa');
		console.log('   pnpm --filter @ai-qa/demo-app dev');
		console.log('   Then wait for it to start and come back here.\n');
	}
	
	const root = path.resolve(__dirname, '..');
	const runOutDir = path.join(root, 'artifacts', `default-run-${Date.now()}`);
	await ensureArtifactsDir(runOutDir);

	const goals = await loadGoals({ config, goalText: null, goalsFile: null });
	
	try {
		const { browser, context, page, close } = await launchExecutor({ outDir: runOutDir });

		const tools = {
			page,
			context,
			outDir: runOutDir
		};

		const episodes = [];
		for (const goal of goals) {
			console.log(`[QA] Running goal: ${goal.id}`);
			try {
				const episode = await planAndExecute({ goal, tools, config });
				episodes.push({ goal, episode });
			} catch (error) {
				console.error(`❌ Error running goal ${goal.id}:`, error.message);
				if (error.message.includes('ERR_CONNECTION_REFUSED')) {
					console.log('\n🔌 Connection refused! This usually means:');
					console.log('   1. The demo app is not running');
					console.log('   2. The demo app is running on a different port');
					console.log('   3. The demo app crashed');
					console.log('\n💡 Solution: Start the demo app first with:');
					console.log('   cd ai-qa');
					console.log('   pnpm --filter @ai-qa/demo-app dev');
					console.log('   Then wait for it to start and try again.\n');
				}
				break;
			}
		}

		if (episodes.length > 0) {
			await writeHtmlReport({ outDir: runOutDir, episodes, embedImages: !!(config.report && config.report.embedImages) });
			console.log(`[QA] Report written to ${path.join(runOutDir, 'report.html')}`);
			
			// Save goals for potential rerun
			try {
				await fs.writeJson(path.join(runOutDir, 'goals.json'), goals, { spaces: 2 });
				console.log(`[QA] Goals saved for potential rerun`);
			} catch (error) {
				console.log(`[QA] Warning: Could not save goals for rerun: ${error.message}`);
			}
		}
		
		await close();
	} catch (error) {
		console.error('❌ Failed to launch browser:', error.message);
		if (error.message.includes('ERR_CONNECTION_REFUSED')) {
			console.log('\n🔌 Connection refused! This usually means:');
			console.log('   1. The demo app is not running');
			console.log('   2. The demo app is running on a different port');
			console.log('   3. The demo app crashed');
			console.log('\n💡 Solution: Start the demo app first with:');
			console.log('   cd ai-qa');
			console.log('   pnpm --filter @ai-qa/demo-app dev');
			console.log('   Then wait for it to start and try again.\n');
		}
	}
}

async function showProjectOverview(config) {
	console.log('\n📊 Project Overview');
	console.log('==================\n');
	
	const projectRoot = config.index?.projectRoot || process.cwd();
	const analyzer = new CodebaseAnalyzer(projectRoot);
	
	try {
		const [packageInfo, recentChanges] = await Promise.all([
			analyzer.getPackageInfo(),
			analyzer.getRecentChanges(1)
		]);
		
		if (packageInfo) {
			console.log('📦 Project Details:');
			console.log(`   Name: ${packageInfo.name}`);
			console.log(`   Version: ${packageInfo.version}`);
			console.log(`   Scripts: ${Object.keys(packageInfo.scripts).join(', ')}`);
			console.log(`   Dependencies: ${packageInfo.dependencies.length}`);
			console.log(`   Dev Dependencies: ${packageInfo.devDependencies.length}\n`);
		}
		
		if (recentChanges && recentChanges.recentDiffFiles.length > 0) {
			console.log('🔄 Recent Changes:');
			console.log(`   Files modified in last commit: ${recentChanges.recentDiffFiles.length}`);
			recentChanges.recentDiffFiles.forEach(file => {
				console.log(`   - ${file}`);
			});
		} else {
			console.log('🔄 Recent Changes: No recent changes detected');
		}
		
		console.log(`\n🎯 Current Goals: ${config.goals ? config.goals.length : 0}`);
		if (config.goals && config.goals.length > 0) {
			config.goals.forEach(goal => {
				console.log(`   - ${goal.id}: ${goal.description}`);
			});
		}
		
	} catch (error) {
		console.error('❌ Error getting project overview:', error);
	}
}

async function showTestHistory(config, rl) {
	console.log('\n📚 Test History & Artifacts');
	console.log('==========================\n');
	
	const root = path.resolve(__dirname, '..');
	const artifactsDir = path.join(root, 'artifacts');
	
	try {
		// Check if artifacts directory exists
		if (!await fs.pathExists(artifactsDir)) {
			console.log('📭 No artifacts directory found. Run some tests first to generate artifacts.');
			return;
		}
		
		// Get all artifact directories
		const items = await fs.readdir(artifactsDir);
		const artifactDirs = [];
		
		for (const item of items) {
			const itemPath = path.join(artifactsDir, item);
			const stats = await fs.stat(itemPath);
			
			if (stats.isDirectory() && item.startsWith('run-') || item.startsWith('dev-run') || item.startsWith('interactive-run') || item.startsWith('default-run')) {
				// Try to read report.html to get more details
				const reportPath = path.join(itemPath, 'report.html');
				let hasReport = false;
				let reportSize = 0;
				
				if (await fs.pathExists(reportPath)) {
					hasReport = true;
					const reportStats = await fs.stat(reportPath);
					reportSize = reportStats.size;
				}
				
				artifactDirs.push({
					name: item,
					path: itemPath,
					created: stats.birthtime,
					modified: stats.mtime,
					hasReport,
					reportSize,
					size: stats.size
				});
			}
		}
		
		// Sort by most recent first
		artifactDirs.sort((a, b) => b.modified.getTime() - a.modified.getTime());
		
		if (artifactDirs.length === 0) {
			console.log('📭 No test runs found. Run some tests first to generate artifacts.');
			return;
		}
		
		console.log(`📊 Found ${artifactDirs.length} test runs:\n`);
		
		// Display artifact list
		artifactDirs.forEach((dir, index) => {
			const date = dir.modified.toLocaleDateString();
			const time = dir.modified.toLocaleTimeString();
			const reportIcon = dir.hasReport ? '📄' : '❌';
			const size = formatBytes(dir.size);
			
			console.log(`${index + 1}. 📁 ${dir.name}`);
			console.log(`   📅 ${date} at ${time}`);
			console.log(`   📊 Report: ${reportIcon} ${dir.hasReport ? 'Available' : 'Not found'}`);
			console.log(`   💾 Size: ${size}\n`);
		});
		
		// Let user select an artifact
		const choice = await question(rl, `Select a test run to view (1-${artifactDirs.length}) or 0 to go back: `);
		const choiceNum = parseInt(choice.trim());
		
		if (choiceNum === 0) {
			return;
		}
		
		if (choiceNum >= 1 && choiceNum <= artifactDirs.length) {
			const selectedDir = artifactDirs[choiceNum - 1];
			await showArtifactDetails(selectedDir, config, rl);
		} else {
			console.log('❌ Invalid choice.');
		}
		
	} catch (error) {
		console.error('❌ Error reading test history:', error);
	}
}

async function showArtifactDetails(artifactDir, config, rl) {
	console.log(`\n📁 Artifact Details: ${artifactDir.name}`);
	console.log('='.repeat(50));
	
	try {
		// Show basic info
		console.log(`📅 Created: ${artifactDir.created.toLocaleString()}`);
		console.log(`📅 Modified: ${artifactDir.modified.toLocaleString()}`);
		console.log(`💾 Total Size: ${formatBytes(artifactDir.size)}`);
		
		// List files in the artifact directory
		const files = await fs.readdir(artifactDir.path);
		console.log(`\n📋 Files in this run:`);
		
		const fileDetails = [];
		for (const file of files) {
			const filePath = path.join(artifactDir.path, file);
			const stats = await fs.stat(filePath);
			fileDetails.push({
				name: file,
				size: stats.size,
				isDirectory: stats.isDirectory()
			});
		}
		
		// Sort files: directories first, then by size
		fileDetails.sort((a, b) => {
			if (a.isDirectory !== b.isDirectory) return b.isDirectory - a.isDirectory;
			return b.size - a.size;
		});
		
		fileDetails.forEach(file => {
			const icon = file.isDirectory ? '📁' : '📄';
			const size = file.isDirectory ? '' : ` (${formatBytes(file.size)})`;
			console.log(`   ${icon} ${file.name}${size}`);
		});
		
		// Check for specific files
		const reportPath = path.join(artifactDir.path, 'report.html');
		const hasReport = await fs.pathExists(reportPath);
		
		if (hasReport) {
			console.log(`\n🎯 Actions available:`);
			console.log(`1. 📖 Open HTML Report`);
			console.log(`2. 🔄 Rerun this test run`);
			console.log(`3. 📁 Open artifacts folder`);
			console.log(`4. 🔙 Go back to history`);
			
			const action = await question(rl, '\nSelect an action (1-4): ');
			
			switch (action.trim()) {
				case '1':
					await openHtmlReport(reportPath);
					break;
				case '2':
					await rerunTestRun(artifactDir, config, rl);
					break;
				case '3':
					await openArtifactsFolder(artifactDir.path);
					break;
				case '4':
					return;
				default:
					console.log('❌ Invalid choice.');
			}
		} else {
			console.log(`\n❌ No HTML report found in this run.`);
			const action = await question(rl, 'Open artifacts folder? (y/n): ');
			if (action === 'y') {
				await openArtifactsFolder(artifactDir.path);
			}
		}
		
	} catch (error) {
		console.error('❌ Error reading artifact details:', error);
	}
}

async function openHtmlReport(reportPath) {
	console.log(`\n📖 Opening HTML report: ${reportPath}`);
	
	try {
		// Try to open the report in the default browser
		const { exec } = await import('child_process');
		const { platform } = await import('os');
		
		const os = platform();
		let command;
		
		switch (os) {
			case 'win32':
				command = `start "${reportPath}"`;
				break;
			case 'darwin':
				command = `open "${reportPath}"`;
				break;
			default:
				command = `xdg-open "${reportPath}"`;
		}
		
		exec(command, (error) => {
			if (error) {
				console.log('❌ Could not open report automatically. Please open manually:');
				console.log(`   📁 ${reportPath}`);
			} else {
				console.log('✅ Report opened in browser!');
			}
		});
		
	} catch (error) {
		console.log('❌ Could not open report automatically. Please open manually:');
		console.log(`   📁 ${reportPath}`);
	}
}

async function rerunTestRun(artifactDir, config, rl) {
	console.log(`\n🔄 Rerunning test run: ${artifactDir.name}`);
	
	try {
		// Check if we can find goals from the previous run
		const goalsPath = path.join(artifactDir.path, 'goals.json');
		let goals = [];
		
		if (await fs.pathExists(goalsPath)) {
			try {
				goals = await fs.readJson(goalsPath);
				console.log(`📋 Found ${goals.length} goals from previous run`);
			} catch (error) {
				console.log('⚠️  Could not read goals from previous run');
			}
		}
		
		// If no goals found, use default goals
		if (goals.length === 0) {
			console.log('📋 Using default goals from config');
			goals = await loadGoals({ config, goalText: null, goalsFile: null });
		}
		
		// Confirm rerun
		const confirm = await question(rl, `\n🚀 Rerun ${goals.length} goals? (y/n): `);
		if (confirm !== 'y') {
			console.log('❌ Rerun cancelled.');
			return;
		}
		
		console.log('\n🚀 Starting rerun...');
		await runGoals(config, goals);
		
	} catch (error) {
		console.error('❌ Error rerunning test:', error);
	}
}

async function openArtifactsFolder(folderPath) {
	console.log(`\n📁 Opening artifacts folder: ${folderPath}`);
	
	try {
		const { exec } = await import('child_process');
		const { platform } = await import('os');
		
		const os = platform();
		let command;
		
		switch (os) {
			case 'win32':
				command = `explorer "${folderPath}"`;
				break;
			case 'darwin':
				command = `open "${folderPath}"`;
				break;
			default:
				command = `xdg-open "${folderPath}"`;
		}
		
		exec(command, (error) => {
			if (error) {
				console.log('❌ Could not open folder automatically. Please open manually:');
				console.log(`   📁 ${folderPath}`);
			} else {
				console.log('✅ Folder opened!');
			}
		});
		
	} catch (error) {
		console.log('❌ Could not open folder automatically. Please open manually:');
		console.log(`   📁 ${folderPath}`);
	}
}

main().catch(err => {
	console.error('[QA] Fatal error:', err);
	process.exit(1);
}); 