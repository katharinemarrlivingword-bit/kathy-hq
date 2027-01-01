import test from 'node:test';
import assert from 'node:assert/strict';
import {RESOURCE,WORKER_ORIGIN,READ,WRITE,validAuthorization,isChatClient,isChatRedirect,enabled,checkAuth,boundedText} from '../policy.mjs';
import {handleMcp} from '../mcp.mjs';
const env={TINY_TEST_ENABLED:'true',GITHUB_OWNER_ID:'12345',GITHUB_CLIENT_ID:'fake-client-id',GITHUB_CLIENT_SECRET:'not-a-real-secret-123456789',AUTH_EPOCH:'x'.repeat(40),OAUTH_KV:{},SAMPLE_STATE:{},TEST_RATE_LIMIT:{}};
const client='https://chatgpt.com/oauth/client.json',redirect='https://chatgpt.com/connector_platform_oauth_redirect';
const now=Date.now();
const ctx={props:{syntheticOnly:true,ownerId:env.GITHUB_OWNER_ID,epoch:env.AUTH_EPOCH},auth:{userId:env.GITHUB_OWNER_ID,clientId:client,audience:RESOURCE,expiresAt:Math.floor(now/1000)+600,scope:[READ,WRITE]}};
test('Test server is disabled unless all independent bindings and owner-only secrets are configured',()=>{
 assert.equal(enabled(env),true);
 for(const k of Object.keys(env)){const copy={...env};delete copy[k];assert.equal(enabled(copy),false,k);}
 assert.equal(enabled({...env,TINY_TEST_ENABLED:'false'}),false);
});
test('CIMD client and callbacks restricted to exact HTTPS ChatGPT origins and supported paths',()=>{
 for(const good of [client,'https://chatgpt.com/oauth/abc_12/client.json'])assert.equal(isChatClient(good),true);
 for(const bad of [client+'?x=1','https://chatgpt.com.evil.invalid/oauth/client.json','https://chatgpt.com@evil.invalid/oauth/client.json','http://chatgpt.com/oauth/client.json','https://chatgpt.com:81/oauth/client.json','https://chatgpt.com/oauth/../../client.json','https://evil.invalid/oauth/client.json'])assert.equal(isChatClient(bad),false,bad);
 assert.equal(isChatRedirect(redirect),true);assert.equal(isChatRedirect('https://chatgpt.com/connector/oauth/custom_ID'),true);
 for(const bad of [redirect+'?a=1','https://chatgpt.com.evil.invalid/connector_platform_oauth_redirect','https://chatgpt.com/other'])assert.equal(isChatRedirect(bad),false);
 const req={clientId:client,redirectUri:redirect,resource:RESOURCE,responseType:'code',codeChallengeMethod:'S256',codeChallenge:'A'.repeat(43),state:'abc',scope:[READ]};
 assert.equal(validAuthorization(req),true);
 for(const changes of [{resource:'https://kathy-hq.katharinemarrlivingword.workers.dev/'},{codeChallengeMethod:'plain'},{scope:['real:read']},{clientId:'bad'},{redirectUri:'https://evil.invalid/'},{state:''}])assert.equal(validAuthorization({...req,...changes}),false);
});
test('Owner, resource, token expiry, client and reset epoch are enforced on every tool request',()=>{
 assert.equal(checkAuth(ctx,env,now),200);
 for(const auth of [{...ctx.auth,userId:'54321'},{...ctx.auth,audience:'https://other.invalid'},{...ctx.auth,clientId:'https://evil.invalid/oauth/client.json'},{...ctx.auth,expiresAt:0},{...ctx.auth,expiresAt:undefined}])assert.equal(checkAuth({...ctx,auth},env,now),401);
 assert.equal(checkAuth(ctx,{...env,AUTH_EPOCH:'new'.repeat(16)},now),401);
 assert.equal(checkAuth({...ctx,props:{...ctx.props,syntheticOnly:false}},env,now),401);
 assert.equal(checkAuth({...ctx,auth:{...ctx.auth,scope:[]}},env,now),403);
});
test('Request limits and invalid credential contexts fail before any state access',async()=>{
 const noState={...env,SAMPLE_STATE:{getByName(){throw Error('Unexpected storage access')}}};
 const req=(payload,headers={})=>new Request(RESOURCE,{method:'POST',headers:{'content-type':'application/json',accept:'application/json, text/event-stream',...headers},body:JSON.stringify(payload)});
 const call={jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'add_sample_inbox_item',arguments:{sampleId:'demo-personal'}}};
 assert.equal((await handleMcp(req(call),noState,{})).status,401);
 assert.equal((await handleMcp(req(call),noState,{...ctx,auth:{...ctx.auth,scope:[READ]}})).status,403);
 assert.equal((await handleMcp(req(call,{origin:'https://evil.invalid'}),noState,ctx)).status,403);
 const {id,...notification}=call;
 assert.equal((await handleMcp(req(notification),noState,ctx)).status,400);
 await assert.rejects(boundedText(new Request(RESOURCE,{method:'POST',body:'x'.repeat(9000)})),RangeError);
});
