/* Avatar photos are local to this device. Never upload to a server or repository.
   Cutouts are positioned approximately by category: no AI body reconstruction. */
(()=>{
 const q=id=>document.getElementById(id),key='tiny_wardrobe_avatar_device_v1';
 const photo=q('wardrobeAvatarPhoto'),placeholder=q('wardrobeAvatarPlaceholder'),layers=q('wardrobeAvatarLayers'),status=q('wardrobeAvatarStatus'),remove=q('wardrobeAvatarRemove');
 const stage=q('wardrobeAvatarStage'),size=q('wardrobePreviewSize'),sizeRow=q('wardrobePreviewSizeRow'),sizeOutput=q('wardrobePreviewSizeValue');
 let avatar='',selected=[],job=0;
 function previewSize(){const percent=Math.min(125,Math.max(75,Number(size.value)||100));layers.style.setProperty('--wardrobe-fit-scale',String(percent/100));sizeOutput.value=sizeOutput.textContent=percent+'%';}
 size.oninput=previewSize;
 photo.onload=()=>{if(photo.naturalWidth&&photo.naturalHeight)stage.style.setProperty('--wardrobe-stage-ratio',String(Math.max(.35,Math.min(1,photo.naturalWidth/photo.naturalHeight))))};
 previewSize();
 const valid=data=>typeof data==='string'&&data.length<=200000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(data);
 try{const saved=localStorage.getItem(key);if(valid(saved))avatar=saved}catch{}
 function render(){
  photo.hidden=!avatar;placeholder.hidden=!!avatar;remove.hidden=!avatar;
  if(avatar){if(photo.getAttribute('src')!==avatar)photo.src=avatar;}else{photo.removeAttribute('src');stage.style.removeProperty('--wardrobe-stage-ratio');}
  layers.replaceChildren();sizeRow.hidden=true;
  if(!avatar)return;
  const order=['Bottom','Top','Dress','Outerwear','Shoes','Jewellery','Accessory'];
  for(const item of [...selected].sort((a,b)=>order.indexOf(a.category)-order.indexOf(b.category))){
   if(!TinyWardrobeRules.cutout(item.cutout)||!item.cutout||!order.includes(item.category))continue;
   const img=document.createElement('img');img.src=item.cutout;img.alt=item.title;img.className='wardrobe-layer';img.dataset.category=item.category;layers.append(img);
  }
  sizeRow.hidden=!layers.childElementCount;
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
   localStorage.setItem(key,data);avatar=data;size.value='100';previewSize();render();status.textContent='Saved on this device. Preview only, not a fit simulation.';
  }catch(e){if(active===job)status.textContent=e.message||'Photo not saved.'}
  finally{if(url)URL.revokeObjectURL(url);if(active===job)e.target.value=''}
 };
 remove.onclick=()=>{if(!window.confirm('Remove the avatar photo from this device?'))return;++job;try{localStorage.removeItem(key);avatar='';render();status.textContent='Avatar removed from this device.'}catch{status.textContent='Could not remove the avatar.'}};
 document.addEventListener('tiny-wardrobe-selection',e=>{selected=Array.isArray(e.detail)?e.detail:[];render()});
 render();
})();
