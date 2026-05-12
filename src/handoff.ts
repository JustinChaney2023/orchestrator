import type { HandoffInput } from './types.ts';
import { nowIso } from './utils.ts';

export function generateHandoffMarkdown(input: HandoffInput): string {
  return `# Handoff: ${input.taskTitle}

Generated: ${nowIso()}

## Resume
\`\`\`powershell
orchestrator resume ${input.runId} --task ${input.taskId} --agent ${input.agent}
\`\`\`

## Context
- Run: ${input.runId}
- Goal: ${input.goal}
- Agent: ${input.agent}
- Role: ${input.role}
- Task: ${input.taskId} - ${input.taskTitle}
- Branch: ${input.branch}
- Worktree: ${input.worktree}

## Files Touched
${list(input.touchedFiles)}

## Decisions Made
${list(input.decisions)}

## Blackboard Summary
${list(input.blackboardSummary)}

## Commands Run
${list(input.commandsRun)}

## Test Results
${list(input.testResults)}

## Blockers
${list(input.blockers)}

## Risks
${list(input.risks)}

## Next Steps
${list(input.nextSteps)}
`;
}

function list(items: string[]): string {
  if (items.length === 0) return '- None recorded';
  return items.map((item) => `- ${item}`).join('\n');
}
