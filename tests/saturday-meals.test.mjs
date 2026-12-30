import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {packSyncData,unpackSyncData,validSyncRecords} from '../public/sync-data.js';
const require=createRequire(import.meta.url),R=require('../public/saturday-meals-rules.js');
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
