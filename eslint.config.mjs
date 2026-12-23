import next from 'eslint-config-next/core-web-vitals';
import ts from 'eslint-config-next/typescript';
const config = [...next, ...ts, { ignores: ['.next/**', 'next-env.d.ts', 'playwright-report/**', 'test-results/**','public/runtime/**', '.open-next/**', '.wrangler/**'] }];
export default config;
