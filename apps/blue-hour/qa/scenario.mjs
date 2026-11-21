export async function runFullLoop(page,onState){
 await page.locator('#begin:not([disabled])').waitFor();
 await page.waitForFunction(()=>document.querySelector('#ocean').width>0);
 await onState('start');
 await page.locator('#begin').click();
 await page.waitForFunction(()=>document.body.dataset.position);
 await page.locator('#shutter').click();
 await page.waitForFunction(()=>Number(document.querySelector('#album-count').textContent)>0);
 await onState('play');
 await page.locator('#menu-button').click();
 await page.locator('#finish').click();
 await page.locator('[data-qa-state="result"]').waitFor({state:'visible'});
 await onState('result');
}
