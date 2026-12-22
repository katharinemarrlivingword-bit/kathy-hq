/* A one-time private safety copy, before the redesigned interface is applied.
 * No originals are overwritten; no data is uploaded. All storage is same-origin.
 * If backup or verification fails, the established interface remains available.
 */
(() => {
  'use strict';
  const database = 'tiny-private-pre-dopamine-20261222';
  const keys = ['kathy_food_planning_v1','kathy_local_inbox',
    'kathy_note_whatsapp_shortcuts','kathy_note_grocery_receipts_v1'];
  const readLocal = () => Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)]));
  const open = (name, create) => new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(create)) req.result.createObjectStore(create); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = req.onblocked = () => reject(new Error('Private safety storage unavailable.'));
  });
  const transact = (db, store, mode, action) => new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = action(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(new Error('Private safety storage could not be verified.'));
  });
  const read = (db, store, key) => transact(db, store, 'readonly', s => s.get(key));
  const add = (db, store, key, value) => transact(db, store, 'readwrite', s => s.add(value, key));
  const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  const localValid = value => Boolean(value && keys.every(k => Object.hasOwn(value,k) &&
    (value[k] === null || typeof value[k] === 'string')));
  const cloudValid = x => Boolean(x && Number.isSafeInteger(x.revision) &&
    Array.isArray(x.records) && Array.isArray(x.differences));
  const fields = ['weeks','recipes','cupboard','shopping','shoppingInboxMoves','groceryChecks','notes','crm'];
  function existingFormat(snapshot) {
    const raw = snapshot.local;
    const allFood = JSON.parse(raw.kathy_food_planning_v1 || '{}');
    const inbox = JSON.parse(raw.kathy_local_inbox || '[]');
    return { format:'kathy-hq-backup', version:1, savedAt:snapshot.savedAt,
      food:Object.fromEntries(fields.filter(key => Object.hasOwn(allFood,key)).map(key=>[key,allFood[key]])),
      inbox, privatePreRedesignSnapshot:snapshot };
  }
  async function cloudBackup(cache) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch('/api/sync/state', { method:'GET', cache:'no-store',
        credentials:'same-origin', headers:{'X-Kathy-Sync-Version':'2'}, signal:controller.signal });
      // A disconnected device has no cloud entries accessible from this session.
      if (response.status === 401 && !cache?.space) return {state:'not-linked'};
      if (!response.ok) throw new Error('Private sync snapshot unavailable.');
      const head = await response.json();
      if (!cloudValid(head)) throw new Error('Private sync snapshot unreadable.');
      return {state:'linked',revision:head.revision,records:head.records,differences:head.differences};
    } finally { clearTimeout(timeout); }
  }
  const domReady = () => document.readyState === 'loading'
    ? new Promise(resolve => document.addEventListener('DOMContentLoaded',resolve,{once:true})) : Promise.resolve();
  function verify(snapshot) {
    return snapshot?.format === 'tiny-pre-dopamine-20261222' && localValid(snapshot.local) &&
      (snapshot.cloud?.state === 'not-linked' || (snapshot.cloud?.state === 'linked' && cloudValid(snapshot.cloud)));
  }
  async function run() {
    // Capture original values at the start of page parsing, before app scripts.
    const original = readLocal();
    const db = await open(database,'snapshot');
    let complete = await read(db,'snapshot','verified');
    if (!verify(complete)) {
      // Retain the first copy even if the network is down or the app is used before retry.
      let first = await read(db,'snapshot','original-local');
      if (!first) {
        let wrote = false;
        try { await add(db,'snapshot','original-local',original); wrote = true; } catch { /* another open tab may have created it */ }
        first = await read(db,'snapshot','original-local');
        if (wrote && !equal(first,original)) throw new Error('Local backup readback differs.');
      }
      if (!localValid(first)) throw new Error('Private local safety copy unavailable.');
      const syncDb = await open('kathy-hq-private-sync','state');
      const cached = await read(syncDb,'state','latest');
      syncDb.close();
      // Pull only the existing authenticated read endpoint; never write cloud or local entries.
      const cloud = await cloudBackup(cached);
      const candidate = { format:'tiny-pre-dopamine-20261222',savedAt:new Date().toISOString(),
        local:original,firstLocal:first,syncCache:cached ? {revision:cached.revision,records:cached.records,differences:cached.differences} : null,cloud };
      existingFormat(candidate); // ensure the standard restore payload can be generated.
      let wrote = false;
      try { await add(db,'snapshot','verified',candidate); wrote = true; } catch { /* retain first completed snapshot */ }
      complete = await read(db,'snapshot','verified');
      if (!verify(complete)) throw new Error('Unable to verify private backup.');
      // The first complete snapshot is immutable across simultaneous tabs.
      if (wrote && !equal(complete,candidate)) throw new Error('Backup readback differs.');
    }
    await domReady();
    const download = document.getElementById('dopamineBackupDownload');
    if (download) download.addEventListener('click', () => {
      const payload = existingFormat(complete);
      const url = URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
      const link = document.createElement('a'); link.href=url; link.download='tiny-before-dopamine-2026-12-22.json';
      link.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
    });
    const theme = document.getElementById('dopamineTheme');
    if (!theme) throw new Error('Theme stylesheet unavailable.');
    // Load the CSS first, then switch the page. A failed asset leaves the old UI.
    if (!theme.sheet) {
      await new Promise((resolve,reject) => {
        const timer=setTimeout(()=>reject(new Error('Theme unavailable.')),8000);
        theme.addEventListener('load',()=>{clearTimeout(timer);resolve();},{once:true});
        theme.addEventListener('error',()=>{clearTimeout(timer);reject(new Error('Theme unavailable.'));},{once:true});
        if(theme.sheet){clearTimeout(timer);resolve();}
      });
    }
    if (!theme.sheet || theme.sheet.cssRules.length < 10) throw new Error('Theme CSS unavailable.');
    document.documentElement.classList.add('tiny-dopamine');
    document.title = 'tiny.';
    const search = document.getElementById('findAll');
    if (search) {search.placeholder='Search all of tiny.';search.setAttribute('aria-label','Search all of tiny.');}
    const greeting = document.getElementById('dopamineGreeting');
    if(greeting){const hour=new Date().getHours();greeting.textContent=(hour<12?'Good morning,':hour<18?'Good afternoon,':'Good evening,');}
    db.close();
  }
  run().catch(() => { /* Fail closed: the existing interface remains fully usable. */ });
})();
