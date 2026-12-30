// Search the open browser's data only. Results never leave the device.
(()=>{
 const byId=id=>document.getElementById(id);
 const input=byId('findAll'),panel=byId('findPanel'),results=byId('findResults');
 const normal=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 function close(){panel.hidden=true;input.value='';results.replaceChildren()}
 byId('closeFind').onclick=close;
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){close();input.focus()}});
 document.addEventListener('pointerdown',e=>{if(!e.target.closest('.findBar'))close()});
 document.addEventListener('screen-shown',close,true);
 function point(node){
   if(!node||!node.isConnected)return;
   for(let p=node;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
   node.scrollIntoView({block:'center'});
   node.classList.add('foundEntry');
   setTimeout(()=>node.classList.remove('foundEntry'),2500);
 }
 function search(){
  const query=normal(input.value).trim();
  if(!query){close();return}
  const words=query.split(/\s+/),rows=[];
  function add(type,label,extra,open){
    const text=normal([type,label,extra].join(' '));
    if(!words.every(w=>text.includes(w)))return;
    rows.push({type,label:String(label).trim(),open,score:normal(label).startsWith(query)?0:normal(label).includes(query)?1:2});
  }
  const read=notesFoodActions.read;
  for(const [id,n] of Object.entries(read('notes'))){
   if(n.deleted)continue;
   const body=n.lines.map(x=>x.text).join(' ');
   if(n.waitingFor?.version===1&&!n.waitingFor.returned){
    add('Waiting for',TinyWaitingRules.title(n),[n.title,body,TinyWaitingRules.details(n),n.waitingFor.person,n.waitingFor.date].join(' '),()=>notesFoodActions.openWaitingRecord(id));
    continue;
   }
   if(!TinyNoteCategories.isNote(n))continue;
   const type=n.filed?'Filed note':n.brainBank?'Brain Bank':TinyNoteCategories.labels[TinyNoteCategories.category(id,n)];
   add(type,n.title||body,body+' '+(n.inboxDue||'')+' '+TinyNoteCategories.linkedName(n,read('crm')),()=>n.filed?notesFoodActions.openFiledNote(id):notesFoodActions.openFoundNote(id));
  }
  for(const [group,records] of Object.entries(read('crm'))){
   if(!['clients','properties','contractors'].includes(group))continue;
   for(const [id,r] of Object.entries(records)){
    add(byId(group).querySelector('h2').textContent,r.name,[id,...Object.values(r.fields)].join(' '),()=>{
     show(group);
     const field=byId(group).querySelector('.crm-directory input[type=search]');
     field.value='';field.dispatchEvent(new Event('input'));
     point([...byId(group).querySelectorAll('[data-record]')].find(x=>x.dataset.record===id));
    });
   }
  }
  // Search the complete grouped task data rather than the currently filtered rows.
  const groupedKeys=new Set();
  for(const {key,items} of cabinetTaskGroups){
   for(const task of items){
    const identity=cabinetTaskIdentity(task);
    const title=task.localItem?.title||task.title;
    if(!identity||!title||groupedKeys.has(identity))continue;
    groupedKeys.add(identity);
    const date=taskDateKey(task.dueDate)||taskDateKey(task.startDate);
    const when=date?compactTaskDate.format(new Date(date+'T12:00:00')):'Undated';
    const type=(key==='work'?'Work':'Personal')+' task';
    const extra=[date,task._projectName,task.localItem?.note,task.content,task.desc,task.description].filter(Boolean).join(' ');
    add(type,title+' · '+when,extra,()=>{
      openAllTasks();
      const row=[...byId('all-tasks').querySelectorAll('[data-task-identity]')].find(e=>e.dataset.taskIdentity===identity);
      point(row);
    });
   }
  }
  for(const [type,selector,page] of [
   ['Month End Queries','#monthEndQueryList li','work'],
   ['Groceries','#groceriesItems li','shopping'],
   ['Done','#done .task','done'],
   ['Brain Bank','#parked .task','wishlist']
  ]){
   for(const node of document.querySelectorAll(selector)){
    const label=node.querySelector('.tinyInfo strong, strong,span')?.textContent||node.textContent;
    const source=node.querySelector('.calendar-event small')?.textContent;
    const fields=[...node.querySelectorAll('strong,small,span,time,p')].map(e=>e.textContent).join(' ');
    const date=node.querySelector('time,.event-time')?.textContent;
    add(type,[date,label,source].filter(Boolean).join(' · '),fields||node.textContent,()=>{
      if(page==='wishlist')byId('headerBank').click();else show(page);
      if(page==='done')return point(node);
      point(node.isConnected?node:[...document.querySelectorAll(selector)].find(e=>e.textContent===node.textContent));
    });
   }
  }
  for(const group of ['clients','properties','contractors','inspections','changeovers']){
   for(const task of byId(group).querySelectorAll('.tinyRow')){
    add(group,task.querySelector('.tinyInfo').textContent,task.textContent,()=>{show(group);point(task)});
   }
  }
  for(const task of document.querySelectorAll('#cabinetHomeToday .tinyRow')){
   const title=task.querySelector('.tinyInfo strong')?.textContent;
   if(title&&!groupedKeys.has(task.dataset.taskIdentity)){
    add('Today',title,task.textContent,()=>{
      show('home');
      const row=[...byId('cabinetHomeToday').querySelectorAll('.tinyRow')].find(e=>e.dataset.taskIdentity&&e.dataset.taskIdentity===task.dataset.taskIdentity);
      point(row||task);
    });
   }
  }
  for(const [i,r] of Object.entries(read('recipes'))){
   add('Recipes',r.title,[r.ingredients,r.method,r.location,r.restaurant].join(' '),()=>{
     show('recipes');point(byId('savedRecipeList').children[i]);
   });
  }
  for(const [week,plan] of Object.entries(read('weeks'))){
   for(const [day,meals] of Object.entries(plan.days||{})){
    for(const entry of Object.values(meals||{})){
     if(!entry?.name)continue;
     const date=new Date(week+'T12:00:00');date.setDate(date.getDate()+Number(day));
     add('Meal Plans',entry.name+' · '+compactTaskDate.format(date),entry.where,()=>{
       notesFoodActions.openFoundWeek('food',week);
       point(byId('foodDays').children[Number(day)]);
     });
    }
   }
  }
  for(const [key,value] of Object.entries(read('shopping'))){
   const [week,day]=key.split('/'),other=day==='other';
   for(const line of value.split('\n').filter(Boolean)){
    add(other?'Other Shopping':'Groceries',line+' · '+(other?'':day+' ')+week,'',()=>{
     notesFoodActions.openFoundWeek(other?'other-shopping':'shopping',week);
     point([...document.querySelectorAll('#list-'+day+' label')].find(x=>x.textContent.trim()===line.trim()));
    });
   }
  }
  for(const line of String(read('cupboard')||'').split('\n').filter(x=>x&&x!=='[object Object]')){
   add('Cupboard',line,'',()=>{show('food');point(byId('cupboardItems'))});
  }
  const pages={home:'Personal',work:'Work',wishlist:'Inbox','all-tasks':'Tasks',food:'Meal Plans',shopping:'Groceries',fitness:'Fitness',literary:'Reading & writing',greek:'Everyday Greek','assistant-review':'Assistant suggestions',wardrobe:'Outfits','other-shopping':'Other Shopping',clients:'Clients',properties:'Properties',contractors:'Contractors',inspections:'Inspections',changeovers:'Changeovers',done:'Done'};
  for(const [id,name] of Object.entries(pages))add('Page',name,'',()=>id==='wishlist'?document.querySelector('[data-screen=wishlist]').click():id==='all-tasks'?openAllTasks():show(id));
  for(const button of document.querySelectorAll('.tiny-tab-bar [data-note-view]'))add('Page',button.textContent,'',()=>button.click());
  add('Page','Focus & rescue','',()=>show('focus'));
  add('Page','Month End Queries','',()=>show('month-end'));
  rows.sort((a,b)=>a.score-b.score);
  byId('findCount').textContent=rows.length?rows.length+' result'+(rows.length===1?'':'s'):'No matches in Kathy HQ';
  results.replaceChildren(...rows.map(r=>{
    const button=document.createElement('button'),small=document.createElement('small');
    button.type='button';small.textContent=r.type;
    button.append(small,r.label.length>110?r.label.slice(0,110)+'…':r.label);
    button.onclick=()=>{close();r.open()};
    return button;
  }));
  panel.hidden=false;results.scrollTop=0;
 }
 input.oninput=search;
 input.onkeydown=e=>{
  if(e.key==='Enter'||e.key==='ArrowDown'){e.preventDefault();results.querySelector('button')?.focus()}
 };
})();
