import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./tests',testMatch:'**/*.spec.ts',workers:1,timeout:90000,
 use:{baseURL:process.env.RESTORA_TEST_URL??'http://127.0.0.1:3000',viewport:{width:1440,height:900},actionTimeout:15000,trace:'retain-on-failure'},
});
