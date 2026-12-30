import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { packSyncData, unpackSyncData } from '../public/sync-data.js';

const root = new URL('../public/', import.meta.url);
const file = name => readFileSync(new URL(name, root), 'utf8');
const markup=file('index.html'),notes=file('notes.js'),tiny=file('tiny.js'),find=file('find.js');
const home=markup.slice(markup.indexOf('<section class="screen active cabinet-dashboard" id="home"'),markup.indexOf('<section class="screen" id="properties"'));
const admin=markup.slice(markup.indexOf('<section class="screen stack" id="admin"'),markup.indexOf('<dialog id="brainDumpDialog"'));
const note=(title,pinned,brainBank=false)=>({title,lines:[{text:title,style:'text',checked:false}],pinned,brainBank,edited:42});

test('Home has the agenda; tasks and admin have one separate launcher each',()=>{
  assert.doesNotMatch(home,/cabinet-home-tiles|id="dailyGuide"|Personal activities|id="calendarManage"|id="backupDownload"/);
  assert.match(home,/id="cabinetHomeToday"/);
  assert.match(markup,/id="toolbarTasks"[^>]*data-go="all-tasks"/);
  assert.match(markup,/id="welcomePicture"[^>]*data-go="home"/);
  assert.match(markup,/id="adminPicture"[^>]*data-go="admin"/);
  for(const id of ['food','shopping','other-shopping','fitness','greek','focus','assistant-review','wardrobe'])assert.match(markup,new RegExp('data-screen="'+id+'"'));
  for(const id of ['all-home-tasks','all-work-tasks','undated-home-tasks','undated-work-tasks','calendar'])assert.doesNotMatch(markup,new RegExp('data-screen="'+id+'"'));
  for(const id of ['all','personal','brain-dump','writing','work-reference','client','supplier','bank'])assert.match(markup,new RegExp('data-note-view="'+id+'"'));
});
test('Settings remain exclusively within Admin and the legacy diary stays inaccessible',()=>{
  assert.equal((markup.match(/data-go="admin"/g)||[]).length,1);
  for(const id of ['calendarManage','backupDownload','backupRestore','syncNow','syncInvite'])assert.match(admin,new RegExp('id="'+id+'"'));
  assert.doesNotMatch(markup,/id="homeMaintenance"|id="quickBackup"|data-go="this-week"|cabinetHomeWeek/);
  assert.match(markup,/id="this-week" hidden/);
  assert.doesNotMatch(find,/'this-week':'Weekly diary'|sync:'Sync devices'|backup:'Backup & restore'/);
});
test('Old pin attributes remain stored; all visible note lists ignore pin state',()=>{
  assert.doesNotMatch(markup,/id="notePin"|id="bankPinned"|data-cabinet-notes|Pinned Notes/);
  assert.doesNotMatch(notes,/Saved · Pinned|Number\(b\.pinned\)|filter\(\(\[,n\]\)=>n\.pinned\)/);
  assert.match(notes,/bankList\.replaceChildren\(\.\.\.bankNotes\.map/);
  assert.match(notes,/TinyNoteCategories\.isInbox\(id,note\)/);
});
test('Personal note records and former pins survive existing sync serializer unchanged',()=>{
  const food={notes:{'old-pinned':note('Old note',true),'bank-pinned':note('Old bank',true,true),'personal-note:synthetic':note('New text',false)}};
  const records = packSyncData(food, []);
  const unpacked=unpackSyncData(records,{});
  assert.deepEqual(unpacked.food.notes,food.notes);
});

function voiceHarness(supported=true) {
  const block=notes.slice(notes.indexOf('  const isPersonal ='),notes.indexOf('  let active;'));
  const elements=Object.fromEntries(['personalNotes','personalNoteSearch','personalNotesList','noteDictationStatus','noteVoiceControls','startNoteVoice','stopNoteVoice','saveClose','newPersonalNote','newVoiceNote'].map(id=>[id,{hidden:false,disabled:false,textContent:''}]));
  let mock, saves=0, focus=0;
  class Speech {
    constructor(){mock=this}
    start(){this.onstart?.()}
    stop(){this.onend?.()}
    abort(){this.aborted=true;this.onend?.()}
  }
  const screen={classList:{contains:()=>true}};
  const ctx=runInNewContext(`
    let active='personal-note:synthetic';
    let draft={title:'',lines:[{text:'',style:'text',checked:false}]};
    const emptyLine=()=>({text:'',style:'text',checked:false});
    const element=id=>elements[id];
    const focusLine=()=>onFocus();
    const drawLines=()=>{};
    const save=()=>onSave();
    ${block}
    ({beginVoice,cancelVoice,stop:()=>voiceStop.onclick(),getDraft:()=>draft})
  `,{elements,window:supported?{SpeechRecognition:Speech}:{},screen,onFocus:()=>focus++,onSave:()=>{saves++;return true}});
  return {ctx,elements,get mock(){return mock},get saves(){return saves},get focus(){return focus}};
}

test('Voice session starts, saves each final result only once, and stops',()=>{
  const h=voiceHarness();
  h.ctx.beginVoice();
  assert.equal(h.elements.noteDictationStatus.textContent,'Listening…');
  assert.equal(h.elements.saveClose.disabled,true);
  const event={resultIndex:0,results:[{isFinal:true,0:{transcript:'Synthetic text only'}}]};
  h.mock.onresult(event);h.mock.onresult(event);
  assert.equal(h.ctx.getDraft().lines[0].text,'Synthetic text only');
  assert.equal(h.saves,1);
  h.ctx.stop();
  assert.equal(h.elements.stopNoteVoice.hidden,true);
  assert.equal(h.elements.saveClose.disabled,false);
});
test('Voice cancellation detaches callbacks and fallback works without browser speech API',()=>{
  const h=voiceHarness();
  h.ctx.beginVoice();h.ctx.cancelVoice();
  assert.equal(h.mock.aborted,true);
  assert.equal(h.mock.onresult,null);
  const fallback=voiceHarness(false);
  fallback.ctx.beginVoice();
  assert.match(fallback.elements.noteDictationStatus.textContent,/keyboard/);
  assert.equal(fallback.focus,1);
});

test('Navigation groups contain exactly one button per destination and main agendas',()=>{
 const nav=markup.slice(markup.indexOf('<nav class="bottom tiny-tab-bar"'),markup.indexOf('</nav>',markup.indexOf('<nav class="bottom tiny-tab-bar"')));
 assert.deepEqual([...nav.matchAll(/data-nav-root="([^"]+)"/g)].map(m=>m[1]),['home','work','inbox','notes']);
 const targets=[...nav.matchAll(/data-(screen|note-view)="([^"]+)"/g)].map(m=>m[1]+':'+m[2]);
 assert.equal(new Set(targets).size,targets.length);
 for(const button of nav.matchAll(/<button[^>]*data-nav-contexts="([^"]+)"[^>]*>/g)){
   assert.equal(button[0].includes(' hidden '),!button[1].split(' ').includes('home'));
 }
 const work=markup.slice(markup.indexOf('<section class="screen" id="work"'),markup.indexOf('<section class="screen active cabinet-dashboard" id="home"'));
 assert.match(work,/id="focusTasks"/);
 assert.match(work,/id="focusDiary"/);
 assert.doesNotMatch(work,/data-go="(?:sync|backup)"/);
});

test('Combined task screen keeps stable underlying task section and list IDs',()=>{
 const nav=markup.slice(markup.indexOf('<nav class="bottom tiny-tab-bar"'),markup.indexOf('</nav>',markup.indexOf('<nav class="bottom tiny-tab-bar"')));
 assert.match(nav,/data-screen="home"[^>]*>Personal<\/button>/);
 assert.doesNotMatch(nav,/data-screen="(?:all|undated)-(?:home|work)-tasks"/);
 assert.match(markup,/id="toolbarTasks"[^>]*>Tasks<\/button>/);
 for(const id of ['all-tasks','all-home-tasks','all-work-tasks','undated-home-tasks','undated-work-tasks'])assert.match(markup,new RegExp('id="'+id+'"'));
 assert.ok(markup.indexOf('id="cabinetWorkTaskPanel"')<markup.indexOf('id="cabinetHomeTaskPanel"'));
 const inbox=file('inbox.js');
 assert.match(inbox,/renderTasks\(undatedList, tasks.filter\(task=>!dated\(task\)\)/);
 assert.match(inbox,/dated: 'home-dated', undated: 'home-tasks'/);
});

test('Unified capture removes duplicated legacy launchers and their startup references',()=>{
 assert.doesNotMatch(markup,/id="(?:capture|captureText|newPersonalNote|newBank)"/);
 assert.doesNotMatch(tiny,/cabinet-new-note|#newBank\b/);
 assert.match(markup,/id="simpleNewNote"/);assert.match(markup,/id="newVoiceNote"/);
});
