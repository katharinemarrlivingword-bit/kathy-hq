/* Waiting for: private note-backed records, no external reminders or API calls. */
const TinyWaitingRules=(()=>{
  function entries(notes){
    return Object.entries(notes).filter(([,n])=>!n.deleted&&n.waitingFor?.version===1&&!n.waitingFor.returned)
      .sort(([,a],[,b])=>(a.waitingFor.date||'9999').localeCompare(b.waitingFor.date||'9999')||(b.edited||0)-(a.edited||0));
  }
  function due(date,today){
    return !date?'':date<today?'Follow up overdue':date===today?'Follow up today':'Follow up '+date.split('-').reverse().join('/');
  }
  const title=n=>n.waitingFor?.fromNote?n.waitingFor.title:n.title;
  const details=n=>n.waitingFor?.fromNote?n.waitingFor.details:n.lines.map(l=>l.text).join('\n');
  function makeFromNote(existing,fields,now){
    // Retain source title, every line, checkboxes, category and original ID.
    return {...existing,filed:true,edited:now,waitingFor:{...existing.waitingFor,version:1,fromNote:true,returned:false,
      title:fields.title,details:fields.details,person:fields.person,date:fields.date,
      completed:existing.waitingFor?.returned?0:(existing.waitingFor?.completed||0),created:existing.waitingFor?.created||now}};
  }
  function returnToInbox(existing,now){
    if(!existing?.waitingFor?.fromNote||existing.deleted||existing.waitingFor.returned)return null;
    return {...existing,filed:false,edited:now,waitingFor:{...existing.waitingFor,returned:true}};
  }
  function make(existing,fields,now){
    if(existing?.waitingFor?.fromNote)return makeFromNote(existing,fields,now);
    return {...existing,title:fields.title,lines:[{text:fields.details,style:'text',checked:false}],pinned:false,filed:true,edited:now,
      waitingFor:{...existing?.waitingFor,version:1,person:fields.person,date:fields.date,completed:existing?.waitingFor?.completed||0,created:existing?.waitingFor?.created||now}};
  }
  return Object.freeze({entries,due,make,makeFromNote,returnToInbox,title,details});
})();
if(typeof document!=='undefined')(()=>{
  const el=id=>document.getElementById(id);
  const screen=el('waiting-for'),form=el('waitingForm'),status=el('waitingStatus'),dateInput=el('waitingDate');
  let editingId,original,sourceId,sourceScreen;
  function today(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');}
  function records(){return notesFoodActions.read('notes');}
  function close(){form.hidden=true;form.reset();editingId=original=sourceId=sourceScreen=undefined;el('waitingSourceHint').hidden=true;}
  function open(id,n){
    if(!form.hidden){status.textContent='Save or cancel the open entry first.';return;}
    editingId=id;original=n;form.reset();
    if(n){el('waitingTitle').value=TinyWaitingRules.title(n);el('waitingPerson').value=n.waitingFor.person;dateInput.value=n.waitingFor.date;el('waitingDetails').value=TinyWaitingRules.details(n);}
    status.textContent='';form.hidden=false;el('waitingTitle').focus();form.scrollIntoView({block:'nearest'});
  }
  function openLinked(id,n,due,origin){
    if(!form.hidden)return false;
    show('waiting-for');open();
    sourceId=id;original=n;sourceScreen=origin;
    const previous=n.waitingFor?.fromNote?n.waitingFor:null;
    el('waitingTitle').value=(previous?.title||n.title||n.lines.find(l=>l.text.trim())?.text||'').split(/\r?\n/,1)[0].slice(0,240);
    el('waitingPerson').value=previous?.person||(origin==='assistant-review'?n.assistantReview.sender:'')||'';
    dateInput.value=previous?.date||due||'';
    el('waitingDetails').value=previous?.details||'';
    el('waitingSourceHint').hidden=false;
    return true;
  }
  notesFoodActions.openWaitingFromNote=(id,due)=>{
    const n=records()[id];
    return !!(n&&TinyNoteCategories.isInbox(id,n)&&openLinked(id,n,due,'wishlist'));
  };
  notesFoodActions.openWaitingFromSuggestion=id=>{
    const n=records()[id];
    return !!(n&&TinyAssistantRules.recognized(id,n)&&!n.deleted&&n.filed&&n.assistantReview.state==='pending'&&openLinked(id,n,'','assistant-review'));
  };
  el('waitingNew').onclick=()=>open();
  el('waitingCancel').onclick=()=>{const origin=sourceScreen;close();status.textContent='Draft closed.';if(origin)document.querySelector('[data-screen="'+origin+'"]').click();};
  form.onsubmit=e=>{
    e.preventDefault();
    const title=el('waitingTitle').value.trim();
    if(!title)return;
    const notes=records(),id=sourceId||editingId||'waiting-for:'+crypto.randomUUID();
    if((editingId||sourceId)&&JSON.stringify(notes[id])!==JSON.stringify(original)){
      status.textContent='This entry changed on another device. Your draft is still here.';return;
    }
    const fields={title,person:el('waitingPerson').value.trim(),date:dateInput.value,details:el('waitingDetails').value.trim()};
    // Approve a pending assistant item only at the same successful save
    // that turns it into a follow-up. Cancelling makes no change.
    const now=Date.now();
    const accepted=sourceScreen==='assistant-review'?TinyAssistantRules.decide(original,'inbox',now):original;
    if(sourceScreen==='assistant-review'&&!accepted){status.textContent='This suggestion changed. Your draft is still here.';return;}
    const record=sourceId?TinyWaitingRules.makeFromNote(accepted,fields,now):TinyWaitingRules.make(original,fields,now);
    if(notesFoodActions.update('notes',{...notes,[id]:record},status,sourceId?'Moved to Waiting for. Original information kept in All notes.':'Saved.')){const fromAssistant=sourceScreen==='assistant-review';close();draw();if(fromAssistant)document.dispatchEvent(new Event('kathy-assistant-reviewed'));}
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
    const title=document.createElement('h3');title.textContent=TinyWaitingRules.title(n);row.append(title);
    const w=n.waitingFor;
    if(w.person){const person=document.createElement('p');person.textContent=w.person;row.append(person);}
    if(w.date&&!w.completed){const due=document.createElement('p');due.textContent=TinyWaitingRules.due(w.date,today());if(w.date<=today())due.className='due-followup';row.append(due);}
    if(w.completed){const done=document.createElement('p');done.className='note';done.textContent='Completed '+new Intl.DateTimeFormat('en-GB',{dateStyle:'medium'}).format(new Date(w.completed));row.append(done);}
    const body=TinyWaitingRules.details(n);
    if(body){const p=document.createElement('p');p.textContent=body;row.append(p);}
    if(w.fromNote){
      const source=document.createElement('details'),summary=document.createElement('summary'),original=document.createElement('p');
      summary.textContent=n.assistantReview?'Original information':'Original Thought';
      original.className='waiting-original';original.textContent=[n.title,...n.lines.map(l=>(l.style==='check'?(l.checked?'✓ ':'☐ '):'')+l.text)].filter(Boolean).join('\n');
      source.append(summary,original);row.append(source);
    }
    const buttons=document.createElement('div');buttons.className='waiting-actions';
    const edit=document.createElement('button');edit.type='button';edit.className='secondary-action';edit.textContent='Edit';edit.onclick=()=>open(id,n);
    const complete=document.createElement('button');complete.type='button';complete.textContent=w.completed?'Reopen':'Completed';complete.onclick=()=>changeState(id,n);
    buttons.append(edit,complete);
    if(w.fromNote){
      const back=document.createElement('button');back.type='button';back.className='secondary-action';back.textContent='Return to Inbox';
      back.onclick=()=>{
        if(!form.hidden){status.textContent='Save or cancel the open entry first.';return;}
        const notes=records();
        if(JSON.stringify(notes[id])!==JSON.stringify(n)){status.textContent='This entry changed. Review it before updating.';draw();return;}
        const restored=TinyWaitingRules.returnToInbox(n,Date.now());
        if(restored&&notesFoodActions.update('notes',{...notes,[id]:restored},status,'Original item returned to Inbox.'))draw();
      };
      buttons.append(back);
    }
    row.append(buttons);return row;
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
  notesFoodActions.openWaitingRecord=id=>{
    show('waiting-for');draw();
    const row=[...screen.querySelectorAll('[data-waiting-id]')].find(node=>node.dataset.waitingId===id);
    if(!row)return false;
    if(row.closest('#waitingCompleted'))el('waitingCompleted').open=true;
    row.scrollIntoView({block:'center'});row.tabIndex=-1;row.focus({preventScroll:true});
    return true;
  };
  screen.addEventListener('screen-shown',draw);
  document.addEventListener('kathy-sync-applied',()=>{if(screen.classList.contains('active'))draw();});
  draw();
})();
