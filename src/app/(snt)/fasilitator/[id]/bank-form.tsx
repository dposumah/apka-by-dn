'use client'

import { useState } from 'react'
import { updateFasilitatorBank } from '@/app/actions/rab'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useModal } from '@/components/modal-provider'

export function BankForm({ fasilitator }: { fasilitator: any }) {
  const { alert } = useModal()

  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setLoading(true)
    const fd = new FormData(e.currentTarget)
    const nik = String(fd.get('nik') || '').trim()
    const npwp = String(fd.get('npwp') || '').trim()
    const namaRekening = String(fd.get('namaRekening') || '').trim()
    try {
      await updateFasilitatorBank(
        fasilitator.id,
        String(fd.get('bankName') || ''),
        String(fd.get('bankAccount') || ''),
        npwp || nik,
        { namaRekening, nik, npwp }
      )
      await alert('Data keuangan berhasil diperbarui!')
    } catch {
      await alert('Gagal mengupdate')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label>Nama Bank</Label>
        <Input name="bankName" defaultValue={fasilitator.bankName || ''} placeholder="Contoh: BNI, Mandiri, BCA..." required />
      </div>
      <div className="space-y-2">
        <Label>Nomor Rekening</Label>
        <Input name="bankAccount" defaultValue={fasilitator.bankAccount || ''} placeholder="Nomor rekening valid" required />
      </div>
      <div className="space-y-2">
        <Label>Nama Sesuai Rekening</Label>
        <Input name="namaRekening" defaultValue={fasilitator.namaRekening || ''} placeholder="Nama pemilik buku rekening" />
      </div>
      <div className="space-y-2">
        <Label>NIK (16 Digit KTP)</Label>
        <Input name="nik" defaultValue={fasilitator.nik || ''} placeholder="16 digit NIK" />
      </div>
      <div className="space-y-2">
        <Label>NPWP</Label>
        <Input name="npwp" defaultValue={fasilitator.npwp || fasilitator.npwpNik || ''} placeholder="Masukkan NPWP" required />
      </div>
      <Button type="submit" disabled={loading}>{loading ? 'Menyimpan...' : 'Simpan Data Keuangan'}</Button>
    </form>
  )
}
