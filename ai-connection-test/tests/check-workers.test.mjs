import test from 'node:test';
import assert from 'node:assert/strict';
import {checkNewWorker} from '../check-workers.mjs';
const a='a'.repeat(32),c={type:'oauth',token:'fake-token-for-test'};
const list=(page,names,totalPages,totalCount)=>({ok:true,json:async()=>({success:true,result:names.map(name=>({name})),result_info:{page,count:names.length,total_pages:totalPages,total_count:totalCount}})});
test('Confirms only a COMPLETE authenticated account list containing live Tiny',async()=>{
 const seen=[];const f=async (u,o)=>{seen.push(u.searchParams.get('page'));assert.equal(u.origin,'https://api.cloudflare.com');assert.equal(o.redirect,'error');assert.equal(o.headers.Authorization,'Bearer fake-token-for-test');return seen.length===1?list(1,['another-worker'],2,2):list(2,['kathy-hq'],2,2);};
 assert.equal(await checkNewWorker(a,c,f),true);assert.deepEqual(seen,['1','2']);
});
test('Refuses existing test Worker on any page or wrong account',async()=>{
 await assert.rejects(checkNewWorker(a,c,async u=>u.searchParams.get('page')==='1'?list(1,['kathy-hq'],2,2):list(2,['tiny-ai-connection-test'],2,2)),/already exists/);
 await assert.rejects(checkNewWorker(a,c,async()=>list(1,['elsewhere'],1,1)),/intended account/);
});
test('Refuses permission denial, partial listing, inconsistent counts and unknown credentials',async()=>{
 await assert.rejects(checkNewWorker(a,c,async()=>({ok:false,status:403})),/HTTP 403/);
 await assert.rejects(checkNewWorker(a,c,async()=>({ok:true,json:async()=>({success:true,result:[{name:'kathy-hq'}]})})),/complete/);
 await assert.rejects(checkNewWorker(a,c,async()=>list(1,['kathy-hq'],1,2)),/full worker list/);
 await assert.rejects(checkNewWorker(a,{type:'api_key',token:'not-used'},async()=>{throw Error('unexpected network request')}),/authentication/);
});
