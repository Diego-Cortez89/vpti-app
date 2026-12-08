import { SLA_HOURS } from "./config";
import { q, type Db } from "./db";
import { notify } from "./services";

export type SlaInfo = { status: "ok" | "warning" | "breach"; elapsed_h: number; limit_h: number; pct: number } | null;

/** Status SLA tahap berjalan: ok (<80%), warning (80-100%), breach (>100%). */
export function slaInfo(l: { stage: string; stage_entered_at: Date | string | null; submitted_at: Date | string }, now = new Date()): SlaInfo {
  const limit = SLA_HOURS[l.stage];
  if (limit === undefined) return null;
  const since = new Date(l.stage_entered_at ?? l.submitted_at);
  const elapsed = (now.getTime() - since.getTime()) / 3600e3;
  const pct = elapsed / limit;
  return {
    status: pct > 1 ? "breach" : pct >= 0.8 ? "warning" : "ok",
    elapsed_h: Math.round(elapsed * 10) / 10, limit_h: limit, pct: Math.round(pct * 100),
  };
}

/** Buat notifikasi untuk LS yang hampir/melewati SLA (tanpa duplikat). */
export async function scanSla(db: Db): Promise<number> {
  const now = new Date();
  let created = 0;
  const rows = await q(db, "SELECT id, ls_number, stage, stage_entered_at, submitted_at FROM ls WHERE stage <> 'Terbit'");
  for (const l of rows) {
    const info = slaInfo(l, now);
    if (!info || info.status === "ok") continue;
    const since = new Date(l.stage_entered_at ?? l.submitted_at).toISOString().replace(/[-:T.Z]/g, "");
    const key = `sla:${l.id}:${l.stage}:${info.status}:${since}`;
    const ok = info.status === "breach"
      ? await notify(db, `SLA terlampaui: ${l.ls_number} di tahap ${l.stage} (${info.elapsed_h} jam, batas ${info.limit_h} jam)`,
          { lsId: l.id, role: "supervisor", level: "danger", key })
      : await notify(db, `SLA hampir habis: ${l.ls_number} di tahap ${l.stage} (${info.pct}% dari batas)`,
          { lsId: l.id, role: "verifikator", level: "warning", key });
    if (ok) created++;
  }
  return created;
}
