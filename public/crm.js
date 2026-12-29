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
      status.textContent = 'Connect this browser in Today → Sync devices before importing private CRM records.';
      return;
    }
    const current = notesFoodActions.read('crm');
    const result = { ...current };
    for (const [group, records] of Object.entries(pending)) {
      result[group] = { ...current[group] };
      for (const [id, record] of Object.entries(records)) {
        const saved = current[group]?.[id];
        result[group][id] = { ...record, fields: { ...saved?.fields, ...record.fields } };
      }
    }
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

  function recordCard(group, id, record, all) {
    const card = document.createElement('details');
    card.className = 'panel crm-card';
    card.dataset.record = id;
    const summary = document.createElement('summary');
    const name = document.createElement('strong');
    const identifier = document.createElement('span');
    name.textContent = record.name;
    const owner=all.clients?.[record.fields['Client ID']]?.fields;
    identifier.textContent = [record.fields['Town / Village']||owner?.['Town / Village'],record.fields['Trade']||record.fields['Property Address']|| (group==='properties' && owner?.['Property Address']),id].filter(Boolean).join(' · ');
    summary.append(name, identifier);
    card.append(summary);
    const edit = document.createElement('button');
    edit.type = 'button'; edit.className = 'action-button secondary-action crm-edit-account';
    edit.textContent = 'Edit account';
    edit.onclick = () => directories.get(group).openForm(id);
    card.append(edit);
    const details = document.createElement('dl');
    for (const [key, value] of Object.entries(record.fields)) {
      const label = document.createElement('dt');
      const detail = document.createElement('dd');
      label.textContent = labels[key] || key;
      detail.textContent = typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value);
      details.append(label, detail);
    }
    card.append(details);
    const related = group === 'clients'
      ? Object.entries(all.properties || {}).filter(([propertyId, item]) =>
          item.fields['Client ID'] === id || propertyId === record.fields['Property ID']).map(([key, item]) => ['properties', key, item.name])
      : group === 'properties' && all.clients?.[record.fields['Client ID']]
        ? [['clients', record.fields['Client ID'], all.clients[record.fields['Client ID']].name]]
        : [];
    for (const [target, key, title] of related) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'action-button secondary-action';
      button.textContent = 'Open ' + title;
      button.onclick = () => showRelated(target, key);
      card.append(button);
    }
    if(group==='clients'||group==='contractors'){
      const category=group==='clients'?'client':'supplier';
      const heading=document.createElement('h3');heading.textContent='History';card.append(heading);
      const addNote=document.createElement('button');addNote.type='button';addNote.className='action-button secondary-action';
      addNote.textContent='+ Linked note';addNote.onclick=()=>notesFoodActions.openLinkedDraft(group,id);card.append(addNote);
      const history=TinyNoteCategories.history(id,category,notesFoodActions.read('notes'),readCapturedInbox());
      const hint=document.createElement('p');hint.className='note';hint.textContent=history.length?'Linked notes and tasks made from them. Most recently edited first.':'No linked notes yet.';card.append(hint);
      for(const {id:key,note:n,task} of history){
        const entry=document.createElement('div');entry.className='crm-history-entry';
        const title=n.title||n.lines.find(l=>l.text.trim())?.text.split('\n')[0]||'Note';
        const date=document.createElement('small');date.className='note';
        date.textContent=n.edited>0?'Edited '+new Intl.DateTimeFormat('en-GB',{dateStyle:'medium'}).format(new Date(n.edited)):'Date not recorded';
        entry.append(date);
        if(n.filed){
          const reveal=document.createElement('details'),summary=document.createElement('summary'),body=document.createElement('p');
          summary.textContent=title;body.textContent=n.lines.map(l=>l.text).join('\n');reveal.append(summary,body);entry.append(reveal);
        }else{
          const link=document.createElement('button');link.type='button';link.className='note-row';link.textContent=title;
          link.onclick=()=>notesFoodActions.openFoundNote(key);entry.append(link);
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
      editingId=id;baseline=record?structuredClone(record):undefined;controls=[];
      form.replaceChildren();form.hidden=false;message.textContent='';
      const heading=document.createElement('h3');
      heading.textContent=(record?'Edit ':'New ')+def.singular.toLowerCase();form.append(heading);
      for(const field of TinyCRMFields.fields(group,records)){
        const label=document.createElement('label');
        label.textContent=labels[field]||field;
        const relation=TinyCRMFields.relation(group,field);
        const type=TinyCRMFields.kind(group,field,records,record);
        const storedValue=record?.fields?.[field];
        const controlValue=field===def.name&&record&&!TinyCRMFields.populated(storedValue)?record.name:storedValue??'';
        const ownId=field===def.id;
        let input;
        if(ownId){
          input=document.createElement('input');input.readOnly=true;
          input.value=String(record?record.fields[def.id]??id:'Assigned on save');
          input.setAttribute('aria-label',def.id);
        }else if(relation){
          input=document.createElement('select');
          input.add(new Option('Not linked',''));
          const related=all[relation]||{};
          for(const [key,account] of Object.entries(related).sort((a,b)=>a[1].name.localeCompare(b[1].name))){
            input.add(new Option(account.name+' · '+String(account.fields[groups[relation].id]??key),key));
          }
          if(controlValue!==''&&!Object.hasOwn(related,String(controlValue))){
            // An orphaned or old ID remains selectable and unchanged until Kathy chooses another.
            input.add(new Option('Saved link (not found) · '+String(controlValue),String(controlValue)));
          }
          input.value=String(controlValue);
          input.required=!record&&group==='properties'&&field==='Client ID';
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
        label.append(input);form.append(label);
        controls.push({key:field,input,initial:input.value,type});
      }
      const actions=document.createElement('div');actions.className='notes-actions';
      const submit=document.createElement('button');submit.type='submit';submit.textContent=record?'Save changes':'Save account';
      const cancel=document.createElement('button');cancel.type='button';cancel.className='secondary-action';cancel.textContent='Cancel';
      cancel.onclick=()=>{closeForm();message.textContent='No changes saved.';};
      actions.append(submit,cancel);form.append(actions,message);
      scrollForm();form.querySelector('[name="'+def.name+'"]')?.focus({preventScroll:true});
    }
    directories.set(group,{list,search,openForm});
    add.onclick=()=>openForm();
    form.onsubmit=e=>{
      e.preventDefault();
      const all=notesFoodActions.read('crm'),records=all[group]||{};
      const record=editingId&&records[editingId];
      if(editingId&&JSON.stringify(record)!==JSON.stringify(baseline)){
        message.textContent='This account changed since you opened it. Your edits are still here; review the saved account before trying again.';return;
      }
      const edits=controls.map(({key,input,initial,type})=>({key,raw:input.value,initial,type}));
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
        // Keep the existing allocator unchanged until the separate number repair is validated.
        let id=editingId;
        if(!id){do{id=group.slice(0,3).toUpperCase()+crypto.randomUUID().slice(0,8);}while(Object.hasOwn(records,id));}
        const next=TinyCRMFields.merge(group,record,id,edits);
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
    region.append(add,message,form,search,list);
    region.closest('.screen').addEventListener('screen-shown', () => renderDirectory(group));
  }
  document.addEventListener('kathy-sync-applied', renderDirectories);
})();

