import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'./e2e',testMatch:'native-session-responses.spec.mjs',workers:1,reporter:'line',outputDir:'/tmp/native-session-responses',
 use:{baseURL:'http://127.0.0.1:5203',headless:true},webServer:{command:'node_modules/.bin/vite --config vite.tournival.config.mjs --port 5203',url:'http://127.0.0.1:5203/e2e/nativeSessionResponsesHarness.html',timeout:60000}
});
