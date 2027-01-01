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
 async function waitForSaved(predicate,arg){
   const deadline=Date.now()+6000;
   do{
     if(await page.evaluate(predicate,arg))return;
     await new Promise(resolve=>setTimeout(resolve,150));
   }while(Date.now()<deadline);
   assert.fail('Autosave did not complete within six seconds');
 }
 async function goTab(selector){
   const button=page.locator(selector);
   if(!(await button.isVisible())){
     const group=(await button.getAttribute('data-nav-contexts'))?.split(' ')[0];
     assert.ok(group,'No navigation group for '+selector);
     await page.locator('.tiny-primary-tabs [data-nav-root="'+group+'"]').click();
   }
   await button.click();
 }
 // Historical editor paths are exercised with synthetic records; new capture
 // must never rely on the removed legacy launchers.
 const legacyNewNote=async(title='')=>{assert.equal(await page.evaluate(title=>notesFoodActions.openPersonalDraft(title),title),true);};
 const legacyThought=async text=>{
   assert.equal(await page.evaluate(text=>{const id=crypto.randomUUID();return notesFoodActions.update('notes',{...notesFoodActions.read('notes'),[id]:{title:'',lines:[{text,style:'text',checked:false}],pinned:false,edited:Date.now(),category:'inbox'}},document.createElement('p'),'synthetic legacy thought');},text),true);
 };
 const captureDraft=async text=>{
   await page.locator('#simpleNewNote').click();await page.locator('#simpleNoteText').fill(text);
   assert.match(await page.locator('#simpleNoteStatus').innerText(),/Inbox and Notes/);
   await page.locator('#simpleNoteClose').click();
 };
 const personalReference=async()=>{
   await page.locator('#simpleNoteComposer [data-simple-file=reference]').click();await page.locator('#simpleNoteScope').selectOption('personal');await page.locator('#simpleNoteClose').click();
 };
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
 await page.locator('.tiny-tab-bar').waitFor();
 assert.ok(await page.locator('#home').evaluate(el=>el.classList.contains('active')));
 const checkSearch=async()=>{
   assert.ok(await page.locator('.findBar').evaluate(el=>{
     const r=el.getBoundingClientRect(),a=el.parentElement.getBoundingClientRect();
     return el.previousElementSibling?.classList.contains('page-toolbar')&&el.parentElement.classList.contains('app')&&Math.abs(r.left+r.width/2-a.left-a.width/2)<5&&r.width<=520.5;
   }));
 };
 await checkSearch();
 const home=await page.evaluate(()=>{
  const region=document.getElementById('home');
  return {settings:['calendarManage','backupDownload','backupRestore','syncNow','syncInvite'].map(id=>!!document.getElementById(id).closest('#admin')),weekHidden:document.getElementById('this-week').hidden,weekLinks:document.querySelectorAll('[data-go="this-week"]').length,guide:!!region.querySelector('#dailyGuide'),thought:!!region.querySelector('#capture'),adminLinks:document.querySelectorAll('[data-go=admin]').length};
 });
 assert.ok(home.settings.every(Boolean));assert.ok(home.weekHidden);assert.equal(home.weekLinks,0);assert.equal(home.guide,false);assert.equal(home.thought,false);assert.equal(home.adminLinks,1);
 assert.ok(!(await page.locator('#admin').isVisible()));assert.ok(await page.locator('#lifeFlow').isVisible());
 assert.equal(await page.locator('#home .cabinet-week-home, #home [data-cabinet-notes], #quickBackup').count(),0);
 await page.locator('#adminPicture').click();
 assert.ok(await page.locator('#admin').isVisible());
 await page.locator('#calendarManage > summary').click();assert.ok(await page.locator('#connectGoogle').isVisible());await page.locator('#calendarManage > summary').click();
 passed('Admin opens only from header picture settings; calendar management is on Admin');
 // A synthetic 3×3 artwork atlas, never a user's image or external request.
 const atlas=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=720;canvas.height=600;const ctx=canvas.getContext('2d');ctx.fillStyle='#ffdaea';ctx.fillRect(0,0,720,600);ctx.fillStyle='#087f72';ctx.fillRect(0,0,240,200);return canvas.toDataURL('image/png').split(',')[1]});
 await page.locator('#tinyPictureArtwork').setInputFiles({name:'synthetic-artwork.png',mimeType:'image/png',buffer:Buffer.from(atlas,'base64')});
 await waitForSaved(()=>document.documentElement.classList.contains('tiny-custom-art'));
 const installedArtwork=await page.evaluate(()=>localStorage.getItem('tiny_action_art_device_v1'));
 assert.match(installedArtwork,/^data:image\/jpeg;base64,/);
 await page.reload();await page.waitForSelector('html.tiny-custom-art');
 await page.locator('#adminPicture').click();assert.match(await page.locator('#tinyPictureStatus').textContent(),/installed on this device/);

 const openBackup=async()=>{await page.locator('#adminPicture').click();if(!(await page.locator('#backup').evaluate(n=>n.open)))await page.locator('#backup > summary').click();};
 await openBackup();
 assert.ok(await page.locator('#backupDownload').isVisible());assert.ok(await page.locator('#backupChoose').isVisible());
 const downloadPromise=page.waitForEvent('download');await page.locator('#backupDownload').click();const dl=await downloadPromise;
 const backup=JSON.parse(readFileSync(await dl.path(),'utf8'));assert.equal(backup.food.notes['old-bank'].pinned,true);assert.ok(!JSON.stringify(backup).includes(installedArtwork));passed('Backup preserves original notes and never includes device-only picture-button artwork');
 if(!(await page.locator('#sync').evaluate(n=>n.open)))await page.locator('#sync > summary').click();
 assert.ok(await page.locator('#syncStatus').isVisible());
 await page.locator('#welcomePicture').click();assert.ok(await page.locator('#home').isVisible());assert.ok(!(await page.locator('#admin').isVisible()));
 passed('Sync stays on Admin; clicking the picture returns to Welcome');
 await goTab('[data-screen=work]');
 await page.locator('#welcomePictureLeft').click();assert.ok(await page.locator('#home').isVisible());
 await page.setViewportSize({width:390,height:844});
 await goTab('.tiny-tab-bar [data-screen=wardrobe]');
 await page.locator('#welcomePictureLeft').click();assert.ok(await page.locator('#home').isVisible());
 await page.setViewportSize({width:1280,height:850});
 passed('Top-left illustrated button opens Welcome from Work and Outfits on desktop and phone');

 await goTab('#headerBank');assert.ok(await page.locator('#brainBankList').getByText('Former pinned bank',{exact:true}).isVisible());assert.ok(await page.locator('#brainBankList').getByText('Regular bank',{exact:true}).isVisible());assert.equal(await page.locator('#bankPinned,#notePin').count(),0);
 await goTab('[data-screen=wishlist]');assert.ok(await page.locator('#noteList').getByText('Former pinned inbox',{exact:true}).isVisible());passed('Former pinned notes remain in original lists with no pin UI');
 await goTab('[data-screen=home]');await goTab('[data-personal-notes]');assert.ok(await page.locator('#personalNotes').isVisible());assert.ok(!(await page.locator('#noteList').isVisible()));
 await page.locator('#simpleNewNote').click();await page.locator('#simpleNoteText').fill('My private text test');await personalReference();
 assert.ok(await page.locator('#personalNotesList').getByText('My private text test',{exact:true}).isVisible());
 let stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('kathy_food_planning_v1')).notes);
 assert.equal(Object.keys(stored).filter(x=>x.startsWith('personal-note:')).length,1);assert.equal(stored['old-bank'].title,'Former pinned bank');passed('Dedicated Notes create/save uses existing storage and preserves old records');
 await page.locator('#newVoiceNote').click();assert.equal(await page.locator('#simpleNoteDictate').textContent(),'Stop dictation');
 await page.evaluate(()=>window.__voice.result('Dictated synthetic text'));
 await page.locator('#simpleNoteDictate').click();assert.equal(await page.locator('#simpleNoteText').inputValue(),'Dictated synthetic text');
 await personalReference();assert.ok(await page.locator('#personalNotesList').getByText('Dictated synthetic text',{exact:true}).isVisible());
 passed('One-button voice note starts injected speech recognition; final transcript saves text only');
 // Voice navigation must cancel the mock and ignore subsequent stale events.
 await page.locator('#newVoiceNote').click();await goTab('[data-screen=home]');assert.equal(await page.evaluate(()=>window.__voice.aborted),true);passed('Voice stops on navigation');
 await goTab('[data-personal-notes]');await page.evaluate(()=>{window.SpeechRecognition=undefined;window.webkitSpeechRecognition=undefined});
 await page.locator('#newVoiceNote').click();assert.match(await page.locator('#simpleNoteStatus').innerText(),/keyboard/);assert.ok(await page.locator('#simpleNoteText').isVisible());passed('Unsupported browser receives keyboard/typing fallback');
 await goTab('[data-screen=home]');await page.setViewportSize({width:390,height:844});await page.waitForTimeout(100);
 const mobile=await page.evaluate(()=>({viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth,rows:[...document.querySelectorAll('.tiny-tab-row')].map(r=>({client:r.clientWidth,scroll:r.scrollWidth,buttons:[...r.querySelectorAll('button:not([hidden])')].map(b=>b.getBoundingClientRect().height)}))}));
 assert.ok(mobile.scrollWidth<=mobile.viewport+2);assert.equal(mobile.rows.length,2);assert.equal(mobile.rows[0].buttons.length,4);assert.ok(mobile.rows.every(r=>r.client<=mobile.viewport&&r.buttons.every(h=>h>=42)));
 await checkSearch();
 passed('Search remains centred under the toolbar on desktop and mobile');
 passed('Mobile tabs scroll horizontally within the viewport with touch-sized targets');
 await page.screenshot({path:'home-mobile-test.png',fullPage:true});
 // Daily workflow integration. No actual accounts are contacted.
 await page.setViewportSize({width:1280,height:850});
 await goTab('[data-screen=focus]');await page.locator('#guideRescue').click();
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
 // Existing records are not migrated. Skip the old example if it comes first.
 const reviewCard=page.locator('#noteList .note-inline-card');
 if(await reviewCard.locator('.legacy-note-actions').count())await page.locator('#skipInboxReview').click();
 const firstTitle=await reviewCard.locator('.note-preview').innerText();
 assert.match(firstTitle,/^Sample thought /);
 await reviewCard.getByRole('button',{name:'Open and file note: '+firstTitle}).click();
 assert.equal(await page.locator('#simpleNoteText').inputValue(),firstTitle);
 await page.locator('#simpleNoteText').fill('Review filing test');
 const editedDump=await page.evaluate(()=>Object.values(notesFoodActions.read('notes')).find(n=>n.title==='Review filing test'));
 assert.equal(editedDump.category,'brain-dump');assert.equal(editedDump.simpleCapture.destination,'draft');
 await page.locator('#simpleNoteComposer [data-simple-file=brain-bank]').click();
 await page.locator('#simpleNoteClose').click();
 assert.equal(await reviewCard.count(),1);
 assert.notEqual(await reviewCard.locator('.note-preview').innerText(),firstTitle);
 const saved=await page.evaluate(()=>Object.values(JSON.parse(localStorage.getItem('kathy_food_planning_v1')).notes));
 assert.equal(saved.filter(n=>n.brainBank&&n.title==='Review filing test').length,1);
 await page.locator('#endInboxReview').click();
 assert.equal(await page.locator('#noteList .note-inline-card').count(),2);
 await goTab('#headerBank');
 assert.ok(await page.locator('#brainBankList .note-row').filter({hasText:'Review filing test'}).isVisible());
 passed('Categorisation moves the selected item to Brain Bank and advances the review');
 await goTab('[data-screen=home]');
 await goTab('.tiny-tab-bar [data-screen=fitness]');
 await page.locator('#fitnessActivityChoices').getByRole('button',{name:'Weights',exact:true}).click();
 await page.locator('#fitnessStart').click();
 assert.match(await page.locator('#fitnessClock').innerText(),/^(10:00|09:59)$/);
 assert.ok(await page.locator('#fitnessActivityChoices').getByRole('button',{name:'Weights',exact:true}).isDisabled());
 await page.locator('#fitnessStop').click();
 await page.locator('#fitnessLog').click();
 assert.ok(await page.locator('#fitnessHistory button').filter({hasText:'Weights'}).isVisible());
 passed('Fitness timer starts, stops and logs only by choice');
 await page.locator('#fitnessAlreadyDone').click();
 assert.ok(await page.locator('#fitnessManualForm').isVisible());
 await page.locator('#fitnessManualChoices').getByRole('button',{name:'Swim',exact:true}).click();
 await page.locator('#fitnessTimeChoices').getByRole('button',{name:'20 min',exact:true}).click();assert.equal(await page.locator('#fitnessManualMinutes').inputValue(),'20');
 await page.locator('#fitnessManualMinutes').fill('23');
 await page.locator('#fitnessManualSave').click();
 assert.equal(await page.locator('#fitnessHistory button').filter({hasText:/Swim · 23 min/}).count(),1);
 assert.ok(!(await page.locator('#fitnessManualForm').isVisible()));
 assert.ok(!(await page.locator('#fitnessStop').isVisible()));
 passed('Already done logs activity and duration without restarting a timer');
 const illustrated=page.locator('#fitnessStart');
 assert.ok(await illustrated.evaluate(el=>getComputedStyle(el,'::before').backgroundImage.includes('data:image/jpeg;base64,')));
 await page.locator('#fitness [data-reward="Coffee"]').click();
 assert.equal(await page.locator('#fitness [data-reward="Coffee"]').getAttribute('aria-pressed'),'true');
 assert.match(await page.locator('#fitnessRewardStatus').innerText(),/coffee/i);
 passed('Approved picture buttons use local artwork; reward selection works without changing records');
 await page.locator('#adminPicture').click();page.once('dialog',dialog=>dialog.accept());await page.locator('#tinyPictureRemove').click();
 assert.equal(await page.evaluate(()=>localStorage.getItem('tiny_action_art_device_v1')),null);
 await goTab('[data-screen=home]');await goTab('[data-screen=fitness]');
 assert.equal(await page.locator('#fitnessStart').evaluate(el=>getComputedStyle(el,'::before').backgroundImage),'none');
 assert.equal(await page.locator('#fitnessStart').getAttribute('aria-label'),'Start 10 mins');
 passed('Removing personal artwork leaves the usable standard picture cues and no private saved image');

 await goTab('[data-screen=home]');
 await goTab('.tiny-tab-bar [data-screen=literary]');
 await page.locator('#literaryWrite').click();
 assert.ok(!(await page.locator('#simpleNoteDictate').isVisible()));
 await page.locator('#simpleNoteText').fill('Synthetic writing entry');
 await page.locator('#simpleNoteComposer [data-simple-file=writing]').click();
 await page.locator('#simpleNoteClose').click();
 await goTab('[data-screen=home]');
 await goTab('.tiny-tab-bar [data-screen=literary]');
 assert.ok(await page.locator('#literaryHistory button').filter({hasText:'Synthetic writing entry'}).first().isVisible());
 passed('Typed writing saves into the personal note journal');
 await goTab('[data-screen=home]');
 await goTab('.tiny-tab-bar [data-screen=greek]');
 assert.equal(await page.locator('#greekCard').innerText(),'πατάτες');
 await page.locator('#greekReveal').click();
 assert.equal(await page.locator('#greekAnswer').innerText(),'Potatoes');
 await page.locator('#greekLetters').click();
 assert.equal(await page.locator('#greekCard').innerText(),'Α α');
 await page.locator('#greekNext').click();
 assert.equal(await page.locator('#greekCard').innerText(),'Β β');
 passed('Greek everyday words, meanings and letters work');
 await goTab('[data-screen=home]');
 // Reopen from saved data, verify personal records and old records persisted.
 await page.reload();await page.waitForSelector('html.tiny-dopamine',{timeout:15000});
 await goTab('[data-screen=home]');await goTab('[data-personal-notes]');
 assert.ok(await page.locator('#personalNotesList').getByText('My private text test',{exact:true}).isVisible());assert.ok(await page.locator('#personalNotesList').getByText('Dictated synthetic text',{exact:true}).isVisible());
 await goTab('[data-screen=wishlist]');assert.equal(await page.locator('#noteList').getByText('My private text test',{exact:true}).count(),0);
 await page.locator('#findAll').fill('Dictated synthetic text');
 const matches=page.locator('#findResults button').filter({hasText:'Dictated synthetic text'});
 console.log('Search hits: '+JSON.stringify(await matches.allTextContents()));
 const match=matches.filter({has:page.locator('small').filter({hasText:/^Personal Notes$/})});
 assert.equal(await match.count(),1);
 await match.click();
 const snapshot=()=>page.evaluate(()=>({active:document.querySelector('.screen.active')?.id,notesView:document.getElementById('wishlist').className,notesHidden:document.getElementById('personalNotes').hidden,findHidden:document.getElementById('findPanel').hidden,editorHidden:document.getElementById('simpleNoteComposer').hidden,editorText:document.getElementById('simpleNoteText').value}));
 // A new note opens directly in its unified editor from search.
 try{await page.locator('#wishlist.personalNotesView #simpleNoteComposer').waitFor({timeout:3000});}
 catch(e){console.log('Search routing state: '+JSON.stringify(await snapshot()));throw e}
 assert.equal(await page.locator('#simpleNoteText').inputValue(),'Dictated synthetic text');
 await page.locator('#simpleNoteClose').click();
 assert.ok(await page.locator('#personalNotes').isVisible());
 assert.ok(await page.locator('#personalNotesList').getByText('Dictated synthetic text',{exact:true}).isVisible());
 passed('Reload, search, separate Inbox and Notes routing');
 // Assistant suggestions: deliberately use only synthetic messages.
 await goTab('[data-screen=home]');
 await goTab('#assistantHome');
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
 await goTab('[data-screen=wishlist]');
 assert.equal(await page.locator('#noteList').getByText(newsTitle,{exact:true}).count(),0);
 await goTab('[data-screen=home]');
 await goTab('#assistantHome');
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
 await goTab('[data-screen=wishlist]');
 assert.ok(await page.locator('#noteList').getByText('Synthetic urgent appointment',{exact:true}).isVisible());
 await goTab('#headerBank');
 assert.ok(await page.locator('#brainBankList').getByText('Synthetic second newsletter',{exact:true}).isVisible());
 passed('Remembered sender suggests ignore only; urgent item can be accepted; filing requires choice');
 await goTab('[data-screen=home]');
 await goTab('#assistantHome');
 await page.reload();await page.waitForSelector('html.tiny-dopamine',{timeout:15000});
 await goTab('#assistantHome');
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
 await goTab('[data-screen=home]');
 await openBackup();
 const secondDownload=page.waitForEvent('download');await page.locator('#backupDownload').click();
 const assistantBackup=JSON.parse(readFileSync(await (await secondDownload).path(),'utf8'));
 const savedSuggestions=Object.values(assistantBackup.food.notes).filter(n=>n.assistantReview);
 assert.equal(savedSuggestions.length,3);
 assert.equal(savedSuggestions.filter(n=>n.assistantReview.state==='pending').length,1);
 assert.ok(assistantBackup.food.notes['old-bank'].pinned);
 passed('All three suggestion records, pending state and original notes survive backup export');
 // Greek practice uses the injected recognition stub, never a real microphone.
 await goTab('[data-screen=home]');
 await goTab('.tiny-tab-bar [data-screen=greek]');
 const savedBefore=await page.evaluate(()=>localStorage.getItem('kathy_food_planning_v1'));
 await page.locator('#greekSpeak').click();
 assert.equal(await page.evaluate(()=>window.__voice.lang),'el-GR');
 assert.ok(await page.locator('#greekStopSpeaking').isVisible());
 await page.evaluate(()=>window.__voice.result('ΠΑΤΑΤΕΣ.'));
 await page.locator('#greekStopSpeaking').click();
 assert.match(await page.locator('#greekPracticeStatus').innerText(),/expected word.*not a pronunciation score/);
 assert.equal(await page.locator('#greekHeard').innerText(),'ΠΑΤΑΤΕΣ.');
 await page.locator('#greekLetters').click();
 assert.ok(!(await page.locator('#greekHeard').isVisible()));
 await page.locator('#greekSpeak').click();
 await page.evaluate(()=>window.__voice.result('λάθος'));
 await page.locator('#greekStopSpeaking').click();
 assert.match(await page.locator('#greekPracticeStatus').innerText(),/recognition can be wrong/);
 await page.locator('#greekSpeak').click();
 await goTab('[data-screen=home]');
 assert.equal(await page.evaluate(()=>window.__voice.aborted),true);
 assert.equal(await page.evaluate(()=>localStorage.getItem('kathy_food_planning_v1')),savedBefore);
 passed('Greek recognition is explicit, comparison is qualified, navigation cancels mic, no practice is saved');
 await goTab('.tiny-tab-bar [data-screen=greek]');
 await page.evaluate(()=>{window.SpeechRecognition=undefined;window.webkitSpeechRecognition=undefined});
 await page.locator('#greekSpeak').click();
 assert.match(await page.locator('#greekPracticeStatus').innerText(),/not available/);
 passed('Greek speaking practice has a clear no-recognition fallback');
 // Wardrobe uses deliberately synthetic colour swatch, not user photos.
 await goTab('[data-screen=home]');
 await goTab('.tiny-tab-bar [data-screen=wardrobe]');
 const photo=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABgAAAAgCAIAAACHPC9vAAAAJ0lEQVR4nGO8E1rLQA3ARBVTRg0aNWjUoFGDRg0aNWjUoFGDBtwgAH7TAe6LXSOnAAAAAElFTkSuQmCC','base64');
 const garment=Buffer.from(await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=160;canvas.height=200;const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,160,200);ctx.fillStyle='#c11661';ctx.fillRect(45,28,70,145);ctx.fillRect(26,35,108,38);return canvas.toDataURL('image/png').split(',')[1]}),'base64');
 const beforeAvatar=await page.evaluate(()=>localStorage.getItem('kathy_food_planning_v1'));
 await page.locator('#wardrobeAvatarInput').setInputFiles({name:'synthetic-avatar.png',mimeType:'image/png',buffer:photo});
 await page.locator('#wardrobeAvatarPhoto').waitFor({timeout:5000});
 assert.match(await page.locator('#wardrobeAvatarPhoto').getAttribute('src'),/^data:image\/jpeg;base64,/);
 assert.equal(await page.evaluate(()=>localStorage.getItem('kathy_food_planning_v1')),beforeAvatar);
 page.once('dialog',d=>d.accept());
 await page.locator('#wardrobeAvatarRemove').click();assert.ok(!(await page.locator('#wardrobeAvatarPhoto').isVisible()));
 passed('Avatar photo stays on the device and is removable without editing synced records');
 async function addItem(name,category,withPhoto=false){
   if(!(await page.locator('#wardrobeItemEditor').evaluate(el=>el.open)))await page.locator('#wardrobeItemEditor summary').click();
   await page.locator('#wardrobeName').fill(name);
   await page.locator('#wardrobeCategoryChips button[data-category='+JSON.stringify(category)+']').click();
   if(withPhoto){
     await page.locator('#wardrobePhoto').setInputFiles({name:'synthetic-swatch.png',mimeType:'image/png',buffer:garment});
     await page.locator('#wardrobePhotoPreview').waitFor({timeout:5000});
     assert.match(await page.locator('#wardrobePhotoPreview').getAttribute('src'),/^data:image\/jpeg;base64,/);
     const draft=await page.evaluate(()=>JSON.parse(localStorage.getItem('tiny_wardrobe_item_draft_v1')));assert.equal(draft.name,name);assert.equal(draft.category,category);assert.ok(draft.photo.startsWith('data:image/jpeg;base64,'));
     assert.equal(await page.locator('#wardrobeItems .wardrobe-card').filter({hasText:name}).count(),0);
     await page.reload();await page.waitForSelector('html.tiny-dopamine');await goTab('.tiny-tab-bar [data-screen=wardrobe]');
     assert.equal(await page.locator('#wardrobeName').inputValue(),name);assert.equal(await page.locator('#wardrobeCategory').inputValue(),category);assert.ok(await page.locator('#wardrobePhotoPreview').isVisible());
     assert.equal(await page.locator('#wardrobePhotoPreview').getAttribute('src'),draft.photo);
     passed('A new wardrobe item and compressed photo recover after reload without changing saved account records');
   }
   await page.locator('#wardrobeSaveItem').click();assert.equal(await page.evaluate(()=>localStorage.getItem('tiny_wardrobe_item_draft_v1')),null);
   await page.locator('#wardrobeItems .wardrobe-card').filter({hasText:name}).waitFor();
 }
 const shirt='Sample pink shirt', trousers='Sample trousers', shoes='Sample shoes', jewellery='Sample jewellery';
 await addItem(shirt,'Top',true);
 await addItem(trousers,'Bottom');
 await addItem(shoes,'Shoes');
 await addItem(jewellery,'Jewellery');
 assert.equal(await page.locator('#wardrobeItems .wardrobe-card').count(),4);
 const thumbnail=await page.locator('#wardrobeItems .wardrobe-card').filter({hasText:shirt}).locator('img').getAttribute('src');
 assert.match(thumbnail,/^data:image\/jpeg;base64,/);
 assert.ok(thumbnail.length<=16000);
 await page.locator('#wardrobeFilterChips button[data-category=Shoes]').click();
 assert.equal(await page.locator('#wardrobeItems .wardrobe-card').count(),1);
 assert.ok(await page.locator('#wardrobeItems').getByText(shoes,{exact:true}).isVisible());
 await page.locator('#wardrobeFilterChips button[data-category=""]').click();
 await page.locator('#wardrobeSearch').fill('pink');
 assert.equal(await page.locator('#wardrobeItems .wardrobe-card').count(),1);
 await page.locator('#wardrobeSearch').fill('');
 await goTab('[data-screen=wishlist]');
 assert.equal(await page.locator('#noteList').getByText(shirt,{exact:true}).count(),0);
 await goTab('[data-screen=home]');
 await goTab('.tiny-tab-bar [data-screen=wardrobe]');
 passed('Photo catalog compresses a synthetic image locally, filters items, and keeps wardrobe out of Inbox');
 await page.locator('#wardrobeAvatarInput').setInputFiles({name:'synthetic-avatar.png',mimeType:'image/png',buffer:photo});
 await page.locator('#wardrobeAvatarPhoto').waitFor({state:'visible'});
 await waitForSaved(()=>document.getElementById('wardrobeAvatarStage').style.getPropertyValue('--wardrobe-stage-ratio')==='0.75');
 await page.locator('#wardrobeItems .wardrobe-card').filter({hasText:shirt}).locator('.wardrobe-pick img').click();
 assert.ok(await page.locator('#wardrobeAvatarLayers img[data-category=Top]').isVisible());
 assert.equal(await page.locator('#wardrobeItems .wardrobe-card').filter({hasText:shirt}).locator('.wardrobe-pick').getAttribute('aria-pressed'),'true');
 assert.ok(!(await page.locator('#wardrobePreviewSizeRow').isVisible()));
 await page.locator('#wardrobeFitAdjust').click();
 assert.ok(await page.locator('#wardrobePreviewSizeRow').isVisible());
 const beforeFit=await page.evaluate(()=>localStorage.getItem('kathy_food_planning_v1'));
 await page.locator('#wardrobePreviewSize').fill('115');
 assert.equal(await page.locator('#wardrobeAvatarLayers').evaluate(el=>el.style.getPropertyValue('--wardrobe-fit-scale')),'1.15');
 assert.equal(await page.evaluate(()=>localStorage.getItem('kathy_food_planning_v1')),beforeFit);
 const leftBefore=await page.locator('#wardrobeAvatarLayers img').evaluate(el=>parseFloat(el.style.left));
 await page.getByRole('button',{name:'Move garment right'}).click();
 assert.ok(await page.locator('#wardrobeAvatarLayers img').evaluate(el=>parseFloat(el.style.left))>leftBefore);
 const savedFit=await page.evaluate(()=>JSON.parse(localStorage.getItem('tiny_wardrobe_fit_device_v1')));
 assert.equal(Object.values(savedFit.items)[0].scale,1.15);
 await page.locator('#wardrobeFitReset').click();
 assert.equal(await page.locator('#wardrobePreviewSize').inputValue(),'100');
 assert.equal(Object.keys(await page.evaluate(()=>JSON.parse(localStorage.getItem('tiny_wardrobe_fit_device_v1')).items)).length,0);
 await page.locator('#wardrobeFitAdjust').click();
 // Two more synthetic garments: the picture itself swaps the top or dress.
 const temporaryIds=await page.evaluate(()=>{
  const notes=notesFoodActions.read('notes'),original=Object.values(notes).find(n=>n.title==='Sample pink shirt');
  const ids=['wardrobe-item:'+crypto.randomUUID(),'wardrobe-item:'+crypto.randomUUID()];
  const next={...notes};for(const [i,category] of ['Top','Dress'].entries())next[ids[i]]=TinyWardrobeRules.makeItem({name:'Temporary '+category,category,photo:original.wardrobe.photo,cutout:original.wardrobe.cutout},Date.now());
  if(!notesFoodActions.update('notes',next,document.createElement('p'),'Test clothes'))throw Error('Could not create synthetic test clothes');
  document.dispatchEvent(new Event('kathy-sync-applied'));return ids;
 });
 await page.locator('#wardrobeItems .wardrobe-pick').filter({hasText:'Temporary Top'}).locator('img').click();
 assert.equal(await page.locator('#wardrobeAvatarLayers img[data-category=Top]').count(),1);
 assert.equal(await page.locator('#wardrobeAvatarLayers img[data-category=Top]').getAttribute('alt'),'Temporary Top');
 await page.locator('#wardrobeItems .wardrobe-pick').filter({hasText:'Temporary Dress'}).locator('img').click();
 assert.equal(await page.locator('#wardrobeAvatarLayers img[data-category=Top]').count(),0);
 assert.equal(await page.locator('#wardrobeAvatarLayers img[data-category=Dress]').count(),1);
 await page.locator('#wardrobeItems .wardrobe-pick').filter({hasText:'Temporary Dress'}).locator('img').click();
 assert.equal(await page.locator('#wardrobeAvatarLayers img').count(),0);
 await page.evaluate(ids=>{const notes={...notesFoodActions.read('notes')};ids.forEach(id=>delete notes[id]);if(!notesFoodActions.update('notes',notes,document.createElement('p'),'Remove synthetic test clothes'))throw Error('Unable to remove test clothes');document.dispatchEvent(new Event('kathy-sync-applied'));},temporaryIds);
 await page.locator('#wardrobeItems .wardrobe-card').filter({hasText:shirt}).locator('.wardrobe-pick img').click();
 await page.locator('#wardrobeClear').click();
 assert.ok(!(await page.locator('#wardrobePreviewSizeRow').isVisible()));
 page.once('dialog',dialog=>dialog.accept());await page.locator('#wardrobeAvatarRemove').click();
 passed('Clothing cutout falls on the device-only avatar frame; simple preview size does not change saved wardrobe data');

 await page.locator('#wardrobeItems .wardrobe-card').filter({hasText:shirt}).getByRole('button',{name:'Add '+shirt+' to outfit'}).click();
 assert.ok(await page.locator('#wardrobeBoard').getByText(shirt,{exact:true}).isVisible());
 await page.locator('#wardrobeBoard button').click();
 assert.equal(await page.locator('#wardrobeBoard .wardrobe-card').count(),0);
 await page.locator('#wardrobeSuggest').click();
 assert.equal(await page.locator('#wardrobeBoard .wardrobe-card').count(),4);
 await page.locator('#wardrobeOutfitName').fill('Sample dinner outfit');
 await page.locator('#wardrobeDate').fill('2027-01-02');
 await page.locator('#wardrobeSaveOutfit').click();
 await page.locator('#wardrobeSaved summary').click();
 const savedOutfit=page.locator('#wardrobeOutfits article').filter({hasText:'Sample dinner outfit'});
 assert.ok(await savedOutfit.isVisible());
 assert.match(await savedOutfit.innerText(),/2 Jan 2027/);
 assert.equal(await savedOutfit.locator('.wardrobe-tile-media').count(),4);
 await savedOutfit.getByRole('button',{name:'Use again'}).click();
 assert.equal(await page.locator('#wardrobeBoard .wardrobe-card').count(),4);
 passed('Outfit selection, suggested combination, dated save and reuse work');
 await page.locator('#wardrobeManageToggle').click();
 const shirtCard=page.locator('#wardrobeItems .wardrobe-card').filter({hasText:shirt});
 
 await shirtCard.getByRole('button',{name:'Archive',exact:true}).click();
 assert.equal(await page.locator('#wardrobeItems .wardrobe-card').filter({hasText:shirt}).count(),0);
 assert.equal(await savedOutfit.locator('img').getAttribute('src'),thumbnail);
 await page.reload();await page.waitForSelector('html.tiny-dopamine',{timeout:15000});
 await goTab('.tiny-tab-bar [data-screen=wardrobe]');
 await page.locator('#wardrobeArchive summary').click();
 const archived=page.locator('#wardrobeArchiveList article').filter({hasText:shirt});
 assert.ok(await archived.isVisible());
 await archived.getByRole('button',{name:'Restore'}).click();
 assert.equal(await page.locator('#wardrobeItems .wardrobe-card').filter({hasText:shirt}).locator('img').getAttribute('src'),thumbnail);
 await page.setViewportSize({width:390,height:844});
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 passed('Archived items remain part of saved outfits, can be restored after reload, mobile layout fits');
 await page.setViewportSize({width:1280,height:850});
 await goTab('[data-screen=home]');
 await openBackup();
 const wardrobeDownload=page.waitForEvent('download');await page.locator('#backupDownload').click();
 const wardrobeBackup=JSON.parse(readFileSync(await (await wardrobeDownload).path(),'utf8'));
 const wardrobeRecords=Object.values(wardrobeBackup.food.notes).filter(n=>n.wardrobe);
 assert.equal(wardrobeRecords.length,5);
 assert.equal(wardrobeRecords.find(n=>n.title===shirt).wardrobe.photo,thumbnail);
 assert.equal(wardrobeRecords.find(n=>n.wardrobe.kind==='outfit').wardrobe.items.length,4);
 assert.ok(wardrobeBackup.food.notes['old-bank'].pinned);
 passed('Wardrobe thumbnail and outfit references survive backup alongside original notes');
 await goTab('[data-screen=home]');
 const beforeFocus=await page.evaluate(()=>localStorage.getItem('kathy_food_planning_v1'));
 await goTab('[data-screen=focus]');await page.locator('#guideTen').click();
 assert.ok(await page.locator('#guideFocusStart').isVisible());
 assert.ok(!(await page.locator('#guideFocusTimer').isVisible()));
 await page.locator('#guideFocusStart').click();
 assert.match(await page.locator('#guideFocusClock').innerText(),/^(10:00|09:59)$/);
 await page.locator('#guideFocusPause').click();
 assert.equal(await page.locator('#guideFocusPause').innerText(),'Resume');
 const paused=await page.locator('#guideFocusClock').innerText();
 await page.waitForTimeout(1100);
 assert.equal(await page.locator('#guideFocusClock').innerText(),paused);
 await page.locator('#guideFocusPause').click();
 await goTab('.tiny-tab-bar [data-screen=wardrobe]');
 await goTab('[data-screen=focus]');
 assert.ok(await page.locator('#guideFocusTimer').isVisible());
 await page.locator('#guideFocusFinish').click();
 assert.match(await page.locator('#guideFocusStatus').innerText(),/That counts/);
 await page.locator('#guideFocusAgain').click();
 assert.match(await page.locator('#guideFocusClock').innerText(),/^(10:00|09:59)$/);
 await page.locator('#guideFocusFinish').click();
 await page.locator('#guideFocusClose').click();
 assert.ok(!(await page.locator('#guideFocusTimer').isVisible()));
 assert.equal(await page.evaluate(()=>localStorage.getItem('kathy_food_planning_v1')),beforeFocus);
 passed('Home focus timer starts by choice, pauses, resumes across screens, and never changes saved tasks');
 await goTab('.tiny-tab-bar [data-screen=greek]');
 await page.locator('#greekTopicChoices').getByRole('button',{name:'Property work',exact:true}).click();
 assert.equal(await page.locator('#greekCard').innerText(),'πόρτα');
 await page.locator('#greekReveal').click();assert.equal(await page.locator('#greekAnswer').innerText(),'Door');
 await page.locator('#greekNext').click();assert.equal(await page.locator('#greekCard').innerText(),'κλειδί');
 await page.locator('#greekTopicChoices').getByRole('button',{name:'Shopping',exact:true}).click();
 assert.equal(await page.locator('#greekCard').innerText(),'πατάτες');
 await page.locator('#greekLetters').click();assert.ok(!(await page.locator('#greekCategoryRow').isVisible()));
 await page.locator('#greekWords').click();assert.equal(await page.locator('#greekCard').innerText(),'πατάτες');
 passed('Greek everyday situations filter vocabulary and preserve separate letter practice');
 // Category tabs work on one set of notes, including original notes and thoughts.
 await goTab('[data-note-view=all]');
 assert.ok(await page.locator('#personalNotesList').getByText('Former pinned bank',{exact:true}).isVisible());
 assert.equal(await page.locator('#captureText,#newPersonalNote').count(),0);
 await captureDraft('Synthetic unified thought');
 assert.ok(await page.locator('#personalNotesList').getByText('Synthetic unified thought',{exact:true}).isVisible());
 await goTab('[data-screen=wishlist]');
 assert.ok(await page.locator('#noteList').getByText('Synthetic unified thought',{exact:true}).isVisible());
 const categories=[['writing','Writing draft'],['brain-dump','Dump note'],['personal','Personal note'],['client','Client note'],['supplier','Supplier note'],['work-reference','Reference note']];
 for(const [category,content] of categories){
   await goTab('[data-note-view=all]');
   await legacyNewNote();
   await page.locator('#noteLines textarea').fill(content);
   await page.locator('#noteCategories input[value="'+category+'"]').check();
   if(category==='client')await page.locator('#noteLinkedRecord').selectOption('client-sample');
   if(category==='supplier')await page.locator('#noteLinkedRecord').selectOption('supplier-sample');
   await page.locator('#saveClose').click();
   await goTab('[data-note-view="'+category+'"]');
   assert.ok(await page.locator('#personalNotesList').getByText(content,{exact:true}).isVisible(),category);
   assert.equal(await page.locator('.tiny-tab-bar [aria-current=page]').count(),1);
 }
 await goTab('[data-note-view=client]');
 await page.locator('#noteRecordFilter').selectOption('client-sample');
 assert.ok(await page.locator('#personalNotesList').getByText('Client note',{exact:true}).isVisible());
 await page.locator('#noteRecordFilter').selectOption('__unlinked__');
 assert.equal(await page.locator('#personalNotesList').getByText('Client note',{exact:true}).count(),0);
 await goTab('[data-screen=clients]');
 await page.locator('#clients details[data-record="client-sample"] > summary').click();
 assert.ok(await page.locator('#clients').getByText('Client note',{exact:true}).isVisible());
 await page.locator('#clients').getByText('Client note',{exact:true}).click();
 assert.equal(await page.locator('#noteLinkedRecord').inputValue(),'client-sample');
 await page.locator('#saveClose').click();
 await goTab('[data-note-view=all]');
 for(const [,content] of categories) assert.ok(await page.locator('#personalNotesList').getByText(content,{exact:true}).isVisible(),content);
 const library=await page.evaluate(()=>JSON.parse(localStorage.getItem('kathy_food_planning_v1')).notes);
 for(const [category,content] of categories)assert.equal(Object.values(library).filter(n=>n.lines[0]?.text===content&&n.category===category).length,1);
 assert.ok(library['old-bank'].pinned);
 passed('All six categories, one-copy library, thought review, client and supplier linking and existing notes');
 await page.setViewportSize({width:390,height:844});
 await goTab('[data-note-view=all]');await page.locator('#simpleNewNote').click();
 assert.ok(await page.locator('.simple-note-choices').isVisible());
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 await goTab('[data-screen=work]');
 assert.equal(await page.locator('#work #capture,#work #dailyGuide,#work #monthEndQueryForm').count(),0);
 passed('Category controls fit phone viewport; Work remains agenda-only');
 // Optional suggestions neither silently classify nor duplicate notes.
 await goTab('[data-note-view=all]');
 await legacyNewNote();
 await page.locator('#noteLines textarea').fill('Call Sample Client about a quote');
 assert.match(await page.locator('#noteCategorySuggestion').innerText(),/Sample Client/);
 assert.ok(await page.locator('#noteCategories input[value=personal]').isChecked());
 await page.locator('#noteCategorySuggestion').click();
 assert.ok(await page.locator('#noteCategories input[value=client]').isChecked());
 assert.equal(await page.locator('#noteLinkedRecord').inputValue(),'client-sample');
 await page.locator('#saveClose').click();
 await goTab('[data-screen=clients]');
 const clientCard=page.locator('#clients details[data-record="client-sample"]');
 if(await clientCard.getAttribute('open')===null)await clientCard.locator('> summary').click();
 assert.ok(await clientCard.getByText('Call Sample Client about a quote',{exact:true}).isVisible());
 await clientCard.getByRole('button',{name:'+ New note',exact:true}).click();
 assert.equal(await page.locator('#simpleNoteLink').inputValue(),'client-sample');
 await page.locator('#simpleNoteText').fill('Another synthetic client update');
 await page.locator('#simpleNoteComposer [data-simple-file=client-note]').click();
 await page.locator('#simpleNoteClose').click();
 await goTab('[data-screen=clients]');
 if(await clientCard.getAttribute('open')===null)await clientCard.locator('> summary').click();
 assert.ok(await clientCard.getByText('Another synthetic client update',{exact:true}).isVisible());
 // The contractor shortcut uses the same editor and remembers a saved draft's account.
 await goTab('[data-screen=contractors]');
 const linkedContractor=page.locator('#contractors details[data-record="supplier-sample"]');
 if(await linkedContractor.getAttribute('open')===null)await linkedContractor.locator('> summary').click();
 await linkedContractor.getByRole('button',{name:'+ New note',exact:true}).click();
 assert.equal(await page.locator('#simpleNoteLink').inputValue(),'supplier-sample');
 await page.locator('#simpleNoteText').fill('Synthetic contractor shortcut note');
 await page.locator('#simpleNoteClose').click();
 await goTab('[data-note-view=all]');
 await page.locator('#personalNotesList').getByText('Synthetic contractor shortcut note',{exact:true}).click();
 assert.equal(await page.locator('#simpleNoteLink').inputValue(),'supplier-sample');
 await page.locator('#simpleNoteComposer [data-simple-file=contractor-note]').click();
 await page.locator('#simpleNoteClose').click();
 await goTab('[data-screen=contractors]');
 if(await linkedContractor.getAttribute('open')===null)await linkedContractor.locator('> summary').click();
 await linkedContractor.getByRole('button',{name:'Synthetic contractor shortcut note',exact:true}).click();
 assert.equal(await page.locator('#simpleNoteText').inputValue(),'Synthetic contractor shortcut note');
 assert.equal(await page.locator('#simpleNoteLink').inputValue(),'supplier-sample');
 await page.locator('#simpleNoteClose').click();
 passed('Suggestions stay optional and client and contractor shortcuts use the shared note editor, even after saving a draft');
 // Waiting for uses the same private store, not a second notes database.
 await goTab('[data-screen=waiting-for]');
 await page.locator('#waitingNew').click();
 await page.locator('#waitingTitle').fill('Synthetic follow-up');
 await page.locator('#waitingPerson').fill('Sample Supplier');
 await page.locator('#waitingDate').fill('2025-01-01');
 await page.locator('#waitingDetails').fill('Sample details');
 await page.locator('#waitingForm button[type=submit]').click();
 assert.match(await page.locator('#waitingSummary').innerText(),/1 waiting · 1 to follow up/);
 assert.ok(await page.locator('#waitingList').getByText('Follow up overdue',{exact:true}).isVisible());
 await page.locator('#waitingList').getByRole('button',{name:'Edit',exact:true}).click();
 await page.locator('#waitingTitle').fill('Updated synthetic follow-up');
 await page.locator('#waitingForm button[type=submit]').click();
 await page.locator('#waitingList').getByRole('button',{name:'Completed',exact:true}).click();
 assert.match(await page.locator('#waitingSummary').innerText(),/0 waiting/);
 await page.locator('#waitingCompleted summary').click();
 assert.ok(await page.locator('#waitingDone').getByText('Updated synthetic follow-up',{exact:true}).isVisible());
 await page.locator('#waitingDone').getByRole('button',{name:'Reopen',exact:true}).click();
 assert.match(await page.locator('#waitingSummary').innerText(),/1 waiting/);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 await goTab('[data-note-view=all]');
 assert.equal(await page.locator('#personalNotesList').getByText('Updated synthetic follow-up',{exact:true}).count(),0);
 const f=await page.evaluate(()=>JSON.parse(localStorage.getItem('kathy_food_planning_v1')).notes);
 assert.equal(Object.values(f).filter(n=>n.waitingFor).length,1);
 assert.ok(f['old-bank'].pinned);
 passed('Waiting for creates, edits, completes, reopens and stays isolated from ordinary notes on mobile');
 // The normal Inbox tab always shows all unfiled Thoughts, even after a skipped review.
 await goTab('[data-note-view=all]');
 await captureDraft('Synthetic thought to find again');
 await goTab('[data-screen=wishlist]');
 assert.ok(await page.locator('#noteList').getByText('Synthetic thought to find again',{exact:true}).isVisible());
 const countBeforeReview=await page.locator('#noteList .note-inline-card').count();
 await page.locator('#startInboxReview').click();await page.locator('#skipInboxReview').click();
 await goTab('[data-screen=home]');
 await goTab('[data-screen=wishlist]');
 assert.equal(await page.locator('#noteList .note-inline-card').count(),countBeforeReview);
 assert.ok(await page.locator('#noteList').getByText('Synthetic thought to find again',{exact:true}).isVisible());
 await goTab('[data-note-view=all]');
 assert.ok(await page.locator('#personalNotesList').getByText('Synthetic thought to find again',{exact:true}).isVisible());
 passed('Thought capture identifies both locations and reopening Inbox restores the full list after skip');
 // Short fitness session can pause without losing time; no mandatory length.
 await goTab('[data-screen=fitness]');
 await page.locator('#fitnessDurationChoices button[data-value="5"]').click();
 await page.locator('#fitnessStart').click();
 assert.match(await page.locator('#fitnessClock').innerText(),/^(05:00|04:59)$/);
 await page.locator('#fitnessPause').click();
 const frozen=await page.locator('#fitnessClock').innerText();
 await page.waitForTimeout(1100);assert.equal(await page.locator('#fitnessClock').innerText(),frozen);
 await page.locator('#fitnessPause').click();await page.locator('#fitnessStop').click();await page.locator('#fitnessLog').click();
 passed('Fitness shorter option, pause, resume and explicit logging work on phone viewport');
 // Review explicitly selected vocabulary, independently of normal deck and actual speech.
 await goTab('[data-screen=greek]');await page.locator('#greekTopicChoices').getByRole('button',{name:'Shopping',exact:true}).click();
 await page.locator('#greekRemember').click();
 await page.locator('#greekNext').click();
 assert.notEqual(await page.locator('#greekCard').innerText(),'πατάτες');
 await page.locator('#greekReview').click();assert.equal(await page.locator('#greekCard').innerText(),'πατάτες');
 await page.locator('#greekRemember').click();assert.ok(await page.locator('#greekReview').isDisabled());
 await page.locator('#greekLetters').click();await page.locator('#greekRemember').click();
 await page.locator('#greekReview').click();assert.equal(await page.locator('#greekCard').innerText(),'Α α');
 await goTab('[data-note-view=all]');
 assert.equal(await page.locator('#personalNotesList').getByText('Greek practice · Α α',{exact:true}).count(),0);
 assert.equal(await page.locator('#filedNotesList').getByText('Greek practice · Α α',{exact:true}).count(),0);
 passed('Greek words and letters can be kept and removed from a separate private practice list');
 // Ready-to-wear outfits appear on the Outfits page without creating any second record.
 await goTab('[data-screen=wardrobe]');
 if(await page.locator('#wardrobeClear').isEnabled())await page.locator('#wardrobeClear').click();
 await page.locator('#wardrobeSuggest').click();
 await page.locator('#wardrobeOutfitName').fill('Synthetic tomorrow outfit');
 await page.locator('#wardrobeTomorrow').click();await page.locator('#wardrobeSaveOutfit').click();
 const tomorrowOutfit=page.locator('#wardrobeUpcomingList article').filter({hasText:'Synthetic tomorrow outfit'});
 assert.ok(await tomorrowOutfit.isVisible());assert.ok(await tomorrowOutfit.getByText('Tomorrow',{exact:true}).isVisible());
 assert.ok(await tomorrowOutfit.locator('.wardrobe-tile-media').count()>0);
 const outfits=await page.evaluate(()=>Object.values(JSON.parse(localStorage.getItem('kathy_food_planning_v1')).notes));
 assert.equal(outfits.filter(n=>n.title==='Synthetic tomorrow outfit'&&n.wardrobe?.kind==='outfit').length,1);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 passed('Tomorrow outfit shows photos at the top, stored once, and fits on mobile');
 // File an existing Thought into Waiting for without duplicating or losing the original.
 await goTab('[data-note-view=all]');
 await legacyThought('Synthetic chase original Thought');
 await goTab('[data-screen=wishlist]');
 const chase=page.locator('#noteList .note-inline-card').filter({hasText:'Synthetic chase original Thought'});
 // Open and cancel to verify no filing takes place without an explicit save.
 assert.ok(!(await chase.locator('[data-note-destination=waiting-for]').isVisible()));
 await chase.getByRole('button',{name:'Open and file note: Synthetic chase original Thought'}).click();
 assert.ok(await page.locator('#noteLines textarea').isVisible());
 await page.locator('#noteEditor [data-note-destination=waiting-for]').click();
 assert.equal(await page.locator('#waitingTitle').inputValue(),'Synthetic chase original Thought');
 await page.locator('#waitingCancel').click();assert.ok(await chase.isVisible());
 const originalThought=await page.evaluate(()=>Object.entries(JSON.parse(localStorage.getItem('kathy_food_planning_v1')).notes).find(([,n])=>n.lines[0]?.text==='Synthetic chase original Thought'));
 await page.locator('#startInboxReview').click();
 await page.locator('#noteSearch').fill('Synthetic chase original Thought');
 await chase.locator('.legacy-note-actions > summary').click();
 assert.ok(await chase.locator('[data-note-destination=waiting-for]').isVisible());
 assert.ok(!(await chase.locator('[data-note-destination=backburner]').isVisible()));
 await chase.locator('[data-note-destination=waiting-for]').click();
 await page.locator('#waitingTitle').fill('Synthetic chase name');
 await page.locator('#waitingPerson').fill('Sample Client');
 await page.locator('#waitingDate').fill('2025-01-01');
 await page.locator('#waitingDetails').fill('Synthetic chase detail');
 await page.locator('#waitingForm button[type=submit]').click();
 const chaseCard=page.locator('#waitingList article').filter({hasText:'Synthetic chase name'});
 assert.ok(await chaseCard.isVisible());
 await chaseCard.getByText('Original Thought',{exact:true}).click();
 assert.ok(await chaseCard.getByText('Synthetic chase original Thought',{exact:true}).isVisible());
 const moved=await page.evaluate(id=>JSON.parse(localStorage.getItem('kathy_food_planning_v1')).notes[id],originalThought[0]);
 assert.deepEqual(moved.lines,originalThought[1].lines);assert.equal(moved.title,originalThought[1].title);assert.equal(moved.filed,true);
 await goTab('[data-screen=wishlist]');assert.equal(await chase.count(),0);
 await goTab('[data-note-view=all]');if(await page.locator('#filedNotesLibrary').getAttribute('open')===null)await page.locator('#filedNotesLibrary > summary').click();
 assert.ok(await page.locator('#filedNotesList summary').filter({hasText:/^Synthetic chase original Thought$/}).isVisible());
 await page.locator('#findAll').fill('Synthetic chase original Thought');
 const chaseResult=page.locator('#findResults button').filter({hasText:'Synthetic chase name'});
 assert.equal(await chaseResult.count(),1);await chaseResult.click();assert.ok(await chaseCard.isVisible());
 await chaseCard.getByRole('button',{name:'Return to Inbox',exact:true}).click();
 await goTab('[data-screen=wishlist]');assert.ok(await chase.isVisible());
 const restoredThought=await page.evaluate(id=>JSON.parse(localStorage.getItem('kathy_food_planning_v1')).notes[id],originalThought[0]);
 assert.deepEqual(restoredThought.lines,originalThought[1].lines);assert.equal(restoredThought.filed,false);
 passed('An Inbox Thought can be cancelled, filed into Waiting for, found, and returned without copying or changing its original content');
 // Search can also locate a normal filed note, with no reliance on the current Inbox filter.
 await goTab('[data-note-view=all]');
 await legacyThought('Synthetic searchable filed thought');
 await goTab('[data-screen=wishlist]');
 const filedRow=page.locator('#noteList .note-inline-card').filter({hasText:'Synthetic searchable filed thought'});
 await filedRow.locator('.legacy-note-actions > summary').click();
 await filedRow.getByRole('button',{name:'Done',exact:true}).click();
 await page.locator('#findAll').fill('Synthetic searchable filed thought');
 const filedHit=page.locator('#findResults button').filter({has:page.locator('small').filter({hasText:/^Filed note$/})});
 assert.equal(await filedHit.count(),1);
 await filedHit.click();
 const filedOriginal=page.locator('#filedNotesList details').filter({hasText:'Synthetic searchable filed thought'});
 assert.ok(await filedOriginal.isVisible());assert.equal(await filedOriginal.getAttribute('open'),'');
 passed('Global search opens the exact ordinary filed Thought in All notes');
 // Typed Greek is a local lookup, independent of the microphone.
 await goTab('[data-screen=greek]');
 await page.locator('#greekLookupPanel > summary').click();
 await page.evaluate(()=>{window.TextDetector=class {async detect(){return [{rawValue:'πατάτες'}]}}});
 await page.locator('#greekPhotoInput').setInputFiles({name:'synthetic-sign.png',mimeType:'image/png',buffer:photo});
 await waitForSaved(()=>document.getElementById('greekLookupMeaning').textContent==='Potatoes');
 assert.ok(await page.locator('#greekPhotoPreview').isVisible());
 await page.locator('#greekPhotoRemove').click();
 assert.ok(!(await page.locator('#greekPhotoPreview').isVisible()));
 await page.evaluate(()=>{delete window.TextDetector;window.TinyGreekOCR=undefined});
 await page.locator('#greekPhotoInput').setInputFiles({name:'synthetic-sign.png',mimeType:'image/png',buffer:photo});
 await page.locator('#greekPhotoStatus').filter({hasText:'Type or copy'}).waitFor();
 assert.match(await page.locator('#greekPhotoStatus').textContent(),/Type or copy/);
 await page.locator('#greekPhotoRemove').click();
 passed('Greek photo lookup uses supported on-device recognition or offers manual entry, with private preview removal');
 await page.locator('#greekLookupInput').fill('ΠΑΤΑΤΕΣ');
 await page.locator('#greekLookupForm button[type=submit]').click();
 assert.equal(await page.locator('#greekLookupMeaning').innerText(),'Potatoes');
 await page.locator('#greekLookupSave').click();
 assert.ok(await page.locator('#greekLookupSave').isDisabled());
 await page.locator('#greekLookupInput').fill('άγνωστη');
 await page.locator('#greekLookupForm button[type=submit]').click();
 assert.match(await page.locator('#greekLookupMeaning').innerText(),/Not in Tiny’s current word list/);
 await goTab('[data-note-view=all]');
 assert.ok(await page.locator('#personalNotesList').getByText('Greek · ΠΑΤΑΤΕΣ',{exact:true}).isVisible());
 await goTab('[data-screen=greek]');
 const beforeGreekDraft=await page.evaluate(()=>JSON.stringify(notesFoodActions.read('notes')));
 await page.locator('#greekPracticeNote').click();
 const greekHeading=await page.locator('#simpleNoteText').inputValue();
 assert.match(greekHeading,/^Greek · .*\n\n$/);
 await page.locator('#simpleNoteClose').click();
 assert.equal(await page.evaluate(()=>JSON.stringify(notesFoodActions.read('notes'))),beforeGreekDraft);
 await goTab('[data-screen=greek]');await page.locator('#greekPracticeNote').click();
 await page.locator('#simpleNoteText').fill('Synthetic Greek practice note\nπατάτες');
 await page.locator('#simpleNoteComposer [data-simple-file=reference]').click();
 await page.locator('#simpleNoteClose').click();
 await goTab('[data-note-view=all]');
 await page.locator('#personalNotesList').getByText('Synthetic Greek practice note',{exact:true}).click();
 assert.equal(await page.locator('#simpleNoteText').inputValue(),'Synthetic Greek practice note\nπατάτες');
 await page.locator('#simpleNoteClose').click();
 passed('Typed Greek lookup is unchanged; practice notes use the shared editor without saving an empty prefilled note');
 // Direct follow-up from a pending assistant suggestion, with cancel preserving pending state.
 await goTab('[data-screen=assistant-review]');
 if(await page.locator('#assistantIntake').getAttribute('open')===null)await page.locator('#assistantIntake > summary').click();
 await page.locator('#assistantSource').selectOption('WhatsApp');
 await page.locator('#assistantSender').fill('Sample Contractor');
 await page.locator('#assistantTitle').fill('Synthetic awaiting quote');
 await page.locator('#assistantText').fill('Waiting for a response about the quote.');
 await page.locator('#assistantAdd').click();
 assert.equal(await page.locator('#assistantItemTitle').innerText(),'Synthetic awaiting quote');
 assert.match(await page.locator('#assistantSuggestion').innerText(),/Possible follow-up/);
 const pendingFollowup=await page.evaluate(()=>Object.entries(JSON.parse(localStorage.getItem('kathy_food_planning_v1')).notes).find(([,n])=>n.title==='Synthetic awaiting quote'));
 await page.locator('#assistantWaiting').click();
 assert.equal(await page.locator('#waitingTitle').inputValue(),'Synthetic awaiting quote');
 assert.equal(await page.locator('#waitingPerson').inputValue(),'Sample Contractor');
 await page.locator('#waitingCancel').click();
 assert.equal(await page.locator('#assistantItemTitle').innerText(),'Synthetic awaiting quote');
 const stillPending=await page.evaluate(id=>JSON.parse(localStorage.getItem('kathy_food_planning_v1')).notes[id],pendingFollowup[0]);
 assert.equal(stillPending.assistantReview.state,'pending');
 await page.locator('#assistantWaiting').click();
 await page.locator('#waitingTitle').fill('Chase synthetic quote');
 await page.locator('#waitingForm button[type=submit]').click();
 const assistantFollowup=page.locator('#waitingList article').filter({hasText:'Chase synthetic quote'});
 assert.ok(await assistantFollowup.isVisible());
 await assistantFollowup.getByText('Original information',{exact:true}).click();
 assert.match(await assistantFollowup.locator('.waiting-original').innerText(),/Waiting for a response about the quote/);
 const acceptedFollowup=await page.evaluate(id=>JSON.parse(localStorage.getItem('kathy_food_planning_v1')).notes[id],pendingFollowup[0]);
 assert.equal(acceptedFollowup.assistantReview.state,'inbox');
 assert.deepEqual(acceptedFollowup.lines,pendingFollowup[1].lines);
 assert.equal(acceptedFollowup.waitingFor.title,'Chase synthetic quote');
 await goTab('[data-screen=assistant-review]');
 assert.notEqual(await page.locator('#assistantItemTitle').innerText(),'Synthetic awaiting quote');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 passed('Assistant suggestion can be cancelled or made into a follow-up with original source and content intact');
 // Named audiobook entry, search, and reopening the same record.
 await goTab('[data-screen=literary]');
 await page.locator('#literaryTitle').fill('Synthetic audiobook memoir');
 await page.locator('#literaryAudio').click();
 const memoirHeading='Reading · Audiobook · Synthetic audiobook memoir';
 assert.equal(await page.locator('#simpleNoteText').inputValue(),memoirHeading+'\n\n');
 await page.locator('#simpleNoteText').fill(memoirHeading+'\n\nAt chapter 3');
 await page.locator('#simpleNoteComposer [data-simple-file=reference]').click();
 await page.locator('#simpleNoteClose').click();
 await goTab('[data-screen=literary]');
 assert.match(await page.locator('#literaryResumeReading').innerText(),/Synthetic audiobook memoir/);
 await page.locator('#literaryResumeReading').click();
 assert.equal(await page.locator('#simpleNoteText').inputValue(),memoirHeading+'\n\nAt chapter 3');
 await page.locator('#simpleNoteText').fill(memoirHeading+'\n\nAt chapter 4');
 await waitForSaved(title=>Object.values(notesFoodActions.read('notes')).some(n=>n.title===title&&n.lines[0].text.endsWith('At chapter 4')),memoirHeading);
 assert.ok(await page.locator('#simpleNoteComposer').isVisible());
 await page.locator('#simpleNoteClose').click();
 assert.ok(await page.locator('#literary').isVisible());
 await goTab('[data-screen=literary]');
 await page.locator('#literaryFilter').selectOption('audio');
 await page.locator('#literarySearch').fill('chapter 4');
 assert.equal(await page.locator('#literaryHistory button').count(),1);
 const readingRecords=await page.evaluate(()=>Object.values(JSON.parse(localStorage.getItem('kathy_food_planning_v1')).notes).filter(n=>n.title==='Reading · Audiobook · Synthetic audiobook memoir'));
 assert.equal(readingRecords.length,1);assert.equal(readingRecords[0].lines[0].text,memoirHeading+'\n\nAt chapter 4');
 // Writing includes notes categorised Writing even when not named with the default prefix.
 await goTab('[data-note-view=writing]');
 assert.ok(!(await page.locator('#newVoiceNote').isVisible()));
 await legacyNewNote('Writing · ');
 await page.locator('#bankNoteTitle').fill('Synthetic short story');
 await page.locator('#noteLines textarea').fill('My own first paragraph.');
 assert.ok(!(await page.locator('#noteVoiceControls').isVisible()));
 await page.locator('#saveClose').click();
 await goTab('[data-screen=literary]');
 assert.match(await page.locator('#literaryResumeWriting').innerText(),/Synthetic short story/);
 await page.locator('#literaryResumeWriting').click();
 assert.equal(await page.locator('#noteLines textarea').inputValue(),'My own first paragraph.');
 assert.ok(!(await page.locator('#noteVoiceControls').isVisible()));
 await page.locator('#saveClose').click();
 await goTab('[data-note-view=all]');assert.ok(await page.locator('#newVoiceNote').isVisible());
 passed('Named audiobook logs reopen without duplicates, writing resumes typed-only, and ordinary notes retain voice capture');
 // Variety and low energy choices never start the clock or write a record automatically.
 await goTab('[data-screen=fitness]');
 const beforeVariety=await page.evaluate(()=>localStorage.getItem('kathy_food_planning_v1'));
 await page.locator('#fitnessActivityChoices').getByRole('button',{name:'Weights',exact:true}).click();
 await page.locator('#fitnessChange').click();
 const firstIdea=await page.locator('#fitnessActivity').inputValue();assert.notEqual(firstIdea,'Weights');
 await page.locator('#fitnessChange').click();assert.notEqual(await page.locator('#fitnessActivity').inputValue(),firstIdea);
 await page.locator('#fitnessGentle').click();
 assert.ok(['Walk','Stretch or mobility'].includes(await page.locator('#fitnessActivity').inputValue()));
 assert.equal(await page.locator('#fitnessDuration').inputValue(),'5');
 assert.equal(await page.locator('#fitnessStart').innerText(),'Start 5 mins');
 assert.equal(await page.evaluate(()=>localStorage.getItem('kathy_food_planning_v1')),beforeVariety);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 passed('Fitness suggests different logged-history activities and a gentle choice without starting or saving a session');
 // Test major section entry points and every contextual destination at phone and desktop sizes.
 const groupTabs={
   home:['waiting-for','focus','fitness','literary','greek','wardrobe','food','recipes','shopping','done','note:personal','note:brain-dump','note:writing','note:bank'],
   work:['waiting-for','focus','clients','contractors','properties','inspections','changeovers','month-end','done','note:work-reference','note:client','note:supplier'],
   inbox:['assistant-review','waiting-for','focus','note:brain-dump'],
   notes:['focus','note:personal','note:brain-dump','note:writing','note:work-reference','note:client','note:supplier','note:bank']
 };
 async function checkGroup(group){
   const root=page.locator('.tiny-primary-tabs [data-nav-root="'+group+'"]');
   await root.click();
   assert.equal(await page.locator('.tiny-tab-bar').getAttribute('data-context'),group);
   assert.equal(await root.getAttribute('aria-current'),'page');
   assert.equal(await root.getAttribute('aria-expanded'),'true');
   assert.equal(await page.locator('.tiny-primary-tabs button:not([hidden])').count(),4);
   const mainPage=group==='inbox'||group==='notes'?'wishlist':group;
   assert.ok(await page.locator('#'+mainPage).isVisible());
   if(group==='home'){assert.ok(await page.locator('#cabinetHomeToday').isVisible());assert.ok(!(await page.locator('#admin').isVisible()))}
   if(group==='work'){assert.ok(await page.locator('#focusTasks').isVisible());assert.ok(await page.locator('#focusDiary').isVisible());assert.ok(!(await page.locator('#admin').isVisible()))}
   const shown=await page.locator('.tiny-context-tabs button:not([hidden])').evaluateAll(bs=>bs.map(b=>b.dataset.noteView?'note:'+b.dataset.noteView:b.dataset.screen));
   assert.deepEqual(shown,groupTabs[group]);
   for(const target of shown){
     const isNote=target.startsWith('note:');
     const button=page.locator(isNote?'[data-note-view="'+target.slice(5)+'"]':'[data-screen="'+target+'"]');
     await button.click();
     assert.equal(await page.locator('.tiny-tab-bar').getAttribute('data-context'),group,target);
     assert.equal(await root.getAttribute('aria-expanded'),'true');
     assert.equal(await button.getAttribute('aria-current'),'page',target);
     assert.equal(await page.locator('.tiny-tab-bar [aria-current=page]').count(),1);
     assert.ok(await page.locator('#'+(isNote?'wishlist':target)).isVisible(),target);
     if(isNote)assert.equal(await page.locator('#wishlist').getAttribute('data-active-note-view'),target.slice(5));
   }
   await root.click();
   assert.ok(await page.locator('#'+mainPage).isVisible());
   assert.equal(await root.getAttribute('aria-current'),'page');
 }
 for(const viewport of [{width:1280,height:850},{width:390,height:844}]){
   await page.setViewportSize(viewport);
   for(const group of Object.keys(groupTabs))await checkGroup(group);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   await page.locator('[data-nav-root="work"]').click();
   await page.screenshot({path:'work-'+viewport.width+'-test.png',fullPage:true});
   await page.locator('[data-nav-root="home"]').click();
   await page.screenshot({path:'home-'+viewport.width+'-test.png',fullPage:true});
 }
 passed('Four main tabs and all Home, Work, Inbox and Notes child destinations work at desktop and phone widths; Home and Work return to their agendas');
 // Guided LifeFlow: only synthetic data. Existing task/food stores must survive unchanged.
 await page.locator('[data-nav-root="home"]').click();
 const lifeSavedBefore=await page.evaluate(()=>{
   const today=todayKey(), yesterday=new Date();yesterday.setDate(yesterday.getDate()-1);
   const originals=readCapturedInbox();
   const fresh=[{id:'life-sample-home',title:'Synthetic shopping',section:'home-dated',dueDate:dateKey(yesterday)},
     {id:'life-sample-work',title:'Synthetic work call',section:'work-dated',dueDate:today},
     {id:'life-sample-extra',title:'Synthetic ordinary task',section:'home-dated',dueDate:today}];
   localStorage.setItem('kathy_local_inbox',JSON.stringify([...fresh,...originals]));
   renderLocalInbox();
   publishTinyLifeAgenda(today,'connected',[{title:'Synthetic home appointment',source:'Home',start:today+'T09:00:00',end:today+'T10:00:00',allDay:false},{title:'Synthetic Mick appointment',source:"Mick's Work",start:today+'T11:00:00',end:today+'T11:30:00',allDay:false}]);
   return {local:localStorage.getItem('kathy_local_inbox'),food:localStorage.getItem('kathy_food_planning_v1')};
 });
 assert.doesNotMatch(await page.locator('#lifeContent').innerText(),/complete agenda below|open tasks due|Get your bearings/i);
 assert.doesNotMatch(await page.locator('#lifeContent').innerText(),/Synthetic home appointment|Synthetic Mick appointment/);
 assert.ok(await page.locator('#cabinetHomeToday').getByText('Synthetic shopping',{exact:true}).isVisible());
 assert.ok(await page.locator('#cabinetHomeToday').getByText('Synthetic work call',{exact:true}).isVisible());
 await page.locator('#lifeNext').click();
 assert.equal(await page.locator('#lifeContent input:checked').count(),2);
 const priority=page.locator('#lifeContent .life-priority').filter({hasText:'Synthetic shopping'});
 assert.ok(await priority.locator('input').isChecked()); // overdue first
 // Select exactly the two known example items, even if prior fixtures contain another priority.
 const unwanted=page.locator('#lifeContent .life-priority').filter({hasNotText:/Synthetic shopping|Synthetic work call/}).locator('input:checked');
 for(let attempts=0;await unwanted.count()&&attempts<2;attempts++)await unwanted.first().click();
 assert.equal(await unwanted.count(),0);
 if(!(await priority.locator('input').isChecked()))await priority.locator('input').click();
 const workChoice=page.locator('#lifeContent .life-priority').filter({hasText:'Synthetic work call'});
 if(!(await workChoice.isVisible()))await page.locator('#lifeContent summary').click();
 if(!(await workChoice.locator('input').isChecked()))await workChoice.locator('input').click();
 assert.ok(await priority.locator('input').isChecked());assert.ok(await workChoice.locator('input').isChecked());
 await page.locator('#lifeNext').click();assert.equal(await page.locator('#lifeProgress').innerText(),'A little time for you');assert.ok(await page.locator('.life-enjoyable').getByRole('button',{name:'Greek',exact:true}).isVisible());assert.ok(await page.locator('.life-calm').getByRole('button',{name:'Brain dump',exact:true}).isVisible());
 await page.locator('#lifePass').click();assert.match(await page.locator('#lifeProgress').innerText(),/Fit priorities/);
 await page.getByLabel('Finish by time for Synthetic shopping').fill('00:00');
 assert.match(await page.locator('#lifeReminder').innerText(),/Synthetic shopping/);
 assert.doesNotMatch(await page.locator('#lifeReminder').innerText(),/Synthetic ordinary task/);
 await page.locator('#lifeNext').click();assert.match(await page.locator('#lifeProgress').innerText(),/Clear your head/);
 await page.locator('#lifeRescue').click();
 await page.locator('#guideBreather').click();assert.match(await page.locator('#guideSuggestion').innerText(),/okay to stop/);
 await page.locator('#guideTen').click();assert.match(await page.locator('#guideSuggestion').innerText(),/Synthetic shopping/);
 await page.locator('#lifeFocusReplan').click();assert.match(await page.locator('#lifeProgress').innerText(),/Fit priorities/);
 await page.evaluate(()=>publishTinyLifeAgenda(todayKey(),'connected',[{title:'Changed appointment',source:'Home',start:todayKey()+'T13:00:00',end:todayKey()+'T14:00:00',allDay:false}]));
 await page.locator('#lifeReplan').click();assert.match(await page.locator('#lifeContent').innerText(),/calendar has changed/);
 await page.locator('#lifePause').click();assert.equal(await page.locator('#lifePause').innerText(),'Resume');
 await page.reload();await page.waitForSelector('html.tiny-dopamine');
 assert.equal(await page.locator('#lifePause').innerText(),'Resume');
 await page.locator('#lifePause').click();assert.match(await page.locator('#lifeProgress').innerText(),/Fit priorities/);
 await page.locator('#lifeEvening').click();assert.match(await page.locator('#lifeContent').innerText(),/Tomorrow’s outfit/);
 await page.locator('#lifeNext').click();assert.match(await page.locator('#lifeProgress').innerText(),/Day closed/);
 const lifeSavedAfter=await page.evaluate(()=>({local:localStorage.getItem('kathy_local_inbox'),food:localStorage.getItem('kathy_food_planning_v1')}));
 assert.deepEqual(lifeSavedAfter,lifeSavedBefore);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 passed('Welcome task agenda includes work and personal once; LifeFlow avoids a second appointment list, confirms two priorities and guides without changing records');
 // The visible Personal rename leaves existing storage and calendar source names intact.
 await page.locator('[data-nav-root="home"]').click();
 assert.equal(await page.locator('[data-nav-root="home"]').innerText(),'Personal');
 assert.equal(await page.locator('#tinyContextTabs').getAttribute('aria-label'),'Personal sections');
 const taskFixture=await page.evaluate(()=>{
   const day=todayKey(), items=readCapturedInbox();
   const extra=[{id:'personal-undated-sample',title:'Synthetic undated personal',section:'home-tasks'},
     {id:'work-undated-sample',title:'Synthetic undated work',section:'work-undated'},
     {id:'personal-dated-sample',title:'Synthetic dated personal',section:'home-dated',dueDate:day},
     {id:'work-dated-sample',title:'Synthetic dated work',section:'work-dated',dueDate:day},{id:'work-earlier-sample',title:'Synthetic earlier work',section:'work-dated',dueDate:'2020-01-01'}];
   const data=JSON.stringify([...extra,...items]);localStorage.setItem('kathy_local_inbox',data);renderLocalInbox();return data;
 });
 await page.locator('#toolbarTasks').click();
 assert.ok(await page.locator('#all-tasks').isVisible());
 for(const [pageId,expected,excluded] of [
   ['undated-home-tasks','Synthetic undated personal','Synthetic dated personal'],
   ['all-home-tasks','Synthetic dated personal','Synthetic undated personal'],
   ['undated-work-tasks','Synthetic undated work','Synthetic dated work'],
   ['all-work-tasks','Synthetic dated work','Synthetic undated work']
 ]){
   const section=page.locator('#'+pageId);
   assert.ok(await section.getByText(expected,{exact:true}).isVisible(),pageId);
   assert.equal(await section.getByText(excluded,{exact:true}).count(),0);
   if(pageId.startsWith('all-')){
     const date=section.locator('.tinyRow').filter({has:page.getByText(expected,{exact:true})}).locator('time');
     assert.ok(await date.isVisible());
     assert.equal(await date.evaluate(node=>getComputedStyle(node).whiteSpace),'nowrap');
     assert.ok(await date.evaluate(node=>node.scrollWidth<=node.clientWidth+2));
   }
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),pageId);
 }
 assert.equal(await page.locator('#cabinetWorkTaskPanel').evaluate(n=>n.compareDocumentPosition(document.getElementById('cabinetHomeTaskPanel'))&Node.DOCUMENT_POSITION_FOLLOWING),4);
 const workRows=await page.locator('#datedWorkTasks .tinyInfo strong').allTextContents();
 assert.ok(workRows.indexOf('Synthetic earlier work')<workRows.indexOf('Synthetic dated work'));
 assert.equal(await page.locator('#all-tasks').getByText('Synthetic dated work',{exact:true}).count(),1);
 assert.equal(await page.evaluate(()=>localStorage.getItem('kathy_local_inbox')),taskFixture);
 passed('One Tasks page shows Work then Personal, dated and undated tasks once; phone dates stay on one line');
 // Global search must find a task even when the Tasks screen filters it out.
 await page.locator('#hqTaskFilter').selectOption('work');
 await page.locator('#cabinetTaskSearch').fill('Synthetic earlier work');
 assert.equal(await page.locator('#cabinetHomeTaskPanel').isVisible(),false);
 await page.locator('#findAll').fill('Synthetic undated personal');
 const personalHit=page.locator('#findResults button').filter({hasText:'Synthetic undated personal'});
 assert.equal(await personalHit.count(),1);
 await personalHit.click();
 assert.equal(await page.locator('#hqTaskFilter').inputValue(),'all');
 assert.equal(await page.locator('#cabinetTaskSearch').inputValue(),'');
 const foundTask=page.locator('#undated-home-tasks .tinyRow').filter({hasText:'Synthetic undated personal'});
 assert.ok(await foundTask.isVisible());
 assert.ok(await foundTask.evaluate(row=>row.classList.contains('foundEntry')));
 assert.equal(await page.evaluate(()=>localStorage.getItem('kathy_local_inbox')),taskFixture);
 passed('Global search finds a filtered-out task, opens the correct record and resets the task filters without changing saved data');

 // Existing tasks: one title tap, all fields, optional diary, explicit save and text-only dictation.
 await page.locator('#toolbarTasks').click();
 const legacyTask=page.locator('#undated-work-tasks .tinyRow').filter({hasText:'Synthetic undated work'});
 assert.equal(await legacyTask.locator('.inbox-actions button:visible').count(),1);
 await legacyTask.getByRole('button',{name:'Edit task: Synthetic undated work'}).click();
 const taskDialog=page.locator('#taskEditDialog');
 assert.ok(await taskDialog.isVisible());
 for(const id of ['taskEditTitle','taskEditDetails','taskEditDate'])assert.ok(await taskDialog.locator('#'+id).isVisible());
 assert.equal(await taskDialog.locator('#taskEditSave').isVisible(),false);
 assert.equal(await taskDialog.locator('#taskEditCalendar details').getAttribute('open'),null);
 assert.equal(await taskDialog.locator('#taskEditCalendar .task-month-grid button').count(),0);
 await taskDialog.locator('[data-task-edit-date=tomorrow]').click();
 const tomorrowKey=await page.evaluate(()=>{const d=new Date();d.setDate(d.getDate()+1);return dateKey(d)});
 assert.equal(await taskDialog.locator('#taskEditDate').inputValue(),tomorrowKey);
 assert.ok(await taskDialog.locator('#taskEditSave').isVisible());
 await taskDialog.locator('[data-task-edit-date=none]').click();
 assert.equal(await taskDialog.locator('#taskEditSave').isVisible(),false);
 // Unsupported microphone is a clear fallback, not an error or a paid service.
 await page.evaluate(()=>{window.SpeechRecognition=undefined;window.webkitSpeechRecognition=undefined});
 await taskDialog.locator('#taskEditDictate').click();
 assert.match(await taskDialog.locator('#taskEditStatus').innerText(),/keyboard microphone/);
 await page.evaluate(()=>{window.SpeechRecognition=class {
   start(){window.__taskVoice=this;}
   abort(){this.aborted=true;}
   result(text){this.onresult?.({resultIndex:0,results:[{isFinal:true,0:{transcript:text}}]})}
 }});
 await taskDialog.locator('#taskEditDictate').click();
 await page.evaluate(()=>window.__taskVoice.result('Synthetic task voice details'));
 assert.equal(await taskDialog.locator('#taskEditDetails').inputValue(),'Synthetic task voice details');
 assert.equal(await page.evaluate(()=>readCapturedInbox().find(t=>t.id==='work-undated-sample').note),undefined);
 await taskDialog.locator('#taskEditCancel').click();
 assert.equal(await page.evaluate(()=>window.__taskVoice.aborted),true);
 assert.equal(await page.evaluate(()=>readCapturedInbox().find(t=>t.id==='work-undated-sample').note),undefined);
 await legacyTask.getByRole('button',{name:'Edit task: Synthetic undated work'}).click();
 await taskDialog.locator('#taskEditDictate').click();
 await page.evaluate(()=>window.__taskVoice.result('Synthetic saved voice detail'));
 await taskDialog.locator('#taskEditDictate').click();
 await taskDialog.locator('#taskEditDate').fill('2027-01-15');
 await taskDialog.locator('#taskEditCalendar summary').click();
 await taskDialog.locator('#taskEditCalendar .task-month-grid button').first().waitFor({state:'visible'});
 await taskDialog.locator('#taskEditCalendar summary').click();
 await taskDialog.locator('#taskEditSave').click();
 assert.equal(await taskDialog.isVisible(),false);
 const editedLegacy=await page.evaluate(()=>readCapturedInbox().filter(t=>t.id==='work-undated-sample'));
 assert.equal(editedLegacy.length,1);assert.equal(editedLegacy[0].section,'work-dated');assert.equal(editedLegacy[0].dueDate,'2027-01-15');
 assert.equal(editedLegacy[0].note,'Synthetic saved voice detail');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 passed('Existing task title opens one editor; optional quick dates, lazy diary and text-only dictation save only on choice');
 // Unified capture is staged alongside legacy paths until all destinations are ready.
 await goTab('[data-note-view=all]');
 const simple=page.locator('#simpleNoteComposer'),simpleBody=page.locator('#simpleNoteText');
 const newSimple=async text=>{await page.locator('#simpleNewNote').click();assert.ok(await simple.isVisible());await simpleBody.fill(text);};
 const fileSimple=dest=>simple.locator('[data-simple-file="'+dest+'"]').click();
 const simpleRecords=()=>page.evaluate(()=>Object.entries(notesFoodActions.read('notes')).filter(([,n])=>n.simpleCapture));
 await newSimple('Synthetic note task\nDetails stay with the task');
 assert.ok(await simple.locator('#simpleNoteDate').isVisible());
 assert.ok(await simple.locator('#simpleNoteClose').isVisible());
 await fileSimple('work-task');
 let records=await simpleRecords(),taskNote=records.find(([,n])=>n.title==='Synthetic note task');
 assert.equal(taskNote[1].filed,true);
 let linked=await page.evaluate(id=>readCapturedInbox().filter(t=>t.id==='note-task:'+id),taskNote[0]);
 assert.equal(linked.length,1);assert.equal(linked[0].section,'work-undated');assert.match(linked[0].note,/Details stay/);
 await page.locator('#simpleNoteClose').click();
 await page.locator('#filedNotesLibrary').evaluate(node=>node.open=true);
 await page.locator('#filedNotesList').getByRole('button',{name:'Synthetic note task',exact:true}).click();
 assert.ok(await simple.locator('#simpleNoteClose').isVisible());
 await simpleBody.fill('Synthetic note task edited\nDetails retained');
 await simple.locator('#simpleNoteDate').fill('2027-01-12');
 assert.ok(await simple.locator('#simpleNoteClose').isVisible());
 await waitForSaved(id=>readCapturedInbox().some(t=>t.id==='note-task:'+id&&t.dueDate==='2027-01-12'&&t.note.includes('Details retained')),taskNote[0]);
 assert.ok(await simple.isVisible());
 linked=await page.evaluate(id=>readCapturedInbox().filter(t=>t.id==='note-task:'+id),taskNote[0]);
 assert.equal(linked.length,1);assert.equal(linked[0].section,'work-dated');assert.equal(linked[0].dueDate,'2027-01-12');assert.match(linked[0].note,/Details retained/);
 await page.locator('#simpleNoteClose').click();
 // Editing from the task list must retain the same note, task identity and return path.
 await page.locator('#toolbarTasks').click();
 await page.locator('#all-work-tasks .tinyRow').filter({hasText:'Synthetic note task edited'}).getByRole('button',{name:'Edit task: Synthetic note task edited'}).click();
 assert.ok(await simple.isVisible());
 assert.equal(await simpleBody.inputValue(),'Synthetic note task edited\nDetails retained');
 assert.equal(await simple.locator('#simpleNoteDate').inputValue(),'2027-01-12');
 await simpleBody.fill('Synthetic note task edited\nDetails retained\nExtra task-list detail');
 await simple.locator('#simpleNoteClose').click();
 assert.ok(await page.locator('#all-work-tasks').isVisible());
 const linkedPair=await page.evaluate(id=>({task:readCapturedInbox().filter(t=>t.id==='note-task:'+id),note:notesFoodActions.read('notes')[id]}),taskNote[0]);
 assert.equal(linkedPair.task.length,1);assert.equal(linkedPair.task[0].note,linkedPair.note.lines[0].text);
 assert.match(linkedPair.note.lines[0].text,/Extra task-list detail/);
 await goTab('[data-note-view=all]');
 await newSimple('Synthetic personal task');await fileSimple('personal-task');
 records=await simpleRecords();
 const personalId=records.find(([,n])=>n.title==='Synthetic personal task')[0];
 assert.equal(await page.evaluate(id=>readCapturedInbox().find(t=>t.id==='note-task:'+id).section,personalId),'home-tasks');
 await page.locator('#simpleNoteClose').click();
 passed('Unified notes file dated and undated tasks; direct editing updates the same stable task without duplication');
 await newSimple('Synthetic brain bank thought\nKeep this safe');
 await simple.locator('#simpleNoteBullets').click();
 assert.match(await simpleBody.inputValue(),/^• /);
 await fileSimple('brain-bank');assert.equal(await simple.locator('#simpleNoteDate').isVisible(),false);
 await page.locator('#simpleNoteClose').click();
 await goTab('#headerBank');await page.locator('#brainBankList .note-row').filter({hasText:'Synthetic brain bank thought'}).click();
 assert.match(await simpleBody.inputValue(),/Keep this safe/);
 await page.locator('#simpleNoteClose').click();
 await newSimple('One two three four five six seven eight\nWriting paragraph');await fileSimple('writing');
 assert.equal(await simple.locator('#simpleNoteDictate').isVisible(),false);
 records=await simpleRecords();const writing=records.find(([,n])=>n.simpleCapture.destination==='writing'&&n.lines[0].text.startsWith('One two three four five six seven eight'))[1];
 assert.equal(writing.title,'One two three four five six seven');assert.match(writing.writingDate,/^\d{4}-\d{2}-\d{2}$/);
 await page.locator('#simpleNoteClose').click();
 await newSimple('Synthetic reference');await fileSimple('reference');await simple.locator('#simpleNoteScope').selectOption('work');
 await page.locator('#simpleNoteClose').click();
 for(const [dest,id,text] of [['client-note','client-sample','Synthetic unified client note'],['contractor-note','supplier-sample','Synthetic unified contractor note']]){
   await newSimple(text);await fileSimple(dest);await simple.locator('#simpleNoteLink').selectOption(id);
   const found=(await simpleRecords()).find(([,n])=>n.title===text)[1];assert.equal(found.relatedId,id);
   await page.locator('#simpleNoteClose').click();
 }
 assert.equal((await simpleRecords()).find(([,n])=>n.title==='Synthetic reference')[1].category,'work-reference');
 passed('Unified Brain Bank, writing, work reference, client and contractor notes file to existing records with exact text and no voice in the saved writing editor');
 await newSimple('Synthetic unfinished draft');await goTab('[data-screen=home]');await goTab('[data-note-view=all]');
 await page.locator('#personalNotesList .note-row').filter({hasText:'Synthetic unfinished draft'}).click();
 assert.equal(await simpleBody.inputValue(),'Synthetic unfinished draft');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 await page.locator('#simpleNoteClose').click();
 passed('Unfiled new note survives navigation and opens directly at phone width');
 // Use synthetic account details only. Real CRM data is never read by this check.
 const crmBefore=await page.evaluate(()=>structuredClone(notesFoodActions.read('crm')));
 await page.evaluate(()=>{
   const crm=notesFoodActions.read('crm');
   const next={...crm,clients:{...crm.clients,'field-client':{name:'Field sample client',fields:{'Client ID':'field-client','Owner Name':'Field sample client',Email:'field@example.invalid',Deposit:0,Active:false,Instructions:'Line one\nLine two',Unused:'   '}}},
     properties:{...crm.properties,'field-property':{name:'Field sample property',fields:{'Property ID':'field-property','Property Name':'Field sample property','Client ID':'client-sample',Bedrooms:2,Pool:false}},'blank-property':{name:'Blank sample property',fields:{'Property ID':'blank-property','Property Name':'Blank sample property','Client ID':'client-sample'}}},
     contractors:{...crm.contractors,'field-contractor':{name:'Field sample contractor',fields:{'Contractor ID':'field-contractor','Company Name':'Field sample contractor',Trade:'Test electrician',Insured:false}}}};
   notesFoodActions.update('crm',next,document.createElement('p'),'test fixture');
 });
 const formFor=group=>page.locator('#'+group+' .crm-account-form');
 const field=(form,name)=>form.locator('[name="'+name+'"]');
 const openAccount=async(group,id)=>{
   await goTab('[data-screen='+group+']');
   const card=page.locator('#'+group+' .crm-card[data-record="'+id+'"]');
   if(!(await card.evaluate(node=>node.open)))await card.locator(':scope > summary').click();
   await card.locator('.crm-edit-account').click();
   assert.ok(await formFor(group).isVisible());
   return formFor(group);
 };
 let accountForm=await openAccount('clients','client-sample');
 assert.equal(await field(accountForm,'Email').inputValue(),'');
 assert.equal(await field(accountForm,'Deposit').inputValue(),'');
 assert.equal(await field(accountForm,'Active').inputValue(),'');
 assert.equal(await field(accountForm,'Unused').count(),0);
 assert.equal(await field(accountForm,'Trade').count(),0);
 assert.equal(await field(accountForm,'Client ID').getAttribute('readonly'),'');
 await field(accountForm,'Email').fill('updated@example.invalid');
 await field(accountForm,'Deposit').fill('0');await field(accountForm,'Active').selectOption('false');
 await accountForm.getByRole('button',{name:'Save changes',exact:true}).click();
 let account=await page.evaluate(()=>notesFoodActions.read('crm').clients['client-sample']);
 assert.equal(account.fields['Client ID'],'client-sample');assert.equal(account.fields.Email,'updated@example.invalid');assert.equal(account.fields.Deposit,0);assert.equal(account.fields.Active,false);
 assert.equal(await page.evaluate(()=>notesFoodActions.read('crm').properties['field-property'].fields['Client ID']),'client-sample');
 assert.ok(await page.evaluate(()=>Object.values(notesFoodActions.read('notes')).some(n=>n.relatedId==='client-sample')));
 passed('Client edit reveals fields from other clients, preserves exact account identity, typed zero/false and existing property/note links');
 await page.locator('#clients .crm-directory').getByRole('button',{name:'+ Client',exact:true}).click();
 accountForm=formFor('clients');
 assert.equal(await field(accountForm,'Instructions').count(),1);assert.equal(await field(accountForm,'Unused').count(),0);
 await field(accountForm,'Owner Name').fill('New sample client');
 await field(accountForm,'Client ID').fill('Manual-C001');
 await field(accountForm,'Instructions').fill('First\nSecond');
 await accountForm.getByRole('button',{name:'Save account',exact:true}).click();
 account=await page.evaluate(()=>Object.values(notesFoodActions.read('crm').clients).find(r=>r.name==='New sample client'));
 assert.equal(account.fields.Instructions,'First\nSecond');
 accountForm=await openAccount('properties','blank-property');
 assert.equal(await field(accountForm,'Bedrooms').inputValue(),'');
 assert.equal(await field(accountForm,'Pool').inputValue(),'');
 assert.equal(await field(accountForm,'Client ID').inputValue(),'client-sample');
 await field(accountForm,'Bedrooms').fill('3');await field(accountForm,'Pool').selectOption('false');
 await accountForm.getByRole('button',{name:'Save changes',exact:true}).click();
 assert.equal(await page.evaluate(()=>notesFoodActions.read('crm').properties['blank-property'].fields.Bedrooms),3);
 await page.locator('#properties .crm-directory').getByRole('button',{name:'+ Property',exact:true}).click();
 accountForm=formFor('properties');
 assert.equal(await field(accountForm,'Bedrooms').count(),1);
 await field(accountForm,'Property Name').fill('New sample property');
 await field(accountForm,'Property ID').fill('Manual-P001');
 await field(accountForm,'Client ID').selectOption('client-sample');
 await accountForm.getByRole('button',{name:'Save account',exact:true}).click();
 account=await page.evaluate(()=>Object.values(notesFoodActions.read('crm').properties).find(r=>r.name==='New sample property'));
 assert.equal(account.fields['Client ID'],'client-sample');
 passed('Client/property creation and property editing use their respective field unions; multi-line text and parent links survive');
 accountForm=await openAccount('contractors','supplier-sample');
 assert.equal(await field(accountForm,'Trade').inputValue(),'');
 assert.equal(await field(accountForm,'Insured').inputValue(),'');
 await field(accountForm,'Trade').fill('Temporary edit');
 await accountForm.getByRole('button',{name:'Cancel',exact:true}).click();
 assert.deepEqual(await page.evaluate(()=>notesFoodActions.read('crm').contractors['supplier-sample']),crmBefore.contractors['supplier-sample']);
 await page.locator('#contractors .crm-directory').getByRole('button',{name:'+ Contractor',exact:true}).click();
 accountForm=formFor('contractors');
 await field(accountForm,'Company Name').fill('New sample contractor');
 await field(accountForm,'Contractor ID').fill('Manual-T001');
 await field(accountForm,'Insured').selectOption('false');
 await accountForm.getByRole('button',{name:'Save account',exact:true}).click();
 assert.equal(await page.evaluate(()=>Object.values(notesFoodActions.read('crm').contractors).find(r=>r.name==='New sample contractor').fields.Insured),false);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 passed('Contractor forms expose the correct fields, cancellation preserves the original and the phone layout does not overflow');
 // Numbering uses a separate synthetic legacy dataset, preserving all prior test record keys.
 const expectedNumbers=await page.evaluate(()=>{
   const crm=structuredClone(notesFoodActions.read('crm')),expected={};
   for(const [group,stem,field,randomKey] of [
     ['clients','C','Client ID','CLIab12cd34'],['properties','P-','Property ID','PROab12cd34'],['contractors','T','Contractor ID','CONab12cd34']
   ]){
     let i=0;
     for(const record of Object.values(crm[group]))record.fields[field]=stem+String(++i).padStart(3,'0');
     crm[group][randomKey]={name:'Synthetic random '+group,fields:{[field]:randomKey}};
     const def=TinyCRMFields.definitions[group];crm[group][randomKey].fields[def.name]=crm[group][randomKey].name;
     if(group==='properties')crm[group][randomKey].fields['Client ID']='CLIab12cd34';
     expected[group]={randomKey,field,corrected:stem+String(i+1).padStart(3,'0'),next:stem+String(i+2).padStart(3,'0')};
   }
   notesFoodActions.update('crm',crm,document.createElement('p'),'synthetic numbering fixture');
   const notes=notesFoodActions.read('notes');
   notesFoodActions.update('notes',{...notes,'numbering-history':{title:'Synthetic account history',lines:[{text:'Keep linked',style:'text',checked:false}],pinned:false,edited:1,category:'client',relatedId:'CLIab12cd34',relatedName:'Synthetic random clients'}},document.createElement('p'),'synthetic history');
   return expected;
 });
 for(const group of ['clients','properties','contractors']){
   const info=expectedNumbers[group],section=page.locator('#'+group);
   await goTab('[data-screen='+group+']');
   await section.locator('.crm-review-numbers').click();
   const preview=section.locator('.crm-number-preview');
   assert.ok(await preview.getByText(info.randomKey+' → '+info.corrected,{exact:true}).isVisible());
   assert.equal(await page.evaluate(({group,info})=>notesFoodActions.read('crm')[group][info.randomKey].fields[info.field],{group,info}),info.randomKey);
   const downloadPromise=page.waitForEvent('download');
   await preview.getByRole('button',{name:'Apply number corrections',exact:true}).click();
   const download=await downloadPromise;
   assert.match(download.suggestedFilename(),/before-account-number-correction/);
   const snap=JSON.parse(readFileSync(await download.path(),'utf8'));
   assert.equal(snap.food.crm[group][info.randomKey].fields[info.field],info.randomKey);
   assert.equal(await page.evaluate(({group,info})=>notesFoodActions.read('crm')[group][info.randomKey].fields[info.field],{group,info}),info.corrected);
   assert.ok(await section.locator('.crm-card[data-record="'+info.randomKey+'"] > summary').getByText(info.corrected,{exact:false}).isVisible());
   assert.equal(await preview.isVisible(),false);
   const singular={clients:'Client',properties:'Property',contractors:'Contractor'}[group];
   await section.getByRole('button',{name:'+ '+singular,exact:true}).click();
   const form=formFor(group);
   assert.equal(await field(form,info.field).inputValue(),info.next);
   assert.equal(await field(form,info.field).getAttribute('readonly'),'');
   await field(form,{clients:'Owner Name',properties:'Property Name',contractors:'Company Name'}[group]).fill('Synthetic sequential '+group);
   if(group==='properties')await field(form,'Client ID').selectOption('CLIab12cd34');
   await form.getByRole('button',{name:'Save account',exact:true}).click();
   const created=await page.evaluate(({group,name})=>Object.entries(notesFoodActions.read('crm')[group]).find(([,r])=>r.name===name),{group,name:'Synthetic sequential '+group});
   assert.match(created[0],/^crm-/);assert.equal(created[1].fields[info.field],info.next);
   if(group==='properties')assert.equal(created[1].fields['Client ID'],'CLIab12cd34');
 }
 assert.equal(await page.evaluate(()=>notesFoodActions.read('crm').properties.PROab12cd34.fields['Client ID']),'CLIab12cd34');
 assert.equal(await page.evaluate(()=>notesFoodActions.read('notes')['numbering-history'].relatedId),'CLIab12cd34');
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('kathy_crm_number_safety_v1')).length),3);
 await goTab('[data-screen=clients]');
 const correctedCard=page.locator('#clients .crm-card[data-record="CLIab12cd34"]');
 if(!(await correctedCard.evaluate(node=>node.open)))await correctedCard.locator(':scope > summary').click();
 assert.ok(await correctedCard.getByText('Synthetic account history',{exact:true}).isVisible());
 assert.ok(await correctedCard.getByRole('button',{name:'Open Synthetic random properties',exact:true}).isVisible());
 passed('Number previews and safety backup downloads repair all three legacy formats, assign the next sequential public number and preserve permanent keys, linked notes and properties');
 // Recipe capture is separate from meal planning and keeps existing library records.
 const foodBefore=await page.evaluate(()=>({
   weeks:structuredClone(notesFoodActions.read('weeks')),shopping:structuredClone(notesFoodActions.read('shopping')),
   recipes:structuredClone(notesFoodActions.read('recipes'))
 }));
 await page.evaluate(()=>{
   notesFoodActions.update('recipes',[...notesFoodActions.read('recipes'),{id:'legacy-recipe-synthetic',title:'Synthetic older recipe',ingredients:'1 potato',method:'Boil.',source:'https://example.invalid/recipe',photo:'',restaurant:'',location:''}],document.createElement('p'),'synthetic older recipe');
 });
 await goTab('[data-note-view=all]');
 await newSimple('Stir thoroughly.\nServe.');
 await fileSimple('recipe');
 const recipeName=simple.locator('#simpleNoteRecipeTitle'),ingredientBox=simple.locator('#simpleNoteIngredients');
 assert.ok(await ingredientBox.isVisible());assert.match(await simpleBody.inputValue(),/Stir thoroughly/);
 await recipeName.fill('Synthetic simple recipe');
 await ingredientBox.fill('2 onions\n1 tbsp oil');
 await goTab('[data-nav-root=home]');await goTab('[data-note-view=all]');
 await page.locator('#personalNotesList .note-row').filter({hasText:'Synthetic simple recipe'}).click();
 assert.equal(await recipeName.inputValue(),'Synthetic simple recipe');assert.equal(await ingredientBox.inputValue(),'2 onions\n1 tbsp oil');
 assert.equal(await simpleBody.inputValue(),'Stir thoroughly.\nServe.');
 assert.equal(await page.evaluate(()=>notesFoodActions.read('recipes').filter(r=>r.title==='Synthetic simple recipe').length),0);
 await simple.locator('#simpleNoteClose').click();
 let savedRecipe=await page.evaluate(()=>notesFoodActions.read('recipes').find(r=>r.title==='Synthetic simple recipe'));
 assert.equal(savedRecipe.ingredients,'2 onions\n1 tbsp oil');assert.equal(savedRecipe.method,'Stir thoroughly.\nServe.');
 assert.match(savedRecipe.id,/^note-recipe:/);
 assert.equal(await page.evaluate(id=>notesFoodActions.read('notes')[id].filed,savedRecipe.noteId),true);
 assert.ok(!(await simple.isVisible()));
 await goTab('[data-screen=recipes]');
 await page.locator('#savedRecipeList').getByRole('button',{name:'Synthetic simple recipe',exact:true}).click();
 assert.ok(await simple.isVisible());assert.equal(await recipeName.inputValue(),'Synthetic simple recipe');
 assert.ok(await simple.locator('#simpleNoteClose').isVisible());
 await ingredientBox.fill('3 onions\n1 tbsp oil');
 await simpleBody.fill('Stir and simmer.\nServe.');
 await waitForSaved(id=>notesFoodActions.read('recipes').some(r=>r.id===id&&r.ingredients==='3 onions\n1 tbsp oil'&&r.method==='Stir and simmer.\nServe.'),savedRecipe.id);
 assert.ok(await simple.isVisible());
 const savedAgain=await page.evaluate(id=>notesFoodActions.read('recipes').filter(r=>r.id===id),savedRecipe.id);
 assert.equal(savedAgain.length,1);assert.equal(savedAgain[0].ingredients,'3 onions\n1 tbsp oil');
 assert.equal(savedAgain[0].method,'Stir and simmer.\nServe.');
 assert.ok(await simple.locator('#simpleNoteClose').isVisible());
 // A failed optimistic save must not overwrite the current source note or recipe.
 const rejection=await page.evaluate(recipe=>{
   const note=notesFoodActions.read('notes')[recipe.noteId];
   const before=JSON.stringify([notesFoodActions.read('notes'),notesFoodActions.read('recipes')]);
   const feedback=document.createElement('p');
   const ok=notesFoodActions.saveSimpleRecipe(recipe.noteId,note,undefined,note,recipe,feedback);
   return {ok,unchanged:before===JSON.stringify([notesFoodActions.read('notes'),notesFoodActions.read('recipes')]),status:feedback.textContent};
 },savedAgain[0]);
 assert.equal(rejection.ok,false);assert.equal(rejection.unchanged,true);assert.match(rejection.status,/changed elsewhere/);
 await page.locator('#simpleNoteClose').click();
 passed('Recipe notes retain drafts, file both records in one save, open directly from the Recipes tab and edit without duplicates');
 await goTab('[data-screen=recipes]');
 await page.locator('#savedRecipeNew').click();
 await recipeName.fill('Synthetic ingredients-only recipe');
 await ingredientBox.fill('1 tomato');
 await goTab('[data-nav-root=home]');await goTab('[data-note-view=all]');
 await page.locator('#personalNotesList .note-row').filter({hasText:'Synthetic ingredients-only recipe'}).click();
 assert.equal(await recipeName.inputValue(),'Synthetic ingredients-only recipe');assert.equal(await ingredientBox.inputValue(),'1 tomato');
 assert.equal(await simpleBody.inputValue(),'');
 await simple.locator('#simpleNoteClose').click();
 await goTab('[data-screen=recipes]');
 await page.locator('#savedRecipeList').getByRole('button',{name:'Synthetic older recipe',exact:true}).click();
 assert.ok(await page.locator('#foodRecipeForm').isVisible());
 assert.equal(await page.locator('#recipeSource').inputValue(),'https://example.invalid/recipe');
 assert.equal(await page.locator('#recipeIngredients').inputValue(),'1 potato');
 await page.locator('#recipeCancel').click();
 assert.deepEqual(await page.evaluate(()=>notesFoodActions.read('weeks')),foodBefore.weeks);
 assert.deepEqual(await page.evaluate(()=>notesFoodActions.read('shopping')),foodBefore.shopping);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 passed('Ingredients-only draft recovery works, older recipes retain their full editor and meal plans/shopping are unchanged');
 // Work against the fake list only; never send grocery writes to TickTick.
 const fakeTickMatch=url=>url.hostname==='127.0.0.1'&&url.pathname==='/.netlify/functions/ticktick-api';
 const fakeGroceryTitles=['2 onions','1 litre milk','2 eggs'];
 await page.route(fakeTickMatch,async route=>{
   const path=new URL(route.request().url()).searchParams.get('path');
   if(route.request().method()!=='GET')return route.abort();
   const result=path==='/project'?[{id:'synthetic-groceries',name:'Groceries'}]:path==='/project/synthetic-groceries/data'?{tasks:fakeGroceryTitles.map((title,i)=>({id:'synthetic-grocery-'+i,projectId:'synthetic-groceries',title,status:0}))}:path==='/project/inbox/data'?{tasks:[]}:null;
   if(result===null)return route.fulfill({status:401,contentType:'application/json',body:JSON.stringify({error:'Synthetic reads only'})});
   return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(result)});
 });
 const groceryBefore=await page.evaluate(()=>({weeks:structuredClone(notesFoodActions.read('weeks')),shopping:structuredClone(notesFoodActions.read('shopping')),recipes:structuredClone(notesFoodActions.read('recipes'))}));
 const stubGroceries=async()=>{
   await goTab('[data-screen=shopping]');
   await page.evaluate(()=>loadTickTick());
   await waitForSaved(()=>tickTickGroceries.status==='ready'&&tickTickGroceries.projectId==='synthetic-groceries');
 };
 await stubGroceries();
 const onionRow=page.locator('#groceriesItems li[data-grocery-key="amount::onion"]');
 assert.equal(await onionRow.locator('.grocery-name').textContent(),'2 onions');
 await page.locator('#groceriesNewNote').click();assert.ok(await simple.isVisible());
 await simpleBody.fill('Onion\nMilk');await fileSimple('groceries');
 assert.equal(await simple.locator('#simpleNoteDate').isVisible(),false);
 assert.ok(await simple.locator('#simpleNoteClose').isVisible());
 const groceryRecord=(await simpleRecords()).find(([,n])=>n.title==='Onion'&&n.simpleCapture.destination==='groceries');
 assert.ok(groceryRecord?.[1].filed);assert.equal(groceryRecord[1].lines[0].text,'Onion\nMilk');
 await simple.locator('#simpleNoteClose').click();await stubGroceries();
 assert.equal(await onionRow.locator('.grocery-name').textContent(),'3 onions');
 assert.equal(await onionRow.locator('small').textContent(),'2 from TickTick + 1 from Notes');
 assert.equal(await page.locator('#groceriesItems li[data-grocery-key="text:milk"]').locator('.grocery-name').textContent(),'Milk');
 await onionRow.getByRole('button',{name:'Edit grocery note: Onion',exact:true}).click();
 assert.equal(await simpleBody.inputValue(),'Onion\nMilk');assert.ok(await simple.locator('#simpleNoteClose').isVisible());
 await simpleBody.fill('3 onions\nMilk');assert.ok(await simple.locator('#simpleNoteClose').isVisible());
 await simple.locator('#simpleNoteClose').click();await stubGroceries();
 assert.equal(await onionRow.locator('.grocery-name').textContent(),'5 onions');
 await onionRow.locator('input').check();assert.ok(await onionRow.locator('input').isChecked());
 await onionRow.getByRole('button',{name:'Undo bought for 5 onions'}).click();assert.ok(!await onionRow.locator('input').isChecked());
 assert.equal((await simpleRecords()).filter(([id])=>id===groceryRecord[0]).length,1);
 assert.deepEqual(await page.evaluate(()=>tickTickGroceries.items),['2 onions','1 litre milk','2 eggs']);
 assert.deepEqual(await page.evaluate(()=>({weeks:notesFoodActions.read('weeks'),shopping:notesFoodActions.read('shopping'),recipes:notesFoodActions.read('recipes')})),groceryBefore);
 passed('Groceries file immediately, merge singular and plural quantities, edit the original note without duplicates, retain check/undo and leave the remote list and meal plans untouched');
 await page.unroute(fakeTickMatch);await page.evaluate(()=>loadTickTick());
 await goTab('[data-screen=home]');await goTab('[data-screen=food]');
 assert.ok(await page.locator('#saturdayMeals').isVisible());
 assert.match(await page.locator('#saturdayDate').innerText(),/Saturday/);
 await page.locator('#saturdaySearch').fill('chicken Greek');
 await page.locator('#saturdaySearchForm button').click();
 assert.equal(await page.locator('#saturdayResults .saturday-card').count(),6);
 const card=page.locator('#saturdayResults .saturday-card').first();
 await card.getByRole('button',{name:'♡ Favourite',exact:true}).click();
 assert.equal(await page.locator('#saturdayResults .saturday-card').first().getByRole('button',{name:'♥ Favourite',exact:true}).getAttribute('aria-pressed'),'true');
 await page.locator('#saturdayResults .saturday-card').first().getByRole('button',{name:'Choose meal',exact:true}).click();
 await page.locator('#saturdayResults .saturday-ingredient-review input').first().check();
 await page.locator('#saturdayResults .saturday-ingredient-review button[type=submit]').click();
 assert.ok(await page.locator('#saturdayChosen .saturday-chosen-row').isVisible());
 await goTab('[data-screen=shopping]');
 for(const id of ['shopGroceries','shopKathyMeal','shopHouse','shopWork'])assert.ok(await page.locator('#'+id).isVisible());
 assert.equal(await page.locator('#saturdayShopping .saturday-shop-row button[aria-pressed=true]').count(),1);
 await page.locator('#workList form input').fill('Synthetic work gloves');
 await page.locator('#workList form button').click();
 assert.ok(await page.locator('#workList').getByText('Synthetic work gloves',{exact:true}).isVisible());
 assert.equal(await page.locator('.tiny-tab-bar [data-screen=other-shopping]').count(),0);
 passed('Saturday search, favourite, ingredient pantry choice and unified colour-coded Shopping work');
 const previousShoppingWeek=await page.evaluate(()=>{
   const week=dateKey(startOfWeek(new Date())),date=new Date(week+'T12:00:00');date.setDate(date.getDate()-7);
   const prior=dateKey(date),shopping=notesFoodActions.read('shopping');
   if(!notesFoodActions.update('shopping',{...shopping,[prior+'/work']:'Synthetic carry-forward work',[prior+'/other']:'Synthetic carry-forward house'},document.createElement('p'),'Synthetic shopping'))throw Error('Test shopping could not be saved');
   return prior;
 });
 await goTab('[data-screen=home]');await goTab('[data-screen=shopping]');
 const carriedWork=page.locator('#workList label').filter({hasText:'Synthetic carry-forward work'});
 assert.ok(await carriedWork.isVisible());
 assert.ok(await page.locator('#shopHouse').getByText('Synthetic carry-forward house',{exact:true}).first().isVisible());
 await carriedWork.locator('input').check();
 assert.equal(await page.evaluate(week=>notesFoodActions.read('groceryChecks')[week]['tiny-'+JSON.stringify(['work','Synthetic carry-forward work',0])],previousShoppingWeek),1);
 await goTab('[data-screen=home]');await goTab('[data-screen=shopping]');
 assert.equal(await carriedWork.count(),0);
 assert.equal(await page.evaluate(week=>notesFoodActions.read('shopping')[week+'/work'],previousShoppingWeek),'Synthetic carry-forward work');
 await page.locator('#shoppingQuickItem').fill('2 apples');
 await page.locator('#shoppingQuickForm button').click();
 assert.equal(await page.locator('#groceriesItems li[data-grocery-key="amount::apple"] .grocery-name').textContent(),'2 apples');
 passed('Unbought House and Work items roll forward; checked historical data stays intact; grocery quick add merges into Shopping');
 await goTab('[data-screen=home]');await goTab('[data-screen=food]');
 await page.locator('#saturdayOwn').click();
 await page.locator('#saturdayTitle').fill('Synthetic Saturday fish');
 await page.locator('#saturdayIngredients').fill('2 fish fillets\n1 lemon');
 await page.locator('#saturdayMethod').fill('Cook the fish thoroughly and serve.');
 await page.locator('#saturdayPhoto').setInputFiles({name:'synthetic-meal.png',mimeType:'image/png',buffer:photo});
 await page.locator('#saturdayPhotoPreview').waitFor({state:'visible'});
 await page.locator('#saturdaySaveOwn').click();
 await page.locator('#saturdayOwnForm .saturday-ingredient-review input').last().check();
 assert.equal(await page.evaluate(()=>notesFoodActions.read('recipes').some(r=>r.title==='Synthetic Saturday fish')),false);
 const unfinishedMeal=await page.evaluate(()=>JSON.parse(localStorage.getItem('tiny_saturday_meal_draft_v1')));
 assert.equal(unfinishedMeal.title,'Synthetic Saturday fish');assert.ok(unfinishedMeal.photo.startsWith('data:image/jpeg;base64,'));assert.equal(unfinishedMeal.pantry.at(-1),true);
 await page.reload();await page.waitForSelector('html.tiny-dopamine');await goTab('[data-screen=food]');
 assert.equal(await page.locator('#saturdayTitle').inputValue(),'Synthetic Saturday fish');
 assert.equal(await page.locator('#saturdayIngredients').inputValue(),'2 fish fillets\n1 lemon');
 assert.equal(await page.locator('#saturdayMethod').inputValue(),'Cook the fish thoroughly and serve.');
 assert.ok(await page.locator('#saturdayPhotoPreview').isVisible());
 await page.locator('#saturdaySaveOwn').click();assert.ok(await page.locator('#saturdayOwnForm .saturday-ingredient-review input').last().isChecked());
 await page.locator('#saturdayOwnForm').getByRole('button',{name:'Add to Shopping',exact:true}).click();
 assert.equal(await page.evaluate(()=>localStorage.getItem('tiny_saturday_meal_draft_v1')),null);
 passed('Unfinished Saturday meal, original photo and checked pantry state recover after reload, without creating a recipe or shopping entry prematurely');
 const ownMeal=await page.evaluate(()=>notesFoodActions.read('recipes').find(r=>r.title==='Synthetic Saturday fish'));
 assert.equal(ownMeal.ingredients,'2 fish fillets\n1 lemon');assert.ok(ownMeal.photo.startsWith('data:image/jpeg;base64,'));
 const cookCard=page.locator('#saturdayChosen .saturday-chosen-row').filter({hasText:'Synthetic Saturday fish'});
 await cookCard.getByRole('button',{name:'Cook',exact:true}).click();
 assert.ok(await cookCard.getByText('Cook the fish thoroughly and serve.',{exact:true}).isVisible());
 await cookCard.getByRole('button',{name:'Close recipe',exact:true}).click();
 await cookCard.getByRole('button',{name:'♡ Favourite',exact:true}).click();assert.equal(await cookCard.getByRole('button',{name:'♥ Favourite',exact:true}).getAttribute('aria-pressed'),'true');
 await goTab('[data-screen=shopping]');
 assert.ok(await page.locator('#saturdayShopping').getByText('Synthetic Saturday fish',{exact:true}).isVisible());
 passed('A personal Saturday recipe stores a local photo, ingredients, instructions and the selected pantry state');


 // New capture, task shortcut and Inbox review all share one composer.
 await goTab('[data-note-view=all]');
 assert.equal(await page.locator('#noteCaptureActions button:visible').count(),2);
 assert.equal(await page.locator('#capture,#newPersonalNote').count(),0);
 await captureDraft('Synthetic review one-note pathway');
 await goTab('[data-screen=wishlist]');
 await page.locator('#noteSearch').fill('Synthetic review one-note pathway');
 const unifiedRow=page.locator('#noteList .note-inline-card').filter({hasText:'Synthetic review one-note pathway'});
 assert.equal(await unifiedRow.locator('button').count(),1);
 await page.locator('#startInboxReview').click();
 await page.locator('#noteSearch').fill('Synthetic review one-note pathway');
 await unifiedRow.getByRole('button',{name:'Open and file note: Synthetic review one-note pathway'}).click();
 assert.equal(await simpleBody.inputValue(),'Synthetic review one-note pathway');
 assert.ok(await page.locator('#skipInboxReview').isVisible());
 await fileSimple('work-task');await simple.locator('#simpleNoteClose').click();
 assert.ok(await page.locator('#skipInboxReview').isVisible());
 assert.equal(await unifiedRow.count(),0);
 assert.equal(await page.evaluate(()=>readCapturedInbox().filter(t=>t.title==='Synthetic review one-note pathway').length),1);
 // A new shared draft can still become a follow-up without a second note.
 await goTab('[data-note-view=all]');await captureDraft('Synthetic shared follow-up');
 await goTab('[data-screen=wishlist]');await page.locator('#noteSearch').fill('Synthetic shared follow-up');
 const sharedFollowup=page.locator('#noteList .note-inline-card').filter({hasText:'Synthetic shared follow-up'});
 await sharedFollowup.getByRole('button',{name:'Open and file note: Synthetic shared follow-up'}).click();
 await simple.locator('#simpleNoteDate').fill('2027-01-14');
 assert.match(await sharedFollowup.locator('.note-due').innerText(),/14 Jan 2027/);
 const sourceDraft=await page.evaluate(()=>Object.entries(notesFoodActions.read('notes')).find(([,n])=>n.title==='Synthetic shared follow-up'));
 await simple.locator('#simpleNoteMore > summary').click();await simple.locator('#simpleNoteWaiting').click();
 assert.equal(await page.locator('#waitingTitle').inputValue(),'Synthetic shared follow-up');
 assert.equal(await page.locator('#waitingDate').inputValue(),'2027-01-14');
 await page.locator('#waitingForm button[type=submit]').click();
 const sharedWaiting=page.locator('#waitingList article').filter({hasText:'Synthetic shared follow-up'});
 assert.ok(await sharedWaiting.isVisible());
 await sharedWaiting.getByRole('button',{name:'Return to Inbox',exact:true}).click();
 const restored=await page.evaluate(id=>notesFoodActions.read('notes')[id],sourceDraft[0]);
 assert.deepEqual(restored.lines,sourceDraft[1].lines);assert.equal(restored.filed,false);
 await goTab('[data-screen=wishlist]');await page.locator('#noteSearch').fill('Synthetic shared follow-up');
 await sharedFollowup.getByRole('button',{name:'Open and file note: Synthetic shared follow-up'}).click();
 assert.equal(await simpleBody.inputValue(),'Synthetic shared follow-up');
 await simple.locator('#simpleNoteClose').click();
 await page.locator('#toolbarTasks').click();
 await page.locator('#all-home-tasks [data-cabinet-new=personal-task]').click();assert.ok(await simple.isVisible());
 await simpleBody.fill('Synthetic task from unified shortcut');await fileSimple('personal-task');await simple.locator('#simpleNoteClose').click();
 assert.equal(await page.evaluate(()=>readCapturedInbox().filter(t=>t.title==='Synthetic task from unified shortcut').length),1);
 await goTab('[data-note-view=writing]');
 await page.locator('#simpleNewNote').click();assert.equal(await simple.locator('[data-simple-file=writing]').getAttribute('aria-pressed'),'true');
 assert.equal(await simple.locator('#simpleNoteDictate').isVisible(),false);
 await simpleBody.fill('Synthetic unfinished typed writing');await simple.locator('#simpleNoteClose').click();
 await goTab('[data-note-view=all]');await page.locator('#personalNotesList .note-row').filter({hasText:'Synthetic unfinished typed writing'}).click();
 assert.equal(await simple.locator('#simpleNoteDictate').isVisible(),false);await fileSimple('writing');await simple.locator('#simpleNoteClose').click();
 await goTab('[data-note-view=writing]');assert.ok(await page.locator('#personalNotesList .note-row').filter({hasText:'Synthetic unfinished typed writing'}).isVisible());
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 passed('Unified note, automatic text-only voice capture, task shortcut, one-action Inbox filing and typed writing drafts share the same editor');
 // Reusable dictation targets keep typed text, do not submit forms, and detach stale callbacks.
 assert.equal(await page.locator('#wishlist .tiny-field-dictate:visible').count(),0);
 await page.evaluate(()=>{
   window.SpeechRecognition=class {
     constructor(){window.__fieldSpeech=this;}
     start(){this.onstart?.();}
     stop(){this.onend?.();}
     abort(){this.aborted=true;this.onend?.();}
     result(text,index=0){const results=Array.from({length:index+1},()=>({isFinal:true,0:{transcript:text}}));this.onresult?.({resultIndex:index,results});}
   };
 });
 await goTab('[data-screen=waiting-for]');
 await page.locator('#waitingNew').click();
 const waitingBefore=await page.evaluate(()=>JSON.stringify(notesFoodActions.read('notes')));
 await page.locator('#waitingTitle').fill('Already typed');
 await page.getByRole('button',{name:'Dictate follow-up title',exact:true}).click();
 await page.evaluate(()=>{window.__oldFieldSpeech=window.__fieldSpeech;window.__fieldSpeech.result('spoken title');window.__fieldSpeech.result('spoken title');});
 assert.equal(await page.locator('#waitingTitle').inputValue(),'Already typed spoken title');
 await page.getByRole('button',{name:'Dictate follow-up details',exact:true}).click();
 await page.evaluate(()=>{window.__oldFieldSpeech.result('stale');window.__fieldSpeech.result('spoken detail');});
 assert.equal(await page.evaluate(()=>window.__oldFieldSpeech.aborted),true);
 assert.equal(await page.locator('#waitingDetails').inputValue(),'spoken detail');
 assert.equal(await page.locator('#waitingTitle').inputValue(),'Already typed spoken title');
 assert.equal(await page.evaluate(()=>JSON.stringify(notesFoodActions.read('notes'))),waitingBefore);
 await goTab('[data-screen=greek]');
 assert.equal(await page.evaluate(()=>window.__fieldSpeech.aborted),true);
 if(!(await page.locator('#greekLookupPanel').evaluate(node=>node.open)))await page.locator('#greekLookupPanel > summary').click();
 await page.locator('#greekLookupInput').fill('');
 await page.getByRole('button',{name:'Dictate Greek word',exact:true}).click();
 assert.equal(await page.evaluate(()=>window.__fieldSpeech.lang),'el-GR');
 await page.evaluate(()=>window.__fieldSpeech.result('πατάτες'));
 assert.equal(await page.locator('#greekLookupInput').inputValue(),'πατάτες');
 await page.locator('#greekSpeak').click();
 assert.equal(await page.locator('#greekLookupInput').inputValue(),'πατάτες');
 assert.equal(await page.locator('#greekLookupInput + .tiny-dictation-controls button').getAttribute('aria-pressed'),'false');
 await page.locator('#greekStopSpeaking').click();
 await page.evaluate(()=>{window.SpeechRecognition=undefined;window.webkitSpeechRecognition=undefined;});
 await page.getByRole('button',{name:'Dictate Greek word',exact:true}).click();
 assert.match(await page.locator('#greekLookupInput + .tiny-dictation-controls').innerText(),/keyboard/);
 passed('Field dictation preserves typed text, prevents duplicate and stale results, stops on navigation and Greek practice, uses Greek recognition and offers keyboard fallback');
 await goTab('[data-screen=clients]');
 const clientForm=page.locator('#clients .crm-account-form');
 await page.locator('#clients').getByRole('button',{name:'+ Client',exact:true}).click();
 assert.ok(await clientForm.getByRole('button',{name:'Dictate Owner Name',exact:true}).isVisible());
 assert.equal(await clientForm.getByRole('button',{name:'Dictate Client ID',exact:true}).count(),0);
 await clientForm.getByRole('button',{name:'Cancel',exact:true}).click();
 await goTab('[data-note-view=writing]');
 assert.equal(await page.locator('#wishlist .tiny-field-dictate:visible').count(),0);
 assert.equal(await page.locator('#newVoiceNote').isVisible(),false);
 assert.equal(await page.locator('#recipeIngredients + .tiny-dictation-controls,#cupboardItems + .tiny-dictation-controls,#literaryWritingTitle + .tiny-dictation-controls').count(),0);
 passed('Account names offer dictation, account numbers and My Writing do not, and meal inputs are unchanged');
 // Reading titles are voice-enabled separately from typed creative writing.
 await page.evaluate(()=>{
   window.SpeechRecognition=class{
     constructor(){window.__gapSpeech=this;}
     start(){this.onstart?.();}
     stop(){this.onend?.();}
     abort(){this.aborted=true;this.onend?.();}
     result(text){this.onresult?.({resultIndex:0,results:[{isFinal:true,0:{transcript:text}}]});}
   };
 });
 await goTab('[data-screen=literary]');
 await page.locator('#literaryTitle').fill('');
 await page.getByRole('button',{name:'Dictate book or audiobook title',exact:true}).click();
 await page.evaluate(()=>window.__gapSpeech.result('A spoken audiobook'));
 assert.equal(await page.locator('#literaryTitle').inputValue(),'A spoken audiobook');
 await page.locator('#literaryWritingTitle').fill('My typed story');
 await page.locator('#literaryWrite').click();
 assert.equal(await page.locator('#simpleNoteText').inputValue(),'My typed story\n\n');
 assert.equal(await page.locator('#simpleNoteDictate').isVisible(),false);
 assert.equal(await page.evaluate(()=>window.__gapSpeech.aborted),true);
 await page.locator('#simpleNoteClose').click();
 await goTab('[data-screen=literary]');
 assert.equal(await page.locator('#literaryTitle').inputValue(),'A spoken audiobook');
 await page.locator('#literaryAudio').click();
 assert.equal(await page.locator('#simpleNoteText').inputValue(),'Reading · Audiobook · A spoken audiobook\n\n');
 assert.ok(await page.locator('#simpleNoteDictate').isVisible());
 await page.locator('#simpleNoteClose').click();
 passed('Book and audiobook titles can be dictated without using them in typed writing or losing a reading title');

 // Older structured notes retain text, and changing their category to Writing
 // must stop the microphone and hide even the generic title control.
 await goTab('[data-note-view=all]');
 await legacyNewNote('Synthetic voice legacy note');
 await page.locator('#noteLines textarea').fill('Typed before');
 await page.locator('#startNoteVoice').click();
 await page.evaluate(()=>window.__gapSpeech.result('spoken after'));
 assert.equal(await page.locator('#noteLines textarea').inputValue(),'Typed before spoken after');
 await page.locator('#noteCategories input[value=writing]').check();
 assert.equal(await page.evaluate(()=>window.__gapSpeech.aborted),true);
 assert.equal(await page.locator('#noteVoiceControls').isVisible(),false);
 assert.equal(await page.locator('#noteEditor .tiny-field-dictate:visible').count(),0);
 assert.equal(await page.locator('#noteLines textarea').inputValue(),'Typed before spoken after');
 await page.locator('#saveClose').click();
 passed('Older structured notes support dictation, stop immediately on reclassification as Writing and keep existing text');
 // Exercise the real calendar renderer with loopback-only synthetic calendars.
 const fakeCalendarNames={'home-test':'Personal Home','work-test':"Mick's Work",'kathy-test':'Kathy Work','bookings-test':'SAP Bookings','provisional-test':'SAP Provisional bookings'};
 await page.route('**/api/google-calendar/**',route=>{
   const url=new URL(route.request().url());
   if(route.request().method()!=='GET')return route.continue();
   if(url.pathname.endsWith('/feed'))return route.fulfill({json:{calendars:Object.entries(fakeCalendarNames).map(([id,name])=>({id,name}))}});
   if(url.pathname.endsWith('/events')){
     const id=url.searchParams.get('id'),day=url.searchParams.get('first');
     const summary=id==='home-test'?'Welcome personal appointment':id==='work-test'?'Welcome Mick appointment':null;
     return route.fulfill({json:{name:fakeCalendarNames[id],events:summary?[{summary,start:{dateTime:day+'T09:00:00'},end:{dateTime:day+'T10:00:00'}}]:[]}});
   }
   return route.continue();
 });
 await page.evaluate(()=>localStorage.removeItem('tiny_lifeflow_day_v1'));
 await page.reload();await page.waitForSelector('html.tiny-dopamine');
 await page.locator('#diaryEvents').getByText('Welcome personal appointment',{exact:true}).waitFor();
 await page.locator('#diaryEvents').getByText('Welcome Mick appointment',{exact:true}).waitFor();
 for(const title of ['Welcome personal appointment','Welcome Mick appointment']){
   assert.equal(await page.locator('#home').getByText(title,{exact:true}).count(),1);
   assert.equal(await page.locator('#lifeContent').getByText(title,{exact:true}).count(),0);
 }
 await page.locator('[data-nav-root="work"]').click();
 assert.ok(await page.locator('#focusDiary').getByText('Welcome Mick appointment',{exact:true}).isVisible());
 assert.equal(await page.locator('#focusDiary').getByText('Welcome personal appointment',{exact:true}).count(),0);
 await page.unroute('**/api/google-calendar/**');
 passed('One complete welcome appointment list includes both personal and Mick calendars; Work keeps the separate work-only agenda');
 // Adding an account no longer depends on correcting historical IDs.
 await page.evaluate(()=>{
   const crm=notesFoodActions.read('crm');
   notesFoodActions.update('crm',{...crm,clients:{
     'C099':{name:'Synthetic original anchor',fields:{'Client ID':'C099','Owner Name':'Synthetic original anchor'}},
     'CLIab12cd34':{name:'Synthetic uncorrected account',fields:{'Client ID':'CLIab12cd34','Owner Name':'Synthetic uncorrected account'}}
   }},document.createElement('p'),'synthetic number gap fixture');
 });
 await goTab('[data-screen=clients]');
 await page.locator('#clients').getByRole('button',{name:'+ Client',exact:true}).click();
 const safeNew=page.locator('#clients .crm-account-form');
 assert.equal(await safeNew.locator('[name="Client ID"]').inputValue(),'C100');
 await safeNew.locator('[name="Owner Name"]').fill('Synthetic new before corrections');
 await safeNew.getByRole('button',{name:'Save account',exact:true}).click();
 const safeNumbers=await page.evaluate(()=>notesFoodActions.read('crm').clients);
 assert.equal(safeNumbers.CLIab12cd34.fields['Client ID'],'CLIab12cd34');
 assert.equal(Object.values(safeNumbers).find(r=>r.name==='Synthetic new before corrections').fields['Client ID'],'C100');
 assert.equal(await page.evaluate(()=>TinyCRMNumbers.plan('clients',notesFoodActions.read('crm').clients).changes[0].to),'C101');
 passed('New client gets the next unique sequential number even before old-number review; existing numbers and keys are untouched');
 // Client form simplification preserves exact stored optional values and relationship keys.
 await page.locator('[data-nav-root=work]').click();
 await page.evaluate(()=>{
   const crm=notesFoodActions.read('crm');
   notesFoodActions.update('crm',{...crm,clients:{
     'C010':{name:'Sample owner',fields:{'Client ID':'C010','Owner Name':'Sample owner',Status:'Active',Type:'Owner',Priority:'High',Country:'Cyprus',Language:'Greek',Email:'sample@example.invalid','Property ID':'P010','Property Name':'Original imported name'}},
     'C011':{name:'Sample second owner',fields:{'Client ID':'C011','Owner Name':'Sample second owner',Status:'Pending',Type:'Tenant'}}
   },properties:{
     'p-storage-10':{name:'Sample linked villa',fields:{'Property ID':'P010','Property Name':'Sample linked villa','Client ID':'C010'}},
     'p-storage-11':{name:'Second sample villa',fields:{'Property ID':'P011','Property Name':'Second sample villa','Client ID':'C011'}},
     'p-storage-12':{name:'Another owned villa',fields:{'Property ID':'P012','Property Name':'Another owned villa','Client ID':'C010'}}
   }},document.createElement('p'),'synthetic form fixture');
 });
 const unchanged=await page.evaluate(()=>structuredClone(notesFoodActions.read('crm')));
 let simplified=await openAccount('clients','C010');
 assert.equal(await field(simplified,'Status').evaluate(el=>el.tagName),'SELECT');
 assert.equal(await field(simplified,'Type').evaluate(el=>el.tagName),'SELECT');
 assert.equal(await field(simplified,'Status').inputValue(),'Active');
 assert.equal(await field(simplified,'Country').isVisible(),false);
 await simplified.getByText('More details (optional)',{exact:true}).click();
 for(const [key,value] of [['Country','Cyprus'],['Language','Greek'],['Priority','High']]){
   assert.ok(await field(simplified,key).isVisible());assert.equal(await field(simplified,key).inputValue(),value);
 }
 assert.match(await simplified.locator('.crm-linked-properties').innerText(),/Sample linked villa.*Another owned villa/);
 assert.equal(await field(simplified,'Property Name').inputValue(),'Original imported name');
 await simplified.getByRole('button',{name:'Save changes',exact:true}).click();
 assert.deepEqual(await page.evaluate(()=>notesFoodActions.read('crm')),unchanged);
 passed('Client form keeps optional details accessible, shows linked property names and preserves every saved value on an unchanged save');
 simplified=await openAccount('clients','C010');
 await field(simplified,'Status').selectOption('Pending');
 await field(simplified,'Type').selectOption({label:'Add another…'});
 await simplified.getByRole('textbox',{name:'New type',exact:true}).fill('Referral');
 await field(simplified,'Property ID').selectOption('p-storage-11');
 assert.equal(await field(simplified,'Property Name').inputValue(),'Second sample villa');
 assert.match(await simplified.locator('.crm-linked-properties').innerText(),/Second sample villa/);
 await simplified.getByRole('button',{name:'Save changes',exact:true}).click();
 const edited=await page.evaluate(()=>notesFoodActions.read('crm'));
 assert.equal(edited.clients.C010.fields.Status,'Pending');
 assert.equal(edited.clients.C010.fields.Type,'Referral');
 assert.equal(edited.clients.C010.fields['Property ID'],'p-storage-11');
 assert.equal(edited.clients.C010.fields['Property Name'],'Second sample villa');
 assert.equal(edited.clients.C010.fields.Country,'Cyprus');
 assert.deepEqual(edited.properties,unchanged.properties);
 await page.locator('#clients').getByRole('button',{name:'+ Client',exact:true}).click();
 simplified=formFor('clients');
 assert.equal(await field(simplified,'Client ID').inputValue(),'C012');
 assert.ok(await field(simplified,'Type').locator('option[value="Referral"]').count());
 await field(simplified,'Owner Name').fill('New optional client');
 await field(simplified,'Type').selectOption('Tenant');
 await simplified.getByRole('button',{name:'Save account',exact:true}).click();
 const createdClient=await page.evaluate(()=>Object.values(notesFoodActions.read('crm').clients).find(r=>r.name==='New optional client'));
 assert.equal(createdClient.fields.Type,'Tenant');assert.equal(createdClient.fields.Country,undefined);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 passed('Dropdowns support existing and new values, property selection fills the property name, and optional fields remain optional on new accounts');
 // New UI checks use only fake, local records.
 assert.equal(await page.locator('.tiny-tab-bar [data-screen="calendar"]').count(),0);
 assert.equal(await page.locator('.google-calendar-link').getAttribute('href'),'https://calendar.google.com/');
 await page.locator('[data-nav-root=home]').click();
 // Use a deterministic small task snapshot, without editing any task.
 await page.evaluate(()=>{
   localStorage.removeItem('tiny_lifeflow_day_v1');
   window.dispatchEvent(new StorageEvent('storage',{key:'tiny_lifeflow_day_v1'}));
   tinyLifeTaskSnapshot={day:todayKey(),items:[{id:'priority-a',title:'First example',group:'Home',due:todayKey(),priority:0},{id:'priority-b',title:'Second example',group:'Work',due:todayKey(),priority:0}]};
   document.dispatchEvent(new Event('tiny-life-tasks'));
 });
 await page.locator('#lifeNext').click();
 assert.equal(await page.locator('#lifeContent input[type=checkbox]').count(),2);
 assert.equal(await page.locator('#lifeContent input:checked').count(),0);
 await page.locator('#lifeContent input').first().check();
 assert.equal(await page.locator('#lifeContent input:checked').count(),1);
 passed('Calendar tab is removed, Google Calendar remains, and two available tasks start unselected');
 await goTab('[data-screen=greek]');
 await page.locator('#greekWords').click();
 await page.locator('#greekTopicChoices').getByRole('button',{name:'All everyday words',exact:true}).click();
 // The speech reference is captured on app load; check authored syllable cue and slow button.
 await page.locator('#greekSlow').click();
 assert.match(await page.locator('#greekSyllables').innerText(),/πα.*τά.*τες/);
 await page.locator('#greekKeepPhrase').click();
 assert.equal(await page.locator('#greekKeepPhrase').getAttribute('aria-pressed'),'true');
 if(!(await page.locator('#greekPhraseBank').evaluate(node=>node.open)))await page.locator('#greekPhraseBank > summary').click();
 assert.ok(await page.locator('#greekSavedPhrases').getByText('πατάτες',{exact:true}).isVisible());
 await page.locator('#greekRequestInput').fill('Can I pay by card?');
 await page.locator('#greekRequestForm').getByRole('button',{name:'Find phrase'}).click();
 assert.equal(await page.locator('#greekCard').innerText(),'Μπορώ να πληρώσω με κάρτα;');
 await page.locator('#greekKeepPhrase').click();
 await page.locator('#greekRequestInput').fill('Synthetic unknown phrase');
 await page.locator('#greekRequestForm').getByRole('button',{name:'Find phrase'}).click();
 assert.match(await page.locator('#greekRequestStatus').innerText(),/No translation/);
 assert.ok(await page.locator('#greekSavedPhrases').getByText('Synthetic unknown phrase',{exact:true}).isVisible());
 await page.evaluate(()=>{window.SpeechRecognition=undefined;window.webkitSpeechRecognition=undefined;});
 await page.locator('#greekSpeak').click();
 assert.ok(await page.locator('#greekManual').isVisible());
 await page.locator('#greekManualInput').fill('Μπορώ να πληρώσω με κάρτα;');
 await page.locator('#greekManualCheck').click();
 assert.match(await page.locator('#greekPracticeStatus').innerText(),/expected word/);
 passed('Greek slow cue, bank, local phrase lookup, pending request and no-microphone keyboard fallback work');
 await page.locator('[data-nav-root=work]').click();
 await page.evaluate(()=>{
   const n={title:'Synthetic existing attachment',lines:[{text:'Original note body',style:'text',checked:false}],pinned:false,edited:Date.now(),category:'personal'};
   notesFoodActions.update('notes',{...notesFoodActions.read('notes'),'attachment-fixture':n},document.createElement('p'),'test fixture');
 });
 const beforeAttach=await page.evaluate(()=>structuredClone(notesFoodActions.read('notes')['attachment-fixture']));
 const attachAccount=async(group,id)=>{
   await goTab('[data-screen='+group+']');
   const card=page.locator('#'+group+' .crm-card[data-record="'+id+'"]');
   if(!(await card.evaluate(node=>node.open)))await card.locator(':scope > summary').click();
   await card.getByText('Attach existing note',{exact:true}).click();
   await card.getByRole('combobox',{name:'Select existing note'}).selectOption('attachment-fixture');
   await card.getByRole('button',{name:'Attach note',exact:true}).click();
   assert.ok(await card.getByRole('button',{name:'Synthetic existing attachment',exact:true}).isVisible());
 };
 await attachAccount('clients','C010');await attachAccount('properties','p-storage-10');await attachAccount('contractors','supplier-sample');
 const afterAttach=await page.evaluate(()=>notesFoodActions.read('notes')['attachment-fixture']);
 assert.equal(afterAttach.category,beforeAttach.category);assert.deepEqual(afterAttach.lines,beforeAttach.lines);
 assert.equal(afterAttach.accountLinks.length,3);
 await goTab('[data-screen=properties]');
 const propertyCard=page.locator('#properties .crm-card[data-record="p-storage-10"]');
 await propertyCard.getByRole('button',{name:'+ New note',exact:true}).click();
 await page.locator('#simpleNoteText').fill('Synthetic new property note');
 await page.locator('#simpleNoteComposer [data-simple-file=reference]').click();
 await page.locator('#simpleNoteClose').click();
 assert.ok(await page.locator('#properties').isVisible());
 assert.ok(await propertyCard.getByRole('button',{name:'Synthetic new property note',exact:true}).isVisible());
 passed('One existing note attaches to all three account types without copying; new property note returns to its account');
 // A draft opened from an account must stay attached, even before a filing choice.
 await goTab('[data-screen=clients]');
 const draftClientCard=page.locator('#clients .crm-card[data-record="C010"]');
 if(!(await draftClientCard.evaluate(node=>node.open)))await draftClientCard.locator(':scope > summary').click();
 await draftClientCard.getByRole('button',{name:'+ New note',exact:true}).click();
 await page.locator('#simpleNoteText').fill('Synthetic client draft attached');
 await goTab('[data-screen=clients]');
 assert.ok(await page.locator('#clients').isVisible());
 await draftClientCard.getByRole('button',{name:'Synthetic client draft attached',exact:true}).click();
 assert.equal(await page.locator('#simpleNoteText').inputValue(),'Synthetic client draft attached');
 await page.locator('#simpleNoteComposer [data-simple-file=client-note]').click();
 await page.locator('#simpleNoteClose').click();
 assert.ok(await page.locator('#clients').isVisible());
 const savedClientNote=await page.evaluate(()=>Object.entries(notesFoodActions.read('notes')).filter(([,n])=>n.title==='Synthetic client draft attached'));
 assert.equal(savedClientNote.length,1);
 assert.ok(savedClientNote[0][1].accountLinks.some(l=>l.group==='clients'&&l.id==='C010'));
 assert.equal(savedClientNote[0][1].relatedId,'C010');
 // An account-linked task keeps its one record and opens the safe editor from History.
 await goTab('[data-screen=contractors]');
 const contractorCard=page.locator('#contractors .crm-card[data-record="supplier-sample"]');
 if(!(await contractorCard.evaluate(node=>node.open)))await contractorCard.locator(':scope > summary').click();
 await contractorCard.getByRole('button',{name:'+ New note',exact:true}).click();
 await page.locator('#simpleNoteText').fill('Synthetic contractor linked task');
 await page.locator('#simpleNoteComposer [data-simple-file=work-task]').click();
 await page.locator('#simpleNoteClose').click();
 assert.ok(await page.locator('#contractors').isVisible());
 await contractorCard.getByRole('button',{name:'Synthetic contractor linked task',exact:true}).click();
 assert.ok(await page.locator('#simpleNoteComposer').isVisible());
 assert.equal(await page.locator('#simpleNoteText').inputValue(),'Synthetic contractor linked task');
 assert.ok(await page.locator('#simpleNoteClose').isVisible());
 await page.locator('#simpleNoteText').fill('Synthetic contractor linked task revised');
 await waitForSaved(()=>Object.values(notesFoodActions.read('notes')).some(n=>n.title==='Synthetic contractor linked task revised'));
 assert.ok(await page.locator('#simpleNoteComposer').isVisible());
 await page.locator('#simpleNoteClose').click();
 assert.ok(await page.locator('#contractors').isVisible());
 const linkedAfter=await page.evaluate(()=>{
   const [id,note]=Object.entries(notesFoodActions.read('notes')).find(([,n])=>n.title==='Synthetic contractor linked task revised');
   return {note,tasks:readCapturedInbox().filter(t=>t.id==='note-task:'+id)};
 });
 assert.ok(linkedAfter.note.accountLinks.some(l=>l.group==='contractors'&&l.id==='supplier-sample'));
 assert.equal(linkedAfter.tasks.length,1);
 assert.equal(linkedAfter.tasks[0].title,'Synthetic contractor linked task revised');
 passed('Account drafts and filed task notes open directly, save only the changed original, and return to the account');
 assert.deepEqual(errors,[]);passed('No JavaScript page errors');
 await context.close();
 }finally{await browser.close();server.close()}
})().catch(err=>{console.error(err);server.close();process.exitCode=1});
