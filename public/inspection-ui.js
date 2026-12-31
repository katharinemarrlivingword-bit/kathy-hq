/* Property settings auto-save in the existing synced CRM record. Calendar
   appointment details remain read-only and in memory; no notification spam. */
const TinyInspectionUI=(()=>{
  const R=TinyInspectionRules;
  const records=()=>notesFoodActions.read('crm').properties||{};
  const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;return el;};
  const snapshot=()=>tinyInspectionCalendar;
  const get=(id,all=records())=>R.stateFor(id,all,snapshot());
  const open=id=>notesFoodActions.openInspectionProperty?.(id);
  function save(id,fields,feedback){
    const crm=notesFoodActions.read('crm'),record=crm.properties?.[id];
    if(!record){feedback.textContent='Property not found.';return false;}
    return notesFoodActions.update('crm',{...crm,properties:{...crm.properties,[id]:{...record,fields:{...record.fields,...fields}}}},feedback,'Saved');
  }
  function description(state){
    if(!state)return '';
    if(state.manual)return 'Based on the last inspection date you entered.';
    if(state.past)return 'Based on calendar appointment: '+R.formatDay(state.past)+' (not confirmation of completion).';
    if(state.historyStatus==='loading')return 'Checking recent Google Calendar inspections…';
    if(state.historyStatus==='ready')return 'No matching inspection in the last 35 days. Check the property name/location in Calendar or enter a date.';
    return 'Calendar history not fully available. Enter the last inspection date if known.';
  }
  function cardStatus(card,id){
    const result=get(id),panel=card.querySelector('.inspection-property'),badge=card.querySelector('.inspection-badge');if(!panel||!badge)return;
    const record=records()[id],active=R.enabled(record);
    panel.querySelector('input[type=checkbox]').checked=active;
    panel.querySelector('.inspection-details').hidden=!active;badge.hidden=!active;
    if(!active)return;
    badge.textContent=result.due?'Inspection · '+R.countdown(result.dueDays):result.booking?'Inspection · '+R.countdown(result.bookDays):'Inspection · check date';
    badge.dataset.severity=result.severity;
    panel.querySelector('.inspection-due').textContent=result.dueText;
    panel.querySelector('.inspection-booked').textContent=result.bookingText+(result.lateDays?` · ${result.lateDays} day${result.lateDays===1?'':'s'} after due date`:'');
    panel.querySelector('.inspection-description').textContent=description(result)+(result.ambiguous?' More than one property matches a calendar event; it was not assigned.':'');
    const date=panel.querySelector('input[type=date]');date.max=R.dayFor();if(document.activeElement!==date)date.value=R.validDay(record.fields[R.lastKey])?record.fields[R.lastKey]:'';
  }
  function mount(card,summary,id,record){
    const badge=make('span','inspection-badge');badge.hidden=true;summary.append(badge);
    const box=make('section','inspection-property');
    const label=make('label','inspection-toggle');const checkbox=make('input');checkbox.type='checkbox';checkbox.setAttribute('aria-label','Inspection every 28 days');label.append(checkbox,document.createTextNode(' Inspection every 28 days'));box.append(label);
    const details=make('div','inspection-details');details.hidden=true;
    const due=make('strong','inspection-due'),booked=make('div','inspection-booked'),info=make('p','note inspection-description');
    const dateLabel=make('label','inspection-date','Last inspected (optional override)');const date=make('input');date.type='date';date.max=R.dayFor();date.setAttribute('aria-label','Last inspected');dateLabel.append(date);
    const feedback=make('span','note inspection-feedback');feedback.setAttribute('role','status');
    details.append(due,booked,info,dateLabel);box.append(details,feedback);card.append(box);
    checkbox.onchange=()=>{const checked=checkbox.checked;if(!save(id,{[R.enabledKey]:checked},feedback))checkbox.checked=R.enabled(records()[id]);cardStatus(card,id);};
    date.onchange=()=>{if(date.value&&(!R.validDay(date.value)||date.value>R.dayFor())){feedback.textContent='Choose today or an earlier date.';return;}
      if(save(id,{[R.lastKey]:date.value},feedback))cardStatus(card,id);};
    cardStatus(card,id);
  }
  const welcome=document.getElementById('inspectionWelcome'),work=document.getElementById('inspectionDueWork'),dueList=document.getElementById('inspectionDueList'),tracker=document.getElementById('inspectionTracker'),list=document.getElementById('inspectionTrackerList');
  function row(id,record,result){
    const button=make('button','inspection-list-row');button.type='button';button.dataset.severity=result.severity;
    button.append(make('strong','',record.name),make('span','',result.dueText),make('small','',result.bookingText+(result.lateDays?` · ${result.lateDays} days late`:'')));button.onclick=()=>open(id);return button;
  }
  let previousActive;
  function update(){
    const all=records(),items=Object.entries(all).filter(([,record])=>R.enabled(record)).map(([id,record])=>({id,record,result:get(id,all)}));
    items.sort((a,b)=>(a.result.dueDays??-1)-(b.result.dueDays??-1)||a.record.name.localeCompare(b.record.name));
    const attention=items.filter(item=>item.result.attention);
    welcome.hidden=!attention.length;welcome.textContent=attention.length===1?'Inspection: '+attention[0].record.name+' · '+(attention[0].result.due?R.countdown(attention[0].result.dueDays):attention[0].result.booking?R.countdown(attention[0].result.bookDays):'check date'):`${attention.length} inspections need attention`;
    work.hidden=!attention.length;dueList.replaceChildren(...attention.map(({id,record,result})=>row(id,record,result)));
    tracker.hidden=!items.length;list.replaceChildren(...items.map(({id,record,result})=>row(id,record,result)));
    for(const card of document.querySelectorAll('#properties .crm-card'))cardStatus(card,card.dataset.record);
    const active=items.length>0;if(active!==previousActive){previousActive=active;document.dispatchEvent(new CustomEvent('tiny-inspection-tracking',{detail:active}));}
  }
  welcome.onclick=()=>show('inspections');document.getElementById('inspectionWorkAll').onclick=()=>show('inspections');
  document.getElementById('inspectionRefresh').onclick=()=>document.dispatchEvent(new Event('tiny-inspection-refresh'));
  for(const name of ['tiny-inspection-calendar','kathy-local-save','kathy-sync-applied'])document.addEventListener(name,update);
  document.addEventListener('screen-shown',event=>{if(['home','work','properties','inspections'].includes(event.target.id))update();},true);
  update();return Object.freeze({mount});
})();
