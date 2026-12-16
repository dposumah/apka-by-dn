"use server";

import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import {
  CASHFLOW_READ_ROLES,
  CASHFLOW_WRITE_ROLES,
  checkAuth,
} from "@/lib/auth-check";

import {
  DEFAULT_IYRC_PARTICIPANTS,
  DEFAULT_IYRC_BUDGET_ITEMS,
  REPLACED_IYRC_PARTICIPANTS,
  IYRC_REVENUE_ITEMS,
  IYRC_CORE_EXPENSE_SEED_ITEMS,
  IYRC_ADDITIONAL_EXPENSE_ITEMS,
  calculateDynamicRab,
} from "@/lib/iyrc-utils";
import { syncCashflowTransactionToJournal } from "@/lib/cashflow-accounting";

const IYRC_PNL_SEEDED_KEY = "iyrc_upnov10_revenues_seeded_v1";
const IYRC_UPNOV26_EXPENSES_SEEDED_KEY = "iyrc_upnov26_additional_expenses_seeded_v1";
const IYRC_FINAL_REALISASI_SEED_KEY = "iyrc_final_sheet_realisasi_v3";

/**
 * Memastikan proyek Cashflow "IYRC" memiliki seluruh posisi terakhir Google Sheet
 * sebagai realisasi COMPLETED (7 pendapatan = Rp 378.845.360, 13 pos inti Pos 2-5
 * = Rp 289.151.802, dan 19 biaya tambahan Bagian 8 = Rp 39.024.800 termasuk 3 espcam
 * Rp 555.000), secara idempoten tanpa duplikasi dengan 6 baris lama Pos 2/4/5,
 * serta sinkron penuh ke Jurnal Umum.
 */
export async function ensureIyrcPnLCashflowSeeded(userId?: string | null) {
  const iyrcProject = await prisma.cashflowProject.upsert({
    where: { name: "IYRC" },
    update: {},
    create: {
      name: "IYRC",
      description: "Program International Youth Robotics and AI Competition (China 2026)",
    },
  });

  const finalSeeded = await prisma.appSetting.findUnique({
    where: { key: IYRC_FINAL_REALISASI_SEED_KEY },
  });

  if (finalSeeded) {
    return iyrcProject;
  }

  // 0. Bersihkan 6 baris pengeluaran manual lama (Nov 12-16, invoiceNumber null, program GABUNGAN)
  //    yang tumpang tindih dengan Pos 2 (MY-ROBOT), Pos 4 (Hotel 88), dan Pos 5 (Tiket/Visa)
  //    beserta jurnal tertautnya agar tidak terjadi double-counting.
  const legacyOverlapExpenses = await prisma.cashflowTransaction.findMany({
    where: {
      projectId: iyrcProject.id,
      type: "EXPENSE",
      invoiceNumber: null,
      iyrcProgram: "GABUNGAN",
      iyrcBudgetPos: { in: ["HOTEL", "MY_ROBOT", "TIKET_VISA"] },
      date: { lte: new Date("2026-11-17T23:59:59.999Z") },
    },
    select: { id: true, journalEntryId: true },
  });

  if (legacyOverlapExpenses.length > 0) {
    await prisma.$transaction(async (tx) => {
      const legacyIds = legacyOverlapExpenses.map((e) => e.id);
      const legacyJournalIds = legacyOverlapExpenses
        .map((e) => e.journalEntryId)
        .filter((jid): jid is string => Boolean(jid));

      await tx.cashflowTransaction.deleteMany({
        where: { id: { in: legacyIds } },
      });

      if (legacyJournalIds.length > 0) {
        await tx.journalEntry.deleteMany({
          where: { id: { in: legacyJournalIds } },
        });
      }
    }, { timeout: 25000, maxWait: 10000 });
  }

  // Ambil COA yang dibutuhkan untuk semua item seed (Pendapatan + Pos 2-5 + Bagian 8)
  const allSeedExpenses = [
    ...IYRC_CORE_EXPENSE_SEED_ITEMS,
    ...IYRC_ADDITIONAL_EXPENSE_ITEMS,
  ];
  const neededCodes = Array.from(
    new Set([
      ...IYRC_REVENUE_ITEMS.map((r) => r.defaultAccountCode),
      ...allSeedExpenses.map((e) => e.defaultAccountCode),
      "400.10.104",
    ])
  );
  const coaRows = await prisma.account.findMany({
    where: { code: { in: neededCodes } },
    select: { id: true, code: true },
  });
  const coaByCode = new Map(coaRows.map((a) => [a.code, a.id]));

  // 1. Pastikan 7 Pendapatan final ada & berstatus COMPLETED (+ Jurnal Umum)
  const existingIncomes = await prisma.cashflowTransaction.findMany({
    where: { projectId: iyrcProject.id, type: "INCOME" },
    select: {
      id: true,
      iyrcBudgetPos: true,
      amount: true,
      status: true,
      description: true,
      invoiceNumber: true,
      vendorName: true,
      accountId: true,
      journalEntryId: true,
    },
  });

  const idsToJournalSync: string[] = [];

  await prisma.$transaction(async (tx) => {
    // Tautkan Gretha jika ada transaksi lama yang belum punya iyrcBudgetPos
    const grethaTx = existingIncomes.find(
      (r) =>
        r.iyrcBudgetPos === "REV_GRETHA" ||
        Math.abs((Number(r.amount) || 0) - 47150000) < 1 ||
        r.description.toLowerCase().includes("greta") ||
        r.description.toLowerCase().includes("gretha")
    );
    if (grethaTx && (!grethaTx.iyrcBudgetPos || grethaTx.status !== "COMPLETED")) {
      await tx.cashflowTransaction.update({
        where: { id: grethaTx.id },
        data: {
          iyrcBudgetPos: "REV_GRETHA",
          iyrcProgram: "GRETHA",
          status: "COMPLETED",
          vendorName: grethaTx.vendorName || "Pemda Kab. Kupang",
          invoiceNumber: grethaTx.invoiceNumber || "INV/REX/SNT-IYRC/XI/2026/002",
          accountId: grethaTx.accountId || coaByCode.get("400.10.104") || null,
        },
      });
      grethaTx.iyrcBudgetPos = "REV_GRETHA";
      if (!grethaTx.journalEntryId) idsToJournalSync.push(grethaTx.id);
    }

    for (const rev of IYRC_REVENUE_ITEMS) {
      const existing = existingIncomes.find(
        (r) =>
          r.iyrcBudgetPos === rev.budgetPos ||
          (rev.invoiceNumber &&
            r.invoiceNumber?.trim().toLowerCase() === rev.invoiceNumber.trim().toLowerCase()) ||
          (rev.budgetPos === "REV_CHINDRA" &&
            r.description.toLowerCase().includes("chindra") &&
            Math.abs((Number(r.amount) || 0) - rev.amount) < 1)
      );

      if (existing) {
        if (existing.status !== "COMPLETED" || !existing.iyrcBudgetPos) {
          await tx.cashflowTransaction.update({
            where: { id: existing.id },
            data: {
              status: "COMPLETED",
              iyrcBudgetPos: rev.budgetPos,
              iyrcProgram: rev.program,
              accountId: existing.accountId || coaByCode.get(rev.defaultAccountCode) || null,
            },
          });
          idsToJournalSync.push(existing.id);
        } else if (!existing.journalEntryId) {
          idsToJournalSync.push(existing.id);
        }
        continue;
      }

      const created = await tx.cashflowTransaction.create({
        data: {
          projectId: iyrcProject.id,
          date: new Date(`${rev.defaultDate}T00:00:00.000Z`),
          type: "INCOME",
          amount: rev.amount,
          description: rev.description,
          category: rev.category,
          paymentMethod: "TRANSFER",
          status: "COMPLETED",
          vendorName: rev.vendorName,
          invoiceNumber: rev.invoiceNumber,
          currency: "IDR",
          accountId: coaByCode.get(rev.defaultAccountCode) || null,
          iyrcBudgetPos: rev.budgetPos,
          iyrcProgram: rev.program,
          createdById: userId || null,
        },
      });
      idsToJournalSync.push(created.id);
    }

    // 2. Pastikan seluruh 13 Pos 2-5 + 19 Biaya Tambahan (Bagian 8) ada & COMPLETED
    const existingExpenses = await tx.cashflowTransaction.findMany({
      where: { projectId: iyrcProject.id, type: "EXPENSE" },
      select: {
        id: true,
        date: true,
        amount: true,
        status: true,
        description: true,
        invoiceNumber: true,
        iyrcBudgetPos: true,
        iyrcProgram: true,
        accountId: true,
        journalEntryId: true,
      },
    });

    for (const item of allSeedExpenses) {
      const invLower = (item.invoiceNumber || "").trim().toLowerCase();
      const matched = existingExpenses.find((e) => {
        const eInv = (e.invoiceNumber || "").trim().toLowerCase();
        if (invLower && eInv === invLower) return true;
        const eDate = new Date(e.date).toISOString().split("T")[0];
        const sameAmount = Math.abs((Number(e.amount) || 0) - item.amount) < 1;
        const sameDate = eDate === item.date;
        const descMatch =
          e.description.toLowerCase().includes(item.description.toLowerCase().slice(0, 18)) ||
          (invLower && e.description.toLowerCase().includes(invLower));
        if (sameDate && sameAmount && (descMatch || e.iyrcBudgetPos === item.budgetPos)) {
          return true;
        }
        return sameAmount && descMatch;
      });

      if (matched) {
        // Pastikan status COMPLETED (misal Trainer MRT WW2611-00009 yang sebelumnya PENDING)
        if (
          matched.status !== "COMPLETED" ||
          !matched.iyrcProgram ||
          !matched.iyrcBudgetPos
        ) {
          await tx.cashflowTransaction.update({
            where: { id: matched.id },
            data: {
              status: "COMPLETED",
              iyrcBudgetPos: matched.iyrcBudgetPos || item.budgetPos,
              iyrcProgram: matched.iyrcProgram || item.program,
              accountId: matched.accountId || coaByCode.get(item.defaultAccountCode) || null,
            },
          });
          idsToJournalSync.push(matched.id);
        } else if (!matched.journalEntryId) {
          idsToJournalSync.push(matched.id);
        }
        continue;
      }

      const created = await tx.cashflowTransaction.create({
        data: {
          projectId: iyrcProject.id,
          date: new Date(`${item.date}T00:00:00.000Z`),
          type: "EXPENSE",
          amount: item.amount,
          description: item.proofNote
            ? `${item.description} (${item.proofNote})`
            : item.description,
          category: item.category,
          paymentMethod: item.paymentMethod,
          status: "COMPLETED",
          vendorName: item.vendorName,
          invoiceNumber: item.invoiceNumber,
          currency: item.currency,
          originalAmount: item.currency === "USD" ? item.originalAmount : null,
          exchangeRate: item.currency === "USD" ? item.exchangeRate : 1,
          accountId: coaByCode.get(item.defaultAccountCode) || null,
          iyrcBudgetPos: item.budgetPos,
          iyrcProgram: item.program,
          createdById: userId || null,
        },
      });
      idsToJournalSync.push(created.id);
    }

    await tx.appSetting.upsert({
      where: { key: IYRC_FINAL_REALISASI_SEED_KEY },
      update: { value: "true" },
      create: {
        key: IYRC_FINAL_REALISASI_SEED_KEY,
        value: "true",
        label: "Seed penuh realisasi IYRC (7 pendapatan + 13 pos inti + 19 biaya tambahan)",
      },
    });
  }, { timeout: 30000, maxWait: 10000 });

  // 3. Sinkronkan seluruh transaksi baru/upgrade ke Jurnal Umum satu per satu (aman dari timeout)
  const uniqueIds = Array.from(new Set(idsToJournalSync));
  for (const txId of uniqueIds) {
    try {
      await prisma.$transaction(async (tx) => {
        await syncCashflowTransactionToJournal(tx, txId, userId);
      }, { timeout: 20000, maxWait: 10000 });
    } catch (err) {
      console.error(`Warning: gagal sync jurnal IYRC untuk transaksi ${txId}:`, err);
    }
  }

  return iyrcProject;
}

/**
 * Helper terpadu untuk seluruh halaman Ruang Kerja Cashflow IYRC
 * (/cashflow, /cashflow/transactions, /cashflow/laporan, /cashflow/tunas-bangsa, /cashflow/gretha).
 */
export async function getIyrcWorkspaceData() {
  return getIyrcData();
}

/**
 * Memindahkan satu atau beberapa transaksi IYRC ke alokasi program tertentu
 * (misal memindahkan transaksi Tunas Bangsa yang sebelumnya belum ter-tag).
 */
export async function assignTransactionsToIyrcProgram(
  transactionIds: string[],
  program: "SNT" | "GRETHA" | "TUNAS_BANGSA" | "KIT_SNT" | "STAF_RE"
) {
  try {
    const { error: authError, session } = await checkAuth(CASHFLOW_WRITE_ROLES);
    if (authError || !session) {
      return { success: false, error: authError || "Unauthorized" };
    }
    const cleanIds = Array.from(new Set((transactionIds || []).filter(Boolean)));
    if (cleanIds.length === 0) {
      return { success: false, error: "Tidak ada transaksi yang dipilih" };
    }

    const updated = await prisma.cashflowTransaction.updateMany({
      where: { id: { in: cleanIds } },
      data: { iyrcProgram: program },
    });

    revalidatePath("/cashflow");
    revalidatePath("/cashflow/transactions");
    revalidatePath("/cashflow/laporan");
    revalidatePath("/cashflow/tunas-bangsa");
    revalidatePath("/cashflow/gretha");
    revalidatePath("/cashflow/iyrc");
    return { success: true, count: updated.count };
  } catch (error: any) {
    console.error("Error in assignTransactionsToIyrcProgram:", error);
    return { success: false, error: error?.message || "Gagal memperbarui alokasi program" };
  }
}

/**
 * Mengambil data proyek Cashflow IYRC, riwayat transaksi, dan daftar COA
 * untuk halaman Laba Rugi & RAB IYRC China 2026 (upNov26).
 */
export async function getIyrcData() {
  try {
    const { error: authError, session } = await checkAuth(CASHFLOW_READ_ROLES);
    if (authError) {
      return {
        unauthorized: true as const,
        error: authError,
        iyrcProject: null,
        iyrcTransactions: [],
        coaAccounts: [],
      };
    }

    let iyrcProject;
    try {
      iyrcProject = await ensureIyrcPnLCashflowSeeded(session?.user?.id);
    } catch (seedErr) {
      console.error("Warning: ensureIyrcPnLCashflowSeeded failed, falling back to project lookup:", seedErr);
      iyrcProject = await prisma.cashflowProject.upsert({
        where: { name: "IYRC" },
        update: {},
        create: {
          name: "IYRC",
          description: "Program International Youth Robotics and AI Competition (China 2026)",
        },
      });
    }

    const [iyrcTransactions, coaAccounts] = await Promise.all([
      prisma.cashflowTransaction.findMany({
        where: { projectId: iyrcProject.id },
        include: {
          project: true,
          account: {
            select: { id: true, code: true, name: true, type: true },
          },
          journalEntry: {
            select: { id: true, entryNumber: true, status: true },
          },
        },
        orderBy: { date: "desc" },
      }),
      prisma.account.findMany({
        where: {
          isActive: true,
          type: { in: ["REVENUE", "EXPENSE"] },
          NOT: { code: { endsWith: ".000" } },
        },
        orderBy: { code: "asc" },
        select: { id: true, code: true, name: true, type: true },
      }),
    ]);

    return {
      iyrcProject,
      iyrcTransactions,
      coaAccounts,
    };
  } catch (error) {
    console.error("Error in getIyrcData:", error);
    throw error;
  }
}

/**
 * Sinkronisasi ulang pendapatan & 13 biaya tambahan IYRC (upNov26) yang mungkin belum masuk/belum berjurnal.
 */
export async function resyncIyrcCashflowAndJournals() {
  try {
    const { error: authError, session } = await checkAuth(CASHFLOW_WRITE_ROLES);
    if (authError || !session) return { success: false, error: authError || "Unauthorized" };

    await prisma.appSetting.deleteMany({
      where: {
        key: {
          in: [
            IYRC_PNL_SEEDED_KEY,
            IYRC_UPNOV26_EXPENSES_SEEDED_KEY,
            IYRC_FINAL_REALISASI_SEED_KEY,
          ],
        },
      },
    });
    const iyrcProject = await ensureIyrcPnLCashflowSeeded(session.user.id);

    // Pastikan seluruh transaksi IYRC COMPLETED memiliki Jurnal Umum
    const completedTxs = await prisma.cashflowTransaction.findMany({
      where: {
        projectId: iyrcProject.id,
        status: "COMPLETED",
        journalEntryId: null,
      },
      select: { id: true },
    });

    for (const row of completedTxs) {
      await prisma.$transaction(async (tx) => {
        await syncCashflowTransactionToJournal(tx, row.id, session.user.id);
      }, { timeout: 20000, maxWait: 10000 });
    }

    revalidatePath("/cashflow/iyrc");
    revalidatePath("/cashflow/transactions");
    revalidatePath("/cashflow/laporan");
    revalidatePath("/cashflow/tunas-bangsa");
    revalidatePath("/cashflow/gretha");
    revalidatePath("/cashflow");
    revalidatePath("/jurnal");
    revalidatePath("/buku-besar");
    return { success: true };
  } catch (error: any) {
    console.error("Error in resyncIyrcCashflowAndJournals:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Sinkronkan nilai RAB di database dengan jumlah peserta aktual saat ini
 */
export async function syncRabToDatabase(countSiswa: number, countPendamping: number, skipRevalidate = false) {
  try {
    const { error: authError } = await checkAuth(CASHFLOW_WRITE_ROLES);
    if (authError) return { error: authError };
    await prisma.$transaction(async (tx) => {
      const currentItems = await tx.iyrcBudgetItem.findMany({ orderBy: { urutan: "asc" } });
      const { items, perPersonTravelFee, biayaKompetisiPerSiswa, biayaKompetisiPerPendamping } = calculateDynamicRab(
        countSiswa,
        countPendamping,
        currentItems
      );

      for (const item of items) {
        await tx.iyrcBudgetItem.update({
          where: { id: item.id },
          data: {
            volume: item.volume,
            tanggunganRobotic: item.tanggunganRobotic,
            tanggunganPeserta: item.tanggunganPeserta,
          },
        });
      }

      // Update biaya beban peserta aktual
      const allParticipants = await tx.iyrcParticipant.findMany();
      for (const p of allParticipants) {
        const biayaKompetisi = p.peran === "SISWA" ? biayaKompetisiPerSiswa : biayaKompetisiPerPendamping;
        const totalBiaya = biayaKompetisi + perPersonTravelFee;
        await tx.iyrcParticipant.update({
          where: { id: p.id },
          data: {
            biayaKompetisi,
            biayaPerjalananVisa: perPersonTravelFee,
            totalBiaya,
          },
        });
      }
    }, { timeout: 20000, maxWait: 10000 });

    if (!skipRevalidate) revalidatePath("/cashflow/iyrc");
    return { success: true };
  } catch (error: any) {
    console.error("Error syncing RAB:", error);
    return { error: error.message };
  }
}

/**
 * Tambah Peserta Baru (Siswa atau Pendamping)
 */
export async function addIyrcParticipant(data: {
  nama: string;
  peran: "SISWA" | "GURU_PENDAMPING";
  sntAsal: string;
  sekolahAsal?: string;
  nisnOrNip?: string;
  nomorPaspor?: string;
  catatan?: string;
}) {
  try {
    const { error: authError } = await checkAuth(CASHFLOW_WRITE_ROLES);
    if (authError) return { error: authError };
    // Hitung proyeksi biaya perjalanan saat peserta bertambah
    const allP = await prisma.iyrcParticipant.findMany();
    const newSiswa = allP.filter((p) => p.peran === "SISWA").length + (data.peran === "SISWA" ? 1 : 0);
    const newPendamping = allP.filter((p) => p.peran === "GURU_PENDAMPING").length + (data.peran === "GURU_PENDAMPING" ? 1 : 0);
    
    const { perPersonTravelFee, biayaKompetisiPerSiswa, biayaKompetisiPerPendamping } = calculateDynamicRab(newSiswa, newPendamping);
    const biayaKompetisi = data.peran === "SISWA" ? biayaKompetisiPerSiswa : biayaKompetisiPerPendamping;

    await prisma.iyrcParticipant.create({
      data: {
        nama: data.nama,
        peran: data.peran,
        sntAsal: data.sntAsal,
        sekolahAsal: data.sekolahAsal || null,
        nisnOrNip: data.nisnOrNip || null,
        nomorPaspor: data.nomorPaspor || null,
        biayaKompetisi,
        biayaPerjalananVisa: perPersonTravelFee,
        totalBiaya: biayaKompetisi + perPersonTravelFee,
        statusPembayaran: "BELUM_LUNAS",
        nominalTerbayar: 0,
        catatan: data.catatan || null,
      },
    });

    // Otomatis sinkronkan volume dan anggaran RAB
    await syncRabToDatabase(newSiswa, newPendamping);

    revalidatePath("/cashflow/iyrc");
    return { success: true };
  } catch (error: any) {
    console.error("Error adding participant:", error);
    return { error: error.message };
  }
}

/**
 * Update Data Peserta & Status Pembayaran
 */
export async function updateIyrcParticipant(
  id: string,
  data: {
    nama?: string;
    peran?: "SISWA" | "GURU_PENDAMPING";
    sntAsal?: string;
    sekolahAsal?: string;
    nisnOrNip?: string;
    nomorPaspor?: string;
    statusPembayaran?: "BELUM_LUNAS" | "CICILAN" | "LUNAS";
    nominalTerbayar?: number;
    catatan?: string;
  }
) {
  try {
    const { error: authError } = await checkAuth(CASHFLOW_WRITE_ROLES);
    if (authError) return { error: authError };
    const current = await prisma.iyrcParticipant.findUnique({ where: { id } });
    if (!current) throw new Error("Peserta tidak ditemukan");

    const peranChanged = data.peran && data.peran !== current.peran;

    await prisma.iyrcParticipant.update({
      where: { id },
      data,
    });

    if (peranChanged) {
      const allP = await prisma.iyrcParticipant.findMany();
      const countSiswa = allP.filter((p) => p.peran === "SISWA").length;
      const countPendamping = allP.filter((p) => p.peran === "GURU_PENDAMPING").length;
      await syncRabToDatabase(countSiswa, countPendamping);
    }

    revalidatePath("/cashflow/iyrc");
    return { success: true };
  } catch (error: any) {
    console.error("Error updating participant:", error);
    return { error: error.message };
  }
}

/**
 * Hapus Peserta (Otomatis menyesuaikan kembali RAB)
 */
export async function deleteIyrcParticipant(id: string) {
  try {
    const { error: authError } = await checkAuth(CASHFLOW_WRITE_ROLES);
    if (authError) return { error: authError };
    await prisma.iyrcParticipant.delete({ where: { id } });

    const allP = await prisma.iyrcParticipant.findMany();
    const countSiswa = allP.filter((p) => p.peran === "SISWA").length;
    const countPendamping = allP.filter((p) => p.peran === "GURU_PENDAMPING").length;

    await syncRabToDatabase(countSiswa, countPendamping);

    revalidatePath("/cashflow/iyrc");
    return { success: true };
  } catch (error: any) {
    console.error("Error deleting participant:", error);
    return { error: error.message };
  }
}

/**
 * Reset Data ke Format Terbaru PDF (4 Siswa & 2 Guru Pendamping – versi 5 Nov 2026)
 */
export async function resetIyrcToDefault() {
  try {
    const { error: authError } = await checkAuth(CASHFLOW_WRITE_ROLES);
    if (authError) return { error: authError };
    await prisma.$transaction(async (tx) => {
      await tx.iyrcParticipant.deleteMany();
      await tx.iyrcBudgetItem.deleteMany();

      await tx.iyrcParticipant.createMany({
        data: DEFAULT_IYRC_PARTICIPANTS,
      });
      await tx.iyrcBudgetItem.createMany({
        data: DEFAULT_IYRC_BUDGET_ITEMS,
      });
    });

    revalidatePath("/cashflow/iyrc");
    return { success: true };
  } catch (error: any) {
    console.error("Error resetting IYRC data:", error);
    return { error: error.message };
  }
}

/**
 * Sinkronkan data IYRC ke dokumen terbaru (RAB & Informasi Perjalanan versi 5 Nov 2026)
 * tanpa menghapus status pembayaran / nominal terbayar / paspor yang sudah diisi.
 * - Item RAB diganti seluruhnya sesuai PDF (nilai realisasi dipertahankan per kode).
 * - Peserta default ditambahkan / diperbarui berdasarkan nama.
 * - Peserta lama yang digantikan dihapus hanya jika belum ada pembayaran.
 */
export async function syncIyrcToLatestData(skipRevalidate = false) {
  try {
    const { error: authError } = await checkAuth(CASHFLOW_WRITE_ROLES);
    if (authError) return { error: authError };

    const keptReplaced: string[] = [];
    let countSiswa = 0;
    let countPendamping = 0;

    await prisma.$transaction(async (tx) => {
      // 1. Item RAB
      const oldItems = await tx.iyrcBudgetItem.findMany();
      const realisasiByCode = new Map(oldItems.map((i) => [i.code, i.realisasi || 0]));
      await tx.iyrcBudgetItem.deleteMany();
      await tx.iyrcBudgetItem.createMany({
        data: DEFAULT_IYRC_BUDGET_ITEMS.map((i) => ({ ...i, realisasi: realisasiByCode.get(i.code) || 0 })),
      });

      // 2. Peserta
      const existing = await tx.iyrcParticipant.findMany();

      for (const oldName of REPLACED_IYRC_PARTICIPANTS) {
        const p = existing.find((e) => e.nama === oldName);
        if (!p) continue;
        if ((p.nominalTerbayar || 0) > 0) {
          keptReplaced.push(p.nama);
        } else {
          await tx.iyrcParticipant.delete({ where: { id: p.id } });
        }
      }

      for (const d of DEFAULT_IYRC_PARTICIPANTS) {
        const match = existing.find((e) => e.nama.trim().toLowerCase() === d.nama.trim().toLowerCase());
        if (match) {
          await tx.iyrcParticipant.update({
            where: { id: match.id },
            data: { peran: d.peran, sntAsal: d.sntAsal, sekolahAsal: d.sekolahAsal },
          });
        } else {
          await tx.iyrcParticipant.create({ data: d });
        }
      }

      // 3. Hitung ulang volume & beban per peserta
      const allP = await tx.iyrcParticipant.findMany();
      countSiswa = allP.filter((p) => p.peran === "SISWA").length;
      countPendamping = allP.filter((p) => p.peran === "GURU_PENDAMPING").length;

      const currentItems = await tx.iyrcBudgetItem.findMany({ orderBy: { urutan: "asc" } });
      const { items, perPersonTravelFee, biayaKompetisiPerSiswa, biayaKompetisiPerPendamping } = calculateDynamicRab(
        countSiswa,
        countPendamping,
        currentItems
      );

      for (const item of items) {
        await tx.iyrcBudgetItem.update({
          where: { id: item.id },
          data: {
            volume: item.volume,
            tanggunganRobotic: item.tanggunganRobotic,
            tanggunganPeserta: item.tanggunganPeserta,
          },
        });
      }

      for (const p of allP) {
        const biayaKompetisi = p.peran === "SISWA" ? biayaKompetisiPerSiswa : biayaKompetisiPerPendamping;
        await tx.iyrcParticipant.update({
          where: { id: p.id },
          data: {
            biayaKompetisi,
            biayaPerjalananVisa: perPersonTravelFee,
            totalBiaya: biayaKompetisi + perPersonTravelFee,
          },
        });
      }
    }, { timeout: 20000, maxWait: 10000 });

    if (!skipRevalidate) revalidatePath("/cashflow/iyrc");
    return { success: true, countSiswa, countPendamping, keptReplaced };
  } catch (error: any) {
    console.error("Error syncing IYRC to latest data:", error);
    return { error: error.message };
  }
}
