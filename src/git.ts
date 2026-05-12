import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

import type { ProjectConfig } from './types.ts';
import { slugify } from './utils.ts';

export interface GitInspection {
  available: boolean;
  isRepo: boolean;
  repoRoot?: string;
  currentBranch?: string;
  dirty?: boolean;
  warning?: string;
}

export interface WorkerWorkspace {
  branch: string;
  worktree: string;
  createdByGit: boolean;
  warning?: string;
}

export function inspectGit(cwd: string): GitInspection {
  const root = runGit(cwd, ['rev-parse', '--show-toplevel']);
  if (root.error?.code === 'ENOENT') {
    return { available: false, isRepo: false, warning: 'git executable was not found on PATH.' };
  }
  if (root.status !== 0) {
    return {
      available: true,
      isRepo: false,
      warning: root.stderr.includes('dubious ownership')
        ? `${root.stderr.trim()}\nRun: git config --global --add safe.directory "${cwd}"`
        : root.stderr.trim()
    };
  }

  const branch = runGit(cwd, ['branch', '--show-current']);
  const status = runGit(cwd, ['status', '--porcelain']);
  return {
    available: true,
    isRepo: true,
    repoRoot: root.stdout.trim(),
    currentBranch: branch.stdout.trim() || 'detached',
    dirty: status.stdout.trim().length > 0
  };
}

export function buildWorkerBranch(config: ProjectConfig, runId: string, taskId: string): string {
  return `${config.defaults.branchPrefix}${slugify(runId)}/${slugify(taskId)}`;
}

export function workerWorktreePath(cwd: string, config: ProjectConfig, runId: string, taskId: string): string {
  return resolve(cwd, config.defaults.worktreeRoot, slugify(runId), slugify(taskId));
}

export function ensureWorkerWorkspace(input: {
  cwd: string;
  config: ProjectConfig;
  runId: string;
  taskId: string;
  createGitWorktree?: boolean;
}): WorkerWorkspace {
  const branch = buildWorkerBranch(input.config, input.runId, input.taskId);
  const worktree = workerWorktreePath(input.cwd, input.config, input.runId, input.taskId);
  const git = inspectGit(input.cwd);

  if (!input.createGitWorktree || !git.isRepo) {
    mkdirSync(worktree, { recursive: true });
    return {
      branch,
      worktree,
      createdByGit: false,
      warning: git.warning ?? (!git.isRepo ? 'Not a Git repository; created a plain task workspace directory.' : undefined)
    };
  }

  if (existsSync(worktree)) {
    return { branch, worktree, createdByGit: true, warning: 'Worktree path already exists; reusing it.' };
  }

  mkdirSync(resolve(worktree, '..'), { recursive: true });
  const result = runGit(input.cwd, ['worktree', 'add', '-B', branch, worktree, 'HEAD']);
  if (result.status !== 0) {
    mkdirSync(worktree, { recursive: true });
    return {
      branch,
      worktree,
      createdByGit: false,
      warning: `Could not create Git worktree: ${result.stderr.trim() || result.stdout.trim()}`
    };
  }

  return { branch, worktree, createdByGit: true };
}

function runGit(cwd: string, args: string[]) {
  return spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    windowsHide: true
  });
}
