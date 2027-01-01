/* Local photo geometry only. No body/size prediction, API, photos or real-world measurements. */
(()=>{
 const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
 const finite=(v,fallback)=>typeof v==='number'&&Number.isFinite(v)?v:fallback;
 const defaults=Object.freeze({scale:1,dx:0,dy:0});
 const normalise=value=>({scale:clamp(finite(value?.scale,1),.65,1.4),dx:clamp(finite(value?.dx,0),-.24,.24),dy:clamp(finite(value?.dy,0),-.24,.24)});
 // Proportions of the approved full-body reference, expressed in image fractions.
 // These are preview anchors, NOT physical measurements or clothing sizes.
 const profiles=Object.freeze({
  Top:{x:.495,y:.185,width:.325,maxWidth:.68,maxHeight:.37,band:[.46,.80]},
  Bottom:{x:.495,y:.371,width:.35,maxWidth:.48,maxHeight:.585,band:[.08,.32]},
  Dress:{x:.495,y:.185,width:.345,maxWidth:.68,maxHeight:.775,band:[.22,.43]},
  Outerwear:{x:.495,y:.179,width:.36,maxWidth:.75,maxHeight:.58,band:[.43,.78]},
  Shoes:{x:.495,y:.994,width:.35,maxWidth:.46,maxHeight:.15,bottom:true},
  Jewellery:{x:.495,y:.148,width:.23,maxWidth:.39,maxHeight:.18},
  Accessory:{x:.76,y:.399,width:.24,maxWidth:.40,maxHeight:.30}
 });
 function profile(category,title='',index=0){
  const name=String(title).toLowerCase(),base=profiles[category];if(!base)return null;
  let p={...base};
  if(category==='Jewellery'){
   if(/earrings?|ear studs?/.test(name))p={x:.495,y:.108,width:.195,maxWidth:.25,maxHeight:.085};
   else if(/bracelet|bangle|watch|wrist/.test(name))p={x:.245,y:.482,width:.083,maxWidth:.13,maxHeight:.07};
   else if(/\bring\b|rings\b/.test(name))p={x:.253,y:.536,width:.045,maxWidth:.08,maxHeight:.045};
  }else if(category==='Accessory'){
   if(/\bhat\b|\bcap\b|sunhat/.test(name))p={x:.495,y:.005,width:.27,maxWidth:.45,maxHeight:.14};
   else if(/\bbelt\b/.test(name))p={x:.495,y:.354,width:.30,maxWidth:.42,maxHeight:.08};
   else if(/scarf|shawl/.test(name))p={x:.495,y:.151,width:.32,maxWidth:.57,maxHeight:.37};
   else if(/glasses|sunglasses/.test(name))p={x:.495,y:.086,width:.175,maxWidth:.24,maxHeight:.07};
  }
  if(index&&(category==='Jewellery'||category==='Accessory'))p.x+=((index%2?1:-1)*Math.ceil(index/2)*.018);
  return p;
 }
 // Summarise only the foreground width at each row of a trimmed cutout.
 // Alpha holes are respected; a gap between trousers / shoes is included in their overall span.
 function silhouette(rgba,w,h){
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>1000000||rgba?.length!==w*h*4)return null;
  const spans=[];let minX=w,maxX=-1,minY=h,maxY=-1;
  for(let y=0;y<h;y++){
   let left=w,right=-1;
   for(let x=0;x<w;x++)if(rgba[(y*w+x)*4+3]>=80){left=Math.min(left,x);right=x;}
   spans.push(right>=left?right-left+1:0);
   if(right>=left){minX=Math.min(minX,left);maxX=Math.max(maxX,right);minY=Math.min(minY,y);maxY=y;}
  }
  if(maxX<minX||maxY<minY)return null;
  const width=maxX-minX+1,height=maxY-minY+1;
  return {aspect:w/h,span:spans.slice(minY,maxY+1).map(n=>n/width),foregroundFraction:width/w,foregroundHeight:height/h};
 }
 function coverage(stats,band){
  if(!band||!Array.isArray(stats?.span)||!stats.span.length)return 1;
  const len=stats.span.length,sample=stats.span.slice(Math.floor(band[0]*len),Math.max(1,Math.ceil(band[1]*len))).filter(n=>Number.isFinite(n)&&n>.15).sort((a,b)=>a-b);
  return sample.length?clamp(sample[Math.floor(sample.length*.6)],.50,1):1;
 }
 function rect(category,title,stats,stageRatio,index=0,adjustment=defaults){
  const p=profile(category,title,index);if(!p)return null;
  const ratio=clamp(finite(stageRatio,.553),.35,1),aspect=clamp(finite(stats?.aspect,1),.12,8);
  // Size to the relevant body band rather than forcing every garment to an identical height.
  const widthFraction=clamp(finite(stats?.foregroundFraction,1),.5,1);
  const heightFraction=clamp(finite(stats?.foregroundHeight,1),.5,1);
  let width=Math.min(p.maxWidth,p.width/coverage(stats,p.band)/widthFraction),height=width*ratio/aspect;
  if(height*heightFraction>p.maxHeight){const s=p.maxHeight/(height*heightFraction);width*=s;height*=s;}
  const a=normalise(adjustment);width*=a.scale;height*=a.scale;const limit=Math.min(1,1/width,1/height);width*=limit;height*=limit;
  const x=p.x+a.dx,y=p.y+a.dy;
  return {left:clamp(x-width/2,0,Math.max(0,1-width)),top:clamp(p.bottom?y-height:y,0,Math.max(0,1-height)),width,height};
 }
 // Device-only key guards against carrying a previous fitting onto a replacement photo or avatar.
 function signature(...parts){let h=2166136261;for(const part of parts){for(let i=0;i<String(part).length;i++){h^=String(part).charCodeAt(i);h=Math.imul(h,16777619);}h^=255;h=Math.imul(h,16777619);}return (h>>>0).toString(16);}
 const validId=id=>typeof id==='string'&&/^wardrobe-item:[a-f0-9-]{36}$/i.test(id);
 function parse(raw){
  if(typeof raw!=='string'||raw.length>64000)return {};
  try{const data=JSON.parse(raw);if(data?.version!==1||!data.items||typeof data.items!=='object')return {};
   return Object.fromEntries(Object.entries(data.items).filter(([id,v])=>validId(id)&&typeof v?.signature==='string'&&/^[a-f0-9]{1,8}$/.test(v.signature)).slice(-300).map(([id,v])=>[id,{signature:v.signature,...normalise(v)}]));
  }catch{return {};}
 }
 function serialize(items,id,stamp,adjustment){
  const next={...items};if(validId(id)&&/^[a-f0-9]{1,8}$/.test(stamp)){
   delete next[id];const value=normalise(adjustment);
   if(value.scale!==1||value.dx!==0||value.dy!==0)next[id]={signature:stamp,...value};
  }
  return JSON.stringify({version:1,items:Object.fromEntries(Object.entries(next).slice(-300))});
 }
 Object.defineProperty(globalThis,'TinyWardrobeFit',{value:Object.freeze({defaults,normalise,profile,silhouette,rect,signature,parse,serialize}),configurable:true});
})();
