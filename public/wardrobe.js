/* Build photo boards entirely in the browser; never retain original photo files. */
(() => {
 const q=id=>document.getElementById(id), rules=TinyWardrobeRules, read=()=>notesFoodActions.read('notes');
 const editor=q('wardrobeItemEditor'),form=q('wardrobeItemForm'),photoInput=q('wardrobePhoto'),itemStatus=q('wardrobeItemStatus');
 const planStatus=q('wardrobePlanStatus'),selection=new Set();
 let editId,editSnapshot,thumbnail='',cutout='',photoJob=0,processing=false,limit=24,outfitLimit=12,archiveLimit=12;
 const editorDraftKey='tiny_wardrobe_item_draft_v1';
 let draftBaseline=null,newItemId='wardrobe-item:'+crypto.randomUUID();
 const validId=id=>typeof id==='string'&&/^wardrobe-item:[a-f0-9-]{36}$/i.test(id);
 function meaningfulDraft(){return !!(editId||q('wardrobeName').value.trim()||thumbnail||cutout||q('wardrobeCategory').value!==q('wardrobeCategory').options[0].value);}
 function draftControls(){q('wardrobeEditorTitle').textContent=editId?'Edit wardrobe item':meaningfulDraft()?'Continue adding an item':'Add a wardrobe item';q('wardrobeCancelItem').hidden=!meaningfulDraft();q('wardrobeCancelItem').textContent=editId?'Cancel edit':'Discard draft';}
 function storeDraft(){
  draftControls();try{
   if(localStorage.getItem(editorDraftKey)!==draftBaseline)throw Error('Another tab has changed your wardrobe draft. Keep this page open.');
   if(!meaningfulDraft()){localStorage.removeItem(editorDraftKey);draftBaseline=null;itemStatus.textContent='';return true;}
   const data={version:1,id:editId||newItemId,edit:!!editId,snapshot:editSnapshot||'',name:q('wardrobeName').value,category:q('wardrobeCategory').value,photo:thumbnail,cutout};
   const raw=JSON.stringify(data);localStorage.setItem(editorDraftKey,raw);draftBaseline=raw;itemStatus.textContent='Draft saved on this device.';return true;
  }catch(error){itemStatus.textContent=error.message==='Another tab has changed your wardrobe draft. Keep this page open.'?error.message:'Draft could not be saved. Keep this page open.';return false;}
 }
 function clearDraft(){try{if(localStorage.getItem(editorDraftKey)!==draftBaseline)return false;localStorage.removeItem(editorDraftKey);draftBaseline=null;return true;}catch{return false;}}
 function restoreDraft(){
  try{
   draftBaseline=localStorage.getItem(editorDraftKey);if(!draftBaseline)return;
   const d=JSON.parse(draftBaseline);if(!d||d.version!==1||!validId(d.id)||typeof d.edit!=='boolean'||typeof d.name!=='string'||d.name.length>120||!rules.categories.includes(d.category)||!rules.photo(d.photo)||!rules.cutout(d.cutout))throw Error('Invalid draft');
   const existing=read()[d.id];
   if(d.edit){const original=JSON.parse(d.snapshot);if(!rules.recognized(d.id,original)||original.wardrobe.kind!=='item')throw Error('Invalid edit snapshot');editId=d.id;editSnapshot=d.snapshot;}
   else if(existing&&rules.recognized(d.id,existing)&&existing.wardrobe.kind==='item'&&existing.title===d.name.trim()&&existing.wardrobe.category===d.category&&existing.wardrobe.photo===d.photo&&(existing.wardrobe.cutout||'')===d.cutout){clearDraft();return;}
   else if(!existing)newItemId=d.id;
   q('wardrobeName').value=d.name;q('wardrobeCategory').value=d.category;thumbnail=d.photo;cutout=d.cutout;syncChips();showPhoto();draftControls();editor.open=true;q('wardrobeSaveItem').textContent=editId?'Save changes':'Save item';
   itemStatus.textContent=editId&&JSON.stringify(existing)!==editSnapshot?'This item changed on another device. Your draft is preserved.':'Draft restored on this device.';
  }catch{editor.open=true;itemStatus.textContent='Could not restore the draft. Your saved wardrobe is unchanged.';}
 }
 function textNode(tag,text,className){const el=document.createElement(tag);el.textContent=text;if(className)el.className=className;return el}
 function button(text,click){const el=textNode('button',text);el.type='button';el.onclick=click;return el}
 function imageTile(item){
  const el=document.createElement('div');el.className='wardrobe-tile-media';
  if(item&&item.wardrobe.photo&&rules.photo(item.wardrobe.photo)){
   const img=document.createElement('img');img.src=item.wardrobe.photo;img.alt=item.title;img.loading='lazy';el.append(img);
  }else el.textContent=item?.wardrobe.category||'Item unavailable';
  return el;
 }
 function save(next,status,message){
  const previous=read();
  let existingBytes;
  try{existingBytes=new TextEncoder().encode((localStorage.getItem('kathy_food_planning_v1')||'')+(localStorage.getItem('kathy_local_inbox')||'')).byteLength;}
  catch{status.textContent='Could not check the saved data. Nothing was changed.';return false;}
  const error=rules.capacity(previous,next,existingBytes);
  if(error){status.textContent=error;return false}
  return notesFoodActions.update('notes',next,status,message);
 }
 function showPhoto(){
  const img=q('wardrobePhotoPreview');img.hidden=!thumbnail;
  if(thumbnail)img.src=thumbnail;else img.removeAttribute('src');
  q('wardrobeRemovePhoto').hidden=!thumbnail;
  const cut=q('wardrobeCutoutPreview');cut.hidden=!cutout;if(cutout)cut.src=cutout;else cut.removeAttribute('src');q('wardrobeUseOriginal').hidden=!cutout;
 }
 function resetItem(){
  ++photoJob;processing=false;editId=editSnapshot=undefined;thumbnail='';cutout='';newItemId='wardrobe-item:'+crypto.randomUUID();
  form.reset();syncChips();q('wardrobeSaveItem').disabled=false;q('wardrobeCancelItem').hidden=true;
  q('wardrobeEditorTitle').textContent='Add a wardrobe item';q('wardrobeSaveItem').textContent='Save item';itemStatus.textContent='';
  showPhoto();draftControls();
 }
 function edit(id){
  const note=read()[id];
  if(!rules.recognized(id,note)||note.wardrobe.kind!=='item')return;
  // Do not silently replace an in-progress form.
  if((meaningfulDraft()||processing)&&!window.confirm('Replace the unsaved wardrobe form?'))return;
  if(!clearDraft()){itemStatus.textContent='Could not clear the previous draft. Your saved wardrobe is unchanged.';return;}
  resetItem();editId=id;editSnapshot=JSON.stringify(note);thumbnail=note.wardrobe.photo;cutout=note.wardrobe.cutout||'';
  q('wardrobeCategory').value=note.wardrobe.category;syncChips();q('wardrobeName').value=note.title;
  q('wardrobeEditorTitle').textContent='Edit wardrobe item';q('wardrobeSaveItem').textContent='Save changes';
  q('wardrobeCancelItem').hidden=false;editor.open=true;showPhoto();q('wardrobeName').focus();
  editor.scrollIntoView({block:'start'});storeDraft();
 }
 async function photoFromFile(file){
  const kinds=['image/jpeg','image/png','image/webp','image/heic','image/heif','image/avif'];
  if(!file||file.size>20*1024*1024||!kinds.includes(file.type))throw Error('Choose a JPEG, PNG, WebP or supported phone photo under 20 MB.');
  const url=URL.createObjectURL(file);
  try{
   const img=new Image();
   await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('This browser cannot read that photo. Try a JPEG or screenshot.'));img.src=url;});
   const w=img.naturalWidth,h=img.naturalHeight;
   if(!w||!h||w*h>60000000)throw Error('This photo is too large. Try a smaller photo.');
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
   if(!ctx)throw Error('This browser could not make a thumbnail.');
   for(const size of [256,192,144,112]){
    const scale=Math.min(1,size/Math.max(w,h));
    canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
    ctx.fillStyle='#fffaf5';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    for(const quality of [.78,.6,.42,.28]){
     const data=canvas.toDataURL('image/jpeg',quality);
     if(data&&rules.photo(data))return {thumbnail:data,cutout:makeCutout(canvas,ctx)};
    }
   }
   throw Error('This photo could not be made small enough. Try another photo.');
  }finally{URL.revokeObjectURL(url);}
 }
 photoInput.onchange=async()=>{
  const file=photoInput.files?.[0];if(!file)return;
  const job=++photoJob;processing=true;q('wardrobeSaveItem').disabled=true;itemStatus.textContent='Making a small private thumbnail…';
  try{
   const data=await photoFromFile(file);if(job!==photoJob)return;
   thumbnail=data.thumbnail;cutout=data.cutout;showPhoto();if(storeDraft())itemStatus.textContent=cutout?'Photo and cutout ready. Draft saved.':'Photo ready. Draft saved.';
  }catch(e){if(job===photoJob)itemStatus.textContent=e.message||'Could not read that photo.';}
  finally{if(job===photoJob){processing=false;q('wardrobeSaveItem').disabled=false;photoInput.value='';}}
 };
 q('wardrobeRemovePhoto').onclick=()=>{++photoJob;processing=false;thumbnail='';cutout='';photoInput.value='';q('wardrobeSaveItem').disabled=false;showPhoto();storeDraft()};
 q('wardrobeUseOriginal').onclick=()=>{cutout='';showPhoto();storeDraft();};
 q('wardrobeCancelItem').onclick=()=>{if(!window.confirm('Discard this wardrobe draft?'))return;if(!clearDraft()){itemStatus.textContent='Could not discard this draft. Your saved wardrobe is unchanged.';return;}resetItem();editor.open=false;};
 q('wardrobeName').addEventListener('input',storeDraft);
 form.onsubmit=e=>{
  e.preventDefault();if(processing)return;
  const notes=read(),old=editId?notes[editId]:undefined;
  if(editId&&JSON.stringify(old)!==editSnapshot){itemStatus.textContent='This item changed on another device. Your draft is still here. Cancel edit and reopen it to review.';return}
  const note=rules.makeItem({name:q('wardrobeName').value,category:q('wardrobeCategory').value,photo:thumbnail,cutout},Date.now(),old);
  if(!note){itemStatus.textContent='Enter a name and choose a category.';return}
  const id=editId||newItemId;if(!editId&&notes[id]){itemStatus.textContent='This draft was already saved. Reopen the item to edit it.';return;}
  if(save({...notes,[id]:note},itemStatus,'Item saved.')){clearDraft();resetItem();editor.open=false;planStatus.textContent='Saved to your wardrobe.';draw();}
 };
 function toggle(id){
  if(selection.has(id))selection.delete(id);
  else if(selection.size<rules.MAX_SELECTION)selection.add(id);
  else {planStatus.textContent='Keep the outfit to 12 items or fewer.';return}
  planStatus.textContent='';draw();
 }
 function archive(id,value){
  const notes=read(),next=rules.archive(id,notes[id],value,Date.now());
  if(!next)return;
  if(save({...notes,[id]:next},planStatus,value?'Archived. Saved outfit references are kept.':'Restored.')){if(value)selection.delete(id);draw()}
 }
 function itemCard(id,n,board=false){
  const card=document.createElement('article');card.className='wardrobe-card';
  card.append(imageTile(n),textNode('strong',n.title),textNode('span',n.wardrobe.category,'note'));
  const selected=selection.has(id);
  const add=button(board||selected?'Remove': 'Add to outfit',()=>toggle(id));
  add.setAttribute('aria-label',(selected?'Remove ':'Add ')+n.title+(selected?' from outfit':' to outfit'));
  add.setAttribute('aria-pressed',String(selected));card.append(add);
  if(!board){
   const manage=document.createElement('div');manage.className='wardrobe-manage';
   manage.append(button('Edit',()=>edit(id)),button('Archive',()=>archive(id,true)));card.append(manage);
  }else if(n.wardrobe.archived)card.append(textNode('span','Archived item','note'));
  return card;
 }
 function dateOffset(days){
  const d=new Date();d.setDate(d.getDate()+days);
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
 }
 const tomorrow=()=>dateOffset(1);
 q('wardrobeDate').value=tomorrow();
 q('wardrobeToday').onclick=()=>{q('wardrobeDate').value=dateOffset(0)};
 q('wardrobeTomorrow').onclick=()=>{q('wardrobeDate').value=tomorrow()};
 q('wardrobeClear').onclick=()=>{selection.clear();planStatus.textContent='Selection cleared.';draw()};
 q('wardrobeSuggest').onclick=()=>{
  if(selection.size&&!window.confirm('Replace the current outfit selection?'))return;
  const ids=rules.suggestion(read());
  if(!ids.length){planStatus.textContent='Add a few clothes first, then Tiny can suggest a combination.';return}
  selection.clear();ids.forEach(id=>selection.add(id));planStatus.textContent='A starting combination from your wardrobe. Swap anything you like.';draw();
 };
 q('wardrobeOutfitForm').onsubmit=e=>{
  e.preventDefault();
  const notes=read(),note=rules.makeOutfit({name:q('wardrobeOutfitName').value,date:q('wardrobeDate').value,ids:[...selection]},notes,Date.now());
  if(!note){planStatus.textContent='Choose something from your wardrobe first.';return;}
  if(save({...notes,['wardrobe-outfit:'+crypto.randomUUID()]:note},planStatus,'Outfit saved.')){selection.clear();q('wardrobeOutfitName').value='';draw();}
 };
 const categoryFields=[['wardrobeCategory','wardrobeCategoryChips'],['wardrobeFilter','wardrobeFilterChips']];
 function syncChips(){
  for(const [field,group] of categoryFields)for(const b of q(group).querySelectorAll('button'))b.setAttribute('aria-pressed',String(q(field).value===b.dataset.category));
 }
 for(const [field,group] of categoryFields){
  for(const option of q(field).options){
   const b=button(option.textContent,()=>{q(field).value=option.value;syncChips();if(field==='wardrobeFilter'){limit=24;draw();}else storeDraft();});b.dataset.category=option.value;q(group).append(b);
  }
 }
 syncChips();
 q('wardrobeAddClothes').onclick=()=>{editor.open=true;editor.scrollIntoView({block:'start'});q('wardrobeCategoryChips').querySelector('button')?.focus()};
 function makeCutout(canvas,ctx){
  try{
   const w=canvas.width,h=canvas.height,data=ctx.getImageData(0,0,w,h),mask=rules.maskBackground(data.data,w,h);
   if(!mask)return '';
   let left=w,right=-1,top=h,bottom=-1;
   for(let i=0;i<mask.length;i++){data.data[4*i+3]=mask[i];if(mask[i]){let x=i%w,y=Math.floor(i/w);left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}}
   if(right<left||bottom<top)return '';
   const source=document.createElement('canvas');source.width=w;source.height=h;source.getContext('2d').putImageData(data,0,0);
   for(const size of [192,144,112,80]){
    const target=document.createElement('canvas'),scale=Math.min(1,size/Math.max(right-left+1,bottom-top+1));target.width=Math.max(1,Math.round((right-left+1)*scale));target.height=Math.max(1,Math.round((bottom-top+1)*scale));
    target.getContext('2d').drawImage(source,left,top,right-left+1,bottom-top+1,0,0,target.width,target.height);
    const image=target.toDataURL('image/webp',.7);if(rules.cutout(image))return image;
   }
  }catch{}
  return '';
 }
 function draw(){
  const notes=read(),board=q('wardrobeBoard');
  for(const id of selection)if(!rules.recognized(id,notes[id])||notes[id].deleted)selection.delete(id);
  board.replaceChildren(...[...selection].sort((a,b)=>rules.categories.indexOf(notes[a].wardrobe.category)-rules.categories.indexOf(notes[b].wardrobe.category)).map(id=>itemCard(id,notes[id],true)));
  if(!selection.size)board.append(textNode('p','Pick clothes below, or let Tiny suggest a combination.','note'));
  document.dispatchEvent(new CustomEvent('tiny-wardrobe-selection',{detail:[...selection].map(id=>({title:notes[id].title,category:notes[id].wardrobe.category,cutout:notes[id].wardrobe.cutout||''}))}));
  q('wardrobeSaveOutfit').disabled=!selection.size;
  q('wardrobeClear').disabled=!selection.size;
  const filter=q('wardrobeFilter').value,query=q('wardrobeSearch').value.trim().toLowerCase();
  const all=rules.items(notes).filter(([,n])=>(!filter||n.wardrobe.category===filter)&&(!query||n.title.toLowerCase().includes(query))).sort(([,a],[,b])=>b.edited-a.edited);
  const list=q('wardrobeItems');list.replaceChildren(...all.slice(0,limit).map(([id,n])=>itemCard(id,n)));
  if(!all.length)list.append(textNode('p',query||filter?'Nothing matches.':'Nothing in your wardrobe yet. Add one item to get started.','note'));
  q('wardrobeMore').hidden=all.length<=limit;
  const size=rules.totalPhotos(notes);
  q('wardrobePhotoSpace').textContent='Thumbnail space: '+Math.min(100,Math.round(size/rules.PHOTO_BUDGET*100))+'% used.';
  const saved=rules.outfits(notes).sort(([,a],[,b])=>b.edited-a.edited);
  q('wardrobeSavedTitle').textContent='Saved outfits ('+saved.length+')';
  function outfitCard(id,n,upcoming=false){
   const card=document.createElement('article');card.className='panel tiny-guide';
   card.append(textNode('strong',n.title));
   if(n.wardrobe.date)card.append(textNode('p',upcoming?(n.wardrobe.date===dateOffset(0)?'Today':'Tomorrow'):new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric'}).format(new Date(n.wardrobe.date+'T12:00:00')),'note'));
   const strip=document.createElement('div');strip.className='wardrobe-strip';for(const itemId of n.wardrobe.items){
    const item=notes[itemId];strip.append(imageTile(rules.recognized(itemId,item)&&!item.deleted?item:undefined));
   }
   card.append(strip,button('Use again',()=>{
    if(selection.size&&!window.confirm('Replace the current outfit selection?'))return;
    selection.clear();n.wardrobe.items.forEach(itemId=>{if(rules.recognized(itemId,read()[itemId])&&!read()[itemId].deleted)selection.add(itemId)});
    q('wardrobeOutfitName').value=n.title;q('wardrobeDate').value=tomorrow();planStatus.textContent='Ready to reuse or adjust.';draw();q('wardrobeBoard').scrollIntoView({block:'start'});
   }));
   if(!upcoming)card.append(button('Archive outfit',()=>archive(id,true)));
   return card;
  }
  q('wardrobeOutfits').replaceChildren(...saved.slice(0,outfitLimit).map(([id,n])=>outfitCard(id,n)));
  const upcoming=saved.filter(([,n])=>[dateOffset(0),tomorrow()].includes(n.wardrobe.date)).sort(([,a],[,b])=>a.wardrobe.date.localeCompare(b.wardrobe.date));
  const next=q('wardrobeUpcomingList');next.replaceChildren(...upcoming.slice(0,6).map(([id,n])=>outfitCard(id,n,true)));
  if(!upcoming.length)next.append(textNode('p','Nothing planned yet. Choose tomorrow when saving an outfit.','note'));
  if(upcoming.length>6)next.append(textNode('p','More outfits in your saved list below.','note'));
  if(!saved.length)q('wardrobeOutfits').append(textNode('p','No saved outfits yet.','note'));
  q('wardrobeOutfitsMore').hidden=saved.length<=outfitLimit;
  const archived=rules.rows(notes).filter(([,n])=>n.wardrobe.archived).sort(([,a],[,b])=>b.edited-a.edited);
  q('wardrobeArchiveTitle').textContent='Archived items and outfits ('+archived.length+')';
  q('wardrobeArchiveList').replaceChildren(...archived.slice(0,archiveLimit).map(([id,n])=>{
   const card=document.createElement('article');card.className='panel tiny-guide';
   card.append(textNode('strong',n.title),button('Restore',()=>archive(id,false)));
   if(n.wardrobe.kind==='item')card.append(button('Edit',()=>edit(id)));
   return card;
  }));
  if(!archived.length)q('wardrobeArchiveList').append(textNode('p','Nothing archived.','note'));
  q('wardrobeArchiveMore').hidden=archived.length<=archiveLimit;
 }
 q('wardrobeFilter').onchange=q('wardrobeSearch').oninput=()=>{limit=24;draw()};
 q('wardrobeMore').onclick=()=>{limit+=24;draw()};
 q('wardrobeOutfitsMore').onclick=()=>{outfitLimit+=12;draw()};
 q('wardrobeArchiveMore').onclick=()=>{archiveLimit+=12;draw()};
 document.addEventListener('screen-shown',e=>{if(e.target.id==='wardrobe')draw()},true);
 document.addEventListener('kathy-sync-applied',draw);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&q('wardrobe').classList.contains('active'))draw()});
 restoreDraft();draw();
})();
