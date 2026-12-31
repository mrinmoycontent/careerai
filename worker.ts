interface Env {
  ASSETS: Fetcher;
  API_ORIGIN?: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      const origin = env.API_ORIGIN?.trim();

      if (
        !origin ||
        origin.includes("YOUR_DEPLOYED_FASTAPI_ORIGIN")
      ) {
        return Response.json(
          {
            error:
              "CareerAI backend is not configured. API_ORIGIN must contain the public FastAPI server URL.",
          },
          { status: 503 }
        );
      }

      let backend: URL;

      try {
        backend = new URL(origin);
      } catch {
        return Response.json(
          { error: "API_ORIGIN is not a valid URL." },
          { status: 503 }
        );
      }

      if (
        backend.protocol !== "https:" &&
        backend.hostname !== "localhost" &&
        backend.hostname !== "127.0.0.1"
      ) {
        return Response.json(
          { error: "The deployed API_ORIGIN must use HTTPS." },
          { status: 503 }
        );
      }

      const apiPath = url.pathname.replace(/^\/api/, "");
      const target = new URL(apiPath + url.search, backend.origin);

      const headers = new Headers(request.headers);
      headers.delete("host");
      headers.set("accept", "application/json");

      try {
        const upstream = await fetch(target.toString(), {
          method: request.method,
          headers,
          body:
            request.method === "GET" || request.method === "HEAD"
              ? undefined
              : request.body,
          redirect: "follow",
        });

        const contentType =
          upstream.headers.get("content-type") || "";

        if (contentType.toLowerCase().includes("text/html")) {
          return Response.json(
            {
              error:
                "The FastAPI server returned HTML instead of JSON. Check that API_ORIGIN points to the backend, not the CareerAI website.",
            },
            { status: 502 }
          );
        }

        return new Response(upstream.body, {
          status: upstream.status,
          headers: upstream.headers,
        });
      } catch (error) {
        return Response.json(
          {
            error:
              error instanceof Error
                ? `Could not reach the CareerAI backend: ${error.message}`
                : "Could not reach the CareerAI backend.",
          },
          { status: 502 }
        );
      }
    }

    return env.ASSETS.fetch(request);
  },
};
