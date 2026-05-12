import { writeFileSync } from 'node:fs';

import { ensureRunPaths, runPaths } from './paths.ts';
import type { SwarmPlan } from './types.ts';

export function writeIntegrationReport(input: {
  cwd: string;
  plan: SwarmPlan;
  notes?: string[];
}): string {
  const paths = runPaths(input.cwd, input.plan.id);
  ensureRunPaths(paths);
  const body = `# Integration Report

## Goal
${input.plan.goal}

## Run
${input.plan.id}

## Task Order
${input.plan.tasks.map((task) => `- ${task.id}: ${task.title} (${task.status})`).join('\n')}

## Human Approval Gate
No changes were merged to main. Review accepted worker branches and this report before creating a PR or final merge.

## Notes
${(input.notes ?? ['Integration report generated; final checks still require human approval.']).map((note) => `- ${note}`).join('\n')}
`;
  writeFileSync(paths.finalReport, body);
  return paths.finalReport;
}
