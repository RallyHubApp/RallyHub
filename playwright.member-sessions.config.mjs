import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'./e2e',testMatch:'member-session-rehearsal.spec.mjs',workers:1,reporter:'line',outputDir:'/tmp/member-session-browser',
 use:{baseURL:'http://127.0.0.1:5201',headless:true},webServer:{command:'npx vite --config vite.tournival.config.mjs --port 5201',url:'http://127.0.0.1:5201/e2e/memberSessionRehearsal.html',timeout:60000}
});
