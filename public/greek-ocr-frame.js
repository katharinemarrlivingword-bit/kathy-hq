/* Short-lived OCR frame. Only accepts an image from its parent, never uploads it. */
(()=>{
 const origin=location.origin;let started=false,worker;
 const send=(kind,extra={})=>parent.postMessage({channel:'tiny-greek-ocr-v1',kind,...extra},origin);
 addEventListener('message',async event=>{
  if(event.origin!==origin||event.source!==parent||event.data?.channel!=='tiny-greek-ocr-v1'||event.data.kind!=='read'||started)return;
  started=true;
  try{
   const photo=event.data.photo;
   if(!window.Tesseract||!(photo instanceof Blob)||photo.type!=='image/png'||photo.size>12000000)throw new Error('Unavailable');
   const assets=new URL('/greek-ocr-assets/',location.origin).href;
   let failed;
   const error=new Promise((_,reject)=>{failed=reject;});
   const job=(async()=>{
    worker=await Tesseract.createWorker('ell',1,{workerPath:assets+'worker.min.js',corePath:assets+'tesseract-core-lstm.wasm.js',langPath:assets,workerBlobURL:false,cacheMethod:'none',gzip:true,errorHandler:()=>failed(new Error('OCR unavailable')),logger:m=>{if(m.status==='recognizing text')send('reading');}});
    const result=await worker.recognize(photo);
    return String(result.data?.text||'').replace(/\s+/g,' ').trim().slice(0,160);
   })();
   const text=await Promise.race([job,error]);
   send('result',{text});
  }catch{send('error');}
  finally{try{await worker?.terminate();}catch{}}
 });
 if(window.Tesseract)send('ready');else send('error');
})();
