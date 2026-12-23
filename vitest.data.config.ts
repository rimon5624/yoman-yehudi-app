import { defineConfig } from 'vitest/config';
// Builds public/places-data.json from OpenStreetMap (see scripts/places-data/build.task.ts).
export default defineConfig({ test: { include: ['scripts/places-data/*.task.ts'], testTimeout: 3 * 3600e3 } });
