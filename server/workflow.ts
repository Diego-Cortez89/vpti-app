import { one, q, type Db } from "./db";
import { HttpError } from "./errors";
import type { User } from "./security";
import { audit, notify, setStage } from "./services";

export const STAFF = ["verifikator", "supervisor", "admin"];
export const APPROVER = ["supervisor", "admin"];

export const ACTIONS: Record<string, { frm: string; to: string; roles: string[] }> = {
  start_doc_verification: { frm: "Pengajuan", to: "Verifikasi Dokumen", roles: STAFF },
  complete_doc_verification: { frm: "Verifikasi Dokumen", to: "Verifikasi Fisik", roles: STAFF },
  complete_physical: { frm: "Verifikasi Fisik", to: "Laporan Lapangan", roles: STAFF },
  submit_field_report: { frm: "Laporan Lapangan", to: "Verifikasi Final", roles: STAFF },
  final_verify: { frm: "Verifikasi Final", to: "Menunggu Approval", roles: STAFF },
  approve_issue: { frm: "Menunggu Approval", to: "Terbit", roles: APPROVER },
  reject_issue: { frm: "Menunggu Approval", to: "Verifikasi Final", roles: APPROVER },
};

export async function finalVerifier(db: Db, lsId: number): Promise<string | null> {
  const r = await one(db, "SELECT by_user FROM stage_history WHERE ls_id=$1 AND to_stage='Menunggu Approval' ORDER BY id DESC LIMIT 1", [lsId]);
  return r?.by_user ?? null;
}

/** Aksi yang boleh dijalankan user pada tahap LS saat ini (termasuk aturan four-eyes). */
export function availableActions(stage: string, user: { username: string; role: string }, verifier: string | null): string[] {
  return Object.entries(ACTIONS)
    .filter(([name, a]) => a.frm === stage && a.roles.includes(user.role) && !(name === "approve_issue" && verifier === user.username))
    .map(([name]) => name);
}

export async function runAction(db: Db, lsId: number, name: string, user: User, noteIn?: string | null, result?: string | null) {
  const a = ACTIONS[name];
  if (!a) throw new HttpError(404, "Aksi tidak dikenal");
  if (!a.roles.includes(user.role)) throw new HttpError(403, "Role Anda tidak berwenang untuk aksi ini");
  const ls = await one(db, "SELECT l.id, l.ls_number, l.stage FROM ls l WHERE l.id=$1 FOR UPDATE", [lsId]);
  if (!ls) throw new HttpError(404, "LS tidak ditemukan");
  if (ls.stage !== a.frm) throw new HttpError(409, `Aksi tidak valid pada tahap '${ls.stage}'`);
  const note = (noteIn ?? "").trim() || null;
  const tag = `WF_${name.toUpperCase()}`;

  if (name === "complete_doc_verification") {
    const bad = await q(db, "SELECT name FROM documents WHERE ls_id=$1 AND status<>'Valid' ORDER BY id", [lsId]);
    if (bad.length) throw new HttpError(409, "Dokumen belum valid: " + bad.map(b => b.name).join(", "));
  } else if (name === "complete_physical") {
    if (result !== "Sesuai" && result !== "Tidak Sesuai") throw new HttpError(422, "Hasil pemeriksaan wajib: Sesuai atau Tidak Sesuai");
    if (!note) throw new HttpError(422, "Catatan pemeriksaan wajib diisi");
    await db.query("INSERT INTO inspections (ls_id, kind, inspector, inspected_at, result, notes) VALUES ($1,'Fisik',$2,now(),$3,$4)",
      [lsId, user.full_name, result, note]);
    if (result === "Tidak Sesuai") {
      await notify(db, `${ls.ls_number}: pemeriksaan fisik Tidak Sesuai. Perlu revisi data.`, { lsId, role: "supervisor", level: "warning" });
      await audit(db, user.username, tag, "LS", lsId, "Tidak Sesuai: " + note);
      return { message: "Hasil 'Tidak Sesuai' dicatat. LS tetap di tahap ini; ajukan revisi data bila perlu.", stage: ls.stage };
    }
  } else if (name === "submit_field_report") {
    if (!note) throw new HttpError(422, "Isi laporan lapangan wajib diisi");
    await db.query("INSERT INTO inspections (ls_id, kind, inspector, inspected_at, result, notes) VALUES ($1,'Laporan Lapangan',$2,now(),'Lengkap',$3)",
      [lsId, user.full_name, note]);
  } else if (name === "final_verify") {
    const fisik = await one(db, "SELECT result FROM inspections WHERE ls_id=$1 AND kind='Fisik' ORDER BY id DESC LIMIT 1", [lsId]);
    if (!fisik || fisik.result !== "Sesuai") throw new HttpError(409, "Pemeriksaan fisik belum 'Sesuai'");
    if (!(await one(db, "SELECT 1 FROM inspections WHERE ls_id=$1 AND kind='Laporan Lapangan' LIMIT 1", [lsId])))
      throw new HttpError(409, "Laporan lapangan belum ada");
    if (await one(db, "SELECT 1 FROM documents WHERE ls_id=$1 AND status<>'Valid' LIMIT 1", [lsId]))
      throw new HttpError(409, "Masih ada dokumen yang belum valid");
  } else if (name === "approve_issue") {
    if ((await finalVerifier(db, lsId)) === user.username)
      throw new HttpError(403, "Prinsip four-eyes: pemverifikasi akhir tidak boleh menyetujui LS yang sama");
    await db.query("UPDATE ls SET issued_at=now() WHERE id=$1", [lsId]);
  } else if (name === "reject_issue") {
    if (!note) throw new HttpError(422, "Alasan penolakan wajib diisi");
  }

  const fv = await finalVerifier(db, lsId);
  await setStage(db, ls, a.to, user.username, note);
  if (name === "final_verify") await notify(db, `${ls.ls_number} menunggu approval penerbitan`, { lsId, role: "supervisor" });
  else if (name === "approve_issue" && fv) await notify(db, `${ls.ls_number} telah terbit`, { lsId, user: fv });
  else if (name === "reject_issue" && fv) await notify(db, `${ls.ls_number} dikembalikan: ${note}`, { lsId, user: fv, level: "warning" });
  await audit(db, user.username, tag, "LS", lsId, `${a.frm} -> ${a.to}` + (note ? ` | ${note}` : ""));
  return { message: `Berhasil. Tahap sekarang: ${a.to}`, stage: ls.stage };
}
