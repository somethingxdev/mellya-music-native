import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig, type Plugin } from "vite";

function previewMiddlewarePlugin(): Plugin {
  return {
    name: "mellya-preview-middleware",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url === "/" || req.url === "/index.html") {
          res.statusCode = 302;
          res.setHeader("Location", "/preview/");
          res.end();
          return;
        }
        if (req.url?.startsWith("/__audio_proxy?")) {
          void (async () => {
            try {
              const parsed = new URL(req.url!, "http://localhost");
              const targetUrl = parsed.searchParams.get("url") ?? "";
              const ua = parsed.searchParams.get("ua") ?? "";
              const target = new URL(targetUrl);
              if (
                target.protocol !== "https:" ||
                (!target.hostname.endsWith(".googlevideo.com") &&
                  target.hostname !== "googlevideo.com")
              ) {
                res.statusCode = 403;
                res.end("Forbidden audio target");
                return;
              }
              const headers: Record<string, string> = {};
              if (ua) headers["User-Agent"] = ua;
              const range = req.headers.range;
              if (typeof range === "string") headers["Range"] = range;
              const upstream = await fetch(target.href, { headers });
              res.statusCode = upstream.status;
              for (const header of ["content-type", "content-length", "content-range", "accept-ranges"]) {
                const value = upstream.headers.get(header);
                if (value) res.setHeader(header, value);
              }
              const bytes = new Uint8Array(await upstream.arrayBuffer());
              res.end(bytes);
            } catch {
              res.statusCode = 502;
              res.end("Audio proxy error");
            }
          })();
          return;
        }
        if (req.url !== "/__yt_proxy" || req.method !== "POST") {
          next();
          return;
        }
        const chunks: Uint8Array[] = [];
        req.on("data", (chunk: Uint8Array) => chunks.push(chunk));
        req.on("end", () => {
          void (async () => {
            try {
              const total = chunks.reduce((sum, part) => sum + part.byteLength, 0);
              const merged = new Uint8Array(total);
              let offset = 0;
              for (const part of chunks) {
                merged.set(part, offset);
                offset += part.byteLength;
              }
              const payload = JSON.parse(new TextDecoder().decode(merged)) as {
                url: string;
                method?: string;
                headers?: Record<string, string>;
                body?: string;
              };
              const target = new URL(payload.url);
              if (target.protocol !== "https:" || target.hostname !== "music.youtube.com") {
                res.statusCode = 403;
                res.end(JSON.stringify({ error: "Only https://music.youtube.com is allowed." }));
                return;
              }
              const upstream = await fetch(target.href, {
                method: payload.method ?? "GET",
                headers: payload.headers,
                body: payload.body,
              });
              const bytes = new Uint8Array(await upstream.arrayBuffer());
              res.statusCode = upstream.status;
              const contentType = upstream.headers.get("content-type");
              if (contentType) res.setHeader("Content-Type", contentType);
              res.end(bytes);
            } catch (error) {
              res.statusCode = 502;
              res.setHeader("Content-Type", "application/json");
              res.end(
                JSON.stringify({
                  error: error instanceof Error ? error.message : "Proxy request failed.",
                }),
              );
            }
          })();
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [svelte(), previewMiddlewarePlugin()],
  publicDir: false,
  resolve: {
    conditions: ["svelte-custom-renderer", "browser"],
    alias: [
      { find: /^svelte-sonner$/, replacement: "swiftui-svelte/sonner" },
      { find: /^mode-watcher$/, replacement: "swiftui-svelte/mode-watcher" },
    ],
  },
  define: {
    __SWIFTUI_SVELTE_DEV__: JSON.stringify(true),
    __SWIFTUI_SVELTE_VERSION__: JSON.stringify("preview"),
  },
  server: {
    open: "/preview/",
    port: 5174,
  },
});
