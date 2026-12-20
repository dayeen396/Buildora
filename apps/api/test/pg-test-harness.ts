import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

export interface StartedTestPostgres {
  container: StartedPostgreSqlContainer;
  connectionUri: string;
  stop: () => Promise<void>;
}

const API_ROOT = resolve(__dirname, '..');

export async function startMigratedPostgres(): Promise<StartedTestPostgres> {
  const container = await new PostgreSqlContainer('postgres:16-alpine')
    .withDatabase('buildora_test')
    .withUsername('postgres')
    .withPassword('postgres')
    .start();

  const connectionUri = container.getConnectionUri();

  execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
    cwd: API_ROOT,
    env: {
      ...process.env,
      DATABASE_URL: connectionUri,
    },
    stdio: 'pipe',
  });

  return {
    container,
    connectionUri,
    stop: async () => {
      await container.stop();
    },
  };
}
