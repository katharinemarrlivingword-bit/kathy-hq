/* Guided daily routine. All data stays in Tiny; existing task/note workflows remain authoritative. */
(() => {
  const q=id=>document.getElementById(id);
  const R=TinyLifeRules, root=q('lifeFlow'), content=q('lifeContent');
  const storageKey='tiny_lifeflow_day_v1';
  const labels=['Get your bearings','Choose your priorities','A little time for you','See how today fits','Tidy your thoughts and messages','Ready for your day','Evening wind-down','Day closed'];
  const activityLinks=[['Greek','greek'],['Reading','literary'],['Outfits','wardrobe'],['Writing','writing']];
  let state, storageFailed=false;
  function reset(){
    let raw;
    try{raw=JSON.parse(localStorage.getItem(storageKey)||'null')}catch{storageFailed=true}
    state=R.cleanState(raw,todayKey());
  }
  reset();
  function save(){
    try{localStorage.setItem(storageKey,JSON.stringify(state));storageFailed=false}catch{storageFailed=true}
  }
  function ensureDay(){if(state.day!==todayKey())reset()}
  function tasks(){return tinyLifeTaskSnapshot.day===state.day?R.choices(tinyLifeTaskSnapshot.items,state.day):[]}
  function agenda(){return tinyLifeAgenda.day===state.day?tinyLifeAgenda:{day:state.day,status:'loading',events:[],missing:[]}}
  const el=(tag,text,className)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(className)e.className=className;return e};
  const note=text=>content.append(el('p',text,'note'));
  const button=(label,action)=>{const b=el('button',label,'secondary-action');b.type='button';b.onclick=action;return b};
  function links(entries){
    const row=el('div','','tiny-choice-row');
    for(const [label,action] of entries)row.append(button(label,action));content.append(row);
  }
  const go=id=>()=>show(id);
  const noteView=selector=>()=>document.querySelector(selector)?.click();
  const brainDump=()=>{show('focus');q('focus').querySelector('[data-brain-dump]').click()};
  const reviewInbox=()=>{show('focus');q('focus').querySelector('[data-review-inbox]').click()};
  const fmt=t=>new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(t));
  function displayEvent(e){
    const start=Date.parse(e.start),end=Date.parse(e.end);
    return (e.allDay?'All day':Number.isFinite(start)&&Number.isFinite(end)?fmt(start)+'–'+fmt(end):'Check time')+' · '+e.title+(e.source?' ('+e.source+')':'');
  }
  function list(texts,target=content){
    if(!texts.length)return;
    const ul=el('ul');for(const text of texts)ul.append(el('li',text));target.append(ul);
  }
  function agendaView(){
    const a=agenda();
    if(a.status==='loading'){note('Loading available calendars…');return}
    if(a.status==='unavailable'){note('Calendar unavailable. The diary may not be complete.');return}
    if(a.status==='partial'||a.missing.length)note('Some calendars are unavailable. Check your other commitments before planning.'+(a.missing.length?' Missing: '+a.missing.join(', ')+'.':''));
    if(!a.events.length){note('No appointments in the calendars Tiny could load.');return}
    note(a.events.length+' appointment'+(a.events.length===1?'':'s')+' across available calendars');
    list(a.events.slice(0,3).map(displayEvent));
    if(a.events.length>3){const more=el('details');more.append(el('summary','See the rest of today’s appointments'));list(a.events.slice(3).map(displayEvent),more);content.append(more)}
  }
  function headings(title,description){content.append(el('h4',title),el('p',description,'note'))}
  function selection(items){
    return state.draft===null?items.slice(0,2).map(t=>t.id):state.draft;
  }
  function priorityCard(item,selected){
    const label=el('label','','life-priority'), input=el('input');input.type='checkbox';input.checked=selected.includes(item.id);
    input.disabled=!input.checked&&selected.length>=2;
    const body=el('span');body.append(el('strong',item.title),el('small',R.reason(item,state.day).replace(/^Home ·/,'Personal ·')));
    input.onchange=()=>{
      const next=new Set(selection(tasks()));
      if(input.checked&&next.size<2)next.add(item.id);else if(!input.checked)next.delete(item.id);
      state.draft=[...next];save();render();
    };
    label.append(input,body);return label;
  }
  function priorityStep(){
    const items=tasks(),selected=selection(items);
    headings('What matters most?','Tiny suggests up to two based on deadlines and existing task priority. Change them if you prefer.');
    if(!items.length){note('No dated open tasks are available in Tiny right now. You can pass or check your task lists.');links([['Personal tasks',go('all-home-tasks')],['Work tasks',go('all-work-tasks')]]);return}
    // Keep confirmed/draft choices at the top even if the source order changes.
    const top=[...new Set([...items.filter(t=>selected.includes(t.id)),...items.slice(0,3)])];
    for(const item of top)content.append(priorityCard(item,selected));
    if(items.length>top.length){
      const more=el('details');more.append(el('summary','Choose from other tasks'));
      for(const item of items.filter(t=>!top.includes(t)))more.append(priorityCard(item,selected));
      content.append(more);
    }
    note('Only the priorities you confirm can prompt an in-app deadline reminder.');
  }
  function confirmedItems(){return state.confirmed.map(id=>({id,item:tasks().find(t=>t.id===id)}))}
  function prioritySummary(){
    const selected=confirmedItems();
    if(!selected.length){note('No priorities confirmed yet.');return}
    list(selected.map(({item})=>item?item.title:'A chosen task is no longer in today’s available list. Check its status.'));
  }
  function planFields(entry){
    const {id,item}=entry;if(!item)return;
    const section=el('div');section.append(el('strong',item.title));
    const fields=el('div','','life-plan-fields');
    const duration=el('select');duration.setAttribute('aria-label','Estimated duration for '+item.title);
    for(const n of [15,30,45,60,90]){const opt=el('option',n+' min');opt.value=String(n);duration.append(opt)}
    duration.value=String(state.settings[id]?.minutes||30);
    const cutoff=el('input');cutoff.type='time';cutoff.setAttribute('aria-label','Finish by time for '+item.title);
    cutoff.value=R.cutoffFor(item,state.settings[id],state.day);
    const set=()=>{state.settings[id]={minutes:Number(duration.value),cutoff:cutoff.value};save();render()};
    duration.onchange=cutoff.onchange=set;
    const d=el('label','Allow time');d.append(duration);
    const c=el('label','Finish by (optional)');c.append(cutoff);
    fields.append(d,c);section.append(fields);content.append(section);
  }
  function plan(){
    headings('Fit priorities around your appointments','Nothing is booked or moved automatically. Choose how long your task might take.');
    const a=agenda(),selected=confirmedItems();
    if(state.reviewed!==null&&a.status==='connected'&&state.reviewed!==R.agendaVersion(a.events))note('Your available calendar has changed since your last review. Check today’s plan again.');
    agendaView();
    if(!selected.length){links([['Choose priorities',()=>jump(1)]]);return}
    for(const entry of selected)planFields(entry);
    if(selected.some(e=>!e.item))note('A chosen task is no longer in the available list. Check it before relying on this plan.');
    const suggestions=R.slots(tasks(),state,a,new Date());
    if(a.status!=='connected'||a.missing.length||a.events.some(e=>e.allDay))note('I cannot reliably suggest free time: check missing calendars or all-day events first.');
    else{
      note('Possible times between 08:00 and 18:00, protecting 12:00–13:00 for lunch and allowing 15 minutes either side of appointments. Check travel and other breaks before using these.');
      if(suggestions.length)list(suggestions.map(s=>fmt(s.start)+'–'+fmt(s.end)+' · '+tasks().find(t=>t.id===s.id).title));
      if(suggestions.length<selected.filter(e=>e.item).length)note('Not every priority fits the remaining time. Consider a shorter task, a new finish-by time or a break.');
    }
    note('Finish-by times trigger a reminder here only, not a notification when Tiny is closed.');
  }
  function refreshReminder(){
    ensureDay();
    const late=R.late(tasks(),state,new Date()),reminder=q('lifeReminder');
    reminder.hidden=!late.length;
    reminder.textContent=late.length?'Priority check: '+late.map(({item,cutoff})=>item.title+' (finish by '+cutoff+')').join('; ')+'. Still to do? Check your task or replan.':'';
  }
  function jump(step){ensureDay();state.step=step;state.paused=false;save();render()}
  function render(){
    ensureDay();refreshReminder();content.replaceChildren();
    q('lifePause').textContent=state.paused?'Resume':'Pause';
    q('lifeActions').hidden=state.paused;
    q('lifeProgress').textContent=state.paused?'Paused. Your progress is kept on this device.':labels[state.step];
    q('lifeStorage').textContent=storageFailed?'Could not save your progress on this device.': '';
    q('lifeBack').hidden=state.step===0;
    q('lifePass').hidden=state.step>=5;
    q('lifeNext').textContent=state.step===1?'Confirm priorities':state.step===3?'Plan reviewed':state.step===5?'Wind down later':state.step===6?'Close my day':state.step===7?'Review again':'Continue';
    if(state.paused){note('Take your time. Nothing has been marked done.');return}
    switch(state.step){
      case 0:
        headings('Let’s get your bearings, Kathy.','Here is today from the calendars and tasks Tiny can see.');
        agendaView();
        note(tasks().length+' open tasks due or scheduled today (including overdue). Only available tasks are counted.');
        break;
      case 1: priorityStep();break;
      case 2:
        headings('A little time for you','Before getting dressed, choose something enjoyable or pass.');
        links([...activityLinks.map(([label,id])=>[label,go(id)]),['Brain dump',brainDump]]);
        break;
      case 3: plan();break;
      case 4:
        headings('Clear your head','Review one thought, note or suggestion at a time. Leave anything else for later.');
        links([['Review Inbox',reviewInbox],['Brain dump',brainDump],['All notes',noteView('[data-note-view="all"]')],['Assistant suggestions',go('assistant-review')],['Clients',go('clients')]]);
        break;
      case 5:
        headings('You can get on with your day.','Your priorities, not every task, are what matter most.');
        prioritySummary();links([['Personal tasks',go('all-home-tasks')],['Work tasks',go('all-work-tasks')],['Review priorities',()=>jump(1)]]);
        break;
      case 6:
        headings('Let’s close the day gently','Anything forgotten, still important or needed tomorrow? Record it or leave it for another day.');
        prioritySummary();links([['Brain dump',brainDump],['Check Waiting for',go('waiting-for')],['Tomorrow’s outfit',go('wardrobe')],['Notes',noteView('[data-note-view="all"]')]]);
        note('Closing your day never completes, moves or deletes tasks.');break;
      case 7: headings('Day closed.','You can come back whenever you need. A small achievement counts.');break;
    }
  }
  q('lifePause').onclick=()=>{state.paused=!state.paused;save();render()};
  q('lifeBack').onclick=()=>jump(Math.max(0,state.step-1));
  q('lifePass').onclick=()=>jump(Math.min(7,state.step+1));
  q('lifeNext').onclick=()=>{
    if(state.step===1){
      state.confirmed=selection(tasks()).filter(id=>tasks().some(t=>t.id===id)).slice(0,2);
      state.draft=[...state.confirmed];
      const prefs=Object.create(null);for(const id of state.confirmed)if(Object.hasOwn(state.settings,id))prefs[id]=state.settings[id];
      state.settings=prefs;
    }
    if(state.step===3&&agenda().status==='connected')state.reviewed=R.agendaVersion(agenda().events);
    if(state.step===5){state.paused=true;save();render();return}
    jump(state.step===7?0:Math.min(7,state.step+1));
  };
  globalThis.tinyLifeSelectedPriority=()=>{ensureDay();return state.confirmed.map(id=>tasks().find(t=>t.id===id)).find(Boolean)};
  q('lifeFocusReplan').onclick=()=>{show('home');jump(3)};
  q('lifeRescue').onclick=go('focus');
  q('lifeReplan').onclick=()=>jump(3);
  q('lifeEvening').onclick=()=>jump(6);
  document.addEventListener('tiny-life-tasks',render);
  document.addEventListener('tiny-life-calendar',render);
  q('home').addEventListener('screen-shown',render);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)render()});
  window.addEventListener('storage',e=>{if(e.key===storageKey){reset();render()}});
  // No background worker, push notifications or new network calls.
  setInterval(()=>{if(!document.hidden){if(state.day!==todayKey())render();else refreshReminder()}},60000);
  render();
})();
