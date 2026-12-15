import { createGoogleCalendar } from "./google-calendar.js";
import { isVoicePath, handleVoiceConnector } from "./voice-connector.js";
import { importRecipe } from "./recipe-import.js";
import { handlePrivateSync, sharedCalendarConnections } from "./sync-worker.js";
export { PrivateSync } from "./sync-worker.js";

const APP_ORIGIN = "https://kathy-hq.katharinemarrlivingword.workers.dev";
const AUTH_PATH = "/.netlify/functions/ticktick-auth";
const CALLBACK_PATH = "/.netlify/functions/ticktick-callback";
const API_PATH = "/.netlify/functions/ticktick-api";
const ACTION_PATH = "/.netlify/functions/ticktick-action";
const TICKTICK_API = "https://api.ticktick.com/open/v1";
const TICKTICK_ID = /^[a-zA-Z0-9_-]{1,96}$/;
const REDIRECT_URI = APP_ORIGIN + CALLBACK_PATH;
const SCOPE = "tasks:read tasks:write";
const STATE_COOKIE = "__Host-kathy_ticktick_state";
const TOKEN_COOKIE = "__Host-kathy_ticktick_token";

function readCookie(request, name) {
  const prefix = name + "=";
  const cookie = (request.headers.get("Cookie") || "")
    .split(/;\s*/)
    .find(value => value.startsWith(prefix));
  return cookie?.slice(prefix.length);
}

function cookie(name, value, maxAge) {
  const lifetime = maxAge === undefined ? "" : "; Max-Age=" + maxAge;
  return name + "=" + value + "; Path=/; Secure; HttpOnly; SameSite=Lax" + lifetime;
}

function redirect(location, cookies = []) {
  const headers = new Headers({
    Location: location,
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  });
  for (const value of cookies) headers.append("Set-Cookie", value);
  return new Response(null, { status: 303, headers });
}

function completeSignIn(result, tokenCookie) {
  const cookies = [cookie(STATE_COOKIE, "", 0)];
  if (tokenCookie) cookies.push(tokenCookie);
  return redirect("/?ticktick=" + result, cookies);
}

async function exchangeCode(request, url, env) {
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || state !== readCookie(request, STATE_COOKIE) ||
      !env.TICKTICK_CLIENT_ID || !env.TICKTICK_CLIENT_SECRET) {
    return completeSignIn("error");
  }

  const credentials = env.TICKTICK_CLIENT_ID.trim() + ":" + env.TICKTICK_CLIENT_SECRET.trim();
  const basic = btoa(String.fromCharCode(...new TextEncoder().encode(credentials)));
  const form = new URLSearchParams({
    code,
    grant_type: "authorization_code",
    scope: SCOPE,
    redirect_uri: REDIRECT_URI,
  });

  const tokenResponse = await fetch("https://ticktick.com/oauth/token", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: "Basic " + basic,
    },
    body: form.toString(),
    redirect: "manual",
  }).catch(() => null);

  if (!tokenResponse?.ok) {
    console.warn("TickTick token endpoint did not accept the exchange", tokenResponse?.status ?? "network error");
    return completeSignIn("error");
  }

  const token = await tokenResponse.json().catch(() => null);
  if (typeof token?.access_token !== "string" || !/^[A-Za-z0-9._~+/-]+=*$/.test(token.access_token)) {
    console.warn("TickTick token endpoint did not return a usable access token");
    return completeSignIn("error");
  }

  const lifetime = Math.floor(Number(token.expires_in));
  const maxAge = lifetime > 0 && Number.isFinite(lifetime) ? lifetime : undefined;
  return completeSignIn("connected", cookie(TOKEN_COOKIE, token.access_token, maxAge));
}

async function readTasks(request, url) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  const token = readCookie(request, TOKEN_COOKIE);
  const auth = tickTickAuthorization(request);
  if (!auth?.startsWith("Bearer ")) {
    return Response.json({ error: "Missing TickTick access token" }, { status: 401, headers });
  }

  const apiPath = url.searchParams.get("path") || "";
  const filterInbox = apiPath === "/task/filter";
  if (!filterInbox && !/^\/project(?:\/[a-zA-Z0-9_-]+\/data)?$/.test(apiPath)) {
    return Response.json({ error: "Invalid TickTick API path" }, { status: 400, headers });
  }

  try {
    const ticktickResponse = await fetch(TICKTICK_API + apiPath, {
      method: filterInbox ? "POST" : "GET",
      headers: {
        Authorization: auth,
        Accept: "application/json",
        ...(filterInbox && { "Content-Type": "application/json" }),
      },
      body: filterInbox ? JSON.stringify({ status: [0] }) : undefined,
      redirect: "manual",
    });

    if (ticktickResponse.status >= 300 && ticktickResponse.status < 400) {
      throw new Error("Unexpected TickTick API redirect");
    }
    if (ticktickResponse.status === 401 && token) {
      headers.set("Set-Cookie", cookie(TOKEN_COOKIE, "", 0));
    }
    headers.set("Content-Type", ticktickResponse.headers.get("Content-Type") || "application/json");
    return new Response(ticktickResponse.body, { status: ticktickResponse.status, headers });
  } catch {
    return Response.json({ error: "TickTick is unavailable" }, { status: 502, headers });
  }
}

function tickTickAuthorization(request) {
  const token = readCookie(request, TOKEN_COOKIE);
  return token ? "Bearer " + token : request.headers.get("Authorization");
}

async function changeInboxTask(request) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  const reply = (data, status = 200) => Response.json(data, { status, headers });
  if (request.headers.get("Origin") !== APP_ORIGIN) return reply({ error: "Invalid request origin." }, 403);
  const auth = tickTickAuthorization(request);
  if (!auth?.startsWith("Bearer ")) return reply({ error: "Reconnect TickTick to change this task." }, 401);

  const input = await request.json().catch(() => null);
  const { action, projectId, taskId, destination, dueDate, startDate, isAllDay, timeZone, title, content, desc } = input || {};
  const validId = value => typeof value === "string" && TICKTICK_ID.test(value);
  if (action !== "create" && (!validId(projectId) || !validId(taskId))) {
    return reply({ error: "This task could not be identified in TickTick." }, 400);
  }

  let path;
  let data;
  if (action === "create" && validId(destination) &&
      typeof title === "string" && title.trim() && title.length <= 4000) {
    path = "/task";
    data = { title: title.trim(), projectId: destination };
  } else if (action === "complete") {
    path = "/project/" + projectId + "/task/" + taskId + "/complete";
  } else if (action === "move" && validId(destination) && destination !== projectId) {
    path = "/task/move";
    data = [{ fromProjectId: projectId, toProjectId: destination, taskId }];
  } else if (action === "date" || action === "edit") {
    const datePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.000\+0000$/;
    const validDate = value => typeof value === "string" && datePattern.test(value) && Number.isFinite(Date.parse(value));
    if (((action === "date" || dueDate !== undefined) && !validDate(dueDate)) || (startDate !== undefined && !validDate(startDate))) {
      return reply({ error: "Choose a valid due date." }, 400);
    }
    path = "/task/" + taskId;
    data = { id: taskId, projectId };
    if (dueDate !== undefined) data.dueDate = dueDate;
    if (action === "edit") {
      if (title !== undefined && (typeof title !== "string" || !title.trim() || title.length > 4000)) {
        return reply({ error: "Enter a task title." }, 400);
      }
      if ([content, desc].some(field => field !== undefined && (typeof field !== "string" || field.length > 20000))) {
        return reply({ error: "The task details are too long." }, 400);
      }
      if (title !== undefined) data.title = title.trim();
      if (content !== undefined) data.content = content;
      if (desc !== undefined) data.desc = desc;
    }
    if (startDate !== undefined) data.startDate = startDate;
    if (typeof isAllDay === "boolean") data.isAllDay = isAllDay;
    if (typeof timeZone === "string" && /^[a-zA-Z0-9_+\/-]{1,80}$/.test(timeZone)) data.timeZone = timeZone;
  } else {
    return reply({ error: "Choose a valid TickTick action." }, 400);
  }

  try {
    const response = await fetch(TICKTICK_API + path, {
      method: "POST",
      headers: { Authorization: auth, "Content-Type": "application/json", Accept: "application/json" },
      body: data ? JSON.stringify(data) : undefined,
      redirect: "manual",
    });
    if (response.status === 401) {
      headers.set("Set-Cookie", cookie(TOKEN_COOKIE, "", 0));
      return reply({ error: "Reconnect TickTick to change this task." }, 401);
    }
    if (response.status === 403) return reply({ error: "TickTick did not allow this change. Reconnect and try again." }, 403);
    if (!response.ok) return reply({
      error: action === "create"
        ? "Could not confirm the filing. Check the destination list in TickTick before trying again."
        : "TickTick did not save this change. Refresh and try again.",
    }, 502);
    if (action === "create") {
      const created = await response.json();
      if (!validId(created.id) || (created.projectId && created.projectId !== destination)) {
        return reply({ error: "TickTick did not confirm the new task. Check the destination list before retrying." }, 409);
      }
    }
    if (action === "move") {
      const moved = await response.json();
      if (!Array.isArray(moved) || !moved.some(task => task.id === taskId)) {
        return reply({ error: "TickTick did not confirm the move. Refresh before trying again." }, 409);
      }
    }
    return reply({ ok: true });
  } catch {
    return reply({
      error: action === "create"
        ? "Could not confirm the filing. Check the destination list in TickTick before trying again."
        : "Could not confirm the change in TickTick. Refresh before trying again.",
    }, 502);
  }
}

function calendarHandler(env) {
  return createGoogleCalendar({
    origin: APP_ORIGIN, cookie, readCookie,
    sharedCalendars: (request, payload) => sharedCalendarConnections(request, env, payload.action, payload),
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (isVoicePath(url.pathname)) return handleVoiceConnector(request, env, APP_ORIGIN);
    if (url.pathname.startsWith("/api/sync/")) return handlePrivateSync(request, env, APP_ORIGIN);
    if (url.pathname === "/api/recipe-import") return importRecipe(request, url);
    if (url.pathname.startsWith("/api/google-calendar/")) {
      const response = await calendarHandler(env)(request, url);
      if (response) return response;
    }
    if (url.pathname === ACTION_PATH && request.method === "POST") return changeInboxTask(request);
    if (request.method === "GET") {
      if (url.pathname === AUTH_PATH) {
        if (url.origin !== APP_ORIGIN) return redirect(APP_ORIGIN + AUTH_PATH);
        if (!env.TICKTICK_CLIENT_ID || !env.TICKTICK_CLIENT_SECRET) {
          return completeSignIn("error");
        }
        const state = crypto.randomUUID();
        const authUrl = new URL("https://ticktick.com/oauth/authorize");
        authUrl.search = new URLSearchParams({
          client_id: env.TICKTICK_CLIENT_ID.trim(),
          scope: SCOPE,
          state,
          redirect_uri: REDIRECT_URI,
          response_type: "code",
        });
        return redirect(authUrl.toString(), [cookie(STATE_COOKIE, state, 600)]);
      }
      if (url.pathname === CALLBACK_PATH) {
        return exchangeCode(request, url, env);
      }
      if (url.pathname === API_PATH) {
        return readTasks(request, url);
      }
    }

    return env.ASSETS.fetch(request);
  },
};
