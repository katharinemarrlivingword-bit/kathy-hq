/* Reserve only a NEW test Worker. Cloudflare's create-only API rejects an
   existing name atomically (HTTP 409), regardless of account list pagination.
   Credentials arrive via stdin and never leave the official Cloudflare API. */
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const TEST='tiny-ai-connection-test', LIVE='kathy-hq';
const LIVE_ORIGIN='https://kathy-hq.katharinemarrlivingword.workers.dev';
const TEST_ORIGIN='https://tiny-ai-connection-test.katharinemarrlivingword.workers.dev';
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{16,128}$/.test(id)&&id!==TEST&&id!==LIVE;
function context(account,credential,request){
 if(!/^[a-f0-9]{32}$/i.test(account)||!['oauth','api_token'].includes(credential?.type)||
    typeof credential.token!=='string'||!credential.token.trim())throw Error('Cloudflare authentication could not be verified.');
 return async (suffix,method='GET',body)=>{
  const url=new URL('https://api.cloudflare.com/client/v4/accounts/'+account+'/workers/workers'+suffix);
  let res;
  try{res=await request(url,{method,headers:{Authorization:'Bearer '+credential.token,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(20000)});}
  catch{throw Error('Cloudflare could not be reached. Stop and review the test Worker before retrying.');}
  if(method==='POST'&&res.status===409)throw Error('The test Worker name already exists. It will not be overwritten.');
  if(!res.ok)throw Error('Cloudflare returned HTTP '+res.status+'.');
  let data;
  try{data=await res.json();}catch{throw Error('Cloudflare returned an unrecognised response.');}
  if(data?.success!==true||!data.result||typeof data.result!=='object'||Array.isArray(data.result))throw Error('Cloudflare did not confirm the requested operation.');
  return data.result;
 };
}
function checkOrigin(worker,origin){
 // Older responses omit subdomain.url. If returned, it must be the expected
 // address. The owner has already confirmed the account's exact subdomain.
 if(worker.subdomain?.url!=null){
  let actual;
  try{actual=new URL(worker.subdomain.url);}catch{throw Error('Cloudflare returned an unrecognised Worker address.');}
  if(actual.origin!==origin)throw Error('Cloudflare returned a different Worker address.');
 }
}
export async function verifyAccount(account,credential,request=fetch){
 const api=context(account,credential,request);
 const live=await api('/'+LIVE);
 if(live.name!==LIVE)throw Error('Could not confirm the intended account.');
 checkOrigin(live,LIVE_ORIGIN);
 return true;
}
export async function reserveNewWorker(account,credential,request=fetch){
 await verifyAccount(account,credential,request);
 const api=context(account,credential,request);
 const worker=await api('','POST',{name:TEST,logpush:false,observability:{enabled:false},subdomain:{enabled:false,previews_enabled:false}});
 if(worker.name!==TEST||!validId(worker.id)||worker.deployed_on!=null||
    worker.subdomain?.enabled===true||worker.subdomain?.previews_enabled===true)throw Error('Cloudflare did not confirm a new, disabled test Worker.');
 checkOrigin(worker,TEST_ORIGIN);
 return worker.id;
}
export async function verifyReservation(account,credential,id,request=fetch){
 if(!validId(id))throw Error('The reserved Worker ID is invalid.');
 const api=context(account,credential,request);
 const worker=await api('/'+TEST);
 if(worker.name!==TEST||worker.id!==id||worker.deployed_on!=null||
    worker.subdomain?.enabled===true||worker.subdomain?.previews_enabled===true)throw Error('The test Worker no longer matches the new unused reservation.');
 checkOrigin(worker,TEST_ORIGIN);
 return true;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{
  const [, ,account,mode,id]=process.argv;
  const credential=JSON.parse(readFileSync(0,'utf8'));
  if(mode==='account'){await verifyAccount(account,credential);console.error('Verified the intended Cloudflare account.');}
  else if(mode==='reserve'){console.log(await reserveNewWorker(account,credential));}
  else if(mode==='verify'){await verifyReservation(account,credential,id);console.error('Verified the new, unused test Worker reservation.');}
  else throw Error('Unrecognised safety check.');
 }catch(e){console.error('Stopped: '+(e instanceof SyntaxError?'Could not read the private Wrangler authentication response.':e.message));process.exitCode=1;}
}
