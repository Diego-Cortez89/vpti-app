import "dotenv/config";
import { readFileSync } from "node:fs";
import { getPool, one } from "../server/db";
import { hashPassword, validatePassword } from "../server/security";

const db = getPool();
await db.query(readFileSync("db/schema.sql", "utf8"));
console.log("Skema database siap.");

const pw = process.env.INITIAL_ADMIN_PASSWORD;
if (pw && !(await one(db, "SELECT 1 FROM users LIMIT 1"))) {
  validatePassword(pw);
  await db.query("INSERT INTO users (username, full_name, role, password_hash) VALUES ('admin','Administrator','admin',$1)", [await hashPassword(pw)]);
  console.log("Akun admin awal dibuat.");
}
await db.end();
