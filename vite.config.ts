import { existsSync } from "node:fs";
import path from "node:path";
import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/**
 * Runs the Vercel functions in ./api (the order email) during `npm run dev`.
 * Products, orders and media live in Supabase in every environment.
 */
function devApi(): Plugin {
  return {
    name: "dev-api",
    apply: "serve",
    configureServer(server: ViteDevServer) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url || "";

        const m = /^\/api\/([a-z0-9-]+)(?:[/?]|$)/.exec(url);
        const file = m && path.resolve("api", `${m[1]}.ts`);
        if (!file || !existsSync(file)) return next();

        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        const raw = Buffer.concat(chunks);
        const type = String(req.headers["content-type"] || "");
        let body: unknown = undefined;
        if (raw.length) {
          if (type.includes("application/json")) {
            try { body = JSON.parse(raw.toString("utf8")); } catch { body = raw.toString("utf8"); }
          } else if (type.startsWith("text/")) body = raw.toString("utf8");
          else body = new Uint8Array(raw);
        }

        const vres = Object.assign(res, {
          status(code: number) { res.statusCode = code; return vres; },
          json(data: unknown) {
            if (!res.getHeader("Content-Type")) res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify(data));
          },
        });
        try {
          const mod = await server.ssrLoadModule(file);
          await mod.default(Object.assign(req, { body }), vres);
        } catch (err) {
          console.error(err);
          if (!res.headersSent) vres.status(500).json({ error: "server_error" });
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Make .env / .env.local values (ORDER_EMAIL, …) visible to the dev API.
  const env = loadEnv(mode, process.cwd(), "");
  for (const [k, v] of Object.entries(env)) if (process.env[k] === undefined) process.env[k] = v;

  return {
    plugins: [react(), tailwindcss(), devApi()],
    server: { port: 5340, strictPort: true },
    preview: { port: 5340, strictPort: true },
  };
});
