/* Pure transformations, no writes or external services. */
const TinySimpleNote=(()=>{
  const categories={'work-task':'inbox','personal-task':'inbox','brain-bank':'personal','reference':'personal','client-note':'client','contractor-note':'supplier','writing':'writing','draft':'inbox'};
  const taskDestination=d=>d==='work-task'||d==='personal-task';
  const title=(body,writing=false)=>{
    const first=(String(body).split(/\r?\n/).find(s=>s.trim())?.trim()||'').replace(/^• /,'');
    return (writing?first.split(/\s+/).slice(0,7).join(' '):first).slice(0,240);
  };
  function validDate(v){return !v||(/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v);}
  function record(old,fields,crm={},now=Date.now(),day){
    const {body,destination,bullets=false,date='',scope='personal',relatedId=''}=fields;
    if(!body.trim()||body.length>20000||!Object.hasOwn(categories,destination))throw Error('Write your note first.');
    if(taskDestination(destination)&&!validDate(date))throw Error('Choose a valid date or leave it blank.');
    if(destination==='reference'&&!['personal','work'].includes(scope))throw Error('Choose Personal or Work.');
    const group=destination==='client-note'?'clients':destination==='contractor-note'?'contractors':null;
    const related=group&&crm[group]?.[relatedId];
    if(group&&!related)throw Error('Choose an existing '+(group==='clients'?'client':'contractor')+'.');
    const result={...old,title:title(body,destination==='writing'),lines:[{text:body,style:'text',checked:false}],pinned:old?.pinned??false,edited:now,
      category:destination==='reference'&&scope==='work'?'work-reference':categories[destination],categoryChosen:destination!=='draft',
      simpleCapture:{version:1,destination,bullets:!!bullets,createdDate:old?.simpleCapture?.createdDate||day, ...(destination==='reference'?{scope}:{}),...((taskDestination(destination)||destination==='draft')?{date}:{})}};
    delete result.relatedId;delete result.relatedName;delete result.brainBank;delete result.inboxDue;delete result.filed;
    if(group){result.relatedId=relatedId;result.relatedName=related.name;}
    if(destination==='brain-bank')result.brainBank=true;
    if(taskDestination(destination))result.filed=true;
    if(destination==='writing')result.writingDate=old?.writingDate||day;
    return result;
  }
  function task(id,fields,previous,now=Date.now()){
    if(!taskDestination(fields.destination))throw Error('Not a task destination.');
    const section=fields.destination==='work-task'?(fields.date?'work-dated':'work-undated'):(fields.date?'home-dated':'home-tasks');
    return {...previous,id:'note-task:'+id,title:title(fields.body),note:fields.body,created:previous?.created??now,
      section:previous&&previous.section==='done'?'done':section,dueDate:fields.date||undefined};
  }
  return Object.freeze({record,task,title,validDate,taskDestination});
})();
if(typeof module!=='undefined')module.exports=TinySimpleNote;
