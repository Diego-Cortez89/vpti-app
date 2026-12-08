import type { Config } from "@netlify/functions";
import { getPool } from "../../server/db";
import { scanSla } from "../../server/sla";

// Pemindaian SLA otomatis tiap 5 menit (jadwal UTC; hanya berjalan pada deploy yang dipublikasikan)
export default async () => {
  const n = await scanSla(getPool());
  console.log(`SLA scan selesai, notifikasi baru: ${n}`);
};
export const config: Config = { schedule: "*/5 * * * *" };
