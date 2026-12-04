'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import {
  Activity,
  CheckCircle2,
  Clock,
  Coins,
  Download,
  Radar,
  Recycle,
  RefreshCw,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  LineChart,
  Line,
  ReferenceLine,
  PieChart,
  Pie,
  Cell,
} from 'recharts';

interface RvmLog {
  id: number;
  created_at: string;
  status_siklus: string;
  ir_aktif: boolean;
  proximity_aktif: boolean;
  klasifikasi: string;
  jarak_hcsr04_cm: number;
  katup_berhasil: boolean;
  pemilah_sudut: number;
  koin_keluar: number;
  durasi_siklus_ms: number;
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
const supabase = createClient(supabaseUrl, supabaseAnonKey);

const PIE_COLORS = ['#10b981', '#3b82f6'];

export default function DashboardPage() {
  const [logs, setLogs] = useState<RvmLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [realtimeStatus, setRealtimeStatus] = useState<'connecting' | 'connected'>('connecting');

  useEffect(() => {
    let active = true;

    async function fetchLogs() {
      setLoading(true);
      const { data, error } = await supabase
        .from('log_pengujian_rvm')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && data && active) {
        setLogs(data as RvmLog[]);
      }
      if (active) setLoading(false);
    }

    fetchLogs();

    const channel = supabase
      .channel('rvm-realtime-logs')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'log_pengujian_rvm' },
        (payload) => {
          const newRow = payload.new as RvmLog;
          setLogs((prev) => [newRow, ...prev]);
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeStatus('connected');
        }
      });

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, []);

  // 4 KPIs
  const kpis = useMemo(() => {
    const total = logs.length;
    if (total === 0) {
      return {
        successRate: 0,
        ultrasonicAccuracy: 0,
        actuatorRate: 0,
        avgDurationMs: 0,
        totalCoins: 0,
      };
    }

    const successCount = logs.filter((l) => l.status_siklus === 'BERHASIL').length;
    const irOrProxLogs = logs.filter((l) => l.ir_aktif || l.proximity_aktif);
    const ultrasonicOk = irOrProxLogs.filter((l) => l.jarak_hcsr04_cm <= 15).length;
    const actuatorOk = logs.filter((l) => l.katup_berhasil === true && l.koin_keluar > 0).length;
    const totalDuration = logs.reduce((acc, l) => acc + (l.durasi_siklus_ms || 0), 0);
    const totalCoins = logs.reduce((acc, l) => acc + (l.koin_keluar || 0), 0);

    return {
      successRate: (successCount / total) * 100,
      ultrasonicAccuracy: irOrProxLogs.length > 0 ? (ultrasonicOk / irOrProxLogs.length) * 100 : 0,
      actuatorRate: (actuatorOk / total) * 100,
      avgDurationMs: totalDuration / total,
      totalCoins,
    };
  }, [logs]);

  // BarChart: BERHASIL vs GAGAL by klasifikasi
  const barData = useMemo(() => {
    const categories = ['Botol Plastik', 'Kaleng'];
    return categories.map((kat) => {
      const subset = logs.filter((l) => l.klasifikasi === kat);
      return {
        klasifikasi: kat,
        BERHASIL: subset.filter((l) => l.status_siklus === 'BERHASIL').length,
        GAGAL: subset.filter((l) => l.status_siklus === 'GAGAL').length,
      };
    });
  }, [logs]);

  // LineChart: Last 20 ultrasonic readings (chronological)
  const lineData = useMemo(() => {
    return logs
      .slice(0, 20)
      .reverse()
      .map((l, idx) => ({
        index: `#${idx + 1}`,
        waktu: new Date(l.created_at).toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        jarak: l.jarak_hcsr04_cm,
      }));
  }, [logs]);

  // PieChart (Donut): Sorted waste proportion (BERHASIL)
  const pieData = useMemo(() => {
    const berhasil = logs.filter((l) => l.status_siklus === 'BERHASIL');
    const botol = berhasil.filter((l) => l.klasifikasi === 'Botol Plastik').length;
    const kaleng = berhasil.filter((l) => l.klasifikasi === 'Kaleng').length;
    return [
      { name: 'Botol Plastik', value: botol },
      { name: 'Kaleng', value: kaleng },
    ];
  }, [logs]);

  function handleExportCsv() {
    const headers = [
      'Waktu',
      'Status Siklus',
      'IR Aktif',
      'Proximity Aktif',
      'Klasifikasi',
      'Jarak HC-SR04 (cm)',
      'Sudut Pemilah',
      'Koin Keluar',
      'Durasi (ms)',
    ];

    const rows = logs.map((l) => [
      new Date(l.created_at).toISOString(),
      l.status_siklus,
      l.ir_aktif ? 'Ya' : 'Tidak',
      l.proximity_aktif ? 'Ya' : 'Tidak',
      l.klasifikasi || '-',
      l.jarak_hcsr04_cm,
      `${l.pemilah_sudut}°`,
      l.koin_keluar,
      l.durasi_siklus_ms,
    ]);

    const csvContent = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `log_pengujian_rvm_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Header */}
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <Recycle className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">RVM IoT Monitoring</h1>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                Reverse Waste Vending Machine — Telemetri &amp; Log Pengujian
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto rounded-full border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3.5 py-1.5 text-xs font-medium">
            <span
              className={`h-2 w-2 rounded-full ${
                realtimeStatus === 'connected' ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
              }`}
            />
            <span>{realtimeStatus === 'connected' ? 'Realtime Aktif' : 'Menghubungkan...'}</span>
          </div>
        </header>

        {/* 4 KPI Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            title="Tingkat Keberhasilan Sistem"
            value={`${kpis.successRate.toFixed(1)}%`}
            subtitle={`${logs.filter((l) => l.status_siklus === 'BERHASIL').length} dari ${logs.length} siklus`}
            icon={<CheckCircle2 className="h-5 w-5 text-emerald-500" />}
          />
          <KpiCard
            title="Akurasi Sensor HC-SR04"
            value={`${kpis.ultrasonicAccuracy.toFixed(1)}%`}
            subtitle="Jarak ≤ 15 cm saat IR/Prox aktif"
            icon={<Radar className="h-5 w-5 text-blue-500" />}
          />
          <KpiCard
            title="Keberhasilan Servo & Koin"
            value={`${kpis.actuatorRate.toFixed(1)}%`}
            subtitle="Katup berhasil & koin keluar > 0"
            icon={<Activity className="h-5 w-5 text-violet-500" />}
          />
          <KpiCard
            title="Rata-rata Waktu Siklus"
            value={`${Math.round(kpis.avgDurationMs)} ms`}
            subtitle="Durasi rata-rata per pengujian"
            icon={<Clock className="h-5 w-5 text-amber-500" />}
          />
        </section>

        {/* 3 Recharts */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* BarChart */}
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
            <h2 className="text-sm font-semibold mb-4">Hasil Pengujian per Klasifikasi</h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#3f3f46" opacity={0.2} />
                  <XAxis dataKey="klasifikasi" fontSize={12} />
                  <YAxis allowDecimals={false} fontSize={12} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="BERHASIL" fill="#10b981" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="GAGAL" fill="#ef4444" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* LineChart */}
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
            <h2 className="text-sm font-semibold mb-4">Jarak HC-SR04 (20 Pengujian Terakhir)</h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={lineData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#3f3f46" opacity={0.2} />
                  <XAxis dataKey="index" fontSize={11} />
                  <YAxis unit=" cm" fontSize={12} />
                  <Tooltip />
                  <ReferenceLine
                    y={15}
                    stroke="#ef4444"
                    strokeDasharray="4 4"
                    label={{ value: 'Batas 15 cm', fill: '#ef4444', fontSize: 11, position: 'top' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="jarak"
                    name="Jarak (cm)"
                    stroke="#3b82f6"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* PieChart (Donut) */}
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold">Proporsi Sampah Terpilah</h2>
              <div className="flex items-center gap-1.5 rounded-lg bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
                <Coins className="h-3.5 w-3.5" />
                <span>Total Koin: {kpis.totalCoins}</span>
              </div>
            </div>
            <div className="h-64 w-full flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={85}
                    paddingAngle={4}
                  >
                    {pieData.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>

        {/* Log Table */}
        <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
            <div>
              <h2 className="text-base font-semibold">Log Pengujian Aktual</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Menampilkan {logs.length} data pengujian terbaru
              </p>
            </div>
            <button
              onClick={handleExportCsv}
              disabled={logs.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 disabled:opacity-40 px-4 py-2 text-xs font-semibold transition cursor-pointer self-start sm:self-auto"
            >
              <Download className="h-4 w-4" />
              Export CSV
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-zinc-50 dark:bg-zinc-800/50 text-xs uppercase text-zinc-500 dark:text-zinc-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Waktu</th>
                  <th className="px-4 py-3 font-medium">Status Siklus</th>
                  <th className="px-4 py-3 font-medium">Sensor Pintu (IR / Prox)</th>
                  <th className="px-4 py-3 font-medium">Klasifikasi</th>
                  <th className="px-4 py-3 font-medium">Jarak HC-SR04 (cm)</th>
                  <th className="px-4 py-3 font-medium">Sudut Pemilah</th>
                  <th className="px-4 py-3 font-medium">Koin Keluar</th>
                  <th className="px-4 py-3 font-medium">Durasi (ms)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-zinc-500">
                      <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2" />
                      Memuat data dari Supabase...
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-zinc-500">
                      Belum ada data pengujian.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition">
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-zinc-600 dark:text-zinc-300">
                        {new Date(log.created_at).toLocaleString('id-ID')}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            log.status_siklus === 'BERHASIL'
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : 'bg-red-500/15 text-red-600 dark:text-red-400'
                          }`}
                        >
                          {log.status_siklus}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs">
                        IR: {log.ir_aktif ? 'Aktif' : 'Nonaktif'} / Prox:{' '}
                        {log.proximity_aktif ? 'Aktif' : 'Nonaktif'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap font-medium">
                        {log.klasifikasi || '-'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap font-mono text-xs">
                        {log.jarak_hcsr04_cm} cm
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap font-mono text-xs">
                        {log.pemilah_sudut}°
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap font-mono text-xs">
                        {log.koin_keluar}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap font-mono text-xs">
                        {log.durasi_siklus_ms} ms
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

function KpiCard({
  title,
  value,
  subtitle,
  icon,
}: {
  title: string;
  value: string;
  subtitle: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">{title}</span>
        {icon}
      </div>
      <div className="mt-3 text-2xl font-bold tracking-tight">{value}</div>
      <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{subtitle}</p>
    </div>
  );
}
