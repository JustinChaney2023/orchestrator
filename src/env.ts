import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function loadProjectEnv(cwd: string, baseEnv: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const loaded: NodeJS.ProcessEnv = {};
  for (const file of ['.env', '.env.local']) {
    const path = join(cwd, file);
    if (!existsSync(path)) continue;
    Object.assign(loaded, parseEnvFile(readFileSync(path, 'utf8')));
  }
  return { ...loaded, ...baseEnv };
}

export function parseEnvFile(content: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    const value = stripQuotes(line.slice(separator + 1).trim());
    env[key] = value;
  }
  return env;
}

function stripQuotes(value: string): string {
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }
  return value;
}
