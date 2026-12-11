import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'./e2e',testMatch:/tournival-replacement-access\.spec\.mjs/,timeout:30000,
 workers:1,reporter:'line',use:{baseURL:'http://127.0.0.1:5185',headless:true},
 webServer:{command:'npx vite --config vite.tournival.config.mjs',url:'http://127.0.0.1:5185/e2e/tournivalReplacementAccessHarness.html',reuseExistingServer:false,timeout:60000}});
