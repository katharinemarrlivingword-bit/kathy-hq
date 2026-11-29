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
    open.className = 'action-button';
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
    const dateChoices = document.createElement('details');
    const dateSummary = document.createElement('summary');
    dateSummary.textContent = 'Set due date';
    const days = document.createElement('div');
    days.className = 'choice-buttons';
    const dateNavigation = document.createElement('div');
    dateNavigation.className = 'choice-pair';
    const earlier = button('Earlier dates');
    const later = button('Later dates');
    dateNavigation.append(earlier, later);
    dateChoices.append(dateSummary, days, dateNavigation);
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
        const choice = button(heading + formatted);
        choice.onclick = () => save({ action: 'date', ...inboxDueDate(task, key) }, 'Due date saved in TickTick.');
        return choice;
      }));
    }

    dateChoices.ontoggle = () => { if (dateChoices.open) renderDays(); };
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
    fields.append(complete, dateChoices);

    if (lists.length) {
      const moveChoices = document.createElement('details');
      const moveSummary = document.createElement('summary');
      moveSummary.textContent = 'Move to a list';
      const options = document.createElement('div');
      options.className = 'choice-buttons';
      for (const project of lists) {
        const move = button('Move to ' + project.name);
        move.onclick = () => save({ action: 'move', destination: project.id }, 'Task moved in TickTick.');
        options.append(move);
      }
      moveChoices.append(moveSummary, options);
      fields.append(moveChoices);
    }
    fields.append(open);
    card.append(fields);
    return card;
  }));
}

loadTickTick();
