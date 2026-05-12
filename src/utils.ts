import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export function nowIso(): string {
  return new Date().toISOString();
}

export function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return slug || 'run';
}

export function stableId(prefix: string, seed: string): string {
  const hash = createHash('sha256').update(seed).digest('hex').slice(0, 8);
  return `${prefix}-${slugify(seed).slice(0, 28)}-${hash}`;
}

export function ensureParentDir(path: string): void {
  mkdirSync(dirname(path), { recursive: true });
}

export function writeTextFile(path: string, content: string): void {
  ensureParentDir(path);
  writeFileSync(path, content, 'utf8');
}

export function readTextFile(path: string): string {
  return readFileSync(path, 'utf8');
}

export function redactSecrets(value: string, sensitiveKeys = ['API_KEY', 'TOKEN', 'SECRET', 'PASSWORD']): string {
  let result = value;
  for (const key of sensitiveKeys) {
    const re = new RegExp(`(${key}\\s*[=:]\\s*)[^\\s"']+`, 'gi');
    result = result.replace(re, '$1[REDACTED]');
  }
  return result;
}

export function uniqueValues<T>(values: T[]): T[] {
  return Array.from(new Set(values));
}
