# Rumarapi API

REST API Rumarapi menggunakan Express, TypeScript, dan Prisma. Database yang dituju adalah PostgreSQL.

> Server utama menjalankan API akun PostgreSQL. Migrasi awal ditujukan untuk database kosong.

## Persiapan lokal

Gunakan Node.js 22 mulai versi 22.12 atau Node.js 24, npm, dan PostgreSQL. Jalankan perintah dari direktori utama repositori.

### 1. Siapkan database

Jika database lokal belum ada, buat dengan akun PostgreSQL yang memiliki izin membuat database.

```sh
createdb rumarapi
```

### 2. Atur variabel lingkungan

Salin konfigurasi contoh jika belum memiliki `.env`.

```sh
cp -n .env.example .env
```

Sesuaikan nama pengguna, kata sandi, host, port, dan nama database di `.env`. Contoh koneksi lokal berikut menggunakan port standar PostgreSQL.

```dotenv
DATABASE_URL=postgresql://user:password@localhost:5432/rumarapi
```

Untuk memeriksa koneksi, gunakan nama pengguna yang sama dengan yang tercantum di `DATABASE_URL`. Masukkan kata sandi saat diminta.

```sh
psql -h localhost -p 5432 -U user -d rumarapi -c 'SELECT current_database(), current_user;'
```

| Variabel | Pengaturan |
| --- | --- |
| `PORT` | Port HTTP API, default `7001`. |
| `JWT_SECRET` | Kunci rahasia untuk JWT. |
| `EMAIL_USER`, `EMAIL_PASSWORD` | Kredensial untuk fitur email. |

## Menjalankan API

Migrasi PostgreSQL tersedia di `prisma/migrations/`. Jangan terapkan migrasi awal ke database yang sudah berisi data tanpa rencana migrasi data.

Untuk database lokal baru, instal dependensi, buat Prisma Client, terapkan migrasi, lalu jalankan server.

```sh
npm ci
npx prisma generate
npx prisma migrate deploy
npm run dev
```

Setelah server aktif, buka [Swagger UI](http://localhost:7001/docs/) atau [spesifikasi OpenAPI](http://localhost:7001/docs.json). Endpoint akun tersedia di `/api/v1`. Sesuaikan port pada tautan jika nilai `PORT` berubah.

## Build

```sh
npm run build
npm start
```

TypeScript mengompilasi server akun ke `build/`. Perintah `npm start` menjalankan `build/index.js`.

## Struktur proyek

- `src/index.ts` menjalankan server utama.
- `src/account/` berisi rute autentikasi dan spesifikasi OpenAPI.
- `src/app/users/` berisi router, controller, model, dan schema untuk API pengguna.
- `src/lib/prisma.ts` membuat Prisma Client dan mengatur adapter database.
- `prisma.config.ts` membaca `DATABASE_URL` untuk Prisma CLI.
- `prisma/` berisi skema dan migrasi database.

## API akun

API akun PostgreSQL tersedia melalui server utama. Lihat [panduan API akun](docs/api-akun.md) untuk migrasi, email, endpoint, dan Swagger.
