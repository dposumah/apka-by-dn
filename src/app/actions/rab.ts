'use server'

import prisma from '@/lib/prisma'
import { revalidatePath } from 'next/cache'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import {
  ACCOUNTING_WRITE_ROLES,
  ADMIN_ONLY_ROLES,
  CASHFLOW_READ_ROLES,
  SNT_MANAGE_ROLES,
  checkAuth,
  hasAnyRole,
} from '@/lib/auth-check'
import { sendEmail } from '@/lib/email'
import { getAdminNotificationEmailHtml } from '@/lib/email-templates';
import { normalizeReceiptUrlList } from '@/lib/expense-receipts';
import { isWilayah2ExclusiveRabCode } from '@/lib/snt-rab-pos-catalog';
import {
  classifyRabCategory,
  detectSntLocationLabel,
  isIotRabCategory,
  isPrimaryRabCategory,
} from '@/lib/snt-rab-scope';
import { isPelaporanOnlyReportRabCode } from '@/lib/snt-report-templates';


export async function getRabDashboardData() {
  const { error: authError } = await checkAuth(CASHFLOW_READ_ROLES);
  if (authError) return null;
  /* getRabDashboardData_auth */
  const project = await prisma.rabProject.findFirst({
    include: {
      categories: {
        include: {
          paketIoT: true,
          items: {
            include: {
              expenses: {
                where: { status: 'APPROVED' },
                include: {
                  fasilitator: true,
                  createdBy: {
                    select: { name: true }
                  },
                  rabItem: true,
                  kwitansiRecord: true,
                  invoiceRecord: true
                },
                orderBy: { date: 'desc' }
              }
            }
          }
        }
      }
    },
    orderBy: { createdAt: 'desc' }
  })

  if (!project) return null

  // Calculate totals strictly from RAB Utama (A. Biaya Personel & B. Biaya Nonpersonel).
  // Kategori C (Unbudgeted) tetap tersimpan namun tidak masuk total/laporan Real maupun SPJ;
  // Kategori D/E/F (Biaya IoT & Starter Kit IoT) dipisahkan ke menu Alat & Bahan IoT.
  let totalBudget = 0
  let totalRealized = 0
  let totalRealizedPelaporan = 0
  let totalRealizedTemplate = 0
  let totalRealCount = 0
  let totalPelaporanCount = 0

  let iotTotalBudget = 0
  let iotTotalRealized = 0
  let iotRealCount = 0

  let unbudgetedTotalRealized = 0
  let unbudgetedRealCount = 0

  const categories = project.categories.map(cat => {
    const rabScope = classifyRabCategory(cat.name)
    let catBudget = 0
    let catRealized = 0
    let catRealizedPelaporan = 0
    let catRealizedTemplate = 0
    let catRealCount = 0
    let catPelaporanCount = 0

    const items = cat.items.map(item => {
      const realExps = item.expenses.filter(exp => exp.realizationType !== 'PELAPORAN')
      const pelaporanExps = item.expenses.filter(exp => exp.realizationType === 'PELAPORAN')
      const realized = realExps.reduce((sum, exp) => sum + exp.amount, 0)
      const realizedPelaporan = pelaporanExps.reduce((sum, exp) => sum + exp.amount, 0)
      const isPelaporanOnlyPos = isPelaporanOnlyReportRabCode(item.code)
      const realizedTemplate = isPelaporanOnlyPos
        ? realizedPelaporan
        : pelaporanExps.length > 0
          ? realizedPelaporan
          : realized
      const variance = realizedTemplate - realized

      catBudget += item.totalBudget
      catRealized += realized
      catRealizedPelaporan += realizedPelaporan
      catRealizedTemplate += realizedTemplate
      catRealCount += realExps.length
      catPelaporanCount += pelaporanExps.length

      return {
        ...item,
        realized,
        realizedPelaporan,
        realizedTemplate,
        variance,
        usesPelaporanOverride: pelaporanExps.length > 0,
        realCount: realExps.length,
        pelaporanCount: pelaporanExps.length,
        remaining: item.totalBudget - realized,
        remainingTemplate: item.totalBudget - realizedTemplate,
      }
    })

    if (rabScope === 'PRIMARY_RAB') {
      totalBudget += catBudget
      totalRealized += catRealized
      totalRealizedPelaporan += catRealizedPelaporan
      totalRealizedTemplate += catRealizedTemplate
      totalRealCount += catRealCount
      totalPelaporanCount += catPelaporanCount
    } else if (rabScope === 'IOT') {
      iotTotalBudget += catBudget
      iotTotalRealized += catRealized
      iotRealCount += catRealCount
    } else {
      unbudgetedTotalRealized += catRealized
      unbudgetedRealCount += catRealCount
    }

    return {
      ...cat,
      rabScope,
      items,
      budget: catBudget,
      realized: catRealized,
      realizedPelaporan: catRealizedPelaporan,
      realizedTemplate: catRealizedTemplate,
      variance: catRealizedTemplate - catRealized,
      remaining: catBudget - catRealized,
      remainingTemplate: catBudget - catRealizedTemplate,
    }
  })

  const primaryCategories = categories.filter(c => c.rabScope === 'PRIMARY_RAB')
  const unbudgetedCategories = categories.filter(c => c.rabScope === 'UNBUDGETED')
  const iotCategories = categories.filter(c => c.rabScope === 'IOT')
  const wilayah2Budget = primaryCategories.reduce(
    (sum, cat) =>
      sum +
      cat.items
        .filter(it => isWilayah2ExclusiveRabCode(it.code))
        .reduce((s, it) => s + (it.totalBudget || 0), 0),
    0
  )

  return {
    ...project,
    categories,
    primaryCategories,
    unbudgetedCategories,
    iotCategories,
    totalBudget,
    wilayah2Budget,
    wilayah2Remaining: wilayah2Budget - totalRealized,
    totalRealized,
    totalRealizedPelaporan,
    totalRealizedTemplate,
    totalVariance: totalRealizedTemplate - totalRealized,
    totalRealCount,
    totalPelaporanCount,
    totalRemaining: totalBudget - totalRealized,
    totalRemainingTemplate: totalBudget - totalRealizedTemplate,
    percentage: totalBudget > 0 ? (totalRealized / totalBudget) * 100 : 0,
    percentageTemplate: totalBudget > 0 ? (totalRealizedTemplate / totalBudget) * 100 : 0,
    iotSummary: {
      totalBudget: iotTotalBudget,
      totalRealized: iotTotalRealized,
      totalRemaining: iotTotalBudget - iotTotalRealized,
      realCount: iotRealCount,
      percentage: iotTotalBudget > 0 ? (iotTotalRealized / iotTotalBudget) * 100 : 0,
      categoryCount: iotCategories.length,
    },
    unbudgetedSummary: {
      totalRealized: unbudgetedTotalRealized,
      realCount: unbudgetedRealCount,
      categoryCount: unbudgetedCategories.length,
    },
  }
}

export async function getRecentExpenses(limit = 100) {
  const { error: authError } = await checkAuth(CASHFLOW_READ_ROLES);
  if (authError) return [];
  /* getRecentExpenses_auth */
  return await prisma.expenseRequest.findMany({
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    take: limit,
    include: {
      rabItem: {
        include: {
          category: true
        }
      },
      fasilitator: true,
      createdBy: {
        select: { name: true }
      },
      kwitansiRecord: true,
      invoiceRecord: true
    }
  })
}

export async function approveExpense(
  expenseId: string,
  status: 'APPROVED' | 'REJECTED',
  receiptUrl?: string
) {
  const { error: authError, session } = await checkAuth(ACCOUNTING_WRITE_ROLES);
  if (authError || !session) return undefined;
  /* approveExpense_auth */
  const existing = receiptUrl
    ? await prisma.expenseRequest.findUnique({
        where: { id: expenseId },
        select: { receiptUrl: true, receiptUrls: true },
      })
    : null
  const mergedReceiptUrls = receiptUrl
    ? normalizeReceiptUrlList([
        ...(existing?.receiptUrls || []),
        existing?.receiptUrl,
        receiptUrl,
      ])
    : undefined

  await prisma.expenseRequest.update({
    where: { id: expenseId },
    data: {
      status,
      approvedById: session.user.id,
      ...(receiptUrl
        ? {
            paymentReceiptUrl: receiptUrl,
            receiptUrl: existing?.receiptUrl || receiptUrl,
            receiptUrls: mergedReceiptUrls,
          }
        : {}),
    }
  })
  revalidatePath('/dashboard-rab')
  revalidatePath('/laporan-pengeluaran')
  revalidatePath('/pengeluaran')
}

export async function submitExpense(data: {
  rabItemId: string;
  amount: number;
  description: string;
  receiptUrl?: string;
  receiptUrls?: string[];
  userId?: string;
  fasilitatorId?: string;
  lokasiSnt?: string | null;
  date?: string;
  realizationType?: 'REAL' | 'PELAPORAN';
  vendorReceiptNo?: string;
}) {
  const { error: authError, session } = await checkAuth(SNT_MANAGE_ROLES);
  if (authError) return { error: authError };
  /* submitExpense_auth */
  try {
    let createdById = session?.user?.id;
    if (!createdById) {
      const user = await prisma.user.findFirst();
      createdById = user?.id;
    }

    if (!createdById) {
      return { error: 'User tidak ditemukan' };
    }

    const normalizedReceiptUrls = normalizeReceiptUrlList([
      ...(data.receiptUrls || []),
      data.receiptUrl,
    ]);
    const realizationType = data.realizationType === 'PELAPORAN' ? 'PELAPORAN' : 'REAL';
    let fasilLokasi: string | null = null;
    if (data.fasilitatorId && !data.lokasiSnt) {
      const fasil = await prisma.fasilitator.findUnique({
        where: { id: data.fasilitatorId },
        select: { lokasiSNT: true },
      });
      fasilLokasi = fasil?.lokasiSNT || null;
    }
    const resolvedLokasiSnt = detectSntLocationLabel({
      explicitLokasi: data.lokasiSnt,
      fasilitatorLokasi: fasilLokasi,
      description: data.description,
    });

    const expense = await prisma.expenseRequest.create({
      data: {
        rabItemId: data.rabItemId,
        amount: data.amount,
        description: data.description,
        receiptUrl: normalizedReceiptUrls[0] || null,
        receiptUrls: normalizedReceiptUrls,
        vendorReceiptNo: data.vendorReceiptNo?.trim() || null,
        lokasiSnt: resolvedLokasiSnt,
        createdById,
        fasilitatorId: data.fasilitatorId || null,
        status: 'APPROVED',
        realizationType,
        date: data.date ? new Date(data.date) : new Date()
      },
      include: {
        rabItem: true,
        fasilitator: true
      }
    });

    // Auto-sync journal entry HANYA untuk transaksi REAL (Kas Aktual) agar tidak menggandakan arus kas akuntansi
    if (realizationType === 'REAL') {
      try {
        const kkaAccount = await prisma.account.findUnique({ where: { code: '600.10.034' } });
        const kasAccount = await prisma.account.findUnique({ where: { code: '111.10.101' } });
        const period = await prisma.fiscalPeriod.findFirst({ where: { name: '2026' } });
        if (kkaAccount && kasAccount) {
          const lastEntry = await prisma.journalEntry.findFirst({
            where: { entryNumber: { startsWith: 'JU-2026-' } },
            orderBy: { entryNumber: 'desc' }
          });
          let nextSeq = 850;
          if (lastEntry) {
            const num = parseInt(lastEntry.entryNumber.split('-')[2] || '0', 10);
            if (!isNaN(num)) nextSeq = num + 1;
          }
          await prisma.journalEntry.create({
            data: {
              entryNumber: `JU-2026-${String(nextSeq).padStart(4, '0')}`,
              date: expense.date,
              description: `[KKA SNT] ${expense.description}`,
              reference: `SNT-EXP-${expense.id.slice(-8)}`,
              status: 'POSTED',
              totalDebit: expense.amount,
              totalCredit: expense.amount,
              fiscalPeriodId: period?.id || null,
              createdById,
              lines: {
                create: [
                  {
                    accountId: kkaAccount.id,
                    debit: expense.amount,
                    credit: 0,
                    description: `[KKA SNT] ${expense.description}`
                  },
                  {
                    accountId: kasAccount.id,
                    debit: 0,
                    credit: expense.amount,
                    description: `Kas Keluar Proyek SNT: ${expense.description}`
                  }
                ]
              }
            }
          });
        }
      } catch (jErr) {
        console.error('Non-blocking journal auto-sync error:', jErr);
      }
    }

    revalidatePath('/dashboard-rab');
    revalidatePath('/pengeluaran');
    revalidatePath('/laporan-pengeluaran');
    revalidatePath('/laporan-paket');
    revalidatePath('/alat-bahan-iot');
    revalidatePath('/laporan/kka-snt');
    revalidatePath('/jurnal');
    return { ...expense, success: true, expense };
  } catch (err: any) {
    console.error('Error in submitExpense:', err);
    return { error: err.message || 'Gagal menyimpan pengeluaran' };
  }
}
export async function getFasilitators() {
  const { error: authError } = await checkAuth(CASHFLOW_READ_ROLES);
  if (authError) return [];
  /* getFasilitators_auth */
  return await prisma.fasilitator.findMany({
    orderBy: { namaLengkap: 'asc' }
  })
}

export async function getFasilitatorDetail(id: string) {
  const { error: authError, session } = await checkAuth();
  if (authError || !session) return null;
  /* getFasilitatorDetail_auth */
  const fasil = await prisma.fasilitator.findUnique({
    where: { id },
    include: {
      expenses: {
        include: {
          rabItem: true
        },
        orderBy: { date: 'desc' }
      },
      laporan: {
        orderBy: { date: 'desc' }
      },
      rekapHonorarium: {
        orderBy: { bulan: 'desc' }
      }
    }
  });
  if (!fasil) return null;
  if (!hasAnyRole(session.user.role, CASHFLOW_READ_ROLES) && fasil.userId !== session.user.id) {
    return null;
  }
  return fasil;
}

export async function updateFasilitatorBank(
  id: string,
  bankName: string,
  bankAccount: string,
  npwpNik: string,
  extra?: {
    namaRekening?: string;
    nik?: string;
    npwp?: string;
  }
) {
  const { error: authError, session } = await checkAuth();
  if (authError || !session) throw new Error(authError || 'Unauthorized');
  /* updateFasilitatorBank_auth */
  const fasil = await prisma.fasilitator.findUnique({ where: { id }, select: { userId: true } });
  if (!fasil) throw new Error('Fasilitator tidak ditemukan');
  if (!hasAnyRole(session.user.role, SNT_MANAGE_ROLES) && fasil.userId !== session.user.id) {
    throw new Error('Forbidden: Anda tidak memiliki akses untuk mengubah rekening fasilitator lain.');
  }
  await prisma.fasilitator.update({
    where: { id },
    data: {
      bankName,
      bankAccount,
      npwpNik: extra?.npwp || npwpNik || extra?.nik || '',
      ...(extra?.namaRekening !== undefined ? { namaRekening: extra.namaRekening || null } : {}),
      ...(extra?.nik !== undefined ? { nik: extra.nik || null } : {}),
      ...(extra?.npwp !== undefined ? { npwp: extra.npwp || null } : {}),
    }
  })
  revalidatePath('/', 'layout')
  revalidatePath('/fasilitator/' + id)
  revalidatePath('/fasilitator/' + id + '/dokumen')
  revalidatePath('/portal')
}
import * as bcrypt from 'bcryptjs'

export async function createFasilitator(data: any) {
  const { error: authError } = await checkAuth(ADMIN_ONLY_ROLES);
  if (authError) return { error: authError };
  /* createFasilitator_auth */
  let userId = null;
  
  if (data.email) {
    const existingUser = await prisma.user.findUnique({ where: { email: data.email } })
    if (!existingUser) {
      const hashedPassword = await bcrypt.hash('SNT2026', 10)
      const newUser = await prisma.user.create({
        data: {
          email: data.email,
          name: data.namaLengkap,
          password: hashedPassword,
          role: 'FASILITATOR',
        }
      })
      userId = newUser.id
    } else {
      userId = existingUser.id
    }
  }

  const newFasilitator = await prisma.fasilitator.create({
    data: {
      namaLengkap: data.namaLengkap,
      jabatan: data.jabatan || null,
      instansi: data.instansi || null,
      nipNuptk: data.nipNuptk || null,
      nidn: data.nidn || null,
      pendidikan: data.pendidikan || null,
      klusterKeahlian: data.klusterKeahlian || null,
      mataPelajaran: data.mataPelajaran || null,
      kompetensi: data.kompetensi || null,
      sertifikasi: data.sertifikasi || null,
      alamat: data.alamat || null,
      propinsi: data.propinsi || null,
      kabKota: data.kabKota || null,
      kontak: data.kontak || null,
      email: data.email || null,
      bankName: data.bankName || null,
      bankAccount: data.bankAccount || null,
      namaRekening: data.namaRekening || null,
      nik: data.nik || null,
      npwp: data.npwp || null,
      npwpNik: data.npwpNik || data.npwp || data.nik || null,
        statusKepegawaian: data.statusKepegawaian || null,
        pangkatGolongan: data.pangkatGolongan || null,
        lokasiSNT: data.lokasiSNT || null,
      ktpUrl: data.ktpUrl || null,
      pasFotoUrl: data.pasFotoUrl || null,
      ttdUrl: data.ttdUrl || null,
        besaranTransport: data.besaranTransport !== undefined ? parseFloat(data.besaranTransport) : 120000,
      jarakPPKm: data.jarakPPKm !== undefined ? parseFloat(data.jarakPPKm) : 0,
      userId: userId,
    }
  })
  
  revalidatePath('/fasilitator')
  return newFasilitator
}

﻿export async function updateFasilitatorProfile(id: string, data: any) {
  const { error: authError, session } = await checkAuth();
  if (authError || !session?.user) throw new Error('Unauthorized');

  const currentFasil = await prisma.fasilitator.findUnique({ where: { id } });
  
  // Security Check: Only ADMIN or the fasilitator themselves can update their profile
  if (session.user.role !== 'ADMIN') {
    if (currentFasil?.userId !== session.user.id) {
      throw new Error('Unauthorized: Anda tidak memiliki akses untuk mengubah profil fasilitator lain.');
    }
  }

  let userId = currentFasil?.userId || null

  if (data.email) {
    if (userId) {
      await prisma.user.update({
        where: { id: userId },
        data: { 
          email: data.email,
          name: data.namaLengkap
        }
      }).catch(() => {})
    } else {
      const existingUser = await prisma.user.findUnique({ where: { email: data.email } })
      if (!existingUser) {
        const hashedPassword = await bcrypt.hash('SNT2026', 10)
        const newUser = await prisma.user.create({
          data: {
            email: data.email,
            name: data.namaLengkap,
            password: hashedPassword,
            role: 'FASILITATOR',
          }
        })
        userId = newUser.id
      } else {
        userId = existingUser.id
        await prisma.user.update({
          where: { id: userId },
          data: { name: data.namaLengkap }
        })
      }
    }
  }

  const updated = await prisma.fasilitator.update({
    where: { id },
    data: {
      namaLengkap: data.namaLengkap,
      jabatan: data.jabatan || null,
      instansi: data.instansi || null,
      nipNuptk: data.nipNuptk || null,
      nidn: data.nidn || null,
      pendidikan: data.pendidikan || null,
      klusterKeahlian: data.klusterKeahlian || null,
      mataPelajaran: data.mataPelajaran || null,
      kompetensi: data.kompetensi || null,
      sertifikasi: data.sertifikasi || null,
      alamat: data.alamat || null,
      propinsi: data.propinsi || null,
      kabKota: data.kabKota || null,
      kontak: data.kontak || null,
      email: data.email || null,
      bankName: data.bankName || null,
      bankAccount: data.bankAccount || null,
      namaRekening: data.namaRekening !== undefined ? (data.namaRekening || null) : undefined,
      nik: data.nik !== undefined ? (data.nik || null) : undefined,
      npwp: data.npwp !== undefined ? (data.npwp || null) : undefined,
      npwpNik: data.npwpNik || data.npwp || data.nik || null,
      statusKepegawaian: data.statusKepegawaian || null,
      pangkatGolongan: data.pangkatGolongan || null,
        lokasiSNT: data.lokasiSNT || null,
      ktpUrl: data.ktpUrl !== undefined ? data.ktpUrl : undefined,
      pasFotoUrl: data.pasFotoUrl !== undefined ? data.pasFotoUrl : undefined,
      ttdUrl: data.ttdUrl !== undefined ? data.ttdUrl : undefined,
      jenisTugas: data.jenisTugas || currentFasil?.jenisTugas || 'INTRAKURIKULER',
        besaranTransport: data.besaranTransport !== undefined ? parseFloat(data.besaranTransport) : currentFasil?.besaranTransport ?? 120000,
        jarakPPKm: data.jarakPPKm !== undefined ? parseFloat(data.jarakPPKm) : currentFasil?.jarakPPKm ?? 0,
      userId: userId,
    }
  })
  revalidatePath('/fasilitator')
  revalidatePath('/fasilitator/' + id)
  revalidatePath('/portal')
  revalidatePath('/laporan-paket')
  return updated
}

function getWeekRange(dateString: string) {
  const d = new Date(dateString)
  const day = d.getDay()
  const diff = d.getDate() - day + (day === 0 ? -6 : 1) // adjust when day is sunday
  const start = new Date(d.setDate(diff))
  start.setHours(0,0,0,0)
  const end = new Date(start)
  end.setDate(start.getDate() + 6)
  end.setHours(23,59,59,999)
  return { start, end }
}

export async function submitLaporanKegiatan(fasilitatorId: string, data: any) {
  try {
    const { error: authError, session } = await checkAuth();
    if (authError || !session) return { error: authError || 'Unauthorized' };

    const fasil = await prisma.fasilitator.findUnique({ where: { id: fasilitatorId } });
    if (!fasil) return { error: 'Data fasilitator tidak ditemukan' };
    if (!hasAnyRole(session.user.role, SNT_MANAGE_ROLES) && fasil.userId !== session.user.id) {
      return { error: 'Forbidden: Anda tidak memiliki akses untuk melaporkan atas nama fasilitator lain.' };
    }
    
    const reqJpIntra = parseInt(data.jumlahJPIntra) || 0;
    const reqJpEkstra = parseInt(data.jumlahJPEkstra) || 0;

    const targetDate = new Date(data.date);
    const dayOfWeek = targetDate.getDay() || 7; 
    
    const startOfWeek = new Date(targetDate);
    startOfWeek.setDate(targetDate.getDate() - dayOfWeek + 1);
    startOfWeek.setHours(0, 0, 0, 0);
    
    const endOfWeek = new Date(targetDate);
    endOfWeek.setDate(targetDate.getDate() + (7 - dayOfWeek));
    endOfWeek.setHours(23, 59, 59, 999);

    const weeklyReports = await prisma.laporanKegiatan.findMany({
      where: {
        fasilitatorId,
        date: { gte: startOfWeek, lte: endOfWeek }
      }
    });

    const reqTransportDarat = parseFloat(data.biayaTransport) || 0;
    
    const sameDayReports = weeklyReports.filter(lap => {
      const d = new Date(lap.date);
      return d.getFullYear() === targetDate.getFullYear() && d.getMonth() === targetDate.getMonth() && d.getDate() === targetDate.getDate();
    });

    const hasTransportDaratToday = sameDayReports.some(lap => (lap.biayaTransport || 0) > 0);
    let finalReqTransportDarat = reqTransportDarat;
    if (hasTransportDaratToday) {
      finalReqTransportDarat = 0;
    }

    const maxPlafon = fasil?.besaranTransport ?? 120000;
    const hargaBbmSetting = await getAppSetting('harga_pertamax', '16300');
    const hargaBbmVal = parseFloat(hargaBbmSetting) || 16300;
    const batasTanpaNota = (fasil?.jarakPPKm && fasil.jarakPPKm > 0) ? Math.round((fasil.jarakPPKm / 10) * hargaBbmVal) : 0;

    if (finalReqTransportDarat > maxPlafon) {
      return {
        error: `Biaya transport darat (Rp ${Math.round(finalReqTransportDarat).toLocaleString('id-ID')}) melebihi batas maksimal yang diatur admin (Rp ${maxPlafon.toLocaleString('id-ID')}/sesi).`
      };
    }

    if (finalReqTransportDarat > batasTanpaNota && !data.buktiTransportDarat) {
      return {
        error: `Bukti struk BBM atau receipt transportasi online wajib dilampirkan karena biaya transport darat (Rp ${Math.round(finalReqTransportDarat).toLocaleString('id-ID')}) melebihi batas tanpa nota${batasTanpaNota > 0 ? ` (Rp ${batasTanpaNota.toLocaleString('id-ID')})` : ''}.`
      };
    }

    let grantedTransportDarat = finalReqTransportDarat;
    if (!data.buktiTransportDarat) {
      // Jika tanpa bukti nota, dibatasi oleh batas tanpa nota
      grantedTransportDarat = Math.min(finalReqTransportDarat, batasTanpaNota);
    } else {
      // Jika ada bukti nota, dibatasi oleh plafon maksimal
      grantedTransportDarat = Math.min(finalReqTransportDarat, maxPlafon);
    }

    const hasTransportLautToday = sameDayReports.some(lap => (lap.biayaTransportLaut || 0) > 0);
    let grantedTransportLaut = parseFloat(data.biayaTransportLaut) || 0;
    if (hasTransportLautToday) {
      grantedTransportLaut = 0;
    }

    if (data.metodePelaksanaan === 'DARING') {
      grantedTransportDarat = 0;
      grantedTransportLaut = 0;
    }

    // Pengecekan kuota mingguan per fasilitator
    const totalIntraUsed = weeklyReports.reduce((sum, lap) => sum + lap.jumlahJPIntra, 0);
    const totalEkstraUsed = weeklyReports.reduce((sum, lap) => sum + lap.jumlahJPEkstra, 0);
    const maxIntra = Math.max(fasil?.defaultJPIntra ?? 8, 16);
    const maxEkstra = Math.max(fasil?.defaultJPEkstra ?? 4, 12);
    
    if (reqJpIntra > 0 && (totalIntraUsed + reqJpIntra > maxIntra)) {
      return { 
        error: `Kuota Intrakurikuler Anda minggu ini (${maxIntra} JP) sudah terisi ${totalIntraUsed} JP. Jika ini laporan untuk minggu/sesi lain, mohon ubah 'Tanggal Kegiatan' di atas sesuai tanggal sesi yang sebenarnya.` 
      };
    }
    if (reqJpEkstra > 0 && (totalEkstraUsed + reqJpEkstra > maxEkstra)) {
      return { 
        error: `Kuota Ekstrakurikuler Anda minggu ini (${maxEkstra} JP) sudah terisi ${totalEkstraUsed} JP. Jika ini laporan untuk minggu/sesi lain, mohon ubah 'Tanggal Kegiatan' di atas sesuai tanggal sesi yang sebenarnya.` 
      };
    }

    const laporan = await prisma.laporanKegiatan.create({
      data: {
        fasilitatorId,
        date: new Date(data.date),
        topic: data.topic || 'Kegiatan Pembelajaran',
        attendance: parseInt(data.attendance) || 0,
        evaluation: data.evaluation || null,
        tingkatSekolah: data.tingkatSekolah || 'SMP',
        metodePelaksanaan: data.metodePelaksanaan || 'LURING',
        jumlahJPIntra: reqJpIntra,
        jumlahJPEkstra: reqJpEkstra,
        biayaTransport: grantedTransportDarat,
        reqBiayaTransport: Math.round(reqTransportDarat),
        biayaTransportLaut: grantedTransportLaut,
        foto1: data.foto1 || null,
        fileLaporanFisik: data.fileLaporanFisik || null,
        foto2: data.foto2 || null,
        buktiTransportDarat: data.buktiTransportDarat || null,
        buktiTiketTransport: data.buktiTiketTransport || null,
        statusTransport: 'PENDING',
      }
    });

    try {
      const { getAdminNotificationEmailHtml } = require('@/lib/email-templates');
      const { sendEmail } = require('@/lib/email');
      const admins = await prisma.user.findMany({
        where: { role: 'ADMIN', isActive: true },
        select: { email: true }
      });
      const adminEmails = admins.map(a => a.email).filter(Boolean);

      if (adminEmails.length > 0) {
        const dateStr = new Date(laporan.date).toLocaleDateString('id-ID', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
        const hasTransport = ((laporan.biayaTransport || 0) > 0) || ((laporan.biayaTransportLaut || 0) > 0);
        const transportTotal = (laporan.biayaTransport || 0) + (laporan.biayaTransportLaut || 0);

        for (const email of adminEmails) {
          await sendEmail({
            to: email as string,
            subject: '🚨 Laporan Baru: ' + (fasil?.namaLengkap || 'Fasilitator'),
            html: getAdminNotificationEmailHtml(fasil?.namaLengkap || 'Fasilitator', dateStr, laporan.topic, hasTransport, transportTotal)
          });
        }
      }
    } catch (err) {
      console.error('Failed to notify admins:', err);
    }

    revalidatePath('/portal');
    revalidatePath('/dashboard-rab');
    return { success: true, id: laporan.id };
  } catch (err: any) {
    console.error('Error in submitLaporanKegiatan:', err);
    return { error: err.message || 'Terjadi kesalahan sistem saat mengirim laporan kegiatan.' };
  }
}

export async function deleteFasilitator(id: string) {
  const { error: authError } = await checkAuth(ADMIN_ONLY_ROLES);
  if (authError) throw new Error(authError);

  await prisma.$transaction(async (tx) => {
    const fasil = await tx.fasilitator.findUnique({ where: { id } })
    const userIdToDelete = fasil?.userId;

    await tx.laporanKegiatan.deleteMany({ where: { fasilitatorId: id } })
    await tx.rekapHonorarium.deleteMany({ where: { fasilitatorId: id } })
    await tx.expenseRequest.deleteMany({ where: { fasilitatorId: id } })

    await tx.fasilitator.delete({
      where: { id }
    })

    if (userIdToDelete) {
      await tx.user.deleteMany({ where: { id: userIdToDelete } })
    }
  })

  revalidatePath('/fasilitator')
}

export async function toggleFasilitatorStatus(id: string, isActive: boolean) {
  const { error: authError } = await checkAuth(ADMIN_ONLY_ROLES);
  if (authError) throw new Error(authError);

  await prisma.$transaction(async (tx) => {
    const fasil = await tx.fasilitator.update({
      where: { id },
      data: { isActive }
    })

    if (fasil.userId) {
      await tx.user.update({
        where: { id: fasil.userId },
        data: { isActive }
      })
    }
  })

  revalidatePath('/fasilitator')
}

export async function deleteLaporanKegiatan(laporanId: string, fasilitatorId: string) {
  const { error: authError, session } = await checkAuth();
  if (authError || !session?.user?.id) return { error: authError || 'Unauthorized' };

  const lap = await prisma.laporanKegiatan.findUnique({
    where: { id: laporanId },
    include: { fasilitator: { select: { userId: true } } }
  })

  if (!lap) return { error: 'Laporan tidak ditemukan' }
  const isOwner = lap.fasilitatorId === fasilitatorId && lap.fasilitator?.userId === session.user.id;
  if (!isOwner && session.user.role !== 'ADMIN') return { error: 'Forbidden' };
  
  if (lap.rekapHonorariumId || lap.statusTransport === 'PAID') {
    return { error: 'Laporan sudah dibayar (Transport/Honor) sehingga tidak dapat dihapus.' }
  }

  await prisma.laporanKegiatan.delete({
    where: { id: laporanId }
  })
  
  revalidatePath('/', 'layout')
  return { success: true }
}

export async function updateLaporanKegiatan(laporanId: string, data: {
  date?: string | Date;
  topic?: string;
  attendance?: number;
  evaluation?: string;
  tingkatSekolah?: string;
  metodePelaksanaan?: string;
  jumlahJPIntra?: number;
  jumlahJPEkstra?: number;
  biayaTransport?: number;
  biayaTransportLaut?: number;
}) {
  try {
    const { error: authError } = await checkAuth(ADMIN_ONLY_ROLES);
    if (authError) return { error: authError };

    const lap = await prisma.laporanKegiatan.findUnique({
      where: { id: laporanId },
      include: { fasilitator: true }
    });
    if (!lap) return { error: 'Laporan tidak ditemukan' };

    const updateData: any = {};
    if (data.date) updateData.date = new Date(data.date);
    if (data.topic !== undefined) updateData.topic = data.topic;
    if (data.attendance !== undefined) updateData.attendance = Number(data.attendance) || 0;
    if (data.evaluation !== undefined) updateData.evaluation = data.evaluation;
    if (data.tingkatSekolah !== undefined) updateData.tingkatSekolah = data.tingkatSekolah;
    if (data.metodePelaksanaan !== undefined) updateData.metodePelaksanaan = data.metodePelaksanaan;
    if (data.jumlahJPIntra !== undefined) updateData.jumlahJPIntra = Number(data.jumlahJPIntra) || 0;
    if (data.jumlahJPEkstra !== undefined) updateData.jumlahJPEkstra = Number(data.jumlahJPEkstra) || 0;
    if (data.biayaTransport !== undefined) updateData.biayaTransport = Number(data.biayaTransport) || 0;
    if (data.biayaTransportLaut !== undefined) updateData.biayaTransportLaut = Number(data.biayaTransportLaut) || 0;

    const updated = await prisma.laporanKegiatan.update({
      where: { id: laporanId },
      data: updateData
    });

    revalidatePath('/fasilitator/laporan');
    revalidatePath('/fasilitator/rekap-honor');
    revalidatePath('/dashboard-rab');
    revalidatePath('/portal');
    revalidatePath('/', 'layout');

    return { success: true, data: updated };
  } catch (err: any) {
    console.error('Error in updateLaporanKegiatan:', err);
    return { error: err.message || 'Gagal memperbarui laporan kegiatan' };
  }
}


export async function deleteExpense(id: string) {
  const { error: authError } = await checkAuth(CASHFLOW_READ_ROLES);
  if (authError) return { error: authError };
  /* deleteExpense_auth */
  try {
    // Delete corresponding journal entry if exists
    try {
      const ref = `SNT-EXP-${id.slice(-8)}`;
      await prisma.journalEntryLine.deleteMany({
        where: { journalEntry: { reference: ref } }
      });
      await prisma.journalEntry.deleteMany({
        where: { reference: ref }
      });
    } catch (jErr) {
      console.error('Non-blocking journal deletion error:', jErr);
    }

    await prisma.$transaction(async (tx) => {
      await tx.kwitansiRecord.deleteMany({
        where: { expenseId: id, rekapId: null },
      });
      await tx.kwitansiRecord.updateMany({
        where: { expenseId: id, rekapId: { not: null } },
        data: { expenseId: null },
      });
      await tx.invoiceRecord.deleteMany({
        where: { expenseId: id, rekapId: null },
      });
      await tx.invoiceRecord.updateMany({
        where: { expenseId: id, rekapId: { not: null } },
        data: { expenseId: null },
      });
      await tx.fasilitatorAkomodasi.updateMany({
        where: { expenseId: id },
        data: { expenseId: null },
      });
      await tx.expenseRequest.delete({ where: { id } });
    });

    revalidatePath('/dashboard-rab');
    revalidatePath('/pengeluaran');
    revalidatePath('/laporan-pengeluaran');
    revalidatePath('/laporan-paket');
    revalidatePath('/pelaporan-swakelola');
    revalidatePath('/alat-bahan-iot');
    revalidatePath('/buku-register');
    revalidatePath('/laporan/kka-snt');
    revalidatePath('/jurnal');
    return { success: true };
  } catch (err: any) {
    return { error: err.message || 'Gagal menghapus pengeluaran' };
  }
}

export async function uploadLaporanFisik(laporanId: string, fileUrl: string) {
  const { error: authError, session } = await checkAuth();
  if (authError || !session?.user?.id) throw new Error(authError || 'Unauthorized');

  const lap = await prisma.laporanKegiatan.findUnique({
    where: { id: laporanId },
    include: { fasilitator: { select: { userId: true } } }
  })
  if (!lap) throw new Error('Not found')
  if (!hasAnyRole(session.user.role, SNT_MANAGE_ROLES) && lap.fasilitator?.userId !== session.user.id) {
    throw new Error('Forbidden')
  }

  await prisma.laporanKegiatan.update({
    where: { id: laporanId },
    data: { fileLaporanFisik: fileUrl }
  })

  revalidatePath('/portal', 'layout')
  revalidatePath('/dashboard-rab', 'layout')
  revalidatePath('/fasilitator', 'layout')
  return { success: true }
}


export async function getLaporanPengeluaran(
  startDate?: string,
  endDate?: string,
  categoryId?: string,
  scope: 'PRIMARY_RAB' | 'IOT' | 'ALL' = 'PRIMARY_RAB'
) {
  const { error: authError } = await checkAuth(CASHFLOW_READ_ROLES);
  if (authError) return [];

  const where: any = {
    status: 'APPROVED'
  };
  
  if (categoryId) {
    where.rabItem = { categoryId };
  }

  if (startDate && endDate) {
    where.date = {
      gte: new Date(startDate),
      lte: new Date(endDate)
    };
  } else if (startDate) {
    where.date = { gte: new Date(startDate) };
  } else if (endDate) {
    where.date = { lte: new Date(endDate) };
  }

  const expenses = await prisma.expenseRequest.findMany({
    where,
    include: {
      rabItem: {
        include: {
          category: true
        }
      },
      fasilitator: true,
      kwitansiRecord: true,
      invoiceRecord: true
    },
    orderBy: {
      date: 'desc'
    }
  });

  if (categoryId || scope === 'ALL') return expenses;
  if (scope === 'IOT') {
    return expenses.filter(e => isIotRabCategory(e.rabItem?.category?.name));
  }
  return expenses.filter(e => isPrimaryRabCategory(e.rabItem?.category?.name));
}

// ==================== APP SETTINGS ====================

export async function getAppSetting(key: string, defaultValue: string) {
  const { error: authError } = await checkAuth();
  if (authError) return defaultValue;

  const setting = await prisma.appSetting.findFirst({
    where: {
      OR: [
        { key: key },
        { key: key.toLowerCase() },
        { key: key.toUpperCase() }
      ]
    }
  });
  return setting ? setting.value : defaultValue;
}

export async function updateAppSetting(key: string, value: string, label?: string) {
  const { error: authError } = await checkAuth(ADMIN_ONLY_ROLES);
  if (authError) throw new Error(authError);

  const setting = await prisma.appSetting.upsert({
    where: { key: key.toLowerCase() },
    update: { value, label: label || null },
    create: { key: key.toLowerCase(), value, label: label || null }
  });
  revalidatePath('/snt-akun');
  revalidatePath('/fasilitator/rekap-honor');
  revalidatePath('/portal/laporan');
  return setting;
}

export async function updateBulkFasilitatorTransportSettings(data: { id: string, jarakPPKm: number, besaranTransport: number }[]) {
  const { error: authError } = await checkAuth(ADMIN_ONLY_ROLES);
  if (authError) throw new Error(authError);

  for (const item of data) {
    await prisma.fasilitator.update({
      where: { id: item.id },
      data: {
        jarakPPKm: item.jarakPPKm,
        besaranTransport: item.besaranTransport
      }
    });
  }
  revalidatePath('/snt-akun');
}

export async function updateExpense(
  id: string, 
  data: {
    rabItemId: string,
    amount: number,
    description: string,
    fasilitatorId?: string,
    lokasiSnt?: string | null,
    date?: Date,
    receiptUrl?: string,
    receiptUrls?: string[],
    realizationType?: 'REAL' | 'PELAPORAN',
    vendorReceiptNo?: string | null
  }
) {
  const { error: authError, session } = await checkAuth(SNT_MANAGE_ROLES);
  if (authError) return { error: authError };

  const expense = await prisma.expenseRequest.findUnique({
    where: { id }
  });

  if (!expense) return { error: 'Expense not found' };

  const hasReceiptUrlsOverride = data.receiptUrls !== undefined;
  const nextReceiptUrls = hasReceiptUrlsOverride
    ? normalizeReceiptUrlList(data.receiptUrls || [])
    : data.receiptUrl
      ? normalizeReceiptUrlList([...(expense.receiptUrls || []), data.receiptUrl])
      : undefined;

  try {
    const updated = await prisma.expenseRequest.update({
      where: { id },
      data: {
        rabItemId: data.rabItemId,
        amount: data.amount,
        description: data.description,
        fasilitatorId: data.fasilitatorId || null,
        ...(data.lokasiSnt !== undefined ? { lokasiSnt: data.lokasiSnt?.trim() || null } : {}),
        ...(data.realizationType ? { realizationType: data.realizationType } : {}),
        ...(data.vendorReceiptNo !== undefined ? { vendorReceiptNo: data.vendorReceiptNo?.trim() || null } : {}),
        ...(data.date ? { date: data.date } : {}),
        ...(hasReceiptUrlsOverride
          ? {
              receiptUrls: nextReceiptUrls,
              receiptUrl: nextReceiptUrls?.[0] || null,
            }
          : data.receiptUrl
            ? {
                receiptUrl: data.receiptUrl,
                paymentReceiptUrl: data.receiptUrl,
                receiptUrls: nextReceiptUrls,
              }
            : {})
      },
      include: {
        rabItem: true,
        fasilitator: true
      }
    });

    // Sinkronkan Jurnal Akuntansi agar tetap konsisten dengan status REAL vs PELAPORAN
    try {
      const ref = `SNT-EXP-${id.slice(-8)}`;
      const existingJournal = await prisma.journalEntry.findFirst({
        where: { reference: ref },
        include: { lines: true }
      });

      if (updated.realizationType === 'PELAPORAN') {
        if (existingJournal) {
          await prisma.journalEntryLine.deleteMany({
            where: { journalEntryId: existingJournal.id }
          });
          await prisma.journalEntry.delete({
            where: { id: existingJournal.id }
          });
        }
      } else if (updated.status === 'APPROVED') {
        if (existingJournal) {
          await prisma.journalEntry.update({
            where: { id: existingJournal.id },
            data: {
              date: updated.date,
              description: `[KKA SNT] ${updated.description}`,
              totalDebit: updated.amount,
              totalCredit: updated.amount,
            }
          });
          for (const line of existingJournal.lines) {
            await prisma.journalEntryLine.update({
              where: { id: line.id },
              data: line.debit > 0
                ? { debit: updated.amount, credit: 0, description: `[KKA SNT] ${updated.description}` }
                : { debit: 0, credit: updated.amount, description: `Kas Keluar Proyek SNT: ${updated.description}` }
            });
          }
        } else {
          const kkaAccount = await prisma.account.findUnique({ where: { code: '600.10.034' } });
          const kasAccount = await prisma.account.findUnique({ where: { code: '111.10.101' } });
          const period = await prisma.fiscalPeriod.findFirst({ where: { name: '2026' } });
          if (kkaAccount && kasAccount) {
            const lastEntry = await prisma.journalEntry.findFirst({
              where: { entryNumber: { startsWith: 'JU-2026-' } },
              orderBy: { entryNumber: 'desc' }
            });
            let nextSeq = 850;
            if (lastEntry) {
              const num = parseInt(lastEntry.entryNumber.split('-')[2] || '0', 10);
              if (!isNaN(num)) nextSeq = num + 1;
            }
            await prisma.journalEntry.create({
              data: {
                entryNumber: `JU-2026-${String(nextSeq).padStart(4, '0')}`,
                date: updated.date,
                description: `[KKA SNT] ${updated.description}`,
                reference: ref,
                status: 'POSTED',
                totalDebit: updated.amount,
                totalCredit: updated.amount,
                fiscalPeriodId: period?.id || null,
                createdById: session?.user?.id || expense.createdById,
                lines: {
                  create: [
                    {
                      accountId: kkaAccount.id,
                      debit: updated.amount,
                      credit: 0,
                      description: `[KKA SNT] ${updated.description}`
                    },
                    {
                      accountId: kasAccount.id,
                      debit: 0,
                      credit: updated.amount,
                      description: `Kas Keluar Proyek SNT: ${updated.description}`
                    }
                  ]
                }
              }
            });
          }
        }
      }
    } catch (jErr) {
      console.error('Non-blocking journal update sync error:', jErr);
    }

    revalidatePath('/dashboard-rab');
    revalidatePath('/laporan-pengeluaran');
    revalidatePath('/pengeluaran');
    revalidatePath('/laporan-paket');
    revalidatePath('/pelaporan-swakelola');
    revalidatePath('/buku-register');
    revalidatePath('/alat-bahan-iot');
    revalidatePath('/laporan/kka-snt');
    revalidatePath('/jurnal');
    return { success: true, expense: updated };
  } catch (error: any) {
    return { error: error.message };
  }
}

export async function createRabCategory(name: string) {
  const { error: authError } = await checkAuth(ADMIN_ONLY_ROLES);
  if (authError) return { error: authError };

  const project = await prisma.rabProject.findFirst();
  if (!project) return { error: 'Project RAB tidak ditemukan' };

  try {
    const cat = await prisma.rabCategory.create({
      data: {
        name,
        projectId: project.id
      }
    });
    revalidatePath('/dashboard-rab');
    return { success: true, category: cat };
  } catch (err: any) {
    return { error: err.message };
  }
}

export async function createRabItem(data: {
  categoryId: string,
  code: string,
  name: string,
  volume?: string,
  unitPrice?: number,
  totalBudget: number
}) {
  const { error: authError } = await checkAuth(ADMIN_ONLY_ROLES);
  if (authError) return { error: authError };

  try {
    const category = await prisma.rabCategory.findUnique({
      where: { id: data.categoryId },
      include: { project: true }
    });
    if (!category) return { error: 'Kategori RAB tidak ditemukan' };

    const item = await prisma.rabItem.create({
      data: {
        categoryId: data.categoryId,
        code: data.code,
        name: data.name,
        volume: data.volume || null,
        unitPrice: Number(data.unitPrice) || 0,
        totalBudget: Number(data.totalBudget) || 0
      }
    });

    if (category.project) {
      const allItems = await prisma.rabItem.findMany({
        where: { category: { projectId: category.project.id } }
      });
      const newTotal = allItems.reduce((sum, it) => sum + it.totalBudget, 0);
      await prisma.rabProject.update({
        where: { id: category.project.id },
        data: { totalBudget: newTotal }
      });
    }

    revalidatePath('/dashboard-rab');
    revalidatePath('/pengeluaran');
    revalidatePath('/laporan-pengeluaran');
    revalidatePath('/alat-bahan-iot');
    return { success: true, item };
  } catch (err: any) {
    return { error: err.message };
  }
}

export async function updateRabItem(
  id: string,
  data: {
    code?: string,
    name?: string,
    volume?: string,
    unitPrice?: number,
    totalBudget?: number,
    categoryId?: string
  }
) {
  const { error: authError } = await checkAuth(CASHFLOW_READ_ROLES);
  if (authError) return { error: authError };

  try {
    const item = await prisma.rabItem.findUnique({
      where: { id },
      include: { category: { include: { project: true } } }
    });
    if (!item) return { error: 'Item RAB tidak ditemukan' };

    const updated = await prisma.rabItem.update({
      where: { id },
      data: {
        ...(data.code ? { code: data.code } : {}),
        ...(data.name ? { name: data.name } : {}),
        ...(data.volume !== undefined ? { volume: data.volume } : {}),
        ...(data.unitPrice !== undefined ? { unitPrice: Number(data.unitPrice) } : {}),
        ...(data.totalBudget !== undefined ? { totalBudget: Number(data.totalBudget) } : {}),
        ...(data.categoryId ? { categoryId: data.categoryId } : {})
      }
    });

    const projectId = item.category?.project?.id;
    if (projectId) {
      const allItems = await prisma.rabItem.findMany({
        where: { category: { projectId } }
      });
      const newTotal = allItems.reduce((sum, it) => sum + it.totalBudget, 0);
      await prisma.rabProject.update({
        where: { id: projectId },
        data: { totalBudget: newTotal }
      });
    }

    revalidatePath('/dashboard-rab');
    revalidatePath('/pengeluaran');
    revalidatePath('/laporan-pengeluaran');
    revalidatePath('/alat-bahan-iot');
    return { success: true, item: updated };
  } catch (err: any) {
    return { error: err.message };
  }
}

export async function deleteRabItem(id: string) {
  const { error: authError } = await checkAuth(ADMIN_ONLY_ROLES);
  if (authError) return { error: authError };

  try {
    const item = await prisma.rabItem.findUnique({
      where: { id },
      include: { expenses: true, category: { include: { project: true } } }
    });
    if (!item) return { error: 'Item RAB tidak ditemukan' };

    if (item.expenses.length > 0) {
      return { error: 'Tidak dapat menghapus item RAB yang sudah memiliki riwayat pengeluaran.' };
    }

    const projectId = item.category?.project?.id;
    await prisma.rabItem.delete({ where: { id } });

    if (projectId) {
      const allItems = await prisma.rabItem.findMany({
        where: { category: { projectId } }
      });
      const newTotal = allItems.reduce((sum, it) => sum + it.totalBudget, 0);
      await prisma.rabProject.update({
        where: { id: projectId },
        data: { totalBudget: newTotal }
      });
    }

    revalidatePath('/dashboard-rab');
    revalidatePath('/pengeluaran');
    revalidatePath('/laporan-pengeluaran');
    revalidatePath('/alat-bahan-iot');
    return { success: true };
  } catch (err: any) {
    return { error: err.message };
  }

}
