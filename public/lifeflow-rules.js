/* Local rules only; never edits a task, appointment or note. */
(() => {
  const validTime = t => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t || '');
  const date = d => new Date(d+'T00:00:00');
  const at = (d,t) => validTime(t) ? +new Date(d+'T'+t+':00') : NaN;
  function choices(items, day){
    const unique = [...new Map(items.filter(t=>t.id && t.title).map(t=>[t.id,t])).values()];
    return unique.sort((a,b)=>{
      const overdue = t => Boolean(t.due && t.due<day);
      return Number(overdue(b))-Number(overdue(a)) ||
        b.priority-a.priority ||
        (a.dueTime || '9999').localeCompare(b.dueTime || '9999') ||
        (a.due || '9999').localeCompare(b.due || '9999') || a.title.localeCompare(b.title);
    });
  }
  const prioritySelection=(items,draft)=>draft===null?(items.length>2?items.slice(0,2).map(t=>t.id):[]):draft.filter(id=>items.some(t=>t.id===id));
  function reason(t, day){
    return [t.group, t.due && t.due<day?'Overdue':t.due===day?'Due today':'Scheduled today',
      t.priority>0?'Priority in task list':''].filter(Boolean).join(' · ');
  }
  function cleanState(raw, day){
    if (!raw || raw.day!==day) return {day,step:0,paused:false,draft:null,confirmed:[],settings:{},reviewed:null};
    const ids = x => [...new Set((Array.isArray(x)?x:[]).filter(id=>typeof id==='string'&&id.length<=300))].slice(0,2);
    const confirmed=ids(raw.confirmed),draft=raw.draft===null?null:ids(raw.draft);
    const settings=Object.create(null);
    for(const id of [...new Set([...confirmed,...(draft||[])])]){
      const v=raw.settings && Object.hasOwn(raw.settings,id)?raw.settings[id]:null;
      settings[id]={minutes:[15,30,45,60,90].includes(v?.minutes)?v.minutes:30,cutoff:validTime(v?.cutoff)?v.cutoff:''};
    }
    return {day,step:Number.isInteger(raw.step)?Math.max(0,Math.min(7,raw.step)):0,paused:raw.paused===true,draft,confirmed,settings,
      reviewed:typeof raw.reviewed==='string'?raw.reviewed.slice(0,100000):null};
  }
  function agendaVersion(events){
    // Summary and times are used only in memory to compare; persist a short non-content checksum.
    const str=JSON.stringify(events.map(e=>[e.start,e.end,e.allDay,e.title,e.source]).sort());
    let hash=2166136261;
    for(let i=0;i<str.length;i++)hash=Math.imul(hash^str.charCodeAt(i),16777619);
    return String(hash>>>0);
  }
  function cutoffFor(item, pref, day){
    if(validTime(pref?.cutoff))return pref.cutoff;
    if(item.due===day && item.dueTime){
      const d=new Date(item.dueTime);
      if(Number.isFinite(+d))return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
    }
    return '';
  }
  function late(items,state,now){
    return state.confirmed.flatMap(id=>{
      const item=items.find(t=>t.id===id);
      if(!item)return [];
      const cutoff=cutoffFor(item,state.settings[id],state.day);
      return cutoff && +now>=at(state.day,cutoff)?[{item,cutoff}]:[];
    });
  }
  function slots(items, state, agenda, now, buffer=15){
    // Conservative: don't propose availability on a missing/partial diary or ambiguous all-day entry.
    if(agenda.day!==state.day||agenda.status!=='connected'||agenda.missing.length||agenda.events.some(e=>e.allDay))return [];
    const dayStart=+date(state.day), dayEnd=+date(state.day)+86400000;
    const endOfDay=at(state.day,'18:00');
    let cursor=Math.max(+now,at(state.day,'08:00'),dayStart);
    const occupied=agenda.events.map(e=>[Date.parse(e.start)-buffer*60000,Date.parse(e.end)+buffer*60000])
      .concat([[at(state.day,'12:00'),at(state.day,'13:00')]])
      .filter(([a,b])=>Number.isFinite(a)&&Number.isFinite(b)&&b>=a).sort((a,b)=>a[0]-b[0]);
    const placed=[];
    for(const id of state.confirmed){
      const item=items.find(t=>t.id===id);
      if(!item)continue;
      const duration=(state.settings[id]?.minutes||30)*60000;
      const limit=Math.min(endOfDay,dayEnd,at(state.day,cutoffFor(item,state.settings[id],state.day))||Infinity);
      let candidate=cursor;
      for(const [a,b] of occupied){
        if(b<=candidate)continue;
        if(candidate+duration<=a)break;
        candidate=Math.max(candidate,b);
      }
      if(candidate+duration<=limit){placed.push({id,start:candidate,end:candidate+duration});cursor=candidate+duration;}
    }
    return placed;
  }
  globalThis.TinyLifeRules=Object.freeze({choices,prioritySelection,reason,cleanState,agendaVersion,cutoffFor,late,slots});
})();
