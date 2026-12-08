import { TZ_OFFSET_H } from "./config";
const H = 3600e3;

/** Awal hari ini menurut WIB, sebagai Date (UTC). */
export function startOfTodayJkt(now = new Date()): Date {
  const j = new Date(now.getTime() + TZ_OFFSET_H * H);
  j.setUTCHours(0, 0, 0, 0);
  return new Date(j.getTime() - TZ_OFFSET_H * H);
}
/** Kunci tanggal YYYY-MM-DD menurut WIB. */
export const dayKeyJkt = (d: Date) => new Date(d.getTime() + TZ_OFFSET_H * H).toISOString().slice(0, 10);

const f = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", day: "2-digit", month: "2-digit",
  year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
/** dd-MM-yyyy HH:mm (WIB) */
export const fmtJkt = (d: Date | string | null) =>
  d ? f.format(new Date(d)).replace(/\//g, "-").replace(", ", " ") : "-";
