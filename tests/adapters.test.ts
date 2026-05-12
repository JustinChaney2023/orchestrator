import { strict as assert } from 'node:assert';
import { isAbsolute } from 'node:path';
import test from 'node:test';

import { buildAgentInvocation, validateAgentConfig } from '../src/adapters.ts';

test('claude-code subscription adapter scrubs API key env so subscription auth wins', () => {
  const env = {
    ANTHROPIC_API_KEY: 'test-anthropic-placeholder',
    PATH: 'existing-path'
  };

  const invocation = buildAgentInvocation({
    agent: {
      name: 'claude-pro',
      adapter: 'claude-code',
      authMode: 'subscription',
      command: 'claude'
    },
    promptFile: 'prompt.md',
    cwd: 'repo',
    baseEnv: env
  });

  assert.equal(invocation.command, 'claude');
  assert.equal(invocation.env.ANTHROPIC_API_KEY, undefined);
  assert.equal(invocation.env.PATH, 'existing-path');
  assert.match(invocation.warnings.join('\n'), /ANTHROPIC_API_KEY/i);
});

test('codex subscription adapter does not require or inject OPENAI_API_KEY', () => {
  const invocation = buildAgentInvocation({
    agent: {
      name: 'codex-pro',
      adapter: 'codex',
      authMode: 'subscription',
      command: 'codex'
    },
    promptFile: 'prompt.md',
    cwd: 'repo',
    baseEnv: { OPENAI_API_KEY: 'test-openai-placeholder' }
  });

  assert.equal(invocation.command, 'codex');
  assert.equal(invocation.env.OPENAI_API_KEY, 'test-openai-placeholder');
  assert.equal(invocation.promptDelivery, 'file');
  assert.deepEqual(invocation.args, ['exec', '--prompt-file', 'prompt.md']);
});

test('kimi-code-api validates Kimi Code model, endpoint, and env key reference', () => {
  const valid = validateAgentConfig({
    name: 'kimi-code',
    adapter: 'kimi-code-api',
    authMode: 'apiKey',
    protocol: 'openai',
    baseUrlEnv: 'KIMI_CODE_OPENAI_BASE_URL',
    model: 'kimi-for-coding',
    apiKeyEnv: 'KIMI_CODE_API_KEY'
  });

  assert.deepEqual(valid.errors, []);

  const invalid = validateAgentConfig({
    name: 'kimi-wrong',
    adapter: 'kimi-code-api',
    authMode: 'apiKey',
    protocol: 'openai',
    baseUrl: 'committed-api-location',
    model: 'kimi-k2',
    apiKeyEnv: ''
  });

  assert.match(invalid.errors.join('\n'), /baseUrlEnv/);
  assert.match(invalid.errors.join('\n'), /kimi-for-coding/);
  assert.match(invalid.errors.join('\n'), /apiKeyEnv/);
});

test('kimi-code-api invocation uses an absolute local runner and Kimi Code env metadata', () => {
  const invocation = buildAgentInvocation({
    agent: {
      name: 'kimi-code',
      adapter: 'kimi-code-api',
      authMode: 'apiKey',
      protocol: 'openai',
      baseUrlEnv: 'KIMI_CODE_OPENAI_BASE_URL',
      model: 'kimi-for-coding',
      apiKeyEnv: 'KIMI_CODE_API_KEY'
    },
    promptFile: 'prompt.md',
    cwd: 'repo',
    baseEnv: {
      KIMI_CODE_API_KEY: 'test-kimi-placeholder',
      KIMI_CODE_OPENAI_BASE_URL: 'runtime-base-from-env'
    }
  });

  assert.equal(invocation.command, process.execPath);
  assert.equal(isAbsolute(invocation.args[0]!), true);
  assert.match(invocation.args[0]!, /kimi-api-runner\.ts$/);
  assert.equal(invocation.env.KIMI_CODE_BASE_URL, 'runtime-base-from-env');
  assert.equal(invocation.env.KIMI_CODE_MODEL, 'kimi-for-coding');
});

test('custom-cli supports stdin, arg, and file prompt delivery', () => {
  for (const promptDelivery of ['stdin', 'arg', 'file'] as const) {
    const invocation = buildAgentInvocation({
      agent: {
        name: `custom-${promptDelivery}`,
        adapter: 'custom-cli',
        authMode: 'external',
        command: 'fake-agent',
        promptDelivery
      },
      promptFile: 'prompt.md',
      promptText: 'Build the thing',
      cwd: 'repo',
      baseEnv: {}
    });

    assert.equal(invocation.promptDelivery, promptDelivery);
    assert.equal(invocation.command, 'fake-agent');
  }
});
