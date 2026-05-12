import type { AuthMode, UsageLevel, UsageSnapshot, UsageThresholds } from './types.ts';
import { nowIso } from './utils.ts';

export interface EvaluateUsageInput {
  quotaPercent?: number;
  contextPercent?: number;
  warningText?: string;
  thresholds: UsageThresholds;
}

export function evaluateUsageThreshold(input: EvaluateUsageInput): { level: UsageLevel; reason: string } {
  const warning = input.warningText ?? '';
  if (/limit reached|usage limit|quota exceeded|context.*full|rate limit/i.test(warning)) {
    return { level: 'pause', reason: warning };
  }

  const percent = Math.max(input.quotaPercent ?? 0, input.contextPercent ?? 0);
  if (percent >= input.thresholds.pause) return { level: 'pause', reason: `${percent}% usage is at or above pause threshold.` };
  if (percent >= input.thresholds.handoff) return { level: 'handoff', reason: `${percent}% usage is at or above handoff threshold.` };
  if (percent >= input.thresholds.warn) return { level: 'warn', reason: `${percent}% usage is at or above warn threshold.` };
  return { level: 'ok', reason: 'Usage is below warning threshold.' };
}

export interface EstimateUsageInput {
  runId: string;
  agent: string;
  adapter: string;
  authMode: AuthMode;
  model?: string;
  taskId?: string;
  text: string;
}

export function estimateUsageFromText(input: EstimateUsageInput): UsageSnapshot {
  const contextPercent = extractPercent(input.text, /context(?: window)?(?: is)?\s*(?:at|is)?\s*(\d{1,3})%/i);
  const quotaPercent = extractPercent(input.text, /(?:quota|usage|limit)(?: is)?\s*(?:at|is)?\s*(\d{1,3})%/i);
  const cost = extractMoney(input.text);
  const warningMatch = input.text.match(/(limit reached[^.\n]*|usage limit[^.\n]*|quota exceeded[^.\n]*|context[^.\n]*full[^.\n]*)/i);

  return {
    runId: input.runId,
    agent: input.agent,
    adapter: input.adapter,
    authMode: input.authMode,
    model: input.model,
    taskId: input.taskId,
    endedAt: nowIso(),
    contextPercent,
    quotaPercent,
    reportedCostUsd: cost,
    warningText: warningMatch?.[1],
    confidence: cost !== undefined ? 'reported' : 'estimated'
  };
}

function extractPercent(text: string, re: RegExp): number | undefined {
  const match = text.match(re);
  if (!match) return undefined;
  const value = Number(match[1]);
  if (!Number.isFinite(value)) return undefined;
  return Math.max(0, Math.min(value, 100));
}

function extractMoney(text: string): number | undefined {
  const match = text.match(/\$([0-9]+(?:\.[0-9]+)?)/);
  if (!match) return undefined;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : undefined;
}
