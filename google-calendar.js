import ICAL from "ical.js";

const EVENTS_PATH = "/api/google-calendar/events";
const FEED_PATH = "/api/google-calendar/feed";
const FEED_COOKIE = "__Host-kathy_calendar_feed";
const SECONDS_PER_YEAR = 365 * 24 * 60 * 60;
const DAY_MS = 86400000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function privateFeedUrl(value) {
  if (typeof value !== "string" || value.length > 1024) return null;
  const url = URL.parse(value.trim());
  if (url?.origin !== "https://calendar.google.com" || url.username || url.password ||
      url.search || url.hash ||
      !/^\/calendar\/ical\/[A-Za-z0-9_.+@%=-]+\/private-[a-zA-Z0-9_-]+\/basic\.ics$/.test(url.pathname)) {
    return null;
  }
  return url;
}

async function readFeed(url) {
  const response = await fetch(url, { cache: "no-store", redirect: "manual" });
  if (!response.ok) return null;
  const data = await response.text();
  return data.startsWith("BEGIN:VCALENDAR") ? data : null;
}

function eventBoundary(time) {
  return time.isDate ? { date: time.toString() } : { dateTime: time.toJSDate().toISOString() };
}

function inRange(startDate, endDate, range) {
  if (startDate.isDate) {
    return startDate.toString() < range.last && endDate.toString() > range.first;
  }
  return startDate.toUnixTime() * 1000 < range.end && endDate.toUnixTime() * 1000 >= range.start;
}

function calendarEvents(data, range) {
  const calendar = new ICAL.Component(ICAL.parse(data));
  const components = calendar.getAllSubcomponents("vevent");
  const overrides = new Map();
  const output = new Map();

  function addEvent(event, start, end, recurrenceId) {
    if (event.component.getFirstPropertyValue("status")?.toUpperCase() === "CANCELLED" ||
        !start || !end || !inRange(start, end, range)) return;
    output.set(event.uid + "/" + recurrenceId, {
      summary: event.summary,
      start: eventBoundary(start),
      end: eventBoundary(end),
    });
  }

  for (const component of components) {
    if (!component.hasProperty("recurrence-id")) continue;
    const event = new ICAL.Event(component);
    if (!overrides.has(event.uid)) overrides.set(event.uid, []);
    overrides.get(event.uid).push(event);
    if (event.startDate) addEvent(event, event.startDate, event.endDate, event.recurrenceId);
  }

  for (const component of components) {
    if (component.hasProperty("recurrence-id") || !component.hasProperty("dtstart") ||
        component.getFirstPropertyValue("status")?.toUpperCase() === "CANCELLED") continue;
    const uid = component.getFirstPropertyValue("uid");
    const event = new ICAL.Event(component, { exceptions: overrides.get(uid) || [] });
    if (!event.isRecurring()) {
      addEvent(event, event.startDate, event.endDate, event.startDate);
      continue;
    }

    const iterator = event.iterator();
    const last = range.end + DAY_MS;
    for (let index = 0; index < 25000; index += 1) {
      const occurrence = iterator.next();
      if (!occurrence || occurrence.toUnixTime() * 1000 >= last) break;
      const details = event.getOccurrenceDetails(occurrence);
      if (details.item.startDate) {
        addEvent(details.item, details.startDate, details.endDate, details.recurrenceId);
      }
    }
  }

  return [...output.values()].sort((a, b) =>
    (a.start.date || a.start.dateTime).localeCompare(b.start.date || b.start.dateTime));
}

export function createGoogleCalendar({ origin, cookie, readCookie }) {
  return async function handleGoogleCalendar(request, url) {
    const headers = new Headers({ "Cache-Control": "no-store" });
    const reply = (data, status = 200) => Response.json(data, { status, headers });

    if (url.pathname === FEED_PATH && ["POST", "DELETE"].includes(request.method)) {
      if (request.headers.get("Origin") !== origin) return reply({ error: "Invalid request origin." }, 403);
      if (request.method === "DELETE") {
        headers.set("Set-Cookie", cookie(FEED_COOKIE, "", 0));
        return reply({ connected: false });
      }
      const input = await request.json().catch(() => null);
      const feed = privateFeedUrl(input?.address);
      if (!feed) return reply({ error: "Use the Secret address in iCal format from Google Calendar." }, 400);

      try {
        if (!await readFeed(feed)) return reply({ error: "Google could not open that private calendar link." }, 422);
        headers.set("Set-Cookie", cookie(FEED_COOKIE, encodeURIComponent(feed.pathname), SECONDS_PER_YEAR));
        return reply({ connected: true });
      } catch {
        return reply({ error: "Google Calendar is temporarily unavailable." }, 502);
      }
    }

    if (url.pathname !== EVENTS_PATH || request.method !== "GET") return null;
    const value = readCookie(request, FEED_COOKIE);
    if (!value) return reply({ error: "Connect Google Calendar." }, 401);

    const range = {
      first: url.searchParams.get("first") || "",
      last: url.searchParams.get("last") || "",
      start: Date.parse(url.searchParams.get("from")),
      end: Date.parse(url.searchParams.get("to")),
    };
    const duration = range.end - range.start;
    if (!(duration > 0 && duration <= 32 * DAY_MS && DATE.test(range.first) && DATE.test(range.last))) {
      return reply({ error: "Invalid calendar date range." }, 400);
    }

    try {
      const feed = privateFeedUrl("https://calendar.google.com" + decodeURIComponent(value));
      const data = feed && await readFeed(feed);
      if (!data) return reply({ error: "The private calendar link no longer works. Connect it again." }, 422);
      return reply({ events: calendarEvents(data, range) });
    } catch {
      return reply({ error: "Calendar events could not load. Try refreshing Kathy HQ." }, 502);
    }
  };
}
