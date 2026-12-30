(()=>{
  const el=id=>document.getElementById(id),panel=el('simpleNoteComposer'),body=el('simpleNoteText'),status=el('simpleNoteStatus'),date=el('simpleNoteDate'),scope=el('simpleNoteScope'),link=el('simpleNoteLink');
  const finish=el('simpleNoteClose');
  const buttons=[...panel.querySelectorAll('[data-simple-file]')];
  const recipeTitle=el('simpleNoteRecipeTitle'),ingredients=el('simpleNoteIngredients');
  const draftKey='kathy_simple_edit_drafts_v1';
  let active,baseline,taskBaseline,recipeBaseline,returnScreen,accountLink,autosaveTimer,choice='draft',bullets=false,relatedGroup='',createdDate,voice,initialFields,dirty=false,pending=false;
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const current=()=>notesFoodActions.read('notes')[active];
  const taskFor=()=>readCapturedInbox().find(t=>t.id==='note-task:'+active);
  const recipeFor=()=>active&&(notesFoodActions.read('recipes')||[]).find(r=>r.id===TinySimpleNote.recipeId(active));
  const fields=()=>({body:body.value,destination:choice,bullets,date:date.value,scope:scope.value,relatedId:link.value,...(choice==='recipe'?{recipeMode:true,recipeTitle:recipeTitle.value,ingredients:ingredients.value}:{})});
  const hasContent=()=>!!(body.value.trim()||(choice==='recipe'&&(recipeTitle.value.trim()||ingredients.value.trim())));
  const recipeValid=()=>!!(recipeTitle.value.trim()&&(body.value.trim()||ingredients.value.trim()));
  const savedFields=note=>{
    const recipe=note.simpleCapture.recipe||note.simpleCapture.recipeDraft;
    const draftChoice=note.simpleCapture.draftChoice;
    return {body:note.lines.map(l=>l.text).join('\n'),destination:recipe?'recipe':draftChoice?.destination||note.simpleCapture.destination,bullets:note.simpleCapture.bullets,date:note.simpleCapture.date||'',scope:draftChoice?.scope??note.simpleCapture.scope??'personal',relatedId:note.relatedId||draftChoice?.relatedId||'',...(recipe?{recipeMode:true,recipeTitle:recipe.title,ingredients:recipe.ingredients}:{})};
  };
  function edits(){try{return JSON.parse(localStorage.getItem(draftKey)||'{}')}catch{return {}}}
  function protectEdit(){
    const all=edits();
    if(dirty&&baseline&&baseline.simpleCapture.destination!=='draft'){
      all[active]={fields:fields(),baseline,taskBaseline,recipeBaseline};
    }else delete all[active];
    try{localStorage.setItem(draftKey,JSON.stringify(all));return true;}catch{status.textContent='Draft storage is unavailable. Copy your text before leaving.';return false;}
  }
  function stopVoice(){
    const session=voice;voice=undefined;el('simpleNoteDictate').textContent='Dictate';el('simpleNoteDictate').setAttribute('aria-pressed','false');el('simpleNoteDictate').setAttribute('aria-label','Dictate note');
    if(session){session.onresult=session.onstart=session.onend=session.onerror=null;try{session.abort()}catch{}}
  }
  function clearAutosave(){clearTimeout(autosaveTimer);autosaveTimer=undefined;}
  function scheduleAutosave(){
    clearAutosave();
    if(active&&dirty&&baseline?.simpleCapture.destination!=='draft'&&baseline){
      autosaveTimer=setTimeout(()=>{autosaveTimer=undefined;if(active&&dirty)file(true);},900);
    }
  }
  function close(){
    clearAutosave();stopVoice();
    if(active&&dirty){
      if(baseline?.simpleCapture.destination==='draft'||!baseline){if(!persistDraft())return false;}
      else if(!file(true)&&!protectEdit())return false;
    }
    // A conflict may leave a protected draft, but navigating never discards it.
    active=returnScreen=undefined;panel.hidden=true;return true;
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
    el('simpleNoteDateRow').hidden=choice!=='draft'&&!TinySimpleNote.taskDestination(choice);
    el('simpleNoteBullets').setAttribute('aria-pressed',String(bullets));
    el('simpleNoteDictate').hidden=choice==='writing';
    el('simpleNoteMore').hidden=!(baseline?.simpleCapture.destination==='draft'&&!baseline.filed&&!baseline.deleted&&choice!=='recipe');
    const recipeMode=choice==='recipe',filed=!!baseline&&baseline.simpleCapture.destination!=='draft';
    el('simpleNoteRecipeFields').hidden=!recipeMode;
    el('simpleNoteBodyLabel').classList.toggle('cabinet-sr',!recipeMode);
    el('simpleNoteBodyLabel').textContent=recipeMode?'Instructions':'Note text';
    body.placeholder=recipeMode?'Write the instructions…':choice==='groceries'?'One grocery item per line…':'Write whatever is on your mind…';
    finish.disabled=pending;
  }
  function fillLinks(group,id=''){
    relatedGroup=group;
    link.replaceChildren(new Option(group==='clients'?'Choose a client':'Choose a contractor',''));
    for(const [key,record] of Object.entries(notesFoodActions.read('crm')[group]||{}).sort((a,b)=>a[1].name.localeCompare(b[1].name)))link.add(new Option(record.name,key));
    link.value=id;
  }
  function restore(f){
    body.value=f.body;choice=f.destination;bullets=!!f.bullets;scope.value=f.scope??'personal';date.value=f.date||'';
    recipeTitle.value=f.recipeTitle||'';ingredients.value=f.ingredients||'';
    relatedGroup='';if(choice==='client-note'||choice==='contractor-note')fillLinks(choice==='client-note'?'clients':'contractors',f.relatedId);
  }
  function open(id,destination,options={}){
    const origin=options.returnScreen||document.querySelector('.screen.active')?.id;
    if(!notesFoodActions.prepareSimpleCapture(options.keepView))return false;
    const n=id&&notesFoodActions.read('notes')[id];
    if(id&&(!n?.simpleCapture||n.deleted||(n.filed&&!TinySimpleNote.taskDestination(n.simpleCapture.destination)&&!['recipe','groceries'].includes(n.simpleCapture.destination))))return false;
    active=id||'personal-note:'+crypto.randomUUID();returnScreen=origin;accountLink=options.accountLink;baseline=n||undefined;taskBaseline=taskFor();recipeBaseline=recipeFor();createdDate=n?.simpleCapture.createdDate||todayKey();
    dirty=false;pending=false;status.textContent='';el('simpleNoteMore').open=false;
    restore(n?savedFields(n):{body:typeof options.initialText==='string'?options.initialText.slice(0,20000):'',destination:buttons.some(b=>b.dataset.simpleFile===destination)?destination:'draft',bullets:false,scope:options.scope??'personal',relatedId:options.relatedId||''});
    if(n&&TinySimpleNote.taskDestination(choice)&&taskBaseline)date.value=taskDateKey(taskBaseline.dueDate)||'';
    initialFields=fields();
    const unfinished=edits()[active];
    if(unfinished){
      restore(unfinished.fields);dirty=true;
      if(!equal(unfinished.baseline,n)||!equal(unfinished.taskBaseline,taskBaseline)||!equal(unfinished.recipeBaseline,recipeBaseline)){
        // Retain the draft but never overwrite a newer note or task.
        baseline=unfinished.baseline;taskBaseline=unfinished.taskBaseline;recipeBaseline=unfinished.recipeBaseline;
        status.textContent='This note changed on another device. Your unsaved text is here. Copy it before reopening the saved version.';
      }else status.textContent='Unsaved changes restored on this device.';
    }
    if(n?.simpleCapture.destination==='recipe'&&!TinySimpleNote.recipeMatches(active,n,recipeFor())){
      status.textContent='The saved recipe and note no longer match. Your text is safe; review the saved record before editing.';
    }else if(!n&&choice==='recipe')status.textContent='Add a recipe name and ingredients or instructions. Your draft is saved as you type.';
    panel.hidden=false;refresh();if(dirty)scheduleAutosave();(choice==='recipe'&&!n?recipeTitle:body).focus();
    if(!n&&options.initialText&&choice!=='recipe')body.setSelectionRange(body.value.length,body.value.length);
    panel.scrollIntoView({block:'start'});return true;
  }
  notesFoodActions.openSimpleCapture=open;
  function persistDraft(){
    if(!active||!hasContent())return true;
    if(baseline&&baseline.simpleCapture.destination!=='draft')return protectEdit();
    if(!equal(current(),baseline)){status.textContent='A newer saved note exists. Copy your text before leaving.';return false;}
    try{
      let n=TinySimpleNote.record(baseline,{...fields(),draftDestination:choice,destination:'draft'}, {},Date.now(),createdDate);
      if(accountLink)n=TinyNoteCategories.attach(n,accountLink.group,accountLink.id,notesFoodActions.read('crm'));
      if(!notesFoodActions.update('notes',{...notesFoodActions.read('notes'),[active]:n},status,'Saved in Inbox and Notes.'))return false;
      baseline=n;dirty=false;notesFoodActions.redrawSimpleNotes();return true;
    }catch(e){status.textContent=e.message;return false;}
  }
  function changed(){
    dirty=true;
    if(!baseline||baseline.simpleCapture.destination==='draft')persistDraft();
    else {dirty=!equal(fields(),initialFields);protectEdit();scheduleAutosave();}
    refresh();
  }
  function file(automatic=false){
    clearAutosave();
    if(pending||choice==='draft'||!active)return false;
    if(baseline&&baseline.simpleCapture.destination!=='draft'&&!dirty)return true;
    if(!equal(current(),baseline)){status.textContent='This note changed elsewhere. Your draft is still here.';return false;}
    if(!hasContent()){status.textContent='Write your note first.';if(!automatic)body.focus();return false;}
    const f=fields(),isTask=TinySimpleNote.taskDestination(choice),isRecipe=choice==='recipe';
    let next,priorTask,newRecipe;

    try{
      next=TinySimpleNote.record(baseline,f,notesFoodActions.read('crm'),Date.now(),createdDate);
      if(accountLink)next=TinyNoteCategories.attach(next,accountLink.group,accountLink.id,notesFoodActions.read('crm'));
      if(isRecipe){
        const previous=recipeFor();
        if(!equal(previous,recipeBaseline))throw Error('The saved recipe changed elsewhere. Your text is still open.');
        if(baseline?.filed&&!TinySimpleNote.recipeMatches(active,baseline,previous))throw Error('The recipe and note no longer match. Your saved text is kept; review the recipe first.');
        newRecipe=TinySimpleNote.recipe(active,f,previous);
      }
      if(isTask){priorTask=taskFor();if(!equal(priorTask,taskBaseline))throw Error('The linked task changed elsewhere. Your note is still open.');
        if(baseline?.filed&&!priorTask)throw Error('The linked task is missing. No duplicate was created.');
        if(baseline?.filed&&priorTask&&(priorTask.note!==savedFields(baseline).body||priorTask.title!==baseline.title))
          throw Error('The linked task has been edited separately. Open that task to review it first.');}
    }catch(e){status.textContent=e.message;return false;}
    pending=true;if(!automatic)stopVoice();
    try{
      // Save the recoverable original first. Only mark the note filed after
      // the stable task ID exists. A failed task write leaves an unfiled note.
      if(isTask){
        const recoverable={...next,filed:false,simpleCapture:{...next.simpleCapture,destination:'draft'}};
        if(!baseline?.filed){
          if(!notesFoodActions.update('notes',{...notesFoodActions.read('notes'),[active]:recoverable},status,'Saving task…'))return false;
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
      if(isRecipe){
        if(!notesFoodActions.saveSimpleRecipe(active,baseline,recipeBaseline,next,newRecipe,status))return false;
        recipeBaseline=newRecipe;
      }else if(!notesFoodActions.update('notes',{...notesFoodActions.read('notes'),[active]:next},status,choice==='groceries'?'Saved to Groceries.':'Saved.'))return false;
      if(choice==='groceries')notesFoodActions.refreshGroceries?.();
      baseline=next;initialFields=fields();dirty=false;protectEdit();refresh();notesFoodActions.redrawSimpleNotes();return true;
    }catch{status.textContent='Could not finish saving. Your original note is kept; try again.';return false;}
    finally{pending=false;finish.disabled=false;}
  }
  // Every general capture starts here. Category tabs preselect a destination;
  // no new note is filed until the user chooses the existing Save as option.
  function captureFromNotes(voice=false){
    const view=panel.closest('.screen').dataset.activeNoteView;
    const presets={writing:'writing',bank:'brain-bank',client:'client-note',supplier:'contractor-note','work-reference':'reference',personal:'reference'};
    if(open(undefined,presets[view],{keepView:true,scope:view==='work-reference'?'work':'personal'})&&voice&&choice!=='writing')startVoice();
  }
  el('simpleNewNote').onclick=()=>captureFromNotes();
  el('newVoiceNote').onclick=()=>captureFromNotes(true);
  body.oninput=recipeTitle.oninput=ingredients.oninput=changed;date.oninput=scope.onchange=link.onchange=()=>{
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
    // A recipe draft has extra text fields. Moving it back to another
    // destination must keep every entered ingredient and instruction.
    if(choice==='recipe'&&d!=='recipe'){
      const combined=[recipeTitle.value,ingredients.value?'Ingredients:\n'+ingredients.value:'',body.value?'Instructions:\n'+body.value:''].filter(Boolean).join('\n\n');
      if(combined.length>20000){status.textContent='This recipe is too long to combine into one note. Save it as a recipe or shorten the text first.';return;}
      body.value=combined;recipeTitle.value=ingredients.value='';
    }
    const sameChoice=choice===d;
    const enteringRecipe=d==='recipe'&&!sameChoice;
    if(sameChoice&&((relatedGroup&&link.value)||(d==='reference'&&scope.value))){if(d==='reference'||d==='client-note'||d==='contractor-note'){file();return;}}
    choice=d;relatedGroup='';
    if(d==='recipe'){
      if(enteringRecipe)recipeTitle.value=TinySimpleNote.title(body.value);
      changed();recipeTitle.focus();status.textContent='Add the ingredients and instructions, then save the recipe. Your draft is kept in Notes.';return;
    }
    if(d==='writing')stopVoice();
    if(d==='client-note'||d==='contractor-note'){persistDraft();fillLinks(d==='client-note'?'clients':'contractors');refresh();link.focus();status.textContent='Choose the account to save to.';return;}
    if(d==='reference'){persistDraft();scope.value='';refresh();scope.focus();status.textContent='Choose Personal or Work.';return;}
    refresh();file();
  };
  el('simpleNoteWaiting').onclick=()=>{
    if(!active||pending||!baseline||baseline.filed||baseline.simpleCapture.destination!=='draft'||choice==='recipe')return;
    if(!hasContent()){status.textContent='Write your note first.';body.focus();return;}
    if(!equal(current(),baseline)){status.textContent='This note changed elsewhere. Your draft is still here.';return;}
    if(dirty&&!persistDraft())return;
    if(!notesFoodActions.openWaitingFromNote(active,date.value))status.textContent='Save or cancel the open Waiting for entry first. Your note is still in Inbox.';
  };
  function readyToFile(){
    return hasContent()&&choice!=='draft'&&(choice!=='recipe'||recipeValid())&&
      (choice!=='reference'||['work','personal'].includes(scope.value))&&
      (!['client-note','contractor-note'].includes(choice)||!!link.value);
  }
  finish.onclick=()=>{
    const target=returnScreen;clearAutosave();stopVoice();
    // A prefilled heading alone is not a new note. Do not create an empty
    // practice or reading record just because its editor was opened.
    if(active&&!baseline&&!dirty&&equal(fields(),initialFields)){
      if(close()&&target&&target!=='wishlist')show(target);
      return;
    }
    if(active&&hasContent()){
      if(baseline&&baseline.simpleCapture.destination!=='draft'){
        if(dirty&&!file())return;
      }else if(readyToFile()){if(!file())return;}
      else if(!persistDraft())return;
    }else if(active&&dirty&&baseline?.simpleCapture.destination!=='draft'){
      if(!file())return;
    }
    if(close()){notesFoodActions.redrawSimpleNotes();if(target&&target!=='wishlist')show(target);}
  };
  document.addEventListener('tiny-field-voice-start',stopVoice);
  function startVoice(){
    if(choice==='writing')return;
    window.TinyVoiceFields?.stop();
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
      r.start();el('simpleNoteDictate').textContent='Stop dictation';el('simpleNoteDictate').setAttribute('aria-pressed','true');el('simpleNoteDictate').setAttribute('aria-label','Stop dictation');status.textContent='Listening…';
    }catch{stopVoice();status.textContent='Dictation unavailable. Use your keyboard microphone.';}
  }
  el('simpleNoteDictate').onclick=startVoice;
  document.addEventListener('screen-shown',e=>{if(e.target.id!=='wishlist'&&active)close();},true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){stopVoice();clearAutosave();if(active&&dirty&&baseline?.simpleCapture.destination!=='draft')file(true)}});
  window.addEventListener('pagehide',()=>{stopVoice();clearAutosave();if(active&&dirty&&baseline?.simpleCapture.destination!=='draft')file(true)});
})();
