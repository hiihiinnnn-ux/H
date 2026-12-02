import js from '@eslint/js';
import ts from 'typescript-eslint';

export default ts.config(
  { ignores: ['**/.next/**', '**/.expo/**', '**/dist/**', '**/next-env.d.ts', '**/generated/**'] },
  { files: ['**/*.{ts,tsx,mts}'], extends: [js.configs.recommended, ...ts.configs.recommended],
    rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }] } },
);
