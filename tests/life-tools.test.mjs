import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import '../public/tiny-rules.js';
import {packSyncData,unpackSyncData} from '../public/sync-data.js';
const {dueOrder,splitDump,formatClock}=globalThis.TinyRules;
const load=name=>readFileSync(new URL('../public/'+name,import.meta.url),'utf8');
const markup=load('index.html'),notes=load('notes.js'),daily=load('daily-tools.js');

test('New Home start and all five requested workflows have local navigation',()=>{
  assert.equal((markup.match(/class="screen active\b/g)||[]).length,1);
  assert.match(markup,/class="screen active cabinet-dashboard" id="home"/);
  for(const id of ['dailyGuide','brainDumpDialog','startInboxReview','fitness','literary','greek']){
    assert.match(markup,new RegExp('id="'+id+'"'));
  }
  for(const id of ['fitness','literary','greek'])assert.match(markup,new RegExp('data-screen="'+id+'"'));
  assert.doesNotMatch(markup,/id="mealGuide"|id="groceryHorizon"/);
  assert.match(markup,/food.js\?v=rolling-shopping-1/);
  assert.match(markup,/data-screen="recipes"/);
});
test('Brain dump splits into independent nonempty lines without rewriting words',()=>{
  assert.deepEqual(splitDump('  Call Mick\n\nBuy bread\r\n  Work on quotes  '),['Call Mick','Buy bread','Work on quotes']);
  assert.deepEqual(splitDump('  \n  '),[]);
  assert.match(notes,/notes\[crypto\.randomUUID\(\)\]=\{\.\.\.TinySimpleNote\.record\(undefined,\{body:text,destination:'draft'\}/);
  assert.match(notes,/category:'brain-dump'/);
  assert.match(notes,/notesFoodActions\.update\('notes',notes,dumpStatus/);
});
test('Review prioritises due dates, retains every record and never mutates its input',()=>{
  const entries=[['a',{edited:2}],['b',{inboxDue:'2027-01-04',edited:4}],['c',{inboxDue:'2026-12-27',edited:8}],['d',{edited:1}],['e',{edited:9,simpleCapture:{destination:'draft',date:'2026-12-28'}}]];
  const original=structuredClone(entries);
  assert.deepEqual(dueOrder(entries,date=>date).map(([id])=>id),['c','e','b','d','a']);
  assert.deepEqual(entries,original);
  assert.match(notes,/reviewSkipped\.add\(reviewCurrent\)/);
  assert.match(notes,/drawUnfiledNotes\(available\.filter\(\(\[id\]\)=>id===reviewCurrent\)/);
});
test('Fitness clock formats ten minutes and persisted journal records use original sync format',()=>{
  assert.equal(formatClock(600),'10:00');assert.equal(formatClock(61),'01:01');assert.equal(formatClock(0),'00:00');
  const data={notes:{'personal-note:synthetic':{title:'Fitness · test',lines:[{text:'Time: 10 min',style:'text',checked:false}],edited:1,pinned:false}}};
  assert.deepEqual(unpackSyncData(packSyncData(data,[]),{}).food.notes,data.notes);
});

function localHarness(){
  const nodes=new Map();
  function node(id){
    if(!nodes.has(id))nodes.set(id,{textContent:'',hidden:true,disabled:false,value:'',selectedIndex:0,options:[1,2],setAttribute(k,v){this[k]=v},replaceChildren(...args){this.children=args},append(){},focus(){},querySelector(){return undefined}});
    return nodes.get(id);
  }
  node('fitnessActivity').value='Walk';
  const actions=[];let now=1000,timer;const stored={};
  const dates=class extends Date {static now(){return now}};
  const speech={getVoices:()=>[{lang:'el-GR'}],cancel(){},speak(a){actions.push(['speak',a.text,a.lang])}};
  const utterance=class{constructor(text){this.text=text}};
  const document={getElementById:node,createElement:()=>({className:'',textContent:'',append(){}}),addEventListener(){},querySelector(){return {click(){actions.push(['dump'])}}}};
  runInNewContext(daily,{document,window:{speechSynthesis:speech,SpeechSynthesisUtterance:utterance},SpeechSynthesisUtterance:utterance,TinyRules:globalThis.TinyRules,Intl,Date:dates,setInterval:fn=>{timer=fn;return 1},clearInterval(){timer=undefined},show:page=>actions.push(['show',page]),notesFoodActions:{read:()=>stored,update(field,next,status,message){for(const [key,value] of Object.entries(next))stored[key]=value;status.textContent=message;return true},startReview:()=>actions.push(['review']),openPersonalDraft:title=>actions.push(['draft',title]),openSimpleCapture:(_id,destination,options)=>{actions.push(['capture',destination,options.initialText,options.scope]);return true},openFoundNote:id=>actions.push(['open',id]),addPersonalRecord(title,text){actions.push(['record',title,text]);return true}}});
  return {node,actions,stored,advance(ms){now+=ms;timer?.()}};
}
test('Fitness starts only when asked, completes a ten-minute block, logs once',()=>{
  const h=localHarness();
  assert.equal(h.actions.length,0);
  h.node('fitnessStart').onclick();
  assert.equal(h.node('fitnessClock').textContent,'10:00');
  h.advance(600000);
  assert.equal(h.node('fitnessClock').textContent,'00:00');
  assert.match(h.node('fitnessStatus').textContent,/ten minutes/);
  h.node('fitnessLog').onclick();h.node('fitnessLog').onclick();
  assert.equal(h.actions.filter(x=>x[0]==='record').length,1);
  assert.match(h.actions[0][1],/Walk · 10 min/);
});
test('Literary activities open typed note drafts; Greek reveals and reads fixed practice cards',()=>{
  const h=localHarness();
  h.node('literaryAudio').onclick();
  h.node('literaryWrite').onclick();
  assert.equal(h.actions[0][1],'reference');
  assert.match(h.actions[0][2],/^Reading · Audiobook · /);
  assert.equal(h.actions[0][3],'personal');
  assert.deepEqual(h.actions[1],['capture','writing','','personal']);
  assert.equal(h.node('greekCard').textContent,'πατάτες');
  h.node('greekReveal').onclick();assert.equal(h.node('greekAnswer').hidden,false);
  h.node('greekListen').onclick();assert.deepEqual(h.actions[2],['speak','πατάτες','el-GR']);
  h.node('greekLetters').onclick();assert.equal(h.node('greekCard').textContent,'Α α');
  h.node('greekPracticeNote').onclick();
  assert.equal(h.actions[3][1],'reference');assert.match(h.actions[3][2],/^Greek · /);
  assert.equal(h.actions[3][3],'personal');
});

test('Home focus guidance starts only on request; pausing freezes and resuming completes the ten-minute block',()=>{
  const h=localHarness();
  h.node('guideTen').onclick();
  assert.equal(h.node('guideFocusStart').hidden,false);
  assert.equal(h.node('guideFocusTimer').hidden,true);
  h.node('guideFocusStart').onclick();
  assert.equal(h.node('guideFocusClock').textContent,'10:00');
  h.advance(120000);assert.equal(h.node('guideFocusClock').textContent,'08:00');
  h.node('guideFocusPause').onclick();h.advance(300000);
  assert.equal(h.node('guideFocusClock').textContent,'08:00');
  h.node('guideFocusPause').onclick();h.advance(480000);
  assert.equal(h.node('guideFocusClock').textContent,'00:00');
  assert.match(h.node('guideFocusStatus').textContent,/Ten minutes done/);
  assert.equal(h.actions.length,0);
  h.node('guideFocusAgain').onclick();assert.equal(h.node('guideFocusClock').textContent,'10:00');
  h.node('guideFocusFinish').onclick();
  assert.match(h.node('guideFocusStatus').textContent,/That counts/);
  h.node('guideFocusClose').onclick();assert.equal(h.node('guideFocusTimer').hidden,true);
});

test('Greek situations switch the vocabulary deck and keep letter practice separate',()=>{
 const h=localHarness();
 h.node('greekCategory').value='Property work';
 h.node('greekCategory').onchange();
 assert.equal(h.node('greekCard').textContent,'πόρτα');
 h.node('greekNext').onclick();assert.equal(h.node('greekCard').textContent,'κλειδί');
 h.node('greekLetters').onclick();assert.equal(h.node('greekCategoryRow').hidden,true);
 assert.equal(h.node('greekCard').textContent,'Α α');
 h.node('greekWords').onclick();assert.equal(h.node('greekCategoryRow').hidden,false);
 assert.equal(h.node('greekCard').textContent,'πόρτα');
 h.node('greekCategory').value='Shopping';h.node('greekCategory').onchange();
 assert.equal(h.node('greekCard').textContent,'πατάτες');
});

test('Five minutes is optional; pause and resume exclude interruptions, then log once',()=>{
 const h=localHarness();h.node('fitnessDuration').value='5';h.node('fitnessDuration').onchange();
 assert.equal(h.node('fitnessStart').textContent,'Start 5 mins');
 h.node('fitnessStart').onclick();assert.equal(h.node('fitnessClock').textContent,'05:00');
 h.advance(60000);h.node('fitnessPause').onclick();assert.equal(h.node('fitnessClock').textContent,'04:00');
 h.advance(360000);assert.equal(h.node('fitnessClock').textContent,'04:00');
 h.node('fitnessPause').onclick();h.advance(240000);
 assert.equal(h.node('fitnessClock').textContent,'00:00');assert.match(h.node('fitnessStatus').textContent,/Five minutes done/);
 h.node('fitnessLog').onclick();assert.match(h.actions[0][1],/5 min/);
});
test('Greek practice list is explicit, reversible, and never saves a speech transcript',()=>{
 const h=localHarness();
 h.node('greekRemember').onclick();
 const id=globalThis.TinyRules.greekPracticeId('words','πατάτες');
 assert.equal(h.stored[id].greekPractice.keep,true);
 assert.equal(h.stored[id].filed,true);
 h.node('greekNext').onclick();assert.equal(h.node('greekCard').textContent,'νερό');
 h.node('greekReview').onclick();assert.equal(h.node('greekCard').textContent,'πατάτες');
 h.node('greekRemember').onclick();assert.equal(h.stored[id].greekPractice.keep,false);
 assert.equal(h.node('greekReview').disabled,true);
 h.node('greekLetters').onclick();h.node('greekRemember').onclick();
 assert.equal(Object.keys(h.stored).length,2);assert.equal(h.stored[globalThis.TinyRules.greekPracticeId('letters','Α α')].greekPractice.keep,true);
 assert.deepEqual(structuredClone(unpackSyncData(packSyncData({notes:h.stored},[]),{}).food.notes),structuredClone(h.stored));
});

test('Typed Greek lookup matches existing vocabulary, labels partial matches and does not invent meanings',()=>{
 const h=localHarness();
 h.node('greekLookupInput').value='ΠΑΤΑΤΕΣ';
 h.node('greekLookupInput').oninput();h.node('greekLookupForm').onsubmit({preventDefault(){}});
 assert.equal(h.node('greekLookupMeaning').textContent,'Potatoes');
 assert.equal(h.actions.length,0);
 h.node('greekLookupListen').onclick();assert.deepEqual(h.actions[0],['speak','ΠΑΤΑΤΕΣ','el-GR']);
 h.node('greekLookupSave').onclick();h.node('greekLookupSave').onclick();
 assert.equal(h.actions.filter(a=>a[0]==='record').length,1);
 assert.match(h.actions[1][1],/^Greek · ΠΑΤΑΤΕΣ$/);
 h.node('greekLookupForm').onsubmit({preventDefault(){}});
 assert.equal(h.node('greekLookupSave').disabled,true);
 h.node('greekLookupInput').value='νερό και πατάτες';h.node('greekLookupInput').oninput();h.node('greekLookupForm').onsubmit({preventDefault(){}});
 assert.match(h.node('greekLookupMeaning').textContent,/Water.*Potatoes.*Other words may need translation/);
 h.node('greekLookupInput').value='άγνωστη';h.node('greekLookupInput').oninput();h.node('greekLookupForm').onsubmit({preventDefault(){}});
 assert.match(h.node('greekLookupMeaning').textContent,/Not in Tiny’s current word list/);
 h.node('greekLookupInput').value='English';h.node('greekLookupInput').oninput();h.node('greekLookupForm').onsubmit({preventDefault(){}});
 assert.equal(h.node('greekLookupSave').disabled,true);
});

test('Literary history includes explicitly categorised writing and resumes the same note',()=>{
 const h=localHarness();
 const note=(title,category,edited,text)=>({title,category,edited,lines:[{text,style:'text',checked:false}],pinned:false});
 h.stored['a']=note('Reading · Audiobook · Sample memoir','personal',20,'Chapter 3');
 h.stored['b']=note('A short story','writing',30,'Opening scene');
 h.stored['c']=note('Reading · Book · Sample novel','personal',10,'Page 20');
 h.stored['d']=note('Unrelated','personal',40,'Other text');
 h.node('literaryFilter').value='all';h.node('literaryFilter').onchange();
 assert.match(h.node('literaryResumeReading').textContent,/Sample memoir/);
 assert.match(h.node('literaryResumeWriting').textContent,/A short story/);
 h.node('literaryResumeReading').onclick();h.node('literaryResumeWriting').onclick();
 assert.deepEqual(h.actions,[['open','a'],['open','b']]);
 const rules=globalThis.TinyRules;
 assert.equal(rules.literaryEntries(h.stored,'book','page 20')[0][0],'c');
 assert.equal(rules.literaryEntries(h.stored,'writing').length,1);
 h.node('literaryTitle').value='Another memoir';h.node('literaryAudio').onclick();
 assert.deepEqual(h.actions[2],['capture','reference','Reading · Audiobook · Another memoir\n\n','personal']);
 assert.equal(rules.literaryKind({category:'inbox',title:'Unfinished story',simpleCapture:{destination:'draft',draftChoice:{destination:'writing'}}}),'writing');
});
test('Fitness variety uses logged activities only and gentle choice does not start or record a session',()=>{
 const h=localHarness(),rules=globalThis.TinyRules;
 const options=['Walk','Weights','Stretch or mobility','Swim','Something else'];
 h.stored.a={title:'Fitness · sample',edited:100,lines:[{text:'Activity: Weights\nTime: 10 min'}]};
 h.stored.b={title:'Fitness · sample',edited:50,lines:[{text:'Activity: Walk\nTime: 5 min'}]};
 assert.equal(rules.fitnessChoice(h.stored,options,'Walk',[],false),'Stretch or mobility');
 assert.equal(rules.fitnessChoice(h.stored,options,'Stretch or mobility',['Stretch or mobility'],false),'Swim');
 h.node('fitnessActivity').options=options.map(value=>({value}));
 h.node('fitnessActivity').value='Walk';
 h.node('fitnessGentle').onclick();
 assert.equal(h.node('fitnessActivity').value,'Stretch or mobility');
 assert.equal(h.node('fitnessDuration').value,'5');
 assert.equal(h.node('fitnessStart').textContent,'Start 5 mins');
 assert.equal(h.actions.length,0);
 assert.equal(h.node('fitnessTimerPanel').hidden,true);
});

test('Already done validates minutes, records activity once, and does not run a timer',()=>{
 const h=localHarness(),form=h.node('fitnessManualForm'),activity=h.node('fitnessManualActivity'),minutes=h.node('fitnessManualMinutes');
 h.node('fitnessActivity').options=['Walk','Swim'].map(value=>({value}));
 h.node('fitnessAlreadyDone').onclick();assert.equal(form.hidden,false);
 activity.value='Swim';minutes.value='0';form.onsubmit({preventDefault(){}});
 assert.equal(h.actions.length,0);assert.equal(form.hidden,false);
 minutes.value='23';form.onsubmit({preventDefault(){}});form.onsubmit({preventDefault(){}});
 assert.equal(h.actions.length,1);assert.match(h.actions[0][1],/Swim · 23 min$/);
 assert.equal(form.hidden,true);assert.equal(h.node('fitnessTimerPanel').hidden,true);
 h.node('fitnessStart').onclick();assert.equal(h.node('fitnessAlreadyDone').disabled,true);
 h.node('fitnessAlreadyDone').onclick();assert.equal(form.hidden,true);
 h.node('fitnessStop').onclick();assert.equal(h.node('fitnessAlreadyDone').disabled,false);
});
