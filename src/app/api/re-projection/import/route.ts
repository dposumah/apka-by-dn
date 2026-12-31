import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { ACCOUNTING_WRITE_ROLES, requireApiAuth } from '@/lib/auth-check';
import { parseRoboticExplorerExcel } from '@/lib/re-excel-parser';

export async function POST(request: Request) {
  try {
    const { errorResponse } = await requireApiAuth(ACCOUNTING_WRITE_ROLES);
    if (errorResponse) return errorResponse;

    const formData = await request.formData();
    const file = formData.get('file');
    const mode = String(formData.get('mode') || 'preview');

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'File Excel (.xlsx / .xls) wajib diunggah' }, { status: 400 });
    }

    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith('.xlsx') && !lowerName.endsWith('.xls')) {
      return NextResponse.json(
        { error: 'Format file tidak didukung. Gunakan file .xlsx atau .xls.' },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const parsed = parseRoboticExplorerExcel(Buffer.from(arrayBuffer), file.name);

    if (parsed.detectedType === 'UNKNOWN' || parsed.patches.length === 0) {
      return NextResponse.json(
        {
          error:
            'Format sheet Robotic Explorer tidak terdeteksi. Pastikan sheet sesuai format Pendapatan (PENDAPATAN JAN-JUNI / AUG-DES) atau Salary (SALARY JAN-JULI / yg ditransfer).',
          parsed,
        },
        { status: 422 }
      );
    }

    if (mode !== 'commit') {
      return NextResponse.json({
        success: true,
        mode: 'preview',
        fileName: file.name,
        ...parsed,
      });
    }

    const updatedMonths: number[] = [];
    for (const patch of parsed.patches) {
      const existing = await prisma.reMonthlyRecord.findUnique({
        where: { year_month: { year: patch.year, month: patch.month } },
      });

      const mergedNotes = [existing?.auditNotes, patch.auditNotes]
        .filter((s): s is string => Boolean(s && s.trim().length > 0))
        .filter((val, idx, arr) => arr.indexOf(val) === idx)
        .join(' | ');

      await prisma.reMonthlyRecord.upsert({
        where: { year_month: { year: patch.year, month: patch.month } },
        update: {
          ...(patch.ekskulYhb !== undefined ? { ekskulYhb: patch.ekskulYhb } : {}),
          ...(patch.ekskulReguler !== undefined ? { ekskulReguler: patch.ekskulReguler } : {}),
          ...(patch.markas !== undefined ? { markas: patch.markas } : {}),
          ...(patch.holiday !== undefined ? { holiday: patch.holiday } : {}),
          ...(patch.lainnya !== undefined ? { lainnya: patch.lainnya } : {}),
          ...(patch.salaryCoreTeaching !== undefined
            ? { salaryCoreTeaching: patch.salaryCoreTeaching }
            : {}),
          ...(patch.salaryFreelance !== undefined
            ? { salaryFreelance: patch.salaryFreelance }
            : {}),
          ...(patch.salaryPkl !== undefined ? { salaryPkl: patch.salaryPkl } : {}),
          ...(patch.salaryNonTeaching !== undefined
            ? { salaryNonTeaching: patch.salaryNonTeaching }
            : {}),
          ...(patch.schoolDetailsJson !== undefined
            ? { schoolDetailsJson: patch.schoolDetailsJson as unknown as Prisma.InputJsonValue }
            : {}),
          ...(patch.staffDetailsJson !== undefined
            ? { staffDetailsJson: patch.staffDetailsJson as unknown as Prisma.InputJsonValue }
            : {}),
          isEstimated: false,
          ...(mergedNotes ? { auditNotes: mergedNotes } : {}),
        },
        create: {
          year: patch.year,
          month: patch.month,
          ekskulYhb: patch.ekskulYhb ?? 0,
          ekskulReguler: patch.ekskulReguler ?? 0,
          markas: patch.markas ?? 0,
          holiday: patch.holiday ?? 0,
          lainnya: patch.lainnya ?? 0,
          salaryCoreTeaching: patch.salaryCoreTeaching ?? 0,
          salaryFreelance: patch.salaryFreelance ?? 0,
          salaryPkl: patch.salaryPkl ?? 0,
          salaryNonTeaching: patch.salaryNonTeaching ?? 0,
          schoolDetailsJson: (patch.schoolDetailsJson ?? []) as unknown as Prisma.InputJsonValue,
          staffDetailsJson: (patch.staffDetailsJson ?? []) as unknown as Prisma.InputJsonValue,
          isEstimated: false,
          auditNotes: mergedNotes || null,
        },
      });
      updatedMonths.push(patch.month);
    }

    return NextResponse.json({
      success: true,
      mode: 'commit',
      fileName: file.name,
      year: parsed.year,
      detectedType: parsed.detectedType,
      updatedMonths,
      warnings: parsed.warnings,
    });
  } catch (error) {
    console.error('POST /api/re-projection/import error:', error);
    return NextResponse.json({ error: 'Gagal memproses file Excel' }, { status: 500 });
  }
}
