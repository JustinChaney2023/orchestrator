import { fileURLToPath } from 'node:url';

import type { AgentConfig, AuthMode, PromptDelivery } from './types.ts';

const kimiApiRunnerPath = fileURLToPath(new URL('./kimi-api-runner.ts', import.meta.url));

export interface InvocationInput {
  agent: AgentConfig;
  promptFile: string;
  promptText?: string;
  cwd: string;
  baseEnv: NodeJS.ProcessEnv;
}

export interface AgentInvocation {
  command: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  promptDelivery: PromptDelivery;
  stdin?: string;
  warnings: string[];
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export function validateAgentConfig(agent: AgentConfig): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!agent.name) errors.push('Agent requires name.');
  if (!agent.adapter) errors.push(`Agent ${agent.name} requires adapter.`);
  if (!agent.authMode) errors.push(`Agent ${agent.name} requires authMode.`);

  if (agent.adapter === 'kimi-code-api' || agent.adapter === 'opencode-kimi') {
    if (agent.model !== 'kimi-for-coding') {
      errors.push(`${agent.name} must use model kimi-for-coding for Kimi Code benefits.`);
    }
    if (!agent.apiKeyEnv) {
      errors.push(`${agent.name} requires apiKeyEnv so secrets stay out of config.`);
    }
    if (!agent.baseUrlEnv) {
      errors.push(`${agent.name} requires baseUrlEnv so API locations stay in .env.`);
    }
    if (agent.baseUrl) {
      errors.push(`${agent.name} must not commit baseUrl; put API locations in .env and reference baseUrlEnv.`);
    }
  }

  if (agent.adapter === 'claude-code' && agent.authMode === 'subscription') {
    warnings.push(`${agent.name} will prefer Claude Code subscription OAuth; ANTHROPIC_API_KEY should be unset or scrubbed.`);
  }

  if (agent.adapter === 'codex' && agent.authMode === 'subscription') {
    warnings.push(`${agent.name} will use local Codex ChatGPT subscription login; no manual OPENAI_API_KEY is required.`);
  }

  return { valid: errors.length === 0, errors, warnings };
}

export function buildAgentInvocation(input: InvocationInput): AgentInvocation {
  const warnings: string[] = [];
  const env: NodeJS.ProcessEnv = { ...input.baseEnv };
  const command = input.agent.command ?? defaultCommand(input.agent.adapter);
  const promptDelivery = input.agent.promptDelivery ?? defaultPromptDelivery(input.agent.adapter);
  const args = [...(input.agent.args ?? defaultArgs(input.agent, input.promptFile, input.promptText))];

  for (const key of input.agent.scrubEnv ?? []) {
    if (env[key] !== undefined) {
      delete env[key];
      warnings.push(`${key} was scrubbed so ${input.agent.name} can use ${input.agent.authMode} auth.`);
    }
  }

  if (input.agent.adapter === 'claude-code' && input.agent.authMode === 'subscription' && env.ANTHROPIC_API_KEY) {
    delete env.ANTHROPIC_API_KEY;
    warnings.push('ANTHROPIC_API_KEY was scrubbed because Claude Code subscription auth should take precedence.');
  }

  if ((input.agent.adapter === 'kimi-code-api' || input.agent.adapter === 'opencode-kimi') && input.agent.apiKeyEnv) {
    if (!env[input.agent.apiKeyEnv]) {
      warnings.push(`${input.agent.apiKeyEnv} is not set; ${input.agent.name} cannot call Kimi Code API until configured.`);
    } else {
      env.KIMI_CODE_API_KEY = env[input.agent.apiKeyEnv];
    }
    if (input.agent.baseUrlEnv && env[input.agent.baseUrlEnv]) {
      env.KIMI_CODE_BASE_URL = env[input.agent.baseUrlEnv];
    } else {
      warnings.push(`${input.agent.baseUrlEnv ?? 'baseUrlEnv'} is not set; API location must come from .env or the process environment.`);
    }
    env.KIMI_CODE_MODEL = input.agent.model;
    env.KIMI_CODE_PROTOCOL = input.agent.protocol ?? 'openai';
  }

  const invocation: AgentInvocation = {
    command,
    args,
    cwd: input.cwd,
    env,
    promptDelivery,
    warnings
  };

  if (promptDelivery === 'stdin') invocation.stdin = input.promptText ?? '';
  return invocation;
}

function defaultCommand(adapter: AgentConfig['adapter']): string {
  switch (adapter) {
    case 'codex':
      return 'codex';
    case 'claude-code':
      return 'claude';
    case 'kimi-code-cli':
      return 'kimi';
    case 'opencode-kimi':
      return 'opencode';
    case 'kimi-code-api':
      return process.execPath;
    case 'custom-cli':
      return 'agent';
  }
}

function defaultPromptDelivery(adapter: AgentConfig['adapter']): PromptDelivery {
  if (adapter === 'custom-cli') return 'stdin';
  return 'file';
}

function defaultArgs(agent: AgentConfig, promptFile: string, promptText?: string): string[] {
  switch (agent.adapter) {
    case 'codex':
      return ['exec', '--prompt-file', promptFile];
    case 'claude-code':
      return ['--print', `Read ${promptFile} and complete the assigned task.`];
    case 'kimi-code-cli':
      return ['--prompt', `Read ${promptFile} and complete the assigned task.`];
    case 'opencode-kimi':
      return ['run', '--prompt-file', promptFile];
    case 'kimi-code-api':
      return [kimiApiRunnerPath, '--prompt-file', promptFile];
    case 'custom-cli':
      if (agent.promptDelivery === 'arg') return [promptText ?? ''];
      if (agent.promptDelivery === 'file') return [promptFile];
      return [];
  }
}

export function summarizeAuthMode(agent: AgentConfig): string {
  const auth: Record<AuthMode, string> = {
    subscription: 'subscription',
    oauth: 'oauth',
    apiKey: 'api-key',
    external: 'external'
  };
  return auth[agent.authMode];
}
