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
  const already=q('fitnessAlreadyDone'),manualForm=q('fitnessManualForm'),manualActivity=q('fitnessManualActivity');
  const manualMinutes=q('fitnessManualMinutes'),manualSave=q('fitnessManualSave'),manualStatus=q('fitnessManualStatus');
  function showManual(open){
    manualForm.hidden=!open;already.setAttribute('aria-expanded',String(open));
    if(open){manualActivity.value=choose.value;manualStatus.textContent='';manualActivity.focus();}
  }
  already.onclick=()=>{if(!session?.running)showManual(manualForm.hidden);};
  manualForm.onsubmit=e=>{
    e.preventDefault();
    if(manualForm.hidden||session?.running||manualSave.disabled)return;
    const activity=manualActivity.value,minutes=Number(manualMinutes.value);
    if(!Array.from(choose.options,o=>o.value).includes(activity)||!Number.isInteger(minutes)||minutes<1||minutes>1440){
      manualStatus.textContent='Choose an activity and enter minutes between 1 and 1440.';return;
    }
    manualSave.disabled=true;
    try{
      const title='Fitness · '+titleDate()+' · '+activity+' · '+minutes+' min';
      const ok=notesFoodActions.addPersonalRecord(title,'Activity: '+activity+'\nTime: '+minutes+' min\nA little counts.',manualStatus);
      if(ok){showManual(false);manualMinutes.value='10';fitnessStatus.textContent='Logged. Lovely work!';journalList('fitnessHistory',['Fitness ·']);already.focus();}
    }finally{manualSave.disabled=false;}
  };
  const chosenMinutes=()=>duration.value==='5'?5:10;
  duration.onchange=()=>{start.textContent='Start '+chosenMinutes()+' mins';start.setAttribute?.('aria-label',start.textContent);};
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
    showManual(false);already.disabled=true;choose.disabled=true;start.disabled=true;duration.disabled=true;log.disabled=false;
    fitnessStatus.textContent='Just this '+minutes+'-minute block. Stop whenever you need to.';
    run();
  }
  function finish(completed=false){
    if(!session?.running)return;
    updateRemaining();
    session.seconds+=Math.max(0,Math.floor((session.blockMs-session.remaining)/1000));
    session.running=false;session.paused=false;clearInterval(clockTimer);
    already.disabled=false;start.disabled=false;choose.disabled=false;duration.disabled=false;stop.hidden=true;pause.hidden=true;more.hidden=false;log.hidden=false;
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

  // Rewards are a gentle choice for this visit, not a target or a stored record.
  const rewards=Array.from(document.querySelectorAll?.('#fitness [data-reward]')||[]);
  for(const reward of rewards)reward.onclick=()=>{
    for(const item of rewards)item.setAttribute('aria-pressed',String(item===reward));
    const status=q('fitnessRewardStatus');status.hidden=false;
    status.textContent=reward.dataset.reward==='Coffee'?'Time for a lovely coffee.':'Time for a little listening. Enjoy!';
  };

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
    ['τουαλέτες','Toilets','Signs'],['χώρος στάθμευσης','Parking area','Signs'],
    ['ανοικτό','Open','Signs'],['ανοικτά','Open','Signs'],['κλειστά','Closed','Signs'],
    ['ωράριο','Opening hours','Signs'],['φαρμακείο','Pharmacy','Signs'],['στάση','Stop','Signs'],
    ['απαγορεύεται η στάθμευση','No parking','Signs'],['ιδιωτικός χώρος','Private area','Signs'],
    ['πατάτα','Potato','Shopping'],['κρεμμύδι','Onion','Shopping'],['φρούτα','Fruit','Shopping'],
    ['λαχανικά','Vegetables','Shopping'],['λεμόνια','Lemons','Shopping'],['πορτοκάλια','Oranges','Shopping'],
    ['ελαιόλαδο','Olive oil','Shopping'],['τιμή','Price','Shopping'],['προσφορά','Offer / quotation','Shopping'],
    ['απόδειξη','Receipt','Shopping'],['ταμείο','Checkout / till','Shopping'],
    ['φούρνος','Bakery / oven','Shopping'],['παγωμένος','Iced / frozen','Cafés and menus'],
    ['ζάχαρη','Sugar','Cafés and menus'],['αλάτι','Salt','Cafés and menus'],
    ['ηλεκτρολόγος','Electrician','Property work'],['διακόπτης','Switch','Property work'],
    ['μετρητής','Meter','Property work'],['θερμοσίφωνας','Water heater','Property work'],
    ['βλάβη','Fault / breakdown','Property work'],['επιθεώρηση','Inspection','Property work'],
    ['ιδιοκτήτης','Owner / landlord','Property work'],['ενοικιαστής','Tenant','Property work'],
    ['αύριο','Tomorrow','Everyday'],['σήμερα','Today','Everyday'],['τώρα','Now','Everyday'],
    ['αριστερά','Left','Everyday'],['δεξιά','Right','Everyday']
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
  const phrases=[
    ['Καλημέρα, τι κάνεις;','Good morning, how are you?','Everyday'],
    ['Μπορώ να πληρώσω με κάρτα;','Can I pay by card?','Shopping'],
    ['Πόσο κοστίζει;','How much does it cost?','Shopping'],
    ['Θα ήθελα έναν καφέ, παρακαλώ.','I would like a coffee, please.','Cafés and menus',['I would like a coffee','Coffee please']],
    ['Τον λογαριασμό, παρακαλώ.','The bill, please.','Cafés and menus'],
    ['Πού είναι οι τουαλέτες;','Where are the toilets?','Everyday'],
    ['Δεν καταλαβαίνω.','I do not understand.','Everyday'],
    ['Μιλάτε αγγλικά;','Do you speak English?','Everyday'],
    ['Μπορείτε να το πείτε πιο αργά;','Can you say that more slowly?','Everyday'],
    ['Έχουμε ένα ραντεβού.','We have an appointment.','Property work'],
    ['Πού είναι το κλειδί;','Where is the key?','Property work'],
    ['Υπάρχει διαρροή νερού.','There is a water leak.','Property work'],
    ['Θα έρθουμε αύριο.','We will come tomorrow.','Property work'],
    ['Ευχαριστώ πολύ.','Thank you very much.','Everyday'],
    ['Τα λέμε αύριο.','See you tomorrow.','Everyday'],
    ['Πού είναι το φαρμακείο;','Where is the pharmacy?','Everyday'],
    ['Μπορείτε να με βοηθήσετε;','Can you help me?','Everyday'],
    ['Έχετε πατάτες;','Do you have potatoes?','Shopping'],
    ['Θα ήθελα ένα κιλό πατάτες.','I would like a kilo of potatoes.','Shopping'],
    ['Μπορώ να έχω την απόδειξη, παρακαλώ;','Can I have the receipt, please?','Shopping',['Can I have a receipt']],
    ['Χωρίς ζάχαρη, παρακαλώ.','Without sugar, please.','Cafés and menus',['No sugar please']],
    ['Μπορώ να έχω νερό, παρακαλώ;','Can I have water, please?','Cafés and menus',['Water please']],
    ['Πότε μπορείτε να έρθετε;','When can you come?','Property work'],
    ['Μπορείτε να μου στείλετε μια προσφορά;','Can you send me a quotation?','Property work',['Can you send me a quote']],
    ['Είναι κλειδωμένο;','Is it locked?','Property work'],
    ['Δεν έχουμε ζεστό νερό.','We have no hot water.','Property work',['There is no hot water']],
    ['Χρειαζόμαστε έναν ηλεκτρολόγο.','We need an electrician.','Property work'],
    ['Χρειαζόμαστε έναν υδραυλικό.','We need a plumber.','Property work'],
    ['Πότε θα είναι έτοιμο;','When will it be ready?','Property work']
  ];
  const syllables={
    'αυγά':'αυ·γά','κρεμμύδια':'κρεμ·μύ·δια','τσάι':'τσά·ι','χωρίς':'χω·ρίς','υδραυλικός':'υ·δραυ·λι·κός','τουαλέτες':'του·α·λέ·τες','απαγορεύεται':'α·πα·γο·ρεύ·ε·ται','πατάτες':'πα·τά·τες','νερό':'νε·ρό','ψωμί':'ψω·μί','γάλα':'γά·λα','καλημέρα':'κα·λη·μέ·ρα','ευχαριστώ':'ευ·χα·ρι·στώ','παρακαλώ':'πα·ρα·κα·λώ',
    'πόρτα':'πόρ·τα','κλειδί':'κλει·δί','σπίτι':'σπί·τι','ανοιχτό':'α·νοι·χτό','κλειστό':'κλει·στό','έξοδος':'έ·ξο·δος',
    'ντομάτες':'ντο·μά·τες','αγγούρια':'αγ·γού·ρια','κοτόπουλο':'κο·τό·που·λο','τυρί':'τυ·ρί','ρύζι':'ρύ·ζι','καφές':'κα·φές','μενού':'με·νού','λογαριασμός':'λο·γα·ρια·σμός',
    'παγωτό':'πα·γω·τό','καλησπέρα':'κα·λη·σπέ·ρα','συγγνώμη':'συγ·γνώ·μη','όχι':'ό·χι','κλειδαριά':'κλει·δα·ριά','παράθυρο':'πα·ρά·θυ·ρο',
    'διαρροή':'δι·αρ·ρο·ή','καθαρισμός':'κα·θα·ρι·σμός','πισίνα':'πι·σί·να','κήπος':'κή·πος','επισκευή':'ε·πι·σκευ·ή','ραντεβού':'ρα·ντε·βού','είσοδος':'εί·σο·δος','προσοχή':'προ·σο·χή'
  };
  let greekMode='words',greekIndex=0,greekReviewing=false;
  const baseGreek=()=>greekMode==='letters'?letters:greekMode==='phrases'?phrases:words;
  const savedGreek=()=>baseGreek().filter(row=>TinyRules.greekPracticeKept(notesFoodActions.read('notes'),greekMode,row[0]));
  const greekDeck=()=>{
    if(greekReviewing){const saved=savedGreek();if(saved.length)return saved;greekReviewing=false;}
    if(greekMode==='letters')return letters;
    if(greekMode==='phrases')return phrases;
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
    review.textContent=greekReviewing?'All '+(greekMode==='letters'?'letters':greekMode==='phrases'?'phrases':'words'):'My practice '+(greekMode==='letters'?'letters':greekMode==='phrases'?'phrases':'words')+' ('+count+')';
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
  const practiceStatus=q('greekPracticeStatus'),heard=q('greekHeard'),manual=q('greekManual'),manualInput=q('greekManualInput');
  const expectedWords=()=>{const row=currentGreek();return greekMode==='letters'?[row[2],...row[0].split(' ')]:[row[0]]};
  function compare(text,expected){
    if(!text.trim())return;heard.textContent=text;heard.hidden=false;
    practiceStatus.textContent=TinyRules.matchesGreek(text,expected)?'Heard the expected word or phrase! This is not a pronunciation score.':'Heard these words. Try again if you like; recognition can be wrong.';
  }
  function manualFallback(message){practiceStatus.textContent=message;manual.hidden=false;}
  q('greekManualToggle').onclick=()=>{resetPractice(false);manual.hidden=!manual.hidden;if(!manual.hidden)manualInput.focus();};
  q('greekManualCheck').onclick=()=>compare(manualInput.value,expectedWords());
  let practice;
  function resetPractice(clear=true){
    const session=practice;practice=undefined;
    practiceStart.disabled=false;practiceStop.hidden=true;practiceStop.disabled=false;
    if(session){window.clearTimeout?.(session.timer);
      const r=session.recognition;
      r.onresult=r.onstart=r.onend=r.onerror=null;
      try{r.abort()}catch{}
    }
    if(clear){heard.textContent='';heard.hidden=true;practiceStatus.textContent='';manual.hidden=true;manualInput.value='';}
  }
  function finishPractice(session){
    if(practice!==session)return;
    window.clearTimeout?.(session.timer);
    const r=session.recognition;
    r.onresult=r.onstart=r.onend=r.onerror=null;
    practice=undefined;practiceStart.disabled=false;practiceStop.hidden=true;practiceStop.disabled=false;
    if(!session.result&&!session.error)manualFallback('Nothing heard. Try again or use your Greek keyboard microphone.');
  }
  document.addEventListener('tiny-field-voice-start',()=>{resetPractice(false);speech?.cancel()});
  practiceStart.onclick=()=>{
    window.TinyVoiceFields?.stop();
    if(practice)return;
    resetPractice();
    const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!Recognition){manualFallback('Speaking practice is not available in this browser. Use your Greek keyboard microphone.');return;}
    speech?.cancel();
    let recognition;
    try{recognition=new Recognition();}catch{manualFallback('Could not start speaking practice. Use your Greek keyboard microphone.');return;}
    const expected=expectedWords();
    const session={recognition,expected,result:false,error:false};practice=session;
    recognition.lang='el-GR';recognition.continuous=false;recognition.interimResults=false;recognition.maxAlternatives=3;
    practiceStart.disabled=true;practiceStop.hidden=false;practiceStatus.textContent='Starting microphone…';
    recognition.onstart=()=>{if(practice===session){window.clearTimeout?.(session.timer);practiceStatus.textContent='Listening…';}};
    recognition.onresult=event=>{
      if(practice!==session)return;
      const transcript=Array.from(event.results||[]).filter(r=>r.isFinal).map(r=>r[0]?.transcript||'').join(' ').trim().slice(0,240);
      if(!transcript)return;
      session.result=true;compare(transcript,session.expected);
    };
    recognition.onerror=event=>{
      if(practice!==session)return;
      session.error=true;resetPractice(false);
      manualFallback(['not-allowed','service-not-allowed'].includes(event?.error)?'Microphone not allowed. Check permissions or use your keyboard mic.':event?.error==='network'?'Speech service unavailable. Use your keyboard mic.':'Nothing recognised. Try again or use your keyboard mic.');
    };
    recognition.onend=()=>finishPractice(session);
    try{recognition.start();if(practice===session&&practiceStatus.textContent==='Starting microphone…')session.timer=window.setTimeout?.(()=>{if(practice===session){resetPractice(false);manualFallback('Microphone did not start. Use your Greek keyboard mic.');}},8000);}catch{session.error=true;resetPractice(false);manualFallback('Could not start the microphone. Use your Greek keyboard mic.');}
  };
  practiceStop.onclick=()=>{
    if(!practice)return;
    practiceStop.disabled=true;
    const session=practice;window.clearTimeout?.(session.timer);
    try{session.recognition.stop();if(practice===session)session.timer=window.setTimeout?.(()=>{if(practice===session){const result=session.result;resetPractice(false);if(!result)manualFallback('Nothing heard. Use your Greek keyboard mic.');}},4000);}catch{resetPractice(false);manualFallback('Listening stopped. Try the keyboard mic.');}
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden)resetPractice()});
  window.addEventListener?.('pagehide',()=>resetPractice());
  function drawGreek(){
    resetPractice();
    const [label,answer,context]=currentGreek();
    q('greekCategoryRow').hidden=greekMode!=='words'||greekReviewing;
    q('greekCard').textContent=label;
    q('greekContext').textContent=greekMode==='letters'?'':context;
    q('greekSyllables').hidden=true;
    q('greekKeepPhrase').hidden=greekMode==='letters';
    q('greekAnswer').textContent=answer;
    q('greekAnswer').hidden=true;q('greekReveal').textContent='Show meaning';
    q('greekStatus').textContent='';
    q('greekWords').setAttribute('aria-pressed',String(greekMode==='words'));
    q('greekLetters').setAttribute('aria-pressed',String(greekMode==='letters'));
    q('greekPhrases').setAttribute('aria-pressed',String(greekMode==='phrases'));
    reviewControls();
    phraseControls();
  }
  const speech=window.speechSynthesis;
  function speakGreek(text,status,slow=false){
    window.TinyVoiceFields?.stop();
    resetPractice();
    if(!speech||!window.SpeechSynthesisUtterance){status.textContent='Speech is unavailable in this browser.';return;}
    const voices=speech.getVoices?.()||[];
    const voice=voices.find(v=>/^el-CY$/i.test(v.lang))||voices.find(v=>/^el(?:-|$)/i.test(v.lang));
    if(!voice){status.textContent='No Greek voice found. Add a Greek voice in your device’s speech settings or try again.';return;}
    const chunks=slow?(syllables[text]||(/\s/.test(text)?text.trim().split(/\s+/).join('·'):null)):null;
    const utterance=new window.SpeechSynthesisUtterance(chunks?text+' … '+chunks.split('·').join(', '):text);
    utterance.lang=voice.lang;utterance.voice=voice;utterance.rate=slow?.58:.85;
    utterance.onerror=()=>status.textContent='This device couldn’t play the Greek voice.';
    status.textContent='';if(speech.speaking||speech.pending)speech.cancel();speech.resume?.();speech.speak(utterance);
  }
  q('greekListen').onclick=()=>{
    const row=currentGreek();speakGreek(greekMode==='letters'?row[2]:row[0],q('greekStatus'));
  };
  q('greekSlow').onclick=()=>{
    const row=currentGreek(),text=greekMode==='letters'?row[2]:row[0],hint=q('greekSyllables');
    hint.textContent=syllables[text]?.split('·').join(' · ')||'';hint.hidden=!hint.textContent;
    speakGreek(text,q('greekStatus'),true);
  };
  function phraseControls(){
    const row=currentGreek(),notes=notesFoodActions.read('notes');
    const keep=TinyRules.greekPracticeKept(notes,'useful-phrase',row[0]);
    q('greekKeepPhrase').textContent=keep?'Remove useful phrase':'Keep useful phrase';
    q('greekKeepPhrase').setAttribute('aria-pressed',String(keep));
    const list=q('greekSavedPhrases');list.replaceChildren();
    for(const [id,n] of TinyRules.savedPhrases(notes)){
      const {mode,label,meaning}=n.greekPractice;
      const block=document.createElement('div');block.className='panel';
      const title=document.createElement('strong');title.textContent=label;block.append(title);
      if(mode==='useful-phrase'){
        const translation=document.createElement('p');translation.textContent=meaning;block.append(translation);
        const hear=document.createElement('button');hear.type='button';hear.textContent='Listen slowly';hear.onclick=()=>speakGreek(label,q('greekRequestStatus'),true);block.append(hear);
      }else{
        const p=document.createElement('p');p.className='note';p.textContent='To learn';block.append(p);
        const greek=document.createElement('input');greek.lang='el';greek.maxLength=160;greek.placeholder='Greek phrase';greek.setAttribute('aria-label','Greek translation of '+label);
        const add=document.createElement('button');add.type='button';add.textContent='Save Greek phrase';add.onclick=()=>{
          const value=greek.value.trim();if(!/\p{Script=Greek}/u.test(value)){q('greekRequestStatus').textContent='Enter the Greek phrase first.';return;}
          const current=notesFoodActions.read('notes'),phraseId=TinyRules.greekPracticeId('useful-phrase',value);
          if(notesFoodActions.update('notes',{...current,[id]:TinyRules.phraseRecord(mode,label,meaning,false,Date.now()),[phraseId]:TinyRules.phraseRecord('useful-phrase',value,label,true,Date.now())},q('greekRequestStatus'),'Saved.'))phraseControls();
        };block.append(greek,add);
      }
      const remove=document.createElement('button');remove.type='button';remove.className='secondary-action';remove.textContent='Remove';remove.onclick=()=>{
        const current=notesFoodActions.read('notes');
        if(notesFoodActions.update('notes',{...current,[id]:TinyRules.phraseRecord(mode,label,meaning,false,Date.now())},q('greekRequestStatus'),'Removed.'))phraseControls();
      };block.append(remove);list.append(block);
    }
  }
  q('greekKeepPhrase').onclick=()=>{
    if(greekMode==='letters')return;
    const [label,meaning]=currentGreek(),notes=notesFoodActions.read('notes'),mode='useful-phrase',id=TinyRules.greekPracticeId(mode,label);
    const keep=!TinyRules.greekPracticeKept(notes,mode,label);
    if(notesFoodActions.update('notes',{...notes,[id]:TinyRules.phraseRecord(mode,label,meaning,keep,Date.now())},q('greekStatus'),keep?'Kept.':'Removed.'))phraseControls();
  };
  q('greekRequestForm').onsubmit=event=>{
    event.preventDefault();const input=q('greekRequestInput'),label=input.value.trim();
    if(!label)return;
    const row=TinyRules.findPhrase(label,phrases);
    if(row){greekMode='phrases';greekReviewing=false;greekIndex=phrases.indexOf(row);drawGreek();q('greekAnswer').hidden=false;q('greekReveal').textContent='Hide meaning';q('greekCard').scrollIntoView({block:'center'});q('greekRequestStatus').textContent='Phrase found.';return;}
    const notes=notesFoodActions.read('notes'),mode='phrase-request',id=TinyRules.greekPracticeId(mode,TinyRules.phraseKey(label));
    if(notesFoodActions.update('notes',{...notes,[id]:TinyRules.phraseRecord(mode,label,'',true,Date.now())},q('greekRequestStatus'),'Saved to learn. No translation in Tiny yet.')){input.value='';phraseControls();}
  };
  // Look up typed/pasted Greek locally using only the existing vocabulary.
  const lookupInput=q('greekLookupInput'),lookupMeaning=q('greekLookupMeaning'),lookupStatus=q('greekLookupStatus'),lookupSave=q('greekLookupSave');
  let lookupResult;
  function lookUp(){
    const previous=lookupResult;
    lookupResult=TinyRules.greekLookup(lookupInput.value,[...words,...phrases]);
    lookupStatus.textContent='';
    lookupMeaning.textContent=lookupResult?lookupResult.meaning:'Paste or type a Greek word first.';
    lookupSave.disabled=!lookupResult||(!!previous&&previous.text===lookupResult.text&&lookupSave.disabled);
    return lookupResult;
  }
  lookupInput.oninput=()=>{lookupResult=undefined;lookupMeaning.textContent=lookupStatus.textContent='';lookupSave.disabled=true;};
  q('greekLookupForm').onsubmit=event=>{event.preventDefault();lookUp();};
  // Photo remains in memory. Native detection first, then local Greek OCR.
  const greekPhoto=q('greekPhotoInput'),greekPreview=q('greekPhotoPreview'),greekPhotoStatus=q('greekPhotoStatus'),greekPhotoRemove=q('greekPhotoRemove');
  let greekPhotoURL,greekPhotoJob=0,greekPhotoAbort;
  function clearGreekPhoto(){
    ++greekPhotoJob;greekPhotoAbort?.abort();greekPhotoAbort=undefined;if(greekPhotoURL){URL.revokeObjectURL(greekPhotoURL);greekPhotoURL=undefined;}
    greekPreview.hidden=true;greekPreview.removeAttribute?.('src');greekPhotoRemove.hidden=true;greekPhoto.value='';greekPhotoStatus.textContent='';
  }
  greekPhotoRemove.onclick=clearGreekPhoto;
  greekPhoto.onchange=async()=>{
    const file=greekPhoto.files?.[0];if(!file)return;
    clearGreekPhoto();const token=greekPhotoJob;
    if(!file.type.startsWith('image/')||file.size>20000000){greekPhotoStatus.textContent='Choose a photo under 20 MB.';return;}
    try{
      greekPhotoURL=URL.createObjectURL(file);greekPreview.src=greekPhotoURL;greekPreview.hidden=false;greekPhotoRemove.hidden=false;
      const Detector=window.TextDetector,initialText=lookupInput.value;
      greekPhotoStatus.textContent='Reading your photo…';
      const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=greekPhotoURL;});
      if(token!==greekPhotoJob)return;
      if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>60000000)throw new Error('Photo too large');
      const controller=new AbortController();greekPhotoAbort=controller;
      const greekText=t=>String(t||'').split(/\s+/).filter(w=>/\p{Script=Greek}/u.test(w)).join(' ').trim().slice(0,160);
      let greek='';
      if(Detector){try{const results=await new Detector().detect(img);greek=greekText(results.map(r=>r.rawValue||'').join(' '));}catch{}}
      if(token!==greekPhotoJob)return;
      if(!greek&&window.TinyGreekOCR?.read){
        greekPhotoStatus.textContent='Preparing private photo reading…';
        greek=greekText(await window.TinyGreekOCR.read(img,{signal:controller.signal,onProgress:status=>{if(token===greekPhotoJob)greekPhotoStatus.textContent=status;}}));
      }
      if(token!==greekPhotoJob)return;
      if(!greek){greekPhotoStatus.textContent='Type or copy the Greek text from your photo below.';return;}
      if(lookupInput.value!==initialText){greekPhotoStatus.textContent='Your typed text has been kept.';return;}
      lookupInput.value=greek;lookupInput.oninput();lookUp();greekPhotoStatus.textContent='Check the text against your photo.';
    }catch{if(token===greekPhotoJob)greekPhotoStatus.textContent='Could not read this photo. Type or copy the text below.';}
    finally{if(token===greekPhotoJob)greekPhotoAbort=undefined;}
  };
  document.addEventListener('screen-shown',e=>{if(e.target.id!=='greek')clearGreekPhoto()},true);
  window.addEventListener?.('pagehide',clearGreekPhoto);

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
  q('greekPhrases').onclick=()=>{speech?.cancel();greekReviewing=false;greekMode='phrases';greekIndex=0;drawGreek()};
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
