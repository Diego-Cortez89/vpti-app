// Tes integrasi. WAJIB memakai database KHUSUS TES (data di dalamnya DIHAPUS). Set TEST_DATABASE_URL.
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

const URL_ = process.env.TEST_DATABASE_URL;
let app: { request: (p: string, i?: RequestInit) => Response | Promise<Response> };
const tok: Record<string, string> = {};

const call = async (method: string, path: string, token?: string, body?: unknown) => {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const r = await app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, json: async () => r.clone().json(), res: r };
};
const login = async (username: string, password: string) => app.request("/api/auth/login", {
  method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "x-forwarded-for": username === "ghost" ? "198.51.100.99" : "198.51.100.10" }, body: new URLSearchParams({ username, password }).toString() });
const lsIn = async (stage: string, n = 0) => (await (await call("GET", `/api/ls?stage=${encodeURIComponent(stage)}`, tok.admin)).json())[n].id as number;
const act = (role: string, id: number, name: string, body: object = {}) => call("POST", `/api/ls/${id}/actions/${name}`, tok[role], body);

describe.skipIf(!URL_)("API (database tes)", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = URL_;
    process.env.JWT_SECRET = "a".repeat(64);
    process.env.DEMO_ADMIN_PASSWORD = "Admin-Test!2026";
    process.env.DEMO_SUPERVISOR_PASSWORD = "Supervisor-Test!2026";
    process.env.DEMO_VERIFIKATOR_PASSWORD = "Verifikator-Test!2026";
    process.env.DEMO_VIEWER_PASSWORD = "Viewer-Test!2026";
    const { getPool } = await import("../server/db");
    await getPool().query(readFileSync("db/schema.sql", "utf8"));
    const { resetDemo } = await import("../server/seed");
    await resetDemo(getPool());
    app = (await import("../server/app")).app;
    for (const [u, p] of [["admin", "Admin-Test!2026"], ["supervisor", "Supervisor-Test!2026"], ["verifikator", "Verifikator-Test!2026"], ["viewer", "Viewer-Test!2026"]]) {
      const r = await login(u, p);
      expect(r.status).toBe(200);
      tok[u] = (await r.json()).access_token;
    }
  });

  it("health, login salah, tanpa token, RBAC", async () => {
    expect((await call("GET", "/api/health")).status).toBe(200);
    expect((await login("admin", "salah")).status).toBe(401);
    expect((await call("GET", "/api/ls")).status).toBe(401);
    expect((await call("GET", "/api/users", tok.admin)).status).toBe(200);
    for (const r of ["supervisor", "verifikator", "viewer"]) expect((await call("GET", "/api/users", tok[r])).status).toBe(403);
  });

  it("lockout setelah 5 kali gagal", async () => {
    for (let i = 0; i < 5; i++) expect((await login("ghost", "x")).status).toBe(401);
    expect((await login("ghost", "x")).status).toBe(429);
  });

  it("alur penuh Pengajuan sampai Terbit + four-eyes", async () => {
    const id = await lsIn("Pengajuan", 0);
    expect((await act("verifikator", id, "start_doc_verification")).status).toBe(200);
    const d = await (await call("GET", `/api/ls/${id}`, tok.admin)).json();
    expect((await call("POST", `/api/ls/${id}/documents/${d.documents[0].id}/verify`, tok.verifikator, { status: "Ditolak" })).status).toBe(422);
    expect((await act("verifikator", id, "complete_doc_verification")).status).toBe(409);
    for (const doc of d.documents) await call("POST", `/api/ls/${id}/documents/${doc.id}/verify`, tok.verifikator, { status: "Valid" });
    expect((await act("verifikator", id, "complete_doc_verification")).status).toBe(200);
    expect((await act("verifikator", id, "complete_physical", { result: "Sesuai" })).status).toBe(422);
    expect((await act("verifikator", id, "complete_physical", { result: "Sesuai", note: "OK" })).status).toBe(200);
    expect((await act("verifikator", id, "submit_field_report", { note: "Lengkap" })).status).toBe(200);
    expect((await act("verifikator", id, "final_verify")).status).toBe(200);
    expect((await act("verifikator", id, "approve_issue")).status).toBe(403);
    const ok = await act("supervisor", id, "approve_issue");
    expect(ok.status).toBe(200);
    expect((await ok.json()).stage).toBe("Terbit");
    expect((await act("viewer", id, "start_doc_verification")).status).toBe(403);
  });

  it("four-eyes: pelaku final-verify tidak boleh menyetujui", async () => {
    const id = await lsIn("Verifikasi Final", 0);
    expect((await act("supervisor", id, "final_verify")).status).toBe(200);
    expect((await act("supervisor", id, "approve_issue")).status).toBe(403);
    expect((await act("admin", id, "reject_issue")).status).toBe(422);
    expect((await act("admin", id, "reject_issue", { note: "Cek ulang" })).status).toBe(200);
  });

  it("revisi: setuju menaikkan versi, pengaju tidak boleh menyetujui sendiri", async () => {
    const id = await lsIn("Verifikasi Dokumen", 0);
    const before = await (await call("GET", `/api/ls/${id}`, tok.admin)).json();
    const nw = String(before.weight_kg + 111);
    const r = await call("POST", `/api/ls/${id}/revisions`, tok.verifikator, { field: "weight_kg", new_value: nw, reason: "Koreksi timbangan" });
    expect(r.status).toBe(201);
    const rid = (await r.json()).id;
    expect((await call("POST", `/api/revisions/${rid}/decide`, tok.viewer, { decision: "approve" })).status).toBe(403);
    expect((await call("POST", `/api/revisions/${rid}/decide`, tok.supervisor, { decision: "approve" })).status).toBe(200);
    const after = await (await call("GET", `/api/ls/${id}`, tok.admin)).json();
    expect(after.weight_kg).toBe(Number(nw));
    expect(after.version).toBe(before.version + 1);
    expect(after.stage).toBe("Verifikasi Dokumen");

    const id2 = await lsIn("Verifikasi Fisik", 0);
    const r2 = await call("POST", `/api/ls/${id2}/revisions`, tok.supervisor, { field: "destination", new_value: "Brunei", reason: "Salah tujuan" });
    const rid2 = (await r2.json()).id;
    expect((await call("POST", `/api/revisions/${rid2}/decide`, tok.supervisor, { decision: "approve" })).status).toBe(403);
    expect((await call("POST", `/api/revisions/${rid2}/decide`, tok.admin, { decision: "reject" })).status).toBe(422);
    expect((await call("POST", `/api/revisions/${rid2}/decide`, tok.admin, { decision: "reject", note: "Tidak sesuai PI" })).status).toBe(200);
  });

  it("laporan, statistik, SLA, notifikasi, audit", async () => {
    const x = await call("GET", "/api/reports/ls.xlsx", tok.viewer);
    expect(x.status).toBe(200);
    expect(new Uint8Array(await x.res.arrayBuffer()).slice(0, 2)).toEqual(new Uint8Array([0x50, 0x4b]));
    const p = await call("GET", "/api/reports/ls.pdf?stage=Terbit", tok.viewer);
    expect(p.status).toBe(200);
    expect(Buffer.from(await p.res.arrayBuffer()).subarray(0, 4).toString()).toBe("%PDF");
    const s = await (await call("GET", "/api/stats", tok.viewer)).json();
    expect(s.total).toBe(30);
    expect(s.throughput).toHaveLength(14);
    expect((await (await call("GET", "/api/sla/overview", tok.viewer)).json()).stages).toHaveLength(7);
    expect((await (await call("GET", "/api/notifications", tok.supervisor)).json()).unread).toBeGreaterThan(0);
    expect((await call("POST", "/api/sla/scan", tok.viewer)).status).toBe(403);
    expect((await (await call("POST", "/api/sla/scan", tok.supervisor)).json()).created).toBe(0);
    expect((await call("GET", "/api/audit", tok.supervisor)).status).toBe(200);
    expect((await call("GET", "/api/audit", tok.verifikator)).status).toBe(403);
  });
});
