# Rumarapi API

REST API berbasis Express, TypeScript, Prisma, dan MySQL. Jalankan semua perintah dari root repositori.

## Persiapan lokal

Gunakan Node.js 22.12+ pada seri 22 atau Node.js 24, npm, dan database MySQL lokal.

```sh
npm ci
cp .env.example .env
```

Sesuaikan `DATABASE_URL` dengan database lokal. Isi `JWT_SECRET` dan `API_TOKEN_ISSUER_KEY` dengan dua nilai rahasia yang berbeda. Isi `EMAIL_USER` dan `EMAIL_PASSWORD` jika menggunakan fitur email.

Buat Prisma Client, terapkan migrasi ke database yang dipilih, lalu jalankan API.

```sh
npx prisma generate
npx prisma migrate deploy
npm run dev
```

Secara default, API berjalan di [localhost:7001](http://localhost:7001). Ubah `PORT` di `.env` jika diperlukan.

- [Dokumentasi Swagger](http://localhost:7001/docs/)
- [Spesifikasi OpenAPI](http://localhost:7001/docs.json)

## Build dan menjalankan hasil kompilasi

```sh
npm run build
npm start
```

TypeScript mengompilasi `src/` ke `build/`. Perintah `npm start` menjalankan `build/index.js`.

## Struktur

- `src/index.ts` memuat konfigurasi Express dan rute API.
- `src/app/` berisi modul API dan middleware.
- `src/docs/` berisi spesifikasi OpenAPI.
- `src/lib/` berisi konfigurasi Prisma Client.
- `prisma/` berisi skema dan migrasi database.
- `uploads/images/` menyimpan gambar yang tersedia melalui `/public`.
