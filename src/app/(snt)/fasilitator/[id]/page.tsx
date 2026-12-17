export const dynamic = 'force-dynamic';
import { getFasilitatorDetail } from '@/app/actions/rab'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { formatCurrency } from '@/lib/format'
import { BankForm } from './bank-form'
import { ResetPasswordButton } from './reset-button'
import Link from 'next/link'

export default async function FasilitatorDetailPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const f = await getFasilitatorDetail(params.id)

  if (!f) return <div className="p-8">Fasilitator tidak ditemukan.</div>

  const totalHonor = f.expenses
    .filter(e => e.status === 'APPROVED')
    .reduce((sum, e) => sum + e.amount, 0)

  return (
    <div className="p-8 space-y-6 max-w-5xl mx-auto">
      <Link href="/fasilitator" className="text-blue-600 hover:underline mb-4 inline-block">&larr; Kembali ke Daftar Fasilitator</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight">Profil Fasilitator</h1>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/fasilitator/${f.id}/dokumen`}
            className="inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors bg-[#0F2942] text-white hover:bg-[#173B5E] h-10 py-2 px-4"
          >
            SPK &amp; Pakta Integritas
          </Link>
          <Link
            href={`/fasilitator/${f.id}/edit`}
            className="inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors border border-slate-200 bg-white hover:bg-slate-100 hover:text-slate-900 h-10 py-2 px-4"
          >
            Edit Profil
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Data Akademik &amp; Profil</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-4 text-sm">
              <div className="col-span-2 flex flex-wrap items-center gap-4 pb-2 border-b">
                {f.pasFotoUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={f.pasFotoUrl}
                    alt={`Pas Foto ${f.namaLengkap}`}
                    className="h-24 w-20 rounded border border-slate-200 object-cover shrink-0"
                  />
                )}
                <div>
                  <span className="text-slate-500 block">Nama Lengkap</span>
                  <span className="font-medium text-lg">{f.namaLengkap}</span>
                  <div className="text-xs text-slate-600 mt-1 space-x-3 tabular-nums">
                    <span>NIK: {f.nik || '-'}</span>
                    <span>NPWP: {f.npwp || f.npwpNik || '-'}</span>
                  </div>
                </div>
              </div>
              <div>
                <span className="text-slate-500 block">NIP / NUPTK</span>
                <span className="font-medium">{f.nipNuptk || '-'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Status Kepegawaian</span>
                <span className="font-medium">
                  {f.statusKepegawaian || 'Non-ASN'}
                  {f.statusKepegawaian === 'ASN' && f.pangkatGolongan && ` (${f.pangkatGolongan})`}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Instansi</span>
                <span className="font-medium">{f.instansi || '-'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Jabatan Akademik / Fungsional</span>
                <span className="font-medium">{f.jabatan || '-'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">NIDN</span>
                <span className="font-medium">{f.nidn || '-'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Pendidikan</span>
                <span className="font-medium">{f.pendidikan || '-'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">No. WhatsApp / Kontak</span>
                <span className="font-medium">{f.kontak || '-'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Email</span>
                <span className="font-medium">{f.email || '-'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Sertifikasi</span>
                <span className="font-medium">{f.sertifikasi || '-'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Mata Pelajaran</span>
                <span className="font-medium">{f.mataPelajaran || '-'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Lokasi SNT</span>
                <span className="font-medium">{f.lokasiSNT || '-'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Berkas Identitas</span>
                <div className="flex flex-wrap gap-3 mt-1">
                  {f.ktpUrl ? (
                    <a href={f.ktpUrl} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline font-medium">
                      Lihat KTP
                    </a>
                  ) : (
                    <span className="text-slate-400">KTP belum ada</span>
                  )}
                  {f.pasFotoUrl ? (
                    <a href={f.pasFotoUrl} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline font-medium">
                      Lihat Pas Foto
                    </a>
                  ) : (
                    <span className="text-slate-400">Pas foto belum ada</span>
                  )}
                </div>
              </div>

              <div className="col-span-2 border-t pt-4 mt-2">
                <span className="text-slate-500 block">Alamat / Wilayah</span>
                <p className="font-medium mt-1">{f.alamat || '-'}</p>
                <p className="text-slate-600 text-xs mt-1">
                  {f.kabKota || ''} {f.propinsi ? `- ${f.propinsi}` : ''}
                </p>
              </div>

              <div className="col-span-2 border-t pt-4">
                <span className="text-slate-500 block">Bidang Keahlian / Kompetensi</span>
                <p className="font-medium mt-1">{f.klusterKeahlian || '-'}</p>
                <p className="text-slate-600 text-sm mt-1">{f.kompetensi || '-'}</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Riwayat Laporan Mingguan</CardTitle>
            </CardHeader>
            <CardContent>
              {f.laporan && f.laporan.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left border-collapse">
                    <thead className="bg-slate-50 border-b">
                      <tr>
                        <th className="py-2 px-3">Tanggal</th>
                        <th className="py-2 px-3">Topik / Kegiatan</th>
                        <th className="py-2 px-3 text-center">Tingkat</th>
                        <th className="py-2 px-3 text-center">Peserta</th>
                        <th className="py-2 px-3 text-center">JP</th>
                        <th className="py-2 px-3 text-right">Transport</th>
                        <th className="py-2 px-3 text-center">Lampiran</th>
                      </tr>
                    </thead>
                    <tbody>
                      {f.laporan.map((lap: any) => (
                        <tr key={lap.id} className="border-b">
                          <td className="py-2 px-3 whitespace-nowrap">{new Date(lap.date).toLocaleDateString('id-ID')}</td>
                          <td className="py-2 px-3">
                            {lap.topic}
                            <div className="text-xs text-slate-500">{lap.jenisKegiatan}</div>
                          </td>
                          <td className="py-2 px-3 text-center">{lap.tingkatSekolah}</td>
                          <td className="py-2 px-3 text-center">{lap.attendance}</td>
                          <td className="py-2 px-3 text-center font-medium">{lap.jumlahJP}</td>
                          <td className="py-2 px-3 text-right">
                            {lap.biayaTransport > 0 ? (
                              <>
                                <div>{formatCurrency(lap.biayaTransport)}</div>
                                <div className={`text-[10px] font-bold ${lap.statusTransport === 'PAID' ? 'text-emerald-600' : 'text-amber-600'}`}>
                                  {lap.statusTransport === 'PAID' ? 'LUNAS' : 'PENDING'}
                                </div>
                              </>
                            ) : '-'}
                          </td>
                          <td className="py-2 px-3 text-center">
                            <div className="flex flex-col gap-1 items-center">
                              {lap.foto1 ? <a href={lap.foto1} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline text-xs">Foto 1</a> : '-'}
                              {lap.foto2 && <a href={lap.foto2} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline text-xs">Foto 2</a>}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-slate-500">Belum ada laporan mingguan.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Riwayat Pembayaran Honorarium</CardTitle>
            </CardHeader>
            <CardContent>
              {f.expenses.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="py-2 px-3">Tanggal</th>
                        <th className="py-2 px-3">Item RAB</th>
                        <th className="py-2 px-3">Deskripsi</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-3">Jumlah</th>
                      </tr>
                    </thead>
                    <tbody>
                      {f.expenses.map(exp => (
                        <tr key={exp.id} className="border-b">
                          <td className="py-2 px-3">{new Date(exp.date).toLocaleDateString('id-ID')}</td>
                          <td className="py-2 px-3">{exp.rabItem.name}</td>
                          <td className="py-2 px-3">{exp.description}</td>
                          <td className="py-2 px-3">
                            <Badge variant={exp.status === 'APPROVED' ? 'default' : exp.status === 'REJECTED' ? 'destructive' : 'secondary'}>{exp.status}</Badge>
                          </td>
                          <td className="py-2 px-3 font-medium text-right">{formatCurrency(exp.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-50 font-bold border-t-2 border-slate-200">
                      <tr>
                        <td colSpan={4} className="py-3 px-3 text-right">TOTAL HONOR CAIR:</td>
                        <td className="py-3 px-3 text-right text-emerald-600">{formatCurrency(totalHonor)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              ) : (
                <p className="text-slate-500">Belum ada riwayat honorarium.</p>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Data Keuangan</CardTitle>
            </CardHeader>
            <CardContent>
              <BankForm fasilitator={f} />
            </CardContent>
          </Card>

          {f.userId && (
            <Card>
              <CardContent className="pt-6">
                <ResetPasswordButton userId={f.userId} />
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
