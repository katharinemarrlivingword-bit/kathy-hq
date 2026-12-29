/* Keep gathered suggestions separate from the real Inbox until explicitly approved. */
(() => {
  const q=id=>document.getElementById(id);
  const rules=TinyAssistantRules, form=q('assistantForm'), feedback=q('assistantFeedback');
  const read=()=>notesFoodActions.read('notes');
  const skip=new Set();
  let current,visibleIgnored=10;
  function save(notes,status,message){return notesFoodActions.update('notes',notes,status,message)}
  function showOne(){
    const notes=read(), all=rules.pending(notes), available=rules.order(notes,skip);
    q('assistantHome').textContent='Assistant suggestions'+(all.length?' ('+all.length+')':'');
    if(!available.some(([id])=>id===current))current=available[0]?.[0];
    const note=current?notes[current]:null;
    q('assistantCount').textContent=all.length?all.length+' waiting'+(available.length?' · '+available.length+' in this pass':' · all skipped for now'):'No suggestions waiting.';
    q('assistantItem').hidden=!note;
    q('assistantRestart').hidden=!all.length||available.length>0;
    if(!note){q('assistantItemText').textContent='';q('assistantItemTitle').textContent='';}
    else{
      const meta=note.assistantReview, suggestion=rules.suggest(note,rules.remembered(notes));
      q('assistantSourceText').textContent=meta.source+(meta.sender?' · '+meta.sender:'');
      q('assistantItemTitle').textContent=note.title;
      q('assistantItemText').textContent=note.lines?.[0]?.text||'';
      q('assistantSuggestion').textContent=suggestion.text;
      q('assistantRememberRow').hidden=!(meta.source==='Email'&&rules.emailKey(meta.sender));
      q('assistantRemember').checked=false;
      q('assistantIgnoreOptions').open=false;
    }
    const ignored=rules.ignored(notes).sort(([,a],[,b])=>b.edited-a.edited);
    q('assistantIgnoredTitle').textContent='Ignored suggestions'+(ignored.length?' ('+ignored.length+')':'');
    const list=q('assistantIgnoredList');
    list.replaceChildren(...ignored.slice(0,visibleIgnored).map(([id,note])=>{
      const row=document.createElement('article');row.className='panel tiny-guide';
      const title=document.createElement('strong');title.textContent=note.title;
      const source=document.createElement('p');source.className='note';source.textContent=note.assistantReview.source+(note.assistantReview.sender?' · '+note.assistantReview.sender:'');
      const actions=document.createElement('div');actions.className='tiny-choice-row';
      const undo=document.createElement('button');undo.type='button';undo.textContent='Review again';undo.onclick=()=>restore(id);
      actions.append(undo);
      if(note.assistantReview.remember){
        const forget=document.createElement('button');forget.type='button';forget.textContent='Forget this sender';forget.onclick=()=>forgetSender(id);
        actions.append(forget);
      }
      row.append(title,source,actions);return row;
    }));
    if(!ignored.length){const p=document.createElement('p');p.className='note';p.textContent='Nothing ignored.';list.append(p)}
    q('assistantShowMore').hidden=ignored.length<=visibleIgnored;
  }
  form.onsubmit=event=>{
    event.preventDefault();
    const status=q('assistantAddStatus'), input={source:q('assistantSource').value,sender:q('assistantSender').value,title:q('assistantTitle').value,body:q('assistantText').value};
    const note=rules.make(input,Date.now());
    if(!note){status.textContent='Enter a short title and some information.';return}
    const notes=read();
    if(rules.duplicate(notes,input)){status.textContent='That exact item is already in Tiny. Your text is still here.';return}
    const id='assistant-suggestion:'+crypto.randomUUID();
    if(!save({...notes,[id]:note},status,'Added to suggestions.'))return;
    form.reset();q('assistantIntake').open=false;feedback.textContent='Added to your suggestions.';
    current=undefined;showOne();
  };
  function choose(destination){
    const notes=read(),id=current;
    if(!id||!rules.recognized(id,notes[id])){showOne();return}
    const next=rules.decide(notes[id],destination,Date.now(),q('assistantRemember').checked);
    if(!next){feedback.textContent='This item changed. Review the current suggestions.';current=undefined;showOne();return}
    const message=destination==='inbox'?'Added to Inbox.':destination==='bank'?'Saved to Brain Bank.':'Ignored in Tiny. The original source was not changed.';
    if(!save({...notes,[id]:next},feedback,message))return;
    current=undefined;showOne();
  }
  function restore(id){
    const notes=read(),next=rules.restore(notes[id],Date.now());
    if(!next)return;
    if(save({...notes,[id]:next},feedback,'Returned to suggestions.')){skip.delete(id);current=id;showOne()}
  }
  function forgetSender(id){
    const notes=read(),n=notes[id],key=rules.emailKey(n?.assistantReview?.sender);
    if(!key||!n.assistantReview?.remember)return;
    const updated={...notes},now=Date.now();
    for(const [recordId,record] of rules.ignored(notes)){
      const meta=record.assistantReview;
      if(meta.source==='Email'&&meta.remember&&rules.emailKey(meta.sender)===key)
        updated[recordId]={...record,assistantReview:{...meta,remember:false},edited:now};
    }
    if(save(updated,feedback,'Sender preference forgotten.'))showOne();
  }
  q('assistantAccept').onclick=()=>choose('inbox');
  q('assistantBank').onclick=()=>choose('bank');
  q('assistantWaiting').onclick=()=>{
    if(!current)return;
    if(!notesFoodActions.openWaitingFromSuggestion(current))feedback.textContent='Finish any open follow-up draft first. This suggestion is still here.';
  };
  q('assistantIgnore').onclick=()=>choose('ignore');
  q('assistantSkip').onclick=()=>{if(current)skip.add(current);current=undefined;feedback.textContent='Skipped for now. It is still waiting.';showOne()};
  q('assistantRestart').onclick=()=>{skip.clear();current=undefined;showOne()};
  q('assistantShowMore').onclick=()=>{visibleIgnored+=10;showOne()};
  document.addEventListener('screen-shown',event=>{if(event.target.id==='assistant-review'||event.target.id==='home')showOne()},true);
  document.addEventListener('kathy-sync-applied',showOne);
  document.addEventListener('kathy-assistant-reviewed',()=>{current=undefined;showOne()});
  showOne();
})();
