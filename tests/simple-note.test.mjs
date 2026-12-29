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
test('Recipe capture retains full ingredients and method with one stable recipe identity',()=>{
 const id='personal-note:synthetic',fields={destination:'recipe',body:'Stir thoroughly.\nServe.',recipeTitle:'Simple sample recipe',ingredients:'2 onions\n1 tbsp oil'};
 const note=r.record(undefined,fields,crm,1,day),recipe=r.recipe(id,fields);
 assert.equal(note.title,fields.recipeTitle);assert.equal(note.filed,true);assert.equal(note.simpleCapture.destination,'recipe');
 assert.equal(recipe.id,'note-recipe:'+id);assert.equal(recipe.noteId,id);assert.equal(recipe.ingredients,fields.ingredients);assert.equal(recipe.method,fields.body);
 assert.ok(r.recipeMatches(id,note,recipe));
 const next={...fields,ingredients:'3 onions\n1 tbsp oil'};
 const updatedNote=r.record(note,next,crm,2,day);
 const updated=r.recipe(id,next,{...recipe,photo:'https://example.invalid/photo.jpg',restaurant:'Unchanged',extra:'keep'});
 assert.equal(updated.id,recipe.id);assert.equal(updated.photo,'https://example.invalid/photo.jpg');assert.equal(updated.extra,'keep');assert.equal(updated.restaurant,'Unchanged');
 assert.ok(r.recipeMatches(id,updatedNote,updated));assert.ok(!r.recipeMatches(id,note,updated));
 assert.throws(()=>r.recipe(id,fields,{...recipe,noteId:'another-note'}));
 const result=unpackSyncData(packSyncData({recipes:[updated],notes:{[id]:updatedNote}},[]));
 assert.equal(result.food.recipes[0].noteId,id);assert.equal(result.food.notes[id].simpleCapture.recipe.ingredients,next.ingredients);
});
test('Recipe drafts retain title and ingredients even when instructions are still blank',()=>{
 const f={destination:'draft',recipeMode:true,recipeTitle:'Ingredients only',ingredients:'1 tomato',body:''};
 const note=r.record(undefined,f,crm,1,day);
 assert.equal(note.title,'Ingredients only');assert.equal(note.simpleCapture.destination,'draft');
 assert.equal(note.simpleCapture.recipeDraft.ingredients,'1 tomato');assert.equal(note.filed,undefined);
 assert.throws(()=>r.recipe('id',{...f,destination:'recipe',recipeTitle:''}));
 assert.throws(()=>r.recipe('id',{...f,destination:'recipe',ingredients:''}));
 const recipe=r.recipe('id',{...f,destination:'recipe'});assert.equal(recipe.method,'');assert.equal(recipe.ingredients,'1 tomato');
});

test('Unfiled drafts keep the chosen destination without filing or losing typed content',()=>{
 const n=r.record(undefined,{body:'My unfinished story',destination:'draft',draftDestination:'writing'},crm,1,day);
 assert.equal(n.category,'inbox');assert.equal(n.filed,undefined);assert.equal(n.simpleCapture.destination,'draft');assert.equal(n.simpleCapture.draftChoice.destination,'writing');
 const decoded=unpackSyncData(packSyncData({notes:{n}},[])).food.notes.n;
 assert.deepEqual(decoded,n);
 const filed=r.record(n,{body:n.lines[0].text,destination:'writing'},crm,2,day);assert.equal(filed.simpleCapture.draftChoice,undefined);assert.equal(filed.category,'writing');
});

test('Split brain dump drafts stay in Brain dump while edited, then move only when filed',()=>{
 const original={...make('draft'),category:'brain-dump'};
 const changed=make('draft',{body:'Edited thought',date:day},original);
 assert.equal(changed.category,'brain-dump');assert.equal(changed.simpleCapture.date,day);
 assert.equal(original.lines[0].text,'First line\nSecond line');
 assert.equal(make('reference',{scope:'personal'},changed).category,'personal');
 assert.equal(make('brain-bank',{},changed).brainBank,true);
 const restored=unpackSyncData(packSyncData({notes:{changed}},[])).food.notes.changed;
 assert.deepEqual(restored,changed);
});
