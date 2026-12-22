import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores(['.next/**', 'node_modules/**', 'next-env.d.ts']),
  { rules: { 'no-console': 'error' } },
  { files: ['testes/telas/**', 'qa/instalacao/**', 'scripts/**', 'lib/registro.ts'], rules: { 'no-console': 'off' } },
  {
    files: ['lib/dominio/**'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{ group: ['next', 'next/*', 'react', '@supabase/*', '@/lib/dados*', '@/lib/servidor*', '@/lib/env'], message: 'lib/dominio é puro: roda no navegador e no servidor.' }] }] },
  },
]);
