# Agent Profiles

Reusable CLI adapter profiles live here. The active project config in `.orchestrator/project.yaml` decides which profiles are enabled for a run.

Supported v1 adapters:

- `codex` for local Codex CLI subscription sessions.
- `claude-code` for Claude Code subscription/OAuth sessions.
- `kimi-code-cli` for official Kimi CLI login and `/usage`.
- `kimi-code-api` for `KIMI_CODE_API_KEY` and `kimi-for-coding`.
- `opencode-kimi` for OpenCode configured against Kimi Code.
- `custom-cli` for stdin, arg, or prompt-file based local tools.
