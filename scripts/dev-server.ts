import "dotenv/config";
import { serve } from "@hono/node-server";
import { app } from "../server/app";

const port = Number(process.env.PORT ?? 8000);
serve({ fetch: app.fetch, port }, () => console.log(`API lokal siap di http://localhost:${port}/api/health`));
