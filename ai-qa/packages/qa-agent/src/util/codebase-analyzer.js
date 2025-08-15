import fs from 'fs-extra';
import path from 'node:path';
import { execSync } from 'node:child_process';

export class CodebaseAnalyzer {
	constructor(projectRoot) {
		this.projectRoot = projectRoot;
	}

	/**
	 * Get available project paths for analysis
	 */
	async getAvailablePaths() {
		const paths = [];
		
		// Check current directory
		if (await this._isValidProject(process.cwd())) {
			paths.push({
				path: process.cwd(),
				name: 'Current Directory',
				type: 'current'
			});
		}
		
		// Check parent directories for common project structures
		let currentPath = process.cwd();
		for (let i = 0; i < 5; i++) {
			const parentPath = path.dirname(currentPath);
			if (parentPath === currentPath) break;
			
			if (await this._isValidProject(parentPath)) {
				paths.push({
					path: parentPath,
					name: path.basename(parentPath),
					type: 'parent'
				});
			}
			currentPath = parentPath;
		}
		
		// Check for common project directories
		const commonDirs = ['src', 'packages', 'apps', 'frontend', 'backend', 'web'];
		for (const dir of commonDirs) {
			const fullPath = path.join(process.cwd(), dir);
			if (await fs.pathExists(fullPath) && await this._isValidProject(fullPath)) {
				paths.push({
					path: fullPath,
					name: `${dir}/`,
					type: 'subdirectory'
				});
			}
		}
		
		return paths;
	}

	/**
	 * Check if a path is a valid project
	 */
	async _isValidProject(dirPath) {
		try {
			const hasPackageJson = await fs.pathExists(path.join(dirPath, 'package.json'));
			const hasGit = await fs.pathExists(path.join(dirPath, '.git'));
			const hasSrc = await fs.pathExists(path.join(dirPath, 'src'));
			
			return hasPackageJson || hasGit || hasSrc;
		} catch {
			return false;
		}
	}

	/**
	 * Set project root for analysis
	 */
	setProjectRoot(newRoot) {
		this.projectRoot = newRoot;
	}

	/**
	 * Get codebase structure as a tree with enhanced information
	 */
	async getCodebaseStructure(maxDepth = 4, excludePatterns = ['.git', 'node_modules', 'dist', 'build', '.next', '.cache']) {
		const structure = await this._buildTree(this.projectRoot, 0, maxDepth, excludePatterns);
		return structure;
	}

	/**
	 * Get enhanced file statistics and overview
	 */
	async getCodebaseOverview() {
		const stats = await this._getFileStats(this.projectRoot);
		const fileTypes = await this._analyzeFileTypes(this.projectRoot);
		const complexity = await this._analyzeComplexity(this.projectRoot);
		
		return {
			...stats,
			fileTypes,
			complexity,
			projectRoot: this.projectRoot
		};
	}

	/**
	 * Get relevant files for testing based on file types
	 */
	async getRelevantFiles() {
		const relevantExtensions = ['.js', '.jsx', '.ts', '.tsx', '.vue', '.html', '.css', '.scss', '.test.js', '.spec.js'];
		const relevantFiles = await this._findRelevantFiles(this.projectRoot, relevantExtensions);
		return relevantFiles;
	}

	/**
	 * Get package.json dependencies and scripts with enhanced analysis
	 */
	async getPackageInfo() {
		try {
			const packagePath = path.join(this.projectRoot, 'package.json');
			if (await fs.pathExists(packagePath)) {
				const pkg = await fs.readJson(packagePath);
				const scripts = await this._analyzeScripts(pkg.scripts || {});
				const dependencies = await this._analyzeDependencies(pkg.dependencies || {}, pkg.devDependencies || {});
				
				return {
					name: pkg.name,
					version: pkg.version,
					scripts: scripts,
					dependencies: dependencies.prod,
					devDependencies: dependencies.dev,
					peerDependencies: Object.keys(pkg.peerDependencies || {}),
					engines: pkg.engines || {},
					packageManager: pkg.packageManager || 'unknown',
					repository: pkg.repository || null,
					keywords: pkg.keywords || [],
					license: pkg.license || 'unknown'
				};
			}
		} catch (error) {
			console.log('[QA] Warning: Could not read package.json:', error.message);
		}
		return null;
	}

	/**
	 * Get enhanced recent changes and diff summary (Windows-compatible)
	 */
	async getRecentChanges(days = 7, includeDiff = true) {
		try {
			// Get the current branch name
			const currentBranch = execSync(
				'git branch --show-current',
				{ cwd: this.projectRoot, encoding: 'utf8' }
			).trim();
			
			console.log(`[QA] Analyzing changes on branch: ${currentBranch}`);

			// Get the latest commit hash
			const latestCommit = execSync(
				'git rev-parse HEAD',
				{ cwd: this.projectRoot, encoding: 'utf8' }
			).trim();
			
			// Get the previous commit hash (parent of HEAD)
			let previousCommit = null;
			try {
				previousCommit = execSync(
					'git rev-parse HEAD~1',
					{ cwd: this.projectRoot, encoding: 'utf8' }
				).trim();
			} catch (error) {
				console.log('[QA] Only one commit found, using initial commit');
				// If there's only one commit, get the initial commit
				previousCommit = execSync(
					'git rev-list --max-parents=0 HEAD',
					{ cwd: this.projectRoot, encoding: 'utf8' }
				).trim();
			}

			console.log(`[QA] Comparing ${latestCommit.substring(0, 8)} (current) with ${previousCommit.substring(0, 8)} (previous)`);

			// Get changed files between the two commits (Windows-compatible)
			const changedFilesOutput = execSync(
				`git diff --name-only ${previousCommit} ${latestCommit}`,
				{ cwd: this.projectRoot, encoding: 'utf8' }
			).trim();

			const changedFiles = changedFilesOutput ? changedFilesOutput.split('\n').filter(line => line.trim()) : [];
			
			// Get commit info for the latest commit
			const commitInfo = execSync(
				`git log -1 --pretty=format:"%h|%an|%ad|%s" --date=short`,
				{ cwd: this.projectRoot, encoding: 'utf8' }
			).trim();

			const [hash, author, date, subject] = commitInfo.split('|');
			const commits = [{ hash, author, date, subject }];
			
			// Get actual diff content between the two commits
			let diffContent = '';
			
			if (includeDiff && changedFiles.length > 0) {
				try {
					diffContent = execSync(
						`git diff ${previousCommit} ${latestCommit} --unified=3`,
						{ cwd: this.projectRoot, encoding: 'utf8' }
					).trim();
					
					console.log(`[QA] Generated diff with ${diffContent.split('\n').length} lines`);
				} catch (error) {
					console.log('[QA] Warning: Could not get diff content:', error.message);
				}
			}

			return {
				changedFiles,
				recentDiffFiles: changedFiles, // All changed files are from the diff
				commits,
				diffContent,
				summary: `Found ${changedFiles.length} changed files between ${previousCommit.substring(0, 8)} (previous) and ${latestCommit.substring(0, 8)} (current)`,
				lastCommit: commits[0] || null,
				branch: currentBranch,
				commitRange: `${previousCommit.substring(0, 8)}..${latestCommit.substring(0, 8)}`
			};
		} catch (error) {
			console.log('[QA] Warning: Could not get git changes:', error.message);
			return { 
				changedFiles: [], 
				recentDiffFiles: [], 
				commits: [],
				diffContent: '',
				summary: 'Git not available',
				branch: 'unknown',
				commitRange: 'unknown'
			};
		}
	}

	/**
	 * Generate enhanced test suggestions based on code changes
	 */
	async generateTestSuggestions(changedFiles, includeContext = true) {
		const suggestions = [];
		
		for (const file of changedFiles) {
			const filePath = path.join(this.projectRoot, file);
			const fileInfo = await this._analyzeFile(filePath, file);
			
			if (fileInfo.type === 'component') {
				suggestions.push({
					file,
					type: 'component',
					framework: fileInfo.framework,
					complexity: fileInfo.complexity,
					suggestions: [
						'Test component rendering and initial state',
						'Test user interactions and event handling',
						'Test state changes and side effects',
						'Test error handling and edge cases',
						'Test accessibility features',
						'Test responsive behavior'
					],
					context: includeContext ? fileInfo.context : null
				});
			} else if (fileInfo.type === 'styling') {
				suggestions.push({
					file,
					type: 'styling',
					framework: fileInfo.framework,
					suggestions: [
						'Test responsive design breakpoints',
						'Test accessibility and color contrast',
						'Test visual consistency across themes',
						'Test CSS animations and transitions',
						'Test cross-browser compatibility'
					],
					context: includeContext ? fileInfo.context : null
				});
			} else if (fileInfo.type === 'api') {
				suggestions.push({
					file,
					type: 'api',
					framework: fileInfo.framework,
					suggestions: [
						'Test API endpoint functionality',
						'Test error responses and edge cases',
						'Test data validation and sanitization',
						'Test authentication and authorization',
						'Test rate limiting and throttling',
						'Test API documentation accuracy'
					],
					context: includeContext ? fileInfo.context : null
				});
			} else if (fileInfo.type === 'test') {
				suggestions.push({
					file,
					type: 'test',
					framework: fileInfo.framework,
					suggestions: [
						'Verify test coverage is adequate',
						'Test edge cases and error scenarios',
						'Ensure tests are maintainable',
						'Test test utilities and helpers'
					],
					context: includeContext ? fileInfo.context : null
				});
			} else if (fileInfo.type === 'config') {
				suggestions.push({
					file,
					type: 'config',
					framework: fileInfo.framework,
					suggestions: [
						'Test configuration loading',
						'Test environment-specific settings',
						'Test configuration validation',
						'Test fallback configurations'
					],
					context: includeContext ? fileInfo.context : null
				});
			}
		}

		return suggestions;
	}

	/**
	 * Analyze individual file for better context
	 */
	async _analyzeFile(filePath, relativePath) {
		try {
			const content = await fs.readFile(filePath, 'utf8');
			const ext = path.extname(filePath);
			const fileName = path.basename(filePath);
			
			let type = 'unknown';
			let framework = 'unknown';
			let complexity = 'low';
			let context = {};
			
			// Determine file type and framework
			if (['.js', '.jsx', '.ts', '.tsx'].includes(ext)) {
				if (content.includes('import React') || content.includes('from "react"')) {
					type = 'component';
					framework = 'React';
				} else if (content.includes('import Vue') || content.includes('from "vue"')) {
					type = 'component';
					framework = 'Vue';
				} else if (content.includes('import { Component }') || content.includes('@Component')) {
					type = 'component';
					framework = 'Angular';
				} else if (fileName.includes('.test.') || fileName.includes('.spec.')) {
					type = 'test';
					framework = 'Jest/Vitest';
				} else if (content.includes('export default') || content.includes('module.exports')) {
					type = 'module';
					framework = 'Node.js';
				}
				
				// Analyze complexity
				const lines = content.split('\n').length;
				const functions = (content.match(/function|=>|class/g) || []).length;
				const imports = (content.match(/import|require/g) || []).length;
				
				if (lines > 100 || functions > 10 || imports > 15) {
					complexity = 'high';
				} else if (lines > 50 || functions > 5 || imports > 8) {
					complexity = 'medium';
				}
				
				// Extract context
				context = {
					lines,
					functions,
					imports,
					hasState: content.includes('useState') || content.includes('this.state'),
					hasEffects: content.includes('useEffect') || content.includes('componentDid'),
					hasAsync: content.includes('async') || content.includes('Promise'),
					hasErrorHandling: content.includes('try') || content.includes('catch') || content.includes('Error')
				};
			} else if (['.css', '.scss', '.sass', '.less'].includes(ext)) {
				type = 'styling';
				framework = ext === '.scss' ? 'Sass' : ext === '.less' ? 'Less' : 'CSS';
			} else if (fileName.includes('config') || fileName.includes('webpack') || fileName.includes('vite')) {
				type = 'config';
				framework = 'Build Tool';
			}
			
			return { type, framework, complexity, context };
		} catch (error) {
			return { type: 'unknown', framework: 'unknown', complexity: 'low', context: {} };
		}
	}

	/**
	 * Analyze scripts for better understanding
	 */
	async _analyzeScripts(scripts) {
		const analysis = {};
		
		for (const [name, command] of Object.entries(scripts)) {
			analysis[name] = {
				command,
				type: this._categorizeScript(name, command),
				description: this._describeScript(name, command)
			};
		}
		
		return analysis;
	}

	/**
	 * Categorize script by name and command
	 */
	_categorizeScript(name, command) {
		if (name.includes('dev') || name.includes('start')) return 'development';
		if (name.includes('build') || name.includes('compile')) return 'build';
		if (name.includes('test')) return 'testing';
		if (name.includes('lint') || name.includes('format')) return 'quality';
		if (name.includes('deploy') || name.includes('publish')) return 'deployment';
		return 'utility';
	}

	/**
	 * Describe script purpose
	 */
	_describeScript(name, command) {
		if (name.includes('dev')) return 'Start development server';
		if (name.includes('build')) return 'Build for production';
		if (name.includes('test')) return 'Run test suite';
		if (name.includes('lint')) return 'Check code quality';
		return 'Custom script';
	}

	/**
	 * Analyze dependencies for insights
	 */
	async _analyzeDependencies(deps, devDeps) {
		const analysis = {
			prod: Object.keys(deps),
			dev: Object.keys(devDeps),
			insights: {}
		};
		
		// Framework detection
		const allDeps = [...Object.keys(deps), ...Object.keys(devDeps)];
		if (allDeps.some(d => d.includes('react'))) analysis.insights.framework = 'React';
		else if (allDeps.some(d => d.includes('vue'))) analysis.insights.framework = 'Vue';
		else if (allDeps.some(d => d.includes('angular'))) analysis.insights.framework = 'Angular';
		
		// Build tools
		if (allDeps.some(d => d.includes('vite'))) analysis.insights.buildTool = 'Vite';
		else if (allDeps.some(d => d.includes('webpack'))) analysis.insights.buildTool = 'Webpack';
		else if (allDeps.some(d => d.includes('parcel'))) analysis.insights.buildTool = 'Parcel';
		
		// Testing
		if (allDeps.some(d => d.includes('jest'))) analysis.insights.testing = 'Jest';
		else if (allDeps.some(d => d.includes('vitest'))) analysis.insights.testing = 'Vitest';
		else if (allDeps.some(d => d.includes('cypress'))) analysis.insights.testing = 'Cypress';
		
		return analysis;
	}

	/**
	 * Analyze file types distribution
	 */
	async _analyzeFileTypes(dir) {
		const fileTypes = {};
		await this._scanFileTypes(dir, fileTypes);
		return fileTypes;
	}

	/**
	 * Scan directory for file types
	 */
	async _scanFileTypes(dir, fileTypes) {
		try {
			const items = await fs.readdir(dir);
			
			for (const item of items) {
				if (item === 'node_modules' || item === '.git') continue;
				
				const fullPath = path.join(dir, item);
				const stat = await fs.stat(fullPath);
				
				if (stat.isDirectory()) {
					await this._scanFileTypes(fullPath, fileTypes);
				} else {
					const ext = path.extname(item);
					fileTypes[ext] = (fileTypes[ext] || 0) + 1;
				}
			}
		} catch (error) {
			// Skip directories we can't access
		}
	}

	/**
	 * Analyze code complexity metrics
	 */
	async _analyzeComplexity(dir) {
		const metrics = {
			totalFiles: 0,
			totalLines: 0,
			complexityScore: 0,
			frameworkComplexity: {}
		};
		
		await this._scanComplexity(dir, metrics);
		
		// Calculate overall complexity score
		if (metrics.totalFiles > 0) {
			metrics.complexityScore = Math.round((metrics.totalLines / metrics.totalFiles) * 10) / 10;
		}
		
		return metrics;
	}

	/**
	 * Scan directory for complexity metrics
	 */
	async _scanComplexity(dir, metrics) {
		try {
			const items = await fs.readdir(dir);
			
			for (const item of items) {
				if (item === 'node_modules' || item === '.git') continue;
				
				const fullPath = path.join(dir, item);
				const stat = await fs.stat(fullPath);
				
				if (stat.isDirectory()) {
					await this._scanComplexity(fullPath, metrics);
				} else {
					const ext = path.extname(item);
					if (['.js', '.jsx', '.ts', '.tsx', '.vue'].includes(ext)) {
						try {
							const content = await fs.readFile(fullPath, 'utf8');
							const lines = content.split('\n').length;
							metrics.totalFiles++;
							metrics.totalLines += lines;
						} catch {
							// Skip files we can't read
						}
					}
				}
			}
		} catch (error) {
			// Skip directories we can't access
		}
	}

	// Private helper methods (existing)
	async _buildTree(dir, depth, maxDepth, excludePatterns) {
		if (depth > maxDepth) return null;

		try {
			const items = await fs.readdir(dir);
			const tree = { name: path.basename(dir), type: 'directory', children: [] };

			for (const item of items) {
				if (excludePatterns.some(pattern => item.includes(pattern))) continue;

				const fullPath = path.join(dir, item);
				const stat = await fs.stat(fullPath);

				if (stat.isDirectory()) {
					const childTree = await this._buildTree(fullPath, depth + 1, maxDepth, excludePatterns);
					if (childTree) tree.children.push(childTree);
				} else {
					tree.children.push({
						name: item,
						type: 'file',
						extension: path.extname(item),
						size: stat.size
					});
				}
			}

			return tree;
		} catch (error) {
			return { name: path.basename(dir), type: 'directory', error: error.message };
		}
	}

	async _getFileStats(dir) {
		try {
			const stats = {
				totalFiles: 0,
				totalSize: 0,
				byExtension: {},
				byType: { directories: 0, files: 0 }
			};

			await this._countFiles(dir, stats);
			return stats;
		} catch (error) {
			return { error: error.message };
		}
	}

	async _countFiles(dir, stats) {
		try {
			const items = await fs.readdir(dir);
			
			for (const item of items) {
				if (item === 'node_modules' || item === '.git') continue;

				const fullPath = path.join(dir, item);
				const stat = await fs.stat(fullPath);

				if (stat.isDirectory()) {
					stats.byType.directories++;
					await this._countFiles(fullPath, stats);
				} else {
					stats.byType.files++;
					stats.totalFiles++;
					stats.totalSize += stat.size;

					const ext = path.extname(item);
					stats.byExtension[ext] = (stats.byExtension[ext] || 0) + 1;
				}
			}
		} catch (error) {
			// Skip directories we can't access
		}
	}

	async _findRelevantFiles(dir, extensions, maxDepth = 5) {
		const relevantFiles = [];
		await this._scanForRelevantFiles(dir, extensions, relevantFiles, 0, maxDepth);
		return relevantFiles;
	}

	async _scanForRelevantFiles(dir, extensions, relevantFiles, depth, maxDepth) {
		if (depth > maxDepth) return;

		try {
			const items = await fs.readdir(dir);
			
			for (const item of items) {
				if (item === 'node_modules' || item === '.git') continue;

				const fullPath = path.join(dir, item);
				const stat = await fs.stat(fullPath);

				if (stat.isDirectory()) {
					await this._scanForRelevantFiles(fullPath, extensions, relevantFiles, depth + 1, maxDepth);
				} else if (extensions.some(ext => item.endsWith(ext))) {
					relevantFiles.push({
						path: fullPath,
						relativePath: path.relative(this.projectRoot, fullPath),
						size: stat.size,
						extension: path.extname(item)
					});
				}
			}
		} catch (error) {
			// Skip directories we can't access
		}
	}
}
