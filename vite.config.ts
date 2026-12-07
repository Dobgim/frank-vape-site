import { existsSync, promises as fs } from "node:fs";
import path from "node:path";
import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const MIME: Record<string, string> = {
  jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", avif: "image/avif",
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime",
};

/**
 * Runs the Vercel functions in ./api during `npm run dev`, so the admin
 * dashboard and ordering work locally (data is kept in ./.data), and serves
 * files uploaded there at /__media/….
 */
function devApi(): Plugin {
  return {
    name: "dev-api",
    apply: "serve",
    configureServer(server: ViteDevServer) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url || "";

        const media = /^\/__media\/([A-Za-z0-9._-]+)$/.exec(url.split("?")[0]);
        if (media) {
          const file = path.resolve(".data/media", media[1]);
          if (!existsSync(file)) return next();
          res.setHeader("Content-Type", MIME[media[1].split(".").pop()!.toLowerCase()] || "application/octet-stream");
          res.end(await fs.readFile(file));
          return;
        }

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
  // Make .env / .env.local values (ADMIN_PASSWORD, ORDER_EMAIL, …) visible to the dev API.
  const env = loadEnv(mode, process.cwd(), "");
  for (const [k, v] of Object.entries(env)) if (process.env[k] === undefined) process.env[k] = v;

  return {
    plugins: [react(), tailwindcss(), devApi()],
    server: { port: 5340, strictPort: true },
    preview: { port: 5340, strictPort: true },
  };
});
