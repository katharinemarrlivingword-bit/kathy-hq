(() => {
  const foodKey = 'kathy_food_planning_v1';
  const inboxKey = 'kathy_local_inbox';
  const format = 'kathy-hq-backup';
  const fields = ['weeks', 'recipes', 'cupboard', 'shopping', 'shoppingInboxMoves', 'groceryChecks', 'notes', 'crm'];
  const listKeys = /^\d{4}-\d{2}-\d{2}\/(?:monday|thursday|other|work)$/;
  const weekKey = /^\d{4}-\d{2}-\d{2}$/;
  const validWeek = value => weekKey.test(value) && dateKey(value + 'T12:00:00') === value;
  const element = id => document.getElementById(id);
  const status = element('backupStatus');
  const preview = element('backupPreview');
  const restore = element('backupRestore');
  const input = element('backupFile');
  let pending;
  let previewRequest = 0;

  const record = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
  const text = value => typeof value === 'string';
  const saturdayValid = value => value === undefined || (Array.isArray(value) && value.length<=100 && new Set(value.map(m=>m?.recipeId)).size===value.length && value.every(m=>record(m)&&text(m.recipeId)&&text(m.title)&&m.title.length<=240&&Array.isArray(m.ingredients)&&m.ingredients.length<=100&&m.ingredients.every(x=>record(x)&&text(x.line)&&x.line.length<=12000&&typeof x.inKitchen==='boolean'&&typeof x.bought==='boolean')));
  const optionalText = value => value == null || text(value);
  const entries = (value, check) => record(value) && Object.entries(value).every(([key, item]) => check(key, item));
  const optionalEntries = (value, check) => value === undefined || entries(value, check);

  function safeShape(root) {
    const stack = [root];
    while (stack.length) {
      const current = stack.pop();
      if (current === null || typeof current !== 'object') continue;
      for (const [key, value] of Object.entries(current)) {
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') return false;
        stack.push(value);
      }
    }
    return true;
  }

  function validFood(food) {
    return record(food) && optionalText(food.cupboard) &&
      (food.recipes === undefined || (Array.isArray(food.recipes) && food.recipes.every(recipe =>
        record(recipe) && text(recipe.title) && optionalText(recipe.id) &&
        ['restaurant', 'location', 'source', 'photo', 'method'].every(field => optionalText(recipe[field])) &&
        (optionalText(recipe.ingredients) || (Array.isArray(recipe.ingredients) && recipe.ingredients.every(text)))))) &&
      optionalEntries(food.weeks, (week, plan) => validWeek(week) && record(plan) && saturdayValid(plan.saturdayMeals) &&
        (plan.portions == null || ((text(plan.portions) || typeof plan.portions === 'number') && +plan.portions >= 1 && +plan.portions <= 99)) &&
        entries(plan.days, (day, slots) => /^[0-6]$/.test(day) && entries(slots, (slot, meal) =>
          (slot === 'brunch' || slot === 'dinner') && (meal === null || (record(meal) &&
            ['name', 'where', 'recipeId'].every(field => optionalText(meal[field]))))))) &&
      optionalEntries(food.shopping, (key, value) => listKeys.test(key) && validWeek(key.split('/')[0]) && text(value)) &&
      optionalEntries(food.shoppingInboxMoves, (_, value) => text(value) && listKeys.test(value) && validWeek(value.split('/')[0])) &&
      optionalEntries(food.groceryChecks, (week, checks) => validWeek(week) && entries(checks, (_, amount) =>
        typeof amount === 'number' && Number.isFinite(amount) && amount > 0)) &&
      optionalEntries(food.notes, (_, note) => record(note) && text(note.title) && note.title.length <= 240 &&
        Array.isArray(note.lines) && note.lines.length <= 1000 && note.lines.every(line => record(line) && text(line.text) &&
          line.text.length <= 20000 && ['text', 'heading', 'check'].includes(line.style) && typeof line.checked === 'boolean') &&
        typeof note.pinned === 'boolean' && Number.isFinite(note.edited) && (note.deleted == null || Number.isFinite(note.deleted))) &&
      optionalEntries(food.crm, (group, records) => ['clients', 'properties', 'contractors'].includes(group) &&
        entries(records, (_, entry) => record(entry) && text(entry.name) && entry.name.length <= 1000 &&
          record(entry.fields) && Object.values(entry.fields).every(value => text(value) || typeof value === 'boolean' || Number.isFinite(value))));
  }

  function validInbox(items) {
    return Array.isArray(items) && items.every(item => record(item) && text(item.title) &&
      ['id', 'section', 'dueDate'].every(field => optionalText(item[field])) &&
      (item.source == null || (record(item.source) && text(item.source.id) && text(item.source.projectId))));
  }

  function readSnapshot() {
    const foodRaw = localStorage.getItem(foodKey);
    const inboxRaw = localStorage.getItem(inboxKey);
    const food = JSON.parse(foodRaw || '{}');
    const inbox = JSON.parse(inboxRaw || '[]');
    if (!safeShape(food) || !record(food) || !safeShape(inbox) || !validInbox(inbox)) throw new Error('Unreadable saved data.');
    return { foodRaw, inboxRaw, food, inbox };
  }

  function backupFood(food) {
    return Object.fromEntries(fields.filter(field => Object.hasOwn(food, field)).map(field => [field, food[field]]));
  }

  function mergeUnique(current, added, identity) {
    const seen = new Set(current.map(identity));
    return current.concat(added.filter(item => {
      const key = identity(item);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }));
  }

  function mergeLines(current, added) {
    if (!current) return added || '';
    const existing = current.split(/\r?\n/);
    const lines = mergeUnique(existing, (added || '').split(/\r?\n/).filter(Boolean), line => line.trim());
    return lines.length === existing.length ? current : current + (current.endsWith('\n') ? '' : '\n') + lines.slice(existing.length).join('\n');
  }

  function mergedData(snapshot, backup) {
    const food = { ...snapshot.food };
    const incoming = backup.food;
    const counts = { 'Thoughts and local tasks': 0, 'Saved recipes': 0, 'Meal slots': 0, 'Shopping lists': 0, 'Cupboard staples': 0, 'Grocery checkmarks': 0, 'Notes and month end queries': 0, 'CRM records': 0 };
    const inbox = mergeUnique(snapshot.inbox, backup.inbox, item => item.source ? 'ticktick:' + item.source.id
      : item.id || JSON.stringify([item.title, item.created]));
    counts['Thoughts and local tasks'] = inbox.length - snapshot.inbox.length;
    if (incoming.recipes?.length) {
      food.recipes = mergeUnique(food.recipes || [], incoming.recipes, recipe => recipe.id || recipe.title.trim().toLowerCase());
      counts['Saved recipes'] = food.recipes.length - (snapshot.food.recipes?.length || 0);
    }
    if (Object.keys(incoming.weeks || {}).length) {
      food.weeks = { ...food.weeks };
      for (const [week, plan] of Object.entries(incoming.weeks)) {
        const existing = food.weeks[week];
        const days = { ...existing?.days };
        for (const [day, slots] of Object.entries(plan.days)) {
          days[day] = { ...days[day] };
          for (const [slot, meal] of Object.entries(slots)) {
            if (Object.hasOwn(days[day], slot)) continue;
            days[day][slot] = meal;
            counts['Meal slots']++;
          }
        }
        const saturdayMeals=mergeUnique(existing?.saturdayMeals||[],plan.saturdayMeals||[],meal=>meal.recipeId);
        food.weeks[week] = { ...plan, ...existing, days, ...(saturdayMeals.length?{saturdayMeals}:{}) };
      }
    }
    if (Object.keys(incoming.shopping || {}).length) {
      food.shopping = { ...food.shopping };
      for (const [key, items] of Object.entries(incoming.shopping)) {
        const current = food.shopping[key];
        const combined = current === undefined ? items : mergeLines(current, items);
        if (combined !== current && combined) counts['Shopping lists']++;
        food.shopping[key] = combined;
      }
    }
    if (incoming.cupboard) {
      food.cupboard = mergeLines(food.cupboard, incoming.cupboard);
      counts['Cupboard staples'] = food.cupboard.split('\n').filter(Boolean).length - (snapshot.food.cupboard || '').split(/\r?\n/).filter(Boolean).length;
    }
    if (Object.keys(incoming.shoppingInboxMoves || {}).length) {
      food.shoppingInboxMoves = { ...incoming.shoppingInboxMoves, ...food.shoppingInboxMoves };
    }
    if (Object.keys(incoming.groceryChecks || {}).length) {
      food.groceryChecks = { ...food.groceryChecks };
      for (const [week, checks] of Object.entries(incoming.groceryChecks)) {
        const current = food.groceryChecks[week] || {};
        const combined = { ...checks, ...current };
        counts['Grocery checkmarks'] += Object.keys(combined).length - Object.keys(current).length;
        food.groceryChecks[week] = combined;
      }
    }
    if (Object.keys(incoming.notes || {}).length) {
      const existing = food.notes || {};
      food.notes = { ...incoming.notes, ...existing };
      counts['Notes and month end queries'] = Object.keys(food.notes).length - Object.keys(existing).length;
    }
    if (Object.keys(incoming.crm || {}).length) {
      food.crm = { ...food.crm };
      for (const [group, records] of Object.entries(incoming.crm)) {
        const existing = food.crm[group] || {};
        food.crm[group] = { ...records, ...existing };
        counts['CRM records'] += Object.keys(food.crm[group]).length - Object.keys(existing).length;
      }
    }
    return { food, inbox, counts };
  }

  function writeSnapshot(snapshot, changes) {
    if (localStorage.getItem(foodKey) !== snapshot.foodRaw || localStorage.getItem(inboxKey) !== snapshot.inboxRaw) {
      throw new Error('Saved data changed after the preview. Choose your backup again to review the latest version.');
    }
    const food = JSON.stringify(changes.food);
    const inbox = JSON.stringify(changes.inbox);
    const foodChanged = food !== JSON.stringify(snapshot.food);
    const inboxChanged = inbox !== JSON.stringify(snapshot.inbox);
    let updatedFood = false;
    try {
      if (foodChanged) {
        localStorage.setItem(foodKey, food);
        updatedFood = true;
      }
      if (inboxChanged) localStorage.setItem(inboxKey, inbox);
    } catch (error) {
      if (updatedFood && localStorage.getItem(foodKey) === food) {
        if (snapshot.foodRaw === null) localStorage.removeItem(foodKey);
        else localStorage.setItem(foodKey, snapshot.foodRaw);
      }
      throw error;
    }
  }

  function downloadSnapshot(snapshot,suffix='') {
    const {food,inbox}=snapshot;
    const payload={format,version:1,savedAt:new Date().toISOString(),food:backupFood(food),inbox};
    const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
    const link=document.createElement('a');
    link.href=url;link.download='kathy-hq-backup-'+todayKey()+suffix+'.json';
    link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  element('backupDownload').onclick = () => {
    try {
      downloadSnapshot(readSnapshot());
      status.textContent='Backup downloaded. It includes your Kathy HQ entries.';
    }catch{status.textContent='Could not download a backup of this browser’s saved data.';}
  };
  // An account-number correction gets a normal full backup, plus a small
  // local change receipt that contains just stable keys and old/new numbers.
  // If the snapshot is stale or the receipt cannot be stored, do not repair.
  notesFoodActions.backupAccountNumbers=(group,baseline,changes)=>{
    try{
      const snapshot=readSnapshot();
      if(JSON.stringify(snapshot.food.crm?.[group]||{})!==baseline)return false;
      const key='kathy_crm_number_safety_v1';
      const receipts=JSON.parse(localStorage.getItem(key)||'[]');
      if(!Array.isArray(receipts))return false;
      const receipt={group,createdAt:new Date().toISOString(),changes};
      const next=JSON.stringify([...receipts,receipt]);
      localStorage.setItem(key,next);
      if(localStorage.getItem(key)!==next)return false;
      downloadSnapshot(snapshot,'-before-account-number-correction');
      return true;
    }catch{return false;}
  };

  element('backupChoose').onclick = () => input.click();
  input.onchange = async () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    const request = ++previewRequest;
    preview.hidden = true;
    pending = undefined;
    status.textContent = 'Reading backup…';
    if (file.size > 15 * 1024 * 1024) {
      status.textContent = 'This backup is too large to load.';
      return;
    }
    try {
      const fileContents = JSON.parse(await file.text());
      if (request !== previewRequest) return;
      if (!safeShape(fileContents) || fileContents?.format !== format || fileContents.version !== 1 ||
          !validFood(fileContents.food) || !validInbox(fileContents.inbox)) throw new Error('Invalid backup.');
      const snapshot = readSnapshot();
      const changes = mergedData(snapshot, { food: backupFood(fileContents.food), inbox: fileContents.inbox });
      pending = { snapshot, changes };
      element('backupPreviewItems').replaceChildren(...Object.entries(changes.counts).map(([label, count]) => {
        const line = document.createElement('li');
        line.textContent = label + ' to add · ' + count;
        return line;
      }));
      restore.disabled = JSON.stringify(changes.food) === JSON.stringify(snapshot.food) &&
        JSON.stringify(changes.inbox) === JSON.stringify(snapshot.inbox);
      preview.hidden = false;
      status.textContent = restore.disabled ? 'This backup has no missing entries to add.' : 'Review what will be added from this backup.';
    } catch {
      if (request !== previewRequest) return;
      status.textContent = 'This backup could not be read. Choose a Kathy HQ backup file.';
    }
  };

  restore.onclick = () => {
    if (!pending) return;
    const { snapshot, changes } = pending;
    try {
      writeSnapshot(snapshot, changes);
      preview.hidden = true;
      pending = undefined;
      document.dispatchEvent(new Event('kathy-data-restored'));
      status.textContent = element('backupNewer').hidden ? 'Missing entries restored.' : 'Missing entries restored. Load the latest saved data to see them throughout Kathy HQ.';
    } catch (error) {
      status.textContent = error.message.startsWith('Saved data changed') ? error.message : 'Could not finish the restore. Preview the backup again.';
    }
  };

  element('backupReload').onclick = () => {
    if (window.confirm('Load the latest saved data? Unsaved edits in this tab will close.')) location.reload();
  };
})();
