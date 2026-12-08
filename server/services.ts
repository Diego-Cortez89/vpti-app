import type { Db } from "./db";

export async function audit(db: Db, user: string | null, action: string, entity: string | null = null,
  entityId: number | null = null, detail: string | null = null) {
  await db.query("INSERT INTO audit_logs (username, action, entity, entity_id, detail) VALUES ($1,$2,$3,$4,$5)",
    [user, action, entity, entityId, detail]);
}

/** Buat notifikasi. Mengembalikan false bila dedupe_key sudah ada. */
export async function notify(db: Db, message: string,
  o: { lsId?: number; role?: string; user?: string; level?: string; key?: string } = {}): Promise<boolean> {
  const r = await db.query(
    `INSERT INTO notifications (message, ls_id, target_role, target_user, level, dedupe_key)
     VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (dedupe_key) DO NOTHING`,
    [message, o.lsId ?? null, o.role ?? null, o.user ?? null, o.level ?? "info", o.key ?? null]);
  return (r.rowCount ?? 0) > 0;
}

export async function setStage(db: Db, ls: { id: number; stage: string }, to: string, user: string, note: string | null = null) {
  await db.query("INSERT INTO stage_history (ls_id, from_stage, to_stage, by_user, note) VALUES ($1,$2,$3,$4,$5)",
    [ls.id, ls.stage, to, user, note]);
  await db.query("UPDATE ls SET stage=$1, stage_entered_at=now() WHERE id=$2", [to, ls.id]);
  ls.stage = to;
}

export async function addVersion(db: Db, lsId: number, version: number,
  snapshot: Record<string, unknown>, user: string, reason: string | null) {
  await db.query("INSERT INTO ls_versions (ls_id, version, snapshot, changed_by, reason) VALUES ($1,$2,$3,$4,$5)",
    [lsId, version, JSON.stringify(snapshot), user, reason]);
}
