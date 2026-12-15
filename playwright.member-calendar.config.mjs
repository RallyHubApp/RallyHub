import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'./e2e',testMatch:'member-calendar.spec.mjs',workers:1,reporter:'line',outputDir:'/tmp/member-calendar-browser',
 use:{baseURL:'http://127.0.0.1:5198',headless:true},webServer:{command:'npx vite --config vite.tournival.config.mjs --port 5198',url:'http://127.0.0.1:5198/e2e/memberCalendarHarness.html',timeout:60000}
});
