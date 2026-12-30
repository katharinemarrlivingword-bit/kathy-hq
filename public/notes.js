(() => {
  const element = id => document.getElementById(id);
  const screen = element('wishlist');
  const lines = element('noteLines');
  const editor = element('noteEditor');
  const status = element('noteStatus');
  const actionStatus = element('noteActionStatus');
  const viewShopping = element('noteViewOtherShopping');
  const bankTitleField = element('bankTitleField');
  const bankTitle = element('bankNoteTitle');
  const bankButton = screen.querySelector('[data-note-destination="brain-bank"]');
  const bankDialog = element('addToBankDialog');
  const bankForm = element('addToBankForm');
  const newBankTitle = element('newBankTitle');
  const bankSaveStatus = element('bankSaveStatus');
  const share = element('noteShare');
  const shareStatus = element('noteShareStatus');
  const taskForm = element('noteTaskForm');
  const taskTitle = element('noteTaskTitle');
  const taskDate = element('noteTaskDate');
  const taskSchedule = element('noteTaskSchedule');
  const noteList = element('noteList');
  const filedStatus = element('noteFiledStatus');
  const regularCards = new Map();
  let inlineCard;
  let shareOrigin;
  let taskOrigin;
  const showTaskDiary = taskDiaryRenderer(element('noteTaskDiaryTitle'), element('noteTaskDiaryEvents'));
  const copyStatus = element('noteCopyStatus');
  const numbersKey = 'kathy_note_whatsapp_shortcuts';
  const emptyLine = () => ({ text: '', style: 'text', checked: false });
  // Same note records, storage and sync format as Inbox/Brain Bank. The ID
  // prefix distinguishes this new view without migrating or deleting older notes.
  const isPersonal = id => id.startsWith('personal-note:');
  const personalNotes = element('personalNotes');
  const personalSearch = element('personalNoteSearch');
  const personalList = element('personalNotesList');
  const voiceStatus = element('noteDictationStatus');
  const voiceControls = element('noteVoiceControls');
  const voiceStart = element('startNoteVoice');
  const voiceStop = element('stopNoteVoice');
  let voiceSession;
  function cancelVoice() {
    const session = voiceSession;
    voiceSession = undefined;
    voiceStart.hidden = false;
    voiceStop.hidden = true;
    voiceStop.disabled = false;
    element('saveClose').disabled = false;
    if (session) {
      // Detach first, so an asynchronous event can never write to a different note.
      session.recognition.onresult = session.recognition.onend = session.recognition.onerror = session.recognition.onstart = null;
      try { session.recognition.abort(); } catch {}
    }
  }
  function beginVoice() {
    if(!active||voiceControls.hidden||element('noteEditor')?.hidden||!screen.classList.contains('active'))return;
    window.TinyVoiceFields?.stop();
    cancelVoice();
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      voiceStatus.textContent = 'Use your keyboard’s Dictation microphone to speak into this note.';
      focusLine(0);
      return;
    }
    const id = active;
    let recognition;
    try { recognition = new Recognition(); } catch {
      voiceStatus.textContent = 'Voice dictation is unavailable. Use your keyboard microphone instead.';
      return;
    }
    const session = { recognition, id, seen: new Set(), message: '' };
    voiceSession = session;
    const valid = () => voiceSession === session && active === id &&
      screen.classList.contains('active') && !voiceControls.hidden && !element('noteEditor')?.hidden;
    recognition.lang = 'en-GB';
    recognition.continuous = true;
    recognition.interimResults = false;
    voiceStart.hidden = true;
    voiceStop.hidden = false;
    element('saveClose').disabled = true;
    voiceStatus.textContent = 'Starting dictation…';
    recognition.onstart = () => { if (valid()) voiceStatus.textContent = 'Listening…'; };
    recognition.onresult = event => {
      if (!valid()) return;
      let text = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (!result.isFinal || session.seen.has(i)) continue;
        session.seen.add(i);
        text += (text ? ' ' : '') + String(result[0]?.transcript || '').trim();
      }
      if (!text.trim()) return;
      // Preserve typed text and earlier final results, using the existing note bounds.
      const last = draft.lines.at(-1);
      const addSpace = last?.text && !/\s$/.test(last.text);
      let rest = (addSpace ? ' ' : '') + text.trim();
      if (last?.style === 'text') {
        const take = Math.max(0, 20000-last.text.length);
        last.text += rest.slice(0,take);
        rest = rest.slice(take);
      }
      while (rest && draft.lines.length < 1000) {
        draft.lines.push({ ...emptyLine(), text: rest.slice(0,20000) });
        rest = rest.slice(20000);
      }
      drawLines();
      if (!save()) {
        session.message = 'Dictation stopped. Your text remains open; review the save message.';
        try { recognition.stop(); } catch {}
      } else if (rest) {
        session.message = 'This note is full. Start another note to continue.';
        try { recognition.stop(); } catch {}
      }
    };
    recognition.onerror = event => {
      if (!valid()) return;
      session.message = event.error === 'not-allowed' || event.error === 'service-not-allowed'
        ? 'Microphone access was not allowed. Type or use your keyboard microphone.'
        : 'Dictation stopped. You can type or use your keyboard microphone.';
      voiceStatus.textContent = session.message;
      cancelVoice();
    };
    recognition.onend = () => {
      if (!valid()) return;
      voiceSession = undefined;
      voiceStart.hidden = false;
      voiceStop.hidden = true;
      voiceStop.disabled = false;
      element('saveClose').disabled = false;
      voiceStatus.textContent = session.message || 'Dictation finished. Review your text.';
      focusLine(Math.max(0,draft.lines.length-1));
    };
    try { recognition.start(); }
    catch {
      cancelVoice();
      voiceStatus.textContent = 'Dictation could not start. Use your keyboard microphone instead.';
      focusLine(0);
    }
  }
  voiceStop.onclick = () => {
    if (!voiceSession) return;
    voiceStop.disabled = true;
    voiceStatus.textContent = 'Finishing dictation…';
    try { voiceSession.recognition.stop(); }
    catch { cancelVoice(); voiceStatus.textContent = 'Dictation stopped. Review your text.'; }
  };
  let active;
  let draft;
  let noteView='all';
  const noteCategories=element('noteCategories'), linkedRow=element('noteLinkedRow'), linkedSelect=element('noteLinkedRecord');
  const recordFilter=element('noteRecordFilter'),filterRow=element('noteFilterRow');
  const categoryStatus=element('noteCategoryStatus');
  const suggestionButton=element('noteCategorySuggestion');
  let suggestEnabled=false,currentSuggestion;
  function drawSuggestion(){
    currentSuggestion=suggestEnabled&&draft&&active&&!draft.categoryChosen
      ?TinyNoteCategories.suggest(active,draft,notesFoodActions.read('crm'),notesFoodActions.read('notes')):null;
    if(currentSuggestion&&currentSuggestion.category===categoryFor(active,draft)&&(!currentSuggestion.relatedId||currentSuggestion.relatedId===draft.relatedId))currentSuggestion=null;
    suggestionButton.hidden=!currentSuggestion;
    if(currentSuggestion)suggestionButton.textContent='Use suggestion: '+TinyNoteCategories.labels[currentSuggestion.category]+(currentSuggestion.relatedName?' · '+currentSuggestion.relatedName:'');
  }
  suggestionButton.onclick=()=>{
    if(!currentSuggestion||!active||!draft)return;
    const choice=currentSuggestion;
    if(choice.relatedId&&!notesFoodActions.read('crm')[TinyNoteCategories.group(choice.category)]?.[choice.relatedId]){
      drawSuggestion();return;
    }
    draft.category=choice.category;draft.categoryChosen=true;
    delete draft.relatedId;delete draft.relatedName;
    if(choice.relatedId){draft.relatedId=choice.relatedId;draft.relatedName=choice.relatedName;}
    suggestEnabled=false;drawCategory();save();
  };
  const categoryFor=(id,note)=>TinyNoteCategories.category(id,note);
  const relatedName=note=>TinyNoteCategories.linkedName(note,notesFoodActions.read('crm'));
  const categoryLabel=(id,note)=>note.brainBank?'Brain Bank':TinyNoteCategories.labels[categoryFor(id,note)];
  function recordOptions(group){
    return Object.entries(notesFoodActions.read('crm')[group]||{}).sort(([,a],[,b])=>a.name.localeCompare(b.name));
  }
  function fillSelect(select,group,selected,missingName,filter=false){
    const records=recordOptions(group);
    select.replaceChildren(new Option(filter?'All records':'Not linked yet',''));
    if(filter)select.add(new Option('Not linked yet','__unlinked__'));
    for(const [id,record] of records)select.add(new Option(record.name,id));
    if(filter){
      for(const n of Object.values(notesFoodActions.read('notes'))){
        if(TinyNoteCategories.group(n.category)===group&&n.relatedId&&![...select.options].some(o=>o.value===n.relatedId)){
          select.add(new Option(n.relatedName||'Former record',n.relatedId));
        }
      }
    }else if(selected&&!records.some(([id])=>id===selected))select.add(new Option(missingName||'Former record',selected));
    select.value=selected||'';
    if(select.selectedIndex<0)select.value='';
    return records.length;
  }
  function drawCategory(){
    if(!draft||!active)return;
    const category=categoryFor(active,draft), group=TinyNoteCategories.group(category);
    if(category==='writing'&&voiceSession){cancelVoice();voiceStatus.textContent='';}
    editor.dataset.noDictation=String(category==='writing');
    voiceControls.hidden=category==='writing';
    for(const input of noteCategories.querySelectorAll('input'))input.checked=input.value===category;
    linkedRow.hidden=!group;
    editor.querySelector('[data-note-destination="waiting-for"]').hidden=!TinyNoteCategories.isInbox(active,draft);
    categoryStatus.textContent='';
    drawSuggestion();
    if(group){
      element('noteLinkedLabel').textContent=category==='client'?'Choose client':'Choose supplier';
      const count=fillSelect(linkedSelect,group,draft.relatedId,draft.relatedName);
      if(!count)categoryStatus.textContent='No '+(category==='client'?'clients':'suppliers / contractors')+' in your directory yet. Save the note now and link it later.';
    }
  }
  noteCategories.addEventListener('change',event=>{
    if(!draft||!active)return;
    if(event.target.name==='noteCategory'){
      const value=event.target.value;
      if(!TinyNoteCategories.valid(value))return;
      if(categoryFor(active,draft)!==value){delete draft.relatedId;delete draft.relatedName;}
      draft.category=value;draft.categoryChosen=true;suggestEnabled=false;
      drawCategory();
      save();
    }else if(event.target===linkedSelect){
      const group=TinyNoteCategories.group(categoryFor(active,draft)), id=linkedSelect.value;
      const record=notesFoodActions.read('crm')[group]?.[id];
      if(id&&record){draft.relatedId=id;draft.relatedName=record.name;}
      else if(!id){delete draft.relatedId;delete draft.relatedName;}
      else return;
      save();
    }
  });
  recordFilter.onchange=()=>drawList();

  let lineIndex = 0;
  let lastSaved;
  let dirty = false;
  let copyQueued = false;
  let reviewMode = false;
  let reviewCurrent;
  const reviewSkipped = new Set();
  const reviewStatus = element('inboxReviewStatus');
  const reviewStart = element('startInboxReview');
  const reviewSkip = element('skipInboxReview');
  const reviewEnd = element('endInboxReview');
  function reviewInbox() {
    if (!openNotes(false)) return;
    reviewMode = true;
    reviewSkipped.clear();
    reviewCurrent = undefined;
    screen.classList.add('inboxReview');
    drawList();
  }
  function stopReview() {
    reviewMode = false;
    reviewCurrent = undefined;
    reviewSkipped.clear();
    screen.classList.remove('inboxReview');
    drawList();
  }
  reviewStart.onclick = reviewInbox;
  reviewEnd.onclick = stopReview;
  reviewSkip.onclick = () => {
    if(notesFoodActions.closeSimpleCapture?.()===false)return;
    if (dirty && !save()) return;
    if (reviewCurrent) reviewSkipped.add(reviewCurrent);
    reviewCurrent = undefined;
    drawList();
  };
  document.querySelectorAll('[data-review-inbox]').forEach(button=>button.onclick=reviewInbox);
  const dumpDialog = element('brainDumpDialog');
  const dumpText = element('brainDumpText');
  const dumpStatus = element('brainDumpStatus');
  document.querySelectorAll('[data-brain-dump]').forEach(button=>button.onclick=()=>{
    dumpStatus.textContent='';
    if(!dumpDialog.open)dumpDialog.showModal();
    dumpText.focus();
  });
  element('brainDumpCancel').onclick = () => dumpDialog.close();
  element('brainDumpForm').onsubmit = event => {
    event.preventDefault();
    const thoughts = TinyRules.splitDump(dumpText.value);
    if (!thoughts.length) { dumpStatus.textContent='Write at least one thought.'; return; }
    if (thoughts.length>100) { dumpStatus.textContent='Keep this batch to 100 lines or fewer. Your draft is still here.'; return; }
    if (dirty && !save()) { dumpStatus.textContent='Resolve the open note before saving this dump.'; return; }
    if(notesFoodActions.closeSimpleCapture?.()===false){dumpStatus.textContent='Resolve the open note before saving this dump.';return;}
    const notes={...notesFoodActions.read('notes')};
    const edited=Date.now(),day=todayKey();
    // Only new split thoughts use the shared editor. Never convert an existing note.
    thoughts.forEach((text,i)=>{
      notes[crypto.randomUUID()]={...TinySimpleNote.record(undefined,{body:text,destination:'draft'}, {},edited+i,day),category:'brain-dump'};
    });
    if(!notesFoodActions.update('notes',notes,dumpStatus,'Saved to Inbox.'))return;
    dumpText.value='';
    dumpDialog.close();
    reviewInbox();
    filedStatus.textContent=thoughts.length+' thoughts saved to Inbox.';
  };
  const filingNotes = new Set();
  // A confirmed remote write must not be repeated if the local note cannot yet be filed.
  const groceryReceiptKey = 'kathy_note_grocery_receipts_v1';
  const groceryReceipts = new Map();
  try {
    const saved = JSON.parse(localStorage.getItem(groceryReceiptKey) || '[]');
    if (Array.isArray(saved)) for (const [id, receipt] of saved) {
      if (typeof id === 'string' && typeof receipt?.title === 'string' &&
          typeof receipt?.project === 'string') groceryReceipts.set(id, receipt);
    }
  } catch { /* Continue with an in-memory receipt if device storage is unavailable. */ }
  function rememberGroceryReceipt(id, receipt) {
    if (receipt) groceryReceipts.set(id, receipt);
    else groceryReceipts.delete(id);
    try { localStorage.setItem(groceryReceiptKey, JSON.stringify([...groceryReceipts])); } catch {}
  }

  function noteFromText(text, edited) {
    const body = text.match(/[\s\S]{1,20000}/g) || [];
    return { title: '', lines: body.map(text => ({ ...emptyLine(), text })), pinned: false, edited };
  }

  function copyInbox() {
    copyQueued = false;
    const saved = notesFoodActions.read('notes');
    const notes = { ...saved };
    const seen = new Map();
    const seenRemote = new Set();
    let changed = false;
    const localInbox = readCapturedInbox().filter(item => sectionId(item) === 'inbox');
    for (const [source, items] of [['ticktick', tickTickInbox], ['local', localInbox]]) {
      for (const item of items) {
        if (typeof item.title !== 'string' || !item.title.trim()) continue;
        const remoteId = source === 'ticktick' ? item.id : item.source?.id;
        if (remoteId && seenRemote.has(remoteId)) continue;
        if (remoteId) seenRemote.add(remoteId);
        const identity = remoteId ? 'ticktick:' + remoteId
          : 'local:' + (item.id || JSON.stringify([item.title, item.created]));
        const occurrence = remoteId ? 0 : (seen.get(identity) || 0);
        if (!remoteId) seen.set(identity, occurrence + 1);
        const id = 'inbox:' + JSON.stringify([identity, occurrence]);
        const due = taskDateValue(item.dueDate);
        if (Object.hasOwn(notes, id)) {
          const previous = notes[id];
          // Refresh only the imported deadline, never the user's edited note content.
          if (!previous.deleted && !previous.filed && !previous.brainBank && !previous.manualDate &&
              (source === 'ticktick' || !remoteId) &&
              !(id === active && noteEditorBusy()) &&
              (previous.inboxDue || undefined) !== due) {
            notes[id] = { ...previous, inboxDue: due, edited: Date.now() };
            changed = true;
          }
          continue;
        }
        const edited = Number(item.created) || Date.parse(item.createdTime) || 0;
        const note = noteFromText(item.title, edited);
        if (due) note.inboxDue = due;
        const descriptions = new Set([item.note, item.content, item.desc, item.description]
          .filter(value => typeof value === 'string' && value.trim()));
        for (const description of descriptions) {
          for (const paragraph of description.split(/\r?\n/)) {
            for (let offset = 0; offset < Math.max(1, paragraph.length); offset += 20000) {
              note.lines.push({ ...emptyLine(), text: paragraph.slice(offset, offset + 20000) });
            }
          }
        }
        for (const check of Array.isArray(item.items) ? item.items : []) {
          if (typeof check.title === 'string') {
            note.lines.push({ text: check.title.slice(0, 20000), style: 'check', checked: check.status === 1 || check.status === 2 });
          }
        }
        note.lines = note.lines.slice(0, 1000);
        notes[id] = note;
        changed = true;
      }
    }
    if (!changed) return;
    copyStatus.hidden = notesFoodActions.update('notes', notes, copyStatus, '');
    refreshNotes();
  }

  function queueInboxCopy() {
    if (copyQueued) return;
    copyQueued = true;
    queueMicrotask(copyInbox);
  }

  function setNoteLayout(note) {
    if (note.brainBank && !note.title?.trim()) {
      const index = note.lines.findIndex(line => line.text.trim());
      if (index >= 0) {
        const line = note.lines[index];
        const text = line.text.trimStart();
        const first = text.split(/\r?\n/, 1)[0].slice(0, 240);
        note.title = first.trim();
        if (line.style === 'text') {
          const rest = text.slice(first.length).replace(/^\r?\n/, '');
          if (rest) line.text = rest;
          else note.lines.splice(index, 1);
        }
      }
    }
    return note;
  }

  function drawBankTitle() {
    bankTitleField.hidden = false;
    element('noteDate').value = noteDueKey(draft.inboxDue) || '';
    bankTitle.value = draft.title;
  }

  function select(id, focus = false, card, preset) {
    if(notesFoodActions.closeSimpleCapture?.()===false)return;
    cancelVoice();
    voiceStatus.textContent = '';
    voiceControls.hidden = !screen.classList.contains('personalNotesView');
    if (bankDialog.open) bankDialog.close();
    for (const node of editor.querySelectorAll('[data-field-hidden]')) { node.hidden=false; node.removeAttribute('data-field-hidden'); }
    active = id;
    inlineCard = card;
    const saved = notesFoodActions.read('notes')[id];
    lastSaved = saved;
    dirty = false;
    draft = saved ? structuredClone(saved) : { title: '', lines: [emptyLine()], pinned: false, edited: 0, ...(preset?{category:preset}:{}) };
    suggestEnabled=(!saved&&(!preset||preset==='personal'||preset==='inbox'))||(!!saved&&categoryFor(id,saved)==='inbox');
    lineIndex = 0;
    setNoteLayout(draft);
    drawBankTitle();
    drawCategory();
    if (!draft.lines.length) draft.lines = [emptyLine()];
    const due = element('noteInboxDue');
    due.textContent = noteDueLabel(draft.inboxDue);
    due.hidden = !due.textContent;
    editor.hidden = Boolean(card || draft.deleted || draft.filed);
    share.hidden = true;
    closeTaskForm();
    status.textContent = saved ? 'Saved' : '';
    actionStatus.textContent = '';
    viewShopping.hidden = true;
    drawLines();
    drawList();
    if (focus) { bankTitle.focus(); editor.scrollIntoView({block:"start"}); }
  }

  function save(feedback = status) {
    drawSuggestion();
    if (!active || (!lastSaved && !draft.title.trim() && !draft.lines.some(line => line.text.trim()))) return true;
    dirty = true;
    if (draft.brainBank && !draft.title.trim()) {
      feedback.textContent = 'Brain Bank notes need a title.';
      return false;
    }
    const notes = notesFoodActions.read('notes');
    if (notes[active] !== lastSaved && JSON.stringify(notes[active]) !== JSON.stringify(lastSaved)) {
      feedback.textContent = 'This note changed on another device. Your draft is still open.';
      return false;
    }
    const note = { ...structuredClone(draft), edited: Date.now() };
    if (!notesFoodActions.update('notes', { ...notes, [active]: note }, feedback, 'Saved')) return false;
    lastSaved = note;
    dirty = false;
    drawList();
    return true;
  }

  function focusLine(index) {
    lines.children[index]?.querySelector('textarea').focus();
  }

  function insertLine() {
    if (draft.lines.length >= 1000) return;
    const index = lineIndex + 1;
    const previous = draft.lines[lineIndex];
    draft.lines.splice(index, 0, { ...emptyLine(), style: previous.style === 'check' ? 'check' : 'text' });
    drawLines();
    focusLine(index);
    save();
  }

  function drawLines() {
    for(const option of editor.querySelectorAll('[data-mode]'))
      option.setAttribute('aria-pressed',String(option.dataset.mode === (draft.lines.every(line=>line.style==='check')?'check':'text')));
    lines.replaceChildren(...draft.lines.map((line, index) => {
      const row = document.createElement('div');
      row.className = 'note-line';
      row.dataset.style = line.style;
      if (line.style === 'check') {
        const check = document.createElement('input');
        check.type = 'checkbox';
        check.checked = line.checked;
        check.setAttribute('aria-label', 'Mark checklist item ' + (index + 1) + ' complete');
        check.onchange = () => { line.checked = check.checked; save(); };
        row.append(check);
      }
      const input = document.createElement('textarea');
      input.rows = 1;
      input.maxLength = 20000;
      input.value = line.text;
      input.placeholder = index === 0 ? 'Write your note…' : 'Add text…';
      input.setAttribute('aria-label', 'Note line ' + (index + 1));
      input.onfocus = () => { lineIndex = index; };
      input.oninput = () => { line.text = input.value; sizeLine(input); save(); };
      input.onkeydown = event => {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && input.selectionStart === input.value.length) {
          event.preventDefault();
          insertLine();
        } else if (event.key === 'Backspace' && !input.value && index > 0) {
          event.preventDefault();
          draft.lines.splice(index, 1);
          drawLines();
          focusLine(index - 1);
          save();
        }
      };
      row.append(input);
      return row;
    }));
    for (const input of lines.querySelectorAll('textarea')) sizeLine(input);
  }

  function sizeLine(input) {
    input.style.height = 'auto';
    if (input.scrollHeight) input.style.height = input.scrollHeight + 2 + 'px';
  }

  function noteDueKey(value) {
    return taskDateKey(value);
  }
  function noteDueLabel(value) {
    const key = noteDueKey(value);
    return key ? 'Due ' + new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(new Date(key + 'T12:00:00')) : '';
  }
  function openInboxField(id, field) {
    if(notesFoodActions.read('notes')[id]?.simpleCapture&&notesFoodActions.openSimpleCapture)return notesFoodActions.openSimpleCapture(id);
    if (dirty && !save()) return;
    select(id);
    if(field==='all'){focusLine(0);editor.scrollIntoView({block:'start'});return;}
    const groups = {
      title: [bankTitleField],
      details: [lines, editor.querySelector('.format'), element('noteAddLine')],
      date: [element('noteDate').closest('label')],
    };
    for (const [name,nodes] of Object.entries(groups)) for (const node of nodes) {
      node.hidden = name !== field;
      if (node.hidden) node.dataset.fieldHidden='true';
    }
    const focus = field==='title'?bankTitle:field==='date'?element('noteDate'):lines.querySelector('textarea');
    focus?.focus();
    editor.scrollIntoView({block:'start'});
  }
  function drawInboxRow(row,id,note,actions=row.closest('.note-inline-card')?.querySelector('.legacy-note-shortcuts')) {
    row.className='task tinyRow inbox-note-task';
    const date=document.createElement('span');
    date.className='tiny-task-date';
    const key=noteDueKey(note.inboxDue);
    date.textContent=key?new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'numeric',month:'short'}).format(new Date(key+'T12:00:00')):'';
    const info=document.createElement('div');info.className='tinyInfo';
    const title=document.createElement('strong');title.textContent=note.title||note.lines.find(line=>line.text.trim())?.text.split('\n')[0]||'Empty note';info.append(title);
    const details=note.lines.map(line=>line.text).join('\n').trim();
    if(details&&details!==title.textContent){const small=document.createElement('small');small.textContent=details;info.append(small);}
    info.tabIndex=0;info.setAttribute('role','button');info.setAttribute('aria-label','Open and file note: '+title.textContent);
    info.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openInboxField(id,'all')}};
    row.onclick=()=>openInboxField(id,'all');
    actions?.replaceChildren();
    for(const [label,field] of [['Change date','date'],['Done','done']]){
      const button=document.createElement('button');button.type='button';button.textContent=label;
      button.onclick=()=>{
        if(field!=='done'){openInboxField(id,field);return;}
        if(dirty&&!save())return;
        const latest=notesFoodActions.read('notes')[id];
        if(!latest||latest.filed||latest.deleted)return;
        try {
          const taskId='note-task:'+id;
          if(!readCapturedInbox().some(item=>item.id===taskId))fileLocally({id:taskId,title:latest.title||title.textContent,note:noteText(latest),created:Date.now()},doneList,latest.inboxDue||undefined);
          finishFiling(id,'Marked done.',row.closest('.note-inline-card'),true);
        } catch {filedStatus.textContent='Could not mark this done. Please try again.';}
      };
      actions?.append(button);
    }
    row.replaceChildren(date,info);
  }
  function drawNotePreview(button, id, note, deleted = false) {
    if(button.classList.contains('inbox-note-task')){drawInboxRow(button,id,note);return;}
    const preview = document.createElement('span');
    preview.className = 'note-preview';
    const info = document.createElement('small');
    if (note.brainBank) {
      const displayed = setNoteLayout(structuredClone(note));
      const title = document.createElement('strong');
      title.textContent = displayed.title || 'Empty note';
      const text = document.createElement('span');
      text.textContent = noteText({ ...displayed, title: '' }).trim();
      preview.classList.add('bank-note-preview');
      preview.append(title);
      if (text.textContent) preview.append(text);
    } else preview.textContent = note.title || note.lines.find(line=>line.text.trim())?.text.split('\n')[0] || 'Empty note';
    info.textContent = deleted ? 'Restore' : '';
    button.replaceChildren(preview);
    if(screen.classList.contains('personalNotesView')&&!deleted){
      const tag=document.createElement('span');
      tag.className='note-category-label';
      tag.textContent=[categoryLabel(id,note),relatedName(note)].filter(Boolean).join(' · ');
      button.append(tag);
    }
    const dueLabel = note.writingDate&&note.simpleCapture?.destination==='writing' ? new Intl.DateTimeFormat('en-GB',{dateStyle:'medium'}).format(new Date(note.writingDate+'T12:00:00')) : noteDueLabel(note.simpleCapture?.destination==='draft'?note.simpleCapture.date:note.inboxDue);
    if (dueLabel) {
      const due = document.createElement('small');
      due.className = 'note-due';
      due.textContent = dueLabel;
      button.append(due);
    }
    if (info.textContent) button.append(info);
    if(!deleted&&!note.simpleCapture){
      const edit=document.createElement('span');edit.className='editTag';edit.textContent='Edit';button.append(edit);
    }
    if (!deleted && id === active && !editor.hidden) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  }

  function noteCard(id, note, deleted = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'note-row';
    drawNotePreview(button, id, note, deleted);
    button.onclick = () => {
      if (active !== id && dirty && !save()) return;
      if (!deleted) { if(note.simpleCapture&&notesFoodActions.openSimpleCapture){notesFoodActions.openSimpleCapture(id,undefined,{keepView:true});return;} select(id, true); return; }
      select(id);
      delete draft.deleted;
      if (save()) select(id, true);
    };
    return button;
  }

  function drawUnfiledNotes(notes, query) {
    const visible = new Set(notes.map(([id]) => id));
    for (const [id, card] of regularCards) {
      if (visible.has(id)) continue;
      card.remove();
      regularCards.delete(id);
    }
    noteList.querySelector(':scope > .note')?.remove();
    notes.forEach(([id, note], index) => {
      let card=regularCards.get(id);
      const simple=note.simpleCapture?.destination==='draft';
      if(card&&card.dataset.simpleDraft!==String(simple)){card.remove();regularCards.delete(id);card=undefined;}
      if(simple){
        if(!card){
          card=document.createElement('article');card.className='note-inline-card';card.dataset.simpleDraft='true';
          const button=document.createElement('button');button.type='button';button.className='note-row';
          button.onclick=()=>notesFoodActions.openSimpleCapture?.(id,undefined,{keepView:true});
          card.append(button);regularCards.set(id,card);
        }
        const button=card.firstElementChild;
        drawNotePreview(button,id,note);
        button.setAttribute('aria-label','Open and file note: '+(note.title||'Untitled note'));
      }else if(!card){
        card = element('unfiledNoteCard').content.firstElementChild.cloneNode(true);
        card.dataset.simpleDraft='false';
        const preview = document.createElement('div');
        drawInboxRow(preview,id,note,card.querySelector('.legacy-note-shortcuts'));
        preview.id = 'unfiled-note-' + encodeURIComponent(id);
        card.setAttribute('aria-labelledby', preview.id);
        card.prepend(preview);
        for (const button of card.querySelectorAll('[data-note-destination]')) {
          button.onclick = () => addFromNote(button, id, card);
        }
        regularCards.set(id, card);
      } else {
        drawNotePreview(card.firstElementChild, id, note);
      }
      if (noteList.children[index] !== card) noteList.insertBefore(card, noteList.children[index] || null);
    });
    if (!notes.length) {
      const empty = document.createElement('p');
      empty.className = 'note';
      empty.textContent = query ? 'No matching notes.' : 'Inbox is empty.';
      noteList.append(empty);
    }
  }

  function drawList() {
    const personal = screen.classList.contains('personalNotesView');
    const query = (personal ? personalSearch : element(screen.classList.contains('bankView')?'bankSearch':'noteSearch')).value.trim().toLowerCase();
    const all = Object.entries(notesFoodActions.read('notes')).filter(([,note])=>TinyNoteCategories.isNote(note))
      .sort(([, a], [, b]) => b.edited - a.edited);
    const searchMatch=([id,note])=>!query||[noteText(note),categoryLabel(id,note),relatedName(note)].join(' ').toLowerCase().includes(query);
    const notes = all.filter(([id, note]) => !note.deleted && !note.filed && searchMatch([id,note]));
    const deleted = all.filter(([, note]) => note.deleted && !note.filed);
    const inboxNotes=notes.filter(([id,note])=>TinyNoteCategories.isInbox(id,note));
    const reviewActive=reviewMode && !screen.classList.contains('bankView') && !personal;
    reviewStart.hidden=reviewActive;
    reviewSkip.hidden=reviewEnd.hidden=!reviewActive;
    if(reviewActive){
      const available=TinyRules.dueOrder(inboxNotes.filter(([id])=>!reviewSkipped.has(id)),noteDueKey);
      if(!available.some(([id])=>id===reviewCurrent))reviewCurrent=available[0]?.[0];
      reviewSkip.disabled=!reviewCurrent;
      reviewStatus.textContent=available.length ? available.length+' to review in this pass. Start with one; dated items come first.' :
        'Review finished for now. Skipped items are still in your Inbox.';
      drawUnfiledNotes(available.filter(([id])=>id===reviewCurrent),query);
      if(!available.length && inboxNotes.length)noteList.querySelector(':scope > .note').textContent='No more items in this pass.';
    }else{
      reviewStatus.textContent='';
      drawUnfiledNotes(inboxNotes,query);
    }
    const filterGroup=TinyNoteCategories.group(noteView);
    filterRow.hidden=!personal||!filterGroup;
    if(personal&&filterGroup)fillSelect(recordFilter,filterGroup,recordFilter.value,'',true);
    const relatedFilter=personal&&filterGroup?recordFilter.value:'';
    const myNotes=notes.filter(([id,note])=>TinyNoteCategories.matches(id,note,noteView,relatedFilter));
    personalList.replaceChildren(...myNotes.map(([id,note])=>noteCard(id,note)));
    if(!myNotes.length){
      const empty=document.createElement('p');empty.className='note';empty.textContent=query?'No matching notes.':'No notes here yet.';
      personalList.append(empty);
    }
    const filed=personal?all.filter(([id,n])=>n.filed&&TinyNoteCategories.matches(id,n,noteView,relatedFilter)&&searchMatch([id,n])):[];
    element('filedNotesLibrary').hidden=!filed.length;
    element('filedNotesList').replaceChildren(...filed.map(([id,n])=>{
      const details=document.createElement('details'),summary=document.createElement('summary'),body=document.createElement('p');
      details.dataset.filedNoteId=id;
      summary.textContent=n.title||n.lines.find(line=>line.text.trim())?.text.split('\n')[0]||'Filed note';
      if(n.simpleCapture&&['personal-task','work-task','recipe','groceries'].includes(n.simpleCapture.destination)){
        const button=document.createElement('button');button.type='button';button.className='note-row';
        button.textContent=summary.textContent;button.onclick=()=>notesFoodActions.openSimpleCapture?.(id);
        details.append(button,body);body.hidden=true;return button;
      }
      body.textContent=noteText(n);details.append(summary,body);return details;
    }));
    const bankNotes = notes.filter(([, note]) => note.brainBank === true);
    const bankList = element('brainBankList');
    bankList.replaceChildren(...bankNotes.map(([id, note]) => noteCard(id, note)));
    const parked=element('parked');
    parked.replaceChildren();
    for(const entry of readCapturedInbox().filter(e=>sectionId(e)==='backburner' && [e.title,e.note,e.content].join(' ').toLowerCase().includes(query))){
      const card=renderLocalTask(entry,parked);
      formatTaskRow(card,{localItem:entry,dueDate:entry.dueDate},false);
      parked.append(card);
    }
    if (!bankNotes.length && !parked.children.length) {
      const empty = document.createElement('p');
      empty.className = 'note';
      empty.textContent = query ? 'No matching Brain Bank notes.' : 'Notes you add to Brain Bank will appear here.';
      bankList.append(empty);
    }
    bankButton.textContent = draft?.brainBank ? 'Remove from Brain Bank' : 'Add to Brain Bank';
    element('recentlyDeletedNotes').hidden = !deleted.length;
    element('noteDeletedList').replaceChildren(...deleted.map(([id, note]) => noteCard(id, note, true)));
  }

  function noteText(note) {
    if(note.simpleCapture){
      const recipe=note.simpleCapture.recipe||note.simpleCapture.recipeDraft;
      return (recipe?[recipe.title,recipe.ingredients]:[]).concat(note.lines.map(line=>line.text)).filter(Boolean).join('\n');
    }
    return [note.title, ...note.lines.map(line =>
      line.style === 'check' ? (line.checked ? '✓ ' : '☐ ') + line.text : line.text)].filter(Boolean).join('\n');
  }

  let legacyReturnScreen;
  function clearEditor() {
    legacyReturnScreen=undefined;
    cancelVoice();
    voiceControls.hidden = true;
    if (bankDialog.open) bankDialog.close();
    active = undefined;
    inlineCard = undefined;
    draft = undefined;
    lastSaved = undefined;
    dirty = false;
    editor.hidden = true;
    share.hidden = true;
    closeTaskForm();
  }

  function noteEditorBusy() {
    return dirty || Boolean(voiceSession) || !taskForm.hidden || bankDialog.open || filingNotes.size > 0;
  }

  function refreshNotes() {
    if (active && draft) {
      const saved = notesFoodActions.read('notes')[active];
      // A new note/quick-add draft is intentionally absent from storage until the first save.
      // Refreshing TickTick or syncing another note must not close that draft.
      if (!saved && !lastSaved) {
        drawList();
        return;
      }
      const changed = JSON.stringify(saved) !== JSON.stringify(lastSaved);
      if (changed && noteEditorBusy()) {
        status.textContent = 'This note changed on another device. Your draft has been kept.';
        return;
      }
      if (!saved || saved.filed || saved.deleted) clearEditor();
      else if (changed) {
        // A note filed to Brain Bank elsewhere no longer has a regular Inbox card.
        select(active, false, saved.brainBank ? undefined : inlineCard);
      }
    }
    drawList();
  }

  function resumeAtNote(card, keepPlace = false) {
    const next = card.nextElementSibling;
    const nearby = next || card.previousElementSibling;
    const holdPosition = screen.classList.contains('active') && (keepPlace || card.contains(document.activeElement));
    const top = Math.max(12, card.getBoundingClientRect().top);
    return () => {
      // Keep confirmation in its own status region, never in another note's card.
      if (!holdPosition) return;
      if (next?.isConnected) window.scrollBy(0, next.getBoundingClientRect().top - top);
      (nearby?.querySelector('.note-row,.tinyInfo[role="button"]') || element('noteSearch'))
        .focus({ preventScroll: true });
    };
  }

  function finishFiling(id, message, card, keepPlace = false) {
    const notes = notesFoodActions.read('notes');
    const note = notes[id];
    const feedback = card?.querySelector('.note-inline-feedback .note') || actionStatus;
    if (!note || !notesFoodActions.update('notes', { ...notes, [id]: { ...note, filed: true, edited: Date.now() } }, feedback, '') ||
        notesFoodActions.read('notes')[id]?.filed !== true) {
      feedback.textContent = message + ' The note is still in Inbox because it couldn’t be updated.';
      return false;
    }
    const resume = card?.isConnected ? resumeAtNote(card, keepPlace) : null;
    const wasOpen = active === id;
    if (wasOpen) clearEditor();
    drawList();
    filedStatus.textContent = message;
    if (resume) resume();
    else if (wasOpen && screen.classList.contains('active')) element('noteSearch').focus({ preventScroll: true });
    return true;
  }

  element('noteSearch').oninput = drawList;
  bankTitle.oninput = () => { draft.title = bankTitle.value; save(); };
  element('noteAddLine').onclick = insertLine;
  element('noteTrash').onclick = () => {
    if (lastSaved) {
      draft.deleted = Date.now();
      if (!save()) { delete draft.deleted; return; }
    }
    clearEditor();
    element('noteSearch').focus();
  };
  for (const button of screen.querySelectorAll('[data-note-format]')) {
    button.onclick = () => {
      const line = draft.lines[lineIndex];
      line.style = line.style === button.dataset.noteFormat ? 'text' : button.dataset.noteFormat;
      if (line.style !== 'check') line.checked = false;
      save();
      drawLines();
      focusLine(lineIndex);
    };
  }

  function closeTaskForm() {
    taskForm.hidden = true;
    taskSchedule.open = false;
    taskOrigin?.setAttribute('aria-expanded', 'false');
    taskForm.reset();
    taskOrigin = undefined;
    delete taskForm.dataset.workTask;
  }

  taskDate.onchange = () => { if (taskSchedule.open) showTaskDiary(taskDate.value || todayKey()); };
  taskSchedule.ontoggle = () => {
    if (taskSchedule.open && !taskForm.hidden) showTaskDiary(taskDate.value || todayKey());
  };

  function openTaskForm(button, name) {
    closeTaskForm();
    if (inlineCard) inlineCard.querySelector('.note-inline-task').append(taskForm);
    else editor.querySelector('[data-note-destination="work-undated"]').after(taskForm);
    taskOrigin = button;
    button.setAttribute('aria-expanded', 'true');
    const work = button.dataset.noteDestination === 'work-undated';
    taskForm.toggleAttribute('data-work-task', work);
    element('noteTaskHeading').textContent = work ? 'Add a Work task' : 'Add a Personal task';
    taskTitle.value = name;
    taskDate.value = noteDueKey(draft.inboxDue);
    actionStatus.textContent = '';
    taskForm.hidden = false;
    const picker = dateChoices('Choose a day', day => {
      taskDate.value = day;
      showTaskDiary(day);
    });
    element('noteTaskDiaryControls').replaceChildren(picker);
    taskSchedule.open = false;
    taskTitle.focus();
    taskTitle.select();
  }

  taskForm.onsubmit = event => {
    event.preventDefault();
    const name = taskTitle.value.trim();
    if (!name || !taskOrigin) { taskTitle.focus(); return; }
    if (filingNotes.has(active)) return;
    if (dirty && !save()) return;
    const id = active;
    const latest = notesFoodActions.read('notes')[id];
    if ((latest && (latest.filed || latest.deleted)) || JSON.stringify(latest) !== JSON.stringify(lastSaved)) {
      status.textContent = 'This note changed. Your task draft has been kept; reopen the note before filing.';
      if (inlineCard) inlineCard.querySelector('.note-inline-feedback .note').textContent = status.textContent;
      return;
    }
    const card = inlineCard;
    const feedback = card?.querySelector('.note-inline-feedback .note') || actionStatus;
    const due = taskDate.value;
    const undated = taskOrigin.dataset.noteDestination;
    const dated = undated === 'work-undated' ? 'work-dated' : 'home-dated';
    const target = taskLists.find(list => list.id === (due ? dated : undated));
    try {
      const taskId = 'note-task:' + id;
      if (!readCapturedInbox().some(item => item.id === taskId)) {
        fileLocally({ id: taskId, title: name, note: noteText(draft).trim(), created: Date.now() }, target, due || undefined);
      }
      const message = 'Added “' + name + '” to ' + target.name + '.';
      if (notesFoodActions.read('notes')[id]) {
        finishFiling(id, message, card, true);
      } else {
        clearEditor();
        filedStatus.textContent = message;
        element('simpleNewNote').focus();
      }
    } catch {
      feedback.textContent = 'Could not save your task. Try again.';
    }
  };

  for (const button of document.querySelectorAll('[data-cabinet-new]')) {
    button.addEventListener('click', () => notesFoodActions.openSimpleCapture?.(undefined,button.dataset.cabinetNew));
  }

  element('noteTaskCancel').onclick = () => {
    const origin = taskOrigin;
    closeTaskForm();
    origin?.focus({ preventScroll: true });
  };

  newBankTitle.oninput = () => { bankSaveStatus.textContent = ''; };
  element('cancelAddToBank').onclick = () => bankDialog.close();
  bankForm.onsubmit = event => {
    event.preventDefault();
    const title = newBankTitle.value.trim();
    if (!title) {
      bankSaveStatus.textContent = 'Enter a title.';
      newBankTitle.focus();
      return;
    }
    if (!active || draft.brainBank) return;
    const previous = draft;
    const wasDirty = dirty;
    const card = inlineCard;
    const resume = card?.isConnected ? resumeAtNote(card, true) : null;
    draft = { ...draft, title, brainBank: true };
    if (!save(bankSaveStatus)) {
      draft = previous;
      dirty = wasDirty;
      return;
    }
    if (notesFoodActions.read('notes')[active]?.brainBank !== true) {
      bankSaveStatus.textContent = 'Could not confirm the Brain Bank save. Your note is still available.';
      return;
    }
    bankDialog.close();
    const message = 'Added “' + title + '” to Brain Bank.';
    if (card) {
      clearEditor();
      drawList();
      filedStatus.textContent = message;
      if (resume) resume();
      return;
    }
    drawBankTitle();
    status.textContent = 'Saved';
    bankTitle.focus();
    actionStatus.textContent = message;
  };

  async function addFromNote(button, id = active, card) {
    const destination = button.dataset.noteDestination;
    if (!id || filingNotes.has(id)) return;
    const previousGrocery = groceryReceipts.get(id);
    if (previousGrocery && destination !== 'groceries') {
      const feedback = card?.querySelector('.note-inline-feedback .note') || actionStatus;
      feedback.textContent = 'Already saved to Groceries. Finish filing there before choosing another destination.';
      return;
    }
    // A card can become stale when another device updates the same note.
    if (card) {
      const current = notesFoodActions.read('notes')[id];
      if (!current || current.deleted || current.filed || current.brainBank) {
        refreshNotes();
        return;
      }
    }
    filedStatus.textContent = '';
    if (card && (id !== active || card !== inlineCard)) {
      if (dirty && !save()) return;
      const top = card.getBoundingClientRect().top;
      select(id, false, card);
      window.scrollBy(0, card.getBoundingClientRect().top - top);
    }
    const feedback = card?.querySelector('.note-inline-feedback .note') || actionStatus;
    feedback.textContent = '';
    viewShopping.hidden = true;
    const linesWithText = draft.lines.filter(line => line.text.trim());
    const fullText = noteText(draft).trim();
    if (!fullText) { feedback.textContent = 'Write something in the note first.'; return; }
    if (destination === 'brain-bank') {
      if (!draft.brainBank) {
        bankForm.reset();
        bankSaveStatus.textContent = '';
        actionStatus.textContent = '';
        bankDialog.showModal();
        return;
      }
      const previous = structuredClone(draft);
      draft.brainBank = false;
      setNoteLayout(draft);
      if (!draft.lines.length) draft.lines = [emptyLine()];
      if (!save()) {
        draft = previous;
        return;
      }
      lineIndex = 0;
      drawBankTitle();
      drawLines();
      actionStatus.textContent = 'Removed from Brain Bank.';
      return;
    }
    if (dirty && !save()) return;
    const name = (draft.title.trim() || linesWithText[0]?.text.trim() || '').split(/\r?\n/, 1)[0].slice(0, 4000);
    const grocery = (linesWithText.find(line => line.style === 'check' && !line.checked)?.text.trim() || name).slice(0, 4000);
    if(destination==='waiting-for'){
      if(!TinyNoteCategories.isInbox(id,draft)){feedback.textContent='Choose an unfiled Thought or Brain dump item.';return;}
      if(!lastSaved&&!save(feedback))return;
      if(notesFoodActions.openWaitingFromNote(id,noteDueKey(draft.inboxDue)||''))clearEditor();
      else feedback.textContent='Finish the open Waiting for draft first. Your Thought is still in Inbox.';
      return;
    }
    if (destination === 'home-tasks' || destination === 'work-undated') {
      share.hidden = true;
      if (taskOrigin === button) closeTaskForm();
      else openTaskForm(button, name);
      return;
    }
    if (destination === 'share') {
      closeTaskForm();
      shareOrigin = button;
      (card || editor).append(share);
      share.hidden = false;
      shareStatus.textContent = '';
      element('closeNoteShare').focus();
      return;
    }
    if (destination === 'recipes') { notesFoodActions.recipe({ ...draft, title: name }, id); return; }
    filingNotes.add(id);
    button.disabled = true;
    try {
      if (destination === 'groceries') {
        let receipt = groceryReceipts.get(id);
        if (!receipt) {
          const project = tickTickGroceries.projectId;
          if (!project) throw new Error('Connect TickTick and make sure it has a list named Groceries.');
          await changeTickTickTask({ action: 'create', destination: project, title: grocery });
          receipt = { title: grocery, project };
          rememberGroceryReceipt(id, receipt);
        }
        if (receipt.title !== grocery) {
          throw new Error('“' + receipt.title + '” was already saved to Groceries. The note text has since changed. Keep the note and check Groceries before filing.');
        }
        if (finishFiling(id, 'Added “' + receipt.title + '” to Groceries.', card)) {
          rememberGroceryReceipt(id, null);
        }
        loadTickTick();
      } else if (destination === 'other') {
        const { week, label, alreadyPresent } = notesFoodActions.addOtherShopping(name);
        if (finishFiling(id, (alreadyPresent ? 'Already on' : 'Added to') + ' House shopping for ' + label + '.', card) && !card) {
          viewShopping.onclick = () => notesFoodActions.openOtherShopping(week);
          viewShopping.hidden = false;
        }
      } else {
        const target = hqLists.find(list => list.id === destination);
        const taskId = 'note-backburner:' + id;
        if (!readCapturedInbox().some(item => item.id === taskId)) {
          fileLocally({ id: taskId, title: name, note: fullText, created: Date.now() }, target);
        }
        finishFiling(id, 'Added “' + name + '” to ' + target.name + '.', card);
      }
    } catch (error) {
      feedback.textContent = error.message || 'Could not add that item.';
    } finally {
      filingNotes.delete(id);
      button.disabled = false;
    }
  }

  for (const button of editor.querySelectorAll('[data-note-destination]')) {
    button.onclick = () => addFromNote(button);
  }

  function openNotes(bank, personal=false, view='all'){
    if(notesFoodActions.closeSimpleCapture?.()===false)return false;
    if(dirty&&!save())return false;
    clearEditor();
    reviewMode=false;reviewCurrent=undefined;reviewSkipped.clear();screen.classList.remove('inboxReview');
    noteView=personal?view:'all';
    screen.classList.toggle('bankView',bank);
    screen.classList.toggle('personalNotesView',personal);
    screen.dataset.activeNoteView=bank?'bank':personal?noteView:'inbox';
    personalNotes.hidden=!personal;
    element('newVoiceNote').hidden=personal&&noteView==='writing';
    const title=bank?'Brain Bank':personal?(noteView==='all'?'Notes':TinyNoteCategories.labels[noteView]):'Inbox';
    screen.querySelector('h2 span').textContent=title;
    element('personalNotesTitle').textContent=noteView==='all'?'All notes':title;
    element('splitBrainDump').hidden=!(personal&&noteView==='brain-dump');
    element('noteSearch').value=element('bankSearch').value=personalSearch.value='';
    recordFilter.replaceChildren();
    filedStatus.textContent='';
    show('wishlist');
    refreshTinyTabs();
    drawList();
    window.scrollTo(0,0);
    return true;
  }
  notesFoodActions.prepareSimpleCapture=keepView=>{
    if(!keepView||!screen.classList.contains('active'))return openNotes(false,true,'all');
    // Open within the current Inbox review or Notes category. Keep the pass,
    // filter and search intact instead of sending Kathy back to All notes.
    if(notesFoodActions.closeSimpleCapture?.()===false)return false;
    if(dirty&&!save())return false;
    clearEditor();drawList();return true;
  };
  notesFoodActions.redrawSimpleNotes=drawList;
  // Existing personal logs and writing use the same library and IDs.
  notesFoodActions.openPersonalDraft=title=>{
    const category=String(title).startsWith('Writing ·')?'writing':'personal';
    if(!openNotes(false,true,category==='writing'?'writing':'all'))return false;
    select('personal-note:'+crypto.randomUUID(),false,undefined,category);
    draft.title=String(title).slice(0,240);
    drawBankTitle();focusLine(0);editor.scrollIntoView({block:'start'});
    return true;
  };
  notesFoodActions.openLinkedDraft=(group,id)=>{
    const destination=group==='clients'?'client-note':group==='contractors'?'contractor-note':group==='properties'?'reference':null;
    const record=notesFoodActions.read('crm')[group]?.[id];
    if(!destination||!record)return false;
    return notesFoodActions.openSimpleCapture?.(undefined,destination,{relatedId:id,returnScreen:group,accountLink:{group,id},...(group==='properties'?{scope:'work'}:{})})??false;
  };
  notesFoodActions.addPersonalRecord=(title,text,feedback)=>{
    const id='personal-note:'+crypto.randomUUID();
    const note={...noteFromText(String(text).slice(0,20000),Date.now()),title:String(title).slice(0,240),category:String(title).startsWith('Writing ·')?'writing':'personal'};
    return notesFoodActions.update('notes',{...notesFoodActions.read('notes'),[id]:note},feedback,'Saved to Notes.');
  };
  notesFoodActions.startReview=reviewInbox;
  notesFoodActions.openFiledNote=id=>{
    const note=notesFoodActions.read('notes')[id];
    if(note?.simpleCapture&&!note.deleted&&['personal-task','work-task','recipe','groceries'].includes(note.simpleCapture.destination)&&notesFoodActions.openSimpleCapture)return notesFoodActions.openSimpleCapture(id);
    if(!note||note.deleted||!note.filed||!TinyNoteCategories.isNote(note)||!openNotes(false,true,'all'))return false;
    const row=[...element('filedNotesList').querySelectorAll('[data-filed-note-id]')].find(node=>node.dataset.filedNoteId===id);
    if(!row)return false;
    element('filedNotesLibrary').open=true;row.open=true;
    row.scrollIntoView({block:'center'});row.querySelector('summary').focus({preventScroll:true});
    return true;
  };
  notesFoodActions.openFoundNote=id=>{
    const note=notesFoodActions.read('notes')[id];
    if(note?.simpleCapture&&!note.deleted&&notesFoodActions.openSimpleCapture)return notesFoodActions.openSimpleCapture(id);
    const origin=document.querySelector('.screen.active')?.id;
    if(note&&!note.deleted&&!note.filed&&openNotes(!!note.brainBank,!note.brainBank)){
      select(id,true);legacyReturnScreen=origin;
    }
  };
  element('bankSearch').oninput=drawList;
  personalSearch.oninput=drawList;
  document.querySelectorAll('[data-note-view]').forEach(button=>button.onclick=()=>button.dataset.noteView==='bank'?openNotes(true):openNotes(false,true,button.dataset.noteView));
  voiceStart.onclick=beginVoice;
  document.addEventListener('tiny-field-voice-start',cancelVoice);
  document.addEventListener('screen-shown',event=>{
    if(event.target.id!=='wishlist'&&voiceSession)cancelVoice();
  },true);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&voiceSession)cancelVoice();
  });
  window.addEventListener('pagehide',cancelVoice);
  document.querySelectorAll('[data-bank]').forEach(b=>b.onclick=()=>openNotes(true));
  document.querySelector('[data-screen="wishlist"]').onclick=()=>openNotes(false);

  element('noteDate').onchange=e=>{
    draft.manualDate=true;
    draft.inboxDue=e.target.value||'';
    save();
  };
  for(const button of editor.querySelectorAll('[data-mode]')){
    button.onclick=()=>{
      draft.lines.forEach(line=>line.style=button.dataset.mode);
      drawLines();save();
    };
  }
  element('saveClose').onclick=()=>{
    if(!draft.title.trim()&&!draft.lines.some(line=>line.text.trim())){status.textContent='Enter a title or note.';return}
    if(!save())return;
    const origin=legacyReturnScreen;
    const bank=screen.classList.contains('bankView') && draft.brainBank;
    const personal=screen.classList.contains('personalNotesView');
    const destination=personal&&noteView!=='all'&&categoryFor(active,draft)!==noteView?categoryFor(active,draft):noteView;
    openNotes(bank,personal,destination==='inbox'?'all':destination);
    if(origin&&origin!=='wishlist')show(origin);
    const notice=element('savedNotice');
    notice.textContent='✓ Changes saved';
    clearTimeout(notice.timer);
    notice.timer=setTimeout(()=>notice.textContent='',2600);
  };
  document.addEventListener('kathy-local-inbox',drawList);
  screen.addEventListener('screen-shown',drawList);

  // Independent synced note records, excluded from the Inbox and Brain Bank.
  const queryForm = element('monthEndQueryForm');
  const queryInput = element('monthEndQueryInput');
  const queryStatus = element('monthEndQueryStatus');
  const queryList = element('monthEndQueryList');
  const querySave = element('monthEndQuerySave');
  const queryCancel = element('monthEndQueryCancel');
  let editingQuery;
  function resetQueryForm() {
    editingQuery = undefined;
    queryForm.reset();
    querySave.textContent = 'Add';
    queryCancel.hidden = true;
  }
  queryCancel.onclick = () => { resetQueryForm(); queryStatus.textContent = ''; };
  function renderMonthQueries() {
    const queries = Object.entries(notesFoodActions.read('notes')).filter(([, note]) => note.monthEndQuery && !note.deleted)
      .sort(([, a], [, b]) => (a.queryCreated || a.edited) - (b.queryCreated || b.edited));
    queryList.replaceChildren(...queries.map(([id, note]) => {
      const li = document.createElement('li');
      const words = document.createElement('span');
      words.textContent = note.lines.map(line => line.text).join('\n');
      const edit = document.createElement('button');
      edit.type = 'button'; edit.className = 'hq-query-action'; edit.textContent = 'Edit';
      edit.setAttribute('aria-label', 'Edit ' + words.textContent);
      edit.onclick = () => {
        if (queryInput.value.trim() && (!editingQuery || editingQuery.id !== id) &&
            !window.confirm('Replace the unsaved query text?')) return;
        editingQuery = { id, original: JSON.stringify(note) };
        queryInput.value = words.textContent;
        querySave.textContent = 'Save';
        queryCancel.hidden = false;
        queryInput.focus();
      };
      const remove = document.createElement('button');
      remove.type = 'button'; remove.className = 'hq-query-action'; remove.textContent = 'Remove';
      remove.setAttribute('aria-label', 'Remove ' + words.textContent);
      remove.onclick = () => {
        const notes = notesFoodActions.read('notes');
        if (JSON.stringify(notes[id]) !== JSON.stringify(note)) {
          queryStatus.textContent = 'This query changed. Review it and try again.';
          renderMonthQueries();
          return;
        }
        if (!window.confirm('Remove this month end query?')) return;
        if (notesFoodActions.update('notes', { ...notes, [id]: { ...note, deleted: Date.now(), edited: Date.now() } }, queryStatus, 'Query removed.')) {
          if (editingQuery?.id === id) resetQueryForm();
          renderMonthQueries();
        }
      };
      li.append(words, edit, remove);
      return li;
    }));
    if (!queries.length) {
      const empty = document.createElement('li'); empty.className = 'note'; empty.textContent = 'No month end queries yet.';
      queryList.append(empty);
    }
  }
  queryForm.onsubmit = event => {
    event.preventDefault();
    const text = queryInput.value.trim();
    if (!text) return;
    const notes = notesFoodActions.read('notes');
    const id = editingQuery?.id || crypto.randomUUID();
    if (editingQuery && JSON.stringify(notes[id]) !== editingQuery.original) {
      queryStatus.textContent = 'This query changed on another device. Your draft is still here. Cancel and reopen it.';
      return;
    }
    const note = { ...notes[id], title: '', lines: [{ ...emptyLine(), text }], pinned: false, monthEndQuery: true, queryCreated: notes[id]?.queryCreated || Date.now(), edited: Date.now() };
    if (!notesFoodActions.update('notes', { ...notes, [id]: note }, queryStatus, 'Query saved.')) return;
    resetQueryForm();
    renderMonthQueries();
    queryInput.focus();
  };
  document.addEventListener('kathy-sync-applied', renderMonthQueries);
  element('month-end').addEventListener('screen-shown', renderMonthQueries);
  renderMonthQueries();

  function savedNumbers() {
    try { return JSON.parse(localStorage.getItem(numbersKey) || '{}'); } catch { return {}; }
  }
  element('noteSaveNumbers').onclick = () => {
    const nums = { mick: element('noteMickNumber').value, self: element('noteSelfNumber').value };
    for (const key of Object.keys(nums)) {
      nums[key] = nums[key].replace(/[+ ().-]/g, '');
      if (nums[key] && !/^[1-9]\d{6,14}$/.test(nums[key])) {
        shareStatus.textContent = 'Enter a full phone number including the country code.';
        return;
      }
    }
    localStorage.setItem(numbersKey, JSON.stringify(nums));
    shareStatus.textContent = 'Shortcuts saved on this device.';
  };
  element('closeNoteShare').onclick = () => {
    share.hidden = true;
    shareOrigin?.focus({ preventScroll: true });
  };
  for (const button of share.querySelectorAll('[data-note-share]')) {
    button.onclick = async () => {
      const destination = button.dataset.noteShare;
      const text = noteText(draft);
      if (destination === 'copy') {
        try {
          await navigator.clipboard.writeText(text);
          shareStatus.textContent = 'Note copied.';
        } catch { shareStatus.textContent = 'Could not copy this note.'; }
        return;
      }
      const nums = savedNumbers();
      const number = destination === 'anyone' ? '' : nums[destination];
      if (destination !== 'anyone' && !number) {
        const settings = element('noteShareSettings');
        element('noteMickNumber').value = nums.mick || '';
        element('noteSelfNumber').value = nums.self || '';
        settings.open = true;
        element(destination === 'mick' ? 'noteMickNumber' : 'noteSelfNumber').focus();
        return;
      }
      const url = new URL('https://wa.me/' + number);
      url.searchParams.set('text', text);
      window.open(url.href, '_blank', 'noopener,noreferrer');
    };
  }
  screen.addEventListener('screen-shown', () => {
    refreshNotes();
    for (const input of lines.querySelectorAll('textarea')) sizeLine(input);
  });
  document.addEventListener('kathy-sync-apply', event => {
    if (event.detail.food && noteEditorBusy()) event.preventDefault();
  });
  document.addEventListener('kathy-sync-applied', refreshNotes);
  document.addEventListener('kathy-local-inbox', queueInboxCopy);
  document.addEventListener('kathy-ticktick-inbox', queueInboxCopy);
  screen.addEventListener('screen-shown', queueInboxCopy);
  queueInboxCopy();
})();

