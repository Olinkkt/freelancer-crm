import { defineConfig, devices } from '@playwright/test'

const PORT = 3200

// Locally the installed Chrome is used, so nothing has to be downloaded. CI uses
// Playwright's own Chromium. Without Chrome: `pnpm exec playwright install chromium`
// and E2E_BROWSER_CHANNEL=chromium.
const channel = process.env.E2E_BROWSER_CHANNEL || (process.env.CI ? 'chromium' : 'chrome')

export default defineConfig({
  testDir: './e2e',
  // All tests share one workspace in one database
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    ...devices['Desktop Chrome'],
    channel,
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    // Claims the empty workspace through the setup wizard, which every other test needs
    { name: 'setup', testMatch: /setup\.ts/ },
    { name: 'app', testMatch: /.*\.spec\.ts/, dependencies: ['setup'] },
  ],
  webServer: {
    command: `node e2e/server.mjs ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    // Never reuse: a server that is already running may be on real data
    reuseExistingServer: false,
    timeout: 240_000,
  },
})
