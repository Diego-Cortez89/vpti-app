# Perbedaan versi Python (FastAPI) dan versi Node.js (Netlify)

| Topik | Python | Node.js di Netlify |
|---|---|---|
| Proses server | Berjalan terus | Fungsi serverless per permintaan (satu fungsi `api` + Hono) |
| Database | SQLite / PostgreSQL via SQLAlchemy | Postgres eksternal, SQL langsung (`pg`, parameter terikat) |
| Seed data | Otomatis saat start | Skrip `npm run db:seed` dan reset harian opsional |
| Lampiran | Folder `uploads` | Netlify Blobs; batas 4 MB (kurangi risiko melewati batas payload fungsi) |
| Pemindaian SLA | Loop 5 menit di proses | Scheduled function tiap 5 menit |
| Lockout login | Memori proses | Tabel `login_attempts` dengan pembatasan username dan IP (berlaku lintas instance) |
| Secret | Environment variable / `.env` lokal | Environment variables Netlify (`DATABASE_URL`, `JWT_SECRET`); tanpa Vault |
| Zona waktu | Waktu server | Batas "hari ini" dan tanggal laporan memakai WIB (UTC+7) |
| PDF / Excel | reportlab / openpyxl | pdf-lib / exceljs (PDF memakai font standar Latin-1) |
| Dokumentasi API | Swagger `/docs` | Tidak ada; lihat daftar endpoint di dokumentasi proyek |
| Tes | pytest | vitest (unit + integrasi dengan database tes) |
| JWT | Sesuai implementasi Python lama | HS256, issuer/audience, masa berlaku 15 menit, token version untuk pencabutan sesi |

Aturan bisnis dipertahankan: urutan tahap, four-eyes (revisi dan penerbitan), versi data, riwayat tahap, audit log, RBAC 4 peran, status SLA 80%/100%.
