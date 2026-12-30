export const foodStorageKey = 'kathy_food_planning_v1';
export const inboxStorageKey = 'kathy_local_inbox';

const object = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const text = value => typeof value === 'string';
export const crmGroups = ['clients', 'properties', 'contractors'];
const noteValue = value => object(value) && text(value.title) && value.title.length <= 240 &&
  Array.isArray(value.lines) && value.lines.length <= 1000 && value.lines.every(line =>
    object(line) && text(line.text) && line.text.length <= 20000 &&
    ['text', 'heading', 'check'].includes(line.style) && typeof line.checked === 'boolean') &&
  typeof value.pinned === 'boolean' && Number.isFinite(value.edited) && (value.deleted == null || Number.isFinite(value.deleted));
const crmValue = value => object(value) && text(value.name) && value.name.length <= 1000 && object(value.fields) &&
  Object.values(value.fields).every(field => text(field) || typeof field === 'boolean' || Number.isFinite(field));
const saturdayValid = value => value === undefined || (Array.isArray(value) && value.length <= 100 && new Set(value.map(m=>m?.recipeId)).size===value.length && value.every(m=>object(m)&&text(m.recipeId)&&text(m.title)&&m.title.length<=240&&Array.isArray(m.ingredients)&&m.ingredients.length<=100&&m.ingredients.every(x=>object(x)&&text(x.line)&&x.line.length<=12000&&typeof x.inKitchen==='boolean'&&typeof x.bought==='boolean')));
const date = value => text(value) && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const noteKey = value => text(value) && /^\d{4}-\d{2}-\d{2}\/(?:monday|thursday|other|work)$/.test(value) && date(value.split('/')[0]);
const map = (value, label) => {
  if (!object(value)) throw new Error('Could not read the saved ' + label + ' on this device.');
  return value;
};

function safeJSON(value, depth = 0) {
  if (depth > 20) return false;
  if (!value || typeof value !== 'object') return true;
  return Object.entries(value).every(([key, child]) => !['__proto__', 'constructor', 'prototype'].includes(key) && safeJSON(child, depth + 1));
}

function pathFor(key) {
  if (!text(key) || key.length > 20000) return [];
  try {
    const path = JSON.parse(key);
    return Array.isArray(path) && path.every(part => text(part) && !['__proto__', 'constructor', 'prototype'].includes(part)) ? path : [];
  } catch { return []; }
}

function validValue(key, value) {
  const [kind, first, second, third, ...rest] = pathFor(key);
  if (!kind || rest.length || !safeJSON(value)) return false;
  switch (kind) {
    case 'note': return Boolean(first) && second === undefined && noteValue(value);
    case 'crm': return crmGroups.includes(first) && Boolean(second) && third === undefined && crmValue(value);
    case 'recipe': return Boolean(first) && second !== undefined && third === undefined && object(value) && text(value.title) &&
      (value.id == null || text(value.id)) && ['restaurant', 'location', 'photo', 'source', 'method'].every(field => value[field] == null || text(value[field])) &&
      (value.ingredients == null || text(value.ingredients) || (Array.isArray(value.ingredients) && value.ingredients.every(text)));
    case 'task': return Boolean(first) && second !== undefined && third === undefined && object(value) && text(value.title) &&
      ['id', 'section', 'dueDate'].every(field => value[field] == null || text(value[field])) &&
      (value.source == null || (object(value.source) && text(value.source.id) && text(value.source.projectId)));
    case 'week': return date(first) && second === undefined && object(value) && saturdayValid(value.saturdayMeals) &&
      (value.portions == null || (+value.portions >= 1 && +value.portions <= 99));
    case 'meal': return date(first) && /^[0-6]$/.test(second) && ['brunch', 'dinner'].includes(third) && object(value) &&
      ['name', 'where', 'recipeId'].every(field => value[field] == null || text(value[field]));
    case 'shopping': return noteKey(first) && second === undefined && text(value);
    case 'cupboard': return first === undefined && text(value);
    case 'filing': return Boolean(first) && second === undefined && noteKey(value);
    case 'checked': return date(first) && Boolean(second) && third === undefined && Number.isFinite(value) && value > 0;
    default: return false;
  }
}

export function validSyncRecords(records, differences = []) {
  if (!Array.isArray(records) || !Array.isArray(differences) || records.length > 50000 || differences.length > 10000) return false;
  const keys = new Set();
  for (const entry of records) {
    if (!Array.isArray(entry) || entry.length !== 2 || keys.has(entry[0]) || !validValue(...entry)) return false;
    keys.add(entry[0]);
  }
  const ids = new Set();
  for (const difference of differences) {
    if (!object(difference) || !text(difference.id) || !/^[a-f0-9-]{36}$/.test(difference.id) || ids.has(difference.id) ||
        (difference.saved === null && difference.other === null) ||
        (difference.saved !== null && !validValue(difference.key, difference.saved)) ||
        (difference.other !== null && !validValue(difference.key, difference.other))) return false;
    ids.add(difference.id);
  }
  return true;
}

export function packSyncData(food, inbox) {
  map(food, 'food data');
  if (!Array.isArray(food.recipes ?? []) || !Array.isArray(inbox)) throw new Error('Could not read the recipes or thoughts on this device.');
  const records = [];
  const add = (path, value) => records.push([JSON.stringify(path), value]);
  function addItems(kind, values, identify) {
    const seen = new Map();
    for (const item of values) {
      const id = identify(item);
      const index = seen.get(id) || 0;
      add([kind, id, String(index)], item);
      seen.set(id, index + 1);
    }
  }
  for (const [id, note] of Object.entries(map(food.notes ?? {}, 'notes'))) add(['note', id], note);
  for (const group of crmGroups) {
    for (const [id, record] of Object.entries(map(food.crm?.[group] ?? {}, group))) add(['crm', group, id], record);
  }
  addItems('recipe', food.recipes ?? [], item => item.id || 'title:' + item.title.trim().toLowerCase());
  addItems('task', inbox, item => item.id || 'thought:' + JSON.stringify([item.title, item.created]));
  for (const [week, plan] of Object.entries(map(food.weeks ?? {}, 'meal plans'))) {
    const { days, ...settings } = map(plan, 'meal plan');
    add(['week', week], settings);
    for (const [day, slots] of Object.entries(map(days ?? {}, 'meal plan days'))) {
      for (const [slot, meal] of Object.entries(map(slots, 'meal slots'))) {
        if (meal != null) add(['meal', week, day, slot], meal);
      }
    }
  }
  for (const [list, note] of Object.entries(map(food.shopping ?? {}, 'shopping lists'))) {
    if (note !== '') add(['shopping', list], note);
  }
  if (food.cupboard) add(['cupboard'], food.cupboard);
  for (const [item, list] of Object.entries(map(food.shoppingInboxMoves ?? {}, 'shopping history'))) add(['filing', item], list);
  for (const [week, checks] of Object.entries(map(food.groceryChecks ?? {}, 'grocery checkmarks'))) {
    for (const [item, amount] of Object.entries(map(checks, 'grocery checkmarks'))) add(['checked', week, item], amount);
  }
  if (!validSyncRecords(records)) throw new Error('Some older saved entries could not be read for sync. This device still has them.');
  return records;
}

export function unpackSyncData(records, existing) {
  const food = { ...existing, weeks: {}, recipes: [], cupboard: '', shopping: {}, shoppingInboxMoves: {}, groceryChecks: {}, notes: {}, crm: {} };
  const inbox = [];
  for (const [key, value] of records) {
    const [kind, first, second, third] = pathFor(key);
    if (kind === 'note') food.notes[first] = value;
    if (kind === 'crm') (food.crm[first] ||= {})[second] = value;
    if (kind === 'recipe') food.recipes.push(value);
    if (kind === 'task') inbox.push(value);
    if (kind === 'week') food.weeks[first] = { ...value, days: food.weeks[first]?.days || {} };
    if (kind === 'meal') {
      const week = food.weeks[first] ||= { portions: 3, days: {} };
      (week.days[second] ||= {})[third] = value;
    }
    if (kind === 'shopping') food.shopping[first] = value;
    if (kind === 'cupboard') food.cupboard = value;
    if (kind === 'filing') food.shoppingInboxMoves[first] = value;
    if (kind === 'checked') (food.groceryChecks[first] ||= {})[second] = value;
  }
  for (const week of Object.values(food.weeks)) week.portions ??= 3;
  inbox.sort((a, b) => (Number(b.created) || 0) - (Number(a.created) || 0));
  return { food, inbox };
}

function equal(left, right) {
  if (left === right) return true;
  if (Array.isArray(left) !== Array.isArray(right) || !left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every(key => Object.hasOwn(right, key) && equal(left[key], right[key]));
}

export function sameRecords(left, right) {
  const values = new Map(right);
  return left.length === right.length && left.every(([key, value]) => equal(value, values.get(key)));
}

const emptyMeal = meal => meal?.blank || meal?.name?.trim().toLowerCase() === 'none' || (!meal?.name && meal?.where !== 'out');

function joinLines(saved, other) {
  const seen = new Set(saved.split(/\r?\n/).map(line => line.trim()));
  const additions = other.split(/\r?\n/).filter(line => {
    if (!line.trim() || seen.has(line.trim())) return false;
    seen.add(line.trim());
    return true;
  });
  return additions.length ? saved + (saved.endsWith('\n') ? '' : '\n') + additions.join('\n') : saved;
}

export function mergeSyncData(base, cloud, local, existingDifferences = []) {
  const baseline = new Map(base || []);
  const savedRecords = new Map(cloud);
  const localRecords = new Map(local);
  const differences = [...existingDifferences];
  const records = [];
  for (const key of new Set([...savedRecords.keys(), ...localRecords.keys()])) {
    const previous = baseline.get(key);
    const saved = savedRecords.get(key);
    const other = localRecords.get(key);
    let value = saved;
    if (equal(saved, previous)) value = other;
    else if (!equal(other, previous) && !equal(other, saved)) {
      const [kind] = pathFor(key);
      if (!base && (kind === 'cupboard' || kind === 'shopping')) value = joinLines(saved, other);
      else if (!base && kind === 'meal' && (emptyMeal(saved) || emptyMeal(other))) value = emptyMeal(saved) ? other : saved;
      else if (!base && kind === 'checked') value = Math.max(saved, other);
      else if (!differences.some(item => item.key === key && equal(item.saved, saved ?? null) && equal(item.other, other ?? null))) {
        differences.push({ id: crypto.randomUUID(), key, saved: saved ?? null, other: other ?? null });
      }
    }
    if (value !== undefined) records.push([key, value]);
  }
  return { records, differences };
}

export function describeDifference(key, value) {
  if (value === null || value === undefined) return 'Removed';
  const [kind, first, second, third] = pathFor(key);
  if (kind === 'note') return [value.title || 'Untitled note', ...value.lines.map(line => line.text)].filter(Boolean).join('\n');
  if (kind === 'crm') return [value.name, ...Object.entries(value.fields).map(([field, detail]) => field + ' — ' + detail)].join('\n');
  if (kind === 'meal') return (emptyMeal(value) ? 'Empty' : value.name || 'Eating out') + ' · ' + third + ', day ' + (Number(second) + 1) + ' of ' + first;
  if (kind === 'recipe') return [value.title, Array.isArray(value.ingredients) ? value.ingredients.join('\n') : value.ingredients, value.method].filter(Boolean).join('\n');
  if (kind === 'task') return [value.title, value.section, value.dueDate].filter(Boolean).join(' · ');
  if (kind === 'week') return (value.portions || 3) + ' portions · week of ' + first;
  if (kind === 'checked') return 'Checked quantity ' + value + ' · ' + second.replace(/^(?:amount:[^:]*|text):/, '');
  return value;
}
