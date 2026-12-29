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
  assert.match(markup,/food.js\?v=day13/);
});
test('Brain dump splits into independent nonempty lines without rewriting words',()=>{
  assert.deepEqual(splitDump('  Call Mick\n\nBuy bread\r\n  Work on quotes  '),['Call Mick','Buy bread','Work on quotes']);
  assert.deepEqual(splitDump('  \n  '),[]);
  assert.match(notes,/notes\[crypto\.randomUUID\(\)\]=\{\.\.\.noteFromText\(text,edited\+i\),category:\x27brain-dump\x27\}/);
  assert.match(notes,/notesFoodActions\.update\('notes',notes,dumpStatus/);
});
test('Review prioritises due dates, retains every record and never mutates its input',()=>{
  const entries=[['a',{edited:2}],['b',{inboxDue:'2027-01-04',edited:4}],['c',{inboxDue:'2026-12-27',edited:8}],['d',{edited:1}]];
  const original=structuredClone(entries);
  assert.deepEqual(dueOrder(entries,date=>date).map(([id])=>id),['c','b','d','a']);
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
  const actions=[];let now=1000,timer;
  const dates=class extends Date {static now(){return now}};
  const speech={getVoices:()=>[{lang:'el-GR'}],cancel(){},speak(a){actions.push(['speak',a.text,a.lang])}};
  const utterance=class{constructor(text){this.text=text}};
  const document={getElementById:node,createElement:()=>({className:'',textContent:'',append(){}}),addEventListener(){},querySelector(){return {click(){actions.push(['dump'])}}}};
  runInNewContext(daily,{document,window:{speechSynthesis:speech,SpeechSynthesisUtterance:utterance},SpeechSynthesisUtterance:utterance,TinyRules:globalThis.TinyRules,Intl,Date:dates,setInterval:fn=>{timer=fn;return 1},clearInterval(){timer=undefined},show:page=>actions.push(['show',page]),notesFoodActions:{read:()=>({}),startReview:()=>actions.push(['review']),openPersonalDraft:title=>actions.push(['draft',title]),openFoundNote(){},addPersonalRecord(title,text){actions.push(['record',title,text]);return true}}});
  return {node,actions,advance(ms){now+=ms;timer?.()}};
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
  assert.match(h.actions[0][1],/^Reading · Audiobook/);
  assert.match(h.actions[1][1],/^Writing ·/);
  assert.equal(h.node('greekCard').textContent,'πατάτες');
  h.node('greekReveal').onclick();assert.equal(h.node('greekAnswer').hidden,false);
  h.node('greekListen').onclick();assert.deepEqual(h.actions[2],['speak','πατάτες','el-GR']);
  h.node('greekLetters').onclick();assert.equal(h.node('greekCard').textContent,'Α α');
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
