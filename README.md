# Permanent Swarm Coding Orchestrator

A local Node/TypeScript orchestrator for turning one high-level coding goal into a coordinated team of specialist CLI agents. It plans a task DAG, waits for approval, prepares isolated worker workspaces, tracks blackboard notes and usage pressure in SQLite, generates handoff docs before limits become dangerous, and keeps final merge control with the user.

## Quick Start

```powershell
npm.cmd test
node src/cli.ts init
node src/cli.ts swarm "Build the feature with tests and docs"
node src/cli.ts approve <run-id>
node src/cli.ts serve --run <run-id>
```

`approve` creates worker prompts, a dispatch manifest, and a `launch-ready-agents.ps1` script. It does not start model CLIs unless you pass `--start-agents`.

## Connect AI Models

1. Copy `.env.example` to `.env`.
2. Fill only local values in `.env`; never commit that file.
3. Keep `.orchestrator/project.yaml` limited to environment variable names such as `apiKeyEnv` and `baseUrlEnv`.
4. Run `node src/cli.ts doctor` to verify profiles before launching agents.

Codex and Claude Code are simplest when you use their local subscription/OAuth login flows first:

```powershell
codex login
claude login
```

Kimi API and OpenCode-Kimi profiles read both credentials and API base locations from `.env`:

```dotenv
KIMI_CODE_API_KEY=
KIMI_CODE_OPENAI_BASE_URL=
KIMI_CODE_ANTHROPIC_BASE_URL=
```

The base URL fields are intentionally blank in `.env.example`; fill them from your provider account/docs locally. This keeps API locations and credentials out of Git.

## Core Commands

- `orchestrator init` creates `.orchestrator/project.yaml` plus reusable `agents/`, `roles/`, `skills/`, `workflows/`, `gates/`, and `plugins/` folders.
- `orchestrator doctor` validates config, agent adapter settings, and Git readiness.
- `orchestrator swarm "<goal>"` creates an approval-gated plan under `.orchestrator/runs/<run-id>/`.
- `orchestrator approve <run-id>` prepares task prompts and worker workspaces.
- `orchestrator note`, `status`, `brief`, `usage`, `handoff`, and `resume` keep agents coordinated through the shared blackboard.
- `orchestrator review <run-id> --task <id>` writes a review gate report.
- `orchestrator integrate <run-id>` writes a final approval report and never auto-merges to main.

## Auth Defaults

- Codex uses local subscription login by default; the orchestrator does not inject `OPENAI_API_KEY`.
- Claude Code uses subscription/OAuth by default and scrubs `ANTHROPIC_API_KEY` for subscription profiles.
- Kimi is supported through official CLI login, Kimi Code API keys, and OpenCode against the Kimi Code API.
- Kimi Code API profiles use `KIMI_CODE_API_KEY`, `KIMI_CODE_OPENAI_BASE_URL`, `KIMI_CODE_ANTHROPIC_BASE_URL`, and `kimi-for-coding`.

## Persistence

- Global state: `~/.orchestrator/orchestrator.db` or `ORCHESTRATOR_HOME/orchestrator.db`.
- Project config: `.orchestrator/project.yaml`.
- Run artifacts: `.orchestrator/runs/<run-id>/` for prompts, logs, reports, usage exports, handoffs, and integration output.
