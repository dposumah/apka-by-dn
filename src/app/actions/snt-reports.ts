"use server";

import { revalidatePath } from "next/cache";
import { GoogleGenAI } from "@google/genai";
import prisma from "@/lib/prisma";
import {
  CASHFLOW_READ_ROLES,
  SNT_MANAGE_ROLES,
  checkAuth,
} from "@/lib/auth-check";
import { normalizeReceiptUrlList } from "@/lib/expense-receipts";
import {
  buildPersonnelSlipRegisterEntry,
  DocumentRegisterEntry,
  KWITANSI_BOOKING_END_KEY,
  KWITANSI_BOOKING_START_KEY,
  normalizeEntityCode,
  planChronologicalKwitansiRenumber,
  resolveEntityCodeFromOwner,
  resolveOwnerNameFromEntity,
  SLIP_HONORARIUM_END_KEY,
  SLIP_HONORARIUM_START_KEY,
  SntDocKind,
  SntEntityCode,
  suggestEntityCodeForRabCode,
} from "@/lib/snt-doc-numbering";
import {
  allocateNextSntDocNumber,
  getKwitansiBookingRange,
  getKwitansiBookingRangeUsage,
  getSlipHonorariumRangeUsage,
} from "@/lib/snt-doc-numbering-server";
import {
  getDefaultSntReportProfile,
  resolveSntReportProfile,
  SntReportProfile,
} from "@/lib/snt-report-templates";
import type { KwitansiTaxConfig } from "@/lib/snt-brand-kop";
import {
  buildSwakelolaTaxEntryFromKwitansi,
  mergeSwakelolaConfig,
  SwakelolaTaxEntry,
} from "@/lib/snt-swakelola-reports";

function revalidateSntReportPaths() {
  revalidatePath("/laporan-paket");
  revalidatePath("/pelaporan-swakelola");
  revalidatePath("/buku-register");
  revalidatePath("/laporan-pengeluaran");
  revalidatePath("/pengeluaran");
  revalidatePath("/dashboard-rab");
}

async function upsertSwakelolaTaxesForExpenses(
  updates: Record<string, SwakelolaTaxEntry | null>,
  userId?: string | null
): Promise<number> {
  const keys = Object.keys(updates);
  if (keys.length === 0) return 0;

  const existingDraft = await prisma.sntReportDraft.findUnique({
    where: {
      templateCode_periodKey: {
        templateCode: "SWAKELOLA_PELAPORAN_CONFIG",
        periodKey: "DEFAULT",
      },
    },
  });

  const merged = mergeSwakelolaConfig(existingDraft?.content);
  const nextTaxMap: Record<string, SwakelolaTaxEntry> = { ...merged.taxByExpenseId };
  let touched = 0;

  for (const expId of keys) {
    const incoming = updates[expId];
    if (incoming === null) {
      if (expId in nextTaxMap) {
        delete nextTaxMap[expId];
        touched += 1;
      }
    } else {
      const prev = nextTaxMap[expId];
      nextTaxMap[expId] = {
        ...(prev || {}),
        ...incoming,
        golongan: prev?.golongan && prev.golongan !== "-" ? prev.golongan : incoming.golongan,
        sudahDisetor: prev?.sudahDisetor ?? incoming.sudahDisetor,
        tanggalSetor: prev?.tanggalSetor,
        noBuktiSetor: prev?.noBuktiSetor,
        namaOverride: prev?.namaOverride,
      };
      touched += 1;
    }
  }

  if (touched === 0 && !existingDraft) return 0;

  const nextContent = {
    ...merged,
    taxByExpenseId: nextTaxMap,
  };

  await prisma.sntReportDraft.upsert({
    where: {
      templateCode_periodKey: {
        templateCode: "SWAKELOLA_PELAPORAN_CONFIG",
        periodKey: "DEFAULT",
      },
    },
    update: {
      content: nextContent as object,
      updatedById: userId || null,
    },
    create: {
      templateCode: "SWAKELOLA_PELAPORAN_CONFIG",
      periodKey: "DEFAULT",
      title: "Konfigurasi Pelaporan Swakelola (BKU, Realisasi Anggaran & Rekap Pajak)",
      content: nextContent as object,
      updatedById: userId || null,
    },
  });

  return touched;
}

export async function getSntReportWorkspaceData() {
  const { error: authError } = await checkAuth(CASHFLOW_READ_ROLES);
  if (authError) {
    return { unauthorized: true as const, error: authError };
  }

  const [rabProject, fasilitators, laporanKegiatan, rekaps, akomodasi, drafts] =
    await Promise.all([
      prisma.rabProject.findFirst({
        include: {
          categories: {
            include: {
              items: {
                include: {
                  expenses: {
                    where: { status: "APPROVED" },
                    include: {
                      fasilitator: {
                        select: {
                          id: true,
                          namaLengkap: true,
                          lokasiSNT: true,
                          jabatan: true,
                          npwpNik: true,
                          bankName: true,
                          bankAccount: true,
                        },
                      },
                      createdBy: {
                        select: { name: true },
                      },
                      rabItem: {
                        select: {
                          id: true,
                          code: true,
                          name: true,
                          category: { select: { name: true } },
                        },
                      },
                      kwitansiRecord: {
                        select: {
                          id: true,
                          noKwitansi: true,
                          entityCode: true,
                          tanggal: true,
                          perihal: true,
                          nominal: true,
                          owner: true,
                        },
                      },
                      invoiceRecord: {
                        select: {
                          id: true,
                          noInvoice: true,
                          entityCode: true,
                          tanggal: true,
                          perihal: true,
                          nominal: true,
                          owner: true,
                        },
                      },
                    },
                    orderBy: { date: "desc" },
                  },
                },
                orderBy: { code: "asc" },
              },
            },
            orderBy: { name: "asc" },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.fasilitator.findMany({
        select: {
          id: true,
          namaLengkap: true,
          lokasiSNT: true,
          jabatan: true,
          instansi: true,
          pendidikan: true,
          jenisTugas: true,
          ktpUrl: true,
          ttdUrl: true,
          bankName: true,
          bankAccount: true,
          npwpNik: true,
        },
        orderBy: [{ lokasiSNT: "asc" }, { namaLengkap: "asc" }],
      }),
      prisma.laporanKegiatan.findMany({
        select: {
          id: true,
          date: true,
          topic: true,
          attendance: true,
          jumlahJPIntra: true,
          jumlahJPEkstra: true,
          tingkatSekolah: true,
          foto1: true,
          foto2: true,
          fileLaporanFisik: true,
          fasilitatorId: true,
          fasilitator: {
            select: { namaLengkap: true, lokasiSNT: true },
          },
        },
        orderBy: { date: "desc" },
      }),
      prisma.rekapHonorarium.findMany({
        select: {
          id: true,
          bulan: true,
          status: true,
          totalHonor: true,
          totalTransport: true,
          totalJP: true,
          totalJPIntra: true,
          totalJPEkstra: true,
          jumlahSesi: true,
          buktiPembayaranHonor: true,
          buktiPembayaranTransport: true,
          fasilitatorId: true,
          fasilitator: {
            select: { namaLengkap: true, lokasiSNT: true },
          },
          kwitansiRecord: {
            select: { noKwitansi: true },
          },
        },
        orderBy: [{ bulan: "desc" }],
      }),
      prisma.fasilitatorAkomodasi.findMany({
        select: {
          id: true,
          tipe: true,
          fasilitatorId: true,
          periodeSewa: true,
          namaPenginapan: true,
          namaKegiatan: true,
          totalNominal: true,
          expenseId: true,
          fasilitator: {
            select: { namaLengkap: true, lokasiSNT: true },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.sntReportDraft.findMany({
        orderBy: { updatedAt: "desc" },
      }),
    ]);

  const profileDraft = drafts.find(
    (d) => d.templateCode === "PROFILE" && d.periodKey === "GLOBAL"
  );
  const savedProfile =
    profileDraft && typeof profileDraft.content === "object" && profileDraft.content !== null
      ? resolveSntReportProfile(profileDraft.content as Partial<SntReportProfile>)
      : getDefaultSntReportProfile();

  const [{ range: kwitansiBookingRange, usage: kwitansiRangeUsage }, { range: slipHonorariumRange, usage: slipRangeUsage }] =
    await Promise.all([
      getKwitansiBookingRangeUsage(),
      getSlipHonorariumRangeUsage(),
    ]);

  return JSON.parse(
    JSON.stringify({
      unauthorized: false as const,
      rabProject,
      fasilitators,
      laporanKegiatan,
      rekaps,
      akomodasi,
      profile: savedProfile,
      kwitansiBookingRange,
      kwitansiRangeUsage,
      slipHonorariumRange,
      slipRangeUsage,
      drafts: drafts.map((d) => ({
        id: d.id,
        templateCode: d.templateCode,
        periodKey: d.periodKey,
        title: d.title,
        content: d.content,
        updatedAt: d.updatedAt,
      })),
    })
  );
}

export async function saveSntReportDraft(input: {
  templateCode: string;
  periodKey: string;
  title: string;
  content: Record<string, unknown>;
}) {
  try {
    const { error: authError, session } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError || !session) {
      return { success: false, error: authError || "Unauthorized" };
    }

    const templateCode = String(input.templateCode || "").trim();
    const periodKey = String(input.periodKey || "DEFAULT").trim();
    if (!templateCode) {
      return { success: false, error: "Kode template tidak valid" };
    }

    const saved = await prisma.sntReportDraft.upsert({
      where: {
        templateCode_periodKey: {
          templateCode,
          periodKey,
        },
      },
      update: {
        title: input.title || templateCode,
        content: input.content as object,
        updatedById: session.user.id || null,
      },
      create: {
        templateCode,
        periodKey,
        title: input.title || templateCode,
        content: input.content as object,
        updatedById: session.user.id || null,
      },
    });

    revalidatePath("/laporan-paket");
    return { success: true, draft: JSON.parse(JSON.stringify(saved)) };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal menyimpan draft laporan";
    console.error("Error in saveSntReportDraft:", err);
    return { success: false, error: msg };
  }
}

/**
 * Menghasilkan nomor Kwitansi resmi (format KW/{LPD|RE|MTC}/SNT-W2/{NNN}/{ROMAWI}/{YYYY})
 * secara aman & idempoten dari atomic counter PostgreSQL bagi transaksi ExpenseRequest
 * yang belum memiliki KwitansiRecord valid (non-TEMP).
 * Tidak pernah menimpa nomor kwitansi resmi yang sudah ada.
 */
export async function bulkGenerateMissingKwitansi(
  expenseIds: string[],
  entityMode: "AUTO" | SntEntityCode = "AUTO"
) {
  try {
    const { error: authError } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError) {
      return { success: false, error: authError };
    }

    const uniqueIds = Array.from(new Set((expenseIds || []).filter(Boolean)));
    if (uniqueIds.length === 0) {
      return { success: false, error: "Tidak ada transaksi yang dipilih" };
    }

    const expenses = await prisma.expenseRequest.findMany({
      where: {
        id: { in: uniqueIds },
        status: "APPROVED",
      },
      include: {
        rabItem: { select: { code: true, name: true } },
        fasilitator: { select: { namaLengkap: true } },
        kwitansiRecord: true,
      },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    });

    let generatedCount = 0;
    let skippedCount = 0;
    const createdNumbers: Array<{
      id: string;
      expenseId: string;
      noKwitansi: string;
      entityCode: SntEntityCode;
      tanggal: string;
      perihal: string;
      owner: string;
      nominal: number;
    }> = [];

    for (const exp of expenses) {
      const existingList = Array.isArray(exp.kwitansiRecord)
        ? exp.kwitansiRecord
        : exp.kwitansiRecord
          ? [exp.kwitansiRecord]
          : [];

      const validExisting = existingList.find(
        (k) => k && k.noKwitansi && !k.noKwitansi.includes("TEMP")
      );
      if (validExisting) {
        skippedCount++;
        continue;
      }

      const tempExisting = existingList[0] || null;
      const expDate = exp.date || exp.createdAt || new Date();
      const perihal = `${exp.description} - ${exp.rabItem?.name || "Pengeluaran SNT"}`;
      const isTransport =
        (exp.rabItem?.name || "").toLowerCase().includes("transport") ||
        (exp.description || "").toLowerCase().includes("transport");
      const tipeKwitansi = isTransport ? "TRANSPORT" : "HONOR";
      const resolvedEntity: SntEntityCode =
        entityMode === "AUTO"
          ? suggestEntityCodeForRabCode(exp.rabItem?.code)
          : normalizeEntityCode(entityMode);

      const result = await prisma.$transaction(
        async (tx) => {
          const allocated = await allocateNextSntDocNumber(tx, {
            kind: "KW",
            entityCode: resolvedEntity,
            date: expDate,
          });

          if (tempExisting) {
            return await tx.kwitansiRecord.update({
              where: { id: tempExisting.id },
              data: {
                noKwitansi: allocated.docNumber,
                entityCode: allocated.entityCode,
                owner: allocated.defaultOwner,
                tanggal: expDate,
                perihal,
                nominal: exp.amount,
                tipeKwitansi,
              },
              select: {
                id: true,
                noKwitansi: true,
                entityCode: true,
                tanggal: true,
                perihal: true,
                owner: true,
                nominal: true,
              },
            });
          }

          return await tx.kwitansiRecord.create({
            data: {
              noKwitansi: allocated.docNumber,
              entityCode: allocated.entityCode,
              owner: allocated.defaultOwner,
              tanggal: expDate,
              perihal,
              nominal: exp.amount,
              expenseId: exp.id,
              tipeKwitansi,
            },
            select: {
              id: true,
              noKwitansi: true,
              entityCode: true,
              tanggal: true,
              perihal: true,
              owner: true,
              nominal: true,
            },
          });
        },
        { maxWait: 10000, timeout: 20000 }
      );

      generatedCount++;
      createdNumbers.push({
        id: result.id,
        expenseId: exp.id,
        noKwitansi: result.noKwitansi,
        entityCode: normalizeEntityCode(result.entityCode),
        tanggal: result.tanggal.toISOString().slice(0, 10),
        perihal: result.perihal,
        owner: result.owner,
        nominal: result.nominal,
      });
    }

    revalidateSntReportPaths();
    return {
      success: true,
      generatedCount,
      skippedCount,
      createdNumbers,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal membuat nomor kwitansi";
    console.error("Error in bulkGenerateMissingKwitansi:", err);
    return { success: false, error: msg };
  }
}

/**
 * Menghasilkan nomor Invoice resmi (format INV/{LPD|RE|MTC}/SNT-W2/{NNN}/{ROMAWI}/{YYYY})
 * secara aman & idempoten dari atomic counter PostgreSQL bagi transaksi ExpenseRequest.
 */
export async function bulkGenerateMissingInvoices(
  expenseIds: string[],
  entityMode: "AUTO" | SntEntityCode = "AUTO"
) {
  try {
    const { error: authError } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError) {
      return { success: false, error: authError };
    }

    const uniqueIds = Array.from(new Set((expenseIds || []).filter(Boolean)));
    if (uniqueIds.length === 0) {
      return { success: false, error: "Tidak ada transaksi yang dipilih" };
    }

    const expenses = await prisma.expenseRequest.findMany({
      where: {
        id: { in: uniqueIds },
        status: "APPROVED",
      },
      include: {
        rabItem: { select: { code: true, name: true } },
        invoiceRecord: true,
      },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    });

    let generatedCount = 0;
    let skippedCount = 0;
    const createdNumbers: Array<{
      id: string;
      expenseId: string;
      noInvoice: string;
      entityCode: SntEntityCode;
      tanggal: string;
      perihal: string;
      owner: string;
      nominal: number;
    }> = [];

    for (const exp of expenses) {
      const existing = exp.invoiceRecord;
      if (existing && existing.noInvoice && !existing.noInvoice.includes("TEMP")) {
        skippedCount++;
        continue;
      }

      const expDate = exp.date || exp.createdAt || new Date();
      const perihal = `${exp.description} - ${exp.rabItem?.name || "Pengeluaran SNT"}`;
      const resolvedEntity: SntEntityCode =
        entityMode === "AUTO"
          ? suggestEntityCodeForRabCode(exp.rabItem?.code)
          : normalizeEntityCode(entityMode);

      const result = await prisma.$transaction(
        async (tx) => {
          const allocated = await allocateNextSntDocNumber(tx, {
            kind: "INV",
            entityCode: resolvedEntity,
            date: expDate,
          });

          if (existing) {
            return await tx.invoiceRecord.update({
              where: { id: existing.id },
              data: {
                noInvoice: allocated.docNumber,
                entityCode: allocated.entityCode,
                owner: allocated.defaultOwner,
                tanggal: expDate,
                perihal,
                nominal: exp.amount,
              },
              select: {
                id: true,
                noInvoice: true,
                entityCode: true,
                tanggal: true,
                perihal: true,
                owner: true,
                nominal: true,
              },
            });
          }

          return await tx.invoiceRecord.create({
            data: {
              noInvoice: allocated.docNumber,
              entityCode: allocated.entityCode,
              owner: allocated.defaultOwner,
              tanggal: expDate,
              perihal,
              nominal: exp.amount,
              expenseId: exp.id,
            },
            select: {
              id: true,
              noInvoice: true,
              entityCode: true,
              tanggal: true,
              perihal: true,
              owner: true,
              nominal: true,
            },
          });
        },
        { maxWait: 10000, timeout: 20000 }
      );

      generatedCount++;
      createdNumbers.push({
        id: result.id,
        expenseId: exp.id,
        noInvoice: result.noInvoice,
        entityCode: normalizeEntityCode(result.entityCode),
        tanggal: result.tanggal.toISOString().slice(0, 10),
        perihal: result.perihal,
        owner: result.owner,
        nominal: result.nominal,
      });
    }

    revalidateSntReportPaths();
    return {
      success: true,
      generatedCount,
      skippedCount,
      createdNumbers,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal membuat nomor invoice";
    console.error("Error in bulkGenerateMissingInvoices:", err);
    return { success: false, error: msg };
  }
}

/**
 * Menyimpan No. Nota / Faktur Vendor Asli pada ExpenseRequest (untuk pencocokan audit SPJ).
 */
export async function updateExpenseVendorReceiptNo(
  expenseId: string,
  vendorReceiptNo: string
) {
  try {
    const { error: authError } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError) {
      return { success: false, error: authError };
    }
    if (!expenseId) {
      return { success: false, error: "ID transaksi tidak valid" };
    }

    const updated = await prisma.expenseRequest.update({
      where: { id: expenseId },
      data: { vendorReceiptNo: vendorReceiptNo.trim() || null },
      select: { id: true, vendorReceiptNo: true },
    });

    revalidateSntReportPaths();
    return { success: true, expense: updated };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal menyimpan nomor nota vendor";
    console.error("Error in updateExpenseVendorReceiptNo:", err);
    return { success: false, error: msg };
  }
}

/**
 * Mengalokasikan & mendaftarkan nomor dokumen resmi (KW / INV) untuk Tab 4 Dokumen Bukti Wajib
 * agar langsung tercatat di Buku Register PostgreSQL tanpa duplikasi.
 */
export async function allocateOfficialDocNumberForEvidence(input: {
  kind: SntDocKind;
  entityCode: SntEntityCode;
  date: string;
  perihal: string;
  nominal: number;
  owner?: string;
}) {
  try {
    const { error: authError } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError) {
      return { success: false, error: authError };
    }
    const parsedDate = input.date ? new Date(`${input.date}T00:00:00.000Z`) : new Date();
    const safeDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
    const entity = normalizeEntityCode(input.entityCode);
    const owner = input.owner?.trim() || resolveOwnerNameFromEntity(entity);
    const nominal = Math.max(0, Number(input.nominal) || 0);
    const perihal = input.perihal?.trim() || "Dokumen Bukti Wajib SNT Wilayah 2";

    const created = await prisma.$transaction(
      async (tx) => {
        const allocated = await allocateNextSntDocNumber(tx, {
          kind: input.kind,
          entityCode: entity,
          date: safeDate,
        });
        if (input.kind === "KW") {
          const rec = await tx.kwitansiRecord.create({
            data: {
              noKwitansi: allocated.docNumber,
              entityCode: entity,
              tanggal: safeDate,
              perihal,
              owner,
              nominal,
              tipeKwitansi: "HONOR",
            },
            select: { id: true, noKwitansi: true, entityCode: true },
          });
          return { id: rec.id, docNumber: rec.noKwitansi, entityCode: entity };
        }
        const rec = await tx.invoiceRecord.create({
          data: {
            noInvoice: allocated.docNumber,
            entityCode: entity,
            tanggal: safeDate,
            perihal,
            owner,
            nominal,
          },
          select: { id: true, noInvoice: true, entityCode: true },
        });
        return { id: rec.id, docNumber: rec.noInvoice, entityCode: entity };
      },
      { maxWait: 10000, timeout: 20000 }
    );

    revalidateSntReportPaths();
    return { success: true, ...created };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal mengalokasikan nomor dokumen resmi";
    console.error("Error in allocateOfficialDocNumberForEvidence:", err);
    return { success: false, error: msg };
  }
}

/**
 * Menghapus record nomor Kwitansi atau Invoice yang keliru (Admin/Pengelola SNT).
 */
export async function deleteDocumentNumberRecord(kind: SntDocKind, recordId: string) {
  try {
    const { error: authError } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError) {
      return { success: false, error: authError };
    }
    if (!recordId) return { success: false, error: "ID dokumen tidak valid" };

    if (kind === "KW") {
      await prisma.kwitansiRecord.delete({ where: { id: recordId } });
    } else {
      await prisma.invoiceRecord.delete({ where: { id: recordId } });
    }

    revalidateSntReportPaths();
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal menghapus record nomor dokumen";
    console.error("Error in deleteDocumentNumberRecord:", err);
    return { success: false, error: msg };
  }
}

/**
 * Menambahkan satu atau beberapa URL bukti nota/transfer ke ExpenseRequest
 * TANPA menghapus atau menimpa bukti lama yang sudah tersimpan.
 */
export async function appendExpenseReceipts(expenseId: string, newUrls: string[]) {
  try {
    const { error: authError } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError) {
      return { success: false, error: authError };
    }

    const cleanedIncoming = normalizeReceiptUrlList(newUrls || []);
    if (cleanedIncoming.length === 0) {
      return { success: false, error: "Tidak ada file bukti valid yang diunggah" };
    }

    const existing = await prisma.expenseRequest.findUnique({
      where: { id: expenseId },
      select: { id: true, receiptUrl: true, receiptUrls: true },
    });
    if (!existing) {
      return { success: false, error: "Data pengeluaran tidak ditemukan" };
    }

    const merged = normalizeReceiptUrlList([
      ...(existing.receiptUrls || []),
      existing.receiptUrl,
      ...cleanedIncoming,
    ]);

    const updated = await prisma.expenseRequest.update({
      where: { id: expenseId },
      data: {
        receiptUrls: merged,
        receiptUrl: existing.receiptUrl || merged[0] || null,
      },
      select: { id: true, receiptUrl: true, receiptUrls: true },
    });

    revalidateSntReportPaths();
    return { success: true, expense: updated };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal menambahkan file bukti";
    console.error("Error in appendExpenseReceipts:", err);
    return { success: false, error: msg };
  }
}

/**
 * Menambahkan URL bukti PDF hasil cetak bertanda tangan ke satu atau banyak ExpenseRequest
 * sekaligus TANPA menghapus atau menimpa foto nota/bukti transfer lama.
 */
export async function appendBulkExpenseReceipts(expenseIds: string[], newUrls: string[]) {
  try {
    const { error: authError } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError) {
      return { success: false, error: authError, updatedCount: 0 };
    }

    const uniqueIds = Array.from(
      new Set((expenseIds || []).map((id) => String(id || "").trim()).filter(Boolean))
    );
    const cleanedIncoming = normalizeReceiptUrlList(newUrls || []).filter((u) =>
      /^(?:https?:\/\/|\/api\/local-files\/)\S+$/i.test(u)
    );
    if (uniqueIds.length === 0 || cleanedIncoming.length === 0) {
      return {
        success: false,
        error: "ID pengeluaran atau URL file bukti PDF tidak valid",
        updatedCount: 0,
      };
    }

    const rows = await prisma.expenseRequest.findMany({
      where: { id: { in: uniqueIds } },
      select: { id: true, receiptUrl: true, receiptUrls: true },
    });

    let updatedCount = 0;
    for (const existing of rows) {
      const merged = normalizeReceiptUrlList([
        ...(existing.receiptUrls || []),
        existing.receiptUrl,
        ...cleanedIncoming,
      ]);
      await prisma.expenseRequest.update({
        where: { id: existing.id },
        data: {
          receiptUrls: merged,
          receiptUrl: existing.receiptUrl || merged[0] || null,
        },
      });
      updatedCount += 1;
    }

    revalidateSntReportPaths();
    return { success: true, updatedCount };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal melampirkan file bukti massal";
    console.error("Error in appendBulkExpenseReceipts:", err);
    return { success: false, error: msg, updatedCount: 0 };
  }
}

/**
 * Memperbarui metadata cetak KwitansiRecord (tanggal, Sudah Terima Dari / owner, perihal)
 * tanpa pernah mengubah nomor kwitansi resmi (noKwitansi / noUrut) maupun nominal transaksi.
 */
export async function updateKwitansiRecordDetails(input: {
  kwitansiId: string;
  tanggal: string;
  owner: string;
  perihal: string;
  entityCode?: SntEntityCode;
}) {
  try {
    const { error: authError } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError) {
      return { success: false, error: authError };
    }

    if (!input.kwitansiId) {
      return { success: false, error: "ID Kwitansi tidak valid" };
    }

    const parsedDate = input.tanggal ? new Date(`${input.tanggal}T00:00:00.000Z`) : new Date();
    if (Number.isNaN(parsedDate.getTime())) {
      return { success: false, error: "Tanggal kwitansi tidak valid" };
    }

    const updated = await prisma.kwitansiRecord.update({
      where: { id: input.kwitansiId },
      data: {
        tanggal: parsedDate,
        owner: input.owner.trim() || "Yayasan Maleo Talenta Cendekia",
        perihal: input.perihal.trim(),
        ...(input.entityCode ? { entityCode: normalizeEntityCode(input.entityCode) } : {}),
      },
      select: {
        id: true,
        noKwitansi: true,
        entityCode: true,
        tanggal: true,
        owner: true,
        perihal: true,
      },
    });

    revalidateSntReportPaths();
    return { success: true, kwitansi: JSON.parse(JSON.stringify(updated)) };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal memperbarui detail kwitansi";
    console.error("Error in updateKwitansiRecordDetails:", err);
    return { success: false, error: msg };
  }
}

/**
 * Mencatat transaksi dari Dokumen Bukti Wajib ke pos RAB resmi (ExpenseRequest status APPROVED)
 * secara eksplisit atas konfirmasi pengguna, beserta pembuatan KwitansiRecord opsional.
 * Tidak pernah mengubah atau menghapus transaksi lama.
 */
export async function recordEvidenceToRabExpense(input: {
  rabCode: string;
  date: string;
  description: string;
  amount: number;
  fasilitatorId?: string;
  generateKwitansi?: boolean;
  kwitansiOwner?: string;
  kwitansiTax?: KwitansiTaxConfig;
  realizationType?: "REAL" | "PELAPORAN";
  dedupeTokens?: string[];
}) {
  try {
    const { error: authError, session } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError || !session) {
      return { success: false, error: authError || "Unauthorized" };
    }

    const amount = Number(input.amount) || 0;
    if (amount <= 0) {
      return { success: false, error: "Nominal transaksi harus lebih dari 0" };
    }
    if (!input.description?.trim()) {
      return { success: false, error: "Uraian pengeluaran tidak boleh kosong" };
    }

    const officialCategories = await prisma.rabCategory.findMany({
      where: {
        OR: [{ name: { startsWith: "A." } }, { name: { startsWith: "B." } }],
      },
      include: { items: true },
    });

    const targetCode = input.rabCode.trim().toLowerCase();
    let matchedItemId: string | null = null;
    let matchedItemName = "";

    for (const cat of officialCategories) {
      const found = cat.items.find(
        (it) => it.code.trim().toLowerCase() === targetCode
      );
      if (found) {
        matchedItemId = found.id;
        matchedItemName = found.name;
        break;
      }
    }

    if (!matchedItemId) {
      return {
        success: false,
        error: `Pos RAB dengan kode "${input.rabCode}" tidak ditemukan pada kategori A/B.`,
      };
    }

    const parsedDate = input.date ? new Date(`${input.date}T00:00:00.000Z`) : new Date();
    const safeDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

    const realizationType = input.realizationType === "REAL" ? "REAL" : "PELAPORAN";

    // Proteksi anti-duplikasi di sisi server (mencegah pencatatan ganda jika terklik 2x)
    const existingCandidates = await prisma.expenseRequest.findMany({
      where: {
        rabItemId: matchedItemId,
        status: "APPROVED",
        realizationType,
      },
      select: {
        id: true,
        amount: true,
        description: true,
        kwitansiRecord: { select: { noKwitansi: true }, take: 1 },
      },
    });

    const normalizedDesc = input.description.trim().toLowerCase();
    const cleanTokens = (input.dedupeTokens || [])
      .map((t) => String(t || "").trim().toLowerCase())
      .filter((t) => t.length > 0);

    const duplicateMatch = existingCandidates.find((exp) => {
      const expDesc = (exp.description || "").trim().toLowerCase();
      if (expDesc === normalizedDesc && Math.abs(exp.amount - amount) < 1) {
        return true;
      }
      if (cleanTokens.length >= 2 && cleanTokens.every((tk) => expDesc.includes(tk))) {
        return true;
      }
      return false;
    });

    if (duplicateMatch) {
      const existingNoKwt = duplicateMatch.kwitansiRecord?.[0]?.noKwitansi || null;
      return {
        success: false,
        duplicate: true,
        existingExpenseId: duplicateMatch.id,
        existingNoKwitansi: existingNoKwt,
        error: `Transaksi ini sudah tercatat sebelumnya pada Pos RAB ${input.rabCode} (${realizationType})${existingNoKwt ? ` dengan No. Kwitansi ${existingNoKwt}` : ""}. Pencatatan dibatalkan agar tidak ganda.`,
      };
    }

    const result = await prisma.$transaction(
      async (tx) => {
        const expense = await tx.expenseRequest.create({
          data: {
            rabItemId: matchedItemId as string,
            amount,
            description: input.description.trim(),
            date: safeDate,
            status: "APPROVED",
            realizationType,
            createdById: session.user.id,
            approvedById: session.user.id,
            fasilitatorId: input.fasilitatorId || null,
          },
          select: { id: true, amount: true, description: true, date: true, realizationType: true },
        });

        let noKwitansi: string | null = null;
        if (input.generateKwitansi) {
          const isTransport =
            matchedItemName.toLowerCase().includes("transport") ||
            input.description.toLowerCase().includes("transport");
          const entityCode = input.kwitansiOwner
            ? resolveEntityCodeFromOwner(input.kwitansiOwner)
            : suggestEntityCodeForRabCode(input.rabCode);
          const allocated = await allocateNextSntDocNumber(tx, {
            kind: "KW",
            entityCode,
            date: safeDate,
          });
          await tx.kwitansiRecord.create({
            data: {
              noKwitansi: allocated.docNumber,
              entityCode: allocated.entityCode,
              tanggal: safeDate,
              perihal: `${input.description.trim()} - ${matchedItemName}`,
              owner: input.kwitansiOwner?.trim() || allocated.defaultOwner,
              nominal: amount,
              expenseId: expense.id,
              tipeKwitansi: isTransport ? "TRANSPORT" : "HONOR",
            },
          });
          noKwitansi = allocated.docNumber;
        }

        return { expense, noKwitansi };
      },
      { maxWait: 10000, timeout: 20000 }
    );

    const autoTaxEntry = buildSwakelolaTaxEntryFromKwitansi(amount, input.kwitansiTax);
    if (autoTaxEntry) {
      await upsertSwakelolaTaxesForExpenses(
        { [result.expense.id]: autoTaxEntry },
        session.user.id
      );
    }

    revalidateSntReportPaths();
    revalidatePath("/laporan/kka-snt");
    return {
      success: true,
      expenseId: result.expense.id,
      noKwitansi: result.noKwitansi,
      taxSyncedToBku: Boolean(autoTaxEntry),
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal mencatat ke realisasi RAB";
    console.error("Error in recordEvidenceToRabExpense:", err);
    return { success: false, error: msg };
  }
}

/**
 * Mencatat beberapa baris Dokumen Bukti Wajib ke Pos RAB (realizationType = "PELAPORAN")
 * secara massal dalam 1 transaksi atomik beserta penomoran Kwitansi berurutan.
 * Baris duplikat dilewati secara aman tanpa pernah mengubah transaksi Real Kas.
 */
export async function bulkRecordEvidenceToRabExpenses(input: {
  rabCode: string;
  entries: Array<{
    localRecordKey: string;
    date: string;
    description: string;
    amount: number;
    fasilitatorId?: string;
    dedupeTokens?: string[];
  }>;
  generateKwitansi?: boolean;
  kwitansiOwner?: string;
  kwitansiTax?: KwitansiTaxConfig;
}): Promise<{
  success: boolean;
  createdCount?: number;
  skippedDuplicateCount?: number;
  taxSyncedCount?: number;
  created?: Array<{
    localRecordKey: string;
    expenseId: string;
    noKwitansi: string | null;
    date: string;
  }>;
  duplicates?: Array<{
    localRecordKey: string;
    existingExpenseId: string;
    existingNoKwitansi: string | null;
    date: string;
  }>;
  error?: string;
}> {
  try {
    const { error: authError, session } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError || !session) {
      return { success: false, error: authError || "Unauthorized" };
    }

    const validInputEntries = (input.entries || []).filter(
      (e) => (Number(e.amount) || 0) > 0 && Boolean(e.description?.trim())
    );
    if (validInputEntries.length === 0) {
      return { success: false, error: "Tidak ada baris valid dengan nominal > Rp 0 untuk dicatat ke SPJ." };
    }

    const officialCategories = await prisma.rabCategory.findMany({
      where: {
        OR: [{ name: { startsWith: "A." } }, { name: { startsWith: "B." } }],
      },
      include: { items: true },
    });

    const targetCode = input.rabCode.trim().toLowerCase();
    let matchedItemId: string | null = null;
    let matchedItemName = "";

    for (const cat of officialCategories) {
      const found = cat.items.find((it) => it.code.trim().toLowerCase() === targetCode);
      if (found) {
        matchedItemId = found.id;
        matchedItemName = found.name;
        break;
      }
    }

    if (!matchedItemId) {
      return {
        success: false,
        error: `Pos RAB dengan kode "${input.rabCode}" tidak ditemukan pada kategori A/B.`,
      };
    }

    const existingCandidates = await prisma.expenseRequest.findMany({
      where: {
        rabItemId: matchedItemId,
        status: "APPROVED",
        realizationType: "PELAPORAN",
      },
      select: {
        id: true,
        amount: true,
        description: true,
        kwitansiRecord: { select: { noKwitansi: true }, take: 1 },
      },
    });

    const seenCandidates: Array<{
      id: string;
      amount: number;
      description: string;
      noKwitansi: string | null;
    }> = existingCandidates.map((e) => ({
      id: e.id,
      amount: Number(e.amount) || 0,
      description: (e.description || "").trim().toLowerCase(),
      noKwitansi: e.kwitansiRecord?.[0]?.noKwitansi || null,
    }));

    const created: Array<{
      localRecordKey: string;
      expenseId: string;
      noKwitansi: string | null;
      date: string;
    }> = [];
    const duplicates: Array<{
      localRecordKey: string;
      existingExpenseId: string;
      existingNoKwitansi: string | null;
      date: string;
    }> = [];

    const entityCode = input.kwitansiOwner
      ? resolveEntityCodeFromOwner(input.kwitansiOwner)
      : suggestEntityCodeForRabCode(input.rabCode);

    // Urutkan entri secara kronologis berdasarkan tanggal (terawal -> terakhir)
    // agar alokasi nomor kwitansi massal selalu berurutan sesuai tanggal transaksi
    const orderedInputEntries = validInputEntries
      .map((entry, idx) => ({ entry, idx }))
      .sort((a, b) => {
        const dateCmp = String(a.entry.date || "").localeCompare(String(b.entry.date || ""));
        if (dateCmp !== 0) return dateCmp;
        return a.idx - b.idx;
      })
      .map((x) => x.entry);

    await prisma.$transaction(
      async (tx) => {
        for (const entry of orderedInputEntries) {
          const amount = Number(entry.amount) || 0;
          const trimmedDesc = entry.description.trim();
          const normalizedDesc = trimmedDesc.toLowerCase();
          const cleanTokens = (entry.dedupeTokens || [])
            .map((t) => String(t || "").trim().toLowerCase())
            .filter((t) => t.length > 0);

          const dup = seenCandidates.find((c) => {
            if (c.description === normalizedDesc && Math.abs(c.amount - amount) < 1) {
              return true;
            }
            if (cleanTokens.length >= 2 && cleanTokens.every((tk) => c.description.includes(tk))) {
              return true;
            }
            return false;
          });

          if (dup) {
            duplicates.push({
              localRecordKey: entry.localRecordKey,
              existingExpenseId: dup.id,
              existingNoKwitansi: dup.noKwitansi,
              date: entry.date,
            });
            continue;
          }

          const parsedDate = entry.date ? new Date(`${entry.date}T00:00:00.000Z`) : new Date();
          const safeDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

          const expense = await tx.expenseRequest.create({
            data: {
              rabItemId: matchedItemId as string,
              amount,
              description: trimmedDesc,
              date: safeDate,
              status: "APPROVED",
              realizationType: "PELAPORAN",
              createdById: session.user.id,
              approvedById: session.user.id,
              fasilitatorId: entry.fasilitatorId || null,
            },
            select: { id: true },
          });

          let noKwitansi: string | null = null;
          if (input.generateKwitansi) {
            const isTransport =
              matchedItemName.toLowerCase().includes("transport") ||
              normalizedDesc.includes("transport");
            const allocated = await allocateNextSntDocNumber(tx, {
              kind: "KW",
              entityCode,
              date: safeDate,
            });
            await tx.kwitansiRecord.create({
              data: {
                noKwitansi: allocated.docNumber,
                entityCode: allocated.entityCode,
                tanggal: safeDate,
                perihal: `${trimmedDesc} - ${matchedItemName}`,
                owner: input.kwitansiOwner?.trim() || allocated.defaultOwner,
                nominal: amount,
                expenseId: expense.id,
                tipeKwitansi: isTransport ? "TRANSPORT" : "HONOR",
              },
            });
            noKwitansi = allocated.docNumber;
          }

          seenCandidates.push({
            id: expense.id,
            amount,
            description: normalizedDesc,
            noKwitansi,
          });
          created.push({
            localRecordKey: entry.localRecordKey,
            expenseId: expense.id,
            noKwitansi,
            date: entry.date,
          });
        }
      },
      { maxWait: 10000, timeout: 30000 }
    );

    const createdTaxUpdates: Record<string, SwakelolaTaxEntry | null> = {};
    for (const item of created) {
      const matchedEntry = validInputEntries.find((e) => e.localRecordKey === item.localRecordKey);
      const entryAmt = Number(matchedEntry?.amount) || 0;
      const taxEntry = buildSwakelolaTaxEntryFromKwitansi(entryAmt, input.kwitansiTax);
      if (taxEntry) {
        createdTaxUpdates[item.expenseId] = taxEntry;
      }
    }
    const taxSyncedCount =
      Object.keys(createdTaxUpdates).length > 0
        ? await upsertSwakelolaTaxesForExpenses(createdTaxUpdates, session.user.id)
        : 0;

    if (created.length > 0 || taxSyncedCount > 0) {
      revalidateSntReportPaths();
      revalidatePath("/laporan/kka-snt");
    }

    return {
      success: true,
      createdCount: created.length,
      skippedDuplicateCount: duplicates.length,
      taxSyncedCount,
      created,
      duplicates,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal mencatat massal ke Pelaporan RAB";
    console.error("Error in bulkRecordEvidenceToRabExpenses:", err);
    return { success: false, error: msg };
  }
}

/**
 * Membatalkan pencatatan SPJ (khusus transaksi realizationType = "PELAPORAN")
 * yang berasal dari Dokumen Bukti Wajib agar pengguna dapat memperbaiki data
 * atau mengubah tanggal lalu mencatat ulang.
 * Tidak pernah menyentuh transaksi REAL (Kas Aktual), Jurnal Akuntansi,
 * maupun dokumen kwitansi/invoice yang terhubung ke RekapHonorarium.
 */
export async function cancelEvidenceRabExpenses(input: {
  expenseIds: string[];
}): Promise<{
  success: boolean;
  deletedCount?: number;
  deletedIds?: string[];
  deletedKwitansiNumbers?: string[];
  error?: string;
}> {
  try {
    const { error: authError, session } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError || !session) {
      return { success: false, error: authError || "Unauthorized" };
    }

    const uniqueIds = Array.from(
      new Set((input.expenseIds || []).map((id) => String(id || "").trim()).filter(Boolean))
    );
    if (uniqueIds.length === 0) {
      return { success: false, error: "Tidak ada transaksi SPJ yang dipilih untuk dibatalkan." };
    }

    const found = await prisma.expenseRequest.findMany({
      where: { id: { in: uniqueIds } },
      select: {
        id: true,
        realizationType: true,
        paketIoT: { select: { id: true } },
        kwitansiRecord: { select: { id: true, noKwitansi: true, rekapId: true } },
        invoiceRecord: { select: { id: true, noInvoice: true, rekapId: true } },
      },
    });

    if (found.length === 0) {
      return {
        success: false,
        error: "Transaksi SPJ tidak ditemukan atau sudah dibatalkan sebelumnya.",
      };
    }

    if (found.some((e) => e.realizationType !== "PELAPORAN")) {
      return {
        success: false,
        error:
          "Pembatalan ditolak: fitur Batal SPJ hanya berlaku untuk transaksi PELAPORAN dan tidak mengubah transaksi Real Kas.",
      };
    }

    if (found.some((e) => Boolean(e.paketIoT))) {
      return {
        success: false,
        error: "Pembatalan ditolak: transaksi terkait Paket Pengadaan IoT tidak dapat dibatalkan di sini.",
      };
    }

    const validIds = found.map((e) => e.id);
    const deletedKwitansiNumbers = found.flatMap((e) =>
      e.kwitansiRecord.filter((k) => !k.rekapId).map((k) => k.noKwitansi)
    );

    const result = await prisma.$transaction(
      async (tx) => {
        await tx.kwitansiRecord.deleteMany({
          where: { expenseId: { in: validIds }, rekapId: null },
        });
        await tx.kwitansiRecord.updateMany({
          where: { expenseId: { in: validIds }, rekapId: { not: null } },
          data: { expenseId: null },
        });
        await tx.invoiceRecord.deleteMany({
          where: { expenseId: { in: validIds }, rekapId: null },
        });
        await tx.invoiceRecord.updateMany({
          where: { expenseId: { in: validIds }, rekapId: { not: null } },
          data: { expenseId: null },
        });
        await tx.fasilitatorAkomodasi.updateMany({
          where: { expenseId: { in: validIds } },
          data: { expenseId: null },
        });
        const del = await tx.expenseRequest.deleteMany({
          where: { id: { in: validIds }, realizationType: "PELAPORAN" },
        });
        return { deletedCount: del.count };
      },
      { maxWait: 10000, timeout: 20000 }
    );

    const taxCleanup: Record<string, null> = {};
    for (const id of validIds) taxCleanup[id] = null;
    await upsertSwakelolaTaxesForExpenses(taxCleanup, session.user.id);

    revalidateSntReportPaths();
    revalidatePath("/laporan/kka-snt");

    return {
      success: true,
      deletedCount: result.deletedCount,
      deletedIds: validIds,
      deletedKwitansiNumbers,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal membatalkan pencatatan SPJ";
    console.error("Error in cancelEvidenceRabExpenses:", err);
    return { success: false, error: msg };
  }
}

/**
 * Menyinkronkan pengaturan pajak Kwitansi (Tanpa Pajak / Dengan Pajak PPN & PPh)
 * ke konfigurasi BKU & Rekap Pajak Pelaporan Swakelola untuk daftar transaksi yang sudah tercatat.
 * Mode Tanpa Pajak akan membersihkan entri pajak otomatis pada transaksi terkait di BKU;
 * Mode Dengan Pajak akan menghitung dan mengisi otomatis kolom PPN / PPh 21 / PPh 22 / PPh 23.
 */
export async function syncKwitansiTaxToSwakelolaBku(input: {
  items: Array<{ expenseId: string; amount: number }>;
  kwitansiTax: KwitansiTaxConfig;
}): Promise<{
  success: boolean;
  syncedCount?: number;
  clearedCount?: number;
  error?: string;
}> {
  try {
    const { error: authError, session } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError || !session) {
      return { success: false, error: authError || "Unauthorized" };
    }

    const validItems = (input.items || []).filter(
      (it) => Boolean(it.expenseId?.trim()) && (Number(it.amount) || 0) > 0
    );
    if (validItems.length === 0) {
      return { success: false, error: "Belum ada transaksi SPJ tercatat yang bisa disinkronkan ke BKU." };
    }

    const updates: Record<string, SwakelolaTaxEntry | null> = {};
    let syncedCount = 0;
    let clearedCount = 0;
    for (const it of validItems) {
      const id = it.expenseId.trim();
      const entry = buildSwakelolaTaxEntryFromKwitansi(it.amount, input.kwitansiTax);
      updates[id] = entry;
      if (entry) syncedCount += 1;
      else clearedCount += 1;
    }

    await upsertSwakelolaTaxesForExpenses(updates, session.user.id);
    revalidateSntReportPaths();

    return {
      success: true,
      syncedCount,
      clearedCount,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal menyinkronkan pajak Kwitansi ke BKU";
    console.error("Error in syncKwitansiTaxToSwakelolaBku:", err);
    return { success: false, error: msg };
  }
}

/**
 * Menghasilkan rekomendasi AI (Gemini, dengan fallback deterministik) untuk strategi
 * mencapai serapan > 80% RAB dan menjaga efisiensi/margin organisasi secara SAH & AMAN AUDIT PPK.
 */
export async function generateSntEfficiencyRecommendation(input: {
  totalBudget: number;
  currentRealized: number;
  target80Amount: number;
  internalDeliverablePotential: number;
  topRemainingItems: Array<{
    code: string;
    name: string;
    remaining: number;
    marginLeverage: string;
    requiredEvidence: string;
  }>;
}) {
  const { error: authError } = await checkAuth(CASHFLOW_READ_ROLES);
  if (authError) {
    return { success: false, error: authError };
  }

  const gap = Math.max(0, input.target80Amount - input.currentRealized);
  const pct = input.totalBudget > 0 ? ((input.currentRealized / input.totalBudget) * 100).toFixed(1) : "0.0";

  const fallbackText = [
    `### Ringkasan Posisi Serapan & Margin Sehat (Aman Audit PPK)`,
    `- **Serapan Saat Ini:** Rp${input.currentRealized.toLocaleString("id-ID")} (${pct}% dari pagu Rp${input.totalBudget.toLocaleString("id-ID")}).`,
    `- **Gap Minimal Menuju 80%:** Rp${gap.toLocaleString("id-ID")} (target minimal Rp${input.target80Amount.toLocaleString("id-ID")}).`,
    `- **Potensi Pos Internal / Deliverable Sendiri:** Rp${input.internalDeliverablePotential.toLocaleString("id-ID")} (sumber surplus organisasi paling sehat & sah secara hukum).`,
    ``,
    `### 4 Strategi Utama Optimalisasi Serapan > 80% & Efisiensi Biaya yang Sah`,
    `1. **Prioritaskan Pos Deliverable & SDM Internal (Surplus Tetap di Organisasi):** Fokus tuntaskan pos **A.2 Tim Program Modul (Rp133,3 jt)**, **B.6a Pembinaan Kompetisi (Rp126 jt)**, **B.5a Langganan LMS (Rp112,2 jt)**, **A.1/A.3 Ketua Tim & Korwil (Rp57,6 jt)**, dan **B.4a Narasumber ToT (Rp21,2 jt)**. Karena dikerjakan tim & aset internal, pencairan pagu menjadi pendapatan/honor sah tim sekaligus langsung menutup sebagian besar gap 80% dengan bukti kuat (SK, naskah modul, BAST, log jam, jurnal pertemuan, akun LMS aktif, bukti terima honor).`,
    `2. **Efisiensi Belanja Eksternal Secara Legal:** Pada pos perjalanan dinas Korwil (**B.2a–2c**), sewa rumah (**B.3b**), dan akomodasi ToT (**B.4c**), lakukan negosiasi tarif paket, pemesanan tiket lebih awal, dan penggabungan rute kunjungan lokasi berdekatan — tetap menggunakan bukti riil (tiket/boarding pass, bill hotel, kontrak sewa aktual).`,
    `3. **Gunakan Mekanisme Adendum / Pergeseran Pos RAB Resmi ke PPK:** Apabila ada pos yang realisasinya hemat/berlebih (misalnya sebagian fasilitator berdomisili lokal sehingga pos Sewa Rumah B.3b tidak terpakai penuh sementara kebutuhan transport/pembinaan meningkat), **jangan menukar atau menyamarkan jenis kwitansi** (mis. memakai kwitansi sewa rumah untuk transport) karena berisiko temuan audit Itjen/BPK. Ajukan surat permohonan **revisi/pergeseran antarpos RAB (adendum) resmi ke PPK** dengan justifikasi kondisi lapangan.`,
    `4. **Kelengkapan Bukti Wajib Template 13 Serentak:** Pastikan 100% transaksi yang dicatat memiliki nomor kwitansi resmi, daftar tanda terima bertanda tangan (termasuk Daftar Tanda Terima Honor Fasilitator bulanan A.4), dan file bukti nota/transfer agar proses verifikasi Termin II (30%) lancar tanpa koreksi.`,
  ].join("\n");

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return { success: true, source: "rule-based" as const, markdown: fallbackText };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const itemsListText = input.topRemainingItems
      .slice(0, 10)
      .map(
        (it) =>
          `- [${it.code}] ${it.name}: sisa Rp${it.remaining.toLocaleString("id-ID")} | tipe: ${it.marginLeverage} | bukti wajib: ${it.requiredEvidence}`
      )
      .join("\n");

    const prompt = `Anda adalah konsultan keuangan proyek pendidikan Swakelola Kemendikdasmen & akuntan audit yang membantu Yayasan Pelaksana Program KKA SNT 2026 Wilayah 2 (6 lokasi).

Data RAB saat ini:
- Total Pagu RAB (A+B): Rp${input.totalBudget.toLocaleString("id-ID")}
- Realisasi saat ini: Rp${input.currentRealized.toLocaleString("id-ID")} (${pct}%)
- Target minimal 80% untuk Termin II: Rp${input.target80Amount.toLocaleString("id-ID")} (kekurangan: Rp${gap.toLocaleString("id-ID")})
- Potensi pos deliverable/SDM internal: Rp${input.internalDeliverablePotential.toLocaleString("id-ID")}

Pos dengan sisa anggaran terbesar:
${itemsListText}

Tugas:
Berikan rekomendasi praktis dalam Bahasa Indonesia (ringkas, terstruktur, maksimal 350 kata) mengenai:
1. Urutan eksekusi pos RAB untuk menembus serapan > 80% secara cepat.
2. Cara memperoleh margin/surplus organisasi yang SAH & AMAN AUDIT melalui efisiensi belanja legal dan optimalisasi pos deliverable/tim internal (A.1, A.2, A.3, B.4a, B.5a, B.6a).
3. Panduan kepatuhan bukti wajib Template 13 — tegaskan secara profesional agar setiap bukti mencerminkan pengeluaran riil dan gunakan mekanisme adendum/pergeseran pos resmi ke PPK apabila terdapat penghematan di suatu pos (seperti sewa rumah) yang ingin dialihkan ke pos lain (seperti transport), BUKAN menyamarkan kwitansi.

Jangan pernah menyarankan pemalsuan, rekayasa, atau penyamaran kwitansi.`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
    });
    const text = response.text?.trim();
    if (!text) {
      return { success: true, source: "rule-based" as const, markdown: fallbackText };
    }
    return { success: true, source: "gemini-ai" as const, markdown: text };
  } catch (err) {
    console.error("Gemini efficiency recommendation fallback:", err);
    return { success: true, source: "rule-based" as const, markdown: fallbackText };
  }
}

/**
 * Mengambil seluruh isi Buku Register Nomor Dokumen (Kwitansi, Invoice & Nota Vendor)
 * secara menyeluruh dari PostgreSQL — mencakup dokumen yang terhubung ke transaksi
 * pengeluaran (Real/Pelaporan), Rekap Honorarium, maupun alokasi nomor standalone (+ No. Resmi).
 */
export async function getDocumentRegisterData() {
  const { error: authError, session } = await checkAuth(CASHFLOW_READ_ROLES);
  if (authError) {
    return { unauthorized: true as const, error: authError };
  }

  const userRole = String((session?.user as { role?: string } | undefined)?.role || "");
  const canManage = SNT_MANAGE_ROLES.includes(userRole as (typeof SNT_MANAGE_ROLES)[number]);

  const [
    kwitansiList,
    invoiceList,
    notaExpenses,
    slipExpenses,
    { range: kwitansiBookingRange, usage: kwitansiRangeUsage },
    { range: slipHonorariumRange, usage: slipRangeUsage },
  ] = await Promise.all([
    prisma.kwitansiRecord.findMany({
      include: {
        expense: {
          select: {
            id: true,
            realizationType: true,
            vendorReceiptNo: true,
            description: true,
            rabItem: { select: { code: true, name: true } },
            fasilitator: { select: { namaLengkap: true } },
          },
        },
        rekap: {
          select: {
            id: true,
            bulan: true,
            fasilitator: { select: { namaLengkap: true, lokasiSNT: true } },
          },
        },
      },
      orderBy: [{ tanggal: "desc" }, { noUrut: "desc" }],
    }),
    prisma.invoiceRecord.findMany({
      include: {
        expense: {
          select: {
            id: true,
            realizationType: true,
            vendorReceiptNo: true,
            description: true,
            rabItem: { select: { code: true, name: true } },
            fasilitator: { select: { namaLengkap: true } },
          },
        },
        rekap: {
          select: {
            id: true,
            bulan: true,
            fasilitator: { select: { namaLengkap: true, lokasiSNT: true } },
          },
        },
      },
      orderBy: [{ tanggal: "desc" }, { noUrut: "desc" }],
    }),
    prisma.expenseRequest.findMany({
      where: {
        status: "APPROVED",
        vendorReceiptNo: { not: null },
      },
      select: {
        id: true,
        date: true,
        amount: true,
        description: true,
        realizationType: true,
        vendorReceiptNo: true,
        rabItem: { select: { code: true, name: true } },
        fasilitator: { select: { namaLengkap: true } },
      },
      orderBy: { date: "desc" },
    }),
    prisma.expenseRequest.findMany({
      where: {
        status: "APPROVED",
        realizationType: "PELAPORAN",
        rabItem: { code: { in: ["3", "4", "5", "A.3", "A.4", "A.5"] } },
      },
      select: {
        id: true,
        date: true,
        amount: true,
        description: true,
        realizationType: true,
        vendorReceiptNo: true,
        rabItem: { select: { code: true, name: true } },
        fasilitator: { select: { namaLengkap: true, lokasiSNT: true } },
      },
      orderBy: { date: "desc" },
    }),
    getKwitansiBookingRangeUsage(),
    getSlipHonorariumRangeUsage(),
  ]);

  const entries: DocumentRegisterEntry[] = [];

  for (const k of kwitansiList) {
    if (!k.noKwitansi || k.noKwitansi.includes("TEMP")) continue;
    const entity = k.entityCode
      ? normalizeEntityCode(k.entityCode)
      : resolveEntityCodeFromOwner(k.owner);
    const exp = k.expense;
    const rekap = k.rekap;
    const source: DocumentRegisterEntry["source"] = exp
      ? "TRANSAKSI"
      : rekap
        ? "REKAP"
        : "STANDALONE";
    const realizationType: "REAL" | "PELAPORAN" =
      exp?.realizationType === "PELAPORAN" ? "PELAPORAN" : "REAL";
    const rabCode = exp?.rabItem?.code || (rekap ? "4" : "-");
    const rabName =
      exp?.rabItem?.name ||
      (rekap
        ? `Honorarium Fasilitator (${rekap.fasilitator?.lokasiSNT || rekap.bulan})`
        : "Register Mandiri (+ No. Resmi)");

    entries.push({
      id: `kw-${k.id}`,
      kind: "KW",
      docNumber: k.noKwitansi,
      entityCode: entity,
      tanggal: k.tanggal ? new Date(k.tanggal).toISOString().slice(0, 10) : "",
      rabCode,
      rabName,
      realizationType,
      perihal: k.perihal || exp?.description || "-",
      penerimaOrOwner:
        exp?.fasilitator?.namaLengkap ||
        rekap?.fasilitator?.namaLengkap ||
        k.owner ||
        "-",
      vendorReceiptNo: exp?.vendorReceiptNo || null,
      nominal: Number(k.nominal) || 0,
      expenseId: exp?.id || null,
      recordId: k.id,
      source,
    });
  }

  for (const inv of invoiceList) {
    if (!inv.noInvoice) continue;
    const entity = inv.entityCode
      ? normalizeEntityCode(inv.entityCode)
      : resolveEntityCodeFromOwner(inv.owner);
    const exp = inv.expense;
    const rekap = inv.rekap;
    const source: DocumentRegisterEntry["source"] = exp
      ? "TRANSAKSI"
      : rekap
        ? "REKAP"
        : "STANDALONE";
    const realizationType: "REAL" | "PELAPORAN" =
      exp?.realizationType === "PELAPORAN" ? "PELAPORAN" : "REAL";
    const rabCode = exp?.rabItem?.code || (rekap ? "4" : "-");
    const rabName =
      exp?.rabItem?.name ||
      (rekap
        ? `Honorarium Fasilitator (${rekap.fasilitator?.lokasiSNT || rekap.bulan})`
        : "Register Mandiri (+ No. Resmi)");

    entries.push({
      id: `inv-${inv.id}`,
      kind: "INV",
      docNumber: inv.noInvoice,
      entityCode: entity,
      tanggal: inv.tanggal ? new Date(inv.tanggal).toISOString().slice(0, 10) : "",
      rabCode,
      rabName,
      realizationType,
      perihal: inv.perihal || exp?.description || "-",
      penerimaOrOwner:
        exp?.fasilitator?.namaLengkap ||
        rekap?.fasilitator?.namaLengkap ||
        inv.owner ||
        "-",
      vendorReceiptNo: exp?.vendorReceiptNo || null,
      nominal: Number(inv.nominal) || 0,
      expenseId: exp?.id || null,
      recordId: inv.id,
      source,
    });
  }

  for (const exp of notaExpenses) {
    const nota = (exp.vendorReceiptNo || "").trim();
    if (!nota) continue;
    entries.push({
      id: `nota-${exp.id}`,
      kind: "NOTA",
      docNumber: nota,
      entityCode: "MTC",
      tanggal: exp.date ? new Date(exp.date).toISOString().slice(0, 10) : "",
      rabCode: exp.rabItem?.code || "-",
      rabName: exp.rabItem?.name || "-",
      realizationType: exp.realizationType === "PELAPORAN" ? "PELAPORAN" : "REAL",
      perihal: exp.description || "-",
      penerimaOrOwner: exp.fasilitator?.namaLengkap || "-",
      vendorReceiptNo: nota,
      nominal: Number(exp.amount) || 0,
      expenseId: exp.id,
      recordId: null,
      source: "TRANSAKSI",
    });
  }

  const seenSlipNumbers = new Set<string>();
  for (const exp of slipExpenses) {
    const entry = buildPersonnelSlipRegisterEntry({
      id: exp.id,
      rabCode: exp.rabItem?.code,
      rabName: exp.rabItem?.name,
      realizationType: exp.realizationType,
      description: exp.description,
      tanggal: exp.date ? new Date(exp.date).toISOString().slice(0, 10) : "",
      nominal: Number(exp.amount) || 0,
      penerima: exp.fasilitator?.namaLengkap,
      lokasi: exp.fasilitator?.lokasiSNT,
      vendorReceiptNo: exp.vendorReceiptNo,
      rangeStart: slipHonorariumRange.start,
    });
    if (!entry || seenSlipNumbers.has(entry.docNumber)) continue;
    seenSlipNumbers.add(entry.docNumber);
    entries.push(entry);
  }

  // Urutkan terbaru ke terlama berdasarkan tanggal, lalu nomor dokumen
  entries.sort((a, b) => (b.tanggal || "").localeCompare(a.tanggal || "") || b.docNumber.localeCompare(a.docNumber));

  return JSON.parse(
    JSON.stringify({
      unauthorized: false as const,
      canManage,
      entries,
      kwitansiBookingRange,
      kwitansiRangeUsage,
      slipHonorariumRange,
      slipRangeUsage,
    })
  );
}

async function saveNumberRangeSettings(params: {
  start: number;
  end: number;
  startKey: string;
  endKey: string;
  startLabel: string;
  endLabel: string;
}) {
  const start = Math.floor(Number(params.start));
  const end = Math.floor(Number(params.end));

  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 1 || end < start || end > 99999) {
    return {
      ok: false as const,
      error: "Rentang tidak valid. Nomor awal minimal 1 dan nomor akhir harus lebih besar atau sama dengan nomor awal.",
    };
  }

  await prisma.$transaction([
    prisma.appSetting.upsert({
      where: { key: params.startKey },
      update: { value: String(start), label: params.startLabel },
      create: {
        key: params.startKey,
        value: String(start),
        label: params.startLabel,
      },
    }),
    prisma.appSetting.upsert({
      where: { key: params.endKey },
      update: { value: String(end), label: params.endLabel },
      create: {
        key: params.endKey,
        value: String(end),
        label: params.endLabel,
      },
    }),
  ]);

  return { ok: true as const };
}

/**
 * Menyimpan konfigurasi rentang nomor booking kwitansi (mis. 120–180) ke AppSetting.
 */
export async function saveKwitansiBookingRange(input: { start: number; end: number }) {
  try {
    const { error: authError } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError) return { success: false as const, error: authError };

    const saved = await saveNumberRangeSettings({
      start: input.start,
      end: input.end,
      startKey: KWITANSI_BOOKING_START_KEY,
      endKey: KWITANSI_BOOKING_END_KEY,
      startLabel: "Nomor Awal Booking Kwitansi",
      endLabel: "Nomor Akhir Booking Kwitansi",
    });
    if (!saved.ok) {
      return { success: false as const, error: saved.error };
    }

    const { range, usage } = await getKwitansiBookingRangeUsage();
    revalidateSntReportPaths();

    return {
      success: true as const,
      range,
      usage,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal menyimpan rentang booking kwitansi";
    console.error("Error in saveKwitansiBookingRange:", err);
    return { success: false as const, error: msg };
  }
}

/**
 * Menyimpan konfigurasi rentang nomor Slip Honorarium / Slip Gaji (default 47–71) ke AppSetting.
 */
export async function saveSlipHonorariumRange(input: { start: number; end: number }) {
  try {
    const { error: authError } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError) return { success: false as const, error: authError };

    const saved = await saveNumberRangeSettings({
      start: input.start,
      end: input.end,
      startKey: SLIP_HONORARIUM_START_KEY,
      endKey: SLIP_HONORARIUM_END_KEY,
      startLabel: "Nomor Awal Slip Honorarium / Gaji",
      endLabel: "Nomor Akhir Slip Honorarium / Gaji",
    });
    if (!saved.ok) {
      return { success: false as const, error: saved.error };
    }

    const { range, usage } = await getSlipHonorariumRangeUsage();
    revalidateSntReportPaths();

    return {
      success: true as const,
      range,
      usage,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal menyimpan rentang nomor slip gaji";
    console.error("Error in saveSlipHonorariumRange:", err);
    return { success: false as const, error: msg };
  }
}

/**
 * Melihat pratinjau penomoran ulang kwitansi berdasarkan urutan tanggal transaksi terawal
 * khusus untuk kwitansi yang berada pada rentang booking aktif (mis. 120–180).
 */
export async function previewChronologicalKwitansiRenumber() {
  try {
    const { error: authError } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError) return { success: false as const, error: authError };

    const [range, rows] = await Promise.all([
      getKwitansiBookingRange(),
      prisma.kwitansiRecord.findMany({
        where: { noKwitansi: { startsWith: "KWT." } },
        select: {
          id: true,
          noKwitansi: true,
          tanggal: true,
          createdAt: true,
          perihal: true,
        },
      }),
    ]);

    const plan = planChronologicalKwitansiRenumber(rows, range);
    return {
      success: true as const,
      ...plan,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal menyusun pratinjau urutan kwitansi";
    console.error("Error in previewChronologicalKwitansiRenumber:", err);
    return { success: false as const, error: msg };
  }
}

/**
 * Menerapkan penomoran ulang kwitansi secara kronologis (tanggal transaksi terawal -> terakhir)
 * secara atomik dalam 2 fase agar tidak terjadi konflik unique constraint di PostgreSQL.
 * Kwitansi lama di luar rentang booking tidak tersentuh.
 */
export async function applyChronologicalKwitansiRenumber() {
  try {
    const { error: authError } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError) return { success: false as const, error: authError };

    const result = await prisma.$transaction(
      async (tx) => {
        const [range, rows] = await Promise.all([
          getKwitansiBookingRange(tx),
          tx.kwitansiRecord.findMany({
            where: { noKwitansi: { startsWith: "KWT." } },
            select: {
              id: true,
              noKwitansi: true,
              tanggal: true,
              createdAt: true,
              perihal: true,
            },
          }),
        ]);

        const plan = planChronologicalKwitansiRenumber(rows, range);
        if (plan.changes.length === 0) {
          const { usage } = await getKwitansiBookingRangeUsage(tx);
          return {
            updatedCount: 0,
            changes: plan.changes,
            range,
            usage,
          };
        }

        // Fase 1: pindahkan sementara ke placeholder unik agar pertukaran nomor tidak bentrok
        for (const ch of plan.changes) {
          await tx.kwitansiRecord.update({
            where: { id: ch.id },
            data: { noKwitansi: `__REORDER_${ch.id}__` },
          });
        }

        // Fase 2: tetapkan nomor final sesuai urutan tanggal kronologis
        for (const ch of plan.changes) {
          await tx.kwitansiRecord.update({
            where: { id: ch.id },
            data: { noKwitansi: ch.newNoKwitansi },
          });
        }

        const { usage } = await getKwitansiBookingRangeUsage(tx);
        return {
          updatedCount: plan.changes.length,
          changes: plan.changes,
          range,
          usage,
        };
      },
      { maxWait: 10000, timeout: 30000 }
    );

    revalidateSntReportPaths();
    return {
      success: true as const,
      ...result,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal merapikan urutan nomor kwitansi";
    console.error("Error in applyChronologicalKwitansiRenumber:", err);
    return { success: false as const, error: msg };
  }
}

/**
 * Mengambil seluruh data RAB, pengeluaran (Real & Pelaporan), profil laporan,
 * serta konfigurasi tersimpan untuk halaman Pelaporan Swakelola Tipe III
 * (Buku Kas Umum, Realisasi Anggaran, dan Rekap Pajak).
 */
export async function getSwakelolaWorkspaceData() {
  const { error: authError, session } = await checkAuth(CASHFLOW_READ_ROLES);
  if (authError) {
    return { unauthorized: true as const, error: authError };
  }

  const userRole = String((session?.user as { role?: string } | undefined)?.role || "");
  const canManage = SNT_MANAGE_ROLES.includes(userRole as (typeof SNT_MANAGE_ROLES)[number]);

  const [rabProject, profileDraft, swakelolaDraft] = await Promise.all([
    prisma.rabProject.findFirst({
      include: {
        categories: {
          include: {
            items: {
              include: {
                expenses: {
                  where: { status: "APPROVED" },
                  include: {
                    fasilitator: {
                      select: {
                        id: true,
                        namaLengkap: true,
                        lokasiSNT: true,
                        jabatan: true,
                        npwpNik: true,
                        bankName: true,
                        bankAccount: true,
                      },
                    },
                    createdBy: { select: { name: true } },
                    rabItem: {
                      select: {
                        id: true,
                        code: true,
                        name: true,
                        category: { select: { name: true } },
                      },
                    },
                    kwitansiRecord: {
                      select: {
                        id: true,
                        noKwitansi: true,
                        entityCode: true,
                        tanggal: true,
                        perihal: true,
                        nominal: true,
                        owner: true,
                      },
                    },
                    invoiceRecord: {
                      select: {
                        id: true,
                        noInvoice: true,
                        entityCode: true,
                        tanggal: true,
                        perihal: true,
                        nominal: true,
                        owner: true,
                      },
                    },
                  },
                  orderBy: { date: "asc" },
                },
              },
              orderBy: { code: "asc" },
            },
          },
          orderBy: { name: "asc" },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.sntReportDraft.findFirst({
      where: { templateCode: "PROFILE", periodKey: "GLOBAL" },
    }),
    prisma.sntReportDraft.findFirst({
      where: { templateCode: "SWAKELOLA_PELAPORAN_CONFIG", periodKey: "DEFAULT" },
    }),
  ]);

  const profile =
    profileDraft && typeof profileDraft.content === "object" && profileDraft.content !== null
      ? resolveSntReportProfile(profileDraft.content as Partial<SntReportProfile>)
      : getDefaultSntReportProfile();

  return JSON.parse(
    JSON.stringify({
      unauthorized: false as const,
      canManage,
      categories: rabProject?.categories || [],
      profile,
      savedConfig: swakelolaDraft?.content || null,
    })
  );
}
