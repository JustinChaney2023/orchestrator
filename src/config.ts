import { existsSync, mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';

import type { ProjectConfig } from './types.ts';
import { readTextFile, writeTextFile } from './utils.ts';

export const PROJECT_CONFIG_PATH = '.orchestrator/project.yaml';

export function createDefaultProjectConfig(project = basename(process.cwd())): ProjectConfig {
  return {
    project,
    defaults: {
      maxWorkers: 4,
      branchPrefix: 'orchestrator/',
      worktreeRoot: '../orchestrator-worktrees',
      dashboardPort: 4317,
      requireApprovalBeforeRun: true,
      requireApprovalBeforeMerge: true
    },
    usageThresholds: {
      warn: 70,
      handoff: 80,
      pause: 90
    },
    agents: {
      'codex-pro': {
        name: 'codex-pro',
        adapter: 'codex',
        authMode: 'subscription',
        command: 'codex',
        enabled: true
      },
      'claude-pro': {
        name: 'claude-pro',
        adapter: 'claude-code',
        authMode: 'subscription',
        command: 'claude',
        scrubEnv: ['ANTHROPIC_API_KEY'],
        enabled: true
      },
      'kimi-cli': {
        name: 'kimi-cli',
        adapter: 'kimi-code-cli',
        authMode: 'oauth',
        command: 'kimi',
        enabled: false
      },
      'kimi-code': {
        name: 'kimi-code',
        adapter: 'kimi-code-api',
        authMode: 'apiKey',
        protocol: 'openai',
        baseUrlEnv: 'KIMI_CODE_OPENAI_BASE_URL',
        model: 'kimi-for-coding',
        apiKeyEnv: 'KIMI_CODE_API_KEY',
        enabled: false
      },
      'opencode-kimi': {
        name: 'opencode-kimi',
        adapter: 'opencode-kimi',
        authMode: 'apiKey',
        command: 'opencode',
        protocol: 'openai',
        baseUrlEnv: 'KIMI_CODE_OPENAI_BASE_URL',
        model: 'kimi-for-coding',
        apiKeyEnv: 'KIMI_CODE_API_KEY',
        enabled: false
      }
    },
    checks: ['npm.cmd test'],
    sensitivePaths: ['.env', '.env.local', '.env.production', 'secrets/', 'id_rsa'],
    preservedFiles: ['.env', '.env.local'],
    workflows: ['feature', 'bugfix', 'refactor', 'migration', 'security-audit', 'docs-sweep'],
    roles: ['architect', 'frontend', 'backend', 'database', 'qa', 'security', 'docs', 'reviewer', 'integrator']
  };
}

export function stringifyProjectConfig(config: ProjectConfig): string {
  return `${JSON.stringify(config, null, 2)}\n`;
}

export function parseProjectConfigObject(input: unknown): ProjectConfig {
  const raw = typeof input === 'string' ? JSON.parse(input) : input;
  if (!raw || typeof raw !== 'object') {
    throw new Error('Project config must be an object.');
  }

  const candidate = raw as ProjectConfig;
  if (!candidate.project) throw new Error('Project config requires project.');
  if (!candidate.defaults) throw new Error('Project config requires defaults.');
  if (!candidate.usageThresholds) throw new Error('Project config requires usageThresholds.');
  if (!(candidate.usageThresholds.warn < candidate.usageThresholds.handoff
    && candidate.usageThresholds.handoff < candidate.usageThresholds.pause)) {
    throw new Error('Usage thresholds must satisfy warn < handoff < pause.');
  }
  if (!candidate.agents || typeof candidate.agents !== 'object') {
    throw new Error('Project config requires agents.');
  }

  return {
    ...candidate,
    checks: candidate.checks ?? [],
    sensitivePaths: candidate.sensitivePaths ?? [],
    preservedFiles: candidate.preservedFiles ?? [],
    workflows: candidate.workflows ?? [],
    roles: candidate.roles ?? []
  };
}

export function loadProjectConfig(cwd = process.cwd()): ProjectConfig {
  const configPath = join(cwd, PROJECT_CONFIG_PATH);
  if (!existsSync(configPath)) return createDefaultProjectConfig(basename(cwd));
  return parseProjectConfigObject(readTextFile(configPath));
}

export function writeDefaultProjectConfig(cwd = process.cwd()): string {
  const configPath = join(cwd, PROJECT_CONFIG_PATH);
  mkdirSync(join(cwd, '.orchestrator/runs'), { recursive: true });
  if (!existsSync(configPath)) {
    writeTextFile(configPath, stringifyProjectConfig(createDefaultProjectConfig(basename(cwd))));
  }
  return configPath;
}
