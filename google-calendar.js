const AUTH_PATH = "/api/google-calendar/auth";
const CALLBACK_PATH = "/api/google-calendar/callback";
const EVENTS_PATH = "/api/google-calendar/events";
const STATE_COOKIE = "__Host-kathy_google_state";
const SESSION_COOKIE = "__Host-kathy_google_calendar";
const SCOPE = "https://www.googleapis.com/auth/calendar.events.owned.readonly";
const SESSION_AGE = 60 * 60 * 24 * 30;
const TOKEN_URL = "https://oauth2.googleapis.com/token";

function encode(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function decode(value) {
  return Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), c => c.charCodeAt(0));
}

async function sessionKey(secret) {
  const material = new TextEncoder().encode("kathy-hq/google-calendar:" + secret);
  const hash = await crypto.subtle.digest("SHA-256", material);
  return crypto.subtle.importKey("raw", hash, "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function sealSession(session, secret) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(JSON.stringify(session));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await sessionKey(secret), data);
  return encode(iv) + "." + encode(new Uint8Array(encrypted));
}

async function openSession(value, secret) {
  if (!value) return null;
  try {
    const [iv, data] = value.split(".");
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: decode(iv) }, await sessionKey(secret), decode(data)
    );
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    return null;
  }
}

async function requestToken(credentials, params) {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...credentials, ...params }).toString(),
    redirect: "manual",
  }).catch(() => null);
  const token = await response?.json().catch(() => null);
  return { token, ok: response?.ok && typeof token?.access_token === "string" && Number(token.expires_in) > 0 };
}

async function events(session, start, end) {
  const url = new URL("https://www.googleapis.com/calendar/v3/calendars/primary/events");
  url.search = new URLSearchParams({
    timeMin: start.toISOString(),
    timeMax: end.toISOString(),
    singleEvents: "true",
    orderBy: "startTime",
    fields: "items(summary,start,end),nextPageToken",
  });
  const items = [];
  let pageToken;
  // Google can return a short page even when more events remain.
  do {
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const response = await fetch(url, {
      headers: { Authorization: "Bearer " + session.accessToken },
      redirect: "manual",
    });
    if (!response.ok) return { status: response.status };
    const page = await response.json();
    items.push(...(page.items || []));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return { status: 200, items };
}

export function createGoogleCalendar({ origin, cookie, readCookie, redirect }) {
  const callback = origin + CALLBACK_PATH;
  const returnToCalendar = (result, cookies = []) => redirect("/?calendar=" + result, cookies);
  const clearState = cookie(STATE_COOKIE, "", 0);
  const clearSession = cookie(SESSION_COOKIE, "", 0);
  const storeSession = async (session, secret) =>
    cookie(SESSION_COOKIE, await sealSession(session, secret), SESSION_AGE);

  return async function handleGoogleCalendar(request, url, env) {
    const credentials = {
      client_id: env.GOOGLE_CALENDAR_CLIENT_ID?.trim(),
      client_secret: env.GOOGLE_CALENDAR_CLIENT_SECRET?.trim(),
    };
    const configured = credentials.client_id && credentials.client_secret;

    if (url.pathname === AUTH_PATH) {
      if (url.origin !== origin) return redirect(origin + AUTH_PATH);
      if (!configured) return returnToCalendar("unavailable");
      const state = crypto.randomUUID();
      const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      authUrl.search = new URLSearchParams({
        client_id: credentials.client_id,
        redirect_uri: callback,
        response_type: "code",
        scope: SCOPE,
        access_type: "offline",
        prompt: "consent",
        state,
      });
      return redirect(authUrl.toString(), [cookie(STATE_COOKIE, state, 600)]);
    }

    if (url.pathname === CALLBACK_PATH) {
      const code = url.searchParams.get("code");
      const state = url.searchParams.get("state");
      if (!configured || !code || !state || state !== readCookie(request, STATE_COOKIE)) {
        return returnToCalendar("error", [clearState]);
      }

      const { token, ok } = await requestToken(credentials, {
        code,
        grant_type: "authorization_code",
        redirect_uri: callback,
      });
      if (!ok || !token.scope?.split(/\s+/).includes(SCOPE) || typeof token.refresh_token !== "string") {
        return returnToCalendar("error", [clearState]);
      }
      const session = {
        accessToken: token.access_token,
        refreshToken: token.refresh_token,
        expiresAt: Date.now() + Number(token.expires_in) * 1000,
      };
      return returnToCalendar("connected", [clearState, await storeSession(session, credentials.client_secret)]);
    }

    if (url.pathname !== EVENTS_PATH) return null;

    const headers = new Headers({ "Cache-Control": "no-store" });
    const reply = (data, status = 200) => Response.json(data, { status, headers });
    if (!configured) return reply({ error: "Calendar setup is pending." }, 503);
    const session = await openSession(readCookie(request, SESSION_COOKIE), credentials.client_secret);
    if (!session) return reply({ error: "Connect Google Calendar." }, 401);

    const start = new Date(url.searchParams.get("from") || "");
    const end = new Date(url.searchParams.get("to") || "");
    const range = end - start;
    if (!(range > 0 && range <= 32 * 86400000)) {
      return reply({ error: "Invalid calendar date range." }, 400);
    }

    try {
      let result = session.expiresAt > Date.now() + 60000 ? await events(session, start, end) : null;
      if (!result || result.status === 401) {
        const { token, ok } = await requestToken(credentials, {
          grant_type: "refresh_token",
          refresh_token: session.refreshToken,
        });
        if (!ok) {
          if (token?.error !== "invalid_grant") return reply({ error: "Calendar is temporarily unavailable." }, 502);
          headers.set("Set-Cookie", clearSession);
          return reply({ error: "Reconnect Google Calendar." }, 401);
        }
        session.accessToken = token.access_token;
        session.refreshToken = token.refresh_token || session.refreshToken;
        session.expiresAt = Date.now() + Number(token.expires_in) * 1000;
        headers.set("Set-Cookie", await storeSession(session, credentials.client_secret));
        result = await events(session, start, end);
      }
      if (result.status === 401) {
        headers.set("Set-Cookie", clearSession);
        return reply({ error: "Reconnect Google Calendar." }, 401);
      }
      if (result.status !== 200) return reply({ error: "Could not read Google Calendar." }, 502);
      return reply({ events: result.items });
    } catch {
      return reply({ error: "Calendar is temporarily unavailable." }, 502);
    }
  };
}
