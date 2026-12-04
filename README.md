<div align="center">

# ♻️ Smart Reverse Waste Vending Machine (RVM) — IoT Telemetry Dashboard

**Sistem Pemilah Sampah Otomatis Berbasis ESP32, Sensor Multi-Modal, & Dashboard Analitik Real-Time**

[![Next.js](https://img.shields.io/badge/Next.js-16.5-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.3-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.x-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Supabase](https://img.shields.io/badge/Supabase-Realtime-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)
[![ESP32](https://img.shields.io/badge/ESP32-Arduino_C++-E7352C?style=for-the-badge&logo=espressif&logoColor=white)](https://www.espressif.com/)

![RVM IoT Dashboard Banner](docs/images/rvm-banner.jpg)

</div>

---

## 📋 Ringkasan Proyek

**Smart Reverse Waste Vending Machine (RVM)** adalah prototipe mesin penukaran sampah otomatis (Botol Plastik & Kaleng) yang mengintegrasikan mikrokontroler **ESP32**, sensor **IR Obstacle**, **Inductive Proximity**, **Ultrasonik HC-SR04**, serta aktuator **Servo Pemilah**, **Servo Katup**, dan **Servo Dispenser Koin**.

Seluruh data siklus pengujian dikirim secara nirkabel ke **Supabase** dan divisualisasikan secara *real-time* melalui **Web Dashboard** berbasis **Next.js App Router** lengkap dengan autentikasi PIN, 4 KPI utama, 3 grafik interaktif (Recharts), dan ekspor log ke CSV.

---

## 🏗️ Arsitektur Sistem

```mermaid
flowchart LR
    subgraph Hardware["🔧 Hardware Layer (ESP32)"]
        IR["Sensor IR<br/>(Deteksi Pintu)"]
        PROX["Sensor Proximity<br/>(Deteksi Logam/Kaleng)"]
        US["Ultrasonik HC-SR04<br/>(Verifikasi Masuk ≤ 15 cm)"]
        MCU["ESP32<br/>Main Controller"]
        SERVO["3x Servo Aktuator<br/>(Pemilah 30°/150°, Katup, Koin)"]
        LED["Traffic Light LED<br/>(Merah, Kuning, Hijau)"]
    end

    subgraph Cloud["☁️ Cloud & Database"]
        SB[("Supabase PostgreSQL<br/>tabel: log_pengujian_rvm")]
        RT["Supabase Realtime<br/>(postgres_changes INSERT)"]
    end

    subgraph Web["💻 Web Dashboard (Next.js)"]
        AUTH["/login<br/>6-Digit PIN Auth"]
        DASH["/<br/>KPI, Recharts & CSV"]
    end

    IR & PROX & US --> MCU
    MCU --> SERVO & LED
    MCU -- "HTTPS POST (REST API)" --> SB
    SB --> RT
    RT -- "WebSocket Live Update" --> DASH
    AUTH -- "Cookie rvm_auth" --> DASH
```

---

## ✨ Fitur Utama

### 1. Firmware ESP32 (`firmware-esp32/rvm_main/rvm_main.ino`)
- **Deteksi & Klasifikasi Otomatis**:
  - `Proximity Aktif` → Klasifikasi **Kaleng** → Servo Pemilah ke sudut **150°** (kanan).
  - `IR Aktif (Non-logam)` → Klasifikasi **Botol Plastik** → Servo Pemilah ke sudut **30°** (kiri).
- **Verifikasi Masuk**: Sensor ultrasonik **HC-SR04** memastikan objek masuk (`jarak <= 15 cm`) sebelum katup ditutup dan koin dikeluarkan.
- **Telemetri Otomatis**: Mengirim payload JSON berisi status siklus, pembacaan sensor, sudut pemilah, jumlah koin, dan durasi siklus (`ms`) ke Supabase.

### 2. Web Dashboard (`web-dashboard/`)
- **Autentikasi PIN 6-Digit (`/login`)**: Proteksi akses dashboard melalui `POST /api/auth` dan HTTP-only cookie (`rvm_auth`) via Next.js Middleware.
- **4 Kartu KPI Utama**:
  1. **Tingkat Keberhasilan Sistem** (`%` siklus `BERHASIL`).
  2. **Akurasi Sensor HC-SR04** (`%` jarak `<= 15 cm` saat IR/Proximity aktif).
  3. **Keberhasilan Aktuator Servo & Koin** (`%` `katup_berhasil === true && koin_keluar > 0`).
  4. **Rata-rata Waktu Siklus** (`ms` rata-rata `durasi_siklus_ms`).
- **3 Grafik Interaktif (Recharts)**:
  - `BarChart`: Perbandingan `BERHASIL` vs `GAGAL` berdasarkan `klasifikasi`.
  - `LineChart`: Pembacaan jarak `jarak_hcsr04_cm` pada 20 pengujian terakhir dengan garis batas merah di `15 cm`.
  - `PieChart` (Donut): Proporsi sampah terpilah (`Botol Plastik` vs `Kaleng`) beserta total koin keluar.
- **Tabel Log Aktual & Export CSV**: Menampilkan riwayat pengujian secara *real-time* tanpa refresh halaman, lengkap dengan tombol unduh `.csv`.

---

## 📁 Struktur Direktori

```text
rvm-iot-dashboard/
├── firmware-esp32/
│   └── rvm_main/
│       └── rvm_main.ino          # Program utama ESP32 (sensor, servo, HTTP POST Supabase)
├── web-dashboard/
│   ├── src/
│   │   ├── app/
│   │   │   ├── api/auth/route.ts # Endpoint validasi PIN & set cookie
│   │   │   ├── login/page.tsx    # Halaman login 6-digit PIN
│   │   │   └── page.tsx          # Dashboard KPI, Recharts, Realtime & Export CSV
│   │   └── middleware.ts         # Proteksi rute berbasis cookie rvm_auth
│   ├── .env.local                # Konfigurasi Supabase & DASHBOARD_PIN
│   └── package.json
├── docs/
│   └── images/
│       └── rvm-banner.png        # Ilustrasi banner proyek
└── README.md
```

---

## 🚀 Cara Menjalankan

### 1. Konfigurasi Environment (`web-dashboard/.env.local`)
```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
DASHBOARD_PIN=202602
```

### 2. Jalankan Web Dashboard
```bash
cd web-dashboard
npm install
npm run dev
```
Buka `http://localhost:3000` di browser, lalu masukkan PIN akses pada halaman `/login`.

### 3. Build Produksi
```bash
cd web-dashboard
npm run build
npm run start
```
