import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyAccount,reserveNewWorker,verifyReservation} from '../check-workers.mjs';
const a='a'.repeat(32),c={type:'oauth',token:'fake-token-for-test'};
const id='b'.repeat(32);
const live={name:'kathy-hq',subdomain:{url:'https://kathy-hq.katharinemarrlivingword.workers.dev'}};
const reserved={name:'tiny-ai-connection-test',id,deployed_on:null,subdomain:{enabled:false,previews_enabled:false,url:'https://tiny-ai-connection-test.katharinemarrlivingword.workers.dev'}};
const success=result=>({ok:true,status:200,json:async()=>({success:true,result})});
const base='/client/v4/accounts/'+a+'/workers/workers';
test('Reads only live metadata and reserves a new Worker atomically',async()=>{
 const seen=[];const f=async (u,o)=>{
  seen.push([o.method,u.pathname]);assert.equal(u.origin,'https://api.cloudflare.com');assert.equal(o.redirect,'error');assert.equal(o.headers.Authorization,'Bearer fake-token-for-test');
  if(o.method==='GET')return success(live);
  assert.deepEqual(JSON.parse(o.body),{name:reserved.name,logpush:false,observability:{enabled:false},subdomain:{enabled:false,previews_enabled:false}});
  return success(reserved);
 };
 assert.equal(await reserveNewWorker(a,c,f),id);assert.deepEqual(seen,[['GET',base+'/kathy-hq'],['POST',base]]);
});
test('Existing name conflict is refused; no update, retry or other mutation',async()=>{
 const methods=[];
 await assert.rejects(reserveNewWorker(a,c,async (u,o)=>{methods.push(o.method);return o.method==='GET'?success(live):{ok:false,status:409};}),/already exists/);
 assert.deepEqual(methods,['GET','POST']);
});
test('Refuses wrong account, unexpected address, permission denial, bad auth',async()=>{
 await assert.rejects(verifyAccount(a,c,async()=>success({name:'elsewhere'})),/intended account/);
 await assert.rejects(verifyAccount(a,c,async()=>success({...live,subdomain:{url:'https://other.workers.dev'}})),/different Worker address/);
 await assert.rejects(reserveNewWorker(a,c,async (u,o)=>{assert.equal(o.method,'GET');return {ok:false,status:403};}),/HTTP 403/);
 await assert.rejects(verifyAccount(a,{type:'api_key',token:'not-used'},async()=>{throw Error('unexpected network request')}),/authentication/);
});
test('Refuses ambiguous or deployed reservation responses',async()=>{
 for(const bad of [{...reserved,id:'bad'},{...reserved,name:'kathy-hq'},{...reserved,deployed_on:'2026-01-01'},{...reserved,subdomain:{enabled:true}}]){
  await assert.rejects(reserveNewWorker(a,c,async(u,o)=>success(o.method==='GET'?live:bad)),/new, disabled/);
 }
});
test('Rechecks reserved identity by actual deployment name, not merely proof of existence',async()=>{
 assert.equal(await verifyReservation(a,c,id,async(u,o)=>{assert.equal(u.pathname,base+'/tiny-ai-connection-test');assert.equal(o.method,'GET');return success(reserved);}),true);
 for(const bad of [{...reserved,id:'c'.repeat(32)},{...reserved,deployed_on:'2026-01-01'},{...reserved,name:'kathy-hq'}])await assert.rejects(verifyReservation(a,c,id,async()=>success(bad)),/no longer matches/);
});
