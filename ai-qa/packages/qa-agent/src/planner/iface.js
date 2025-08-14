import { RuleBasedPlanner } from './rule-based.js';
import { GPTPlanner } from './gpt-planner.js';

export async function planAndExecute({ goal, tools, config }) {
	const useLLM = !!(config.planner && config.planner.useLLM);
	const planner = useLLM ? new GPTPlanner(config) : new RuleBasedPlanner(config);
	return planner.run(goal, tools);
} 