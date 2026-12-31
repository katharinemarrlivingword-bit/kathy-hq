/* Avatar photos are local to this device. Never upload to a server or repository.
   Cutouts are positioned approximately by category: no AI body reconstruction. */
(()=>{
 const q=id=>document.getElementById(id),key='tiny_wardrobe_avatar_device_v1';
 const photo=q('wardrobeAvatarPhoto'),placeholder=q('wardrobeAvatarPlaceholder'),layers=q('wardrobeAvatarLayers'),status=q('wardrobeAvatarStatus'),remove=q('wardrobeAvatarRemove');
 const stage=q('wardrobeAvatarStage'),size=q('wardrobePreviewSize'),sizeRow=q('wardrobePreviewSizeRow'),sizeOutput=q('wardrobePreviewSizeValue');
 const layerStatus=q('wardrobeLayerStatus'),pickerLabel=q('wardrobeAvatarPickerLabel');
 let avatar='',selected=[],job=0,renderJob=0;
 const cached=new Map();
 function previewSize(){const percent=Math.min(125,Math.max(75,Number(size.value)||100));layers.style.setProperty('--wardrobe-fit-scale',String(percent/100));sizeOutput.value=sizeOutput.textContent=percent+'%';}
 size.oninput=previewSize;
 photo.onload=()=>{if(photo.naturalWidth&&photo.naturalHeight)stage.style.setProperty('--wardrobe-stage-ratio',String(Math.max(.35,Math.min(1,photo.naturalWidth/photo.naturalHeight))))};
 previewSize();
 const valid=data=>typeof data==='string'&&data.length<=200000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(data);
 try{const saved=localStorage.getItem(key);if(valid(saved))avatar=saved}catch{}
 function extractPreview(photo){
  return new Promise(resolve=>{
   if(!TinyWardrobeRules.photo(photo)||!photo)return resolve('');
   const img=new Image();
   img.onerror=()=>resolve('');
   img.onload=()=>{
    try{
     if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>1000000)return resolve('');
     const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
     const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
     resolve(TinyWardrobeRules.makeCutout(c,ctx));
    }catch{resolve('')}
   };
   img.src=photo;
  });
 }
 function render(){
  const current=++renderJob;
  photo.hidden=!avatar;placeholder.hidden=!!avatar;remove.hidden=!avatar;
  pickerLabel.textContent=avatar?'Change avatar':'Install my avatar';
  if(avatar){if(photo.getAttribute('src')!==avatar)photo.src=avatar;}else{photo.removeAttribute('src');stage.style.removeProperty('--wardrobe-stage-ratio');}
  layers.replaceChildren();sizeRow.hidden=true;layerStatus.hidden=true;
  // Only process selected local images, in memory. Never change the saved wardrobe.
  const currentPhotos=new Set(selected.map(item=>item.photo));
  for(const key of cached.keys())if(!currentPhotos.has(key))cached.delete(key);
  if(!avatar)return;
  const order=['Bottom','Top','Dress','Outerwear','Shoes','Jewellery','Accessory'];
  const list=[...selected].filter(item=>order.includes(item.category)).sort((a,b)=>order.indexOf(a.category)-order.indexOf(b.category));
  const pending=[];
  function paint(){
   if(current!==renderJob)return;
   layers.replaceChildren();
   let needsPhoto=0,processing=0;
   const count={};
   for(const item of list){
    const extracted=item.cutout||cached.get(item.photo);
    if(!extracted||!TinyWardrobeRules.cutout(extracted)){
     if(cached.get(item.photo)===undefined&&item.photo)processing++;
     else needsPhoto++;
     continue;
    }
    const pic=document.createElement('img');pic.src=extracted;pic.alt=item.title;pic.className='wardrobe-layer';pic.dataset.category=item.category;
    const index=count[item.category]||0;count[item.category]=index+1;
    if(index)pic.style.setProperty('--accessory-offset',String((index%2?1:-1)*Math.ceil(index/2)*5)+'%');
    layers.append(pic);
   }
   sizeRow.hidden=!layers.childElementCount;
   layerStatus.hidden=!needsPhoto&&!processing;
   layerStatus.textContent=processing?'Preparing clothes…':needsPhoto?needsPhoto+' item'+(needsPhoto===1?' needs':'s need')+' a clearer photo.':'';
  }
  for(const item of list){
   if(item.cutout||!item.photo||cached.has(item.photo)||pending.some(x=>x.photo===item.photo))continue;
   pending.push({photo:item.photo,result:extractPreview(item.photo)});
  }
  paint();
  for(const task of pending)task.result.then(value=>{
   if(current!==renderJob)return;
   cached.set(task.photo,value);paint();
  });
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
   // This device-only record is deliberately not part of sync or backup.
   localStorage.setItem(key,data);avatar=data;size.value='100';previewSize();render();status.textContent='Avatar ready. Photo preview only.';
  }catch(e){if(active===job)status.textContent=e.message||'Photo not saved.'}
  finally{if(url)URL.revokeObjectURL(url);if(active===job)e.target.value=''}
 };
 remove.onclick=()=>{if(!window.confirm('Remove the avatar photo from this device?'))return;++job;try{localStorage.removeItem(key);avatar='';render();status.textContent='Avatar removed from this device.'}catch{status.textContent='Could not remove the avatar.'}};
 document.addEventListener('tiny-wardrobe-selection',e=>{selected=Array.isArray(e.detail)?e.detail:[];render()});
 if(avatar)status.textContent='Avatar ready. Photo preview only.';
 render();
})();
