import { strict as assert } from 'node:assert';
import test from 'node:test';

import { createDefaultProjectConfig, parseProjectConfigObject, stringifyProjectConfig } from '../src/config.ts';

test('default project config includes subscription-first Codex and Claude plus Kimi Code options', () => {
  const config = createDefaultProjectConfig('demo-project');

  assert.equal(config.project, 'demo-project');
  assert.equal(config.defaults.maxWorkers, 4);
  assert.equal(config.agents['codex-pro'].authMode, 'subscription');
  assert.equal(config.agents['claude-pro'].authMode, 'subscription');
  assert.equal(config.agents['kimi-cli'].adapter, 'kimi-code-cli');
  assert.equal(config.agents['kimi-code'].adapter, 'kimi-code-api');
  assert.equal(config.agents['kimi-code'].baseUrlEnv, 'KIMI_CODE_OPENAI_BASE_URL');
  assert.equal(config.agents['kimi-code'].baseUrl, undefined);
  assert.equal(config.usageThresholds.handoff, 80);
  assert.ok(config.sensitivePaths.includes('.env'));
});

test('project config round-trips through the generated YAML subset', () => {
  const original = createDefaultProjectConfig('roundtrip');
  const yaml = stringifyProjectConfig(original);
  const parsed = parseProjectConfigObject(yaml);

  assert.equal(parsed.project, 'roundtrip');
  assert.equal(parsed.agents['kimi-code'].model, 'kimi-for-coding');
  assert.deepEqual(parsed.checks, original.checks);
});

test('project config validation rejects unsafe usage thresholds', () => {
  assert.throws(() => parseProjectConfigObject({
    project: 'bad-thresholds',
    defaults: { maxWorkers: 4 },
    usageThresholds: { warn: 95, handoff: 80, pause: 70 },
    agents: {},
    checks: [],
    sensitivePaths: []
  }), /warn < handoff < pause/);
});
