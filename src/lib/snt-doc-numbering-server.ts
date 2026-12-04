import type { Prisma } from "@prisma/client";
import prisma from "./prisma";
import {
  buildPersonnelSlipRegisterEntry,
  computeKwitansiRangeUsage,
  computeNextSeqForEntity,
  computeSlipRangeUsage,
  DEFAULT_KWITANSI_BOOKING_RANGE,
  DEFAULT_SLIP_HONORARIUM_RANGE,
  formatSntDocumentNumber,
  KWITANSI_BOOKING_END_KEY,
  KWITANSI_BOOKING_START_KEY,
  KwitansiBookingRange,
  KwitansiRangeUsage,
  normalizeEntityCode,
  normalizeKwitansiBookingRange,
  normalizeSlipHonorariumRange,
  resolveOwnerNameFromEntity,
  SLIP_HONORARIUM_END_KEY,
  SLIP_HONORARIUM_START_KEY,
  SntDocKind,
  SntEntityCode,
} from "./snt-doc-numbering";

type PrismaTx = Prisma.TransactionClient | typeof prisma;

async function readAppSettingRange(
  tx: PrismaTx,
  startKey: string,
  endKey: string,
  defaultRange: KwitansiBookingRange,
  normalize: (s?: number | string | null, e?: number | string | null) => KwitansiBookingRange
): Promise<KwitansiBookingRange> {
  const settings = await tx.appSetting.findMany({
    where: { key: { in: [startKey, endKey] } },
    select: { key: true, value: true },
  });

  const startSetting = settings.find((s) => s.key === startKey)?.value;
  const endSetting = settings.find((s) => s.key === endKey)?.value;

  if (!startSetting && !endSetting) {
    return { ...defaultRange };
  }

  return normalize(startSetting, endSetting);
}

/**
 * Membaca konfigurasi rentang booking nomor kwitansi dari AppSetting (default 120–180).
 */
export async function getKwitansiBookingRange(
  tx: PrismaTx = prisma
): Promise<KwitansiBookingRange> {
  return readAppSettingRange(
    tx,
    KWITANSI_BOOKING_START_KEY,
    KWITANSI_BOOKING_END_KEY,
    DEFAULT_KWITANSI_BOOKING_RANGE,
    normalizeKwitansiBookingRange
  );
}

/**
 * Membaca konfigurasi rentang nomor Slip Honorarium / Slip Gaji dari AppSetting (default 47–71).
 */
export async function getSlipHonorariumRange(
  tx: PrismaTx = prisma
): Promise<KwitansiBookingRange> {
  return readAppSettingRange(
    tx,
    SLIP_HONORARIUM_START_KEY,
    SLIP_HONORARIUM_END_KEY,
    DEFAULT_SLIP_HONORARIUM_RANGE,
    normalizeSlipHonorariumRange
  );
}

/**
 * Membaca ringkasan pemakaian kuota nomor kwitansi booking aktif dari seluruh KwitansiRecord berformat KWT.
 */
export async function getKwitansiBookingRangeUsage(
  tx: PrismaTx = prisma
): Promise<{ range: KwitansiBookingRange; usage: KwitansiRangeUsage }> {
  const [range, rows] = await Promise.all([
    getKwitansiBookingRange(tx),
    tx.kwitansiRecord.findMany({
      where: { noKwitansi: { startsWith: "KWT." } },
      select: { noKwitansi: true },
    }),
  ]);

  const usage = computeKwitansiRangeUsage(
    rows.map((r) => r.noKwitansi),
    range
  );
  return { range, usage };
}

/**
 * Membaca ringkasan pemakaian kuota nomor Slip Honorarium / Slip Gaji aktif
 * dari seluruh transaksi honorarium Pos A.3, A.4, dan A.5 (PELAPORAN SPJ).
 */
export async function getSlipHonorariumRangeUsage(
  tx: PrismaTx = prisma
): Promise<{ range: KwitansiBookingRange; usage: KwitansiRangeUsage }> {
  const [range, expenses] = await Promise.all([
    getSlipHonorariumRange(tx),
    tx.expenseRequest.findMany({
      where: {
        status: "APPROVED",
        realizationType: "PELAPORAN",
        rabItem: { code: { in: ["3", "4", "5", "A.3", "A.4", "A.5"] } },
      },
      select: {
        id: true,
        date: true,
        amount: true,
        description: true,
        realizationType: true,
        vendorReceiptNo: true,
        rabItem: { select: { code: true, name: true } },
        fasilitator: { select: { namaLengkap: true, lokasiSNT: true } },
      },
    }),
  ]);

  const slipNumbers = expenses
    .map((exp) =>
      buildPersonnelSlipRegisterEntry({
        id: exp.id,
        rabCode: exp.rabItem?.code,
        rabName: exp.rabItem?.name,
        realizationType: exp.realizationType,
        description: exp.description,
        tanggal: exp.date ? new Date(exp.date).toISOString().slice(0, 10) : "",
        nominal: Number(exp.amount) || 0,
        penerima: exp.fasilitator?.namaLengkap,
        lokasi: exp.fasilitator?.lokasiSNT,
        vendorReceiptNo: exp.vendorReceiptNo,
        rangeStart: range.start,
      })
    )
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry))
    .map((entry) => entry.docNumber);

  const usage = computeSlipRangeUsage(slipNumbers, range);
  return { range, usage };
}

/**
 * Mengalokasikan nomor dokumen resmi berikutnya secara atomik di PostgreSQL:
 * - Kwitansi (KW): `KWT.YYYY.MM.DD.NNN` — dikunci ketat pada rentang booking aktif (default 120–180).
 *   Menghentikan generate dengan pesan jelas bila nomor di luar rentang atau kuota sudah penuh.
 * - Invoice (INV): `INV.YYYY.MM.DD.NNN` (MTC) atau `INV/{LPD|RE}/SNT-W2/{NNN}/{ROMAWI}/{YYYY}`.
 */
export async function allocateNextSntDocNumber(
  tx: PrismaTx,
  params: {
    kind: SntDocKind;
    entityCode: SntEntityCode | string;
    date: Date | string;
    preferredSeq?: number;
    excludeRecordId?: string;
  }
): Promise<{ docNumber: string; seq: number; entityCode: SntEntityCode; defaultOwner: string }> {
  const entity = normalizeEntityCode(params.entityCode);

  if (params.kind === "KW") {
    const [range, kwRows] = await Promise.all([
      getKwitansiBookingRange(tx),
      tx.kwitansiRecord.findMany({
        where: {
          noKwitansi: { startsWith: "KWT." },
          ...(params.excludeRecordId ? { id: { not: params.excludeRecordId } } : {}),
        },
        select: { noKwitansi: true },
      }),
    ]);

    const existingNumbers = kwRows.map((r) => r.noKwitansi);
    const usage = computeKwitansiRangeUsage(existingNumbers, range);

    let seq: number;
    if (params.preferredSeq !== undefined && Number.isFinite(params.preferredSeq) && params.preferredSeq > 0) {
      const requested = Math.floor(params.preferredSeq);
      if (requested < range.start || requested > range.end) {
        throw new Error(
          `Nomor urut kwitansi ${requested} di luar rentang booking aktif (${range.start}–${range.end}). Gunakan nomor antara ${range.start} sampai ${range.end} atau perluas rentang di menu Buku Register / Audit Kwitansi.`
        );
      }
      if (usage.usedNumbers.includes(requested)) {
        const hint =
          usage.nextSeq !== null
            ? `Nomor kosong berikutnya adalah ${usage.nextSeq}.`
            : `Seluruh kuota (${range.start}–${range.end}) sudah terpakai.`;
        throw new Error(`Nomor urut kwitansi ${requested} sudah terpakai. ${hint}`);
      }
      seq = requested;
    } else {
      if (usage.isExhausted || usage.nextSeq === null) {
        throw new Error(
          `Kuota nomor kwitansi booking (${range.start}–${range.end}) sudah penuh (${usage.usedCount}/${usage.capacity} terpakai). Silakan perluas rentang nomor di panel Blok Nomor Kwitansi pada menu Buku Register atau Audit Kwitansi.`
        );
      }
      seq = usage.nextSeq;
    }

    let candidate = formatSntDocumentNumber("KW", entity, seq, params.date);
    const usedSet = new Set(usage.usedNumbers);

    // Pastikan keunikan absolut di DB tanpa pernah melampaui range.end
    for (let guard = 0; guard <= usage.capacity; guard++) {
      const conflict = await tx.kwitansiRecord.findUnique({
        where: { noKwitansi: candidate },
        select: { id: true },
      });
      if (!conflict || conflict.id === params.excludeRecordId) break;

      usedSet.add(seq);
      let nextFree: number | null = null;
      for (let n = range.start; n <= range.end; n++) {
        if (!usedSet.has(n)) {
          nextFree = n;
          break;
        }
      }
      if (nextFree === null) {
        throw new Error(
          `Kuota nomor kwitansi booking (${range.start}–${range.end}) sudah penuh. Silakan perluas rentang nomor di menu Buku Register atau Audit Kwitansi.`
        );
      }
      seq = nextFree;
      candidate = formatSntDocumentNumber("KW", entity, seq, params.date);
    }

    return {
      docNumber: candidate,
      seq,
      entityCode: entity,
      defaultOwner: resolveOwnerNameFromEntity(entity),
    };
  }

  // Invoice allocation (INV)
  const prefix = entity === "MTC" ? "INV." : `INV/${entity}/SNT-W2`;
  const existingNumbers = (
    await tx.invoiceRecord.findMany({
      where: {
        noInvoice: { startsWith: prefix },
        ...(params.excludeRecordId ? { id: { not: params.excludeRecordId } } : {}),
      },
      select: { noInvoice: true },
    })
  ).map((r) => r.noInvoice);

  let seq =
    params.preferredSeq && Number.isFinite(params.preferredSeq) && params.preferredSeq > 0
      ? Math.floor(params.preferredSeq)
      : computeNextSeqForEntity(existingNumbers, "INV", entity);

  let candidate = formatSntDocumentNumber("INV", entity, seq, params.date);

  for (let guard = 0; guard < 50; guard++) {
    const conflict = await tx.invoiceRecord.findUnique({
      where: { noInvoice: candidate },
      select: { id: true },
    });
    if (!conflict || conflict.id === params.excludeRecordId) break;
    seq += 1;
    candidate = formatSntDocumentNumber("INV", entity, seq, params.date);
  }

  return {
    docNumber: candidate,
    seq,
    entityCode: entity,
    defaultOwner: resolveOwnerNameFromEntity(entity),
  };
}
