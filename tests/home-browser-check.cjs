const { chromium }=require('playwright');
const { createServer }=require('node:http');
const { readFileSync,existsSync }=require('node:fs');
const {resolve,extname}=require('node:path');
const assert=require('node:assert/strict');
const root=resolve(__dirname,'../public');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.webp':'image/webp','.png':'image/png'};
const server=createServer((req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1');
 if(url.pathname.startsWith('/api/sync/')){res.writeHead(401,{'content-type':'application/json'});return res.end('{"error":"Not linked"}')}
 if(url.pathname==='/api/google-calendar/feed'){res.writeHead(200,{'content-type':'application/json'});return res.end('{"calendars":[]}')}
 if(url.pathname.startsWith('/.netlify/')){res.writeHead(401,{'content-type':'application/json'});return res.end('{"error":"Not connected"}')}
 let file=resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname));
 if(!file.startsWith(root+'/')||!existsSync(file)){res.writeHead(404);return res.end('')}
 res.writeHead(200,{'content-type':mime[extname(file)]||'application/octet-stream'});res.end(readFileSync(file));
});
const sample=(title,pinned,brainBank=false)=>({title,lines:[{text:title+' content',style:'text',checked:false}],pinned,brainBank,edited:100});
const before={weeks:{},recipes:[],cupboard:'',shopping:{},notes:{'old-inbox':sample('Former pinned inbox',true),'old-bank':sample('Former pinned bank',true,true),'bank-plain':sample('Regular bank',false,true)}};
let count=0;
function passed(s){console.log('PASS '+(++count)+' '+s)}
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {}),headless:true,args:['--no-sandbox']});
 try{
 const context=await browser.newContext({viewport:{width:1280,height:850},acceptDownloads:true});
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',e=>errors.push(String(e)));
 // Every backend call is stubbed at localhost; no live account or user data.
 await page.route('**/*',route=>{const url=new URL(route.request().url());return ['http:','https:'].includes(url.protocol)&&url.hostname!=='127.0.0.1'?route.abort():route.continue()});
 await page.addInitScript(data=>{
   if(!localStorage.getItem('kathy_food_planning_v1'))localStorage.setItem('kathy_food_planning_v1',JSON.stringify(data));
   class MockSpeech {
    start(){window.__voice=this;this.onstart?.()}
    stop(){this.onend?.()}
    abort(){this.aborted=true;this.onend?.()}
    result(text){this.onresult?.({resultIndex:0,results:[{isFinal:true,0:{transcript:text}}]})}
   }
   window.SpeechRecognition=MockSpeech;
 },before);
 await page.goto('http://127.0.0.1:'+server.address().port+'/');
 await page.waitForSelector('html.tiny-dopamine',{timeout:15000});
 await page.locator('[data-screen=home]').click();
 await page.locator('#home .cabinet-home-tiles').waitFor();
 const home=await page.evaluate(()=>{
  let region=document.getElementById('home'),tiles=region.querySelector('.cabinet-home-tiles');
  let hero=region.querySelector('.dopamine-hero'),r=tiles.getBoundingClientRect();
  return {labels:[...tiles.querySelectorAll('button')].map(x=>x.textContent.trim()),heroBottom:hero.getBoundingClientRect().bottom,tilesTop:r.top,heights:[...tiles.querySelectorAll('button')].map(x=>x.getBoundingClientRect().height),last:region.lastElementChild.id,settings:[...document.querySelectorAll('[data-go=sync],[data-go=backup],#calendarManage')].map(x=>!!x.closest('#homeMaintenance')),weekHidden:document.getElementById('this-week').hidden,weekLinks:document.querySelectorAll('[data-go="this-week"]').length};
 });
 assert.equal(home.labels.length,6);assert.ok(home.tilesTop>=home.heroBottom-2);assert.ok(home.heights.every(x=>x<=54&&x>=40));assert.equal(home.last,'homeMaintenance');assert.ok(home.settings.every(Boolean));assert.ok(home.weekHidden);assert.equal(home.weekLinks,0);passed('Compact shortcuts below greeting; settings exclusively at bottom; weekly diary hidden');
 assert.equal(await page.locator('#home .cabinet-week-home, #home [data-cabinet-notes], #quickBackup').count(),0);
 await page.locator('#homeMaintenance summary').click();assert.ok(await page.locator('#connectGoogle').isVisible());await page.locator('#homeMaintenance summary').click();passed('Calendar management opens in Home only');
 await page.locator('#homeMaintenance [data-go=backup]').click();
 assert.ok(await page.locator('#backupDownload').isVisible());assert.ok(await page.locator('#backupChoose').isVisible());
 const downloadPromise=page.waitForEvent('download');await page.locator('#backupDownload').click();const dl=await downloadPromise;
 const backup=JSON.parse(readFileSync(await dl.path(),'utf8'));assert.equal(backup.food.notes['old-bank'].pinned,true);passed('Backup downloads and preserves former pin properties and notes');
 await page.locator('[data-screen=home]').click();await page.locator('#homeMaintenance [data-go=sync]').first().click();assert.ok(await page.locator('#syncStatus').isVisible());passed('Existing sync screen reachable from Home');
 await page.locator('#headerBank').click();assert.ok(await page.locator('#brainBankList').getByText('Former pinned bank',{exact:true}).isVisible());assert.ok(await page.locator('#brainBankList').getByText('Regular bank',{exact:true}).isVisible());assert.equal(await page.locator('#bankPinned,#notePin').count(),0);
 await page.locator('[data-screen=wishlist]').click();assert.ok(await page.locator('#noteList').getByText('Former pinned inbox',{exact:true}).isVisible());passed('Former pinned notes remain in original lists with no pin UI');
 await page.locator('[data-screen=home]').click();await page.locator('[data-personal-notes]').click();assert.ok(await page.locator('#personalNotes').isVisible());assert.ok(!(await page.locator('#noteList').isVisible()));
 await page.locator('#newPersonalNote').click();await page.locator('#noteLines textarea').fill('My private text test');await page.locator('#saveClose').click();
 assert.ok(await page.locator('#personalNotesList').getByText('My private text test',{exact:true}).isVisible());
 let stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('kathy_food_planning_v1')).notes);
 assert.equal(Object.keys(stored).filter(x=>x.startsWith('personal-note:')).length,1);assert.equal(stored['old-bank'].title,'Former pinned bank');passed('Dedicated Notes create/save uses existing storage and preserves old records');
 await page.locator('#newVoiceNote').click();assert.ok(await page.locator('#stopNoteVoice').isVisible());
 await page.evaluate(()=>window.__voice.result('Dictated synthetic text'));
 await page.locator('#stopNoteVoice').click();assert.ok(await page.locator('#saveClose').isEnabled());assert.equal(await page.locator('#noteLines textarea').inputValue(),'Dictated synthetic text');
 await page.locator('#saveClose').click();assert.ok(await page.locator('#personalNotesList').getByText('Dictated synthetic text',{exact:true}).isVisible());
 passed('One-button voice note starts injected speech recognition; final transcript saves text only');
 // Voice navigation must cancel the mock and ignore subsequent stale events.
 await page.locator('#newVoiceNote').click();await page.locator('[data-screen=home]').click();assert.equal(await page.evaluate(()=>window.__voice.aborted),true);passed('Voice stops on navigation');
 await page.locator('[data-personal-notes]').click();await page.evaluate(()=>{window.SpeechRecognition=undefined;window.webkitSpeechRecognition=undefined});
 await page.locator('#newVoiceNote').click();assert.match(await page.locator('#noteDictationStatus').innerText(),/keyboard/);assert.ok(await page.locator('#noteLines textarea').isVisible());passed('Unsupported browser receives keyboard/typing fallback');
 await page.locator('[data-screen=home]').click();await page.setViewportSize({width:390,height:844});await page.waitForTimeout(100);
 const mobile=await page.evaluate(()=>{const tiles=document.querySelector('#home .cabinet-home-tiles');return {cols:getComputedStyle(tiles).gridTemplateColumns.split(' ').length,viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth,buttons:[...tiles.querySelectorAll('button')].map(b=>({w:b.getBoundingClientRect().width,h:b.getBoundingClientRect().height}))}});
 assert.equal(mobile.cols,3);assert.ok(mobile.scrollWidth<=mobile.viewport+2);assert.ok(mobile.buttons.every(b=>b.h>=40&&b.h<=60));passed('Mobile compact three-column shortcuts fit without overflow');
 await page.screenshot({path:'home-mobile-test.png',fullPage:true});
 // Reopen from saved data, verify personal records and old records persisted.
 await page.reload();await page.waitForSelector('html.tiny-dopamine',{timeout:15000});
 await page.locator('[data-screen=home]').click();await page.locator('[data-personal-notes]').click();
 assert.ok(await page.locator('#personalNotesList').getByText('My private text test',{exact:true}).isVisible());assert.ok(await page.locator('#personalNotesList').getByText('Dictated synthetic text',{exact:true}).isVisible());
 await page.locator('[data-screen=wishlist]').click();assert.equal(await page.locator('#noteList').getByText('My private text test',{exact:true}).count(),0);
 await page.locator('#findAll').fill('Dictated synthetic text');await page.locator('#findResults button').filter({hasText:'Dictated synthetic text'}).first().click();assert.ok(await page.locator('#personalNotes').isVisible());assert.equal(await page.locator('#noteLines textarea').inputValue(),'Dictated synthetic text');passed('Reload, search, separate Inbox and Notes routing');
 assert.deepEqual(errors,[]);passed('No JavaScript page errors');
 await context.close();
 }finally{await browser.close();server.close()}
})().catch(err=>{console.error(err);server.close();process.exitCode=1});
