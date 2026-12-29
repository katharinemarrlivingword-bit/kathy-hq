import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {packSyncData,unpackSyncData} from '../public/sync-data.js';
const load=(name,expression)=>runInNewContext(readFileSync(new URL('../public/'+name,import.meta.url),'utf8')+'\n'+expression+';');
const waiting=load('waiting-for.js','TinyWaitingRules'),notes=load('note-categories.js','TinyNoteCategories');
const note=(title,extra={})=>({title,lines:[{text:title,style:'text',checked:false}],pinned:false,edited:42,...extra});
const crm={clients:{c:{name:'Sample Client'},short:{name:'Al'}},contractors:{s:{name:'Sample Supplier'}}};
test('Follow-up records sort by due date, survive existing sync, and stay out of ordinary notes and inbox',()=>{
 const a=waiting.make(undefined,{title:'Quote',person:'Sample Client',date:'2027-01-01',details:'Synthetic'},123);
 const b=waiting.make(undefined,{title:'Delivery',person:'',date:'',details:''},124);
 const food={notes:{a,b,legacy:note('Earlier note')}};
 const result=unpackSyncData(packSyncData(food,[]),{}).food.notes;
 assert.deepEqual(structuredClone(result),structuredClone(food.notes));
 assert.equal(waiting.entries(result).map(([id])=>id).join(','),'a,b');
 assert.ok(!notes.matches('a',result.a,'all'));
 assert.ok(!notes.isInbox('a',result.a));
 assert.ok(notes.matches('legacy',result.legacy,'all'));
 assert.equal(waiting.due('2027-01-01','2027-01-02'),'Follow up overdue');
 assert.equal(waiting.due('2027-01-01','2027-01-01'),'Follow up today');
 assert.equal(waiting.due('2027-01-01','2026-12-31'),'Follow up 01/01/2027');
});
test('Editing a follow-up preserves completion and creation metadata',()=>{
 const old=waiting.make(undefined,{title:'Quote',person:'A',date:'',details:''},100);
 old.waitingFor.completed=101;
 const changed=waiting.make(old,{title:'New name',person:'B',date:'2027-01-03',details:'New detail'},102);
 assert.equal(changed.waitingFor.completed,101);assert.equal(changed.waitingFor.created,100);
 assert.equal(changed.edited,102);assert.equal(old.title,'Quote');assert.equal(changed.title,'New name');
});
test('Suggestions do not mutate records, link only unambiguous names, and otherwise use explicit cues',()=>{
 const n=note('Call Sample Client');const original=structuredClone(n);
 assert.equal(notes.suggest('x',n,crm).relatedId,'c');assert.deepEqual(n,original);
 assert.equal(notes.suggest('x',note('Sample Supplier delivery'),crm).category,'supplier');
 assert.equal(notes.suggest('x',note('Sample Client and Sample Supplier'),crm),null);
 assert.equal(notes.suggest('x',note('Call Al'),crm),null);
 assert.equal(notes.suggest('x',note('Sample Clientele'),crm),null);
 assert.equal(notes.suggest('x',note('Writing draft for tomorrow'),crm).category,'writing');
 assert.equal(notes.suggest('x',note('Book an appointment'),crm),null);
});
test('Prior exact titles can suggest a category, but conflicting and internal records cannot',()=>{
 const n=note('Emergency instructions');
 assert.equal(notes.suggest('new',n,{}, {old:note(n.title,{category:'work-reference'})}).category,'work-reference');
 assert.equal(notes.suggest('new',n,{}, {a:note(n.title,{category:'personal'}),b:note(n.title,{category:'work-reference'})}),null);
 assert.equal(notes.suggest('new',n,{}, {a:note(n.title,{category:'work-reference',waitingFor:{version:1},filed:true})}),null);
});
test('History includes filed notes and only tasks explicitly created from those notes',()=>{
 const data={a:note('A',{category:'client',relatedId:'c',edited:80}),b:note('B',{category:'client',relatedId:'c',edited:100,filed:true}),c:note('C',{category:'client',relatedId:'different'}),d:note('D',{category:'supplier',relatedId:'c'}),e:note('E',{category:'client',relatedId:'c',deleted:1})};
 const task={id:'note-task:b',section:'done',title:'Finished task'},res=notes.history('c','client',data,[task,{id:'unrelated',title:'Sample Client'}]);
 assert.equal(res.map(r=>r.id).join(','),'b,a');assert.equal(res[0].task,task);assert.equal(res[1].task,undefined);
});
test('Converting a Thought to Waiting for retains the original ID, title, checklist, category and old pin',()=>{
 const original=note('Original Thought',{category:'brain-dump',pinned:true,lines:[{text:'Keep this checklist',style:'check',checked:true}],inboxDue:'2027-01-04'});
 const fields={title:'Follow up quotation',person:'Sample Client',date:'2027-01-04',details:'Optional follow-up detail'};
 const moved=waiting.makeFromNote(original,fields,500);
 assert.equal(moved.title,original.title);assert.deepEqual(moved.lines,original.lines);
 assert.equal(moved.pinned,true);assert.equal(moved.category,'brain-dump');assert.equal(moved.filed,true);
 assert.ok(notes.matches('same-id',moved,'all'));assert.ok(!notes.isInbox('same-id',moved));
 assert.equal(waiting.title(moved),fields.title);
 const edited=waiting.make(moved,{...fields,title:'Changed follow-up'},501);
 assert.equal(edited.title,original.title);assert.equal(waiting.title(edited),'Changed follow-up');
 assert.deepEqual(edited.lines,original.lines);
 const restored=waiting.returnToInbox(edited,502);
 assert.equal(restored.filed,false);assert.ok(notes.isInbox('same-id',restored));
 assert.equal(waiting.entries({'same-id':restored}).length,0);
 assert.equal(restored.waitingFor.title,'Changed follow-up');
 assert.equal(original.filed,undefined);
 assert.deepEqual(structuredClone(unpackSyncData(packSyncData({notes:{'same-id':moved}},[]),{}).food.notes['same-id']),structuredClone(moved));
});
