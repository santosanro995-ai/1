# FreeSub

Layanan subdomain gratis berbasis Node.js. Server mendaftarkan nama acak, menyimpan hash token, meneruskan HTTP melalui tunnel agent, dan menampilkan halaman offline saat agent atau aplikasi lokal tidak tersedia.

## Jalankan lokal

Memerlukan Node.js 20 atau lebih baru; tidak ada dependency npm eksternal.

```powershell
npm start
```

Buka `http://127.0.0.1:8080`. Untuk menjalankan tes:

```powershell
npm test
```

Server menyimpan subdomain, pengguna, dan sesi secara default ke `data/subdomains.json`, `data/users.json`, dan `data/sessions.json`. Atur `BASE_DOMAIN`, `PUBLIC_HOST`, `PORT`, `LISTEN_HOST`, `DATA_FILE`, `USERS_FILE`, atau `SESSIONS_FILE` lewat environment sesuai kebutuhan.

## Login Google dan GitHub

Pembuatan subdomain wajib login. Buat OAuth client pada masing-masing provider dan daftarkan callback URL berikut:

- Google: `https://freesubdomain.icodedevs.biz.id/auth/google/callback`
- GitHub: `https://freesubdomain.icodedevs.biz.id/auth/github/callback`

Google meminta scope `openid email profile`; verifikasi email harus aktif. GitHub meminta scope `read:user user:email`; alamat email utama yang terverifikasi digunakan jika tersedia. Masukkan kredensial OAuth hanya di environment server:

```text
AUTH_BASE_URL=https://freesubdomain.icodedevs.biz.id
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GITHUB_CLIENT_ID=...
GITHUB_CLIENT_SECRET=...
```

Login provider yang belum dikonfigurasi akan tampil nonaktif. Secret OAuth tidak pernah dikirim ke browser. Session cookie `HttpOnly`, `SameSite=Lax`, berlaku tujuh hari. Server hanya menyimpan hash sesi ke `SESSIONS_FILE` (default `data/sessions.json`), sehingga sesi yang belum kedaluwarsa tetap berlaku setelah service restart. Batasi izin baca file data tersebut ke user service.

## Deploy VPS dengan Git, Nginx, dan Cloudflare

Contoh berikut untuk Ubuntu/Debian VPS yang **sudah menjalankan Nginx**. Nginx tetap memakai port 80/443 untuk semua website; jangan jalankan Caddy bersamaan pada port tersebut. Pastikan Git tersedia dan Node.js versi 20+ terpasang (`node -v`). Aplikasi FreeSub mendengarkan di `127.0.0.1:8080`; periksa port itu belum dipakai dengan `sudo ss -ltnp | grep ':8080'`. Jika sudah dipakai, pilih port kosong dan samakan nilai `PORT` pada unit systemd dengan `proxy_pass` Nginx.

1. Di Cloudflare, arahkan record `A` `*.icodecloud.biz.id` dan `freesubdomain.icodedevs.biz.id` ke IP VPS. Aktifkan proxy Cloudflare untuk kedua record dan gunakan SSL/TLS **Full (strict)**. Pastikan firewall VPS dan firewall provider mengizinkan inbound TCP 80/443.

2. Buat Cloudflare Origin Certificate untuk `*.icodecloud.biz.id` dan `freesubdomain.icodedevs.biz.id`. Pasang certificate/key di VPS:

   ```sh
   sudo install -d -m 700 /etc/nginx/certs
   ```

   Simpan file dengan nama `/etc/nginx/certs/portal-origin.pem`, `/etc/nginx/certs/portal-origin-key.pem`, `/etc/nginx/certs/subdomains-origin.pem`, dan `/etc/nginx/certs/subdomains-origin-key.pem`. Private key harus dapat dibaca oleh master process Nginx; batasi izinnya ke root.

3. Pasang Git dan Node.js 20 atau lebih baru. Clone repository langsung ke VPS (perintah ini untuk deploy pertama kali):

   ```sh
   sudo git clone --depth 1 https://github.com/santosanro995-ai/freesubdomain.git /opt/freesubdomain
   sudo adduser --system --group --home /opt/freesubdomain --no-create-home freesub
   sudo install -d -o freesub -g freesub -m 750 /var/lib/freesubdomain
   ```

4. Buat OAuth client Google/GitHub, lalu daftarkan callback:

   ```text
   https://freesubdomain.icodedevs.biz.id/auth/google/callback
   https://freesubdomain.icodedevs.biz.id/auth/github/callback
   ```

   Buat file rahasia OAuth dengan perintah berikut dan isi nilai kredensial:

   ```sh
   sudo install -d -m 700 /etc/freesubdomain
   sudo tee /etc/freesubdomain/oauth.env >/dev/null <<'EOF'
   AUTH_BASE_URL=https://freesubdomain.icodedevs.biz.id
   GOOGLE_CLIENT_ID=isi-client-id
   GOOGLE_CLIENT_SECRET=isi-client-secret
   GITHUB_CLIENT_ID=isi-client-id
   GITHUB_CLIENT_SECRET=isi-client-secret
   EOF
   sudo chmod 600 /etc/freesubdomain/oauth.env
   ```

5. Buat unit systemd:

   ```sh
   sudo tee /etc/systemd/system/freesubdomain.service >/dev/null <<'EOF'
   [Unit]
   Description=FreeSub domain and tunnel service
   After=network.target

   [Service]
   Type=simple
   User=freesub
   WorkingDirectory=/opt/freesubdomain
   Environment=BASE_DOMAIN=icodecloud.biz.id
   Environment=PUBLIC_HOST=freesubdomain.icodedevs.biz.id
   Environment=PORT=8080
   Environment=LISTEN_HOST=127.0.0.1
   Environment=DATA_FILE=/var/lib/freesubdomain/subdomains.json
   Environment=USERS_FILE=/var/lib/freesubdomain/users.json
   Environment=SESSIONS_FILE=/var/lib/freesubdomain/sessions.json
   EnvironmentFile=/etc/freesubdomain/oauth.env
   ExecStart=/usr/bin/node /opt/freesubdomain/server.mjs
   Restart=on-failure
   NoNewPrivileges=true
   ProtectSystem=strict
   ProtectHome=true
   ReadWritePaths=/var/lib/freesubdomain

   [Install]
   WantedBy=multi-user.target
   EOF
   sudo systemctl daemon-reload
   sudo systemctl enable --now freesubdomain
   sudo systemctl status freesubdomain
   ```

   Pastikan path Node di `ExecStart` sama dengan hasil `command -v node`. Jangan membuka port 8080 ke internet.

6. Tambahkan virtual host Nginx tanpa mengganti konfigurasi website yang sudah ada:

   ```sh
   sudo tee /etc/nginx/sites-available/freesubdomain >/dev/null <<'EOF'
   server {
       listen 80;
       server_name freesubdomain.icodedevs.biz.id *.icodecloud.biz.id;
       return 301 https://$host$request_uri;
   }

   server {
       listen 443 ssl;
       server_name freesubdomain.icodedevs.biz.id;
       ssl_certificate /etc/nginx/certs/portal-origin.pem;
       ssl_certificate_key /etc/nginx/certs/portal-origin-key.pem;
       client_max_body_size 12m;

       location / {
           proxy_pass http://127.0.0.1:8080;
           proxy_http_version 1.1;
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
           proxy_read_timeout 75s;
       }
   }

   server {
       listen 443 ssl;
       server_name *.icodecloud.biz.id;
       ssl_certificate /etc/nginx/certs/subdomains-origin.pem;
       ssl_certificate_key /etc/nginx/certs/subdomains-origin-key.pem;
       client_max_body_size 12m;

       location / {
           proxy_pass http://127.0.0.1:8080;
           proxy_http_version 1.1;
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
           proxy_read_timeout 75s;
       }
   }
   EOF
   sudo ln -s /etc/nginx/sites-available/freesubdomain /etc/nginx/sites-enabled/freesubdomain
   sudo nginx -t
   sudo systemctl reload nginx
   ```

   Jika link `sites-enabled/freesubdomain` sudah ada, jangan buat ulang. Tes portal di `https://freesubdomain.icodedevs.biz.id/healthz`. Periksa masalah dengan `sudo journalctl -u freesubdomain -n 100 --no-pager` atau `sudo journalctl -u nginx -n 100 --no-pager`.

7. Untuk deploy pembaruan setelah clone awal:

   ```sh
   sudo git -C /opt/freesubdomain pull --ff-only
   sudo systemctl restart freesubdomain
   ```

8. Setelah portal aktif, login dan buat subdomain. Token dibuat dalam format `fs_live_<43 karakter Base64URL>` (256-bit), disimpan server sebagai hash, dan hanya ditampilkan satu kali. Unduh `agent.mjs`, letakkan di komputer tempat aplikasi berjalan, lalu jalankan perintah PowerShell dari halaman. Token diminta terpisah agar tidak masuk ke command history. `FREESUB_PORT` harus cocok dengan port aplikasi lokal. Token dipakai sebagai `Authorization: Bearer <token>` untuk tunnel dan dapat digunakan untuk menghapus subdomain dengan `DELETE /api/subdomains/{nama}`. Penghapusan mencabut token.

Pembuatan dibatasi tiga subdomain per akun per jam. Request tunnel dibatasi 1 MiB dan respons 8 MiB. Cookie dari aplikasi tenant dipaksa menjadi host-only dengan membuang atribut `Domain`, agar tidak berlaku di subdomain tenant lain. Layanan ini meneruskan HTTP biasa; bukan pengganti ngrok untuk semua fitur seperti TCP tunnels atau proteksi bot.
