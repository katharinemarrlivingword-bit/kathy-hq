(() => {
  const button = document.getElementById('connectGoogle');
  const form = document.getElementById('calendarFeedForm');
  const address = document.getElementById('calendarFeedAddress');
  const sources = document.getElementById('calendarSources');
  const status = document.getElementById('calendarStatus');
  const note = document.getElementById('calendarNote');
  const list = document.getElementById('calendarEvents');
  const diary = document.getElementById('diaryEvents');
  const tomorrowDiary = document.getElementById('tomorrowEvents');
  const weekList = document.getElementById('weekCalendar');
  const inspections = document.getElementById('inspectionEvents');
  const inspectionScreen = document.getElementById('inspections');
  const notices = ['calendarMonthNotice', 'diaryNotice', 'tomorrowNotice', 'weekCalendarNotice']
    .map(id => document.getElementById(id));
  const manage = document.getElementById('calendarManage');
  let firstView = true;
  let loadedDay;
  let latestLoad = 0;
  let latestInspectionLoad = 0;
  let agendaEvents;
  let agendaRefreshTimer;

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

  function eventTime(event, start, showDate) {
    const day = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
    if (event.start.date) {
      if (!showDate) return 'All day';
      const last = new Date(event.end.date + 'T12:00:00');
      last.setDate(last.getDate() - 1);
      const range = day.format(start) + (last > start ? ' – ' + day.format(last) : '');
      return range + ' · All day';
    }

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
      const start = new Date(event.start.date ? event.start.date + 'T12:00:00' : event.start.dateTime);
      card.dataset.weekday = start.getDay();
      if (/\b(?:work|inspections)\b|^SAP (?:provisional )?bookings$/i.test(event.calendarName)) card.dataset.calendarGroup = 'Work';
      else if (/\b(?:home|personal)\b/i.test(event.calendarName)) card.dataset.calendarGroup = 'Home';
      const title = document.createElement('strong');
      title.textContent = event.summary || 'Untitled event';
      const time = document.createElement('p');
      time.className = 'event-time';
      time.textContent = eventTime(event, start, showDate);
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

  function refreshAgenda() {
    if (!agendaEvents) return;
    clearTimeout(agendaRefreshTimer);
    const now = new Date();
    if (dateKey(now) !== loadedDay) {
      loadCalendar();
      return;
    }
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    const midnight = new Date(now);
    midnight.setHours(24, 0, 0, 0);
    let nextRefresh = +midnight;
    const remaining = agendaEvents.filter(event => {
      if (event.start.date) return true;
      const endsAt = Date.parse(event.end.dateTime);
      if (endsAt <= now) return false;
      if (endsAt < nextRefresh) nextRefresh = endsAt;
      return true;
    });
    renderEvents(diary, eventsBetween(remaining, today, midnight), 'No more events today.');
    const followingMidnight = new Date(midnight);
    followingMidnight.setDate(midnight.getDate() + 1);
    renderEvents(tomorrowDiary, eventsBetween(remaining, midnight, followingMidnight), 'No events tomorrow.');
    renderEvents(weekList, remaining, 'No remaining calendar events for today or the next 7 days.', true);
    agendaRefreshTimer = setTimeout(refreshAgenda, Math.max(0, nextRefresh - Date.now()));
  }

  async function loadCalendar() {
    const load = ++latestLoad;
    clearTimeout(agendaRefreshTimer);
    agendaEvents = undefined;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    loadedDay = dateKey(today);
    const finalDay = new Date(today);
    finalDay.setDate(today.getDate() + 7);
    const end = new Date(finalDay);
    end.setDate(finalDay.getDate() + 1);
    const finalMonthDay = new Date(today);
    finalMonthDay.setDate(today.getDate() + 29);
    const monthEnd = new Date(finalMonthDay);
    monthEnd.setDate(finalMonthDay.getDate() + 1);
    const shortDate = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    document.getElementById('calendarMonthRange').textContent = shortDate.format(today) + ' – ' + shortDate.format(finalMonthDay);
    document.getElementById('weekCalendarRange').textContent = shortDate.format(today) + ' – ' + shortDate.format(finalDay);

    try {
      const loaded = await loadCalendars(today, monthEnd);
      if (load !== latestLoad) return;
      const events = calendarEvents(loaded);
      const connected = loaded.filter(calendar => calendar.loaded).length;
      renderSources(loaded);
      if (firstView) {
        manage.open = loaded.length === 0;
        firstView = false;
      }
      for (const notice of notices) {
        notice.hidden = connected === 0 || connected === loaded.length;
        notice.textContent = 'Some connected calendars could not load.';
      }
      status.textContent = connected ? 'Connected' : (loaded.length ? 'Needs reconnect' : 'Not connected');
      status.classList.toggle('on', Boolean(connected));
      button.textContent = loaded.length ? 'Add another calendar' : 'Connect Google Calendar';

      if (connected) {
        agendaEvents = eventsBetween(events, today, end);
        renderEvents(list, eventsBetween(events, today, monthEnd), 'No events in the next 30 days.', true);
        refreshAgenda();
        note.textContent = connected === loaded.length
          ? 'Showing the next 30 days from your connected calendars.'
          : 'Some calendars could not load. Events from the other calendars are shown below.';
      } else {
        const todayMessage = loaded.length ? 'Your calendars could not load.' : 'Connect Google Calendar to see today’s events.';
        renderEvents(list, [], loaded.length ? 'Your calendars could not load.' : 'Connect Google Calendar to see the month ahead.');
        renderEvents(diary, [], todayMessage);
        renderEvents(tomorrowDiary, [], loaded.length ? 'Your calendars could not load.' : 'Connect Google Calendar to see tomorrow’s events.');
        renderEvents(weekList, [], loaded.length
          ? 'Your calendars could not load.'
          : 'Connect Google Calendar to see the week ahead.');
        note.textContent = loaded.length
          ? 'Your calendars could not load. Check the private links or try refreshing.'
          : 'Connect your calendar to see the month ahead.';
      }
    } catch {
      if (load === latestLoad) {
        for (const target of [list, diary, tomorrowDiary, weekList]) {
          renderEvents(target, [], 'Calendar events could not load. Refresh and try again.');
        }
        for (const notice of notices) notice.hidden = true;
      }
    }
  }

  inspectionScreen.addEventListener('screen-shown', loadInspections);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (loadedDay === dateKey(new Date())) {
      refreshAgenda();
      return;
    }
    loadCalendar();
    if (inspectionScreen.classList.contains('active')) loadInspections();
  });
  loadCalendar();
})();
