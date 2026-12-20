export const PERMISSION_ACTIONS = [
  'view',
  'create',
  'edit_draft',
  'submit',
  'approve',
  'reject',
  'post',
  'reverse',
  'export',
  'manage',
] as const;

export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

export const TIER1_MODULES = [
  'iam',
  'organization',
  'parties',
  'catalog',
  'accounting',
  'payments',
  'bankrec',
  'projects',
  'boq',
  'budget',
  'procurement',
  'inventory',
  'workforce',
  'payroll',
  'labour',
  'subcontracts',
  'billing',
  'reporting',
  'site',
  'tenders',
] as const;

export type Tier1Module = (typeof TIER1_MODULES)[number];

export interface PermissionDefinition {
  code: string;
  module: Tier1Module;
  resource: string;
  action: PermissionAction;
  description: string;
  /**
   * True for approve/post/reverse on money-bearing financial documents or period closing.
   * Super Administrators are forbidden from holding these permissions directly;
   * granting any role containing these permissions requires second-admin approval.
   */
  isFinancePosting: boolean;
}

interface ResourceSpec {
  module: Tier1Module;
  resource: string;
  label: string;
  actions: readonly PermissionAction[];
  financePostingActions?: readonly PermissionAction[];
}

const RESOURCE_SPECS: readonly ResourceSpec[] = [
  // 1. IAM
  {
    module: 'iam',
    resource: 'users',
    label: 'Users',
    actions: ['view', 'create', 'edit_draft', 'manage'],
  },
  {
    module: 'iam',
    resource: 'roles',
    label: 'Roles & Permissions',
    actions: ['view', 'create', 'edit_draft', 'manage'],
  },
  {
    module: 'iam',
    resource: 'access',
    label: 'Project & Branch Access',
    actions: ['view', 'manage'],
  },
  {
    module: 'iam',
    resource: 'role_requests',
    label: 'Role Assignment Requests',
    actions: ['view', 'create', 'approve', 'reject'],
  },
  {
    module: 'iam',
    resource: 'settings',
    label: 'Security Settings',
    actions: ['view', 'manage'],
  },
  {
    module: 'iam',
    resource: 'audit_logs',
    label: 'Audit Logs',
    actions: ['view', 'export'],
  },

  // 2. Organization
  {
    module: 'organization',
    resource: 'companies',
    label: 'Companies',
    actions: ['view', 'manage'],
  },
  {
    module: 'organization',
    resource: 'branches',
    label: 'Branches',
    actions: ['view', 'create', 'edit_draft', 'manage'],
  },

  // 3. Parties
  {
    module: 'parties',
    resource: 'directory',
    label: 'Parties Directory',
    actions: ['view', 'create', 'edit_draft', 'manage', 'export'],
  },

  // 4. Catalog
  {
    module: 'catalog',
    resource: 'items',
    label: 'Material & Service Catalog',
    actions: ['view', 'create', 'edit_draft', 'manage'],
  },

  // 5. Accounting (money posting)
  {
    module: 'accounting',
    resource: 'accounts',
    label: 'Chart of Accounts',
    actions: ['view', 'create', 'edit_draft', 'manage'],
  },
  {
    module: 'accounting',
    resource: 'periods',
    label: 'Accounting Periods',
    actions: ['view', 'manage'],
    financePostingActions: ['manage'],
  },
  {
    module: 'accounting',
    resource: 'journals',
    label: 'General Ledger Journals',
    actions: [
      'view',
      'create',
      'edit_draft',
      'submit',
      'approve',
      'reject',
      'post',
      'reverse',
      'export',
    ],
    financePostingActions: ['approve', 'post', 'reverse'],
  },

  // 6. Payments (money posting)
  {
    module: 'payments',
    resource: 'vouchers',
    label: 'Payment Vouchers',
    actions: [
      'view',
      'create',
      'edit_draft',
      'submit',
      'approve',
      'reject',
      'post',
      'reverse',
      'export',
    ],
    financePostingActions: ['approve', 'post', 'reverse'],
  },

  // 7. Bank Reconciliation (money posting)
  {
    module: 'bankrec',
    resource: 'reconciliations',
    label: 'Bank Reconciliations',
    actions: ['view', 'create', 'edit_draft', 'submit', 'approve', 'post', 'export'],
    financePostingActions: ['approve', 'post'],
  },

  // 8. Projects
  {
    module: 'projects',
    resource: 'projects',
    label: 'Projects',
    actions: ['view', 'create', 'edit_draft', 'approve', 'manage'],
  },

  // 9. BOQ
  {
    module: 'boq',
    resource: 'items',
    label: 'Bill of Quantities',
    actions: ['view', 'create', 'edit_draft', 'submit', 'approve', 'reject', 'export'],
  },

  // 10. Budget
  {
    module: 'budget',
    resource: 'budgets',
    label: 'Project Budgets',
    actions: ['view', 'create', 'edit_draft', 'submit', 'approve', 'reject', 'export'],
  },

  // 11. Procurement (PO is commitment; GRN acceptance posts accrual cost)
  {
    module: 'procurement',
    resource: 'purchase_orders',
    label: 'Purchase Orders',
    actions: ['view', 'create', 'edit_draft', 'submit', 'approve', 'reject', 'export'],
  },
  {
    module: 'procurement',
    resource: 'grns',
    label: 'Goods Receipt Notes',
    actions: ['view', 'create', 'edit_draft', 'submit', 'approve', 'reject', 'post'],
    financePostingActions: ['approve', 'post'],
  },

  // 12. Inventory (Stock issue posts cost)
  {
    module: 'inventory',
    resource: 'stock',
    label: 'Store & Stock Ledger',
    actions: ['view', 'create', 'edit_draft', 'submit', 'approve', 'post', 'export'],
    financePostingActions: ['approve', 'post'],
  },

  // 13. Workforce
  {
    module: 'workforce',
    resource: 'employees',
    label: 'Employees',
    actions: ['view', 'create', 'edit_draft', 'manage', 'export'],
  },

  // 14. Payroll (money posting)
  {
    module: 'payroll',
    resource: 'runs',
    label: 'Payroll Runs',
    actions: [
      'view',
      'create',
      'edit_draft',
      'submit',
      'approve',
      'reject',
      'post',
      'reverse',
      'export',
    ],
    financePostingActions: ['approve', 'post', 'reverse'],
  },

  // 15. Daily Labour Sheets (money posting)
  {
    module: 'labour',
    resource: 'sheets',
    label: 'Daily Labour Sheets',
    actions: ['view', 'create', 'edit_draft', 'submit', 'approve', 'reject', 'post', 'reverse'],
    financePostingActions: ['approve', 'post', 'reverse'],
  },

  // 16. Subcontracts (money posting on bills)
  {
    module: 'subcontracts',
    resource: 'bills',
    label: 'Subcontractor Bills',
    actions: [
      'view',
      'create',
      'edit_draft',
      'submit',
      'approve',
      'reject',
      'post',
      'reverse',
      'export',
    ],
    financePostingActions: ['approve', 'post', 'reverse'],
  },

  // 17. Client RA Billing (money posting)
  {
    module: 'billing',
    resource: 'ra_bills',
    label: 'Client RA Bills',
    actions: [
      'view',
      'create',
      'edit_draft',
      'submit',
      'approve',
      'reject',
      'post',
      'reverse',
      'export',
    ],
    financePostingActions: ['approve', 'post', 'reverse'],
  },

  // 18. Reporting
  {
    module: 'reporting',
    resource: 'financial_reports',
    label: 'Financial & Project Reports',
    actions: ['view', 'export'],
  },

  // 19. Site Logs
  {
    module: 'site',
    resource: 'logs',
    label: 'Daily Site Logs',
    actions: ['view', 'create', 'edit_draft', 'submit', 'approve'],
  },

  // 20. Tenders
  {
    module: 'tenders',
    resource: 'tenders',
    label: 'Tenders & Bids',
    actions: ['view', 'create', 'edit_draft', 'submit', 'approve', 'reject', 'export'],
  },
];

export const PERMISSION_CATALOGUE: readonly PermissionDefinition[] = RESOURCE_SPECS.flatMap(
  (spec) =>
    spec.actions.map((action) => ({
      code: `${spec.module}.${spec.resource}.${action}`,
      module: spec.module,
      resource: spec.resource,
      action,
      description: `${action.replaceAll('_', ' ')} ${spec.label}`,
      isFinancePosting: spec.financePostingActions?.includes(action) ?? false,
    })),
);

export const PERMISSION_CODE_SET = new Set(PERMISSION_CATALOGUE.map((p) => p.code));

export const FINANCE_POSTING_PERMISSION_CODES = new Set(
  PERMISSION_CATALOGUE.filter((p) => p.isFinancePosting).map((p) => p.code),
);

export function isFinancePostingPermission(code: string): boolean {
  return FINANCE_POSTING_PERMISSION_CODES.has(code);
}

export const ROLE_CODES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  OWNER_MD: 'OWNER_MD',
  OPERATIONS_MANAGER: 'OPERATIONS_MANAGER',
  PROJECT_MANAGER: 'PROJECT_MANAGER',
  QS: 'QS',
  SITE_ENGINEER: 'SITE_ENGINEER',
  SUPERVISOR: 'SUPERVISOR',
  PROCUREMENT_OFFICER: 'PROCUREMENT_OFFICER',
  STOREKEEPER: 'STOREKEEPER',
  HR_MANAGER: 'HR_MANAGER',
  ACCOUNTANT: 'ACCOUNTANT',
  FINANCE_MANAGER: 'FINANCE_MANAGER',
  INTERNAL_AUDITOR: 'INTERNAL_AUDITOR',
} as const;

export type RoleCode = (typeof ROLE_CODES)[keyof typeof ROLE_CODES];

export interface SeedRoleDefinition {
  code: RoleCode;
  name: string;
  description: string;
  mfaRequired: boolean;
  isReadOnly: boolean;
  allBranchesAccess: boolean;
  allProjectsAccess: boolean;
  permissions: readonly string[];
}

const allViewExceptAuditLogs = PERMISSION_CATALOGUE.filter(
  (p) => p.action === 'view' && p.code !== 'iam.audit_logs.view',
).map((p) => p.code);

const allViewIncludingAuditLogs = PERMISSION_CATALOGUE.filter((p) => p.action === 'view').map(
  (p) => p.code,
);

const allOwnerPermissions = PERMISSION_CATALOGUE.filter(
  (p) =>
    p.code !== 'iam.audit_logs.view' &&
    p.code !== 'iam.audit_logs.export' &&
    p.module !== 'iam' &&
    p.action !== 'post' &&
    p.action !== 'reverse',
)
  .map((p) => p.code)
  .concat([
    'iam.users.view',
    'iam.roles.view',
    'iam.role_requests.view',
    'iam.role_requests.approve',
    'iam.role_requests.reject',
  ]);

export const SEED_ROLES: readonly SeedRoleDefinition[] = [
  {
    code: ROLE_CODES.SUPER_ADMIN,
    name: 'Super Administrator',
    description:
      'Manages users, roles, access, and system settings. Holds no approve or post permission on money documents.',
    mfaRequired: true,
    isReadOnly: false,
    allBranchesAccess: true,
    allProjectsAccess: true,
    permissions: [
      'iam.users.view',
      'iam.users.create',
      'iam.users.edit_draft',
      'iam.users.manage',
      'iam.roles.view',
      'iam.roles.create',
      'iam.roles.edit_draft',
      'iam.roles.manage',
      'iam.access.view',
      'iam.access.manage',
      'iam.role_requests.view',
      'iam.role_requests.create',
      'iam.role_requests.approve',
      'iam.role_requests.reject',
      'iam.settings.view',
      'iam.settings.manage',
      'organization.companies.view',
      'organization.companies.manage',
      'organization.branches.view',
      'organization.branches.create',
      'organization.branches.edit_draft',
      'organization.branches.manage',
      'catalog.items.view',
      'catalog.items.create',
      'catalog.items.edit_draft',
      'catalog.items.manage',
      'parties.directory.view',
      'projects.projects.view',
    ],
  },
  {
    code: ROLE_CODES.OWNER_MD,
    name: 'Owner/MD',
    description: 'Executive oversight and high-level approval across all projects and financials.',
    mfaRequired: true,
    isReadOnly: false,
    allBranchesAccess: true,
    allProjectsAccess: true,
    permissions: Array.from(new Set([...allViewExceptAuditLogs, ...allOwnerPermissions])),
  },
  {
    code: ROLE_CODES.OPERATIONS_MANAGER,
    name: 'Operations Manager',
    description:
      'Oversees multi-project operations, tenders, BOQ, budgets, and procurement approvals.',
    mfaRequired: false,
    isReadOnly: false,
    allBranchesAccess: true,
    allProjectsAccess: true,
    permissions: [
      'organization.companies.view',
      'organization.branches.view',
      'parties.directory.view',
      'catalog.items.view',
      'projects.projects.view',
      'projects.projects.create',
      'projects.projects.edit_draft',
      'projects.projects.approve',
      'projects.projects.manage',
      'boq.items.view',
      'boq.items.approve',
      'boq.items.reject',
      'boq.items.export',
      'budget.budgets.view',
      'budget.budgets.approve',
      'budget.budgets.reject',
      'budget.budgets.export',
      'procurement.purchase_orders.view',
      'procurement.purchase_orders.approve',
      'procurement.purchase_orders.reject',
      'procurement.grns.view',
      'inventory.stock.view',
      'labour.sheets.view',
      'subcontracts.bills.view',
      'billing.ra_bills.view',
      'reporting.financial_reports.view',
      'reporting.financial_reports.export',
      'site.logs.view',
      'site.logs.approve',
      'tenders.tenders.view',
      'tenders.tenders.create',
      'tenders.tenders.edit_draft',
      'tenders.tenders.submit',
      'tenders.tenders.approve',
      'tenders.tenders.reject',
      'tenders.tenders.export',
    ],
  },
  {
    code: ROLE_CODES.PROJECT_MANAGER,
    name: 'Project Manager',
    description:
      'Manages assigned projects, site approvals, BOQ/budget review, and labour verification.',
    mfaRequired: false,
    isReadOnly: false,
    allBranchesAccess: false,
    allProjectsAccess: false,
    permissions: [
      'projects.projects.view',
      'projects.projects.edit_draft',
      'boq.items.view',
      'boq.items.submit',
      'boq.items.approve',
      'budget.budgets.view',
      'budget.budgets.create',
      'budget.budgets.edit_draft',
      'budget.budgets.submit',
      'procurement.purchase_orders.view',
      'procurement.purchase_orders.submit',
      'procurement.grns.view',
      'procurement.grns.approve',
      'inventory.stock.view',
      'inventory.stock.approve',
      'labour.sheets.view',
      'labour.sheets.approve',
      'labour.sheets.reject',
      'subcontracts.bills.view',
      'subcontracts.bills.approve',
      'subcontracts.bills.reject',
      'billing.ra_bills.view',
      'billing.ra_bills.submit',
      'site.logs.view',
      'site.logs.approve',
      'reporting.financial_reports.view',
    ],
  },
  {
    code: ROLE_CODES.QS,
    name: 'QS',
    description:
      'Quantity Surveyor responsible for BOQ, budgets, subcontractor measurement, and RA bills.',
    mfaRequired: false,
    isReadOnly: false,
    allBranchesAccess: false,
    allProjectsAccess: false,
    permissions: [
      'projects.projects.view',
      'catalog.items.view',
      'parties.directory.view',
      'boq.items.view',
      'boq.items.create',
      'boq.items.edit_draft',
      'boq.items.submit',
      'boq.items.export',
      'budget.budgets.view',
      'budget.budgets.create',
      'budget.budgets.edit_draft',
      'budget.budgets.submit',
      'budget.budgets.export',
      'subcontracts.bills.view',
      'subcontracts.bills.create',
      'subcontracts.bills.edit_draft',
      'subcontracts.bills.submit',
      'billing.ra_bills.view',
      'billing.ra_bills.create',
      'billing.ra_bills.edit_draft',
      'billing.ra_bills.submit',
      'billing.ra_bills.export',
      'tenders.tenders.view',
      'tenders.tenders.create',
      'tenders.tenders.edit_draft',
      'tenders.tenders.submit',
    ],
  },
  {
    code: ROLE_CODES.SITE_ENGINEER,
    name: 'Site Engineer',
    description:
      'Logs site progress, requests materials, receives deliveries, and reviews daily labour.',
    mfaRequired: false,
    isReadOnly: false,
    allBranchesAccess: false,
    allProjectsAccess: false,
    permissions: [
      'projects.projects.view',
      'boq.items.view',
      'catalog.items.view',
      'procurement.purchase_orders.view',
      'procurement.grns.view',
      'procurement.grns.create',
      'procurement.grns.edit_draft',
      'procurement.grns.submit',
      'inventory.stock.view',
      'inventory.stock.create',
      'inventory.stock.submit',
      'labour.sheets.view',
      'site.logs.view',
      'site.logs.create',
      'site.logs.edit_draft',
      'site.logs.submit',
    ],
  },
  {
    code: ROLE_CODES.SUPERVISOR,
    name: 'Supervisor',
    description:
      'Site supervisor entering daily labour sheets and daily site logs for assigned projects.',
    mfaRequired: false,
    isReadOnly: false,
    allBranchesAccess: false,
    allProjectsAccess: false,
    permissions: [
      'projects.projects.view',
      'labour.sheets.view',
      'labour.sheets.create',
      'labour.sheets.edit_draft',
      'labour.sheets.submit',
      'site.logs.view',
      'site.logs.create',
      'site.logs.edit_draft',
      'site.logs.submit',
    ],
  },
  {
    code: ROLE_CODES.PROCUREMENT_OFFICER,
    name: 'Procurement Officer',
    description: 'Manages supplier directory, material catalog, and purchase orders.',
    mfaRequired: false,
    isReadOnly: false,
    allBranchesAccess: true,
    allProjectsAccess: true,
    permissions: [
      'parties.directory.view',
      'parties.directory.create',
      'parties.directory.edit_draft',
      'catalog.items.view',
      'catalog.items.create',
      'catalog.items.edit_draft',
      'projects.projects.view',
      'boq.items.view',
      'procurement.purchase_orders.view',
      'procurement.purchase_orders.create',
      'procurement.purchase_orders.edit_draft',
      'procurement.purchase_orders.submit',
      'procurement.purchase_orders.export',
      'procurement.grns.view',
      'inventory.stock.view',
    ],
  },
  {
    code: ROLE_CODES.STOREKEEPER,
    name: 'Storekeeper',
    description: 'Records goods receipts and material issues in the append-only stock ledger.',
    mfaRequired: false,
    isReadOnly: false,
    allBranchesAccess: false,
    allProjectsAccess: false,
    permissions: [
      'catalog.items.view',
      'projects.projects.view',
      'procurement.purchase_orders.view',
      'procurement.grns.view',
      'procurement.grns.create',
      'procurement.grns.edit_draft',
      'procurement.grns.submit',
      'inventory.stock.view',
      'inventory.stock.create',
      'inventory.stock.edit_draft',
      'inventory.stock.submit',
      'inventory.stock.export',
    ],
  },
  {
    code: ROLE_CODES.HR_MANAGER,
    name: 'HR Manager',
    description: 'Manages employee master records and prepares payroll runs.',
    mfaRequired: false,
    isReadOnly: false,
    allBranchesAccess: true,
    allProjectsAccess: true,
    permissions: [
      'organization.branches.view',
      'parties.directory.view',
      'workforce.employees.view',
      'workforce.employees.create',
      'workforce.employees.edit_draft',
      'workforce.employees.manage',
      'workforce.employees.export',
      'payroll.runs.view',
      'payroll.runs.create',
      'payroll.runs.edit_draft',
      'payroll.runs.submit',
      'payroll.runs.export',
      'labour.sheets.view',
    ],
  },
  {
    code: ROLE_CODES.ACCOUNTANT,
    name: 'Accountant',
    description:
      'Prepares and posts journals, payment vouchers, bank reconciliations, and accruals.',
    mfaRequired: true,
    isReadOnly: false,
    allBranchesAccess: true,
    allProjectsAccess: true,
    permissions: [
      'organization.companies.view',
      'organization.branches.view',
      'parties.directory.view',
      'parties.directory.create',
      'parties.directory.edit_draft',
      'catalog.items.view',
      'projects.projects.view',
      'accounting.accounts.view',
      'accounting.accounts.create',
      'accounting.accounts.edit_draft',
      'accounting.periods.view',
      'accounting.journals.view',
      'accounting.journals.create',
      'accounting.journals.edit_draft',
      'accounting.journals.submit',
      'accounting.journals.post',
      'accounting.journals.export',
      'payments.vouchers.view',
      'payments.vouchers.create',
      'payments.vouchers.edit_draft',
      'payments.vouchers.submit',
      'payments.vouchers.post',
      'payments.vouchers.export',
      'bankrec.reconciliations.view',
      'bankrec.reconciliations.create',
      'bankrec.reconciliations.edit_draft',
      'bankrec.reconciliations.submit',
      'bankrec.reconciliations.post',
      'bankrec.reconciliations.export',
      'procurement.purchase_orders.view',
      'procurement.grns.view',
      'procurement.grns.post',
      'inventory.stock.view',
      'inventory.stock.post',
      'payroll.runs.view',
      'payroll.runs.post',
      'labour.sheets.view',
      'labour.sheets.post',
      'subcontracts.bills.view',
      'subcontracts.bills.post',
      'billing.ra_bills.view',
      'billing.ra_bills.post',
      'reporting.financial_reports.view',
      'reporting.financial_reports.export',
    ],
  },
  {
    code: ROLE_CODES.FINANCE_MANAGER,
    name: 'Finance Manager',
    description:
      'Approves, posts, and reverses financial documents, manages accounting periods, and oversees reporting.',
    mfaRequired: true,
    isReadOnly: false,
    allBranchesAccess: true,
    allProjectsAccess: true,
    permissions: [
      'organization.companies.view',
      'organization.branches.view',
      'parties.directory.view',
      'parties.directory.manage',
      'parties.directory.export',
      'catalog.items.view',
      'projects.projects.view',
      'boq.items.view',
      'budget.budgets.view',
      'budget.budgets.approve',
      'budget.budgets.reject',
      'budget.budgets.export',
      'accounting.accounts.view',
      'accounting.accounts.create',
      'accounting.accounts.edit_draft',
      'accounting.accounts.manage',
      'accounting.periods.view',
      'accounting.periods.manage',
      'accounting.journals.view',
      'accounting.journals.create',
      'accounting.journals.edit_draft',
      'accounting.journals.submit',
      'accounting.journals.approve',
      'accounting.journals.reject',
      'accounting.journals.post',
      'accounting.journals.reverse',
      'accounting.journals.export',
      'payments.vouchers.view',
      'payments.vouchers.create',
      'payments.vouchers.edit_draft',
      'payments.vouchers.submit',
      'payments.vouchers.approve',
      'payments.vouchers.reject',
      'payments.vouchers.post',
      'payments.vouchers.reverse',
      'payments.vouchers.export',
      'bankrec.reconciliations.view',
      'bankrec.reconciliations.approve',
      'bankrec.reconciliations.post',
      'bankrec.reconciliations.export',
      'procurement.purchase_orders.view',
      'procurement.grns.view',
      'procurement.grns.approve',
      'procurement.grns.post',
      'inventory.stock.view',
      'inventory.stock.approve',
      'inventory.stock.post',
      'inventory.stock.export',
      'workforce.employees.view',
      'payroll.runs.view',
      'payroll.runs.approve',
      'payroll.runs.reject',
      'payroll.runs.post',
      'payroll.runs.reverse',
      'payroll.runs.export',
      'labour.sheets.view',
      'labour.sheets.approve',
      'labour.sheets.reject',
      'labour.sheets.post',
      'labour.sheets.reverse',
      'subcontracts.bills.view',
      'subcontracts.bills.approve',
      'subcontracts.bills.reject',
      'subcontracts.bills.post',
      'subcontracts.bills.reverse',
      'subcontracts.bills.export',
      'billing.ra_bills.view',
      'billing.ra_bills.approve',
      'billing.ra_bills.reject',
      'billing.ra_bills.post',
      'billing.ra_bills.reverse',
      'billing.ra_bills.export',
      'reporting.financial_reports.view',
      'reporting.financial_reports.export',
      'tenders.tenders.view',
    ],
  },
  {
    code: ROLE_CODES.INTERNAL_AUDITOR,
    name: 'Internal Auditor',
    description:
      'Read-only access across every module and exclusive access to search the append-only audit log.',
    mfaRequired: true,
    isReadOnly: true,
    allBranchesAccess: true,
    allProjectsAccess: true,
    permissions: allViewIncludingAuditLogs,
  },
];
