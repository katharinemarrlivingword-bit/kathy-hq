/* Local, deterministic review suggestions. They never perform an external action. */
(() => {
  const sources = ['Email','Calendar','WhatsApp','Other'];
  const line = text => ({text,style:'text',checked:false});
  const emailKey = value => {
    const email = String(value ?? '').trim().toLowerCase();
    // Exact individual addresses only; never match a domain or display name.
    return email.length <= 240 && /^[^\s@<>]+@[^\s@<>.]+(?:\.[^\s@<>.]+)+$/.test(email) ? email : '';
  };
  const clean = input => {
    const source=String(input.source ?? ''), sender=String(input.sender ?? '').trim();
    const title=String(input.title ?? '').trim(), body=String(input.body ?? '').trim();
    if(!sources.includes(source)||!title||!body||title.length>240||sender.length>240||body.length>16000)return null;
    return {source,sender,title,body};
  };
  const recognized=(id,note)=>{
    const m=note?.assistantReview;
    return id.startsWith('assistant-suggestion:')&&m?.version===1&&sources.includes(m.source)&&
      typeof m.sender==='string'&&m.sender.length<=240&&['pending','ignored','inbox','bank'].includes(m.state)&&
      typeof note.title==='string'&&Array.isArray(note.lines)&&Number.isFinite(note.edited);
  };
  const rows=notes=>Object.entries(notes).filter(([id,n])=>recognized(id,n)&&!n.deleted);
  const stateOf=note=>note.assistantReview?.state;
  const pending=notes=>rows(notes).filter(([,n])=>n.filed===true&&stateOf(n)==='pending');
  const ignored=notes=>rows(notes).filter(([,n])=>n.filed===true&&stateOf(n)==='ignored');
  const remembered=notes=>new Set(ignored(notes).filter(([,n])=>n.assistantReview.source==='Email'&&n.assistantReview.remember===true)
    .map(([,n])=>emailKey(n.assistantReview.sender)).filter(Boolean));
  const sourceLine=entry=>'Source: '+entry.source+(entry.sender?' · '+entry.sender:'');
  function make(input,edited){
    const entry=clean(input);
    if(!entry||!Number.isFinite(edited))return null;
    // Use the existing note structure. A pending suggestion is filed, so it
    // stays separate from the real Inbox even on older Tiny clients.
    return {title:entry.title,lines:[line(entry.body),line(sourceLine(entry))],pinned:false,filed:true,edited,
      assistantReview:{version:1,source:entry.source,sender:entry.sender,state:'pending',remember:false}};
  }
  function duplicate(notes,input){
    const entry=clean(input);
    if(!entry)return false;
    return rows(notes).some(([,n])=>n.assistantReview.source===entry.source&&
      (n.assistantReview.sender===entry.sender||(entry.source==='Email'&&emailKey(entry.sender)&&emailKey(entry.sender)===emailKey(n.assistantReview.sender)))&&n.title===entry.title&&n.lines?.[0]?.text===entry.body);
  }
  function suggest(note,senders){
    const m=note.assistantReview;
    const words=(note.title+' '+(note.lines?.[0]?.text||'')).toLowerCase();
    // Broad cues only; not a claim that the message is definitely spam, urgent or a task.
    if(/\b(urgent|due today|overdue|deadline|appointment|cancelled|cancellation|rescheduled)\b/.test(words))
      return {rank:0,kind:'prompt',text:'Suggested: review promptly. This may need attention.'};
    if(m.source==='Email'&&senders.has(emailKey(m.sender)))return {rank:3,kind:'ignore',text:'Suggested ignore: you chose to remember this sender. You can still add it.'};
    if(/\b(awaiting|waiting for|follow up|chase up)\b/.test(words))
      return {rank:1,kind:'waiting',text:'Possible follow-up: if someone else needs to respond, choose Waiting for. Otherwise add to Inbox.'};
    if(/\b(invoice|payment|quote|booking|inspection|repair|confirm|meeting|reply|request|please|call)\b/.test(words))
      return {rank:1,kind:'action',text:'Suggested: add to Inbox and decide what needs doing.'};
    if(m.source==='Email'&&/\b(unsubscribe|newsletter|special offer|promotion|marketing|sale ends)\b/.test(words))
      return {rank:3,kind:'ignore',text:'Possibly promotional. Review before choosing to ignore.'};
    if(/\b(reference|information only|for later|measurements|details for your records)\b/.test(words))
      return {rank:2,kind:'save',text:'Suggested: Brain Bank if this is useful for later.'};
    return {rank:2,kind:'review',text:'Suggested: decide whether this needs action or is useful for later.'};
  }
  function order(notes,skip=new Set()){
    const senders=remembered(notes);
    return pending(notes).filter(([id])=>!skip.has(id)).sort(([aid,a],[bid,b])=>
      suggest(a,senders).rank-suggest(b,senders).rank||a.edited-b.edited||aid.localeCompare(bid));
  }
  function decide(note,destination,now,remember=false){
    if(note?.assistantReview?.version!==1||note.filed!==true||stateOf(note)!=='pending'||
      !['inbox','bank','ignore'].includes(destination)||!Number.isFinite(now))return null;
    const meta={...note.assistantReview,state:destination==='ignore'?'ignored':destination,remember:false};
    if(destination==='ignore'){
      meta.remember=remember===true&&meta.source==='Email'&&Boolean(emailKey(meta.sender));
      return {...note,assistantReview:meta,edited:now};
    }
    const next={...note,assistantReview:meta,edited:now};
    delete next.filed;
    if(destination==='bank')next.brainBank=true;
    return next;
  }
  function restore(note,now){
    if(note?.assistantReview?.version!==1||note.filed!==true||stateOf(note)!=='ignored'||!Number.isFinite(now))return null;
    return {...note,assistantReview:{...note.assistantReview,state:'pending',remember:false},edited:now};
  }
  Object.defineProperty(globalThis,'TinyAssistantRules',{value:Object.freeze({emailKey,clean,make,duplicate,recognized,pending,ignored,remembered,suggest,order,decide,restore}),configurable:true});
})();
