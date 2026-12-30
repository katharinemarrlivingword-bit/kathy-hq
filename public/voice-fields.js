/* Explicit text-field dictation. Speech is handled by the browser, never stored as audio by Tiny. */
(()=>{
  const controls=new Map();
  let session;
  let observer;
  const fallback='Use your keyboard’s dictation microphone or type.';
  function writing(field){return field.closest('#wishlist')?.dataset.activeNoteView==='writing'||!!field.closest('[data-no-dictation=true]');}
  function available(field){
    return field.isConnected&&!field.disabled&&!field.readOnly&&!field.closest('[hidden]')&&
      !field.closest('dialog:not([open])')&&field.getClientRects().length>0&&
      (!field.closest('.screen')||field.closest('.screen').classList.contains('active'))&&
      !document.hidden&&!writing(field);
  }
  function finish(message='Dictation finished. Review your text.'){
    const current=session;
    if(!current)return;
    session=undefined;observer?.disconnect();observer=undefined;
    const {recognition,button,status}=current;
    recognition.onresult=recognition.onstart=recognition.onend=recognition.onerror=null;
    try{recognition.abort()}catch{}
    button.textContent='Dictate';button.disabled=false;button.setAttribute('aria-pressed','false');
    status.textContent=message;status.hidden=!message;
  }
  function visibility(){
    for(const [field,control] of controls){
      if(!field.isConnected){controls.delete(field);continue;}
      control.wrapper.hidden=writing(field);
    }
  }
  function attach(field,label,lang='en-GB'){
    if(!field||controls.has(field)||!field.matches('textarea,input:not([type]),input[type=text],input[type=search]'))return;
    const wrapper=document.createElement('span');wrapper.className='tiny-dictation-controls';
    const button=document.createElement('button');button.type='button';button.className='tiny-field-dictate secondary-action';
    button.textContent='Dictate';button.setAttribute('aria-label','Dictate '+label);button.setAttribute('aria-pressed','false');
    const status=document.createElement('span');status.className='tiny-field-voice-status';status.setAttribute('role','status');status.hidden=true;
    wrapper.append(button,status);
    // Preserve existing labels, form field names and event handlers.
    (field.closest('label')||field).after(wrapper);
    controls.set(field,{wrapper,button,status});
    button.onclick=()=>{
      if(session?.field===field){
        button.disabled=true;status.textContent='Finishing…';
        try{session.recognition.stop()}catch{finish()}
        return;
      }
      finish('');
      if(!available(field))return;
      const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
      if(!Recognition){status.textContent=fallback;status.hidden=false;field.focus();return;}
      document.dispatchEvent(new Event('tiny-field-voice-start'));
      let recognition;
      try{recognition=new Recognition()}catch{status.textContent=fallback;status.hidden=false;field.focus();return;}
      const current={field,recognition,button,status,seen:new Set()};
      session=current;
      recognition.lang=lang;recognition.continuous=true;recognition.interimResults=false;
      button.textContent='Stop';button.setAttribute('aria-pressed','true');
      status.hidden=false;status.textContent='Starting microphone…';
      field.focus();
      const valid=()=>session===current&&available(field);
      recognition.onstart=()=>{if(valid())status.textContent='Listening…';};
      recognition.onresult=event=>{
        if(!valid()){if(session===current)finish('');return;}
        const pieces=[];
        for(let i=event.resultIndex;i<event.results.length;i++){
          const result=event.results[i];
          if(!result.isFinal||current.seen.has(i))continue;
          current.seen.add(i);
          const part=String(result[0]?.transcript||'').trim();if(part)pieces.push(part);
        }
        if(!pieces.length)return;
        const old=field.value,added=(old&&!/\s$/.test(old)?' ':'')+pieces.join(' ');
        const limit=field.maxLength>=0?field.maxLength:20000;
        if(old.length>=limit){finish('This field is full.');return;}
        field.value=old+added.slice(0,limit-old.length);
        field.dispatchEvent(new Event('input',{bubbles:true}));
        if(old.length+added.length>limit)finish('This field is full. Review your text.');
      };
      recognition.onend=()=>{if(session===current)finish();};
      recognition.onerror=()=>{if(session===current)finish('Dictation unavailable. '+fallback);};
      // Watch only while listening. Closing a form, changing screens or replacing
      // an input must never let late recognition results reach another field.
      observer=new MutationObserver(()=>{if(session===current&&!available(field))finish('');});
      observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','open','disabled','readonly','class','data-active-note-view','data-no-dictation']});
      try{recognition.start()}catch{finish('Dictation unavailable. '+fallback);}
    };
    visibility();
  }
  window.TinyVoiceFields={attach,stop:()=>finish('')};
  const fields={
    monthEndQueryInput:'month-end query',waitingTitle:'follow-up title',waitingPerson:'person',
    waitingDetails:'follow-up details',assistantTitle:'assistant item title',assistantText:'assistant item text',
    wardrobeOutfitName:'outfit name',wardrobeName:'clothing name',wardrobeSearch:'wardrobe search',literaryTitle:'book or audiobook title',
    greekLookupInput:'Greek word',greekRequestInput:'phrase to learn',brainDumpText:'brain dump',newBankTitle:'Brain Bank title',
    taskEditTitle:'task title',bankNoteTitle:'note title',noteTaskTitle:'task title from note',
    personalNoteSearch:'notes search',noteSearch:'Inbox search',bankSearch:'Brain Bank search',
    cabinetTaskSearch:'task search',findAll:'Tiny search'
  };
  for(const [id,label] of Object.entries(fields))attach(document.getElementById(id),label,id==='greekLookupInput'?'el-GR':'en-GB');
  for(const field of document.querySelectorAll('[data-tiny-dictation-label]'))attach(field,field.dataset.tinyDictationLabel);
  document.addEventListener('screen-shown',()=>{finish('');visibility();},true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)finish('');});
  window.addEventListener('pagehide',()=>finish(''));
  document.addEventListener('close',event=>{if(session&&event.target.contains(session.field))finish('');},true);
  const notes=document.getElementById('wishlist');
  if(notes)new MutationObserver(visibility).observe(notes,{attributes:true,subtree:true,attributeFilter:['data-active-note-view','data-no-dictation']});
})();
