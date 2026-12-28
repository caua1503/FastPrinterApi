import { serve } from "bun";
import index from "./index.html";

const apiProxyTarget = (process.env.API_PROXY_TARGET || "http://127.0.0.1:8000").replace(/\/+$/, "");

const server = serve({
  port: Number(process.env.PORT) || 3001,
  routes: {
    "/api/*": async (req) => {
      const url = new URL(req.url);
      const targetUrl = `${apiProxyTarget}${url.pathname}${url.search}`;
      const headers = new Headers(req.headers);
      headers.delete("host");

      const hasBody = req.method !== "GET" && req.method !== "HEAD";

      try {
        const upstream = await fetch(targetUrl, {
          method: req.method,
          headers,
          body: hasBody ? req.body : undefined,
          redirect: "manual",
        });

        const responseHeaders = new Headers(upstream.headers);
        responseHeaders.delete("content-encoding");
        responseHeaders.delete("content-length");

        return new Response(upstream.body, {
          status: upstream.status,
          statusText: upstream.statusText,
          headers: responseHeaders,
        });
      } catch {
        return Response.json(
          { detail: "Não foi possível conectar à API." },
          { status: 502 }
        );
      }
    },

    "/*": index,
  },

  development: process.env.NODE_ENV !== "production" && {
    hmr: true,
    console: true,
  },
});

console.log(`Server running at ${server.url}`);
