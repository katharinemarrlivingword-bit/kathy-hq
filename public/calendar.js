(() => {
  const button = document.getElementById('connectGoogle');
  const status = document.getElementById('calendarStatus');
  const note = document.getElementById('calendarNote');
  const list = document.getElementById('calendarEvents');
  const url = new URL(location.href);
  const result = url.searchParams.get('calendar');

  button.onclick = () => { location.href = '/api/google-calendar/auth'; };
  if (result) {
    url.searchParams.delete('calendar');
    history.replaceState(history.state, '', url);
    show('calendar');
    if (result === 'error') note.textContent = 'Google Calendar connection failed. Please try again.';
  }

  function renderEvents(events, today, tomorrow) {
    setCount('calendarCount', events.filter(event => {
      if (event.start.date) {
        return event.start.date <= dateKey(today) && event.end.date > dateKey(today);
      }
      return new Date(event.start.dateTime) < tomorrow && new Date(event.end.dateTime) > today;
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
      card.append(title, details);
      return card;
    }));
  }

  async function loadCalendar() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    const end = new Date(today);
    end.setDate(today.getDate() + 14);

    try {
      const query = new URLSearchParams({ from: today.toISOString(), to: end.toISOString() });
      const response = await fetch('/api/google-calendar/events?' + query);
      if (response.status === 401) return;
      if (response.status === 503) {
        note.textContent = 'Google Calendar setup is pending.';
        button.disabled = true;
        return;
      }
      if (!response.ok) throw new Error('Calendar request failed');

      const { events } = await response.json();
      renderEvents(events, today, tomorrow);
      status.textContent = 'Connected';
      status.classList.add('on');
      button.hidden = true;
      note.textContent = 'Showing the next 14 days from your primary calendar.';
    } catch {
      note.textContent = 'Calendar events could not load. Refresh and try again.';
    }
  }

  loadCalendar();
})();
