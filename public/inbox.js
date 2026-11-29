function tickTickDate(date) {
  return date.toISOString().replace(/\.\d{3}Z$/, '.000+0000');
}

function inboxDueDate(task, value) {
  const [year, month, day] = value.split('-').map(Number);
  const previous = new Date(task.dueDate || task.startDate || NaN);
  const hasTime = !task.isAllDay && !Number.isNaN(previous.getTime());
  const due = new Date(year, month - 1, day, hasTime ? previous.getHours() : 0, hasTime ? previous.getMinutes() : 0);
  const start = new Date(task.startDate || NaN);
  const update = { dueDate: tickTickDate(due) };
  if (Number.isNaN(start.getTime()) || start > due) update.startDate = update.dueDate;
  if (!task.dueDate && !task.startDate) {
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
  currentTickTickTasks = new Map(tasks.filter(task => task.id).map(task => [task.id, task]));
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
  const picture = document.querySelector('.tile[data-go="' + target.id + '"] img');
  if (picture) button.prepend(picture.cloneNode());
  return button;
}

function listChoices(targets, onChoose, label = 'Move to a list') {
  const menu = document.createElement('details');
  menu.className = 'file-task';
  const summary = document.createElement('summary');
  summary.textContent = label;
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

function taskCard(title, subtitle) {
  const card = document.createElement('article');
  card.className = 'task inbox-item';
  const heading = document.createElement('div');
  heading.className = 'task-heading';
  const name = document.createElement('strong');
  name.textContent = title;
  const note = document.createElement('small');
  note.textContent = subtitle;
  heading.append(name, note);
  card.append(heading);
  return card;
}

const doneList = { id: 'done', name: 'Done' };
const taskLists = [
  { id: 'home-tasks', name: 'Home Tasks No Deadline', deadline: false },
  { id: 'home-dated', name: 'Home Tasks Deadline', deadline: true },
  { id: 'work-dated', name: 'Work With Deadline', deadline: true },
  { id: 'work-undated', name: 'Work No Deadline', deadline: false },
];
const filingLists = [
  ...taskLists,
  { id: 'wishlist', name: 'Wish List' },
  { id: 'backburner', name: 'Back Burner' },
];
const hqLists = [
  ...filingLists,
  { id: 'inbox', name: 'Inbox' },
  { id: 'properties', name: 'Properties' },
  { id: 'inspections', name: 'Inspections' },
  { id: 'changeovers', name: 'Changeovers' },
  { id: 'contractors', name: 'Contractors' },
  { id: 'clients', name: 'Clients' },
  doneList,
];
const localViews = new Map([['inbox', document.getElementById('localInbox')]]);
function classifiedTaskIds() {
  return new Set(readCapturedInbox().filter(item => item.source).map(item => item.source.id));
}

function localDatedTasks() {
  return readCapturedInbox().filter(item => item.dueDate && sectionId(item) !== 'done').map(item => ({
    dueDate: item.dueDate + 'T12:00:00',
    localItem: item,
  }));
}

function sectionId(item) {
  if (item.dueDate && item.section === 'home-tasks') return 'home-dated';
  if (item.dueDate && item.section === 'work-undated') return 'work-dated';
  return item.section || 'inbox';
}

function storeCaptured(items) {
  localStorage.setItem('kathy_local_inbox', JSON.stringify(items));
}

function openFiledList(target, message) {
  show(target.id);
  taskMessage(localViews.get(target.id)).textContent = message + target.name + '.';
}

function fileLocally(item, target, dueDate) {
  const items = readCapturedInbox();
  const index = items.findIndex(entry => entry.id === item.id);
  const saved = { ...item, section: target.id, dueDate: target.deadline === false ? undefined : dueDate, id: item.id || crypto.randomUUID() };
  if (index !== -1) items.splice(index, 1);
  items.unshift(saved);
  storeCaptured(items);
  renderLocalInbox();
}

function renderLocalInbox() {
  const entries = readCapturedInbox();
  for (const [section, list] of localViews) {
    const items = entries.filter(item => sectionId(item) === section);
    const hasOtherTasks = taskLists.some(target => target.id === section) || section === 'inspections';
    list.hidden = hasOtherTasks && items.length === 0;
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = section === 'inbox' ? 'Nothing captured in Kathy HQ yet.' : 'Nothing added here yet.';
      list.replaceChildren(empty);
    } else {
      const cards = items.map(item => renderLocalTask(item, list));
      if (section === 'inspections') {
        const heading = document.createElement('h3');
        heading.textContent = 'Previously saved in Kathy HQ';
        cards.unshift(heading);
      }
      list.replaceChildren(...cards);
    }
  }
}

function renderLocalTask(item, list) {
  const label = sectionId(item) === 'done' ? 'Completed' : item.dueDate
    ? new Date(item.dueDate + 'T12:00:00').toLocaleDateString()
    : (item.source ? 'Filed from TickTick' : 'Saved in Kathy HQ');
  const card = taskCard(item.title, label);
  if (sectionId(item) === 'done' && item.source) return card;
  const fields = document.createElement('fieldset');
  fields.className = 'inbox-actions';
  fields.setAttribute('aria-label', 'File ' + item.title);
  const identity = item.id || JSON.stringify([item.title, item.created]);
  const isSame = entry => item.id ? entry.id === item.id : entry.title === item.title && entry.created === item.created;

  function updateFile(target, dueDate) {
    const items = readCapturedInbox();
    const index = items.findIndex(isSame);
    if (index === -1) return false;
    const moved = sectionId(items[index]) !== target.id;
    const updated = { ...items[index], section: target.id, dueDate: target.deadline === false ? undefined : dueDate };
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

  const section = sectionId(item);
  fields.append(listChoices(taskLists, target => {
    if (pendingTasks.has(identity)) return;
    if (target.id === section) {
      taskMessage(list).textContent = 'Already in ' + target.name + '.';
      return;
    }
    if (updateFile(target, item.dueDate)) openFiledList(target, 'Filed in ');
  }));

  async function saveDateOrDone(date) {
    if (pendingTasks.has(identity) || !readCapturedInbox().some(isSame)) return;
    const message = taskMessage(list);
    const target = date ? filingLists.find(entry => entry.id === section) : doneList;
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
        message.textContent = date ? 'Due date saved.' : 'Marked done.';
      }
    } catch (error) {
      message.textContent = error.message || 'Could not save this change.';
    } finally {
      pendingTasks.delete(identity);
      fields.disabled = false;
    }
  }

  if (filingLists.some(target => target.id === section && target.deadline !== false)) {
    fields.append(dateChoices('Set due date', date => saveDateOrDone(date)));
  }
  if (sectionId(item) !== 'done') {
    const done = illustratedListButton(doneList);
    done.classList.add('done-link');
    done.onclick = () => saveDateOrDone();
    fields.append(done);
  }
  card.append(fields);
  return card;
}

function setupTaskSections() {
  for (const section of hqLists) {
    const screen = document.getElementById(section.id);
    const heading = screen.querySelector('h2');
    if (section.id === 'inspections') {
      const list = document.createElement('div');
      list.className = 'tasklist';
      localViews.set(section.id, list);
      screen.append(list);
      continue;
    }
    const tools = document.createElement('div');
    tools.className = 'local-tools';
    const add = actionButton('Add');
    const editor = document.createElement('form');
    editor.className = 'capture';
    editor.hidden = true;
    const label = document.createElement('label');
    label.textContent = 'What would you like to add to ' + section.name + '?';
    const input = document.createElement('input');
    input.required = true;
    input.maxLength = 4000;
    label.append(input);
    const save = document.createElement('button');
    save.type = 'submit';
    save.textContent = 'Save';
    editor.append(label, save);
    add.setAttribute('aria-expanded', 'false');
    add.onclick = () => {
      editor.hidden = !editor.hidden;
      add.setAttribute('aria-expanded', String(!editor.hidden));
      if (!editor.hidden) input.focus();
    };

    const list = localViews.get(section.id) || document.createElement('div');
    list.className = 'tasklist';
    if (!localViews.has(section.id)) {
      screen.querySelector(':scope > .empty')?.remove();
      localViews.set(section.id, list);
      heading.after(tools, list);
    } else {
      heading.after(tools);
    }
    tools.append(add);
    if (section.id === 'inbox') {
      const done = illustratedListButton(doneList);
      done.classList.add('done-link');
      done.onclick = () => show('done');
      tools.classList.add('inbox-tools');
      tools.append(done);
    }
    tools.append(editor);
    editor.onsubmit = event => {
      event.preventDefault();
      const title = input.value.trim();
      if (!title) return;
      fileLocally({ id: crypto.randomUUID(), title, created: Date.now() }, section);
      editor.reset();
      editor.hidden = true;
      add.setAttribute('aria-expanded', 'false');
      taskMessage(list).textContent = 'Added to ' + section.name + '.';
      loadTickTick();
    };
  }

  const capture = document.getElementById('capture');
  const input = document.getElementById('captureText');
  capture.onsubmit = event => {
    event.preventDefault();
    const menu = capture.querySelector('.file-task');
    if (input.value.trim() && menu) menu.open = true;
  };
  document.getElementById('captureToggle').addEventListener('click', () => {
    if (capture.hidden) return;
    capture.querySelector('.file-task')?.remove();
    const menu = listChoices(filingLists, target => {
      const title = input.value.trim();
      if (!title) { input.focus(); return; }
      fileLocally({ id: crypto.randomUUID(), title, created: Date.now() }, target);
      capture.reset();
      showCapture(false);
      openFiledList(target, 'Added to ');
      loadTickTick();
    }, 'Choose where it goes');
    capture.append(menu);
  });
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

function renderTasks(id, tasks, emptyText) {
  const list = document.getElementById(id);
  if (!tasks.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = emptyText;
    list.replaceChildren(empty);
    return;
  }
  const ordered = [...tasks].sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
  list.replaceChildren(...ordered.map(task => {
    if (task.localItem) return renderLocalTask(task.localItem, list);
    const due = task.dueDate ? new Date(task.dueDate).toLocaleDateString() : 'No deadline';
    const card = taskCard(task.title, due + (id === 'tickInbox' || !task._projectName ? '' : ' · ' + task._projectName));
    if (!task.id || !task.projectId) return card;

    const fields = document.createElement('fieldset');
    fields.className = 'inbox-actions';
    fields.setAttribute('aria-label', 'Actions for ' + task.title);

    async function save(input, success) {
      const identity = task.projectId + '/' + task.id;
      if (pendingTasks.has(identity)) return;
      const message = taskMessage(list);
      pendingTasks.add(identity);
      fields.disabled = true;
      message.textContent = 'Saving to TickTick…';
      try {
        await changeTickTickTask({ taskId: task.id, projectId: task.projectId, ...input });
        if (input.action === 'complete') {
          fileLocally({
            id: 'ticktick:' + task.id, title: task.title, created: Date.now(),
            source: { id: task.id, projectId: task.projectId },
          }, doneList);
        }
        message.textContent = success;
        await loadTickTick();
      } catch (error) {
        message.textContent = error.message || 'Could not save to TickTick.';
      } finally {
        pendingTasks.delete(identity);
        fields.disabled = false;
      }
    }

    fields.append(listChoices(taskLists, target => {
      if (pendingTasks.has(task.projectId + '/' + task.id)) return;
      fileLocally({
        id: 'ticktick:' + task.id, title: task.title, created: Date.now(),
        source: { id: task.id, projectId: task.projectId },
      }, target, task.dueDate && dateKey(task.dueDate));
      openFiledList(target, 'Filed in ');
      card.remove();
      loadTickTick();
    }));

    const done = illustratedListButton(doneList);
    done.classList.add('done-link');
    done.onclick = () => save({ action: 'complete' }, 'Marked done in TickTick.');
    fields.append(done);
    card.append(fields);
    return card;
  }));
}

setupTaskSections();
renderLocalInbox();
loadTickTick();
