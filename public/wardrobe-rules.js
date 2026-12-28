/* Private wardrobe records reuse the approved note format and sync serializer. */
(() => {
 const categories=Object.freeze(['Top','Bottom','Dress','Outerwear','Shoes','Jewellery','Accessory']);
 const MAX_PHOTO=16000, PHOTO_BUDGET=512*1024, MAX_ITEMS=300, MAX_OUTFITS=150, MAX_SELECTION=12;
 const SNAPSHOT_BUDGET=2*1024*1024;
 const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
 const photo=value=>typeof value==='string'&&value.length<=MAX_PHOTO&&(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)||value==='');
 const validItemId=id=>typeof id==='string'&&/^wardrobe-item:[a-f0-9-]{36}$/.test(id);
 const validOutfitId=id=>typeof id==='string'&&/^wardrobe-outfit:[a-f0-9-]{36}$/.test(id);
 const recognized=(id,n)=>{
   const w=n?.wardrobe;
   return n?.filed===true&&n.pinned===false&&typeof n.title==='string'&&Number.isFinite(n.edited)&&w?.version===1&&
     typeof w.archived==='boolean'&&((validItemId(id)&&w.kind==='item'&&categories.includes(w.category)&&photo(w.photo))||
     (validOutfitId(id)&&w.kind==='outfit'&&Array.isArray(w.items)&&w.items.length>0&&w.items.length<=MAX_SELECTION&&
     w.items.every(validItemId)&&new Set(w.items).size===w.items.length&&(w.date===''||date(w.date))));
 };
 const rows=notes=>Object.entries(notes).filter(([id,n])=>!n?.deleted&&recognized(id,n));
 const items=(notes,includeArchive=false)=>rows(notes).filter(([,n])=>n.wardrobe.kind==='item'&&(includeArchive||!n.wardrobe.archived));
 const outfits=(notes,includeArchive=false)=>rows(notes).filter(([,n])=>n.wardrobe.kind==='outfit'&&(includeArchive||!n.wardrobe.archived));
 const totalPhotos=notes=>items(notes,true).reduce((sum,[,n])=>sum+n.wardrobe.photo.length,0);
 const title=value=>typeof value==='string'?value.trim().slice(0,120):'';
 const base=(name,edited)=>({title:name,lines:[],pinned:false,filed:true,edited});
 function makeItem(input,edited,prior){
  const name=title(input.name), category=input.category, thumbnail=input.photo||'';
  if(!name||!categories.includes(category)||!photo(thumbnail)||!Number.isFinite(edited))return null;
  return {...base(name,edited),wardrobe:{version:1,kind:'item',category,photo:thumbnail,archived:prior?.wardrobe.archived===true}};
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
 Object.defineProperty(globalThis,'TinyWardrobeRules',{value:Object.freeze({categories,MAX_PHOTO,PHOTO_BUDGET,MAX_ITEMS,MAX_OUTFITS,MAX_SELECTION,photo,recognized,rows,items,outfits,totalPhotos,makeItem,makeOutfit,archive,capacity,suggestion}),configurable:true});
})();
