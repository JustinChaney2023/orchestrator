import { strict as assert } from 'node:assert';
import test from 'node:test';

import { createDefaultProjectConfig } from '../src/config.ts';
import { createSwarmPlan } from '../src/planner.ts';
import { renderWorkerPrompt } from '../src/prompts.ts';

test('worker prompts teach agents to coordinate through blackboard, usage, and handoffs', () => {
  const config = createDefaultProjectConfig('prompt-demo');
  const plan = createSwarmPlan({
    goal: 'Build a permanent swarm orchestrator',
    repoPath: 'C:/repo',
    config
  });
  const prompt = renderWorkerPrompt({
    plan,
    task: plan.tasks[0]!,
    agent: plan.agents[0]!,
    runDir: '.orchestrator/runs/run-1',
    branch: 'orchestrator/run-1/task-architect-plan',
    worktree: '../worktrees/run-1/task-architect-plan',
    config
  });

  assert.match(prompt, /orchestrator note/);
  assert.match(prompt, /orchestrator status/);
  assert.match(prompt, /orchestrator usage/);
  assert.match(prompt, /orchestrator handoff/);
  assert.match(prompt, /\/usage/);
  assert.match(prompt, /\/compact/);
  assert.match(prompt, /70%/);
  assert.match(prompt, /80%/);
  assert.match(prompt, /90%/);
});
