import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import Link from 'next/link';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { Building2, Presentation, Layers, ArrowRight, LogOut } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function Home() {
  let session = null;
  try {
    session = await getServerSession(authOptions);
  } catch (err: unknown) {
    const error = err as { digest?: string; message?: string };
    if (error?.digest === 'DYNAMIC_SERVER_USAGE' || error?.message?.includes('Dynamic server usage')) {
      throw err;
    }
    console.error("Home page auth session error:", err);
  }

  if (!session) {
    redirect('/login');
  }

  if (session?.user?.role === 'FASILITATOR') {
    redirect('/portal');
  }

  if (session?.user?.role === 'KORWIL') {
    redirect('/dashboard-rab');
  }

  const workspaces = [
    {
      href: '/dashboard',
      title: 'APKA Induk',
      subtitle: 'Akuntansi Perusahaan',
      description: 'Buku besar, jurnal umum, neraca saldo, laba rugi, perpajakan, bank, dan manajemen inventori perusahaan.',
      icon: Building2,
      iconBg: 'bg-blue-50 text-blue-700 border-blue-200/80',
      hoverBorder: 'hover:border-blue-600',
      ctaColor: 'text-blue-700',
    },
    {
      href: '/dashboard-rab',
      title: 'KKA SNT 2026',
      subtitle: 'Monitoring RAB & Fasilitator',
      description: 'Pengawasan realisasi RAB lapangan, laporan mingguan, rekap honorarium, dan tagihan transport fasilitator.',
      icon: Presentation,
      iconBg: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
      hoverBorder: 'hover:border-emerald-600',
      ctaColor: 'text-emerald-700',
    },
    {
      href: '/cashflow',
      title: 'Cashflow IYRC 2026',
      subtitle: 'Pencatatan & Laba Rugi IYRC',
      description: 'Pencatatan pendapatan dan pengeluaran kegiatan IYRC China 2026, perhitungan keuntungan dinamis, serta laporan detail siap cetak.',
      icon: Layers,
      iconBg: 'bg-teal-50 text-teal-700 border-teal-200/80',
      hoverBorder: 'hover:border-teal-600',
      ctaColor: 'text-teal-700',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-6">
          <div className="flex items-center gap-3">
            <img
              src="/login-logo.png"
              alt="Logo PT. JT Robotic Explorer"
              className="h-8 w-8 rounded-md object-contain"
            />
            <div>
              <p className="text-sm font-semibold text-slate-900 leading-tight">PT. JT Robotic Explorer</p>
              <p className="text-xs text-slate-500 leading-tight">JTR Explorer Finance Suite</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden sm:block text-right">
              <p className="text-xs font-semibold text-slate-900">{session?.user?.name || 'Administrator'}</p>
              <p className="text-[11px] text-slate-500">{session?.user?.role || 'ADMIN'}</p>
            </div>
            <Link
              href="/api/auth/signout"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Keluar</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col items-center justify-center p-6">
        <div className="max-w-5xl w-full space-y-8">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
              Pemilih Ruang Kerja
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Selamat datang, {session?.user?.name || 'Admin'}
            </h1>
            <p className="text-sm text-slate-600 max-w-2xl">
              Pilih modul ruang kerja untuk memulai. Anda juga dapat berpindah ruang kerja kapan saja dari menu sidebar di dalam aplikasi.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {workspaces.map((ws) => {
              const Icon = ws.icon;
              return (
                <Link key={ws.href} href={ws.href} className="group block focus-visible:outline-none">
                  <Card
                    className={`h-full flex flex-col justify-between bg-white border border-slate-200 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md group-focus-visible:ring-2 group-focus-visible:ring-blue-700 ${ws.hoverBorder}`}
                  >
                    <CardHeader className="pb-3">
                      <div
                        className={`mb-4 flex h-11 w-11 items-center justify-center rounded-lg border ${ws.iconBg}`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <CardTitle className="text-lg font-bold text-slate-900">
                        {ws.title}
                      </CardTitle>
                      <CardDescription className="text-xs font-medium text-slate-500">
                        {ws.subtitle}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="text-xs leading-relaxed text-slate-600 flex-1">
                      {ws.description}
                    </CardContent>
                    <CardFooter className="pt-3 border-t border-slate-100">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold ${ws.ctaColor}`}
                      >
                        <span>Buka Ruang Kerja</span>
                        <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-1" />
                      </span>
                    </CardFooter>
                  </Card>
                </Link>
              );
            })}
          </div>
        </div>
      </main>
    </div>
  );
}
