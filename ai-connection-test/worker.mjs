import {OAuthProvider,OAuthError,AuthorizationError,authorizationErrorRedirect} from '@cloudflare/workers-oauth-provider';
import {DurableObject} from 'cloudflare:workers';
import {WORKER_ORIGIN,RESOURCE,READ,WRITE,SCOPES,ITEMS,enabled,validProps,validAuthorization,isChatClient,isChatRedirect,boundedText,secureHeaders,response} from './policy.mjs';
import {handleMcp} from './mcp.mjs';

// Strictly independent SQLite storage; two permitted rows; no local or live Tiny binding.
export class SampleInbox extends DurableObject{
 constructor(ctx,env){
  super(ctx,env);
  this.sql=ctx.storage.sql;
  this.sql.exec('CREATE TABLE IF NOT EXISTS sample_inbox (id TEXT PRIMARY KEY, title TEXT NOT NULL, created INTEGER NOT NULL)');
 }
 _shape(row){return {id:'test-'+row.id,title:row.title,created:row.created,section:'inbox',submittedBy:'authenticated test connection',syntheticOnly:true};}
 list(){return this.sql.exec('SELECT id,title,created FROM sample_inbox ORDER BY created,id').toArray().map(row=>this._shape(row));}
 add(id){
  if(typeof id!=='string'||!Object.hasOwn(ITEMS,id))throw Error('Unknown sample');
  // The unique database key is atomic across concurrent requests and retries.
  const inserted=this.sql.exec('INSERT INTO sample_inbox (id,title,created) VALUES (?,?,?) ON CONFLICT(id) DO NOTHING RETURNING id,title,created',id,ITEMS[id],Date.now()).toArray();
  const row=inserted[0]||this.sql.exec('SELECT id,title,created FROM sample_inbox WHERE id=?',id).one();
  return {status:inserted.length?'created':'duplicate',item:this._shape(row)};
 }
}
const escape=value=>String(value).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const b64url=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const randomVerifier=()=>b64url(crypto.getRandomValues(new Uint8Array(32)));
const pkce=async v=>b64url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))));
const CALLBACK=WORKER_ORIGIN+'/github/callback';
function redirect(headers,location){headers.set('Location',location);return new Response(null,{status:302,headers});}
function consentPage(details,handle){
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tiny test connection</title>'+
 '<h1>Connect Tiny test</h1><p>Sample data only. No access to your actual notes, emails, calendars or clients.</p>'+
 '<p>Client: '+escape(details.clientName)+' ('+escape(details.clientDomain)+'). Access is sent to '+escape(details.redirectHost)+'.</p>'+
 '<form method="post" action="/authorize"><input type="hidden" name="handle" value="'+escape(handle)+'">'+
 '<p>Read two imaginary tasks and the sample inbox.</p>'+
 '<label><input type="checkbox" name="write" value="yes"> Also allow adding two fixed imaginary items.</label>'+
 '<p><button name="decision" value="approve">Allow and sign in with GitHub</button> <button name="decision" value="deny">Deny</button></p></form></html>';
}
async function authPage(req,env){
 const oauth=env.OAUTH_PROVIDER,url=new URL(req.url);
 if(url.pathname==='/authorize'&&req.method==='GET'){
  // Check the client URL before the library fetches a client metadata document.
  if(!isChatClient(url.searchParams.get('client_id'))||!isChatRedirect(url.searchParams.get('redirect_uri'))||
    url.searchParams.get('resource')!==RESOURCE)return response('This is a private ChatGPT-only test.',400);
  const parsed=await oauth.parseAuthRequest(req);
  if(!validAuthorization(parsed))return response('Unsupported test authorization',400);
  const details=await oauth.describeConsent(parsed);
  const consent=await oauth.beginConsent(parsed);
  consent.headers.set('Content-Type','text/html; charset=utf-8');
  consent.headers.set('Content-Security-Policy',"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  return new Response(consentPage(details,consent.handle),{headers:consent.headers});
 }
 if(url.pathname==='/authorize'&&req.method==='POST'){
  if(req.headers.get('origin')!==WORKER_ORIGIN||!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers.get('content-type')||''))return response('Invalid consent request',403);
  const form=new URLSearchParams(await boundedText(req,4096)),handle=form.get('handle');
  if(!handle||handle.length>200)return response('Invalid approval',400);
  if(form.get('decision')!=='approve'){
   const denied=await oauth.denyConsent(req,handle);
   return new Response(null,{status:302,headers:denied.headers});
  }
  // Only these two synthetic permissions are possible. No GitHub repository/email scopes.
  const approved=await oauth.approveConsent(req,handle,{scope:form.get('write')==='yes'?[READ,WRITE]:[READ]});
  if(!validAuthorization(approved.request))return response('Invalid approval',400);
  const verifier=randomVerifier();
  const upstream=await oauth.beginUpstream(approved.request,{data:{verifier},headers:approved.headers});
  const login=new URL('https://github.com/login/oauth/authorize');
  login.search=new URLSearchParams({client_id:env.GITHUB_CLIENT_ID,redirect_uri:CALLBACK,state:upstream.state,code_challenge:await pkce(verifier),code_challenge_method:'S256',scope:''}).toString();
  return redirect(upstream.headers,login.href);
 }
 if(url.pathname==='/github/callback'&&req.method==='GET'){
  const flow=await oauth.finishUpstream(req);
  if(!validAuthorization(flow.request))return response('Invalid sign-in',400);
  const deny=()=>redirect(flow.headers,authorizationErrorRedirect(flow.request,'access_denied'));
  const code=url.searchParams.get('code');
  if(url.searchParams.has('error')||!code||code.length>300||!flow.data?.verifier)return deny();
  const tokenResponse=await fetch('https://github.com/login/oauth/access_token',{method:'POST',redirect:'manual',
   headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},
   body:new URLSearchParams({client_id:env.GITHUB_CLIENT_ID,client_secret:env.GITHUB_CLIENT_SECRET,code,redirect_uri:CALLBACK,code_verifier:flow.data.verifier}),signal:AbortSignal.timeout(8000)});
  if(!tokenResponse.ok)return deny();
  const token=await tokenResponse.json();
  // Reject a credential with unexpected upstream OAuth scopes (a previous broad grant must not be reused).
  if(typeof token.access_token!=='string'||token.access_token.length>512||token.token_type?.toLowerCase()!=='bearer'||String(token.scope||'').trim())return deny();
  const profileResponse=await fetch('https://api.github.com/user',{redirect:'manual',headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token.access_token,'User-Agent':'Tiny-Connection-Test'},signal:AbortSignal.timeout(8000)});
  if(!profileResponse.ok)return deny();
  const profile=await profileResponse.json();
  // Only GitHub's verified immutable numeric user ID matters. Never store the upstream access token.
  if(!Number.isSafeInteger(profile.id)||String(profile.id)!==env.GITHUB_OWNER_ID)return deny();
  const grant=await oauth.completeAuthorization({request:flow.request,userId:String(profile.id),metadata:{syntheticOnly:true},
   scope:flow.request.scope,props:{ownerId:String(profile.id),epoch:env.AUTH_EPOCH,syntheticOnly:true}});
  return redirect(flow.headers,grant.redirectTo);
 }
 return response('Tiny connection test only.',404);
}
const provider=new OAuthProvider({
 apiRoute:'/mcp',apiHandler:{fetch:handleMcp},defaultHandler:{fetch:async(req,env)=>{
  try{return await authPage(req,env);}
  catch(error){if(error instanceof AuthorizationError&&error.redirectTo)return Response.redirect(error.redirectTo,302);return response('Sign-in could not be completed. Please start again.',400);}
 }},
 authorizeEndpoint:'/authorize',tokenEndpoint:'/oauth/token',
 clientIdMetadataDocumentEnabled:true,clientIdMetadataDocumentFallback:false,
 scopesSupported:[...SCOPES],requiredScopes:[READ],accessTokenTTL:900,refreshTokenTTL:3600,
 resourceMetadata:{resource:RESOURCE,authorization_servers:[WORKER_ORIGIN]},
 tokenExchangeCallback:({props,env})=>{if(!enabled(env)||!validProps(props,env))throw new OAuthError('invalid_grant',{description:'Connection was disabled or reset.'});}
});
export default {
 async fetch(req,env,ctx){
  try{
   const url=new URL(req.url);
   if(url.origin!==WORKER_ORIGIN)return response('Wrong test origin.',404);
   if(!enabled(env))return response('Tiny sample connection is not enabled.',503);
   // No query strings carrying bearer credentials; token issuance must be POST.
   for(const key of url.searchParams.keys())if(/^(access_token|token|client_secret|authorization)$/i.test(key))return response('Credentials in URLs are not allowed.',400);
   if(url.pathname==='/mcp'&&url.search)return response('Not found',404);
   if(req.headers.get('origin')&&req.headers.get('origin')!==WORKER_ORIGIN)return response('Origin not allowed',403);
   // Edge request limit. No access to private Tiny even if this service is attacked.
   const rate=await env.TEST_RATE_LIMIT.limit({key:'remote-test:'+(req.headers.get('CF-Connecting-IP')||'unknown')});
   if(!rate.success)return response('Test request limit reached.',429,{'Retry-After':'60'});
   // Bound protocol bodies before the library consumes them.
   let checked=req;
   if(req.method==='POST'){
    const body=await boundedText(req,8192);
    checked=new Request(req.url,{method:req.method,headers:req.headers,body});
   }
   const res=await provider.fetch(checked,env,ctx);
   const headers=new Headers(res.headers);
   for(const [key,value] of Object.entries(secureHeaders))headers.set(key,value);
   return new Response(res.body,{status:res.status,headers});
  }catch(error){return response(error instanceof RangeError?'Request too large.':'Test service unavailable.',error instanceof RangeError?413:503);}
 }
};
