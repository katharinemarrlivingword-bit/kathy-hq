// This worker is test-only. No reference to the production Worker or its bindings.
export const WORKER_ORIGIN='https://tiny-ai-connection-test.katharinemarrlivingword.workers.dev';
export const RESOURCE=WORKER_ORIGIN+'/mcp';
export const READ='sample:read', WRITE='sample:write';
export const SCOPES=Object.freeze([READ, WRITE]);
export const MAX_BODY=8192;
export const TASKS=Object.freeze([
 Object.freeze({id:'demo-task-1',title:'Review sample property report',status:'open',section:'inbox'}),
 Object.freeze({id:'demo-task-2',title:'Choose a sample weekend activity',status:'open',section:'inbox'})
]);
export const ITEMS=Object.freeze({
 'demo-follow-up':'Follow up on the sample property report',
 'demo-personal':'Review the sample weekend activity'
});
const cookieId=/^[A-Za-z0-9_-]{1,160}$/;
export function isChatClient(value){
 try{
  const u=new URL(value);
  if(u.protocol!=='https:'||u.host!=='chatgpt.com'||u.username||u.password||u.search||u.hash)return false;
  return u.pathname==='/oauth/client.json'||(/^\/oauth\/[^/]+\/client\.json$/.test(u.pathname)&&cookieId.test(u.pathname.split('/')[2]));
 }catch{return false}
}
export function isChatRedirect(value){
 try{
  const u=new URL(value);
  if(u.protocol!=='https:'||u.host!=='chatgpt.com'||u.username||u.password||u.search||u.hash)return false;
  return u.pathname==='/connector_platform_oauth_redirect'||(/^\/connector\/oauth\/[^/]+$/.test(u.pathname)&&cookieId.test(u.pathname.split('/')[3]));
 }catch{return false}
}
export function validAuthorization(request){
 return !!request&&isChatClient(request.clientId)&&isChatRedirect(request.redirectUri)&&request.resource===RESOURCE&&
 request.responseType==='code'&&request.codeChallengeMethod==='S256'&&typeof request.codeChallenge==='string'&&
 /^[A-Za-z0-9_-]{43}$/.test(request.codeChallenge)&&typeof request.state==='string'&&request.state.length>0&&
 Array.isArray(request.scope)&&request.scope.every(s=>SCOPES.includes(s));
}
export function enabled(env){
 return env.TINY_TEST_ENABLED==='true'&&/^[0-9]+$/.test(env.GITHUB_OWNER_ID||'')&&
 typeof env.GITHUB_CLIENT_ID==='string'&&env.GITHUB_CLIENT_ID.length>10&&
 typeof env.GITHUB_CLIENT_SECRET==='string'&&env.GITHUB_CLIENT_SECRET.length>20&&
 typeof env.AUTH_EPOCH==='string'&&env.AUTH_EPOCH.length>=32&&!!env.OAUTH_KV&&!!env.SAMPLE_STATE&&!!env.TEST_RATE_LIMIT;
}
export function validProps(props,env){
 return !!props&&props.syntheticOnly===true&&props.ownerId===env.GITHUB_OWNER_ID&&props.epoch===env.AUTH_EPOCH;
}
export function checkAuth(ctx,env,now=Date.now()){
 const a=ctx?.auth;
 if(!validProps(ctx?.props,env)||!a||a.userId!==env.GITHUB_OWNER_ID||a.audience!==RESOURCE||
 !isChatClient(a.clientId)||!Number.isFinite(a.expiresAt)||a.expiresAt<=Math.floor(now/1000))return 401;
 if(!a.scope?.includes(READ))return 403;
 return 200;
}
export const secureHeaders={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'};
export function response(text,status,headers={}){
 return new Response(text,{status,headers:{...secureHeaders,'Content-Type':'text/plain; charset=utf-8',...headers}});
}
export async function boundedText(req,max=MAX_BODY){
 const n=req.headers.get('content-length');
 if(n!==null&&(!/^\d+$/.test(n)||Number(n)>max))throw new RangeError('Body too large');
 if(!req.body)return '';
 const reader=req.body.getReader(), parts=[];let size=0;
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
   if(size>max){await reader.cancel();throw new RangeError('Body too large');}parts.push(value);}
 }finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;
 for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}
 return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
}
