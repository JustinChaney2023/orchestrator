#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

import { buildAgentInvocation, validateAgentConfig } from './adapters.ts';
import { summarizeBlackboard } from './blackboard.ts';
import { loadProjectConfig, writeDefaultProjectConfig } from './config.ts';
import { prepareDispatch, type DispatchManifest } from './dispatch.ts';
import { inspectGit } from './git.ts';
import { generateHandoffMarkdown } from './handoff.ts';
import { writeIntegrationReport } from './integrator.ts';
import { createSwarmPlan, validateSwarmPlan } from './planner.ts';
import { ensureRunPaths, globalDbPath, runPaths } from './paths.ts';
import { writeReviewReport } from './review.ts';
import { createStore, type OrchestratorStore } from './store.ts';
import type { AuthMode, ProjectConfig, RunStatus, SwarmPlan, TaskStatus } from './types.ts';
import { evaluateUsageThreshold, estimateUsageFromText } from './usage.ts';
import { nowIso, readTextFile, redactSecrets, writeTextFile } from './utils.ts';
import { serveDashboard } from './dashboard.ts';

interface ParsedArgs {
  command: string;
  positionals: string[];
  flags: Record<string, string | boolean>;
}

const taskStates = new Set<TaskStatus>([
  'planned',
  'ready',
  'claimed',
  'working',
  'blocked',
  'review',
  'done',
  'failed',
  'handoff-ready'
]);

const runStates = new Set<RunStatus>([
  'awaiting_approval',
  'approved',
  'running',
  'paused',
  'integrating',
  'awaiting_final_approval',
  'done',
  'failed'
]);

async function main(argv: string[]): Promise<void> {
  const parsed = parseArgs(argv);
  if (!parsed.command || parsed.command === 'help' || parsed.flags.help) {
    printHelp();
    return;
  }

  switch (parsed.command) {
    case 'init':
      commandInit();
      return;
    case 'doctor':
      commandDoctor();
      return;
    case 'swarm':
      commandSwarm(parsed);
      return;
    case 'approve':
      commandApprove(parsed);
      return;
    case 'serve':
      commandServe(parsed);
      return;
    case 'status':
      commandStatus(parsed);
      return;
    case 'note':
      commandNote(parsed);
      return;
    case 'brief':
      commandBrief(parsed);
      return;
    case 'usage':
      commandUsage(parsed);
      return;
    case 'handoff':
      commandHandoff(parsed);
      return;
    case 'resume':
      commandResume(parsed);
      return;
    case 'review':
      commandReview(parsed);
      return;
    case 'integrate':
      commandIntegrate(parsed);
      return;
    default:
      throw new Error(`Unknown command: ${parsed.command}`);
  }
}

function commandInit(): void {
  const cwd = process.cwd();
  const configPath = writeDefaultProjectConfig(cwd);
  ensureProjectSkeleton(cwd);
  const store = openStore();
  store.close();
  console.log(`Initialized orchestrator project.`);
  console.log(`Config: ${configPath}`);
  console.log(`Database: ${globalDbPath()}`);
}

function commandDoctor(): void {
  const cwd = process.cwd();
  const config = loadProjectConfig(cwd);
  const git = inspectGit(cwd);
  const validation = Object.values(config.agents).map((agent) => ({ agent, result: validateAgentConfig(agent) }));

  console.log('Orchestrator Doctor');
  console.log(`Project: ${config.project}`);
  console.log(`Database: ${globalDbPath()}`);
  console.log(`Git: ${git.isRepo ? `repo (${git.currentBranch})${git.dirty ? ', dirty' : ', clean'}` : `not ready${git.warning ? ` - ${git.warning}` : ''}`}`);
  for (const item of validation) {
    const status = item.result.valid ? 'ok' : 'error';
    console.log(`Agent ${item.agent.name}: ${status} (${item.agent.adapter}, ${item.agent.authMode})`);
    for (const warning of item.result.warnings) console.log(`  warning: ${warning}`);
    for (const error of item.result.errors) console.log(`  error: ${error}`);
  }
}

function commandSwarm(parsed: ParsedArgs): void {
  const goal = parsed.positionals.join(' ').trim();
  if (!goal) throw new Error('Usage: orchestrator swarm "<goal>"');

  const cwd = process.cwd();
  if (!existsSync(join(cwd, '.orchestrator', 'project.yaml'))) writeDefaultProjectConfig(cwd);
  const config = loadProjectConfig(cwd);
  const plan = createSwarmPlan({ goal, repoPath: cwd, config });
  const validation = validateSwarmPlan(plan);
  if (!validation.valid) throw new Error(`Planner produced an invalid DAG:\n${validation.errors.join('\n')}`);

  const paths = runPaths(cwd, plan.id);
  ensureRunPaths(paths);
  writeJson(paths.plan, plan);

  const store = openStore();
  try {
    store.createRun({ id: plan.id, goal: plan.goal, repoPath: cwd, status: plan.status, createdAt: plan.createdAt });
    for (const task of plan.tasks) {
      store.upsertTask({
        runId: plan.id,
        id: task.id,
        title: task.title,
        role: task.role,
        status: task.status,
        dependsOn: task.dependsOn
      });
    }
    store.appendEvent({
      runId: plan.id,
      type: 'plan',
      message: `Proposed ${plan.tasks.length} task swarm. Awaiting approval.`
    });
  } finally {
    store.close();
  }

  console.log(`Run: ${plan.id}`);
  console.log(`Status: ${plan.status}`);
  console.log(`Plan: ${paths.plan}`);
  console.log(`Approve: orchestrator approve ${plan.id}`);
  console.log(`Dashboard: orchestrator serve --run ${plan.id}`);
}

function commandApprove(parsed: ParsedArgs): void {
  const runId = requiredPositional(parsed, 0, 'Usage: orchestrator approve <run-id>');
  const cwd = process.cwd();
  const config = loadProjectConfig(cwd);
  const plan = loadPlan(cwd, runId);
  plan.status = parsed.flags['start-agents'] ? 'running' : 'approved';

  const manifest = prepareDispatch({
    cwd,
    plan,
    config,
    createGitWorktrees: parsed.flags['no-worktrees'] !== true,
    startAgents: parsed.flags['start-agents'] === true
  });
  savePlan(cwd, plan);

  const store = openStore();
  try {
    store.updateRunStatus(runId, plan.status);
    store.appendEvent({
      runId,
      type: 'approval',
      message: `Plan approved. Dispatch manifest created with ${manifest.assignments.length} assignments.`
    });
  } finally {
    store.close();
  }

  if (parsed.flags['start-agents'] === true) startReadyAgents(manifest);

  console.log(`Run: ${runId}`);
  console.log(`Status: ${plan.status}`);
  console.log(`Dispatch: ${runPaths(cwd, runId).dispatch}`);
  console.log(`Launch script: ${join(runPaths(cwd, runId).root, 'launch-ready-agents.ps1')}`);
}

function commandServe(parsed: ParsedArgs): void {
  const cwd = process.cwd();
  const config = loadProjectConfig(cwd);
  const port = Number(parsed.flags.port ?? config.defaults.dashboardPort);
  const runId = typeof parsed.flags.run === 'string' ? parsed.flags.run : undefined;
  const store = openStore();
  serveDashboard({ store, cwd, port, runId });
  console.log(`Dashboard: http://localhost:${port}`);
}

function commandStatus(parsed: ParsedArgs): void {
  const runId = requiredPositional(parsed, 0, 'Usage: orchestrator status <run-id> --agent <name> --task <id> --state <state>');
  const agent = stringFlag(parsed, 'agent') ?? 'unknown-agent';
  const taskId = stringFlag(parsed, 'task');
  const state = stringFlag(parsed, 'state');
  if (!state) throw new Error('status requires --state.');
  if (!taskStates.has(state as TaskStatus) && !runStates.has(state as RunStatus)) {
    throw new Error(`Unsupported state: ${state}`);
  }

  const cwd = process.cwd();
  const store = openStore();
  try {
    if (taskId && taskStates.has(state as TaskStatus)) {
      const plan = loadPlan(cwd, runId);
      const task = plan.tasks.find((candidate) => candidate.id === taskId);
      if (!task) throw new Error(`Task not found: ${taskId}`);
      task.status = state as TaskStatus;
      savePlan(cwd, plan);
      store.upsertTask({
        runId,
        id: task.id,
        title: task.title,
        role: task.role,
        status: task.status,
        dependsOn: task.dependsOn
      });
    } else if (runStates.has(state as RunStatus)) {
      store.updateRunStatus(runId, state);
    }
    store.appendEvent({ runId, agent, taskId, type: 'status', message: `State changed to ${state}.` });
  } finally {
    store.close();
  }
  console.log(`Recorded ${state} for ${taskId ?? runId}.`);
}

function commandNote(parsed: ParsedArgs): void {
  const runId = requiredPositional(parsed, 0, 'Usage: orchestrator note <run-id> --agent <name> "message"');
  const agent = stringFlag(parsed, 'agent') ?? 'unknown-agent';
  const taskId = stringFlag(parsed, 'task');
  const message = parsed.positionals.slice(1).join(' ').trim();
  if (!message) throw new Error('note requires a message.');
  const store = openStore();
  try {
    store.appendEvent({ runId, agent, taskId, type: 'note', message: redactSecrets(message) });
  } finally {
    store.close();
  }
  console.log('Note recorded.');
}

function commandBrief(parsed: ParsedArgs): void {
  const runId = requiredPositional(parsed, 0, 'Usage: orchestrator brief <run-id> --agent <name>');
  const store = openStore();
  try {
    const run = store.getRun(runId);
    if (!run) throw new Error(`Run not found: ${runId}`);
    console.log(`# Brief: ${run.id}`);
    console.log(run.goal);
    console.log('\n## Tasks');
    for (const task of store.listTasks(runId)) {
      console.log(`- ${task.id}: ${task.status}${task.claimedBy ? ` by ${task.claimedBy}` : ''}`);
    }
    console.log('\n## Blackboard');
    for (const line of summarizeBlackboard(store.listEvents(runId), 12)) console.log(`- ${line}`);
  } finally {
    store.close();
  }
}

function commandUsage(parsed: ParsedArgs): void {
  const runId = requiredPositional(parsed, 0, 'Usage: orchestrator usage <run-id>');
  const config = loadProjectConfig(process.cwd());
  const store = openStore();
  try {
    const agent = stringFlag(parsed, 'agent');
    if (agent) {
      const fromLog = stringFlag(parsed, 'from-log');
      const snapshot = fromLog
        ? estimateUsageFromText({
          runId,
          agent,
          adapter: stringFlag(parsed, 'adapter') ?? 'custom-cli',
          authMode: authModeFlag(parsed),
          model: stringFlag(parsed, 'model'),
          taskId: stringFlag(parsed, 'task'),
          text: readFileSync(fromLog, 'utf8')
        })
        : {
          runId,
          agent,
          adapter: stringFlag(parsed, 'adapter') ?? 'custom-cli',
          authMode: authModeFlag(parsed),
          model: stringFlag(parsed, 'model'),
          taskId: stringFlag(parsed, 'task'),
          contextPercent: numberFlag(parsed, 'context'),
          quotaPercent: numberFlag(parsed, 'quota'),
          warningText: stringFlag(parsed, 'warning'),
          confidence: parsed.flags.reported === true ? 'reported' as const : 'estimated' as const
        };
      store.recordUsageSnapshot(snapshot);
      const pressure = evaluateUsageThreshold({
        quotaPercent: snapshot.quotaPercent,
        contextPercent: snapshot.contextPercent,
        warningText: snapshot.warningText,
        thresholds: config.usageThresholds
      });
      store.appendEvent({
        runId,
        agent,
        taskId: snapshot.taskId,
        type: 'usage',
        message: `Usage snapshot recorded at ${pressure.level} pressure.`
      });
      console.log(`Usage recorded: ${agent} ${pressure.level}`);
      return;
    }

    const snapshots = store.listUsage(runId);
    if (snapshots.length === 0) {
      console.log('No usage snapshots recorded yet.');
      return;
    }
    for (const snapshot of snapshots) {
      const pressure = evaluateUsageThreshold({
        quotaPercent: snapshot.quotaPercent,
        contextPercent: snapshot.contextPercent,
        warningText: snapshot.warningText,
        thresholds: config.usageThresholds
      });
      console.log(`${snapshot.agent}: ${pressure.level} quota=${snapshot.quotaPercent ?? '?'} context=${snapshot.contextPercent ?? '?'} confidence=${snapshot.confidence}`);
    }
  } finally {
    store.close();
  }
}

function commandHandoff(parsed: ParsedArgs): void {
  const runId = requiredPositional(parsed, 0, 'Usage: orchestrator handoff <run-id> --agent <name>');
  const cwd = process.cwd();
  const plan = loadPlan(cwd, runId);
  const agent = stringFlag(parsed, 'agent') ?? plan.agents[0]?.name ?? 'unknown-agent';
  const taskId = stringFlag(parsed, 'task') ?? firstTaskForAgent(cwd, runId, agent) ?? plan.tasks[0]?.id;
  if (!taskId) throw new Error('No task available for handoff.');
  const task = plan.tasks.find((candidate) => candidate.id === taskId);
  if (!task) throw new Error(`Task not found: ${taskId}`);
  const assignment = findAssignment(cwd, runId, taskId);
  const store = openStore();
  try {
    const events = store.listEvents(runId);
    const markdown = generateHandoffMarkdown({
      runId,
      goal: plan.goal,
      agent,
      role: task.role,
      taskId: task.id,
      taskTitle: task.title,
      branch: assignment?.branch ?? '',
      worktree: assignment?.worktree ?? '',
      touchedFiles: [],
      decisions: summarizeBlackboard(events.filter((event) => event.type === 'decision'), 10),
      blackboardSummary: summarizeBlackboard(events, 12),
      commandsRun: [],
      testResults: [],
      blockers: summarizeBlackboard(events.filter((event) => /block/i.test(event.message)), 10),
      risks: [],
      nextSteps: [`Resume with orchestrator resume ${runId} --task ${task.id} --agent ${agent}`]
    });
    const path = join(runPaths(cwd, runId).handoffs, `${agent}-${task.id}.md`);
    writeTextFile(path, markdown);
    store.appendEvent({ runId, agent, taskId: task.id, type: 'handoff', message: `Handoff generated at ${path}.` });
    console.log(`Handoff: ${path}`);
  } finally {
    store.close();
  }
}

function commandResume(parsed: ParsedArgs): void {
  const runId = requiredPositional(parsed, 0, 'Usage: orchestrator resume <run-id> --task <id> --agent <name>');
  const taskId = stringFlag(parsed, 'task');
  const agent = stringFlag(parsed, 'agent') ?? 'unknown-agent';
  if (!taskId) throw new Error('resume requires --task.');
  const assignment = findAssignment(process.cwd(), runId, taskId);
  const store = openStore();
  try {
    store.appendEvent({ runId, agent, taskId, type: 'resume', message: 'Resume requested.' });
  } finally {
    store.close();
  }
  console.log(`Resume task ${taskId} as ${agent}.`);
  if (assignment) {
    console.log(`Prompt: ${assignment.promptFile}`);
    console.log(`Worktree: ${assignment.worktree}`);
  }
}

function commandReview(parsed: ParsedArgs): void {
  const runId = requiredPositional(parsed, 0, 'Usage: orchestrator review <run-id> --task <id>');
  const taskId = stringFlag(parsed, 'task');
  if (!taskId) throw new Error('review requires --task.');
  const cwd = process.cwd();
  const plan = loadPlan(cwd, runId);
  const config = loadProjectConfig(cwd);
  const report = writeReviewReport({
    cwd,
    plan,
    taskId,
    config,
    runConfiguredChecks: parsed.flags['run-checks'] === true
  });
  const store = openStore();
  try {
    store.appendEvent({ runId, taskId, type: 'review', message: `Review report written to ${report}.` });
  } finally {
    store.close();
  }
  console.log(`Review: ${report}`);
}

function commandIntegrate(parsed: ParsedArgs): void {
  const runId = requiredPositional(parsed, 0, 'Usage: orchestrator integrate <run-id>');
  const cwd = process.cwd();
  const plan = loadPlan(cwd, runId);
  plan.status = 'awaiting_final_approval';
  const report = writeIntegrationReport({
    cwd,
    plan,
    notes: ['Integration command prepared the final approval report only; v1 never auto-merges to main.']
  });
  savePlan(cwd, plan);
  const store = openStore();
  try {
    store.updateRunStatus(runId, plan.status);
    store.appendEvent({ runId, type: 'integration', message: `Final approval report written to ${report}.` });
  } finally {
    store.close();
  }
  console.log(`Integration report: ${report}`);
  console.log('Status: awaiting_final_approval');
}

function ensureProjectSkeleton(cwd: string): void {
  const entries: Array<[string, string]> = [
    ['agents/README.md', '# Agents\n\nAdapter profiles live here. Project config references these reusable runtimes.\n'],
    ['roles/architect.md', '# Architect Role\n\nOwns system boundaries, risk mapping, and dependency sequencing.\n'],
    ['roles/reviewer.md', '# Reviewer Role\n\nValidates scope, tests, secrets, dependency changes, and acceptance criteria.\n'],
    ['skills/README.md', '# Skills\n\nReusable instruction modules that can be synced into worker prompts.\n'],
    ['workflows/feature.md', '# Feature Workflow\n\nPlan, implement, review, integrate, and request final approval.\n'],
    ['gates/README.md', '# Gates\n\nPluggable validators for lint, test, build, typecheck, secrets, audits, and review votes.\n'],
    ['plugins/README.md', '# Plugins\n\nOptional integrations for GitHub, issue trackers, chat, Figma, browser checks, Docker, and MCP.\n']
  ];
  mkdirSync(join(cwd, '.orchestrator', 'runs'), { recursive: true });
  for (const [relative, content] of entries) {
    const path = join(cwd, relative);
    if (!existsSync(path)) writeTextFile(path, content);
  }
}

function startReadyAgents(manifest: DispatchManifest): void {
  for (const assignment of manifest.assignments.filter((item) => item.readyToStart)) {
    const logPath = join(assignment.worktree, `.orchestrator-${assignment.taskId}.log`);
    const child = spawn(assignment.command, assignment.args, {
      cwd: assignment.worktree,
      shell: true,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });
    const log = writeFileSync;
    child.stdout?.on('data', (chunk) => log(logPath, chunk, { flag: 'a' }));
    child.stderr?.on('data', (chunk) => log(logPath, chunk, { flag: 'a' }));
    child.unref();
  }
}

function openStore(): OrchestratorStore {
  return createStore(globalDbPath());
}

function loadPlan(cwd: string, runId: string): SwarmPlan {
  const path = runPaths(cwd, runId).plan;
  if (!existsSync(path)) throw new Error(`Plan not found: ${path}`);
  return JSON.parse(readTextFile(path)) as SwarmPlan;
}

function savePlan(cwd: string, plan: SwarmPlan): void {
  writeJson(runPaths(cwd, plan.id).plan, plan);
}

function writeJson(path: string, value: unknown): void {
  writeTextFile(path, `${JSON.stringify(value, null, 2)}\n`);
}

function findAssignment(cwd: string, runId: string, taskId: string): DispatchManifest['assignments'][number] | undefined {
  const dispatchPath = runPaths(cwd, runId).dispatch;
  if (!existsSync(dispatchPath)) return undefined;
  const manifest = JSON.parse(readFileSync(dispatchPath, 'utf8')) as DispatchManifest;
  return manifest.assignments.find((assignment) => assignment.taskId === taskId);
}

function firstTaskForAgent(cwd: string, runId: string, agent: string): string | undefined {
  const dispatchPath = runPaths(cwd, runId).dispatch;
  if (!existsSync(dispatchPath)) return undefined;
  const manifest = JSON.parse(readFileSync(dispatchPath, 'utf8')) as DispatchManifest;
  return manifest.assignments.find((assignment) => assignment.agent === agent)?.taskId;
}

function parseArgs(argv: string[]): ParsedArgs {
  const [command = '', ...rest] = argv;
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let index = 0; index < rest.length; index += 1) {
    const value = rest[index]!;
    if (value.startsWith('--')) {
      const name = value.slice(2);
      const next = rest[index + 1];
      if (!next || next.startsWith('--')) {
        flags[name] = true;
      } else {
        flags[name] = next;
        index += 1;
      }
    } else {
      positionals.push(value);
    }
  }
  return { command, positionals, flags };
}

function requiredPositional(parsed: ParsedArgs, index: number, usage: string): string {
  const value = parsed.positionals[index];
  if (!value) throw new Error(usage);
  return value;
}

function stringFlag(parsed: ParsedArgs, name: string): string | undefined {
  const value = parsed.flags[name];
  return typeof value === 'string' ? value : undefined;
}

function numberFlag(parsed: ParsedArgs, name: string): number | undefined {
  const value = stringFlag(parsed, name);
  if (value === undefined) return undefined;
  const numeric = Number(value);
  if (Number.isNaN(numeric)) throw new Error(`--${name} must be a number.`);
  return numeric;
}

function authModeFlag(parsed: ParsedArgs): AuthMode {
  const value = stringFlag(parsed, 'auth-mode') ?? 'external';
  if (!['subscription', 'oauth', 'apiKey', 'external'].includes(value)) {
    throw new Error('--auth-mode must be subscription, oauth, apiKey, or external.');
  }
  return value as AuthMode;
}

function printHelp(): void {
  console.log(`Usage:
  orchestrator init
  orchestrator doctor
  orchestrator swarm "<goal>"
  orchestrator approve <run-id> [--start-agents] [--no-worktrees]
  orchestrator serve [--run <run-id>] [--port <port>]
  orchestrator status <run-id> --agent <name> --task <id> --state <state>
  orchestrator note <run-id> --agent <name> "message"
  orchestrator brief <run-id> --agent <name>
  orchestrator usage <run-id>
  orchestrator handoff <run-id> --agent <name> [--task <id>]
  orchestrator resume <run-id> --task <id> --agent <name>
  orchestrator review <run-id> --task <id> [--run-checks]
  orchestrator integrate <run-id>`);
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
