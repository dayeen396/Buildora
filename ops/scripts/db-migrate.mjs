import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function loadDotEnvIfPresent(filePath) {
  if (!existsSync(filePath)) return;
  const content = readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    const value = line.slice(eqIndex + 1).trim();
    if (key && !(key in process.env) && value !== '') {
      process.env[key] = value;
    }
  }
}

const repoRoot = resolve(import.meta.dirname, '../..');
loadDotEnvIfPresent(resolve(repoRoot, '.env'));

const defaultLocalDbUrl = 'postgresql://postgres:postgres@localhost:5432/buildora?schema=public';
const migrationUrl =
  process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL || defaultLocalDbUrl;

const result = spawnSync(
  'pnpm',
  ['--filter', '@buildora/api', 'exec', 'prisma', 'migrate', 'deploy'],
  {
    cwd: repoRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      DATABASE_URL: migrationUrl,
    },
  },
);

if (result.error) {
  console.error(result.error);
  process.exit(1);
}

process.exit(result.status ?? 1);
