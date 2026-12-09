import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    // bindings.ts é gerado a partir do Rust e conferido por um teste do lado Rust.
    ignores: [
      'dist',
      'target',
      'src-tauri/gen',
      'src-tauri/target',
      'node_modules',
      'e2e/.wdio',
      'src/shared/api/bindings.ts',
    ],
  },
  js.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [...tseslint.configs.strictTypeChecked, ...tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      // A interface fala com o Rust apenas pelo cliente de comandos.
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@tauri-apps/api/core',
              message:
                'Use os comandos tipados de @/shared/api em vez de chamar invoke diretamente.',
            },
          ],
        },
      ],
    },
  },
  {
    // Único lugar autorizado a chamar a ponte do Tauri, e os testes que a simulam.
    files: ['src/shared/api/**/*.ts', 'src/**/*.test.{ts,tsx}', 'src/test/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    files: ['*.config.{js,ts}', 'e2e/**/*.ts', 'scripts/**/*.mjs'],
    extends: [...tseslint.configs.recommended],
    languageOptions: { globals: globals.node },
  },
);
