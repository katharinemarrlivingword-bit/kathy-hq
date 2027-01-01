import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import '../public/wardrobe-rules.js';
import '../public/wardrobe-fit.js';
const f=TinyWardrobeFit,w=TinyWardrobeRules,ratio=.553;
const id='wardrobe-item:00000000-0000-4000-8000-000000000001';
const full=(width,height,colour=[60,90,100,255])=>{const a=new Uint8ClampedArray(width*height*4);for(let i=0;i<width*height;i++)a.set(colour,i*4);return a;};
function set(a,w,x,y,rgba){a.set(rgba,(y*w+x)*4)}
const geometry=(width,height)=>f.silhouette(full(width,height),width,height);
function inStage(r){assert.ok(r.left>=0&&r.top>=0&&r.width>0&&r.height>0&&r.left+r.width<=1.000001&&r.top+r.height<=1.000001);}
test('A shirt sizes to the upper body, shorts and trousers have different lengths, shoes sit at the feet',()=>{
 const shirt=f.rect('Top','shirt',geometry(90,100),ratio),shorts=f.rect('Bottom','shorts',geometry(80,50),ratio),trousers=f.rect('Bottom','trousers',geometry(60,150),ratio),shoe=f.rect('Shoes','shoes',geometry(90,35),ratio);
 assert.equal(shirt.top,.185);assert.equal(shorts.top,.371);assert.equal(trousers.top,.371);assert.ok(trousers.height>shorts.height*2);
 assert.ok(Math.abs(shoe.top+shoe.height-.994)<.0001);for(const r of [shirt,shorts,trousers,shoe])inStage(r);
 assert.ok(Math.abs(shirt.width*ratio/shirt.height-.9)<.00001);
});
test('Sleeves do not determine the size of the torso; silhouette band is used',()=>{
 const a=full(100,100,[0,0,0,0]);for(let y=0;y<100;y++)for(let x=(y<35?0:23);x<(y<35?100:77);x++)set(a,100,x,y,[100,60,70,255]);
 const shape=f.silhouette(a,100,100);assert.ok(shape);const wide=f.rect('Top','sleeved top',shape,ratio);const flat=f.rect('Top','top',geometry(100,100),ratio);
 assert.ok(wide.width>flat.width);inStage(wide);
});
test('Named jewellery and accessories go to different practical positions',()=>{
 assert.ok(f.profile('Jewellery','earrings').y<f.profile('Jewellery','necklace').y);
 assert.ok(f.profile('Jewellery','bracelet').y>.45);assert.ok(f.profile('Accessory','hat').y<.03);
 assert.ok(f.profile('Accessory','bag').x>.65);assert.ok(f.profile('Accessory','belt').y>.3);
});
test('Adjustments are bounded, crop-safe, independent and resettable',()=>{
 const raw=f.serialize({},id,'abc123',{scale:12,dx:5,dy:-5});const restored=f.parse(raw)[id];assert.deepEqual(restored,{signature:'abc123',scale:1.4,dx:.24,dy:-.24});
 assert.deepEqual(f.parse(f.serialize(f.parse(raw),id,'abc123',f.defaults)),{});
 assert.deepEqual(f.normalise({scale:Infinity,dx:NaN,dy:'1'}),f.defaults);assert.deepEqual(f.parse('{bad'),{});
 for(const category of w.categories)for(const aspect of [.12,1,8])inStage(f.rect(category,'sample',{aspect},.553,11,restored));
 assert.notEqual(f.signature('avatar','old photo'),f.signature('avatar','new photo'));
});
test('Transparent product photos retain alpha; slight background gradient is removed, busy corners fail safely',()=>{
 const alpha=full(20,20,[0,0,0,0]);for(let y=4;y<16;y++)for(let x=4;x<16;x++)set(alpha,20,x,y,[255,255,255,230]);
 const mask=w.maskBackground(alpha,20,20);assert.equal(mask[0],0);assert.equal(mask[10*20+10],230);
 const gradient=full(80,80);for(let y=0;y<80;y++)for(let x=0;x<80;x++)set(gradient,80,x,y,[220+Math.round(x/4),220+Math.round(y/4),220+Math.round(x/4),255]);
 for(let y=10;y<70;y++)for(let x=20;x<60;x++)set(gradient,80,x,y,[20,30,120,255]);
 const bg=w.maskBackground(gradient,80,80);assert.ok(bg);assert.equal(bg[0],0);assert.equal(bg[40*80+40],255);
 for(let y=0;y<8;y++)for(let x=0;x<8;x++)set(gradient,80,x,y,[5,5,5,255]);assert.equal(w.maskBackground(gradient,80,80),null);
});
test('No network, external provider, shared note writes or private avatar in fitting files',()=>{
 for(const file of ['wardrobe-fit.js','wardrobe-avatar.js']){const js=readFileSync(new URL('../public/'+file,import.meta.url),'utf8');assert.doesNotMatch(js,/fetch\(|XMLHttpRequest|sendBeacon|notesFoodActions|data:image\/jpeg;base64,[A-Za-z0-9+/]{40}/);}
 const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');assert.ok(html.indexOf('/wardrobe-fit.js?v=1')<html.indexOf('/wardrobe-avatar.js?v=fit-1'));assert.match(html,/id="wardrobeFitPanel" hidden/);
});
