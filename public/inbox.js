// TickTick's empty date is the Unix epoch; do not treat it as a deadline.
function taskDateValue(value) {
  return typeof value === 'string' && value.trim() && Number.isFinite(Date.parse(value)) &&
    Date.parse(value) > 0 ? value : undefined;
}

function taskDateKey(value) {
  if (value instanceof Date) return Number.isFinite(+value) && +value > 0 ? dateKey(value) : '';
  const valid = taskDateValue(value);
  return valid ? dateKey(valid.length === 10 ? valid + 'T12:00:00' : valid) || '' : '';
}

function normaliseTaskDates(task) {
  return { ...task, dueDate: taskDateValue(task.dueDate), startDate: taskDateValue(task.startDate) };
}

function tickTickDate(date) {
  return date.toISOString().replace(/\.\d{3}Z$/, '.000+0000');
}

function inboxDueDate(task, value) {
  const [year, month, day] = value.split('-').map(Number);
  const previous = new Date(taskDateValue(task.dueDate) || taskDateValue(task.startDate) || NaN);
  const hasTime = !task.isAllDay && !Number.isNaN(previous.getTime());
  const due = new Date(year, month - 1, day, hasTime ? previous.getHours() : 0, hasTime ? previous.getMinutes() : 0);
  const start = new Date(taskDateValue(task.startDate) || NaN);
  const update = { dueDate: tickTickDate(due) };
  if (Number.isNaN(start.getTime()) || start > due) update.startDate = update.dueDate;
  if (!taskDateValue(task.dueDate) && !taskDateValue(task.startDate)) {
    update.isAllDay = true;
    update.timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  }
  return update;
}

async function changeTickTickTask(input) {
  const token = localStorage.getItem('ticktick_access_token');
  const response = await fetch('/.netlify/functions/ticktick-action', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify(input),
  }).catch(() => {
    throw new Error('Could not confirm the change. Refresh before trying again.');
  });
  const data = await response.json();
  if (response.status === 401) localStorage.removeItem('ticktick_access_token');
  if (!response.ok) throw new Error(data.error);
}

const pendingTasks = new Set();
let currentTickTickTasks = new Map();

function rememberTickTickTasks(tasks) {
  currentTickTickTasks = new Map(tasks.filter(task => task.id).map(task => [task.id, normaliseTaskDates(task)]));
}

function readCapturedInbox() {
  return JSON.parse(localStorage.getItem('kathy_local_inbox') || '[]');
}

function actionButton(text) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'action-button';
  button.textContent = text;
  return button;
}

const taskEditor = document.getElementById('taskEditDialog');
const taskEditForm = document.getElementById('taskEditForm');
const taskEditTitle = document.getElementById('taskEditTitle');
const taskEditDetails = document.getElementById('taskEditDetails');
const taskEditDate = document.getElementById('taskEditDate');
const taskEditCalendar = document.getElementById('taskEditCalendar');
const taskEditSave = document.getElementById('taskEditSave');
const taskEditDictate = document.getElementById('taskEditDictate');
const taskEditStatus = document.getElementById('taskEditStatus');
const noTickTickDate = '1970-01-01T00:00:00.000+0000';
let editTask, taskSpeech, savingTask=false;

function taskEditFields(){return {title:taskEditTitle.value.trim(),details:taskEditDetails.value,due:taskEditDate.value};}
function taskEditChanged(){
  return !!editTask&&Object.entries({...taskEditFields(),title:taskEditTitle.value}).some(([key,value])=>value!==editTask.original[key]);
}
function refreshTaskSave(){
  taskEditSave.hidden=!taskEditChanged();
  taskEditSave.disabled=savingTask||!taskEditTitle.value.trim();
}
function stopTaskSpeech(){
  const speech=taskSpeech;taskSpeech=undefined;taskEditDictate.textContent='Dictate details';
  if(speech){speech.onresult=speech.onend=speech.onerror=null;try{speech.abort()}catch{}}
}
document.addEventListener('tiny-field-voice-start',stopTaskSpeech);
taskEditDictate.onclick=()=>{
  window.TinyVoiceFields?.stop();
  if(savingTask||!taskEditor.open)return;
  if(taskSpeech){stopTaskSpeech();taskEditStatus.textContent='Dictation finished. Review before saving.';return;}
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!Recognition){taskEditStatus.textContent='Use your keyboard microphone or type your details.';taskEditDetails.focus();return;}
  try{
    const speech=new Recognition();taskSpeech=speech;speech.lang='en-GB';speech.continuous=true;speech.interimResults=false;
    const seen=new Set();
    speech.onresult=event=>{
      if(taskSpeech!==speech||!taskEditor.open||savingTask)return;
      for(let i=event.resultIndex;i<event.results.length;i++)if(event.results[i].isFinal&&!seen.has(i)){
        seen.add(i);
        taskEditDetails.value=(taskEditDetails.value+(taskEditDetails.value?' ':'')+event.results[i][0].transcript.trim()).slice(0,20000);
      }
      refreshTaskSave();
    };
    speech.onend=()=>{if(taskSpeech===speech){stopTaskSpeech();taskEditStatus.textContent='Dictation finished. Review before saving.';}};
    speech.onerror=()=>{if(taskSpeech===speech){stopTaskSpeech();taskEditStatus.textContent='Dictation unavailable. Use your keyboard microphone or type.';}};
    speech.start();taskEditDictate.textContent='Stop dictation';taskEditStatus.textContent='Listening…';
  }catch{stopTaskSpeech();taskEditStatus.textContent='Dictation unavailable. Use your keyboard microphone or type.';}
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopTaskSpeech()});
window.addEventListener('pagehide',stopTaskSpeech);

function taskEditButton(list, task, group, save) {
  const button = actionButton('Edit');
  button.classList.add('task-edit-button', 'secondary-action');
  button.setAttribute('aria-label', 'Edit task: ' + task.title);
  button.setAttribute('aria-haspopup', 'dialog');
  button.onclick = () => {
    if(taskEditor.open||savingTask)return;
    // Notes already filed as tasks must edit the same note and stable task ID.
    // If the task was separately changed, retain the existing editor instead
    // of overwriting either record or guessing which text is authoritative.
    if(typeof task.id==='string'&&task.id.startsWith('note-task:')&&!task.source){
      const id=task.id.slice('note-task:'.length),note=notesFoodActions.read('notes')[id];
      if(note?.filed&&!note.deleted&&['work-task','personal-task'].includes(note.simpleCapture?.destination)&&
          note.title===task.title&&note.lines.map(line=>line.text).join('\n')===task.details){
        notesFoodActions.openSimpleCapture(id,undefined,{returnScreen:document.querySelector('.screen.active')?.id});
        return;
      }
    }
    const due = taskDateKey(task.dueDate);
    const original = { title: task.title, details: task.details || '', due: due || '' };
    editTask = { list, save, original };
    taskEditor.dataset.taskGroup = group || '';
    taskEditTitle.value = original.title;
    taskEditDetails.value = original.details;
    taskEditDate.value = original.due;
    renderTaskEditCalendar(false);
    taskEditStatus.textContent = '';
    refreshTaskSave();
    taskEditor.showModal();
  };
  return button;
}

// One tap on any existing task opens the same complete editing view.
function addTaskQuickFields(card, edit, task) {
  const panel = document.createElement('div');
  panel.className = 'task-quick-fields';
  const details = String(task.details ?? task.note ?? task.content ?? task.desc ?? task.description ?? '').trim();
  if(details&&details!==task.title){
    const text=document.createElement('p');text.textContent=details;panel.append(text);card.append(panel);
  }
  if(edit){
    const heading=card.querySelector('.task-heading');
    heading.tabIndex=0;heading.setAttribute('role','button');
    heading.setAttribute('aria-label','Edit task: '+task.title);
    heading.onclick=()=>edit.click();
    heading.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();edit.click();}};
    edit.hidden=true;
  }
}

function renderTaskEditCalendar(keepOpen=true) {
  const wasOpen=keepOpen&&taskEditCalendar.querySelector('details')?.open;
  const picker=taskDateCalendar('View calendar and diary',taskEditDate.value,date=>{
    taskEditDate.value=date;refreshTaskSave();
  });
  taskEditCalendar.replaceChildren(picker);
  if(wasOpen)picker.open=true;
  refreshTaskSave();
}

taskEditForm.addEventListener('input',refreshTaskSave);
taskEditDate.onchange = () => renderTaskEditCalendar();
document.querySelectorAll('[data-task-edit-date]').forEach(button=>button.onclick=()=>{
  const day=new Date();
  if(button.dataset.taskEditDate==='tomorrow')day.setDate(day.getDate()+1);
  taskEditDate.value=button.dataset.taskEditDate==='none'?'':dateKey(day);
  renderTaskEditCalendar();
});
document.getElementById('taskEditCancel').onclick = () => {if(!savingTask){stopTaskSpeech();taskEditor.close();}};
taskEditor.oncancel = event => {
  if (savingTask) event.preventDefault();
  else stopTaskSpeech();
};
taskEditor.addEventListener('close',()=>{if(!taskEditor.open){stopTaskSpeech();editTask=undefined;}});
taskEditForm.onsubmit = async event => {
  event.preventDefault();
  const context = editTask;
  const changes=taskEditFields();
  if (!context || !changes.title) { taskEditTitle.focus(); return; }
  if(savingTask||!taskEditChanged())return;
  stopTaskSpeech();
  savingTask=true;
  const controls = [...taskEditForm.elements];
  controls.forEach(control => { control.disabled = true; });
  try {
    await context.save(changes, context.original);
    taskEditor.close();
    taskMessage(context.list).textContent = 'Task changes saved.';
  } catch (error) {
    taskEditStatus.textContent = error.message || 'Could not save your changes.';
  } finally { savingTask=false;controls.forEach(control => { control.disabled = false; });refreshTaskSave(); }
};

function tickTickEditSnapshot(task) {
  return { title: task.title, details: (task.kind === 'CHECKLIST' ? task.desc : task.content) ?? '', due: taskDateKey(task.dueDate) };
}

function tickTickEdit(task, { title, details, due }, original, remoteOriginal = original) {
  const description = task.kind === 'CHECKLIST' ? 'desc' : 'content';
  // A locally filed task may intentionally have a different date from its source.
  // Compare changes in the source with the source snapshot, not with the local filing date.
  const current = tickTickEditSnapshot(task);
  for (const [field, value] of Object.entries({ title, details, due })) {
    if (value !== original[field] && current[field] !== remoteOriginal[field] && current[field] !== value) {
      throw new Error('This task changed in TickTick. Close the editor, refresh and reopen it before editing.');
    }
  }
  const dateChanges = due === original.due ? {} : due
    ? inboxDueDate(task, due)
    : { dueDate: noTickTickDate, startDate: noTickTickDate };
  const changes = {
    ...(title !== original.title && { title }),
    ...(details !== original.details && { [description]: details }),
    ...dateChanges,
  };
  return Object.keys(changes).length
    ? changeTickTickTask({ action: 'edit', projectId: task.projectId, taskId: task.id, ...changes })
    : Promise.resolve();
}

function taskMessage(list) {
  const before = list.previousElementSibling;
  if (before?.classList.contains('task-action-message')) return before;
  const note = document.createElement('p');
  note.className = 'note task-action-message';
  note.setAttribute('role', 'status');
  list.before(note);
  return note;
}

function illustratedListButton(target) {
  const button = actionButton(target.name);
  if (target.picture) {
    const picture = document.createElement('img');
    picture.src = '/images/' + target.picture;
    picture.alt = '';
    picture.draggable = false;
    button.prepend(picture);
  } else {
    const picture = document.querySelector(`[data-screen="${target.id}"] img`);
    if (picture) button.prepend(picture.cloneNode());
  }
  return button;
}

function listChoices(targets, onChoose) {
  const menu = document.createElement('details');
  menu.className = 'file-task';
  const summary = document.createElement('summary');
  summary.textContent = 'Move to a list';
  menu.append(summary);
  menu.ontoggle = () => {
    if (!menu.open || menu.children.length > 1) return;
    const group = document.createElement('div');
    group.className = 'choice-grid';
    for (const target of targets) {
      const button = illustratedListButton(target);
      button.dataset.tone = target.id;
      button.setAttribute('aria-label', 'Move to ' + target.name);
      button.onclick = () => onChoose(target);
      group.append(button);
    }
    menu.append(group);
  };
  return menu;
}

function taskFilingControls(dueDate, canFile, file, saveDate, includeShopping) {
  let destination;
  let chosenDate;
  const dateLabel = dueDate ? 'Change date' : 'Set due date';
  const save = actionButton('Save date');
  save.disabled = true;
  save.onclick = () => { if (chosenDate) saveDate(chosenDate, destination); };
  const picker = taskDateCalendar(dateLabel, dueDate, date => {
    chosenDate = date;
    save.disabled = !date;
  });
  picker.append(save);
  if (!canFile) return { menu: null, picker };

  const summary = picker.querySelector('summary');
  const menu = listChoices(includeShopping ? [...taskLists, groceriesList, otherShoppingList] : taskLists, target => {
    if (target.deadline && !dueDate) {
      destination = target;
      summary.textContent = 'Choose a date to file in ' + target.name;
      menu.open = false;
      picker.open = true;
      summary.focus();
      return;
    }
    file(target);
  });

  picker.addEventListener('toggle', () => {
    if (picker.open || !destination) return;
    destination = undefined;
    summary.textContent = dateLabel;
  });
  return { menu, picker };
}

function taskStatus(dueDate, finished) {
  if (finished) return 'finished';
  const day = taskDateKey(dueDate);
  return day && day < dateKey(new Date()) ? 'overdue' : 'open';
}

function shadeOpenTasks(list) {
  const scope = list.closest('.week-day, .task-overview > section, .screen') || list;
  scope.querySelectorAll('[data-task-status="open"]').forEach((card, index) => {
    card.dataset.taskShade = Math.min(index, 6);
  });
}

function taskCard(title, subtitle, dueDate, finished, listLabel, taskGroup) {
  const card = document.createElement('article');
  card.className = 'task inbox-item';
  card.dataset.taskStatus = taskStatus(dueDate, finished);
  if (taskGroup) card.dataset.taskGroup = taskGroup;
  const heading = document.createElement('div');
  heading.className = 'task-heading';
  const name = document.createElement('strong');
  name.textContent = title;
  const note = document.createElement('small');
  note.textContent = subtitle;
  const overdue = document.createElement('span');
  overdue.className = 'overdue-label';
  overdue.textContent = 'Overdue';
  heading.append(name, overdue);
  if (listLabel) {
    const metadata = document.createElement('div');
    metadata.className = 'task-metadata';
    const badge = document.createElement('span');
    badge.className = 'task-list-label';
    badge.textContent = listLabel;
    metadata.append(note, badge);
    heading.append(metadata);
  } else {
    heading.append(note);
  }
  card.append(heading);
  return card;
}

const doneList = { id: 'done', name: 'Done' };
const taskLists = [
  { id: 'home-tasks', name: 'Personal Undated Tasks', deadline: false, picture: 'home-tasks-check.png' },
  { id: 'home-dated', name: 'Personal Dated Tasks', deadline: true, picture: 'home-deadline-calendar.png' },
  { id: 'work-dated', name: 'Work With Deadline', deadline: true, picture: 'dated-calendar.png' },
  { id: 'work-undated', name: 'Work No Deadline', deadline: false, picture: 'undated-tray.png' },
];
const groceriesList = { id: 'groceries', name: 'Groceries', picture: 'shopping-basket.png' };
const otherShoppingList = { id: 'other', name: 'House shopping', picture: 'shopping-basket.png' };
const shoppingSections = new Set([groceriesList.id, otherShoppingList.id, 'monday', 'thursday']);
const pendingGroceryFiling = new Set();
const filingLists = [
  ...taskLists,
  { id: 'wishlist', name: 'Inbox' },

];
const hqLists = [
  ...filingLists,
  { id: "backburner", name:"Brain Bank" },
  { id: 'inbox', name: 'Inbox' },
  { id: 'properties', name: 'Properties' },
  { id: 'inspections', name: 'Inspections' },
  { id: 'changeovers', name: 'Changeovers' },
  { id: 'contractors', name: 'Contractors' },
  { id: 'clients', name: 'Clients' },
  doneList,
];
const taskGroups = [
  { title: 'Work', matches: isWorkName, dated: 'work-dated', undated: 'work-undated', datedList: 'datedWorkTasks', undatedList: 'undatedWorkTasks' },
  { title: 'Home', label: 'Personal', matches: name => /\b(?:personal|home)\b/i.test(name), dated: 'home-dated', undated: 'home-tasks', datedList: 'datedHomeTasks', undatedList: 'homeTaskList' },
];
const projectListIds = new Map(taskGroups.flatMap(group => [
  [group.dated, group.datedList], [group.undated, group.undatedList],
]));
const workSections = new Set(['properties', 'inspections', 'changeovers', 'contractors', 'clients']);
const localViews = new Map([['inbox', document.getElementById('localInbox')], ['wishlist', document.getElementById('oldWishListItems')]]);

function classifiedTaskIds(entries = readCapturedInbox()) {
  return new Set(entries.filter(item => item.source).map(item => item.source.id));
}

function sectionId(item) {
  if (item.dueDate && item.section === 'home-tasks') return 'home-dated';
  if (item.dueDate && item.section === 'work-undated') return 'work-dated';
  return item.section || 'inbox';
}

function storeCaptured(items) {
  localStorage.setItem('kathy_local_inbox', JSON.stringify(items));
  document.dispatchEvent(new Event('kathy-local-save'));
}

function confirmFiling(sourceList, target) {
  let list = sourceList;
  if (!sourceList.closest('#inbox')) {
    list = localViews.get(target.id) || document.getElementById(projectListIds.get(target.id));
    show(list.closest('.screen').id);
  }
  taskMessage(list).textContent = 'Filed in ' + target.name + '.';
}

function groceryDestination(list) {
  if (tickTickGroceries.projectId) return tickTickGroceries.projectId;
  const message = taskMessage(list);
  message.textContent = tickTickGroceries.status === 'missing'
    ? 'Create a list named Groceries in TickTick first.'
    : 'Open Groceries to refresh the TickTick connection, then try again.';
}

function moveToOtherShopping(list, identity, title, file) {
  const message = taskMessage(list);
  try {
    const week = addInboxItemToOtherShopping(identity, title);
    file();
    message.textContent = 'Moved to House shopping (' + week + ').';
  } catch {
    message.textContent = 'Could not finish moving this item. Try again.';
  }
}

function fileLocally(item, target, dueDate) {
  const items = readCapturedInbox();
  const index = item.id ? items.findIndex(entry => entry.id === item.id) : -1;
  const saved = { ...item, section: target.id, dueDate: target.deadline === false ? undefined : dueDate, id: item.id || crypto.randomUUID() };
  if (index !== -1) items.splice(index, 1);
  items.unshift(saved);
  storeCaptured(items);
  renderLocalInbox();
}

let currentTasks = [];
let tinyLifeTaskSnapshot = { day: "", items: [] };
let lastTaskDay;
let cabinetTaskView = 'all';
let cabinetTaskGroups = [];
let cabinetWeekEnd = '';

function setCabinetCounts(counts) {
  for (const target of document.querySelectorAll('[data-cabinet-count]')) {
    if (Object.hasOwn(counts, target.dataset.cabinetCount)) {
      target.textContent = counts[target.dataset.cabinetCount];
    }
  }
}

function cabinetTaskDue(task) {
  return taskDateKey(task.dueDate);
}

function cabinetTaskInWeek(task, start, end) {
  return [cabinetTaskDue(task), taskDateKey(task.startDate)].some(key => key && key >= start && key < end);
}

// The same stored task may appear in the diary and Tasks; identify it by source, not title.
function cabinetTaskIdentity(task) {
  if(task.localItem?.id)return JSON.stringify(['local',task.localItem.id]);
  return task.id&&task.projectId?JSON.stringify(['tick',task.projectId,task.id]):'';
}

function renderCabinetTaskLists() {
  const title = task => task.localItem?.title || task.title || '';
  const query = document.getElementById('cabinetTaskSearch').value.trim().toLocaleLowerCase();
  const today = todayKey();
  const filters = {
    all: () => true,
    work: (_, group) => group === 'work',
    home: (_, group) => group === 'home',
    today: task => cabinetTaskDue(task) === today,
    week: task => cabinetTaskInWeek(task, today, cabinetWeekEnd),
    undated: task => !taskDateKey(task.dueDate)&&!taskDateKey(task.startDate),
  };
  for (const { key, group, items } of cabinetTaskGroups) {
    const matches = items.filter(task => filters[cabinetTaskView](task, key) && title(task).toLocaleLowerCase().includes(query));
    const panel = document.getElementById(key === 'work' ? 'cabinetWorkTaskPanel' : 'cabinetHomeTaskPanel');
    panel.hidden = (cabinetTaskView === 'work' || cabinetTaskView === 'home') && cabinetTaskView !== key;
    renderProjectTasks(group, matches);
  }
}

document.getElementById('cabinetTaskSearch').addEventListener('input', renderCabinetTaskLists);
const hqTaskFilter = document.getElementById('hqTaskFilter');
function selectTaskFilter(value) {
  cabinetTaskView = value;
  hqTaskFilter.value = value;
  for (const filter of document.querySelectorAll('[data-cabinet-filter]')) {
    filter.setAttribute('aria-pressed', String(filter.dataset.cabinetFilter === cabinetTaskView));
  }
  renderCabinetTaskLists();
}
hqTaskFilter.onchange = () => selectTaskFilter(hqTaskFilter.value);
for (const button of document.querySelectorAll('[data-cabinet-filter]')) {
  button.addEventListener('click', () => selectTaskFilter(button.dataset.cabinetFilter));
}

function renderTaskOverview(tasks = currentTasks) {
  currentTasks = tasks.map(normaliseTaskDates);
  const entries = readCapturedInbox();
  document.getElementById('oldWishList').hidden = !entries.some(item => sectionId(item) === 'wishlist');
  const filed = classifiedTaskIds(entries);
  const remote = currentTasks.filter(task => !filed.has(task.id));
  const local = entries.filter(item => {
    const section = sectionId(item);
    return section !== 'backburner' && section !== 'done' && !shoppingSections.has(section);
  }).map(item => {
    const time = /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(item.dueTime) ? item.dueTime : '';
    return {
      dueDate: item.dueDate ? item.dueDate + 'T' + (time || '12:00') : undefined,
      isAllDay: !time,
      localItem: item,
    };
  });
  const today = new Date();
  const first = dateKey(today);
  const endOfWeek = dateKey(thisWeekEnd(today));
  lastTaskDay = first;
  const all = remote.concat(local);
  const myDay = all.filter(task => {
    const due = cabinetTaskDue(task);
    return (due && due <= first) || dateKey(task.startDate) === first;
  });
  renderTasks('todayTasks', myDay, 'Nothing due today.');
  const priority = task => Number(task.priority) > 0;
  const isWithinWeek = key => key && key >= first && key < endOfWeek;
  const weekTasks = new Map();
  for (const task of all) {
    const date = isWithinWeek(dateKey(task.dueDate)) ? task.dueDate : task.startDate;
    const key = dateKey(date);
    if (!isWithinWeek(key)) continue;
    if (!weekTasks.has(key)) weekTasks.set(key, new Map());
    weekTasks.get(key).set(task, date);
  }
  for (const day of thisWeekDays(today)) {
    const dates = weekTasks.get(day.dataset.day) || new Map();
    renderTasks(day.querySelector('.compact-agenda-tasks').id, [...dates.keys()], 'No tasks scheduled.', task => dates.get(task));
  }

  const projects = taskGroups.map(group => {
    const items = remote.filter(task => taskGroups.find(candidate=>candidate.matches(task._projectName))===group).concat(
      local.filter(task => [group.dated, group.undated].includes(sectionId(task.localItem)) ||
        (group.title==='Work' && workSections.has(sectionId(task.localItem)))));
    return items;
  });
  const [work, home] = projects;
  const focus=work;
  renderTasks('focusTasks',focus.filter(t=>myDay.includes(t)),'No work tasks today.');
  const allWeek = [...weekTasks.values()].flatMap(dates => [...dates.keys()]);
  renderTasks('cabinetWeekFocus', allWeek.filter(priority), 'No priority tasks this week.');
  // One combined welcome agenda; the Work tab remains work-only.
  renderTasks('cabinetHomeToday', myDay, 'No tasks due or scheduled today.');

  cabinetWeekEnd = endOfWeek;
  cabinetTaskGroups = [
    { key: 'work', group: taskGroups[0], items: work },
    { key: 'home', group: taskGroups[1], items: home },
  ];
  const grouped = [...new Set(projects.flat())];
  setCabinetCounts({
    all: grouped.length,
    work: work.length,
    home: home.length,
    today: grouped.filter(task => cabinetTaskDue(task) === first).length,
    week: grouped.filter(task => cabinetTaskInWeek(task, first, endOfWeek)).length,
    undated: grouped.filter(task => !cabinetTaskDue(task)).length,
    backburner: entries.filter(item => sectionId(item) === 'backburner').length,
    todayTasks: myDay.length,
    weekTasks: allWeek.length,
  });
  renderCabinetTaskLists();
  tinyLifeTaskSnapshot = { day: first, items: myDay.flatMap(task => {
    const id = task.localItem?.id ? 'local:' + task.localItem.id : task.id ? 'tick:' + task.id : '';
    if (!id || !String(task.localItem?.title || task.title || '').trim()) return [];
    return [{ id, title: String(task.localItem?.title || task.title), group: focus.includes(task) ? 'Work' : 'Home',
      due: cabinetTaskDue(task), dueTime: !task.isAllDay && task.dueDate ? task.dueDate : '',
      priority: Number(task.priority) || 0 }];
  }) };
  document.dispatchEvent(new Event('tiny-life-tasks'));
}

// Keep the stored section IDs so existing tasks and backups stay compatible.
for (const group of taskGroups) {
  const list = document.getElementById(group.datedList);
  list.setAttribute('aria-label', (group.label||group.title) + ' dated tasks');
  document.getElementById(group.undatedList).setAttribute('aria-label',(group.label||group.title)+' undated tasks');
}

function renderProjectTasks({ datedList, undatedList }, tasks) {
  const dated = task => Boolean(taskDateKey(task.dueDate) || taskDateKey(task.startDate));
  renderTasks(datedList, tasks.filter(dated), 'No dated tasks.');
  renderTasks(undatedList, tasks.filter(task=>!dated(task)), 'No undated tasks.');
}

function renderLocalInbox() {
  const entries = readCapturedInbox();
  for (const [section, list] of localViews) {
    const items = entries.filter(item => sectionId(item) === section);
    list.hidden = section === 'inspections' && items.length === 0;
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = section === 'inbox' ? 'Nothing captured in Kathy HQ yet.' : 'Nothing added here yet.';
      list.replaceChildren(empty);
    } else {
      const cards = items.sort((a,b)=>(a.dueDate||'9999').localeCompare(b.dueDate||'9999')).map(item=>{
        const card=renderLocalTask(item,list);
        if(workSections.has(section))formatTaskRow(card,{localItem:item,dueDate:item.dueDate},false);
        return card;
      });
      if (section === 'inspections') {
        const heading = document.createElement('h3');
        heading.textContent = 'Previously saved in Kathy HQ';
        cards.unshift(heading);
      }
      list.replaceChildren(...cards);
    }
    shadeOpenTasks(list);
  }
  renderTaskOverview();
  document.dispatchEvent(new Event('kathy-local-inbox'));
}

const compactTaskDate = new Intl.DateTimeFormat('en-GB', { weekday:'short', day: 'numeric', month: 'short' });

function renderLocalTask(item, list) {
  const section = sectionId(item);
  const finished = section === 'done';
  const dueDate = taskDateValue(item.dueDate) ? new Date(item.dueDate + 'T12:00:00') : null;
  const label = finished ? 'Completed' : dueDate
    ? (list.id === 'todayTasks' ? compactTaskDate.format(dueDate) : dueDate.toLocaleDateString())
    : (item.source ? 'Filed from TickTick' : 'Saved in Kathy HQ');
  const group = taskGroups.find(candidate => candidate.dated === section || candidate.undated === section);
  const currentList = hqLists.find(candidate => candidate.id === section) || { id: section };
  const listLabel = currentList.name;
  const taskGroup = group?.title || (workSections.has(section) ? 'Work'
    : ['backburner', 'wishlist'].includes(section) ? 'Home' : finished ? item.completedGroup : undefined);
  const card = taskCard(item.title, label, dueDate, finished, finished ? undefined : listLabel, taskGroup);
  const fields = document.createElement('fieldset');
  fields.className = 'inbox-actions';
  fields.setAttribute('aria-label', 'Actions for ' + item.title);
  const identity = item.id || JSON.stringify([item.title, item.created]);
  const isSame = entry => item.id ? entry.id === item.id : entry.title === item.title && entry.created === item.created;
  const sourceTask = currentTickTickTasks.get(item.source?.id);
  const sourceDetails = sourceTask?.kind === 'CHECKLIST' ? sourceTask.desc : sourceTask?.content;
  fields.append(taskEditButton(list, { ...item, details: item.note ?? item.content ?? sourceDetails }, taskGroup, async (changes, original) => {
    const update = () => {
      const current = readCapturedInbox();
      const index = current.findIndex(isSame);
      if (index === -1) throw new Error('This task changed. Open it again before editing.');
      return { current, index };
    };
    const before = update();
    if (JSON.stringify(before.current[before.index]) !== JSON.stringify(item)) {
      throw new Error('This task changed. Open it again before editing.');
    }
    if (item.source && !finished) {
      let remote = currentTickTickTasks.get(item.source.id);
      if (!remote) {
        const project = await api('/project/' + encodeURIComponent(item.source.projectId) + '/data');
        remote = project.tasks?.find(task => task.id === item.source.id);
      }
      if (!remote) throw new Error('This task could not be found in TickTick.');
      await tickTickEdit({ ...remote, projectId: remote.projectId || item.source.projectId }, changes, original,
        sourceTask ? tickTickEditSnapshot(sourceTask) : original);
    }
    const { current, index } = update();
    const previous = current[index];
    if (JSON.stringify(previous) !== JSON.stringify(before.current[before.index])) {
      throw new Error('This local task changed while saving. Your draft is still open; reopen the task before retrying.');
    }
    const section = !finished && group ? (changes.due ? group.dated : group.undated) : previous.section;
    current[index] = {
      ...previous, id: previous.id || crypto.randomUUID(), title: changes.title,
      note: changes.details, dueDate: changes.due || undefined, section,
    };
    storeCaptured(current);
    renderLocalInbox();
    if (item.source && !finished) await loadTickTick();
  }));
  addTaskQuickFields(card, fields.querySelector('.task-edit-button'), { ...item, details: item.note ?? item.content ?? sourceDetails });
  if (finished) {
    card.append(fields);
    return card;
  }


  function updateFile(target, dueDate) {
    const items = readCapturedInbox();
    const index = items.findIndex(isSame);
    if (index === -1) return false;
    const moved = sectionId(items[index]) !== target.id;
    const updated = { ...items[index], section: target.id, dueDate: target.deadline === false ? undefined : dueDate };
    if (target.id === 'done' && taskGroup) updated.completedGroup = taskGroup;
    if (moved) {
      items.splice(index, 1);
      items.unshift(updated);
    } else {
      items[index] = updated;
    }
    storeCaptured(items);
    renderLocalInbox();
    loadTickTick();
    return true;
  }

  async function file(target) {
    if (pendingTasks.has(identity)) return;
    if (target === otherShoppingList) {
      if (!readCapturedInbox().some(entry => isSame(entry) && sectionId(entry) === 'inbox')) return;
      moveToOtherShopping(list, 'local:' + identity, item.title, () => updateFile(target, item.dueDate));
      return;
    }
    if (target === groceriesList) {
      if (!readCapturedInbox().some(entry => isSame(entry) && sectionId(entry) === 'inbox')) return;
      const destination = groceryDestination(list);
      if (!destination) return;
      const message = taskMessage(list);
      pendingTasks.add(identity);
      fields.disabled = true;
      message.textContent = 'Saving to TickTick…';
      try {
        if (!pendingGroceryFiling.has(identity)) {
          const action = item.source
            ? { action: 'move', taskId: item.source.id, projectId: item.source.projectId, destination }
            : { action: 'create', title: item.title, destination };
          await changeTickTickTask(action);
          pendingGroceryFiling.add(identity);
        }
        if (updateFile(target, item.dueDate)) message.textContent = 'Moved to Groceries.';
        pendingGroceryFiling.delete(identity);
      } catch (error) {
        message.textContent = pendingGroceryFiling.has(identity)
          ? 'Saved to Groceries. Try again to finish filing this Inbox item.'
          : error.message || 'Could not move this item to Groceries.';
      } finally {
        pendingTasks.delete(identity);
        fields.disabled = false;
      }
      return;
    }
    if (updateFile(target, item.dueDate)) confirmFiling(list, target);
  }

  async function saveDateOrDone(date, destination) {
    if (pendingTasks.has(identity) || !readCapturedInbox().some(isSame)) return;
    const message = taskMessage(list);
    const datedList = group ? taskLists.find(entry => entry.id === group.dated) : currentList;
    const target = date ? destination || datedList : doneList;
    pendingTasks.add(identity);
    fields.disabled = true;
    message.textContent = date ? 'Saving due date…' : 'Marking done…';
    try {
      if (item.source) {
        let task = currentTickTickTasks.get(item.source.id);
        if (!task && date) {
          const project = await api('/project/' + encodeURIComponent(item.source.projectId) + '/data');
          task = project.tasks?.find(entry => entry.id === item.source.id);
          if (!task) throw new Error('This task could not be found in TickTick.');
        }
        await changeTickTickTask({
          taskId: item.source.id, projectId: task?.projectId || item.source.projectId,
          ...(date ? { action: 'date', ...inboxDueDate(task, date) } : { action: 'complete' }),
        });
      }
      if (updateFile(target, date)) {
        if (destination) confirmFiling(list, destination);
        else message.textContent = date ? 'Due date saved.' : 'Marked done.';
      }
    } catch (error) {
      message.textContent = error.message || 'Could not save this change.';
    } finally {
      pendingTasks.delete(identity);
      fields.disabled = false;
    }
  }

  const { menu, picker } = taskFilingControls(dateKey(dueDate || NaN), section === 'inbox', file, saveDateOrDone, Boolean(list.closest('#inbox')));
  if (menu) fields.append(menu);
  const done = illustratedListButton(doneList);
  done.classList.add('done-link');
  done.onclick = () => saveDateOrDone();
  fields.append(picker, done);
  card.append(fields);
  return card;
}

function projectTaskChoices(input, saveTask) {
  const listStep = document.createElement('div');
  listStep.className = 'choice-pair task-add-list';
  listStep.setAttribute('role', 'group');
  listStep.setAttribute('aria-label', 'Choose a list');
  const dateStep = document.createElement('div');
  dateStep.className = 'task-add-date stack';
  dateStep.hidden = true;

  for (const group of taskGroups) {
    const choice = actionButton((group.label||group.title) + ' Tasks');
    choice.setAttribute('aria-pressed', 'false');
    choice.onclick = () => {
      if (!input.value.trim()) {
        input.focus();
        input.reportValidity();
        return;
      }
      for (const button of listStep.children) button.setAttribute('aria-pressed', String(button === choice));
      const noDate = actionButton('No date');
      const save = actionButton('Save task');
      let chosenDate;
      save.disabled = true;
      save.onclick = () => { if (chosenDate) saveTask(group.dated, chosenDate); };
      const picker = taskDateCalendar(null, '', date => {
        chosenDate = date;
        save.disabled = !date;
      });
      noDate.onclick = () => saveTask(group.undated);
      const actions = document.createElement('div');
      actions.className = 'backup-actions';
      actions.append(save, noDate);
      dateStep.replaceChildren(picker, actions);
      dateStep.hidden = false;
      picker.querySelector('[aria-current="date"]').focus();
    };
    listStep.append(choice);
  }

  function reset() {
    dateStep.hidden = true;
    dateStep.replaceChildren();
    for (const button of listStep.children) button.setAttribute('aria-pressed', 'false');
  }

  return { listStep, dateStep, reset };
}

function setupTaskSections() {
  for (const section of hqLists) {
    if (section.id === 'backburner' || section.id === 'wishlist' || section.id === 'inbox' || taskGroups.some(group => group.dated === section.id)) continue;
    const sharedList = document.getElementById(projectListIds.get(section.id));
    const screen = sharedList?.closest('.screen') || document.getElementById(section.id);
    const heading = screen.querySelector('h2');
    const listName = sharedList ? heading.textContent : section.name;
    if (['clients','properties','contractors','inspections','changeovers'].includes(section.id)) {
      const list = document.createElement('div');
      list.className = 'tasklist';
      localViews.set(section.id, list);
      screen.append(list);
      continue;
    }
    const tools = document.createElement('div');
    tools.className = 'local-tools';
    const add = actionButton(sharedList ? 'Add Task' : 'Add');
    const editor = document.createElement('form');
    editor.className = 'capture';
    editor.hidden = true;
    const label = document.createElement('label');
    label.textContent = sharedList ? 'Task name' : 'What would you like to add to ' + listName + '?';
    const input = document.createElement('input');
    input.required = true;
    input.maxLength = 4000;
    label.append(input);
    const save = document.createElement('button');
    save.type = 'submit';
    save.textContent = 'Save';
    editor.append(label);
    add.setAttribute('aria-expanded', 'false');
    add.onclick = () => {
      editor.hidden = !editor.hidden;
      add.setAttribute('aria-expanded', String(!editor.hidden));
      if (!editor.hidden) input.focus();
    };

    const list = sharedList || localViews.get(section.id) || document.createElement('div');
    list.className = 'tasklist';
    if (!sharedList && !localViews.has(section.id)) {
      screen.querySelector(':scope > .empty')?.remove();
      localViews.set(section.id, list);
      heading.after(tools, list);
    } else {
      heading.after(tools);
    }
    tools.append(add);
    tools.append(editor);
    function saveTask(target, date) {
      const title = input.value.trim();
      if (!title) {
        input.focus();
        input.reportValidity();
        return false;
      }
      fileLocally({ id: crypto.randomUUID(), title, created: Date.now() }, target, date);
      editor.reset();
      editor.hidden = true;
      add.setAttribute('aria-expanded', 'false');
      taskMessage(list).textContent = 'Added to ' + (sharedList ? taskGroups.find(g=>[g.dated,g.undated].includes(target.id)).title + ' Tasks' : listName) + '.';
      loadTickTick();
      return true;
    }

    if (sharedList) {
      const prompt = document.createElement('strong');
      prompt.textContent = 'Choose a list';
      const choices = projectTaskChoices(input, (id, date) => {
        if (saveTask(taskLists.find(target => target.id === id), date)) choices.reset();
      });
      editor.append(prompt, choices.listStep, choices.dateStep);
      editor.onsubmit = event => {
        event.preventDefault();
        choices.listStep.querySelector('button').focus();
      };
    } else {
      editor.append(save);
      editor.onsubmit = event => {
        event.preventDefault();
        saveTask(section);
      };
    }
  }
}

function dateChoices(label, choose) {
  const picker = document.createElement('details');
  const dateSummary = document.createElement('summary');
  dateSummary.textContent = label;
  const days = document.createElement('div');
  days.className = 'choice-grid date-grid';
  const dateNavigation = document.createElement('div');
  dateNavigation.className = 'choice-pair';
  const earlier = actionButton('Earlier dates');
  const later = actionButton('Later dates');
  dateNavigation.append(earlier, later);
  picker.append(dateSummary, days, dateNavigation);
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  let firstDay = today;
  const fullDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
  const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

  function renderDays() {
    days.replaceChildren(...Array.from({ length: 7 }, (_, index) => {
      const date = new Date(firstDay);
      date.setDate(date.getDate() + index);
      const key = dateKey(date);
      const relative = key === dateKey(today) ? 'Today' : key === dateKey(tomorrow) ? 'Tomorrow' : '';
      const choice = actionButton(relative || weekday.format(date));
      choice.dataset.weekday = date.getDay();
      choice.setAttribute('aria-label', (relative ? relative + ' · ' : '') + fullDate.format(date));
      const caption = document.createElement('small');
      caption.textContent = shortDate.format(date) +
        (date.getFullYear() === today.getFullYear() ? '' : ' ' + date.getFullYear());
      choice.append(caption);
      choice.onclick = () => choose(key);
      return choice;
    }));
  }

  picker.ontoggle = () => { if (picker.open) renderDays(); };
  earlier.onclick = () => {
    firstDay = new Date(firstDay);
    firstDay.setDate(firstDay.getDate() - 7);
    renderDays();
  };
  later.onclick = () => {
    firstDay = new Date(firstDay);
    firstDay.setDate(firstDay.getDate() + 7);
    renderDays();
  };
  return picker;
}

function taskDiaryRenderer(heading, list) {
  const dateLabel = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  let latestRequest = 0;
  return async day => {
    const request = ++latestRequest;
    heading.textContent = 'Diary · ' + dateLabel.format(new Date(day + 'T12:00:00'));
    list.textContent = 'Loading diary…';
    try {
      const { events, message, timeFor } = await loadTaskDiary(day);
      if (request !== latestRequest) return;
      const rows = events.map(event => {
        const row = document.createElement('p');
        row.textContent = timeFor(event) + ' · ' + (event.summary || 'Untitled event');
        return row;
      });
      if (message || !rows.length) {
        const status = document.createElement('p');
        status.className = 'note';
        status.textContent = message || 'Nothing in the diary for this day.';
        rows.push(status);
      }
      list.replaceChildren(...rows);
    } catch {
      if (request === latestRequest) list.textContent = 'Your diary could not load.';
    }
  };
}

function taskDateCalendar(label, selected, choose) {
  const alwaysVisible = label === null;
  const picker = document.createElement(alwaysVisible ? 'div' : 'details');
  picker.className = 'task-date-picker';
  if (alwaysVisible) {
    picker.setAttribute('role', 'group');
    picker.setAttribute('aria-label', 'Due date calendar');
  } else {
    const summary = document.createElement('summary');
    summary.textContent = label;
    picker.append(summary);
  }
  const header = document.createElement('div');
  header.className = 'task-month-header';
  const previous = actionButton('‹');
  const next = actionButton('›');
  previous.setAttribute('aria-label', 'Previous month');
  next.setAttribute('aria-label', 'Next month');
  const monthLabel = document.createElement('strong');
  monthLabel.setAttribute('aria-live', 'polite');
  header.append(previous, monthLabel, next);
  const days = document.createElement('div');
  days.className = 'task-month-grid';
  const today = new Date();
  const start = selected ? new Date(selected + 'T12:00:00') : today;
  const month = new Date(start.getFullYear(), start.getMonth(), 1, 12);
  const monthName = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
  const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
  const fullDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'full' });
  const layout = document.createElement('div');
  layout.className = 'task-calendar-layout';
  const monthControls = document.createElement('div');
  const preview = document.createElement('div');
  preview.className = 'task-diary-preview';
  const diaryTitle = document.createElement('h4');
  const diaryEvents = document.createElement('div');
  diaryEvents.setAttribute('aria-live', 'polite');
  preview.append(diaryTitle, diaryEvents);
  const showDiary = taskDiaryRenderer(diaryTitle, diaryEvents);
  const clear = actionButton('Remove due date');
  clear.classList.add('secondary-action');
  clear.hidden = !selected;
  clear.onclick = () => selectDate('');

  function selectDate(date) {
    selected = date;
    for (const button of days.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.date === date));
    }
    if (alwaysVisible) clear.hidden = !date;
    choose(date);
    showDiary(date || dateKey(today));
    if (!date) days.querySelector('[aria-current="date"], button')?.focus({ preventScroll: true });
    preview.scrollIntoView({ block: 'nearest' });
  }

  function renderMonth() {
    monthLabel.textContent = monthName.format(month);
    days.replaceChildren();
    for (let index = 0; index < 7; index++) {
      const heading = document.createElement('span');
      heading.textContent = weekday.format(new Date(2026, 0, 5 + index, 12));
      heading.setAttribute('aria-hidden', 'true');
      days.append(heading);
    }
    const lastDay = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    for (let day = 1; day <= lastDay; day++) {
      const date = new Date(month.getFullYear(), month.getMonth(), day, 12);
      const key = dateKey(date);
      const button = actionButton(String(day));
      button.setAttribute('aria-label', fullDate.format(date));
      button.dataset.date = key;
      button.setAttribute('aria-pressed', String(key === selected));
      if (key === dateKey(today)) button.setAttribute('aria-current', 'date');
      if (day === 1) button.style.gridColumnStart = String((month.getDay() + 6) % 7 + 1);
      button.onclick = () => selectDate(key);
      days.append(button);
    }
  }

  previous.onclick = () => { month.setMonth(month.getMonth() - 1); renderMonth(); };
  next.onclick = () => { month.setMonth(month.getMonth() + 1); renderMonth(); };
  monthControls.append(header, days);
  if (alwaysVisible) monthControls.append(clear);
  layout.append(monthControls, preview);
  picker.append(layout);
  function load() {
    if (!days.childElementCount) renderMonth();
    showDiary(selected || dateKey(today));
  }
  if (alwaysVisible) load();
  else picker.addEventListener('toggle', () => {
    if (picker.open) load();
  });
  return picker;
}

const inboxCardRevisions = new WeakMap();

function formatTaskRow(card,task,hideDay) {
  const fields=card.querySelector('.inbox-actions');
  const edit=fields?.querySelector('.task-edit-button');
  const done=fields?.querySelector('.done-link');
  if(!edit||!done||card.classList.contains('tinyRow'))return;
  const due=taskDateKey(task.dueDate);
  const title=card.querySelector('.task-heading strong');
  const info=edit;
  info.className='tinyInfo task-title-button task-edit-button';
  info.hidden=false;info.replaceChildren(title);
  const detail=task.localItem?.note||task.localItem?.content||task.content||task.desc;
  if(detail&&detail!==title.textContent){
    const small=document.createElement('small');small.textContent=detail;info.append(small);
  }
  if(due&&due<todayKey()){
    const tag=document.createElement('small');tag.textContent='Overdue · '+compactTaskDate.format(new Date(due+'T12:00:00'));info.append(tag);
  }
  const day=due||taskDateKey(task.startDate);
  const date=document.createElement(day?'time':'span');
  date.className='tiny-task-date';
  if(day){date.dateTime=day;date.textContent=compactTaskDate.format(new Date(day+'T12:00:00'));}
  else date.setAttribute('aria-hidden','true');
  card.onclick=e=>{
    if(e.target.closest('button,a,input,select,textarea,summary'))return;
    edit.click();
    if(taskEditor.open&&e.target.closest('time'))taskEditDate.focus({preventScroll:true});
  };
  done.textContent='Done';
  fields.replaceChildren(done);
  card.classList.add('tinyRow');
  if(hideDay)card.classList.add('noDay');
  card.replaceChildren(...(hideDay?[]:[date]),info,fields);
}

function renderTasks(id, tasks, emptyText, weekDate) {
  const list = document.getElementById(id);
  if (!tasks.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = emptyText;
    list.replaceChildren(empty);
    shadeOpenTasks(list);
    return;
  }
  const isTodayList = id === 'todayTasks';
  const isAllTasksList = list.hasAttribute('data-cabinet-task-list');
  const today = todayKey();
  function todayDate(task) {
    return task.dueDate && dateKey(task.dueDate) <= today ? task.dueDate : task.startDate;
  }
  const agendaDate = isTodayList ? todayDate : weekDate;
  function taskClock(task, value) {
    if (!taskDateValue(value) || task.isAllDay) return '';
    return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(new Date(value));
  }
  function compactTask(card, task) {
    const value = agendaDate(task);
    const day = taskDateKey(value);
    const time = taskClock(task, value);
    const when = document.createElement('span');
    when.className = 'today-task-when';
    when.textContent = isTodayList && day && day !== today
      ? compactTaskDate.format(new Date(value)) + (time ? ' · ' + time : '')
      : time || 'No time';
    const heading = card.querySelector('.task-heading');
    const name = heading.querySelector('strong');
    const fields = card.querySelector('.inbox-actions');
    const quickFields = card.querySelector('.task-quick-fields');
    const entry = fields?.querySelector('.task-edit-button') || document.createElement('div');
    entry.className = 'today-task-summary';
    entry.replaceChildren(when, name);
    if (card.dataset.taskGroup) {
      const group = document.createElement('span');
      group.className = 'today-task-group';
      group.textContent = card.dataset.taskGroup==='Home'?'Personal':card.dataset.taskGroup;
      entry.append(group);
    }
    card.replaceChildren(entry);
    if (quickFields) card.append(quickFields);
    if (fields?.childElementCount) {
      const details = document.createElement('details');
      details.className = 'today-task-actions';
      const summary = document.createElement('summary');
      summary.textContent = '⋯';
      summary.setAttribute('aria-label', 'Task actions: ' + name.textContent);
      details.append(summary, fields);
      card.append(details);
    }
    return card;
  }
  const deadlineTime = task => Date.parse(task.dueDate);
  const ordered = [...tasks].sort((a, b) => {
    if(['datedWorkTasks','datedHomeTasks','undatedWorkTasks','homeTaskList'].includes(id)){
      const left=Date.parse(a.dueDate||a.startDate),right=Date.parse(b.dueDate||b.startDate);
      const byDate=(Number.isFinite(left)?left:Number.MAX_VALUE)-(Number.isFinite(right)?right:Number.MAX_VALUE);
      return byDate||String(a.localItem?.title||a.title||'').localeCompare(String(b.localItem?.title||b.title||''));
    }
    if (agendaDate) {
      const left = agendaDate(a);
      const right = agendaDate(b);
      const dayOrder = taskDateKey(left).localeCompare(taskDateKey(right));
      return dayOrder || (!!taskClock(b, right) - !!taskClock(a, left)) || Date.parse(left) - Date.parse(right);
    }
    const rank=t=>!t.dueDate?3:taskDateKey(t.dueDate)<today?2:taskDateKey(t.dueDate)===today?0:1;
    if(rank(a)!==rank(b))return rank(a)-rank(b);
    const first = deadlineTime(a);
    const second = deadlineTime(b);
    return (Number.isFinite(first) ? first : Number.MAX_VALUE) -
      (Number.isFinite(second) ? second : Number.MAX_VALUE);
  });
  const existing = id === 'tickInbox'
    ? new Map([...list.children].map(card => [card.dataset.tickTask, card]))
    : null;
  const cards = ordered.map(task => {
    if (task.localItem) return renderLocalTask(task.localItem, list);
    const identity = task.projectId + '/' + task.id;
    const revision = existing && task.id && task.projectId
      ? JSON.stringify([task.title, task.dueDate, task.startDate, task.isAllDay, task.timeZone, task.content, task.desc, task.description, task.kind])
      : null;
    const cached = existing?.get(identity);
    if (revision && cached && inboxCardRevisions.get(cached) === revision) {
      cached.dataset.taskStatus = taskStatus(task.dueDate);
      return cached;
    }
    function subtitle() {
      if (isTodayList) {
        const due = taskDateKey(task.dueDate);
        const scheduled = due && due <= today ? task.dueDate : task.startDate;
        if (scheduled) return compactTaskDate.format(new Date(scheduled));
      }
      if (taskDateValue(task.dueDate)) return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(new Date(taskDateKey(task.dueDate) + 'T12:00:00'));
      if (taskDateValue(task.startDate)) return 'Starts ' + new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(new Date(taskDateKey(task.startDate) + 'T12:00:00'));
      return 'No deadline';
    }
    const group = taskGroups.find(group => group.matches(task._projectName));
    const inInbox = id === 'tickInbox' || task._projectName === 'Inbox' || /^inbox/i.test(task.projectId || '');
    const listLabel = inInbox ? 'Inbox' : task._projectName;
    const taskGroup = group?.title || (id === 'groceryTaskList' ? 'Home' : undefined);
    const card = taskCard(task.title, subtitle(), task.dueDate, false, listLabel, taskGroup);
    if (id === 'todayTasks' && !task.isAllDay) {
      const time = [task.startDate, task.dueDate].find(value => dateKey(value) === today && Date.parse(value) >= Date.now());
      if (time) card.dataset.nextTime = Date.parse(time);
    }
    if (!task.id || !task.projectId) {
      addTaskQuickFields(card, null, task);
      return card;
    }
    if (revision) {
      card.dataset.tickTask = identity;
      inboxCardRevisions.set(card, revision);
    }

    const fields = document.createElement('fieldset');
    fields.className = 'inbox-actions';
    fields.setAttribute('aria-label', 'Actions for ' + task.title);
    fields.append(taskEditButton(list, { ...task, details: task.kind === 'CHECKLIST' ? task.desc : task.content },
      taskGroup, async (changes, original) => {
        if (pendingTasks.has(identity)) throw new Error('Another change to this task is still saving.');
        pendingTasks.add(identity);
        try {
          await tickTickEdit(currentTickTickTasks.get(task.id) || task, changes, original);
          await loadTickTick();
        } finally { pendingTasks.delete(identity); }
      }));
    addTaskQuickFields(card, fields.querySelector('.task-edit-button'), { ...task, details: task.kind === 'CHECKLIST' ? task.desc : task.content });

    async function save({ action, ...changes }, success, destination) {
      if (pendingTasks.has(identity)) return;
      const message = taskMessage(list);
      pendingTasks.add(identity);
      fields.disabled = true;
      message.textContent = 'Saving to TickTick…';
      try {
        await changeTickTickTask({ taskId: task.id, projectId: task.projectId, action, ...changes });
        if (action === 'complete') {
          fileLocally({
            id: 'ticktick:' + task.id, title: task.title, created: Date.now(),
            source: { id: task.id, projectId: task.projectId },
          }, doneList);
        } else if (action === 'date') {
          Object.assign(task, changes);
          if (destination) placeTask(destination);
          else {
            picker.open = false;
            card.dataset.taskStatus = taskStatus(task.dueDate);
            shadeOpenTasks(list);
            const subtitleLine = card.querySelector('.task-heading small');
            if (subtitleLine) subtitleLine.textContent = subtitle();
            renderTaskOverview();
          }
        }
        if (!destination) message.textContent = success;
        await loadTickTick();
      } catch (error) {
        message.textContent = error.message || 'Could not save to TickTick.';
      } finally {
        pendingTasks.delete(identity);
        fields.disabled = false;
      }
    }

    function placeTask(target) {
      fileLocally({
        id: 'ticktick:' + task.id, title: task.title, created: Date.now(),
        source: { id: task.id, projectId: task.projectId },
      }, target, task.dueDate && dateKey(task.dueDate));
      confirmFiling(list, target);
      card.remove();
      if (id === 'tickInbox' && !list.children.length) {
        renderTasks('tickInbox', [], 'No open TickTick Inbox tasks.');
      } else {
        shadeOpenTasks(list);
      }
    }

    const { menu, picker } = taskFilingControls(task.dueDate && dateKey(task.dueDate), inInbox, target => {
      if (pendingTasks.has(identity)) return;
      if (target === otherShoppingList) {
        if (classifiedTaskIds().has(task.id)) return;
        moveToOtherShopping(list, 'ticktick:' + task.id, task.title, () => placeTask(target));
        loadTickTick();
        return;
      }
      if (target === groceriesList) {
        const destination = groceryDestination(list);
        if (destination) save({ action: 'move', destination }, 'Moved to Groceries.');
        return;
      }
      placeTask(target);
      loadTickTick();
    }, (date, destination) => save({ action: 'date', ...inboxDueDate(task, date) }, 'Due date saved.', destination), id === 'tickInbox');
    if (menu) fields.append(menu);

    const done = illustratedListButton(doneList);
    done.classList.add('done-link');
    done.onclick = () => save({ action: 'complete' }, 'Marked done in TickTick.');
    fields.append(picker, done);
    card.append(fields);
    return card;
  });
  if(id!=='tickInbox') cards.forEach((card,i)=>{
    card.dataset.taskIdentity=cabinetTaskIdentity(ordered[i]);
    formatTaskRow(card,ordered[i],!!agendaDate||id==='cabinetHomeToday'||id==='focusTasks'||id==='homeTaskList'||id==='undatedWorkTasks');
  });
  if (cards.length !== list.children.length || cards.some((card, index) => card !== list.children[index])) {
    list.replaceChildren(...cards);
  }
  shadeOpenTasks(list);
}

// iOS can resume a saved web app without reloading it. Refresh the real
// TickTick Inbox when it is opened or HQ returns to the foreground.
let tickTickRefreshTimer;
let lastAutomaticTickTickRefresh = Date.now();
function scheduleTickTickRefresh() {
  if (document.hidden) return;
  clearTimeout(tickTickRefreshTimer);
  const delay = Math.max(0, 1500 - (Date.now() - lastAutomaticTickTickRefresh));
  tickTickRefreshTimer = setTimeout(() => {
    if (document.hidden) return;
    lastAutomaticTickTickRefresh = Date.now();
    loadTickTick();
  }, delay);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (lastTaskDay !== todayKey()) renderTaskOverview();
  scheduleTickTickRefresh();
});
window.addEventListener('pageshow', event => {
  if (event.persisted) scheduleTickTickRefresh();
});
window.addEventListener('online', scheduleTickTickRefresh);
document.getElementById('wishlist').addEventListener('screen-shown', scheduleTickTickRefresh);
document.getElementById('syncNow').addEventListener('click', scheduleTickTickRefresh);

setupTaskSections();
renderLocalInbox();
loadTickTick();
window.addEventListener('storage', event => {
  if (event.key === 'kathy_local_inbox') renderLocalInbox();
});
document.addEventListener('kathy-data-restored', renderLocalInbox);
document.addEventListener('kathy-sync-applied', renderLocalInbox);

