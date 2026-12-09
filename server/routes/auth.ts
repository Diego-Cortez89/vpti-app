import { Hono } from "hono";
import { getPool, one, q } from "../db";
import { HttpError } from "../errors";
import { audit } from "../services";
import { authed, createToken, hashPassword, validatePassword, verifyPassword, type AppEnv } from "../security";
import { iso } from "../views";

export const auth = new Hono<AppEnv>();
const ROLES = ["admin", "supervisor", "verifikator", "viewer"];
const userDict = (u: any) => ({
  id: u.id,
  username: u.username,
  full_name: u.full_name,
  role: u.role,
  active: u.active,
});

const bodyOf = async (c: any): Promise<Record<string, any>> => {
  const ct = (c.req.header("content-type") ?? "").toLowerCase();
  if (ct.includes("application/json")) {
    return (await c.req.json().catch(() => ({}))) as Record<string, any>;
  }
  const form = (await c.req.parseBody().catch(() => ({}))) as Record<string, any>;
  if (Object.keys(form).length > 0) return form;
  return (await c.req.json().catch(() => ({}))) as Record<string, any>;
};

auth.post("/api/auth/login", async (c) => {
  const b = await bodyOf(c);
  const username = String(b.username ?? "").trim().toLowerCase();
  const password = String(b.password ?? "");
  if (!username || !password) {
    throw new HttpError(400, "Username dan password wajib diisi");
  }

  const key = username;
  const db = getPool();
  const ip = (
    c.req.header("x-nf-client-connection-ip") ??
    c.req.header("x-forwarded-for") ??
    "unknown"
  )
    .split(",")[0]
    .trim()
    .slice(0, 64);

  try {
    const att = await one<{ n: number }>(
      db,
      "SELECT COUNT(*)::int AS n FROM login_attempts WHERE (username=$1 OR ip_address=$2) AND created_at > now() - interval '5 minutes'",
      [key, ip]
    );
    if ((att?.n ?? 0) >= 5) {
      throw new HttpError(429, "Terlalu banyak percobaan gagal. Coba lagi dalam 5 menit.");
    }

    const u = await one(db, "SELECT * FROM users WHERE lower(username)=lower($1) AND active", [username]);
    const validPass =
      Boolean(u?.password_hash) &&
      password.length <= 128 &&
      (await verifyPassword(password, String(u.password_hash)));

    if (!u || !validPass) {
      await db.query("INSERT INTO login_attempts (username, ip_address) VALUES ($1, $2)", [key, ip]);
      await audit(db, username, "LOGIN_GAGAL", null, null, `ip=${ip}`);
      throw new HttpError(401, "Username atau password salah");
    }

    await db.query("DELETE FROM login_attempts WHERE username=$1", [key]);
    await audit(db, u.username, "LOGIN");
    const token = await createToken(u);
    return c.json({ access_token: token, token_type: "bearer", user: userDict(u) });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    console.error("Login error:", err);
    throw new HttpError(500, "Terjadi kesalahan pada server");
  }
});

auth.get("/api/auth/me", authed(), (c) => c.json(userDict(c.get("user"))));

auth.post("/api/auth/change-password", authed(), async (c) => {
  const u = c.get("user");
  const b = await bodyOf(c);
  const row = await one(getPool(), "SELECT password_hash FROM users WHERE id=$1", [u.id]);
  if (!row?.password_hash || !(await verifyPassword(String(b.old_password ?? ""), String(row.password_hash)))) {
    throw new HttpError(400, "Password lama salah");
  }
  const np = String(b.new_password ?? "");
  validatePassword(np);
  await getPool().query("UPDATE users SET password_hash=$1, token_version=token_version+1 WHERE id=$2", [
    await hashPassword(np),
    u.id,
  ]);
  await audit(getPool(), u.username, "PASSWORD_CHANGE", "User", u.id);
  return c.json({ message: "Password diubah" });
});

auth.get("/api/users", authed("admin"), async (c) =>
  c.json((await q(getPool(), "SELECT * FROM users ORDER BY id")).map(userDict))
);

auth.post("/api/users", authed("admin"), async (c) => {
  const b = await bodyOf(c);
  const username = String(b.username ?? "").trim();
  const full_name = String(b.full_name ?? "").trim();
  const role = String(b.role ?? "").trim();
  if (!/^[a-zA-Z0-9_.-]{3,50}$/.test(username)) {
    throw new HttpError(422, "Username 3-50 karakter (huruf, angka, _ . -)");
  }
  if (full_name.length < 2 || full_name.length > 100) {
    throw new HttpError(422, "Nama lengkap 2-100 karakter");
  }
  if (!ROLES.includes(role)) {
    throw new HttpError(422, "Role tidak valid");
  }
  const db = getPool();
  if (await one(db, "SELECT 1 FROM users WHERE lower(username)=lower($1)", [username])) {
    throw new HttpError(409, "Username sudah dipakai");
  }
  validatePassword(String(b.password ?? ""));
  const u = await one(
    db,
    "INSERT INTO users (username, full_name, role, password_hash) VALUES ($1,$2,$3,$4) RETURNING *",
    [username, full_name, role, await hashPassword(String(b.password))]
  );
  await audit(db, c.get("user").username, "USER_CREATE", "User", u.id, `${username} (${role})`);
  return c.json(userDict(u), 201);
});

auth.patch("/api/users/:id", authed("admin"), async (c) => {
  const admin = c.get("user");
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "ID user tidak valid");
  const b = await bodyOf(c);
  const db = getPool();
  const u = await one(db, "SELECT * FROM users WHERE id=$1", [id]);
  if (!u) throw new HttpError(404, "User tidak ditemukan");
  if (u.id === admin.id && (b.active === false || (b.role && b.role !== "admin"))) {
    throw new HttpError(409, "Tidak dapat menonaktifkan atau menurunkan role akun sendiri");
  }
  const changes: string[] = [];
  if (b.full_name) {
    u.full_name = String(b.full_name);
    changes.push("nama");
  }
  if (b.role) {
    if (!ROLES.includes(b.role)) throw new HttpError(422, "Role tidak valid");
    u.role = b.role;
    changes.push(`role=${b.role}`);
  }
  if (typeof b.active === "boolean") {
    u.active = b.active;
    changes.push(`active=${b.active}`);
  }
  if (b.password) {
    validatePassword(String(b.password));
    u.password_hash = await hashPassword(String(b.password));
    changes.push("reset password");
  }
  const invalidateSessions = changes.some((x) => x.startsWith("role=") || x === "reset password") || b.active === false;
  await db.query(
    `UPDATE users SET full_name=$1, role=$2, active=$3, password_hash=$4,
      token_version=token_version + $5 WHERE id=$6`,
    [u.full_name, u.role, u.active, u.password_hash, invalidateSessions ? 1 : 0, id]
  );
  await audit(db, admin.username, "USER_UPDATE", "User", id, changes.join(", "));
  return c.json(userDict(u));
});

auth.get("/api/audit", authed("admin", "supervisor"), async (c) => {
  const limit = Math.min(Number(c.req.query("limit") ?? 50) || 50, 500);
  const rows = await q(getPool(), "SELECT * FROM audit_logs ORDER BY id DESC LIMIT $1", [limit]);
  return c.json(
    rows.map((r) => ({
      user: r.username,
      action: r.action,
      entity: r.entity,
      entity_id: r.entity_id,
      detail: r.detail,
      at: iso(r.created_at),
    }))
  );
});