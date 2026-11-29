(() => {
  const button = document.getElementById('connectGoogle');
  const form = document.getElementById('calendarFeedForm');
  const address = document.getElementById('calendarFeedAddress');
  const sources = document.getElementById('calendarSources');
  const status = document.getElementById('calendarStatus');
  const note = document.getElementById('calendarNote');
  const list = document.getElementById('calendarEvents');
  let latestLoad = 0;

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

  function renderEvents(events, today, tomorrow) {
    setCount('calendarCount', events.filter(event => {
      if (event.start.date) {
        return event.start.date <= dateKey(today) && event.end.date > dateKey(today);
      }
      return new Date(event.start.dateTime) < tomorrow && new Date(event.end.dateTime) >= today;
    }).length);

    if (!events.length) {
      list.innerHTML = '<div class="empty">No events in the next 14 days.</div>';
      return;
    }

    list.replaceChildren(...events.map(event => {
      const card = document.createElement('div');
      card.className = 'task';
      const title = document.createElement('strong');
      title.textContent = event.summary || 'Untitled event';
      const details = document.createElement('small');
      if (event.start.date) {
        const date = new Date(event.start.date + 'T12:00:00');
        details.textContent = date.toLocaleDateString() + ' · All day';
      } else {
        const date = new Date(event.start.dateTime);
        details.textContent = date.toLocaleDateString() + ' · ' +
          date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
      }
      details.textContent += ' · ' + event.calendarName;
      card.append(title, details);
      return card;
    }));
  }

  async function loadCalendar() {
    const load = ++latestLoad;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    const end = new Date(today);
    end.setDate(today.getDate() + 14);

    try {
      const query = new URLSearchParams({
        from: today.toISOString(),
        to: end.toISOString(),
        first: dateKey(today),
        last: dateKey(end),
      });
      const { calendars } = await request('feed');
      const loaded = await Promise.all(calendars.map(async calendar => {
        const params = new URLSearchParams(query);
        params.set('id', calendar.id);
        try {
          const data = await request('events?' + params);
          return { ...calendar, name: data.name, events: data.events, loaded: true };
        } catch {
          return { ...calendar, events: [], loaded: false };
        }
      }));

      if (load !== latestLoad) return;
      const events = loaded.flatMap(calendar =>
        calendar.events.map(event => ({ ...event, calendarName: calendar.name })));
      events.sort((a, b) => (a.start.date || a.start.dateTime).localeCompare(b.start.date || b.start.dateTime));
      const connected = loaded.filter(calendar => calendar.loaded).length;
      renderSources(loaded);
      status.textContent = connected ? 'Connected' : (loaded.length ? 'Needs reconnect' : 'Not connected');
      status.classList.toggle('on', Boolean(connected));
      button.textContent = loaded.length ? 'Add another calendar' : 'Connect Google Calendar';

      if (connected) {
        renderEvents(events, today, tomorrow);
        note.textContent = connected === loaded.length
          ? 'Showing the next 14 days from your connected calendars.'
          : 'Some calendars could not load. Events from the other calendars are shown below.';
      } else {
        list.replaceChildren();
        setCount('calendarCount', 0);
        note.textContent = loaded.length
          ? 'Your calendars could not load. Check the private links or try refreshing.'
          : 'Connect your calendar to see upcoming events.';
      }
    } catch {
      if (load === latestLoad) note.textContent = 'Calendar events could not load. Refresh and try again.';
    }
  }

  loadCalendar();
})();
