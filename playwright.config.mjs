import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'test',
  testMatch: '*.spec.mjs',
  use: { baseURL: 'http://127.0.0.1:4173' },
  webServer: { command: 'node test/serve.mjs', url: 'http://127.0.0.1:4173', reuseExistingServer: false },
});
