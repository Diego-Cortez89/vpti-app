import { Hono } from "hono";
import { getStore } from "@netlify/blobs";
import { putR2Object, getR2Object } from "../r2";
import { randomUUID } from "node:crypto";
import { MAX_UPLOAD_MB } from "../config";
import { getPool, one, q, tx } from "../db";
import { HttpError } from "../errors";
import { addVersion, audit, notify, setStage } from "../services";
import { authed, type AppEnv } from "../security";
import { startOfTodayJkt } from "../time";
import { LS_SELECT, iso, lsRow } from "../views";
import { APPROVER, STAFF, availableActions, finalVerifier, runAction } from "../workflow";

export const ls = new Hono<AppEnv>();
const FIELDS = ["weight_kg", "destination", "commodity", "customer"];
const bodyOf = async (c: any) => (await c.req.json().catch(() => ({}))) as Record<string, any>;
const idOf = (c: any, name = "id") => { const n = Number(c.req.param(name)); if (!Number.isInteger(n)) throw new HttpError(404, "Not Found"); return n; };

const revDict = (r: any, l?: any) => ({
  id: r.id, ls_id: r.ls_id, field: r.field, old: r.old_value, new: r.new_value, reason: r.reason, status: r.status,
  requested_by: r.requested_by, requested_at: iso(r.requested_at), decided_by: r.decided_by, decided_at: iso(r.decided_at),
  decision_note: r.decision_note, ...(l ? { ls_number: l.ls_number, customer: l.customer } : {}),
});

async function buildDetail(id: number, user: { username: string; role: string }) {
  const db = getPool();
  const l = await one(db, `${LS_SELECT} WHERE l.id=$1`, [id]);
  if (!l) throw new HttpError(404, "LS tidak ditemukan");
  const [docs, insp, revs, hist, vers, atts, fv] = await Promise.all([
    q(db, "SELECT * FROM documents WHERE ls_id=$1 ORDER BY id", [id]),
    q(db, "SELECT * FROM inspections WHERE ls_id=$1 ORDER BY id", [id]),
    q(db, "SELECT * FROM revisions WHERE ls_id=$1 ORDER BY id", [id]),
    q(db, "SELECT * FROM stage_history WHERE ls_id=$1 ORDER BY id", [id]),
    q(db, "SELECT * FROM ls_versions WHERE ls_id=$1 ORDER BY id", [id]),
    q(db, "SELECT * FROM attachments WHERE ls_id=$1 ORDER BY id", [id]),
    finalVerifier(db, id),
  ]);
  const pending = revs.some(r => r.status === "Diajukan");
  return {
    ...lsRow(l), prev_stage: l.prev_stage,
    documents: docs.map(d => ({ id: d.id, name: d.name, status: d.status, note: d.note, verified_by: d.verified_by })),
    inspections: insp.map(i => ({ kind: i.kind, inspector: i.inspector, inspected_at: iso(i.inspected_at), result: i.result, notes: i.notes })),
    revisions: revs.map(r => revDict(r)),
    history: hist.map(h => ({ from_stage: h.from_stage, to_stage: h.to_stage, by_user: h.by_user, note: h.note, at: iso(h.created_at) })),
    versions: vers.map(v => ({ version: v.version, snapshot: v.snapshot, changed_by: v.changed_by, reason: v.reason, at: iso(v.created_at) })),
    attachments: atts.map(a => ({ id: a.id, kind: a.kind, filename: a.filename, size: a.size, uploaded_by: a.uploaded_by, uploaded_at: iso(a.uploaded_at) })),
    available_actions: availableActions(l.stage, user, fv),
    can_verify_docs: l.stage === "Verifikasi Dokumen" && STAFF.includes(user.role),
    can_revise: STAFF.includes(user.role) && !["Terbit", "Revisi"].includes(l.stage) && !pending,
    can_upload: STAFF.includes(user.role) && l.stage !== "Terbit",
  };
}

ls.get("/api/ls", authed(), async (c) => {
  const { search = "", stage = "", today = "", sla = "", officer = "" } = c.req.query();
  const where: string[] = [], p: unknown[] = [];
  const param = (v: unknown) => { p.push(v); return `$${p.length}`; };
  if (search) { const n = param(`%${search}%`); where.push(`(l.ls_number ILIKE ${n} OR p.pi_number ILIKE ${n} OR p.customer ILIKE ${n})`); }
  if (stage) where.push(`l.stage = ${param(stage)}`);
  if (officer) where.push(`l.officer = ${param(officer)}`);
  if (today === "true") where.push(`l.submitted_at >= ${param(startOfTodayJkt())}`);
  const sql = `${LS_SELECT}${where.length ? " WHERE " + where.join(" AND ") : ""} ORDER BY l.submitted_at DESC`;
  let rows = (await q(getPool(), sql, p)).map(r => lsRow(r));
  if (sla) rows = rows.filter(r => r.sla && r.sla.status === sla);
  return c.json(rows);
});


/** Membuat record LS baru beserta PI, dokumen awal, histori, versi, dan audit dalam satu transaksi. */
ls.post("/api/ls", authed(...STAFF), async (c) => {
  const user = c.get("user");
  const b = await bodyOf(c);
  const lsNumber = String(b.ls_number ?? "").trim();
  const piNumber = String(b.pi_number ?? "").trim();
  const customer = String(b.customer ?? "").trim();
  const commodity = String(b.commodity ?? "").trim();
  const officer = String(b.officer ?? user.full_name).trim();
  const destination = String(b.destination ?? "").trim();
  const weight = Number(b.weight_kg);
  const docs = Array.isArray(b.documents) ? b.documents : ["Invoice", "Packing List", "Sertifikat Asal"];
  if (!lsNumber || lsNumber.length > 30) throw new HttpError(422, "Nomor LS wajib diisi (maks. 30 karakter)");
  if (!piNumber || piNumber.length > 30) throw new HttpError(422, "Nomor PI wajib diisi (maks. 30 karakter)");
  if (!customer || customer.length > 100) throw new HttpError(422, "Nama customer wajib diisi (maks. 100 karakter)");
  if (!commodity || commodity.length > 100) throw new HttpError(422, "Komoditas wajib diisi (maks. 100 karakter)");
  if (!officer || officer.length > 100) throw new HttpError(422, "Petugas wajib diisi (maks. 100 karakter)");
  if (!destination || destination.length > 100) throw new HttpError(422, "Negara/tujuan wajib diisi (maks. 100 karakter)");
  if (!Number.isSafeInteger(weight) || weight <= 0) throw new HttpError(422, "Berat harus berupa angka bulat positif (kg)");
  if (!docs.length || docs.length > 20 || docs.some((x: unknown) => typeof x !== "string" || !String(x).trim() || String(x).length > 100))
    throw new HttpError(422, "Daftar dokumen tidak valid");
  return c.json(await tx(async db => {
    if (await one(db, "SELECT 1 FROM ls WHERE lower(ls_number)=lower($1)", [lsNumber]))
      throw new HttpError(409, "Nomor LS sudah terdaftar");
    if (await one(db, "SELECT 1 FROM pi WHERE lower(pi_number)=lower($1)", [piNumber]))
      throw new HttpError(409, "Nomor PI sudah terdaftar");
    const pi = await one(db, "INSERT INTO pi (pi_number, customer, commodity) VALUES ($1,$2,$3) RETURNING id",
      [piNumber, customer, commodity]);
    const l = await one(db, `INSERT INTO ls
      (ls_number, pi_id, stage, officer, submitted_at, due_at, stage_entered_at, weight_kg, destination)
      VALUES ($1,$2,'Pengajuan',$3,now(),now()+interval '5 days',now(),$4,$5) RETURNING id`,
      [lsNumber, pi.id, officer, weight, destination]);
    for (const name of [...new Set(docs.map((x: string) => x.trim()))]) {
      await db.query("INSERT INTO documents (ls_id, name, status) VALUES ($1,$2,'Menunggu')", [l.id, name]);
    }
    await db.query("INSERT INTO stage_history (ls_id, from_stage, to_stage, by_user, note) VALUES ($1,NULL,'Pengajuan',$2,'Data LS dibuat melalui form input')",
      [l.id, user.username]);
    await addVersion(db, l.id, 1, { ls_number: lsNumber, pi_number: piNumber, customer, commodity, weight_kg: weight, destination, officer },
      user.username, "Data awal LS");
    await audit(db, user.username, "LS_CREATE", "LS", l.id, `${lsNumber} / ${piNumber} / ${customer}`);
    await notify(db, `LS baru ${lsNumber} telah dibuat dan menunggu verifikasi dokumen`, { lsId: l.id, role: "verifikator" });
    return { id: l.id, message: "Data LS berhasil disimpan ke database" };
  }), 201);
});

ls.get("/api/ls/:id", authed(), async (c) => {
  const id = idOf(c);
  const d = await buildDetail(id, c.get("user"));
  await audit(getPool(), c.get("user").username, "VIEW", "LS", id);
  return c.json(d);
});

ls.post("/api/ls/:id/actions/:action", authed(), async (c) => {
  const b = await bodyOf(c);
  return c.json(await tx(db => runAction(db, idOf(c), c.req.param("action"), c.get("user"), b.note, b.result)));
});

ls.post("/api/ls/:id/documents/:docId/verify", authed(...STAFF), async (c) => {
  const user = c.get("user"), lsId = idOf(c), docId = idOf(c, "docId");
  const b = await bodyOf(c);
  if (b.status !== "Valid" && b.status !== "Ditolak") throw new HttpError(422, "Status harus Valid atau Ditolak");
  const note = String(b.note ?? "").trim() || null;
  return c.json(await tx(async db => {
    const l = await one(db, "SELECT id, stage, ls_number FROM ls WHERE id=$1 FOR UPDATE", [lsId]);
    if (!l) throw new HttpError(404, "LS tidak ditemukan");
    if (l.stage !== "Verifikasi Dokumen") throw new HttpError(409, "Dokumen hanya dapat diverifikasi pada tahap Verifikasi Dokumen");
    const d = await one(db, "SELECT * FROM documents WHERE id=$1 AND ls_id=$2", [docId, lsId]);
    if (!d) throw new HttpError(404, "Dokumen tidak ditemukan");
    if (b.status === "Ditolak" && !note) throw new HttpError(422, "Alasan penolakan dokumen wajib diisi");
    await db.query("UPDATE documents SET status=$1, note=$2, verified_by=$3, verified_at=now() WHERE id=$4", [b.status, note, user.username, docId]);
    await audit(db, user.username, "DOC_VERIFY", "Document", docId, `${l.ls_number}/${d.name}: ${b.status}`);
    return { message: `Dokumen ${d.name}: ${b.status}` };
  }));
});

// ---------- Revisi & approval ----------
const getField = (l: any, f: string) => String(f === "weight_kg" ? l.weight_kg : f === "destination" ? l.destination : f === "customer" ? l.customer : l.commodity);

ls.post("/api/ls/:id/revisions", authed(...STAFF), async (c) => {
  const user = c.get("user"), lsId = idOf(c);
  const b = await bodyOf(c);
  const field = String(b.field ?? ""), nv = String(b.new_value ?? "").trim(), reason = String(b.reason ?? "").trim();
  if (!FIELDS.includes(field)) throw new HttpError(422, "Bidang revisi tidak valid");
  if (!nv || nv.length > 100) throw new HttpError(422, "Nilai baru wajib diisi (maks. 100 karakter)");
  if (reason.length < 5 || reason.length > 500) throw new HttpError(422, "Alasan revisi 5-500 karakter");
  if (field === "weight_kg" && (!/^\d+$/.test(nv) || Number(nv) <= 0)) throw new HttpError(422, "Berat harus berupa angka positif");
  return c.json(await tx(async db => {
    const l = await one(db, `${LS_SELECT} WHERE l.id=$1 FOR UPDATE OF l`, [lsId]);
    if (!l) throw new HttpError(404, "LS tidak ditemukan");
    if (["Terbit", "Revisi"].includes(l.stage)) throw new HttpError(409, `LS pada tahap '${l.stage}' tidak dapat direvisi`);
    const old = getField(l, field);
    if (nv === old) throw new HttpError(422, "Nilai baru sama dengan nilai saat ini");
    await db.query("UPDATE ls SET prev_stage=$1 WHERE id=$2", [l.stage, lsId]);
    const r = await one(db, "INSERT INTO revisions (ls_id, field, old_value, new_value, reason, status, requested_by) VALUES ($1,$2,$3,$4,$5,'Diajukan',$6) RETURNING id",
      [lsId, field, old, nv, reason, user.username]);
    await setStage(db, l, "Revisi", user.username, `Revisi ${field}: ${old} -> ${nv}`);
    await notify(db, `Revisi diajukan untuk ${l.ls_number} (${field}: ${old} -> ${nv})`, { lsId, role: "supervisor", level: "warning" });
    await audit(db, user.username, "REV_REQUEST", "LS", lsId, `${field}: ${old} -> ${nv} | ${reason}`);
    return { message: "Revisi diajukan, menunggu persetujuan supervisor", id: r.id };
  }), 201);
});

ls.get("/api/revisions", authed(), async (c) => {
  const status = c.req.query("status") ?? "";
  const rows = await q(getPool(), `SELECT r.*, l.ls_number, p.customer FROM revisions r JOIN ls l ON l.id=r.ls_id JOIN pi p ON p.id=l.pi_id
    ${status ? "WHERE r.status=$1" : ""} ORDER BY r.id DESC LIMIT 200`, status ? [status] : []);
  return c.json(rows.map(r => revDict(r, r)));
});

ls.post("/api/revisions/:id/decide", authed(...APPROVER), async (c) => {
  const user = c.get("user"), rid = idOf(c);
  const b = await bodyOf(c);
  if (b.decision !== "approve" && b.decision !== "reject") throw new HttpError(422, "Keputusan harus approve atau reject");
  const note = String(b.note ?? "").trim() || null;
  return c.json(await tx(async db => {
    const r = await one(db, "SELECT * FROM revisions WHERE id=$1 FOR UPDATE", [rid]);
    if (!r) throw new HttpError(404, "Revisi tidak ditemukan");
    if (r.status !== "Diajukan") throw new HttpError(409, "Revisi sudah diputuskan");
    if (r.requested_by === user.username) throw new HttpError(403, "Prinsip four-eyes: pengaju revisi tidak boleh menyetujui revisinya sendiri");
    if (b.decision === "reject" && !note) throw new HttpError(422, "Alasan penolakan wajib diisi");
    const l = await one(db, `${LS_SELECT} WHERE l.id=$1 FOR UPDATE OF l`, [r.ls_id]);
    let status = "Ditolak";
    if (b.decision === "approve") {
      status = "Disetujui";
      if (r.field === "weight_kg") l.weight_kg = Number(r.new_value);
      else if (r.field === "destination") l.destination = r.new_value;
      else if (r.field === "customer") { l.customer = r.new_value; await db.query("UPDATE pi SET customer=$1 WHERE id=$2", [r.new_value, l.pi_id]); }
      else { l.commodity = r.new_value; await db.query("UPDATE pi SET commodity=$1 WHERE id=$2", [r.new_value, l.pi_id]); }
      l.version += 1;
      await db.query("UPDATE ls SET weight_kg=$1, destination=$2, version=$3 WHERE id=$4", [l.weight_kg, l.destination, l.version, l.id]);
      await addVersion(db, l.id, l.version, { weight_kg: l.weight_kg, destination: l.destination, commodity: l.commodity },
        user.username, `${r.field}: ${r.old_value} -> ${r.new_value}. ${r.reason}`);
    }
    await db.query("UPDATE revisions SET status=$1, decided_by=$2, decided_at=now(), decision_note=$3 WHERE id=$4", [status, user.username, note, rid]);
    await setStage(db, l, l.prev_stage || "Verifikasi Dokumen", user.username, `Revisi ${status.toLowerCase()}`);
    await db.query("UPDATE ls SET prev_stage=NULL WHERE id=$1", [l.id]);
    await notify(db, `Revisi ${l.ls_number} ${status.toLowerCase()}${note ? ": " + note : ""}`,
      { lsId: l.id, user: r.requested_by, level: status === "Disetujui" ? "info" : "warning" });
    await audit(db, user.username, "REV_" + b.decision.toUpperCase(), "Revision", rid, `${l.ls_number} ${r.field}`);
    return { message: `Revisi ${status.toLowerCase()}`, stage: l.stage };
  }));
});

// ---------- Lampiran (Cloudflare R2 private bucket) ----------
const ALLOWED: Record<string, { magic: number[]; mime: string }> = {
  ".pdf": { magic: [0x25, 0x50, 0x44, 0x46], mime: "application/pdf" },
  ".png": { magic: [0x89, 0x50, 0x4e, 0x47], mime: "image/png" },
  ".jpg": { magic: [0xff, 0xd8], mime: "image/jpeg" },
  ".jpeg": { magic: [0xff, 0xd8], mime: "image/jpeg" },
};
ls.post("/api/ls/:id/attachments", authed(...STAFF), async (c) => {
  const user = c.get("user"), lsId = idOf(c);
  const form = await c.req.parseBody();
  const file = form["file"];
  if (!(file instanceof File)) throw new HttpError(422, "File wajib diunggah");
  const name = file.name.split(/[\\/]/).pop() || "file";
  const ext = name.slice(name.lastIndexOf(".")).toLowerCase();
  const spec = ALLOWED[ext];
  if (!spec) throw new HttpError(400, "Tipe file harus PDF, JPG, atau PNG");
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) throw new HttpError(413, `Ukuran file maksimal ${MAX_UPLOAD_MB} MB`);
  const buf = await file.arrayBuffer();
  const head = new Uint8Array(buf.slice(0, 4));
  if (!spec.magic.every((b, i) => head[i] === b)) throw new HttpError(400, "Isi file tidak sesuai ekstensi");
  const db = getPool();
  const l = await one(db, "SELECT id, stage, ls_number FROM ls WHERE id=$1", [lsId]);
  if (!l) throw new HttpError(404, "LS tidak ditemukan");
  if (l.stage === "Terbit") throw new HttpError(409, "LS sudah terbit");
  const stored = randomUUID() + ext;
  await putR2Object(stored, Buffer.from(buf), spec.mime);
  const a = await one(db, "INSERT INTO attachments (ls_id, kind, filename, stored_name, size, uploaded_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
    [lsId, String(form["kind"] ?? "Bukti Pemeriksaan").slice(0, 50), name.slice(0, 200), stored, file.size, user.username]);
  await audit(db, user.username, "UPLOAD", "Attachment", a.id, `${l.ls_number}: ${name}`);
  return c.json({ message: "File diunggah", id: a.id }, 201);
});

ls.get("/api/attachments/:id", authed(), async (c) => {
  const db = getPool();
  const a = await one(db, "SELECT * FROM attachments WHERE id=$1", [idOf(c)]);
  if (!a) throw new HttpError(404, "File tidak ditemukan");
  let data = await getR2Object(a.stored_name);
  // Backward compatibility: older attachment objects remain in Netlify Blobs
  // until they are copied to R2. New uploads are written only to R2.
  if (!data) {
    try {
      const legacy = await getStore("attachments").get(a.stored_name, { type: "arrayBuffer" });
      if (legacy) data = Buffer.from(legacy);
    } catch {
      // Legacy storage may be unavailable in local development.
    }
  }
  if (!data) throw new HttpError(404, "File tidak ditemukan");
  await audit(db, c.get("user").username, "DOWNLOAD", "Attachment", a.id);
  const ext = a.stored_name.slice(a.stored_name.lastIndexOf("."));
  return new Response(data, { headers: {
    "Content-Type": ALLOWED[ext]?.mime ?? "application/octet-stream",
    "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(a.filename)}`,
  } });
});
