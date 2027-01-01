/* A loopback-only fake backend. Never runs the production Worker. */
const {createServer}=require('node:http');
const {readFileSync,realpathSync,statSync}=require('node:fs');
const {resolve,extname,sep}=require('node:path');
const root=realpathSync(resolve(__dirname,'../public'));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.ico':'image/x-icon','.woff2':'font/woff2'};
const sample=(title,pinned,brainBank=false)=>({title,lines:[{text:title+' content',style:'text',checked:false}],pinned,brainBank,edited:100});
const fixture={weeks:{},recipes:[],cupboard:'',shopping:{},notes:{
 'old-inbox':sample('Former pinned inbox',true),
 'old-bank':sample('Former pinned bank',true,true),
 'bank-plain':sample('Regular bank',false,true)
},crm:{clients:{'client-sample':{name:'Sample Client',fields:{'Owner Name':'Sample Client','Client ID':'client-sample'}}},contractors:{'supplier-sample':{name:'Sample Supplier',fields:{'Company Name':'Sample Supplier','Contractor ID':'supplier-sample'}}},properties:{}}};
const manualScript=`<script>
if(!localStorage.getItem('kathy_food_planning_v1')){
 localStorage.setItem('kathy_food_planning_v1',${JSON.stringify(JSON.stringify(fixture))});
}
window.SpeechRecognition=undefined;window.webkitSpeechRecognition=undefined;
window.open=()=>null;
document.addEventListener('click',event=>{
 const target=event.target.closest('a[href],button');
 if(!target)return;
 if((target.matches('a[href]')&&new URL(target.href,location.href).origin!==location.origin)||
 ['connectGoogle','backupChoose'].includes(target.id)||target.closest('#sync')||
 target.matches('[data-go="sync"]')){
  event.preventDefault();event.stopImmediatePropagation();
  alert('Test preview only. Real accounts and data are not connected.');
 }
},true);
document.addEventListener('DOMContentLoaded',()=>{
 const bar=document.createElement('div');
 bar.style.cssText='position:relative;padding:9px;background:#713655;color:white;text-align:center;font:600 14px system-ui';
 bar.textContent='TEST COPY · Sample data only · Do not enter real information';
 document.body.prepend(bar);
});
</script>`;
const policy="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
function createPreview({manual=false,ocr=false}={}){
 const server=createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');
  let csp=policy;
  if(ocr){
   if(req.url==='/greek-ocr-frame.html')csp="default-src 'none'; script-src 'self'; connect-src 'self'; worker-src 'self'; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";
   else if(req.url==='/greek-ocr-assets/worker.min.js')csp="default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; object-src 'none'";
   else csp=policy.replace("frame-src 'none'","frame-src 'self'");
  }
  res.setHeader('Content-Security-Policy',csp);
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  res.setHeader('Referrer-Policy','no-referrer');
  // Do not accept cross-origin requests or arbitrary host names.
  if(req.headers.host!==('127.0.0.1:'+server.address().port)||
     (req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)){
   res.writeHead(403);return res.end('Preview is local only.');
  }
  let path;
  try {path=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);}
  catch{res.writeHead(400);return res.end('Bad path');}
  const json=(status,data)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(data));};
  if(path.startsWith('/api/')||path.startsWith('/.netlify/')){
   if(req.method==='GET'&&path.startsWith('/api/google-calendar/'))
    return json(200,{calendars:[],events:[]});
   return json(401,{error:'Test preview: no account is connected'});
  }
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);return res.end('Read only');}
  try{
   const file=realpathSync(resolve(root,'.'+(path==='/'?'/index.html':path)));
   if(!file.startsWith(root+sep)||!statSync(file).isFile())throw new Error('Not found');
   const type=mime[extname(file)]||'application/octet-stream';
   let body=readFileSync(file);
   if(manual&&file===resolve(root,'index.html')){
    body=body.toString('utf8').replace(/<head(?:\s[^>]*)?>/i,head=>head+manualScript);
   }
   res.writeHead(200,{'content-type':type});
   return res.end(req.method==='HEAD'?undefined:body);
  }catch{res.writeHead(404);res.end('Not found');}
 });
 return server;
}
module.exports={createPreview,fixture};
if(require.main===module){
 const server=createPreview({manual:true});
 server.listen(0,'127.0.0.1',()=>{
  const url='http://127.0.0.1:'+server.address().port+'/';
  console.log('Tiny TEST COPY (sample data only): '+url);
  console.log('Press Control-C to close this test server.');
  if(process.platform==='darwin')require('node:child_process').spawn('open',[url],{stdio:'ignore'}).on('error',()=>{});
 });
}
