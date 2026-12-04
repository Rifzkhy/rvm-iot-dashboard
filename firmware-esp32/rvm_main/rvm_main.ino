#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ESP32Servo.h>

const char* WIFI_SSID     = "NAMA_WIFI_HOTSPOT";
const char* WIFI_PASSWORD = "PASSWORD_WIFI";

const char* SUPABASE_URL  = "https://xxxxxxxxxxxx.supabase.co/rest/v1/log_pengujian_rvm";
const char* SUPABASE_KEY  = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...";

#define PIN_IR            32
#define PIN_PROXIMITY     27
#define PIN_TRIG          5
#define PIN_ECHO          18

#define PIN_LED_MERAH     25
#define PIN_LED_KUNING    26
#define PIN_LED_HIJAU     19

#define PIN_SERVO_KATUP   13
#define PIN_SERVO_PEMILAH 14
#define PIN_SERVO_KOIN    12

const int SUDUT_KATUP_TUTUP    = 180;
const int SUDUT_KATUP_BUKA     = 0;
const int SUDUT_PEMILAH_TENGAH = 90;
const int SUDUT_PEMILAH_KIRI   = 30;
const int SUDUT_PEMILAH_KANAN  = 150;

const int JARAK_VERIFIKASI_CM  = 15;
const int KOIN_BOTOL_PLASTIK   = 1;
const int KOIN_KALENG          = 1;

Servo servoKatup;
Servo servoPemilah;
Servo servoKoin;

void setup() {
  Serial.begin(115200);
  delay(500);

  pinMode(PIN_IR, INPUT);
  pinMode(PIN_PROXIMITY, INPUT_PULLUP);
  pinMode(PIN_TRIG, OUTPUT);
  pinMode(PIN_ECHO, INPUT);

  pinMode(PIN_LED_MERAH, OUTPUT);
  pinMode(PIN_LED_KUNING, OUTPUT);
  pinMode(PIN_LED_HIJAU, OUTPUT);

  setTrafficLight(HIGH, LOW, LOW);

  servoKatup.attach(PIN_SERVO_KATUP);
  servoPemilah.attach(PIN_SERVO_PEMILAH);
  servoKoin.attach(PIN_SERVO_KOIN);

  servoKatup.write(SUDUT_KATUP_TUTUP);
  servoPemilah.write(SUDUT_PEMILAH_TENGAH);
  servoKoin.write(10);

  konekWiFi();
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    konekWiFiNonBlocking();
  }

  bool irTerdeteksi   = (digitalRead(PIN_IR) == LOW);
  bool proxTerdeteksi = (digitalRead(PIN_PROXIMITY) == LOW);

  if (irTerdeteksi || proxTerdeteksi) {
    unsigned long waktuSiklusMulai = millis();
    bool adalahKaleng = proxTerdeteksi;

    unsigned long waktuPindai = millis();
    while (millis() - waktuPindai < 1200) {
      if (digitalRead(PIN_PROXIMITY) == LOW) {
        adalahKaleng = true;
      }
      delay(20);
    }

    int koinDidapat = 0;
    int sudutPemilah = SUDUT_PEMILAH_TENGAH;
    String klasifikasi = "";

    if (adalahKaleng) {
      setTrafficLight(LOW, LOW, HIGH);
      koinDidapat = KOIN_KALENG;
      klasifikasi = "Kaleng";
      sudutPemilah = SUDUT_PEMILAH_KANAN;
    } else {
      setTrafficLight(LOW, HIGH, LOW);
      koinDidapat = KOIN_BOTOL_PLASTIK;
      klasifikasi = "Botol Plastik";
      sudutPemilah = SUDUT_PEMILAH_KIRI;
    }

    servoPemilah.write(sudutPemilah);
    delay(600);
    servoKatup.write(SUDUT_KATUP_BUKA);

    bool sampahTerverifikasiMasuk = false;
    long jarakTerdekat = 999;
    unsigned long waktuPantau = millis();

    while (millis() - waktuPantau < 1500) {
      long jarak = bacaUltrasonik();
      if (jarak > 0 && jarak < jarakTerdekat) {
        jarakTerdekat = jarak;
      }
      if (jarak > 0 && jarak <= JARAK_VERIFIKASI_CM) {
        sampahTerverifikasiMasuk = true;
      }
      delay(30);
    }

    servoKatup.write(SUDUT_KATUP_TUTUP);
    delay(400);

    if (!sampahTerverifikasiMasuk) {
      long jarakAkhir = bacaUltrasonik();
      if (jarakAkhir > 0 && jarakAkhir < jarakTerdekat) {
        jarakTerdekat = jarakAkhir;
      }
      if (jarakAkhir > 0 && jarakAkhir <= JARAK_VERIFIKASI_CM) {
        sampahTerverifikasiMasuk = true;
      }
    }

    servoPemilah.write(SUDUT_PEMILAH_TENGAH);
    delay(400);

    String statusSiklus = "GAGAL";
    int koinAktual = 0;

    if (sampahTerverifikasiMasuk) {
      statusSiklus = "BERHASIL";
      koinAktual = koinDidapat;
      keluarkanKoin(koinAktual);
    } else {
      setTrafficLight(HIGH, LOW, LOW);
    }

    unsigned long durasiSiklus = millis() - waktuSiklusMulai;
    kirimLogPengujian(
      statusSiklus,
      irTerdeteksi,
      adalahKaleng,
      klasifikasi,
      (int)jarakTerdekat,
      sampahTerverifikasiMasuk,
      sudutPemilah,
      koinAktual,
      durasiSiklus
    );

    delay(1500);
    setTrafficLight(HIGH, LOW, LOW);
  }

  delay(50);
}

void konekWiFi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  unsigned long startAttempt = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - startAttempt < 10000) {
    delay(300);
  }
}

void konekWiFiNonBlocking() {
  static unsigned long lastReconnect = 0;
  if (millis() - lastReconnect > 15000) {
    lastReconnect = millis();
    WiFi.disconnect();
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  }
}

void kirimLogPengujian(
  String status,
  bool ir,
  bool prox,
  String jenis,
  int jarakCm,
  bool katupOk,
  int sudut,
  int koin,
  unsigned long durasiMs
) {
  if (WiFi.status() != WL_CONNECTED) return;

  WiFiClientSecure client;
  client.setInsecure();

  HTTPClient http;
  if (http.begin(client, SUPABASE_URL)) {
    http.addHeader("Content-Type", "application/json");
    http.addHeader("apikey", SUPABASE_KEY);
    http.addHeader("Authorization", String("Bearer ") + SUPABASE_KEY);
    http.addHeader("Prefer", "return=minimal");

    char payload[280];
    snprintf(
      payload,
      sizeof(payload),
      "{\"status_siklus\":\"%s\",\"ir_aktif\":%s,\"proximity_aktif\":%s,\"klasifikasi\":\"%s\",\"jarak_hcsr04_cm\":%d,\"katup_berhasil\":%s,\"pemilah_sudut\":%d,\"koin_keluar\":%d,\"durasi_siklus_ms\":%lu}",
      status.c_str(),
      ir ? "true" : "false",
      prox ? "true" : "false",
      jenis.c_str(),
      jarakCm,
      katupOk ? "true" : "false",
      sudut,
      koin,
      durasiMs
    );

    http.POST(payload);
    http.end();
  }
}

long bacaUltrasonik() {
  digitalWrite(PIN_TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(PIN_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);

  long durasi = pulseIn(PIN_ECHO, HIGH, 25000);
  if (durasi == 0) return 999;
  return durasi * 0.034 / 2;
}

void keluarkanKoin(int jumlah) {
  for (int i = 0; i < jumlah; i++) {
    servoKoin.write(170);
    delay(700);
    servoKoin.write(10);
    delay(700);
  }
}

void setTrafficLight(int merah, int kuning, int hijau) {
  digitalWrite(PIN_LED_MERAH, merah);
  digitalWrite(PIN_LED_KUNING, kuning);
  digitalWrite(PIN_LED_HIJAU, hijau);
}