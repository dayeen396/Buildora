-- =============================================================================
-- Buildora Construction ERP — Prompt 2: IAM, RBAC, Scoping, and Append-Only Audit Logs
-- =============================================================================

-- 1. users (employee_party_id links to employee party record created in Prompt 4)
CREATE TABLE public.users (
  id                           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id                   uuid NOT NULL,
  email                        text NOT NULL UNIQUE,
  full_name                    text NOT NULL,
  password_hash                text NOT NULL,
  employee_party_id            uuid NULL,
  is_active                    boolean NOT NULL DEFAULT true,
  all_branches_access          boolean NOT NULL DEFAULT false,
  all_projects_access          boolean NOT NULL DEFAULT false,
  mfa_enabled                  boolean NOT NULL DEFAULT false,
  mfa_secret_encrypted         text NULL,
  mfa_pending_secret_encrypted text NULL,
  mfa_recovery_codes_hash      jsonb NULL,
  failed_login_attempts        integer NOT NULL DEFAULT 0 CHECK (failed_login_attempts >= 0),
  locked_until                 timestamptz NULL,
  last_login_at                timestamptz NULL,
  created_at                   timestamptz NOT NULL DEFAULT now(),
  updated_at                   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_users_company_id ON public.users (company_id);

-- 2. roles
CREATE TABLE public.roles (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   uuid NOT NULL,
  code         text NOT NULL,
  name         text NOT NULL,
  description  text NULL,
  mfa_required boolean NOT NULL DEFAULT false,
  is_system    boolean NOT NULL DEFAULT false,
  is_read_only boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_roles_company_code UNIQUE (company_id, code)
);

CREATE INDEX idx_roles_company_id ON public.roles (company_id);

-- 3. permissions
CREATE TABLE public.permissions (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code               text NOT NULL UNIQUE,
  module             text NOT NULL,
  resource           text NOT NULL,
  action             text NOT NULL CHECK (
    action IN (
      'view',
      'create',
      'edit_draft',
      'submit',
      'approve',
      'reject',
      'post',
      'reverse',
      'export',
      'manage'
    )
  ),
  description        text NOT NULL,
  is_finance_posting boolean NOT NULL DEFAULT false,
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_permissions_module ON public.permissions (module);

-- 4. role_permissions
CREATE TABLE public.role_permissions (
  role_id       uuid NOT NULL REFERENCES public.roles (id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES public.permissions (id) ON DELETE CASCADE,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (role_id, permission_id)
);

-- 5. user_roles
CREATE TABLE public.user_roles (
  user_id     uuid NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  role_id     uuid NOT NULL REFERENCES public.roles (id) ON DELETE CASCADE,
  assigned_by uuid NULL REFERENCES public.users (id) ON DELETE SET NULL,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role_id)
);

-- 6. user_project_access
CREATE TABLE public.user_project_access (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  user_id    uuid NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  project_id uuid NOT NULL,
  granted_by uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_user_project_access UNIQUE (user_id, project_id)
);

CREATE INDEX idx_user_project_access_company_user ON public.user_project_access (company_id, user_id);

-- 7. user_branch_access
CREATE TABLE public.user_branch_access (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  user_id    uuid NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  branch_id  uuid NOT NULL,
  granted_by uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_user_branch_access UNIQUE (user_id, branch_id)
);

CREATE INDEX idx_user_branch_access_company_user ON public.user_branch_access (company_id, user_id);

-- 8. sessions
CREATE TABLE public.sessions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  company_id       uuid NOT NULL,
  token_hash       text NOT NULL UNIQUE,
  mfa_verified     boolean NOT NULL DEFAULT false,
  ip               text NULL,
  user_agent       text NULL,
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  expires_at       timestamptz NOT NULL,
  revoked_at       timestamptz NULL,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_sessions_user_revoked ON public.sessions (user_id, revoked_at);
CREATE INDEX idx_sessions_company_id ON public.sessions (company_id);
CREATE INDEX idx_sessions_expires_at ON public.sessions (expires_at);

-- 9. audit_logs (strictly append-only via trigger AND REVOKE)
CREATE TABLE public.audit_logs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  at          timestamptz NOT NULL DEFAULT now(),
  actor_id    uuid NULL,
  request_id  text NOT NULL,
  ip          text NULL,
  action      text NOT NULL,
  entity_type text NOT NULL,
  entity_id   text NULL,
  company_id  uuid NULL,
  project_id  uuid NULL,
  before      jsonb NULL,
  after       jsonb NULL,
  reason      text NULL
);

CREATE INDEX idx_audit_logs_company_at ON public.audit_logs (company_id, at DESC);
CREATE INDEX idx_audit_logs_action_at ON public.audit_logs (action, at DESC);
CREATE INDEX idx_audit_logs_actor_id ON public.audit_logs (actor_id);
CREATE INDEX idx_audit_logs_entity ON public.audit_logs (entity_type, entity_id);

CREATE TRIGGER trg_audit_logs_append_only
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();

-- 10. role_assignment_requests (dual-control approval enforced at DB layer)
CREATE TABLE public.role_assignment_requests (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id      uuid NOT NULL,
  target_user_id  uuid NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  role_id         uuid NOT NULL REFERENCES public.roles (id) ON DELETE CASCADE,
  requested_by_id uuid NOT NULL REFERENCES public.users (id) ON DELETE RESTRICT,
  reviewed_by_id  uuid NULL REFERENCES public.users (id) ON DELETE SET NULL,
  status          text NOT NULL DEFAULT 'PENDING' CHECK (
    status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')
  ),
  reason          text NOT NULL,
  review_note     text NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  reviewed_at     timestamptz NULL,
  CONSTRAINT chk_role_req_dual_control CHECK (
    reviewed_by_id IS NULL
    OR (reviewed_by_id <> requested_by_id AND reviewed_by_id <> target_user_id)
  )
);

CREATE INDEX idx_role_req_company_status ON public.role_assignment_requests (company_id, status);
CREATE INDEX idx_role_req_target_user ON public.role_assignment_requests (target_user_id);

-- 11. Transfer ownership to erp_migrator & enforce least-privilege grants
ALTER TABLE public.users OWNER TO erp_migrator;
ALTER TABLE public.roles OWNER TO erp_migrator;
ALTER TABLE public.permissions OWNER TO erp_migrator;
ALTER TABLE public.role_permissions OWNER TO erp_migrator;
ALTER TABLE public.user_roles OWNER TO erp_migrator;
ALTER TABLE public.user_project_access OWNER TO erp_migrator;
ALTER TABLE public.user_branch_access OWNER TO erp_migrator;
ALTER TABLE public.sessions OWNER TO erp_migrator;
ALTER TABLE public.audit_logs OWNER TO erp_migrator;
ALTER TABLE public.role_assignment_requests OWNER TO erp_migrator;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.users,
  public.roles,
  public.permissions,
  public.role_permissions,
  public.user_roles,
  public.user_project_access,
  public.user_branch_access,
  public.sessions,
  public.role_assignment_requests
TO erp_app;

-- audit_logs: INSERT and SELECT ONLY for erp_app (explicitly revoke UPDATE, DELETE, TRUNCATE)
REVOKE ALL ON TABLE public.audit_logs FROM PUBLIC, erp_app, erp_readonly;
GRANT SELECT, INSERT ON TABLE public.audit_logs TO erp_app;
GRANT SELECT ON TABLE public.audit_logs TO erp_readonly;

GRANT SELECT ON
  public.users,
  public.roles,
  public.permissions,
  public.role_permissions,
  public.user_roles,
  public.user_project_access,
  public.user_branch_access,
  public.sessions,
  public.role_assignment_requests
TO erp_readonly;
