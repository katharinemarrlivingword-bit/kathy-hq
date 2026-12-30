/* Saturday meal planning and shopping use the existing guarded recipe/week store. */
(()=>{
 const q=id=>document.getElementById(id),r=TinySaturday;
 const recipeList=()=>Array.isArray(notesFoodActions.read('recipes'))?notesFoodActions.read('recipes'):[];
 const week=()=>r.weekFor().week;
 const entries=()=>{const list=notesFoodActions.read('weeks')[week()]?.saturdayMeals;return Array.isArray(list)?list:[]};
 const el=(tag,text='',cls='')=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n};
 const button=(text,click)=>{const b=el('button',text);b.type='button';b.onclick=click;return b};
 const status=q('saturdayStatus'),own=q('saturdayOwnForm'),photo=q('saturdayPhoto');
 let favouritesOnly=false,ownPhoto='',photoTask=0,readingPhoto=false,searchText='';
 const titleDate=()=>new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long'}).format(new Date(r.weekFor().saturday+'T12:00:00'));
 const changeEntries=(updated,feedback)=>{const weeks=notesFoodActions.read('weeks'),prior=weeks[week()]||{days:{},portions:3};return notesFoodActions.update('weeks',{...weeks,[week()]:{...prior,saturdayMeals:updated}},feedback,'Saved.')};
 function photoURL(value){
  if(typeof value!=='string')return '';
  if(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value)&&value.length<=220000)return value;
  try{const url=new URL(value);return url.protocol==='https:'?url.href:''}catch{return ''}
 }
 function card(recipe,container){
  const section=el('article','','saturday-card');
  const art=photoURL(recipe.photo);
  if(art){const img=el('img');img.src=art;img.alt=recipe.title;img.loading='lazy';section.append(img)}
  section.append(el('h4',recipe.title));
  const isFav=!!recipe.favourite, fav=button(isFav?'♥ Favourite':'♡ Favourite',()=>{
   if(notesFoodActions.toggleSaturdayFavourite(recipe,status))render();
  });fav.setAttribute('aria-pressed',String(isFav));section.append(fav);
  const selected=entries().some(m=>m.recipeId===recipe.id);
  const review=button(selected?'Added to Saturday':'Choose meal',()=>{
   if(selected)return;
   const form=el('form','','saturday-ingredient-review');
   form.append(el('strong','Already in your kitchen?'));
   const boxes=r.lines(recipe).map(line=>{const label=el('label','','saturday-check');const box=el('input');box.type='checkbox';label.append(box,el('span',line));form.append(label);return box});
   const method=el('p',recipe.method||'','saturday-instructions');if(recipe.method)form.append(method);
   const save=el('button','Add to Shopping');save.type='submit';form.append(save,button('Cancel',()=>{form.remove();review.hidden=false}));
   form.onsubmit=e=>{e.preventDefault();if(notesFoodActions.saveSaturdayMeal(week(),recipe,r.selection(recipe,boxes.map(b=>b.checked)),status))render()};
   review.hidden=true;section.append(form);
  });review.disabled=selected;section.append(review);container.append(section);
 }
 function render(){
  q('saturdayDate').textContent=titleDate();
  const results=r.rank(searchText,recipeList(),favouritesOnly);
  const root=q('saturdayResults');root.replaceChildren();
  if(!results.length)root.append(el('p',favouritesOnly?'No favourites yet.':'No meals found.'));
  if(searchText&&results.length&&!results.some(x=>x.hits))root.append(el('p','No exact match. Here are some alternatives.','note'));
  else if(searchText&&results.some(x=>!x.hits))root.append(el('p','Closest matches and other ideas.','note'));
  for(const {recipe} of results)card(recipe,root);
  const chosen=q('saturdayChosen');chosen.replaceChildren();
  if(entries().length){chosen.append(el('h3','Cooking on Saturday'));
   for(const meal of entries()){
    const row=el('div','','saturday-chosen-row');
    const detail=el('section','','saturday-cook-view');detail.hidden=true;
    const recipe=recipeList().find(item=>item.id===meal.recipeId);
    const image=photoURL(recipe?.photo);if(image){const img=el('img');img.src=image;img.alt=meal.title;img.loading='lazy';detail.append(img)}
    detail.append(el('h4','Ingredients'));
    const list=el('ul');for(const ingredient of meal.ingredients||[])list.append(el('li',ingredient.line));detail.append(list);
    detail.append(el('h4','Instructions'),el('p',recipe?.method||'No instructions saved.','saturday-instructions'));
    const cook=button('Cook',()=>{detail.hidden=!detail.hidden;cook.textContent=detail.hidden?'Cook':'Close recipe';cook.setAttribute('aria-expanded',String(!detail.hidden));});cook.setAttribute('aria-expanded','false');
    row.append(el('strong',meal.title),cook,button('Shopping',()=>show('shopping')),button('Remove',()=>{
      if(!window.confirm('Remove this meal from Saturday and its ingredients from Kathy’s meal? Your saved recipe will stay.'))return;
      if(changeEntries(entries().filter(x=>x.recipeId!==meal.recipeId),status))render();
    }),detail);chosen.append(row);
   }
  }
  renderShopping();
 }
 function renderPrevious(){
  const root=q('saturdayPrevious');root.replaceChildren();
  for(const [date,plan] of Object.entries(notesFoodActions.read('weeks')).sort(([a],[b])=>b.localeCompare(a))){
   if(date>=week()||!Array.isArray(plan.saturdayMeals)||!plan.saturdayMeals.length)continue;
   const sat=new Date(date+'T12:00:00');sat.setDate(sat.getDate()+5);
   const group=el('section');group.append(el('h4',new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric'}).format(sat)));
   for(const meal of plan.saturdayMeals){
    group.append(el('strong',meal.title));
    for(const ingredient of meal.ingredients||[])group.append(el('p',ingredient.line+(ingredient.inKitchen?' · In kitchen':ingredient.bought?' · Bought':''),'note'));
   }
   root.append(group);
  }
 }
 function renderShopping(){
  renderPrevious();const list=q('saturdayShopping');list.replaceChildren();
  const chosen=entries();
  if(!chosen.length){list.append(button('Choose a Saturday meal',()=>show('food')));return}
  for(const meal of chosen){
   const part=el('section','','saturday-shopping-meal');part.append(el('h4',meal.title));
   (Array.isArray(meal.ingredients)?meal.ingredients:[]).forEach((ingredient,i)=>{
    const row=el('div','','saturday-shop-row');
    const name=el('span',ingredient.line);row.append(name);
    for(const [key,label] of [['inKitchen','In kitchen'],['bought','Bought']]){
     const b=button(label,()=>{
      const updated=entries().map(item=>item.recipeId!==meal.recipeId?item:{...item,ingredients:item.ingredients.map((x,j)=>j!==i?x:{...x,[key]:!x[key]})});
      if(changeEntries(updated,shoppingFeedback))renderShopping();
     });b.setAttribute('aria-pressed',String(!!ingredient[key]));b.setAttribute('aria-label',label+': '+ingredient.line);row.append(b)
    }
    if(ingredient.inKitchen||ingredient.bought)name.classList.add('saturday-complete');part.append(row)
   });list.append(part)
  }
  list.append(shoppingFeedback)
 }
 q('shoppingQuickForm').onsubmit=e=>{
  e.preventDefault();const input=q('shoppingQuickItem'),text=input.value.trim(),feedback=q('shoppingQuickStatus');if(!text)return;
  try{const id=crypto.randomUUID(),note=TinySimpleNote.record(undefined,{body:text,destination:'groceries'},notesFoodActions.read('crm'),Date.now(),dateKey(new Date()));if(notesFoodActions.update('notes',{...notesFoodActions.read('notes'),[id]:note},feedback,'Added.')){input.value='';notesFoodActions.refreshGroceries();input.focus()}}catch(error){feedback.textContent=error.message}
 };
 const shoppingFeedback=el('p','','note');shoppingFeedback.setAttribute('role','status');
 q('saturdaySearchForm').onsubmit=e=>{e.preventDefault();searchText=q('saturdaySearch').value.trim();render()};
 q('saturdaySearch').oninput=()=>{if(!q('saturdaySearch').value.trim()){searchText='';render()}};
 q('saturdayFavourites').onclick=()=>{favouritesOnly=!favouritesOnly;q('saturdayFavourites').setAttribute('aria-pressed',String(favouritesOnly));render()};
 q('saturdayOwn').onclick=()=>{own.hidden=false;q('saturdayTitle').focus()};
 q('saturdayCancelOwn').onclick=()=>{own.hidden=true;own.querySelector('.saturday-ingredient-review')?.remove();q('saturdaySaveOwn').disabled=readingPhoto;};
 photo.onchange=async()=>{
  const file=photo.files?.[0];if(!file)return;
  const job=++photoTask,feedback=q('saturdayOwnStatus');readingPhoto=true;q('saturdaySaveOwn').disabled=true;
  let url;
  try{
   if(!file.type.startsWith('image/')||file.size>20000000)throw Error('Choose an image under 20 MB.');
   url=URL.createObjectURL(file);const img=new Image();
   await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('Photo could not be opened. Try a JPEG.'));img.src=url});
   const scale=Math.min(1,480/Math.max(img.naturalWidth,img.naturalHeight)),canvas=el('canvas');
   canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
   const ctx=canvas.getContext('2d');ctx.fillStyle='#fff8eb';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
   let result='';for(const quality of [.78,.6,.4]){result=canvas.toDataURL('image/jpeg',quality);if(photoURL(result))break}
   if(!photoURL(result))throw Error('Try a smaller photo.');
   if(job!==photoTask)return;ownPhoto=result;q('saturdayPhotoPreview').src=result;q('saturdayPhotoPreview').hidden=false;feedback.textContent='';
  }catch(e){if(job===photoTask)feedback.textContent=e.message}
  finally{if(url)URL.revokeObjectURL(url);if(job===photoTask){readingPhoto=false;q('saturdaySaveOwn').disabled=false}}
 };
 own.onsubmit=e=>{
  e.preventDefault();if(readingPhoto)return;
  const title=q('saturdayTitle').value.trim(),ingredients=q('saturdayIngredients').value.trim(),method=q('saturdayMethod').value.trim();
  if(!title||!ingredients)return;
  if(own.querySelector('.saturday-ingredient-review'))return;
  const recipe={id:crypto.randomUUID(),title,ingredients,method,photo:ownPhoto};
  const review=el('section','','saturday-ingredient-review');review.append(el('strong','Already in your kitchen?'));
  const boxes=r.lines(recipe).map(line=>{const label=el('label','','saturday-check'),box=el('input');box.type='checkbox';label.append(box,el('span',line));review.append(label);return box});
  const confirm=button('Add to Shopping',()=>{
   if(q('saturdayTitle').value.trim()!==recipe.title||q('saturdayIngredients').value.trim()!==recipe.ingredients||q('saturdayMethod').value.trim()!==recipe.method||ownPhoto!==recipe.photo){q('saturdayOwnStatus').textContent='Meal changed. Tap Back, then Add meal again.';return;}
   if(!notesFoodActions.saveSaturdayMeal(week(),recipe,r.selection(recipe,boxes.map(b=>b.checked)),q('saturdayOwnStatus')))return;
   own.reset();ownPhoto='';q('saturdayPhotoPreview').removeAttribute('src');q('saturdayPhotoPreview').hidden=true;review.remove();own.hidden=true;q('saturdaySaveOwn').disabled=false;render();
  });review.append(confirm,button('Back',()=>{review.remove();q('saturdaySaveOwn').disabled=false}));own.append(review);q('saturdaySaveOwn').disabled=true;review.scrollIntoView({block:'nearest'});
 };
 q('food').addEventListener('screen-shown',render);
 q('shopping').addEventListener('screen-shown',renderShopping);
 document.addEventListener('kathy-sync-applied',render);
 render();
})();
