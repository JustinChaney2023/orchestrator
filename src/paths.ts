import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

export interface RunPaths {
  root: string;
  prompts: string;
  logs: string;
  patches: string;
  reports: string;
  usage: string;
  handoffs: string;
  screenshots: string;
  integration: string;
  plan: string;
  dispatch: string;
  finalReport: string;
}

export function orchestratorHome(env: NodeJS.ProcessEnv = process.env): string {
  return resolve(env.ORCHESTRATOR_HOME ?? join(homedir(), '.orchestrator'));
}

export function globalDbPath(env: NodeJS.ProcessEnv = process.env): string {
  return join(orchestratorHome(env), 'orchestrator.db');
}

export function runPaths(cwd: string, runId: string): RunPaths {
  const root = join(cwd, '.orchestrator', 'runs', runId);
  return {
    root,
    prompts: join(root, 'prompts'),
    logs: join(root, 'logs'),
    patches: join(root, 'patches'),
    reports: join(root, 'reports'),
    usage: join(root, 'usage'),
    handoffs: join(root, 'handoffs'),
    screenshots: join(root, 'screenshots'),
    integration: join(root, 'integration'),
    plan: join(root, 'plan.json'),
    dispatch: join(root, 'dispatch.json'),
    finalReport: join(root, 'final-report.md')
  };
}

export function ensureRunPaths(paths: RunPaths): void {
  for (const dir of [
    paths.root,
    paths.prompts,
    paths.logs,
    paths.patches,
    paths.reports,
    paths.usage,
    paths.handoffs,
    paths.screenshots,
    paths.integration
  ]) {
    mkdirSync(dir, { recursive: true });
  }
}
