const { chromium }=require('playwright');
const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const {createPreview,fixture:before}=require('./preview-server.cjs');
const server=createPreview();
let count=0;
function passed(s){console.log('PASS '+(++count)+' '+s)}
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {}),headless:true,args:['--no-sandbox']});
 try{
 const context=await browser.newContext({viewport:{width:1280,height:850},acceptDownloads:true});
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',e=>{errors.push(String(e));console.log('PAGE ERROR '+String(e).slice(0,350))});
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
 await page.locator('#home .cabinet-home-tiles').waitFor();
 assert.ok(await page.locator('#home').evaluate(el=>el.classList.contains('active')));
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
 // Daily workflow integration. No actual accounts are contacted.
 await page.setViewportSize({width:1280,height:850});
 await page.locator('#guideRescue').click();
 await page.locator('#guideDo').click();
 assert.ok(await page.locator('#brainDumpDialog').isVisible());
 await page.locator('#brainDumpText').fill('Sample thought one\n\nSample thought two');
 await page.locator('#brainDumpForm button[type=submit]').click();
 assert.ok(await page.locator('#wishlist').isVisible());
 assert.equal(await page.locator('#noteList .note-inline-card').count(),1);
 assert.match(await page.locator('#inboxReviewStatus').innerText(),/3 to review/);
 await page.locator('#skipInboxReview').click();
 assert.equal(await page.locator('#noteList .note-inline-card').count(),1);
 await page.locator('#endInboxReview').click();
 assert.equal(await page.locator('#noteList .note-inline-card').count(),3);
 passed('Rescue guides to brain dump; each thought is saved; skip keeps all Inbox records');
 await page.locator('#startInboxReview').click();
 assert.equal(await page.locator('#noteList .note-inline-card').count(),1);
 const firstTitle=await page.locator('#noteList .note-inline-card .tinyInfo strong').innerText();
 await page.locator('#noteList .note-inline-card [data-note-destination="brain-bank"]').click();
 await page.locator('#newBankTitle').fill('Review filing test');
 await page.locator('#addToBankForm button[type=submit]').click();
 assert.equal(await page.locator('#noteList .note-inline-card').count(),1);
 assert.notEqual(await page.locator('#noteList .note-inline-card .tinyInfo strong').innerText(),firstTitle);
 const saved=await page.evaluate(()=>Object.values(JSON.parse(localStorage.getItem('kathy_food_planning_v1')).notes));
 assert.equal(saved.filter(n=>n.brainBank&&n.title==='Review filing test').length,1);
 await page.locator('#endInboxReview').click();
 assert.equal(await page.locator('#noteList .note-inline-card').count(),2);
 await page.locator('#headerBank').click();
 assert.ok(await page.locator('#brainBankList').getByText('Review filing test',{exact:true}).isVisible());
 passed('Categorisation moves the selected item to Brain Bank and advances the review');
 await page.locator('[data-screen=home]').click();
 await page.locator('#home [data-go=fitness]').click();
 await page.locator('#fitnessActivity').selectOption('Weights');
 await page.locator('#fitnessStart').click();
 assert.match(await page.locator('#fitnessClock').innerText(),/^(10:00|09:59)$/);
 await page.locator('#fitnessStop').click();
 await page.locator('#fitnessLog').click();
 assert.ok(await page.locator('#fitnessHistory button').filter({hasText:'Weights'}).isVisible());
 passed('Fitness timer starts, stops and logs only by choice');
 await page.locator('[data-screen=home]').click();
 await page.locator('#home [data-go=literary]').click();
 await page.locator('#literaryWrite').click();
 await page.locator('#noteLines textarea').fill('Synthetic writing entry');
 await page.locator('#saveClose').click();
 await page.locator('[data-screen=home]').click();
 await page.locator('#home [data-go=literary]').click();
 assert.ok(await page.locator('#literaryHistory button').filter({hasText:'Writing'}).first().isVisible());
 passed('Typed writing saves into the personal note journal');
 await page.locator('[data-screen=home]').click();
 await page.locator('#home [data-go=greek]').click();
 assert.equal(await page.locator('#greekCard').innerText(),'πατάτες');
 await page.locator('#greekReveal').click();
 assert.equal(await page.locator('#greekAnswer').innerText(),'Potatoes');
 await page.locator('#greekLetters').click();
 assert.equal(await page.locator('#greekCard').innerText(),'Α α');
 await page.locator('#greekNext').click();
 assert.equal(await page.locator('#greekCard').innerText(),'Β β');
 passed('Greek everyday words, meanings and letters work');
 await page.locator('[data-screen=home]').click();
 // Reopen from saved data, verify personal records and old records persisted.
 await page.reload();await page.waitForSelector('html.tiny-dopamine',{timeout:15000});
 await page.locator('[data-screen=home]').click();await page.locator('[data-personal-notes]').click();
 assert.ok(await page.locator('#personalNotesList').getByText('My private text test',{exact:true}).isVisible());assert.ok(await page.locator('#personalNotesList').getByText('Dictated synthetic text',{exact:true}).isVisible());
 await page.locator('[data-screen=wishlist]').click();assert.equal(await page.locator('#noteList').getByText('My private text test',{exact:true}).count(),0);
 await page.locator('#findAll').fill('Dictated synthetic text');
 const matches=page.locator('#findResults button').filter({hasText:'Dictated synthetic text'});
 console.log('Search hits: '+JSON.stringify(await matches.allTextContents()));
 const match=matches.filter({has:page.locator('small').filter({hasText:/^Notes$/})});
 assert.equal(await match.count(),1);
 await match.click();
 const snapshot=()=>page.evaluate(()=>({active:document.querySelector('.screen.active')?.id,notesView:document.getElementById('wishlist').className,notesHidden:document.getElementById('personalNotes').hidden,findHidden:document.getElementById('findPanel').hidden,editorHidden:document.getElementById('noteEditor').hidden,editorText:document.querySelector('#noteLines textarea')?.value}));
 // The approved editor deliberately hides the list while a note is open.
 try{await page.locator('#wishlist.personalNotesView #noteEditor').waitFor({timeout:3000});}
 catch(e){console.log('Search routing state: '+JSON.stringify(await snapshot()));throw e}
 assert.equal(await page.locator('#noteLines textarea').inputValue(),'Dictated synthetic text');
 await page.locator('#saveClose').click();
 assert.ok(await page.locator('#personalNotes').isVisible());
 assert.ok(await page.locator('#personalNotesList').getByText('Dictated synthetic text',{exact:true}).isVisible());
 passed('Reload, search, separate Inbox and Notes routing');
 // Assistant suggestions: deliberately use only synthetic messages.
 await page.locator('[data-screen=home]').click();
 await page.locator('#assistantHome').click();
 async function addSuggestion(source,sender,title,body){
   if(!(await page.locator('#assistantIntake').evaluate(el=>el.open)))await page.locator('#assistantIntake summary').click();
   await page.locator('#assistantSource').selectOption(source);
   await page.locator('#assistantSender').fill(sender);
   await page.locator('#assistantTitle').fill(title);
   await page.locator('#assistantText').fill(body);
   await page.locator('#assistantAdd').click();
 }
 const sender='news@example.invalid',newsTitle='Synthetic newsletter',newsBody='Sample only. Unsubscribe here.';
 await addSuggestion('Email',sender,newsTitle,newsBody);
 assert.equal(await page.locator('#assistantItemTitle').innerText(),newsTitle);
 assert.match(await page.locator('#assistantSuggestion').innerText(),/promotional/);
 await page.locator('[data-screen=wishlist]').click();
 assert.equal(await page.locator('#noteList').getByText(newsTitle,{exact:true}).count(),0);
 await page.locator('[data-screen=home]').click();
 await page.locator('#assistantHome').click();
 await addSuggestion('Email',sender,newsTitle,newsBody);
 assert.match(await page.locator('#assistantAddStatus').innerText(),/already/);
 assert.equal(await page.locator('#assistantText').inputValue(),newsBody);
 await page.locator('#assistantIntake summary').click();
 passed('Pending suggestions are separate from Inbox; duplicate input preserves the draft');
 await page.locator('#assistantIgnoreOptions summary').click();
 await page.locator('#assistantRemember').check();
 await page.locator('#assistantIgnore').click();
 assert.match(await page.locator('#assistantIgnoredTitle').innerText(),/1/);
 await addSuggestion('Email',sender,'Synthetic second newsletter','Another sample item');
 assert.match(await page.locator('#assistantSuggestion').innerText(),/remember this sender/);
 await page.locator('#assistantSkip').click();
 assert.ok(await page.locator('#assistantRestart').isVisible());
 await page.locator('#assistantRestart').click();
 assert.equal(await page.locator('#assistantItemTitle').innerText(),'Synthetic second newsletter');
 await addSuggestion('Calendar','Sample calendar','Synthetic urgent appointment','Appointment cancelled; check details');
 assert.equal(await page.locator('#assistantItemTitle').innerText(),'Synthetic urgent appointment');
 await page.locator('#assistantAccept').click();
 assert.equal(await page.locator('#assistantItemTitle').innerText(),'Synthetic second newsletter');
 await page.locator('#assistantBank').click();
 assert.match(await page.locator('#assistantCount').innerText(),/No suggestions waiting/);
 await page.locator('[data-screen=wishlist]').click();
 assert.ok(await page.locator('#noteList').getByText('Synthetic urgent appointment',{exact:true}).isVisible());
 await page.locator('#headerBank').click();
 assert.ok(await page.locator('#brainBankList').getByText('Synthetic second newsletter',{exact:true}).isVisible());
 passed('Remembered sender suggests ignore only; urgent item can be accepted; filing requires choice');
 await page.locator('[data-screen=home]').click();
 await page.locator('#assistantHome').click();
 await page.reload();await page.waitForSelector('html.tiny-dopamine',{timeout:15000});
 await page.locator('#assistantHome').click();
 await page.locator('#assistantIgnored summary').click();
 assert.ok(await page.locator('#assistantIgnoredList').getByText(newsTitle,{exact:true}).isVisible());
 await page.locator('#assistantIgnoredList button').filter({hasText:'Forget this sender'}).click();
 assert.equal(await page.locator('#assistantIgnoredList button').filter({hasText:'Forget this sender'}).count(),0);
 await page.locator('#assistantIgnoredList button').filter({hasText:'Review again'}).click();
 assert.equal(await page.locator('#assistantItemTitle').innerText(),newsTitle);
 assert.match(await page.locator('#assistantSuggestion').innerText(),/promotional/);
 await page.setViewportSize({width:390,height:844});
 assert.ok(await page.locator('#assistantItem').isVisible());
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 passed('Ignored suggestions persist and can be restored; sender preferences are reversible; mobile fits');
 await page.setViewportSize({width:1280,height:850});
 await page.locator('[data-screen=home]').click();
 await page.locator('#homeMaintenance [data-go=backup]').click();
 const secondDownload=page.waitForEvent('download');await page.locator('#backupDownload').click();
 const assistantBackup=JSON.parse(readFileSync(await (await secondDownload).path(),'utf8'));
 const savedSuggestions=Object.values(assistantBackup.food.notes).filter(n=>n.assistantReview);
 assert.equal(savedSuggestions.length,3);
 assert.equal(savedSuggestions.filter(n=>n.assistantReview.state==='pending').length,1);
 assert.ok(assistantBackup.food.notes['old-bank'].pinned);
 passed('All three suggestion records, pending state and original notes survive backup export');
 assert.deepEqual(errors,[]);passed('No JavaScript page errors');
 await context.close();
 }finally{await browser.close();server.close()}
})().catch(err=>{console.error(err);server.close();process.exitCode=1});
