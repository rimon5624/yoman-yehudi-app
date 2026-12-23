import { defineConfig } from 'vitest/config';
// Live checks against the real public OpenStreetMap servers (run in GitHub Actions: .github/workflows/live-check.yml).
export default defineConfig({ test: { include: ['tests-live/**/*.live.ts'], testTimeout: 180000 } });
