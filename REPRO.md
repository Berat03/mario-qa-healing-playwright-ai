# Stack Trace → Playwright Repro

> **TL;DR** — Paste a JavaScript stack trace. The agent parses it, reasons backwards using your codebase, and runs a Playwright session to reproduce the bug automatically.

---

## Motivation

In the "vibe coding" era — where AI writes large amounts of code quickly and developers iterate at speed — bugs surface faster than they can be manually reproduced. A developer or CI pipeline sees a stack trace in Sentry, a GitHub Actions log, or a browser console, but has no immediate way to know *which sequence of user actions* caused it.

This feature closes that gap. Instead of manually reading the trace, hunting through the codebase, and clicking through the UI to reproduce the crash, you hand the raw trace to the agent and it does the detective work:

1. It **parses** the trace to extract the error type, message, file, line, and React component name.
2. It **contextualises** the crash by cross-referencing the crash site against the live codebase index — known routes, button texts, input placeholders, and recently changed files.
3. It **asks the LLM** to reason backwards: *"Given this error fired in `<ProfilePage>` at line 42, what sequence of browser actions would a user have taken to reach this state?"*
4. It **executes** those steps in a real Chromium browser via Playwright, listening for `pageerror` and `console error` events. The moment the original error fires, it halts and saves a screenshot.
5. It **generates an HTML report** with a step-by-step timeline, screenshots, and metadata — identical in format to the existing QA agent reports.

---

## Architecture

```
raw stack trace (string)
        │
        ▼
┌─────────────────────┐
│   stack-parser.js   │  Parses frames, strips third-party noise,
│                     │  extracts React component name
└────────┬────────────┘
         │  ParsedTrace
         ▼
┌─────────────────────┐
│   repro-planner.js  │  Sends ParsedTrace + codebase hints to LLM.
│   (ReproPlanner)    │  LLM reasons backwards → ordered act() steps.
└────────┬────────────┘
         │  steps[]  +  reasoning  +  confidence
         ▼
┌─────────────────────┐
│  repro-executor.js  │  Runs steps via existing act() / healClick().
│  (executeRepro)     │  Listens for pageerror / console errors.
│                     │  Saves screenshot + sidecar JSON per step.
└────────┬────────────┘
         │  ReproResult
         ▼
┌─────────────────────┐
│  html-report.js     │  Existing reporter — no changes needed.
│  (writeHtmlReport)  │  Renders timeline, screenshots, metadata.
└─────────────────────┘
```

The entire feature is additive — it introduces no breaking changes to the existing planner, executor, or reporter.

---

## Quick Start

### 1. Prerequisites

Complete the standard setup described in the main README:

```bash
cd ai-qa
pnpm install
pnpm --filter @ai-qa/qa-agent exec playwright install --with-deps chromium
cp env.example .env
# Add your OPENROUTER_API_KEY to .env
```

### 2. Start the demo app

```bash
pnpm --filter @ai-qa/demo-app dev
# App runs at http://localhost:5174 (set in demo-app/vite.config.js)
```

> **Port mismatch?** If your app runs on a different port, update `baseUrl` in `packages/qa-agent/qa.config.json` before running the repro command.

### 3. Run a repro from an example trace

Four example traces are included in `packages/qa-agent/examples/`, all matched against the real demo app routes:

| File | Simulates |
|---|---|
| `trace-profile-save.txt` | `TypeError` in `<AdminPanel>` — crash on the `/admin` route |
| `trace-modal-close.txt` | `TypeError` in `<AdminPanel>` — crash when closing the edit modal |
| `trace-bare-login.txt` | `ReferenceError` in `<Login>` — crash on the `/login` route |
| `trace-checkout-crash.txt` | `TypeError` in `<Checkout>` — crash on the `/checkout` route |

```bash
# From the ai-qa directory:
pnpm --filter @ai-qa/qa-agent repro -- --trace packages/qa-agent/examples/trace-profile-save.txt
```

> **Note:** The `--` separator is required by pnpm to pass flags through to the underlying script.

### 4. Use your own trace

Copy any stack trace from your browser console, Sentry, or CI logs into a `.txt` file:

```bash
pbpaste > my-crash.txt   # macOS
# or just create the file in your editor

pnpm --filter @ai-qa/qa-agent repro --trace my-crash.txt
```

### 5. Review the report

```bash
open packages/qa-agent/artifacts/repro-<timestamp>/report.html
```

The report shows:
- Every step the agent attempted, with a screenshot.
- Whether the original error was reproduced (`REPRODUCED` / `NOT-REPRODUCED` / `PARTIAL`).
- The exact console/uncaught error message that matched.
- A `repro-plan.json` file with the full LLM reasoning and planned steps for debugging.

---

## CLI Reference

```
pnpm --filter @ai-qa/qa-agent repro --trace <path>  [--out <dir>]  [--config <path>]

  --trace   Path to a text file containing the raw stack trace (required)
  --out     Output directory for screenshots and report (default: artifacts/repro-<timestamp>)
  --config  Path to qa.config.json (default: packages/qa-agent/qa.config.json)
```

---

## How the LLM Reasons

The `ReproPlanner` sends the following context to the LLM:

```json
{
  "error": {
    "type": "TypeError",
    "message": "Cannot read properties of undefined (reading 'id')",
    "reactComponent": "ProfilePage"
  },
  "applicationFrames": [
    { "function": "ProfilePage", "file": "src/App.jsx", "line": 42 }
  ],
  "codebaseHints": {
    "routes": ["/", "/profile", "/modal", "/bare", "/weird"],
    "buttonTexts": ["💾", "Open Modal", "×", "→"],
    "placeholders": ["Your name", "email", "password"]
  }
}
```

The LLM is instructed to return only a JSON object with `reasoning`, `confidence`, and `steps`. A typical response looks like:

```json
{
  "reasoning": "ProfilePage is rendered at /profile. The TypeError fires when the component mounts, so simply navigating to /profile should trigger it.",
  "confidence": "high",
  "steps": [
    { "act": "navigate", "to": "/profile" }
  ]
}
```

For more complex bugs (e.g., a crash inside an event handler), the LLM will include interaction steps:

```json
{
  "reasoning": "closeModal is called when the × button is clicked inside the modal dialog on /modal.",
  "confidence": "high",
  "steps": [
    { "act": "navigate", "to": "/modal" },
    { "act": "clickByText", "text": "Open Modal" },
    { "act": "clickByText", "text": "×" }
  ]
}
```

---

## Supported Trace Formats

| Format | Example |
|---|---|
| Browser JS | `at ComponentName (http://localhost:5174/src/App.jsx:42:13)` |
| Node.js | `at Object.<anonymous> (/project/src/api.js:10:5)` |
| React error boundary | `The above error occurred in the <Button> component:` |
| Vite HMR | `[vite] Internal server error: ...` |
| Bare `file:line:col` | `at http://localhost:5174/src/App.jsx:42:13` |

---

## Output Files

After a repro run, the output directory contains:

| File | Description |
|---|---|
| `report.html` | Full HTML report with screenshots and timeline |
| `repro-plan.json` | The raw LLM plan: parsed trace, reasoning, confidence, and steps |
| `00-repro-start.png` | Screenshot of the base URL before any steps |
| `01-repro-<act>.png` | Screenshot after each step |
| `01-repro-<act>.json` | Sidecar metadata: step details, error counts, reproduction status |
| `NN-repro-final.png` | Final screenshot after all steps complete |

---

## Extending the Feature

The three modules in `src/repro/` are intentionally small and composable:

- **`stack-parser.js`** — Add support for new trace formats by extending the `FRAME_RE` regex or adding a new parser branch.
- **`repro-planner.js`** — Swap the LLM provider, add source-snippet context via `readFrameSource()`, or tune the system prompt.
- **`repro-executor.js`** — Add network request monitoring, performance metrics, or screenshot diffing as post-step hooks.
