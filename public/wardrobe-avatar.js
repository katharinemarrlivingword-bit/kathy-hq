/* Avatar and individual preview fits stay on this device. Clothes are local photos, not a fabric simulation. */
(()=>{
 const q=id=>document.getElementById(id),key='tiny_wardrobe_avatar_device_v1',fitKey='tiny_wardrobe_fit_device_v1',fit=TinyWardrobeFit;
 const photo=q('wardrobeAvatarPhoto'),placeholder=q('wardrobeAvatarPlaceholder'),layers=q('wardrobeAvatarLayers'),status=q('wardrobeAvatarStatus'),remove=q('wardrobeAvatarRemove');
 const stage=q('wardrobeAvatarStage'),size=q('wardrobePreviewSize'),sizeRow=q('wardrobePreviewSizeRow'),sizeOutput=q('wardrobePreviewSizeValue');
 const adjustButton=q('wardrobeFitAdjust'),fitPanel=q('wardrobeFitPanel'),fitItems=q('wardrobeFitItems'),fitReset=q('wardrobeFitReset');
 const layerStatus=q('wardrobeLayerStatus'),pickerLabel=q('wardrobeAvatarPickerLabel');
 let avatar='',avatarStamp='',stageRatio=.553,selected=[],job=0,renderJob=0,adjusting=false,activeId='';
 const cached=new Map(),shapes=new Map(),deviceAdjustments=new Map(),visible=new Map();
 const valid=data=>typeof data==='string'&&data.length<=200000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(data);
 try{const saved=localStorage.getItem(key);if(valid(saved)){avatar=saved;avatarStamp=fit.signature(saved)}}catch{}
 const stamp=item=>fit.signature(avatarStamp,item.category,item.photo,item.cutout||'');
 function getFit(item){
  if(!item)return fit.defaults;
  const signature=stamp(item),temporary=deviceAdjustments.get(item.id);
  if(temporary?.signature===signature)return temporary;
  try{const saved=fit.parse(localStorage.getItem(fitKey))[item.id];if(saved?.signature===signature)return saved;}catch{}
  return fit.defaults;
 }
 function putFit(item,value){
  const signature=stamp(item),next=fit.normalise(value);
  deviceAdjustments.set(item.id,{signature,...next});
  try{localStorage.setItem(fitKey,fit.serialize(fit.parse(localStorage.getItem(fitKey)),item.id,signature,next));}
  catch{status.textContent='Fit adjusted for this session only.';}
 }
 function layout(entry){
  const {item,pic,extracted,index}=entry;
  const r=fit.rect(item.category,item.title,shapes.get(extracted),stageRatio,index,getFit(item));
  if(!r)return;
  for(const k of ['left','top','width','height'])pic.style[k]=(r[k]*100).toFixed(3)+'%';
  pic.style.bottom='auto';
 }
 photo.onload=()=>{
  if(photo.naturalWidth&&photo.naturalHeight){stageRatio=Math.max(.35,Math.min(1,photo.naturalWidth/photo.naturalHeight));stage.style.setProperty('--wardrobe-stage-ratio',String(stageRatio));for(const entry of visible.values())layout(entry);}
 };
 function controls(rebuild=true){
  const ids=[...visible.keys()];if(!ids.includes(activeId))activeId=ids.at(-1)||'';
  const target=visible.get(activeId)?.item,value=getFit(target);
  adjustButton.hidden=!target;fitPanel.hidden=!target||!adjusting;sizeRow.hidden=fitPanel.hidden;
  adjustButton.setAttribute('aria-expanded',String(!fitPanel.hidden));adjustButton.textContent=adjusting&&target?'Done adjusting':'Adjust fit';
  if(!target)return;
  const p=Math.round(value.scale*100);size.value=String(p);sizeOutput.value=sizeOutput.textContent=p+'%';
  // Retain the existing scale feedback value for the selected adjustment.
  layers.style.setProperty('--wardrobe-fit-scale',String(value.scale));
  if(rebuild){
   fitItems.replaceChildren();
   if(ids.length>1)for(const [id,entry] of visible){
    const b=document.createElement('button');b.type='button';b.textContent=entry.item.title;b.setAttribute('aria-pressed',String(id===activeId));
    b.onclick=()=>{activeId=id;controls();};fitItems.append(b);
   }
   fitItems.hidden=ids.length<2;
  }
 }
 function changeFit(fn){const entry=visible.get(activeId);if(!entry)return;putFit(entry.item,fn(getFit(entry.item)));layout(entry);controls(false);}
 size.oninput=()=>changeFit(value=>({...value,scale:Number(size.value)/100}));
 adjustButton.onclick=()=>{adjusting=!adjusting;controls();};
 fitReset.onclick=()=>changeFit(()=>fit.defaults);
 for(const b of fitPanel.querySelectorAll('[data-fit-move]'))b.onclick=()=>{const [x,y]=b.dataset.fitMove.split(',').map(Number);changeFit(v=>({...v,dx:Math.round((v.dx+x*.015)*1000)/1000,dy:Math.round((v.dy+y*.015)*1000)/1000}));};
 function extractPreview(photo){
  return new Promise(resolve=>{
   if(!TinyWardrobeRules.photo(photo)||!photo)return resolve('');
   const img=new Image();img.onerror=()=>resolve('');img.onload=()=>{
    try{if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>1000000)return resolve('');
     const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
     const ctx=c.getContext('2d');ctx.drawImage(img,0,0);resolve(TinyWardrobeRules.makeCutout(c,ctx));
    }catch{resolve('')}
   };img.src=photo;
  });
 }
 function analyze(pic,extracted){
  if(shapes.has(extracted))return;
  if(!pic.naturalWidth||!pic.naturalHeight||pic.naturalWidth*pic.naturalHeight>1000000)return;
  try{const c=document.createElement('canvas');c.width=pic.naturalWidth;c.height=pic.naturalHeight;
   const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(pic,0,0);
   const result=fit.silhouette(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height);
   if(result)shapes.set(extracted,result);
  }catch{}
 }
 function render(){
  const current=++renderJob;
  photo.hidden=!avatar;placeholder.hidden=!!avatar;remove.hidden=!avatar;
  pickerLabel.textContent=avatar?'Change avatar':'Install my avatar';
  if(avatar){if(photo.getAttribute('src')!==avatar)photo.src=avatar;}else{photo.removeAttribute('src');stage.style.removeProperty('--wardrobe-stage-ratio');}
  layers.replaceChildren();visible.clear();layerStatus.hidden=true;
  // Only process selected local images, in memory. Never change saved wardrobe records.
  const currentPhotos=new Set(selected.map(item=>item.photo));
  for(const k of cached.keys())if(!currentPhotos.has(k))cached.delete(k);
  const currentCutouts=new Set(selected.map(item=>item.cutout||cached.get(item.photo)));
  for(const k of shapes.keys())if(!currentCutouts.has(k))shapes.delete(k);
  for(const k of deviceAdjustments.keys())if(!selected.some(item=>item.id===k))deviceAdjustments.delete(k);
  if(!avatar){adjusting=false;controls();return;}
  const order=['Bottom','Top','Dress','Outerwear','Shoes','Jewellery','Accessory'];
  const list=[...selected].filter(item=>order.includes(item.category)).sort((a,b)=>order.indexOf(a.category)-order.indexOf(b.category));
  const pending=[];
  function paint(){
   if(current!==renderJob)return;
   layers.replaceChildren();visible.clear();
   let needsPhoto=0,processing=0;const count={};
   for(const item of list){
    const extracted=item.cutout||cached.get(item.photo);
    if(!extracted||!TinyWardrobeRules.cutout(extracted)){
     if(cached.get(item.photo)===undefined&&item.photo)processing++;else needsPhoto++;continue;
    }
    const pic=document.createElement('img');pic.alt=item.title;pic.className='wardrobe-layer';pic.dataset.category=item.category;
    const index=count[item.category]||0;count[item.category]=index+1;
    const entry={pic,item,extracted,index};visible.set(item.id,entry);layout(entry);
    pic.onload=()=>{if(current!==renderJob||visible.get(item.id)!==entry)return;analyze(pic,extracted);layout(entry);};
    pic.onerror=()=>{if(current!==renderJob||visible.get(item.id)!==entry)return;pic.remove();visible.delete(item.id);layerStatus.hidden=false;layerStatus.textContent='One clothing photo could not be displayed.';controls();};
    pic.src=extracted;layers.append(pic);
   }
   if(!visible.size&&!processing)adjusting=false;
   controls();layerStatus.hidden=!needsPhoto&&!processing;
   layerStatus.textContent=processing?'Preparing clothes…':needsPhoto?needsPhoto+' item'+(needsPhoto===1?' needs':'s need')+' a clearer photo.':'';
  }
  for(const item of list){
   if(item.cutout||!item.photo||cached.has(item.photo)||pending.some(x=>x.photo===item.photo))continue;
   pending.push({photo:item.photo,result:extractPreview(item.photo)});
  }
  paint();
  for(const task of pending)task.result.then(value=>{if(current!==renderJob)return;cached.set(task.photo,value);paint();});
 }
 q('wardrobeAvatarInput').onchange=async e=>{
  const file=e.target.files?.[0];if(!file)return;
  const active=++job;let url;
  try{
   if(!file.type.startsWith('image/')||file.size>20000000)throw Error('Choose an image under 20 MB.');
   url=URL.createObjectURL(file);const img=new Image();
   await new Promise((ok,fail)=>{img.onload=ok;img.onerror=()=>fail(Error('Photo could not be opened. Try a JPEG.'));img.src=url});
   if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>60000000)throw Error('Choose a smaller image.');
   const canvas=document.createElement('canvas'),scale=Math.min(1,700/Math.max(img.naturalWidth,img.naturalHeight));
   canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
   const ctx=canvas.getContext('2d');ctx.fillStyle='#fff8ed';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
   let data='';for(const quality of [.85,.65,.45,.25]){data=canvas.toDataURL('image/jpeg',quality);if(valid(data))break}
   if(!valid(data))throw Error('Try a smaller photo.');
   if(active!==job)return;
   localStorage.setItem(key,data);avatar=data;avatarStamp=fit.signature(data);deviceAdjustments.clear();adjusting=false;render();status.textContent='Avatar ready. Photo preview only.';
  }catch(e){if(active===job)status.textContent=e.message||'Photo not saved.'}
  finally{if(url)URL.revokeObjectURL(url);if(active===job)e.target.value=''}
 };
 remove.onclick=()=>{if(!window.confirm('Remove the avatar photo from this device?'))return;++job;try{localStorage.removeItem(key);avatar='';avatarStamp='';deviceAdjustments.clear();render();status.textContent='Avatar removed from this device.'}catch{status.textContent='Could not remove the avatar.'}};
 document.addEventListener('tiny-wardrobe-selection',e=>{const next=Array.isArray(e.detail)?e.detail:[];const added=next.filter(item=>!selected.some(previous=>previous.id===item.id));if(added.length)activeId=added.at(-1).id;selected=next;render()});
 if(avatar)status.textContent='Avatar ready. Photo preview only.';
 render();
})();
