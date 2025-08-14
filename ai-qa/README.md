# AI QA Agent - Autonomous Frontend Testing

An intelligent QA agent that uses GPT to autonomously test web applications through natural language goals and visual feedback.

## 🚀 How It Works

The AI QA Agent uses **GPT-4o-mini** to understand your testing goals and automatically navigate, interact, and validate web applications. It combines:

- **GPT Planning**: Natural language understanding of test scenarios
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
└─────────────────┘    │ • Plans steps   │    │ • Screenshots   │
                       │ • Uses tools    │    │ • DOM probing   │
                       └─────────────────┘    └─────────────────┘
                                │                       │
                                ▼                       ▼
                       ┌─────────────────┐    ┌─────────────────┐
                       │   Tools API     │    │   HTML Report   │
                       │                 │    │                 │
                       │ • probeDom()    │    │ • Step-by-step  │
                       │ • act()         │    │   screenshots   │
                       │ • screenshot()  │    │ • Clickable     │
                       └─────────────────┘    │   thumbnails    │
                                              └─────────────────┘
```

## 🎯 GPT Planner in Action

The GPT planner receives your goal and uses three core tools:

### 1. **probeDom()** - Understand the page
```javascript
// GPT calls this to see what's available
const dom = await probeDom(page);
// Returns: { buttons: ["Sign in", "Pay now"], inputs: ["Email", "Password"] }
```

### 2. **act()** - Perform actions
```javascript
// GPT decides what to do based on DOM analysis
await act(page, { act: 'typeByLabel', label: 'Email', value: 'user@example.com' });
await act(page, { act: 'clickByText', text: 'Sign in' });
```

### 3. **screenshot()** - Capture evidence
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
# Test login flow
pnpm --filter @ai-qa/qa-agent dev

# Or test specific goal
pnpm --filter @ai-qa/qa-agent run --goal "login-success"
```

### 4. **Review results**
```bash
# Open the generated report
open packages/qa-agent/artifacts/dev-run/report.html
```

## 🔧 Configuration

### `qa.config.json`
```json
{
  "baseUrl": "http://localhost:5175",
  "entryUrls": ["/", "/login", "/products", "/checkout"],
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

## 🎬 Example: Login Flow Execution

When you run the "login-success" goal, here's what happens:

1. **GPT receives goal**: "Navigate to login page, enter credentials, verify successful login"

2. **Initial DOM probe**:
   ```
   GPT: Let me see what's on the login page
   Tool: probeDom() → { inputs: ["Email", "Password"], buttons: ["Sign in"] }
   ```

3. **Action planning**:
   ```
   GPT: I need to fill the email and password fields, then click sign in
   Tool: act(typeByLabel, "Email", "user@example.com")
   Tool: act(typeByLabel, "Password", "password123")
   Tool: act(clickByText, "Sign in")
   ```

4. **Success verification**:
   ```
   GPT: Let me check if login was successful
   Tool: probeDom() → { text: ["Welcome", "Dashboard"] }
   GPT: Success! User is now on dashboard
   ```

5. **Report generation**:
   - Screenshots saved: `00-navigate.png`, `01-typeByLabel.png`, `02-clickByText.png`
   - HTML report with clickable thumbnails and step details

## 🛠️ Available Actions

The GPT planner can use these actions:

| Action | Description | Example |
|--------|-------------|---------|
| `navigate` | Go to URL | `{ act: 'navigate', to: '/login' }` |
| `clickByText` | Click by exact text | `{ act: 'clickByText', text: 'Sign in' }` |
| `clickByRole` | Click by ARIA role | `{ act: 'clickByRole', role: 'button', name: 'Submit' }` |
| `typeByLabel` | Type in labeled input | `{ act: 'typeByLabel', label: 'Email', value: 'user@example.com' }` |
| `waitForIdle` | Wait for page stability | `{ act: 'waitForIdle', ms: 1000 }` |

## 📊 Report Features

- **Goal grouping**: Screenshots organized by test goal
- **Action parsing**: Step names extracted from filenames
- **Clickable thumbnails**: Open full-size screenshots in new tab
- **Real timestamps**: File modification times
- **Embedded images**: Option to embed or link screenshots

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

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## 📄 License

MIT License - see LICENSE file for details. 