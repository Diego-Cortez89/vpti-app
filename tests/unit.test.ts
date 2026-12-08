import { describe, expect, it, beforeAll } from "vitest";
import { hashPassword, validatePassword, verifyPassword } from "../server/security";
import { slaInfo } from "../server/sla";
import { availableActions } from "../server/workflow";
import { startOfTodayJkt, dayKeyJkt } from "../server/time";
import { lsRow } from "../server/views";

const ago = (h: number) => new Date(Date.now() - h * 3600e3);

describe("SLA", () => {
  it("menentukan status aman / hampir / lewat", () => {
    expect(slaInfo({ stage: "Verifikasi Dokumen", stage_entered_at: ago(5), submitted_at: ago(5) })!.status).toBe("ok");
    expect(slaInfo({ stage: "Verifikasi Dokumen", stage_entered_at: ago(20), submitted_at: ago(20) })!.status).toBe("warning");
    expect(slaInfo({ stage: "Verifikasi Dokumen", stage_entered_at: ago(30), submitted_at: ago(30) })!.status).toBe("breach");
  });
  it("LS terbit tidak punya SLA", () => {
    expect(slaInfo({ stage: "Terbit", stage_entered_at: ago(100), submitted_at: ago(100) })).toBeNull();
  });
  it("overdue pada baris LS", () => {
    const base = { id: 1, ls_number: "LS-1", pi_number: "PI-1", customer: "C", commodity: "K", officer: "O", weight_kg: 1,
      destination: "D", version: 1, submitted_at: ago(200), issued_at: null, stage_entered_at: ago(10) };
    expect(lsRow({ ...base, stage: "Revisi", due_at: ago(1) }).overdue).toBe(true);
    expect(lsRow({ ...base, stage: "Terbit", due_at: ago(1) }).overdue).toBe(false);
  });
});

describe("workflow guard", () => {
  it("aksi per tahap dan role", () => {
    expect(availableActions("Pengajuan", { username: "v", role: "verifikator" }, null)).toEqual(["start_doc_verification"]);
    expect(availableActions("Pengajuan", { username: "v", role: "viewer" }, null)).toEqual([]);
  });
  it("four-eyes: pemverifikasi akhir tidak melihat tombol setujui", () => {
    expect(availableActions("Menunggu Approval", { username: "sup", role: "supervisor" }, "sup")).toEqual(["reject_issue"]);
    expect(availableActions("Menunggu Approval", { username: "sup", role: "supervisor" }, "lain")).toEqual(["approve_issue", "reject_issue"]);
  });
});

describe("password & waktu", () => {
  it("hash dan verifikasi", async () => {
    const h = await hashPassword("rahasia123");
    expect(await verifyPassword("rahasia123", h)).toBe(true);
    expect(await verifyPassword("salah", h)).toBe(false);
  });
  it("kebijakan password", () => {
    expect(() => validatePassword("abc")).toThrow();
    expect(() => validatePassword("abcdefgh1234")).toThrow();
    expect(() => validatePassword("Abcd1234!xyz")).not.toThrow();
  });
  it("awal hari WIB = 17:00 UTC hari sebelumnya", () => {
    const s = startOfTodayJkt(new Date("2026-12-07T05:00:00Z")); // 12:00 WIB
    expect(s.toISOString()).toBe("2026-12-06T17:00:00.000Z");
    expect(dayKeyJkt(new Date("2026-12-06T18:00:00Z"))).toBe("2026-12-07");
  });
});
