'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Printer,
  Upload,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatCurrency, MONTHS_ID } from '@/lib/format';
import type { ParsedExcelResult } from '@/lib/re-excel-parser';

interface ImportExportTabProps {
  onImportCommitted: () => Promise<void>;
  onExportExcel: () => void;
  onPrintPdf: () => void;
  canEdit: boolean;
}

export function ImportExportTab({
  onImportCommitted,
  onExportExcel,
  onPrintPdf,
  canEdit,
}: ImportExportTabProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<(ParsedExcelResult & { fileName: string }) | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleFileChange = async (file: File | null) => {
    setSelectedFile(file);
    setPreview(null);
    setError(null);
    setSuccessMsg(null);
    if (!file) return;

    setLoadingPreview(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('mode', 'preview');
      const res = await fetch('/api/re-projection/import', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Gagal membaca file Excel');
      } else {
        setPreview(data);
      }
    } catch {
      setError('Tidak dapat terhubung ke layanan impor Excel.');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleCommit = async () => {
    if (!selectedFile) return;
    setCommitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      fd.append('mode', 'commit');
      const res = await fetch('/api/re-projection/import', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Gagal menyimpan data impor.');
      } else {
        setSuccessMsg(
          `Berhasil memperbarui ${data.updatedMonths?.length || 0} bulan untuk tahun ${data.year} dari ${data.fileName}.`
        );
        setPreview(null);
        setSelectedFile(null);
        await onImportCommitted();
      }
    } catch {
      setError('Gagal menyimpan data impor ke database.');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Excel Import (8 cols) */}
      <Card className="lg:col-span-8 bg-white border-slate-200">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Upload className="h-4 w-4 text-blue-700" />
            Impor File Excel Format Robotic Explorer (.xlsx / .xls)
          </CardTitle>
          <CardDescription className="text-xs text-slate-500">
            Mendukung file Pendapatan (sheet PENDAPATAN JAN-JUNI atau AUG-DES) maupun Gaji Bulanan (sheet SALARY JAN-JULI atau yg ditransfer), termasuk deteksi anomali formula otomatis.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!canEdit ? (
            <p className="text-xs text-slate-500">
              Akun Anda memiliki akses baca saja. Hubungi Admin atau Akuntan untuk mengimpor data baru.
            </p>
          ) : (
            <>
              <label className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50/70 p-6 text-center cursor-pointer hover:border-blue-500 hover:bg-blue-50/30 transition-colors">
                <FileSpreadsheet className="h-8 w-8 text-blue-700 mb-2" />
                <span className="text-sm font-semibold text-slate-800">
                  {selectedFile ? selectedFile.name : 'Pilih file Excel (.xlsx atau .xls)'}
                </span>
                <span className="text-xs text-slate-500 mt-1">
                  Contoh: Perhitungan Salary Staff RE Per 31 Desember 2026.xls
                </span>
                <input
                  type="file"
                  accept=".xlsx,.xls"
                  className="hidden"
                  onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                />
              </label>

              {loadingPreview && (
                <div className="flex items-center gap-2 text-xs text-blue-700">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Memeriksa struktur sheet dan audit formula...</span>
                </div>
              )}

              {error && (
                <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {successMsg && (
                <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{successMsg}</span>
                </div>
              )}

              {preview && (
                <div className="space-y-3 pt-2 border-t border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="bg-blue-50 text-blue-800 border-blue-200">
                        {preview.detectedType}
                      </Badge>
                      <span className="text-xs text-slate-600">
                        Tahun terdeteksi: <strong className="text-slate-900">{preview.year}</strong> (
                        {preview.patches.length} bulan)
                      </span>
                    </div>
                    <Button size="sm" onClick={handleCommit} disabled={committing}>
                      {committing && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />}
                      Terapkan ke Database APKA
                    </Button>
                  </div>

                  {preview.warnings.length > 0 && (
                    <div className="rounded-md border border-amber-200 bg-amber-50/70 p-3 space-y-1.5">
                      <p className="text-xs font-semibold text-amber-950 flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Peringatan Audit Formula ({preview.warnings.length})
                      </p>
                      {preview.warnings.map((w, idx) => (
                        <p key={idx} className="text-xs text-amber-900">
                          {w.message}
                        </p>
                      ))}
                    </div>
                  )}

                  <div className="overflow-x-auto rounded-md border border-slate-200">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-slate-50">
                          <TableHead className="text-xs">Bulan</TableHead>
                          <TableHead className="text-xs text-right">Pendapatan</TableHead>
                          <TableHead className="text-xs text-right">Gaji Pengajar</TableHead>
                          <TableHead className="text-xs text-right">Mgmt/Driver/ART</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {preview.patches.map((p) => {
                          const rev =
                            (p.ekskulYhb ?? 0) +
                            (p.ekskulReguler ?? 0) +
                            (p.markas ?? 0) +
                            (p.holiday ?? 0) +
                            (p.lainnya ?? 0);
                          const teach =
                            (p.salaryCoreTeaching ?? 0) +
                            (p.salaryFreelance ?? 0) +
                            (p.salaryPkl ?? 0);
                          const nonTeach = p.salaryNonTeaching ?? 0;
                          return (
                            <TableRow key={p.month}>
                              <TableCell className="text-xs font-medium">
                                {MONTHS_ID[p.month - 1]} {p.year}
                              </TableCell>
                              <TableCell className="text-xs text-right tabular-nums">
                                {rev > 0 ? formatCurrency(rev) : '-'}
                              </TableCell>
                              <TableCell className="text-xs text-right tabular-nums">
                                {teach > 0 ? formatCurrency(teach) : '-'}
                              </TableCell>
                              <TableCell className="text-xs text-right tabular-nums">
                                {nonTeach > 0 ? formatCurrency(nonTeach) : '-'}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Right: Export & Print (4 cols) */}
      <Card className="lg:col-span-4 bg-white border-slate-200 h-fit">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Download className="h-4 w-4 text-emerald-700" />
            Ekspor & Cetak Laporan
          </CardTitle>
          <CardDescription className="text-xs text-slate-500">
            Unduh workbook Excel 3 sheet (Audit 2026, Proyeksi 2027, Perbandingan Skenario) atau cetak PDF ringkasan rapat manajemen.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button className="w-full justify-start" onClick={onExportExcel}>
            <FileSpreadsheet className="h-4 w-4 mr-2" />
            Unduh Workbook Excel (.xlsx)
          </Button>
          <Button variant="outline" className="w-full justify-start" onClick={onPrintPdf}>
            <Printer className="h-4 w-4 mr-2" />
            Cetak / Simpan PDF
          </Button>
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 space-y-1">
            <p className="font-semibold text-slate-800">Isi Workbook Ekspor</p>
            <p>1. Realisasi & Audit Bulanan 2026</p>
            <p>2. Proyeksi Arus Kas 12 Bulan 2027</p>
            <p>3. Perbandingan Skenario Target Murid</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
