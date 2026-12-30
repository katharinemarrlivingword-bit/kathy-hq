import { foodStorageKey, inboxStorageKey, packSyncData, unpackSyncData, sameRecords, mergeSyncData, describeDifference } from './sync-data.js?v=saturday-2';

const element = id => document.getElementById(id);
const status = element('syncStatus');
const scope = 'kathy-hq-private-sync';
const ticketPattern = /^#sync=([a-f0-9]{32})\.([a-f0-9]{64})$/;
let pairing;
let database;
let linked = false;
let linkedSpace;
let active = false;
let running = false;
let timer;
let repeat = false;
let inviteTimer;
function readPairingLink() {
  const ticket = ticketPattern.exec(location.hash);
  if (!ticket) return;
  pairing = { space: ticket[1], code: ticket[2] };
  history.replaceState(history.state, '', location.pathname + location.search);
  window.show('sync');
  showControls();
}

function showControls() {
  const switching = Boolean(pairing && linkedSpace && pairing.space !== linkedSpace);
  element('syncLinkedActions').hidden = !linked;
  element('syncJoinPanel').hidden = !pairing || (linked && !switching);
  element('syncStartActions').hidden = linked || Boolean(pairing) || Boolean(linkedSpace);
  element('syncJoinTitle').textContent = switching ? 'Combine saved entries' : 'Link this device';
  element('syncJoinNote').textContent = switching
    ? 'Join the space from your pairing link and bring this browser’s saved entries with you. If an entry has two versions, you can review both here.'
    : 'Add this device’s saved entries to your private Kathy HQ space.';
  element('syncJoin').textContent = switching ? 'Join and combine entries' : 'Link this device';
  element('syncSpaceLabel').hidden = !linked;
  element('syncSpaceCode').textContent = linked ? linkedSpace.slice(-8).toUpperCase() : '';
  if (!linked) element('syncInvitePanel').hidden = true;
}

function openCache() {
  database ||= new Promise((resolve, reject) => {
    const request = indexedDB.open(scope, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('state');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('This browser could not open sync storage.'));
  });
  return database;
}

async function cache(value) {
  const db = await openCache();
  const mode = value === undefined ? 'readonly' : 'readwrite';
  return new Promise((resolve, reject) => {
    const tx = db.transaction('state', mode);
    const store = tx.objectStore('state');
    const request = mode === 'readonly' ? store.get('latest') : store.put(value, 'latest');
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = tx.onerror = () => reject(new Error('This browser could not save its sync state.'));
  });
}

async function api(path, method = 'GET', body) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  let response;
  try {
    response = await fetch('/api/sync/' + path, {
      method, cache: 'no-store', credentials: 'same-origin', signal: controller.signal,
      headers: { 'X-Kathy-Sync-Version': '2', ...(body && { 'Content-Type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error('Can’t reach private sync. This device keeps your changes and will retry.');
  } finally { clearTimeout(timeout); }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || 'Kathy HQ could not reach private sync.'), { status: response.status });
  return data;
}

function readLocal() {
  const foodRaw = localStorage.getItem(foodStorageKey);
  const inboxRaw = localStorage.getItem(inboxStorageKey);
  const food = JSON.parse(foodRaw || '{}');
  const inbox = JSON.parse(inboxRaw || '[]');
  return { food, inbox, foodRaw, inboxRaw, records: packSyncData(food, inbox) };
}

function applyLocal(snapshot, records) {
  if (sameRecords(snapshot.records, records)) return true;
  if (localStorage.getItem(foodStorageKey) !== snapshot.foodRaw || localStorage.getItem(inboxStorageKey) !== snapshot.inboxRaw) return false;
  const { food, inbox } = unpackSyncData(records, snapshot.food);
  const foodChanged = !sameRecords(packSyncData(snapshot.food, []), packSyncData(food, []));
  const inboxChanged = !sameRecords(packSyncData({}, snapshot.inbox), packSyncData({}, inbox));
  if (!document.dispatchEvent(new CustomEvent('kathy-sync-apply', { cancelable: true, detail: { food: foodChanged } }))) return false;
  const foodRaw = JSON.stringify(food);
  let written = false;
  try {
    if (foodChanged) {
      localStorage.setItem(foodStorageKey, foodRaw);
      written = true;
    }
    if (inboxChanged) localStorage.setItem(inboxStorageKey, JSON.stringify(inbox));
  } catch (error) {
    if (written && localStorage.getItem(foodStorageKey) === foodRaw) {
      if (snapshot.foodRaw === null) localStorage.removeItem(foodStorageKey);
      else localStorage.setItem(foodStorageKey, snapshot.foodRaw);
    }
    throw error;
  }
  document.dispatchEvent(new CustomEvent('kathy-sync-applied', { detail: { food: foodChanged, inbox: inboxChanged } }));
  return true;
}

function showDifferences(differences, records) {
  const region = element('syncDifferences');
  const activeVersion = new Map(records);
  const container = element('syncDifferenceItems');
  if (container.contains(document.activeElement) && !active) return;
  region.hidden = !differences.length;
  container.replaceChildren(...differences.map(difference => {
    const card = document.createElement('article');
    card.className = 'panel';
    const versions = document.createElement('div');
    versions.className = 'sync-versions';
    for (const [label, value] of [['Currently in use', activeVersion.get(difference.key)], ['Other saved version', difference.other]]) {
      const box = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = label;
      const summary = document.createElement('p');
      summary.textContent = describeDifference(difference.key, value);
      box.append(title, summary);
      versions.append(box);
    }
    if (difference.saved !== null && !sameRecords([[difference.key, difference.saved]], [[difference.key, activeVersion.get(difference.key)]])) {
      const previous = document.createElement('p');
      previous.className = 'note shopping-note';
      previous.textContent = 'Earlier saved version: ' + describeDifference(difference.key, difference.saved);
      card.prepend(previous);
    }
    const actions = document.createElement('div');
    actions.className = 'backup-actions';
    for (const [label, other] of [['Keep current', false], ['Use other version', true]]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'action-button' + (other ? ' secondary-action' : '');
      button.textContent = label;
      button.onclick = () => act(button, () => synchronize({ id: difference.id, other, shown: activeVersion.get(difference.key) }));
      actions.append(button);
    }
    card.append(versions, actions);
    return card;
  }));
}

async function synchronize(choice) {
  if (running) {
    repeat = true;
    if (choice) status.textContent = 'Sync is finishing. Choose the version again in a moment.';
    return;
  }
  running = true;
  const sync = async () => {
    const saved = await cache();
    linkedSpace = saved?.space || linkedSpace;
    const head = await api('state' + (saved?.aligned && !saved.switchTo ? '?since=' + saved.revision : ''));
    const switching = saved?.switchTo === head.space && saved.space !== head.space;
    if (linkedSpace && linkedSpace !== head.space && !switching) throw new Error('This browser was linked to a different Kathy HQ space. Its saved entries were kept here.');
    linked = true;
    linkedSpace = head.space;
    if (pairing?.space === head.space) pairing = undefined;
    showControls();

    const snapshot = readLocal();
    const currentCache = saved?.space === head.space ? saved : undefined;
    const cloud = head.records ?? currentCache?.records ?? [];
    const oldDifferences = head.differences ?? currentCache?.differences ?? [];
    const carriedDifferences = switching
      ? (saved.differences ?? []).filter(item => !oldDifferences.some(existing => existing.id === item.id))
      : [];
    const baseline = currentCache?.records?.filter(([key]) => JSON.parse(key)[0] === 'task' ? snapshot.inboxRaw !== null : snapshot.foodRaw !== null);
    const merged = mergeSyncData(baseline, cloud, snapshot.records, [...oldDifferences, ...carriedDifferences]);
    if (choice) {
      const difference = merged.differences.find(item => item.id === choice.id);
      if (!difference) throw new Error('That difference has already been resolved. Sync again to see the latest entries.');
      const current = new Map(merged.records).get(difference.key);
      if (!sameRecords([[difference.key, current]], [[difference.key, choice.shown]])) {
        showDifferences(merged.differences, merged.records);
        throw new Error('This entry changed. Review the latest versions before choosing.');
      }
      if (choice.other) {
        merged.records = merged.records.filter(([key]) => key !== difference.key);
        if (difference.other !== null) merged.records.push([difference.key, difference.other]);
      }
      merged.differences = merged.differences.filter(item => item.id !== difference.id);
    }

    let revision = head.revision;
    const needsUpload = !sameRecords(cloud, merged.records) || merged.differences.length !== oldDifferences.length;
    if (needsUpload) {
      const result = await api('save', 'PUT', { revision, ...merged });
      revision = result.revision;
    }

    const aligned = applyLocal(snapshot, merged.records);
    await cache({ space: head.space, revision, aligned, records: aligned ? merged.records : snapshot.records, differences: merged.differences });
    showDifferences(merged.differences, merged.records);
    status.textContent = aligned ? 'Sync is on. This device is up to date.' : 'Changes are saved online. Finish editing to see updates here.';
  };

  try {
    if (navigator.locks) {
      await navigator.locks.request(scope, { ifAvailable: true }, lock => {
        if (!lock) { repeat = true; return; }
        return sync();
      });
    } else await sync();
  } catch (error) {
    if (error.status === 401) {
      linked = false;
      status.textContent = linkedSpace ? 'This browser needs to be linked again. Your saved entries are still here.' : 'Sync is off. Your entries are saved in this browser.';
    } else if (error.status === 409) {
      repeat = true;
      status.textContent = 'Newer edits arrived. Kathy HQ will retry.';
    } else {
      status.textContent = error.message || 'Sync is temporarily unavailable. This device keeps your changes.';
    }
    showControls();
  } finally {
    running = false;
    if (repeat) {
      repeat = false;
      schedule(550);
    }
  }
}

function schedule(delay = 350) {
  clearTimeout(timer);
  timer = setTimeout(() => synchronize(), delay);
}

async function act(button, action) {
  if (active) return;
  active = true;
  button.disabled = true;
  try { await action(); }
  catch (error) { status.textContent = error.message || 'Could not finish. Please try again.'; }
  finally {
    active = false;
    button.disabled = false;
  }
}

function hideInvite() {
  clearTimeout(inviteTimer);
  element('syncInvitePanel').hidden = true;
  element('syncInviteLink').value = '';
  element('syncCopyStatus').textContent = '';
}

async function generateInvite() {
  const { space, code, expiresAt } = await api('invite', 'POST');
  const link = new URL('/', location.origin);
  link.hash = 'sync=' + space + '.' + code;
  hideInvite();
  element('syncInviteLink').value = link.href;
  element('syncInvitePanel').hidden = false;
  inviteTimer = setTimeout(hideInvite, Math.max(0, expiresAt - Date.now()));
  element('syncCopy').focus();
}

const startButton = element('syncStart');
startButton.onclick = () => act(startButton, async () => {
  await openCache();
  readLocal();
  status.textContent = 'Setting up your private space…';
  const { space } = await api('start', 'POST');
  linkedSpace = space;
  linked = true;
  showControls();
  await synchronize();
  if (linked) await generateInvite();
});

const joinButton = element('syncJoin');
joinButton.onclick = () => act(joinButton, async () => {
  if (!pairing) return;
  const invite = pairing;
  const shownSpace = linkedSpace;
  const join = async () => {
    const saved = await cache();
    const previousSpace = saved?.space ?? shownSpace;
    if (previousSpace && previousSpace !== invite.space && previousSpace !== shownSpace) {
      linkedSpace = previousSpace;
      showControls();
      throw new Error('Review the updated link details before combining entries.');
    }
    readLocal();
    status.textContent = 'Linking this device…';
    const switching = previousSpace && previousSpace !== invite.space;
    if (switching) await cache({ ...saved, space: previousSpace, switchTo: invite.space });
    await api('join', 'POST', switching ? { ...invite, previousSpace } : invite);
  };
  if (navigator.locks) await navigator.locks.request(scope, join);
  else {
    if (running) throw new Error('Sync is finishing. Try linking again in a moment.');
    await join();
  }
  pairing = undefined;
  await synchronize();
  document.dispatchEvent(new Event('kathy-device-linked'));
});

const inviteButton = element('syncInvite');
inviteButton.onclick = () => act(inviteButton, generateInvite);
const syncButton = element('syncNow');
syncButton.onclick = () => act(syncButton, () => synchronize());
element('syncCopy').onclick = async () => {
  const input = element('syncInviteLink');
  try {
    await navigator.clipboard.writeText(input.value);
    element('syncCopyStatus').textContent = 'Link copied.';
  } catch {
    input.focus();
    input.select();
    element('syncCopyStatus').textContent = 'The link is selected. Use Copy.';
  }
};

document.addEventListener('kathy-local-save', () => { if (linked) schedule(); });
document.addEventListener('kathy-data-restored', () => { if (linked) schedule(); });
window.addEventListener('storage', event => {
  if (linked && [foodStorageKey, inboxStorageKey].includes(event.key)) schedule();
});
window.addEventListener('online', () => { if (linked || linkedSpace) schedule(); });
window.addEventListener('hashchange', readPairingLink);
document.addEventListener('visibilitychange', () => { if (!document.hidden && (linked || linkedSpace)) schedule(); });
element('admin').addEventListener('screen-shown', () => schedule());
element('wishlist').addEventListener('screen-shown', () => { if (linked || linkedSpace) schedule(); });
setInterval(() => { if (linked && !document.hidden) schedule(); }, 12000);
readPairingLink();
showControls();
synchronize();
