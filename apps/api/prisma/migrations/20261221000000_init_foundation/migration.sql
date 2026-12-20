-- =============================================================================
-- Buildora Construction ERP — Initial Foundation Migration
-- Extensions, least-privilege roles, default privileges, and append-only trigger
-- =============================================================================

-- 1. Required PostgreSQL extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 2. Database roles (idempotent creation; passwords are set out-of-band by ops)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_migrator') THEN
    CREATE ROLE erp_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_app') THEN
    CREATE ROLE erp_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_readonly') THEN
    CREATE ROLE erp_readonly LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END
$$;

-- 3. Database connect privileges
DO $$
BEGIN
  EXECUTE format(
    'GRANT CONNECT ON DATABASE %I TO erp_migrator, erp_app, erp_readonly',
    current_database()
  );
END
$$;

-- 4. Schema ownership and least-privilege grants
ALTER SCHEMA public OWNER TO erp_migrator;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM erp_app, erp_readonly;

GRANT USAGE, CREATE ON SCHEMA public TO erp_migrator;
GRANT USAGE ON SCHEMA public TO erp_app, erp_readonly;

-- Existing tables, sequences, and functions in public
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO erp_migrator;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO erp_migrator;
GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public TO erp_migrator;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO erp_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO erp_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO erp_app;

GRANT SELECT ON ALL TABLES IN SCHEMA public TO erp_readonly;

-- Ensure runtime & readonly roles can only inspect Prisma migration metadata
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = '_prisma_migrations'
  ) THEN
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public._prisma_migrations FROM erp_app, erp_readonly;
    GRANT SELECT ON TABLE public._prisma_migrations TO erp_app, erp_readonly;
  END IF;
END
$$;

-- 5. Default privileges for future objects created by erp_migrator or current_user
ALTER DEFAULT PRIVILEGES FOR ROLE erp_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO erp_app;
ALTER DEFAULT PRIVILEGES FOR ROLE erp_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO erp_app;
ALTER DEFAULT PRIVILEGES FOR ROLE erp_migrator IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO erp_app;
ALTER DEFAULT PRIVILEGES FOR ROLE erp_migrator IN SCHEMA public
  GRANT SELECT ON TABLES TO erp_readonly;

DO $$
BEGIN
  IF current_user <> 'erp_migrator' THEN
    EXECUTE format(
      'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO erp_app',
      current_user
    );
    EXECUTE format(
      'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO erp_app',
      current_user
    );
    EXECUTE format(
      'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO erp_app',
      current_user
    );
    EXECUTE format(
      'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT SELECT ON TABLES TO erp_readonly',
      current_user
    );
  END IF;
END
$$;

-- 6. Reusable append-only trigger function for immutable financial/ledger tables
CREATE OR REPLACE FUNCTION public.forbid_update_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'APPEND_ONLY'
    USING ERRCODE = '55000',
          DETAIL = format('%s on %I.%I is forbidden', TG_OP, TG_TABLE_SCHEMA, TG_TABLE_NAME),
          HINT = 'Posted records are immutable. Create a reversal entry instead.';
END;
$$;

ALTER FUNCTION public.forbid_update_delete() OWNER TO erp_migrator;
GRANT EXECUTE ON FUNCTION public.forbid_update_delete() TO erp_app;
