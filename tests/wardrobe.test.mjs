import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {packSyncData,unpackSyncData} from '../public/sync-data.js';
import '../public/wardrobe-rules.js';
const w=globalThis.TinyWardrobeRules;
const id=n=>'wardrobe-item:00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const outfitId='wardrobe-outfit:00000000-0000-4000-8000-000000000001';
const photo='data:image/jpeg;base64,AAAB';
const sample=(name,category,p=photo)=>w.makeItem({name,category,photo:p},100);
test('Wardrobe item and outfit records round-trip through original note and sync format without changing other data',()=>{
 const notes={[id(1)]:sample('Sample top','Top'),[id(2)]:sample('Sample trousers','Bottom'),[id(3)]:sample('Sample shoes','Shoes'),
  existing:{title:'Existing note',lines:[{text:'Do not change',style:'text',checked:false}],edited:45,pinned:true}};
 const outfit=w.makeOutfit({name:'Sample evening',date:'2027-01-02',ids:[id(1),id(2),id(3)]},notes,200);
 const data={notes:{...notes,[outfitId]:outfit},cupboard:'Original cupboard'};
 assert.deepEqual(unpackSyncData(packSyncData(data,[]),{}).food.notes,data.notes);
 assert.equal(outfit.filed,true);
 assert.equal(w.items(data.notes).length,3);
 assert.equal(w.outfits(data.notes).length,1);
 assert.deepEqual(outfit.wardrobe.items,[id(1),id(2),id(3)]);
 assert.ok(Object.values(data.notes).filter(n=>n.wardrobe).every(n=>n.filed===true));
});
test('Wardrobe only accepts bounded re-encoded JPEG thumbnails and valid categories',()=>{
 assert.equal(w.photo(photo),true);
 assert.equal(w.photo('https://example.invalid/photo.jpg'),false);
 assert.equal(w.photo('data:image/svg+xml;base64,AAAA'),false);
 assert.equal(w.makeItem({name:'x',category:'Unknown',photo:''},1),null);
 assert.equal(w.makeItem({name:'x',category:'Top',photo:'data:image/jpeg;base64,'+'A'.repeat(w.MAX_PHOTO)},1),null);
 assert.equal(w.makeItem({name:' ',category:'Top',photo:''},1),null);
 assert.equal(w.makeItem({name:'x',category:'Top',photo:''},1).wardrobe.photo,'');
});
test('Conservative wardrobe photo and total storage limits reject additional data without destroying existing records',()=>{
 const before={[id(1)]:sample('Old','Top')};
 const grown={...before,[id(2)]:sample('New','Shoes')};
 assert.match(w.capacity(before,grown,2*1024*1024),/safe storage limit/);
 assert.equal(w.capacity(grown,before,3*1024*1024),'');
 const large='data:image/jpeg;base64,'+'A'.repeat(15000);
 const full=Object.fromEntries(Array.from({length:35},(_,i)=>[id(i+1),sample('Sample '+i,'Top',large)]));
 assert.match(w.capacity({},full,0),/photo space is full/);
 assert.equal(w.capacity(full,{...full,[id(1)]:sample('Sample edit','Top','')},0),'');
});
test('Outfits reference known items, archive is reversible and original item images remain available',()=>{
 const note=sample('Lovely top','Top');
 const notes={[id(1)]:note};
 assert.equal(w.makeOutfit({ids:[id(2)],date:''},notes,1),null);
 assert.equal(w.makeOutfit({ids:[id(1)],date:'2027-02-29'},notes,1),null);
 const archived=w.archive(id(1),note,true,110);
 assert.equal(w.items({[id(1)]:archived}).length,0);
 assert.equal(w.items({[id(1)]:archived},true)[0][1].wardrobe.photo,photo);
 assert.equal(w.archive(id(1),archived,false,120).wardrobe.archived,false);
 assert.equal(note.wardrobe.archived,false);
 const outfit=w.makeOutfit({ids:[id(1),id(1)],date:''},notes,120);
 assert.equal(outfit.wardrobe.items.length,1);
});
test('Choose a basic combination only from actual unarchived wardrobe records',()=>{
 const notes={[id(1)]:sample('Top','Top'),[id(2)]:sample('Bottom','Bottom'),[id(3)]:sample('Dress','Dress'),[id(4)]:sample('Shoes','Shoes'),[id(5)]:sample('Jewellery','Jewellery')};
 notes[id(4)]=w.archive(id(4),notes[id(4)],true,120);
 assert.deepEqual(w.suggestion(notes,()=>0),[id(3),id(5)]);
 assert.deepEqual(w.suggestion(notes,()=>.99),[id(1),id(2),id(5)]);
 assert.deepEqual(w.suggestion({},()=>0),[]);
});
test('Wardrobe performs local photo resampling and saves only its own device-local draft; no external requests',()=>{
 const js=readFileSync(new URL('../public/wardrobe.js',import.meta.url),'utf8');
 assert.match(js,/canvas\.toDataURL\('image\/jpeg'/);
 assert.match(js,/URL\.revokeObjectURL/);
 assert.match(js,/notesFoodActions\.update\('notes'/);
 assert.doesNotMatch(js,/fetch\(|XMLHttpRequest|sendBeacon|\.innerHTML\s*=/);
 assert.match(js,/editorDraftKey='tiny_wardrobe_item_draft_v1'/);
 assert.equal((js.match(/localStorage\.setItem\(/g)||[]).length,1);
 assert.match(js,/localStorage\.setItem\(editorDraftKey,raw\)/);
});

test('Uniform background removal keeps the garment pixels and refuses all-background images',()=>{
 const wdt=10,hgt=10,data=new Uint8ClampedArray(wdt*hgt*4);data.fill(255);
 for(let y=2;y<8;y++)for(let x=2;x<8;x++){const i=(y*wdt+x)*4;data[i]=200;data[i+1]=20;data[i+2]=80;}
 const mask=w.maskBackground(data,wdt,hgt);assert.ok(mask);assert.equal(mask[0],0);assert.equal(mask[55],255);
 const blank=new Uint8ClampedArray(wdt*hgt*4);blank.fill(255);assert.equal(w.maskBackground(blank,wdt,hgt),null);
 const cutout='data:image/webp;base64,AAAA',note=w.makeItem({name:'Top',category:'Top',photo,cutout},200);
 assert.equal(note.wardrobe.photo,photo);assert.equal(note.wardrobe.cutout,cutout);
 assert.deepEqual(unpackSyncData(packSyncData({notes:{[id(1)]:note}},[]),{}).food.notes[id(1)],note);
});

test('A tap swaps one garment in the same slot; dress replaces top and bottom; accessories can coexist',()=>{
 const notes={[id(1)]:sample('Top 1','Top'),[id(2)]:sample('Top 2','Top'),[id(3)]:sample('Bottom','Bottom'),[id(4)]:sample('Dress','Dress'),[id(5)]:sample('Shoes','Shoes'),[id(6)]:sample('Necklace','Jewellery'),[id(7)]:sample('Earrings','Jewellery')};
 const unchanged=JSON.stringify(notes);
 let chosen=[];
 for(const n of [1,3,5,6,7,2])chosen=w.toggleSelection(chosen,id(n),notes);
 assert.deepEqual(chosen,[id(3),id(5),id(6),id(7),id(2)]);
 chosen=w.toggleSelection(chosen,id(4),notes);
 assert.deepEqual(chosen,[id(5),id(6),id(7),id(4)]);
 chosen=w.toggleSelection(chosen,id(1),notes);
 assert.deepEqual(chosen,[id(5),id(6),id(7),id(1)]);
 chosen=w.toggleSelection(chosen,id(1),notes);
 assert.deepEqual(chosen,[id(5),id(6),id(7)]);
 assert.deepEqual(w.toggleSelection(chosen,id(999),notes),chosen);
 assert.equal(JSON.stringify(notes),unchanged);
});
