(()=>{
  const el=id=>document.getElementById(id),panel=el('simpleNoteComposer'),body=el('simpleNoteText'),status=el('simpleNoteStatus'),date=el('simpleNoteDate'),scope=el('simpleNoteScope'),link=el('simpleNoteLink'),save=el('simpleNoteSave');
  const buttons=[...panel.querySelectorAll('[data-simple-file]')];
  const draftKey='kathy_simple_edit_drafts_v1';
  let active,baseline,taskBaseline,choice='draft',bullets=false,relatedGroup='',createdDate,voice,initialFields,dirty=false,pending=false;
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const current=()=>notesFoodActions.read('notes')[active];
  const taskFor=()=>readCapturedInbox().find(t=>t.id==='note-task:'+active);
  const fields=()=>({body:body.value,destination:choice,bullets,date:date.value,scope:scope.value,relatedId:link.value});
  const savedFields=note=>({body:note.lines.map(l=>l.text).join('\n'),destination:note.simpleCapture.destination,bullets:note.simpleCapture.bullets,date:note.simpleCapture.date||'',scope:note.simpleCapture.scope||'personal',relatedId:note.relatedId||''});
  function edits(){try{return JSON.parse(localStorage.getItem(draftKey)||'{}')}catch{return {}}}
  function protectEdit(){
    const all=edits();
    if(dirty&&baseline&&baseline.simpleCapture.destination!=='draft'){
      all[active]={fields:fields(),baseline,taskBaseline};
    }else delete all[active];
    try{localStorage.setItem(draftKey,JSON.stringify(all));return true;}catch{status.textContent='Draft storage is unavailable. Copy your text before leaving.';return false;}
  }
  function stopVoice(){
    const session=voice;voice=undefined;el('simpleNoteDictate').textContent='Dictate';
    if(session){session.onresult=session.onstart=session.onend=session.onerror=null;try{session.abort()}catch{}}
  }
  function close(){
    stopVoice();
    if(active&&dirty){if(baseline?.simpleCapture.destination==='draft'||!baseline){if(!persistDraft())return false;}else if(!protectEdit())return false;}
    active=undefined;panel.hidden=true;return true;
  }
  notesFoodActions.closeSimpleCapture=close;
  function refresh(){
    for(const button of buttons){
      const dest=button.dataset.simpleFile;
      button.setAttribute('aria-pressed',String(choice===dest));
      // An already filed note stays in its original destination. Editing does
      // not move tasks or relink accounts inadvertently.
      button.hidden=!!baseline&&baseline.simpleCapture.destination!=='draft'&&dest!==choice;
      button.disabled=button.dataset.pending==='true'||(baseline&&baseline.simpleCapture.destination!=='draft'&&dest!==choice);
    }
    el('simpleNoteLinkRow').hidden=!relatedGroup;
    el('simpleNoteScopeRow').hidden=choice!=='reference';
    scope.disabled=link.disabled=!!baseline&&baseline.simpleCapture.destination!=='draft';
    el('simpleNoteDateRow').hidden=!!baseline&&baseline.simpleCapture.destination!=='draft'&&!TinySimpleNote.taskDestination(choice);
    el('simpleNoteBullets').setAttribute('aria-pressed',String(bullets));
    el('simpleNoteDictate').hidden=choice==='writing';
    save.hidden=!dirty||!baseline||baseline.simpleCapture.destination==='draft';
  }
  function fillLinks(group,id=''){
    relatedGroup=group;
    link.replaceChildren(new Option(group==='clients'?'Choose a client':'Choose a contractor',''));
    for(const [key,record] of Object.entries(notesFoodActions.read('crm')[group]||{}).sort((a,b)=>a[1].name.localeCompare(b[1].name)))link.add(new Option(record.name,key));
    link.value=id;
  }
  function restore(f){
    body.value=f.body;choice=f.destination;bullets=!!f.bullets;scope.value=f.scope||'personal';date.value=f.date||'';
    relatedGroup='';if(choice==='client-note'||choice==='contractor-note')fillLinks(choice==='client-note'?'clients':'contractors',f.relatedId);
  }
  function open(id){
    if(!notesFoodActions.prepareSimpleCapture())return false;
    const n=id&&notesFoodActions.read('notes')[id];
    if(id&&(!n?.simpleCapture||n.deleted||(n.filed&&!TinySimpleNote.taskDestination(n.simpleCapture.destination))))return false;
    active=id||'personal-note:'+crypto.randomUUID();baseline=n||undefined;taskBaseline=taskFor();createdDate=n?.simpleCapture.createdDate||todayKey();
    dirty=false;pending=false;status.textContent='';
    restore(n?savedFields(n):{body:'',destination:'draft',bullets:false});
    if(n&&TinySimpleNote.taskDestination(choice)&&taskBaseline)date.value=taskDateKey(taskBaseline.dueDate)||'';
    initialFields=fields();
    const unfinished=edits()[active];
    if(unfinished){
      restore(unfinished.fields);dirty=true;
      if(!equal(unfinished.baseline,n)||!equal(unfinished.taskBaseline,taskBaseline)){
        // Retain the draft but never overwrite a newer note or task.
        baseline=unfinished.baseline;taskBaseline=unfinished.taskBaseline;
        status.textContent='This note changed on another device. Your unsaved text is here. Copy it before reopening the saved version.';
      }else status.textContent='Unsaved changes restored on this device.';
    }
    panel.hidden=false;refresh();body.focus();panel.scrollIntoView({block:'start'});return true;
  }
  notesFoodActions.openSimpleCapture=open;
  function persistDraft(){
    if(!active||!body.value.trim())return true;
    if(baseline&&baseline.simpleCapture.destination!=='draft')return protectEdit();
    if(!equal(current(),baseline)){status.textContent='A newer saved note exists. Copy your text before leaving.';return false;}
    try{
      const n=TinySimpleNote.record(baseline,{...fields(),destination:'draft'}, {},Date.now(),createdDate);
      if(!notesFoodActions.update('notes',{...notesFoodActions.read('notes'),[active]:n},status,'Draft saved in Notes.'))return false;
      baseline=n;dirty=false;notesFoodActions.redrawSimpleNotes();return true;
    }catch(e){status.textContent=e.message;return false;}
  }
  function changed(){
    dirty=true;
    if(!baseline||baseline.simpleCapture.destination==='draft')persistDraft();
    else {dirty=!equal(fields(),initialFields);protectEdit();}
    refresh();
  }
  function file(){
    if(pending||choice==='draft'||!active)return;
    if(!equal(current(),baseline)){status.textContent='This note changed elsewhere. Your draft is still here.';return;}
    if(!body.value.trim()){status.textContent='Write your note first.';body.focus();return;}
    const f=fields(),isTask=TinySimpleNote.taskDestination(choice);
    let next,priorTask;
    try{
      next=TinySimpleNote.record(baseline,f,notesFoodActions.read('crm'),Date.now(),createdDate);
      if(isTask){priorTask=taskFor();if(!equal(priorTask,taskBaseline))throw Error('The linked task changed elsewhere. Your note is still open.');
        if(baseline?.filed&&!priorTask)throw Error('The linked task is missing. No duplicate was created.');
        if(baseline?.filed&&priorTask&&(priorTask.note!==savedFields(baseline).body||priorTask.title!==baseline.title))
          throw Error('The linked task has been edited separately. Open that task to review it first.');}
    }catch(e){status.textContent=e.message;return;}
    pending=true;stopVoice();
    try{
      // Save the recoverable original first. Only mark the note filed after
      // the stable task ID exists. A failed task write leaves an unfiled note.
      if(isTask){
        const recoverable={...next,filed:false,simpleCapture:{...next.simpleCapture,destination:'draft'}};
        if(!baseline?.filed){
          if(!notesFoodActions.update('notes',{...notesFoodActions.read('notes'),[active]:recoverable},status,'Saving task…'))return;
          baseline=recoverable;
        }
        const items=readCapturedInbox(),task=TinySimpleNote.task(active,f,priorTask);
        if(baseline?.filed&&priorTask){
          if(f.date===(taskDateKey(priorTask.dueDate)||''))task.section=priorTask.section;
          else if(!['home-tasks','home-dated','work-undated','work-dated','done'].includes(priorTask.section))throw Error('Task has moved. Review its location first.');
          else if(priorTask.section.startsWith('work-'))task.section=f.date?'work-dated':'work-undated';
          else if(priorTask.section.startsWith('home-'))task.section=f.date?'home-dated':'home-tasks';
        }
        storeCaptured([task,...items.filter(t=>t.id!==task.id)]);
        taskBaseline=task;
        renderLocalInbox();
      }
      if(!notesFoodActions.update('notes',{...notesFoodActions.read('notes'),[active]:next},status,'Saved.'))return;
      baseline=next;initialFields=fields();dirty=false;protectEdit();refresh();notesFoodActions.redrawSimpleNotes();
    }catch{status.textContent='Could not finish saving. Your original note is kept; try again.';}
    finally{pending=false;}
  }
  el('simpleNewNote').onclick=()=>open();
  body.oninput=changed;date.oninput=scope.onchange=link.onchange=()=>{
    if(choice==='draft'){if(body.value.trim())persistDraft();return;}
    if(baseline&&baseline.simpleCapture.destination!=='draft')changed();
    else if(choice==='reference'||relatedGroup)file();
  };
  el('simpleNoteBullets').onclick=()=>{
    const lines=body.value.split('\n');
    body.value=bullets?lines.map(l=>l.replace(/^• /,'')).join('\n'):lines.map(l=>l.trim()&&!l.startsWith('• ')?'• '+l:l).join('\n');
    bullets=!bullets;changed();body.focus();
  };
  for(const button of buttons)button.onclick=()=>{
    const d=button.dataset.simpleFile;
    if(baseline?.simpleCapture.destination!=='draft'&&baseline)return;
    choice=d;relatedGroup='';
    if(d==='writing')stopVoice();
    if(d==='client-note'||d==='contractor-note'){fillLinks(d==='client-note'?'clients':'contractors');refresh();link.focus();status.textContent='Choose the account to save to.';return;}
    if(d==='reference'){scope.value='';refresh();scope.focus();status.textContent='Choose Personal or Work.';return;}
    refresh();file();
  };
  save.onclick=file;
  el('simpleNoteClose').onclick=()=>{if(close())notesFoodActions.redrawSimpleNotes();};
  el('simpleNoteDictate').onclick=()=>{
    if(voice){try{voice.stop()}catch{stopVoice()}return;}
    const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!Recognition){status.textContent='Use your keyboard microphone to dictate into this note.';body.focus();return;}
    try{
      const r=new Recognition();voice=r;r.lang='en-GB';r.continuous=true;r.interimResults=false;const seen=new Set();
      r.onresult=e=>{
        if(voice!==r||!active||!panel.closest('.screen').classList.contains('active'))return;
        for(let i=e.resultIndex;i<e.results.length;i++)if(e.results[i].isFinal&&!seen.has(i)){
          seen.add(i);body.value=(body.value+(body.value?' ':'')+e.results[i][0].transcript.trim()).slice(0,20000);changed();
        }
      };
      r.onend=()=>{if(voice===r){stopVoice();status.textContent='Dictation finished. Review the text.';}};
      r.onerror=()=>{if(voice===r){stopVoice();status.textContent='Dictation stopped. Use your keyboard microphone or type.';}};
      r.start();el('simpleNoteDictate').textContent='Stop dictation';status.textContent='Listening…';
    }catch{stopVoice();status.textContent='Dictation unavailable. Use your keyboard microphone.';}
  };
  document.addEventListener('screen-shown',e=>{if(e.target.id!=='wishlist'&&active)close();},true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopVoice()});
  window.addEventListener('pagehide',stopVoice);
})();
