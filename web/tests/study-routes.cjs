const {expect}=require('@playwright/test');
// These are attempts on the rendered UI. Each entry is one visible action.
// An optional scrub is one continuous gesture, independent of its pixels.
const routes={
  single:['share-track','copy','switch','paste','open','cue-1'],
  paste:['share-list','copy','switch','paste','open','cue-1'],
  share:['share-list','extension','cue-1'],
  browse:['library','allow','select','cue-1'],
  sync:['connect','account','allow','select','cue-1'],
  snapshot:['import','account','allow','select','confirm-import','cue-1'],
  follow:['play-current','switch','allow','cue-1'],
  creator:['creator-link','cue-1']
};
const strategies={
  auto:['resume','cue-1'],
  suggest:['resume','apply','cue-1'],
  choose:['resume','choose','creator-sheet','cue-1'],
  manual:['resume','scrub','mark','cue-0']
};
async function action(page,id){
  if(id==='scrub'){
    const slider=page.getByRole('slider');
    const box=await slider.boundingBox();
    await page.touchscreen.tap(box.x+12+.4*(box.width-24),box.y+box.height/2);
  }else await page.locator('[data-id="'+id+'"]').tap({timeout:6500});
}
const follow=async(page,steps)=>{for(const step of steps)await action(page,step)};
async function openDesign(page,id,mode){
  await page.goto('/playlist-lab.html');
  await page.locator('#entry-choice').selectOption(id);
  await page.locator('#mode-choice').selectOption(mode);
  await action(page,'explore');
}
const finishDialog=page=>action(page,'discard');
async function checkGoal(page,count){
  const panel=page.locator('#success');
  await expect(panel).toBeVisible({timeout:10000});
  await expect(panel).toHaveAttribute('data-actions',String(count));
  await expect(panel).toHaveAttribute('data-at','32');
  await expect(panel).toHaveAttribute('data-errors','0');
}
module.exports={routes,strategies,action,openDesign,follow,checkGoal,finishDialog};
