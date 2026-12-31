import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ACCOUNTING_WRITE_ROLES, requireApiAuth } from '@/lib/auth-check';
import { buildBudgetLinesFromProjection, simulateProjection } from '@/lib/re-projection';

async function resolveProjectionAccounts() {
  const accounts = await prisma.account.findMany({
    where: { isActive: true, type: { in: ['REVENUE', 'EXPENSE'] } },
    orderBy: [{ level: 'desc' }, { code: 'asc' }],
  });

  const nonHeader = accounts.filter(
    (a) => (a.subType || '').toLowerCase() !== 'header' && a.level >= 2
  );

  const revenueAccount =
    nonHeader.find((a) => a.type === 'REVENUE' && /jasa|ekstra|pendidikan|operasional/i.test(a.name)) ||
    nonHeader.find((a) => a.code === '4120') ||
    nonHeader.find((a) => a.type === 'REVENUE') ||
    accounts.find((a) => a.type === 'REVENUE');

  const payrollAccount =
    nonHeader.find((a) => a.type === 'EXPENSE' && /gaji|upah|honor|salary/i.test(a.name)) ||
    nonHeader.find((a) => a.code === '5210') ||
    nonHeader.find((a) => a.type === 'EXPENSE') ||
    accounts.find((a) => a.type === 'EXPENSE');

  const opexAccount =
    nonHeader.find(
      (a) =>
        a.type === 'EXPENSE' &&
        a.id !== payrollAccount?.id &&
        /operasional|administrasi|umum|sewa|perlengkapan/i.test(a.name)
    ) ||
    nonHeader.find((a) => a.code === '5300') ||
    nonHeader.find((a) => a.type === 'EXPENSE' && a.id !== payrollAccount?.id) ||
    payrollAccount;

  return { revenueAccount, payrollAccount, opexAccount };
}

export async function POST(request: Request) {
  try {
    const { errorResponse } = await requireApiAuth(ACCOUNTING_WRITE_ROLES);
    if (errorResponse) return errorResponse;

    const body = await request.json();
    const scenarioId = String(body?.scenarioId || '');
    if (!scenarioId) {
      return NextResponse.json({ error: 'Parameter scenarioId wajib diisi' }, { status: 400 });
    }

    const scenario = await prisma.reProjectionScenario.findUnique({
      where: { id: scenarioId },
    });
    if (!scenario) {
      return NextResponse.json({ error: 'Skenario proyeksi tidak ditemukan' }, { status: 404 });
    }

    const { revenueAccount, payrollAccount, opexAccount } = await resolveProjectionAccounts();
    if (!revenueAccount || !payrollAccount || !opexAccount) {
      return NextResponse.json(
        {
          error:
            'Akun Bagan Akun (Pendapatan & Beban) belum tersedia. Pastikan Bagan Akun di APKA Induk sudah terisi.',
        },
        { status: 422 }
      );
    }

    // Ensure Company & FiscalPeriod for targetYear exist
    let company = await prisma.company.findFirst();
    if (!company) {
      company = await prisma.company.create({
        data: { name: 'PT. JT Robotic Explorer', taxType: 'PKP' },
      });
    }

    const yearStr = String(scenario.targetYear);
    let fiscalPeriod = await prisma.fiscalPeriod.findFirst({
      where: { name: yearStr },
    });
    if (!fiscalPeriod) {
      fiscalPeriod = await prisma.fiscalPeriod.create({
        data: {
          name: yearStr,
          startDate: new Date(`${scenario.targetYear}-01-01T00:00:00.000Z`),
          endDate: new Date(`${scenario.targetYear}-12-31T23:59:59.999Z`),
          status: 'OPEN',
          companyId: company.id,
        },
      });
    }

    const simulation = simulateProjection(scenario);
    const budgetLines = buildBudgetLinesFromProjection(simulation, {
      revenueAccountId: revenueAccount.id,
      payrollAccountId: payrollAccount.id,
      opexAccountId: opexAccount.id,
    });

    const budgetName = `Anggaran Operasional RE ${scenario.targetYear} - ${scenario.name}`;

    // Upsert by linked syncedBudgetId or by name + fiscalPeriodId
    const existingBudget = scenario.syncedBudgetId
      ? await prisma.budget.findUnique({ where: { id: scenario.syncedBudgetId } })
      : await prisma.budget.findFirst({
          where: { name: budgetName, fiscalPeriodId: fiscalPeriod.id },
        });

    let budget;
    if (existingBudget) {
      await prisma.budgetLine.deleteMany({ where: { budgetId: existingBudget.id } });
      budget = await prisma.budget.update({
        where: { id: existingBudget.id },
        data: {
          name: budgetName,
          fiscalPeriodId: fiscalPeriod.id,
          status: 'ACTIVE',
          lines: {
            create: budgetLines.map((line) => ({
              accountId: line.accountId,
              monthlyAmounts: line.monthlyAmounts,
              totalAmount: line.totalAmount,
            })),
          },
        },
        include: {
          fiscalPeriod: true,
          lines: { include: { account: { select: { id: true, code: true, name: true, type: true } } } },
        },
      });
    } else {
      budget = await prisma.budget.create({
        data: {
          name: budgetName,
          fiscalPeriodId: fiscalPeriod.id,
          status: 'ACTIVE',
          lines: {
            create: budgetLines.map((line) => ({
              accountId: line.accountId,
              monthlyAmounts: line.monthlyAmounts,
              totalAmount: line.totalAmount,
            })),
          },
        },
        include: {
          fiscalPeriod: true,
          lines: { include: { account: { select: { id: true, code: true, name: true, type: true } } } },
        },
      });
    }

    const updatedScenario = await prisma.reProjectionScenario.update({
      where: { id: scenario.id },
      data: {
        syncedBudgetId: budget.id,
        syncedAt: new Date(),
      },
    });

    return NextResponse.json({
      success: true,
      budget,
      scenario: updatedScenario,
      mappedAccounts: {
        revenue: `${revenueAccount.code} - ${revenueAccount.name}`,
        payroll: `${payrollAccount.code} - ${payrollAccount.name}`,
        opex: `${opexAccount.code} - ${opexAccount.name}`,
      },
    });
  } catch (error) {
    console.error('POST /api/re-projection/sync-budget error:', error);
    return NextResponse.json({ error: 'Gagal menyinkronkan ke Anggaran APKA' }, { status: 500 });
  }
}
