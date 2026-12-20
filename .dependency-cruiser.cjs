/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Circular dependencies across modules or packages are forbidden.',
      from: {},
      to: {
        circular: true,
      },
    },
    {
      name: 'module-boundary-only-via-index',
      severity: 'error',
      comment:
        'ADR-001: A module in apps/api/src/modules/<name> may import another module ONLY through its index.ts public barrel.',
      from: {
        path: '^apps/api/src/modules/([^/]+)/',
      },
      to: {
        path: '^apps/api/src/modules/([^/]+)/',
        pathNot: ['^apps/api/src/modules/$1/', '^apps/api/src/modules/[^/]+/index\\.ts$'],
      },
    },
    {
      name: 'app-imports-modules-only-via-index',
      severity: 'error',
      comment:
        'ADR-001: Code outside a module must import that module only through its index.ts barrel.',
      from: {
        path: '^apps/api/src/',
        pathNot: ['^apps/api/src/modules/', '\\.spec\\.ts$'],
      },
      to: {
        path: '^apps/api/src/modules/([^/]+)/',
        pathNot: '^apps/api/src/modules/[^/]+/index\\.ts$',
      },
    },
    {
      name: 'only-accounting-touches-journal-files',
      severity: 'error',
      comment:
        'ADR-001: Only the accounting module may import journal repositories, entities, or journal-table helpers.',
      from: {
        path: '^apps/api/src/',
        pathNot: ['^apps/api/src/modules/accounting/', '\\.spec\\.ts$'],
      },
      to: {
        path: 'journal[-_.]?(entry|entries|line|lines|table|repo|repository|store)',
      },
    },
    {
      name: 'shared-must-be-pure-no-io',
      severity: 'error',
      comment: 'packages/shared must contain pure code only with zero Node/DB/network I/O.',
      from: {
        path: '^packages/shared/src/',
      },
      to: {
        path: '^(node:|fs|path|http|https|net|tls|child_process|pg|@prisma/client)',
      },
    },
  ],
  options: {
    doNotFollow: {
      path: 'node_modules',
    },
    tsPreCompilationDeps: true,
    exclude: {
      path: '(dist|build|coverage|\\.test\\.ts$|\\.spec\\.ts$)',
    },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['types', 'typings', 'module', 'main'],
    },
    reporterOptions: {
      text: {
        highlightFocused: true,
      },
    },
  },
};
