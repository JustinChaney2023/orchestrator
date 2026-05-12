import { DatabaseSync } from 'node:sqlite';
import type { BlackboardEvent, TaskStatus, UsageSnapshot } from './types.ts';
import { ensureParentDir, nowIso } from './utils.ts';

export interface RunRecord {
  id: string;
  goal: string;
  repoPath: string;
  status: string;
  createdAt?: string;
}

export interface TaskRecord {
  runId: string;
  id: string;
  title: string;
  role: string;
  status: TaskStatus;
  dependsOn: string[];
  claimedBy?: string;
}

export interface OrchestratorStore {
  createRun(run: RunRecord): void;
  getRun(runId: string): RunRecord | null;
  listRuns(): RunRecord[];
  updateRunStatus(runId: string, status: string): void;
  upsertTask(task: TaskRecord): void;
  listTasks(runId: string): TaskRecord[];
  claimReadyTask(runId: string, agent: string): TaskRecord | null;
  appendEvent(event: BlackboardEvent): void;
  listEvents(runId: string): BlackboardEvent[];
  recordUsageSnapshot(snapshot: UsageSnapshot): void;
  listUsage(runId: string): UsageSnapshot[];
  close(): void;
}

export function createStore(dbPath: string): OrchestratorStore {
  ensureParentDir(dbPath);
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY,
      goal TEXT NOT NULL,
      repo_path TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tasks (
      run_id TEXT NOT NULL,
      id TEXT NOT NULL,
      title TEXT NOT NULL,
      role TEXT NOT NULL,
      status TEXT NOT NULL,
      depends_on TEXT NOT NULL,
      claimed_by TEXT,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (run_id, id)
    );
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id TEXT NOT NULL,
      type TEXT NOT NULL,
      agent TEXT,
      task_id TEXT,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS usage_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id TEXT NOT NULL,
      agent TEXT NOT NULL,
      adapter TEXT NOT NULL,
      auth_mode TEXT NOT NULL,
      model TEXT,
      task_id TEXT,
      session_id TEXT,
      started_at TEXT,
      ended_at TEXT,
      estimated_tokens INTEGER,
      reported_cost_usd REAL,
      context_percent REAL,
      quota_percent REAL,
      reset_at TEXT,
      warning_text TEXT,
      confidence TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  return {
    createRun(run) {
      db.prepare(`INSERT OR REPLACE INTO runs (id, goal, repo_path, status, created_at) VALUES (?, ?, ?, ?, ?)`)
        .run(run.id, run.goal, run.repoPath, run.status, run.createdAt ?? nowIso());
    },
    getRun(runId) {
      const row = db.prepare('SELECT * FROM runs WHERE id = ?').get(runId) as any;
      return row ? mapRun(row) : null;
    },
    listRuns() {
      return db.prepare('SELECT * FROM runs ORDER BY created_at DESC').all().map((row: any) => mapRun(row));
    },
    updateRunStatus(runId, status) {
      db.prepare('UPDATE runs SET status = ? WHERE id = ?').run(status, runId);
    },
    upsertTask(task) {
      db.prepare(`
        INSERT OR REPLACE INTO tasks (run_id, id, title, role, status, depends_on, claimed_by, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(task.runId, task.id, task.title, task.role, task.status, JSON.stringify(task.dependsOn), task.claimedBy ?? null, nowIso());
    },
    listTasks(runId) {
      return db.prepare('SELECT * FROM tasks WHERE run_id = ? ORDER BY id').all(runId).map((row: any) => mapTask(row));
    },
    claimReadyTask(runId, agent) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const row = db.prepare(`
          SELECT * FROM tasks
          WHERE run_id = ? AND status = 'ready' AND claimed_by IS NULL
          ORDER BY id LIMIT 1
        `).get(runId) as any;
        if (!row) {
          db.exec('COMMIT');
          return null;
        }
        db.prepare(`
          UPDATE tasks SET status = 'claimed', claimed_by = ?, updated_at = ?
          WHERE run_id = ? AND id = ? AND claimed_by IS NULL
        `).run(agent, nowIso(), runId, row.id);
        db.exec('COMMIT');
        return mapTask({ ...row, status: 'claimed', claimed_by: agent });
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    appendEvent(event) {
      db.prepare(`
        INSERT INTO events (run_id, type, agent, task_id, message, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(event.runId, event.type, event.agent ?? null, event.taskId ?? null, event.message, event.createdAt ?? nowIso());
    },
    listEvents(runId) {
      return db.prepare('SELECT * FROM events WHERE run_id = ? ORDER BY id').all(runId).map((row: any) => ({
        id: row.id,
        runId: row.run_id,
        type: row.type,
        agent: row.agent ?? undefined,
        taskId: row.task_id ?? undefined,
        message: row.message,
        createdAt: row.created_at
      }));
    },
    recordUsageSnapshot(snapshot) {
      db.prepare(`
        INSERT INTO usage_snapshots (
          run_id, agent, adapter, auth_mode, model, task_id, session_id, started_at, ended_at,
          estimated_tokens, reported_cost_usd, context_percent, quota_percent, reset_at, warning_text,
          confidence, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        snapshot.runId,
        snapshot.agent,
        snapshot.adapter,
        snapshot.authMode,
        snapshot.model ?? null,
        snapshot.taskId ?? null,
        snapshot.sessionId ?? null,
        snapshot.startedAt ?? null,
        snapshot.endedAt ?? null,
        snapshot.estimatedTokens ?? null,
        snapshot.reportedCostUsd ?? null,
        snapshot.contextPercent ?? null,
        snapshot.quotaPercent ?? null,
        snapshot.resetAt ?? null,
        snapshot.warningText ?? null,
        snapshot.confidence,
        nowIso()
      );
    },
    listUsage(runId) {
      return db.prepare('SELECT * FROM usage_snapshots WHERE run_id = ? ORDER BY id').all(runId).map((row: any) => ({
        runId: row.run_id,
        agent: row.agent,
        adapter: row.adapter,
        authMode: row.auth_mode,
        model: row.model ?? undefined,
        taskId: row.task_id ?? undefined,
        sessionId: row.session_id ?? undefined,
        startedAt: row.started_at ?? undefined,
        endedAt: row.ended_at ?? undefined,
        estimatedTokens: row.estimated_tokens ?? undefined,
        reportedCostUsd: row.reported_cost_usd ?? undefined,
        contextPercent: row.context_percent ?? undefined,
        quotaPercent: row.quota_percent ?? undefined,
        resetAt: row.reset_at ?? undefined,
        warningText: row.warning_text ?? undefined,
        confidence: row.confidence
      }));
    },
    close() {
      try {
        db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
      } catch {
        // Closing is best-effort; SQLite may already be finalizing sidecar files on Windows.
      }
      db.close();
    }
  };
}

function mapRun(row: any): RunRecord {
  return {
    id: row.id,
    goal: row.goal,
    repoPath: row.repo_path,
    status: row.status,
    createdAt: row.created_at
  };
}

function mapTask(row: any): TaskRecord {
  return {
    runId: row.run_id,
    id: row.id,
    title: row.title,
    role: row.role,
    status: row.status,
    dependsOn: JSON.parse(row.depends_on),
    claimedBy: row.claimed_by ?? undefined
  };
}
