import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ACCOUNTING_READ_ROLES, requireApiAuth } from '@/lib/auth-check';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { errorResponse } = await requireApiAuth(ACCOUNTING_READ_ROLES);
    if (errorResponse) return errorResponse;

    const { id } = await params;
    const budget = await prisma.budget.findUnique({
      where: { id },
      include: {
        fiscalPeriod: true,
        lines: {
          include: {
            account: {
              select: { id: true, code: true, name: true, type: true },
            },
          },
          orderBy: { account: { code: 'asc' } },
        },
      },
    });

    if (!budget) return NextResponse.json({ error: 'Anggaran tidak ditemukan' }, { status: 404 });

    const accountIds = budget.lines.map((l) => l.accountId);
    const actualByAccountMonth = new Map<string, number[]>();

    if (accountIds.length > 0 && budget.fiscalPeriod) {
      const postedLines = await prisma.journalEntryLine.findMany({
        where: {
          accountId: { in: accountIds },
          journalEntry: {
            status: 'POSTED',
            date: {
              gte: budget.fiscalPeriod.startDate,
              lte: budget.fiscalPeriod.endDate,
            },
          },
        },
        select: {
          accountId: true,
          debit: true,
          credit: true,
          account: { select: { type: true } },
          journalEntry: { select: { date: true } },
        },
      });

      for (const jl of postedLines) {
        const monthIdx = new Date(jl.journalEntry.date).getMonth();
        if (monthIdx < 0 || monthIdx > 11) continue;
        const arr = actualByAccountMonth.get(jl.accountId) ?? Array(12).fill(0);
        const amount =
          jl.account.type === 'REVENUE' ? jl.credit - jl.debit : jl.debit - jl.credit;
        arr[monthIdx] += amount;
        actualByAccountMonth.set(jl.accountId, arr);
      }
    }

    const enrichedLines = budget.lines.map((line) => {
      const monthlyAmounts = Array.isArray(line.monthlyAmounts)
        ? (line.monthlyAmounts as number[]).map((v) => Number(v) || 0)
        : Array(12).fill(0);
      const actualAmounts = actualByAccountMonth.get(line.accountId) ?? Array(12).fill(0);
      const totalActual = actualAmounts.reduce((a, b) => a + b, 0);
      return {
        ...line,
        monthlyAmounts,
        actualAmounts,
        totalActual,
      };
    });

    return NextResponse.json({
      ...budget,
      fiscalPeriodName: budget.fiscalPeriod?.name || budget.fiscalPeriodId,
      lines: enrichedLines,
    });
  } catch (error) {
    console.error('GET /api/budgets/[id] error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
