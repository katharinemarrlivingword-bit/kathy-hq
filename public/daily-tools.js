/* Private, local-first daily guidance. Reuse Tiny’s existing notes and task views. */
(() => {
  const q = id => document.getElementById(id);
  const titleDate = () => new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric'}).format(new Date());
  let guideAction,guideMode,proposedFocus='One small thing';
  function oneTask() {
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
    if(mode==='rescue'){
      status.textContent='Pause. Get the thoughts out of your head, then handle just one Inbox item.';
      doButton.textContent='Start a brain dump';
      guideAction=()=>document.querySelector('[data-brain-dump]').click();
    }else if(task){
      status.textContent=(mode==='ten'?'Give this just 10 minutes: ':'Start with: ')+task.name.slice(0,200)+'. You don’t have to finish it all.';
      doButton.textContent='Find this task';
      guideAction=()=>{
        show(task.page);
        if(task.row.isConnected){task.row.scrollIntoView({block:'center'});task.row.tabIndex=-1;task.row.focus({preventScroll:true});}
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

  // A ten-minute minimum, not a calendar commitment. Nothing happens without a click.
  let session;
  let clockTimer;
  const fitnessStatus=q('fitnessStatus'), clock=q('fitnessClock');
  const log=q('fitnessLog'), more=q('fitnessMore');
  const choose=q('fitnessActivity'), start=q('fitnessStart'), stop=q('fitnessStop');
  function durationLabel(seconds){
    const minutes=Math.floor(seconds/60);
    return minutes?minutes+' min':seconds?'Less than 1 min':'0 min';
  }
  function tick(){
    if(!session?.running)return;
    const remaining=Math.max(0,Math.ceil((session.deadline-Date.now())/1000));
    clock.value=clock.textContent=TinyRules.formatClock(remaining);
    if(!remaining)finish(true);
  }
  function begin(continuing=false){
    if(session?.running)return;
    if(!continuing)session={activity:choose.value,seconds:0,logged:false};
    session.running=true;session.start=Date.now();session.deadline=session.start+600000;
    q('fitnessTimerPanel').hidden=false;stop.hidden=false;more.hidden=true;log.hidden=true;
    choose.disabled=true;start.disabled=true;log.disabled=false;
    fitnessStatus.textContent='Just this ten-minute block. Stop whenever you need to.';
    clearInterval(clockTimer);clockTimer=setInterval(tick,1000);tick();
  }
  function finish(completed=false){
    if(!session?.running)return;
    session.seconds+=Math.max(0,Math.min(600,Math.floor((Date.now()-session.start)/1000)));
    session.running=false;clearInterval(clockTimer);
    start.disabled=false;choose.disabled=false;stop.hidden=true;more.hidden=false;log.hidden=false;
    fitnessStatus.textContent=completed?'You did your ten minutes! Coffee and reading count as a lovely reward, or keep going if you want.':
      'That counts. You can finish now or carry on if it feels good.';
  }
  start.onclick=()=>begin();
  stop.onclick=()=>finish();
  more.onclick=()=>begin(true);
  q('fitnessChange').onclick=()=>{
    if(session?.running){fitnessStatus.textContent='Finish this block first, then choose another activity.';return;}
    choose.selectedIndex=(choose.selectedIndex+1)%choose.options.length;
    choose.focus();fitnessStatus.textContent='New idea: '+choose.value+'. Only if you fancy it.';
  };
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
  q('literaryAudio').onclick=()=>notesFoodActions.openPersonalDraft('Reading · Audiobook · '+titleDate());
  q('literaryBook').onclick=()=>notesFoodActions.openPersonalDraft('Reading · Book · '+titleDate());
  q('literaryWrite').onclick=()=>notesFoodActions.openPersonalDraft('Writing · '+titleDate());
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
  let greekMode='words',greekIndex=0;
  const greekDeck=()=>{
    if(greekMode==='letters')return letters;
    const category=q('greekCategory').value;
    const selected=words.filter(row=>row[2]===category);
    return selected.length?selected:words;
  };
  const currentGreek=()=>greekDeck()[greekIndex];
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
  practiceStart.onclick=()=>{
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
    q('greekCategoryRow').hidden=greekMode!=='words';
    q('greekCard').textContent=label;
    q('greekContext').textContent=greekMode==='words'?context:'Learn to recognise a letter.';
    q('greekAnswer').textContent=answer;
    q('greekAnswer').hidden=true;q('greekReveal').textContent='Show meaning';
    q('greekStatus').textContent='';
    q('greekWords').setAttribute('aria-pressed',String(greekMode==='words'));
    q('greekLetters').setAttribute('aria-pressed',String(greekMode==='letters'));
  }
  const speech=window.speechSynthesis;
  q('greekListen').onclick=()=>{
    resetPractice();
    if(!speech||!window.SpeechSynthesisUtterance){q('greekStatus').textContent='Speech is unavailable in this browser.';return;}
    const voice=speech.getVoices().find(v=>/^el(?:-|$)/i.test(v.lang));
    if(!voice){q('greekStatus').textContent='No Greek voice found. Add a Greek voice in your device’s speech settings or try again.';return;}
    const row=currentGreek(), utterance=new SpeechSynthesisUtterance(greekMode==='letters'?row[2]:row[0]);
    utterance.lang=voice.lang;utterance.voice=voice;utterance.rate=.8;
    utterance.onerror=()=>q('greekStatus').textContent='This device couldn’t play the Greek voice.';
    speech.cancel();speech.speak(utterance);
  };
  q('greekCategory').onchange=()=>{speech?.cancel();greekMode='words';greekIndex=0;drawGreek()};
  q('greekWords').onclick=()=>{speech?.cancel();greekMode='words';greekIndex=0;drawGreek()};
  q('greekLetters').onclick=()=>{speech?.cancel();greekMode='letters';greekIndex=0;drawGreek()};
  q('greekReveal').onclick=()=>{const answer=q('greekAnswer');answer.hidden=!answer.hidden;q('greekReveal').textContent=answer.hidden?'Show meaning':'Hide meaning'};
  q('greekNext').onclick=()=>{speech?.cancel();greekIndex=(greekIndex+1)%greekDeck().length;drawGreek()};
  q('greekPracticeNote').onclick=()=>notesFoodActions.openPersonalDraft('Greek · '+titleDate());
  drawGreek();
  function refreshHistory(){
    journalList('fitnessHistory',['Fitness ·']);
    journalList('literaryHistory',['Reading ·','Writing ·']);
  }
  document.addEventListener('screen-shown',event=>{
    if(event.target.id==='fitness'||event.target.id==='literary')refreshHistory();
    if(event.target.id!=='greek'){speech?.cancel();resetPractice();}
  },true);
  document.addEventListener('kathy-sync-applied',refreshHistory);
  refreshHistory();
})();
