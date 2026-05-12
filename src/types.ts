export type AuthMode = 'subscription' | 'oauth' | 'apiKey' | 'external';
export type AgentAdapterName =
  | 'codex'
  | 'claude-code'
  | 'kimi-code-cli'
  | 'kimi-code-api'
  | 'opencode-kimi'
  | 'custom-cli';

export type PromptDelivery = 'stdin' | 'arg' | 'file';
export type TaskStatus =
  | 'planned'
  | 'ready'
  | 'claimed'
  | 'working'
  | 'blocked'
  | 'review'
  | 'done'
  | 'failed'
  | 'handoff-ready';

export type RunStatus =
  | 'awaiting_approval'
  | 'approved'
  | 'running'
  | 'paused'
  | 'integrating'
  | 'awaiting_final_approval'
  | 'done'
  | 'failed';

export type UsageConfidence = 'reported' | 'estimated' | 'unknown';
export type UsageLevel = 'ok' | 'warn' | 'handoff' | 'pause';

export interface UsageThresholds {
  warn: number;
  handoff: number;
  pause: number;
}

export interface AgentConfig {
  name: string;
  adapter: AgentAdapterName;
  authMode: AuthMode;
  command?: string;
  args?: string[];
  protocol?: 'openai' | 'anthropic';
  baseUrl?: string;
  baseUrlEnv?: string;
  model?: string;
  apiKeyEnv?: string;
  promptDelivery?: PromptDelivery;
  scrubEnv?: string[];
  enabled?: boolean;
}

export interface ProjectConfig {
  project: string;
  defaults: {
    maxWorkers: number;
    branchPrefix: string;
    worktreeRoot: string;
    dashboardPort: number;
    requireApprovalBeforeRun: boolean;
    requireApprovalBeforeMerge: boolean;
  };
  usageThresholds: UsageThresholds;
  agents: Record<string, AgentConfig>;
  checks: string[];
  sensitivePaths: string[];
  preservedFiles: string[];
  workflows: string[];
  roles: string[];
}

export interface SwarmTask {
  id: string;
  title: string;
  role: string;
  description: string;
  ownerAgent?: string;
  dependsOn: string[];
  fileScopes: string[];
  acceptanceCriteria: string[];
  checks: string[];
  risk: 'low' | 'medium' | 'high';
  status: TaskStatus;
}

export interface SwarmPlan {
  id: string;
  goal: string;
  repoPath: string;
  status: RunStatus;
  createdAt: string;
  maxWorkers: number;
  tasks: SwarmTask[];
  agents: AgentConfig[];
}

export interface UsageSnapshot {
  runId: string;
  agent: string;
  adapter: string;
  authMode: AuthMode;
  model?: string;
  taskId?: string;
  sessionId?: string;
  startedAt?: string;
  endedAt?: string;
  estimatedTokens?: number;
  reportedCostUsd?: number;
  contextPercent?: number;
  quotaPercent?: number;
  resetAt?: string;
  warningText?: string;
  confidence: UsageConfidence;
}

export interface BlackboardEvent {
  id?: number;
  runId: string;
  type: string;
  agent?: string;
  taskId?: string;
  message: string;
  createdAt?: string;
}

export interface HandoffInput {
  runId: string;
  goal: string;
  agent: string;
  role: string;
  taskId: string;
  taskTitle: string;
  branch: string;
  worktree: string;
  touchedFiles: string[];
  decisions: string[];
  blackboardSummary: string[];
  commandsRun: string[];
  testResults: string[];
  blockers: string[];
  risks: string[];
  nextSteps: string[];
}
