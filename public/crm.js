(() => {
  const groups = {
    clients: { label: 'Clients', id: 'Client ID', name: 'Owner Name' },
    properties: { label: 'Properties', id: 'Property ID', name: 'Property Name' },
    contractors: { label: 'Contractors', id: 'Contractor ID', name: 'Company Name' },
  };
  const labels = { _notes: 'Additional notes', _score: 'Calculated score', _updatedAt: 'Recorded update time', _updatedBy: 'Recorded updated by' };
  const safeKey = key => !['__proto__', 'constructor', 'prototype'].includes(key);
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
    directories.set(group, { list, search });
    const add=document.createElement('button');
    add.textContent='+ '+({clients:'Client',properties:'Property',contractors:'Contractor'})[group];
    const form=document.createElement('form');form.hidden=true;form.className='stack panel';
    const message=document.createElement('p');message.setAttribute('role','status');
    const def=groups[group];
    add.onclick=()=>{
      if(!form.hidden){form.hidden=true;return}
      form.replaceChildren();form.hidden=false;
      const fields=group==='contractors'?['Trade','Contact Person','Mobile Number']:['Property Address','Town / Village'];
      if(group==='clients')fields.push('Mobile Number');
      if(group==='properties')fields.unshift('Client ID');
      for(const field of [def.name,...fields]){
        const label=document.createElement('label');label.textContent=field==='Client ID'?'Client':field;
        const input=document.createElement(field==='Client ID'?'select':'input');input.name=field;
        input.required=field===def.name||field==='Client ID';input.maxLength=500;
        if(field==='Client ID'){
          input.add(new Option('Choose client',''));
          for(const [id,c] of Object.entries(notesFoodActions.read('crm').clients||{}))input.add(new Option(c.name,id));
        }
        label.append(input);form.append(label);
      }
      const submit=document.createElement('button');submit.textContent='Save';form.append(submit);
    };
    form.onsubmit=e=>{
      e.preventDefault();
      const fields=Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,v.trim()]).filter(([,v])=>v));
      const name=fields[def.name];if(!name)return;
      const all=notesFoodActions.read('crm'),id=group.slice(0,3).toUpperCase()+crypto.randomUUID().slice(0,8);
      fields[def.id]=id;
      if(group==='properties')fields['Owner Name']=all.clients[fields['Client ID']].name;
      if(notesFoodActions.update('crm',{...all,[group]:{...all[group],[id]:{name,fields}}},message,'Saved.')){
        form.hidden=true;search.value='';renderDirectory(group);
      }
    };
    region.append(add,form,message,search,list);
    region.closest('.screen').addEventListener('screen-shown', () => renderDirectory(group));
  }
  document.addEventListener('kathy-sync-applied', renderDirectories);
})();

