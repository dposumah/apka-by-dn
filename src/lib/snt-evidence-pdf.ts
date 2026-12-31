import { formatCurrency, terbilangRupiah } from "./format";
import {
  isPdfReceiptUrl,
  normalizeReceiptUrlList,
  resolvePrintableReceiptUrls,
} from "./expense-receipts";
import {
  formatBkuAlignedUraian,
  formatBkuMonthlyPdfTitle,
  formatBkuPdfTitle,
  sanitizePdfFileName,
} from "./snt-rab-scope";
import {
  DEFAULT_KWITANSI_BOOKING_RANGE,
  formatKwitansiNumber,
  isSlipHonorariumDocNumber,
  resolveKwitansiNumberForRow,
  resolveSntPersonnelSlipNumber,
} from "./snt-doc-numbering";
import {
  computeKwitansiTaxBreakdown,
  DEFAULT_ROBOTIC_PREPARER_LABEL,
  DEFAULT_SLIP_ADMIN_NAME,
  DEFAULT_SLIP_KEGIATAN_LABEL,
  isSlipHonorariumRabCode,
  KwitansiPphType,
  KwitansiPpnBasis,
  KwitansiTaxConfig,
  KwitansiTaxMode,
  ModernInvoiceCertificationTable,
  ModernInvoiceCompetitionTable,
  ModernInvoiceInput,
  ModernInvoiceLine,
  renderBrandKopHtml,
  renderMaleoTandaTerimaHtml,
  renderModernInvoiceHtml,
  renderModernKuitansiHtml,
  renderSignatureBoxHtml,
  renderSlipHonorariumHtml,
  resolveBrandKopTheme,
  resolvePersonnelRoleFromRab,
} from "./snt-brand-kop";
import {
  BastBarangDraft,
  buildSntLocationGroupTitle,
  detectItemMonthKey,
  EvidenceDocType,
  expandDraftIntoMonthlySlices,
  formatBulanFractionLabel,
  GenericEvidenceDraft,
  getDefaultA4MonthFraction,
  groupEvidenceItemsBySntLocation,
  groupPerjadinItemsByExecutionDate,
  matchWilayah2LocationId,
  MonthlyHonorReceiptSheet,
  RecipientMode,
  resolveRecipientDisplay,
  resolveSntLocationGroupRecipient,
  SewaRumahContractDraft,
  SNT_HONOR_MONTH_OPTIONS,
} from "./snt-evidence-docs";
import {
  DEFAULT_TTD_ADMIN_URL,
  DEFAULT_TTD_KETUA_YAYASAN_URL,
  DEFAULT_TTD_KORWIL_URL,
  DEFAULT_TTD_STEMPEL_RE_URL,
  KopSuratOption,
  SNT_WILAYAH_2_LOCATIONS,
  SntFasilitatorRecord,
  SntReportProfile,
} from "./snt-report-templates";

function esc(val: unknown): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDateId(dateInput?: string | Date | null): string {
  if (!dateInput) return "............................ 2026";
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return String(dateInput);
  return d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function renderKop(kop: KopSuratOption, profile?: Partial<SntReportProfile>): string {
  return renderBrandKopHtml(kop, profile);
}

function normalizeSignerName(name?: string | null): string {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function stripSignerTitles(normalizedName: string): string {
  return normalizedName
    .split(",")[0]
    .replace(/\b(dr|ir|h|hj|prof|drs|dra)\.?\s+/gi, "")
    .replace(/\./g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const COMMON_NAME_PREFIXES = new Set([
  "m",
  "muh",
  "moh",
  "muhammad",
  "mohammad",
  "mohamad",
  "muhamad",
  "bin",
  "binti",
  "h",
  "hj",
]);

function extractSignificantNameTokens(strippedName: string): string[] {
  return strippedName
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ""))
    .filter((t) => t.length >= 3 && !COMMON_NAME_PREFIXES.has(t));
}

function isWithinEditDistanceOne(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else {
      edits++;
      if (edits > 1) return false;
      if (a.length > b.length) i++;
      else if (b.length > a.length) j++;
      else {
        i++;
        j++;
      }
    }
  }
  if (i < a.length || j < b.length) edits++;
  return edits <= 1;
}

function tokensFuzzyEqual(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.min(a.length, b.length) >= 5 && isWithinEditDistanceOne(a, b)) return true;
  return false;
}

export function resolveDigitalSignatureUrl(
  signerName: string | null | undefined,
  options?: {
    fasilitators?: SntFasilitatorRecord[];
    profile?: Partial<SntReportProfile>;
    includeSignatures?: boolean;
  }
): string | undefined {
  if (options?.includeSignatures === false) return undefined;
  const raw = String(signerName || "").trim();
  if (!raw || raw.includes("....") || raw === "-") return undefined;

  const normalized = normalizeSignerName(raw);
  const fasils = options?.fasilitators || [];

  // 1. Exact match against Fasilitator
  const exactFasil = fasils.find(
    (f) => f.ttdUrl && normalizeSignerName(f.namaLengkap) === normalized
  );
  if (exactFasil?.ttdUrl) return exactFasil.ttdUrl;

  // 2. Unambiguous match without academic titles
  const strippedTarget = stripSignerTitles(normalized);
  if (strippedTarget.length >= 4) {
    const partialMatches = fasils.filter((f) => {
      if (!f.ttdUrl) return false;
      const fNorm = normalizeSignerName(f.namaLengkap);
      const fStripped = stripSignerTitles(fNorm);
      return (
        fStripped.length >= 4 &&
        (fStripped === strippedTarget ||
          fNorm.includes(strippedTarget) ||
          normalized.includes(fStripped))
      );
    });
    if (partialMatches.length === 1 && partialMatches[0].ttdUrl) {
      return partialMatches[0].ttdUrl;
    }

    // 2b. Unambiguous token / 1-char spelling variant match (e.g. "Muh. Hanifudin H" <-> "M Hanifudin Hammam", "Almido" <-> "Almindo")
    const targetTokens = extractSignificantNameTokens(strippedTarget);
    if (targetTokens.length > 0) {
      const fuzzyMatches = fasils.filter((f) => {
        if (!f.ttdUrl) return false;
        const fTokens = extractSignificantNameTokens(
          stripSignerTitles(normalizeSignerName(f.namaLengkap))
        );
        if (fTokens.length === 0) return false;
        const matchedCount = targetTokens.filter((tt) =>
          fTokens.some((ft) => tokensFuzzyEqual(tt, ft))
        ).length;
        if (matchedCount === 0) return false;
        // All significant target tokens matched (handles "Muh. Hanifudin H" -> ["hanifudin"] and "Dr. Ir. Almido H. Ginting" -> ["almido", "ginting"])
        if (matchedCount === targetTokens.length) {
          return matchedCount >= 2 || targetTokens[0].length >= 6;
        }
        return matchedCount >= 2;
      });
      if (fuzzyMatches.length === 1 && fuzzyMatches[0].ttdUrl) {
        return fuzzyMatches[0].ttdUrl;
      }
    }
  }

  const profile = options?.profile;

  // 3. Ketua Yayasan (Maleo) — bawaan TTD & cap Mutiara Hikma Mahendradatta (atau unggahan profil)
  const ketuaUrl = profile?.ttdKetuaYayasanUrl?.trim() || DEFAULT_TTD_KETUA_YAYASAN_URL;
  if (ketuaUrl) {
    const ketuaNorm = normalizeSignerName(profile?.ketuaYayasanMaleo);
    const ketuaStripped = stripSignerTitles(ketuaNorm);
    if (
      (ketuaNorm && normalized === ketuaNorm) ||
      (ketuaStripped.length >= 4 && normalized.includes(ketuaStripped)) ||
      normalized.includes("mutiara hikma") ||
      normalized.includes("ketua yayasan")
    ) {
      return ketuaUrl;
    }
  }

  // 4. Koordinator Wilayah / Ketua Tim / Robotic Explorer
  const korwilUrl = profile?.ttdKorwilUrl?.trim() || DEFAULT_TTD_KORWIL_URL;
  if (korwilUrl) {
    const korwilCandidates = [
      normalizeSignerName(profile?.koordinatorWilayah),
      normalizeSignerName(profile?.ketuaTimPelaksana),
    ].filter(Boolean);
    const matchesKorwil = korwilCandidates.some((k) => {
      const ks = stripSignerTitles(k);
      return normalized === k || (ks.length >= 4 && normalized.includes(ks));
    });
    if (
      matchesKorwil ||
      normalized.includes("jully tjindrawan") ||
      normalized.includes("robotic explorer") ||
      normalized.includes("koordinator wilayah") ||
      normalized.includes("ketua tim pelaksana")
    ) {
      return korwilUrl;
    }
  }

  // 5. Tenaga Administrasi / Staff Administrasi
  const adminUrl = profile?.ttdAdminUrl?.trim() || DEFAULT_TTD_ADMIN_URL;
  if (adminUrl) {
    const adminCandidates = [
      normalizeSignerName(profile?.bagianAdministrasi),
      normalizeSignerName(DEFAULT_SLIP_ADMIN_NAME),
    ].filter(Boolean);
    const matchesAdmin = adminCandidates.some((a) => {
      const as = stripSignerTitles(a);
      return normalized === a || (as.length >= 4 && normalized.includes(as));
    });
    if (
      matchesAdmin ||
      normalized.includes("galvin amaris") ||
      normalized.includes("staff administrasi") ||
      normalized.includes("bagian administrasi") ||
      normalized.includes("tenaga administrasi") ||
      normalized.includes("tim administrasi")
    ) {
      return adminUrl;
    }
  }

  return undefined;
}

function renderKwitansiSlipHtml(params: {
  kopSurat: KopSuratOption;
  profile?: Partial<SntReportProfile>;
  noKwitansi: string;
  sudahTerimaDari: string;
  amount: number;
  taxMode?: KwitansiTaxMode;
  ppnPct?: number;
  ppnBasis?: KwitansiPpnBasis;
  pphType?: KwitansiPphType;
  pphPct?: number;
  untukPembayaran: string;
  rabCode?: string;
  showRabCode?: boolean;
  subLabel?: string;
  kota: string;
  tanggal: string;
  penerimaDisplay: string;
  penerimaRole: string;
  penerimaJabatan?: string;
  dibuatOleh?: string;
  dibuatOlehSignatureUrl?: string | null;
  disiapkanOleh?: string;
  disiapkanOlehSignatureUrl?: string | null;
  disetujuiOleh?: string;
  disetujuiOlehSignatureUrl?: string | null;
  penerimaSignatureUrl?: string | null;
}): string {
  return renderModernKuitansiHtml({
    kopSurat: params.kopSurat,
    profile: params.profile,
    noKwitansi: params.noKwitansi,
    sudahTerimaDari: params.sudahTerimaDari,
    amount: params.amount,
    taxMode: params.taxMode,
    ppnPct: params.ppnPct,
    ppnBasis: params.ppnBasis,
    pphType: params.pphType,
    pphPct: params.pphPct,
    untukPembayaran: params.untukPembayaran,
    rabCode: params.rabCode,
    showRabCode: params.showRabCode,
    subLabel: params.subLabel,
    kota: params.kota,
    tanggal: params.tanggal,
    penerimaDisplay: params.penerimaDisplay,
    penerimaRole: params.penerimaRole,
    penerimaJabatan: params.penerimaJabatan,
    dibuatOleh: params.dibuatOleh,
    dibuatOlehSignatureUrl: params.dibuatOlehSignatureUrl ?? null,
    disiapkanOleh: params.disiapkanOleh,
    disiapkanOlehSignatureUrl:
      params.disiapkanOlehSignatureUrl === undefined
        ? undefined
        : params.disiapkanOlehSignatureUrl,
    disetujuiOleh: params.disetujuiOleh,
    disetujuiOlehSignatureUrl: params.disetujuiOlehSignatureUrl ?? null,
    penerimaSignatureUrl: params.penerimaSignatureUrl ?? null,
  });
}

export interface MonthlyFacilitatorHonorPdfInput {
  sheet: MonthlyHonorReceiptSheet;
  profile: SntReportProfile;
  fasilitators?: SntFasilitatorRecord[];
  kopSuratOverride?: KopSuratOption;
  includeTransportColumn: boolean;
  recipientMode: RecipientMode;
  tanggalCetak: string;
  includeTandaTerima?: boolean;
  includeIndividualKwitansi?: boolean;
  includeSlipGaji?: boolean;
  slipDisiapkanOleh?: string;
  slipRangeStart?: number;
  includeKwitansi?: boolean;
  includeSignatures?: boolean;
  kwitansiTax?: KwitansiTaxConfig;
  kwitansiStartSeq?: number;
  kwitansiNumbersByRow?: Record<number, string>;
  includeInvoice?: boolean;
  dibayarkanOleh?: string;
  invoiceNo?: string;
  jatuhTempo?: string;
  ppnPct?: number;
  ditagihkanKepada?: string;
  bankName?: string;
  bankAccount?: string;
  bankHolder?: string;
}

function buildMonthlyFacilitatorHonorBodyHtml(input: MonthlyFacilitatorHonorPdfInput): string {
  const { sheet, profile, includeTransportColumn, recipientMode, tanggalCetak } = input;
  const activeKop = input.kopSuratOverride || profile.kopSurat;
  const isRabSatuan = sheet.pricingMode === "RAB_SATUAN";

  const monthMeta = SNT_HONOR_MONTH_OPTIONS.find((m) => m.key === sheet.monthKey);
  const brandCode = activeKop === "lpd" ? "LPD" : activeKop === "robotic" ? "RE" : "MTC";
  const autoInvNo =
    input.invoiceNo?.trim() ||
    `INV/${brandCode}/SNT-W2-A4/${monthMeta?.seq || "001"}/${monthMeta?.roman || "X"}/2026`;

  const includeTandaTerima = input.includeTandaTerima ?? true;
  const emitSlipGaji = input.includeSlipGaji ?? Boolean(input.includeIndividualKwitansi);
  const emitKwitansi = Boolean(input.includeKwitansi);
  const includeSignatures = input.includeSignatures ?? true;
  const fasilList = input.fasilitators || [];
  const sigOpts = { fasilitators: fasilList, profile, includeSignatures };
  const activeKopTheme = resolveBrandKopTheme(activeKop, profile);
  const ketuaYayasanName =
    profile.ketuaYayasanMaleo?.trim() || "Mutiara Hikma Mahendradatta, BBA., MBA.";
  const ketuaSignatureUrl = resolveDigitalSignatureUrl(ketuaYayasanName, sigOpts);

  const resolveRowBulanFraction = (r: MonthlyHonorReceiptSheet["rows"][number]) => {
    if (typeof r.bulanFraction === "number" && r.bulanFraction > 0) return r.bulanFraction;
    if (r.hargaSatuanReal > 0 && r.totalHonor > 0) {
      const ratio = r.totalHonor / r.hargaSatuanReal;
      if (Math.abs(ratio - 0.5) < 0.02) return 0.5;
      if (Math.abs(ratio - 1) < 0.02) return 1;
    }
    return getDefaultA4MonthFraction(sheet.monthKey);
  };

  const invoiceSection = input.includeInvoice
    ? renderModernInvoiceHtml({
        kopSurat: activeKop,
        profile,
        noInvoice: autoInvNo,
        tanggal: tanggalCetak,
        jatuhTempo: input.jatuhTempo || monthMeta?.defaultDue,
        ditagihkanKepada: input.ditagihkanKepada || "Yayasan Maleo Talenta Cendekia",
        alamatTagihan: profile.alamatYayasanMaleo,
        upTagihan: profile.upYayasanMaleo,
        program: `Sekolah Nasional Terintegrasi (SNT) 2026 — Koordinator Wilayah 2 (${sheet.monthLabel})`,
        showRabCode: false,
        items: sheet.rows.map((r) => {
          const frac = resolveRowBulanFraction(r);
          const blnNote = isRabSatuan && frac !== 1 ? ` (${formatBulanFractionLabel(frac)})` : "";
          return {
            uraian: `Honorarium Fasilitator KKA & Robotika Bulan ${sheet.monthLabel}${blnNote} Lokasi SNT ${r.lokasi}`,
            qty: isRabSatuan ? frac : r.totalJP || 1,
            satuan: isRabSatuan ? "bulan" : "JP",
            hargaSatuan: r.hargaSatuanReal,
            jumlah: r.totalHonor,
          };
        }),
        ppnPct: Number(input.ppnPct) || 0,
        bankName: input.bankName,
        bankAccount: input.bankAccount,
        bankHolder: input.bankHolder,
        kota: profile.kotaPengesahan || "Jakarta",
        dibuatOlehSignatureUrl: resolveDigitalSignatureUrl(profile.bagianAdministrasi, sigOpts),
        disetujuiOlehSignatureUrl: ketuaSignatureUrl,
        signerSignatureUrl: resolveDigitalSignatureUrl(activeKopTheme.defaultSignerName, sigOpts),
      })
    : "";

  // Pos A.4 (Honorarium Fasilitator): Slip Honorarium & Kwitansi memakai nomor dokumen yang sama persis
  const kwitansiStartSeq =
    input.kwitansiStartSeq && Number.isFinite(input.kwitansiStartSeq) && input.kwitansiStartSeq > 0
      ? Math.floor(input.kwitansiStartSeq)
      : DEFAULT_KWITANSI_BOOKING_RANGE.start;

  const resolveRowKwitansiNo = (idx: number): string => {
    const explicitNo = input.kwitansiNumbersByRow?.[idx]?.trim();
    if (explicitNo) return explicitNo;
    return formatKwitansiNumber(
      tanggalCetak || monthMeta?.defaultDate || "2026-10-31",
      kwitansiStartSeq + idx
    );
  };

  const slipDisiapkanOleh =
    input.slipDisiapkanOleh !== undefined ? input.slipDisiapkanOleh : "";

  const slipPages: string[] = emitSlipGaji
    ? sheet.rows.map((r, idx) => {
        const matchedFasil =
          (r.nama
            ? fasilList.find(
                (f) => f.namaLengkap.trim().toLowerCase() === r.nama.trim().toLowerCase()
              )
            : undefined) ||
          (r.locationId
            ? fasilList.find((f) => matchWilayah2LocationId(f.lokasiSNT) === r.locationId)
            : undefined);
        const displayName = resolveRecipientDisplay(recipientMode, r.nama);
        const roleText = resolvePersonnelRoleFromRab("4", undefined, r.lokasi);
        const slipNo = resolveSntPersonnelSlipNumber({
          rabCode: "4",
          monthKey: sheet.monthKey,
          rowId: r.id,
          lokasi: r.lokasi,
          locationIdOrLabel: r.locationId || r.lokasi,
          locationIndex: idx,
          tanggal: tanggalCetak,
          rangeStart: input.slipRangeStart,
        });
        const frac = resolveRowBulanFraction(r);
        const bulanLabel = formatBulanFractionLabel(frac);
        const rowBruto = r.totalHonor + (includeTransportColumn ? r.totalTransport : 0);
        const rowTax = computeKwitansiTaxBreakdown(rowBruto, input.kwitansiTax);
        const slipPphAmount = rowTax.showTaxBreakdown ? rowTax.pphAmount : 0;

        return renderSlipHonorariumHtml({
          kopSurat: activeKop,
          profile,
          periode: sheet.monthLabel,
          namaPenerima: displayName,
          nomorDokumen: slipNo,
          peranJabatan: roleText,
          kegiatan: DEFAULT_SLIP_KEGIATAN_LABEL,
          tanggalKegiatan: sheet.monthLabel,
          tanggalBayar: tanggalCetak,
          npwpNik: recipientMode === "BLANK" ? "-" : matchedFasil?.npwpNik || "-",
          rekening: "",
          components: [
            {
              komponen: "Honorarium",
              qty: isRabSatuan ? bulanLabel : `${r.totalJP} JP`,
              pendapatan: r.totalHonor,
              potongan: 0,
              keterangan: isRabSatuan
                ? frac !== 1
                  ? `Lokasi SNT ${r.lokasi} (${bulanLabel} × ${formatCurrency(r.hargaSatuanReal)})`
                  : `Lokasi SNT ${r.lokasi}`
                : `${r.totalJP} JP × ${formatCurrency(r.hargaSatuanReal)}/JP (${r.lokasi})`,
            },
            {
              komponen: "Tambahan honorarium",
              qty: includeTransportColumn && r.totalTransport > 0 ? bulanLabel : "-",
              pendapatan: includeTransportColumn ? r.totalTransport : 0,
              potongan: 0,
              keterangan: includeTransportColumn && r.totalTransport > 0 ? "Transport mengajar" : "-",
            },
            {
              komponen: "Pajak / potongan lainnya",
              qty: slipPphAmount > 0 ? `${rowTax.pphPct}%` : "-",
              pendapatan: 0,
              potongan: slipPphAmount,
              keterangan:
                slipPphAmount > 0
                  ? `${rowTax.pphLabel} (${rowTax.pphPct}%)`
                  : "-",
            },
          ],
          catatan: `Lokasi SNT: ${r.lokasi}`,
          disiapkanOleh: slipDisiapkanOleh,
          disiapkanOlehSignatureUrl:
            includeSignatures && slipDisiapkanOleh.trim().length > 0
              ? resolveDigitalSignatureUrl(slipDisiapkanOleh, sigOpts) ?? null
              : null,
        });
      })
    : [];

  const kwitansiPages: string[] = emitKwitansi
    ? sheet.rows.map((r, idx) => {
        const displayName = resolveRecipientDisplay(recipientMode, r.nama);
        const fasilSigUrl = resolveDigitalSignatureUrl(displayName, sigOpts);
        const frac = resolveRowBulanFraction(r);
        const blnNote = isRabSatuan && frac !== 1 ? ` (${formatBulanFractionLabel(frac)})` : "";
        const kwtNo = resolveRowKwitansiNo(idx);
        return renderKwitansiSlipHtml({
          kopSurat: activeKop,
          profile,
          noKwitansi: kwtNo,
          sudahTerimaDari: input.ditagihkanKepada || "Yayasan Maleo Talenta Cendekia",
          amount: r.totalHonor + (includeTransportColumn ? r.totalTransport : 0),
          taxMode: input.kwitansiTax?.taxMode,
          ppnPct: input.kwitansiTax?.ppnPct,
          ppnBasis: input.kwitansiTax?.ppnBasis,
          pphType: input.kwitansiTax?.pphType,
          pphPct: input.kwitansiTax?.pphPct,
          untukPembayaran: formatBkuAlignedUraian(
            `Honorarium Fasilitator KKA & Robotika ${r.lokasi} bulan ${sheet.monthLabel}${blnNote}`,
            displayName
          ),
          rabCode: "A.4",
          showRabCode: false,
          kota: profile.kotaPengesahan || "Jakarta",
          tanggal: tanggalCetak,
          penerimaDisplay: displayName,
          penerimaRole: "Yang menerima,",
          dibuatOleh: displayName,
          dibuatOlehSignatureUrl: fasilSigUrl,
          disetujuiOlehSignatureUrl: ketuaSignatureUrl,
          penerimaSignatureUrl: fasilSigUrl,
        });
      })
    : [];

  const tandaTerimaPayer =
    input.dibayarkanOleh?.trim() || DEFAULT_ROBOTIC_PREPARER_LABEL;
  const tandaTerimaPayerSigUrl =
    recipientMode === "BLANK"
      ? null
      : resolveDigitalSignatureUrl(tandaTerimaPayer, sigOpts) ?? null;
  const tandaTerimaDate = tanggalCetak || monthMeta?.defaultDate || "2026-10-31";

  const tandaTerimaPages: string[] = includeTandaTerima
    ? sheet.rows.map((r) => {
        const displayName = resolveRecipientDisplay(recipientMode, r.nama);
        const fasilSigUrl = resolveDigitalSignatureUrl(displayName, sigOpts);
        const frac = resolveRowBulanFraction(r);
        const bulanLabel = formatBulanFractionLabel(frac);
        const items: Array<{ deskripsi: string; total: number }> = [
          {
            deskripsi: formatBkuAlignedUraian(
              isRabSatuan
                ? `Honorarium Fasilitator KKA & Robotika ${r.lokasi} bulan ${sheet.monthLabel} (${bulanLabel} × ${formatCurrency(r.hargaSatuanReal)})`
                : `Honorarium Fasilitator KKA & Robotika ${r.lokasi} bulan ${sheet.monthLabel} (${r.totalJP} JP × ${formatCurrency(r.hargaSatuanReal)}/JP)`,
              displayName
            ),
            total: r.totalHonor,
          },
        ];
        if (includeTransportColumn && r.totalTransport > 0) {
          items.push({
            deskripsi: formatBkuAlignedUraian(
              `Tambahan Transport Mengajar — ${r.lokasi}`,
              displayName
            ),
            total: r.totalTransport,
          });
        }
        const ttBruto = items.reduce((sum, it) => sum + (Number(it.total) || 0), 0);
        const ttTax = computeKwitansiTaxBreakdown(ttBruto, input.kwitansiTax);
        return renderMaleoTandaTerimaHtml({
          kopSurat: activeKop,
          profile,
          tanggal: tandaTerimaDate,
          kepadaYth: displayName,
          items,
          dibayarkanOleh: tandaTerimaPayer,
          diterimaOleh: displayName,
          dibayarkanOlehSignatureUrl: tandaTerimaPayerSigUrl ?? null,
          diterimaOlehSignatureUrl: fasilSigUrl ?? null,
          catatan: `Lokasi SNT: ${r.lokasi}`,
          pphLabel:
            ttTax.showTaxBreakdown && ttTax.pphAmount > 0
              ? `${ttTax.pphLabel} (${ttTax.pphPct}%)`
              : undefined,
          pphAmount: ttTax.showTaxBreakdown ? ttTax.pphAmount : 0,
        });
      })
    : [];

  const sections: string[] = [];
  if (invoiceSection) sections.push(invoiceSection);
  sections.push(...tandaTerimaPages);
  sections.push(...slipPages);
  sections.push(...kwitansiPages);

  return sections
    .map((sec, idx) => (idx === 0 ? sec : `<div class="page-break">${sec}</div>`))
    .join("\n");
}

export function renderMonthlyFacilitatorHonorPdfHtml(
  input: MonthlyFacilitatorHonorPdfInput
): string {
  const singleRow = input.sheet.rows.length === 1 ? input.sheet.rows[0] : null;
  const docTitle = singleRow
    ? formatBkuPdfTitle({
        uraian: `Honorarium Fasilitator ${singleRow.lokasi} bulan ${input.sheet.monthLabel}`,
        penerima: resolveRecipientDisplay(input.recipientMode, singleRow.nama),
        rabDisplayCode: "A.4",
      })
    : formatBkuMonthlyPdfTitle({
        posName: "Honorarium Fasilitator KKA & Robotika",
        rabDisplayCode: "A.4",
        monthLabel: input.sheet.monthLabel,
      });
  return wrapPrintableHtml(docTitle, buildMonthlyFacilitatorHonorBodyHtml(input));
}

export function renderMultiMonthFacilitatorHonorPdfHtml(
  inputs: MonthlyFacilitatorHonorPdfInput[]
): string {
  const combined = inputs
    .map((inp, idx) =>
      idx === 0
        ? buildMonthlyFacilitatorHonorBodyHtml(inp)
        : `<div class="page-break">${buildMonthlyFacilitatorHonorBodyHtml(inp)}</div>`
    )
    .join("\n");
  return wrapPrintableHtml(
    sanitizePdfFileName(`Honorarium Fasilitator KKA & Robotika (${inputs.length} Bulan) (A.4)`),
    combined
  );
}

export function buildSewaRumahContractPageHtml(
  draft: SewaRumahContractDraft,
  profile: SntReportProfile,
  options?: {
    fasilitators?: SntFasilitatorRecord[];
    includeSignatures?: boolean;
  }
): string {
  const pemilikDisplay = resolveRecipientDisplay(draft.recipientMode, draft.namaPemilik);
  const fasilDisplay = draft.namaFasilitator?.trim()
    ? draft.namaFasilitator.trim()
    : resolveRecipientDisplay(draft.recipientMode, "");
  const fasilSigUrl = resolveDigitalSignatureUrl(fasilDisplay, {
    fasilitators: options?.fasilitators,
    profile,
    includeSignatures: options?.includeSignatures ?? true,
  });
  const totalKontrak = (Number(draft.jumlahBulan) || 0) * (Number(draft.tarifPerBulan) || 0);
  const months =
    draft.daftarBulan && draft.daftarBulan.length > 0
      ? draft.daftarBulan.slice(0, Math.max(1, draft.jumlahBulan))
      : Array.from({ length: Math.max(1, draft.jumlahBulan) }, (_, i) => `Bulan ke-${i + 1}`);

  return `
      ${renderKop(profile.kopSurat, profile)}
      <div class="doc-head">
        <div class="badge">POS RAB B.3b · TEMPLATE 13 BUKTI WAJIB</div>
        <h1>SURAT PERJANJIAN SEWA MENYEWA RUMAH / KOST</h1>
        <p class="subtitle">Nomor: ${esc(draft.nomorKontrak || "................................")}</p>
      </div>

      <p>Pada hari ini, tanggal ${esc(formatDateId(draft.tanggalKontrak))}, kami yang bertanda tangan di bawah ini:</p>
      <table class="meta-table">
        <tr><td class="meta-k"><strong>PIHAK PERTAMA (Pemilik/Pengelola)</strong></td><td>Nama: <strong>${esc(pemilikDisplay)}</strong><br/>NIK: ${esc(draft.nikPemilik || "................................")}<br/>Alamat: ${esc(draft.alamatPemilik || "................................................................")}</td></tr>
        <tr><td class="meta-k"><strong>PIHAK KEDUA (Penyewa / Pelaksana)</strong></td><td>Instansi: <strong>${esc(profile.namaYayasan)}</strong><br/>Diwakili oleh / Fasilitator: ${esc(fasilDisplay)}<br/>Lokasi Penugasan: ${esc(draft.lokasiSnt)}</td></tr>
      </table>

      <p>Kedua belah pihak sepakat mengadakan perjanjian sewa menyewa tempat tinggal (rumah/kost) untuk menunjang pelaksanaan tugas Fasilitator Program KKA &amp; Robotika SNT Tahun 2026 dengan ketentuan sebagai berikut:</p>
      <ol class="clause-list">
        <li><strong>Objek Sewa:</strong> Rumah / kamar kost berlokasi di ${esc(draft.alamatRumahSewa || "................................................................")} (${esc(draft.lokasiSnt)}).</li>
        <li><strong>Jangka Waktu:</strong> Selama <strong>${draft.jumlahBulan} (${draft.jumlahBulan}) bulan</strong>, mulai ${esc(draft.periodeMulai || "September 2026")} (${esc(months.join(", "))}).</li>
        <li><strong>Nilai Sewa &amp; Pembayaran:</strong> Biaya sewa disepakati sebesar <strong>${esc(formatCurrency(draft.tarifPerBulan))} / bulan</strong> (Total: <strong>${esc(formatCurrency(totalKontrak))}</strong> — <em>${esc(totalKontrak > 0 ? terbilangRupiah(totalKontrak) : "-")}</em>), dibayarkan secara bulanan disertai tanda bukti kwitansi resmi.</li>
        <li><strong>Kewajiban &amp; Pemeliharaan:</strong> Pihak Kedua menjaga kebersihan dan ketertiban objek sewa, serta Pihak Pertama menjamin ketersediaan hunian layak selama masa sewa.</li>
      </ol>

      <div class="sign-date">${esc(draft.lokasiSnt || profile.kotaPengesahan)}, ${esc(formatDateId(draft.tanggalKontrak))}</div>
      <table class="sign-table">
        <tr>
          <td style="width:50%">
            <div class="sign-role">PIHAK PERTAMA,<br/>Pemilik / Pengelola Rumah</div>
            <div class="sign-space"><em>(Meterai Rp10.000)</em></div>
            <div class="sign-name">${esc(pemilikDisplay)}</div>
          </td>
          <td style="width:50%">
            <div class="sign-role">PIHAK KEDUA,<br/>${esc(profile.namaYayasan)} / Fasilitator</div>
            ${
              fasilSigUrl
                ? renderSignatureBoxHtml(fasilSigUrl, 54)
                : `<div class="sign-space"></div>`
            }
            <div class="sign-name">${esc(fasilDisplay)}</div>
          </td>
        </tr>
      </table>
  `;
}

function getIndonesianDayName(iso?: string): string {
  if (!iso) return "................";
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return "................";
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const days = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  return days[dt.getUTCDay()] || "................";
}

function formatBastNumberForIndex(baseNo: string, idx: number, total: number): string {
  const clean = (baseNo || "001/BAST/HDD-W2/MTC/XII/2026").trim();
  if (total <= 1) return clean;
  const seqStr = String(idx + 1).padStart(3, "0");
  if (/^\d{1,4}\//.test(clean)) {
    return clean.replace(/^\d{1,4}\//, `${seqStr}/`);
  }
  return `${clean}-${seqStr}`;
}

/**
 * Membangun halaman HTML Berita Acara Serah Terima (BAST) Barang untuk Pos B.7c
 * (Penyimpanan Hardisk Eksternal 1 TB — 6 Unit Wilayah 2).
 * Mendukung 2 mode:
 * - GABUNGAN_PENGADAAN: 1 lembar BAST gabungan 6 unit (Penyedia -> Pelaksana Wilayah 2)
 * - PER_LOKASI_FASIL: 6 lembar BAST distribusi per lokasi SNT (Korwil 2 -> Fasilitator)
 */
export function buildBastHddPagesHtml(
  draft: BastBarangDraft,
  profile: SntReportProfile,
  options?: {
    kopSurat?: KopSuratOption;
    showRabCode?: boolean;
    fasilitators?: SntFasilitatorRecord[];
    includeSignatures?: boolean;
  }
): string[] {
  const activeKop: KopSuratOption = options?.kopSurat || profile.kopSurat || "maleo";
  const showRabCode = options?.showRabCode !== false;
  const sigOpts = {
    fasilitators: options?.fasilitators,
    profile,
    includeSignatures: options?.includeSignatures ?? true,
  };
  const items = draft.items && draft.items.length > 0 ? draft.items : [];
  const hariStr = getIndonesianDayName(draft.tanggalBast);
  const tanggalStr = formatDateId(draft.tanggalBast);

  const renderSinglePage = (params: {
    nomor: string;
    subtitle: string;
    tempat: string;
    pihak1Nama: string;
    pihak1Jabatan: string;
    pihak1Instansi: string;
    pihak2Nama: string;
    pihak2Jabatan: string;
    pihak2Instansi: string;
    mengetahuiNama: string;
    mengetahuiJabatan: string;
    mengetahuiInstansi: string;
    mengetahuiNip?: string;
    mengetahuiTtdUrl?: string;
    pageItems: BastBarangDraft["items"];
    closingScope: string;
  }): string => {
    const totalUnit = params.pageItems.reduce((s, it) => s + (Number(it.volume) || 0), 0);
    const p1Sig = resolveDigitalSignatureUrl(params.pihak1Nama, sigOpts);
    const p2Sig = resolveDigitalSignatureUrl(params.pihak2Nama, sigOpts);
    const rawExplicitMenSig = params.mengetahuiTtdUrl?.trim() || "";
    const explicitMenSig =
      sigOpts.includeSignatures && /^(https?:\/\/|\/|data:image\/)/i.test(rawExplicitMenSig)
        ? rawExplicitMenSig
        : null;
    const menSig = explicitMenSig || resolveDigitalSignatureUrl(params.mengetahuiNama, sigOpts);
    const hasMengetahui = Boolean(params.mengetahuiJabatan?.trim() || params.mengetahuiNama?.trim());

    const rowsHtml = params.pageItems
      .map(
        (it, i) => `
          <tr>
            <td class="ctr">${i + 1}</td>
            <td>
              <strong>${esc(it.namaBarang || "Hardisk Eksternal 1 TB")}</strong>
              ${it.spesifikasi ? `<div style="font-size:9.5px; color:#475569; margin-top:2px;">${esc(it.spesifikasi)}</div>` : ""}
            </td>
            <td>
              <div><strong>${esc(it.lokasi || "-")}</strong></div>
              ${it.penerimaLokasi ? `<div style="font-size:9.5px; color:#334155;">PIC: ${esc(it.penerimaLokasi)}</div>` : ""}
            </td>
            <td class="ctr" style="font-family:Consolas,monospace; font-size:9.5px;">${esc(it.nomorSeri || "-")}</td>
            <td class="ctr"><strong>${Number(it.volume) || 1} ${esc(it.satuan || "unit")}</strong></td>
            <td class="ctr" style="color:#047857; font-weight:700;">${esc(it.kondisi || "Baik & Lengkap")}</td>
            <td>${esc(it.keterangan || "-")}</td>
          </tr>
        `
      )
      .join("");

    return `
      ${renderKop(activeKop, profile)}
      <div class="doc-head">
        ${showRabCode ? `<div class="badge">POS RAB B.7c · BERITA ACARA SERAH TERIMA (BAST)</div>` : ""}
        <h1>BERITA ACARA SERAH TERIMA BARANG</h1>
        <p class="subtitle">Nomor: ${esc(params.nomor)}${params.subtitle ? ` · ${esc(params.subtitle)}` : ""}</p>
      </div>

      <p style="margin:8px 0 10px;">
        Pada hari ini, <strong>${esc(hariStr)}</strong>, tanggal <strong>${esc(tanggalStr)}</strong>, bertempat di <strong>${esc(params.tempat)}</strong>, dalam rangka pelaksanaan <strong>${esc(draft.programLabel)}</strong> (${esc(draft.referensiKontrak)}), kami yang bertanda tangan di bawah ini:
      </p>

      <table class="meta-table" style="margin-bottom:10px;">
        <tr>
          <td class="meta-k"><strong>PIHAK PERTAMA<br/><span style="font-weight:400; color:#475569;">(Yang Menyerahkan)</span></strong></td>
          <td>
            Nama : <strong>${esc(params.pihak1Nama || "................................................")}</strong><br/>
            Jabatan : ${esc(params.pihak1Jabatan || "-")}<br/>
            Instansi / Perusahaan : ${esc(params.pihak1Instansi || "-")}
          </td>
        </tr>
        <tr>
          <td class="meta-k"><strong>PIHAK KEDUA<br/><span style="font-weight:400; color:#475569;">(Yang Menerima)</span></strong></td>
          <td>
            Nama : <strong>${esc(params.pihak2Nama || "................................................")}</strong><br/>
            Jabatan : ${esc(params.pihak2Jabatan || "-")}<br/>
            Instansi / Lokasi : ${esc(params.pihak2Instansi || "-")}
          </td>
        </tr>
      </table>

      <p style="margin:6px 0 8px;">
        Dengan ini menyatakan bahwa <strong>PIHAK PERTAMA</strong> telah menyerahkan kepada <strong>PIHAK KEDUA</strong>, dan <strong>PIHAK KEDUA</strong> telah memeriksa serta menerima dengan baik, lengkap, dan berfungsi normal barang berupa perangkat penyimpanan data dengan rincian sebagai berikut:
      </p>

      <table class="grid">
        <thead>
          <tr>
            <th style="width:28px;">No</th>
            <th>Nama Barang &amp; Spesifikasi</th>
            <th style="width:145px;">Lokasi SNT / PIC</th>
            <th style="width:86px;">No. Seri (S/N)</th>
            <th style="width:54px;">Qty</th>
            <th style="width:76px;">Kondisi</th>
            <th style="width:92px;">Keterangan</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr class="total-row">
            <td colspan="4" class="ctr">TOTAL BARANG DISERAHTERIMAKAN</td>
            <td class="ctr">${totalUnit} unit</td>
            <td colspan="2" class="ctr">Diterima Lengkap &amp; Baik</td>
          </tr>
        </tbody>
      </table>

      ${
        draft.catatanTambahan?.trim()
          ? `<div style="margin-top:8px; padding:7px 10px; background:#f8fafc; border:1px solid #cbd5e1; border-radius:4px; font-size:10px; color:#334155;"><strong>Catatan Pemanfaatan:</strong> ${esc(draft.catatanTambahan.trim())}</div>`
          : ""
      }

      <p style="margin:10px 0 6px;">
        Sejak tanggal penandatanganan Berita Acara Serah Terima ini, perangkat tersebut menjadi tanggung jawab <strong>PIHAK KEDUA</strong> untuk disimpan, dirawat, dan dimanfaatkan guna mendukung dokumentasi serta operasional pembelajaran Koding, Kecerdasan Artifisial, dan Robotika pada ${esc(params.closingScope)}.
      </p>
      <p style="margin:4px 0 12px;">
        Demikian Berita Acara Serah Terima (BAST) ini dibuat dengan sebenarnya dalam rangkap secukupnya untuk dipergunakan sebagai bukti pertanggungjawaban administrasi dan keuangan sebagaimana mestinya.
      </p>

      <div class="sign-date">${esc(params.tempat)}, ${esc(tanggalStr)}</div>
      <table class="sign-table">
        <tr>
          <td style="width:50%;">
            <div class="sign-role">PIHAK PERTAMA,<br/>Yang Menyerahkan</div>
            ${p1Sig ? renderSignatureBoxHtml(p1Sig, 54) : `<div class="sign-space"></div>`}
            <div class="sign-name">${esc(params.pihak1Nama || "................................................")}</div>
            <div style="font-size:10px; color:#475569; margin-top:2px;">${esc(params.pihak1Jabatan || "")}</div>
            <div style="font-size:9.5px; color:#64748b;">${esc(params.pihak1Instansi || "")}</div>
          </td>
          <td style="width:50%;">
            <div class="sign-role">PIHAK KEDUA,<br/>Yang Menerima</div>
            ${p2Sig ? renderSignatureBoxHtml(p2Sig, 54) : `<div class="sign-space"></div>`}
            <div class="sign-name">${esc(params.pihak2Nama || "................................................")}</div>
            <div style="font-size:10px; color:#475569; margin-top:2px;">${esc(params.pihak2Jabatan || "")}</div>
            <div style="font-size:9.5px; color:#64748b;">${esc(params.pihak2Instansi || "")}</div>
          </td>
        </tr>
      </table>

      ${
        hasMengetahui
          ? `<table class="sign-table" style="margin-top:12px;">
              <tr>
                <td style="width:100%; text-align:center;">
                  <div class="sign-role">Mengetahui,<br/>${esc(params.mengetahuiJabatan || "Ketua Tim Pelaksana")}</div>
                  ${menSig ? renderSignatureBoxHtml(menSig, 54) : `<div class="sign-space"></div>`}
                  <div class="sign-name">${esc(params.mengetahuiNama || "................................................")}</div>
                  ${params.mengetahuiNip?.trim() ? `<div style="font-size:9.5px; color:#334155; margin-top:2px;">NIP. ${esc(params.mengetahuiNip.trim())}</div>` : ""}
                  ${params.mengetahuiInstansi ? `<div style="font-size:9.5px; color:#64748b; margin-top:2px;">${esc(params.mengetahuiInstansi)}</div>` : ""}
                </td>
              </tr>
            </table>`
          : ""
      }
    `;
  };

  if (draft.bastMode === "PER_LOKASI_FASIL" && items.length > 0) {
    return items.map((it, idx) => {
      const namaSekolah = it.namaSekolah?.trim() || "";
      const kepsekNip = it.kepalaSekolahNip?.trim() || "";
      return renderSinglePage({
        nomor: formatBastNumberForIndex(draft.nomorBast, idx, items.length),
        subtitle: `Distribusi ${it.lokasi || `Lokasi ${idx + 1}`}`,
        tempat: it.lokasi || draft.tempatBast || profile.kotaPengesahan || "Jakarta",
        pihak1Nama: draft.pihakKeduaNama || "Jully Tjindrawan, MBA",
        pihak1Jabatan: draft.pihakKeduaJabatan || "Koordinator Wilayah 2",
        pihak1Instansi: draft.pihakKeduaInstansi || "Yayasan Maleo Talenta Cendekia",
        pihak2Nama: it.penerimaLokasi?.trim() || "................................................",
        pihak2Jabatan: "Fasilitator KKA & Robotika",
        pihak2Instansi: namaSekolah || `SNT ${it.lokasi || "Wilayah 2"}`,
        mengetahuiNama: it.kepalaSekolahNama?.trim() || "",
        mengetahuiJabatan: namaSekolah
          ? `Kepala ${namaSekolah}`
          : "Kepala Sekolah / Penanggung Jawab Satuan Pendidikan",
        mengetahuiNip: kepsekNip,
        mengetahuiInstansi: kepsekNip ? "" : it.lokasi || "",
        mengetahuiTtdUrl: it.kepalaSekolahTtdUrl?.trim() || "",
        pageItems: [it],
        closingScope: `lokasi ${namaSekolah || `SNT ${it.lokasi || "Wilayah 2"}`}`,
      });
    });
  }

  return [
    renderSinglePage({
      nomor: draft.nomorBast || "001/BAST/HDD-W2/MTC/XII/2026",
      subtitle: "Pengadaan Penyimpanan Hardisk Eksternal 1 TB (6 Lokasi SNT Wilayah 2)",
      tempat: draft.tempatBast || profile.kotaPengesahan || "Jakarta",
      pihak1Nama: draft.pihakPertamaNama,
      pihak1Jabatan: draft.pihakPertamaJabatan,
      pihak1Instansi: draft.pihakPertamaInstansi,
      pihak2Nama: draft.pihakKeduaNama,
      pihak2Jabatan: draft.pihakKeduaJabatan,
      pihak2Instansi: draft.pihakKeduaInstansi,
      mengetahuiNama: draft.mengetahuiNama,
      mengetahuiJabatan: draft.mengetahuiJabatan,
      mengetahuiInstansi: draft.mengetahuiInstansi,
      pageItems: items,
      closingScope: "Program SNT Wilayah 2 (6 Lokasi)",
    }),
  ];
}

export function renderBastHddPdfHtml(input: {
  draft: BastBarangDraft;
  profile: SntReportProfile;
  kopSurat?: KopSuratOption;
  showRabCode?: boolean;
  fasilitators?: SntFasilitatorRecord[];
  includeSignatures?: boolean;
}): string {
  const pages = buildBastHddPagesHtml(input.draft, input.profile, {
    kopSurat: input.kopSurat,
    showRabCode: input.showRabCode,
    fasilitators: input.fasilitators,
    includeSignatures: input.includeSignatures,
  });
  const combined = pages
    .map((p, idx) => (idx === 0 ? p : `<div class="page-break">${p}</div>`))
    .join("\n");
  const titleSuffix =
    input.draft.bastMode === "PER_LOKASI_FASIL"
      ? "Per Lokasi SNT (6 Lembar)"
      : "Gabungan Pengadaan (6 Unit)";
  return wrapPrintableHtml(
    sanitizePdfFileName(`Penyimpanan Hardisk Eksternal 1 TB - ${titleSuffix} (B.7c)`),
    combined
  );
}

export function renderSewaRumahPdfHtml(input: {
  draft: SewaRumahContractDraft;
  profile: SntReportProfile;
  includeMonthlyKwitansi: boolean;
  fasilitators?: SntFasilitatorRecord[];
  includeSignatures?: boolean;
}): string {
  const { draft, profile, includeMonthlyKwitansi, fasilitators } = input;
  const includeSignatures = input.includeSignatures ?? true;
  const sigOpts = { fasilitators, profile, includeSignatures };
  const sudahTerimaDari =
    profile.kopSurat === "maleo" ? "Yayasan Maleo Talenta Cendekia" : profile.namaYayasan;
  const pemilikDisplay = resolveRecipientDisplay(draft.recipientMode, draft.namaPemilik);
  const fasilDisplay = draft.namaFasilitator?.trim()
    ? draft.namaFasilitator.trim()
    : resolveRecipientDisplay(draft.recipientMode, "");
  const pemilikSigUrl = resolveDigitalSignatureUrl(pemilikDisplay, sigOpts);
  const ketuaSigUrl = resolveDigitalSignatureUrl(
    profile.ketuaYayasanMaleo || "Mutiara Hikma Mahendradatta, BBA., MBA.",
    sigOpts
  );

  const months =
    draft.daftarBulan && draft.daftarBulan.length > 0
      ? draft.daftarBulan.slice(0, Math.max(1, draft.jumlahBulan))
      : Array.from({ length: Math.max(1, draft.jumlahBulan) }, (_, i) => `Bulan ke-${i + 1}`);

  const monthlySlips = includeMonthlyKwitansi
    ? months
        .map(
          (bulanLabel, idx) => `
        <div class="page-break">
          ${renderKwitansiSlipHtml({
            kopSurat: profile.kopSurat,
            profile,
            noKwitansi: formatKwitansiNumber(
              draft.tanggalKontrak || "2026-09-30",
              DEFAULT_KWITANSI_BOOKING_RANGE.start + idx
            ),
            sudahTerimaDari,
            amount: draft.tarifPerBulan,
            untukPembayaran: formatBkuAlignedUraian(
              `Pembayaran Bantuan Sewa Rumah/Kost Fasilitator SNT (${draft.lokasiSnt}) — Periode ${bulanLabel}`,
              draft.namaPemilik?.trim() || draft.namaFasilitator?.trim() || ""
            ),
            subLabel: `Alamat Sewa: ${draft.alamatRumahSewa || "................................"} · Penghuni: ${fasilDisplay}`,
            kota: draft.lokasiSnt || profile.kotaPengesahan || "Jakarta",
            tanggal: "",
            penerimaDisplay: pemilikDisplay,
            penerimaRole: "Pemilik / Pengelola Rumah (Penerima),",
            dibuatOleh: pemilikDisplay,
            dibuatOlehSignatureUrl: pemilikSigUrl,
            disetujuiOlehSignatureUrl: ketuaSigUrl,
            penerimaSignatureUrl: pemilikSigUrl,
          })}
        </div>`
        )
        .join("")
    : "";

  const contractPageHtml = buildSewaRumahContractPageHtml(draft, profile, {
    fasilitators,
    includeSignatures,
  });

  return wrapPrintableHtml(
    `Kontrak Sewa & Kwitansi Bulanan — ${draft.lokasiSnt}`,
    `
      ${contractPageHtml}
      ${monthlySlips}
    `
  );
}

function buildGenericEvidencePages(
  type: EvidenceDocType,
  draft: GenericEvidenceDraft,
  profile: SntReportProfile,
  includeKwitansiSlips: boolean,
  fasilitators?: SntFasilitatorRecord[],
  slipRangeStart?: number
): string[] {
  const activeKop: KopSuratOption = draft.kopSurat || profile.kopSurat;
  const theme = resolveBrandKopTheme(activeKop, profile);
  const showRabCode = draft.showRabCode ?? true;
  const rabLabel = draft.rabCodeLabel || draft.rabCode.toUpperCase();
  const includeInvoice = Boolean(draft.includeInvoice);
  const includeDaftar = draft.includeDaftarTandaTerima ?? !includeInvoice;
  const includePph = Boolean(draft.includePphColumn);
  const pphPct = Number(draft.pphPct) || 0;
  const kwtPpnPct =
    draft.kwitansiPpnPct ??
    (draft.kwitansiTaxMode === "WITH_TAX" ? Number(draft.ppnPct) || 0 : 0);
  const kwtPpnBasis: KwitansiPpnBasis = draft.kwitansiPpnBasis || "EXCLUSIVE";
  const kwtPphType: KwitansiPphType = draft.kwitansiPphType || "NONE";
  const kwtPphPct = kwtPphType !== "NONE" ? Number(draft.kwitansiPphPct) || 0 : 0;
  const kwtTaxMode: KwitansiTaxMode =
    draft.kwitansiTaxMode ||
    (kwtPpnPct > 0 || (kwtPphType !== "NONE" && kwtPphPct > 0) ? "WITH_TAX" : "NON_TAX");

  const computeEffectivePph = (bruto: number): { amount: number; pct: number; label: string } => {
    if (includePph && pphPct > 0) {
      return {
        amount: Math.round((bruto * pphPct) / 100),
        pct: pphPct,
        label: `PPh (${pphPct}%)`,
      };
    }
    if (kwtTaxMode === "WITH_TAX" && kwtPphType !== "NONE" && kwtPphPct > 0) {
      const bd = computeKwitansiTaxBreakdown(bruto, {
        taxMode: kwtTaxMode,
        ppnPct: kwtPpnPct,
        ppnBasis: kwtPpnBasis,
        pphType: kwtPphType,
        pphPct: kwtPphPct,
      });
      if (bd.pphAmount > 0) {
        return {
          amount: bd.pphAmount,
          pct: bd.pphPct,
          label:
            kwtPpnBasis === "INCLUSIVE" && kwtPpnPct > 0
              ? `${bd.pphLabel} (${bd.pphPct}% × DPP)`
              : `${bd.pphLabel} (${bd.pphPct}%)`,
        };
      }
    }
    return { amount: 0, pct: 0, label: "-" };
  };

  const includeSignatures = draft.includeSignatures ?? true;
  const sigOpts = { fasilitators, profile, includeSignatures };
  const ketuaYayasanName =
    profile.ketuaYayasanMaleo?.trim() || "Mutiara Hikma Mahendradatta, BBA., MBA.";
  const ketuaSignatureUrl = resolveDigitalSignatureUrl(ketuaYayasanName, sigOpts);

  const totalNominal = draft.items.reduce((s, it) => s + (Number(it.nominal) || 0), 0);
  const totalPph = includePph ? Math.round((totalNominal * pphPct) / 100) : 0;
  const totalNeto = totalNominal - totalPph;
  const isBillHotel = type === "KORWIL_PENGINAPAN";

  const pages: string[] = [];

  // 1. Halaman INVOICE Resmi (opsional — sesuai format Maleo, LPD & Robotic Explorer)
  if (includeInvoice) {
    const roboticPkgKey =
      draft.useRoboticPackageInvoice === true ||
      (activeKop === "robotic" && draft.useRoboticPackageInvoice !== false)
        ? getRoboticPackageKeyForRabCode(draft.rabCode)
        : null;

    if (roboticPkgKey) {
      const preset = RE_PACKAGE_INVOICE_PRESETS[roboticPkgKey];
      const rawInvNo = (draft.invoiceNo || "").trim();
      const isLegacyB4InvNo =
        roboticPkgKey === "B4_PELATIHAN" && rawInvNo === "INV/RE/2026/XII/001";
      const normalizedInvNo =
        rawInvNo && !rawInvNo.includes("/SNT-W2") && !isLegacyB4InvNo
          ? rawInvNo
          : preset.defaultNoInvoice;
      const pkgTanggal =
        draft.roboticInvoiceDate?.trim() ||
        (roboticPkgKey === "B4_PELATIHAN" || roboticPkgKey === "A2_MODUL"
          ? preset.defaultTanggal
          : draft.tanggalDokumen || preset.defaultTanggal);
      pages.push(
        renderModernInvoiceHtml(
          buildRoboticPackageInvoiceInput(roboticPkgKey, {
            profile,
            noInvoice: normalizedInvNo,
            tanggal: pkgTanggal,
            jatuhTempo: draft.jatuhTempo || preset.defaultJatuhTempo,
            ditagihkanKepada:
              draft.ditagihkanKepada || draft.sudahTerimaDari || "Yayasan Maleo Talenta Cendekia",
            alamatTagihan: draft.alamatTagihan,
            program:
              draft.programLabel && !draft.programLabel.includes("Koordinator Wilayah")
                ? draft.programLabel
                : preset.program,
            ppnPct: Number(draft.ppnPct) || 0,
            pphLabel: preset.pphLabel,
            pphPct: preset.pphPct,
            pphAmount: preset.pphAmount,
            bankName: draft.bankName || "BCA",
            bankAccount:
              draft.bankAccount && draft.bankAccount !== "7040680009"
                ? draft.bankAccount
                : "704 082 7000",
            bankHolder:
              draft.bankHolder && draft.bankHolder !== "Jully Tjindrawan"
                ? draft.bankHolder
                : "PT Jully Tjindrawan Robotik",
            catatan: draft.catatanInvoice,
            kota: profile.kotaPengesahan || "Jakarta",
            signerName: draft.signerName || theme.defaultSignerName,
            signerTitle:
              draft.signerTitle && draft.signerTitle !== "Direktur"
                ? draft.signerTitle
                : theme.defaultSignerTitle,
            includeApprovalBlock: true,
            disiapkanOleh:
              draft.slipDisiapkanOleh || profile.bagianAdministrasi || DEFAULT_SLIP_ADMIN_NAME,
            disetujuiOleh: ketuaYayasanName,
            includeSignatures,
          })
        )
      );
    } else {
      const invSignerName = draft.signerName || theme.defaultSignerName;
      const invDisiapkanName =
        draft.slipDisiapkanOleh || profile.bagianAdministrasi || DEFAULT_SLIP_ADMIN_NAME;
      const invReSig =
        !includeSignatures
          ? null
          : activeKop === "robotic" &&
              (invSignerName.toLowerCase().includes("jully") ||
                invSignerName.toLowerCase().includes("robotic"))
            ? DEFAULT_TTD_STEMPEL_RE_URL
            : resolveDigitalSignatureUrl(invSignerName, sigOpts) ?? null;
      pages.push(
        renderModernInvoiceHtml({
          kopSurat: activeKop,
          profile,
          noInvoice:
            draft.invoiceNo ||
            `INV/${activeKop === "lpd" ? "LPD" : activeKop === "robotic" ? "RE" : "MTC"}/SNT-W2/001/XI/2026`,
          tanggal: draft.tanggalDokumen,
          jatuhTempo: draft.jatuhTempo,
          ditagihkanKepada: draft.ditagihkanKepada || draft.sudahTerimaDari || "Yayasan Maleo Talenta Cendekia",
          alamatTagihan: draft.alamatTagihan,
          upTagihan: draft.upTagihan,
          program:
            draft.programLabel ||
            (activeKop === "robotic"
              ? "SNT Wilayah 2 (KKA & Robotika)"
              : "Sekolah Nasional Terintegrasi (SNT) 2026 — Koordinator Wilayah 2"),
          rabCode: rabLabel,
          showRabCode,
          items: draft.items.map((it) => ({
            uraian: it.uraian,
            qty: Number(it.volume) || 1,
            satuan: it.satuan || "paket",
            hargaSatuan: Number(it.hargaSatuan) || 0,
            jumlah: Number(it.nominal) || 0,
          })),
          ppnPct: Number(draft.ppnPct) || 0,
          bankName: draft.bankName,
          bankAccount: draft.bankAccount,
          bankHolder: draft.bankHolder,
          catatan:
            draft.catatanInvoice ||
            draft.catatan ||
            (activeKop === "robotic"
              ? "Mohon cantumkan nomor invoice pada keterangan transfer."
              : "Mohon cantumkan No. Invoice pada berita transfer."),
          kota: profile.kotaPengesahan || "Jakarta",
          dibuatOlehSignatureUrl: resolveDigitalSignatureUrl(profile.bagianAdministrasi, sigOpts) ?? null,
          includeApprovalBlock: activeKop === "robotic",
          disiapkanOleh: invDisiapkanName,
          disiapkanOlehSignatureUrl: resolveDigitalSignatureUrl(invDisiapkanName, sigOpts) ?? null,
          disetujuiOleh: ketuaYayasanName,
          disetujuiOlehSignatureUrl: ketuaSignatureUrl ?? null,
          signerName: invSignerName,
          signerSignatureUrl: invReSig,
          signerTitle:
            activeKop === "robotic"
              ? draft.signerTitle && draft.signerTitle !== "Direktur"
                ? draft.signerTitle
                : theme.defaultSignerTitle
              : "Direktur",
        })
      );
    }
  }

  // 2. Halaman DAFTAR TANDA TERIMA (Kop Maleo pakai Format Tanda Terima resmi Maleo; LPD/RE pakai modern PPh/tabel)
  const tandaTerimaPayer =
    draft.tandaTerimaDibayarkanOleh?.trim() ||
    DEFAULT_ROBOTIC_PREPARER_LABEL;
  const tandaTerimaPayerSigUrl = resolveDigitalSignatureUrl(tandaTerimaPayer, sigOpts);
  const normalizedDraftRabCode = (draft.rabCode || "")
    .trim()
    .toLowerCase()
    .replace(/^[ab]\.?/, "");
  const isPerjadinKorwilPos = ["2a", "2b", "2c"].includes(normalizedDraftRabCode);
  const isPindahFasilPos = normalizedDraftRabCode === "3a";
  const isLocationGroupedTravelPos = isPerjadinKorwilPos || isPindahFasilPos;
  const isAtkPos = normalizedDraftRabCode === "7a";
  const isSewaRumahPosGlobal = normalizedDraftRabCode === "3b";
  const isKompetisiFasilPos = ["6a", "6b"].includes(normalizedDraftRabCode);
  let atkInvoicesPairedInline = false;

  const renderStandaloneInvoiceAttachmentPages = (
    urls: string[],
    meta: { lokasi: string; uraian: string }
  ): string[] => {
    const out: string[] = [];
    const cleanUrls = resolvePrintableReceiptUrls(urls);
    cleanUrls.forEach((cleanUrl, idx) => {
      const isPdf = isPdfReceiptUrl(cleanUrl);
      if (isPdf) {
        out.push(`
          <div class="receipt-att-page receipt-att-standalone">
            <div class="pdf-receipt-host" data-pdf-url="${esc(cleanUrl)}" data-att-index="${idx + 1}" data-standalone-invoice="true">
              <div class="pdf-receipt-loading">Memuat Invoice ATK (${esc(meta.lokasi)})...</div>
              <div class="pdf-receipt-fallback">
                <a href="${esc(cleanUrl)}" target="_blank" rel="noopener noreferrer">Buka / Unduh Invoice PDF Asli</a>
              </div>
            </div>
          </div>
        `);
      } else {
        out.push(`
          <div class="receipt-att-page receipt-att-standalone">
            <div class="receipt-img-wrap">
              <img src="${esc(cleanUrl)}" alt="Invoice ATK ${esc(meta.lokasi || meta.uraian)}" class="receipt-img receipt-img-invoice" />
            </div>
          </div>
        `);
      }
    });
    return out;
  };

  const groupItemsByFacilitator = (items: GenericEvidenceDraft["items"]) => {
    const map = new Map<
      string,
      { penerima: string; lokasi: string; items: GenericEvidenceDraft["items"] }
    >();
    items.forEach((it, idx) => {
      let penerimaName = (it.penerima || "").trim();
      if (!penerimaName && fasilitators && fasilitators.length > 0) {
        const hay = `${it.uraian || ""} ${it.catatan || ""}`.toLowerCase();
        const byName = fasilitators.find((f) => {
          const base = f.namaLengkap.split(",")[0].trim().toLowerCase();
          return base.length >= 4 && hay.includes(base);
        });
        if (byName) penerimaName = byName.namaLengkap;
      }
      const locLabel = (it.lokasi || "").trim();
      const key = penerimaName
        ? `fasil:${penerimaName.toLowerCase()}`
        : locLabel
          ? `loc:${locLabel.toLowerCase()}`
          : `row:${idx}`;
      const existing = map.get(key);
      if (existing) {
        existing.items.push(it);
        if (!existing.lokasi && locLabel) existing.lokasi = locLabel;
      } else {
        map.set(key, {
          penerima: penerimaName,
          lokasi: locLabel,
          items: [it],
        });
      }
    });
    return Array.from(map.values());
  };

  const multiSewaFasilGroups =
    isSewaRumahPosGlobal && draft.items.length > 0 ? groupItemsByFacilitator(draft.items) : [];
  const shouldSplitByFacilitator =
    isKompetisiFasilPos ||
    (isSewaRumahPosGlobal && multiSewaFasilGroups.length > 1);
  const willEmitKwitansiEarly =
    draft.includeSlipGaji !== undefined || draft.includeKwitansi !== undefined
      ? Boolean(draft.includeKwitansi)
      : includeKwitansiSlips && !isSlipHonorariumRabCode(draft.rabCode, draft.judulDokumen);

  const renderLocationGroupTandaTerima = (
    group: ReturnType<typeof groupEvidenceItemsBySntLocation>[number],
    recDisplay: string
  ) => {
    const groupTanggal = group.latestDate || draft.tanggalDokumen;
    const groupRecSigUrl = resolveDigitalSignatureUrl(recDisplay, sigOpts);
    const groupCatatan = draft.catatan
      ? `Lokasi SNT: ${group.locationLabel} · ${draft.catatan}`
      : `Lokasi SNT: ${group.locationLabel}`;
    const groupBruto = group.totalNominal;
    const groupPph = computeEffectivePph(groupBruto);
    return renderMaleoTandaTerimaHtml({
      kopSurat: activeKop,
      profile,
      tanggal: groupTanggal,
      kepadaYth: recDisplay,
      items: isPindahFasilPos
        ? [
            {
              deskripsi: formatBkuAlignedUraian(
                buildSntLocationGroupTitle("3a", group.locationLabel),
                recDisplay
              ),
              total: group.totalNominal,
            },
          ]
        : group.items.map((it) => {
            const cleanUraian = String(it.uraian || "")
              .replace(/\s*\(\s*3\s*hari\s*[×x]\s*2\s*kunj(?:ungan)?\s*[×x]\s*Rp\s*400\.000\s*\)/gi, "")
              .trim();
            const itemLoc = (it.lokasi || group.locationLabel || "").trim();
            const hasLocAlready =
              Boolean(itemLoc) &&
              cleanUraian.toLowerCase().includes(itemLoc.toLowerCase());
            const baseDesc = `${cleanUraian}${itemLoc && !hasLocAlready ? ` (${itemLoc})` : ""}`;
            return {
              deskripsi: formatBkuAlignedUraian(baseDesc, it.penerima || recDisplay),
              total: Number(it.nominal) || 0,
            };
          }),
      dibayarkanOleh: tandaTerimaPayer,
      diterimaOleh: recDisplay,
      dibayarkanOlehSignatureUrl: tandaTerimaPayerSigUrl,
      diterimaOlehSignatureUrl: groupRecSigUrl,
      catatan: groupCatatan,
      pphLabel: groupPph.amount > 0 ? groupPph.label : undefined,
      pphAmount: groupPph.amount,
    });
  };

  if (includeDaftar && activeKop === "maleo" && !includePph) {
    const firstRecipient =
      draft.tandaTerimaPenerima !== undefined
        ? resolveRecipientDisplay("MANUAL", draft.tandaTerimaPenerima)
        : resolveRecipientDisplay(
            draft.recipientMode,
            draft.items[0]?.penerima || draft.slipNamaPenerima || draft.ditagihkanKepada || ""
          );
    const firstRecipientSigUrl = resolveDigitalSignatureUrl(firstRecipient, sigOpts);

    if (shouldSplitByFacilitator && draft.items.length > 0) {
      // Pos B.6a/B.6b & B.3b multi-fasilitator: dicetak terpisah per fasilitator
      const fasilGroups = groupItemsByFacilitator(draft.items);
      const willPairWithKwitansi =
        isKompetisiFasilPos &&
        willEmitKwitansiEarly &&
        !(includeInvoice && !includeDaftar);

      if (!willPairWithKwitansi) {
        for (const group of fasilGroups) {
          const groupDates = group.items
            .map((it) => (it.tanggal || "").trim())
            .filter((d) => /^\d{4}-\d{2}-\d{2}/.test(d))
            .sort();
          const groupTanggal =
            groupDates.length > 0 ? groupDates[groupDates.length - 1] : draft.tanggalDokumen;
          const groupRec =
            fasilGroups.length === 1 && draft.tandaTerimaPenerima !== undefined
              ? resolveRecipientDisplay("MANUAL", draft.tandaTerimaPenerima)
              : resolveRecipientDisplay(
                  draft.recipientMode,
                  group.penerima || (fasilGroups.length === 1 ? draft.tandaTerimaPenerima : "") || ""
                );
          const groupRecSigUrl = resolveDigitalSignatureUrl(groupRec, sigOpts);
          const groupCatatan = group.lokasi
            ? draft.catatan
              ? `Lokasi SNT: ${group.lokasi} · ${draft.catatan}`
              : `Lokasi SNT: ${group.lokasi}`
            : draft.catatan;

          const groupBruto = group.items.reduce((s, it) => s + (Number(it.nominal) || 0), 0);
          const groupPph = computeEffectivePph(groupBruto);
          pages.push(
            renderMaleoTandaTerimaHtml({
              kopSurat: activeKop,
              profile,
              tanggal: groupTanggal,
              kepadaYth: groupRec,
              items: group.items.map((it) => {
                const uraianStr = String(it.uraian || "").trim();
                const hasLocAlready =
                  Boolean(it.lokasi) &&
                  uraianStr.toLowerCase().includes(String(it.lokasi || "").trim().toLowerCase());
                const baseDesc = `${uraianStr}${it.lokasi && !hasLocAlready ? ` (${it.lokasi})` : ""}`;
                return {
                  deskripsi: formatBkuAlignedUraian(baseDesc, it.penerima || groupRec),
                  total: Number(it.nominal) || 0,
                };
              }),
              dibayarkanOleh: tandaTerimaPayer,
              diterimaOleh: groupRec,
              dibayarkanOlehSignatureUrl: tandaTerimaPayerSigUrl,
              diterimaOlehSignatureUrl: groupRecSigUrl,
              catatan: groupCatatan,
              pphLabel: groupPph.amount > 0 ? groupPph.label : undefined,
              pphAmount: groupPph.amount,
            })
          );
        }
      }
    } else if (isLocationGroupedTravelPos && draft.items.length > 0) {
      // Pos B.3a (Transport Pindah Fasilitator) & Perjalanan Dinas Korwil (B.2a/2b/2c):
      // dikelompokkan berdasarkan Lokasi SNT sesuai pelaporan BKU.
      const willPairLocationWithKwitansi =
        willEmitKwitansiEarly && !(includeInvoice && !includeDaftar);
      if (!willPairLocationWithKwitansi) {
        const sntGroups = isPerjadinKorwilPos
        ? groupPerjadinItemsByExecutionDate(draft.items)
        : groupEvidenceItemsBySntLocation(draft.items);
        for (const group of sntGroups) {
          const groupRecRaw = resolveSntLocationGroupRecipient({
            rabCode: draft.rabCode,
            group,
            fasilitators,
            fallbackName: isPindahFasilPos
              ? sntGroups.length === 1
                ? draft.tandaTerimaPenerima
                : ""
              : draft.signerName || draft.slipNamaPenerima || "",
          });
          const groupRec =
            (isPerjadinKorwilPos || sntGroups.length === 1) &&
            draft.tandaTerimaPenerima !== undefined
              ? resolveRecipientDisplay("MANUAL", draft.tandaTerimaPenerima)
              : resolveRecipientDisplay(draft.recipientMode, groupRecRaw);
          pages.push(renderLocationGroupTandaTerima(group, groupRec));
        }
      }
    } else if (isAtkPos && draft.items.length > 0) {
      // Pos B.7a (ATK): pasangkan Tanda Terima per Lokasi SNT langsung dengan Invoice PDF tersendiri
      // agar bisa dicetak menjadi 1 file utuh per lokasi atau seluruh 6 lokasi.
      const sntGroups = groupEvidenceItemsBySntLocation(draft.items);
      for (const group of sntGroups) {
        const groupRecRaw = resolveSntLocationGroupRecipient({
          rabCode: "3a",
          group,
          fasilitators,
          fallbackName:
            sntGroups.length === 1 && draft.tandaTerimaPenerima !== undefined
              ? draft.tandaTerimaPenerima
              : group.items[0]?.penerima || "",
        });
        const groupRec =
          sntGroups.length === 1 && draft.tandaTerimaPenerima !== undefined
            ? resolveRecipientDisplay("MANUAL", draft.tandaTerimaPenerima)
            : resolveRecipientDisplay(draft.recipientMode, groupRecRaw);
        pages.push(renderLocationGroupTandaTerima(group, groupRec));
        if (draft.includeReceiptAttachments && group.receiptUrls.length > 0) {
          pages.push(
            ...renderStandaloneInvoiceAttachmentPages(group.receiptUrls, {
              lokasi: group.locationLabel,
              uraian: group.items[0]?.uraian || "Invoice ATK",
            })
          );
          atkInvoicesPairedInline = true;
        }
      }
    } else {
      const ttBruto = draft.items.reduce((s, it) => s + (Number(it.nominal) || 0), 0);
      const ttPph = computeEffectivePph(ttBruto);
      pages.push(
        renderMaleoTandaTerimaHtml({
          kopSurat: activeKop,
          profile,
          tanggal: draft.tanggalDokumen,
          kepadaYth: firstRecipient,
          items: draft.items.map((it) => {
            const uraianStr = String(it.uraian || "").trim();
            const hasLocAlready =
              Boolean(it.lokasi) &&
              uraianStr.toLowerCase().includes(String(it.lokasi || "").trim().toLowerCase());
            const baseDesc = `${uraianStr}${it.lokasi && !hasLocAlready ? ` (${it.lokasi})` : ""}`;
            return {
              deskripsi: formatBkuAlignedUraian(baseDesc, it.penerima || firstRecipient),
              total: Number(it.nominal) || 0,
            };
          }),
          dibayarkanOleh: tandaTerimaPayer,
          diterimaOleh: firstRecipient,
          dibayarkanOlehSignatureUrl: tandaTerimaPayerSigUrl,
          diterimaOlehSignatureUrl: firstRecipientSigUrl,
          catatan: draft.catatan,
          pphLabel: ttPph.amount > 0 ? ttPph.label : undefined,
          pphAmount: ttPph.amount,
        })
      );
    }
  } else if (includeDaftar) {
    const headBg = `background:${theme.primaryColor}; color:#fff;`;
    const rowsHtml = draft.items
      .map((it, idx) => {
        const recDisplay = resolveRecipientDisplay(
          draft.recipientMode,
          it.penerima || draft.tandaTerimaPenerima
        );
        const bruto = Number(it.nominal) || 0;
        const pphRow = includePph ? Math.round((bruto * pphPct) / 100) : 0;
        const netoRow = bruto - pphRow;
        const ttdZigZag =
          idx % 2 === 0
            ? `<div style="text-align:left;">${idx + 1}.</div>`
            : `<div style="text-align:right;">${idx + 1}.</div>`;

        if (includePph) {
          return `
            <tr>
              <td class="ctr">${idx + 1}</td>
              <td style="color:#1e3a8a; font-weight:600;">${esc(recDisplay)}</td>
              <td style="color:#1e3a8a;">${esc(it.lokasi || "-")}</td>
              <td class="ctr" style="color:#1e3a8a;">${it.volume}</td>
              <td class="ctr" style="color:#1e3a8a;">${esc(it.satuan)}</td>
              <td class="num" style="color:#1e3a8a;">${esc(formatCurrency(it.hargaSatuan))}</td>
              <td class="num">${esc(formatCurrency(bruto))}</td>
              <td class="ctr" style="color:#1e3a8a;">${pphPct}%</td>
              <td class="num">${pphRow > 0 ? esc(formatCurrency(pphRow)) : "-"}</td>
              <td class="num"><strong>${esc(formatCurrency(netoRow))}</strong></td>
              <td class="ttd-cell">${ttdZigZag}</td>
            </tr>`;
        }

        return `
          <tr>
            <td class="ctr">${idx + 1}</td>
            <td>${esc(formatDateId(it.tanggal))}</td>
            <td>${esc(it.lokasi || "-")}</td>
            <td>${esc(formatBkuAlignedUraian(it.uraian, recDisplay))}</td>
            <td>${esc(recDisplay)}</td>
            <td class="ctr">${it.volume} ${esc(it.satuan)}</td>
            <td class="num">${esc(formatCurrency(it.hargaSatuan))}</td>
            <td class="num"><strong>${esc(formatCurrency(bruto))}</strong></td>
            <td class="ttd-cell">${ttdZigZag}</td>
          </tr>`;
      })
      .join("");

    const daftarHtml = `
      ${renderKop(activeKop, profile)}
      <div class="doc-head">
        <h1 style="color:${theme.primaryColor};">${esc(includePph ? "DAFTAR TANDA TERIMA HONORARIUM" : draft.judulDokumen)}</h1>
      </div>

      <table style="width:100%; border-collapse:collapse; font-size:11px; margin-bottom:10px;">
        <tr>
          <td style="width:110px; border:none; padding:2px 0; font-weight:700;">Kegiatan</td>
          <td style="border:none; padding:2px 0; color:#1e3a8a;">${esc(draft.judulDokumen)}</td>
        </tr>
        ${
          showRabCode
            ? `<tr>
                <td style="border:none; padding:2px 0; font-weight:700;">Kode RAB</td>
                <td style="border:none; padding:2px 0; color:#1e3a8a; font-weight:600;">${esc(rabLabel)}</td>
              </tr>`
            : ""
        }
        <tr>
          <td style="border:none; padding:2px 0; font-weight:700;">Periode</td>
          <td style="border:none; padding:2px 0; color:#1e3a8a;">${esc(draft.periodeLabel)}</td>
        </tr>
      </table>

      ${
        isBillHotel
          ? `<p class="note-box"><strong>Keterangan Bill / Rincian Penginapan:</strong> Dokumen ini digunakan sebagai rincian bill &amp; bukti pertanggungjawaban biaya penginapan Perjalanan Dinas Koordinator Wilayah 2.</p>`
          : ""
      }

      <table class="data-table">
        <thead>
          ${
            includePph
              ? `<tr style="${headBg}">
                  <th class="ctr" style="width:26px; ${headBg}">No</th>
                  <th style="${headBg}">Nama</th>
                  <th style="${headBg}">Jabatan / Lokasi SNT</th>
                  <th class="ctr" style="${headBg}">Volume</th>
                  <th class="ctr" style="${headBg}">Satuan</th>
                  <th class="num" style="${headBg}">Tarif</th>
                  <th class="num" style="${headBg}">Bruto</th>
                  <th class="ctr" style="${headBg}">PPh %</th>
                  <th class="num" style="${headBg}">PPh</th>
                  <th class="num" style="${headBg}">Diterima (Neto)</th>
                  <th class="ctr" style="width:95px; ${headBg}">Tanda Tangan</th>
                </tr>`
              : `<tr style="${headBg}">
                  <th class="ctr" style="width:28px; ${headBg}">No</th>
                  <th style="${headBg}">Tanggal</th>
                  <th style="${headBg}">Lokasi / SNT</th>
                  <th style="${headBg}">Uraian / Rincian Kegiatan</th>
                  <th style="${headBg}">Nama Penerima</th>
                  <th class="ctr" style="${headBg}">Vol</th>
                  <th class="num" style="${headBg}">Harga Satuan</th>
                  <th class="num" style="${headBg}">Jumlah (Rp)</th>
                  <th class="ctr" style="width:100px; ${headBg}">Tanda Tangan</th>
                </tr>`
          }
        </thead>
        <tbody>
          ${
            draft.items.length === 0
              ? `<tr><td colspan="${includePph ? 11 : 9}" class="ctr">Belum ada baris rincian.</td></tr>`
              : rowsHtml
          }
          ${
            includePph
              ? `<tr class="total-row">
                  <td colspan="6" class="num"><strong>JUMLAH</strong></td>
                  <td class="num"><strong>${esc(formatCurrency(totalNominal))}</strong></td>
                  <td></td>
                  <td class="num"><strong>${totalPph > 0 ? esc(formatCurrency(totalPph)) : "-"}</strong></td>
                  <td class="num"><strong>${esc(formatCurrency(totalNeto))}</strong></td>
                  <td></td>
                </tr>`
              : `<tr class="total-row">
                  <td colspan="7"><strong>TOTAL PEMBAYARAN</strong></td>
                  <td class="num"><strong>${esc(formatCurrency(totalNominal))}</strong></td>
                  <td></td>
                </tr>`
          }
        </tbody>
      </table>

      <p class="terbilang-bar">Terbilang: <em># ${esc((includePph ? totalNeto : totalNominal) > 0 ? terbilangRupiah(includePph ? totalNeto : totalNominal) : "-")} #</em></p>
      ${draft.catatan ? `<p class="note-box"><strong>Catatan:</strong> ${esc(draft.catatan)}</p>` : ""}

      <div class="sign-date">${esc(profile.kotaPengesahan || "Jakarta")}, ${esc(formatDateId(draft.tanggalDokumen))}</div>
      <table class="sign-table">
        <tr>
          <td style="width:50%">
            <div class="sign-role">Mengetahui,</div>
            ${
              (() => {
                const adminSig = resolveDigitalSignatureUrl(profile.bagianAdministrasi, sigOpts);
                return adminSig
                  ? renderSignatureBoxHtml(adminSig, 54)
                  : `<div class="sign-space"></div>`;
              })()
            }
            <div class="sign-name">${esc(profile.bagianAdministrasi)}</div>
          </td>
          <td style="width:50%">
            <div class="sign-role">Dibayarkan oleh,</div>
            ${
              (() => {
                const payerName =
                  draft.tandaTerimaDibayarkanOleh?.trim() ||
                  draft.signerName ||
                  theme.defaultSignerName;
                const payerSig = resolveDigitalSignatureUrl(payerName, sigOpts);
                return payerSig
                  ? renderSignatureBoxHtml(payerSig, 54)
                  : `<div class="sign-space"></div>`;
              })()
            }
            <div class="sign-name">${esc(draft.tandaTerimaDibayarkanOleh?.trim() || draft.signerName || theme.defaultSignerName)}</div>
            <div style="font-size:10px; color:#1d4ed8; margin-top:2px;">${esc(draft.signerTitle || "Direktur")}</div>
          </td>
        </tr>
      </table>
    `;

    pages.push(daftarHtml);
  }

  // 3. Lembar SLIP GAJI / HONORARIUM & KWITANSI — mendukung 4 checklist independen (Invoice, Tanda Terima, Slip Gaji, Kwitansi)
  const hasExplicitSlipOrKwt =
    draft.includeSlipGaji !== undefined || draft.includeKwitansi !== undefined;
  const legacyUseSlip = isSlipHonorariumRabCode(draft.rabCode, draft.judulDokumen);
  const emitSlip = hasExplicitSlipOrKwt
    ? Boolean(draft.includeSlipGaji)
    : includeKwitansiSlips && legacyUseSlip;
  const emitKwitansi = hasExplicitSlipOrKwt
    ? Boolean(draft.includeKwitansi)
    : includeKwitansiSlips && !legacyUseSlip;

  if (emitSlip) {
    draft.items.forEach((it, idx) => {
      const recDisplay = resolveRecipientDisplay(
        draft.recipientMode,
        it.penerima || draft.slipNamaPenerima || draft.signerName
      );
      const bruto = Number(it.nominal) || 0;
      const slipPph = computeEffectivePph(bruto);
      const normalizedRab = String(draft.rabCode || "")
        .trim()
        .toLowerCase()
        .replace(/^a\.?/, "");
      const isPersonnelSlipPos =
        normalizedRab === "3" || normalizedRab === "4" || normalizedRab === "5";
      const itemMonthKey = detectItemMonthKey(it);
      const itemMonthLabel = itemMonthKey
        ? SNT_HONOR_MONTH_OPTIONS.find((m) => m.key === itemMonthKey)?.label
        : undefined;
      const slipPeriode = itemMonthLabel || draft.periodeLabel;
      const docNo = isSlipHonorariumDocNumber(it.noDokumen)
        ? String(it.noDokumen).trim()
        : isPersonnelSlipPos
          ? resolveSntPersonnelSlipNumber({
              rabCode: normalizedRab,
              uraian: it.uraian,
              lokasi: it.lokasi,
              periode: slipPeriode,
              tanggal: it.tanggal || draft.tanggalDokumen,
              locationIndex: idx,
              rangeStart: slipRangeStart,
            })
          : it.noDokumen ||
            draft.kuitansiNoPrefix ||
            `SLIP/${draft.rabCode.toUpperCase()}/${String(idx + 1).padStart(3, "0")}`;
      pages.push(
        renderSlipHonorariumHtml({
          kopSurat: activeKop,
          profile,
          periode: slipPeriode,
          namaPenerima: recDisplay,
          nomorDokumen: docNo,
          peranJabatan:
            draft.slipPeranJabatan?.trim() ||
            resolvePersonnelRoleFromRab(draft.rabCode, draft.judulDokumen, it.lokasi),
          kegiatan: draft.slipKegiatan?.trim() || DEFAULT_SLIP_KEGIATAN_LABEL,
          tanggalKegiatan: slipPeriode,
          tanggalBayar: it.tanggal || draft.tanggalDokumen,
          npwpNik: draft.slipNpwpNik?.trim() || "-",
          rekening: "",
          components: [
            {
              komponen: "Honorarium",
              qty: `${it.volume || 1} ${it.satuan || "bulan"}`,
              pendapatan: bruto,
              potongan: 0,
              keterangan: it.uraian,
            },
            {
              komponen: "Tambahan honorarium",
              qty: "-",
              pendapatan: 0,
              potongan: 0,
              keterangan: "-",
            },
            {
              komponen: "Pajak / potongan lainnya",
              qty: slipPph.amount > 0 ? `${slipPph.pct}%` : "-",
              pendapatan: 0,
              potongan: slipPph.amount,
              keterangan: slipPph.amount > 0 ? slipPph.label : "-",
            },
          ],
          catatan: draft.catatan || it.lokasi || "-",
          disiapkanOleh:
            draft.slipDisiapkanOleh?.trim() &&
            draft.slipDisiapkanOleh.trim() !== DEFAULT_ROBOTIC_PREPARER_LABEL
              ? draft.slipDisiapkanOleh.trim()
              : DEFAULT_SLIP_ADMIN_NAME,
          disiapkanOlehSignatureUrl: includeSignatures
            ? resolveDigitalSignatureUrl(
                draft.slipDisiapkanOleh?.trim() &&
                  draft.slipDisiapkanOleh.trim() !== DEFAULT_ROBOTIC_PREPARER_LABEL
                  ? draft.slipDisiapkanOleh.trim()
                  : DEFAULT_SLIP_ADMIN_NAME,
                sigOpts
              ) ?? null
            : null,
        })
      );
    });
  }

  if (emitKwitansi) {
    const isSewaRumahPos = draft.rabCode.trim().toLowerCase() === "3b";

    if (isKompetisiFasilPos && draft.items.length > 0 && !(includeInvoice && !includeDaftar)) {
      // Pos B.6a/B.6b (Pembinaan/Transport Kompetisi): pasangkan 1 Tanda Terima + 1 Kwitansi per fasilitator
      const fasilGroups = groupItemsByFacilitator(draft.items);
      const invRef = includeInvoice && draft.invoiceNo ? ` sesuai Invoice No. ${draft.invoiceNo}` : "";
      const emitPairedTandaTerima = includeDaftar && activeKop === "maleo" && !includePph;

      fasilGroups.forEach((group, groupIdx) => {
        const groupDates = group.items
          .map((it) => (it.tanggal || "").trim())
          .filter((d) => /^\d{4}-\d{2}-\d{2}/.test(d))
          .sort();
        const groupDate =
          groupDates.length > 0 ? groupDates[groupDates.length - 1] : draft.tanggalDokumen;
        const recDisplay =
          fasilGroups.length === 1 && draft.tandaTerimaPenerima !== undefined
            ? resolveRecipientDisplay("MANUAL", draft.tandaTerimaPenerima)
            : resolveRecipientDisplay(
                draft.recipientMode,
                group.penerima || (fasilGroups.length === 1 ? draft.tandaTerimaPenerima : "") || ""
              );
        const recSigUrl = resolveDigitalSignatureUrl(recDisplay, sigOpts);
        const groupCatatan = group.lokasi
          ? draft.catatan
            ? `Lokasi SNT: ${group.lokasi} · ${draft.catatan}`
            : `Lokasi SNT: ${group.lokasi}`
          : draft.catatan;

        if (emitPairedTandaTerima) {
          const pairedBruto = group.items.reduce((s, it) => s + (Number(it.nominal) || 0), 0);
          const pairedPph = computeEffectivePph(pairedBruto);
          pages.push(
            renderMaleoTandaTerimaHtml({
              kopSurat: activeKop,
              profile,
              tanggal: groupDate,
              kepadaYth: recDisplay,
              items: group.items.map((it) => {
                const uraianStr = String(it.uraian || "").trim();
                const hasLocAlready =
                  Boolean(it.lokasi) &&
                  uraianStr.toLowerCase().includes(String(it.lokasi || "").trim().toLowerCase());
                const baseDesc = `${uraianStr}${it.lokasi && !hasLocAlready ? ` (${it.lokasi})` : ""}`;
                return {
                  deskripsi: formatBkuAlignedUraian(baseDesc, it.penerima || recDisplay),
                  total: Number(it.nominal) || 0,
                };
              }),
              dibayarkanOleh: tandaTerimaPayer,
              diterimaOleh: recDisplay,
              dibayarkanOlehSignatureUrl: tandaTerimaPayerSigUrl,
              diterimaOlehSignatureUrl: recSigUrl,
              catatan: groupCatatan,
              pphLabel: pairedPph.amount > 0 ? pairedPph.label : undefined,
              pphAmount: pairedPph.amount,
            })
          );
        }

        const rawTotal = group.items.reduce((sum, it) => sum + (Number(it.nominal) || 0), 0);
        const groupTotal =
          kwtTaxMode === "WITH_TAX"
            ? rawTotal
            : includePph
              ? rawTotal - Math.round((rawTotal * pphPct) / 100)
              : rawTotal;
        const firstExplicitNo = group.items
          .map((it) => (it.noDokumen || "").trim())
          .find((no) => no && !/^KWT?\//i.test(no));
        const kwtNo = firstExplicitNo
          ? resolveKwitansiNumberForRow(firstExplicitNo, groupDate, 0)
          : resolveKwitansiNumberForRow(draft.kuitansiNoPrefix, groupDate, groupIdx);
        const singleItem = group.items.length === 1 ? group.items[0] : null;
        const singleUraian = singleItem ? String(singleItem.uraian || "").trim() : "";
        const singleHasLoc =
          Boolean(group.lokasi) &&
          singleUraian.toLowerCase().includes(group.lokasi.toLowerCase());
        const baseUntuk = singleItem
          ? `${singleUraian}${group.lokasi && !singleHasLoc ? ` (${group.lokasi})` : ""}`
          : `${draft.rabCode.trim().toLowerCase() === "6b" ? "Transport lokal peserta/pembina kompetisi" : "Honor pembinaan kompetisi Coding, AI & Robotika"}${group.lokasi ? ` ${group.lokasi}` : ""}`;
        const untukPembayaran = `${formatBkuAlignedUraian(baseUntuk, recDisplay)}${invRef}`;
        const detailSummary =
          group.items.length > 1
            ? `Rincian (${group.items.length} item): ${group.items.map((it) => it.uraian).join(" · ")}`
            : undefined;
        const effectiveDibuatOleh =
          draft.kwitansiDibuatOleh !== undefined ? draft.kwitansiDibuatOleh : recDisplay;

        pages.push(
          renderKwitansiSlipHtml({
            kopSurat: activeKop,
            profile,
            noKwitansi: kwtNo,
            sudahTerimaDari: draft.sudahTerimaDari || profile.namaYayasan,
            amount: groupTotal,
            taxMode: kwtTaxMode,
            ppnPct: kwtTaxMode === "WITH_TAX" ? kwtPpnPct : 0,
            ppnBasis: kwtPpnBasis,
            pphType: kwtTaxMode === "WITH_TAX" ? kwtPphType : "NONE",
            pphPct: kwtTaxMode === "WITH_TAX" ? kwtPphPct : 0,
            untukPembayaran,
            subLabel: detailSummary,
            rabCode: rabLabel,
            showRabCode,
            kota: profile.kotaPengesahan || "Jakarta",
            tanggal: groupDate,
            penerimaDisplay: recDisplay,
            penerimaRole: "Yang menerima,",
            dibuatOleh: effectiveDibuatOleh,
            dibuatOlehSignatureUrl: resolveDigitalSignatureUrl(effectiveDibuatOleh, sigOpts),
            disetujuiOlehSignatureUrl: ketuaSignatureUrl,
            penerimaSignatureUrl: recSigUrl,
          })
        );
      });
    } else if (isLocationGroupedTravelPos && draft.items.length > 0 && !(includeInvoice && !includeDaftar)) {
      // Pos B.3a (Transport Pindah Fasilitator) & Perjalanan Dinas Korwil (B.2a/B.2b/B.2c):
      // pasangkan 1 Tanda Terima + 1 Kwitansi per Lokasi SNT sesuai pelaporan BKU
      // (Lampiran bukti dukung/nota tetap dicetak terpisah per transaksi di bagian lampiran)
      const sntGroups = isPerjadinKorwilPos
        ? groupPerjadinItemsByExecutionDate(draft.items)
        : groupEvidenceItemsBySntLocation(draft.items);
      const invRef = includeInvoice && draft.invoiceNo ? ` sesuai Invoice No. ${draft.invoiceNo}` : "";
      const emitPairedTandaTerima = includeDaftar && activeKop === "maleo" && !includePph;

      sntGroups.forEach((group, groupIdx) => {
        const groupDate = group.latestDate || draft.tanggalDokumen;
        const groupRecRaw = resolveSntLocationGroupRecipient({
          rabCode: draft.rabCode,
          group,
          fasilitators,
          fallbackName: isPindahFasilPos
            ? sntGroups.length === 1
              ? draft.tandaTerimaPenerima
              : ""
            : draft.signerName || draft.slipNamaPenerima || "",
        });
        const recDisplay =
          (isPerjadinKorwilPos || sntGroups.length === 1) &&
          draft.tandaTerimaPenerima !== undefined
            ? resolveRecipientDisplay("MANUAL", draft.tandaTerimaPenerima)
            : resolveRecipientDisplay(draft.recipientMode, groupRecRaw);
        const recSigUrl = resolveDigitalSignatureUrl(recDisplay, sigOpts);

        if (emitPairedTandaTerima) {
          pages.push(renderLocationGroupTandaTerima(group, recDisplay));
        }

        const rawTotal = group.totalNominal;
        const groupTotal =
          kwtTaxMode === "WITH_TAX"
            ? rawTotal
            : includePph
              ? rawTotal - Math.round((rawTotal * pphPct) / 100)
              : rawTotal;
        const firstExplicitNo = group.items
          .map((it) => (it.noDokumen || "").trim())
          .find((no) => no && !/^KWT?\//i.test(no));
        const kwtNo = firstExplicitNo
          ? resolveKwitansiNumberForRow(firstExplicitNo, groupDate, 0)
          : resolveKwitansiNumberForRow(draft.kuitansiNoPrefix, groupDate, groupIdx);
        const singleItem = group.items.length === 1 ? group.items[0] : null;
        const singleUraian = singleItem
          ? String(singleItem.uraian || "")
              .replace(/\s*\(\s*3\s*hari\s*[×x]\s*2\s*kunj(?:ungan)?\s*[×x]\s*Rp\s*400\.000\s*\)/gi, "")
              .trim()
          : "";
        const singleHasLoc =
          Boolean(group.locationLabel) &&
          singleUraian.toLowerCase().includes(group.locationLabel.toLowerCase());
        const baseUntuk = isPindahFasilPos
          ? buildSntLocationGroupTitle("3a", group.locationLabel)
          : singleItem
            ? `${singleUraian}${group.locationLabel && !singleHasLoc ? ` (${group.locationLabel})` : ""}`
            : buildSntLocationGroupTitle(draft.rabCode, group.locationLabel);
        const untukPembayaran = `${formatBkuAlignedUraian(baseUntuk, recDisplay)}${invRef}`;
        const detailSummary =
          !isPindahFasilPos && group.items.length > 1
            ? `Rincian (${group.items.length} item): ${group.items.map((it) => it.uraian).join(" · ")}`
            : undefined;
        const effectiveDibuatOleh =
          draft.kwitansiDibuatOleh !== undefined
            ? draft.kwitansiDibuatOleh
            : isPindahFasilPos
              ? recDisplay
              : DEFAULT_ROBOTIC_PREPARER_LABEL;

        pages.push(
          renderKwitansiSlipHtml({
            kopSurat: activeKop,
            profile,
            noKwitansi: kwtNo,
            sudahTerimaDari: draft.sudahTerimaDari || profile.namaYayasan,
            amount: groupTotal,
            taxMode: kwtTaxMode,
            ppnPct: kwtTaxMode === "WITH_TAX" ? kwtPpnPct : 0,
            ppnBasis: kwtPpnBasis,
            pphType: kwtTaxMode === "WITH_TAX" ? kwtPphType : "NONE",
            pphPct: kwtTaxMode === "WITH_TAX" ? kwtPphPct : 0,
            untukPembayaran,
            subLabel: detailSummary,
            rabCode: rabLabel,
            showRabCode,
            kota: profile.kotaPengesahan || "Jakarta",
            tanggal: groupDate,
            penerimaDisplay: recDisplay,
            penerimaRole: "Yang menerima,",
            ...(draft.kwitansiDibuatOleh !== undefined
              ? { dibuatOleh: draft.kwitansiDibuatOleh }
              : isPindahFasilPos
                ? { dibuatOleh: recDisplay }
                : {}),
            dibuatOlehSignatureUrl: resolveDigitalSignatureUrl(effectiveDibuatOleh, sigOpts),
            disetujuiOlehSignatureUrl: ketuaSignatureUrl,
            penerimaSignatureUrl: recSigUrl,
          })
        );
      });
    } else if (includeInvoice && !includeDaftar && draft.items.length > 0) {
      const invPpnPct = Number(draft.ppnPct) || 0;
      const baseAmount =
        kwtTaxMode === "WITH_TAX"
          ? totalNominal
          : totalNominal + Math.round((totalNominal * invPpnPct) / 100);
      const firstRec =
        isSewaRumahPos || isPindahFasilPos || isKompetisiFasilPos
          ? draft.tandaTerimaPenerima !== undefined
            ? resolveRecipientDisplay("MANUAL", draft.tandaTerimaPenerima)
            : resolveRecipientDisplay(draft.recipientMode, draft.items[0]?.penerima || draft.signerName || "")
          : resolveRecipientDisplay(draft.recipientMode, draft.signerName || draft.items[0]?.penerima);
      const invRef = draft.invoiceNo ? ` sesuai Invoice No. ${draft.invoiceNo}` : "";
      const baseKwtUntuk =
        draft.items.length === 1
          ? `${draft.items[0].uraian}${showRabCode ? ` (Kode RAB ${rabLabel})` : ""}`
          : `${draft.judulDokumen}${showRabCode ? ` (Kode RAB ${rabLabel})` : ""}`;
      const kwtUntuk = `${formatBkuAlignedUraian(baseKwtUntuk, firstRec)}${invRef}`;
      const effectiveDibuatOleh =
        draft.kwitansiDibuatOleh !== undefined
          ? draft.kwitansiDibuatOleh
          : isSewaRumahPos || isPindahFasilPos || isKompetisiFasilPos
            ? firstRec
            : DEFAULT_ROBOTIC_PREPARER_LABEL;
      pages.push(
        renderKwitansiSlipHtml({
          kopSurat: activeKop,
          profile,
          noKwitansi: resolveKwitansiNumberForRow(
            draft.kuitansiNoPrefix || draft.items[0]?.noDokumen,
            draft.tanggalDokumen || draft.items[0]?.tanggal,
            0
          ),
          sudahTerimaDari: draft.sudahTerimaDari || draft.ditagihkanKepada || "Yayasan Maleo Talenta Cendekia",
          amount: baseAmount,
          taxMode: kwtTaxMode,
          ppnPct: kwtTaxMode === "WITH_TAX" ? kwtPpnPct : 0,
          ppnBasis: kwtPpnBasis,
          pphType: kwtTaxMode === "WITH_TAX" ? kwtPphType : "NONE",
          pphPct: kwtTaxMode === "WITH_TAX" ? kwtPphPct : 0,
          untukPembayaran: kwtUntuk,
          rabCode: rabLabel,
          showRabCode,
          kota: profile.kotaPengesahan || "Jakarta",
          tanggal: draft.tanggalDokumen,
          penerimaDisplay: firstRec,
          penerimaRole: "Yang menerima,",
          ...(draft.kwitansiDibuatOleh !== undefined
            ? { dibuatOleh: draft.kwitansiDibuatOleh }
            : isSewaRumahPos || isPindahFasilPos || isKompetisiFasilPos
              ? { dibuatOleh: firstRec }
              : {}),
          dibuatOlehSignatureUrl: resolveDigitalSignatureUrl(effectiveDibuatOleh, sigOpts),
          disiapkanOleh:
            draft.slipDisiapkanOleh || profile.bagianAdministrasi || DEFAULT_SLIP_ADMIN_NAME,
          disiapkanOlehSignatureUrl:
            resolveDigitalSignatureUrl(
              draft.slipDisiapkanOleh || profile.bagianAdministrasi || DEFAULT_SLIP_ADMIN_NAME,
              sigOpts
            ) ?? null,
          disetujuiOleh: ketuaYayasanName,
          disetujuiOlehSignatureUrl: ketuaSignatureUrl ?? null,
          penerimaSignatureUrl: resolveDigitalSignatureUrl(firstRec, sigOpts),
        })
      );
    } else {
      draft.items.forEach((it, idx) => {
        const recDisplay = isSewaRumahPos
          ? draft.tandaTerimaPenerima !== undefined
            ? resolveRecipientDisplay("MANUAL", draft.tandaTerimaPenerima)
            : resolveRecipientDisplay(draft.recipientMode, it.penerima)
          : resolveRecipientDisplay(draft.recipientMode, it.penerima);
        const amountItem =
          kwtTaxMode === "WITH_TAX"
            ? Number(it.nominal) || 0
            : includePph
              ? (Number(it.nominal) || 0) - Math.round(((Number(it.nominal) || 0) * pphPct) / 100)
              : Number(it.nominal) || 0;
        const invRef = includeInvoice && draft.invoiceNo ? ` sesuai Invoice No. ${draft.invoiceNo}` : "";
        const itemDate = it.tanggal || draft.tanggalDokumen;
        const explicitItemNo = (it.noDokumen || "").trim();
        const kwtNo =
          explicitItemNo && !/^KWT?\//i.test(explicitItemNo)
            ? resolveKwitansiNumberForRow(explicitItemNo, itemDate, 0)
            : resolveKwitansiNumberForRow(draft.kuitansiNoPrefix, itemDate, idx);
        const effectiveDibuatOleh =
          draft.kwitansiDibuatOleh !== undefined
            ? draft.kwitansiDibuatOleh
            : isSewaRumahPos
              ? recDisplay
              : DEFAULT_ROBOTIC_PREPARER_LABEL;
        pages.push(
          renderKwitansiSlipHtml({
            kopSurat: activeKop,
            profile,
            noKwitansi: kwtNo,
            sudahTerimaDari: draft.sudahTerimaDari || profile.namaYayasan,
            amount: amountItem,
            taxMode: kwtTaxMode,
            ppnPct: kwtTaxMode === "WITH_TAX" ? kwtPpnPct : 0,
            ppnBasis: kwtPpnBasis,
            pphType: kwtTaxMode === "WITH_TAX" ? kwtPphType : "NONE",
            pphPct: kwtTaxMode === "WITH_TAX" ? kwtPphPct : 0,
            untukPembayaran: `${formatBkuAlignedUraian(it.uraian, recDisplay)}${invRef}`,
            rabCode: rabLabel,
            showRabCode,
            kota: profile.kotaPengesahan || "Jakarta",
            tanggal: itemDate,
            penerimaDisplay: recDisplay,
            penerimaRole: isBillHotel ? "Pengelola Hotel / Penginapan," : "Yang menerima,",
            ...(draft.kwitansiDibuatOleh !== undefined
              ? { dibuatOleh: draft.kwitansiDibuatOleh }
              : isSewaRumahPos
                ? { dibuatOleh: recDisplay }
                : {}),
            dibuatOlehSignatureUrl: resolveDigitalSignatureUrl(effectiveDibuatOleh, sigOpts),
            disetujuiOlehSignatureUrl: ketuaSignatureUrl,
            penerimaSignatureUrl: resolveDigitalSignatureUrl(recDisplay, sigOpts),
          })
        );
      });
    }
  }

  // 4. Lampiran Dokumen Pendukung (Receipt Tiket / Bill Hotel / Bukti Upload per transaksi)
  if (draft.includeReceiptAttachments && !atkInvoicesPairedInline) {
    const attachmentEntries: Array<{
      url: string;
      tanggal: string;
      lokasi: string;
      uraian: string;
      nominal: number;
    }> = [];
    const seenUrls = new Set<string>();
    const receiptSourceItems = isLocationGroupedTravelPos
      ? (isPerjadinKorwilPos
          ? groupPerjadinItemsByExecutionDate(draft.items)
          : groupEvidenceItemsBySntLocation(draft.items)
        ).flatMap((g) => g.items)
      : draft.items;
    for (const it of receiptSourceItems) {
      const urls = resolvePrintableReceiptUrls(it.receiptUrls || []);
      for (const u of urls) {
        if (seenUrls.has(u)) continue;
        seenUrls.add(u);
        attachmentEntries.push({
          url: u,
          tanggal: it.tanggal,
          lokasi: it.lokasi,
          uraian: it.uraian,
          nominal: Number(it.nominal) || 0,
        });
      }
    }

    attachmentEntries.forEach((att, idx) => {
      const cleanUrl = att.url;
      const isPdf = isPdfReceiptUrl(cleanUrl);
      const headerHtml = `
        <div class="receipt-att-head">
          <div class="receipt-att-badge">LAMPIRAN BUKTI PENDUKUNG (${idx + 1} DARI ${attachmentEntries.length}) · POS RAB ${esc(rabLabel)}</div>
          <div class="receipt-att-title">${esc(att.uraian)}</div>
          <div class="receipt-att-meta">
            Tanggal: <strong>${esc(formatDateId(att.tanggal))}</strong> · Lokasi: <strong>${esc(att.lokasi || "Wilayah 2")}</strong> · Nominal: <strong>${esc(formatCurrency(att.nominal))}</strong>
          </div>
        </div>
      `;

      if (isPdf) {
        pages.push(`
          <div class="receipt-att-page">
            ${headerHtml}
            <div class="pdf-receipt-host" data-pdf-url="${esc(cleanUrl)}" data-att-index="${idx + 1}">
              <div class="pdf-receipt-loading">Memuat lampiran PDF (${idx + 1}/${attachmentEntries.length})...</div>
              <div class="pdf-receipt-fallback">
                <a href="${esc(cleanUrl)}" target="_blank" rel="noopener noreferrer">Buka / Unduh File PDF Asli</a>
              </div>
            </div>
          </div>
        `);
      } else {
        pages.push(`
          <div class="receipt-att-page">
            ${headerHtml}
            <div class="receipt-img-wrap">
              <img src="${esc(cleanUrl)}" alt="Bukti ${esc(att.uraian)}" class="receipt-img" />
            </div>
          </div>
        `);
      }
    });
  }

  return pages;
}

export function renderGenericEvidencePdfHtml(input: {
  type: EvidenceDocType;
  draft: GenericEvidenceDraft;
  profile: SntReportProfile;
  includeKwitansiSlips: boolean;
  prependPagesHtml?: string[];
  appendPagesHtml?: string[];
  fasilitators?: SntFasilitatorRecord[];
  slipRangeStart?: number;
}): string {
  const {
    type,
    draft,
    profile,
    includeKwitansiSlips,
    prependPagesHtml,
    appendPagesHtml,
    fasilitators,
    slipRangeStart,
  } = input;
  const slices = expandDraftIntoMonthlySlices(draft, draft.monthlyPrintFilter || "ALL");
  const allPages: string[] = [...(prependPagesHtml || [])];
  for (const slice of slices) {
    allPages.push(
      ...buildGenericEvidencePages(
        type,
        slice,
        profile,
        includeKwitansiSlips,
        fasilitators,
        slipRangeStart
      )
    );
  }
  if (appendPagesHtml && appendPagesHtml.length > 0) {
    allPages.push(...appendPagesHtml);
  }

  const combinedHtml = allPages
    .map((p, idx) => (idx === 0 ? p : `<div class="page-break">${p}</div>`))
    .join("\n");

  const allSliceItems = slices.flatMap((s) => s.items || []);
  const singleItem =
    allSliceItems.length === 1
      ? {
          uraian: allSliceItems[0].uraian,
          penerima: allSliceItems[0].penerima,
        }
      : null;

  const docTitle = formatBkuMonthlyPdfTitle({
    posName: draft.judulDokumen,
    rabDisplayCode: draft.rabCodeLabel || draft.rabCode,
    monthLabel: slices.length === 1 ? slices[0]?.periodeLabel : `${slices.length} Bulan`,
    singleItem,
    fallbackTitle: draft.judulDokumen,
  });

  return wrapPrintableHtml(docTitle, combinedHtml);
}

export function renderMultiBundleGenericEvidencePdfHtml(
  bundles: Array<{
    type: EvidenceDocType;
    draft: GenericEvidenceDraft;
    includeKwitansiSlips: boolean;
    prependPagesHtml?: string[];
  }>,
  profile: SntReportProfile,
  docTitle: string,
  fasilitators?: SntFasilitatorRecord[],
  slipRangeStart?: number
): string {
  const allPages: string[] = [];
  for (const b of bundles) {
    if (b.prependPagesHtml && b.prependPagesHtml.length > 0) {
      allPages.push(...b.prependPagesHtml);
    }
    const slices = expandDraftIntoMonthlySlices(b.draft, b.draft.monthlyPrintFilter || "ALL");
    for (const slice of slices) {
      allPages.push(
        ...buildGenericEvidencePages(
          b.type,
          slice,
          profile,
          b.includeKwitansiSlips,
          fasilitators,
          slipRangeStart
        )
      );
    }
  }
  const combinedHtml = allPages
    .map((p, idx) => (idx === 0 ? p : `<div class="page-break">${p}</div>`))
    .join("\n");
  return wrapPrintableHtml(sanitizePdfFileName(docTitle), combinedHtml);
}

export type RoboticPackageInvoiceKey = "A2_MODUL" | "B4_PELATIHAN" | "B6_KOMPETISI";

export interface RoboticPackageInvoicePreset {
  id: RoboticPackageInvoiceKey;
  title: string;
  shortLabel: string;
  rabCodes: Array<"2" | "4a" | "4b" | "4c" | "6a" | "6b">;
  rabDisplayRange: string;
  defaultNoInvoice: string;
  defaultTanggal: string;
  defaultJatuhTempo?: string;
  program: string;
  totalNominal: number;
  pphLabel?: string;
  pphPct?: number;
  pphAmount?: number;
  items: ModernInvoiceLine[];
  competitionTable?: ModernInvoiceCompetitionTable;
  certificationTable?: ModernInvoiceCertificationTable;
}

export const RE_PACKAGE_INVOICE_PRESETS: Record<
  RoboticPackageInvoiceKey,
  RoboticPackageInvoicePreset
> = {
  A2_MODUL: {
    id: "A2_MODUL",
    title: "Paket Penyusunan Modul Koding, KA & Robotika Jenjang SMP",
    shortLabel: "Invoice RE Pos A.2",
    rabCodes: ["2"],
    rabDisplayRange: "A.2",
    defaultNoInvoice: "INV/RE/2026/X/001",
    defaultTanggal: "2026-10-23",
    defaultJatuhTempo: "2026-10-30",
    program: "SNT Wilayah 2 (KKA & Robotika)",
    totalNominal: 65000000,
    pphLabel: "PPh Pasal 23",
    pphPct: 2,
    pphAmount: 1300000,
    items: [
      {
        rowKind: "item",
        noLabel: "1",
        uraian: "Paket penyusunan modul Koding dan Kecerdasan Artifisial (KKA) & Robotika jenjang SMP",
        qty: 13,
        satuan: "modul",
        volumeLabel: "13 modul",
        hargaSatuan: 5000000,
        jumlah: 65000000,
      },
    ],
  },
  B4_PELATIHAN: {
    id: "B4_PELATIHAN",
    title: "Paket Pelatihan In (On Boarding) Calon Fasilitator",
    shortLabel: "Invoice Paket B.4a + B.4b + B.4c",
    rabCodes: ["4a", "4b", "4c"],
    rabDisplayRange: "B.4a, B.4b & B.4c",
    defaultNoInvoice: "INV/RE/2026/IX/001",
    defaultTanggal: "2026-09-09",
    program: "SNT Wilayah 2 (KKA & Robotika)",
    totalNominal: 58640000,
    items: [
      {
        rowKind: "group",
        noLabel: "1",
        uraian: "Paket Pelatihan In (On Boarding) Calon Fasilitator",
        subtitle: "SNT Wilayah 2 — 1 paket",
        qty: 1,
        satuan: "paket",
        volumeLabel: "1 paket",
        hargaSatuan: 0,
        jumlah: 0,
      },
      {
        rowKind: "item",
        noLabel: "",
        uraian: "a. Pelatihan oleh Tim Program Koding, KA & Robotika",
        subtitle: "1 trainer dari Robotic Explorer · 26 Agustus – 8 September 2026 (14 hari)",
        qty: 106,
        satuan: "jam",
        volumeLabel: "1 orang × 106 jam",
        hargaSatuan: 200000,
        jumlah: 21200000,
      },
      {
        rowKind: "subheader",
        uraian: "b. Pelatihan/ToT Sertifikasi KKA & Robotika",
        qty: 0,
        satuan: "",
        hargaSatuan: 0,
        jumlah: 0,
      },
      {
        rowKind: "item",
        noLabel: "",
        uraian: "– Biaya Sertifikasi Internasional (Master of Trainer STEM.org)",
        subtitle:
          "6 fasilitator SNT Wilayah 2 · USD 152,50/orang · kurs Rp 18.250 · 5 sertifikat terbit, 1 dalam proses (lihat rincian)",
        qty: 6,
        satuan: "paket",
        volumeLabel: "6 orang × 1 paket",
        hargaSatuan: 2783125,
        jumlah: 16698750,
      },
      {
        rowKind: "item",
        noLabel: "",
        uraian: "– Biaya persiapan sertifikasi (pelatihan pengerjaan sertifikasi STEM.org)",
        subtitle: "Pendampingan 6 fasilitator dalam mengerjakan sertifikasi",
        qty: 6,
        satuan: "paket",
        volumeLabel: "6 orang × 1 paket",
        hargaSatuan: 1216875,
        jumlah: 7301250,
      },
      {
        rowKind: "item",
        noLabel: "",
        uraian: "– Biaya akomodasi pelatihan (sewa tempat tinggal)",
        subtitle: "6 kamar × 14 hari · 26 Agustus – 8 September 2026",
        qty: 84,
        satuan: "hari",
        volumeLabel: "6 orang × 14 hari",
        hargaSatuan: 160000,
        jumlah: 13440000,
      },
    ],
    certificationTable: {
      title: "Rincian Sertifikasi Master Trainer STEM.org per Fasilitator",
      rows: [
        {
          no: 1,
          fasilitator: "Cahyana Putra Pratama",
          lokasiPenugasan: "SNT 16 Tebo",
          noSertifikat: "#900002480",
          status: "Terbit",
        },
        {
          no: 2,
          fasilitator: "Chindra Saputra",
          lokasiPenugasan: "SNT 17 Tanjung Jabung Timur",
          noSertifikat: "#900002481",
          status: "Terbit",
        },
        {
          no: 3,
          fasilitator: "Agung Ramadhan",
          lokasiPenugasan: "SNT 5 Tidore Kepulauan",
          noSertifikat: "#900002482",
          status: "Terbit",
        },
        {
          no: 4,
          fasilitator: "Almido Haryanto Ginting",
          lokasiPenugasan: "SNT 10 Kupang",
          noSertifikat: "#900002483",
          status: "Terbit",
        },
        {
          no: 5,
          fasilitator: "Rocky Lumowa",
          lokasiPenugasan: "SNT 4 Minahasa Utara",
          noSertifikat: "#900002485",
          status: "Terbit",
        },
        {
          no: 6,
          fasilitator: "Muliyadi",
          lokasiPenugasan: "SNT 15 Buton Tengah",
          noSertifikat: "–",
          status: "Dalam proses",
          isPending: true,
        },
      ],
      footnote:
        "Sertifikat dapat diverifikasi di https://stem.org/verify/ · Sertifikat fasilitator no. 6 akan disampaikan setelah terbit.",
    },
  },
  B6_KOMPETISI: {
    id: "B6_KOMPETISI",
    title: "Paket Pembinaan Kompetisi Coding, AI & Robotika",
    shortLabel: "Invoice Paket B.6a + B.6b",
    rabCodes: ["6a", "6b"],
    rabDisplayRange: "B.6a & B.6b",
    defaultNoInvoice: "INV/RE/2026/XII/002",
    defaultTanggal: "2026-12-02",
    program: "SNT Wilayah 2 (KKA & Robotika)",
    totalNominal: 153000000,
    items: [
      {
        rowKind: "group",
        noLabel: "1",
        uraian: "Paket Pembinaan Kompetisi Coding, AI & Robotika",
        subtitle: "SNT Wilayah 2 (6 lokasi) — 1 paket",
        qty: 1,
        satuan: "paket",
        volumeLabel: "1 paket",
        hargaSatuan: 0,
        jumlah: 0,
      },
      {
        rowKind: "item",
        noLabel: "",
        uraian: "a. Pembinaan Kompetisi",
        subtitle:
          "SNT 4 Minahasa Utara, SNT 5 Tidore Kepulauan, SNT 10 Kupang, SNT 15 Buton Tengah, SNT 16 Tebo, SNT 17 Tanjung Jabung Timur\nRincian kompetisi: lihat tabel di bawah",
        qty: 180,
        satuan: "pertemuan",
        volumeLabel: "6 lokasi × 15 pertemuan × 2 lomba",
        hargaSatuan: 700000,
        jumlah: 126000000,
      },
      {
        rowKind: "item",
        noLabel: "",
        uraian: "b. Biaya transport lokal",
        qty: 180,
        satuan: "pertemuan",
        volumeLabel: "6 lokasi × 15 pertemuan × 2 lomba",
        hargaSatuan: 150000,
        jumlah: 27000000,
      },
    ],
    competitionTable: {
      title: "RINCIAN KOMPETISI YANG DIIKUTI — SNT WILAYAH 2",
      rows: [
        {
          no: 1,
          kompetisi: "OTN Koding (Lomba Membuat Game)",
          sntPeserta:
            "SNT 4 Minahasa Utara, SNT 5 Tidore Kepulauan, SNT 15 Buton Tengah, SNT 17 Tanjung Jabung Timur",
          hasil: "Juara 1 (SNT 5 & SNT 17), Harapan 1 (SNT 4)",
        },
        {
          no: 2,
          kompetisi: "Fun Robotic",
          sntPeserta: "SNT 16 Tebo",
          hasil: "Juara 2",
        },
        {
          no: 3,
          kompetisi: "Ideathon",
          sntPeserta: "SNT 17 Tanjung Jabung Timur (3 siswa)",
          hasil: "Peserta",
        },
        {
          no: 4,
          kompetisi: "NEXA Business Plan Competition",
          sntPeserta: "SNT 4 Minahasa Utara, SNT 10 Kupang, SNT 16 Tebo (2 siswa per SNT)",
          hasil: "Semifinalis nasional jenjang SMA (3 dari 6 semifinalis)",
        },
        {
          no: 5,
          kompetisi: "IYRC China 2026 (Shenzhen) — Creative Design",
          sntPeserta:
            "SNT 10 Kupang (Nusantara Bot); SNT 5 Tidore Kepulauan, SNT 15 Buton Tengah & SNT 17 Tanjung Jabung Timur (Karhutla Bot)",
          hasil: "Delegasi internasional, Desember 2026",
        },
      ],
    },
  },
};

export function getRoboticPackageKeyForRabCode(
  rabCode?: string | null
): RoboticPackageInvoiceKey | null {
  const c = String(rabCode || "").trim().toLowerCase().replace(/^[ab]\.?/, "");
  if (c === "2") return "A2_MODUL";
  if (c === "4a" || c === "4b" || c === "4c") return "B4_PELATIHAN";
  if (c === "6a" || c === "6b") return "B6_KOMPETISI";
  return null;
}

export function buildRoboticPackageInvoiceInput(
  packageKey: RoboticPackageInvoiceKey,
  overrides?: {
    profile?: Partial<SntReportProfile>;
    noInvoice?: string;
    tanggal?: string;
    jatuhTempo?: string;
    ditagihkanKepada?: string;
    alamatTagihan?: string;
    program?: string;
    ppnPct?: number;
    pphLabel?: string;
    pphPct?: number;
    pphAmount?: number;
    bankName?: string;
    bankAccount?: string;
    bankHolder?: string;
    catatan?: string;
    kota?: string;
    signerName?: string;
    signerTitle?: string;
    includeApprovalBlock?: boolean;
    hideRoboticSignerBlock?: boolean;
    disiapkanOleh?: string;
    disetujuiOleh?: string;
    includeSignatures?: boolean;
  }
): ModernInvoiceInput {
  const preset = RE_PACKAGE_INVOICE_PRESETS[packageKey];
  const profile = overrides?.profile;
  const includeSignatures = overrides?.includeSignatures ?? true;
  const resolvedSignerName =
    overrides?.signerName?.trim() ||
    profile?.ketuaTimPelaksana?.trim() ||
    "Jully Tjindrawan, MBA";
  const resolvedDisiapkanOleh =
    overrides?.disiapkanOleh?.trim() ||
    profile?.bagianAdministrasi?.trim() ||
    DEFAULT_SLIP_ADMIN_NAME;
  const resolvedDisetujuiOleh =
    overrides?.disetujuiOleh?.trim() ||
    profile?.ketuaYayasanMaleo?.trim() ||
    "Mutiara Hikma Mahendradatta, BBA., MBA.";
  const isJullySigner =
    resolvedSignerName.toLowerCase().includes("jully") ||
    resolvedSignerName.toLowerCase().includes("robotic");
  const resolvedSignerSigUrl = !includeSignatures
    ? null
    : profile?.ttdKorwilUrl?.trim() &&
        profile.ttdKorwilUrl.trim() !== DEFAULT_TTD_KORWIL_URL
      ? profile.ttdKorwilUrl.trim()
      : isJullySigner
        ? DEFAULT_TTD_STEMPEL_RE_URL
        : resolveDigitalSignatureUrl(resolvedSignerName, {
            profile,
            includeSignatures,
          }) ?? null;
  return {
    kopSurat: "robotic",
    profile,
    noInvoice: overrides?.noInvoice?.trim() || preset.defaultNoInvoice,
    tanggal: overrides?.tanggal?.trim() || preset.defaultTanggal,
    jatuhTempo: overrides?.jatuhTempo?.trim() || preset.defaultJatuhTempo,
    ditagihkanKepada:
      overrides?.ditagihkanKepada?.trim() ||
      profile?.namaYayasan?.trim() ||
      "Yayasan Maleo Talenta Cendekia",
    alamatTagihan:
      overrides?.alamatTagihan?.trim() ||
      profile?.alamatYayasanMaleo?.trim() ||
      "Intermark Indonesia, Ruko Alfresco Dining No.8, Jalan Lingkar Timur, BSD City, Rawa Mekarjaya, Kec. Serpong, Kota Tangerang Selatan, Banten 15310",
    program: overrides?.program?.trim() || preset.program,
    items: preset.items,
    competitionTable: preset.competitionTable,
    certificationTable: preset.certificationTable,
    ppnPct: Number(overrides?.ppnPct) || 0,
    pphLabel: overrides?.pphLabel ?? preset.pphLabel,
    pphPct: overrides?.pphPct ?? preset.pphPct,
    pphAmount: overrides?.pphAmount ?? preset.pphAmount,
    bankName: overrides?.bankName?.trim() || profile?.reBankName?.trim() || "BCA",
    bankAccount: overrides?.bankAccount?.trim() || profile?.reBankAccount?.trim() || "704 082 7000",
    bankHolder:
      overrides?.bankHolder?.trim() ||
      profile?.reBankHolder?.trim() ||
      "PT Jully Tjindrawan Robotik",
    catatan:
      overrides?.catatan?.trim() ||
      "Mohon cantumkan nomor invoice pada keterangan transfer.",
    kota: overrides?.kota?.trim() || profile?.kotaPengesahan?.trim() || "Jakarta",
    signerName: resolvedSignerName,
    signerTitle: overrides?.signerTitle?.trim() || "CEO, PT Jully Tjindrawan Robotik",
    signerSignatureUrl: resolvedSignerSigUrl,
    includeApprovalBlock: overrides?.includeApprovalBlock ?? true,
    hideRoboticSignerBlock:
      overrides?.hideRoboticSignerBlock ??
      (packageKey === "B4_PELATIHAN" || packageKey === "A2_MODUL"),
    disiapkanOleh: resolvedDisiapkanOleh,
    disiapkanOlehSignatureUrl: includeSignatures
      ? resolveDigitalSignatureUrl(resolvedDisiapkanOleh, {
          profile,
          includeSignatures,
        }) ?? null
      : null,
    disetujuiOleh: resolvedDisetujuiOleh,
    disetujuiOlehSignatureUrl: includeSignatures
      ? resolveDigitalSignatureUrl(resolvedDisetujuiOleh, {
          profile,
          includeSignatures,
        }) ?? null
      : null,
  };
}

export function renderRoboticPackageInvoicePdfHtml(
  packageKey: RoboticPackageInvoiceKey,
  overrides?: Parameters<typeof buildRoboticPackageInvoiceInput>[1]
): string {
  const preset = RE_PACKAGE_INVOICE_PRESETS[packageKey];
  const input = buildRoboticPackageInvoiceInput(packageKey, overrides);
  const innerHtml = renderModernInvoiceHtml(input);
  return wrapPrintableHtml(`Invoice ${input.noInvoice} — ${preset.title}`, innerHtml);
}

function wrapPrintableHtml(title: string, innerHtml: string): string {
  const hasPdfReceipts = innerHtml.includes("pdf-receipt-host");
  const pdfJsScript = hasPdfReceipts
    ? `
  <script src="/vendor/pdfjs/pdf.min.js"></script>
  <script src="/vendor/pdfjs/pdf.worker.min.js"></script>
  <script>
    (async function renderPdfReceiptAttachments() {
      var hosts = Array.from(document.querySelectorAll(".pdf-receipt-host"));
      if (hosts.length === 0) return;
      var statusEl = document.getElementById("pdf-att-status");
      var printBtn = document.getElementById("btn-print-doc");
      var baseOrigin = "";
      try {
        if (window.opener && window.opener.location && window.opener.location.origin && window.opener.location.origin !== "null") {
          baseOrigin = window.opener.location.origin;
        }
      } catch (e) {}
      if (!baseOrigin && location.origin && location.origin !== "null") {
        baseOrigin = location.origin;
      }
      var resolveAbsUrl = function(u) {
        if (!u) return u;
        var lowerU = String(u).toLowerCase();
        if (
          lowerU.indexOf("http://") === 0 ||
          lowerU.indexOf("https://") === 0 ||
          lowerU.indexOf("data:") === 0 ||
          lowerU.indexOf("blob:") === 0
        ) {
          return u;
        }
        return baseOrigin ? (baseOrigin + (u.charAt(0) === "/" ? u : "/" + u)) : u;
      };
      var loadScript = function(src) {
        return new Promise(function(resolve) {
          var s = document.createElement("script");
          s.src = src;
          s.async = false;
          s.onload = function() { resolve(true); };
          s.onerror = function() { resolve(false); };
          document.head.appendChild(s);
        });
      };
      var escHtml = function(val) {
        return String(val == null ? "" : val)
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;");
      };
      if (!window.pdfjsLib) {
        await loadScript(resolveAbsUrl("/vendor/pdfjs/pdf.min.js"));
      }
      if (!window.pdfjsWorker) {
        await loadScript(resolveAbsUrl("/vendor/pdfjs/pdf.worker.min.js"));
      }
      if (!window.pdfjsLib) {
        if (statusEl) statusEl.textContent = "PDF.js tidak tersedia — gunakan tautan pada tiap lampiran PDF.";
        return;
      }
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = resolveAbsUrl("/vendor/pdfjs/pdf.worker.min.js");
      if (printBtn) {
        printBtn.disabled = true;
        printBtn.textContent = "Memuat " + hosts.length + " Lampiran PDF...";
      }
      var base64ToBytes = function(b64) {
        var bin = window.atob(b64);
        var out = new Uint8Array(bin.length);
        for (var k = 0; k < bin.length; k++) {
          out[k] = bin.charCodeAt(k);
        }
        return out;
      };
      var fetchPdfBytes = async function(rawUrl) {
        var proxyUrl = resolveAbsUrl("/api/receipt-data");
        try {
          var proxyResp = await fetch(proxyUrl, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url: rawUrl }),
          });
          if (proxyResp.ok) {
            var json = await proxyResp.json();
            if (json && json.ok && typeof json.base64 === "string" && json.base64.length > 0) {
              return base64ToBytes(json.base64);
            }
          }
        } catch (proxyErr) {
          console.warn("Fallback direct PDF fetch:", proxyErr);
        }
        var absUrl = resolveAbsUrl(rawUrl);
        var isSameOrigin = rawUrl.charAt(0) === "/" || (baseOrigin && absUrl.indexOf(baseOrigin) === 0);
        var resp = await fetch(absUrl, { credentials: isSameOrigin ? "include" : "omit" });
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        var directBytes = new Uint8Array(await resp.arrayBuffer());
        if (!directBytes || directBytes.length === 0) {
          throw new Error("Respons PDF kosong 0 byte (cek apakah download manager/IDM mencegat file PDF)");
        }
        return directBytes;
      };
      var done = 0;
      for (var i = 0; i < hosts.length; i++) {
        var host = hosts[i];
        var url = host.getAttribute("data-pdf-url");
        if (!url) continue;
        try {
          var rawBytes = await fetchPdfBytes(url);
          var pdf = await window.pdfjsLib.getDocument({ data: rawBytes }).promise;
          host.innerHTML = "";
          for (var pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
            var page = await pdf.getPage(pageNum);
            var viewport = page.getViewport({ scale: 1.75 });
            var canvas = document.createElement("canvas");
            var ctx = canvas.getContext("2d");
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            if (ctx) {
              ctx.fillStyle = "#ffffff";
              ctx.fillRect(0, 0, canvas.width, canvas.height);
            }
            await page.render({ canvasContext: ctx, viewport: viewport }).promise;
            var imgWrap = document.createElement("div");
            imgWrap.className = pageNum > 1 ? "receipt-img-wrap page-break" : "receipt-img-wrap";
            var img = document.createElement("img");
            img.src = canvas.toDataURL("image/jpeg", 0.92);
            img.className = host.getAttribute("data-standalone-invoice") === "true" ? "receipt-img receipt-img-invoice" : "receipt-img";
            img.alt = "Lampiran PDF Halaman " + pageNum;
            imgWrap.appendChild(img);
            host.appendChild(imgWrap);
          }
          done++;
          if (statusEl) statusEl.textContent = "Lampiran PDF termuat: " + done + "/" + hosts.length;
        } catch (err) {
          console.error("Gagal render PDF lampiran:", url, err);
          var errMsg = err && err.message ? " (" + escHtml(err.message) + ")" : "";
          host.innerHTML =
            '<div class="pdf-receipt-error">Lampiran PDF tidak dapat dirender otomatis' +
            errMsg +
            '. <a href="' +
            escHtml(resolveAbsUrl(url)) +
            '" target="_blank" rel="noopener noreferrer">Klik di sini untuk membuka PDF asli</a></div>';
        }
      }
      if (printBtn) {
        printBtn.disabled = false;
        printBtn.textContent = "Cetak / Simpan PDF (A4)";
      }
      if (statusEl) {
        statusEl.textContent = "Semua lampiran siap dicetak (" + done + "/" + hosts.length + " PDF).";
      }
    })();
  </script>`
    : "";

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>${esc(title)}</title>
  <style>
    @page { size: A4; margin: 14mm 13mm 14mm 13mm; }
    * { box-sizing: border-box; }
    body {
      font-family: "Segoe UI", Arial, Helvetica, sans-serif;
      color: #0f172a;
      font-size: 10.5px;
      line-height: 1.45;
      margin: 0;
      padding: 16px;
      background: #f1f5f9;
    }
    .toolbar {
      position: sticky;
      top: 0;
      z-index: 40;
      max-width: 210mm;
      margin: 0 auto 14px auto;
      background: #0f172a;
      color: #fff;
      padding: 10px 16px;
      border-radius: 8px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      font-size: 12px;
    }
    .toolbar button {
      background: #10b981;
      color: #fff;
      border: none;
      padding: 7px 14px;
      border-radius: 6px;
      font-weight: 700;
      font-size: 12px;
      cursor: pointer;
    }
    .toolbar button:disabled { opacity: 0.6; cursor: wait; }
    .toolbar-status { font-size: 11px; color: #a7f3d0; margin-top: 2px; }
    .sheet {
      max-width: 210mm;
      margin: 0 auto;
      background: #fff;
      padding: 20px 22px;
      box-shadow: 0 2px 10px rgba(15, 23, 42, 0.08);
    }
    .page-break { page-break-before: always; break-before: page; padding-top: 8px; }
    .receipt-att-page { break-inside: auto; }
    .receipt-att-standalone { padding: 0; }
    .receipt-img-invoice { max-width: 100%; max-height: 266mm; object-fit: contain; border: none; border-radius: 0; }
    .receipt-att-head {
      border: 1px solid #99f6e4;
      background: #f0fdfa;
      padding: 8px 12px;
      margin-bottom: 10px;
      border-radius: 4px;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .receipt-att-badge { font-size: 9px; font-weight: 800; color: #0f766e; letter-spacing: 0.5px; }
    .receipt-att-title { font-size: 12px; font-weight: 700; color: #0f172a; margin-top: 2px; }
    .receipt-att-meta { font-size: 10px; color: #475569; margin-top: 2px; }
    .receipt-img-wrap { text-align: center; padding: 6px 0; page-break-inside: avoid; break-inside: avoid; }
    .receipt-img { max-width: 100%; max-height: 235mm; object-fit: contain; border: 1px solid #cbd5e1; border-radius: 4px; }
    .pdf-receipt-loading { padding: 18px; text-align: center; color: #475569; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 6px; }
    .pdf-receipt-fallback, .pdf-receipt-error { margin-top: 8px; padding: 10px; text-align: center; font-size: 11px; background: #fffbeb; border: 1px solid #fde68a; border-radius: 6px; }
    .pdf-receipt-fallback a, .pdf-receipt-error a { color: #0369a1; font-weight: 700; text-decoration: underline; }
    .kop-wrap { border-bottom: 3px solid #1e293b; padding-bottom: 8px; margin-bottom: 12px; text-align: center; }
    .kop-img { width: 100%; max-height: 95px; object-fit: contain; }
    .doc-head { text-align: center; margin-bottom: 14px; }
    .badge { display: inline-block; font-size: 9px; font-weight: 700; color: #1d4ed8; background: #eff6ff; border: 1px solid #bfdbfe; padding: 2px 8px; border-radius: 99px; margin-bottom: 5px; }
    h1 { font-size: 15px; margin: 2px 0 4px 0; text-transform: uppercase; }
    .subtitle { font-size: 10px; color: #475569; margin: 0; }
    .sub { font-size: 9px; color: #64748b; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    .meta-table td { border: 1px solid #cbd5e1; padding: 6px 8px; vertical-align: top; }
    .meta-k { width: 32%; background: #f8fafc; }
    .data-table th, .data-table td { border: 1px solid #cbd5e1; padding: 5px 6px; vertical-align: top; font-size: 9.5px; }
    .data-table th { background: #e2e8f0; font-weight: 700; text-align: left; }
    .num { text-align: right !important; white-space: nowrap; }
    .ctr { text-align: center !important; }
    .ttd-cell { height: 34px; vertical-align: bottom !important; color: #475569; }
    .total-row td { background: #dbeafe; }
    .terbilang-bar { background: #f8fafc; border: 1px solid #cbd5e1; padding: 7px 10px; border-radius: 4px; font-size: 10.5px; }
    .note-box { background: #f8fafc; border: 1px solid #e2e8f0; padding: 7px 10px; border-radius: 6px; margin-bottom: 10px; }
    .clause-list { padding-left: 18px; margin: 8px 0 14px 0; }
    .clause-list li { margin-bottom: 6px; text-align: justify; }
    .sign-date { text-align: right; margin-top: 16px; margin-bottom: 6px; font-size: 10.5px; }
    .sign-table td { border: none; text-align: center; vertical-align: top; padding: 4px 8px; }
    .sign-role { font-weight: 600; font-size: 10px; }
    .sign-space { height: 54px; display: flex; align-items: center; justify-content: center; color: #94a3b8; font-size: 9.5px; }
    .sign-name { font-weight: 700; text-decoration: underline; font-size: 10.5px; }
    .kwt-card { border: 2px solid #000; padding: 22px 24px; background: #fff; }
    .kwt-head { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #000; padding-bottom: 10px; margin-bottom: 16px; }
    .kwt-kop { max-height: 54px; max-width: 380px; object-fit: contain; }
    .kwt-head-right { text-align: right; }
    .kwt-title { font-size: 19px; font-weight: 800; letter-spacing: 1px; }
    .kwt-no { font-family: monospace; font-size: 11.5px; font-weight: 700; margin-top: 2px; }
    .kwt-table td { padding: 6px 0; vertical-align: top; font-size: 12px; }
    .kwt-label { width: 150px; color: #334155; }
    .kwt-colon { width: 12px; }
    .kwt-terbilang { background: #f3f4f6; padding: 7px 10px !important; font-style: italic; font-weight: 600; border-radius: 4px; }
    .kwt-foot { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 22px; }
    .kwt-amount { border: 2px solid #000; background: #f8fafc; padding: 8px 18px; font-family: monospace; font-size: 16px; font-weight: 800; border-radius: 4px; }
    .kwt-sign { text-align: center; min-width: 220px; }
    @media print {
      body { background: #fff; padding: 0; }
      .toolbar { display: none !important; }
      .sheet { max-width: none; box-shadow: none; padding: 0; }
      .pdf-receipt-fallback { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div>
      <strong>${esc(title)}</strong>
      ${hasPdfReceipts ? `<div id="pdf-att-status" class="toolbar-status">Menyiapkan lampiran PDF bukti pengeluaran...</div>` : ""}
    </div>
    <button id="btn-print-doc" type="button" onclick="window.print()"${hasPdfReceipts ? " disabled" : ""}>${hasPdfReceipts ? "Memuat Lampiran PDF..." : "Cetak / Simpan PDF (A4)"}</button>
  </div>
  <div class="sheet">${innerHtml}</div>
  ${pdfJsScript}
</body>
</html>`;
}
