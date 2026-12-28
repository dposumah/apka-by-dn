import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ACCOUNTING_READ_ROLES, requireApiAuth } from '@/lib/auth-check';
import { classifyRabCategory } from '@/lib/snt-rab-scope';
import { isWilayah2ExclusiveRabCode } from '@/lib/snt-rab-pos-catalog';

export async function GET(req: NextRequest) {
  try {
    const { errorResponse } = await requireApiAuth(ACCOUNTING_READ_ROLES);
    if (errorResponse) return errorResponse;

    const searchParams = req.nextUrl.searchParams;
    const basis = searchParams.get('basis') === 'PELAPORAN' ? 'PELAPORAN' : 'REAL';
    const scope = searchParams.get('scope') === 'ALL' ? 'ALL' : 'PRIMARY';

    // 1. Fetch RAB Project info
    const rabProject = await prisma.rabProject.findFirst({
      include: {
        categories: {
          include: {
            items: {
              orderBy: { code: 'asc' },
            },
          },
          orderBy: { name: 'asc' },
        },
      },
    });

    // 2. Fetch all SNT revenue journals (account 400.10.105) + Termin I Swakelola reference
    const [revAccount, swakelolaDraft] = await Promise.all([
      prisma.account.findUnique({
        where: { code: '400.10.105' },
        include: {
          journalLines: {
            where: { journalEntry: { status: 'POSTED' } },
            include: { journalEntry: true },
          },
        },
      }),
      prisma.sntReportDraft.findUnique({
        where: {
          templateCode_periodKey: {
            templateCode: 'SWAKELOLA_PELAPORAN_CONFIG',
            periodKey: 'DEFAULT',
          },
        },
        select: { content: true },
      }),
    ]);

    let totalRevenue = 0;
    const revenueEntries: any[] = [];
    if (revAccount) {
      revAccount.journalLines.forEach((line) => {
        const amt = line.credit - line.debit;
        totalRevenue += amt;
        revenueEntries.push({
          id: line.id,
          entryNumber: line.journalEntry.entryNumber,
          date: line.journalEntry.date,
          description: line.description || line.journalEntry.description,
          amount: amt,
        });
      });
    }

    const swakContent =
      swakelolaDraft?.content && typeof swakelolaDraft.content === 'object'
        ? (swakelolaDraft.content as Record<string, unknown>)
        : {};
    const termin1Swakelola = Number(swakContent.customTermin1Amount) || 0;

    // 3. Fetch approved ExpenseRequests strictly separated by basis (REAL vs PELAPORAN)
    const approvedExpenses = await prisma.expenseRequest.findMany({
      where: {
        status: 'APPROVED',
        realizationType: basis,
      },
      include: {
        rabItem: {
          include: { category: true },
        },
        fasilitator: true,
      },
      orderBy: { date: 'desc' },
    });

    let primaryBudget = 0;
    let wilayah2Budget = 0;
    let allBudget = 0;
    let primaryRealized = 0;
    let unbudgetedRealized = 0;
    let iotRealized = 0;
    let primaryCount = 0;
    let unbudgetedCount = 0;
    let iotCount = 0;

    const categorySummary: Record<
      string,
      {
        id: string;
        name: string;
        rabScope: 'PRIMARY_RAB' | 'UNBUDGETED' | 'IOT';
        budget: number;
        realized: number;
        remaining: number;
        items: { code: string; name: string; budget: number; realized: number; remaining: number }[];
      }
    > = {};

    rabProject?.categories.forEach((cat) => {
      const rabScope = classifyRabCategory(cat.name);
      const catBudget = cat.items.reduce((sum, it) => sum + (it.totalBudget || 0), 0);
      allBudget += catBudget;
      if (rabScope === 'PRIMARY_RAB') {
        primaryBudget += catBudget;
        wilayah2Budget += cat.items
          .filter((it) => isWilayah2ExclusiveRabCode(it.code))
          .reduce((sum, it) => sum + (it.totalBudget || 0), 0);
      }
      categorySummary[cat.id] = {
        id: cat.id,
        name: cat.name,
        rabScope,
        budget: catBudget,
        realized: 0,
        remaining: catBudget,
        items: cat.items.map((it) => ({
          code: it.code,
          name: it.name,
          budget: it.totalBudget || 0,
          realized: 0,
          remaining: it.totalBudget || 0,
        })),
      };
    });

    const scopedExpenses: typeof approvedExpenses = [];

    approvedExpenses.forEach((exp) => {
      const catName = exp.rabItem?.category?.name || '';
      const rabScope = classifyRabCategory(catName);
      if (rabScope === 'PRIMARY_RAB') {
        primaryRealized += exp.amount;
        primaryCount += 1;
      } else if (rabScope === 'IOT') {
        iotRealized += exp.amount;
        iotCount += 1;
      } else {
        unbudgetedRealized += exp.amount;
        unbudgetedCount += 1;
      }

      if (scope === 'PRIMARY' && rabScope !== 'PRIMARY_RAB') {
        return;
      }
      scopedExpenses.push(exp);

      const catId = exp.rabItem?.categoryId;
      if (catId && categorySummary[catId]) {
        categorySummary[catId].realized += exp.amount;
        categorySummary[catId].remaining =
          categorySummary[catId].budget - categorySummary[catId].realized;
        const it = categorySummary[catId].items.find(
          (i) => i.code === exp.rabItem?.code
        );
        if (it) {
          it.realized += exp.amount;
          it.remaining = it.budget - it.realized;
        }
      }
    });

    const visibleCategories = Object.values(categorySummary).filter((cat) =>
      scope === 'PRIMARY' ? cat.rabScope === 'PRIMARY_RAB' : true
    );

    const totalBudget = scope === 'PRIMARY' ? primaryBudget : allBudget;
    const totalExpense = scopedExpenses.reduce((sum, e) => sum + e.amount, 0);
    const allRealized = primaryRealized + unbudgetedRealized + iotRealized;

    // 4. Calculate Keuntungan (Sisa dari Pagu RAB & Sisa dari Dana Masuk Termin)
    const remainingBudget = totalBudget - totalExpense;
    const wilayah2Profit = wilayah2Budget - primaryRealized;
    const effectiveRevenue = totalRevenue > 0 ? totalRevenue : termin1Swakelola;
    const netProfit = effectiveRevenue - totalExpense;

    return NextResponse.json({
      projectName: rabProject?.name || 'Penyelenggara Robotik (6 Lokasi)',
      basis,
      scope,
      totalBudget,
      primaryBudget,
      wilayah2Budget,
      allBudget,
      totalRevenue,
      termin1Swakelola,
      effectiveRevenue,
      totalExpense,
      primaryRealized,
      unbudgetedRealized,
      iotRealized,
      allRealized,
      primaryCount,
      unbudgetedCount,
      iotCount,
      netProfit,
      remainingBudget,
      wilayah2Profit,
      revenueEntries,
      categories: visibleCategories,
      expenses: scopedExpenses.map((e) => ({
        id: e.id,
        date: e.date,
        description: e.description,
        amount: e.amount,
        realizationType: e.realizationType,
        rabCode: e.rabItem?.code || '-',
        categoryName: e.rabItem?.category?.name || 'Lain-lain',
        itemName: e.rabItem?.name || '-',
        fasilitatorName: e.fasilitator?.namaLengkap || null,
      })),
    });
  } catch (error) {
    console.error('Error fetching KKA SNT report:', error);
    return NextResponse.json({ error: 'Gagal memuat laporan KKA SNT' }, { status: 500 });
  }
}
