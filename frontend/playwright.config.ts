import {defineConfig} from "@playwright/test";
export default defineConfig({
  testDir:"./tests",timeout:60000,fullyParallel:false,
  use:{baseURL:"http://127.0.0.1:3000",channel:"chrome",headless:true},
  webServer:{command:"npm run start -- --hostname 127.0.0.1 --port 3000",url:"http://127.0.0.1:3000",reuseExistingServer:true,timeout:60000}
});
