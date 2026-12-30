/* Categories augment the existing synced note record. Never mutate legacy records on read. */
const TinyNoteCategories=(()=>{
  const labels=Object.freeze({inbox:'Unfiled / Thought',writing:'Writing','brain-dump':'Brain dump',personal:'Personal Notes',client:'Client Notes',supplier:'Supplier Notes','work-reference':'Work Reference'});
  const valid=category=>Object.hasOwn(labels,category);
  function category(id,note){
    if(valid(note.category))return note.category;
    if(id.startsWith('personal-note:'))return note.title?.startsWith('Writing ·')?'writing':'personal';
    return 'inbox';
  }
  function isInbox(id,note){
    return !note.brainBank&&!note.deleted&&!note.filed&&!note.monthEndQuery&&['inbox','brain-dump'].includes(category(id,note));
  }
  const group=category=>category==='client'?'clients':category==='supplier'?'contractors':null;
  function linkedName(note,crm={}){
    return (group(note.category)&&note.relatedId&&crm[group(note.category)]?.[note.relatedId]?.name)||note.relatedName||'';
  }
  function isNote(note){return !note.monthEndQuery&&(!note.waitingFor||note.waitingFor.fromNote===true)&&!note.greekPractice&&!note.wardrobe&&!(note.assistantReview&&['pending','ignored'].includes(note.assistantReview.state));}
  function matches(id,note,view,relatedFilter=''){
    if(note.deleted||!isNote(note))return false;
    if(view==='all')return true;
    if(view==='bank')return !!note.brainBank;
    if(view==='inbox')return isInbox(id,note);
    if(category(id,note)!==view)return false;
    return !relatedFilter||(relatedFilter==='__unlinked__'?!note.relatedId:note.relatedId===relatedFilter);
  }
  // Local, conservative suggestions. A suggestion is never a filing action.
  const normal=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  function suggest(id,note,crm={},notes={}){
    if(note.brainBank||!isNote(note)||note.deleted||note.filed)return null;
    const title=normal(note.title), text=normal([note.title,...note.lines.slice(0,8).map(l=>l.text.slice(0,1000))].join(' ')).slice(0,3000);
    if(!text)return null;
    const matches=[];
    for(const [name,cat] of [['clients','client'],['contractors','supplier']]){
      for(const [relatedId,record] of Object.entries(crm[name]||{})){
        const phrase=normal(record.name);
        // One-word or very short names are too ambiguous to link safely.
        if(phrase.length>=6&&phrase.includes(' ')&&(' '+text+' ').includes(' '+phrase+' ')){
          matches.push({category:cat,relatedId,relatedName:record.name,reason:'matching name'});
        }
      }
    }
    if(matches.length)return matches.length===1?matches[0]:null;
    const cues=[['writing',/^(writing|writing draft|story draft|poem|novel chapter)\b/],['brain-dump',/^brain dump\b/],['work-reference',/^(work reference|work procedure|work checklist)\b/],['personal',/^personal (note|journal|reflection)\b/]];
    const explicit=cues.find(([,re])=>re.test(text));
    if(explicit)return {category:explicit[0],reason:'opening words'};
    if(title.length>=8){
      const previous=Object.entries(notes).filter(([key,n])=>key!==id&&isNote(n)&&!n.deleted&&!n.brainBank&&normal(n.title)===title&&valid(n.category)&&!['inbox','client','supplier'].includes(n.category));
      const categories=new Set(previous.map(([,n])=>n.category));
      if(categories.size===1)return {category:[...categories][0],reason:'similar note title'};
    }
    return null;
  }
  function attached(note,groupName,id){
    const legacy=group(note.category)===groupName&&note.relatedId===id;
    return legacy||Array.isArray(note.accountLinks)&&note.accountLinks.some(link=>link?.group===groupName&&link.id===id);
  }
  function attach(note,groupName,id,crm,now=Date.now()){
    if(!note||note.deleted||!isNote(note)||!['clients','properties','contractors'].includes(groupName)||!Object.hasOwn(crm[groupName]||{},id))throw Error('Choose an existing note and account.');
    if(attached(note,groupName,id))return note;
    return {...note,accountLinks:[...(Array.isArray(note.accountLinks)?note.accountLinks:[]),{group:groupName,id}],edited:now};
  }
  function accountHistory(groupName,id,notes,tasks=[]){
    const byId=new Map(tasks.map(t=>[t.id,t]));
    return Object.entries(notes).filter(([,n])=>!n.deleted&&isNote(n)&&attached(n,groupName,id))
      .sort(([,a],[,b])=>(b.edited||0)-(a.edited||0))
      .map(([key,n])=>({id:key,note:n,task:byId.get('note-task:'+key)}));
  }
  function history(id,category,notes,tasks=[]){
    const byId=new Map(tasks.map(t=>[t.id,t]));
    return Object.entries(notes).filter(([,n])=>!n.deleted&&isNote(n)&&n.category===category&&n.relatedId===id)
      .sort(([,a],[,b])=>(b.edited||0)-(a.edited||0))
      .map(([key,n])=>({id:key,note:n,task:byId.get('note-task:'+key)}));
  }
  return Object.freeze({labels,valid,category,isInbox,group,linkedName,isNote,matches,suggest,history,attached,attach,accountHistory});
})();
if(typeof module!=='undefined')module.exports=TinyNoteCategories;
