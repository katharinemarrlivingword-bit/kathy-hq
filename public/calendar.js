(() => {
  const button = document.getElementById('connectGoogle');
  const form = document.getElementById('calendarFeedForm');
  const address = document.getElementById('calendarFeedAddress');
  const sources = document.getElementById('calendarSources');
  const status = document.getElementById('calendarStatus');
  const note = document.getElementById('calendarNote');
  const list = document.getElementById('calendarEvents');
  const weekList = document.getElementById('weekCalendar');
  const inspections = document.getElementById('inspectionEvents');
  const inspectionButton = document.querySelector('[data-go="inspections"]');
  const notice = document.getElementById('calendarTodayNotice');
  const manage = document.getElementById('calendarManage');
  let firstView = true;
  let loadedDay;
  let latestLoad = 0;
  let latestInspectionLoad = 0;

  button.onclick = () => {
    form.hidden = false;
    address.focus();
  };

  async function request(path, options) {
    const response = await fetch('/api/google-calendar/' + path, options);
    const data = await response.json();
    if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status });
    return data;
  }

  form.onsubmit = async event => {
    event.preventDefault();
    const submit = form.querySelector('button');
    submit.disabled = true;
    note.textContent = 'Checking your calendar link…';

    try {
      await request('feed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: address.value.trim() }),
      });
      form.reset();
      form.hidden = true;
      await loadCalendar();
    } catch (error) {
      note.textContent = error.status ? error.message : 'Could not connect. Please try again.';
    } finally {
      submit.disabled = false;
    }
  };

  function renderSources(calendars) {
    sources.replaceChildren(...calendars.map(calendar => {
      const row = document.createElement('li');
      row.className = 'row';
      const label = document.createElement('span');
      label.textContent = calendar.name + (calendar.loaded ? '' : ' (could not load)');
      const remove = document.createElement('button');
      remove.className = 'back calendar-disconnect';
      remove.type = 'button';
      remove.textContent = 'Disconnect';
      remove.setAttribute('aria-label', 'Disconnect ' + calendar.name);
      remove.onclick = async () => {
        remove.disabled = true;
        try {
          await request('feed?id=' + encodeURIComponent(calendar.id), { method: 'DELETE' });
          await loadCalendar();
        } catch {
          note.textContent = 'Could not disconnect this calendar. Please try again.';
          remove.disabled = false;
        }
      };
      row.append(label, remove);
      return row;
    }));
  }

  function eventsBetween(events, first, last) {
    return events.filter(event => {
      if (event.start.date) {
        return event.start.date < dateKey(last) && event.end.date > dateKey(first);
      }
      const start = new Date(event.start.dateTime);
      const end = new Date(event.end.dateTime);
      return start < last && (end > first || (start >= first && +start === +end));
    });
  }

  function eventTime(event, showDate) {
    const day = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
    if (event.start.date) {
      const prefix = showDate ? day.format(new Date(event.start.date + 'T12:00:00')) + ' · ' : '';
      return prefix + 'All day';
    }

    const start = new Date(event.start.dateTime);
    const end = new Date(event.end.dateTime);
    const overnight = dateKey(start) !== dateKey(end);
    const first = (showDate || overnight ? day.format(start) + ' · ' : '') + time.format(start);
    if (+start === +end) return first;
    const last = (overnight ? day.format(end) + ' · ' : '') + time.format(end);
    return first + ' – ' + last;
  }

  function renderEvents(target, events, emptyMessage, showDate = false) {
    if (!events.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = emptyMessage;
      target.replaceChildren(empty);
      return;
    }

    target.replaceChildren(...events.map(event => {
      const card = document.createElement('article');
      card.className = 'task calendar-event';
      const title = document.createElement('strong');
      title.textContent = event.summary || 'Untitled event';
      const time = document.createElement('p');
      time.className = 'event-time';
      time.textContent = eventTime(event, showDate);
      const location = document.createElement('p');
      location.className = 'event-location';
      const label = document.createElement('strong');
      label.textContent = 'Location';
      const address = document.createElement('span');
      address.textContent = event.location?.trim() || 'No location listed';
      location.append(label, address);
      const source = document.createElement('small');
      source.textContent = event.calendarName;
      card.append(time, title, location, source);
      return card;
    }));
  }

  async function loadCalendars(first, last) {
    const query = new URLSearchParams({
      from: first.toISOString(),
      to: last.toISOString(),
      first: dateKey(first),
      last: dateKey(last),
    });
    const { calendars } = await request('feed');
    return Promise.all(calendars.map(async calendar => {
      const params = new URLSearchParams(query);
      params.set('id', calendar.id);
      try {
        const data = await request('events?' + params);
        return { ...calendar, name: data.name, events: data.events, loaded: true };
      } catch {
        return { ...calendar, events: [], loaded: false };
      }
    }));
  }

  function calendarEvents(calendars) {
    return calendars.flatMap(calendar =>
      calendar.events.map(event => ({ ...event, calendarName: calendar.name })))
      .sort((a, b) => (a.start.date || a.start.dateTime).localeCompare(b.start.date || b.start.dateTime));
  }

  function isInspection(event) {
    const title = /\b(?:re[- ]?)?inspections?\b/i;
    return title.test(event.summary) || /\binspections?\b/i.test(event.calendarName);
  }

  async function loadInspections() {
    const load = ++latestInspectionLoad;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const end = new Date(today);
    end.setDate(today.getDate() + 30);
    renderEvents(inspections, [], 'Loading inspections…');

    try {
      const calendars = await loadCalendars(today, end);
      if (load !== latestInspectionLoad) return;
      const connected = calendars.filter(calendar => calendar.loaded).length;
      const events = eventsBetween(calendarEvents(calendars), today, end).filter(isInspection);
      const empty = !calendars.length ? 'Connect Google Calendar to see inspections.' :
        !connected ? 'Your calendars could not load.' : 'No inspection events in the next 30 days.';
      renderEvents(inspections, events, empty, true);

      if (connected && connected < calendars.length) {
        const warning = document.createElement('p');
        warning.className = 'note';
        warning.textContent = 'Some connected calendars could not load.';
        inspections.prepend(warning);
      }
    } catch {
      if (load === latestInspectionLoad) renderEvents(inspections, [], 'Inspections could not load. Try opening this page again.');
    }
  }

  async function loadCalendar() {
    const load = ++latestLoad;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    loadedDay = dateKey(today);
    document.getElementById('calendarToday').textContent = 'Today · ' +
      today.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    const monday = startOfWeek(today);
    const nextMonday = new Date(monday);
    nextMonday.setDate(monday.getDate() + 7);

    try {
      const loaded = await loadCalendars(monday, nextMonday);
      if (load !== latestLoad) return;
      const events = calendarEvents(loaded);
      const connected = loaded.filter(calendar => calendar.loaded).length;
      renderSources(loaded);
      if (firstView) {
        manage.open = loaded.length === 0;
        firstView = false;
      }
      notice.hidden = connected === loaded.length;
      notice.textContent = 'Some connected calendars could not load.';
      status.textContent = connected ? 'Connected' : (loaded.length ? 'Needs reconnect' : 'Not connected');
      status.classList.toggle('on', Boolean(connected));
      button.textContent = loaded.length ? 'Add another calendar' : 'Connect Google Calendar';

      if (connected) {
        const todayEvents = eventsBetween(events, today, tomorrow);
        setCount('calendarCount', todayEvents.length);
        renderEvents(list, todayEvents, 'No events today.');
        renderEvents(weekList, eventsBetween(events, monday, nextMonday), 'No calendar events this week.', true);
        note.textContent = connected === loaded.length
          ? 'Showing today’s events from your connected calendars.'
          : 'Some calendars could not load. Events from the other calendars are shown below.';
      } else {
        renderEvents(list, [], loaded.length ? 'Your calendars could not load.' : 'Connect Google Calendar to see today’s events.');
        renderEvents(weekList, [], loaded.length
          ? 'Your calendars could not load.'
          : 'Connect Google Calendar to see this week’s events.');
        setCount('calendarCount', 0);
        note.textContent = loaded.length
          ? 'Your calendars could not load. Check the private links or try refreshing.'
          : 'Connect your calendar to see today’s events.';
      }
    } catch {
      if (load === latestLoad) {
        notice.hidden = false;
        notice.textContent = 'Calendar events could not load. Refresh and try again.';
      }
    }
  }

  inspectionButton.addEventListener('click', loadInspections);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || loadedDay === dateKey(new Date())) return;
    loadCalendar();
    if (inspections.closest('.screen').classList.contains('active')) loadInspections();
  });
  loadCalendar();
})();
