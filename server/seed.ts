import type { Db } from "./db";
import { STAGES } from "./config";
import { hashPassword, validatePassword } from "./security";
import { scanSla } from "./sla";
import { startOfTodayJkt } from "./time";

const PATH = ["Pengajuan", "Verifikasi Dokumen", "Verifikasi Fisik", "Laporan Lapangan", "Verifikasi Final", "Menunggu Approval", "Terbit"];
const CUSTOMERS = ["PT Nusa Baja", "PT Samudra Kimia", "CV Mitra Logam", "PT Cakrawala Energi", "PT Bumi Agro", "PT Lintas Mesin"];
const COMMODITIES = ["Besi Baja", "Bahan Kimia", "Tembaga", "Peralatan Listrik", "Pupuk", "Mesin Industri"];
const OFFICERS = ["Andi Pratama", "Siti Rahma", "Budi Santoso", "Dewi Lestari"];
const DESTS = ["Singapura", "Malaysia", "Jepang", "Korea Selatan", "Thailand", "Vietnam"];
const DOCS = ["Invoice", "Packing List", "Sertifikat Asal"];
const HOUR = 3600e3, DAY = 24 * HOUR;

function rng(seed: number) { // mulberry32: acak deterministik
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

async function bulk(db: Db, table: string, cols: string[], rows: unknown[][]) {
  if (!rows.length) return;
  const params: unknown[] = [];
  const tuples = rows.map(r => `(${r.map(v => { params.push(v); return `$${params.length}`; }).join(",")})`);
  await db.query(`INSERT INTO ${table} (${cols.join(",")}) VALUES ${tuples.join(",")}`, params);
}

export async function seedDemo(db: Db) {
  const rand = rng(7);
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
  const randint = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
  const uniform = (a: number, b: number) => a + rand() * (b - a);
  const choices = (a: string[], w: number[]) => { let r = rand() * w.reduce((x, y) => x + y, 0); for (let i = 0; i < a.length; i++) { r -= w[i]; if (r < 0) return a[i]; } return a[a.length - 1]; };

  const demoAccounts = [
    ["DEMO_ADMIN_PASSWORD", "admin", "Administrator", "admin"],
    ["DEMO_SUPERVISOR_PASSWORD", "supervisor", "Rina Supervisor", "supervisor"],
    ["DEMO_VERIFIKATOR_PASSWORD", "verifikator", "Andi Pratama", "verifikator"],
    ["DEMO_VIEWER_PASSWORD", "viewer", "Pengamat", "viewer"],
  ] as const;
  const users = [];
  for (const [index, [envName, username, fullName, role]] of demoAccounts.entries()) {
    const password = process.env[envName] ?? "";
    if (!password) throw new Error(`${envName} wajib diisi untuk membuat akun demo`);
    validatePassword(password);
    users.push([index + 1, username, fullName, role, await hashPassword(password)]);
  }
  await bulk(db, "users", ["id", "username", "full_name", "role", "password_hash"], users);

  const now = Date.now(), midnight = startOfTodayJkt().getTime();
  const minsToday = Math.max(Math.floor((now - midnight) / 60000), 60);
  const first = STAGES.slice(0, -1);
  const weights = [3, 4, 4, 3, 3, 2, 3, 8];
  const T = (ms: number) => new Date(ms);
  const pis: unknown[][] = [], lss: unknown[][] = [], docs: unknown[][] = [], insp: unknown[][] = [];
  const revs: unknown[][] = [], hist: unknown[][] = [], vers: unknown[][] = [];
  let approvedDemo = 0;

  for (let i = 1; i <= 30; i++) {
    const stage = i <= 8 ? first[(i - 1) % first.length] : choices(STAGES, weights);
    let chain: string[], pos: number;
    if (stage === "Revisi") {
      const prev = pick(PATH.slice(1, 5));
      chain = [...PATH.slice(0, PATH.indexOf(prev) + 1), "Revisi"]; pos = PATH.indexOf(prev);
    } else { chain = PATH.slice(0, PATH.indexOf(stage) + 1); pos = PATH.indexOf(stage); }
    const sub = i <= 8 ? midnight + randint(0, Math.max(Math.floor(minsToday / 2), 1)) * 60000
      : now - (randint(1, 12) * DAY + randint(0, 8) * HOUR);
    let entered = sub;
    if (chain.length > 1) {
      entered = i <= 8 ? sub + (now - sub) * uniform(0.4, 0.95)
        : Math.max(now - uniform(0.5, 50) * HOUR, sub + 20 * 60000 * chain.length);
      entered = Math.min(entered, now - 60000);
    }
    const w = randint(5, 400) * 10, officer = pick(OFFICERS);
    pis.push([i, `PI-2026-${String(i).padStart(4, "0")}`, pick(CUSTOMERS), pick(COMMODITIES)]);
    const approved = stage === "Terbit" && approvedDemo < 2;
    if (approved) approvedDemo++;
    const weight = approved ? w + 30 : w;
    lss.push([i, `LS-2026-${String(i).padStart(4, "0")}`, i, stage, stage === "Revisi" ? chain[chain.length - 2] : null, officer,
      T(sub), T(sub + 5 * DAY), stage === "Terbit" ? T(entered) : null, T(entered), weight, pick(DESTS), approved ? 2 : 1]);

    hist.push([i, null, "Pengajuan", "system", T(sub)]);
    for (let k = 1; k < chain.length; k++)
      hist.push([i, chain[k - 1], chain[k], chain[k] === "Terbit" ? "supervisor" : "verifikator", T(sub + (entered - sub) * k / (chain.length - 1))]);

    for (const d of DOCS) {
      const st = pos === 0 ? "Menunggu" : pos === 1 ? pick(["Valid", "Valid", "Menunggu", "Ditolak"]) : "Valid";
      docs.push([i, d, st, st === "Menunggu" ? null : "verifikator"]);
    }
    if (pos >= 3) insp.push([i, "Fisik", officer, T(sub + 6 * HOUR), "Sesuai", "Barang sesuai dokumen"]);
    if (pos >= 4) insp.push([i, "Laporan Lapangan", officer, T(sub + 10 * HOUR), "Lengkap", "Laporan lapangan lengkap"]);

    vers.push([i, 1, JSON.stringify({ weight_kg: w, destination: "-", commodity: "-" }), "system", "Data awal", T(sub)]);
    if (stage === "Revisi")
      revs.push([i, "weight_kg", String(w), String(w + 50), "Koreksi berat sesuai timbangan", "Diajukan", "verifikator", T(entered), null, null]);
    else if (approved) {
      revs.push([i, "weight_kg", String(w), String(w + 30), "Koreksi berat", "Disetujui", "verifikator", T(sub + 3 * HOUR), "supervisor", T(sub + 4 * HOUR)]);
      vers.push([i, 2, JSON.stringify({ weight_kg: w + 30, destination: "-", commodity: "-" }), "supervisor", "weight_kg: koreksi berat", T(sub + 4 * HOUR)]);
    }
  }
  // snapshot versi: isi destination/commodity sesuai data LS/PI yang sebenarnya
  for (const v of vers) {
    const id = v[0] as number;
    const snap = JSON.parse(v[2] as string);
    snap.destination = lss[id - 1][11]; snap.commodity = pis[id - 1][3];
    v[2] = JSON.stringify(snap);
  }

  await bulk(db, "pi", ["id", "pi_number", "customer", "commodity"], pis);
  await bulk(db, "ls", ["id", "ls_number", "pi_id", "stage", "prev_stage", "officer", "submitted_at", "due_at", "issued_at", "stage_entered_at", "weight_kg", "destination", "version"], lss);
  await bulk(db, "documents", ["ls_id", "name", "status", "verified_by"], docs);
  await bulk(db, "inspections", ["ls_id", "kind", "inspector", "inspected_at", "result", "notes"], insp);
  await bulk(db, "revisions", ["ls_id", "field", "old_value", "new_value", "reason", "status", "requested_by", "requested_at", "decided_by", "decided_at"], revs);
  await bulk(db, "stage_history", ["ls_id", "from_stage", "to_stage", "by_user", "created_at"], hist);
  await bulk(db, "ls_versions", ["ls_id", "version", "snapshot", "changed_by", "reason", "created_at"], vers);
  for (const t of ["users", "pi", "ls"])
    await db.query(`SELECT setval(pg_get_serial_sequence('${t}','id'), (SELECT MAX(id) FROM ${t}))`);
}

/** HAPUS SEMUA DATA lalu isi ulang data demo. Hanya untuk database demo! */
export async function resetDemo(db: Db) {
  await db.query(`TRUNCATE users, pi, ls, documents, inspections, revisions, stage_history, ls_versions,
    attachments, notifications, notification_reads, audit_logs, login_attempts RESTART IDENTITY CASCADE`);
  await seedDemo(db);
  await scanSla(db);
}
