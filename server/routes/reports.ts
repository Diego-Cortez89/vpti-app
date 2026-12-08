import { Hono } from "hono";
import ExcelJS from "exceljs";
import { STAGES } from "../config";
import { getPool, q } from "../db";
import { HttpError } from "../errors";
import { buildPdf } from "../pdf";
import { audit } from "../services";
import { authed, type AppEnv } from "../security";
import { fmtJkt } from "../time";
import { LS_SELECT, lsRow } from "../views";

export const reports = new Hono<AppEnv>();
const HEAD = ["No. LS", "No. PI", "Customer", "Komoditas", "Berat (kg)", "Tujuan", "Tahap", "Petugas", "Masuk", "Target", "Terbit", "SLA"];
const SLA_TEXT = { ok: "Aman", warning: "Hampir", breach: "Lewat" } as const;
const MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function loadRows(stage: string, from: string, to: string) {
  const where: string[] = [], p: unknown[] = [];
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  if (stage) { p.push(stage); where.push(`l.stage = $${p.length}`); }
  if (from) { if (!dateRe.test(from)) throw new HttpError(422, "date_from harus YYYY-MM-DD"); p.push(new Date(`${from}T00:00:00+07:00`)); where.push(`l.submitted_at >= $${p.length}`); }
  if (to) { if (!dateRe.test(to)) throw new HttpError(422, "date_to harus YYYY-MM-DD"); p.push(new Date(`${to}T23:59:59.999+07:00`)); where.push(`l.submitted_at <= $${p.length}`); }
  const rows = await q(getPool(), `${LS_SELECT}${where.length ? " WHERE " + where.join(" AND ") : ""} ORDER BY l.submitted_at DESC`, p);
  return rows.map(r => lsRow(r));
}
const table = (rows: ReturnType<typeof lsRow>[]) => rows.map(r => [
  r.ls_number, r.pi_number, r.customer, r.commodity, r.weight_kg, r.destination, r.stage, r.officer,
  fmtJkt(r.submitted_at), fmtJkt(r.due_at), fmtJkt(r.issued_at), r.sla ? SLA_TEXT[r.sla.status] : "-"]);

reports.get("/api/reports/ls.xlsx", authed(), async (c) => {
  const rows = await loadRows(c.req.query("stage") ?? "", c.req.query("date_from") ?? "", c.req.query("date_to") ?? "");
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Daftar LS");
  ws.columns = HEAD.map((h, i) => ({ header: h, width: [16, 16, 24, 20, 12, 16, 20, 18, 18, 18, 18, 10][i] }));
  table(rows).forEach(r => ws.addRow(r));
  const hr = ws.getRow(1);
  hr.font = { bold: true, color: { argb: "FFFFFFFF" } };
  hr.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E40AF" } };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.autoFilter = { from: "A1", to: "L1" };
  const s2 = wb.addWorksheet("Ringkasan");
  s2.columns = [{ header: "Tahap", width: 24 }, { header: "Jumlah", width: 10 }];
  STAGES.forEach(s => s2.addRow([s, rows.filter(r => r.stage === s).length]));
  s2.addRow(["Total", rows.length]);
  const buf = await wb.xlsx.writeBuffer();
  await audit(getPool(), c.get("user").username, "EXPORT", "Report", null, `xlsx rows=${rows.length}`);
  return new Response(buf as unknown as BodyInit, { headers: { "Content-Type": MIME_XLSX, "Content-Disposition": 'attachment; filename="laporan-ls.xlsx"' } });
});

reports.get("/api/reports/ls.pdf", authed(), async (c) => {
  const stage = c.req.query("stage") ?? "";
  const rows = await loadRows(stage, c.req.query("date_from") ?? "", c.req.query("date_to") ?? "");
  const sub = `Dicetak ${fmtJkt(new Date())} WIB oleh ${c.get("user").full_name} | Tahap: ${stage || "Semua"} | Jumlah: ${rows.length}`;
  const bytes = await buildPdf("Laporan Monitoring LS - VPTI", sub, HEAD,
    table(rows).slice(0, 1000).map(r => r.map(String)), [60, 62, 100, 70, 38, 58, 74, 62, 62, 62, 62, 30]);
  await audit(getPool(), c.get("user").username, "EXPORT", "Report", null, `pdf rows=${rows.length}`);
  return new Response(bytes, { headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="laporan-ls.pdf"' } });
});
