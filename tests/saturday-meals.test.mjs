import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/saturday-meals-rules.js';
import {packSyncData,unpackSyncData,validSyncRecords} from '../public/sync-data.js';
const R=globalThis.TinySaturday;
test('Saturday search ranks relevant ingredients, cuisines and favourites, returns six without mutating saved records',()=>{
 const fav={...R.starters[0],favourite:true},before=JSON.stringify(fav);
 const list=R.rank('Greek chicken',[fav]);assert.equal(list.length,6);assert.equal(list[0].recipe.id,fav.id);
 assert.equal(JSON.stringify(fav),before);assert.equal(R.rank('',[fav],true).length,1);
 assert.equal(R.rank('zzzxq',[]).every(m=>m.hits===0),true);
});
test('Saturday date includes Saturday today and jumps to next Saturday from Sunday',()=>{
 assert.deepEqual(R.weekFor(new Date(2027,0,2,12)),{week:'2026-12-28',saturday:'2027-01-02'});
 assert.deepEqual(R.weekFor(new Date(2027,0,3,12)),{week:'2027-01-04',saturday:'2027-01-09'});
});
test('Saturday meals, favourites and Work list survive the existing sync format',()=>{
 const recipe={...R.starters[0],favourite:true},meal=R.selection(recipe,[true,false]),week='2027-01-04';
 assert.equal(meal.ingredients[0].inKitchen,true);assert.equal(meal.ingredients[1].inKitchen,false);
 const state={weeks:{[week]:{days:{},saturdayMeals:[meal]}},recipes:[recipe],shopping:{[week+'/other']:'Soap',[week+'/work']:'Gloves'}};
 const records=packSyncData(state,[]);assert.ok(validSyncRecords(records));
 const restored=unpackSyncData(records,{}).food;assert.deepEqual(restored.weeks[week].saturdayMeals,[meal]);assert.deepEqual(restored.recipes,[recipe]);assert.deepEqual(restored.shopping,state.shopping);
});

test('Broader Saturday collection keeps existing IDs stable and finds a range of cuisines',()=>{
 assert.equal(R.starters[0].id,'tiny-saturday-1');assert.equal(R.starters[15].id,'tiny-saturday-16');
 assert.equal(new Set(R.starters.map(r=>r.id)).size,R.starters.length);
 assert.ok(R.starters.length>=32);
 for(const query of ['Thai coconut chicken','Spanish chorizo','Turkish aubergine','French mustard chicken','Lebanese couscous','broccoli potato cheese']){
  const list=R.rank(query,[]);assert.equal(list.length,6);assert.ok(list[0].hits>=2,query);
 }
 const saved={id:'my-recipe',title:'Japanese sesame tofu',ingredients:'200 g tofu\n1 tsp sesame oil',method:'Cook thoroughly.',favourite:true};
 assert.equal(R.rank('Japanese tofu',[saved])[0].recipe.id,saved.id);
 assert.equal(R.rank('',[saved],true)[0].recipe.id,saved.id);
});
