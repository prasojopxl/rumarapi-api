# Rumarapi API

REST API Rumarapi menggunakan Express, TypeScript, dan Prisma. Database yang dituju adalah PostgreSQL.

> Server utama menjalankan API marketplace dan akun dengan PostgreSQL. Migrasi awal ditujukan untuk database kosong.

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

Setelah server aktif, buka [Swagger UI](http://localhost:7001/docs/) atau [spesifikasi OpenAPI](http://localhost:7001/docs.json). Endpoint API tersedia di `/api/v1`. Sesuaikan port pada tautan jika nilai `PORT` berubah.

## Build

```sh
npm run build
npm start
```

TypeScript mengompilasi server ke `build/`. Perintah `npm start` menjalankan `build/index.js`.

## Struktur proyek

- `src/index.ts` menjalankan server utama.
- `src/account/app.ts` menyiapkan aplikasi Express dan memasang Swagger.
- `src/app/index.ts` menggabungkan router domain di bawah `/api/v1`.
- Setiap domain di `src/app/` mengikuti pola `users`. Contohnya, di `src/app/categories/`, `index.ts` memasang router, `controller.ts` menangani respons, `model.ts` mengelola data dan aturan bisnis, serta `schema.ts` menentukan skema input.
- Modul marketplace mengacu ke `src/openapi/contract.json` dari `schema.ts`. Spesifikasi yang sama dipakai untuk validasi dan Swagger.
- `src/lib/prisma.ts` membuat Prisma Client dan mengatur adapter database.
- `prisma.config.ts` membaca `DATABASE_URL` untuk Prisma CLI.
- `prisma/` berisi skema dan migrasi database.

## API akun

API akun PostgreSQL tersedia melalui server utama. Lihat [panduan API akun](docs/api-akun.md) untuk migrasi, email, endpoint, dan Swagger.

## API media

Semua endpoint media memerlukan access token Bearer dan hanya mengelola media milik pengguna yang sedang login. Terapkan migrasi terbaru dengan `npx prisma migrate deploy` dan jalankan `npx prisma generate` setelah memasang dependensi. File disimpan pada `MEDIA_UPLOAD_DIR` (default `uploads/media`); gunakan direktori persisten yang dapat ditulis dan sertakan dalam backup bersama database. URL file yang dikembalikan dapat diakses publik melalui `/uploads/media/`; gunakan domain API sebagai prefix. Jangan unggah data pribadi atau rahasia. Menghapus media juga menghapus file, sehingga URL yang sudah dipakai tidak lagi tersedia.

| Method dan endpoint | Isi / hasil |
| --- | --- |
| `POST /api/v1/media/upload` | Multipart dengan satu field `file`; menghasilkan objek media, status 201. |
| `POST /api/v1/media/upload/batch` | Multipart dengan field `files` berulang, 1–10 file; menghasilkan array media, status 201. |
| `GET /api/v1/media` | Daftar media sendiri; parameter `page` dan `pageSize` (default 1 dan 20, maksimal 100). |
| `DELETE /api/v1/media/{mediaId}` | Hapus media sendiri; 404 jika tidak ada atau milik pengguna lain. |

Unggahan menerima JPEG, PNG, GIF, dan WebP, maksimal 5 MiB per file. Tipe MIME dan signature awal diperiksa; server tidak memproses atau memindai isi gambar. Semua file batch harus valid sebelum disimpan. Respons memakai format `data` dan `requestId`; daftar juga memiliki `meta`. Objek media berisi `id`, `originalName`, `mimeType`, `size` (byte), `url`, dan `createdAt`. Detail tersedia di kelompok **Media** pada Swagger `/docs`. Salin nilai `url` dari hasil unggah ke `imageUrls` saat membuat listing.

```sh
curl -H "Authorization: Bearer ACCESS_TOKEN" -F "file=@foto.jpg" http://localhost:7001/api/v1/media/upload
curl -H "Authorization: Bearer ACCESS_TOKEN" -F "files=@foto1.jpg" -F "files=@foto2.png" http://localhost:7001/api/v1/media/upload/batch
```

## API marketplace

Swagger `/docs` menampilkan grup berdasarkan domain. Pilih **Authorize** untuk memasukkan access token dari login. Untuk Postman, impor `http://localhost:7001/docs.json` dan gunakan `http://localhost:7001/api/v1` sebagai base URL. Ganti UUID contoh dengan ID yang dikembalikan oleh server Anda.

| Domain | Route | Akses |
| --- | --- | --- |
| Categories | `GET /categories` dan `GET /categories/{categoryId}` | Publik. Detail menerima UUID atau slug. |
| Categories | `POST /categories`, `PATCH /categories/{categoryId}`, `DELETE /categories/{categoryId}` | Admin. Gunakan UUID untuk perubahan dan penghapusan. |
| Services dan Locations | `GET /services` dan `GET /locations`, termasuk detail berdasarkan UUID | Publik. |
| Services dan Locations | `POST /services` dan `POST /locations`, serta `PATCH` dan `DELETE` berdasarkan UUID | Admin. |
| Listings | `GET /listings` dan `GET /listings/{listingId}` | Publik. Detail menerima UUID atau slug. |
| Listings | `POST /listings`, `GET /listings/mine`, `GET /listings/mine/{listingId}`, `PATCH /listings/{listingId}` | Mitra. Perubahan dibatasi ke listing milik sendiri. |
| Inquiries, Quotations, dan Bookings | `GET /inquiries`, `GET /quotations`, `GET /bookings` | Pelanggan atau mitra terkait. Query `view=customer` atau `view=provider` menyaring daftar sesuai peran yang dimiliki. |

Penghapusan kategori, layanan master, dan lokasi menghasilkan **204**. Jika data masih dirujuk, API mengembalikan **409**. Gunakan URL domain dari Swagger saat memperbarui request lama yang memakai awalan `/admin`, `/customer`, atau `/provider`.

1. Sebagai admin, buat kategori, layanan, dan lokasi. Untuk pengembangan lokal, gunakan akun yang sudah diberi peran `admin` di database.
2. Daftarkan dan verifikasi akun mitra. Sebagai admin, verifikasi profil mitra. Sebagai mitra, unggah gambar di **Media**, buat listing, lalu terbitkan.
3. Sebagai pelanggan, kirim permintaan dari listing publik. Buka percakapan, lalu buat penawaran sebagai mitra. Pelanggan menerima penawaran dan memasukkan jadwal serta alamat.
4. Setelah pembayaran dikonfirmasi oleh adaptor, mitra menjalankan tahapan pekerjaan. Pelanggan mengonfirmasi penyelesaian dan dapat memberi satu ulasan.

Untuk operasi yang mensyaratkan `Idempotency-Key`, kirim UUID baru per aksi. Saat mengulang aksi yang sama, gunakan kembali UUID dan body yang sama selama 24 jam.

### Adaptor pembayaran

`POST /payments/bookings/{bookingId}` memanggil `PAYMENT_CHECKOUT_URL` melalui HTTPS dengan `X-Adapter-Key` dan `Idempotency-Key`. Adaptor menerima `{ paymentId, bookingId, amount, currency }` dan mengembalikan `{ gatewayReference, checkoutUrl, expiresAt }`. Adaptor harus mengembalikan checkout yang sama saat menerima kunci yang sama, termasuk jika koneksi terputus setelah checkout dibuat.

Adaptor memverifikasi event gateway lalu mengirim event yang sudah dinormalisasi ke `POST /api/v1/payments/webhook` melalui jaringan privat dan TLS dengan `X-Adapter-Key`. Atur nilai yang sama di `PAYMENT_ADAPTER_KEY`. Panggilan checkout mengembalikan 503 saat adaptor belum dikonfigurasi atau gagal merespons.
