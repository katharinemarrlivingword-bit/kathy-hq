/* Account numbers are public fields. The original CRM storage key is permanent. */
const TinyCRMNumbers=(()=>{
  const defs=TinyCRMFields.definitions;
  const own=(object,key)=>Object.hasOwn(object||{},key);
  const numberOf=(group,key,record)=>String(record?.fields?.[defs[group].id]??key).trim();
  const fold=s=>String(s).toUpperCase();
  const usable=s=>typeof s==='string'&&s===s.trim()&&s.length>0&&s.length<=100&&TinyCRMFields.safe(s)&&!/[\u0000-\u001f\u007f]/.test(s);
  function candidates(group,records,value){
    const text=String(value??'');
    if(!text)return [];
    return Object.entries(records||{}).filter(([key,record])=>fold(key)===fold(text)||fold(numberOf(group,key,record))===fold(text)).map(([key])=>key);
  }
  function resolve(group,records,value){
    // Stored references already use internal keys. Legacy public references
    // are resolved only when there is exactly one matching account.
    if(value!=null&&own(records,String(value)))return String(value);
    const matches=candidates(group,records,value);
    return matches.length===1?matches[0]:undefined;
  }
  function uniqueNumber(group,records,value,ignoreKey){
    return usable(value)&&!candidates(group,records,value).some(key=>key!==ignoreKey);
  }
  function plan(group,records={}){
    const result={changes:[],next:null,createNext:null,issue:'',duplicates:false,problemKeys:[]};
    const entries=Object.entries(records);
    const byNumber=new Map(),keyLookup=new Map(entries.map(([key])=>[fold(key),key]));
    const reserved=new Set(keyLookup.keys()),anchors=[],random=[];
    if(keyLookup.size!==entries.length){result.issue='Existing account references differ only by letter case. Review them before allocating more.';result.duplicates=true;return result;}
    // Only the exact old code signature is eligible, and at least one hex
    // alphabetic digit is required. All-digit suffixes could be genuine IDs.
    const prefix=group.slice(0,3).toUpperCase();
    const generated=new RegExp('^'+prefix+'[0-9a-f]{8}$');
    for(const [key,record] of entries){
      const value=numberOf(group,key,record),normalized=fold(value);
      if(byNumber.has(normalized)||(keyLookup.has(normalized)&&keyLookup.get(normalized)!==key)){
        result.issue='Two accounts have conflicting account numbers. Review them before allocating more.';result.duplicates=true;result.problemKeys=[...new Set([byNumber.get(normalized)||keyLookup.get(normalized),key])].filter(Boolean);return result;
      }
      byNumber.set(normalized,key);reserved.add(normalized);
    }
    for(const [key,record] of entries){
      const value=numberOf(group,key,record);
      if(!own(record.fields,defs[group].id)||!usable(value)){result.issue='An account number is missing or invalid.';result.problemKeys=[key];return result;}
      if(value===key&&generated.test(value)&&/[a-f]/.test(value.slice(prefix.length))){random.push({key,from:value});continue;}
      const match=value.match(/^(.*?)(\d+)$/);
      // Bound the suffix length; BigInt handles the exact numeric value.
      if(!match||match[2].length>24){result.issue='The existing account numbers do not establish one clear numeric sequence.';result.problemKeys=[key];return result;}
      anchors.push({key,prefix:match[1],digits:match[2],number:BigInt(match[2])});
    }
    if(!anchors.length){result.issue='No original sequential account number is available to establish the format.';return result;}
    const stem=anchors[0].prefix;
    const padded=anchors.filter(a=>a.digits.length>1&&a.digits.startsWith('0'));
    const width=padded.reduce((max,a)=>Math.max(max,a.digits.length),0);
    const format=n=>stem+n.toString().padStart(width,'0');
    if(anchors.some(a=>a.prefix!==stem||format(a.number)!==a.prefix+a.digits)){
      result.issue='The existing account numbers use more than one format. No numbers have been changed.';result.problemKeys=[anchors[0].key,...anchors.filter(a=>a.prefix!==stem||format(a.number)!==a.prefix+a.digits).map(a=>a.key)].slice(0,8);return result;
    }
    let highest=anchors.reduce((max,a)=>a.number>max?a.number:max,0n);
    function allocate(){
      let next;
      do {next=format(++highest);}while(reserved.has(fold(next)));
      if(!usable(next))throw Error('The next account number is too long.');
      reserved.add(fold(next));return next;
    }
    try{
      // There is no reliable creation date on the old random records. Stable
      // key order makes the preview deterministic; Kathy reviews the mapping.
      for(const row of random.sort((a,b)=>a.key.localeCompare(b.key)))result.changes.push({...row,to:allocate()});
      result.next=allocate();
      // A new account need not wait for optional corrections. Use the first
      // free sequential number now; any later correction is recalculated.
      result.createNext=result.changes[0]?.to||result.next;
    }catch(error){result.changes=[];result.next=result.createNext=null;result.issue=error.message;}
    return result;
  }
  function apply(group,records,proposal){
    const fresh=plan(group,records);
    if(fresh.issue||JSON.stringify(fresh.changes)!==JSON.stringify(proposal))throw Error('Account numbers changed. Review the corrections again.');
    const next={...records};
    for(const row of proposal){
      const record=records[row.key];
      next[row.key]={...record,fields:{...record.fields,[defs[group].id]:row.to}};
    }
    return next;
  }
  function reverse(group,records,proposal){
    // A precise, conditional undo for a saved safety receipt. Never revert
    // later edits to other fields or clobber a different account's number.
    const next={...records};
    for(const row of proposal){
      const record=next[row.key];
      if(!record||numberOf(group,row.key,record)!==row.to||!uniqueNumber(group,next,row.from,row.key))throw Error('A number changed after the correction. Review manually.');
      next[row.key]={...record,fields:{...record.fields,[defs[group].id]:row.from}};
    }
    return next;
  }
  function allocateForCreate(group,records,manual=''){
    const proposal=plan(group,records);
    if(proposal.duplicates)throw Error(proposal.issue);
    if(proposal.createNext)return proposal.createNext;
    if(!uniqueNumber(group,records,manual))throw Error('Enter a unique account number using your existing format. '+proposal.issue);
    return manual;
  }
  function mergeImport(current,incoming){
    const result={...current};
    const importedKeys={};
    for(const group of Object.keys(defs)){
      result[group]={...current[group]};importedKeys[group]=new Map();
      for(const [source,record] of Object.entries(incoming[group]||{})){
        const matches=candidates(group,result[group],source);
        if(matches.length>1)throw Error('Import paused: an account number matches more than one existing '+defs[group].singular.toLowerCase()+'.');
        const key=matches[0]||source;
        if([...importedKeys[group].values()].includes(key))throw Error('Import paused: two imported numbers refer to the same account.');
        importedKeys[group].set(source,key);
        const existing=result[group][key];
        const fields={...existing?.fields,...record.fields};
        // An older backup can refer to an account by its original random key;
        // it must not overwrite the corrected number or recreate the account.
        if(existing)fields[defs[group].id]=existing.fields[defs[group].id]??key;
        result[group][key]={...existing,...record,fields};
      }
    }
    for(const group of Object.keys(defs)){
      for(const key of importedKeys[group].values()){
        const record=result[group][key];
        const fields={...record.fields};
        for(const [field,value] of Object.entries(fields)){
          const relation=TinyCRMFields.relation(group,field);
          if(!relation||value===''||value==null)continue;
          const matches=candidates(relation,result[relation],value);
          if(matches.length>1)throw Error('Import paused: a related account number is ambiguous.');
          if(matches.length===1)fields[field]=matches[0];
        }
        result[group][key]={...record,fields};
      }
    }
    return result;
  }
  return Object.freeze({numberOf,resolve,uniqueNumber,plan,apply,reverse,allocateForCreate,mergeImport});
})();
if(typeof module!=='undefined')module.exports=TinyCRMNumbers;
