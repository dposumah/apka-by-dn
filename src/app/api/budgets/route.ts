import { NextResponse } from 'next/server';
import { BudgetStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { ACCOUNTING_READ_ROLES, ACCOUNTING_WRITE_ROLES, requireApiAuth } from '@/lib/auth-check';

export async function GET(request: Request) {
  try {
    const { errorResponse } = await requireApiAuth(ACCOUNTING_READ_ROLES);
    if (errorResponse) return errorResponse;

    const { searchParams } = new URL(request.url);
    const includeMeta = searchParams.get('meta') === '1';

    const budgets = await prisma.budget.findMany({
      include: {
        fiscalPeriod: true,
        lines: {
          include: {
            account: {
              select: { id: true, code: true, name: true, type: true },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Calculate real realized totals from POSTED journal entries per budget's fiscal period
    const enriched = await Promise.all(
      budgets.map(async (b) => {
        const accountIds = b.lines.map((l) => l.accountId);
        let totalRealized = 0;

        if (accountIds.length > 0 && b.fiscalPeriod) {
          const postedLines = await prisma.journalEntryLine.findMany({
            where: {
              accountId: { in: accountIds },
              journalEntry: {
                status: 'POSTED',
                date: {
                  gte: b.fiscalPeriod.startDate,
                  lte: b.fiscalPeriod.endDate,
                },
              },
            },
            select: {
              debit: true,
              credit: true,
              account: { select: { type: true } },
            },
          });

          for (const jl of postedLines) {
            totalRealized +=
              jl.account.type === 'REVENUE' ? jl.credit - jl.debit : jl.debit - jl.credit;
          }
        }

        const totalBudget = b.lines.reduce((sum, l) => sum + l.totalAmount, 0);
        const totalRevenueBudget = b.lines
          .filter((l) => l.account?.type === 'REVENUE')
          .reduce((sum, l) => sum + l.totalAmount, 0);
        const totalExpenseBudget = b.lines
          .filter((l) => l.account?.type !== 'REVENUE')
          .reduce((sum, l) => sum + l.totalAmount, 0);

        return {
          ...b,
          fiscalPeriodName: b.fiscalPeriod?.name || b.fiscalPeriodId,
          totalBudget,
          totalRevenueBudget,
          totalExpenseBudget,
          totalRealized,
        };
      })
    );

    if (includeMeta) {
      const [fiscalPeriods, accounts] = await Promise.all([
        prisma.fiscalPeriod.findMany({ orderBy: { startDate: 'desc' } }),
        prisma.account.findMany({
          where: { isActive: true, type: { in: ['REVENUE', 'EXPENSE'] } },
          select: { id: true, code: true, name: true, type: true, subType: true },
          orderBy: { code: 'asc' },
        }),
      ]);
      return NextResponse.json({
        budgets: enriched,
        fiscalPeriods,
        accounts: accounts.filter((a) => (a.subType || '').toLowerCase() !== 'header'),
      });
    }

    return NextResponse.json(enriched);
  } catch (error) {
    console.error('GET /api/budgets error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { errorResponse } = await requireApiAuth(ACCOUNTING_WRITE_ROLES);
    if (errorResponse) return errorResponse;

    const body = await request.json();
    const { name, fiscalPeriodId, status, lines } = body;

    if (!name || !fiscalPeriodId || !Array.isArray(lines) || lines.length === 0) {
      return NextResponse.json({ error: 'Input anggaran tidak lengkap' }, { status: 400 });
    }

    const budget = await prisma.budget.create({
      data: {
        name,
        fiscalPeriodId,
        status: (status as BudgetStatus) || 'DRAFT',
        lines: {
          create: lines.map((l: { accountId: string; monthlyAmounts: number[] }) => ({
            accountId: l.accountId,
            monthlyAmounts: l.monthlyAmounts,
            totalAmount: Array.isArray(l.monthlyAmounts)
              ? l.monthlyAmounts.reduce((a, b) => a + (Number(b) || 0), 0)
              : 0,
          })),
        },
      },
      include: {
        fiscalPeriod: true,
        lines: {
          include: { account: { select: { id: true, code: true, name: true, type: true } } },
        },
      },
    });

    return NextResponse.json(budget, { status: 201 });
  } catch (error) {
    console.error('POST /api/budgets error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
