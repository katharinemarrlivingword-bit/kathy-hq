/* Property inspection rules: purely local, calendar dates in Cyprus time. */
const TinyInspectionRules=(()=>{
  const enabledKey='_tinyInspectionRequired',lastKey='_tinyInspectionLastDate',dayMs=86400000;
  const isInternal=key=>key===enabledKey||key===lastKey;
  const enabled=record=>record?.fields?.[enabledKey]===true;
  const validDay=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Nicosia',year:'numeric',month:'2-digit',day:'2-digit'});
  function dayFor(value=new Date()){
    const date=new Date(value);if(!Number.isFinite(+date))return '';
    const p=Object.fromEntries(parts.formatToParts(date).map(x=>[x.type,x.value]));return `${p.year}-${p.month}-${p.day}`;
  }
  const distance=(first,last)=>Math.round((Date.parse(last)-Date.parse(first))/dayMs);
  const addDays=(day,count)=>new Date(Date.parse(day)+count*dayMs).toISOString().slice(0,10);
  const formatDay=day=>new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(day+'T12:00:00Z'));
  const countdown=days=>days===0?'today':days===1?'tomorrow':days>1?`in ${days} days`:days===-1?'1 day overdue':`${-days} days overdue`;
  const norm=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
  const contains=(hay,needle)=>!!needle&&(' '+hay+' ').includes(' '+needle+' ');
  function labels(record){
    const fields=record.fields||{};
    return [...new Set([record.name,fields['Property Name'],fields['Property Address']].map(norm))].filter(x=>x.length>=4&&!['villa','house','flat','apartment','property','inspection'].includes(x));
  }
  function matches(event,records){
    if(!event||String(event.status||'').toLowerCase()==='cancelled'||!/\b(?:re[- ]?)?inspections?\b/i.test(String(event.summary||'')+' '+String(event.calendarName||'')))return [];
    const title=norm(event.summary),location=norm(event.location);
    // Do not infer identity from the calendar name, notes, or a partial name.
    return Object.entries(records||{}).filter(([,record])=>{
      if(labels(record).some(label=>contains(title,label)||contains(location,label)))return true;
      const id=norm(record.fields?.['Property ID']);
      return id&&[`property ${id}`,`property id ${id}`].some(label=>contains(title,label)||contains(location,label));
    }).map(([id])=>id);
  }
  function eventDay(event){return validDay(event?.start?.date)?event.start.date:dayFor(event?.start?.dateTime||NaN);}
  function getPast(event,today,now){
    const day=eventDay(event);
    if(!day)return false;
    if(day<today)return true;
    return day===today&&!event.start.date&&Number.isFinite(Date.parse(event.end?.dateTime))&&Date.parse(event.end.dateTime)<=now;
  }
  function stateFor(id,records,snapshot={},now=Date.now()){
    const record=records[id];if(!enabled(record))return null;
    const today=dayFor(now), matched=[];
    let ambiguous=false;
    for(const event of snapshot.events||[]){
      const ids=matches(event,records);
      if(ids.length===1&&ids[0]===id&&eventDay(event))matched.push(event);
      else if(ids.length>1&&ids.includes(id))ambiguous=true;
    }
    const past=matched.filter(event=>getPast(event,today,now)).map(eventDay).sort().at(-1)||'';
    const booking=matched.filter(event=>!getPast(event,today,now)&&eventDay(event)>=today).map(eventDay).sort()[0]||'';
    const saved=record.fields[lastKey],manual=validDay(saved)&&saved<=today?saved:'';
    const reference=manual||past;
    const due=reference?addDays(reference,28):'';
    const dueDays=due?distance(today,due):null,bookDays=booking?distance(today,booking):null;
    const unknown=!due;
    const dueText=due?`Due ${formatDay(due)} · ${countdown(dueDays)}`:'Last inspection date needed';
    const bookingText=booking?`Booked ${formatDay(booking)} · ${countdown(bookDays)}`:snapshot.futureStatus==='ready'?'Not booked in the next 30 days':snapshot.futureStatus==='loading'?'Checking calendar…':'Calendar booking not verified';
    const lateDays=due&&booking?Math.max(0,distance(due,booking)):0;
    const attention=unknown||dueDays<=7||(booking&&bookDays<=7)||lateDays>0;
    const severity=dueDays!==null&&dueDays<0?'overdue':attention?'soon':'okay';
    return {reference,past,manual,due,dueDays,booking,bookDays,dueText,bookingText,lateDays,attention,severity,ambiguous,historyStatus:snapshot.historyStatus||'loading'};
  }
  return Object.freeze({enabledKey,lastKey,isInternal,enabled,validDay,dayFor,distance,addDays,formatDay,countdown,matches,stateFor});
})();
if(typeof module!=='undefined')module.exports=TinyInspectionRules;
