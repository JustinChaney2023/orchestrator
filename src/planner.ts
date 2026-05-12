import type { ProjectConfig, SwarmPlan, SwarmTask } from './types.ts';
import { nowIso, stableId, uniqueValues } from './utils.ts';

export interface CreateSwarmPlanInput {
  goal: string;
  repoPath: string;
  config: ProjectConfig;
}

export interface PlanValidationResult {
  valid: boolean;
  errors: string[];
}

export function createSwarmPlan(input: CreateSwarmPlanInput): SwarmPlan {
  const createdAt = nowIso();
  const id = stableId('run', `${input.goal}-${createdAt}`);
  const enabledAgents = Object.values(input.config.agents).filter((agent) => agent.enabled !== false);
  const maxWorkers = Math.min(Math.max(input.config.defaults.maxWorkers, 3), 5);
  const tasks = createDefaultTasks(input.goal, input.config.checks);

  return {
    id,
    goal: input.goal,
    repoPath: input.repoPath,
    status: 'awaiting_approval',
    createdAt,
    maxWorkers,
    tasks,
    agents: enabledAgents.slice(0, maxWorkers)
  };
}

export function validateSwarmPlan(plan: SwarmPlan): PlanValidationResult {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const task of plan.tasks) {
    if (ids.has(task.id)) errors.push(`Duplicate task id: ${task.id}`);
    ids.add(task.id);
    if (task.acceptanceCriteria.length === 0) errors.push(`Task ${task.id} needs acceptance criteria.`);
  }
  for (const task of plan.tasks) {
    for (const dep of task.dependsOn) {
      if (!ids.has(dep)) errors.push(`Task ${task.id} depends on missing task ${dep}.`);
    }
  }
  return { valid: errors.length === 0, errors };
}

function createDefaultTasks(goal: string, checks: string[]): SwarmTask[] {
  const normalizedChecks = checks.length > 0 ? checks : ['npm.cmd test'];
  const scopeHint = inferFileScopes(goal);

  return [
    {
      id: 'task-architect-plan',
      title: 'Map architecture and split implementation boundaries',
      role: 'architect specialist',
      description: `Inspect the project and turn this goal into safe implementation boundaries: ${goal}`,
      dependsOn: [],
      fileScopes: ['README.md', 'docs/', '.orchestrator/'],
      acceptanceCriteria: [
        'Identify affected subsystems and risky files.',
        'Publish implementation boundaries and dependency notes to the blackboard.'
      ],
      checks: [],
      risk: 'medium',
      status: 'ready'
    },
    {
      id: 'task-qa-strategy',
      title: 'Design verification strategy and edge cases',
      role: 'qa strategy specialist',
      description: 'Identify test seams, regression risks, and review probes before implementation lands.',
      dependsOn: [],
      fileScopes: ['tests/', 'docs/', '.orchestrator/'],
      acceptanceCriteria: [
        'Publish a test strategy and regression checklist to the blackboard.',
        'Identify edge cases that implementation and reviewer agents should cover.'
      ],
      checks: [],
      risk: 'low',
      status: 'ready'
    },
    {
      id: 'task-core-implementation',
      title: 'Implement the core product change',
      role: 'implementation specialist',
      description: `Implement the central behavior requested by the goal: ${goal}`,
      dependsOn: ['task-architect-plan', 'task-qa-strategy'],
      fileScopes: scopeHint,
      acceptanceCriteria: [
        'Keep the diff focused on the assigned file scopes.',
        'Add or update tests covering the behavior.'
      ],
      checks: normalizedChecks,
      risk: 'medium',
      status: 'planned'
    },
    {
      id: 'task-qa-review',
      title: 'Verify behavior, tests, and regression risk',
      role: 'qa reviewer specialist',
      description: 'Run checks, inspect diffs, and identify missing coverage or regressions.',
      dependsOn: ['task-core-implementation'],
      fileScopes: ['tests/', 'src/', 'docs/'],
      acceptanceCriteria: [
        'Run configured checks or explain why they cannot run.',
        'Publish reviewer findings with pass/fail status.'
      ],
      checks: normalizedChecks,
      risk: 'low',
      status: 'planned'
    },
    {
      id: 'task-integrator-final',
      title: 'Prepare integration branch and final report',
      role: 'integrator specialist',
      description: 'Combine accepted work, resolve conflicts in isolation, and prepare human review.',
      dependsOn: ['task-qa-review'],
      fileScopes: ['.orchestrator/runs/', 'all accepted worker diffs'],
      acceptanceCriteria: [
        'Produce an integration summary with accepted and rejected changes.',
        'Do not merge to main without human approval.'
      ],
      checks: normalizedChecks,
      risk: 'high',
      status: 'planned'
    }
  ];
}

function inferFileScopes(goal: string): string[] {
  const scopes: string[] = ['src/', 'tests/'];
  if (/doc|readme|guide/i.test(goal)) scopes.push('docs/', 'README.md');
  if (/ui|page|component|frontend|style/i.test(goal)) scopes.push('src/components/', 'src/pages/', 'src/styles/');
  if (/api|backend|server|route/i.test(goal)) scopes.push('src/api/', 'src/server/');
  if (/database|migration|schema/i.test(goal)) scopes.push('db/', 'migrations/');
  return uniqueValues(scopes);
}
