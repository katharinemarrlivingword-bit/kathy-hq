import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions,Response as MFResponse} from 'miniflare';
import {randomBytes,createHash} from 'node:crypto';
import {WORKER_ORIGIN,RESOURCE,READ,WRITE} from '../policy.mjs';

const client='https://chatgpt.com/oauth/client.json';
const redirectUri='https://chatgpt.com/connector_platform_oauth_redirect';
const fake={TINY_TEST_ENABLED:'true',GITHUB_OWNER_ID:'12345',GITHUB_CLIENT_ID:'synthetic-client',GITHUB_CLIENT_SECRET:'synthetic-secret-not-real-12345',AUTH_EPOCH:'synthetic-epoch-'+'x'.repeat(32)};
const verifier=()=>randomBytes(32).toString('base64url');
const challenge=value=>createHash('sha256').update(value).digest('base64url');
const json=(value,status=200)=>new MFResponse(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
function cookieJar(){
 const jar=new Map();
 return {add(res){for(const raw of res.headers.getSetCookie()){const [pair]=raw.split(';');const i=pair.indexOf('=');if(i>0){if(/max-age=0/i.test(raw))jar.delete(pair.slice(0,i));else jar.set(pair.slice(0,i),pair.slice(i+1));}}},header(){return [...jar].map(([k,v])=>k+'='+v).join('; ');}};
}
const bundle=await build({entryPoints:[new URL('../worker.mjs',import.meta.url).pathname],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022',external:['cloudflare:*','node:*']});

function fixture(overrides={}){
 let owner='12345',exchangeCount=0,cimdCount=0,challengeExpected='';
 const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2026-12-17',compatibilityFlags:['nodejs_compat','global_fetch_strictly_public'],
  bindings:{...fake,...overrides},kvNamespaces:['OAUTH_KV'],durableObjects:{SAMPLE_STATE:{className:'SampleInbox',useSQLite:true}},
  ratelimits:{TEST_RATE_LIMIT:{namespace_id:'81274',simple:{limit:1000,period:60}}},
  outboundService:async req=>{
   const url=new URL(req.url);
   if(req.url===client){cimdCount++;return json({client_id:client,client_name:'Synthetic ChatGPT client',redirect_uris:[redirectUri],token_endpoint_auth_method:'none',grant_types:['authorization_code','refresh_token'],response_types:['code']});}
   if(req.url==='https://github.com/login/oauth/access_token'){
    exchangeCount++;
    const data=new URLSearchParams(await req.text());
    assert.equal(req.method,'POST');assert.equal(data.get('client_id'),fake.GITHUB_CLIENT_ID);
    assert.equal(data.get('client_secret'),fake.GITHUB_CLIENT_SECRET);assert.equal(data.get('redirect_uri'),WORKER_ORIGIN+'/github/callback');
    assert.equal(challenge(data.get('code_verifier')),challengeExpected);
    return json({token_type:'bearer',access_token:'synthetic-upstream-token',scope:''});
   }
   if(req.url==='https://api.github.com/user'){
    assert.equal(req.headers.get('authorization'),'Bearer synthetic-upstream-token');return json({id:Number(owner)});
   }
   throw Error('Blocked unexpected outbound request: '+url.origin);
  }
 }));
 return {mf,fetch:(path,opts={})=>mf.dispatchFetch(WORKER_ORIGIN+path,{redirect:'manual',...opts}),setOwner:id=>owner=id,setChallenge:c=>challengeExpected=c,counts:()=>({exchangeCount,cimdCount})};
}

function authURL(v,scope=READ){
 return '/authorize?'+new URLSearchParams({client_id:client,redirect_uri:redirectUri,response_type:'code',resource:RESOURCE,scope,state:'synthetic-client-state',code_challenge:challenge(v),code_challenge_method:'S256'});
}
async function login(f,write=false,{omitCookie=false}={}){
 const jar=cookieJar(), v=verifier();
 const page=await f.fetch(authURL(v));
 const html=await page.text();assert.equal(page.status,200,html);assert.match(html,/Sample data only/);
 jar.add(page);const handle=html.match(/name="handle" value="([^"]+)"/)?.[1];assert.ok(handle);
 const approve=await f.fetch('/authorize',{method:'POST',headers:{origin:WORKER_ORIGIN,cookie:jar.header(),'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({handle,decision:'approve',...(write?{write:'yes'}:{})}).toString()});
 assert.equal(approve.status,302,await approve.text());jar.add(approve);
 const upstream=new URL(approve.headers.get('location'));assert.equal(upstream.origin,'https://github.com');
 assert.equal(upstream.searchParams.get('code_challenge_method'),'S256');assert.equal(upstream.searchParams.get('scope'),'');
 f.setChallenge(upstream.searchParams.get('code_challenge'));
 const callback='/github/callback?'+new URLSearchParams({code:'synthetic-github-code',state:upstream.searchParams.get('state')});
 const result=await f.fetch(callback,{headers:{cookie:omitCookie?'':jar.header()}});
 return {result,callback,jar,v};
}
const rpc=(f,token,method,params={},id=1)=>f.fetch('/mcp',{method:'POST',headers:{'content-type':'application/json',accept:'application/json, text/event-stream',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify({jsonrpc:'2.0',id,method,params})});
async function exchange(f,result,v){
 assert.equal(result.status,302,await result.text());const u=new URL(result.headers.get('location'));assert.equal(u.origin,'https://chatgpt.com');assert.equal(u.pathname,'/connector_platform_oauth_redirect');assert.equal(u.searchParams.get('state'),'synthetic-client-state');assert.equal(u.searchParams.get('iss'),WORKER_ORIGIN);
 assert.ok(u.searchParams.get('code'),u.href);
 const payload=new URLSearchParams({grant_type:'authorization_code',client_id:client,code:u.searchParams.get('code'),redirect_uri:redirectUri,code_verifier:v,resource:RESOURCE});
 const res=await f.fetch('/oauth/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:payload.toString()});
 assert.equal(res.status,200,await res.clone().text());const body=await res.json();assert.ok(body.access_token);return {body,payload};
}
async function tool(f,token,name,args={}){
 const r=await rpc(f,token,'tools/call',{name,arguments:args});assert.equal(r.status,200,await r.clone().text());return await r.json();
}
test('Disabled test worker cannot even discover tools',async()=>{const f=fixture({TINY_TEST_ENABLED:'false'});try{assert.equal((await f.fetch('/mcp')).status,503);assert.equal(f.counts().exchangeCount,0);}finally{await f.mf.dispose();}});
test('Actual Cloudflare OAuth library and MCP SDK: owner consent, PKCE, read-only, writes, deduplication and denial',async()=>{
 const f=fixture();try{
  const meta=await f.fetch('/.well-known/oauth-protected-resource/mcp');assert.equal(meta.status,200,await meta.clone().text());assert.equal((await meta.json()).resource,RESOURCE);
  const discovery=await f.fetch('/.well-known/oauth-authorization-server');assert.equal(discovery.status,200);const as=await discovery.json();assert.ok(as.code_challenge_methods_supported.includes('S256'));assert.equal(as.issuer,WORKER_ORIGIN);assert.equal(as.client_id_metadata_document_supported,true);
  assert.equal((await rpc(f,'not-real','tools/list')).status,401);
  assert.equal((await f.fetch('/authorize?client_id=https://evil.invalid/client.json')).status,400);
  assert.equal(f.counts().cimdCount,0);
  const bad=await login(f,false,{omitCookie:true});assert.equal(bad.result.status,400);assert.equal(f.counts().exchangeCount,0);
  f.setOwner('54321');const denied=await login(f);assert.equal(denied.result.status,302);assert.equal(new URL(denied.result.headers.get('location')).searchParams.get('error'),'access_denied');
  f.setOwner('12345');
  const readLogin=await login(f), read=await exchange(f,readLogin.result,readLogin.v), readToken=read.body.access_token;
  assert.equal((await f.fetch(readLogin.callback,{headers:{cookie:readLogin.jar.header()}})).status,400);
  const init=await rpc(f,readToken,'initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'synthetic-test',version:'1'}});assert.equal(init.status,200,await init.clone().text());assert.equal((await init.json()).result.serverInfo.name,'tiny-ai-connection-test');
  const listed=await rpc(f,readToken,'tools/list');assert.equal(listed.status,200,await listed.clone().text());assert.deepEqual((await listed.json()).result.tools.map(t=>t.name).sort(),['list_sample_inbox','read_sample_task','search_sample_tasks']);
  const query=await tool(f,readToken,'search_sample_tasks',{query:'property'});assert.equal(query.result.structuredContent.tasks[0].id,'demo-task-1');
  assert.equal((await rpc(f,readToken,'tools/call',{name:'add_sample_inbox_item',arguments:{sampleId:'demo-personal'}})).status,403);
  const writeLogin=await login(f,true), write=await exchange(f,writeLogin.result,writeLogin.v), token=write.body.access_token;
  const [first,second]=await Promise.all([tool(f,token,'add_sample_inbox_item',{sampleId:'demo-follow-up'}),tool(f,token,'add_sample_inbox_item',{sampleId:'demo-follow-up'})]);
  assert.deepEqual([first.result.structuredContent.status,second.result.structuredContent.status].sort(),['created','duplicate']);
  const badItem=await tool(f,token,'add_sample_inbox_item',{sampleId:'demo-personal',source:'Nova',title:'arbitrary text'});assert.ok(badItem.error||badItem.result?.isError,badItem);
  const unresolved=await tool(f,token,'add_sample_inbox_item',{sampleId:'real-person'});assert.ok(unresolved.error||unresolved.result?.isError);
  const list=await tool(f,readToken,'list_sample_inbox');assert.equal(list.result.structuredContent.items.length,1);assert.equal(list.result.structuredContent.items[0].submittedBy,'authenticated test connection');
  const invalid=await f.fetch('/mcp?access_token=oops');assert.equal(invalid.status,400);
  const cross=await f.fetch('/mcp',{method:'POST',headers:{origin:'https://other.invalid',authorization:'Bearer '+token,'content-type':'application/json'},body:'{}'});assert.equal(cross.status,403);
  if(as.revocation_endpoint){
   const revoke=await f.mf.dispatchFetch(as.revocation_endpoint,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:client,token,token_type_hint:'access_token'}).toString()});assert.equal(revoke.status,200,await revoke.clone().text());assert.equal((await rpc(f,token,'tools/list')).status,401);
  }else assert.fail('Missing revocation endpoint');
  const authReplay=await f.fetch('/oauth/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:write.payload.toString()});assert.ok(authReplay.status>=400);
 }finally{await f.mf.dispose();}
});
