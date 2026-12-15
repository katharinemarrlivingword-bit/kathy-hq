// Native HQ task operations. Pure functions; no network access or credentials.
export function taskOperation(state, tool, args, now = Date.now()) {
  const err = message => ({ error: message });
  if (!args || typeof args !== 'object' || Array.isArray(args)) return err('Invalid arguments.');
  const allowed = {
    hq_list_tasks: ['group'],
    hq_add_task: ['group','title','due_date','details','request_id'],
    hq_edit_task: ['task_key','expected_revision','title','due_date','details'],
    hq_complete_task: ['task_key','expected_revision']
  };
  if (!Object.hasOwn(allowed,tool) || Object.keys(args).some(k=>!allowed[tool].includes(k))) return err('Invalid tool or arguments.');
  const groupOf = v => ['home-tasks','home-dated'].includes(v.section) ? 'home' : ['work-undated','work-dated'].includes(v.section) ? 'work' : null;
  const sectionFor = (group,due) => group === 'home' ? (due ? 'home-dated' : 'home-tasks') : (due ? 'work-dated' : 'work-undated');
  const validDate = d => d === null || (typeof d==='string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10)===d);
  const titleOk = t => typeof t==='string' && t.trim().length>0 && t.length<=4000;
  const detailsOk = t => typeof t==='string' && t.length<=20000;
  const taskEntries=state.records.filter(([k,v])=>JSON.parse(k)[0]==='task');
  const conflicted = key => state.differences.some(d=>d.key===key);
  const view = ([key,v]) => ({task_key:key,title:v.title,details:v.note??v.content??'',due_date:v.dueDate??null,group:groupOf(v)??(v.completedGroup?.toLowerCase()||null),completed:v.section==='done',editable:!!v.id&&!v.source&&!conflicted(key),...(v.source&&{linked_to_external_task:true}),...(conflicted(key)&&{sync_conflict:true})});
  if (tool==='hq_list_tasks') {
    if (!['home','work','all'].includes(args.group)) return err('Choose home, work or all.');
    const tasks=taskEntries.filter(([,v])=>groupOf(v)&&(args.group==='all'||groupOf(v)===args.group)).map(view);
    tasks.sort((a,b)=>(a.due_date||'9999-12-31').localeCompare(b.due_date||'9999-12-31')||a.title.localeCompare(b.title));
    return {result:{revision:state.revision,tasks,coverage:'HQ-saved tasks only; external-only tasks are not included. External-linked tasks are read-only here.'}};
  }
  if (tool==='hq_add_task') {
    if (!['home','work'].includes(args.group)||!titleOk(args.title)||!(args.due_date===undefined||validDate(args.due_date))||!(args.details===undefined||detailsOk(args.details))||typeof args.request_id!=='string'||!/^[a-zA-Z0-9_-]{16,80}$/.test(args.request_id)) return err('Enter a valid group, title, optional date/details and unique request ID.');
    const id='voice-'+args.request_id, key=JSON.stringify(['task',id,'0']);
    const old=state.records.find(([k])=>k===key);
    const due=args.due_date||null;
    const value={id,title:args.title.trim(),created:now,section:sectionFor(args.group,due),...(due&&{dueDate:due}),...(args.details&&{note:args.details})};
    if(old){
      const v=old[1];
      if(v.title===value.title&&v.section===value.section&&(v.dueDate||null)===due&&(v.note||'')===(value.note||''))return {result:{revision:state.revision,task:view(old),already_saved:true}};
      return err('This request ID has already been used; read the current tasks before making another request.');
    }
    return {records:[...state.records,[key,value]],result:{revision:state.revision+1,task:view([key,value])}};
  }
  const index=state.records.findIndex(([k])=>k===args.task_key);
  if(index<0||JSON.parse(state.records[index][0])[0]!=='task') return err('Task not found. List tasks again.');
  const [key,old]=state.records[index], group=groupOf(old);
  if (!old.id||old.source||conflicted(key))return err('This task is externally linked, legacy, or has an unresolved sync conflict. Edit it in HQ.');
  if (tool==='hq_complete_task'&&old.section==='done')return {result:{revision:state.revision,task:view([key,old]),already_completed:true}};
  if(!group)return err('This task is not an open Home or Work task.');
  if(args.expected_revision!==state.revision)return err('Tasks changed since you read them. List tasks again before editing.');
  let value={...old};
  if(tool==='hq_complete_task'){
    value.section='done';value.completedGroup=group==='home'?'Home':'Work';delete value.dueDate;
  }else{
    if(!('title'in args||'details'in args||'due_date'in args))return err('No changes requested.');
    if('title'in args){if(!titleOk(args.title))return err('Invalid title.');value.title=args.title.trim();}
    if('details'in args){if(!detailsOk(args.details))return err('Invalid details.');value.note=args.details;}
    if('due_date'in args){
      if(!validDate(args.due_date))return err('Invalid date.');
      if(args.due_date===null){delete value.dueDate;delete value.dueTime;}else{value.dueDate=args.due_date;}
      value.section=sectionFor(group,args.due_date);
    }
  }
  const records=state.records.slice();records[index]=[key,value];
  return {records,result:{revision:state.revision+1,task:view([key,value])}};
}
