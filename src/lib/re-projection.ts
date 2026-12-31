import { MONTHS_ID } from './format';
import type { ReMonthlyRecordInput, ReProjectionScenarioInput } from './re-2026-baseline';

export interface MonthlySummaryRow {
  month: number;
  monthLabel: string;
  ekskulYhb: number;
  ekskulReguler: number;
  ekskulTotal: number;
  markas: number;
  holiday: number;
  lainnya: number;
  totalRevenue: number;
  salaryCoreTeaching: number;
  salaryFreelance: number;
  salaryPkl: number;
  salaryNonTeaching: number;
  includedPayroll: number;
  nonSalaryOpex: number;
  thrAmount: number;
  totalCost: number;
  netSurplus: number;
  marginPercent: number;
  isEstimated: boolean;
  auditNotes?: string | null;
}

export interface YearSummaryResult {
  months: MonthlySummaryRow[];
  totalEkskulYhb: number;
  totalEkskulReguler: number;
  totalMarkas: number;
  totalHoliday: number;
  totalLainnya: number;
  totalRevenue: number;
  totalSalaryTeaching: number;
  totalSalaryNonTeaching: number;
  totalIncludedPayroll: number;
  totalNonSalaryOpex: number;
  totalThr: number;
  totalCost: number;
  netSurplus: number;
  marginPercent: number;
  yhbConcentrationPercent: number;
  sem1Revenue: number;
  sem1Cost: number;
  sem1Net: number;
  sem2Revenue: number;
  sem2Cost: number;
  sem2Net: number;
  sem2GrowthPercent: number;
  deficitMonthsCount: number;
  totalDeficitAbs: number;
  hasEstimatedMonths: boolean;
}

export interface ProjectedMonthRow {
  month: number;
  monthLabel: string;
  seasonType: 'PEAK' | 'TRANSITION' | 'HOLIDAY';
  ekskulRevenue: number;
  markasRevenue: number;
  holidayOtherRevenue: number;
  totalRevenue: number;
  payrollTeaching: number;
  payrollNonTeaching: number;
  thrAmount: number;
  nonSalaryOpex: number;
  totalCost: number;
  netProfit: number;
  cumulativeCash: number;
}

export interface ProjectionSimulationResult {
  months: ProjectedMonthRow[];
  totalEkskulStudents: number;
  totalMarkasStudents: number;
  baselineRevenueYr: number;
  additionalEkskulRevenueYr: number;
  additionalMarkasRevenueYr: number;
  totalRevenueYr: number;
  fixedCorePayrollYr: number;
  pklPayrollYr: number;
  nonTeachingPayrollYr: number;
  freelanceBaseYr: number;
  marginalVariableCostYr: number;
  totalPayrollYr: number;
  annualThrYr: number;
  totalNonSalaryOpexYr: number;
  totalCostYr: number;
  netProfitYr: number;
  profitMarginPercent: number;
  breakEvenEkskulDelta: number;
  breakEvenMarkasDelta: number;
  recommendedCashReserve: number;
  deficitMonthsCount: number;
  minMonthlyNet: number;
}

/**
 * Seasonal distribution weights based on observed 2026 Robotic Explorer school calendar:
 * - Active peak school months (Feb, Mar, Apr, Aug, Sep, Oct): high ekskul billing incl. YHB 6x/yr
 * - Transition months (Jan, May, Nov): partial school sessions
 * - Holiday months (Jun, Jul, Dec): school break (minimal ekskul, holiday camp active in Jul & Dec)
 */
const EKSKUL_SEASON_WEIGHTS = [
  0.075, // Jan (transition)
  0.125, // Feb (peak + YHB)
  0.115, // Mar (peak + YHB)
  0.125, // Apr (peak + YHB)
  0.050, // Mei (transition)
  0.005, // Jun (holiday)
  0.000, // Jul (holiday)
  0.130, // Agu (peak + YHB)
  0.145, // Sep (peak + YHB)
  0.150, // Okt (peak + YHB)
  0.075, // Nov (transition)
  0.005, // Des (holiday)
];

const MARKAS_SEASON_WEIGHTS = [
  0.088, 0.088, 0.088, 0.088, 0.088, 0.068,
  0.072, 0.088, 0.088, 0.088, 0.084, 0.072,
];

const SEASON_TYPES: ('PEAK' | 'TRANSITION' | 'HOLIDAY')[] = [
  'TRANSITION', 'PEAK', 'PEAK', 'PEAK', 'TRANSITION', 'HOLIDAY',
  'HOLIDAY', 'PEAK', 'PEAK', 'PEAK', 'TRANSITION', 'HOLIDAY',
];

export function summarizeYearRecords(
  records: ReMonthlyRecordInput[],
  options: { includeNonTeaching: boolean } = { includeNonTeaching: true }
): YearSummaryResult {
  const byMonth = new Map<number, ReMonthlyRecordInput>();
  for (const r of records) {
    byMonth.set(r.month, r);
  }

  const months: MonthlySummaryRow[] = [];
  let totalEkskulYhb = 0;
  let totalEkskulReguler = 0;
  let totalMarkas = 0;
  let totalHoliday = 0;
  let totalLainnya = 0;
  let totalSalaryTeaching = 0;
  let totalSalaryNonTeaching = 0;
  let totalNonSalaryOpex = 0;
  let totalThr = 0;

  let sem1Revenue = 0;
  let sem1Cost = 0;
  let sem2Revenue = 0;
  let sem2Cost = 0;
  let deficitMonthsCount = 0;
  let totalDeficitAbs = 0;
  let hasEstimatedMonths = false;

  for (let m = 1; m <= 12; m++) {
    const rec = byMonth.get(m);
    const ekskulYhb = rec?.ekskulYhb ?? 0;
    const ekskulReguler = rec?.ekskulReguler ?? 0;
    const ekskulTotal = ekskulYhb + ekskulReguler;
    const markas = rec?.markas ?? 0;
    const holiday = rec?.holiday ?? 0;
    const lainnya = rec?.lainnya ?? 0;
    const totalRevenue = ekskulTotal + markas + holiday + lainnya;

    const salaryCoreTeaching = rec?.salaryCoreTeaching ?? 0;
    const salaryFreelance = rec?.salaryFreelance ?? 0;
    const salaryPkl = rec?.salaryPkl ?? 0;
    const salaryNonTeaching = rec?.salaryNonTeaching ?? 0;
    const teachingPayroll = salaryCoreTeaching + salaryFreelance + salaryPkl;
    const includedPayroll = teachingPayroll + (options.includeNonTeaching ? salaryNonTeaching : 0);
    const nonSalaryOpex = rec?.nonSalaryOpex ?? 0;
    const thrAmount = rec?.thrAmount ?? 0;
    const totalCost = includedPayroll + nonSalaryOpex + thrAmount;
    const netSurplus = totalRevenue - totalCost;
    const marginPercent = totalRevenue > 0 ? (netSurplus / totalRevenue) * 100 : 0;

    if (rec?.isEstimated) hasEstimatedMonths = true;
    if (netSurplus < 0) {
      deficitMonthsCount += 1;
      totalDeficitAbs += Math.abs(netSurplus);
    }

    totalEkskulYhb += ekskulYhb;
    totalEkskulReguler += ekskulReguler;
    totalMarkas += markas;
    totalHoliday += holiday;
    totalLainnya += lainnya;
    totalSalaryTeaching += teachingPayroll;
    totalSalaryNonTeaching += salaryNonTeaching;
    totalNonSalaryOpex += nonSalaryOpex;
    totalThr += thrAmount;

    if (m <= 7) {
      sem1Revenue += totalRevenue;
      sem1Cost += totalCost;
    } else {
      sem2Revenue += totalRevenue;
      sem2Cost += totalCost;
    }

    months.push({
      month: m,
      monthLabel: MONTHS_ID[m - 1] ?? `Bulan ${m}`,
      ekskulYhb,
      ekskulReguler,
      ekskulTotal,
      markas,
      holiday,
      lainnya,
      totalRevenue,
      salaryCoreTeaching,
      salaryFreelance,
      salaryPkl,
      salaryNonTeaching,
      includedPayroll,
      nonSalaryOpex,
      thrAmount,
      totalCost,
      netSurplus,
      marginPercent,
      isEstimated: Boolean(rec?.isEstimated),
      auditNotes: rec?.auditNotes,
    });
  }

  const totalRevenue =
    totalEkskulYhb + totalEkskulReguler + totalMarkas + totalHoliday + totalLainnya;
  const totalIncludedPayroll =
    totalSalaryTeaching + (options.includeNonTeaching ? totalSalaryNonTeaching : 0);
  const totalCost = totalIncludedPayroll + totalNonSalaryOpex + totalThr;
  const netSurplus = totalRevenue - totalCost;
  const marginPercent = totalRevenue > 0 ? (netSurplus / totalRevenue) * 100 : 0;
  const yhbConcentrationPercent =
    totalRevenue > 0 ? (totalEkskulYhb / totalRevenue) * 100 : 0;
  const sem2GrowthPercent =
    sem1Revenue > 0 ? ((sem2Revenue - sem1Revenue) / sem1Revenue) * 100 : 0;

  return {
    months,
    totalEkskulYhb,
    totalEkskulReguler,
    totalMarkas,
    totalHoliday,
    totalLainnya,
    totalRevenue,
    totalSalaryTeaching,
    totalSalaryNonTeaching,
    totalIncludedPayroll,
    totalNonSalaryOpex,
    totalThr,
    totalCost,
    netSurplus,
    marginPercent,
    yhbConcentrationPercent,
    sem1Revenue,
    sem1Cost,
    sem1Net: sem1Revenue - sem1Cost,
    sem2Revenue,
    sem2Cost,
    sem2Net: sem2Revenue - sem2Cost,
    sem2GrowthPercent,
    deficitMonthsCount,
    totalDeficitAbs,
    hasEstimatedMonths,
  };
}

export function simulateProjection(
  scenario: Omit<ReProjectionScenarioInput, 'name' | 'isDefault' | 'opexItemsJson'> & {
    opexItemsJson?: unknown;
  }
): ProjectionSimulationResult {
  const totalEkskulStudents = Math.max(0, scenario.baseEkskulStudents + scenario.addEkskulStudents);
  const totalMarkasStudents = Math.max(0, scenario.baseMarkasStudents + scenario.addMarkasStudents);

  // Baseline revenue annualized from base students + holiday + other
  const baseEkskulRevYr = scenario.baseEkskulStudents * scenario.revPerEkskulStudentYr;
  const baseMarkasRevYr = scenario.baseMarkasStudents * scenario.revPerMarkasStudentYr;
  const baselineRevenueYr =
    baseEkskulRevYr + baseMarkasRevYr + scenario.holidayRevenueYr + scenario.otherRevenueYr;

  const additionalEkskulRevenueYr = scenario.addEkskulStudents * scenario.revPerEkskulStudentYr;
  const additionalMarkasRevenueYr = scenario.addMarkasStudents * scenario.revPerMarkasStudentYr;

  const totalEkskulRevYr = baseEkskulRevYr + additionalEkskulRevenueYr;
  const totalMarkasRevYr = baseMarkasRevYr + additionalMarkasRevenueYr;
  const totalRevenueYr =
    totalEkskulRevYr + totalMarkasRevYr + scenario.holidayRevenueYr + scenario.otherRevenueYr;

  // Payroll calculations
  const holidayMonths = 3; // Jun, Jul, Des
  const regularMonths = 12 - holidayMonths;
  const coreMultiplier = scenario.useHolidayPayrollDiscount
    ? regularMonths + holidayMonths * 0.65
    : 12;
  const fixedCorePayrollYr = Math.round(scenario.monthlyFixedCorePayroll * coreMultiplier);
  const pklPayrollYr = Math.round(scenario.monthlyPklPayroll * 12);
  const nonTeachingPayrollYr = scenario.includeNonTeachingPayroll
    ? Math.round(scenario.monthlyNonTeachingPayroll * 12)
    : 0;
  const freelanceBaseYr = Math.round(
    scenario.monthlyFreelanceBase * Math.min(12, Math.max(0, scenario.activeSchoolMonths))
  );

  // Marginal variable teaching cost only on positive student growth
  const marginalVariableCostYr = Math.round(
    Math.max(0, additionalEkskulRevenueYr) * scenario.marginalEkskulCostRate +
      Math.max(0, additionalMarkasRevenueYr) * scenario.marginalMarkasCostRate
  );

  const totalPayrollYr =
    fixedCorePayrollYr +
    pklPayrollYr +
    nonTeachingPayrollYr +
    freelanceBaseYr +
    marginalVariableCostYr;

  const annualThrYr = Math.round(
    Math.max(0, scenario.thrPerPerson) * Math.max(0, scenario.thrRecipientCount)
  );
  const totalNonSalaryOpexYr = Math.round(Math.max(0, scenario.monthlyNonSalaryOpex) * 12);

  const totalCostYr = totalPayrollYr + annualThrYr + totalNonSalaryOpexYr;
  const netProfitYr = totalRevenueYr - totalCostYr;
  const profitMarginPercent = totalRevenueYr > 0 ? (netProfitYr / totalRevenueYr) * 100 : 0;

  // Break-even delta from BASE students (how many extra students needed for Net Profit = 0)
  const baseTotalCostYr =
    fixedCorePayrollYr +
    pklPayrollYr +
    nonTeachingPayrollYr +
    freelanceBaseYr +
    annualThrYr +
    totalNonSalaryOpexYr;
  const baseGap = baseTotalCostYr - baselineRevenueYr;

  const contribPerEkskul =
    scenario.revPerEkskulStudentYr * (1 - scenario.marginalEkskulCostRate);
  const contribPerMarkas =
    scenario.revPerMarkasStudentYr * (1 - scenario.marginalMarkasCostRate);

  const breakEvenEkskulDelta =
    baseGap > 0 && contribPerEkskul > 0 ? Math.ceil(baseGap / contribPerEkskul) : 0;
  const breakEvenMarkasDelta =
    baseGap > 0 && contribPerMarkas > 0 ? Math.ceil(baseGap / contribPerMarkas) : 0;

  // 12-month seasonal cashflow schedule
  const months: ProjectedMonthRow[] = [];
  let cumulativeCash = 0;
  let deficitMonthsCount = 0;
  let totalDeficitAbs = 0;
  let minMonthlyNet = Number.POSITIVE_INFINITY;

  // Distribute holiday revenue across Jun/Jul (45%) & Dec (55%), other revenue across Jul (60%) & Nov (40%)
  const holidayDist = [0, 0, 0, 0, 0, 0.15, 0.30, 0, 0, 0, 0, 0.55];
  const otherDist = [0, 0, 0, 0, 0, 0, 0.60, 0, 0, 0, 0.40, 0];
  // Active freelance weight across 12 months (sum = 1.0)
  const freelanceWeights = [
    0.09, 0.11, 0.10, 0.12, 0.08, 0.02,
    0.02, 0.11, 0.12, 0.13, 0.10, 0.00,
  ];
  // THR paid in March (Lebaran 2027 falls in March 2027)
  const thrMonth = 3;

  for (let i = 0; i < 12; i++) {
    const m = i + 1;
    const seasonType = SEASON_TYPES[i];
    const ekskulRevenue = Math.round(totalEkskulRevYr * EKSKUL_SEASON_WEIGHTS[i]);
    const markasRevenue = Math.round(totalMarkasRevYr * MARKAS_SEASON_WEIGHTS[i]);
    const holidayOtherRevenue = Math.round(
      scenario.holidayRevenueYr * holidayDist[i] + scenario.otherRevenueYr * otherDist[i]
    );
    const totalRevenue = ekskulRevenue + markasRevenue + holidayOtherRevenue;

    const coreMo = Math.round(
      scenario.monthlyFixedCorePayroll *
        (scenario.useHolidayPayrollDiscount && seasonType === 'HOLIDAY' ? 0.65 : 1)
    );
    const freelanceMo = Math.round((freelanceBaseYr + marginalVariableCostYr) * freelanceWeights[i]);
    const payrollTeaching = coreMo + Math.round(scenario.monthlyPklPayroll) + freelanceMo;
    const payrollNonTeaching = scenario.includeNonTeachingPayroll
      ? Math.round(scenario.monthlyNonTeachingPayroll)
      : 0;
    const thrAmount = m === thrMonth ? annualThrYr : 0;
    const nonSalaryOpex = Math.round(scenario.monthlyNonSalaryOpex);

    const totalCost = payrollTeaching + payrollNonTeaching + thrAmount + nonSalaryOpex;
    const netProfit = totalRevenue - totalCost;
    cumulativeCash += netProfit;

    if (netProfit < 0) {
      deficitMonthsCount += 1;
      totalDeficitAbs += Math.abs(netProfit);
    }
    if (netProfit < minMonthlyNet) {
      minMonthlyNet = netProfit;
    }

    months.push({
      month: m,
      monthLabel: MONTHS_ID[i],
      seasonType,
      ekskulRevenue,
      markasRevenue,
      holidayOtherRevenue,
      totalRevenue,
      payrollTeaching,
      payrollNonTeaching,
      thrAmount,
      nonSalaryOpex,
      totalCost,
      netProfit,
      cumulativeCash,
    });
  }

  return {
    months,
    totalEkskulStudents,
    totalMarkasStudents,
    baselineRevenueYr,
    additionalEkskulRevenueYr,
    additionalMarkasRevenueYr,
    totalRevenueYr,
    fixedCorePayrollYr,
    pklPayrollYr,
    nonTeachingPayrollYr,
    freelanceBaseYr,
    marginalVariableCostYr,
    totalPayrollYr,
    annualThrYr,
    totalNonSalaryOpexYr,
    totalCostYr,
    netProfitYr,
    profitMarginPercent,
    breakEvenEkskulDelta,
    breakEvenMarkasDelta,
    recommendedCashReserve: Math.round(totalDeficitAbs * 0.5), // Half of cumulative seasonal trough as safe buffer
    deficitMonthsCount,
    minMonthlyNet: minMonthlyNet === Number.POSITIVE_INFINITY ? 0 : minMonthlyNet,
  };
}

export interface BudgetSyncLinePayload {
  accountId: string;
  label: string;
  monthlyAmounts: number[];
  totalAmount: number;
}

export function buildBudgetLinesFromProjection(
  simulation: ProjectionSimulationResult,
  accounts: {
    revenueAccountId: string;
    payrollAccountId: string;
    opexAccountId: string;
  }
): BudgetSyncLinePayload[] {
  const revMonthly = simulation.months.map((m) => m.totalRevenue);
  const payrollMonthly = simulation.months.map(
    (m) => m.payrollTeaching + m.payrollNonTeaching + m.thrAmount
  );
  const opexMonthly = simulation.months.map((m) => m.nonSalaryOpex);

  const lines: BudgetSyncLinePayload[] = [
    {
      accountId: accounts.revenueAccountId,
      label: 'Target Pendapatan Operasional RE',
      monthlyAmounts: revMonthly,
      totalAmount: revMonthly.reduce((a, b) => a + b, 0),
    },
    {
      accountId: accounts.payrollAccountId,
      label: 'Anggaran Gaji, Freelance & THR',
      monthlyAmounts: payrollMonthly,
      totalAmount: payrollMonthly.reduce((a, b) => a + b, 0),
    },
  ];

  const totalOpex = opexMonthly.reduce((a, b) => a + b, 0);
  if (totalOpex > 0 && accounts.opexAccountId !== accounts.payrollAccountId) {
    lines.push({
      accountId: accounts.opexAccountId,
      label: 'Anggaran Operasional Non-Gaji',
      monthlyAmounts: opexMonthly,
      totalAmount: totalOpex,
    });
  }

  return lines;
}
