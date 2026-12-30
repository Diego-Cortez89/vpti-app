# VPTI LS Monitoring (Netlify edition)

Frontend React + TypeScript di Netlify, backend **Node.js/TypeScript (Hono) sebagai Netlify Functions**, database **Prisma Postgres (PostgreSQL eksternal)**, lampiran di **Cloudflare R2 (private bucket)**. Kontrak API `/api/...` sama dengan versi Python, sehingga frontend tidak berubah.

```mermaid
flowchart LR
  B[Browser] --> N[Netlify CDN: frontend React]
  B -->|/api/*| F[Function api.ts - Hono]
  F --> P[(Postgres: Neon/Supabase)]
  F --> L[(Cloudflare R2: private attachments)]
  C1[Scheduled sla-scan tiap 5 menit] --> P
  C2[Scheduled demo-reset harian] --> P
```

## 1. Siapkan database gratis
Buat database PostgreSQL di Prisma Postgres, lalu salin pooled connection string. Panduan lengkap Prisma Postgres + Cloudflare R2 ada di [docs/PRISMA-R2-SETUP.md](docs/PRISMA-R2-SETUP.md).

## 2. Jalankan lokal (Windows PowerShell)
```powershell
copy .env.example .env        # isi DATABASE_URL dan JWT_SECRET
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"   # untuk JWT_SECRET
# Isi INITIAL_ADMIN_PASSWORD di .env (min. 12 karakter, huruf+angka+simbol)
npm install
npm run db:setup              # membuat tabel
npm run db:seed               # MENGHAPUS data lalu mengisi data demo
npm run dev:api               # API di http://localhost:8000  (terminal 1)

cd frontend; npm install; npm run dev   # terminal 2 -> http://localhost:5173
```
Unggahan lampiran memakai Cloudflare R2; atur variabel R2 di `.env` lokal atau environment Netlify sebelum menguji upload/download.

## 3. Deploy ke Netlify
1. Push proyek ke GitHub (`.env` sudah di-ignore).
2. Netlify: **Add new site -> Import an existing project**, pilih repo. Build command, publish dir, dan folder functions otomatis dibaca dari `netlify.toml`.
3. **Site configuration -> Environment variables**: `DATABASE_URL`, `JWT_SECRET` (base64url acak minimal 64 karakter), `JWT_ISSUER=vpti-ls-api`, `JWT_AUDIENCE=vpti-ls-frontend`, `MAX_UPLOAD_MB=4`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, dan `R2_BUCKET_NAME`. Jangan set `DEMO_MODE=1` pada database produksi.
4. Deploy, lalu buka `https://NAMA-SITE.netlify.app/api/health` (harus `{"status":"ok",...}`).
5. Tabel dan data demo dibuat dari komputer Anda (langkah 2) ke database yang sama. Build Netlify tidak menjalankan migrasi.

## 4. Tes
```powershell
npm run typecheck
npm test                                   # tes unit (tanpa database)
$env:TEST_DATABASE_URL="postgresql://..."  # database KHUSUS TES: isinya DIHAPUS
npm test                                   # + tes integrasi API
```

## 5. Catatan penting
- `DEMO_MODE=1` membuat fungsi `demo-reset` menghapus dan mengisi ulang SEMUA data tiap hari pukul 00:00 WIB. Jangan aktifkan pada database berisi data sungguhan.
- Fungsi terjadwal (`sla-scan`, `demo-reset`) hanya berjalan pada deploy yang dipublikasikan, dengan jadwal UTC dan batas 30 detik.
- Vault tidak digunakan. Secret dibaca dari environment variables Netlify. Atur `DATABASE_URL` dan `JWT_SECRET` sebagai secret/sensitive values di Netlify; jangan menaruh nilainya di source code, frontend, GitHub, atau log.
- JWT memakai HS256 dengan secret acak minimal 48 byte, issuer, audience, `iat`, `exp` 15 menit, `jti`, dan subject berupa user ID. Middleware memeriksa signature/claims dan status/`token_version` akun di database. Reset password, perubahan role, atau penonaktifan akun membatalkan token lama.
- Password baru di-hash dengan PBKDF2-SHA256 310.000 iterasi dan salt acak 16 byte; hash lama tetap dapat diverifikasi agar akun existing tidak terkunci. Kebijakan password baru: minimal 12 karakter, huruf, angka, dan simbol.
- Token frontend disimpan di `sessionStorage` (bukan `localStorage`) dan hilang saat sesi browser ditutup. Ini mengurangi persistensi token, tetapi bukan perlindungan terhadap XSS; tetap pertahankan CSP, sanitasi input, dan dependency updates.
- Koneksi PostgreSQL non-lokal memverifikasi sertifikat TLS. Jangan menonaktifkan verifikasi TLS pada production.
- Setelah perubahan ini, jalankan `npm run db:setup` agar kolom `token_version` dan `ip_address` ditambahkan ke database lama.
- Detail perbedaan dari versi Python: lihat `docs/MIGRASI.md`.
