import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {packSyncData,unpackSyncData} from '../public/sync-data.js';
const r=runInNewContext(readFileSync(new URL('../public/note-categories.js',import.meta.url),'utf8')+'\nTinyNoteCategories;');
const note=(title,extra={})=>({title,lines:[{text:title,style:'text',checked:false}],pinned:false,edited:1,...extra});
test('Legacy notes and Brain Bank are not overwritten or duplicated',()=>{
 const old=note('Old thought'),personal=note('Old personal'),writing=note('Writing · earlier');
 const original=structuredClone([old,personal,writing]);
 assert.equal(r.category('legacy',old),'inbox');
 assert.equal(r.category('personal-note:old',personal),'personal');
 assert.equal(r.category('personal-note:writing',writing),'writing');
 assert.ok(r.matches('legacy',old,'all'));
 assert.ok(r.isInbox('legacy',old));
 assert.ok(!r.isInbox('personal-note:old',personal));
 assert.deepEqual([old,personal,writing],original);
});
test('All six category records use the same note IDs and sync format',()=>{
 const records=Object.fromEntries(['writing','brain-dump','personal','client','supplier','work-reference'].map(c=>[c,note(c,{category:c,...(['client','supplier'].includes(c)?{relatedId:'example',relatedName:'Example name'}:{})})]));
 const unpacked=unpackSyncData(packSyncData({notes:records},[]),{}).food.notes;
 assert.deepEqual(unpacked,records);
 for(const [id,n] of Object.entries(unpacked)){
  assert.ok(r.matches(id,n,'all'));assert.ok(r.matches(id,n,id));
  assert.equal(r.isInbox(id,n),id==='brain-dump');
 }
 assert.ok(r.matches('client',records.client,'client','example'));
 assert.ok(!r.matches('client',records.client,'client','different'));
 assert.equal(r.linkedName(records.client,{clients:{example:{name:'Updated name'}}}),'Updated name');
});
test('Filed content remains readable, but private internal records are not presented as notes',()=>{
 assert.ok(r.matches('old',note('Filed',{filed:true}),'all'));
 for(const n of [note('Greek practice',{greekPractice:{version:1,keep:true},filed:true}),note('Wardrobe',{wardrobe:{kind:'item'},filed:true}),note('Ignored',{assistantReview:{state:'ignored'},filed:true}),note('Pending',{assistantReview:{state:'pending'},filed:true}),note('Month query',{monthEndQuery:true}),note('Deleted',{deleted:1})])assert.ok(!r.matches('id',n,'all'));
});

test('Attach one existing note to multiple accounts without moving, copying or deleting it',()=>{
 const original=note('Original personal note',{category:'personal',simpleCapture:{destination:'reference',scope:'personal'}});
 const crm={clients:{c:{name:'Client'}},properties:{p:{name:'Property'}}};
 const first=r.attach(original,'clients','c',crm,2);
 const both=r.attach(first,'properties','p',crm,3);
 assert.equal(both.category,original.category);
 assert.deepEqual(both.lines,original.lines);
 assert.equal(original.accountLinks,undefined);
 assert.equal(r.attach(both,'properties','p',crm,4),both);
 assert.equal(r.accountHistory('clients','c',{one:both})[0].id,'one');
 assert.equal(r.accountHistory('properties','p',{one:both})[0].id,'one');
 assert.throws(()=>r.attach(both,'clients','missing',crm,5));
 assert.throws(()=>r.attach({...original,deleted:2},'clients','c',crm,5));
 const round=unpackSyncData(packSyncData({notes:{one:both}},[]),{}).food.notes.one;
 assert.deepEqual(JSON.parse(JSON.stringify(both)),JSON.parse(JSON.stringify(round)));
});
