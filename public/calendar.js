// Read-only snapshot for the guided daily view; reused from the existing fetch.
let tinyInspectionCalendar = { futureStatus:'loading',historyStatus:'loading',events:[] };
let tinyLifeAgenda = { day: '', status: 'loading', events: [], missing: [] };
function publishTinyLifeAgenda(day, status, events = [], missing = []) {
  tinyLifeAgenda = { day, status, events, missing };
  document.dispatchEvent(new Event('tiny-life-calendar'));
}
const loadTaskDiary = (() => {
  const button = document.getElementById('connectGoogle');
  const form = document.getElementById('calendarFeedForm');
  const address = document.getElementById('calendarFeedAddress');
  const sources = document.getElementById('calendarSources');
  const status = document.getElementById('calendarStatus');
  const note = document.getElementById('calendarNote');
  const list = document.getElementById('calendarEvents');
  const diary = document.getElementById('diaryEvents');
  const changes = document.getElementById('changeoverEvents');
  document.getElementById('changeovers').addEventListener('screen-shown',loadInspections);
  const inspections = document.getElementById('inspectionEvents');
  const inspectionScreen = document.getElementById('inspections');
  const notices = ['calendarMonthNotice', 'weekCalendarNotice']
    .map(id => document.getElementById(id));
  const manage = document.getElementById('calendarManage');
  let firstView = true;
  let loadedDay;
  let latestLoad = 0;
  let latestInspectionLoad = 0;
  let agendaEvents;
  let agendaRefreshTimer;
  let calendarLoading = false;
  let lastCalendarFetch = 0;
  const calendarRefreshMs = 5 * 60 * 1000;
  // Reuse the normal 30-day calendar fetch. Only tracked properties need the
  // historical window; the read-only API allows at most 37 days per request.
  let inspectionTracking=false, inspectionFuture=[], inspectionPast=[], inspectionStatus='loading', historyStatus='loading';
  let historyDay='',historyLoadedAt=0,historyLoading=false,historyGeneration=0;
  function inspectionSnapshot(){
    tinyInspectionCalendar={futureStatus:inspectionStatus,historyStatus,events:[...inspectionPast,...inspectionFuture]};
    document.dispatchEvent(new Event('tiny-inspection-calendar'));
  }
  function sourceStatus(calendars){return !calendars?.some(c=>c.loaded)?'unavailable':calendars.every(c=>c.loaded)?'ready':'partial';}
  async function inspectionHistory(force=false){
    if(!inspectionTracking||historyLoading)return;
    const today=new Date();today.setHours(0,0,0,0);
    const day=dateKey(today);
    if(!force&&historyDay===day&&Date.now()-historyLoadedAt<10*60*1000)return;
    const generation=++historyGeneration;historyLoading=true;
    if(historyDay!==day){inspectionPast=[];historyStatus='loading';inspectionSnapshot();}
    const first=new Date(today);first.setDate(first.getDate()-35);
    try{
      const calendars=await loadCalendars(first,today);
      if(generation!==historyGeneration)return;
      inspectionPast=calendarEvents(calendars).filter(isInspection);historyStatus=sourceStatus(calendars);
    }catch{if(generation!==historyGeneration)return;inspectionPast=[];historyStatus='unavailable';}
    finally{if(generation===historyGeneration){historyDay=day;historyLoadedAt=Date.now();historyLoading=false;inspectionSnapshot();}}
  }
  document.addEventListener('tiny-inspection-tracking',event=>{
    const active=event.detail===true;
    if(active===inspectionTracking)return;
    inspectionTracking=active;
    if(active)inspectionHistory();
    else{historyGeneration++;historyLoading=false;historyDay='';inspectionPast=[];historyStatus='loading';inspectionSnapshot();}
  });
  document.addEventListener('tiny-inspection-refresh',()=>{inspectionHistory(true);refreshConnectedCalendars(true);});


  const recovery = ['todayCalendarRecovery', 'weekCalendarRecovery', 'inspectionCalendarRecovery'].map(id => {
    const region = document.getElementById(id);
    const message = document.createElement('p');
    message.className = 'note';
    message.setAttribute('role', 'status');
    const actions = document.createElement('div');
    actions.className = 'backup-actions';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'action-button secondary-action';
    retry.textContent = 'Try again';
    retry.hidden = true;
    retry.onclick = async () => {
      retry.disabled = true;
      message.textContent = 'Checking Google Calendar…';
      try {
        await Promise.all(id === 'inspectionCalendarRecovery' ? [loadCalendar(), loadInspections()] : [loadCalendar()]);
      } finally {
        retry.disabled = false;
        if (retry.hidden && region.closest('.screen').classList.contains('active')) region.closest('.screen').querySelector('h2')?.focus();
      }
    };
    actions.append(retry);
    region.append(message, actions);
    return { region, message, retry };
  });

  function showRecovery(target, calendars) {
    const failed = calendars?.filter(calendar => !calendar.loaded) || [];
    const message = !calendars ? 'Google Calendar could not load.' : !calendars.length
      ? 'Connect Google Calendar to see your events.'
      : failed.length ? 'Could not load: ' + failed.map(calendar => calendar.name).join(', ') + '.' : '';
    target.region.classList.toggle('needs-attention', Boolean(message));
    target.message.textContent = message ? message + ' Calendar settings: gear on your picture.' : '';
    target.retry.hidden = !message;
  }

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
      remove.className = 'calendar-disconnect';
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

  function renderEvents(target, events, emptyMessage, showDate = false, day) {
    if (!events.length) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = emptyMessage;
      target.replaceChildren(empty);
      return;
    }

    const compact = target.classList.contains('compact-diary');
    const previouslyOpen = new Set(compact ? Array.from(target.querySelectorAll('details[open]')).map(el => el.dataset.eventKey) : []);
    target.replaceChildren(...events.map(event => {
      const card = document.createElement(compact ? 'details' : 'article');
      card.className = 'task calendar-event';
      const start = new Date(event.start.date ? event.start.date + 'T12:00:00' : event.start.dateTime);
      card.dataset.weekday = start.getDay();
      if (!event.start.date) {
        card.dataset.nextTime = +start;
        card.dataset.endTime = Date.parse(event.end.dateTime);
      }
      if (target === inspections || isWorkName(event.calendarName)) card.dataset.calendarGroup = 'Work';
      else if (/\b(?:home|personal)\b/i.test(event.calendarName)) card.dataset.calendarGroup = 'Home';
      else if (isInspection(event) || /\bchangeovers?\b/i.test(event.summary)) card.dataset.calendarGroup = 'Work';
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
      if (compact) {
        const summary = document.createElement('summary');
        time.textContent = event.start.date ? 'All day' : day && start < day ? 'Continues' : new Intl.DateTimeFormat('en-GB', {
          hour: '2-digit', minute: '2-digit',
        }).format(start);
        if(showDate) {
          time.textContent=start.toLocaleDateString('en-GB',{day:'numeric',month:'short'});
          source.textContent='View';

        }
        source.className='calendarName';
        summary.append(time, title, source);
        const info = document.createElement('div');
        info.className = 'compact-diary-details';
        const duration = document.createElement('p');
        duration.textContent = eventTime(event, start, false);
        info.append(duration, location); if(showDate) info.append(event.calendarName);
        if (event.description?.trim()) {
          const description = document.createElement('p');
          description.textContent = event.description;
          info.append(description);
        }

        card.dataset.eventKey = JSON.stringify([event.calendarName, event.start, event.summary, event.location]);
        card.open = previouslyOpen.has(card.dataset.eventKey);
        card.append(summary, info);
      } else {
        card.append(time, title, location, source);
      }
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

  function renderWeekDiary(today, events, emptyMessage) {
    const day = new Date(today);
    for (const section of thisWeekDays(today)) {
      const next = new Date(day);
      next.setDate(next.getDate() + 1);
      const dayEvents = eventsBetween(events, day, next).sort(diaryTimeOrder);
      renderEvents(section.querySelector('.compact-diary'), dayEvents, emptyMessage, false, day);
      day.setDate(day.getDate() + 1);
    }
  }

  function diaryTimeOrder(a, b) {
    return Number(Boolean(b.start.date)) - Number(Boolean(a.start.date)) ||
      Date.parse(a.start.dateTime || a.start.date) - Date.parse(b.start.dateTime || b.start.date);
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
      showRecovery(recovery[2], calendars);
      const connected = calendars.filter(calendar => calendar.loaded).length;
      const events = eventsBetween(calendarEvents(calendars), today, end).filter(isInspection);
      const empty = !calendars.length ? 'Connect Google Calendar to see inspections.' :
        !connected ? 'Your calendars could not load.' : 'No inspection events in the next 30 days.';
      renderEvents(inspections, events, empty, true);
      renderEvents(changes, eventsBetween(calendarEvents(calendars), today, end).filter(e=>/\bchange[ -]?overs?\b/i.test(e.summary+' '+e.calendarName)),empty.replace('inspection','changeover'),true);

    } catch {
      if (load === latestInspectionLoad) {
        showRecovery(recovery[2]);
        renderEvents(inspections, [], 'Inspections could not load.');renderEvents(changes, [], 'Changeovers could not load.');
      }
    }
  }

  function refreshAgenda() {
    const now = new Date();
    if (dateKey(now) !== loadedDay || Date.now() - lastCalendarFetch >= calendarRefreshMs) {
      loadCalendar();
      return;
    }
    if (!agendaEvents) return;
    clearTimeout(agendaRefreshTimer);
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
    renderEvents(diary, eventsBetween(agendaEvents, today, midnight), 'No appointments today.');
    setCabinetCounts({ todayAppointments: eventsBetween(agendaEvents, today, midnight).length });
    agendaRefreshTimer = setTimeout(refreshAgenda, Math.max(1000, Math.min(nextRefresh - Date.now(), calendarRefreshMs)));
  }

  async function loadCalendar() {
    const load = ++latestLoad;
    calendarLoading = true;
    clearTimeout(agendaRefreshTimer);
    agendaEvents = undefined;
    setCabinetCounts({ todayAppointments: '—', weekAppointments: '—' });
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    loadedDay = dateKey(today);
    const midnight = new Date(today);
    midnight.setDate(midnight.getDate() + 1);
    agendaRefreshTimer = setTimeout(refreshAgenda, Math.max(0, +midnight - Date.now()));
    const weekLastDay = thisWeekEnd(today);
    weekLastDay.setDate(weekLastDay.getDate() - 1);
    const finalMonthDay = new Date(today);
    finalMonthDay.setDate(today.getDate() + 29);
    const monthEnd = new Date(finalMonthDay);
    monthEnd.setDate(finalMonthDay.getDate() + 1);
    const shortDate = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    document.getElementById('calendarMonthRange').textContent = shortDate.format(today) + ' – ' + shortDate.format(finalMonthDay);
    document.getElementById('weekCalendarRange').textContent = shortDate.format(today) + ' – ' + shortDate.format(weekLastDay);
    thisWeekDays(today);

    try {
      const loaded = await loadCalendars(today, monthEnd);
      if (load !== latestLoad) return;
      lastCalendarFetch = Date.now();
      for (const target of recovery.slice(0, 2)) showRecovery(target, loaded);
      const events = calendarEvents(loaded);
      inspectionStatus=sourceStatus(loaded);inspectionFuture=events.filter(isInspection);inspectionSnapshot();
      if(inspectionTracking){
        if(historyStatus==='unavailable'&&inspectionStatus==='ready')historyLoadedAt=0;
        inspectionHistory();
      }

      const names=['Kathy Work',"Mick's Work",'SAP Bookings','SAP Provisional bookings'];
      const key=s=>String(s).toLowerCase().replace(/['’]/g,'').trim().replace(/^micks work$/,'mick work').replace(/^provisional sap bookings$/,'sap provisional bookings');
      const wanted=new Set(names.map(key));
      const missing=names.filter(name=>!loaded.some(c=>c.loaded&&key(c.name)===key(name)));
      document.getElementById('missingSources').textContent=missing.length?'Unavailable: '+missing.join(', '):'';
      renderEvents(document.getElementById('focusDiary'),eventsBetween(events.filter(e=>wanted.has(key(e.calendarName))),today,midnight),'No work appointments today.',false,today);
      const connected = loaded.filter(calendar => calendar.loaded).length;
      publishTinyLifeAgenda(dateKey(today), connected ? (connected === loaded.length ? 'connected' : 'partial') : 'unavailable',
        connected ? eventsBetween(events, today, midnight).map(e => ({
          title: String(e.summary || 'Appointment'), source: String(e.calendarName || ''),
          start: e.start.dateTime || e.start.date, end: e.end.dateTime || e.end.date,
          allDay: Boolean(e.start.date)
        })) : [], missing);
      renderSources(loaded);
      if (firstView) {
        manage.open = false;
        firstView = false;
      }
      for (const notice of notices) {
        notice.hidden = connected === 0 || connected === loaded.length;
        notice.textContent = 'Some connected calendars could not load.';
      }
      status.textContent = connected ? (connected === loaded.length ? 'Connected' : 'Partly connected')
        : (loaded.length ? 'Needs reconnect' : 'Not connected');
      status.classList.toggle('on', Boolean(connected));
      button.textContent = loaded.length ? 'Add another calendar' : 'Connect Google Calendar';

      if (connected) {
        // Welcome shows all available events once; focusDiary remains Work-only.
        agendaEvents = events;
        renderEvents(list, eventsBetween(events, today, monthEnd), 'No events in the next 30 days.', true);
        renderWeekDiary(today, events, 'No diary events.');
        setCabinetCounts({ weekAppointments: eventsBetween(events, today, thisWeekEnd(today)).length });
        refreshAgenda();
        note.textContent = connected === loaded.length
          ? 'Showing the next 30 days from your connected calendars.'
          : 'Some calendars could not load. Events from the other calendars are shown below.';
      } else {
        const todayMessage = loaded.length ? 'Your calendars could not load.' : 'Connect Google Calendar to see today’s events.';
        renderEvents(list, [], loaded.length ? 'Your calendars could not load.' : 'Connect Google Calendar to see the month ahead.');
        renderEvents(diary, [], todayMessage);renderEvents(document.getElementById('focusDiary'),[],todayMessage);
        renderWeekDiary(today, [], loaded.length ? 'Calendar could not load.' : 'Calendar is disconnected.');
        note.textContent = loaded.length
          ? 'Your calendars could not load. Check the private links or try refreshing.'
          : 'Connect your calendar to see the month ahead.';
      }
    } catch {
      if (load === latestLoad) {
        for (const target of recovery.slice(0, 2)) showRecovery(target);
        publishTinyLifeAgenda(dateKey(today), 'unavailable');
        inspectionStatus='unavailable';inspectionFuture=[];inspectionSnapshot();
        status.textContent = 'Unavailable';
        status.classList.remove('on');
        note.textContent = 'Calendar events could not load. Try again from the diary.';
        for (const target of [list, diary,document.getElementById("focusDiary")]) {
          renderEvents(target, [], 'Calendar events could not load. Refresh and try again.');
        }
        renderWeekDiary(today, [], 'Calendar could not load.');
        for (const notice of notices) notice.hidden = true;
      }
    } finally {
      if (load === latestLoad) calendarLoading = false;
    }
  }

  function refreshConnectedCalendars(force = false) {
    if (document.hidden || calendarLoading) return;
    if (!force && loadedDay === dateKey(new Date()) && Date.now() - lastCalendarFetch < 30000) return;
    loadCalendar();
    if (inspectionScreen.classList.contains('active') || document.getElementById('changeovers').classList.contains('active')) loadInspections();
  }
  document.addEventListener('kathy-device-linked', () => refreshConnectedCalendars(true));
  inspectionScreen.addEventListener('screen-shown', loadInspections);
  document.addEventListener('visibilitychange', () => refreshConnectedCalendars(true));
  window.addEventListener('pageshow', () => refreshConnectedCalendars(true));
  window.addEventListener('focus', () => refreshConnectedCalendars());
  document.addEventListener('screen-shown', event => {
    if (['home','work','calendar','this-week'].includes(event.target.id)) refreshConnectedCalendars();
  }, true);
  loadCalendar();

  return async date => {
    const first = new Date(date + 'T00:00:00');
    const last = new Date(first);
    last.setDate(first.getDate() + 1);
    const calendars = await loadCalendars(first, last);
    const connected = calendars.filter(calendar => calendar.loaded);
    return {
      events: eventsBetween(calendarEvents(connected), first, last).sort(diaryTimeOrder),
      message: !calendars.length ? 'Connect Google Calendar to see your diary here.'
        : !connected.length ? 'Your diary could not load.'
        : connected.length < calendars.length ? 'Some calendars could not load.' : '',
      timeFor: event => eventTime(event, new Date(event.start.date ? event.start.date + 'T12:00:00' : event.start.dateTime), false),
    };
  };
})();

