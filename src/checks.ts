import { spawnSync } from 'node:child_process';

export interface CheckResult {
  command: string;
  passed: boolean;
  exitCode: number | null;
  output: string;
}

export function runChecks(checks: string[], cwd: string): CheckResult[] {
  return checks.map((command) => {
    const result = spawnSync(command, {
      cwd,
      encoding: 'utf8',
      shell: true,
      timeout: 120_000,
      windowsHide: true
    });
    return {
      command,
      passed: result.status === 0,
      exitCode: result.status,
      output: `${result.stdout ?? ''}${result.stderr ?? ''}`.trim()
    };
  });
}
