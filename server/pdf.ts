import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

// Font standar PDF hanya mendukung Latin-1: karakter lain diganti '?'
const clean = (s: unknown) => String(s ?? "").replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");

export async function buildPdf(title: string, subtitle: string, head: string[], rows: string[][], widths: number[]) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 842, H = 595, M = 24, size = 6.5, rowH = 13;
  const total = widths.reduce((a, b) => a + b, 0);
  const fit = (t: unknown, w: number) => {
    let s = clean(t);
    if (font.widthOfTextAtSize(s, size) <= w - 4) return s;
    while (s.length > 1 && font.widthOfTextAtSize(s + "..", size) > w - 4) s = s.slice(0, -1);
    return s + "..";
  };
  let page = pdf.addPage([W, H]);
  let y = H - M;
  page.drawText(clean(title), { x: M, y: y - 14, size: 14, font: bold });
  y -= 22;
  page.drawText(clean(subtitle), { x: M, y: y - 8, size: 8, font });
  y -= 20;
  const header = () => {
    page.drawRectangle({ x: M, y: y - rowH + 3, width: total, height: rowH, color: rgb(0.12, 0.25, 0.69) });
    let x = M;
    head.forEach((h, i) => { page.drawText(clean(h), { x: x + 2, y: y - rowH + 6, size, font: bold, color: rgb(1, 1, 1) }); x += widths[i]; });
    y -= rowH;
  };
  header();
  rows.forEach((r, ri) => {
    if (y < M + rowH) { page = pdf.addPage([W, H]); y = H - M; header(); }
    if (ri % 2) page.drawRectangle({ x: M, y: y - rowH + 3, width: total, height: rowH, color: rgb(0.95, 0.96, 0.98) });
    let x = M;
    r.forEach((c, i) => { page.drawText(fit(c, widths[i]), { x: x + 2, y: y - rowH + 6, size, font }); x += widths[i]; });
    y -= rowH;
  });
  return pdf.save();
}
