import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { type StartedTestPostgres, startMigratedPostgres } from './pg-test-harness';

describe('PostgreSQL roles, privileges, and forbid_update_delete() (integration)', () => {
  let pg: StartedTestPostgres;
  let adminClient: Client;
  let appClient: Client;
  let readonlyClient: Client;

  beforeAll(async () => {
    pg = await startMigratedPostgres();

    adminClient = new Client({ connectionString: pg.connectionUri });
    await adminClient.connect();

    // Assign ephemeral passwords inside the test container for direct role logins
    await adminClient.query(`ALTER ROLE erp_migrator WITH PASSWORD 'migrator_test_pw'`);
    await adminClient.query(`ALTER ROLE erp_app WITH PASSWORD 'app_test_pw'`);
    await adminClient.query(`ALTER ROLE erp_readonly WITH PASSWORD 'readonly_test_pw'`);

    // Create a sample append-only table owned by erp_migrator to test privileges and trigger
    await adminClient.query(`
      SET ROLE erp_migrator;
      CREATE TABLE public._foundation_append_only_probe (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        note text NOT NULL
      );
      CREATE TRIGGER trg_forbid_update_delete_probe
        BEFORE UPDATE OR DELETE ON public._foundation_append_only_probe
        FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();
      RESET ROLE;
    `);

    const host = pg.container.getHost();
    const port = pg.container.getPort();
    const database = pg.container.getDatabase();

    appClient = new Client({
      host,
      port,
      database,
      user: 'erp_app',
      password: 'app_test_pw',
    });
    await appClient.connect();

    readonlyClient = new Client({
      host,
      port,
      database,
      user: 'erp_readonly',
      password: 'readonly_test_pw',
    });
    await readonlyClient.connect();
  });

  afterAll(async () => {
    await readonlyClient?.end();
    await appClient?.end();
    await adminClient?.end();
    await pg?.stop();
  });

  it('installs pgcrypto and btree_gist extensions and assigns schema public to erp_migrator', async () => {
    const extRes = await adminClient.query<{ extname: string }>(
      `SELECT extname FROM pg_extension WHERE extname IN ('pgcrypto', 'btree_gist') ORDER BY extname`,
    );
    expect(extRes.rows.map((r) => r.extname)).toEqual(['btree_gist', 'pgcrypto']);

    const ownerRes = await adminClient.query<{ owner: string }>(
      `SELECT pg_get_userbyid(nspowner) AS owner FROM pg_namespace WHERE nspname = 'public'`,
    );
    expect(ownerRes.rows[0]?.owner).toBe('erp_migrator');
  });

  it('forbids erp_app from DROP, ALTER, or CREATE TABLE', async () => {
    await expect(
      appClient.query(`DROP TABLE public._foundation_append_only_probe`),
    ).rejects.toThrow(/must be owner of table/i);

    await expect(
      appClient.query(`ALTER TABLE public._foundation_append_only_probe ADD COLUMN extra text`),
    ).rejects.toThrow(/must be owner of table/i);

    await expect(
      appClient.query(`CREATE TABLE public._erp_app_forbidden_table (id int)`),
    ).rejects.toThrow(/permission denied for schema public/i);

    // erp_app cannot tamper with Prisma migration history either
    await expect(appClient.query(`DELETE FROM public._prisma_migrations`)).rejects.toThrow(
      /permission denied/i,
    );
  });

  it('allows erp_app to INSERT/SELECT and blocks UPDATE/DELETE via forbid_update_delete() raising APPEND_ONLY', async () => {
    const inserted = await appClient.query<{ id: string }>(
      `INSERT INTO public._foundation_append_only_probe (note) VALUES ('posted-entry') RETURNING id`,
    );
    const id = inserted.rows[0]?.id;
    expect(id).toBeTruthy();

    await expect(
      appClient.query(
        `UPDATE public._foundation_append_only_probe SET note = 'tampered' WHERE id = $1`,
        [id],
      ),
    ).rejects.toThrow(/APPEND_ONLY/);

    await expect(
      appClient.query(`DELETE FROM public._foundation_append_only_probe WHERE id = $1`, [id]),
    ).rejects.toThrow(/APPEND_ONLY/);
  });

  it('restricts erp_readonly to SELECT only', async () => {
    const rows = await readonlyClient.query<{ note: string }>(
      `SELECT note FROM public._foundation_append_only_probe`,
    );
    expect(rows.rows.length).toBeGreaterThanOrEqual(1);

    await expect(
      readonlyClient.query(
        `INSERT INTO public._foundation_append_only_probe (note) VALUES ('nope')`,
      ),
    ).rejects.toThrow(/permission denied/i);
  });
});
