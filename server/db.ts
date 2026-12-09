import pg from "pg";
import { ConfigError } from "./errors";

let pool: pg.Pool | undefined;

export type Db = {
  query: (text: string, params?: unknown[]) => Promise<pg.QueryResult<any>>;
};

export function getPool(): pg.Pool {
  if (!pool) {
    const raw = process.env.DATABASE_URL?.trim();
    if (!raw) {
      throw new ConfigError(
        "DATABASE_URL belum diatur pada environment function. Jika variabel baru ditambahkan, lakukan deploy ulang."
      );
    }

    let u: URL;
    try {
      u = new URL(raw.replace(/^["']|["']$/g, ""));
    } catch {
      throw new ConfigError("DATABASE_URL tidak valid (harus berformat postgresql://USER:PASSWORD@HOST/DB)");
    }
    if (!/^postgres(ql)?:$/.test(u.protocol)) {
      throw new ConfigError("DATABASE_URL harus diawali postgresql://");
    }
    const local = ["localhost", "127.0.0.1"].includes(u.hostname);

    // pg saat ini memperlakukan require/prefer/verify-ca sebagai verify-full; tulis eksplisit
    // agar perilakunya tetap (verifikasi sertifikat TLS) dan peringatan di log hilang.
    if (!local) {
      const mode = u.searchParams.get("sslmode");
      if (!mode || ["require", "prefer", "verify-ca"].includes(mode)) u.searchParams.set("sslmode", "verify-full");
    }

    pool = new pg.Pool({
      connectionString: u.toString(),
      max: 1,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 15_000,
      ssl: local ? undefined : { rejectUnauthorized: true },
    });

    pool.on("error", (err) => {
      console.error("PG Pool unexpected error:", err);
      pool = undefined;
    });
  }
  return pool;
}

async function withRetry<T>(fn: () => Promise<T>, retries = 1): Promise<T> {
  try {
    return await fn();
  } catch (err: any) {
    const code = err?.code ?? "";
    const msg = String(err?.message ?? "");
    const retriable =
      retries > 0 &&
      (code === "ECONNRESET" ||
        code === "ETIMEDOUT" ||
        code === "57P01" ||
        msg.includes("Connection terminated") ||
        msg.includes("timeout"));
    if (!retriable) throw err;
    pool = undefined;
    await new Promise((r) => setTimeout(r, 250));
    return withRetry(fn, retries - 1);
  }
}

export async function q<T = any>(db: Db, text: string, params: unknown[] = []): Promise<T[]> {
  const res = await withRetry(() => db.query(text, params));
  return res.rows as T[];
}

export async function one<T = any>(db: Db, text: string, params: unknown[] = []): Promise<T | undefined> {
  return (await q<T>(db, text, params))[0];
}

export async function tx<T>(fn: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await withRetry(() => getPool().connect());
  try {
    await c.query("BEGIN");
    const r = await fn(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}