'use client'

import { useState } from 'react'
import { Eye, EyeOff, AlertCircle, Building2, Presentation, Layers, ShieldCheck } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { signIn } from 'next-auth/react'
import { FullPageLoading } from '@/components/ui/LoadingSpinner'
import { Button } from '@/components/ui/button'

export default function LoginPage() {
  const router = useRouter()
  const [showPassword, setShowPassword] = useState(false)
  const [formData, setFormData] = useState({
    email: '',
    password: '',
  })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [isSuccess, setIsSuccess] = useState(false)

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    try {
      const result = await signIn('credentials', {
        email: formData.email,
        password: formData.password,
        redirect: false,
      })

      if (result?.error) {
        setError('Email atau kata sandi tidak sesuai. Periksa kembali kredensial Anda.')
        setLoading(false)
      } else {
        setIsSuccess(true)
        router.push('/')
        router.refresh()
      }
    } catch {
      setError('Terjadi kendala saat menghubungkan ke server. Silakan coba kembali.')
      setLoading(false)
    }
  }

  if (isSuccess) {
    return <FullPageLoading />
  }

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-slate-50">
      {/* Left Panel - Product Identity Showcase */}
      <div className="hidden lg:flex lg:col-span-5 xl:col-span-6 flex-col justify-between bg-slate-900 text-slate-100 p-10 xl:p-14 border-r border-slate-800">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white p-1.5 shadow-xs">
            <img
              src="/login-logo.png"
              alt="Logo PT. JT Robotic Explorer"
              className="h-full w-full object-contain"
            />
          </div>
          <div>
            <p className="text-sm font-semibold tracking-tight text-white">PT. JT Robotic Explorer</p>
            <p className="text-xs text-slate-400">JTR Explorer Finance Suite</p>
          </div>
        </div>

        <div className="space-y-8 max-w-lg">
          <div className="space-y-3">
            <h2 className="text-3xl xl:text-4xl font-bold tracking-tight text-white leading-tight">
              Kendali Akuntansi, RAB, dan Arus Kas dalam Satu Sistem.
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Kelola pembukuan perusahaan, realisasi anggaran proyek lapangan, dan laporan keuangan bulanan secara akurat dan teraudit.
            </p>
          </div>

          <div className="space-y-3 pt-2">
            <div className="flex items-start gap-3.5 rounded-lg border border-slate-800 bg-slate-800/40 p-4">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-blue-600/20 text-blue-400">
                <Building2 className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">APKA Induk</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Jurnal umum, buku besar, neraca, laba rugi, piutang, hutang, pajak, dan inventori.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 rounded-lg border border-slate-800 bg-slate-800/40 p-4">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-emerald-600/20 text-emerald-400">
                <Presentation className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">KKA SNT 2026</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Monitoring serapan RAB, verifikasi honorarium dan transport fasilitator, serta pelaporan SPJ.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 rounded-lg border border-slate-800 bg-slate-800/40 p-4">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-teal-600/20 text-teal-400">
                <Layers className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Cashflow 3 Proyek</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Pemantauan arus kas dan margin proyek Bina Insani, ASMI, dan IYRC secara real-time.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="h-4 w-4 text-slate-400" />
          <span>Akses terbatas untuk personel resmi PT. JT Robotic Explorer</span>
        </div>
      </div>

      {/* Right Panel - Form Section */}
      <div className="lg:col-span-7 xl:col-span-6 flex flex-col items-center justify-center p-6 sm:p-10 bg-white">
        <div className="w-full max-w-md space-y-8">
          <div className="space-y-2 text-center lg:text-left">
            <div className="flex justify-center lg:hidden mb-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-slate-200 bg-white p-2 shadow-xs">
                <img
                  src="/login-logo.png"
                  alt="Logo PT. JT Robotic Explorer"
                  className="h-full w-full object-contain"
                />
              </div>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Masuk ke Akun Anda
            </h1>
            <p className="text-sm text-slate-500">
              Gunakan email dan kata sandi resmi untuk membuka ruang kerja keuangan.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-md border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{error}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="email" className="block text-sm font-medium text-slate-700">
                Alamat Email
              </label>
              <input
                id="email"
                type="email"
                name="email"
                autoComplete="email"
                value={formData.email}
                onChange={handleInputChange}
                placeholder="nama@perusahaan.co.id"
                className="w-full h-11 rounded-md border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="password" className="block text-sm font-medium text-slate-700">
                Kata Sandi
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  value={formData.password}
                  onChange={handleInputChange}
                  placeholder="Masukkan kata sandi"
                  className="w-full h-11 rounded-md border border-slate-300 bg-white px-3.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="w-full h-11 text-sm font-semibold"
            >
              {loading ? 'Memproses...' : 'Masuk ke Sistem'}
            </Button>
          </form>

          <p className="text-center text-xs text-slate-400 pt-2">
            Hubungi administrator sistem jika Anda mengalami kendala akses akun.
          </p>
        </div>
      </div>
    </div>
  )
}
