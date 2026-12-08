import { Hono } from "hono";
import { SLA_HOURS, STAGES } from "../config";
import { getPool, one, q } from "../db";
import { scanSla, slaInfo } from "../sla";
import { authed, type AppEnv } from "../security";
import { dayKeyJkt, startOfTodayJkt } from "../time";
import { LS_SELECT, iso, lsRow } from "../views";

export const monitoring = new Hono<AppEnv>();

monitoring.get("/api/dashboard/summary", authed(), async (c) => {
  const db = getPool(), now = new Date(), start = startOfTodayJkt(now);
  const t = await one(db, `SELECT COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE submitted_at >= $1)::int AS today,
      COUNT(*) FILTER (WHERE issued_at >= $1)::int AS issued_today,
      COUNT(*) FILTER (WHERE stage <> 'Terbit' AND due_at < now())::int AS overdue,
      COUNT(*) FILTER (WHERE stage = 'Menunggu Approval')::int AS pending_approval FROM ls`, [start]);
  const pr = await one(db, "SELECT COUNT(*)::int AS n FROM revisions WHERE status='Diajukan'");
  const byStage = Object.fromEntries((await q(db, "SELECT stage, COUNT(*)::int AS n FROM ls GROUP BY stage")).map(r => [r.stage, r.n]));
  const sla = { ok: 0, warning: 0, breach: 0 };
  for (const l of await q(db, "SELECT stage, stage_entered_at, submitted_at FROM ls WHERE stage <> 'Terbit'")) {
    const i = slaInfo(l, now);
    if (i) sla[i.status]++;
  }
  return c.json({ ...t, pending_revisions: pr.n, sla, stages: STAGES.map(s => ({ stage: s, count: byStage[s] ?? 0 })) });
});

monitoring.get("/api/sla/overview", authed(), async (c) => {
  const now = new Date();
  const per: Record<string, { ok: number; warning: number; breach: number }> = {};
  for (const s of Object.keys(SLA_HOURS)) per[s] = { ok: 0, warning: 0, breach: 0 };
  const items: ReturnType<typeof lsRow>[] = [];
  for (const l of await q(getPool(), `${LS_SELECT} WHERE l.stage <> 'Terbit'`)) {
    const row = lsRow(l, now);
    per[l.stage][row.sla!.status]++;
    if (row.sla!.status !== "ok") items.push(row);
  }
  items.sort((a, b) => b.sla!.pct - a.sla!.pct);
  return c.json({ stages: Object.entries(SLA_HOURS).map(([stage, limit_h]) => ({ stage, limit_h, ...per[stage] })), items });
});

monitoring.post("/api/sla/scan", authed("admin", "supervisor"), async (c) =>
  c.json({ created: await scanSla(getPool()) }));

monitoring.get("/api/stats", authed(), async (c) => {
  const now = new Date();
  const rows = await q(getPool(), LS_SELECT);
  const days = Array.from({ length: 14 }, (_, i) => dayKeyJkt(new Date(now.getTime() - (13 - i) * 86400e3)));
  const sub: Record<string, number> = {}, iss: Record<string, number> = {};
  const off: Record<string, { total: number; issued: number; breach: number }> = {};
  const cust: Record<string, number> = {};
  for (const l of rows) {
    const k = dayKeyJkt(new Date(l.submitted_at)); sub[k] = (sub[k] ?? 0) + 1;
    if (l.issued_at) { const ik = dayKeyJkt(new Date(l.issued_at)); iss[ik] = (iss[ik] ?? 0) + 1; }
    const o = (off[l.officer ?? "-"] ??= { total: 0, issued: 0, breach: 0 });
    o.total++; if (l.issued_at) o.issued++;
    if (slaInfo(l, now)?.status === "breach") o.breach++;
    cust[l.customer] = (cust[l.customer] ?? 0) + 1;
  }
  const done = rows.filter(l => l.issued_at);
  const avg = done.length ? Math.round(done.reduce((a, l) => a + (+new Date(l.issued_at) - +new Date(l.submitted_at)), 0) / 3600e3 / done.length * 10) / 10 : 0;
  const comp = done.length ? Math.round(100 * done.filter(l => +new Date(l.issued_at) <= +new Date(l.due_at)).length / done.length) : null;
  return c.json({
    total: rows.length, issued: done.length, avg_cycle_hours: avg, sla_compliance: comp,
    throughput: days.map(d => ({ date: d, submitted: sub[d] ?? 0, issued: iss[d] ?? 0 })),
    by_officer: Object.entries(off).sort((a, b) => b[1].total - a[1].total).map(([officer, v]) => ({ officer, ...v })),
    top_customers: Object.entries(cust).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([customer, count]) => ({ customer, count })),
  });
});

// ---------- Notifikasi ----------
monitoring.get("/api/notifications", authed(), async (c) => {
  const u = c.get("user");
  const rows = await q(getPool(), `SELECT n.*, (r.id IS NOT NULL) AS read FROM notifications n
    LEFT JOIN notification_reads r ON r.notification_id = n.id AND r.username = $1
    WHERE n.target_user = $1 OR n.target_role = $2 ORDER BY n.id DESC LIMIT 30`, [u.username, u.role]);
  const items = rows.map(n => ({ id: n.id, message: n.message, ls_id: n.ls_id, level: n.level, at: iso(n.created_at), read: n.read }));
  return c.json({ unread: items.filter(i => !i.read).length, items });
});

monitoring.post("/api/notifications/read-all", authed(), async (c) => {
  const u = c.get("user");
  await getPool().query(`INSERT INTO notification_reads (notification_id, username)
    SELECT id, $1 FROM notifications WHERE target_user = $1 OR target_role = $2 ON CONFLICT DO NOTHING`, [u.username, u.role]);
  return c.json({ message: "ok" });
});

monitoring.post("/api/notifications/:id/read", authed(), async (c) => {
  await getPool().query(`INSERT INTO notification_reads (notification_id, username)
    SELECT id, $2 FROM notifications WHERE id = $1 ON CONFLICT DO NOTHING`, [Number(c.req.param("id")) || 0, c.get("user").username]);
  return c.json({ message: "ok" });
});
