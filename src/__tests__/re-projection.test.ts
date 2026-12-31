import { describe, it, expect } from 'vitest';
import {
  BASELINE_2026_RECORDS,
  DEFAULT_2027_SCENARIOS,
} from '@/lib/re-2026-baseline';
import {
  buildBudgetLinesFromProjection,
  simulateProjection,
  summarizeYearRecords,
} from '@/lib/re-projection';

describe('Robotic Explorer 2026 Audit & 2027 Projection Engine', () => {
  it('computes exact audited 2026 revenue (with E24 Jan Rp 50.991.000) and corrected Oct salary', () => {
    const summaryWithNonTeach = summarizeYearRecords(BASELINE_2026_RECORDS, {
      includeNonTeaching: true,
    });

    // Jan-Des audited revenue using user-confirmed Jan E24 (50,991,000): 734,798,500
    expect(summaryWithNonTeach.totalRevenue).toBe(734_798_500);

    // Jan-Nov corrected salary (613,627,500) + Dec estimate (53,700,000) = 667,327,500
    expect(summaryWithNonTeach.totalIncludedPayroll).toBe(667_327_500);
    expect(summaryWithNonTeach.netSurplus).toBe(734_798_500 - 667_327_500);
    expect(summaryWithNonTeach.hasEstimatedMonths).toBe(true);
    expect(summaryWithNonTeach.totalEkskulYhb).toBe(327_210_000);
  });

  it('cleanly toggles Management/Driver/ART non-teaching payroll in 2026 audit', () => {
    const withNonTeach = summarizeYearRecords(BASELINE_2026_RECORDS, {
      includeNonTeaching: true,
    });
    const withoutNonTeach = summarizeYearRecords(BASELINE_2026_RECORDS, {
      includeNonTeaching: false,
    });

    expect(withNonTeach.totalSalaryNonTeaching).toBeGreaterThan(200_000_000);
    expect(withoutNonTeach.totalIncludedPayroll).toBe(
      withNonTeach.totalIncludedPayroll - withNonTeach.totalSalaryNonTeaching
    );
    expect(withoutNonTeach.netSurplus - withNonTeach.netSurplus).toBe(
      withNonTeach.totalSalaryNonTeaching
    );
  });

  it('simulates 2027 scenarios accurately with THR Rp 1 jt/orang and editable OpEx', () => {
    const moderat = DEFAULT_2027_SCENARIOS.find((s) => s.isDefault)!;
    const sim = simulateProjection(moderat);

    expect(sim.totalEkskulStudents).toBe(710);
    expect(sim.totalMarkasStudents).toBe(20);
    // THR = 1,000,000 x 14 = 14,000,000
    expect(sim.annualThrYr).toBe(14_000_000);
    // OpEx = 10,000,000 x 12 = 120,000,000
    expect(sim.totalNonSalaryOpexYr).toBe(120_000_000);
    expect(sim.netProfitYr).toBeGreaterThan(100_000_000);
    expect(sim.months).toHaveLength(12);
    // THR scheduled in March (month 3)
    expect(sim.months[2].thrAmount).toBe(14_000_000);
    expect(sim.months[0].thrAmount).toBe(0);

    // Excluding non-teaching payroll increases net profit by exactly 21M x 12 = 252M
    const simNoNonTeach = simulateProjection({
      ...moderat,
      includeNonTeachingPayroll: false,
    });
    expect(simNoNonTeach.netProfitYr - sim.netProfitYr).toBe(252_000_000);
  });

  it('builds 12-month BudgetLine payloads aligned with simulation totals', () => {
    const moderat = DEFAULT_2027_SCENARIOS.find((s) => s.isDefault)!;
    const sim = simulateProjection(moderat);
    const lines = buildBudgetLinesFromProjection(sim, {
      revenueAccountId: 'acc-rev',
      payrollAccountId: 'acc-pay',
      opexAccountId: 'acc-opex',
    });

    expect(lines).toHaveLength(3);
    expect(lines[0].monthlyAmounts).toHaveLength(12);
    expect(lines[1].monthlyAmounts).toHaveLength(12);
    expect(lines[2].monthlyAmounts).toHaveLength(12);
    expect(lines[2].totalAmount).toBe(120_000_000);
  });
});
