import "dotenv/config";
import { getPool } from "../server/db";
import { resetDemo } from "../server/seed";

if (!process.argv.includes("--yes")) {
  console.error("Perintah ini MENGHAPUS SEMUA DATA lalu mengisi data demo. Jalankan: npm run db:seed");
  process.exit(1);
}
const db = getPool();
await resetDemo(db);
console.log("Data demo terisi. Kredensial akun demo dibaca dari environment variables DEMO_*_PASSWORD.");
await db.end();
