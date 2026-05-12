import { strict as assert } from 'node:assert';
import test from 'node:test';

import { evaluateUsageThreshold, estimateUsageFromText } from '../src/usage.ts';
import { generateHandoffMarkdown } from '../src/handoff.ts';

test('usage thresholds escalate from warn to handoff to pause', () => {
  const thresholds = { warn: 70, handoff: 80, pause: 90 };

  assert.equal(evaluateUsageThreshold({ quotaPercent: 69, thresholds }).level, 'ok');
  assert.equal(evaluateUsageThreshold({ quotaPercent: 70, thresholds }).level, 'warn');
  assert.equal(evaluateUsageThreshold({ quotaPercent: 80, thresholds }).level, 'handoff');
  assert.equal(evaluateUsageThreshold({ quotaPercent: 90, thresholds }).level, 'pause');
  assert.equal(evaluateUsageThreshold({
    quotaPercent: undefined,
    warningText: 'limit reached, resets at 5pm',
    thresholds
  }).level, 'pause');
});

test('usage estimation detects provider warning text and context pressure', () => {
  const snapshot = estimateUsageFromText({
    runId: 'run-1',
    agent: 'claude-pro',
    adapter: 'claude-code',
    authMode: 'subscription',
    model: 'sonnet',
    text: 'Context window is 83% full. Please run /compact soon.'
  });

  assert.equal(snapshot.contextPercent, 83);
  assert.equal(snapshot.confidence, 'estimated');
});

test('handoff document includes enough context for another model or session to resume', () => {
  const markdown = generateHandoffMarkdown({
    runId: 'run-1',
    goal: 'Build billing settings',
    agent: 'claude-pro',
    role: 'backend specialist',
    taskId: 'task-2',
    taskTitle: 'Implement billing API',
    branch: 'orchestrator/run-1/task-2',
    worktree: '../worktrees/run-1-task-2',
    touchedFiles: ['src/billing.ts', 'tests/billing.test.ts'],
    decisions: ['Use existing billing service boundary'],
    blackboardSummary: ['Frontend task is complete'],
    commandsRun: ['npm.cmd test'],
    testResults: ['unit tests passing in worker branch'],
    blockers: ['Need Stripe sandbox credentials for live check'],
    risks: ['API shape needs final review'],
    nextSteps: ['Run integration checks after credentials are available']
  });

  assert.match(markdown, /orchestrator resume run-1 --task task-2 --agent claude-pro/);
  assert.match(markdown, /src\/billing\.ts/);
  assert.match(markdown, /Need Stripe sandbox credentials/);
});
