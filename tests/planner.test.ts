import { strict as assert } from 'node:assert';
import test from 'node:test';

import { createDefaultProjectConfig } from '../src/config.ts';
import { createSwarmPlan, validateSwarmPlan } from '../src/planner.ts';

test('planner creates an approval-gated specialist DAG from one goal', () => {
  const config = createDefaultProjectConfig('planner-demo');
  const plan = createSwarmPlan({
    goal: 'Build a billing settings page with tests and docs',
    repoPath: 'C:/repo',
    config
  });

  assert.equal(plan.status, 'awaiting_approval');
  assert.equal(plan.tasks.length >= 3, true);
  assert.equal(plan.tasks.length <= 5, true);
  assert.ok(plan.tasks.some((task) => task.role.includes('architect')));
  assert.ok(plan.tasks.some((task) => task.role.includes('qa') || task.role.includes('reviewer')));
  assert.ok(plan.tasks.filter((task) => task.status === 'ready').length >= 2);
  assert.ok(plan.tasks.every((task) => task.acceptanceCriteria.length > 0));
  assert.equal(validateSwarmPlan(plan).valid, true);
});

test('plan validation rejects duplicate task ids and missing dependencies', () => {
  const config = createDefaultProjectConfig('invalid-plan');
  const plan = createSwarmPlan({ goal: 'Refactor auth', repoPath: 'C:/repo', config });
  plan.tasks[1]!.id = plan.tasks[0]!.id;
  plan.tasks[2]!.dependsOn = ['missing-task'];

  const result = validateSwarmPlan(plan);

  assert.equal(result.valid, false);
  assert.match(result.errors.join('\n'), /duplicate/i);
  assert.match(result.errors.join('\n'), /missing-task/);
});
