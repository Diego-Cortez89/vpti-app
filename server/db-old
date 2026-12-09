import pg from "pg";

let pool: pg.Pool | undefined;

export type Db = { query: (text: string, params?: unknown[]) => Promise<pg.QueryResult<any>> };

/** Satu pool per instance fungsi (max 1 koneksi: aman untuk serverless). */
export function getPool(): pg.Pool {
  if (!pool) {
    const raw = process.env.DATABASE_URL;
    if (!raw) throw new Error("DATABASE_URL belum diatur");
    const u = new URL(raw);
    u.searchParams.delete("sslmode");
    u.searchParams.delete("channel_binding");
    const local = ["localhost", "127.0.0.1"].includes(u.hostname);
    pool = new pg.Pool({
      connectionString: u.toString(), max: 1, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000,
      // Verifikasi sertifikat TLS database; jangan menonaktifkan verifikasi di production.
      ssl: local ? undefined : { rejectUnauthorized: true },
    });
  }
  return pool;
}

export async function q<T = any>(db: Db, text: string, params: unknown[] = []): Promise<T[]> {
  return (await db.query(text, params)).rows as T[];
}
export async function one<T = any>(db: Db, text: string, params: unknown[] = []): Promise<T | undefined> {
  return (await q<T>(db, text, params))[0];
}

export async function tx<T>(fn: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await getPool().connect();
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
