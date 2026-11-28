const NETLIFY_SITE = "https://cheery-hummingbird-9293c0.netlify.app";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    const callbackUrl =
      "https://kathy-hq.katharinemarrlivingword.workers.dev/.netlify/functions/ticktick-callback";

    // Start TickTick login
    if (url.pathname === "/.netlify/functions/ticktick-auth") {
      const authUrl = new URL("https://ticktick.com/oauth/authorize");

      authUrl.searchParams.set("client_id", env.TICKTICK_CLIENT_ID);
      authUrl.searchParams.set("scope", "tasks:read tasks:write");
      authUrl.searchParams.set("state", "kathy-hq");
      authUrl.searchParams.set("redirect_uri", callbackUrl);
      authUrl.searchParams.set("response_type", "code");

      return Response.redirect(authUrl.toString(), 302);
    }

    // TickTick callback
    if (url.pathname === "/.netlify/functions/ticktick-callback") {
      try {
        const code = url.searchParams.get("code");
        const state = url.searchParams.get("state");

        if (!code || state !== "kathy-hq") {
          throw new Error("Invalid TickTick response");
        }

        const form = new URLSearchParams();
        form.set("code", code);
        form.set("grant_type", "authorization_code");
        form.set("scope", "tasks:read tasks:write");
        form.set("redirect_uri", callbackUrl);

        const basic = btoa(
          env.TICKTICK_CLIENT_ID + ":" + env.TICKTICK_CLIENT_SECRET
        );

        const tokenResponse = await fetch(
          "https://ticktick.com/oauth/token",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/x-www-form-urlencoded",
              Authorization: "Basic " + basic,
            },
            body: form.toString(),
          }
        );

        const data = await tokenResponse.json();

        if (!tokenResponse.ok || !data.access_token) {
          throw new Error("TickTick token exchange failed");
        }

        const token = JSON.stringify(data.access_token);

        return new Response(
          `<!doctype html>
          <html>
          <head>
            <meta charset="utf-8">
            <title>Connecting TickTick</title>
          </head>
          <body>
            <script>
              localStorage.setItem("ticktick_access_token", ${token});
              location.replace("/?ticktick=connected");
            </script>
            Connecting TickTick…
          </body>
          </html>`,
          {
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-store",
            },
          }
        );
      } catch (error) {
        return new Response(
          `<!doctype html>
          <script>
            location.replace("/?ticktick=error");
          </script>`,
          {
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-store",
            },
          }
        );
      }
    }

    // TickTick API proxy
    if (url.pathname === "/.netlify/functions/ticktick-api") {
      const auth = request.headers.get("Authorization") || "";

      if (!auth.startsWith("Bearer ")) {
        return Response.json(
          { error: "Missing TickTick access token" },
          { status: 401 }
        );
      }

      const apiPath = url.searchParams.get("path") || "";

      if (
        !apiPath.startsWith("/") ||
        apiPath.includes("..") ||
        !/^\/project(?:\/[^/]+\/data)?$/.test(apiPath)
      ) {
        return Response.json(
          { error: "Invalid TickTick API path" },
          { status: 400 }
        );
      }

      const ticktickResponse = await fetch(
        "https://api.ticktick.com/open/v1" + apiPath,
        {
          headers: {
            Authorization: auth,
            Accept: "application/json",
          },
        }
      );

      return new Response(await ticktickResponse.text(), {
        status: ticktickResponse.status,
        headers: {
          "Content-Type":
            ticktickResponse.headers.get("Content-Type") ||
            "application/json",
          "Cache-Control": "no-store",
        },
      });
    }

    // Serve existing Kathy HQ from Netlify
    const target =
      NETLIFY_SITE + url.pathname + url.search;

    const response = await fetch(target, {
      method: request.method,
      headers: request.headers,
      body:
        request.method === "GET" || request.method === "HEAD"
          ? undefined
          : request.body,
    });

    const headers = new Headers(response.headers);

    headers.delete("content-security-policy");
    headers.delete("content-security-policy-report-only");

    return new Response(response.body, {
      status: response.status,
      headers,
    });
  },
};
