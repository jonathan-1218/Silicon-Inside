// Local dev only. On Vercel the SPA is served statically and /api/explain
// runs as a serverless function (see api/explain.ts).
import express from "express";
import { createServer as createViteServer } from "vite";
import dotenv from "dotenv";
import explain from "./api/explain";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json());
app.post("/api/explain", explain);

async function startServer() {
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: "spa",
  });
  app.use(vite.middlewares);

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Silicon Inside dev server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
