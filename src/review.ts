import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { runChecks } from './checks.ts';
import { ensureRunPaths, runPaths } from './paths.ts';
import type { ProjectConfig, SwarmPlan } from './types.ts';

export function writeReviewReport(input: {
  cwd: string;
  plan: SwarmPlan;
  taskId: string;
  config: ProjectConfig;
  runConfiguredChecks?: boolean;
}): string {
  const paths = runPaths(input.cwd, input.plan.id);
  ensureRunPaths(paths);
  const task = input.plan.tasks.find((candidate) => candidate.id === input.taskId);
  if (!task) throw new Error(`Task not found: ${input.taskId}`);

  const checkResults = input.runConfiguredChecks ? runChecks(task.checks, input.cwd) : [];
  const body = `# Review Report: ${task.id}

## Task
${task.title}

## Acceptance Criteria
${task.acceptanceCriteria.map((item) => `- [ ] ${item}`).join('\n')}

## Scope
${task.fileScopes.map((item) => `- ${item}`).join('\n')}

## Checks
${checkResults.length === 0 ? '- Not run by this review command. Use --run-checks to execute configured checks.' : checkResults.map((result) => `- ${result.passed ? 'PASS' : 'FAIL'} ${result.command}`).join('\n')}

## Reviewer Notes
- Confirm diff scope, secrets, dependency changes, tests, and risk before marking accepted.
`;
  const path = join(paths.reports, `review-${task.id}.md`);
  writeFileSync(path, body);
  return path;
}
