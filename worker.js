const APP_ORIGIN = "https://kathy-hq.katharinemarrlivingword.workers.dev";
const AUTH_PATH = "/.netlify/functions/ticktick-auth";
const CALLBACK_PATH = "/.netlify/functions/ticktick-callback";
const API_PATH = "/.netlify/functions/ticktick-api";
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
  if (!code || !state || state !== readCookie(request, STATE_COOKIE)) {
    return completeSignIn("error");
  }

  try {
    const tokenResponse = await fetch("https://ticktick.com/oauth/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: "Basic " + btoa(env.TICKTICK_CLIENT_ID + ":" + env.TICKTICK_CLIENT_SECRET),
      },
      body: new URLSearchParams({
        code,
        grant_type: "authorization_code",
        scope: SCOPE,
        redirect_uri: REDIRECT_URI,
      }),
      redirect: "error",
    });

    if (!tokenResponse.ok) {
      console.warn("TickTick token exchange failed", tokenResponse.status);
      return completeSignIn("error");
    }

    const token = await tokenResponse.json();
    if (typeof token.access_token !== "string" || !/^[A-Za-z0-9._~+/-]+=*$/.test(token.access_token)) {
      return completeSignIn("error");
    }

    const lifetime = Math.floor(Number(token.expires_in));
    const maxAge = lifetime > 0 && Number.isFinite(lifetime) ? lifetime : undefined;
    return completeSignIn("connected", cookie(TOKEN_COOKIE, token.access_token, maxAge));
  } catch {
    console.warn("TickTick token exchange could not be completed");
    return completeSignIn("error");
  }
}

async function readTasks(request, url) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  const token = readCookie(request, TOKEN_COOKIE);
  // Existing browsers can continue using their saved access token.
  const auth = token ? "Bearer " + token : request.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) {
    return Response.json({ error: "Missing TickTick access token" }, { status: 401, headers });
  }

  const apiPath = url.searchParams.get("path") || "";
  const filterInbox = apiPath === "/task/filter";
  if (!filterInbox && !/^\/project(?:\/[a-zA-Z0-9_-]+\/data)?$/.test(apiPath)) {
    return Response.json({ error: "Invalid TickTick API path" }, { status: 400, headers });
  }

  try {
    const ticktickResponse = await fetch("https://api.ticktick.com/open/v1" + apiPath, {
      method: filterInbox ? "POST" : "GET",
      headers: {
        Authorization: auth,
        Accept: "application/json",
        ...(filterInbox && { "Content-Type": "application/json" }),
      },
      body: filterInbox ? JSON.stringify({ status: [0] }) : undefined,
      redirect: "error",
    });

    if (ticktickResponse.status === 401 && token) {
      headers.set("Set-Cookie", cookie(TOKEN_COOKIE, "", 0));
    }
    headers.set("Content-Type", ticktickResponse.headers.get("Content-Type") || "application/json");
    return new Response(ticktickResponse.body, { status: ticktickResponse.status, headers });
  } catch {
    return Response.json({ error: "TickTick is unavailable" }, { status: 502, headers });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET") {
      if (url.pathname === AUTH_PATH) {
        if (url.origin !== APP_ORIGIN) return redirect(APP_ORIGIN + AUTH_PATH);
        if (!env.TICKTICK_CLIENT_ID || !env.TICKTICK_CLIENT_SECRET) {
          return completeSignIn("error");
        }
        const state = crypto.randomUUID();
        const authUrl = new URL("https://ticktick.com/oauth/authorize");
        authUrl.search = new URLSearchParams({
          client_id: env.TICKTICK_CLIENT_ID,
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
