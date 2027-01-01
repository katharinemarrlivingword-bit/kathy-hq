// Run with the generated OCR assets. Only a synthetic sign is used.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {createPreview}=require('./preview-server.cjs');
const server=createPreview({ocr:true});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{
  const page=await browser.newPage(),external=[],uploads=[];
  await page.route('**/*',route=>{
   const r=route.request(),url=new URL(r.url());
   if(['http:','https:'].includes(url.protocol)&&url.origin!==origin){external.push(r.url());return route.abort();}
   if(url.pathname.includes('greek-ocr')&&r.method()!=='GET'){uploads.push(r.url());return route.abort();}
   return route.continue();
  });
  page.on('pageerror',e=>console.error('Page error:',String(e)));
  page.on('console',m=>{if(m.type()==='error')console.error('Browser:',m.text().slice(0,240));});
  await page.addInitScript(()=>{window.TextDetector=undefined;});
  await page.goto(origin);
  const greek=page.locator('[data-screen=greek]');
  if(!(await greek.isVisible())){const group=(await greek.getAttribute('data-nav-contexts')).split(' ')[0];await page.locator('.tiny-primary-tabs [data-nav-root="'+group+'"]').click();}
  await greek.click();
  await page.locator('#greekLookupPanel > summary').click();
  const png=await page.evaluate(()=>{
   const c=document.createElement('canvas');c.width=1100;c.height=300;const x=c.getContext('2d');
   x.fillStyle='white';x.fillRect(0,0,c.width,c.height);x.fillStyle='black';x.font='bold 130px Arial, sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText('ΠΑΤΑΤΕΣ',550,150);
   return c.toDataURL('image/png').split(',')[1];
  });
  const file={name:'sample-greek-sign.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')};
  await page.locator('#greekPhotoInput').setInputFiles(file);
  await page.waitForFunction(()=>/Check the text|Could not read|Type or copy/.test(document.getElementById('greekPhotoStatus').textContent),{},{timeout:35000});
  console.log('OCR result:',await page.locator('#greekLookupInput').inputValue(),await page.locator('#greekPhotoStatus').innerText());
  assert.equal(await page.locator('#greekLookupMeaning').innerText(),'Potatoes');
  assert.equal(await page.locator('iframe[title="Local Greek photo reading"]').count(),0);
  assert.deepEqual(external,[]);assert.deepEqual(uploads,[]);
  console.log('PASS: Real Greek OCR recognises a synthetic sign with no upload or external request.');
  await page.locator('#greekPhotoRemove').click();
  await page.locator('#greekPhotoInput').setInputFiles(file);
  await page.locator('#greekPhotoRemove').click();
  await page.waitForTimeout(350);
  assert.equal(await page.locator('#greekPhotoStatus').innerText(),'');
  assert.equal(await page.locator('iframe[title="Local Greek photo reading"]').count(),0);
  console.log('PASS: Removing the photo cancels processing and removes preview.');
 }finally{await browser.close();server.close();}
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
