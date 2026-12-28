const {defineConfig}=require('@playwright/test');
module.exports=defineConfig({
  testMatch:/(mobile|soundcloud|sets|study|friends|playlists)\.spec\.cjs/,use:{baseURL:'http://127.0.0.1:48226',hasTouch:true,isMobile:true,viewport:{width:390,height:844},screenshot:'only-on-failure',trace:'retain-on-failure'},
  timeout:40000,expect:{timeout:7000},workers:2,retries:0,
  projects:[{name:'webkit',use:{browserName:'webkit'}},{name:'chromium',use:{browserName:'chromium'}}],
  reporter:[['list']],
  webServer:{command:'node preview.cjs',url:'http://127.0.0.1:48226',reuseExistingServer:true,timeout:12000}
});
