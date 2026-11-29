(() => {
  const button = document.getElementById('connectGoogle');
  const form = document.getElementById('calendarFeedForm');
  const address = document.getElementById('calendarFeedAddress');
  const disconnect = document.getElementById('disconnectGoogle');
  const status = document.getElementById('calendarStatus');
  const note = document.getElementById('calendarNote');
  const list = document.getElementById('calendarEvents');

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
      disconnect.hidden = false;
      await loadCalendar();
    } catch (error) {
      note.textContent = error.status ? error.message : 'Could not connect. Please try again.';
    } finally {
      submit.disabled = false;
    }
  };

  disconnect.onclick = async () => {
    try {
      await request('feed', { method: 'DELETE' });
      status.textContent = 'Not connected';
      status.classList.remove('on');
      note.textContent = 'Connect your calendar to see upcoming events.';
      disconnect.hidden = true;
      button.hidden = false;
      list.replaceChildren();
      setCount('calendarCount', 0);
    } catch {
      note.textContent = 'Could not disconnect. Please try again.';
    }
  };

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
      const query = new URLSearchParams({
        from: today.toISOString(),
        to: end.toISOString(),
        first: dateKey(today),
        last: dateKey(end),
      });
      const { events } = await request('events?' + query);
      renderEvents(events, today, tomorrow);
      status.textContent = 'Connected';
      status.classList.add('on');
      disconnect.hidden = false;
      button.hidden = true;
      note.textContent = 'Showing the next 14 days from your Google Calendar.';
    } catch (error) {
      if (error.status === 401) return;
      note.textContent = error.status ? error.message : 'Calendar events could not load. Refresh and try again.';
      if (error.status === 422) {
        status.textContent = 'Needs reconnect';
        disconnect.hidden = false;
      }
    }
  }

  loadCalendar();
})();
