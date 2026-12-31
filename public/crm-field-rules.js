/* Shared, non-destructive account field rules. No account data or IO. */
const TinyCRMFields=(()=>{
  const definitions=Object.freeze({
    clients:{label:'Clients',singular:'Client',id:'Client ID',name:'Owner Name'},
    properties:{label:'Properties',singular:'Property',id:'Property ID',name:'Property Name'},
    contractors:{label:'Contractors',singular:'Contractor',id:'Contractor ID',name:'Company Name'}
  });
  const safe=key=>!['__proto__','constructor','prototype'].includes(key);
  const populated=value=>typeof value==='string'?Boolean(value.trim()):typeof value==='boolean'||Number.isFinite(value);
  function fields(group,records={}){
    const def=definitions[group];
    if(!def)throw Error('Unknown account type.');
    const active=new Set([def.name,def.id,...(group==='properties'?['Client ID']:[])]);
    for(const record of Object.values(records)){
      for(const [key,value] of Object.entries(record.fields||{})){
        if(safe(key)&&!['_tinyInspectionRequired','_tinyInspectionLastDate'].includes(key)&&populated(value))active.add(key);
      }
    }
    return [...active];
  }
  function relation(group,field){
    return Object.entries(definitions).find(([key,def])=>key!==group&&def.id===field)?.[0]||null;
  }
  function kind(group,field,records,record){
    const def=definitions[group];
    if(field===def.id||field===def.name||relation(group,field))return 'string';
    const current=record?.fields?.[field];
    if(populated(current))return typeof current;
    const types=new Set(Object.values(records||{}).map(r=>r.fields?.[field]).filter(populated).map(v=>typeof v));
    return types.size===1?[...types][0]:'string';
  }
  function clientOptional(field){
    return /^(?:client\s+)?(?:priority|country(?: of residence)?|(?:preferred )?language)$/i.test(field)||['_score','_updatedAt','_updatedBy'].includes(field);
  }
  function choices(group,field,records,record){
    if(group!=='clients'||!/^(?:client\s+)?(?:status|type)$/i.test(field)||kind(group,field,records,record)!=='string')return null;
    return [...new Set(Object.values(records||{}).map(r=>r.fields?.[field]).filter(v=>typeof v==='string'&&v.trim()))].sort((a,b)=>a.localeCompare(b));
  }
  function orderedFields(group,records){
    const list=fields(group,records);
    if(group!=='clients')return list;
    const rank=field=>{
      if(field===definitions.clients.name)return 0;
      if(field===definitions.clients.id)return 1;
      if(/^(?:client\s+)?(?:status|type)$/i.test(field))return 2;
      if(/email|phone|mobile|contact person/i.test(field))return 3;
      if(field==='Property ID'||field==='Property Name')return 4;
      return clientOptional(field)?6:5;
    };
    return list.sort((a,b)=>rank(a)-rank(b));
  }
  function encode(raw,type){
    if(raw==='')return '';
    if(type==='boolean'){
      if(raw!=='true'&&raw!=='false')throw Error('Choose Yes, No or leave blank.');
      return raw==='true';
    }
    if(type==='number'){
      if(!raw.trim()||!Number.isFinite(Number(raw)))throw Error('Enter a valid number or leave blank.');
      return Number(raw);
    }
    return raw;
  }
  function merge(group,record,recordId,edits){
    const def=definitions[group];
    const fields={...record?.fields};
    for(const {key,raw,initial,type} of edits){
      if(!safe(key)||key===def.id)continue;
      // Preserve exact whitespace, original type and absent fields when untouched.
      if(record&&raw===initial)continue;
      if(!record&&raw==='')continue;
      fields[key]=encode(raw,type);
    }
    const name=String(populated(fields[def.name])?fields[def.name]:record?.name??'').trim();
    if(!name||name.length>1000)throw Error('Enter the '+def.singular.toLowerCase()+' name (up to 1000 characters).');
    if(!record)fields[def.id]=recordId;
    // The map key and the original public ID are separate. Editing never changes either.
    return {...record,name,fields};
  }
  return Object.freeze({definitions,safe,populated,fields,relation,kind,clientOptional,choices,orderedFields,encode,merge});
})();
if(typeof module!=='undefined')module.exports=TinyCRMFields;
