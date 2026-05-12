import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { createStore } from '../src/store.ts';
import { removeDirBestEffort } from './helpers.ts';

test('store persists runs, events, usage snapshots, and atomic task claims', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orchestrator-store-'));
  try {
    const store = createStore(join(dir, 'orchestrator.db'));
    store.createRun({
      id: 'run-1',
      goal: 'Build a thing',
      repoPath: dir,
      status: 'awaiting_approval'
    });
    store.upsertTask({
      runId: 'run-1',
      id: 'task-1',
      title: 'Implement feature',
      role: 'frontend specialist',
      status: 'ready',
      dependsOn: []
    });
    store.appendEvent({
      runId: 'run-1',
      type: 'note',
      agent: 'codex-pro',
      taskId: 'task-1',
      message: 'Starting implementation'
    });
    store.recordUsageSnapshot({
      runId: 'run-1',
      agent: 'codex-pro',
      adapter: 'codex',
      authMode: 'subscription',
      model: 'default',
      confidence: 'estimated',
      quotaPercent: 71
    });

    assert.equal(store.claimReadyTask('run-1', 'codex-pro')?.id, 'task-1');
    assert.equal(store.claimReadyTask('run-1', 'claude-pro'), null);
    assert.equal(store.listEvents('run-1').length, 1);
    assert.equal(store.listUsage('run-1')[0]!.quotaPercent, 71);
    store.close();
  } finally {
    removeDirBestEffort(dir);
  }
});
