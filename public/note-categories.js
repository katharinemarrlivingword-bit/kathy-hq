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
  function isNote(note){return !note.monthEndQuery&&!note.wardrobe&&!(note.assistantReview&&['pending','ignored'].includes(note.assistantReview.state));}
  function matches(id,note,view,relatedFilter=''){
    if(note.deleted||!isNote(note))return false;
    if(view==='all')return true;
    if(view==='bank')return !!note.brainBank;
    if(view==='inbox')return isInbox(id,note);
    if(category(id,note)!==view)return false;
    return !relatedFilter||(relatedFilter==='__unlinked__'?!note.relatedId:note.relatedId===relatedFilter);
  }
  return Object.freeze({labels,valid,category,isInbox,group,linkedName,isNote,matches});
})();
if(typeof module!=='undefined')module.exports=TinyNoteCategories;
