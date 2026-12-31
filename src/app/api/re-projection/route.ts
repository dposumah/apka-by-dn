import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { ACCOUNTING_READ_ROLES, ACCOUNTING_WRITE_ROLES, requireApiAuth } from '@/lib/auth-check';
import {
  BASELINE_2026_RECORDS,
  DEFAULT_2027_SCENARIOS,
  DEFAULT_OPEX_ITEMS,
} from '@/lib/re-2026-baseline';

const schoolDetailSchema = z.object({
  name: z.string().min(1),
  day: z.string().optional(),
  students: z.number().nonnegative().optional(),
  feePerSession: z.number().nonnegative().optional(),
  amount: z.number(),
  isYhb: z.boolean().optional(),
  note: z.string().optional(),
});

const staffDetailSchema = z.object({
  name: z.string().min(1),
  category: z.enum(['CORE_TEACHING', 'FREELANCE', 'PKL', 'NON_TEACHING']),
  amount: z.number(),
  note: z.string().optional(),
});

const opexItemSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  monthlyAmount: z.number().min(0),
});

const upsertMonthSchema = z.object({
  kind: z.literal('month'),
  year: z.number().int().min(2024).max(2035),
  month: z.number().int().min(1).max(12),
  ekskulYhb: z.number().min(0),
  ekskulReguler: z.number().min(0),
  markas: z.number().min(0),
  holiday: z.number().min(0),
  lainnya: z.number().min(0),
  activeEkskulStudents: z.number().int().min(0).default(0),
  activeMarkasStudents: z.number().int().min(0).default(0),
  salaryCoreTeaching: z.number().min(0),
  salaryFreelance: z.number().min(0),
  salaryPkl: z.number().min(0),
  salaryNonTeaching: z.number().min(0),
  nonSalaryOpex: z.number().min(0).default(0),
  thrAmount: z.number().min(0).default(0),
  schoolDetailsJson: z.array(schoolDetailSchema).optional(),
  staffDetailsJson: z.array(staffDetailSchema).optional(),
  opexDetailsJson: z.array(opexItemSchema).optional(),
  isEstimated: z.boolean().default(false),
  auditNotes: z.string().nullable().optional(),
});

const upsertScenarioSchema = z.object({
  kind: z.literal('scenario'),
  id: z.string().optional(),
  name: z.string().min(2).max(120),
  targetYear: z.number().int().min(2025).max(2035).default(2027),
  baseYear: z.number().int().min(2024).max(2034).default(2026),
  isDefault: z.boolean().optional(),
  baseEkskulStudents: z.number().int().min(0),
  addEkskulStudents: z.number().int().min(-500).max(5000),
  revPerEkskulStudentYr: z.number().min(0),
  baseMarkasStudents: z.number().int().min(0),
  addMarkasStudents: z.number().int().min(-100).max(1000),
  revPerMarkasStudentYr: z.number().min(0),
  holidayRevenueYr: z.number().min(0),
  otherRevenueYr: z.number().min(0),
  includeNonTeachingPayroll: z.boolean(),
  useHolidayPayrollDiscount: z.boolean(),
  monthlyFixedCorePayroll: z.number().min(0),
  monthlyPklPayroll: z.number().min(0),
  monthlyNonTeachingPayroll: z.number().min(0),
  monthlyFreelanceBase: z.number().min(0),
  activeSchoolMonths: z.number().int().min(1).max(12),
  marginalEkskulCostRate: z.number().min(0).max(1),
  marginalMarkasCostRate: z.number().min(0).max(1),
  monthlyNonSalaryOpex: z.number().min(0),
  opexItemsJson: z.array(opexItemSchema).optional(),
  thrPerPerson: z.number().min(0),
  thrRecipientCount: z.number().int().min(0).max(500),
  notes: z.string().nullable().optional(),
});

async function ensureSeeded() {
  const [recordCount, scenarioCount] = await Promise.all([
    prisma.reMonthlyRecord.count({ where: { year: 2026 } }),
    prisma.reProjectionScenario.count({ where: { targetYear: 2027 } }),
  ]);

  if (recordCount === 0) {
    await prisma.$transaction(
      BASELINE_2026_RECORDS.map((rec) =>
        prisma.reMonthlyRecord.upsert({
          where: { year_month: { year: rec.year, month: rec.month } },
          update: {},
          create: {
            year: rec.year,
            month: rec.month,
            ekskulYhb: rec.ekskulYhb,
            ekskulReguler: rec.ekskulReguler,
            markas: rec.markas,
            holiday: rec.holiday,
            lainnya: rec.lainnya,
            activeEkskulStudents: rec.activeEkskulStudents,
            activeMarkasStudents: rec.activeMarkasStudents,
            salaryCoreTeaching: rec.salaryCoreTeaching,
            salaryFreelance: rec.salaryFreelance,
            salaryPkl: rec.salaryPkl,
            salaryNonTeaching: rec.salaryNonTeaching,
            nonSalaryOpex: rec.nonSalaryOpex,
            thrAmount: rec.thrAmount,
            schoolDetailsJson: rec.schoolDetailsJson as unknown as Prisma.InputJsonValue,
            staffDetailsJson: rec.staffDetailsJson as unknown as Prisma.InputJsonValue,
            isEstimated: rec.isEstimated,
            auditNotes: rec.auditNotes ?? null,
          },
        })
      )
    );
  }

  if (scenarioCount === 0) {
    await prisma.$transaction(
      DEFAULT_2027_SCENARIOS.map((sc) =>
        prisma.reProjectionScenario.upsert({
          where: { targetYear_name: { targetYear: sc.targetYear, name: sc.name } },
          update: {},
          create: {
            name: sc.name,
            targetYear: sc.targetYear,
            baseYear: sc.baseYear,
            isDefault: sc.isDefault,
            baseEkskulStudents: sc.baseEkskulStudents,
            addEkskulStudents: sc.addEkskulStudents,
            revPerEkskulStudentYr: sc.revPerEkskulStudentYr,
            baseMarkasStudents: sc.baseMarkasStudents,
            addMarkasStudents: sc.addMarkasStudents,
            revPerMarkasStudentYr: sc.revPerMarkasStudentYr,
            holidayRevenueYr: sc.holidayRevenueYr,
            otherRevenueYr: sc.otherRevenueYr,
            includeNonTeachingPayroll: sc.includeNonTeachingPayroll,
            useHolidayPayrollDiscount: sc.useHolidayPayrollDiscount,
            monthlyFixedCorePayroll: sc.monthlyFixedCorePayroll,
            monthlyPklPayroll: sc.monthlyPklPayroll,
            monthlyNonTeachingPayroll: sc.monthlyNonTeachingPayroll,
            monthlyFreelanceBase: sc.monthlyFreelanceBase,
            activeSchoolMonths: sc.activeSchoolMonths,
            marginalEkskulCostRate: sc.marginalEkskulCostRate,
            marginalMarkasCostRate: sc.marginalMarkasCostRate,
            monthlyNonSalaryOpex: sc.monthlyNonSalaryOpex,
            opexItemsJson: sc.opexItemsJson as unknown as Prisma.InputJsonValue,
            thrPerPerson: sc.thrPerPerson,
            thrRecipientCount: sc.thrRecipientCount,
            notes: sc.notes ?? null,
          },
        })
      )
    );
  }
}

export async function GET(request: Request) {
  try {
    const { errorResponse } = await requireApiAuth(ACCOUNTING_READ_ROLES);
    if (errorResponse) return errorResponse;

    await ensureSeeded();

    const { searchParams } = new URL(request.url);
    const yearParam = Number(searchParams.get('year') || '2026');
    const year = Number.isInteger(yearParam) ? yearParam : 2026;

    const [records, scenarios, availableYearsRaw] = await Promise.all([
      prisma.reMonthlyRecord.findMany({
        where: { year },
        orderBy: { month: 'asc' },
      }),
      prisma.reProjectionScenario.findMany({
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      }),
      prisma.reMonthlyRecord.findMany({
        select: { year: true },
        distinct: ['year'],
        orderBy: { year: 'asc' },
      }),
    ]);

    const availableYears = Array.from(
      new Set([2026, 2027, ...availableYearsRaw.map((r) => r.year)])
    ).sort((a, b) => a - b);

    return NextResponse.json({
      year,
      availableYears,
      records,
      scenarios: scenarios.map((sc) => ({
        ...sc,
        opexItemsJson: Array.isArray(sc.opexItemsJson)
          ? sc.opexItemsJson
          : DEFAULT_OPEX_ITEMS,
      })),
    });
  } catch (error) {
    console.error('GET /api/re-projection error:', error);
    return NextResponse.json({ error: 'Gagal memuat data Proyeksi RE' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { errorResponse } = await requireApiAuth(ACCOUNTING_WRITE_ROLES);
    if (errorResponse) return errorResponse;

    const body = await request.json();

    if (body?.kind === 'month') {
      const parsed = upsertMonthSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: 'Data bulanan tidak valid', details: parsed.error.flatten() },
          { status: 400 }
        );
      }
      const d = parsed.data;
      const saved = await prisma.reMonthlyRecord.upsert({
        where: { year_month: { year: d.year, month: d.month } },
        update: {
          ekskulYhb: d.ekskulYhb,
          ekskulReguler: d.ekskulReguler,
          markas: d.markas,
          holiday: d.holiday,
          lainnya: d.lainnya,
          activeEkskulStudents: d.activeEkskulStudents,
          activeMarkasStudents: d.activeMarkasStudents,
          salaryCoreTeaching: d.salaryCoreTeaching,
          salaryFreelance: d.salaryFreelance,
          salaryPkl: d.salaryPkl,
          salaryNonTeaching: d.salaryNonTeaching,
          nonSalaryOpex: d.nonSalaryOpex,
          thrAmount: d.thrAmount,
          ...(d.schoolDetailsJson !== undefined
            ? { schoolDetailsJson: d.schoolDetailsJson as unknown as Prisma.InputJsonValue }
            : {}),
          ...(d.staffDetailsJson !== undefined
            ? { staffDetailsJson: d.staffDetailsJson as unknown as Prisma.InputJsonValue }
            : {}),
          ...(d.opexDetailsJson !== undefined
            ? { opexDetailsJson: d.opexDetailsJson as unknown as Prisma.InputJsonValue }
            : {}),
          isEstimated: d.isEstimated,
          auditNotes: d.auditNotes ?? null,
        },
        create: {
          year: d.year,
          month: d.month,
          ekskulYhb: d.ekskulYhb,
          ekskulReguler: d.ekskulReguler,
          markas: d.markas,
          holiday: d.holiday,
          lainnya: d.lainnya,
          activeEkskulStudents: d.activeEkskulStudents,
          activeMarkasStudents: d.activeMarkasStudents,
          salaryCoreTeaching: d.salaryCoreTeaching,
          salaryFreelance: d.salaryFreelance,
          salaryPkl: d.salaryPkl,
          salaryNonTeaching: d.salaryNonTeaching,
          nonSalaryOpex: d.nonSalaryOpex,
          thrAmount: d.thrAmount,
          schoolDetailsJson: (d.schoolDetailsJson ?? []) as unknown as Prisma.InputJsonValue,
          staffDetailsJson: (d.staffDetailsJson ?? []) as unknown as Prisma.InputJsonValue,
          opexDetailsJson: (d.opexDetailsJson ?? []) as unknown as Prisma.InputJsonValue,
          isEstimated: d.isEstimated,
          auditNotes: d.auditNotes ?? null,
        },
      });
      return NextResponse.json({ success: true, record: saved });
    }

    if (body?.kind === 'scenario') {
      const parsed = upsertScenarioSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: 'Data skenario tidak valid', details: parsed.error.flatten() },
          { status: 400 }
        );
      }
      const d = parsed.data;
      const opexItems = d.opexItemsJson && d.opexItemsJson.length > 0 ? d.opexItemsJson : DEFAULT_OPEX_ITEMS;

      const payload = {
        name: d.name.trim(),
        targetYear: d.targetYear,
        baseYear: d.baseYear,
        isDefault: d.isDefault ?? false,
        baseEkskulStudents: d.baseEkskulStudents,
        addEkskulStudents: d.addEkskulStudents,
        revPerEkskulStudentYr: d.revPerEkskulStudentYr,
        baseMarkasStudents: d.baseMarkasStudents,
        addMarkasStudents: d.addMarkasStudents,
        revPerMarkasStudentYr: d.revPerMarkasStudentYr,
        holidayRevenueYr: d.holidayRevenueYr,
        otherRevenueYr: d.otherRevenueYr,
        includeNonTeachingPayroll: d.includeNonTeachingPayroll,
        useHolidayPayrollDiscount: d.useHolidayPayrollDiscount,
        monthlyFixedCorePayroll: d.monthlyFixedCorePayroll,
        monthlyPklPayroll: d.monthlyPklPayroll,
        monthlyNonTeachingPayroll: d.monthlyNonTeachingPayroll,
        monthlyFreelanceBase: d.monthlyFreelanceBase,
        activeSchoolMonths: d.activeSchoolMonths,
        marginalEkskulCostRate: d.marginalEkskulCostRate,
        marginalMarkasCostRate: d.marginalMarkasCostRate,
        monthlyNonSalaryOpex: d.monthlyNonSalaryOpex,
        opexItemsJson: opexItems as unknown as Prisma.InputJsonValue,
        thrPerPerson: d.thrPerPerson,
        thrRecipientCount: d.thrRecipientCount,
        notes: d.notes ?? null,
      };

      const saved = d.id
        ? await prisma.reProjectionScenario.update({
            where: { id: d.id },
            data: payload,
          })
        : await prisma.reProjectionScenario.upsert({
            where: { targetYear_name: { targetYear: d.targetYear, name: d.name.trim() } },
            update: payload,
            create: payload,
          });

      return NextResponse.json({ success: true, scenario: saved });
    }

    return NextResponse.json({ error: 'Jenis payload tidak dikenali' }, { status: 400 });
  } catch (error) {
    console.error('POST /api/re-projection error:', error);
    return NextResponse.json({ error: 'Gagal menyimpan data Proyeksi RE' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { errorResponse } = await requireApiAuth(ACCOUNTING_WRITE_ROLES);
    if (errorResponse) return errorResponse;

    const { searchParams } = new URL(request.url);
    const scenarioId = searchParams.get('scenarioId');
    if (!scenarioId) {
      return NextResponse.json({ error: 'Parameter scenarioId wajib diisi' }, { status: 400 });
    }

    await prisma.reProjectionScenario.delete({ where: { id: scenarioId } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('DELETE /api/re-projection error:', error);
    return NextResponse.json({ error: 'Gagal menghapus skenario' }, { status: 500 });
  }
}
