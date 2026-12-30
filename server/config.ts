import { ConfigError } from "./errors";

export const STAGES = ["Pengajuan", "Verifikasi Dokumen", "Verifikasi Fisik", "Laporan Lapangan",
  "Verifikasi Final", "Revisi", "Menunggu Approval", "Terbit"];

// Batas SLA per tahap (jam kalender)
export const SLA_HOURS: Record<string, number> = {
  "Pengajuan": 24, "Verifikasi Dokumen": 24, "Verifikasi Fisik": 24, "Laporan Lapangan": 24,
  "Verifikasi Final": 12, "Revisi": 24, "Menunggu Approval": 12,
};

export const TZ_OFFSET_H = 7; // Asia/Jakarta (WIB), tanpa DST
// Batas payload fungsi serverless terbatas; 4 MB menjaga aman. Cek batas terbaru di dokumentasi Netlify.
export const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB ?? "4");

export function jwtSecret(): Uint8Array {
  const s = process.env.JWT_SECRET ?? "";
  // 48 bytes random base64url (64 chars) is recommended for HS256.
  if (s.length < 64 || !/^[A-Za-z0-9_-]+$/.test(s)) {
    throw new ConfigError("JWT_SECRET wajib berupa secret base64url acak minimal 64 karakter");
  }
  return new TextEncoder().encode(s);
}

export const JWT_ISSUER = process.env.JWT_ISSUER ?? "vpti-ls-api";
export const JWT_AUDIENCE = process.env.JWT_AUDIENCE ?? "vpti-ls-frontend";
export const JWT_TTL = "15m";
