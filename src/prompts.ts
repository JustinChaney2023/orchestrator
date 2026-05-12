import type { AgentConfig, ProjectConfig, SwarmPlan, SwarmTask } from './types.ts';
import { summarizeAuthMode } from './adapters.ts';

export interface RenderWorkerPromptInput {
  plan: SwarmPlan;
  task: SwarmTask;
  agent: AgentConfig;
  runDir: string;
  branch: string;
  worktree: string;
  config: ProjectConfig;
}

export function renderWorkerPrompt(input: RenderWorkerPromptInput): string {
  const thresholds = input.config.usageThresholds;
  const dependencies = input.task.dependsOn.length > 0 ? input.task.dependsOn.join(', ') : 'none';

  return `# Swarm Worker Assignment

You are acting as the ${input.task.role} for a coordinated local coding swarm.

## Goal
${input.plan.goal}

## Your Task
- Task id: ${input.task.id}
- Title: ${input.task.title}
- Description: ${input.task.description}
- Dependencies: ${dependencies}
- Risk: ${input.task.risk}
- Branch: ${input.branch}
- Worktree: ${input.worktree}
- Run artifacts: ${input.runDir}

## Agent Runtime
- Agent: ${input.agent.name}
- Adapter: ${input.agent.adapter}
- Auth mode: ${summarizeAuthMode(input.agent)}
- Model: ${input.agent.model ?? 'adapter default'}

Codex and Claude Code should prefer subscription/OAuth login. Do not add manual API keys unless your adapter explicitly requires them. Claude Code subscription sessions should avoid ANTHROPIC_API_KEY because it can override subscription usage.

Usage helpers: Claude Code agents should check /cost, /context, /model, and use /compact or /clear before context exhaustion. Kimi CLI agents should check /usage for quota and limits. API-key agents should report any provider warning text through the orchestrator usage command.

## File Scope
${bulletList(input.task.fileScopes)}

## Acceptance Criteria
${bulletList(input.task.acceptanceCriteria)}

## Checks To Run
${input.task.checks.length > 0 ? bulletList(input.task.checks) : '- No task-specific checks; explain what you verified manually.'}

## Coordination Protocol
- Announce progress with: orchestrator status ${input.plan.id} --agent ${input.agent.name} --task ${input.task.id} --state working
- Share decisions, blockers, and discoveries with: orchestrator note ${input.plan.id} --agent ${input.agent.name} "message"
- Read the latest shared context with: orchestrator brief ${input.plan.id} --agent ${input.agent.name}
- Check usage pressure with: orchestrator usage ${input.plan.id}
- Generate a continuation packet with: orchestrator handoff ${input.plan.id} --agent ${input.agent.name}
- If you pause, leave the task resumable with: orchestrator resume ${input.plan.id} --task ${input.task.id} --agent ${input.agent.name}

## Usage And Handoff Rules
- Warn the swarm around ${thresholds.warn}% usage or context pressure.
- Generate a handoff before or at ${thresholds.handoff}% usage or context pressure.
- Pause or ask for reassignment at ${thresholds.pause}% usage or any provider limit/context exhaustion message.
- Include commands run, files touched, decisions, blockers, risks, and next steps in handoffs.

## Safety Rules
- Stay inside your assigned worktree and file scope unless you first explain why the task needs more surface area.
- Do not merge to main. Do not rewrite another worker's branch.
- Do not expose secrets. Redact credentials from logs and blackboard notes.
- Keep the diff focused, tested, and easy for a reviewer to inspect.
`;
}

function bulletList(items: string[]): string {
  return items.map((item) => `- ${item}`).join('\n');
}
