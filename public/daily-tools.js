/* Private, local-first daily guidance. Reuse Tiny’s existing notes and task views. */
(() => {
  const q = id => document.getElementById(id);
  const titleDate = () => new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric'}).format(new Date());
  let guideAction,guideMode,proposedFocus='One small thing';
  function oneTask() {
    const priority=globalThis.tinyLifeSelectedPriority?.();
    if(priority){
      const page=priority.group==='Work'?'work':'home';
      const list=q(page==='work'?'focusTasks':'cabinetHomeToday');
      const matches=Array.from(list?.querySelectorAll('.tinyRow')||[]).filter(row=>row.querySelector('.tinyInfo strong')?.textContent?.trim()===priority.title);
      return {page,row:matches.length===1?matches[0]:null,name:priority.title};
    }
    for(const [id,page] of [['cabinetHomeToday','home'],['focusTasks','work']]){
      const row=q(id)?.querySelector('.tinyRow');
      const name=row?.querySelector('.tinyInfo strong')?.textContent?.trim();
      if(name)return {page,row,name};
    }
  }
  function guide(mode){
    const doButton=q('guideDo');
    const status=q('guideSuggestion');
    const task=oneTask();
    guideMode=mode;
    proposedFocus=task?.name.slice(0,200)||'One small thing of your choice';
    updateFocusStart();
    guideAction=undefined;
    if(mode==='breather'){
      status.textContent='It’s okay to stop for a few minutes. Nothing needs deciding right now. Come back when you feel ready.';
    }else if(mode==='rescue'){
      status.textContent='Pause. Get the thoughts out of your head, then handle just one Inbox item.';
      doButton.textContent='Start a brain dump';
      guideAction=()=>document.querySelector('[data-brain-dump]').click();
    }else if(task){
      status.textContent=(mode==='ten'?'Give this just 10 minutes: ':'Start with: ')+task.name.slice(0,200)+'. You don’t have to finish it all.';
      doButton.textContent='Find this task';
      guideAction=()=>{
        show(task.page);
        if(task.row?.isConnected){task.row.scrollIntoView({block:'center'});task.row.tabIndex=-1;task.row.focus({preventScroll:true});}
      };
    }else{
      status.textContent='No task is showing for today. Tidy one Inbox item, or choose something for yourself.';
      doButton.textContent='Review one Inbox item';
      guideAction=()=>notesFoodActions.startReview();
    }
    doButton.hidden=!guideAction;
  }
  q('guideTen').onclick=()=>guide('ten');
  q('guideMore').onclick=()=>guide('more');
  q('guideRescue').onclick=()=>guide('rescue');
  q('guideBreather').onclick=()=>guide('breather');
  q('guideDo').onclick=()=>guideAction?.();

  // A short, optional focus block, with no automatic completion or alarm.
  const focusStart=q('guideFocusStart'),focusPanel=q('guideFocusTimer');
  const focusClock=q('guideFocusClock'),focusPause=q('guideFocusPause'),focusFinish=q('guideFocusFinish');
  const focusAgain=q('guideFocusAgain'),focusClose=q('guideFocusClose'),focusStatus=q('guideFocusStatus');
  let focusSession,focusInterval;
  function updateFocusStart(){focusStart.hidden=guideMode!=='ten'||!!focusSession}
  function displayFocus(){
    focusClock.value=focusClock.textContent=TinyRules.formatClock(Math.max(0,Math.ceil((focusSession?.remaining||0)/1000)));
  }
  function focusTick(){
    if(focusSession?.state!=='running')return;
    focusSession.remaining=Math.max(0,Math.min(600000,focusSession.deadline-Date.now()));
    displayFocus();
    if(!focusSession.remaining)endFocus(true);
  }
  function runFocus(){
    focusSession.state='running';focusSession.deadline=Date.now()+focusSession.remaining;
    focusPause.textContent='Pause';focusStatus.textContent='Just one small step. You don’t have to finish everything.';
    clearInterval(focusInterval);focusInterval=setInterval(focusTick,1000);focusTick();
  }
  function beginFocus(label){
    if(focusSession&&focusSession.state!=='finished')return;
    focusSession={label,remaining:600000,state:'paused'};
    q('guideFocusTask').textContent=label;
    focusPanel.hidden=false;focusPause.hidden=false;focusFinish.hidden=false;
    focusAgain.hidden=true;focusClose.hidden=true;updateFocusStart();runFocus();
  }
  function endFocus(completed=false){
    if(!focusSession||focusSession.state==='finished')return;
    clearInterval(focusInterval);focusSession.state='finished';
    focusPause.hidden=true;focusFinish.hidden=true;focusAgain.hidden=false;focusClose.hidden=false;
    if(completed){focusSession.remaining=0;displayFocus();}
    focusStatus.textContent=completed?'Ten minutes done! Take a breather, or go for another ten.':
      'That counts. You can leave it there and come back when you’re ready.';
  }
  focusStart.onclick=()=>beginFocus(proposedFocus);
  focusPause.onclick=()=>{
    if(!focusSession)return;
    if(focusSession.state==='paused'){runFocus();return;}
    if(focusSession.state!=='running')return;
    focusTick();if(focusSession.state==='finished')return;
    clearInterval(focusInterval);focusSession.state='paused';
    focusPause.textContent='Resume';focusStatus.textContent='Paused. No rush.';
  };
  focusFinish.onclick=()=>{focusTick();endFocus()};
  focusAgain.onclick=()=>{if(focusSession?.state==='finished')beginFocus(focusSession.label)};
  focusClose.onclick=()=>{if(focusSession?.state==='finished'){focusSession=undefined;focusPanel.hidden=true;updateFocusStart()}};
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)focusTick()});
  document.addEventListener('screen-shown',event=>{if(event.target.id==='focus')focusTick()},true);

  function journalList(id,prefixes){
    const list=q(id), notes=Object.entries(notesFoodActions.read('notes'))
      .filter(([id,n])=>id.startsWith('personal-note:')&&!n.deleted&&!n.filed&&prefixes.some(prefix=>n.title?.startsWith(prefix)))
      .sort(([,a],[,b])=>b.edited-a.edited).slice(0,8);
    list.replaceChildren(...notes.map(([id,note])=>{
      const button=document.createElement('button');
      button.type='button';button.className='note-row';button.textContent=note.title;
      button.onclick=()=>notesFoodActions.openFoundNote(id);
      return button;
    }));
    if(!notes.length){const p=document.createElement('p');p.className='note';p.textContent='Nothing logged yet. Start whenever you like.';list.append(p);}
  }

  // Variable work days: a short block by choice, never a fixed schedule.
  let session,clockTimer,fitnessIdeas=[];
  const fitnessStatus=q('fitnessStatus'),clock=q('fitnessClock');
  const log=q('fitnessLog'),more=q('fitnessMore'),pause=q('fitnessPause'),duration=q('fitnessDuration');
  const choose=q('fitnessActivity'),start=q('fitnessStart'),stop=q('fitnessStop');
  const chosenMinutes=()=>duration.value==='5'?5:10;
  duration.onchange=()=>{start.textContent='Start '+chosenMinutes()+' mins';};
  function durationLabel(seconds){
    const minutes=Math.floor(seconds/60);
    return minutes?minutes+' min':seconds?'Less than 1 min':'0 min';
  }
  function updateRemaining(){
    if(session.running&&!session.paused)session.remaining=Math.max(0,Math.min(session.blockMs,session.deadline-Date.now()));
    clock.value=clock.textContent=TinyRules.formatClock(Math.ceil(session.remaining/1000));
  }
  function tick(){
    if(!session?.running||session.paused)return;
    updateRemaining();
    if(!session.remaining)finish(true);
  }
  function run(){
    session.paused=false;session.deadline=Date.now()+session.remaining;pause.textContent='Pause';
    clearInterval(clockTimer);clockTimer=setInterval(tick,1000);tick();
  }
  function begin(continuing=false){
    if(session?.running)return;
    if(!continuing){
      if(session&&!session.logged&&session.seconds>0&&!window.confirm('Start a new session without logging your last one?'))return;
      session={activity:choose.value,seconds:0,logged:false};fitnessIdeas=[];
    }
    const minutes=continuing?10:chosenMinutes();
    session.running=true;session.blockMs=minutes*60000;session.remaining=session.blockMs;
    q('fitnessTimerPanel').hidden=false;stop.hidden=false;pause.hidden=false;more.hidden=true;log.hidden=true;
    choose.disabled=true;start.disabled=true;duration.disabled=true;log.disabled=false;
    fitnessStatus.textContent='Just this '+minutes+'-minute block. Stop whenever you need to.';
    run();
  }
  function finish(completed=false){
    if(!session?.running)return;
    updateRemaining();
    session.seconds+=Math.max(0,Math.floor((session.blockMs-session.remaining)/1000));
    session.running=false;session.paused=false;clearInterval(clockTimer);
    start.disabled=false;choose.disabled=false;duration.disabled=false;stop.hidden=true;pause.hidden=true;more.hidden=false;log.hidden=false;
    fitnessStatus.textContent=completed?(session.blockMs===600000?'You did your ten minutes!':'Five minutes done!')+
      ' Coffee and reading count as a lovely reward, or keep going if you want.':
      'That counts. You can finish now or carry on if it feels good.';
  }
  start.onclick=()=>begin();
  stop.onclick=()=>finish();
  pause.onclick=()=>{
    if(!session?.running)return;
    if(session.paused){run();fitnessStatus.textContent='Welcome back. Just a little more, if you want.';return;}
    tick();if(!session.running)return;
    session.paused=true;clearInterval(clockTimer);pause.textContent='Resume';fitnessStatus.textContent='Paused. Pick up whenever you are ready.';
  };
  more.onclick=()=>begin(true);
  function offerFitness(gentle=false){
    if(session?.running){fitnessStatus.textContent='Finish this block first, then choose another activity.';return;}
    const choices=Array.from(choose.options,o=>o.value);
    const suggestion=TinyRules.fitnessChoice(notesFoodActions.read('notes'),choices,choose.value,fitnessIdeas,gentle);
    if(!suggestion)return;
    if(fitnessIdeas.includes(suggestion))fitnessIdeas=[];
    fitnessIdeas.push(suggestion);
    choose.value=suggestion;
    if(gentle){duration.value='5';duration.onchange();}
    choose.focus();
    fitnessStatus.textContent=gentle?'Gentle idea: '+suggestion+'. Five minutes is selected, or you can rest.':'New idea: '+suggestion+'. Based on variety in your recent logs, only if it suits today.';
  }
  q('fitnessChange').onclick=()=>offerFitness();
  q('fitnessGentle').onclick=()=>offerFitness(true);
  q('fitnessRest').onclick=()=>{
    if(session?.running){finish();return;}
    fitnessStatus.textContent='Rest is allowed. No missed targets to make up tomorrow.';
  };
  log.onclick=()=>{
    if(!session||session.running||session.logged)return;
    log.disabled=true;
    const title='Fitness · '+titleDate()+' · '+session.activity+' · '+durationLabel(session.seconds);
    const ok=notesFoodActions.addPersonalRecord(title,'Activity: '+session.activity+'\nTime: '+durationLabel(session.seconds)+'\nA little counts.',fitnessStatus);
    if(ok){session.logged=true;more.hidden=true;log.hidden=true;journalList('fitnessHistory',['Fitness ·']);}
    else log.disabled=false;
  };
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick()});

  // Literary activities are written in the existing personal note editor.
  const prompts=[
    'Describe one detail from today that you would normally overlook.',
    'Write a few lines about somewhere in Cyprus that feels like yours.',
    'Begin with: I noticed something different today.',
    'Give a character a small task that turns into a surprising adventure.',
    'Write a memory using one sound, one colour and one smell.',
    'Write for ten minutes about anything, without editing as you go.'
  ];
  let promptIndex=0;
  const showPrompt=()=>q('writingPrompt').textContent=prompts[promptIndex];
  q('nextWritingPrompt').onclick=()=>{promptIndex=(promptIndex+1)%prompts.length;showPrompt()};
  const literaryTitle=q('literaryTitle'),literaryFilter=q('literaryFilter'),literarySearch=q('literarySearch');
  let literaryLimit=8;
  function newLiterary(prefix){
    const writing=prefix==='Writing · ',titleField=writing?q('literaryWritingTitle'):literaryTitle,title=titleField.value.trim();
    const initialText=writing?(title?title+'\n\n':''):prefix+(title||titleDate())+'\n\n';
    if(notesFoodActions.openSimpleCapture(undefined,writing?'writing':'reference',{scope:'personal',initialText}))titleField.value='';
  }
  q('literaryAudio').onclick=()=>newLiterary('Reading · Audiobook · ');
  q('literaryBook').onclick=()=>newLiterary('Reading · Book · ');
  q('literaryWrite').onclick=()=>newLiterary('Writing · ');
  function literaryLabel(n){return n.title||n.lines.find(l=>l.text.trim())?.text.split('\n')[0].slice(0,100)||'Untitled writing';}
  function resumeButton(id,entry,label){
    const button=q(id);button.hidden=!entry;button.onclick=null;
    if(entry){const [key,note]=entry;button.textContent=label+': '+literaryLabel(note);button.onclick=()=>notesFoodActions.openFoundNote(key);}
  }
  function literaryHistory(){
    const notes=notesFoodActions.read('notes');
    const all=TinyRules.literaryEntries(notes);
    const reading=all.find(([,n])=>TinyRules.literaryKind(n)!=='writing');
    const writing=all.find(([,n])=>TinyRules.literaryKind(n)==='writing');
    resumeButton('literaryResumeReading',reading,'Continue reading/listening');
    resumeButton('literaryResumeWriting',writing,'Continue writing');
    q('literaryResume').hidden=!reading&&!writing;
    const entries=TinyRules.literaryEntries(notes,literaryFilter.value||'all',literarySearch.value);
    const list=q('literaryHistory');list.replaceChildren(...entries.slice(0,literaryLimit).map(([key,note])=>{
      const button=document.createElement('button');button.type='button';button.className='note-row';
      button.textContent=literaryLabel(note);button.onclick=()=>notesFoodActions.openFoundNote(key);return button;
    }));
    if(!entries.length){const p=document.createElement('p');p.className='note';p.textContent=all.length?'No matching entries.':'Nothing logged yet. Start whenever you like.';list.append(p);}
    q('literaryMore').hidden=entries.length<=literaryLimit;
  }
  literaryFilter.onchange=literarySearch.oninput=()=>{literaryLimit=8;literaryHistory();};
  q('literaryMore').onclick=()=>{literaryLimit+=8;literaryHistory();};
  showPrompt();

  // Everyday written standard Greek, with optional on-device/browser speech output.
  // Letter sounds are introductory approximations, not a claim about Cypriot dialect.
  const words=[
    ['πατάτες','Potatoes','Shopping'],['νερό','Water','Cafés and menus'],
    ['ψωμί','Bread','Shopping'],['γάλα','Milk','Shopping'],['αυγά','Eggs','Shopping'],
    ['καλημέρα','Good morning','Everyday'],['ευχαριστώ','Thank you','Everyday'],
    ['παρακαλώ','Please / you’re welcome','Everyday'],['πόρτα','Door','Property work'],
    ['κλειδί','Key','Property work'],['σπίτι','House / home','Property work'],
    ['ανοιχτό','Open','Signs'],['κλειστό','Closed','Signs'],['έξοδος','Exit','Signs'],
    ['ντομάτες','Tomatoes','Shopping'],['αγγούρια','Cucumbers','Shopping'],
    ['κοτόπουλο','Chicken','Shopping'],['τυρί','Cheese','Shopping'],
    ['ρύζι','Rice','Shopping'],['κρεμμύδια','Onions','Shopping'],
    ['καφές','Coffee','Cafés and menus'],['τσάι','Tea','Cafés and menus'],
    ['μενού','Menu','Cafés and menus'],['λογαριασμός','Bill','Cafés and menus'],
    ['χωρίς','Without','Cafés and menus'],['παγωτό','Ice cream','Cafés and menus'],
    ['καλησπέρα','Good evening','Everyday'],['συγγνώμη','Sorry / excuse me','Everyday'],
    ['ναι','Yes','Everyday'],['όχι','No','Everyday'],['πόσο κάνει;','How much is it?','Everyday'],
    ['κλειδαριά','Lock','Property work'],['παράθυρο','Window','Property work'],
    ['διαρροή','Leak','Property work'],['καθαρισμός','Cleaning','Property work'],
    ['πισίνα','Swimming pool','Property work'],['κήπος','Garden','Property work'],
    ['επισκευή','Repair','Property work'],['υδραυλικός','Plumber','Property work'],
    ['ραντεβού','Appointment','Property work'],['είσοδος','Entrance','Signs'],
    ['απαγορεύεται','Prohibited','Signs'],['προσοχή','Caution','Signs'],
    ['τουαλέτες','Toilets','Signs'],['χώρος στάθμευσης','Parking area','Signs']
  ];
  const letters=[
    ['Α α','Alpha: a as in father','άλφα'],['Β β','Vita: v','βήτα'],
    ['Γ γ','Gamma: a soft gh or y-like sound','γάμα'],['Δ δ','Delta: th as in this','δέλτα'],
    ['Ε ε','Epsilon: e as in bed','έψιλον'],['Ζ ζ','Zita: z','ζήτα'],['Η η','Ita: ee','ήτα'],
    ['Θ θ','Theta: th as in thin','θήτα'],['Ι ι','Iota: ee','γιώτα'],['Κ κ','Kappa: k','κάπα'],
    ['Λ λ','Lambda: l','λάμδα'],['Μ μ','Mi: m','μι'],['Ν ν','Ni: n','νι'],
    ['Ξ ξ','Xi: ks','ξι'],['Ο ο','Omicron: short o','όμικρον'],['Π π','Pi: p','πι'],
    ['Ρ ρ','Ro: tapped r','ρο'],['Σ σ ς','Sigma: s; ς at the end of words','σίγμα'],
    ['Τ τ','Taf: t','ταυ'],['Υ υ','Ypsilon: ee on its own','ύψιλον'],['Φ φ','Fi: f','φι'],
    ['Χ χ','Chi: ch as in loch, or a softer h-like sound','χι'],
    ['Ψ ψ','Psi: ps','ψι'],['Ω ω','Omega: o','ωμέγα']
  ];
  let greekMode='words',greekIndex=0,greekReviewing=false;
  const baseGreek=()=>greekMode==='letters'?letters:words;
  const savedGreek=()=>baseGreek().filter(row=>TinyRules.greekPracticeKept(notesFoodActions.read('notes'),greekMode,row[0]));
  const greekDeck=()=>{
    if(greekReviewing){const saved=savedGreek();if(saved.length)return saved;greekReviewing=false;}
    if(greekMode==='letters')return letters;
    const category=q('greekCategory').value;
    const selected=words.filter(row=>row[2]===category);
    return selected.length?selected:words;
  };
  const currentGreek=()=>{const deck=greekDeck();greekIndex=Math.min(greekIndex,deck.length-1);return deck[greekIndex];};
  const remember=q('greekRemember'),review=q('greekReview');
  function reviewControls(){
    const row=currentGreek(),kept=TinyRules.greekPracticeKept(notesFoodActions.read('notes'),greekMode,row[0]);
    const count=savedGreek().length;
    remember.textContent=kept?'Remove from practice':'Practise again later';
    remember.setAttribute('aria-pressed',String(kept));
    review.textContent=greekReviewing?'All '+(greekMode==='letters'?'letters':'words'):'My practice '+(greekMode==='letters'?'letters':'words')+' ('+count+')';
    review.setAttribute('aria-pressed',String(greekReviewing));review.disabled=!count&&!greekReviewing;
  }
  remember.onclick=()=>{
    const row=currentGreek(),notes=notesFoodActions.read('notes'),label=row[0];
    const keep=!TinyRules.greekPracticeKept(notes,greekMode,label);
    const id=TinyRules.greekPracticeId(greekMode,label);
    if(!notesFoodActions.update('notes',{...notes,[id]:TinyRules.greekPracticeRecord(greekMode,label,keep,Date.now())},q('greekStatus'),''))return;
    drawGreek();
    q('greekStatus').textContent=keep?'Saved for another practice.':'Removed from your practice list.';
  };
  review.onclick=()=>{
    if(!greekReviewing&&!savedGreek().length)return;
    speech?.cancel();greekReviewing=!greekReviewing;greekIndex=0;drawGreek();
  };
  const practiceStart=q('greekSpeak'),practiceStop=q('greekStopSpeaking');
  const practiceStatus=q('greekPracticeStatus'),heard=q('greekHeard');
  let practice;
  function resetPractice(clear=true){
    const session=practice;practice=undefined;
    practiceStart.disabled=false;practiceStop.hidden=true;practiceStop.disabled=false;
    if(session){
      const r=session.recognition;
      r.onresult=r.onstart=r.onend=r.onerror=null;
      try{r.abort()}catch{}
    }
    if(clear){heard.textContent='';heard.hidden=true;practiceStatus.textContent='';}
  }
  function finishPractice(session){
    if(practice!==session)return;
    const r=session.recognition;
    r.onresult=r.onstart=r.onend=r.onerror=null;
    practice=undefined;practiceStart.disabled=false;practiceStop.hidden=true;practiceStop.disabled=false;
    if(!session.result&&!session.error)practiceStatus.textContent='No word recognised. Try again whenever you like.';
  }
  document.addEventListener('tiny-field-voice-start',()=>{resetPractice(false);speech?.cancel()});
  practiceStart.onclick=()=>{
    window.TinyVoiceFields?.stop();
    if(practice)return;
    resetPractice();
    const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!Recognition){practiceStatus.textContent='Speaking practice is not available in this browser. You can still listen and repeat.';return;}
    speech?.cancel();
    let recognition;
    try{recognition=new Recognition();}catch{practiceStatus.textContent='Could not start speaking practice. Listen and repeat instead.';return;}
    const row=currentGreek();
    const expected=greekMode==='words'?[row[0]]:[row[2],...row[0].split(' ')];
    const session={recognition,expected,result:false,error:false};practice=session;
    recognition.lang='el-GR';recognition.continuous=false;recognition.interimResults=false;recognition.maxAlternatives=1;
    practiceStart.disabled=true;practiceStop.hidden=false;practiceStatus.textContent='Starting microphone…';
    recognition.onstart=()=>{if(practice===session)practiceStatus.textContent='Listening. Say the Greek word or letter name.';};
    recognition.onresult=event=>{
      if(practice!==session)return;
      const transcript=Array.from(event.results||[]).filter(r=>r.isFinal).map(r=>r[0]?.transcript||'').join(' ').trim().slice(0,240);
      if(!transcript)return;
      session.result=true;heard.textContent=transcript;heard.hidden=false;
      practiceStatus.textContent=TinyRules.matchesGreek(transcript,session.expected)?
        'The browser heard the expected word! This is not a pronunciation score.':
        'The browser heard the words below. Listen and try again if you want; recognition can be wrong.';
    };
    recognition.onerror=()=>{
      if(practice!==session)return;
      session.error=true;practiceStatus.textContent='Speech could not be recognised. Check your microphone or try listening and repeating.';
      resetPractice(false);
    };
    recognition.onend=()=>finishPractice(session);
    try{recognition.start();}catch{session.error=true;practiceStatus.textContent='Could not start the microphone. Listen and repeat instead.';resetPractice(false);}
  };
  practiceStop.onclick=()=>{
    if(!practice)return;
    practiceStop.disabled=true;
    try{practice.recognition.stop()}catch{resetPractice(false);practiceStatus.textContent='Listening stopped.';}
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden)resetPractice()});
  window.addEventListener?.('pagehide',()=>resetPractice());
  function drawGreek(){
    resetPractice();
    const [label,answer,context]=currentGreek();
    q('greekCategoryRow').hidden=greekMode!=='words'||greekReviewing;
    q('greekCard').textContent=label;
    q('greekContext').textContent=greekMode==='words'?context:'Learn to recognise a letter.';
    q('greekAnswer').textContent=answer;
    q('greekAnswer').hidden=true;q('greekReveal').textContent='Show meaning';
    q('greekStatus').textContent='';
    q('greekWords').setAttribute('aria-pressed',String(greekMode==='words'));
    q('greekLetters').setAttribute('aria-pressed',String(greekMode==='letters'));
    reviewControls();
  }
  const speech=window.speechSynthesis;
  function speakGreek(text,status){
    window.TinyVoiceFields?.stop();
    resetPractice();
    if(!speech||!window.SpeechSynthesisUtterance){status.textContent='Speech is unavailable in this browser.';return;}
    const voices=speech.getVoices();
    const voice=voices.find(v=>/^el-CY$/i.test(v.lang))||voices.find(v=>/^el(?:-|$)/i.test(v.lang));
    if(!voice){status.textContent='No Greek voice found. Add a Greek voice in your device’s speech settings or try again.';return;}
    const utterance=new SpeechSynthesisUtterance(text);
    utterance.lang=voice.lang;utterance.voice=voice;utterance.rate=.8;
    utterance.onerror=()=>status.textContent='This device couldn’t play the Greek voice.';
    speech.cancel();speech.speak(utterance);
  }
  q('greekListen').onclick=()=>{
    const row=currentGreek();speakGreek(greekMode==='letters'?row[2]:row[0],q('greekStatus'));
  };
  // Look up typed/pasted Greek locally using only the existing vocabulary.
  const lookupInput=q('greekLookupInput'),lookupMeaning=q('greekLookupMeaning'),lookupStatus=q('greekLookupStatus'),lookupSave=q('greekLookupSave');
  let lookupResult;
  function lookUp(){
    const previous=lookupResult;
    lookupResult=TinyRules.greekLookup(lookupInput.value,words);
    lookupStatus.textContent='';
    lookupMeaning.textContent=lookupResult?lookupResult.meaning:'Paste or type a Greek word first.';
    lookupSave.disabled=!lookupResult||(!!previous&&previous.text===lookupResult.text&&lookupSave.disabled);
    return lookupResult;
  }
  lookupInput.oninput=()=>{lookupResult=undefined;lookupMeaning.textContent=lookupStatus.textContent='';lookupSave.disabled=true;};
  q('greekLookupForm').onsubmit=event=>{event.preventDefault();lookUp();};
  q('greekLookupListen').onclick=()=>{
    const result=lookupResult||lookUp();
    if(result)speakGreek(result.text,lookupStatus);
  };
  lookupSave.onclick=()=>{
    if(!lookupResult||lookupSave.disabled)return;
    const title='Greek · '+lookupResult.text;
    const meaning=lookupResult.exact?lookupResult.meaning:'Meaning to check. '+lookupResult.meaning;
    if(notesFoodActions.addPersonalRecord(title,meaning,lookupStatus))lookupSave.disabled=true;
  };
  q('greekCategory').onchange=()=>{speech?.cancel();greekReviewing=false;greekMode='words';greekIndex=0;drawGreek()};
  q('greekWords').onclick=()=>{speech?.cancel();greekReviewing=false;greekMode='words';greekIndex=0;drawGreek()};
  q('greekLetters').onclick=()=>{speech?.cancel();greekReviewing=false;greekMode='letters';greekIndex=0;drawGreek()};
  q('greekReveal').onclick=()=>{const answer=q('greekAnswer');answer.hidden=!answer.hidden;q('greekReveal').textContent=answer.hidden?'Show meaning':'Hide meaning'};
  q('greekNext').onclick=()=>{speech?.cancel();greekIndex=(greekIndex+1)%greekDeck().length;drawGreek()};
  q('greekPracticeNote').onclick=()=>notesFoodActions.openSimpleCapture(undefined,'reference',{scope:'personal',initialText:'Greek · '+titleDate()+'\n\n'});
  drawGreek();
  function refreshHistory(){
    journalList('fitnessHistory',['Fitness ·']);
    literaryHistory();
  }
  document.addEventListener('screen-shown',event=>{
    if(event.target.id==='fitness'||event.target.id==='literary')refreshHistory();
    if(event.target.id!=='greek'){speech?.cancel();resetPractice();}else drawGreek();
  },true);
  document.addEventListener('kathy-sync-applied',()=>{refreshHistory();if(q('greek').classList.contains('active'))drawGreek();});
  refreshHistory();
})();
