# AI QA Agent - Autonomous Frontend Testing

An intelligent QA agent that uses GPT to autonomously test web applications through natural language goals and visual feedback. **Now with advanced DOM understanding, code-aware planning, and robust element interaction.**

## 🚀 How It Works

The AI QA Agent uses **GPT-4o-mini** to understand your testing goals and automatically navigate, interact, and validate web applications. It combines:

- **GPT Planning**: Natural language understanding of test scenarios
- **Code-Aware Intelligence**: Leverages git diffs and code structure for smarter decisions
- **Advanced DOM Healing**: Robust element targeting with fallback strategies
- **Playwright Automation**: Reliable browser interaction and screenshot capture
- **Visual Feedback**: Step-by-step screenshots with detailed HTML reports
- **Tool Calling**: GPT uses specialized tools to probe DOM, perform actions, and capture evidence

## 🏗️ Architecture

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   User Goal     │    │   GPT Planner   │    │  Playwright     │
│                 │    │                 │    │  Executor       │
│ "Login and      │───▶│ • Understands   │───▶│ • Browser       │
│  checkout"      │    │   natural lang  │    │   automation    │
└─────────────────┘    │ • Code-aware    │    │ • Screenshots   │
                       │ • Plans steps   │    │ • DOM probing   │
                       │ • Uses tools    │    │ • Healing       │
                       └─────────────────┘    └─────────────────┘
                                │                       │
                                ▼                       ▼
                       ┌─────────────────┐    ┌─────────────────┐
                       │   Tools API     │    │   HTML Report   │
                       │                 │    │                 │
                       │ • probeDom()    │    │ • Step-by-step  │
                       │ • act()         │    │   screenshots   │
                       │ • screenshot()  │    │ • Clickable     │
                       │ • healClick()   │    │   thumbnails    │
                       └─────────────────┘    └─────────────────┘
                                │
                                ▼
                       ┌─────────────────┐
                       │   Code Context  │
                       │                 │
                       │ • Git diff      │
                       │ • Route hints   │
                       │ • Element hints │
                       └─────────────────┘
```

## 🧠 Advanced Features

### **Code-Aware Planning**
The agent analyzes your application's code changes to make smarter decisions:

```javascript
// Agent receives code context automatically
const diff = getDemoAppDiff(process.cwd());
const hints = getDemoAppHints(process.cwd());
// Provides: routes, placeholders, class names, button texts
```

### **Advanced DOM Healing**
Robust element targeting that handles real-world edge cases:

```javascript
// Handles unlabeled inputs, icon-only buttons, modal dialogs
await healClickByText(page, "Save"); // Finds 💾 button
await healClickByText(page, "×");    // Finds modal close
await healClickByText(page, "OK");   // Finds clickable span
```

### **Intelligent Fallbacks**
Multiple strategies for element interaction:

1. **Accessibility-first**: `getByRole('button', { name: 'text' })`
2. **Exact text matching**: `getByText('text', { exact: true })`
3. **Fuzzy matching**: Partial text with scoring
4. **Semantic fallbacks**: Form submit, primary buttons
5. **Scope-aware**: Dialog vs page-level targeting

## 🎯 GPT Planner in Action

The GPT planner receives your goal and uses enhanced tools:

### 1. **probeDom()** - Deep page understanding
```javascript
// Enhanced DOM analysis with accessibility info
const dom = await probeDom(page);
// Returns: { role, name, label, placeholder, nameAttr, class, tag, selector }
```

### 2. **act()** - Robust actions with fallbacks
```javascript
// Multiple targeting strategies
await act(page, { act: 'typeByPlaceholder', placeholder: 'email', value: 'user@example.com' });
await act(page, { act: 'typeByName', name: 'qty', value: '5' });
await act(page, { act: 'typeByClass', class: 'note-field', value: 'note' });
await act(page, { act: 'clickByText', text: '💾' }); // Icon-only button
```

### 3. **screenshot()** - Evidence capture
```javascript
// After each action, capture the result
const screenshot = await screenshot(page, outDir, '01-after-login');
```

## 📋 Developer Workflow Example

### 1. **Start the demo app**
```bash
cd ai-qa
pnpm --filter @ai-qa/demo-app dev
# App runs at http://localhost:5175
```

### 2. **Configure GPT planner**
```bash
# Copy environment template
cp env.example .env

# Add your OpenAI API key
echo "OPENAI_API_KEY=sk-your-key-here" >> .env
```

### 3. **Run AI QA agent**
```bash
# Test edge-case scenarios
pnpm --filter @ai-qa/qa-agent dev

# Or test specific goal
pnpm --filter @ai-qa/qa-agent run --goal "profile-save"
```

### 4. **Review results**
```bash
# Open the generated report
open packages/qa-agent/artifacts/dev-run/report.html
```

## 🧪 Edge-Case Demo Scenarios

The demo app includes real-world testing challenges:

### **Profile Save** (`/profile`)
- Input with only `placeholder` (no label/aria-label)
- Icon-only save button (💾) with no visible text
- Tests unlabeled form interactions

### **Modal Dialog** (`/modal`)
- Button to open modal dialog
- Icon-only close button (×) in modal
- Tests overlay and dialog scoping

### **Bare Login** (`/bare`)
- Inputs with only `placeholder` attributes
- Submit button with only icon text (→)
- Tests minimal form without labels

### **Weird Form** (`/weird`)
- Input with only `name` attribute
- Input with only `className`
- Clickable `span` with minimal text
- Tests unconventional element targeting

## 🔧 Configuration

### `qa.config.json`
```json
{
  "baseUrl": "http://localhost:5175",
  "entryUrls": ["/", "/profile", "/modal", "/bare", "/weird"],
  "timeBudgetMinutes": 5,
  "report": { "embedImages": true },
  "planner": {
    "useLLM": true,
    "provider": "openai",
    "model": "gpt-4o-mini",
    "temperature": 0.1,
    "maxSteps": 40
  }
}
```

### Environment Variables
```bash
# Required for GPT planner
OPENAI_API_KEY=sk-your-key-here

# Optional overrides
OPENAI_MODEL=gpt-4o
OPENAI_TEMPERATURE=0.1
```

## 🎬 Example: Edge-Case Flow Execution

When testing the "profile-save" goal, here's what happens:

1. **GPT receives goal**: "Fill name input without label and save using icon button"

2. **Code context injection**:
   ```
   GPT: I see from the diff that there's a /profile route with placeholder="Your name"
   Tool: probeDom() → { inputs: [{ placeholder: "Your name" }], buttons: [{ text: "💾" }] }
   ```

3. **Smart action planning**:
   ```
   GPT: I need to type in the placeholder field and click the save icon
   Tool: act(typeByPlaceholder, "Your name", "John Doe")
   Tool: act(clickByText, "💾") // Healing finds the icon button
   ```

4. **Success verification**:
   ```
   GPT: Let me check if save was successful
   Tool: probeDom() → { text: ["Profile saved"] }
   GPT: Success! Profile was saved
   ```

5. **Report generation**:
   - Screenshots saved: `00-navigate.png`, `01-typeByPlaceholder.png`, `02-clickByText.png`
   - HTML report with clickable thumbnails and step details

## 🛠️ Available Actions

The GPT planner can use these enhanced actions:

| Action | Description | Example |
|--------|-------------|---------|
| `navigate` | Go to URL | `{ act: 'navigate', to: '/profile' }` |
| `clickByText` | Click by text (with healing) | `{ act: 'clickByText', text: '💾' }` |
| `clickByRole` | Click by ARIA role | `{ act: 'clickByRole', role: 'button', name: 'Save' }` |
| `clickSelector` | Click by CSS selector | `{ act: 'clickSelector', selector: 'button[type="submit"]' }` |
| `typeByPlaceholder` | Type in placeholder field | `{ act: 'typeByPlaceholder', placeholder: 'email', value: 'user@example.com' }` |
| `typeByName` | Type in field by name | `{ act: 'typeByName', name: 'qty', value: '5' }` |
| `typeByClass` | Type in field by class | `{ act: 'typeByClass', class: 'note-field', value: 'note' }` |
| `check/uncheck` | Toggle checkboxes | `{ act: 'check', label: 'Gift wrap' }` |
| `waitForIdle` | Wait for page stability | `{ act: 'waitForIdle', ms: 1000 }` |

## 🔍 Advanced Healing Strategies

The `healClickByText` function provides multiple fallback strategies:

1. **Role + Name**: `getByRole('button', { name: 'text' })`
2. **Exact Clickable**: `locator('button').filter({ hasText: 'text' })`
3. **Regex Matching**: Case-insensitive pattern matching
4. **Fuzzy Contains**: Partial text with scoring
5. **Form Submit**: Automatic form submission
6. **Primary Fallback**: Common action buttons (confirm, submit, etc.)
7. **Dialog Scoping**: Modal-aware targeting

## 📊 Report Features

- **Goal grouping**: Screenshots organized by test goal
- **Action parsing**: Step names extracted from filenames
- **Clickable thumbnails**: Open full-size screenshots in new tab
- **Real timestamps**: File modification times
- **Embedded images**: Option to embed or link screenshots
- **Success signals**: Goal completion status tracking

## 🚀 Quick Start

```bash
# 1. Clone and setup
git clone <repo>
cd ai-qa
pnpm install

# 2. Setup environment
cp env.example .env
# Edit .env with your OpenAI API key

# 3. Start demo app
pnpm --filter @ai-qa/demo-app dev

# 4. Run AI QA agent
pnpm --filter @ai-qa/qa-agent dev

# 5. View report
open packages/qa-agent/artifacts/dev-run/report.html
```

## 🔮 Roadmap

- [ ] **Visual Regression Testing**: Compare screenshots against baselines
- [ ] **Accessibility Testing**: Automated a11y checks and reporting
- [ ] **Performance Monitoring**: Page load times and metrics
- [ ] **Network Analysis**: API call monitoring and validation
- [ ] **Multi-browser Support**: Chrome, Firefox, Safari testing
- [ ] **CI/CD Integration**: GitHub Actions, GitLab CI, Jenkins
- [ ] **Custom Oracles**: Domain-specific validation rules
- [ ] **Test Generation**: Auto-generate test cases from user stories
- [ ] **Advanced Code Analysis**: Deeper integration with codebase structure
- [ ] **Multi-step Validation**: Complex workflow testing with state tracking

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## 📄 License

MIT License - see LICENSE file for details. 