import type { Config } from "@netlify/functions";
import { getPool } from "../../server/db";
import { resetDemo } from "../../server/seed";

// Reset data demo tiap hari 00:00 WIB (17:00 UTC) supaya waktu/SLA tetap segar dan data kotor hilang.
// HANYA berjalan bila DEMO_MODE=1. Jangan aktifkan di database berisi data sungguhan.
export default async () => {
  if (process.env.DEMO_MODE !== "1") { console.log("DEMO_MODE tidak aktif, reset dilewati"); return; }
  await resetDemo(getPool());
  console.log("Data demo di-reset");
};
export const config: Config = { schedule: "0 17 * * *" };
