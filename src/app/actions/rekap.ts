"use server";
import { sendEmail } from '@/lib/email';
import { getTransportLunasEmailHtml, getHonorLunasEmailHtml } from '@/lib/email-templates';

import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';


import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import {
  ADMIN_ONLY_ROLES,
  CASHFLOW_READ_ROLES,
  SNT_MANAGE_ROLES,
  checkAuth,
  hasAnyRole,
} from '@/lib/auth-check';
import { getAppSetting } from '@/app/actions/rab';
import { hitungTotalTransportRekap, hitungTransportDenganRumusBBMDanPlafon, TransportFormulaOptions } from '@/lib/transport';
import { buildSignedReceiptUrl } from '@/lib/receipt-link';
import {
  normalizeEntityCode,
  SntEntityCode,
  suggestEntityCodeForRabCode,
} from '@/lib/snt-doc-numbering';
import { allocateNextSntDocNumber } from '@/lib/snt-doc-numbering-server';


export async function getAvailableMonths(fasilitatorId: string) {
  const { error: authError, session } = await checkAuth();
  if (authError || !session) return [];
  if (!hasAnyRole(session.user.role, CASHFLOW_READ_ROLES)) {
    const fasil = await prisma.fasilitator.findUnique({ where: { id: fasilitatorId }, select: { userId: true } });
    if (!fasil || fasil.userId !== session.user.id) return [];
  }

  const laporan = await prisma.laporanKegiatan.findMany({
    where: { fasilitatorId },
    select: { date: true, rekapHonorariumId: true }
  });

  const monthsMap = new Map<string, { total: number, unbilled: number }>();
  
  for (const lap of laporan) {
    const d = new Date(lap.date);
    const monthStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    
    if (!monthsMap.has(monthStr)) {
      monthsMap.set(monthStr, { total: 0, unbilled: 0 });
    }
    const current = monthsMap.get(monthStr)!;
    current.total += 1;
    if (!lap.rekapHonorariumId) {
      current.unbilled += 1;
    }
  }

  return Array.from(monthsMap.entries()).map(([month, data]) => ({
    month,
    ...data
  })).sort((a, b) => b.month.localeCompare(a.month));
}

export async function createRekapBulanan(fasilitatorId: string, bulan: string) {
  const { error: authError, session } = await checkAuth();
  if (authError || !session) throw new Error(authError || 'Unauthorized');
  if (!hasAnyRole(session.user.role, SNT_MANAGE_ROLES)) {
    const fasil = await prisma.fasilitator.findUnique({ where: { id: fasilitatorId }, select: { userId: true } });
    if (!fasil || fasil.userId !== session.user.id) {
      throw new Error('Forbidden');
    }
  }

  // bulan = 'YYYY-MM'
  const [year, month] = bulan.split('-');
  
  const startDate = new Date(parseInt(year), parseInt(month) - 1, 1);
  const endDate = new Date(parseInt(year), parseInt(month), 0, 23, 59, 59);

  // Cari semua laporan di bulan ini yang belum direkap
  const rekap = await prisma.$transaction(async (tx) => {
    const laporan = await tx.laporanKegiatan.findMany({
      where: {
        fasilitatorId,
        rekapHonorariumId: null,
        date: {
          gte: startDate,
          lte: endDate
        }
      }
    });

    if (laporan.length === 0) {
      throw new Error('Tidak ada laporan yang bisa direkap untuk bulan ini');
    }

    const totalJPIntra = laporan.reduce((sum, lap) => sum + (lap.jumlahJPIntra || 0), 0);
    const totalJPEkstra = laporan.reduce((sum, lap) => sum + (lap.jumlahJPEkstra || 0), 0);
    const totalJP = totalJPIntra + totalJPEkstra;
    const totalHonor = totalJP * 65000;

    const created = await tx.rekapHonorarium.create({
      data: {
        fasilitatorId,
        bulan,
        totalJP,
        totalJPIntra,
        totalJPEkstra,
        totalHonor,
        status: 'DRAFT',
      }
    });

    await tx.laporanKegiatan.updateMany({
      where: {
        id: { in: laporan.map(l => l.id) }
      },
      data: {
        rekapHonorariumId: created.id
      }
    });

    return created;
  });

  revalidatePath('/portal/rekap');
  return rekap;
}

export async function submitRekapBulanan(rekapId: string, fileUrl: string) {
  const { error: authError, session } = await checkAuth();
  if (authError || !session) throw new Error(authError || 'Unauthorized');

  const rekap = await prisma.rekapHonorarium.findUnique({
    where: { id: rekapId },
    include: { fasilitator: true }
  });

  if (!rekap) throw new Error('Rekap tidak ditemukan');
  if (!hasAnyRole(session.user.role, SNT_MANAGE_ROLES) && rekap.fasilitator?.userId !== session.user.id) {
    throw new Error('Forbidden');
  }



  const updated = await prisma.rekapHonorarium.update({
    where: { id: rekapId },
    data: {
      filePdf: fileUrl,
      status: 'SUBMITTED'
    }
  });

  revalidatePath('/portal/rekap');
  revalidatePath('/dashboard-rab');
  return updated;
}



export async function getAdminTransportRecap() {
  const { error: authError } = await checkAuth(CASHFLOW_READ_ROLES);
  if (authError) return [];

  const laporanList = await prisma.laporanKegiatan.findMany({
    where: {
      OR: [
        { biayaTransport: { gt: 0 } },
        { biayaTransportLaut: { gt: 0 } }
      ],
      statusTransport: 'PENDING'
    },
    include: {
      fasilitator: true
    },
    orderBy: { date: 'asc' }
  });

  return laporanList;
}

async function findTransportPindahRabItem(
  db: Pick<typeof prisma, 'rabItem'>
) {
  return (
    (await db.rabItem.findFirst({
      where: {
        code: '3a',
        category: { name: { startsWith: 'B.' } },
      },
    })) ||
    (await db.rabItem.findFirst({
      where: { name: { contains: 'Perjalanan Pindah Fasilitator', mode: 'insensitive' } },
    }))
  );
}

export async function markTransportPaid(laporanId: string, buktiUrl: string) {
  const { error: authError, session } = await checkAuth(SNT_MANAGE_ROLES);
  if (authError || !session) throw new Error(authError || 'Unauthorized');
  const userId = session.user.id;

  await prisma.$transaction(async (tx) => {
    const lap = await tx.laporanKegiatan.update({
      where: { id: laporanId },
      data: { 
        statusTransport: 'PAID',
        buktiTransferTransport: buktiUrl 
      }
    });

    const rabItem = await findTransportPindahRabItem(tx);

    if (rabItem) {
      await tx.expenseRequest.create({
        data: {
          rabItemId: rabItem.id,
          amount: (lap.biayaTransport || 0) + (lap.biayaTransportLaut || 0),
          description: `Transport Mengajar Fasilitator - ${lap.topic}`,
          receiptUrl: buktiUrl,
          paymentReceiptUrl: buktiUrl,
          status: 'APPROVED',
          realizationType: 'REAL',
          date: lap.date || new Date(),
          createdById: userId,
          fasilitatorId: lap.fasilitatorId,
        }
      });
    }
  });

  revalidatePath('/fasilitator/transport');
  revalidatePath('/dashboard-rab');
  revalidatePath('/laporan-pengeluaran');
  revalidatePath('/pelaporan-swakelola');
  revalidatePath('/laporan/kka-snt');
}

export async function adminGenerateInvoiceHonor(rekapId: string) {
  const { error: authError, session } = await checkAuth(SNT_MANAGE_ROLES);
  if (authError || !session) throw new Error(authError || 'Unauthorized');
  const userId = session.user.id;

  const updated = await prisma.$transaction(async (tx) => {
    const rekap = await tx.rekapHonorarium.findUnique({
      where: { id: rekapId },
      include: { fasilitator: true }
    });

    if (!rekap) throw new Error('Rekap tidak ditemukan');
    
    if (rekap.status === 'APPROVED') {
      return rekap;
    }

    const rabItem = await tx.rabItem.findFirst({
      where: { name: { contains: 'Honor', mode: 'insensitive' } }
    });

    if (rabItem) {
      await tx.expenseRequest.create({
        data: {
          rabItemId: rabItem.id,
          amount: rekap.totalHonor,
          description: `Honor Pengajar - Bulan ${rekap.bulan} (${rekap.totalJP} JP)`,
          receiptUrl: rekap.filePdf,
          status: 'PENDING',
          createdById: userId,
          fasilitatorId: rekap.fasilitatorId,
        }
      });
    }

    return tx.rekapHonorarium.update({
      where: { id: rekapId },
      data: {
        status: 'APPROVED'
      }
    });
  });

  revalidatePath('/fasilitator/rekap-honor');
  revalidatePath('/dashboard-rab');
  return updated;
}

export async function cancelTransportPaid(laporanId: string) {
  const { error: authError, session } = await checkAuth(ADMIN_ONLY_ROLES);
  if (authError || !session?.user?.id) throw new Error(authError || 'Unauthorized');

  const lap = await prisma.laporanKegiatan.findUnique({
    where: { id: laporanId }
  });

  if (!lap) throw new Error('Laporan tidak ditemukan');

  if (lap.statusTransport === 'PAID') {
    // Attempt to delete associated expense request if any
    if (lap.buktiTransferTransport) {
      await prisma.expenseRequest.deleteMany({
        where: {
          fasilitatorId: lap.fasilitatorId,
          receiptUrl: lap.buktiTransferTransport,
          description: { contains: 'Transport Mengajar' }
        }
      });
    }

    await prisma.laporanKegiatan.update({
      where: { id: laporanId },
      data: {
        statusTransport: 'PENDING',
        buktiTransferTransport: null
      }
    });

    revalidatePath('/', 'layout');
    return { success: true };
  }
  return { error: 'Status bukan PAID' };
}


export async function createRekapManual(
  fasilitatorId: string, 
  bulan: string, 
  totalJP: number, 
  totalHonor: number, 
  jumlahSesi: number, 
  totalJPIntra?: number, 
  totalJPEkstra?: number,
  totalTransport?: number | null
) {
  const { error: authError } = await checkAuth(SNT_MANAGE_ROLES);
  if (authError) throw new Error(authError);
  
  // Create RekapHonorarium directly with SUBMITTED status
  // so admin can generate invoice immediately.
  const rekap = await prisma.rekapHonorarium.create({
    data: {
      fasilitatorId,
      bulan,
      totalJP,
      totalJPIntra: totalJPIntra || 0,
      totalJPEkstra: totalJPEkstra || 0,
      jumlahSesi,
      totalHonor,
      totalTransport: totalTransport !== undefined ? totalTransport : null,
      status: 'SUBMITTED',
    }
  });

  // Otomatis tautkan laporan mingguan pada bulan ini yang belum tertaut
  const [y, m] = bulan.split('-');
  const startDate = new Date(parseInt(y), parseInt(m) - 1, 1);
  const endDate = new Date(parseInt(y), parseInt(m), 0, 23, 59, 59);

  await prisma.laporanKegiatan.updateMany({
    where: {
      fasilitatorId,
      date: { gte: startDate, lte: endDate },
      rekapHonorariumId: null
    },
    data: {
      rekapHonorariumId: rekap.id
    }
  });

  await syncSingleRekapToRabExpenses(rekap.id);
  revalidatePath('/fasilitator/rekap-honor');
  revalidatePath('/portal/rekap');
  return rekap;
}

export async function copyRekapFromPreviousMonth(
  sourceBulan: string, 
  targetBulan: string, 
  newSesi: number,
  selectedFasilIds?: string[]
) {
  const { error: authError } = await checkAuth(SNT_MANAGE_ROLES);
  if (authError) throw new Error(authError);
  
  // 1. Ambil rekap di sourceBulan
  const sourceRekaps = await prisma.rekapHonorarium.findMany({
    where: {
      bulan: sourceBulan,
      ...(selectedFasilIds && selectedFasilIds.length > 0 ? { fasilitatorId: { in: selectedFasilIds } } : {})
    },
    include: { fasilitator: true }
  });

  if (sourceRekaps.length === 0) {
    throw new Error(`Tidak ditemukan data rekap pada bulan sumber (${sourceBulan})`);
  }

  // 2. Cek rekap yang sudah ada di targetBulan agar tidak duplikat
  const existingTarget = await prisma.rekapHonorarium.findMany({
    where: { bulan: targetBulan },
    select: { fasilitatorId: true }
  });
  const existingFasilIds = new Set(existingTarget.map(r => r.fasilitatorId));

  const toCreate = sourceRekaps.filter(r => !existingFasilIds.has(r.fasilitatorId));
  if (toCreate.length === 0) {
    throw new Error(`Semua fasilitator pada bulan ${sourceBulan} sudah memiliki rekap di bulan ${targetBulan}`);
  }

  const [y, m] = targetBulan.split('-');
  const startDate = new Date(parseInt(y), parseInt(m) - 1, 1);
  const endDate = new Date(parseInt(y), parseInt(m), 0, 23, 59, 59);

  const results = [];
  for (const src of toCreate) {
    const oldSesi = src.jumlahSesi || 3;
    const ratio = oldSesi > 0 ? newSesi / oldSesi : 1;

    const newIntra = Math.round((src.totalJPIntra || 0) * ratio);
    const newEkstra = Math.round((src.totalJPEkstra || 0) * ratio);
    const newTotalJP = newIntra + newEkstra;
    const rate = src.totalJP > 0 ? Math.round(src.totalHonor / src.totalJP) : 65000;
    const newHonor = newTotalJP * rate;

    let newTransport: number | null = null;
    if (src.totalTransport !== null && src.totalTransport !== undefined) {
      newTransport = Math.round(src.totalTransport * ratio);
    }

    const created = await prisma.rekapHonorarium.create({
      data: {
        fasilitatorId: src.fasilitatorId,
        bulan: targetBulan,
        jumlahSesi: newSesi,
        totalJPIntra: newIntra,
        totalJPEkstra: newEkstra,
        totalJP: newTotalJP,
        totalHonor: newHonor,
        totalTransport: newTransport,
        status: 'SUBMITTED',
      }
    });

    // Otomatis tautkan laporan mingguan pada bulan ini jika ada
    await prisma.laporanKegiatan.updateMany({
      where: {
        fasilitatorId: src.fasilitatorId,
        date: { gte: startDate, lte: endDate },
        rekapHonorariumId: null
      },
      data: {
        rekapHonorariumId: created.id
      }
    });

    await syncSingleRekapToRabExpenses(created.id);
    results.push(created);
  }

  revalidatePath('/fasilitator/rekap-honor');
  revalidatePath('/portal/rekap');
  return {
    success: true,
    createdCount: results.length,
    skippedCount: sourceRekaps.length - toCreate.length
  };
}


export async function deleteRekap(id: string) {
  const { error: authError } = await checkAuth(ADMIN_ONLY_ROLES);
  if (authError) throw new Error(authError);

  await prisma.$transaction(async (tx) => {
    const rekap = await tx.rekapHonorarium.findUnique({ where: { id } });
    if (!rekap) throw new Error('Rekap tidak ditemukan');

    if (
      rekap.status === 'APPROVED' ||
      Boolean(rekap.buktiPembayaranHonor) ||
      Boolean(rekap.buktiPembayaranTransport)
    ) {
      throw new Error(
        'Rekap yang sudah berstatus APPROVED atau sudah memiliki bukti transfer tidak dapat dihapus agar histori pembayaran dan tautan bukti tidak hilang.'
      );
    }

    // Unlink LaporanKegiatan if any
    await tx.laporanKegiatan.updateMany({
      where: { rekapHonorariumId: id },
      data: { rekapHonorariumId: null }
    });

    // Delete ExpenseRequest if any
    await tx.expenseRequest.deleteMany({
      where: {
        OR: [
          ...(rekap.filePdf ? [{ receiptUrl: rekap.filePdf }] : []),
          { description: { contains: `(RekapID: ${id})` } }
        ]
      }
    });

    await tx.rekapHonorarium.delete({
      where: { id }
    });
  });

  revalidatePath('/fasilitator/rekap-honor');
  revalidatePath('/portal/rekap');
}




export async function generateKwitansiHonor(
  rekapId: string,
  inputNoUrut?: string,
  inputTanggal?: string,
  forceNew: boolean = false,
  entityCode: SntEntityCode = 'MTC'
) {
  try {
    const { error: authError } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError) return { error: authError };

    const existing = await prisma.kwitansiRecord.findFirst({ where: { rekapId, tipeKwitansi: 'HONOR' } });
    if (existing && !existing.noKwitansi.includes('TEMP') && existing.noKwitansi !== '' && !forceNew) {
      return JSON.parse(JSON.stringify(existing));
    }

    const rekap = await prisma.rekapHonorarium.findUnique({
      where: { id: rekapId },
      include: { fasilitator: true }
    });
    if (!rekap) return { error: "Rekap not found" };

    const perihal = `Honorarium Fasilitator ${rekap.fasilitator.namaLengkap} - Bulan ${rekap.bulan}`;
    const d = inputTanggal ? new Date(inputTanggal) : new Date();
    const safeDate = Number.isNaN(d.getTime()) ? new Date() : d;
    const preferredSeq = inputNoUrut ? Number.parseInt(inputNoUrut, 10) : undefined;

    const kwitansi = await prisma.$transaction(async (tx) => {
      const allocated = await allocateNextSntDocNumber(tx, {
        kind: 'KW',
        entityCode: normalizeEntityCode(entityCode),
        date: safeDate,
        preferredSeq: Number.isFinite(preferredSeq) ? preferredSeq : undefined,
        excludeRecordId: existing?.id,
      });

      if (existing) {
        return tx.kwitansiRecord.update({
          where: { id: existing.id },
          data: {
            noKwitansi: allocated.docNumber,
            entityCode: allocated.entityCode,
            owner: allocated.defaultOwner,
            tanggal: safeDate,
            perihal,
            nominal: rekap.totalHonor,
          },
        });
      }

      return tx.kwitansiRecord.create({
        data: {
          noKwitansi: allocated.docNumber,
          entityCode: allocated.entityCode,
          owner: allocated.defaultOwner,
          perihal,
          nominal: rekap.totalHonor,
          rekapId: rekap.id,
          tanggal: safeDate,
          tipeKwitansi: 'HONOR',
        },
      });
    }, { maxWait: 10000, timeout: 20000 });

    revalidatePath('/fasilitator/rekap-honor');
    revalidatePath('/laporan-paket');
    return JSON.parse(JSON.stringify(kwitansi));
  } catch (error: any) {
    console.error('Error in generateKwitansiHonor:', error);
    return { error: error.message || 'Unknown error in generateKwitansiHonor' };
  }
}

export async function generateKwitansiExpense(
  expenseId: string,
  inputNoUrut?: string,
  inputTanggal?: string,
  forceNew: boolean = false,
  entityCode?: SntEntityCode
) {
  try {
    const { error: authError } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError) return { error: authError };

    const existing = await prisma.kwitansiRecord.findFirst({ where: { expenseId } });
    if (existing && !existing.noKwitansi.includes('TEMP') && existing.noKwitansi !== '' && !forceNew) {
      return JSON.parse(JSON.stringify(existing));
    }

    const expense = await prisma.expenseRequest.findUnique({
      where: { id: expenseId },
      include: { rabItem: true, fasilitator: true }
    });
    if (!expense) return { error: "Expense not found" };

    const perihal = `${expense.description} - ${expense.rabItem.name}`;
    const d = inputTanggal ? new Date(inputTanggal) : (expense.date || new Date());
    const safeDate = Number.isNaN(d.getTime()) ? new Date() : d;
    const preferredSeq = inputNoUrut ? Number.parseInt(inputNoUrut, 10) : undefined;
    const resolvedEntity = entityCode
      ? normalizeEntityCode(entityCode)
      : suggestEntityCodeForRabCode(expense.rabItem?.code);

    const kwitansi = await prisma.$transaction(async (tx) => {
      const allocated = await allocateNextSntDocNumber(tx, {
        kind: 'KW',
        entityCode: resolvedEntity,
        date: safeDate,
        preferredSeq: Number.isFinite(preferredSeq) ? preferredSeq : undefined,
        excludeRecordId: existing?.id,
      });

      if (existing) {
        return tx.kwitansiRecord.update({
          where: { id: existing.id },
          data: {
            noKwitansi: allocated.docNumber,
            entityCode: allocated.entityCode,
            owner: allocated.defaultOwner,
            tanggal: safeDate,
            perihal,
            nominal: expense.amount,
          },
        });
      }

      return tx.kwitansiRecord.create({
        data: {
          noKwitansi: allocated.docNumber,
          entityCode: allocated.entityCode,
          owner: allocated.defaultOwner,
          perihal,
          nominal: expense.amount,
          expenseId: expense.id,
          tanggal: safeDate,
        },
      });
    }, { maxWait: 10000, timeout: 20000 });

    revalidatePath('/pengeluaran');
    revalidatePath('/dashboard-rab');
    revalidatePath('/laporan-paket');
    return JSON.parse(JSON.stringify(kwitansi));
  } catch (error: any) {
    console.error('[KwitansiExpense] Error:', error);
    return { error: error.message || 'Unknown error in generateKwitansiExpense' };
  }
}

export async function generateKwitansiTransportBulanan(
  rekapId: string,
  inputNoUrut?: string,
  inputTanggal?: string,
  forceNew: boolean = false,
  entityCode: SntEntityCode = 'MTC'
) {
  try {
    const { error: authError } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError) return { error: authError };

    const existing = await prisma.kwitansiRecord.findFirst({
      where: { rekapId, tipeKwitansi: 'TRANSPORT' }
    });
    if (existing && !existing.noKwitansi.includes('TEMP') && existing.noKwitansi !== '' && !forceNew) {
      return JSON.parse(JSON.stringify(existing));
    }

    const rekap = await prisma.rekapHonorarium.findUnique({
      where: { id: rekapId },
      include: { fasilitator: true, laporan: true }
    });
    if (!rekap) return { error: "Rekap tidak ditemukan" };

    const totalTransport = hitungTotalTransportRekap(rekap);
    if (totalTransport <= 0) return { error: "Total transport adalah 0, tidak bisa generate kwitansi." };

    const perihal = `Transport Mengajar Fasilitator ${rekap.fasilitator.namaLengkap} - Bulan ${rekap.bulan}`;
    const d = inputTanggal ? new Date(inputTanggal) : new Date();
    const safeDate = Number.isNaN(d.getTime()) ? new Date() : d;
    const preferredSeq = inputNoUrut ? Number.parseInt(inputNoUrut, 10) : undefined;

    const kwitansi = await prisma.$transaction(async (tx) => {
      const allocated = await allocateNextSntDocNumber(tx, {
        kind: 'KW',
        entityCode: normalizeEntityCode(entityCode),
        date: safeDate,
        preferredSeq: Number.isFinite(preferredSeq) ? preferredSeq : undefined,
        excludeRecordId: existing?.id,
      });

      if (existing) {
        return tx.kwitansiRecord.update({
          where: { id: existing.id },
          data: {
            noKwitansi: allocated.docNumber,
            entityCode: allocated.entityCode,
            owner: allocated.defaultOwner,
            tanggal: safeDate,
            perihal,
            nominal: totalTransport,
          },
        });
      }

      return tx.kwitansiRecord.create({
        data: {
          noKwitansi: allocated.docNumber,
          entityCode: allocated.entityCode,
          owner: allocated.defaultOwner,
          perihal,
          nominal: totalTransport,
          rekapId: rekap.id,
          tanggal: safeDate,
          tipeKwitansi: 'TRANSPORT',
        },
      });
    }, { maxWait: 10000, timeout: 20000 });

    revalidatePath('/fasilitator/rekap-honor');
    revalidatePath('/laporan-paket');
    return JSON.parse(JSON.stringify(kwitansi));
  } catch (error: any) {
    console.error('Error in generateKwitansiTransportBulanan:', error);
    return { error: error.message || 'Unknown error in generateKwitansiTransportBulanan' };
  }
}

export async function generateInvoiceExpense(
  expenseId: string,
  inputNoUrut?: string,
  inputTanggal?: string,
  forceNew: boolean = false,
  entityCode?: SntEntityCode
) {
  try {
    const { error: authError } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError) return { error: authError };

    const existing = await prisma.invoiceRecord.findFirst({ where: { expenseId } });
    if (existing && !existing.noInvoice.includes('TEMP') && existing.noInvoice !== '' && !forceNew) {
      return JSON.parse(JSON.stringify(existing));
    }

    const expense = await prisma.expenseRequest.findUnique({
      where: { id: expenseId },
      include: { rabItem: true, fasilitator: true }
    });
    if (!expense) return { error: "Expense not found" };

    const perihal = `${expense.description} - ${expense.rabItem.name}`;
    const d = inputTanggal ? new Date(inputTanggal) : (expense.date || new Date());
    const safeDate = Number.isNaN(d.getTime()) ? new Date() : d;
    const preferredSeq = inputNoUrut ? Number.parseInt(inputNoUrut, 10) : undefined;
    const resolvedEntity = entityCode
      ? normalizeEntityCode(entityCode)
      : suggestEntityCodeForRabCode(expense.rabItem?.code);

    const inv = await prisma.$transaction(async (tx) => {
      const allocated = await allocateNextSntDocNumber(tx, {
        kind: 'INV',
        entityCode: resolvedEntity,
        date: safeDate,
        preferredSeq: Number.isFinite(preferredSeq) ? preferredSeq : undefined,
      });

      if (existing) {
        return tx.invoiceRecord.update({
          where: { id: existing.id },
          data: {
            noInvoice: allocated.docNumber,
            entityCode: allocated.entityCode,
            owner: allocated.defaultOwner,
            tanggal: safeDate,
            perihal,
            nominal: expense.amount,
          },
        });
      }

      return tx.invoiceRecord.create({
        data: {
          noInvoice: allocated.docNumber,
          entityCode: allocated.entityCode,
          owner: allocated.defaultOwner,
          perihal,
          nominal: expense.amount,
          expenseId: expense.id,
          tanggal: safeDate,
        },
      });
    }, { maxWait: 10000, timeout: 20000 });

    revalidatePath('/pengeluaran');
    revalidatePath('/dashboard-rab');
    revalidatePath('/laporan-paket');
    return JSON.parse(JSON.stringify(inv));
  } catch (error: any) {
    console.error('Error in generateInvoiceExpense:', error);
    return { error: error.message || 'Unknown error in generateInvoiceExpense' };
  }
}


export async function uploadBuktiRekap(
  rekapId: string,
  urlHonor?: string,
  urlTransport?: string,
  kontakWhatsApp?: string
) {
  try {
    const { error: authError, session } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError || !session?.user?.id) throw new Error(authError || 'Unauthorized');

    const currentUser = { id: session.user.id };

    const rekap = await prisma.rekapHonorarium.findUnique({
      where: { id: rekapId },
      include: { fasilitator: true, laporan: true }
    });
    
    if (!rekap) throw new Error("Rekap tidak ditemukan");

    // Simpan perubahan nomor WhatsApp fasilitator bila diisi/diubah pada form upload
    if (kontakWhatsApp !== undefined) {
      const cleanKontak = kontakWhatsApp.trim();
      if (cleanKontak && cleanKontak !== (rekap.fasilitator?.kontak || '')) {
        await prisma.fasilitator.update({
          where: { id: rekap.fasilitatorId },
          data: { kontak: cleanKontak }
        });
      }
    }

    // Lakukan update URL bukti di RekapHonorarium
    const updateData: any = {};
    if (urlHonor) {
      updateData.buktiPembayaranHonor = urlHonor;
    }
    if (urlTransport) {
      updateData.buktiPembayaranTransport = urlTransport;
    }
    const hasHonor = Boolean(urlHonor || rekap.buktiPembayaranHonor);
    const totalTransportVal = hitungTotalTransportRekap(rekap);
    const needsTransport = totalTransportVal > 0;
    const hasTransport = Boolean(urlTransport || rekap.buktiPembayaranTransport);
    if (hasHonor && (!needsTransport || hasTransport)) {
      updateData.status = 'APPROVED';
    }
    
    await prisma.rekapHonorarium.update({
      where: { id: rekapId },
      data: updateData
    });

    if (urlTransport && rekap.laporan && rekap.laporan.length > 0) {
      await prisma.laporanKegiatan.updateMany({
        where: { rekapHonorariumId: rekapId },
        data: {
          statusTransport: 'PAID',
          buktiTransferTransport: urlTransport
        }
      });
    }

    // Otomatis buat Pengeluaran Lapangan (ExpenseRequest) untuk memotong RAB
    // 1. Potong RAB Honorarium Fasilitator Koding & KA
    if (urlHonor) {
      const honorRabItem = await prisma.rabItem.findFirst({
        where: { name: { contains: 'Fasilitator Koding & KA', mode: 'insensitive' } }
      });
      
      if (honorRabItem) {
        // Cek apakah sudah pernah dipotong
        const descText = `Honorarium ${rekap.fasilitator.namaLengkap} - Bulan ${rekap.bulan} (RekapID: ${rekap.id})`;
        const existingExpense = await prisma.expenseRequest.findFirst({
          where: { description: descText }
        });
        
        if (!existingExpense) {
          await prisma.expenseRequest.create({
            data: {
              rabItemId: honorRabItem.id,
              amount: rekap.totalHonor,
              description: descText,
              paymentReceiptUrl: urlHonor,
              receiptUrl: urlHonor,
              status: 'APPROVED',
              realizationType: 'REAL',
              createdById: currentUser.id,
              approvedById: currentUser.id,
              fasilitatorId: rekap.fasilitatorId,
              date: new Date()
            }
          });
        } else {
          // Update receipt url if it already existed
          await prisma.expenseRequest.update({
            where: { id: existingExpense.id },
            data: {
              paymentReceiptUrl: urlHonor,
              receiptUrl: urlHonor,
              amount: rekap.totalHonor,
              status: 'APPROVED'
            }
          });
        }
      }
    }

    // 2. Potong RAB Transport Pindah Fasilitator (B.3a) untuk Transportasi Fasilitator
    if (urlTransport) {
      const totalTransport = hitungTotalTransportRekap(rekap);
      
      if (totalTransport > 0) {
        const transportRabItem = await findTransportPindahRabItem(prisma);
        
        if (transportRabItem) {
          const descText = `Transportasi ${rekap.fasilitator.namaLengkap} - Bulan ${rekap.bulan} (RekapID: ${rekap.id})`;
          const existingExpense = await prisma.expenseRequest.findFirst({
            where: { description: descText }
          });
          
          if (!existingExpense) {
            await prisma.expenseRequest.create({
              data: {
                rabItemId: transportRabItem.id,
                amount: totalTransport,
                description: descText,
                paymentReceiptUrl: urlTransport,
                receiptUrl: urlTransport,
                status: 'APPROVED',
                realizationType: 'REAL',
                createdById: currentUser.id,
                approvedById: currentUser.id,
                fasilitatorId: rekap.fasilitatorId,
                date: new Date()
              }
            });
          } else {
            await prisma.expenseRequest.update({
              where: { id: existingExpense.id },
              data: {
                rabItemId: transportRabItem.id,
                paymentReceiptUrl: urlTransport,
                receiptUrl: urlTransport,
                amount: totalTransport,
                status: 'APPROVED',
                realizationType: 'REAL',
              }
            });
          }
        }
      }
    }

    revalidatePath('/fasilitator/rekap-honor');
    revalidatePath('/fasilitator/laporan-bulanan');
    revalidatePath('/dashboard-rab');
    revalidatePath('/laporan-pengeluaran');
    return {
      success: true,
      shortUrlHonor: hasHonor ? buildSignedReceiptUrl(rekapId, 'h') : null,
      shortUrlTransport: hasTransport ? buildSignedReceiptUrl(rekapId, 't') : null,
    };
  } catch (error: any) {
    console.error('Error in uploadBuktiRekap:', error);
    return { error: error.message };
  }
}

export async function updateFasilitatorKontak(fasilitatorId: string, kontak: string) {
  try {
    const { error: authError, session } = await checkAuth(ADMIN_ONLY_ROLES);
    if (authError || !session) return { error: authError || "Unauthorized" };

    const updated = await prisma.fasilitator.update({
      where: { id: fasilitatorId },
      data: { kontak: kontak.trim() || null }
    });

    revalidatePath('/fasilitator/rekap-honor');
    revalidatePath('/fasilitator');
    return { success: true, kontak: updated.kontak };
  } catch (error: any) {
    console.error('Error in updateFasilitatorKontak:', error);
    return { error: error.message || 'Gagal memperbarui nomor kontak' };
  }
}


export async function adminUpdateTransportAmount(laporanId: string, biayaTransport: number, biayaTransportLaut: number) {
  const { error: authError, session } = await checkAuth(SNT_MANAGE_ROLES);
  if (authError || !session) throw new Error(authError || "Unauthorized");

  const updated = await prisma.laporanKegiatan.update({
    where: { id: laporanId },
    data: {
      biayaTransport: parseFloat(biayaTransport.toString()) || 0,
      biayaTransportLaut: parseFloat(biayaTransportLaut.toString()) || 0,
    }
  });

  revalidatePath('/fasilitator/laporan');
  return updated;
}

export async function getFasilitatorJpForMonth(fasilitatorId: string, bulan: string) {
  const { error: authError, session } = await checkAuth();
  if (authError || !session) return { totalJPIntra: 0, totalJPEkstra: 0, sesi: 0 };
  if (!hasAnyRole(session.user.role, CASHFLOW_READ_ROLES)) {
    const fasil = await prisma.fasilitator.findUnique({ where: { id: fasilitatorId }, select: { userId: true } });
    if (!fasil || fasil.userId !== session.user.id) return { totalJPIntra: 0, totalJPEkstra: 0, sesi: 0 };
  }
  if (!fasilitatorId || !bulan) return { totalJPIntra: 0, totalJPEkstra: 0, sesi: 0 };
  const [year, month] = bulan.split('-');
  const startDate = new Date(parseInt(year), parseInt(month) - 1, 1);
  const endDate = new Date(parseInt(year), parseInt(month), 0, 23, 59, 59);

  const laporan = await prisma.laporanKegiatan.findMany({
    where: {
      fasilitatorId,
      date: { gte: startDate, lte: endDate }
    }
  });

  const totalJPIntra = laporan.reduce((sum, lap) => sum + (lap.jumlahJPIntra || 0), 0);
  const totalJPEkstra = laporan.reduce((sum, lap) => sum + (lap.jumlahJPEkstra || 0), 0);
  const sesi = laporan.length;

  return { totalJPIntra, totalJPEkstra, sesi };
}

export async function getRekapTargetJp(bulanTahun?: string) {
  const { error: authError } = await checkAuth(CASHFLOW_READ_ROLES);
  if (authError) return [];
  // bulanTahun: 'YYYY-MM', default to current month
  let targetYear: number, targetMonth: number;
  if (bulanTahun) {
    const [y, m] = bulanTahun.split('-');
    targetYear = parseInt(y);
    targetMonth = parseInt(m);
  } else {
    const d = new Date();
    targetYear = d.getFullYear();
    targetMonth = d.getMonth() + 1;
  }

  const startDateBulan = new Date(targetYear, targetMonth - 1, 1);
  const endDateBulan = new Date(targetYear, targetMonth, 0, 23, 59, 59);

  // For 4 months logic (Sept - Dec 2026) -> we can just sum ALL Laporan for the "Realisasi Total"
  // Assuming the project started in Sept 2026.

  const fasilitators = await prisma.fasilitator.findMany({
    where: { isActive: true },
    orderBy: { namaLengkap: 'asc' }
  });

  // Fetch all laporan grouped by fasilitator
  const allLaporan = await prisma.laporanKegiatan.findMany({
    select: {
      fasilitatorId: true,
      date: true,
      jumlahJPIntra: true,
      jumlahJPEkstra: true
    }
  });

  const rekapData = fasilitators.map(f => {
    const targetBulan = f.targetJPBulan || 32;
    const targetTotal = f.targetJPTotal || 128;

    let realisasiBulan = 0;
    let realisasiTotal = 0;

    for (const lap of allLaporan) {
      if (lap.fasilitatorId === f.id) {
        const jp = (lap.jumlahJPIntra || 0) + (lap.jumlahJPEkstra || 0);
        realisasiTotal += jp;

        const d = new Date(lap.date);
        if (d.getFullYear() === targetYear && (d.getMonth() + 1) === targetMonth) {
          realisasiBulan += jp;
        }
      }
    }

    return {
      fasilitator: f,
      targetBulan,
      realisasiBulan,
      sisaBulan: Math.max(0, targetBulan - realisasiBulan),
      targetTotal,
      realisasiTotal,
      sisaTotal: Math.max(0, targetTotal - realisasiTotal),
      persenBulan: targetBulan > 0 ? Math.round((realisasiBulan / targetBulan) * 100) : 0,
      persenTotal: targetTotal > 0 ? Math.round((realisasiTotal / targetTotal) * 100) : 0
    };
  });

  return rekapData;
}

export async function updateTargetJpFasilitator(id: string, targetBulan: number, targetTotal: number) {
  const { error: authError } = await checkAuth(ADMIN_ONLY_ROLES);
  if (authError) throw new Error(authError);

  await prisma.fasilitator.update({
    where: { id },
    data: {
      targetJPBulan: targetBulan,
      targetJPTotal: targetTotal
    }
  })
}

export async function syncLaporanToRekap(rekapId: string) {
  const { error: authError } = await checkAuth(SNT_MANAGE_ROLES);
  if (authError) throw new Error(authError);

  const rekap = await prisma.rekapHonorarium.findUnique({
    where: { id: rekapId }
  });

  if (!rekap) throw new Error("Rekap tidak ditemukan");

  const [y, m] = rekap.bulan.split('-');
  const startDate = new Date(parseInt(y), parseInt(m) - 1, 1);
  const endDate = new Date(parseInt(y), parseInt(m), 0, 23, 59, 59);

  // Cari draft rekap lain milik fasilitator di bulan yang sama (jika ada) untuk diambil laporannya
  const draftRekaps = await prisma.rekapHonorarium.findMany({
    where: {
      fasilitatorId: rekap.fasilitatorId,
      bulan: rekap.bulan,
      id: { not: rekap.id },
      status: 'DRAFT'
    }
  });
  const draftIds = draftRekaps.map(d => d.id);

  // Cari semua laporan di bulan ini (baik yang belum tertaut, tertaut ke rekap ini, atau tertaut ke draft)
  const reports = await prisma.laporanKegiatan.findMany({
    where: {
      fasilitatorId: rekap.fasilitatorId,
      date: {
        gte: startDate,
        lte: endDate
      },
      OR: [
        { rekapHonorariumId: null },
        { rekapHonorariumId: rekap.id },
        ...(draftIds.length > 0 ? [{ rekapHonorariumId: { in: draftIds } }] : [])
      ]
    },
    orderBy: { date: 'asc' }
  });

  if (reports.length === 0) {
    return 0;
  }

  // Hitung pembagian JP dari rekap manual secara merata ke seluruh laporan yang ada
  const totalIntra = rekap.totalJPIntra || (rekap.totalJPEkstra ? 0 : rekap.totalJP) || 0;
  const totalEkstra = rekap.totalJPEkstra || 0;

  const numReports = reports.length;
  const intraPerLap = Math.floor(totalIntra / numReports);
  const intraRem = totalIntra % numReports;

  const ekstraPerLap = Math.floor(totalEkstra / numReports);
  const ekstraRem = totalEkstra % numReports;

  for (let i = 0; i < numReports; i++) {
    const lap = reports[i];
    const jumlahJPIntra = intraPerLap + (i < intraRem ? 1 : 0);
    const jumlahJPEkstra = ekstraPerLap + (i < ekstraRem ? 1 : 0);

    await prisma.laporanKegiatan.update({
      where: { id: lap.id },
      data: {
        rekapHonorariumId: rekap.id,
        jumlahJPIntra,
        jumlahJPEkstra
        // Semua data catatan/topik, jenjang, attendance, dan foto tetap utuh
      }
    });
  }

  // Jika ada rekap draft lama yang digantikan, bersihkan agar tidak duplikat
  if (draftIds.length > 0) {
    await prisma.expenseRequest.deleteMany({
      where: {
        OR: draftIds.map(dId => ({ description: { contains: `(RekapID: ${dId})` } }))
      }
    });
    await prisma.rekapHonorarium.deleteMany({
      where: { id: { in: draftIds } }
    });
  }

  // Sinkronkan pengeluaran ke RAB
  await syncSingleRekapToRabExpenses(rekap.id);

  revalidatePath('/fasilitator/rekap-honor');
  revalidatePath('/dashboard-rab');
  revalidatePath('/laporan-pengeluaran');
  revalidatePath('/portal');
  revalidatePath('/portal/rekap');
  
  return reports.length;
}

export async function generateInvoiceHonorRecord(
  rekapId: string,
  inputNoUrut?: string,
  inputTanggal?: string,
  forceNew: boolean = false,
  entityCode: SntEntityCode = 'MTC'
) {
  try {
    const { error: authError } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError) return { error: authError };

    const existing = await prisma.invoiceRecord.findFirst({ where: { rekapId } });
    if (existing && !existing.noInvoice.includes('TEMP') && existing.noInvoice !== '' && !forceNew) {
      return JSON.parse(JSON.stringify(existing));
    }

    const rekap = await prisma.rekapHonorarium.findUnique({
      where: { id: rekapId },
      include: { fasilitator: true, laporan: true }
    });
    if (!rekap) return { error: "Rekap not found" };

    const totalTransport = hitungTotalTransportRekap(rekap);
    const totalTagihan = (rekap.totalHonor || 0) + totalTransport;
    const perihal = totalTransport > 0
      ? `Honorarium & Transport Fasilitator ${rekap.fasilitator.namaLengkap} - Bulan ${rekap.bulan}`
      : `Honorarium Fasilitator ${rekap.fasilitator.namaLengkap} - Bulan ${rekap.bulan}`;

    const d = inputTanggal ? new Date(inputTanggal) : new Date();
    const safeDate = Number.isNaN(d.getTime()) ? new Date() : d;
    const preferredSeq = inputNoUrut ? Number.parseInt(inputNoUrut, 10) : undefined;

    const invoice = await prisma.$transaction(async (tx) => {
      const allocated = await allocateNextSntDocNumber(tx, {
        kind: 'INV',
        entityCode: normalizeEntityCode(entityCode),
        date: safeDate,
        preferredSeq: Number.isFinite(preferredSeq) ? preferredSeq : undefined,
      });

      if (existing) {
        return tx.invoiceRecord.update({
          where: { id: existing.id },
          data: {
            noInvoice: allocated.docNumber,
            entityCode: allocated.entityCode,
            owner: allocated.defaultOwner,
            tanggal: safeDate,
            perihal,
            nominal: totalTagihan,
          },
        });
      }

      return tx.invoiceRecord.create({
        data: {
          noInvoice: allocated.docNumber,
          entityCode: allocated.entityCode,
          owner: allocated.defaultOwner,
          perihal,
          nominal: totalTagihan,
          rekapId: rekap.id,
          tanggal: safeDate,
        },
      });
    }, { maxWait: 10000, timeout: 20000 });

    revalidatePath('/fasilitator/rekap-honor');
    revalidatePath('/laporan-paket');
    return JSON.parse(JSON.stringify(invoice));
  } catch (error: any) {
    console.error('Error in generateInvoiceHonorRecord:', error);
    return { error: error.message || 'Unknown error' };
  }
}

export async function updateRekapTransport(rekapId: string, totalTransport: number | null) {
  try {
    const { error: authError, session } = await checkAuth(ADMIN_ONLY_ROLES);
    if (authError || !session) return { error: authError || "Unauthorized" };

    const dataToUpdate: any = {};
    if (totalTransport === null || totalTransport === undefined) {
      dataToUpdate.totalTransport = null;
    } else {
      dataToUpdate.totalTransport = parseFloat(totalTransport.toString()) || 0;
    }

    const updated = await prisma.rekapHonorarium.update({
      where: { id: rekapId },
      data: dataToUpdate,
      include: { fasilitator: true, laporan: true }
    });

    if (dataToUpdate.totalTransport === 0) {
      await prisma.kwitansiRecord.deleteMany({
        where: { rekapId, tipeKwitansi: 'TRANSPORT' }
      });
    }

    await syncSingleRekapToRabExpenses(rekapId);
    revalidatePath('/fasilitator/rekap-honor');
    revalidatePath('/portal/rekap');
    return { success: true, rekap: JSON.parse(JSON.stringify(updated)) };
  } catch (error: any) {
    console.error('Error in updateRekapTransport:', error);
    return { error: error.message || 'Unknown error' };
  }
}

export async function updateRekapHonorManual(
  rekapId: string, 
  totalHonor: number,
  options?: {
    setZeroTransport?: boolean;
    catatan?: string;
  }
) {
  try {
    const { error: authError, session } = await checkAuth(ADMIN_ONLY_ROLES);
    if (authError || !session) return { error: authError || "Unauthorized" };

    const honorVal = Math.round(parseFloat(totalHonor.toString()) || 0);

    const dataToUpdate: any = {
      totalHonor: honorVal
    };

    if (options?.setZeroTransport) {
      dataToUpdate.totalTransport = 0;
    }

    const updated = await prisma.rekapHonorarium.update({
      where: { id: rekapId },
      data: dataToUpdate,
      include: { fasilitator: true, laporan: true, kwitansiRecord: true, invoiceRecord: true }
    });

    if (options?.setZeroTransport) {
      await prisma.kwitansiRecord.deleteMany({
        where: { rekapId, tipeKwitansi: 'TRANSPORT' }
      });
    }

    // Update Kwitansi Honor record if already exists
    await prisma.kwitansiRecord.updateMany({
      where: { rekapId, tipeKwitansi: 'HONOR' },
      data: { nominal: honorVal }
    });

    // Update Invoice record if already exists
    await prisma.invoiceRecord.updateMany({
      where: { rekapId },
      data: { nominal: honorVal }
    });

    await syncSingleRekapToRabExpenses(rekapId);
    revalidatePath('/fasilitator/rekap-honor');
    revalidatePath('/portal/rekap');
    return { success: true, rekap: JSON.parse(JSON.stringify(updated)) };
  } catch (error: any) {
    console.error('Error in updateRekapHonorManual:', error);
    return { error: error.message || 'Unknown error' };
  }
}

export async function batchUpdateTransportByFormula(
  bulan: string,
  options: {
    useRumusBbm: boolean;
    modeBbmMurni?: boolean;
    persenTambahan?: number;
    hormatiLaporan?: boolean;
    hargaBBM?: number;
    konsumsiKmPerLiter?: number;
    useBatasMaksimal: boolean;
    tipeBatasMaksimal?: 'PER_SESI' | 'TOTAL';
    batasMaksimalNominal?: number;
    useBatasMinimum?: boolean;
    batasMinimumNominal?: number;
    selectedRekapIds?: string[];
  }
) {
  try {
    const { error: authError, session } = await checkAuth(ADMIN_ONLY_ROLES);
    if (authError || !session) return { error: authError || "Unauthorized" };

    const rekaps = await prisma.rekapHonorarium.findMany({
      where: {
        bulan,
        ...(options.selectedRekapIds && options.selectedRekapIds.length > 0 ? { id: { in: options.selectedRekapIds } } : {})
      },
      include: { fasilitator: true, laporan: true }
    });

    if (rekaps.length === 0) {
      return { error: `Tidak ditemukan rekapitulasi pada bulan ${bulan}` };
    }

    let hargaBbm = options.hargaBBM;
    if (!hargaBbm || hargaBbm <= 0) {
      const setting = await getAppSetting('harga_pertamax', '16300');
      hargaBbm = parseFloat(setting) || 16300;
    }

    const updatedList = [];
    for (const r of rekaps) {
      // Fasilitator khusus Hanifudin dikecualikan dari batch transport (tetap Rp 0 / tanpa transport)
      if (r.fasilitator?.namaLengkap?.toLowerCase().includes('hanif')) {
        continue;
      }

      const calc = hitungTransportDenganRumusBBMDanPlafon(r, {
        useRumusBbm: options.useRumusBbm,
        modeBbmMurni: options.modeBbmMurni,
        hormatiLaporan: options.hormatiLaporan !== undefined ? options.hormatiLaporan : true,
        persenTambahan: options.persenTambahan !== undefined ? options.persenTambahan : 20,
        hargaBBM: hargaBbm,
        konsumsiKmPerLiter: options.konsumsiKmPerLiter,
        useBatasMaksimal: options.useBatasMaksimal,
        tipeBatasMaksimal: options.tipeBatasMaksimal,
        batasMaksimalNominal: options.batasMaksimalNominal,
        useBatasMinimum: options.useBatasMinimum,
        batasMinimumNominal: options.batasMinimumNominal
      });

      const updated = await prisma.rekapHonorarium.update({
        where: { id: r.id },
        data: { totalTransport: calc.totalSetelahPlafon }
      });

      if (calc.totalSetelahPlafon === 0) {
        await prisma.kwitansiRecord.deleteMany({
          where: { rekapId: r.id, tipeKwitansi: 'TRANSPORT' }
        });
      }

      await syncSingleRekapToRabExpenses(r.id);
      updatedList.push(updated);
    }

    revalidatePath('/fasilitator/rekap-honor');
    revalidatePath('/portal/rekap');
    return { success: true, count: updatedList.length };
  } catch (error: any) {
    console.error('Error in batchUpdateTransportByFormula:', error);
    return { error: error.message || 'Unknown error' };
  }
}
export async function syncSingleRekapToRabExpenses(rekapId: string) {
  try {
    const { error: authError } = await checkAuth(SNT_MANAGE_ROLES);
    if (authError) return;

    const rekap = await prisma.rekapHonorarium.findUnique({
      where: { id: rekapId },
      include: { fasilitator: true, laporan: true }
    });
    if (!rekap) return;

    const adminUser = await prisma.user.findFirst({ where: { role: 'ADMIN' } });
    const adminId = adminUser?.id || 'admin';

    const honorRabItem = await prisma.rabItem.findFirst({
      where: { name: { contains: 'Fasilitator Koding & KA', mode: 'insensitive' } }
    });

    const transportRabItem = await findTransportPindahRabItem(prisma);

    if (!honorRabItem || !transportRabItem) return;

    const [y, m] = rekap.bulan.split('-');
    const expDate = new Date(parseInt(y), parseInt(m), 0);

    // 1. Honor
    if (rekap.totalHonor > 0) {
      const honorDesc = `Honorarium ${rekap.fasilitator.namaLengkap} - Bulan ${rekap.bulan} (RekapID: ${rekap.id})`;
      const existingHonor = await prisma.expenseRequest.findFirst({
        where: {
          AND: [
            { description: { contains: 'Honorarium' } },
            { description: { contains: `(RekapID: ${rekap.id})` } }
          ]
        }
      });

      if (existingHonor) {
        await prisma.expenseRequest.update({
          where: { id: existingHonor.id },
          data: {
            amount: rekap.totalHonor,
            rabItemId: honorRabItem.id,
            status: 'APPROVED',
            date: expDate,
            fasilitatorId: rekap.fasilitatorId,
            ...(rekap.buktiPembayaranHonor ? { paymentReceiptUrl: rekap.buktiPembayaranHonor, receiptUrl: rekap.buktiPembayaranHonor } : {})
          }
        });
      } else if (rekap.buktiPembayaranHonor) {
        await prisma.expenseRequest.create({
          data: {
            rabItemId: honorRabItem.id,
            amount: rekap.totalHonor,
            description: honorDesc,
            status: 'APPROVED',
            paymentReceiptUrl: rekap.buktiPembayaranHonor,
            receiptUrl: rekap.buktiPembayaranHonor,
            createdById: adminId,
            approvedById: adminId,
            fasilitatorId: rekap.fasilitatorId,
            date: expDate
          }
        });
      }
    }

    // 2. Transport
    const totalTransport = hitungTotalTransportRekap(rekap);
    if (totalTransport > 0) {
      const transportDesc = `Transportasi ${rekap.fasilitator.namaLengkap} - Bulan ${rekap.bulan} (RekapID: ${rekap.id})`;
      const existingTransport = await prisma.expenseRequest.findFirst({
        where: {
          AND: [
            { description: { contains: 'Transportasi' } },
            { description: { contains: `(RekapID: ${rekap.id})` } }
          ]
        }
      });

      if (existingTransport) {
        await prisma.expenseRequest.update({
          where: { id: existingTransport.id },
          data: {
            amount: totalTransport,
            rabItemId: transportRabItem.id,
            status: 'APPROVED',
            date: expDate,
            fasilitatorId: rekap.fasilitatorId,
            ...(rekap.buktiPembayaranTransport ? { paymentReceiptUrl: rekap.buktiPembayaranTransport, receiptUrl: rekap.buktiPembayaranTransport } : {})
          }
        });
      } else if (rekap.buktiPembayaranTransport) {
        await prisma.expenseRequest.create({
          data: {
            rabItemId: transportRabItem.id,
            amount: totalTransport,
            description: transportDesc,
            status: 'APPROVED',
            paymentReceiptUrl: rekap.buktiPembayaranTransport,
            receiptUrl: rekap.buktiPembayaranTransport,
            createdById: adminId,
            approvedById: adminId,
            fasilitatorId: rekap.fasilitatorId,
            date: expDate
          }
        });
      }
    } else {
      // Jika transport = 0 (Daring), hapus expense request jika sebelumnya pernah dibuat
      const existingTransport = await prisma.expenseRequest.findFirst({
        where: {
          AND: [
            { description: { contains: 'Transportasi' } },
            { description: { contains: `(RekapID: ${rekap.id})` } }
          ]
        }
      });
      if (existingTransport) {
        await prisma.expenseRequest.delete({
          where: { id: existingTransport.id }
        });
      }
    }

    revalidatePath('/dashboard-rab');
    revalidatePath('/laporan-pengeluaran');
  } catch (err) {
    console.error('Failed to sync rekap to RAB expense:', err);
  }
}
