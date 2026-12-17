'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createFasilitator, updateFasilitatorProfile } from '@/app/actions/rab'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useModal } from '@/components/modal-provider';
import { uploadFileClient } from '@/lib/upload-client';

const PANGKAT_GOLONGAN = [
  'I/a (Juru Muda)', 'I/b (Juru Muda Tingkat I)', 'I/c (Juru)', 'I/d (Juru Tingkat I)',
  'II/a (Pengatur Muda)', 'II/b (Pengatur Muda Tingkat I)', 'II/c (Pengatur)', 'II/d (Pengatur Tingkat I)',
  'III/a (Penata Muda)', 'III/b (Penata Muda Tingkat I)', 'III/c (Penata)', 'III/d (Penata Tingkat I)',
  'IV/a (Pembina)', 'IV/b (Pembina Tingkat I)', 'IV/c (Pembina Utama Muda)', 'IV/d (Pembina Utama Madya)', 'IV/e (Pembina Utama)'
]

export function FasilitatorForm({ initialData }: { initialData?: any }) {
  const { confirm, alert } = useModal();

  const [loading, setLoading] = useState(false)
  const router = useRouter()
  
  const [nip, setNip] = useState(initialData?.nipNuptk || '')
  const [ktpUrl, setKtpUrl] = useState(initialData?.ktpUrl || '')
  const [uploadingKtp, setUploadingKtp] = useState(false)
  const [pasFotoUrl, setPasFotoUrl] = useState(initialData?.pasFotoUrl || '')
  const [uploadingPasFoto, setUploadingPasFoto] = useState(false)
  const [ttdUrl, setTtdUrl] = useState(initialData?.ttdUrl || '')
  const [uploadingTtd, setUploadingTtd] = useState(false)

  const [statusKepegawaian, setStatusKepegawaian] = useState(initialData?.statusKepegawaian || 'Non-ASN')

  useEffect(() => {
    if (nip && nip.length >= 8) {
      setStatusKepegawaian('ASN')
    } else if (!nip && initialData?.statusKepegawaian !== 'ASN') {
      setStatusKepegawaian('Non-ASN')
    }
  }, [nip])

  
  const handleKtpUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 20 * 1024 * 1024) {
      alert('Ukuran file maksimal 20 MB')
      return
    }
    setUploadingKtp(true)
    try {
      const url = await uploadFileClient(file, 'ktp')
      setKtpUrl(url)
    } catch (err: any) {
      await alert(err.message || 'Terjadi kesalahan saat unggah KTP')
    } finally {
      setUploadingKtp(false)
    }
  }

  const handlePasFotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      alert('Ukuran pas foto maksimal 5 MB')
      return
    }
    setUploadingPasFoto(true)
    try {
      const url = await uploadFileClient(file, 'pas-foto')
      setPasFotoUrl(url)
    } catch (err: any) {
      await alert(err.message || 'Terjadi kesalahan saat unggah pas foto')
    } finally {
      setUploadingPasFoto(false)
    }
  }

  const handleTtdUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      alert('Ukuran file tanda tangan maksimal 5 MB')
      return
    }
    setUploadingTtd(true)
    try {
      const url = await uploadFileClient(file, 'signatures')
      setTtdUrl(url)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Terjadi kesalahan saat unggah TTD'
      await alert(msg)
    } finally {
      setUploadingTtd(false)
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setLoading(true)
    const fd = new FormData(e.currentTarget)
    
    const payload = {
      namaLengkap: fd.get('namaLengkap'),
      jabatan: fd.get('jabatan'),
      instansi: fd.get('instansi'),
      nipNuptk: fd.get('nipNuptk'),
      nidn: fd.get('nidn'),
      pendidikan: fd.get('pendidikan'),
      klusterKeahlian: fd.get('klusterKeahlian'),
      mataPelajaran: fd.get('mataPelajaran'),
      kompetensi: fd.get('kompetensi'),
      sertifikasi: fd.get('sertifikasi'),
      alamat: fd.get('alamat'),
      propinsi: fd.get('propinsi'),
      kabKota: fd.get('kabKota'),
      kontak: fd.get('kontak'),
      email: fd.get('email'),
      bankName: fd.get('bankName'),
      bankAccount: fd.get('bankAccount'),
      namaRekening: fd.get('namaRekening'),
      nik: fd.get('nik'),
      npwp: fd.get('npwp'),
      npwpNik: fd.get('npwp') || fd.get('npwpNik') || fd.get('nik'),
      statusKepegawaian: fd.get('statusKepegawaian'),
      pangkatGolongan: fd.get('pangkatGolongan'),
      lokasiSNT: fd.get('lokasiSNT'),
      besaranTransport: fd.get('besaranTransport') ? parseFloat(fd.get('besaranTransport') as string) : 120000,
      jarakPPKm: fd.get('jarakPPKm') ? parseFloat(fd.get('jarakPPKm') as string) : 0,
      defaultJPIntra: fd.get('defaultJPIntra') ? parseInt(fd.get('defaultJPIntra') as string) : 8,
      defaultJPEkstra: fd.get('defaultJPEkstra') ? parseInt(fd.get('defaultJPEkstra') as string) : 4,
      jenisTugas: fd.get('jenisTugas') as string || 'INTRAKURIKULER',
      ktpUrl: ktpUrl,
      pasFotoUrl: pasFotoUrl || null,
      ttdUrl: ttdUrl || null,
    }

    try {
      if (initialData?.id) {
        await updateFasilitatorProfile(initialData.id, payload)
        await alert('Data berhasil diperbarui!')
        router.push('/fasilitator/' + initialData.id)
        router.refresh()
      } else {
        await createFasilitator(payload)
        await alert('Fasilitator baru berhasil ditambahkan!')
        router.push('/fasilitator')
        router.refresh()
      }
    } catch(err) {
      await alert('Gagal menyimpan data')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Nama Lengkap & Gelar *</Label>
            <Input name="namaLengkap" defaultValue={initialData?.namaLengkap || ''} required />
          </div>
          <div className="space-y-2">
            <Label>Jabatan / Peran</Label>
            <Input name="jabatan" defaultValue={initialData?.jabatan || ''} />
          </div>
          <div className="space-y-2">
            <Label>Instansi / Unit Kerja</Label>
            <Input name="instansi" defaultValue={initialData?.instansi || ''} />
          </div>
          <div className="space-y-2">
            <Label>NIP / NUPTK</Label>
            <Input name="nipNuptk" value={nip} onChange={(e) => setNip(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>Status Kepegawaian</Label>
            <select 
              name="statusKepegawaian" 
              value={statusKepegawaian} 
              onChange={(e) => setStatusKepegawaian(e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <option value="Non-ASN">Non-ASN</option>
              <option value="ASN">ASN</option>
              <option value="TNI/POLRI">TNI/POLRI</option>
              <option value="Lainnya">Lainnya</option>
            </select>
          </div>
          {statusKepegawaian === 'ASN' && (
            <div className="space-y-2 p-3 bg-blue-50 rounded-md border border-blue-100">
              <Label className="text-blue-900">Pangkat / Golongan ASN *</Label>
              <select 
                name="pangkatGolongan" 
                defaultValue={initialData?.pangkatGolongan || ''}
                required
                className="flex h-10 w-full rounded-md border border-input bg-white px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="">-- Pilih Pangkat/Golongan --</option>
                {PANGKAT_GOLONGAN.map(p => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
              </div>
            )}
            
            <div className="space-y-2">
              <Label>Lokasi SNT</Label>
              <select 
                name="lokasiSNT" 
                defaultValue={initialData?.lokasiSNT || ''}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="">-- Belum Ditentukan --</option>
                <option value="Jambi - Kab. Tanjung Jabung Timur">Jambi - Kab. Tanjung Jabung Timur</option>
                <option value="Jambi - Kab. Tebo">Jambi - Kab. Tebo</option>
                <option value="Sulawesi Tenggara - Kab. Buton Tengah">Sulawesi Tenggara - Kab. Buton Tengah</option>
                <option value="Nusa Tenggara Timur - Kab. Kupang">Nusa Tenggara Timur - Kab. Kupang</option>
                <option value="Sulawesi Utara - Kab. Minahasa Utara">Sulawesi Utara - Kab. Minahasa Utara</option>
                <option value="Maluku Utara - Kota Tidore Kepulauan">Maluku Utara - Kota Tidore Kepulauan</option>
              </select>
            </div>

            <div className="space-y-2">
              <Label>NIDN</Label>
            <Input name="nidn" defaultValue={initialData?.nidn || ''} />
          </div>
          <div className="space-y-2">
            <Label>Pendidikan Terakhir</Label>
            <Input name="pendidikan" defaultValue={initialData?.pendidikan || ''} />
          </div>
          <div className="space-y-2">
            <Label>Alamat / Domisili</Label>
            <Textarea name="alamat" defaultValue={initialData?.alamat || ''} />
            </div>
            <div className="grid grid-cols-2 gap-2 mt-4">
              <div className="space-y-2">
                <Label>Provinsi</Label>
                <Input name="propinsi" defaultValue={initialData?.propinsi || ''} />
              </div>
              <div className="space-y-2">
                <Label>Kabupaten / Kota</Label>
                <Input name="kabKota" defaultValue={initialData?.kabKota || ''} />
              </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Kluster Keahlian</Label>
            <Input name="klusterKeahlian" defaultValue={initialData?.klusterKeahlian || ''} />
          </div>
          <div className="space-y-2">
            <Label>Mata Pelajaran / Kuliah Diampu</Label>
            <Input name="mataPelajaran" defaultValue={initialData?.mataPelajaran || ''} />
          </div>
          <div className="space-y-2">
            <Label>Kompetensi Utama</Label>
            <Textarea name="kompetensi" defaultValue={initialData?.kompetensi || ''} />
          </div>
          <div className="space-y-2">
            <Label>Sertifikasi & Penghargaan</Label>
            <Textarea name="sertifikasi" defaultValue={initialData?.sertifikasi || ''} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-2">
              <Label>Kontak / HP</Label>
              <Input name="kontak" defaultValue={initialData?.kontak || ''} />
            </div>
            <div className="space-y-2">
              <Label>Email</Label>
              <Input name="email" type="email" defaultValue={initialData?.email || ''} />
            </div>
          </div>
          
          <div className="grid grid-cols-2 gap-4 mt-4 pt-4 border-t">
            <div className="space-y-2">
              <Label>Jarak Kedudukan ke Lokasi (PP) *</Label>
              <Input name="jarakPPKm" type="number" step="0.1" min="0" defaultValue={initialData?.jarakPPKm ?? 0} required />
              <p className="text-xs text-slate-500">Jarak tempuh Pulang-Pergi (km). Dipakai untuk rumus transport.</p>
            </div>
            
            <div className="space-y-2">
              <Label>Besaran Transport Darat (Rp) *</Label>
            <Input name="besaranTransport" type="number" defaultValue={initialData?.besaranTransport ?? 120000} required />
            <p className="text-xs text-slate-500">Batas maksimal mingguan / Plafon (tanpa bukti & hasil rumus).</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 mt-4">
            <div className="space-y-2">
              <Label>Default JP (Intra)</Label>
              <Input name="defaultJPIntra" type="number" defaultValue={initialData?.defaultJPIntra ?? 8} required />
            </div>
            <div className="space-y-2">
              <Label>Default JP (Ekstra)</Label>
              <Input name="defaultJPEkstra" type="number" defaultValue={initialData?.defaultJPEkstra ?? 4} required />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Jenis Tugas / Mengajar</Label>
            <select name="jenisTugas" defaultValue={initialData?.jenisTugas || 'INTRAKURIKULER'} className="flex h-10 w-full items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-2 text-sm ring-offset-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-950 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50">
              <option value="INTRAKURIKULER">Hanya Intrakurikuler</option>
              <option value="EKSTRAKURIKULER">Hanya Ekstrakurikuler</option>
              <option value="KEDUANYA">Keduanya (Intra & Ekstra)</option>
            </select>
          </div>
          
          <div className="bg-slate-50 p-4 rounded-md border space-y-4">
            <h3 className="font-semibold text-sm">Data Keuangan &amp; Identitas Pajak</h3>
            <div className="space-y-2">
              <Label>Bank</Label>
              <Input name="bankName" defaultValue={initialData?.bankName || ''} placeholder="BCA / Mandiri / BNI" />
            </div>
            <div className="space-y-2">
              <Label>Nomor Rekening</Label>
              <Input name="bankAccount" defaultValue={initialData?.bankAccount || ''} />
            </div>
            <div className="space-y-2">
              <Label>Nama Sesuai Rekening</Label>
              <Input name="namaRekening" defaultValue={initialData?.namaRekening || ''} placeholder="Nama pemilik rekening bank" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>NIK (16 Digit KTP)</Label>
                <Input name="nik" defaultValue={initialData?.nik || ''} placeholder="16 digit NIK" />
              </div>
              <div className="space-y-2">
                <Label>NPWP</Label>
                <Input name="npwp" defaultValue={initialData?.npwp || initialData?.npwpNik || ''} placeholder="15 atau 16 digit NPWP" />
              </div>
            </div>
          </div>
        </div>
      </div>

      
          <div className="space-y-2 md:col-span-2 border p-4 rounded-md bg-slate-50 mt-4">
            <Label>Dokumen KTP</Label>
            <p className="text-xs text-slate-500 mb-2">Unggah file foto KTP (Maks 10MB)</p>
            {ktpUrl ? (
              <div className="flex flex-col gap-2">
                <a href={ktpUrl} target="_blank" rel="noreferrer" data-preview-title="Dokumen KTP Fasilitator" className="text-blue-600 hover:underline text-sm font-medium">
                  Lihat KTP Tersimpan
                </a>
                <Button 
                  type="button" 
                  variant="outline" 
                  size="sm" 
                  className="w-max"
                  onClick={() => setKtpUrl('')}
                >
                  Ganti Foto
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Input type="file" accept="image/*,application/pdf" disabled={uploadingKtp} onChange={handleKtpUpload} className="max-w-xs" />
                {uploadingKtp && <span className="text-sm text-slate-500">Mengunggah...</span>}
              </div>
            )}
          </div>

          <div className="space-y-2 md:col-span-2 border p-4 rounded-md bg-slate-50 mt-4">
            <Label>Pas Foto Formal</Label>
            <p className="text-xs text-slate-500 mb-2">Unggah pas foto terbaru (JPG/PNG/WEBP, Maks 5MB)</p>
            {pasFotoUrl ? (
              <div className="flex flex-wrap items-center gap-4">
                <div className="h-24 w-18 overflow-hidden rounded border border-slate-200 bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={pasFotoUrl}
                    alt="Pas Foto Fasilitator"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <a href={pasFotoUrl} target="_blank" rel="noreferrer" data-preview-title="Pas Foto Fasilitator" className="text-blue-600 hover:underline text-sm font-medium">
                    Lihat Pas Foto Tersimpan
                  </a>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-max"
                    onClick={() => setPasFotoUrl('')}
                  >
                    Ganti Pas Foto
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingPasFoto} onChange={handlePasFotoUpload} className="max-w-xs" />
                {uploadingPasFoto && <span className="text-sm text-slate-500">Mengunggah pas foto...</span>}
              </div>
            )}
          </div>

          <div className="space-y-2 md:col-span-2 border p-4 rounded-md bg-teal-50/40 border-teal-200 mt-4">
            <Label>Tanda Tangan Digital (TTD Fasilitator)</Label>
            <p className="text-xs text-slate-600 mb-2">
              Unggah gambar TTD berlatar transparan (PNG direkomendasikan, maks 5MB). Otomatis digunakan saat cetak Kwitansi &amp; Tanda Terima Pos A.4 serta Pos B.3b.
            </p>
            {ttdUrl ? (
              <div className="flex flex-wrap items-center gap-4">
                <div className="bg-white border border-slate-200 rounded-md p-2 flex items-center justify-center min-w-[140px] h-[72px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={ttdUrl}
                    alt="Pratinjau TTD Fasilitator"
                    className="max-h-[58px] max-w-[180px] object-contain"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex items-center px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold cursor-pointer">
                    {uploadingTtd ? 'Mengunggah...' : 'Ganti TTD'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={uploadingTtd}
                      onChange={handleTtdUpload}
                      className="hidden"
                    />
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-rose-700 border-rose-200 hover:bg-rose-50"
                    onClick={() => setTtdUrl('')}
                  >
                    Hapus TTD
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={uploadingTtd}
                  onChange={handleTtdUpload}
                  className="max-w-xs bg-white"
                />
                {uploadingTtd && <span className="text-sm text-slate-500">Mengunggah TTD...</span>}
              </div>
            )}
          </div>

      <div className="flex justify-end gap-2 pt-4 border-t mt-4">
        <Button type="button" variant="outline" onClick={() => router.back()}>Batal</Button>
        <Button type="submit" disabled={loading}>{loading ? 'Menyimpan...' : 'Simpan Data'}</Button>
      </div>
    </form>
  )
}
