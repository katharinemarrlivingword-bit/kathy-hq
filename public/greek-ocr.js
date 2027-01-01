/* Photos are downscaled in memory, read locally, and never saved or uploaded.
   Removing the short-lived frame also ends its worker on cancel/navigation. */
(()=>{
 function read(img,{signal,onProgress=()=>{}}={}){
  return new Promise((resolve,reject)=>{
   let frame,timer,done=false,photo,sent=false,reading=false;
   const finish=(error,result)=>{
    if(done)return;done=true;clearTimeout(timer);removeEventListener('message',receive);
    signal?.removeEventListener('abort',abort);frame?.remove();photo=null;
    error?reject(error):resolve(result);
   };
   const abort=()=>finish(new Error('Cancelled'));
   function receive(event){
    if(event.origin!==location.origin||event.source!==frame?.contentWindow||event.data?.channel!=='tiny-greek-ocr-v1')return;
    const message=event.data;
    if(message.kind==='ready'&&!sent){sent=true;frame.contentWindow.postMessage({channel:'tiny-greek-ocr-v1',kind:'read',photo},location.origin);}
    else if(message.kind==='reading'&&!reading){reading=true;onProgress('Reading your photo…');}
    else if(message.kind==='result'&&sent)finish(null,String(message.text||'').slice(0,160));
    else if(message.kind==='error')finish(new Error('OCR unavailable'));
   }
   if(signal?.aborted)return abort();
   const w=img.naturalWidth,h=img.naturalHeight;
   if(!w||!h||w*h>60000000)return finish(new Error('Photo too large'));
   timer=setTimeout(()=>finish(new Error('Photo reading timed out')),30000);
   signal?.addEventListener('abort',abort,{once:true});
   try{
    const canvas=document.createElement('canvas'),scale=Math.min(1,1600/Math.max(w,h));
    canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    canvas.toBlob(blob=>{
     canvas.width=canvas.height=1;
     if(done)return;
     if(!blob)return finish(new Error('Photo unavailable'));
     photo=blob;frame=document.createElement('iframe');frame.hidden=true;frame.title='Local Greek photo reading';
     frame.referrerPolicy='no-referrer';frame.setAttribute('sandbox','allow-scripts allow-same-origin');
     frame.src='/greek-ocr-frame.html';addEventListener('message',receive);document.body.append(frame);
    },'image/png');
   }catch(e){finish(e);}
  });
 }
 window.TinyGreekOCR={read};
})();
