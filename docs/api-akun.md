# API akun RumaRapi

Server akun mengikuti prefix `/api/v1` dan menggunakan PostgreSQL. Swagger tersedia di `/docs`, sedangkan spesifikasi OpenAPI tersedia di `/docs.json` saat server berjalan. Server utama menjalankan API akun.

## Persiapan

1. Isi `DATABASE_URL`, `JWT_SECRET`, `EMAIL_USER`, `EMAIL_PASSWORD`, dan `APP_BASE_URL` pada `.env`. Untuk Gmail, gunakan App Password. Pengaturan `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, dan `EMAIL_FROM` dapat disesuaikan dengan penyedia email.
2. Pastikan database tujuan sudah benar dan terhubung. Terapkan migrasi dengan `npx prisma migrate deploy`, lalu jalankan `npx prisma generate`.
3. Jalankan `npm run dev`. Untuk menjalankan hasil kompilasi gunakan `npm run build` lalu `npm start`.

Default alamat API adalah `http://localhost:7001/api/v1`. Email mengarah ke halaman frontend `APP_BASE_URL/verify-email?token=...` dan `APP_BASE_URL/reset-password?token=...`. Frontend perlu mengambil token dari URL dan mengirimkannya ke API. Kedua halaman frontend tersebut belum dibuat di proyek ini. Token berlaku 30 menit dan hanya dapat dipakai sekali.

Migrasi menambahkan peran customer, provider, dan admin. Registrasi menetapkan customer. Pemberian peran admin belum memiliki endpoint, sehingga bootstrap admin perlu dilakukan melalui prosedur administrasi database yang sah.

## Endpoint

| Metode dan path | Akses | Fungsi |
|---|---|---|
| POST `/auth/register/customer` | Publik | Membuat akun pelanggan pending dan mengirim email verifikasi |
| POST `/auth/verify-email` | Publik | Mengaktifkan akun dengan `{ "token": "..." }` |
| POST `/auth/resend-verification` | Publik | Mengirim ulang verifikasi dengan `{ "email": "..." }` |
| POST `/auth/login` | Publik | Login dengan email dan password |
| POST `/auth/refresh` | Refresh token | Rotasi dengan `{ "refreshToken": "..." }` |
| POST `/auth/logout` | Refresh token | Mencabut keluarga sesi dengan `{ "refreshToken": "..." }` |
| POST `/auth/forgot-password` | Publik | Meminta email reset dengan `{ "email": "..." }` |
| POST `/auth/reset-password` | Publik | Mengganti password dengan `{ "token": "...", "password": "..." }` |
| GET `/users/me` | Pengguna aktif | Membaca profil sendiri |
| PATCH `/users/me` | Pengguna aktif | Mengubah `fullName` dan/atau `phone` |
| GET `/users` | Admin | Daftar pengguna, dengan query `page` dan `pageSize` |
| GET `/users/{id}` | Admin | Membaca detail pengguna |
| PATCH `/users/{id}` | Admin | Mengubah nama atau telepon pengguna |
| DELETE `/users/{id}` | Admin | Menonaktifkan pengguna dan mencabut sesinya |

Pembuatan pengguna dilakukan melalui registrasi pelanggan. DELETE menonaktifkan akun agar relasi transaksi tetap terjaga. Admin tidak dapat menonaktifkan dirinya sendiri. Perubahan peran dan email tidak termasuk endpoint profil. Nomor telepon mitra tidak dapat dikosongkan.

## Contoh

```bash
curl -X POST http://localhost:7001/api/v1/auth/register/customer \\
  -H 'Content-Type: application/json' \\
  -d '{"fullName":"Rani Putri","email":"rani@example.com","password":"Contoh-password-panjang-123!"}'
```

Password pendaftaran minimal 10 dan maksimal 128 karakter. Password baru pada reset minimal 15 dan maksimal 128 karakter. Nomor telepon opsional menggunakan format E.164, misalnya `+6281234567890`. Respons sukses dibungkus dalam `data` dan `requestId`. Respons kegagalan memakai `application/problem+json`. Endpoint privat memerlukan `Authorization: Bearer <accessToken>`.

Permintaan verifikasi ulang dan lupa password memberikan respons umum untuk mengurangi kebocoran informasi akun. Bila email gagal dikirim saat pendaftaran, akun tetap pending. Gunakan endpoint kirim ulang setelah konfigurasi email diperbaiki. Endpoint autentikasi dibatasi lima permintaan per menit per IP dan per endpoint dalam proses server. Untuk beberapa instance, gunakan rate limiter bersama sebelum produksi.

Password yang umum atau diketahui bocor belum diperiksa terhadap daftar terkelola. Integrasi pemeriksaan tersebut masih diperlukan untuk memenuhi seluruh ketentuan kontrak awal. Pengiriman email juga perlu diuji dengan penyedia yang benar. Endpoint admin dan reset password merupakan tambahan di luar lampiran OpenAPI awal.
