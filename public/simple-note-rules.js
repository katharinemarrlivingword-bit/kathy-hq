/* Pure transformations, no writes or external services. */
const TinySimpleNote=(()=>{
  const categories={'work-task':'inbox','personal-task':'inbox','brain-bank':'personal','reference':'personal','client-note':'client','contractor-note':'supplier','writing':'writing','recipe':'personal','groceries':'personal','draft':'inbox'};
  const taskDestination=d=>d==='work-task'||d==='personal-task';
  const title=(body,writing=false)=>{
    const first=(String(body).split(/\r?\n/).find(s=>s.trim())?.trim()||'').replace(/^• /,'');
    return (writing?first.split(/\s+/).slice(0,7).join(' '):first).slice(0,240);
  };
  function validDate(v){return !v||(/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v);}
  function record(old,fields,crm={},now=Date.now(),day){
    const {body,destination,bullets=false,date='',scope='personal',relatedId='',recipeMode=false,recipeTitle='',ingredients=''}=fields;
    const recipeDraft=destination==='draft'&&recipeMode;
    if(typeof body!=='string'||body.length>20000||!Object.hasOwn(categories,destination))throw Error('Write your note first.');
    if(destination==='recipe'||recipeDraft){
      if(typeof recipeTitle!=='string'||recipeTitle.length>240||typeof ingredients!=='string'||ingredients.length>20000)throw Error('Keep the recipe name and ingredients within the editor limits.');
      if(destination==='recipe'&&(!recipeTitle.trim()||(!body.trim()&&!ingredients.trim())))throw Error('Enter a recipe name and ingredients or instructions.');
      if(recipeDraft&&!recipeTitle.trim()&&!ingredients.trim()&&!body.trim())throw Error('Write your recipe first.');
    }else if(!body.trim())throw Error('Write your note first.');
    if(destination==='groceries'&&!body.split(/\r?\n/).some(l=>l.replace(/^\s*(?:• |[-*] )/,'').trim()))throw Error('Write at least one grocery item.');
    if(destination==='groceries'&&body.split(/\r?\n/).some(l=>l.length>500))throw Error('Put each grocery item on its own line, using fewer than 500 characters. Your draft is kept.');
    if(taskDestination(destination)&&!validDate(date))throw Error('Choose a valid date or leave it blank.');
    if(destination==='reference'&&!['personal','work'].includes(scope))throw Error('Choose Personal or Work.');
    const group=destination==='client-note'?'clients':destination==='contractor-note'?'contractors':null;
    const related=group&&crm[group]?.[relatedId];
    if(group&&!related)throw Error('Choose an existing '+(group==='clients'?'client':'contractor')+'.');
    const result={...old,title:destination==='recipe'||recipeDraft?(recipeTitle.trim()||title(body)||'Recipe draft'):title(body,destination==='writing'),lines:[{text:body,style:'text',checked:false}],pinned:old?.pinned??false,edited:now,
      category:destination==='draft'&&old?.category==='brain-dump'?'brain-dump':destination==='reference'&&scope==='work'?'work-reference':categories[destination],categoryChosen:destination!=='draft',
      simpleCapture:{version:1,destination,bullets:!!bullets,createdDate:old?.simpleCapture?.createdDate||day, ...(destination==='reference'?{scope}:{}),...((taskDestination(destination)||destination==='draft')?{date}:{})}};
    delete result.relatedId;delete result.relatedName;delete result.brainBank;delete result.inboxDue;delete result.filed;
    if(group){result.relatedId=relatedId;result.relatedName=related.name;}
    if(destination==='brain-bank')result.brainBank=true;
    if(taskDestination(destination)||destination==='groceries')result.filed=true;
    if(destination==='writing')result.writingDate=old?.writingDate||day;
    if(recipeDraft)result.simpleCapture.recipeDraft={title:recipeTitle,ingredients};
    if(destination==='draft'&&Object.hasOwn(categories,fields.draftDestination)&&fields.draftDestination!=='draft')result.simpleCapture.draftChoice={destination:fields.draftDestination,scope,relatedId};
    if(destination==='recipe'){
      result.filed=true;
      result.simpleCapture.recipe={title:recipeTitle.trim(),ingredients};
    }
    return result;
  }
  function task(id,fields,previous,now=Date.now()){
    if(!taskDestination(fields.destination))throw Error('Not a task destination.');
    const section=fields.destination==='work-task'?(fields.date?'work-dated':'work-undated'):(fields.date?'home-dated':'home-tasks');
    return {...previous,id:'note-task:'+id,title:title(fields.body),note:fields.body,created:previous?.created??now,
      section:previous&&previous.section==='done'?'done':section,dueDate:fields.date||undefined};
  }
  const recipeId=id=>'note-recipe:'+id;
  function recipe(id,fields,previous){
    if(!id||fields.destination!=='recipe')throw Error('Choose Recipe first.');
    // Use the same validation as the note, and the same permanent recipe ID.
    const note=record(undefined,fields,{},0,'');
    if(previous&&(previous.id!==recipeId(id)||previous.noteId!==id))throw Error('This recipe belongs to another record.');
    return {source:'',photo:'',restaurant:'',location:'',...previous,id:recipeId(id),noteId:id,title:note.title,ingredients:fields.ingredients||'',method:fields.body};
  }
  function recipeMatches(id,note,recipe){
    return !!recipe&&recipe.id===recipeId(id)&&recipe.noteId===id&&recipe.title===note.title&&
      recipe.ingredients===note.simpleCapture?.recipe?.ingredients&&recipe.method===note.lines.map(l=>l.text).join('\n');
  }
  return Object.freeze({record,task,title,validDate,taskDestination,recipeId,recipe,recipeMatches});
})();
if(typeof module!=='undefined')module.exports=TinySimpleNote;
