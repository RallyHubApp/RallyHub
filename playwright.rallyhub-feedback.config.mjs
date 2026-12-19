import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'./e2e',testMatch:'rallyhub-feedback.spec.mjs',workers:1,reporter:'line',outputDir:'/tmp/rallyhub-feedback-browser',
 use:{baseURL:'http://127.0.0.1:5205',headless:true},webServer:{command:'node_modules/.bin/vite --config vite.tournival.config.mjs --port 5205',url:'http://127.0.0.1:5205/e2e/rallyHubFeedbackHarness.html',timeout:60000}
});
