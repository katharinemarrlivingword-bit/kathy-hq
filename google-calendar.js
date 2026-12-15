import ICAL from "ical.js";

const EVENTS_PATH = "/api/google-calendar/events";
const FEED_PATH = "/api/google-calendar/feed";
const FEED_COOKIE = "__Host-kathy_calendar_feed";
const ORIGINAL = "original";
const FEED_LIMIT = 10;
const FEED_ID = /^[0-9a-f]{32}$/;
const SECONDS_PER_YEAR = 365 * 24 * 60 * 60;
const DAY_MS = 86400000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function privateFeedUrl(value) {
  if (typeof value !== "string" || value.length > 1024) return null;
  const url = URL.parse(value.trim());
  if (url?.origin !== "https://calendar.google.com" || url.username || url.password ||
      url.search || url.hash ||
      !/^\/calendar\/ical\/(?:[A-Za-z0-9_.+@=-]|%[0-9a-fA-F]{2})+\/private-[a-zA-Z0-9_-]+\/basic\.ics$/.test(url.pathname)) {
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

function calendarEvents(calendar, range) {
  const components = calendar.getAllSubcomponents("vevent");
  const overrides = new Map();
  const output = new Map();

  function addEvent(event, start, end, recurrenceId) {
    if (event.component.getFirstPropertyValue("status")?.toUpperCase() === "CANCELLED" ||
        !start || !end || !inRange(start, end, range)) return;
    output.set(event.uid + "/" + recurrenceId, {
      summary: event.summary,
      location: event.component.getFirstPropertyValue("location") || "",
      description: event.component.getFirstPropertyValue("description") || "",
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

function readCalendars(request, readCookie) {
  const calendars = new Map();
  for (const entry of (request.headers.get("Cookie") || "").split(/;\s*/)) {
    const separator = entry.indexOf("=");
    if (separator < 0) continue;
    const key = entry.slice(0, separator);
    const id = key === FEED_COOKIE ? ORIGINAL : key.slice(FEED_COOKIE.length + 1);
    if (key !== FEED_COOKIE && !(key.startsWith(FEED_COOKIE + "_") && FEED_ID.test(id))) continue;

    try {
      const saved = decodeURIComponent(readCookie(request, key));
      const { path, name } = id === ORIGINAL ? { path: saved, name: "Google Calendar" } : JSON.parse(saved);
      const url = privateFeedUrl("https://calendar.google.com" + path);
      if (url && typeof name === "string") calendars.set(id, { id, key, name, url });
    } catch {
      // A malformed cookie cannot prevent other calendars from loading.
    }
  }
  return calendars;
}

function calendarAddress(url) {
  return decodeURIComponent(url.pathname.split("/")[3]);
}

function calendarName(calendar) {
  return calendar.getFirstPropertyValue("x-wr-calname")?.trim().slice(0, 80) || "Google Calendar";
}

export function createGoogleCalendar({ origin, cookie, readCookie, sharedCalendars }) {
  return async function handleGoogleCalendar(request, url) {
    const headers = new Headers({ "Cache-Control": "no-store" });
    const reply = (data, status = 200) => Response.json(data, { status, headers });
    const localCalendars = readCalendars(request, readCookie);
    let calendars = localCalendars;
    let shared = false;
    try {
      // The private sync session authenticates paired devices. Browser-only
      // calendar cookies are imported once, without returning secrets to JS.
      const cloud = await sharedCalendars(request, { action: 'list',
        legacy: [...localCalendars.values()].map(({ id, name, url }) => ({
          id, name, path: url.pathname,
        })),
      });
      if (cloud) {
        shared = true;
        calendars = new Map(cloud.calendars.map(({ id, name, path }) => [
          id, { id, name, url: privateFeedUrl('https://calendar.google.com' + path) },
        ]));
      }
    } catch (error) {
      return reply({ error: error.message || 'Shared calendars could not load.' }, error.status || 503);
    }

    if (url.pathname === FEED_PATH) {
      if (request.method === "GET") {
        return reply({ calendars: Array.from(calendars.values(), ({ id, name }) => ({ id, name })) });
      }
      if (!["POST", "DELETE"].includes(request.method)) return null;
      if (request.headers.get("Origin") !== origin) return reply({ error: "Invalid request origin." }, 403);
      if (request.method === "DELETE") {
        const calendar = calendars.get(url.searchParams.get("id") || ORIGINAL);
        if (!calendar) return reply({ error: "This calendar is already disconnected." }, 404);
        if (shared) {
          try { await sharedCalendars(request, { action: 'remove', id: calendar.id }); }
          catch (error) { return reply({ error: error.message }, error.status || 503); }
        }
        // Keep old local cookies only for the initial migration; if shared,
        // clear the deleted one on this browser as well.
        if (calendar.key) headers.set("Set-Cookie", cookie(calendar.key, "", 0));
        return reply({ connected: false });
      }

      const input = await request.json().catch(() => null);
      const feed = privateFeedUrl(input?.address);
      if (!feed) return reply({ error: "Reveal and copy the full Secret address in iCal format from Google Calendar." }, 400);

      try {
        const address = calendarAddress(feed);
        const keyData = new TextEncoder().encode(address);
        const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", keyData));
        const id = Array.from(hash.subarray(0, 16), byte => byte.toString(16).padStart(2, "0")).join("");
        const data = await readFeed(feed);
        if (!data) return reply({ error: "Google could not open that private calendar link." }, 422);

        const original = calendars.get(ORIGINAL);
        const replacesOriginal = original && calendarAddress(original.url) === address;
        if (!replacesOriginal && !calendars.has(id) && calendars.size >= FEED_LIMIT) {
          return reply({ error: "Disconnect a calendar before adding another." }, 409);
        }

        const name = calendarName(new ICAL.Component(ICAL.parse(data)));
        if (shared) {
          try {
            await sharedCalendars(request, { action: 'save', feed: { id, name, path: feed.pathname } });
          } catch (error) {
            return reply({ error: error.message }, error.status || 503);
          }
        } else {
          headers.set("Set-Cookie", cookie(
            FEED_COOKIE + "_" + id,
            encodeURIComponent(JSON.stringify({ path: feed.pathname, name })),
            SECONDS_PER_YEAR
          ));
          if (replacesOriginal) headers.append("Set-Cookie", cookie(FEED_COOKIE, "", 0));
        }
        return reply({ connected: true });
      } catch {
        return reply({ error: "Google Calendar is temporarily unavailable." }, 502);
      }
    }

    if (url.pathname !== EVENTS_PATH || request.method !== "GET") return null;
    const id = url.searchParams.get("id");
    const entry = id ? calendars.get(id) : calendars.values().next().value;
    if (!entry) return reply({ error: "Connect Google Calendar." }, 401);

    const range = {
      first: url.searchParams.get("first") || "",
      last: url.searchParams.get("last") || "",
      start: Date.parse(url.searchParams.get("from")),
      end: Date.parse(url.searchParams.get("to")),
    };
    const duration = range.end - range.start;
    // The full current week can start six days before the 30-day outlook.
    if (!(duration > 0 && duration <= 37 * DAY_MS && DATE.test(range.first) && DATE.test(range.last))) {
      return reply({ error: "Invalid calendar date range." }, 400);
    }

    try {
      const data = await readFeed(entry.url);
      if (!data) return reply({ error: "The private calendar link no longer works. Connect it again." }, 422);
      const calendar = new ICAL.Component(ICAL.parse(data));
      return reply({ name: calendarName(calendar), events: calendarEvents(calendar, range) });
    } catch {
      return reply({ error: "Calendar events could not load. Try refreshing Kathy HQ." }, 502);
    }
  };
}
