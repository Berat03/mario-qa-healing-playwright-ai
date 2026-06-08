/**
 * stack-parser.js
 *
 * Parses a raw stack trace string (JavaScript, React, Node.js, or Vite-style)
 * into a structured ParsedTrace object that the LLM repro planner can reason about.
 *
 * Supported formats
 * -----------------
 *   Browser JS:  "  at ComponentName (http://localhost:5174/src/App.jsx:42:13)"
 *   Node.js:     "  at Object.<anonymous> (/home/user/project/src/api.js:10:5)"
 *   React error: "The above error occurred in the <Button> component:"
 *   Vite HMR:    "[vite] Internal server error: ..."
 */

import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

/**
 * @typedef {{
 *   functionName: string|null,
 *   file: string|null,
 *   line: number|null,
 *   col: number|null,
 *   isThirdParty: boolean
 * }} StackFrame
 *
 * @typedef {{
 *   errorType: string|null,
 *   errorMessage: string,
 *   frames: StackFrame[],
 *   reactComponent: string|null,
 *   rawText: string
 * }} ParsedTrace
 */

// Matches all four V8 frame shapes:
//   at FnName (file:line:col)          — standard named frame
//   at file:line:col                   — anonymous bare frame
//   at FnName (<anonymous>)            — native / eval frame (no line info)
//   at new ClassName (file:line:col)   — constructor frame
const FRAME_RE =
	/^\s+at\s+(.+?)\s+\((.+?):(\d+):(\d+)\)\s*$|^\s+at\s+(.+?):(\d+):(\d+)\s*$|^\s+at\s+(.+?)\s+\(<anonymous>\)\s*$/;
const REACT_COMPONENT_RE = /The above error occurred in the <(\w+)> component/;
const ERROR_HEADER_RE = /^([A-Za-z][A-Za-z0-9]*(?:Error|Exception|Warning)):\s*(.+)$/m;
const THIRD_PARTY_RE = /node_modules|webpack:|<anonymous>|native code/;

/**
 * Parse a raw stack trace string into a structured object.
 * @param {string} rawTrace
 * @returns {ParsedTrace}
 */
export function parseStackTrace(rawTrace) {
	const lines = rawTrace.split('\n');

	let errorType = null;
	let errorMessage = lines[0]?.trim() ?? '';
	const headerMatch = rawTrace.match(ERROR_HEADER_RE);
	if (headerMatch) {
		errorType = headerMatch[1];
		errorMessage = headerMatch[2].trim();
	}

	const reactMatch = rawTrace.match(REACT_COMPONENT_RE);
	const reactComponent = reactMatch ? reactMatch[1] : null;

	/** @type {StackFrame[]} */
	const frames = [];
	for (const line of lines) {
		const m = line.match(FRAME_RE);
		if (!m) continue;

		let functionName, file, lineNum, colNum;

		if (m[1] !== undefined) {
			// Shape: at FnName (file:line:col)
			functionName = m[1].trim() || null;
			file = m[2];
			lineNum = parseInt(m[3], 10);
			colNum = parseInt(m[4], 10);
		} else if (m[5] !== undefined) {
			// Shape: at file:line:col
			functionName = null;
			file = m[5];
			lineNum = parseInt(m[6], 10);
			colNum = parseInt(m[7], 10);
		} else {
			// Shape: at FnName (<anonymous>) — native/eval, no file info
			functionName = m[8]?.trim() || null;
			file = '<anonymous>';
			lineNum = null;
			colNum = null;
		}

		// Strip Vite/webpack dev-server URLs down to a relative path
		const normalisedFile = file
			? file.replace(/^https?:\/\/[^/]+\//, '').replace(/\?.*$/, '')
			: null;

		frames.push({
			functionName,
			file: normalisedFile,
			line: lineNum,
			col: colNum,
			isThirdParty: THIRD_PARTY_RE.test(file ?? '')
		});
	}

	return { errorType, errorMessage, frames, reactComponent, rawText: rawTrace };
}

/**
 * Return only the application-owned frames (skip node_modules / native).
 * @param {ParsedTrace} parsed
 * @returns {StackFrame[]}
 */
export function appFrames(parsed) {
	return parsed.frames.filter(f => !f.isThirdParty);
}

/**
 * Attempt to read the source lines around a frame from the local filesystem.
 * Returns null when the file cannot be found.
 * @param {StackFrame} frame
 * @param {string} projectRoot
 * @param {number} [context=5]
 * @returns {string|null}
 */
export function readFrameSource(frame, projectRoot, context = 5) {
	if (!frame.file || !frame.line) return null;
	try {
		const candidates = [
			frame.file,
			path.join(projectRoot, frame.file),
			path.join(projectRoot, 'src', frame.file)
		];
		for (const candidate of candidates) {
			if (existsSync(candidate)) {
				const allLines = readFileSync(candidate, 'utf8').split('\n');
				const start = Math.max(0, frame.line - context - 1);
				const end = Math.min(allLines.length, frame.line + context);
				return allLines
					.slice(start, end)
					.map((l, i) => {
						const lineNo = start + i + 1;
						const marker = lineNo === frame.line ? ' >>>' : '    ';
						return `${lineNo}${marker} ${l}`;
					})
					.join('\n');
			}
		}
	} catch {
		// Best-effort — silently ignore read errors
	}
	return null;
}
