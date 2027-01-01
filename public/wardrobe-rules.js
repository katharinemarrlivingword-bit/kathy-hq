/* Private wardrobe records reuse the approved note format and sync serializer. */
(() => {
 const categories=Object.freeze(['Top','Bottom','Dress','Outerwear','Shoes','Jewellery','Accessory']);
 const MAX_PHOTO=16000, PHOTO_BUDGET=512*1024, MAX_ITEMS=300, MAX_OUTFITS=150, MAX_SELECTION=12;
 const SNAPSHOT_BUDGET=2*1024*1024;
 const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
 const photo=value=>typeof value==='string'&&value.length<=MAX_PHOTO&&(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)||value==='');
 const cutout=value=>typeof value==='string'&&value.length<=MAX_PHOTO&&(/^[d]ata:image\/(?:webp|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)||value==='');
 const validItemId=id=>typeof id==='string'&&/^wardrobe-item:[a-f0-9-]{36}$/.test(id);
 const validOutfitId=id=>typeof id==='string'&&/^wardrobe-outfit:[a-f0-9-]{36}$/.test(id);
 const recognized=(id,n)=>{
   const w=n?.wardrobe;
   return n?.filed===true&&n.pinned===false&&typeof n.title==='string'&&Number.isFinite(n.edited)&&w?.version===1&&
     typeof w.archived==='boolean'&&((validItemId(id)&&w.kind==='item'&&categories.includes(w.category)&&photo(w.photo)&&(w.cutout===undefined||cutout(w.cutout)))||
     (validOutfitId(id)&&w.kind==='outfit'&&Array.isArray(w.items)&&w.items.length>0&&w.items.length<=MAX_SELECTION&&
     w.items.every(validItemId)&&new Set(w.items).size===w.items.length&&(w.date===''||date(w.date))));
 };
 const rows=notes=>Object.entries(notes).filter(([id,n])=>!n?.deleted&&recognized(id,n));
 const items=(notes,includeArchive=false)=>rows(notes).filter(([,n])=>n.wardrobe.kind==='item'&&(includeArchive||!n.wardrobe.archived));
 const outfits=(notes,includeArchive=false)=>rows(notes).filter(([,n])=>n.wardrobe.kind==='outfit'&&(includeArchive||!n.wardrobe.archived));
 const totalPhotos=notes=>items(notes,true).reduce((sum,[,n])=>sum+n.wardrobe.photo.length+(n.wardrobe.cutout?.length||0),0);
 const title=value=>typeof value==='string'?value.trim().slice(0,120):'';
 const base=(name,edited)=>({title:name,lines:[],pinned:false,filed:true,edited});
 function makeItem(input,edited,prior){
  const name=title(input.name), category=input.category, thumbnail=input.photo||'', extracted=input.cutout||'';
  if(!name||!categories.includes(category)||!photo(thumbnail)||!cutout(extracted)||!Number.isFinite(edited))return null;
  return {...base(name,edited),wardrobe:{version:1,kind:'item',category,photo:thumbnail,...(extracted?{cutout:extracted}:{}),archived:prior?.wardrobe.archived===true}};
 }
 function makeOutfit(input,notes,edited){
  const ids=Array.isArray(input.ids)?[...new Set(input.ids)]:[], when=input.date||'';
  if(!ids.length||ids.length>MAX_SELECTION||!ids.every(id=>validItemId(id)&&recognized(id,notes[id])&&notes[id].wardrobe.kind==='item'&&!notes[id].deleted)||
     (when&&!date(when))||!Number.isFinite(edited))return null;
  const name=title(input.name)||'My outfit';
  return {...base(name,edited),wardrobe:{version:1,kind:'outfit',items:ids,date:when,archived:false}};
 }
 function archive(id,n,archived,edited){
  if(!recognized(id,n)||!Number.isFinite(edited)||typeof archived!=='boolean')return null;
  return {...n,edited,wardrobe:{...n.wardrobe,archived}};
 }
 const bytes=value=>new TextEncoder().encode(value).byteLength;
 function capacity(before,after,currentBytes){
  const images=totalPhotos(after),oldImages=totalPhotos(before);
  const nItems=items(after,true).length,nOutfits=outfits(after,true).length;
  if(images>PHOTO_BUDGET&&images>oldImages)return 'Wardrobe photo space is full. Remove a photo from an item or save without a photo.';
  if(nItems>MAX_ITEMS&&nItems>items(before,true).length)return 'The wardrobe has reached its current item limit. You can still edit existing items.';
  if(nOutfits>MAX_OUTFITS&&nOutfits>outfits(before,true).length)return 'The wardrobe has reached its current saved-outfit limit.';
  const delta=bytes(JSON.stringify(after))-bytes(JSON.stringify(before));
  if(delta>0&&currentBytes+delta>SNAPSHOT_BUDGET)return 'Tiny is close to its safe storage limit. Your previous data is unchanged. Try a smaller or no photo.';
  return '';
 }
 function maskBackground(rgba,width,height){
  const pixels=width*height;if(pixels<16||pixels>1000000||rgba.length!==pixels*4)return null;
  // Preserve a genuine alpha channel (e.g. a transparent retail product photo).
  let transparent=0,opaque=0,edgeTransparent=0,edgePixels=0;
  for(let i=0;i<pixels;i++){
   const a=rgba[i*4+3],x=i%width,y=Math.floor(i/width);
   if(a<20)transparent++;if(a>100)opaque++;
   if(!x||x===width-1||!y||y===height-1){edgePixels++;if(a<20)edgeTransparent++;}
  }
  if(transparent/pixels>.08&&opaque/pixels>.03&&edgeTransparent/edgePixels>.45){
   return Uint8Array.from({length:pixels},(_,i)=>rgba[i*4+3]);
  }
  // A small corner sample tolerates modest shadows and JPEG artefacts.
  const patch=Math.max(1,Math.min(5,Math.floor(Math.min(width,height)*.08)));
  const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
  const corner=(x0,y0)=>[0,1,2].map(c=>{const v=[];for(let y=y0;y<y0+patch;y++)for(let x=x0;x<x0+patch;x++)v.push(rgba[(y*width+x)*4+c]);return median(v);});
  const base=[corner(0,0),corner(width-patch,0),corner(0,height-patch),corner(width-patch,height-patch)];
  const distance=(a,b)=>Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]),Math.abs(a[2]-b[2]));
  const center=[0,1,2].map(c=>median(base.map(v=>v[c])));
  if(base.some(c=>distance(c,center)>35))return null;
  const tolerance=Math.min(54,Math.max(32,Math.max(...base.map(c=>distance(c,center)))+20));
  const colour=center,seen=new Uint8Array(pixels),queue=new Int32Array(pixels);let end=0,head=0;
  function push(i){if(seen[i])return;seen[i]=1;const p=4*i;
   if(distance([rgba[p],rgba[p+1],rgba[p+2]],colour)<=tolerance)queue[end++]=i;
  }
  for(let x=0;x<width;x++){push(x);push((height-1)*width+x)}
  for(let y=0;y<height;y++){push(y*width);push(y*width+width-1)}
  while(head<end){const i=queue[head++],x=i%width,y=Math.floor(i/width);if(x>0)push(i-1);if(x<width-1)push(i+1);if(y>0)push(i-width);if(y<height-1)push(i+width)}
  if(end/pixels<.12||end/pixels>.94)return null;
  const alpha=new Uint8Array(pixels);alpha.fill(255);for(let i=0;i<end;i++)alpha[queue[i]]=0;
  return alpha;
 }
 function toggleSelection(ids,id,notes){
  const next=new Set(ids),item=notes[id];
  if(next.has(id)){next.delete(id);return [...next];}
  if(!recognized(id,item)||item.deleted||item.wardrobe.kind!=='item'||item.wardrobe.archived)return [...next];
  const category=item.wardrobe.category;
  const single=['Top','Bottom','Dress','Outerwear','Shoes'];
  const incompatible=category==='Dress'?['Dress','Top','Bottom']:category==='Top'||category==='Bottom'?[category,'Dress']:single.includes(category)?[category]:[];
  for(const old of next)if(incompatible.includes(notes[old]?.wardrobe?.category))next.delete(old);
  if(next.size>=MAX_SELECTION)return [...ids];
  next.add(id);return [...next];
 }
 function makeCutout(canvas,ctx){
  try{
   const w=canvas.width,h=canvas.height,data=ctx.getImageData(0,0,w,h),mask=maskBackground(data.data,w,h);
   if(!mask)return '';
   let left=w,right=-1,top=h,bottom=-1;
   for(let i=0;i<mask.length;i++){data.data[4*i+3]=Math.min(data.data[4*i+3],mask[i]);if(mask[i]>12){let x=i%w,y=Math.floor(i/w);left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}}
   if(right<left||bottom<top)return '';
   const source=document.createElement('canvas');source.width=w;source.height=h;source.getContext('2d').putImageData(data,0,0);
   for(const size of [192,144,112,80]){
    const target=document.createElement('canvas'),scale=Math.min(1,size/Math.max(right-left+1,bottom-top+1));target.width=Math.max(1,Math.round((right-left+1)*scale));target.height=Math.max(1,Math.round((bottom-top+1)*scale));
    target.getContext('2d').drawImage(source,left,top,right-left+1,bottom-top+1,0,0,target.width,target.height);
    const image=target.toDataURL('image/webp',.7);if(cutout(image))return image;
   }
  }catch{}
  return '';
 }
 function suggestion(notes,random=Math.random){
  const list=items(notes);
  const pick=category=>{
   const candidates=list.filter(([,n])=>n.wardrobe.category===category);
   return candidates.length?candidates[Math.min(candidates.length-1,Math.max(0,Math.floor(random()*candidates.length)))][0]:undefined;
  };
  const top=pick('Top'),bottom=pick('Bottom'),dress=pick('Dress');
  const main=dress&&(!(top&&bottom)||random()<.35)?[dress]:[top,bottom];
  return [...main,pick('Shoes'),pick('Jewellery'),pick('Outerwear'),pick('Accessory')].filter(Boolean);
 }
 Object.defineProperty(globalThis,'TinyWardrobeRules',{value:Object.freeze({categories,MAX_PHOTO,PHOTO_BUDGET,MAX_ITEMS,MAX_OUTFITS,MAX_SELECTION,photo,cutout,maskBackground,recognized,rows,items,outfits,totalPhotos,makeItem,makeOutfit,archive,capacity,suggestion,toggleSelection,makeCutout}),configurable:true});
})();
