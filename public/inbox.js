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
    throw new Error(input.action === 'create'
      ? 'Could not confirm the filing. Check the destination list in TickTick before trying again.'
      : 'Could not confirm the change. Refresh before trying again.');
  });
  const data = await response.json();
  if (response.status === 401) localStorage.removeItem('ticktick_access_token');
  if (!response.ok) throw new Error(data.error);
}

let taskLists = [];
const pendingTasks = new Set();

function setTaskLists(projects, inboxId) {
  const lists = projects.filter(project => !project.closed && !/^inbox/i.test(project.id));
  taskLists = inboxId ? [{ id: inboxId, name: 'Inbox' }, ...lists] : lists;
  renderLocalInbox();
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

function listChoices(local, external, onChoose, label = 'Move to a list') {
  const menu = document.createElement('details');
  menu.className = 'file-task';
  const summary = document.createElement('summary');
  summary.textContent = label;
  menu.append(summary);
  menu.ontoggle = () => {
    if (!menu.open || menu.children.length > 1) return;
    for (const [name, targets, isExternal] of [['Kathy HQ', local, false], ['TickTick', external, true]]) {
      if (!targets.length) continue;
      const group = document.createElement('div');
      group.className = 'choice-grid';
      const heading = document.createElement('strong');
      heading.textContent = name;
      group.append(heading);
      targets.forEach((project, index) => {
        const button = actionButton(project.name);
        button.dataset.tone = isExternal ? ['blue', 'teal', 'pink', 'plum', 'orange'][index % 5] : project.tone;
        button.setAttribute('aria-label', !isExternal && project.id === 'done' ? 'Done' : 'Move to ' + project.name);
        button.onclick = () => onChoose({ ...project, external: isExternal });
        group.append(button);
      });
      menu.append(group);
    }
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

const doneList = { id: 'done', name: 'Done', tone: 'green' };
const hqLists = [
  doneList,
  { id: 'inbox', name: 'Inbox', tone: 'navy' },
  { id: 'work-dated', name: 'Dated Work Tasks', dated: true, tone: 'blue' },
  { id: 'work-undated', name: 'Work Without a Deadline', tone: 'plum' },
  { id: 'properties', name: 'Properties', tone: 'pink' },
  { id: 'inspections', name: 'Inspections', tone: 'teal' },
  { id: 'changeovers', name: 'Changeovers', tone: 'orange' },
  { id: 'contractors', name: 'Contractors', tone: 'slate' },
  { id: 'home-tasks', name: 'Home Tasks', tone: 'olive' },
  { id: 'wishlist', name: 'Wish List', tone: 'violet' },
  { id: 'backburner', name: 'Back Burner', tone: 'red' },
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
  return item.section || 'inbox';
}

function storeCaptured(items) {
  localStorage.setItem('kathy_local_inbox', JSON.stringify(items));
}

function setLocalDate(target, existing, container, onDate) {
  container.querySelector('.local-date-choice')?.remove();
  if (target.dated && !existing) {
    const picker = dateChoices('Choose a due date for ' + target.name, onDate);
    picker.classList.add('local-date-choice');
    picker.open = true;
    container.append(picker);
    picker.querySelector('summary').focus();
    return;
  }
  onDate(existing);
}

function fileLocally(item, target, dueDate) {
  const items = readCapturedInbox();
  const index = items.findIndex(entry => entry.id === item.id);
  const saved = { ...item, section: target.id, dueDate, id: item.id || crypto.randomUUID() };
  if (index === -1) items.unshift(saved);
  else items[index] = saved;
  storeCaptured(items);
  renderLocalInbox();
}

function renderLocalInbox() {
  const entries = readCapturedInbox();
  for (const [section, list] of localViews) {
    const items = entries.filter(item => sectionId(item) === section);
    const hasOtherTasks = ['work-dated', 'work-undated', 'home-tasks'].includes(section);
    list.hidden = hasOtherTasks && items.length === 0;
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = section === 'inbox' ? 'Nothing captured in Kathy HQ yet.' : 'Nothing added here yet.';
      list.replaceChildren(empty);
    } else {
      list.replaceChildren(...items.map(item => renderLocalTask(item, list)));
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

  async function sendToTickTick(project) {
    if (pendingTasks.has(identity) || !readCapturedInbox().some(isSame)) return;
    const message = taskMessage(list);
    pendingTasks.add(identity);
    fields.disabled = true;
    message.textContent = 'Filing in ' + project.name + '…';
    try {
      if (!item.source) {
        await changeTickTickTask({ action: 'create', destination: project.id, title: item.title });
      } else if (item.source.projectId !== project.id) {
        await changeTickTickTask({ action: 'move', projectId: item.source.projectId, taskId: item.source.id, destination: project.id });
      } else {
        const current = await api('/project/' + encodeURIComponent(project.id) + '/data');
        if (!current.tasks?.some(task => task.id === item.source.id && task.status !== 2)) {
          throw new Error('This task is no longer in that TickTick list.');
        }
      }
      const items = readCapturedInbox();
      const index = items.findIndex(isSame);
      if (index !== -1) items.splice(index, 1);
      storeCaptured(items);
      message.textContent = 'Filed in ' + project.name + '.';
      renderLocalInbox();
      await loadTickTick();
    } catch (error) {
      message.textContent = error.message || 'Check the destination list in TickTick before trying again.';
    } finally {
      pendingTasks.delete(identity);
      fields.disabled = false;
    }
  }

  function placeLocally(target, due) {
    const items = readCapturedInbox();
    const index = items.findIndex(isSame);
    if (index < 0) return;
    items[index] = { ...items[index], section: target.id, dueDate: due };
    storeCaptured(items);
    taskMessage(list).textContent = target.id === 'done' ? 'Marked done.' : 'Filed in ' + target.name + '.';
    renderLocalInbox();
    loadTickTick();
  }

  async function completeInTickTick() {
    const message = taskMessage(list);
    if (pendingTasks.has(identity)) return;
    pendingTasks.add(identity);
    fields.disabled = true;
    message.textContent = 'Saving to TickTick…';
    try {
      await changeTickTickTask({ action: 'complete', projectId: item.source.projectId, taskId: item.source.id });
      placeLocally(doneList, undefined);
    } catch (error) {
      message.textContent = error.message || 'Could not mark the task done.';
    } finally {
      pendingTasks.delete(identity);
      fields.disabled = false;
    }
  }

  function choose(target) {
    if (!target.external) {
      if (target.id === 'done' && item.source) completeInTickTick();
      else setLocalDate(target, target.id === 'done' ? undefined : item.dueDate, fields, due => placeLocally(target, due));
    } else if (navigator.locks) {
      navigator.locks.request('kathy-file:' + identity, { ifAvailable: true }, lock => lock && sendToTickTick(target));
    } else {
      sendToTickTick(target);
    }
  }

  fields.append(listChoices(hqLists.filter(target => target.id !== sectionId(item)), taskLists, choose));
  card.append(fields);
  return card;
}

function setupTaskSections() {
  for (const section of hqLists) {
    const screen = document.getElementById(section.id);
    const heading = screen.querySelector('h2');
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
      const done = actionButton('Done');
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
      setLocalDate(section, undefined, editor, due => {
        fileLocally({ id: crypto.randomUUID(), title, created: Date.now() }, section, due);
        editor.reset();
        editor.hidden = true;
        editor.querySelector('.local-date-choice')?.remove();
        add.setAttribute('aria-expanded', 'false');
        taskMessage(list).textContent = 'Added to ' + section.name + '.';
        loadTickTick();
      });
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
    capture.querySelector('.local-date-choice')?.remove();
    const menu = listChoices(hqLists, taskLists, target => {
      const title = input.value.trim();
      if (!title) { input.focus(); return; }
      const finish = () => {
        capture.reset();
        showCapture(false);
        const destination = localViews.get(target.id);
        if (destination && !target.external) {
          taskMessage(destination).textContent = 'Added to ' + target.name + '.';
          show(target.id);
        }
        loadTickTick();
      };
      if (target.external) {
        capture.querySelector('.local-date-choice')?.remove();
        const message = document.getElementById('captureStatus');
        const buttons = [...menu.querySelectorAll('button')];
        buttons.forEach(button => { button.disabled = true; });
        changeTickTickTask({ action: 'create', destination: target.id, title }).then(() => {
          message.textContent = 'Added to ' + target.name + '.';
          finish();
        }).catch(error => {
          message.textContent = error.message || 'Could not confirm this filing. Check TickTick before trying again.';
          buttons.forEach(button => { button.disabled = false; });
        });
      } else {
        setLocalDate(target, undefined, capture, due => {
          fileLocally({ id: crypto.randomUUID(), title, created: Date.now() }, target, due);
          finish();
        });
      }
    }, 'Choose where it goes');
    capture.append(menu);
  });
}

function dateChoices(label, choose) {
  const picker = document.createElement('details');
  const dateSummary = document.createElement('summary');
  dateSummary.textContent = label;
  const days = document.createElement('div');
  days.className = 'choice-buttons';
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
  const dateFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  function renderDays() {
    days.replaceChildren(...Array.from({ length: 7 }, (_, index) => {
      const date = new Date(firstDay);
      date.setDate(date.getDate() + index);
      const formatted = dateFormat.format(date);
      const key = dateKey(date);
      const heading = key === dateKey(today) ? 'Today · ' : key === dateKey(tomorrow) ? 'Tomorrow · ' : '';
      const choice = actionButton(heading + formatted);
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

    const lists = taskLists.filter(project => project.id !== task.projectId &&
      !(/^inbox/i.test(task.projectId) && /^inbox/i.test(project.id)));
    const local = hqLists.filter(target => target.id !== 'inbox' || !/^inbox/i.test(task.projectId));
    fields.append(listChoices(local, lists, target => {
      if (target.external) {
        save({ action: 'move', destination: target.id }, 'Moved to ' + target.name + '.');
      } else if (target.id === 'done') {
        save({ action: 'complete' }, 'Marked done in TickTick.');
      } else {
        setLocalDate(target, task.dueDate && dateKey(task.dueDate), fields, due => {
          fileLocally({
            id: 'ticktick:' + task.id, title: task.title, created: Date.now(),
            source: { id: task.id, projectId: task.projectId },
          }, target, due);
          taskMessage(list).textContent = 'Filed in ' + target.name + ' in Kathy HQ.';
          card.remove();
          loadTickTick();
        });
      }
    }));

    fields.append(dateChoices('Set due date', date =>
      save({ action: 'date', ...inboxDueDate(task, date) }, 'Due date saved in TickTick.')));
    card.append(fields);
    return card;
  }));
}

setupTaskSections();
renderLocalInbox();
loadTickTick();
