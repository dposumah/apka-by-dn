import { describe, it, expect } from "vitest";
import {
  buildDocumentRegisterCsv,
  computeKwitansiRangeUsage,
  computeNextSeqForEntity,
  DEFAULT_KWITANSI_BOOKING_RANGE,
  extractSeqFromSntDocNumber,
  formatKwitansiNumber,
  formatSntDocumentNumber,
  normalizeKwitansiBookingRange,
  planChronologicalKwitansiRenumber,
  renderDocumentRegisterPdfHtml,
  resolveEntityCodeFromKop,
  resolveEntityCodeFromOwner,
  resolveKwitansiNumberForRow,
  suggestEntityCodeForRabCode,
} from "../lib/snt-doc-numbering";

describe("snt-doc-numbering centralized entity register", () => {
  it("formats official Kwitansi (KWT.YYYY.MM.DD.NNN for all entities) and Invoice numbers per entity", () => {
    expect(formatSntDocumentNumber("INV", "LPD", 1, "2026-11-25")).toBe(
      "INV/LPD/SNT-W2/001/XI/2026"
    );
    expect(formatSntDocumentNumber("KW", "RE", 12, "2026-10-31")).toBe(
      "KWT.2026.10.31.012"
    );
    expect(formatSntDocumentNumber("KW", "LPD", 2, "2026-11-26")).toBe(
      "KWT.2026.11.26.002"
    );
    expect(formatSntDocumentNumber("KW", "MTC", 3, "2026-09-30")).toBe(
      "KWT.2026.09.30.003"
    );
    expect(formatSntDocumentNumber("INV", "MTC", 1, "2026-11-27")).toBe(
      "INV.2026.11.27.001"
    );
    expect(formatKwitansiNumber("2026-10-31", 1)).toBe("KWT.2026.10.31.001");
    expect(resolveKwitansiNumberForRow("KWT.2026.11.27.005", "2026-11-27", 0)).toBe(
      "KWT.2026.11.27.005"
    );
    expect(resolveKwitansiNumberForRow("KWT.2026.11.27.005", "2026-11-27", 2)).toBe(
      "KWT.2026.11.27.007"
    );
    expect(resolveKwitansiNumberForRow("KW/LPD/SNT-W2/001/XI/2026", "2026-11-26", 1)).toBe(
      "KWT.2026.11.26.121"
    );
    expect(resolveKwitansiNumberForRow("", "2026-12-03", 0)).toBe(
      "KWT.2026.12.03.120"
    );
  });

  it("enforces booked kwitansi range 120..180, ignores legacy numbers, reuses freed gaps, and detects exhaustion", () => {
    const legacyOnly = [
      "KWC/MTC/2026.09.28.001",
      "KWT.2026.10.31.020",
      "KWT.2026.12.20.086",
    ];
    const initialUsage = computeKwitansiRangeUsage(legacyOnly, DEFAULT_KWITANSI_BOOKING_RANGE);
    expect(initialUsage.start).toBe(120);
    expect(initialUsage.end).toBe(180);
    expect(initialUsage.capacity).toBe(61);
    expect(initialUsage.usedCount).toBe(0);
    expect(initialUsage.remainingCount).toBe(61);
    expect(initialUsage.nextSeq).toBe(120);
    expect(initialUsage.isExhausted).toBe(false);
    expect(computeNextSeqForEntity(legacyOnly, "KW", "MTC", DEFAULT_KWITANSI_BOOKING_RANGE)).toBe(120);

    // Gap reuse when 121 is cancelled while 120 and 122 remain used
    const withGap = [...legacyOnly, "KWT.2026.12.03.120", "KWT.2026.12.03.122"];
    const gapUsage = computeKwitansiRangeUsage(withGap, DEFAULT_KWITANSI_BOOKING_RANGE);
    expect(gapUsage.usedCount).toBe(2);
    expect(gapUsage.remainingCount).toBe(59);
    expect(gapUsage.nextSeq).toBe(121);

    // Full exhaustion (all 61 numbers 120..180 used)
    const full = Array.from({ length: 61 }, (_, i) => `KWT.2026.12.03.${120 + i}`);
    const fullUsage = computeKwitansiRangeUsage(full, DEFAULT_KWITANSI_BOOKING_RANGE);
    expect(fullUsage.usedCount).toBe(61);
    expect(fullUsage.remainingCount).toBe(0);
    expect(fullUsage.nextSeq).toBeNull();
    expect(fullUsage.isExhausted).toBe(true);
    expect(computeNextSeqForEntity(full, "KW", "LPD", DEFAULT_KWITANSI_BOOKING_RANGE)).toBe(0);

    // Expanded range resumes smoothly at 181
    const expanded = normalizeKwitansiBookingRange(120, 200);
    const expandedUsage = computeKwitansiRangeUsage(full, expanded);
    expect(expandedUsage.capacity).toBe(81);
    expect(expandedUsage.nextSeq).toBe(181);
    expect(expandedUsage.isExhausted).toBe(false);
  });

  it("plans chronological renumbering strictly inside booked range 120..180 without touching legacy kwitansi", () => {
    const records = [
      // Legacy records outside 120..180 must be ignored
      { id: "leg-1", noKwitansi: "KWC/MTC/2026.09.28.001", tanggal: "2026-09-28", perihal: "Legacy 1" },
      { id: "leg-2", noKwitansi: "KWT.2026.10.31.086", tanggal: "2026-10-31", perihal: "Legacy 2" },
      // Booked records created out of chronological order
      { id: "k-oct", noKwitansi: "KWT.2026.10.03.120", tanggal: "2026-10-03", createdAt: "2026-12-03T10:00:00Z", perihal: "Transaksi 3 Okt" },
      { id: "k-sep", noKwitansi: "KWT.2026.09.30.121", tanggal: "2026-09-30", createdAt: "2026-12-04T08:00:00Z", perihal: "Transaksi 30 Sep" },
      { id: "k-nov", noKwitansi: "KWT.2026.11.05.125", tanggal: "2026-11-05", createdAt: "2026-12-04T09:00:00Z", perihal: "Transaksi 5 Nov (ada celah)" },
    ];

    const plan = planChronologicalKwitansiRenumber(records, DEFAULT_KWITANSI_BOOKING_RANGE);
    expect(plan.totalInRange).toBe(3);
    expect(plan.alreadyOrdered).toBe(false);
    expect(plan.changes).toHaveLength(3);

    expect(plan.changes[0]).toMatchObject({
      id: "k-sep",
      oldNoKwitansi: "KWT.2026.09.30.121",
      newNoKwitansi: "KWT.2026.09.30.120",
      newSeq: 120,
    });
    expect(plan.changes[1]).toMatchObject({
      id: "k-oct",
      oldNoKwitansi: "KWT.2026.10.03.120",
      newNoKwitansi: "KWT.2026.10.03.121",
      newSeq: 121,
    });
    expect(plan.changes[2]).toMatchObject({
      id: "k-nov",
      oldNoKwitansi: "KWT.2026.11.05.125",
      newNoKwitansi: "KWT.2026.11.05.122",
      newSeq: 122,
    });

    // Running again on the already reordered records produces zero changes
    const afterRecords = [
      records[0],
      records[1],
      { ...records[3], noKwitansi: "KWT.2026.09.30.120" },
      { ...records[2], noKwitansi: "KWT.2026.10.03.121" },
      { ...records[4], noKwitansi: "KWT.2026.11.05.122" },
    ];
    const secondPlan = planChronologicalKwitansiRenumber(afterRecords, DEFAULT_KWITANSI_BOOKING_RANGE);
    expect(secondPlan.totalInRange).toBe(3);
    expect(secondPlan.alreadyOrdered).toBe(true);
    expect(secondPlan.changes).toHaveLength(0);
  });

  it("keeps sequence counters monotonic for KWT.YYYY.MM.DD.NNN and independent per entity for Invoice", () => {
    const existing = [
      "KWC/MTC/2026.11.10.024",
      "KWT.2026.11.27.002",
      "INV.2026.11.27.004",
      "KW/LPD/SNT-W2/001/IX/2026",
      "KWT.2026.10.31.005",
      "INV/LPD/SNT-W2/003/XI/2026",
    ];

    expect(extractSeqFromSntDocNumber("KWC/MTC/2026.11.10.024", "KW", "MTC")).toBe(0);
    expect(extractSeqFromSntDocNumber("KW/LPD/SNT-W2/001/IX/2026", "KW", "LPD")).toBe(0);
    expect(computeNextSeqForEntity(existing, "KW", "MTC")).toBe(6);
    expect(computeNextSeqForEntity(existing, "KW", "LPD")).toBe(6);
    expect(computeNextSeqForEntity(existing, "KW", "RE")).toBe(6);
    expect(computeNextSeqForEntity(existing, "INV", "MTC")).toBe(5);
    expect(computeNextSeqForEntity(existing, "INV", "LPD")).toBe(4);
    expect(computeNextSeqForEntity(existing, "INV", "RE")).toBe(1);
  });

  it("resolves entities from Kop, Owner, and RAB codes accurately", () => {
    expect(resolveEntityCodeFromKop("lpd")).toBe("LPD");
    expect(resolveEntityCodeFromKop("robotic")).toBe("RE");
    expect(resolveEntityCodeFromKop("maleo")).toBe("MTC");

    expect(resolveEntityCodeFromOwner("LPD Jully Tjindrawan Robotik")).toBe("LPD");
    expect(resolveEntityCodeFromOwner("Robotic Explorer")).toBe("RE");
    expect(resolveEntityCodeFromOwner("Yayasan Maleo Talenta Cendekia")).toBe("MTC");

    expect(suggestEntityCodeForRabCode("3")).toBe("LPD");
    expect(suggestEntityCodeForRabCode("5")).toBe("LPD");
    expect(suggestEntityCodeForRabCode("1b")).toBe("LPD");
    expect(suggestEntityCodeForRabCode("4a")).toBe("RE");
    expect(suggestEntityCodeForRabCode("6a")).toBe("RE");
    expect(suggestEntityCodeForRabCode("4")).toBe("MTC");
    expect(suggestEntityCodeForRabCode("5a")).toBe("MTC");
  });

  it("exports CSV and printable PDF HTML for Buku Register Nomor", () => {
    const entries = [
      {
        id: "k1",
        kind: "KW" as const,
        docNumber: "KW/LPD/SNT-W2/001/XI/2026",
        entityCode: "LPD" as const,
        tanggal: "2026-11-25",
        rabCode: "3",
        rabName: "Koordinator Wilayah",
        realizationType: "PELAPORAN" as const,
        perihal: "Honorarium Korwil Nov 2026",
        penerimaOrOwner: "LPD Jully Tjindrawan Robotik",
        vendorReceiptNo: "NOTA-001",
        nominal: 10672941,
      },
      {
        id: "i1",
        kind: "INV" as const,
        docNumber: "INV/RE/SNT-W2/001/XI/2026",
        entityCode: "RE" as const,
        tanggal: "2026-11-25",
        rabCode: "4a",
        rabName: "Pelatihan In/On Boarding",
        realizationType: "PELAPORAN" as const,
        perihal: "Pelatihan In/On Boarding",
        penerimaOrOwner: "Robotic Explorer",
        vendorReceiptNo: null,
        nominal: 17600000,
      },
    ];

    const csv = buildDocumentRegisterCsv(entries);
    expect(csv).toContain("KW/LPD/SNT-W2/001/XI/2026");
    expect(csv).toContain("INV/RE/SNT-W2/001/XI/2026");
    expect(csv).toContain("NOTA-001");

    const html = renderDocumentRegisterPdfHtml({
      title: "BUKU REGISTER NOMOR KWITANSI, INVOICE & NOTA",
      subtitle: "SNT Wilayah 2",
      entries,
    });
    expect(html).toContain("BUKU REGISTER NOMOR KWITANSI, INVOICE &amp; NOTA");
    expect(html).toContain("KW/LPD/SNT-W2/001/XI/2026");
    expect(html).toContain("INV/RE/SNT-W2/001/XI/2026");
  });
});
