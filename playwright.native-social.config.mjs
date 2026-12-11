import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'./e2e',testMatch:'native-social-tournival.spec.mjs',timeout:85000,expect:{timeout:8000},workers:1,reporter:'line',outputDir:'/tmp/native-social-results',
 use:{baseURL:'http://127.0.0.1:5189',headless:true,actionTimeout:8000,serviceWorkers:'block'},
 webServer:{command:'npx vite --config vite.tournival.config.mjs --port 5189',url:'http://127.0.0.1:5189/e2e/socialTournivalNativeHarness.html',reuseExistingServer:false,timeout:60000}
});
