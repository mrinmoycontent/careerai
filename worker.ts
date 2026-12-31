
interface Env {
  ASSETS: Fetcher;
  API_ORIGIN: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/")) {
      if (!env.API_ORIGIN) {
        return Response.json(
          { error: "Backend API origin is not configured" },
          { status: 503 }
        );
      }

      const backend = new URL(env.API_ORIGIN);
      const apiPath = url.pathname.replace(/^\/api/, "");

      const target = new URL(apiPath + url.search, backend);

      const headers = new Headers(request.headers);
      headers.delete("host");

      const upstream = await fetch(target.toString(), {
        method: request.method,
        headers,
        body: ["GET", "HEAD"].includes(request.method)
          ? undefined
          : request.body,
        redirect: "follow"
      });

      return new Response(upstream.body, {
        status: upstream.status,
        headers: upstream.headers
      });
    }

    return env.ASSETS.fetch(request);
  }
};
