/* Read-only check of the WHOLE authenticated Cloudflare account's Worker list.
   Credentials arrive via stdin and are used only for the official API. Never
   print the token, account contents, or the raw error body. */
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const TEST='tiny-ai-connection-test', LIVE='kathy-hq';
export async function checkNewWorker(account,credential,request=fetch){
 if(!/^[a-f0-9]{32}$/i.test(account)||!['oauth','api_token'].includes(credential?.type)||
    typeof credential.token!=='string'||!credential.token.trim())throw Error('Cloudflare authentication could not be verified.');
 const names=new Set();
 let totalPages, totalCount;
 for(let page=1;page<=100;page++){
  const url=new URL('https://api.cloudflare.com/client/v4/accounts/'+account+'/workers/workers');
  url.searchParams.set('page',String(page));url.searchParams.set('per_page','100');
  let res;
  try{res=await request(url,{headers:{Authorization:'Bearer '+credential.token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(20000)});}
  catch{throw Error('Cloudflare worker listing could not be reached.');}
  if(!res.ok)throw Error('Cloudflare worker listing returned HTTP '+res.status+'.');
  let data;
  try{data=await res.json();}catch{throw Error('Cloudflare returned an unrecognised worker list.');}
  const info=data?.result_info;
  if(data?.success!==true||!Array.isArray(data.result)||!info||info.page!==page||info.count!==data.result.length||
    !Number.isSafeInteger(info.total_pages)||info.total_pages<1||info.total_pages>100||
    !Number.isSafeInteger(info.total_count)||info.total_count<0)throw Error('Cloudflare did not return a verifiably complete worker list.');
  if(page===1){totalCount=info.total_count;totalPages=info.total_pages;}
  if(info.total_count!==totalCount||info.total_pages!==totalPages)throw Error('The Cloudflare account changed during the check.');
  for(const row of data.result){
   if(typeof row?.name!=='string'||!row.name||names.has(row.name))throw Error('Cloudflare returned an ambiguous worker list.');
   if(row.name===TEST)throw Error('The test Worker already exists. It will not be overwritten.');
   names.add(row.name);
  }
  if(page===totalPages){
   if(names.size!==totalCount||!names.has(LIVE))throw Error('Could not confirm the intended account and full worker list.');
   return true;
  }
 }
 throw Error('Could not complete the Cloudflare worker listing.');
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{
  await checkNewWorker(process.argv[2],JSON.parse(readFileSync(0,'utf8')));
  console.log('Verified: existing Tiny found; separate test Worker does not exist.');
 }catch(e){console.error('Stopped: '+(e instanceof SyntaxError?'Could not read the private Wrangler authentication response.':e.message));process.exitCode=1;}
}
