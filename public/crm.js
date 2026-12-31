(() => {
  const groups = TinyCRMFields.definitions;
  const labels = { _notes: 'Additional notes', _score: 'Calculated score', _updatedAt: 'Recorded update time', _updatedBy: 'Recorded updated by' };
  const safeKey = TinyCRMFields.safe;
  const input = document.getElementById('crmFile');
  const status = document.getElementById('crmImportStatus');
  const confirm = document.getElementById('crmImport');
  const directories = new Map();
  let pending;
  let loadId = 0;

  function extract(backup) {
    if (backup?._spitPolishBackup !== true) throw new Error('Choose a backup from Spit & Polish CRM.');
    return Object.fromEntries(Object.entries(groups).map(([group, definition]) => {
      const rows = backup.data?.[group];
      if (!Array.isArray(rows)) throw new Error('The backup is missing ' + definition.label + '.');
      const imported = new Map();
      for (const row of rows) {
        const id = typeof row?.[definition.id] === 'string' ? row[definition.id].trim() : '';
        if (!id || !safeKey(id) || imported.has(id)) throw new Error(definition.label + ' contains a missing or duplicate record ID.');
        const fields = Object.fromEntries(Object.entries(row).filter(([field, value]) => safeKey(field) &&
          (typeof value === 'string' ? Boolean(value.trim()) : typeof value === 'boolean' || Number.isFinite(value))));
        const name = String(fields[definition.name] || (group === 'contractors' && fields['Contact Person']) || id).trim();
        if (name.length > 1000) throw new Error('One record name is too long to import.');
        imported.set(id, { name, fields });
      }
      return [group, Object.fromEntries(imported)];
    }));
  }

  input.onchange = async () => {
    const load = ++loadId;
    pending = undefined;
    confirm.hidden = true;
    const file = input.files[0];
    if (!file) return;
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('Choose a CRM backup under 2 MB.');
      const incoming = extract(JSON.parse(await file.text()));
      if (load !== loadId) return;
      pending = incoming;
      const count = Object.entries(incoming).map(([group, rows]) => Object.keys(rows).length + ' ' + group);
      status.textContent = count.join(' · ') + '. Populated details and record links are ready to import.';
      confirm.hidden = false;
    } catch (error) {
      if (load === loadId) status.textContent = error instanceof SyntaxError ? 'The CRM backup is not readable.' : error.message;
    }
  };

  confirm.onclick = () => {
    if (!pending) return;
    if (document.getElementById('syncLinkedActions').hidden) {
      status.textContent = 'Connect this browser in Admin → Sync devices before importing private CRM records.';
      return;
    }
    const current = notesFoodActions.read('crm');
    let result;
    try{result=TinyCRMNumbers.mergeImport(current,pending);}
    catch(error){status.textContent=error.message;return;}
    const summary = Object.entries(pending).map(([group, records]) => Object.keys(records).length + ' ' + group).join(' · ');
    if (notesFoodActions.update('crm', result, status, 'Imported ' + summary + '.')) {
      pending = undefined;
      confirm.hidden = true;
      input.value = '';
      renderDirectories();
    }
  };

  function showRelated(group, id) {
    const directory = directories.get(group);
    if (!notesFoodActions.read('crm')[group]?.[id]) return;
    directory.search.value = '';
    show(group);
    renderDirectory(group);
    for (const card of directory.list.querySelectorAll('details')) {
      if (card.dataset.record === id) {
        card.open = true;
        card.querySelector('summary').focus();
        card.scrollIntoView({ block: 'center' });
      }
    }
  }

  // Use saved references, not names or guesses. Includes both direct and owner links.
  function linkedProperties(all,id,selected){
    const direct=TinyCRMNumbers.resolve('properties',all.properties,selected);
    return Object.entries(all.properties||{}).filter(([key,item])=>
      key===direct||(id&&TinyCRMNumbers.resolve('clients',all.clients,item.fields['Client ID'])===id));
  }

  function recordCard(group, id, record, all) {
    const card = document.createElement('details');
    card.className = 'panel crm-card';
    card.dataset.record = id;
    const summary = document.createElement('summary');
    const name = document.createElement('strong');
    const identifier = document.createElement('span');
    name.textContent = record.name;
    const clientKey=TinyCRMNumbers.resolve('clients',all.clients,record.fields['Client ID']);
    const owner=all.clients?.[clientKey]?.fields;
    identifier.textContent = [record.fields['Town / Village']||owner?.['Town / Village'],record.fields['Trade']||record.fields['Property Address']|| (group==='properties' && owner?.['Property Address']),TinyCRMNumbers.numberOf(group,id,record)].filter(Boolean).join(' · ');
    summary.append(name, identifier);
    card.append(summary);
    if(group==='properties')TinyInspectionUI.mount(card,summary,id,record);
    const edit = document.createElement('button');
    edit.type = 'button'; edit.className = 'action-button secondary-action crm-edit-account';
    edit.textContent = 'Edit account';
    edit.onclick = () => directories.get(group).openForm(id);
    card.append(edit);
    const details = document.createElement('dl');
    for (const [key, value] of Object.entries(record.fields)) {
      if(group==='properties'&&TinyInspectionRules.isInternal(key))continue;
      const label = document.createElement('dt');
      const detail = document.createElement('dd');
      label.textContent = labels[key] || key;
      const relation=TinyCRMFields.relation(group,key);
      const relatedKey=relation&&TinyCRMNumbers.resolve(relation,all[relation],value);
      detail.textContent=relatedKey?TinyCRMNumbers.numberOf(relation,relatedKey,all[relation][relatedKey]):typeof value==='boolean'?(value?'Yes':'No'):String(value);
      details.append(label, detail);
    }
    card.append(details);
    const related = group === 'clients'
      ? linkedProperties(all,id,record.fields['Property ID']).map(([key,item])=>['properties',key,item.name])
      : group === 'properties' && clientKey&&all.clients?.[clientKey]
        ? [['clients', clientKey, all.clients[clientKey].name]]
        : [];
    for (const [target, key, title] of related) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'action-button secondary-action';
      button.textContent = 'Open ' + title;
      button.onclick = () => showRelated(target, key);
      card.append(button);
    }
    if(['clients','properties','contractors'].includes(group)){
      const heading=document.createElement('h3');heading.textContent='History';card.append(heading);
      const addNote=document.createElement('button');addNote.type='button';addNote.className='action-button secondary-action';
      addNote.textContent='+ New note';addNote.onclick=()=>notesFoodActions.openLinkedDraft(group,id);card.append(addNote);
      const attachPanel=document.createElement('details'),attachHeading=document.createElement('summary');
      attachHeading.textContent='Attach existing note';attachPanel.append(attachHeading);
      const picker=document.createElement('select');picker.setAttribute('aria-label','Select existing note');
      picker.add(new Option('Choose a note',''));
      const notes=notesFoodActions.read('notes');
      const attach=document.createElement('button'),feedback=document.createElement('p');attach.type='button';attach.textContent='Attach note';attach.disabled=true;
      // Build the list only when this account's picker is opened.
      attachPanel.ontoggle=()=>{
        if(!attachPanel.open)return;
        picker.replaceChildren(new Option('Choose a note',''));attach.disabled=true;feedback.textContent='';
        for(const [key,n] of Object.entries(notesFoodActions.read('notes')).filter(([,n])=>!n.deleted&&TinyNoteCategories.isNote(n)&&!TinyNoteCategories.attached(n,group,id)).sort((a,b)=>(b[1].edited||0)-(a[1].edited||0))){
          const title=n.title||n.lines.find(l=>l.text.trim())?.text.split('\n')[0]||'Note';
          const date=n.edited>0?' · '+new Intl.DateTimeFormat('en-GB',{dateStyle:'medium'}).format(new Date(n.edited)):'';
          picker.add(new Option(title.slice(0,100)+date,key));
        }
      };
      feedback.className='note';feedback.setAttribute('role','status');picker.onchange=()=>{attach.disabled=!picker.value};
      attach.onclick=()=>{
        const current=notesFoodActions.read('notes'),key=picker.value;
        try{
          const updated=TinyNoteCategories.attach(current[key],group,id,notesFoodActions.read('crm'));
          if(notesFoodActions.update('notes',{...current,[key]:updated},feedback,'Note attached.')){notesFoodActions.redrawSimpleNotes?.();renderDirectory(group);}
        }catch(error){feedback.textContent=error.message;}
      };
      attachPanel.append(picker,attach,feedback);card.append(attachPanel);
      const history=TinyNoteCategories.accountHistory(group,id,notes,readCapturedInbox());
      if(!history.length){const hint=document.createElement('p');hint.className='note';hint.textContent='No linked notes yet.';card.append(hint);}
      for(const {id:key,note:n,task} of history){
        const entry=document.createElement('div');entry.className='crm-history-entry';
        const title=n.title||n.lines.find(l=>l.text.trim())?.text.split('\n')[0]||'Note';
        const date=document.createElement('small');date.className='note';
        date.textContent=n.edited>0?'Edited '+new Intl.DateTimeFormat('en-GB',{dateStyle:'medium'}).format(new Date(n.edited)):'Date not recorded';
        entry.append(date);
        const editableCapture=n.simpleCapture&&(!n.filed||['work-task','personal-task','recipe','groceries'].includes(n.simpleCapture.destination));
        if(n.filed&&!editableCapture){
          // Preserve older filed records as history: they may not have a safe linked editor.
          const reveal=document.createElement('details'),summary=document.createElement('summary'),body=document.createElement('p');
          summary.textContent=title;body.textContent=n.lines.map(l=>l.text).join('\n');reveal.append(summary,body);entry.append(reveal);
        }else{
          const link=document.createElement('button');link.type='button';link.className='note-row';link.textContent=title;
          link.onclick=()=>editableCapture?notesFoodActions.openSimpleCapture?.(key,undefined,{returnScreen:group}):notesFoodActions.openFoundNote(key);
          entry.append(link);
        }
        if(task){const status=document.createElement('p');status.className='note';status.textContent='Linked task: '+task.title+' · '+(sectionId(task)==='done'?'Done':'Open');entry.append(status);}
        card.append(entry);
      }
    }
    return card;
  }

  function renderDirectory(group) {
    const { list, search } = directories.get(group);
    const open = new Set([...list.querySelectorAll('details[open]')].map(card => card.dataset.record));
    const all = notesFoodActions.read('crm');
    directories.get(group).refreshNumbers();
    const records = Object.entries(all[group] || {})
      .sort(([, first], [, second]) => first.name.localeCompare(second.name));
    const query = search.value.toLowerCase().trim();
    search.hidden = !records.length;
    const matches = records.filter(([id, record]) => [id, record.name, ...Object.values(record.fields)]
      .some(value => String(value).toLowerCase().includes(query)));
    list.replaceChildren(...matches.map(([id, record]) => {
      const card = recordCard(group, id, record, all);
      card.open = open.has(id);
      return card;
    }));
    if (!matches.length) {
      const empty = document.createElement('p');
      empty.className = 'note';
      empty.textContent = records.length ? 'No matching records.' : 'No records yet.';
      list.append(empty);
    }
  }

  function renderDirectories() {
    for (const group of directories.keys()) renderDirectory(group);
  }

  for (const region of document.querySelectorAll('[data-directory]')) {
    const group = region.dataset.directory;
    const search = document.createElement('input');
    const list = document.createElement('div');
    search.type = 'search';
    search.placeholder = 'Search ' + group;
    search.setAttribute('aria-label', search.placeholder);
    search.dataset.tinyDictationLabel=search.placeholder;
    search.oninput = () => renderDirectory(group);
    list.className = 'stack';
    const add=document.createElement('button');
    add.type='button';
    const def=groups[group];
    add.textContent='+ '+def.singular;
    const form=document.createElement('form');
    form.hidden=true;form.className='stack panel crm-account-form';
    form.setAttribute('aria-label',def.singular+' details');
    const message=document.createElement('p');message.className='note';message.setAttribute('role','status');
    const review=document.createElement('button');review.type='button';review.className='secondary-action crm-review-numbers';review.textContent='Review account numbers';review.hidden=true;
    const numberWarning=document.createElement('p');numberWarning.className='note crm-number-warning';numberWarning.hidden=true;
    const numberPanel=document.createElement('section');numberPanel.className='panel crm-number-preview';numberPanel.hidden=true;
    let numberProposal,numberBaseline;
    function closeNumbers(){numberPanel.hidden=true;numberPanel.replaceChildren();numberProposal=undefined;numberBaseline=undefined;}
    function refreshNumbers(){
      const records=notesFoodActions.read('crm')[group]||{},proposal=TinyCRMNumbers.plan(group,records);
      review.hidden=!proposal.changes.length&&!proposal.issue;
      numberWarning.hidden=review.hidden;
      numberWarning.textContent=proposal.changes.length?proposal.changes.length+' account number'+(proposal.changes.length===1?' needs':'s need')+' correction. Review whenever convenient; new accounts can use the next safe number.':proposal.issue;
      if(!numberPanel.hidden&&JSON.stringify(records)!==numberBaseline){closeNumbers();numberWarning.textContent='Accounts changed since the review. Open the review again.';numberWarning.hidden=false;}
    }
    review.onclick=()=>{
      if(!form.hidden){message.textContent='Save or cancel the open account form before reviewing numbers.';return;}
      const records=notesFoodActions.read('crm')[group]||{},proposal=TinyCRMNumbers.plan(group,records);
      numberBaseline=JSON.stringify(records);numberProposal=proposal;numberPanel.replaceChildren();numberPanel.hidden=false;
      const title=document.createElement('h3');title.textContent='Account number review';numberPanel.append(title);
      const help=document.createElement('p');help.className='note';
      help.textContent=proposal.issue||'Only the old generated numbers below will change. Existing account links and other details stay the same. Use one synced device for numbering changes.';
      numberPanel.append(help);
      for(const key of proposal.problemKeys){const line=document.createElement('p');line.className='note';line.textContent=records[key].name+' · '+TinyCRMNumbers.numberOf(group,key,records[key]);numberPanel.append(line);}
      for(const row of proposal.changes){
        const line=document.createElement('div');line.className='crm-number-change';
        const name=document.createElement('strong');name.textContent=records[row.key].name;
        const values=document.createElement('span');values.textContent=row.from+' → '+row.to;
        line.append(name,values);numberPanel.append(line);
      }
      const close=document.createElement('button');close.type='button';close.className='secondary-action';close.textContent='Close review';close.onclick=closeNumbers;
      if(proposal.changes.length&&!proposal.issue){
        const apply=document.createElement('button');apply.type='button';apply.textContent='Apply number corrections';
        apply.onclick=()=>{
          if(!form.hidden){message.textContent='Save or cancel the open account form first.';return;}
          try{
            const all=notesFoodActions.read('crm'),records=all[group]||{};
            if(!numberProposal||JSON.stringify(records)!==numberBaseline)throw Error('Accounts changed. Review the numbers again.');
            const next=TinyCRMNumbers.apply(group,records,numberProposal.changes);
            if(!notesFoodActions.backupAccountNumbers?.(group,numberBaseline,numberProposal.changes))throw Error('Safety backup could not be prepared. No numbers were changed.');
            if(notesFoodActions.update('crm',{...all,[group]:next},message,'Account numbers corrected. Safety backup requested; all links preserved.')){
              closeNumbers();renderDirectory(group);
            }
          }catch(error){message.textContent=error.message;}
        };
        numberPanel.append(apply);
      }
      numberPanel.append(close);numberPanel.scrollIntoView({block:'start'});
    };
    let editingId, baseline, controls=[];
    const scrollForm=()=>form.scrollIntoView({block:'start'});
    function closeForm(){
      region.insertBefore(message,form);
      form.hidden=true;form.replaceChildren();editingId=undefined;baseline=undefined;controls=[];
    }
    function openForm(id){
      if(!form.hidden){
        message.textContent='Finish or cancel the open '+def.singular.toLowerCase()+' form first.';
        scrollForm();return;
      }
      const all=notesFoodActions.read('crm');
      const records=all[group]||{};
      const record=id&&records[id];
      if(id&&!record){message.textContent='This account could not be found.';return;}
      closeNumbers();
      editingId=id;baseline=record?structuredClone(record):undefined;controls=[];
      form.replaceChildren();form.hidden=false;message.textContent='';
      const heading=document.createElement('h3');
      heading.textContent=(record?'Edit ':'New ')+def.singular.toLowerCase();form.append(heading);
      const extra=document.createElement('details');extra.className='crm-optional-details';
      const extraTitle=document.createElement('summary');extraTitle.textContent='More details (optional)';extra.append(extraTitle);
      const extraFields=document.createElement('div');extraFields.className='stack';extra.append(extraFields);
      for(const field of TinyCRMFields.orderedFields(group,records)){
        const label=document.createElement('label');
        label.textContent=labels[field]||field;
        const relation=TinyCRMFields.relation(group,field);
        const type=TinyCRMFields.kind(group,field,records,record);
        const storedValue=record?.fields?.[field];
        const controlValue=field===def.name&&record&&!TinyCRMFields.populated(storedValue)?record.name:storedValue??'';
        const ownId=field===def.id;
        let input,custom,read;
        const choices=TinyCRMFields.choices(group,field,records,record);
        if(ownId){
          input=document.createElement('input');input.maxLength=100;
          const proposal=TinyCRMNumbers.plan(group,records);
          input.readOnly=!!record||!!proposal.createNext||proposal.duplicates;
          input.value=record?TinyCRMNumbers.numberOf(group,id,record):proposal.createNext||'';
          if(!input.readOnly){input.required=true;input.placeholder='Enter account number';}
          input.setAttribute('aria-label',def.id);
        }else if(relation){
          input=document.createElement('select');
          input.add(new Option('Not linked',''));
          const related=all[relation]||{};
          for(const [key,account] of Object.entries(related).sort((a,b)=>a[1].name.localeCompare(b[1].name))){
            input.add(new Option(account.name+' · '+String(account.fields[groups[relation].id]??key),key));
          }
          const linked=TinyCRMNumbers.resolve(relation,related,controlValue);
          if(controlValue!==''&&!linked){
            // An orphaned or old ID remains selectable and unchanged until Kathy chooses another.
            input.add(new Option('Saved link (not found) · '+String(controlValue),String(controlValue)));
          }
          input.value=linked||String(controlValue);
          input.required=!record&&group==='properties'&&field==='Client ID';
        }else if(choices){
          input=document.createElement('select');
          input.add(new Option('Not recorded',''));
          const values=[...new Set([...choices,...(String(controlValue)?[String(controlValue)]:[])])];
          for(const value of values)input.add(new Option(value,value));
          let sentinel='__tiny_add_option__';
          while(values.includes(sentinel))sentinel+='_';
          input.add(new Option('Add another…',sentinel));
          input.value=String(controlValue);
          custom=document.createElement('input');custom.type='text';custom.hidden=true;
          custom.setAttribute('aria-label','New '+field.toLowerCase());custom.placeholder='Enter '+field.toLowerCase();
          input.addEventListener('change',()=>{
            custom.hidden=input.value!==sentinel;custom.required=!custom.hidden;custom.pattern='.*\\S.*';
            if(!custom.hidden)custom.focus();
          });
          read=()=>{
            if(input.value!==sentinel)return input.value;
            return custom.value.trim();
          };
        }else if(type==='boolean'){
          input=document.createElement('select');
          for(const [title,value] of [['Not recorded',''],['Yes','true'],['No','false']])input.add(new Option(title,value));
          input.value=String(controlValue);
        }else{
          // Textareas preserve multi-line text and allow unrestricted existing lengths.
          const multiline=type==='string'&&field!==def.name&&(String(controlValue).includes('\n')||String(controlValue).length>120||/notes|comments|instructions|address/i.test(field));
          input=document.createElement(multiline?'textarea':'input');
          if(multiline)input.rows=3;
          else if(type==='number'){input.type='number';input.step='any';}
          if(field===def.name){input.required=true;input.maxLength=1000;}
          input.value=String(controlValue);
        }
        input.name=field;
        const container=group==='clients'&&TinyCRMFields.clientOptional(field)?extraFields:form;
        label.append(input);container.append(label);
        if(custom)container.append(custom);
        if(type==='string'&&!ownId&&!relation&&(field===def.name||['_notes','Notes','Comments','Description','Contact Person'].includes(field)))window.TinyVoiceFields?.attach(input,labels[field]||field);
        controls.push({key:field,input,initial:input.value,type,read});
      }
      if(group==='clients'){
        const link=controls.find(c=>c.key==='Property ID');
        const propertyName=controls.find(c=>c.key==='Property Name');
        const linked=document.createElement('p');linked.className='note crm-linked-properties';
        const showLinks=()=>{
          const names=linkedProperties(all,id,link?.input.value??record?.fields?.['Property ID']).map(([,r])=>r.name);
          linked.textContent=names.length?'Linked properties: '+names.join(' · '):'No linked properties yet.';
        };
        // Populate an existing name field only when Kathy explicitly changes
        // the property selection. Merely opening or saving never rewrites it.
        let filled;
        link?.input.addEventListener('change',()=>{
          if(propertyName?.type==='string'){
            const key=TinyCRMNumbers.resolve('properties',all.properties,link.input.value);
            if(key&&link.input.value!==link.initial){
              filled=all.properties[key].name;propertyName.input.value=filled;
            }else if(filled!==undefined&&propertyName.input.value===filled){
              propertyName.input.value=propertyName.initial;filled=undefined;
            }
          }
          showLinks();
        });
        showLinks();form.append(linked);
      }
      if(extraFields.childElementCount)form.append(extra);
      const actions=document.createElement('div');actions.className='notes-actions';
      const submit=document.createElement('button');submit.type='submit';submit.textContent=record?'Save changes':'Save account';
      const cancel=document.createElement('button');cancel.type='button';cancel.className='secondary-action';cancel.textContent='Cancel';
      cancel.onclick=()=>{closeForm();message.textContent='No changes saved.';};
      actions.append(submit,cancel);form.append(actions,message);
      scrollForm();form.querySelector('[name="'+def.name+'"]')?.focus({preventScroll:true});
    }
    directories.set(group,{list,search,openForm,refreshNumbers});
    add.onclick=()=>openForm();
    form.onsubmit=e=>{
      e.preventDefault();
      const all=notesFoodActions.read('crm'),records=all[group]||{};
      const record=editingId&&records[editingId];
      if(editingId&&JSON.stringify(record)!==JSON.stringify(baseline)){
        message.textContent='This account changed since you opened it. Your edits are still here; review the saved account before trying again.';return;
      }
      const edits=controls.map(({key,input,initial,type,read})=>({key,raw:read?read():input.value,initial,type}));
      try{
        for(const entry of edits){
          const relation=TinyCRMFields.relation(group,entry.key);
          if(relation&&(!record||entry.raw!==entry.initial)&&entry.raw&&!Object.hasOwn(all[relation]||{},entry.raw)){
            throw Error('Choose an existing '+groups[relation].singular.toLowerCase()+'.');
          }
        }
        if(!record&&group==='properties'&&!Object.hasOwn(all.clients||{},edits.find(x=>x.key==='Client ID')?.raw||'')){
          throw Error('Choose an existing client.');
        }
        let id=editingId,accountNumber;
        if(!record){
          accountNumber=TinyCRMNumbers.allocateForCreate(group,records,edits.find(x=>x.key===def.id)?.raw.trim()||'');
          do{id='crm-'+group+'-'+crypto.randomUUID();}while(Object.hasOwn(records,id));
        }
        const next=TinyCRMFields.merge(group,record,accountNumber||id,edits);
        // Keep an explicitly typed owner name. Only fill the old automatic default on new properties.
        if(!record&&group==='properties'&&!TinyCRMFields.populated(next.fields['Owner Name'])){
          next.fields['Owner Name']=all.clients[next.fields['Client ID']].name;
        }
        if(notesFoodActions.update('crm',{...all,[group]:{...records,[id]:next}},message,'Saved.')){
          closeForm();search.value='';renderDirectory(group);
          const card=[...list.querySelectorAll('.crm-card')].find(node=>node.dataset.record===id);
          if(card){card.open=true;card.scrollIntoView({block:'start'});}
        }
      }catch(error){message.textContent=error.message||'Could not save this account.';}
    };
    region.append(add,review,numberWarning,message,numberPanel,form,search,list);
    region.closest('.screen').addEventListener('screen-shown', () => renderDirectory(group));
  }
  notesFoodActions.openInspectionProperty=id=>showRelated('properties',id);
  document.addEventListener('kathy-sync-applied', renderDirectories);
})();

