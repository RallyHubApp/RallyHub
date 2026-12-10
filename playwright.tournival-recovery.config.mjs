import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'./e2e',testMatch:'tournival-recovery.spec.mjs',timeout:30000,expect:{timeout:6000},workers:1,reporter:'line',outputDir:'/tmp/tournival-recovery-output',use:{baseURL:'http://127.0.0.1:5185',headless:true},webServer:{command:'npx vite --config vite.tournival.config.mjs',url:'http://127.0.0.1:5185/e2e/tournivalRecoveryHarness.html',timeout:60000}});

