export const dynamic = 'force-dynamic';
import { getFasilitators } from '@/app/actions/rab'
import { ToggleStatusButton } from './toggle-status-button'
import { ExportExcelButton } from './export-excel-button'
import { CopyIntakeLinkButton } from './copy-intake-link-button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import Link from 'next/link'

export default async function FasilitatorPage() {
  const fasilitators = await getFasilitators()

  return (
    <div className="p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">Master Data Fasilitator</h1>
        <div className="flex gap-2 flex-wrap">
          <CopyIntakeLinkButton />
          <ExportExcelButton data={fasilitators} />
          <Link href="/fasilitator/transport" className="inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 h-10 py-2 px-4">
            Rekap Transport
          </Link>
          <Link href="/fasilitator/new" className="inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors bg-blue-600 text-white hover:bg-blue-700 h-10 py-2 px-4">
            + Tambah Fasilitator
          </Link>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Daftar Fasilitator Terdaftar ({fasilitators.length} orang)</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="text-xs uppercase bg-slate-50 border-b">
                <tr>
                  <th className="px-4 py-3">Nama Lengkap</th>
                  <th className="px-4 py-3">Lokasi SNT</th>
                  <th className="px-4 py-3">Alamat / Wilayah</th>
                  <th className="px-4 py-3">Email &amp; WhatsApp</th>
                  <th className="px-4 py-3">Rekening Bank</th>
                  <th className="px-4 py-3">Akses Login</th>
                  <th className="px-4 py-3">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {fasilitators.map(f => (
                  <tr key={f.id} className="border-b hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3 font-medium text-blue-700">
                      <div className="flex items-center gap-2.5">
                        {f.pasFotoUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={f.pasFotoUrl}
                            alt={f.namaLengkap}
                            className="h-9 w-7 rounded object-cover border border-slate-200 shrink-0"
                          />
                        )}
                        <div>
                          <div>{f.namaLengkap}</div>
                          {f.nik && (
                            <div className="text-xs text-slate-500 font-normal tabular-nums mt-0.5">
                              NIK {f.nik}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {f.lokasiSNT ? (
                        <>
                          <div className="font-medium text-slate-800">{f.lokasiSNT.split(' - ')[0]}</div>
                          {f.lokasiSNT.split(' - ')[1] && (
                            <div className="text-xs text-slate-500 mt-0.5 leading-tight">
                              {f.lokasiSNT.split(' - ')[1]}
                            </div>
                          )}
                        </>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="px-4 py-3 max-w-[200px] truncate text-slate-600" title={f.alamat || ''}>
                      {f.kabKota || f.propinsi ? `${f.kabKota || ''} ${f.propinsi ? '(' + f.propinsi + ')' : ''}` : (f.alamat || '-')}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <div>{f.email || '-'}</div>
                      {f.kontak && (
                        <div className="text-xs text-slate-500 tabular-nums mt-0.5">{f.kontak}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {f.bankAccount ? (
                        <div>
                          <span className="text-emerald-600 font-medium">{f.bankName} - {f.bankAccount}</span>
                          {f.namaRekening && (
                            <div className="text-xs text-slate-500 mt-0.5">a.n. {f.namaRekening}</div>
                          )}
                        </div>
                      ) : (
                        <span className="text-rose-500 text-xs italic">Belum diset</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <ToggleStatusButton id={f.id} isActive={f.isActive} />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex flex-col gap-1">
                        <Link href={`/fasilitator/${f.id}`} className="text-sm font-medium text-blue-600 hover:underline">
                          Lihat Profil &rarr;
                        </Link>
                        <Link href={`/fasilitator/${f.id}/dokumen`} className="text-xs font-medium text-emerald-700 hover:underline">
                          SPK &amp; Pakta &rarr;
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {fasilitators.length === 0 && (
              <p className="p-4 text-center text-slate-500">Belum ada data Fasilitator. Harap jalankan script seed.</p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
