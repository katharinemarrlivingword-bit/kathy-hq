/* Picture-button artwork belongs to this device, not to Tiny's public code,
   sync, backup, or any external service. Standard picture cues work without it. */
(()=>{
 const key='tiny_action_art_device_v1',root=document.documentElement,q=id=>document.getElementById(id);
 const input=q('tinyPictureArtwork'),remove=q('tinyPictureRemove'),status=q('tinyPictureStatus');
 const valid=data=>typeof data==='string'&&data.length<=320000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(data);
 let selected='',job=0;
 function display(){
  root.classList.toggle('tiny-custom-art',!!selected);
  if(selected)root.style.setProperty('--tiny-action-art','url("'+selected+'")');else root.style.removeProperty('--tiny-action-art');
  remove.hidden=!selected;
  status.textContent=selected?'Your illustrations are installed on this device.':'Standard picture buttons. Install your own artwork on this device.';
 }
 try{const saved=localStorage.getItem(key);if(valid(saved))selected=saved}catch{}
 display();
 input.onchange=async()=>{
  const file=input.files?.[0];if(!file)return;
  const current=++job;let url;
  try{
   if(!['image/webp','image/jpeg','image/png'].includes(file.type)||file.size>2000000)throw Error('Choose the Tiny artwork image (WebP, JPEG or PNG, under 2 MB).');
   url=URL.createObjectURL(file);const image=new Image();
   await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('Could not open this artwork image.'));image.src=url;});
   if(image.naturalWidth!==720||image.naturalHeight!==600)throw Error('Choose the 720 × 600 Tiny picture-button artwork file.');
   const canvas=document.createElement('canvas');canvas.width=720;canvas.height=600;
   const ctx=canvas.getContext('2d');ctx.fillStyle='#fff8ea';ctx.fillRect(0,0,720,600);ctx.drawImage(image,0,0);
   let data='';for(const quality of [.86,.7,.5,.32]){data=canvas.toDataURL('image/jpeg',quality);if(valid(data))break}
   if(!valid(data))throw Error('The image is too large to save on this device.');
   if(current!==job)return;
   localStorage.setItem(key,data);selected=data;display();
  }catch(error){if(current===job)status.textContent=error.message||'Artwork was not installed.'}
  finally{if(url)URL.revokeObjectURL(url);if(current===job)input.value=''}
 };
 remove.onclick=()=>{
  if(!window.confirm('Remove the picture-button artwork from this device?'))return;
  ++job;try{localStorage.removeItem(key);selected='';display()}catch{status.textContent='Could not remove artwork from this device.'}
 };
})();
