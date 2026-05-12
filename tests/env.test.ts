import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { loadProjectEnv } from '../src/env.ts';
import { removeDirBestEffort } from './helpers.ts';

test('project env loader reads .env values without committing secrets into config', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orchestrator-env-'));
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, '.env'), 'KIMI_CODE_OPENAI_BASE_URL=runtime-base-from-env\nKIMI_CODE_API_KEY=test-kimi-placeholder\n');

    const env = loadProjectEnv(dir, {});

    assert.equal(env.KIMI_CODE_OPENAI_BASE_URL, 'runtime-base-from-env');
    assert.equal(env.KIMI_CODE_API_KEY, 'test-kimi-placeholder');
  } finally {
    removeDirBestEffort(dir);
  }
});
