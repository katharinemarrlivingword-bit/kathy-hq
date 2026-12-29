/* Waiting for: private note-backed records, no external reminders or API calls. */
const TinyWaitingRules=(()=>{
  function entries(notes){
    return Object.entries(notes).filter(([,n])=>!n.deleted&&n.waitingFor?.version===1)
      .sort(([,a],[,b])=>(a.waitingFor.date||'9999').localeCompare(b.waitingFor.date||'9999')||(b.edited||0)-(a.edited||0));
  }
  function due(date,today){
    return !date?'':date<today?'Follow up overdue':date===today?'Follow up today':'Follow up '+date.split('-').reverse().join('/');
  }
  function make(existing,fields,now){
    return {...existing,title:fields.title,lines:[{text:fields.details,style:'text',checked:false}],pinned:false,filed:true,edited:now,
      waitingFor:{...existing?.waitingFor,version:1,person:fields.person,date:fields.date,completed:existing?.waitingFor?.completed||0,created:existing?.waitingFor?.created||now}};
  }
  return Object.freeze({entries,due,make});
})();
if(typeof document!=='undefined')(()=>{
  const el=id=>document.getElementById(id);
  const screen=el('waiting-for'),form=el('waitingForm'),status=el('waitingStatus'),dateInput=el('waitingDate');
  let editingId,original;
  function today(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
  function records(){return notesFoodActions.read('notes');}
  function close(){form.hidden=true;form.reset();editingId=original=undefined;}
  function open(id,n){
    if(!form.hidden){status.textContent='Save or cancel the open entry first.';return;}
    editingId=id;original=n;form.reset();
    if(n){el('waitingTitle').value=n.title;el('waitingPerson').value=n.waitingFor.person;dateInput.value=n.waitingFor.date;el('waitingDetails').value=n.lines.map(l=>l.text).join('\n');}
    status.textContent='';form.hidden=false;el('waitingTitle').focus();form.scrollIntoView({block:'nearest'});
  }
  el('waitingNew').onclick=()=>open();
  el('waitingCancel').onclick=()=>{close();status.textContent='Draft closed.';};
  form.onsubmit=e=>{
    e.preventDefault();
    const title=el('waitingTitle').value.trim();
    if(!title)return;
    const notes=records(),id=editingId||'waiting-for:'+crypto.randomUUID();
    if(editingId&&JSON.stringify(notes[id])!==JSON.stringify(original)){
      status.textContent='This entry changed on another device. Your draft is still here.';return;
    }
    const record=TinyWaitingRules.make(original,{title,person:el('waitingPerson').value.trim(),date:dateInput.value,details:el('waitingDetails').value.trim()},Date.now());
    if(notesFoodActions.update('notes',{...notes,[id]:record},status,'Saved.')){close();draw();}
  };
  function changeState(id,record){
    if(!form.hidden){status.textContent='Save or cancel the open entry first.';return;}
    const notes=records(),n=notes[id];
    if(!n||JSON.stringify(n)!==JSON.stringify(record)){status.textContent='This entry changed. Review it before updating.';draw();return;}
    const completed=n.waitingFor.completed?0:Date.now();
    const updated={...n,edited:Date.now(),waitingFor:{...n.waitingFor,completed}};
    if(notesFoodActions.update('notes',{...notes,[id]:updated},status,completed?'Marked completed.':'Moved back to Waiting for.'))draw();
  }
  function card(id,n){
    const row=document.createElement('article');row.className='panel waiting-card';row.dataset.waitingId=id;
    const title=document.createElement('h3');title.textContent=n.title;row.append(title);
    const w=n.waitingFor;
    if(w.person){const person=document.createElement('p');person.textContent=w.person;row.append(person);}
    if(w.date&&!w.completed){const due=document.createElement('p');due.textContent=TinyWaitingRules.due(w.date,today());if(w.date<=today())due.className='due-followup';row.append(due);}
    if(w.completed){const done=document.createElement('p');done.className='note';done.textContent='Completed '+new Intl.DateTimeFormat('en-GB',{dateStyle:'medium'}).format(new Date(w.completed));row.append(done);}
    const body=n.lines.map(l=>l.text).join('\n');
    if(body){const p=document.createElement('p');p.textContent=body;row.append(p);}
    const buttons=document.createElement('div');buttons.className='waiting-actions';
    const edit=document.createElement('button');edit.type='button';edit.className='secondary-action';edit.textContent='Edit';edit.onclick=()=>open(id,n);
    const complete=document.createElement('button');complete.type='button';complete.textContent=w.completed?'Reopen':'Completed';complete.onclick=()=>changeState(id,n);
    buttons.append(edit,complete);row.append(buttons);return row;
  }
  function draw(){
    const all=TinyWaitingRules.entries(records()),outstanding=all.filter(([,n])=>!n.waitingFor.completed),done=all.filter(([,n])=>n.waitingFor.completed);
    const due=outstanding.filter(([,n])=>n.waitingFor.date&&n.waitingFor.date<=today()).length;
    el('waitingSummary').textContent=outstanding.length+' waiting'+(due?' · '+due+' to follow up':'');
    el('waitingList').replaceChildren(...outstanding.map(([id,n])=>card(id,n)));
    if(!outstanding.length){const p=document.createElement('p');p.className='note';p.textContent='Nothing waiting at the moment.';el('waitingList').append(p);}
    el('waitingDone').replaceChildren(...done.map(([id,n])=>card(id,n)));
    el('waitingCompleted').querySelector('summary').textContent='Completed ('+done.length+')';
  }
  screen.addEventListener('screen-shown',draw);
  document.addEventListener('kathy-sync-applied',()=>{if(screen.classList.contains('active'))draw();});
  draw();
})();
