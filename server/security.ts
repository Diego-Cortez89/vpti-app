import { promisify } from "node:util";
import { pbkdf2, randomBytes, timingSafeEqual } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { createMiddleware } from "hono/factory";
import { jwtSecret, JWT_ISSUER, JWT_AUDIENCE, JWT_TTL } from "./config";
import { getPool, one } from "./db";
import { HttpError } from "./errors";

const pb = promisify(pbkdf2);

export type User = { id: number; username: string; full_name: string; role: string; active: boolean };
export type AppEnv = { Variables: { user: User } };

// Format lama salt$hash tetap dapat diverifikasi untuk kompatibilitas.
// Hash baru memakai salt 16-byte dan PBKDF2-SHA256 310.000 iterasi.
const CURRENT_ROUNDS = 310_000;
export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  return `${salt}$${(await pb(pw, salt, CURRENT_ROUNDS, 32, "sha256")).toString("hex")}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [salt, h] = stored.split("$");
  if (!/^[a-f0-9]{16,64}$/i.test(salt ?? "") || !/^[a-f0-9]{64}$/i.test(h ?? "")) return false;
  const expected = Buffer.from(h, "hex");
  for (const rounds of [CURRENT_ROUNDS, 200_000, 100_000]) {
    const actual = await pb(pw, salt, rounds, 32, "sha256") as Buffer;
    if (actual.length === expected.length && timingSafeEqual(actual, expected)) return true;
  }
  return false;
}

export function validatePassword(pw: string) {
  if (pw.length < 12 || pw.length > 128 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw) ||
      !/[^A-Za-z0-9]/.test(pw))
    throw new HttpError(422, "Password minimal 12 karakter dan harus mengandung huruf, angka, serta simbol");
}

export const createToken = (u: { id: number; username: string; role: string; token_version?: number }) =>
  new SignJWT({ role: u.role, ver: u.token_version ?? 0 })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(String(u.id))
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setJti(randomBytes(16).toString("hex"))
    .setIssuedAt()
    .setExpirationTime(JWT_TTL)
    .sign(jwtSecret());

/** Middleware: wajib login; bila roles diisi, role harus termasuk di dalamnya. */
export const authed = (...roles: string[]) => createMiddleware<AppEnv>(async (c, next) => {
  const h = c.req.header("Authorization") ?? "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  let payload: import("jose").JWTPayload;
  try {
    if (!token || token.length > 4096) throw new Error("missing/oversized token");
    ({ payload } = await jwtVerify(token, jwtSecret(), {
      algorithms: ["HS256"], issuer: JWT_ISSUER, audience: JWT_AUDIENCE,
      requiredClaims: ["sub", "iat", "exp", "jti", "iss", "aud"],
      clockTolerance: 5,
    }));
    if (!/^\d+$/.test(String(payload.sub ?? "")) ||
        typeof payload.ver !== "number" || !Number.isInteger(payload.ver) ||
        typeof payload.jti !== "string") throw new Error("invalid claims");
  } catch { throw new HttpError(401, "Token tidak valid atau kedaluwarsa"); }
  const u = await one<User & { token_version: number }>(
    getPool(), "SELECT id, username, full_name, role, active, token_version FROM users WHERE id=$1",
    [Number(payload.sub)]);
  if (!u || !u.active || u.token_version !== payload.ver) throw new HttpError(401, "Sesi tidak berlaku. Silakan login kembali.");
  if (roles.length && !roles.includes(u.role)) throw new HttpError(403, "Akses ditolak");
  c.set("user", u);
  await next();
});
