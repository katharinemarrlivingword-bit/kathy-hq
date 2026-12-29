import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {packSyncData,unpackSyncData} from '../public/sync-data.js';
const r=runInNewContext(readFileSync(new URL('../public/simple-note-rules.js',import.meta.url),'utf8')+'\nTinySimpleNote;');
const day='2026-12-29',crm={clients:{c:{name:'Sample Client'}},contractors:{s:{name:'Sample Contractor'}}};
const make=(destination,extra={},old)=>r.record(old,{body:'First line\nSecond line',destination,...extra},crm,1,day);
test('Unified note retains full body and old properties and files to the requested categories',()=>{
 const old={pinned:true,legacyFlag:'keep'};
 const note=make('brain-bank',{},old);assert.equal(note.brainBank,true);assert.equal(note.lines[0].text,'First line\nSecond line');assert.equal(note.legacyFlag,'keep');assert.equal(old.brainBank,undefined);
 assert.equal(make('reference',{scope:'work'}).category,'work-reference');assert.equal(make('reference',{scope:'personal'}).category,'personal');
 assert.equal(make('client-note',{relatedId:'c'}).relatedName,'Sample Client');
 assert.equal(make('contractor-note',{relatedId:'s'}).category,'supplier');
 assert.throws(()=>make('client-note',{relatedId:'missing'}));assert.throws(()=>make('reference',{scope:''}));
});
test('Writing auto-dates at capture, keeps all words, uses the first seven for its title',()=>{
 const note=make('writing',{body:'\nOne two three four five six seven eight\nparagraph'});
 assert.equal(note.title,'One two three four five six seven');
 assert.equal(note.writingDate,day);assert.match(note.lines[0].text,/eight\nparagraph/);
 assert.equal(r.record(note,{body:'Edited title',destination:'writing'},crm,2,'2027-01-01').writingDate,day);
});
test('Task destinations and optional dates use stable IDs and preserve completed tasks',()=>{
 for(const [destination,section] of [['work-task','work-undated'],['personal-task','home-tasks']]){
   const f={destination,body:'Example\nDetails',date:''},t=r.task('one',f,undefined,1);
   assert.equal(t.id,'note-task:one');assert.equal(t.section,section);assert.equal(t.dueDate,undefined);assert.equal(t.note,f.body);
   const dated=r.task('one',{...f,date:day},{...t,section:'done',extra:true},2);
   assert.equal(dated.section,'done');assert.equal(dated.created,1);assert.equal(dated.extra,true);
   assert.equal(make(destination,{date:day}).filed,true);
 }
 assert.throws(()=>make('work-task',{date:'2026-02-30'}));
 assert.equal(make('draft',{date:day}).simpleCapture.date,day);
});
test('All new note shapes pass the existing sync serializer without touching legacy records',()=>{
 const notes={old:{title:'Legacy',lines:[{text:'old',style:'check',checked:true}],pinned:true,edited:0}};
 for(const [d,extra] of [['draft',{}],['brain-bank',{}],['reference',{scope:'work'}],['writing',{}],['client-note',{relatedId:'c'}],['contractor-note',{relatedId:'s'}],['work-task',{date:day}]]){
  notes[d]=make(d,extra);
 }
 const result=unpackSyncData(packSyncData({notes},[]));
 assert.deepEqual(JSON.parse(JSON.stringify(result.food.notes)),JSON.parse(JSON.stringify(notes)));
});
