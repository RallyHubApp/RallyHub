import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./e2e',testMatch:/(tournival-shared-timed-contexts)\.spec\.mjs/,
 timeout:45000,expect:{timeout:6000},workers:1,reporter:[['line']],
 use:{baseURL:'http://127.0.0.1:5213',headless:true,trace:'retain-on-failure',screenshot:'only-on-failure'},
 webServer:{command:'npx vite --port 5213 --strictPort --config vite.tournival.config.mjs --force',
  url:'http://127.0.0.1:5213/e2e/tournivalHostHarness.html',reuseExistingServer:false,timeout:120000}
});
