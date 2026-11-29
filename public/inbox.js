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

async function changeTickTickTask(task, input) {
  const token = localStorage.getItem('ticktick_access_token');
  const response = await fetch('/.netlify/functions/ticktick-action', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify({ taskId: task.id, projectId: task.projectId, ...input }),
  });
  const data = await response.json();
  if (response.status === 401) localStorage.removeItem('ticktick_access_token');
  if (!response.ok) throw new Error(data.error);
}

function renderTickInbox(tasks, projects) {
  const list = document.getElementById('tickInbox');
  const message = document.getElementById('tickInboxMessage');
  if (!tasks?.length) {
    renderTasks('tickInbox', [], tasks ? 'No open TickTick Inbox tasks.' : 'Could not load TickTick Inbox tasks.');
    return;
  }
  const lists = projects.filter(project => !project.closed && !/^inbox/i.test(project.id));
  const ordered = [...tasks].sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
  list.replaceChildren(...ordered.map(task => {
    const card = document.createElement('details');
    card.className = 'task inbox-item';
    const summary = document.createElement('summary');
    const title = document.createElement('strong');
    title.textContent = task.title;
    const due = document.createElement('small');
    due.textContent = task.dueDate ? new Date(task.dueDate).toLocaleDateString() : 'No deadline';
    summary.append(title, due);
    card.append(summary);

    const fields = document.createElement('fieldset');
    fields.className = 'inbox-actions';
    fields.setAttribute('aria-label', 'Actions for ' + task.title);
    const open = document.createElement('a');
    open.href = 'https://ticktick.com/webapp/#p/inbox/tasks/' + encodeURIComponent(task.id);
    open.target = '_blank';
    open.rel = 'noopener noreferrer';
    open.textContent = 'Open in TickTick';
    if (!task.id || !/^inbox/i.test(task.projectId || '')) {
      fields.append(open);
      card.append(fields);
      return card;
    }

    function button(text) {
      const element = document.createElement('button');
      element.type = 'button';
      element.className = 'action-button';
      element.textContent = text;
      return element;
    }

    async function save(input, success) {
      fields.disabled = true;
      message.textContent = 'Saving to TickTick…';
      try {
        await changeTickTickTask(task, input);
        message.textContent = success;
        await loadTickTick();
      } catch (error) {
        message.textContent = error.message || 'Could not save to TickTick.';
        fields.disabled = false;
      }
    }

    const complete = button('Mark complete');
    complete.onclick = () => save({ action: 'complete' }, 'Task completed in TickTick.');
    const date = document.createElement('input');
    date.type = 'date';
    date.value = task.dueDate ? dateKey(task.dueDate) || '' : '';
    date.setAttribute('aria-label', 'Due date for ' + task.title);
    const dateButton = button('Set due date');
    dateButton.onclick = () => {
      if (date.value && date.reportValidity()) save({ action: 'date', ...inboxDueDate(task, date.value) }, 'Due date saved in TickTick.');
      else date.focus();
    };
    const dateRow = document.createElement('div');
    dateRow.className = 'action-row';
    dateRow.append(date, dateButton);
    fields.append(complete, dateRow);

    if (lists.length) {
      const dropdown = document.createElement('select');
      dropdown.setAttribute('aria-label', 'Destination list for ' + task.title);
      dropdown.append(new Option('Choose a TickTick list', ''));
      lists.forEach(project => dropdown.append(new Option(project.name, project.id)));
      const move = button('Move');
      move.onclick = () => {
        if (dropdown.value) save({ action: 'move', destination: dropdown.value }, 'Task moved in TickTick.');
        else dropdown.focus();
      };
      const moveRow = document.createElement('div');
      moveRow.className = 'action-row';
      moveRow.append(dropdown, move);
      fields.append(moveRow);
    }
    fields.append(open);
    card.append(fields);
    return card;
  }));
}

loadTickTick();
