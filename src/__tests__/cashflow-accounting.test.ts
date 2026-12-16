import { describe, it, expect } from "vitest";
import {
  buildCashflowJournalLines,
  inferIyrcBudgetPos,
  inferIyrcProgram,
  resolveCashAccountCode,
  suggestCashflowAccountCode,
} from "../lib/cashflow-accounting";
import {
  IYRC_ADDITIONAL_EXPENSE_ITEMS,
  IYRC_CORE_EXPENSE_SEED_ITEMS,
  IYRC_EXPENSE_BUDGET_POSITIONS,
  IYRC_PROGRAM_BREAKDOWN,
  IYRC_PROFIT_LOSS_TOTALS,
  IYRC_REVENUE_ITEMS,
  calculateIyrcUpNov26Scenario,
  computeIyrcLedgerSummary,
  filterIyrcProgramsByScope,
  filterIyrcTransactionsByScope,
  isPotentialGrethaTransaction,
  isPotentialTunasBangsaTransaction,
} from "../lib/iyrc-utils";

describe("cashflow-accounting & IYRC final sheet realisasi helpers", () => {
  it("resolves cash vs BCA account codes from payment method", () => {
    expect(resolveCashAccountCode("CASH")).toBe("111.10.101");
    expect(resolveCashAccountCode("Kas Tunai")).toBe("111.10.101");
    expect(resolveCashAccountCode("TRANSFER")).toBe("111.11.101");
    expect(resolveCashAccountCode("BANK")).toBe("111.11.101");
  });

  it("maps IYRC revenues and expenses (including new sheet items) to expected COA codes", () => {
    expect(
      suggestCashflowAccountCode({ type: "INCOME", iyrcBudgetPos: "REV_SNT_1" })
    ).toBe("400.10.105");
    expect(
      suggestCashflowAccountCode({ type: "INCOME", iyrcBudgetPos: "REV_KIT_SNT" })
    ).toBe("400.10.102");
    expect(
      suggestCashflowAccountCode({ type: "INCOME", iyrcBudgetPos: "REV_CHINDRA" })
    ).toBe("400.10.104");
    expect(
      suggestCashflowAccountCode({ type: "EXPENSE", iyrcBudgetPos: "MY_ROBOT" })
    ).toBe("600.10.027");
    expect(
      suggestCashflowAccountCode({ type: "EXPENSE", iyrcBudgetPos: "KIT_PPN" })
    ).toBe("500.10.102");
    expect(
      suggestCashflowAccountCode({
        type: "EXPENSE",
        iyrcBudgetPos: "KIT_PPN",
        description: "Setor PPN keluaran kit SNT",
      })
    ).toBe("600.10.037");
    expect(
      suggestCashflowAccountCode({ type: "EXPENSE", iyrcBudgetPos: "HOTEL" })
    ).toBe("600.10.026");
    expect(
      suggestCashflowAccountCode({
        type: "EXPENSE",
        iyrcBudgetPos: "TAMBAHAN",
        description: "Biaya Dinner Siswa dan Kepsek",
      })
    ).toBe("600.10.022");
  });

  it("infers IYRC expense budget positions from invoice vendor/description", () => {
    expect(
      inferIyrcBudgetPos({
        type: "EXPENSE",
        vendorName: "MY-ROBOT WORLDWIDE SDN BHD",
        description: "WW2611-00002 Registration",
      })
    ).toBe("MY_ROBOT");
    expect(
      inferIyrcBudgetPos({
        type: "EXPENSE",
        vendorName: "Hotel 88 Kedoya",
        description: "Akomodasi siswa 26 malam",
      })
    ).toBe("HOTEL");
    expect(
      inferIyrcBudgetPos({
        type: "EXPENSE",
        description: "Tiket pesawat CGK-SZX & Visa China",
      })
    ).toBe("TIKET_VISA");
    expect(
      inferIyrcBudgetPos({
        type: "EXPENSE",
        vendorName: "MY-ROBOT WORLDWIDE SDN BHD",
        description: "Trainer MRT Malaysia WW2611-00009",
      })
    ).toBe("TAMBAHAN");
    expect(
      inferIyrcBudgetPos({
        type: "EXPENSE",
        description: "Pembelian 3 espcam Prima Creative Mandiri",
      })
    ).toBe("TAMBAHAN");
    expect(
      inferIyrcBudgetPos({
        type: "EXPENSE",
        description: "Biaya Buat Seragam 28 buah",
      })
    ).toBe("TAMBAHAN");
    expect(
      inferIyrcBudgetPos({
        type: "EXPENSE",
        description: "Spanduk Line Robot Bahan Flexy Cina",
      })
    ).toBe("TAMBAHAN");
  });

  it("builds balanced double-entry journal lines for income with tax withholding", () => {
    const lines = buildCashflowJournalLines({
      type: "INCOME",
      amount: 38198198,
      taxWithheldAmount: 4201802,
      cashAccountId: "cash-bca",
      counterAccountId: "rev-kit",
      taxAccountId: "exp-tax",
      description: "Pengadaan Kit SNT",
      projectName: "IYRC",
    });

    const totalDebit = lines.reduce((s, l) => s + l.debit, 0);
    const totalCredit = lines.reduce((s, l) => s + l.credit, 0);

    expect(lines).toHaveLength(3);
    expect(totalDebit).toBe(42400000);
    expect(totalCredit).toBe(42400000);
  });

  it("matches exact reconciled totals of latest Google Sheet (3 espcam = 555.000, Pak Chindra = 2.200.000)", () => {
    const sumRevenue = IYRC_REVENUE_ITEMS.reduce((s, r) => s + r.amount, 0);
    const sumCoreExpenses = IYRC_CORE_EXPENSE_SEED_ITEMS.reduce((s, e) => s + e.amount, 0);
    const sumAdditional = IYRC_ADDITIONAL_EXPENSE_ITEMS.reduce((s, a) => s + a.amount, 0);
    const sumExpensePos = IYRC_EXPENSE_BUDGET_POSITIONS.reduce((s, p) => s + p.budgetAmount, 0);
    const sumProgramRev = IYRC_PROGRAM_BREAKDOWN.reduce((s, p) => s + p.revenueBudget, 0);
    const sumProgramExp = IYRC_PROGRAM_BREAKDOWN.reduce((s, p) => s + p.expenseBudget, 0);
    const sumProgramProfit = IYRC_PROGRAM_BREAKDOWN.reduce((s, p) => s + p.profitBudget, 0);

    // 7 pendapatan semua COMPLETED
    expect(IYRC_REVENUE_ITEMS).toHaveLength(7);
    expect(IYRC_REVENUE_ITEMS.every((r) => r.initialStatus === "COMPLETED")).toBe(true);
    expect(sumRevenue).toBe(378845360);
    expect(sumProgramRev).toBe(378845360);

    // 13 pos inti + 19 biaya tambahan = 32 realisasi pengeluaran COMPLETED
    expect(IYRC_CORE_EXPENSE_SEED_ITEMS).toHaveLength(13);
    expect(IYRC_ADDITIONAL_EXPENSE_ITEMS).toHaveLength(19);
    expect(IYRC_CORE_EXPENSE_SEED_ITEMS.every((e) => e.initialStatus === "COMPLETED")).toBe(true);
    expect(IYRC_ADDITIONAL_EXPENSE_ITEMS.every((e) => e.initialStatus === "COMPLETED")).toBe(true);

    const espcam = IYRC_ADDITIONAL_EXPENSE_ITEMS.find((i) => i.seedKey === "ADD_ESPCAM_3");
    expect(espcam?.amount).toBe(555000);

    expect(sumCoreExpenses).toBe(289151802);
    expect(sumAdditional).toBe(39024800);
    expect(sumCoreExpenses + sumAdditional).toBe(328176602);
    expect(sumExpensePos).toBe(328176602);
    expect(sumProgramExp).toBe(328176602);
    expect(sumProgramProfit).toBe(50668758);
    expect(IYRC_PROFIT_LOSS_TOTALS.projectedProfit).toBe(50668758);
  });

  it("computeIyrcLedgerSummary computes exact baseline and updates live on new income/expense input", () => {
    const seededTxs = [
      ...IYRC_REVENUE_ITEMS.map((r, i) => ({
        id: `rev-${i}`,
        date: `${r.defaultDate}T00:00:00.000Z`,
        type: "INCOME" as const,
        amount: r.amount,
        status: r.initialStatus,
        description: r.description,
        category: r.category,
        iyrcBudgetPos: r.budgetPos,
        iyrcProgram: r.program,
      })),
      ...IYRC_CORE_EXPENSE_SEED_ITEMS.map((e, i) => ({
        id: `core-${i}`,
        date: `${e.date}T00:00:00.000Z`,
        type: "EXPENSE" as const,
        amount: e.amount,
        status: e.initialStatus,
        description: e.description,
        category: e.category,
        iyrcBudgetPos: e.budgetPos,
        iyrcProgram: e.program,
      })),
      ...IYRC_ADDITIONAL_EXPENSE_ITEMS.map((a, i) => ({
        id: `add-${i}`,
        date: `${a.date}T00:00:00.000Z`,
        type: "EXPENSE" as const,
        amount: a.amount,
        status: a.initialStatus,
        description: a.description,
        category: a.category,
        iyrcBudgetPos: a.budgetPos,
        iyrcProgram: a.program,
      })),
    ];

    const base = computeIyrcLedgerSummary(seededTxs);
    expect(base.totalIncome).toBe(378845360);
    expect(base.totalExpense).toBe(328176602);
    expect(base.actualProfit).toBe(50668758);
    expect(base.projectedProfit).toBe(50668758);
    expect(base.pendingCount).toBe(0);
    expect(base.byProgram.find((p) => p.program === "SNT")?.profit).toBe(75891360);
    expect(base.byProgram.find((p) => p.program === "TUNAS_BANGSA")?.profit).toBe(1759000);
    expect(base.byProgram.find((p) => p.program === "STAF_RE")?.profit).toBe(-59869800);

    // Simulasi user input 1 pemasukan baru Rp 3.000.000 dan 1 pengeluaran baru Rp 1.000.000
    const updated = computeIyrcLedgerSummary([
      ...seededTxs,
      {
        id: "new-inc",
        date: "2026-12-10T00:00:00.000Z",
        type: "INCOME",
        amount: 3000000,
        status: "COMPLETED",
        description: "Sponsor tambahan IYRC",
        category: "Pendapatan Lain",
        iyrcBudgetPos: null,
        iyrcProgram: "STAF_RE",
      },
      {
        id: "new-exp",
        date: "2026-12-10T00:00:00.000Z",
        type: "EXPENSE",
        amount: 1000000,
        status: "COMPLETED",
        description: "Transport bandara Shenzhen",
        category: "Pos 6 - Biaya Tambahan IYRC",
        iyrcBudgetPos: "TAMBAHAN",
        iyrcProgram: "STAF_RE",
      },
    ]);

    expect(updated.totalIncome).toBe(381845360);
    expect(updated.totalExpense).toBe(329176602);
    expect(updated.actualProfit).toBe(52668758);
    expect(updated.byProgram.find((p) => p.program === "STAF_RE")?.profit).toBe(-57869800);
  });

  it("calculates scenario dynamically matching reconciled sheet at default and reacting to USD rate", () => {
    const base = calculateIyrcUpNov26Scenario();
    expect(base.totalRevenue).toBe(378845360);
    expect(base.totalExpense).toBe(328176602);
    expect(base.netProfit).toBe(50668758);

    const plus1000 = calculateIyrcUpNov26Scenario({
      usdToIdr: 19500,
      equipmentPurchaseEstimate: 1500000,
    });
    expect(plus1000.totalExpense - base.totalExpense).toBe(9566 * 1000 + 1500000);
    expect(base.netProfit - plus1000.netProfit).toBe(9566 * 1000 + 1500000);
  });

  it("separates Tunas Bangsa vs Non-Tunas Bangsa cleanly and detects misallocated Tunas Bangsa items", () => {
    const seededTxs = [
      ...IYRC_REVENUE_ITEMS.map((r, i) => ({
        id: `rev-${i}`,
        date: `${r.defaultDate}T00:00:00.000Z`,
        type: "INCOME" as const,
        amount: r.amount,
        status: r.initialStatus,
        description: r.description,
        category: r.category,
        vendorName: r.vendorName,
        iyrcBudgetPos: r.budgetPos,
        iyrcProgram: r.program,
      })),
      ...IYRC_CORE_EXPENSE_SEED_ITEMS.map((e, i) => ({
        id: `core-${i}`,
        date: `${e.date}T00:00:00.000Z`,
        type: "EXPENSE" as const,
        amount: e.amount,
        status: e.initialStatus,
        description: e.description,
        category: e.category,
        vendorName: e.vendorName,
        iyrcBudgetPos: e.budgetPos,
        iyrcProgram: e.program,
      })),
      ...IYRC_ADDITIONAL_EXPENSE_ITEMS.map((a, i) => ({
        id: `add-${i}`,
        date: `${a.date}T00:00:00.000Z`,
        type: "EXPENSE" as const,
        amount: a.amount,
        status: a.initialStatus,
        description: a.description,
        category: a.category,
        vendorName: a.vendorName,
        iyrcBudgetPos: a.budgetPos,
        iyrcProgram: a.program,
      })),
    ];

    const tbOnly = computeIyrcLedgerSummary(
      filterIyrcTransactionsByScope(seededTxs, "TUNAS_BANGSA")
    );
    const nonTb = computeIyrcLedgerSummary(
      filterIyrcTransactionsByScope(seededTxs, "NON_TUNAS_BANGSA")
    );

    expect(tbOnly.totalIncome).toBe(79500000);
    expect(tbOnly.totalExpense).toBe(77741000);
    expect(tbOnly.actualProfit).toBe(1759000);

    expect(nonTb.totalIncome).toBe(299345360);
    expect(nonTb.totalExpense).toBe(250435602);
    expect(nonTb.actualProfit).toBe(48909758);
    expect(tbOnly.actualProfit + nonTb.actualProfit).toBe(50668758);

    expect(
      inferIyrcProgram({
        description: "Subsidi robot peserta Tunas Bangsa",
      })
    ).toBe("TUNAS_BANGSA");

    expect(
      isPotentialTunasBangsaTransaction({
        iyrcProgram: "STAF_RE",
        description: "Subsidi robot peserta Tunas Bangsa",
      })
    ).toBe(true);
    expect(
      isPotentialTunasBangsaTransaction({
        iyrcProgram: "TUNAS_BANGSA",
        description: "Subsidi robot peserta Tunas Bangsa",
      })
    ).toBe(false);
  });

  it("separates Gretha vs Non-Gretha cleanly and detects misallocated Gretha items without false positives", () => {
    const seededTxs = [
      ...IYRC_REVENUE_ITEMS.map((r, i) => ({
        id: `rev-${i}`,
        date: `${r.defaultDate}T00:00:00.000Z`,
        type: "INCOME" as const,
        amount: r.amount,
        status: r.initialStatus,
        description: r.description,
        category: r.category,
        vendorName: r.vendorName,
        iyrcBudgetPos: r.budgetPos,
        iyrcProgram: r.program,
      })),
      ...IYRC_CORE_EXPENSE_SEED_ITEMS.map((e, i) => ({
        id: `core-${i}`,
        date: `${e.date}T00:00:00.000Z`,
        type: "EXPENSE" as const,
        amount: e.amount,
        status: e.initialStatus,
        description: e.description,
        category: e.category,
        vendorName: e.vendorName,
        iyrcBudgetPos: e.budgetPos,
        iyrcProgram: e.program,
      })),
      ...IYRC_ADDITIONAL_EXPENSE_ITEMS.map((a, i) => ({
        id: `add-${i}`,
        date: `${a.date}T00:00:00.000Z`,
        type: "EXPENSE" as const,
        amount: a.amount,
        status: a.initialStatus,
        description: a.description,
        category: a.category,
        vendorName: a.vendorName,
        iyrcBudgetPos: a.budgetPos,
        iyrcProgram: a.program,
      })),
    ];

    const grethaOnly = computeIyrcLedgerSummary(
      filterIyrcTransactionsByScope(seededTxs, "GRETHA")
    );
    const nonGretha = computeIyrcLedgerSummary(
      filterIyrcTransactionsByScope(seededTxs, "NON_GRETHA")
    );

    expect(grethaOnly.totalIncome).toBe(47150000);
    expect(grethaOnly.totalExpense).toBe(30400000);
    expect(grethaOnly.actualProfit).toBe(16750000);

    expect(nonGretha.totalIncome).toBe(331695360);
    expect(nonGretha.totalExpense).toBe(297776602);
    expect(nonGretha.actualProfit).toBe(33918758);
    expect(grethaOnly.actualProfit + nonGretha.actualProfit).toBe(50668758);

    expect(
      filterIyrcProgramsByScope(grethaOnly.byProgram, "GRETHA").map((p) => p.program)
    ).toEqual(["GRETHA"]);

    expect(
      isPotentialGrethaTransaction({
        iyrcProgram: "STAF_RE",
        description: "Tambahan biaya akomodasi Greta Tameno",
      })
    ).toBe(true);
    expect(
      isPotentialGrethaTransaction({
        iyrcProgram: "SNT",
        description: "Spanduk Flexy IYRC SNT Tidore & SNT Kupang",
      })
    ).toBe(false);
    expect(
      isPotentialGrethaTransaction({
        iyrcProgram: "GRETHA",
        description: "Biaya Peserta IYRC Pemda Kupang a.n Greta Tameno",
      })
    ).toBe(false);
  });
});
