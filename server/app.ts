import { Hono } from "hono";
import { getPool } from "./db";
import { HttpError } from "./errors";
import { auth } from "./routes/auth";
import { registration } from "./routes/registration";
import { ls } from "./routes/ls";
import { monitoring } from "./routes/monitoring";
import { reports } from "./routes/reports";

export const app = new Hono();

app.use("*", async (c, next) => {
  const start = Date.now();
  await next();
  c.res.headers.set("X-Content-Type-Options", "nosniff");
  c.res.headers.set("X-Frame-Options", "DENY");
  c.res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  c.res.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  c.res.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  if (c.req.path.startsWith("/api")) c.res.headers.set("Cache-Control", "no-store");
  if (c.req.path !== "/api/health") console.log(`${c.req.method} ${c.req.path} -> ${c.res.status} (${Date.now() - start} ms)`);
});

app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ detail: err.message }, err.status as any);
  console.error("Unhandled error on", c.req.path, err);
  return c.json({ detail: "Terjadi kesalahan pada server" }, 500);
});
app.notFound((c) => c.json({ detail: "Not Found" }, 404));

app.get("/api/health", async (c) => {
  try { await getPool().query("select 1"); }
  catch { return c.json({ status: "error", db: "down" }, 503); }
  return c.json({ status: "ok", db: "ok", version: "2.0.0" });
});

for (const r of [auth, registration, ls, monitoring, reports]) app.route("/", r);
