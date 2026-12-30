import { Hono } from "hono";
import { getStore } from "@netlify/blobs";
import { randomUUID } from "node:crypto";
import { getPool, one } from "../db";
import { HttpError } from "../errors";
import { audit } from "../services";
import { authed, hashPassword, validatePassword, type AppEnv } from "../security";

export const registration = new Hono<AppEnv>();
const TYPES: Record<string, { mime: string; magic: number[] }> = {
  ".pdf": { mime: "application/pdf", magic: [0x25, 0x50, 0x44, 0x46] },
  ".jpg": { mime: "image/jpeg", magic: [0xff, 0xd8] },
  ".jpeg": { mime: "image/jpeg", magic: [0xff, 0xd8] },
  ".png": { mime: "image/png", magic: [0x89, 0x50, 0x4e, 0x47] },
};
const str = (v: unknown) => String(v ?? "").trim();
const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

registration.post("/api/register", async (c) => {
  const form = await c.req.parseBody();
  const v = (k: string) => str(form[k]);
  const username = v("username").toLowerCase();
  const password = v("password");
  const legalForm = v("business_type");
  const company = v("company_name");
  const nib = v("nib");
  const npwp = v("npwp").replace(/\D/g, "");
  const apiType = v("api_type");
  const province = v("province");
  const city = v("city");
  const address = v("company_address");
  const postal = v("postal_code");
  const companyEmails = v("company_email");
  const companyPhone = v("company_phone");
  const fax = v("fax");
  const pic = v("pic_name");
  const picId = v("pic_id");
  const picEmail = v("pic_email");
  const picPhone = v("pic_phone");
  if (!/^[a-zA-Z0-9_.-]{3,50}$/.test(username)) throw new HttpError(422, "Username 3-50 karakter: huruf, angka, titik, garis bawah, atau tanda hubung");
  validatePassword(password);
  if (!legalForm || !company || !nib || ![15,16].includes(npwp.length) || !apiType) throw new HttpError(422, "Identitas perusahaan belum lengkap atau NPWP harus 15/16 digit");
  if (!province || !city || !address || !postal || !companyEmails || !companyPhone || !fax) throw new HttpError(422, "Alamat dan kontak perusahaan wajib dilengkapi");
  if (!pic || !emailOk(picEmail) || !picPhone || !emailOk(companyEmails.split(",")[0].trim())) throw new HttpError(422, "Data penanggung jawab atau email perusahaan tidak valid");
  if (picId && !/^\d{16}$/.test(picId)) throw new HttpError(422, "Nomor KTP harus 16 digit");
  const nibFile = form["nib_file"], npwpFile = form["npwp_file"];
  if (!(nibFile instanceof File) || !(npwpFile instanceof File)) throw new HttpError(422, "Dokumen NIB dan NPWP wajib diunggah");
  const files = [{ file: nibFile, kind: "NIB" }, { file: npwpFile, kind: "NPWP" }];
  const prepared: { kind: string; name: string; stored: string; bytes: ArrayBuffer; mime: string }[] = [];
  for (const item of files) {
    const name = item.file.name.split(/[\\/]/).pop() || "document";
    const ext = name.slice(name.lastIndexOf(".")).toLowerCase();
    const spec = TYPES[ext];
    if (!spec) throw new HttpError(400, "Dokumen hanya boleh PDF, JPG, atau PNG");
    if (item.file.size <= 0 || item.file.size > 1024 * 1024) throw new HttpError(413, "Ukuran setiap dokumen maksimal 1 MB");
    const bytes = await item.file.arrayBuffer();
    const head = new Uint8Array(bytes.slice(0, 4));
    if (!spec.magic.every((b, i) => head[i] === b)) throw new HttpError(400, `Isi dokumen ${item.kind} tidak sesuai format file`);
    prepared.push({ kind: item.kind, name: name.slice(0,180), stored: randomUUID()+ext, bytes, mime: spec.mime });
  }
  const db = getPool();
  if (await one(db, "SELECT 1 FROM users WHERE lower(username)=lower($1)", [username])) throw new HttpError(409, "Username sudah digunakan");
  if (await one(db, "SELECT 1 FROM registrations WHERE lower(company_name)=lower($1) AND status='Menunggu Verifikasi'", [company])) throw new HttpError(409, "Pendaftaran perusahaan ini sudah ada dan sedang diverifikasi");
  if (await one(db, "SELECT 1 FROM registrations WHERE lower(pic_email)=lower($1) AND status='Menunggu Verifikasi'", [picEmail])) throw new HttpError(409, "Email penanggung jawab sudah digunakan pada pendaftaran aktif");
  const store = getStore("attachments");
  for (const f of prepared) await store.set(f.stored, f.bytes);
  try {
    const result = await db.query(
      `INSERT INTO registrations
      (username,business_type,company_name,nib,npwp,api_type,province,city,company_address,postal_code,company_email,company_phone,fax,pic_name,pic_id,pic_email,pic_phone,agreement_accepted)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,true) RETURNING id`,
      [username,legalForm,company,nib,npwp,apiType,province,city,address,postal,companyEmails,companyPhone,fax,pic,picId||null,picEmail,picPhone]
    );
    const id = result.rows[0].id;
    for (const f of prepared) await db.query("INSERT INTO registration_documents (registration_id,kind,filename,stored_name,size,mime_type) VALUES ($1,$2,$3,$4,$5,$6)",
      [id,f.kind,f.name,f.stored,f.bytes.byteLength,f.mime]);
    await db.query("INSERT INTO users (username,full_name,role,password_hash,active) VALUES ($1,$2,'viewer',$3,false)",
      [username,pic,await hashPassword(password)]);
    await audit(db, username, "REGISTRATION_SUBMIT", "Registration", id, `${company} / ${nib}`);
    return c.json({ message: "Pendaftaran berhasil dikirim. Akun menunggu verifikasi admin.", registration_id: id }, 201);
  } catch (e) {
    for (const f of prepared) await store.delete(f.stored).catch(()=>{});
    if (e instanceof HttpError) throw e;
    throw e;
  }
});


registration.get("/api/registrations", authed("admin"), async (c) => {
  const rows = await getPool().query(`SELECT r.*, COALESCE(json_agg(json_build_object('id',d.id,'kind',d.kind,'filename',d.filename,'size',d.size)) FILTER (WHERE d.id IS NOT NULL),'[]') AS documents
    FROM registrations r LEFT JOIN registration_documents d ON d.registration_id=r.id
    GROUP BY r.id ORDER BY r.created_at DESC LIMIT 200`);
  return c.json(rows.rows);
});

registration.patch("/api/registrations/:id", authed("admin"), async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "ID pendaftaran tidak valid");
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const status = String(body.status ?? "");
  const note = str(body.note);
  if (!["Disetujui", "Ditolak"].includes(status)) throw new HttpError(422, "Status harus Disetujui atau Ditolak");
  const db = getPool();
  const row = await one(db, "SELECT * FROM registrations WHERE id=$1", [id]);
  if (!row) throw new HttpError(404, "Pendaftaran tidak ditemukan");
  if (row.status !== "Menunggu Verifikasi") throw new HttpError(409, "Pendaftaran sudah diproses");
  if (status === "Ditolak" && note.length < 5) throw new HttpError(422, "Alasan penolakan minimal 5 karakter");
  await db.query("UPDATE registrations SET status=$1, reviewed_by=$2, reviewed_at=now(), review_note=$3 WHERE id=$4",
    [status, c.get("user").username, note || null, id]);
  await db.query("UPDATE users SET active=$1 WHERE lower(username)=lower($2)", [status === "Disetujui", row.username]);
  await audit(db, c.get("user").username, "REGISTRATION_" + status.toUpperCase(), "Registration", id, row.company_name + (note ? " | " + note : ""));
  return c.json({ message: status === "Disetujui" ? "Pendaftaran disetujui. Akun telah diaktifkan." : "Pendaftaran ditolak. Akun tetap nonaktif." });
});


registration.get("/api/registration-documents/:id", authed("admin"), async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(404, "Dokumen tidak ditemukan");
  const doc = await one(getPool(), "SELECT * FROM registration_documents WHERE id=$1", [id]);
  if (!doc) throw new HttpError(404, "Dokumen tidak ditemukan");
  const data = await getStore("attachments").get(doc.stored_name, { type: "arrayBuffer" });
  if (!data) throw new HttpError(404, "File tidak ditemukan di penyimpanan");
  await audit(getPool(), c.get("user").username, "REGISTRATION_DOCUMENT_DOWNLOAD", "RegistrationDocument", id, doc.filename);
  return new Response(data, { headers: {
    "Content-Type": doc.mime_type,
    "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(doc.filename)}`,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store"
  }});
});
