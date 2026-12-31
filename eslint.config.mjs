import next from '@next/eslint-plugin-next';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/.next*/**', '**/generated/**', '**/node_modules/**', '**/*.{js,mjs,cjs}', '**/next-env.d.ts', '**/playwright-report/**', '**/test-results/**', '.data/**'] },
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': 'off',
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { attributes: false } }],
      'no-console': 'error',
    },
  },
  // Supertest types response bodies as `any`; the assertions themselves check their shape.
  { files: ['apps/api/test/**/*.ts'], rules: Object.fromEntries(['assignment', 'member-access', 'call', 'argument', 'return'].map((name) => [`@typescript-eslint/no-unsafe-${name}`, 'off'])) },
  // A command-line script: printing is its interface.
  { files: ['apps/api/src/seed.ts'], rules: { 'no-console': 'off' } },
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    plugins: { '@next/next': next, 'react-hooks': reactHooks },
    settings: { next: { rootDir: 'apps/web' } },
    rules: { ...next.configs.recommended.rules, ...next.configs['core-web-vitals'].rules, ...reactHooks.configs.recommended.rules },
  },
);
