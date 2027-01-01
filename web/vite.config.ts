import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** Serve api/talk.ts during local development, the way Vercel does in production. */
const api: Plugin = {
  name: "local-api",
  configureServer(server) {
    server.middlewares.use("/api/talk", async (req, res) => {
      const { POST } = await server.ssrLoadModule("../api/talk.ts");
      let body = "";
      for await (const c of req) body += c;
      const r: Response = await POST(new Request("http://local/api/talk", { method: "POST", body, headers: { "content-type": "application/json" } }));
      res.statusCode = r.status;
      res.setHeader("content-type", "application/json");
      res.end(await r.text());
    });
  },
};

export default defineConfig({ plugins: [react(), api], build: { target: "es2022" } });
