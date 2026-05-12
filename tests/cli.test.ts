import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { strict as assert } from 'node:assert';
import test from 'node:test';

import { removeDirBestEffort } from './helpers.ts';

const cliPath = resolve('src/cli.ts');

test('cli init and swarm create project config, global db, and run artifacts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orchestrator-cli-'));
  const home = join(dir, 'home');
  const env = { ...process.env, ORCHESTRATOR_HOME: home };

  try {
    execFileSync(process.execPath, [cliPath, 'init'], { cwd: dir, env, encoding: 'utf8' });
    const output = execFileSync(process.execPath, [cliPath, 'swarm', 'Build a dashboard with tests'], {
      cwd: dir,
      env,
      encoding: 'utf8'
    });

    const runId = output.match(/Run:\s+(\S+)/)?.[1];
    assert.ok(runId, output);
    assert.ok(existsSync(join(dir, '.orchestrator', 'project.yaml')));
    assert.ok(existsSync(join(home, 'orchestrator.db')));
    assert.ok(existsSync(join(dir, '.orchestrator', 'runs', runId, 'plan.json')));
  } finally {
    removeDirBestEffort(dir);
  }
});

test('cli approve writes worker prompts and dispatch manifest without launching agents by default', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orchestrator-approve-'));
  const home = join(dir, 'home');
  const env = { ...process.env, ORCHESTRATOR_HOME: home };

  try {
    execFileSync(process.execPath, [cliPath, 'init'], { cwd: dir, env, encoding: 'utf8' });
    const swarmOutput = execFileSync(process.execPath, [cliPath, 'swarm', 'Implement API rate limit docs'], {
      cwd: dir,
      env,
      encoding: 'utf8'
    });
    const runId = swarmOutput.match(/Run:\s+(\S+)/)?.[1];
    assert.ok(runId, swarmOutput);

    execFileSync(process.execPath, [cliPath, 'approve', runId], { cwd: dir, env, encoding: 'utf8' });
    const manifestPath = join(dir, '.orchestrator', 'runs', runId, 'dispatch.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

    assert.equal(manifest.startedAgents, false);
    assert.ok(manifest.assignments.length >= 3);
    assert.ok(existsSync(join(dir, '.orchestrator', 'runs', runId, 'prompts', `${manifest.assignments[0].taskId}.md`)));
  } finally {
    removeDirBestEffort(dir);
  }
});

test('cli usage records quota and context snapshots for handoff decisions', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orchestrator-usage-'));
  const home = join(dir, 'home');
  const env = { ...process.env, ORCHESTRATOR_HOME: home };

  try {
    execFileSync(process.execPath, [cliPath, 'init'], { cwd: dir, env, encoding: 'utf8' });
    const swarmOutput = execFileSync(process.execPath, [cliPath, 'swarm', 'Track model usage'], {
      cwd: dir,
      env,
      encoding: 'utf8'
    });
    const runId = swarmOutput.match(/Run:\s+(\S+)/)?.[1];
    assert.ok(runId, swarmOutput);

    execFileSync(process.execPath, [
      cliPath,
      'usage',
      runId,
      '--agent',
      'claude-pro',
      '--adapter',
      'claude-code',
      '--auth-mode',
      'subscription',
      '--quota',
      '81',
      '--context',
      '72',
      '--model',
      'sonnet'
    ], { cwd: dir, env, encoding: 'utf8' });
    const output = execFileSync(process.execPath, [cliPath, 'usage', runId], { cwd: dir, env, encoding: 'utf8' });

    assert.match(output, /claude-pro/);
    assert.match(output, /handoff/);
  } finally {
    removeDirBestEffort(dir);
  }
});
