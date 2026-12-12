import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { collectDiagnostics, formatDiagnostics } = require('../server/diagnostics.cjs');

const baseUrl = process.env.DEPLOY_URL ?? 'http://127.0.0.1:8080';

try {
  const report = await collectDiagnostics(baseUrl);
  console.log(formatDiagnostics(report));
  process.exit(report.ok ? 0 : 1);
} catch (error) {
  console.error(`[diagnose] ${error.message}`);
  process.exit(1);
}
