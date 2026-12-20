import js from '@eslint/js';
import prettierConfig from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const JOURNAL_TABLE_SQL_REGEX = '\\b(journal_entries|journal_lines|journals|journal_batches)\\b';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/build/**',
      '**/node_modules/**',
      '**/coverage/**',
      '.github/modernize/**',
      'apps/api/openapi.json',
      '.dependency-cruiser.cjs',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx,js,mjs,cjs}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: {
        ...globals.node,
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
    },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    languageOptions: {
      globals: {
        ...globals.browser,
      },
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    // NestJS uses emitDecoratorMetadata (design:paramtypes) which requires runtime imports for DI tokens.
    files: ['apps/api/src/**/*.ts'],
    rules: {
      '@typescript-eslint/consistent-type-imports': 'off',
    },
  },
  {
    // Enforce ADR-001: Only the accounting module may touch journal tables via Prisma or raw SQL.
    files: ['apps/api/src/**/*.ts'],
    ignores: ['apps/api/src/modules/accounting/**/*.ts', 'apps/api/src/**/*.spec.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'MemberExpression[property.name=/^(journalEntry|journalEntries|journalLine|journalLines|journalBatch|journalBatches)$/i]',
          message:
            'Only the accounting module (apps/api/src/modules/accounting/) may touch journal tables. Call AccountingPostingService instead.',
        },
        {
          selector: `TemplateElement[value.raw=/${JOURNAL_TABLE_SQL_REGEX}/i]`,
          message:
            'Only the accounting module (apps/api/src/modules/accounting/) may reference journal tables in SQL.',
        },
        {
          selector: `Literal[value=/${JOURNAL_TABLE_SQL_REGEX}/i]`,
          message:
            'Only the accounting module (apps/api/src/modules/accounting/) may reference journal tables.',
        },
      ],
    },
  },
  prettierConfig,
);
