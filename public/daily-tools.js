/* Private, local-first daily guidance. Reuse Tiny’s existing notes and task views. */
(() => {
  const q = id => document.getElementById(id);
  const titleDate = () => new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric'}).format(new Date());
  let guideAction;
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
    ['πατάτες','Potatoes','Supermarket'],['νερό','Water','Café or shop'],
    ['ψωμί','Bread','Bakery'],['γάλα','Milk','Supermarket'],['αυγά','Eggs','Supermarket'],
    ['καλημέρα','Good morning','Greeting'],['ευχαριστώ','Thank you','Everyday'],
    ['παρακαλώ','Please / you’re welcome','Everyday'],['πόρτα','Door','Property work'],
    ['κλειδί','Key','Property work'],['σπίτι','House / home','Property work'],
    ['ανοιχτό','Open','Signs'],['κλειστό','Closed','Signs'],['έξοδος','Exit','Signs']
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
  const currentGreek=()=> (greekMode==='words'?words:letters)[greekIndex];
  function drawGreek(){
    const [label,answer,context]=currentGreek();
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
    if(!speech||!window.SpeechSynthesisUtterance){q('greekStatus').textContent='Speech is unavailable in this browser.';return;}
    const voice=speech.getVoices().find(v=>/^el(?:-|$)/i.test(v.lang));
    if(!voice){q('greekStatus').textContent='No Greek voice found. Add a Greek voice in your device’s speech settings or try again.';return;}
    const row=currentGreek(), utterance=new SpeechSynthesisUtterance(greekMode==='letters'?row[2]:row[0]);
    utterance.lang=voice.lang;utterance.voice=voice;utterance.rate=.8;
    utterance.onerror=()=>q('greekStatus').textContent='This device couldn’t play the Greek voice.';
    speech.cancel();speech.speak(utterance);
  };
  q('greekWords').onclick=()=>{greekMode='words';greekIndex=0;drawGreek()};
  q('greekLetters').onclick=()=>{greekMode='letters';greekIndex=0;drawGreek()};
  q('greekReveal').onclick=()=>{const answer=q('greekAnswer');answer.hidden=!answer.hidden;q('greekReveal').textContent=answer.hidden?'Show meaning':'Hide meaning'};
  q('greekNext').onclick=()=>{speech?.cancel();greekIndex=(greekIndex+1)%(greekMode==='words'?words.length:letters.length);drawGreek()};
  q('greekPracticeNote').onclick=()=>notesFoodActions.openPersonalDraft('Greek · '+titleDate());
  drawGreek();
  function refreshHistory(){
    journalList('fitnessHistory',['Fitness ·']);
    journalList('literaryHistory',['Reading ·','Writing ·']);
  }
  document.addEventListener('screen-shown',event=>{
    if(event.target.id==='fitness'||event.target.id==='literary')refreshHistory();
    if(event.target.id!=='greek')speech?.cancel();
  },true);
  document.addEventListener('kathy-sync-applied',refreshHistory);
  refreshHistory();
})();
