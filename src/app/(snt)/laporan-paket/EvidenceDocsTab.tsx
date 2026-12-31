"use client";
import { useToast } from '@/components/ui/toast';
import { useModal } from '@/components/modal-provider';

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  FileText,
  Printer,
  Save,
  Plus,
  Trash2,
  Download,
  Loader2,
  CheckCircle2,
  UserX,
  UserCheck,
  Search,
  Sparkles,
  RotateCcw,
  Paperclip,
  CloudUpload,
  MapPin,
  X,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/format";
import {
  allocateOfficialDocNumberForEvidence,
  bulkRecordEvidenceToRabExpenses,
  cancelEvidenceRabExpenses,
  recordEvidenceToRabExpense,
  saveSntReportDraft,
  syncKwitansiTaxToSwakelolaBku,
} from "@/app/actions/snt-reports";
import {
  DEFAULT_KWITANSI_BOOKING_RANGE,
  DEFAULT_SLIP_HONORARIUM_RANGE,
  formatKwitansiNumber,
  KwitansiBookingRange,
  KwitansiRangeUsage,
  resolveEntityCodeFromKop,
} from "@/lib/snt-doc-numbering";
import {
  BastBarangDraft,
  BastBarangMode,
  buildMonthlyFacilitatorHonorReceipt,
  buildMonthlyRabUnitHonorReceipt,
  buildSntLocationGroupTitle,
  DEFAULT_SNT_ADMIN_PROFILE,
  DEFAULT_SNT_KORWIL_PROFILE,
  detectItemMonthKey,
  detectPerjadinVisitPhase,
  EvidenceLineItem,
  expandDraftIntoMonthlySlices,
  GenericEvidenceDraft,
  getDefaultA4MonthFraction,
  getDefaultBastHddDraft,
  getDefaultKepalaSekolahByLocation,
  getDefaultSewaRumahDraft,
  getMonthLabelId,
  groupEvidenceItemsBySntLocation,
  groupPerjadinItemsByExecutionDate,
  HonorPricingMode,
  isPerjadinKorwilPos,
  isSntLocationGroupedPos,
  matchGenericSpjRecordedExpenses,
  matchWilayah2LocationId,
  MonthlyHonorReceiptRow,
  MonthlyPrintFilter,
  pickPrimaryWilayah2Facilitator,
  RecipientMode,
  resolveEvidenceItemLocation,
  resolveSntLocationGroupRecipient,
  SewaRumahContractDraft,
  SNT_HONOR_MONTH_OPTIONS,
  SNT_RAB_HONOR_FASIL_UNIT_PRICE,
  SntLocationItemGroup,
} from "@/lib/snt-evidence-docs";
import {
  buildBkuPelaporanLineItems,
  buildDefaultRabPosDraft,
  buildRealExpenseLineItems,
  buildTahap1RabPosDraft,
  getRabPosMeta,
  isActualTicketTransportPos,
  isKorwilRealExpensePos,
  isWilayah2ExclusiveRabCode,
  RAB_POS_CATALOG,
  WILAYAH_2_EXCLUSIVE_RAB_CODES,
  RabPosCode,
} from "@/lib/snt-rab-pos-catalog";
import { resolvePrintableReceiptUrls } from "@/lib/expense-receipts";
import {
  DEFAULT_ROBOTIC_PREPARER_LABEL,
  DEFAULT_SLIP_ADMIN_NAME,
  DEFAULT_SLIP_KEGIATAN_LABEL,
  KOP_OPTIONS_LIST,
  KwitansiTaxConfig,
  resolveMaleoBkuTaxRule,
} from "@/lib/snt-brand-kop";
import { KwitansiTaxControls } from "@/components/snt/KwitansiTaxControls";
import {
  buildBastHddPagesHtml,
  buildSewaRumahContractPageHtml,
  getRoboticPackageKeyForRabCode,
  RE_PACKAGE_INVOICE_PRESETS,
  renderBastHddPdfHtml,
  renderGenericEvidencePdfHtml,
  renderMonthlyFacilitatorHonorPdfHtml,
  renderMultiBundleGenericEvidencePdfHtml,
  renderMultiMonthFacilitatorHonorPdfHtml,
  renderRoboticPackageInvoicePdfHtml,
} from "@/lib/snt-evidence-pdf";
import {
  getValidKwitansiNumber,
  KopSuratOption,
  normalizeExpenseRealizationType,
  SNT_WILAYAH_2_LOCATIONS,
  SntExpenseRecord,
  SntFasilitatorRecord,
  SntRabCategoryRecord,
  SntRekapRecord,
  SntReportProfile,
} from "@/lib/snt-report-templates";
import {
  formatBkuAlignedUraian,
  formatBkuPdfTitle,
} from "@/lib/snt-rab-scope";
import {
  formatEvidenceSaveBanner,
  generateAndAttachEvidencePdf,
} from "@/lib/snt-pdf-evidence-upload";

interface EvidenceDocsTabProps {
  activeRabCode: RabPosCode;
  onSelectRabCode: (code: RabPosCode) => void;
  profile: SntReportProfile;
  categories: SntRabCategoryRecord[];
  rekaps: SntRekapRecord[];
  fasilitators: SntFasilitatorRecord[];
  evidenceDrafts: Record<string, Record<string, unknown>>;
  kwitansiRangeUsage?: KwitansiRangeUsage;
  slipHonorariumRange?: KwitansiBookingRange;
  onDraftSaved: (templateCode: string, periodKey: string, content: Record<string, unknown>) => void;
}

const HONOR_MONTHS = ["2026-09", "2026-10", "2026-11", "2026-12"] as const;

const TANDA_TERIMA_PAYER_OPTIONS = [
  DEFAULT_ROBOTIC_PREPARER_LABEL,
  "Yayasan Maleo Talenta Cendekia",
  DEFAULT_SNT_ADMIN_PROFILE.nama,
] as const;

export function EvidenceDocsTab({
  activeRabCode,
  onSelectRabCode,
  profile,
  categories,
  rekaps,
  fasilitators,
  evidenceDrafts,
  kwitansiRangeUsage,
  slipHonorariumRange,
  onDraftSaved,
}: EvidenceDocsTabProps) {
  const { notify } = useToast();
  const { confirm } = useModal();
  const router = useRouter();
  const nextBookedSeq = kwitansiRangeUsage?.nextSeq ?? DEFAULT_KWITANSI_BOOKING_RANGE.start;
  const activeSlipRange = slipHonorariumRange ?? DEFAULT_SLIP_HONORARIUM_RANGE;
  const slipRangeStart = activeSlipRange.start;

  const [sidebarSearch, setSidebarSearch] = useState("");
  const [sidebarGroup, setSidebarGroup] = useState<"ALL" | "W2_18" | "A" | "B">("W2_18");
  const [isSaving, setIsSaving] = useState(false);
  const [isSyncingTax, setIsSyncingTax] = useState(false);
  const [recordingId, setRecordingId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [newlyRecordedMap, setNewlyRecordedMap] = useState<
    Record<string, { expenseId?: string; noKwitansi?: string | null; date?: string | null }>
  >({});
  const [cancelledExpenseIds, setCancelledExpenseIds] = useState<Record<string, true>>({});
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // ==================== STATE POS A.4 (FASILITATOR — 6 LOKASI SNT) ====================
  const [a4Month, setA4Month] = useState<string>("2026-10");
  const [a4PrintMode, setA4PrintMode] = useState<"SINGLE_MONTH" | "SPLIT_ALL_MONTHS" | "COMBINED_ALL">("SINGLE_MONTH");
  const [a4PricingMode, setA4PricingMode] = useState<HonorPricingMode>("RAB_SATUAN");
  const [a4KopSurat, setA4KopSurat] = useState<KopSuratOption>("maleo");
  const [a4IncludeInvoice, setA4IncludeInvoice] = useState<boolean>(false);
  const [a4IncludeTandaTerima, setA4IncludeTandaTerima] = useState<boolean>(true);
  const [a4IncludeSlipGaji, setA4IncludeSlipGaji] = useState<boolean>(true);
  const [a4IncludeKwitansi, setA4IncludeKwitansi] = useState<boolean>(false);
  const [a4IncludeSignatures, setA4IncludeSignatures] = useState<boolean>(true);
  const [a4KwitansiTax, setA4KwitansiTax] = useState<KwitansiTaxConfig>({
    taxMode: "WITH_TAX",
    ppnPct: 0,
    ppnBasis: "EXCLUSIVE",
    pphType: "PPH21",
    pphPct: 0.5,
  });
  const [a4IncludeTransport, setA4IncludeTransport] = useState<boolean>(false);
  const [a4RecipientMode, setA4RecipientMode] = useState<RecipientMode>("MANUAL");
  const [a4InvoiceNo, setA4InvoiceNo] = useState<string>("");
  const [a4InvoicePpnPct, setA4InvoicePpnPct] = useState<number>(0);
  const [a4DitagihkanKepada, setA4DitagihkanKepada] = useState<string>("Yayasan Maleo Talenta Cendekia");
  const [a4BankName, setA4BankName] = useState<string>(profile.lpdBankName || "");
  const [a4BankAccount, setA4BankAccount] = useState<string>(DEFAULT_SNT_KORWIL_PROFILE.rekening);
  const [a4BankHolder, setA4BankHolder] = useState<string>(DEFAULT_SNT_KORWIL_PROFILE.nama);
  const [a4DibayarkanOleh, setA4DibayarkanOleh] = useState<string>(DEFAULT_ROBOTIC_PREPARER_LABEL);
  const [a4SlipDisiapkanOleh, setA4SlipDisiapkanOleh] = useState<string>("");
  const [a4TanggalCetak, setA4TanggalCetak] = useState<string>("2026-10-30");
  const [customA4RowsByKey, setCustomA4RowsByKey] = useState<Record<string, MonthlyHonorReceiptRow[]>>({});
  const [savingRowPdfId, setSavingRowPdfId] = useState<string | null>(null);
  const [batchEvidenceProgress, setBatchEvidenceProgress] = useState<{ done: number; total: number } | null>(null);
  const [selectedDriveKeysByScope, setSelectedDriveKeysByScope] = useState<
    Record<string, Record<string, true>>
  >({});

  const toggleDriveSelection = (scopeKey: string, itemKey: string) => {
    setSelectedDriveKeysByScope((prev) => {
      const cur = { ...(prev[scopeKey] || {}) };
      if (cur[itemKey]) delete cur[itemKey];
      else cur[itemKey] = true;
      return { ...prev, [scopeKey]: cur };
    });
  };

  const setDriveSelectionBatch = (scopeKey: string, itemKeys: string[]) => {
    setSelectedDriveKeysByScope((prev) => {
      const next: Record<string, true> = {};
      for (const k of itemKeys) next[k] = true;
      return { ...prev, [scopeKey]: next };
    });
  };

  const clearDriveSelection = (scopeKey: string) => {
    setSelectedDriveKeysByScope((prev) => {
      if (!prev[scopeKey] || Object.keys(prev[scopeKey]).length === 0) return prev;
      const next = { ...prev };
      delete next[scopeKey];
      return next;
    });
  };

  // ==================== STATE KHUSUS PER LOKASI SNT: SEWA RUMAH (B.3b), PINDAH FASIL (B.3a) & PERJADIN KORWIL (B.2a/2b/2c) ====================
  const [sewaIncludeKontrak, setSewaIncludeKontrak] = useState<boolean>(true);
  const [sewaLocationFilter, setSewaLocationFilter] = useState<string>("SPLIT_ALL_LOCATIONS");
  const [travelLocationFilter, setTravelLocationFilter] = useState<string>("SPLIT_ALL_LOCATIONS");
  const [hddIncludeBast, setHddIncludeBast] = useState<boolean>(true);
  const [uploadingKepsekTtdIdx, setUploadingKepsekTtdIdx] = useState<number | null>(null);
  const [hddBastDraft, setHddBastDraft] = useState<BastBarangDraft>(() => {
    const base = getDefaultBastHddDraft(fasilitators);
    const saved = evidenceDrafts["EVIDENCE_BAST_7C"] as Partial<BastBarangDraft> | undefined;
    if (!saved || typeof saved !== "object") return base;
    return {
      ...base,
      ...saved,
      items:
        Array.isArray(saved.items) && saved.items.length > 0
          ? saved.items.map((it, idx) => {
              const fallback = base.items[idx] || base.items[0];
              const kepsekDefault = getDefaultKepalaSekolahByLocation(it.lokasi || fallback?.lokasi);
              return {
                ...fallback,
                ...it,
                namaSekolah: it.namaSekolah ?? kepsekDefault?.namaSekolah ?? fallback?.namaSekolah ?? "",
                kepalaSekolahNama:
                  it.kepalaSekolahNama ?? kepsekDefault?.kepalaSekolahNama ?? fallback?.kepalaSekolahNama ?? "",
                kepalaSekolahNip:
                  it.kepalaSekolahNip ?? kepsekDefault?.kepalaSekolahNip ?? fallback?.kepalaSekolahNip ?? "",
                kepalaSekolahTtdUrl: it.kepalaSekolahTtdUrl ?? "",
              };
            })
          : base.items,
    };
  });

  const handleUploadKepsekTtd = async (itemIdx: number, file: File) => {
    setUploadingKepsekTtdIdx(itemIdx);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("folder", "signatures");
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok || !data?.url) {
        throw new Error(data?.error || "Gagal mengunggah gambar TTD Kepala Sekolah.");
      }
      setHddBastDraft((p) => ({
        ...p,
        items: p.items.map((x, xi) =>
          xi === itemIdx ? { ...x, kepalaSekolahTtdUrl: String(data.url) } : x
        ),
      }));
      setBanner({
        type: "ok",
        text: "TTD Kepala Sekolah terunggah. Klik Simpan Draft agar tersimpan permanen.",
      });
    } catch (err) {
      setBanner({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal upload TTD Kepala Sekolah.",
      });
    } finally {
      setUploadingKepsekTtdIdx(null);
    }
  };
  const [sewaDraftsByLoc, setSewaDraftsByLoc] = useState<Record<string, SewaRumahContractDraft>>(() => {
    const savedByLoc = evidenceDrafts["EVIDENCE_SEWA_RUMAH_BY_LOC"] as
      | Record<string, Partial<SewaRumahContractDraft>>
      | undefined;
    const legacySaved = evidenceDrafts["EVIDENCE_SEWA_RUMAH"] as
      | Partial<SewaRumahContractDraft>
      | undefined;
    const base = getDefaultSewaRumahDraft();
    const map: Record<string, SewaRumahContractDraft> = {};
    SNT_WILAYAH_2_LOCATIONS.forEach((loc, idx) => {
      const matchedFasil = pickPrimaryWilayah2Facilitator(fasilitators, loc.id);
      const fromSaved = savedByLoc?.[loc.id];
      const fromLegacy =
        legacySaved && matchWilayah2LocationId(legacySaved.lokasiSnt) === loc.id
          ? legacySaved
          : undefined;
      const savedHasTtd = Boolean(
        fromSaved?.namaFasilitator &&
          fasilitators.some(
            (f) =>
              f.namaLengkap === fromSaved.namaFasilitator &&
              Boolean(f.ttdUrl && f.ttdUrl.trim())
          )
      );
      const resolvedFasilName = savedHasTtd
        ? fromSaved?.namaFasilitator || matchedFasil?.namaLengkap || ""
        : matchedFasil?.namaLengkap || fromSaved?.namaFasilitator || "";
      const resolvedSewaRecMode: RecipientMode =
        fromSaved?.recipientMode && fromSaved.recipientMode !== "BLANK"
          ? fromSaved.recipientMode
          : resolvedFasilName || fromSaved?.namaPemilik
            ? "MANUAL"
            : "BLANK";
      map[loc.id] = {
        ...base,
        lokasiSnt: loc.label,
        nomorKontrak: `PKS-SEWA/SNT-W2/2026/${String(idx + 1).padStart(3, "0")}`,
        ...(fromLegacy || {}),
        ...(fromSaved || {}),
        namaFasilitator: resolvedFasilName,
        recipientMode: resolvedSewaRecMode,
      };
    });
    return map;
  });

  const activeSewaLocId = SNT_WILAYAH_2_LOCATIONS.some((l) => l.id === sewaLocationFilter)
    ? sewaLocationFilter
    : SNT_WILAYAH_2_LOCATIONS[0].id;
  const activeSewaDraft = sewaDraftsByLoc[activeSewaLocId] || getDefaultSewaRumahDraft();
  const updateActiveSewaDraft = (patch: Partial<SewaRumahContractDraft>) => {
    setSewaDraftsByLoc((prev) => ({
      ...prev,
      [activeSewaLocId]: { ...(prev[activeSewaLocId] || getDefaultSewaRumahDraft()), ...patch },
    }));
  };

  // ==================== INDEKS TRANSAKSI REAL & PELAPORAN DB PER KODE RAB ====================
  const realExpensesByRabCode = useMemo(() => {
    const map = new Map<string, SntExpenseRecord[]>();
    for (const cat of categories || []) {
      for (const item of cat.items || []) {
        const codeKey = (item.code || "").trim().toLowerCase();
        const existing = map.get(codeKey) || [];
        const realApproved = (item.expenses || []).filter(
          (e) =>
            (!e.status || e.status === "APPROVED") &&
            normalizeExpenseRealizationType(e.realizationType) === "REAL"
        );
        map.set(codeKey, [...existing, ...realApproved]);
      }
    }
    return map;
  }, [categories]);

  const pelaporanExpensesByRabCode = useMemo(() => {
    const map = new Map<string, SntExpenseRecord[]>();
    for (const cat of categories || []) {
      for (const item of cat.items || []) {
        const codeKey = (item.code || "").trim().toLowerCase();
        const existing = map.get(codeKey) || [];
        const pelaporanApproved = (item.expenses || []).filter(
          (e) =>
            !cancelledExpenseIds[e.id] &&
            (!e.status || e.status === "APPROVED") &&
            normalizeExpenseRealizationType(e.realizationType) === "PELAPORAN"
        );
        map.set(codeKey, [...existing, ...pelaporanApproved]);
      }
    }
    return map;
  }, [categories, cancelledExpenseIds]);

  // ==================== STATE GENERIK UNTUK SEMUA POS RAB (23 POS) ====================
  const [posDrafts, setPosDrafts] = useState<Record<string, GenericEvidenceDraft>>(() => {
    const map: Record<string, GenericEvidenceDraft> = {};
    for (const meta of RAB_POS_CATALOG) {
      if (meta.code === "4") continue;
      const freshDefault = buildDefaultRabPosDraft(meta.code, profile, fasilitators);
      const isActualTicketPos = isActualTicketTransportPos(meta.code);
      const realList = realExpensesByRabCode.get(meta.code.toLowerCase()) || [];
      const pelaporanList = pelaporanExpensesByRabCode.get(meta.code.toLowerCase()) || [];
      const defaultRealPenerima =
        meta.code.toLowerCase() === "3a" ? "" : DEFAULT_SNT_KORWIL_PROFILE.nama;
      const realItems = isActualTicketPos
        ? buildRealExpenseLineItems(realList, meta.shortTitle, defaultRealPenerima)
        : [];
      const bkuPelaporanItems =
        !isActualTicketPos && pelaporanList.length > 0
          ? buildBkuPelaporanLineItems(
              pelaporanList,
              meta.shortTitle,
              meta.code,
              fasilitators,
              freshDefault.slipNamaPenerima || DEFAULT_SNT_KORWIL_PROFILE.nama
            )
          : [];
      const defaultWithReal: GenericEvidenceDraft =
        isActualTicketPos && realItems.length > 0
          ? {
              ...freshDefault,
              items: realItems,
              includeReceiptAttachments: true,
              recipientMode: "MANUAL",
              periodeLabel: "September – Desember 2026 (Data Pengeluaran Riil & Lampiran Bukti)",
            }
          : bkuPelaporanItems.length > 0
            ? {
                ...freshDefault,
                items: bkuPelaporanItems,
                includeReceiptAttachments:
                  freshDefault.includeReceiptAttachments ??
                  bkuPelaporanItems.some((it) => Boolean(it.receiptUrls && it.receiptUrls.length > 0)),
                recipientMode: "MANUAL",
                tanggalDokumen:
                  bkuPelaporanItems[bkuPelaporanItems.length - 1]?.tanggal ||
                  freshDefault.tanggalDokumen,
                periodeLabel: "September – Desember 2026",
              }
            : freshDefault;

      const saved = evidenceDrafts[`EVIDENCE_RAB_${meta.code}`];
      if (saved && typeof saved === "object" && Array.isArray((saved as Record<string, unknown>).items)) {
        const savedDraft = saved as unknown as GenericEvidenceDraft;
        // Auto-upgrade legacy B.3b draft (4 baris gabungan 6 lokasi) menjadi 24 baris per lokasi SNT
        const isLegacyCombinedSewa =
          meta.code === "3b" &&
          savedDraft.items.length <= 4 &&
          savedDraft.items.every((it) => !matchWilayah2LocationId(it.lokasi));
        // Auto-upgrade legacy B.6a / B.6b draft (6 baris tanggal 2026-11-26 tanpa nama fasil) menjadi 18 baris sesuai BKU
        const isLegacySixRowKompetisi =
          (meta.code === "6a" || meta.code === "6b") &&
          savedDraft.items.length === 6 &&
          savedDraft.items.every(
            (it) => it.tanggal === "2026-11-26" && !(it.penerima || "").trim()
          );
        // Auto-upgrade Pos Transportasi PP (B.2a & B.3a) ke data tiket aktual RIIL bila draft lama belum memuat transaksi riil
        const isLegacyGenericKorwilTravel =
          isActualTicketPos &&
          realItems.length > 0 &&
          !savedDraft.items.some((it) => it.id.startsWith("real-") || (it.receiptUrls && it.receiptUrls.length > 0));
        // Auto-sinkronkan 16 Pos non-tiket dengan data PELAPORAN BKU di DB bila draft tersimpan belum memakai data BKU atau jumlah/nominalnya sudah usang
        const savedTotal = savedDraft.items.reduce((s, it) => s + (Number(it.nominal) || 0), 0);
        const bkuTotal = bkuPelaporanItems.reduce((s, it) => s + (Number(it.nominal) || 0), 0);
        const isStaleComparedToBku =
          !isActualTicketPos &&
          bkuPelaporanItems.length > 0 &&
          (!savedDraft.items.every((it) => it.id.startsWith("db-")) ||
            savedDraft.items.length !== bkuPelaporanItems.length ||
            Math.abs(savedTotal - bkuTotal) > 10);

        const mergedSavedItems = savedDraft.items.map((it) => {
          if (isActualTicketPos && it.id.startsWith("real-")) {
            const live = realItems.find((r) => r.id === it.id);
            if (!live) return it;
            const liveUrls = live.receiptUrls || [];
            const savedUrls = it.receiptUrls || [];
            const mergedUrls = Array.from(new Set([...liveUrls, ...savedUrls]));
            return {
              ...it,
              receiptUrls: mergedUrls.length > 0 ? mergedUrls : undefined,
            };
          }
          if (!isActualTicketPos && it.id.startsWith("db-")) {
            const live = bkuPelaporanItems.find((r) => r.id === it.id);
            if (!live) return it;
            return {
              ...it,
              noDokumen: it.noDokumen || live.noDokumen,
              receiptUrls:
                it.receiptUrls && it.receiptUrls.length > 0 ? it.receiptUrls : live.receiptUrls,
            };
          }
          return it;
        });
        const newLiveRealItems = isActualTicketPos
          ? realItems.filter((live) => !mergedSavedItems.some((it) => it.id === live.id))
          : [];

        const baseItems =
          isStaleComparedToBku
            ? bkuPelaporanItems
            : isLegacyCombinedSewa || isLegacySixRowKompetisi
              ? defaultWithReal.items
              : isLegacyGenericKorwilTravel
                ? realItems
                : [...mergedSavedItems, ...newLiveRealItems];

        const shouldApplyDefaultBkuTax =
          savedDraft.kwitansiTaxMode === undefined && freshDefault.kwitansiTaxMode === "WITH_TAX";

        const mergedDraft: GenericEvidenceDraft = {
          ...defaultWithReal,
          ...savedDraft,
          ...(isLegacySixRowKompetisi || isStaleComparedToBku
            ? {
                recipientMode: "MANUAL" as const,
                includePphColumn: false,
                periodeLabel: defaultWithReal.periodeLabel,
                tanggalDokumen: defaultWithReal.tanggalDokumen,
              }
            : {}),
          ...(isLegacySixRowKompetisi
            ? {
                monthlyPrintFilter: "SPLIT_EACH_MONTH" as const,
                catatan: freshDefault.catatan,
              }
            : {}),
          ...(shouldApplyDefaultBkuTax
            ? {
                kwitansiTaxMode: freshDefault.kwitansiTaxMode,
                kwitansiPpnPct: freshDefault.kwitansiPpnPct,
                kwitansiPpnBasis: freshDefault.kwitansiPpnBasis,
                kwitansiPphType: freshDefault.kwitansiPphType,
                kwitansiPphPct: freshDefault.kwitansiPphPct,
              }
            : {}),
          items: baseItems,
          includeReceiptAttachments: isLegacyGenericKorwilTravel
            ? true
            : (savedDraft.includeReceiptAttachments ?? (isActualTicketPos ? true : defaultWithReal.includeReceiptAttachments)),
        };
        // Pastikan default profil & tujuan rekening Korwil (dan Admin untuk A.5) terisi bila draft lama masih kosong/lama
        const isBlank = (v?: string) => !v || v.trim() === "" || v.trim() === "-";
        const isLegacyGenericBank =
          isBlank(mergedDraft.bankAccount) ||
          mergedDraft.bankHolder?.trim().toUpperCase() === "MALEO TALENTA CENDEKIA" ||
          mergedDraft.bankHolder?.trim().toLowerCase() === "lpd jully tjindrawan robotik";
        if (isLegacyGenericBank) {
          mergedDraft.bankName = freshDefault.bankName;
          mergedDraft.bankAccount = freshDefault.bankAccount;
          mergedDraft.bankHolder = freshDefault.bankHolder;
        }
        if (isBlank(mergedDraft.slipNamaPenerima) || (meta.code === "5" && mergedDraft.slipNamaPenerima?.toLowerCase().includes("bagian administrasi"))) {
          mergedDraft.slipNamaPenerima = freshDefault.slipNamaPenerima;
        }
        if (isBlank(mergedDraft.slipNpwpNik)) {
          mergedDraft.slipNpwpNik = freshDefault.slipNpwpNik;
        }
        // Auto-upgrade nomor & tanggal Invoice Paket RE Pos B.4a/4b/4c ke revisi INV/RE/2026/IX/001 (9 September 2026)
        if (meta.code === "4a" || meta.code === "4b" || meta.code === "4c") {
          if (
            isBlank(mergedDraft.invoiceNo) ||
            mergedDraft.invoiceNo?.trim() === "INV/RE/2026/XII/001" ||
            mergedDraft.invoiceNo?.includes("/SNT-W2")
          ) {
            mergedDraft.invoiceNo = RE_PACKAGE_INVOICE_PRESETS.B4_PELATIHAN.defaultNoInvoice;
          }
          if (isBlank(mergedDraft.roboticInvoiceDate)) {
            mergedDraft.roboticInvoiceDate = RE_PACKAGE_INVOICE_PRESETS.B4_PELATIHAN.defaultTanggal;
          }
        }
        // Auto-upgrade draft Pos A.2 lama (pagu 141 jt / 112 jt / tanpa PPh 23) ke Rp 65.000.000 (13 modul × Rp 5.000.000) + Invoice RE & Kwitansi Maleo
        if (meta.code === "2") {
          const isLegacyA2 =
            mergedDraft.invoiceNo?.includes("/SNT-W2") ||
            savedTotal === 141176471 ||
            savedTotal === 112941177;
          if (isLegacyA2) {
            mergedDraft.invoiceNo = RE_PACKAGE_INVOICE_PRESETS.A2_MODUL.defaultNoInvoice;
            mergedDraft.kopSurat = "robotic";
            mergedDraft.useRoboticPackageInvoice = true;
            mergedDraft.includeDaftarTandaTerima = false;
            mergedDraft.includeInvoice = true;
            mergedDraft.includeKwitansi = true;
            mergedDraft.kwitansiTaxMode = "WITH_TAX";
            mergedDraft.kwitansiPphType = "PPH23";
            mergedDraft.kwitansiPphPct = 2;
            mergedDraft.jatuhTempo = RE_PACKAGE_INVOICE_PRESETS.A2_MODUL.defaultJatuhTempo;
            mergedDraft.periodeLabel = "Oktober 2026";
            mergedDraft.tanggalDokumen = "2026-10-30";
            if (!isStaleComparedToBku && bkuPelaporanItems.length === 0) {
              mergedDraft.items = freshDefault.items;
            }
          }
          if (isBlank(mergedDraft.roboticInvoiceDate)) {
            mergedDraft.roboticInvoiceDate = RE_PACKAGE_INVOICE_PRESETS.A2_MODUL.defaultTanggal;
          }
          if (mergedDraft.kwitansiPphType !== "PPH23" && mergedDraft.kwitansiTaxMode !== "NON_TAX") {
            mergedDraft.kwitansiTaxMode = "WITH_TAX";
            mergedDraft.kwitansiPphType = "PPH23";
            mergedDraft.kwitansiPphPct = 2;
          }
        }
        mergedDraft.slipRekening = "";
        if (
          isBlank(mergedDraft.slipDisiapkanOleh) ||
          mergedDraft.slipDisiapkanOleh?.trim() === DEFAULT_ROBOTIC_PREPARER_LABEL
        ) {
          mergedDraft.slipDisiapkanOleh = DEFAULT_SNT_ADMIN_PROFILE.nama;
        }
        if (meta.code === "3" || meta.code === "5") {
          mergedDraft.items = mergedDraft.items.map((it) => ({
            ...it,
            penerima: isBlank(it.penerima) ? mergedDraft.slipNamaPenerima || "" : it.penerima,
          }));
        }
        if (meta.code === "3b") {
          const allEmptyPenerima = mergedDraft.items.every((it) => isBlank(it.penerima));
          if (mergedDraft.recipientMode === "BLANK" && allEmptyPenerima) {
            mergedDraft.recipientMode = "MANUAL";
          }
          mergedDraft.items = mergedDraft.items.map((it) => {
            if (!isBlank(it.penerima)) return it;
            const locId = matchWilayah2LocationId(it.lokasi) || matchWilayah2LocationId(it.uraian);
            const fasil = locId ? pickPrimaryWilayah2Facilitator(fasilitators, locId) : undefined;
            return {
              ...it,
              penerima: fasil?.namaLengkap || it.penerima || "",
            };
          });
        }
        // Auto-upgrade nomor kwitansi format garis miring lama atau nomor pratinjau lama (< 20) ke rentang booking aktif
        const isLegacyDraftKwtNo = (docNo?: string) => {
          const s = (docNo || "").trim();
          if (!s) return false;
          if (/^KWT?\//i.test(s)) return true;
          const m = s.match(/^KWT\.\d{4}\.\d{2}\.\d{2}\.(\d+)$/i);
          return Boolean(m && Number(m[1]) > 0 && Number(m[1]) < 20);
        };
        if (isLegacyDraftKwtNo(mergedDraft.kuitansiNoPrefix)) {
          mergedDraft.kuitansiNoPrefix = formatKwitansiNumber(mergedDraft.tanggalDokumen, nextBookedSeq);
        }
        mergedDraft.items = mergedDraft.items.map((it, idx) =>
          isLegacyDraftKwtNo(it.noDokumen)
            ? { ...it, noDokumen: formatKwitansiNumber(it.tanggal || mergedDraft.tanggalDokumen, nextBookedSeq + idx) }
            : it
        );
        map[meta.code] = mergedDraft;
      } else {
        if (meta.code === "3b") {
          map[meta.code] = {
            ...defaultWithReal,
            recipientMode: "MANUAL",
            items: defaultWithReal.items.map((it) => {
              const locId = matchWilayah2LocationId(it.lokasi) || matchWilayah2LocationId(it.uraian);
              const fasil = locId ? pickPrimaryWilayah2Facilitator(fasilitators, locId) : undefined;
              return {
                ...it,
                penerima: it.penerima || fasil?.namaLengkap || "",
              };
            }),
          };
        } else {
          map[meta.code] = defaultWithReal;
        }
      }
    }
    return map;
  });

  const activeMeta = getRabPosMeta(activeRabCode);
  const currentDraft =
    posDrafts[activeRabCode] || buildDefaultRabPosDraft(activeRabCode, profile, fasilitators);

  const updateCurrentDraft = (updater: (prev: GenericEvidenceDraft) => GenericEvidenceDraft) => {
    setPosDrafts((prev) => ({
      ...prev,
      [activeRabCode]: updater(
        prev[activeRabCode] || buildDefaultRabPosDraft(activeRabCode, profile, fasilitators)
      ),
    }));
  };

  // ==================== FILTER SIDEBAR 23 POS RAB ====================
  const filteredCatalog = useMemo(() => {
    const q = sidebarSearch.trim().toLowerCase();
    return RAB_POS_CATALOG.filter((m) => {
      if (sidebarGroup === "W2_18" && !isWilayah2ExclusiveRabCode(m.code)) return false;
      if ((sidebarGroup === "A" || sidebarGroup === "B") && m.group !== sidebarGroup) return false;
      if (!q) return true;
      return (
        m.displayCode.toLowerCase().includes(q) ||
        m.code.toLowerCase().includes(q) ||
        m.shortTitle.toLowerCase().includes(q) ||
        m.fullTitle.toLowerCase().includes(q)
      );
    });
  }, [sidebarSearch, sidebarGroup]);

  const catalogGroupA = filteredCatalog.filter((m) => m.group === "A");
  const catalogGroupB = filteredCatalog.filter((m) => m.group === "B");

  // ==================== COMPUTED POS A.4 (FASILITATOR) ====================
  const rabUnitA4Sheet = useMemo(
    () => buildMonthlyRabUnitHonorReceipt(a4Month, rekaps, fasilitators),
    [a4Month, rekaps, fasilitators]
  );
  const dbA4Sheet = useMemo(
    () => buildMonthlyFacilitatorHonorReceipt(rekaps, a4Month),
    [rekaps, a4Month]
  );
  const a4StateKey = `${a4PricingMode}:${a4Month}`;

  const activeA4Rows: MonthlyHonorReceiptRow[] = useMemo(() => {
    if (customA4RowsByKey[a4StateKey]) return customA4RowsByKey[a4StateKey];
    const savedKey = `EVIDENCE_HONOR_FASIL_${a4PricingMode}_${a4Month}`;
    const saved = evidenceDrafts[savedKey];
    if (saved && Array.isArray((saved as { rows?: MonthlyHonorReceiptRow[] }).rows)) {
      return (saved as { rows: MonthlyHonorReceiptRow[] }).rows;
    }
    return a4PricingMode === "REAL_JP" ? dbA4Sheet.rows : rabUnitA4Sheet.rows;
  }, [customA4RowsByKey, a4StateKey, evidenceDrafts, a4PricingMode, a4Month, dbA4Sheet.rows, rabUnitA4Sheet.rows]);

  const activeA4Sheet = useMemo(
    () => ({
      monthKey: a4Month,
      monthLabel: getMonthLabelId(a4Month),
      pricingMode: a4PricingMode,
      rows: activeA4Rows,
      totalJpIntra: activeA4Rows.reduce((s, r) => s + (Number(r.jpIntra) || 0), 0),
      totalJpEkstra: activeA4Rows.reduce((s, r) => s + (Number(r.jpEkstra) || 0), 0),
      totalJP: activeA4Rows.reduce((s, r) => s + (Number(r.totalJP) || 0), 0),
      totalHonor: activeA4Rows.reduce((s, r) => s + (Number(r.totalHonor) || 0), 0),
      totalTransport: activeA4Rows.reduce((s, r) => s + (Number(r.totalTransport) || 0), 0),
    }),
    [a4Month, a4PricingMode, activeA4Rows]
  );

  // ==================== HELPERS ====================
  const openHtmlWindow = (html: string) => {
    const w = window.open("", "_blank");
    if (!w) {
      notify("Popup diblokir browser. Izinkan popup untuk mencetak / menyimpan PDF.");
      return;
    }
    const baseTag = `<base href="${window.location.origin}/" />`;
    const htmlWithBase = html.includes("<head>")
      ? html.replace("<head>", `<head>\n  ${baseTag}`)
      : html;
    w.document.open();
    w.document.write(htmlWithBase);
    w.document.close();
  };

  const formatShortDateId = (iso?: string | null) => {
    if (!iso) return "";
    const ymd = String(iso).slice(0, 10);
    const parts = ymd.split("-");
    if (parts.length !== 3) return ymd;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  };

  const checkA4RowRecorded = (row: MonthlyHonorReceiptRow, monthKey: string) => {
    const localKey = `honor:PELAPORAN:${monthKey}:${row.id}`;
    if ((Number(row.totalHonor) || 0) <= 0) {
      return {
        isRecorded: false,
        count: 0,
        expenseIds: [] as string[],
        recordedDate: null as string | null,
        noKwitansi: null as string | null,
        localKey,
      };
    }
    const list = pelaporanExpensesByRabCode.get("4") || [];
    const monthLabelLower = getMonthLabelId(monthKey).toLowerCase();
    const lokasiLower = (row.lokasi || "").trim().toLowerCase();
    const matches = list.filter((e) => {
      const desc = (e.description || "").toLowerCase();
      return (
        lokasiLower.length > 0 &&
        desc.includes(lokasiLower) &&
        (desc.includes(monthLabelLower) || desc.includes(monthKey.toLowerCase()))
      );
    });
    const localRec = newlyRecordedMap[localKey];
    const expenseIds = Array.from(
      new Set([
        ...matches.map((m) => m.id),
        ...(localRec?.expenseId && !cancelledExpenseIds[localRec.expenseId] ? [localRec.expenseId] : []),
      ])
    );
    const count = Math.max(matches.length, localRec ? 1 : 0);
    const noKwitansi = (matches[0] ? getValidKwitansiNumber(matches[0]) : null) || localRec?.noKwitansi || null;
    const recordedDate =
      (matches[0]?.date ? String(matches[0].date).slice(0, 10) : null) || localRec?.date || null;
    return { isRecorded: count > 0, count, expenseIds, recordedDate, noKwitansi, localKey };
  };

  const checkGenericLineRecorded = (
    rabCode: string,
    rowId: string,
    description: string,
    amount: number,
    lokasi?: string
  ) => {
    const codeKey = (rabCode || "").trim().toLowerCase();
    const localKey = `gen:PELAPORAN:${codeKey}:${rowId}`;
    const list = pelaporanExpensesByRabCode.get(codeKey) || [];
    const claimedByOtherRows = new Set<string>();
    if (codeKey === activeRabCode.trim().toLowerCase()) {
      for (const other of currentDraft.items) {
        if (!other || other.id === rowId) continue;
        if (other.id.startsWith("db-")) {
          claimedByOtherRows.add(other.id.slice(3));
        }
        const otherLocalKey = `gen:PELAPORAN:${codeKey}:${other.id}`;
        const otherLocal = newlyRecordedMap[otherLocalKey];
        if (otherLocal?.expenseId && !cancelledExpenseIds[otherLocal.expenseId]) {
          claimedByOtherRows.add(otherLocal.expenseId);
        }
      }
    }
    const { matches, coveredByFullPosSpj } = matchGenericSpjRecordedExpenses(list, {
      rowId,
      description,
      amount,
      lokasi,
      totalDraftRows: currentDraft.items.length,
      rabBudget: activeMeta.rabBudget,
      excludeExpenseIds: claimedByOtherRows,
    });
    const localRec = newlyRecordedMap[localKey];
    const expenseIds = Array.from(
      new Set([
        ...matches.map((m) => m.id),
        ...(localRec?.expenseId && !cancelledExpenseIds[localRec.expenseId] ? [localRec.expenseId] : []),
      ])
    );
    const count = Math.max(matches.length, localRec ? 1 : 0);
    const noKwitansi = (matches[0] ? getValidKwitansiNumber(matches[0]) : null) || localRec?.noKwitansi || null;
    const recordedDate =
      (matches[0]?.date ? String(matches[0].date).slice(0, 10) : null) || localRec?.date || null;
    return {
      isRecorded: count > 0,
      coveredByFullPosSpj,
      count,
      expenseIds,
      recordedDate,
      noKwitansi,
      localKey,
    };
  };

  const checkLocationGroupRecorded = (
    rabCode: string,
    group: Pick<SntLocationItemGroup, "locationId" | "locationLabel" | "items"> & {
      groupKey?: string;
      executionDate?: string;
    }
  ) => {
    const codeKey = (rabCode || "").trim().toLowerCase();
    const isPerjadinByDate = isPerjadinKorwilPos(codeKey) && Boolean(group.executionDate);
    const localKey = `loc:PELAPORAN:${codeKey}:${group.groupKey || group.locationId}`;
    const list = pelaporanExpensesByRabCode.get(codeKey) || [];

    const itemMatchIds: string[] = [];
    let firstKwt: string | null = null;
    let firstDate: string | null = null;
    for (const it of group.items) {
      const desc = it.uraian || activeMeta.shortTitle;
      const rec = checkGenericLineRecorded(rabCode, it.id, desc, it.nominal, it.lokasi);
      if (!rec.coveredByFullPosSpj) {
        for (const id of rec.expenseIds) itemMatchIds.push(id);
        if (!firstKwt && rec.noKwitansi) firstKwt = rec.noKwitansi;
        if (!firstDate && rec.recordedDate) firstDate = rec.recordedDate;
      }
    }

    const allLocMatches = list.filter((e) => {
      const resolved = resolveEvidenceItemLocation({
        lokasi: e.lokasiSnt || e.fasilitator?.lokasiSNT || "",
        uraian: e.description || "",
      });
      return resolved.id === group.locationId;
    });

    const locMatches = isPerjadinByDate
      ? itemMatchIds.length > 0
        ? allLocMatches.filter((e) => itemMatchIds.includes(e.id))
        : (() => {
            const groupDate = group.executionDate || "";
            const exactDateMatches = allLocMatches.filter(
              (e) => e.date && String(e.date).slice(0, 10) === groupDate
            );
            if (exactDateMatches.length > 0) return exactDateMatches;
            const groupPhase = detectPerjadinVisitPhase(
              groupDate,
              group.items.map((it) => it.uraian || "").join(" ")
            );
            const samePhaseMatches = allLocMatches.filter(
              (e) =>
                detectPerjadinVisitPhase(
                  e.date ? String(e.date).slice(0, 10) : "",
                  e.description || ""
                ) === groupPhase
            );
            if (samePhaseMatches.length > 0) return [samePhaseMatches[0]];
            return allLocMatches.slice(0, 1);
          })()
      : allLocMatches;

    const localRec = newlyRecordedMap[localKey];
    const expenseIds = Array.from(
      new Set([
        ...itemMatchIds,
        ...locMatches.map((m) => m.id),
        ...(localRec?.expenseId && !cancelledExpenseIds[localRec.expenseId] ? [localRec.expenseId] : []),
      ])
    );
    const noKwitansi =
      firstKwt ||
      (locMatches[0] ? getValidKwitansiNumber(locMatches[0]) : null) ||
      localRec?.noKwitansi ||
      null;
    const recordedDate =
      firstDate ||
      (locMatches[0]?.date ? String(locMatches[0].date).slice(0, 10) : null) ||
      localRec?.date ||
      null;
    const bkuTotal = locMatches.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const matchedBkuDesc =
      locMatches.length === 1 && locMatches[0]?.description
        ? String(locMatches[0].description).trim()
        : null;

    return {
      isRecorded: expenseIds.length > 0 || Boolean(localRec),
      expenseIds,
      bkuMatchesCount: locMatches.length,
      bkuTotal,
      noKwitansi,
      recordedDate,
      matchedBkuDesc,
      localKey,
    };
  };

  const activeGenericKwitansiTax: KwitansiTaxConfig = {
    taxMode: currentDraft.kwitansiTaxMode,
    ppnPct: currentDraft.kwitansiPpnPct ?? 0,
    ppnBasis: currentDraft.kwitansiPpnBasis || "EXCLUSIVE",
    pphType: currentDraft.kwitansiPphType || "NONE",
    pphPct: currentDraft.kwitansiPphPct ?? 0,
  };
  const activeKwitansiTax: KwitansiTaxConfig =
    activeRabCode === "4" ? a4KwitansiTax : activeGenericKwitansiTax;

  const handleSyncTaxToBku = async (
    items: Array<{ expenseId: string; amount: number }>,
    taxConfig: KwitansiTaxConfig,
    label: string,
    silent = false
  ) => {
    if (items.length === 0) return { syncedCount: 0, clearedCount: 0 };
    setIsSyncingTax(true);
    try {
      const res = await syncKwitansiTaxToSwakelolaBku({
        items,
        kwitansiTax: taxConfig,
      });
      if (!res.success) {
        if (!silent) {
          setBanner({ type: "err", text: res.error || "Gagal menyinkronkan pajak ke BKU." });
        }
        return { syncedCount: 0, clearedCount: 0 };
      }
      if (!silent) {
        setBanner({
          type: "ok",
          text:
            (res.syncedCount ?? 0) > 0
              ? `Pajak Kwitansi berhasil diterapkan ke BKU & Rekap Pajak untuk ${res.syncedCount} transaksi SPJ (${label}).`
              : `Mode Tanpa Pajak diterapkan ke BKU (${res.clearedCount ?? 0} transaksi SPJ dibersihkan dari potongan pajak otomatis).`,
        });
      }
      router.refresh();
      return {
        syncedCount: res.syncedCount ?? 0,
        clearedCount: res.clearedCount ?? 0,
      };
    } finally {
      setIsSyncingTax(false);
    }
  };

  const handleRecordLineToRab = async (
    rowKey: string,
    rabCode: string,
    date: string,
    description: string,
    amount: number,
    options?: { dedupeTokens?: string[]; localRecordKey?: string }
  ) => {
    if (amount <= 0) {
      setBanner({ type: "err", text: "Nominal harus lebih dari Rp 0 untuk dicatat ke Pelaporan RAB." });
      return;
    }
    if (
      !(await confirm(
        `Catat transaksi sebesar ${formatCurrency(amount)} ("${description}") ke Pos RAB ${activeMeta.displayCode} sebagai PELAPORAN (tidak mengubah transaksi Real Kas)?`
      ))
    ) {
      return;
    }
    setRecordingId(rowKey);
    setBanner(null);
    try {
      const res = await recordEvidenceToRabExpense({
        rabCode,
        date,
        description,
        amount,
        generateKwitansi: true,
        kwitansiOwner: "Yayasan Maleo Talenta Cendekia",
        kwitansiTax: activeKwitansiTax,
        realizationType: "PELAPORAN",
        dedupeTokens: options?.dedupeTokens,
      });
      if (!res.success) {
        if ("duplicate" in res && res.duplicate && options?.localRecordKey) {
          setNewlyRecordedMap((prev) => ({
            ...prev,
            [options.localRecordKey as string]: {
              expenseId: "existingExpenseId" in res ? res.existingExpenseId : undefined,
              noKwitansi: "existingNoKwitansi" in res ? res.existingNoKwitansi : null,
              date,
            },
          }));
        }
        setBanner({ type: "err", text: res.error || "Gagal mencatat ke Pelaporan RAB." });
        return;
      }
      if (options?.localRecordKey) {
        setNewlyRecordedMap((prev) => ({
          ...prev,
          [options.localRecordKey as string]: {
            expenseId: res.expenseId,
            noKwitansi: res.noKwitansi,
            date,
          },
        }));
      }
      const taxNote = "taxSyncedToBku" in res && res.taxSyncedToBku ? " · Pajak otomatis masuk BKU" : "";
      setBanner({
        type: "ok",
        text: `Berhasil mencatat ke Pos ${activeMeta.displayCode} sebagai PELAPORAN (${formatCurrency(amount)})${res.noKwitansi ? ` · ${res.noKwitansi}` : ""}${taxNote}.`,
      });
      router.refresh();
    } finally {
      setRecordingId(null);
    }
  };

  const handleBulkRecordSpj = async (
    actionKey: string,
    rabCode: string,
    entries: Array<{
      localRecordKey: string;
      date: string;
      description: string;
      amount: number;
      dedupeTokens?: string[];
    }>,
    label: string
  ) => {
    const valid = entries.filter((e) => e.amount > 0 && Boolean(e.description.trim()));
    if (valid.length === 0) {
      setBanner({ type: "err", text: "Tidak ada baris belum tercatat dengan nominal > Rp 0." });
      return;
    }
    const totalAmt = valid.reduce((s, e) => s + e.amount, 0);
    if (
      !(await confirm(
        `Catat ${valid.length} baris sekaligus (${formatCurrency(totalAmt)}) untuk ${label} ke Pos RAB ${activeMeta.displayCode} sebagai PELAPORAN (tidak mengubah transaksi Real Kas)?`
      ))
    ) {
      return;
    }
    setRecordingId(actionKey);
    setBanner(null);
    try {
      const res = await bulkRecordEvidenceToRabExpenses({
        rabCode,
        entries: valid,
        generateKwitansi: true,
        kwitansiOwner: "Yayasan Maleo Talenta Cendekia",
        kwitansiTax: activeKwitansiTax,
      });
      if (!res.success) {
        setBanner({ type: "err", text: res.error || "Gagal mencatat massal ke Pelaporan RAB." });
        return;
      }
      setNewlyRecordedMap((prev) => {
        const next = { ...prev };
        for (const item of res.created || []) {
          next[item.localRecordKey] = {
            expenseId: item.expenseId,
            noKwitansi: item.noKwitansi,
            date: item.date,
          };
        }
        for (const dup of res.duplicates || []) {
          next[dup.localRecordKey] = {
            expenseId: dup.existingExpenseId,
            noKwitansi: dup.existingNoKwitansi,
            date: dup.date,
          };
        }
        return next;
      });
      const createdCount = res.createdCount ?? 0;
      const dupCount = res.skippedDuplicateCount ?? 0;
      const taxCount = res.taxSyncedCount ?? 0;
      const taxNote = taxCount > 0 ? ` · ${taxCount} pajak otomatis masuk BKU` : "";
      setBanner({
        type: "ok",
        text:
          createdCount > 0
            ? `Berhasil mencatat ${createdCount} baris ke Pos ${activeMeta.displayCode} sebagai PELAPORAN (${formatCurrency(totalAmt)})${dupCount > 0 ? ` · ${dupCount} sudah tercatat sebelumnya` : ""}${taxNote}.`
            : `Semua ${dupCount} baris sudah tercatat sebelumnya pada Pos ${activeMeta.displayCode} (PELAPORAN).`,
      });
      router.refresh();
    } finally {
      setRecordingId(null);
    }
  };

  const handleCancelSpjEntries = async (
    actionKey: string,
    expenseIds: string[],
    localKeys: string[],
    label: string
  ) => {
    const uniqueIds = Array.from(new Set(expenseIds.filter(Boolean)));
    if (uniqueIds.length === 0) {
      setBanner({
        type: "err",
        text: "ID transaksi SPJ belum tersinkron. Muat ulang halaman lalu coba batalkan kembali.",
      });
      return;
    }
    if (
      !(await confirm(
        `Batalkan status Masuk SPJ (PELAPORAN) untuk ${label}?\n\nTransaksi PELAPORAN dan nomor kwitansi SPJ terkait akan dihapus agar Anda bisa memperbaiki data atau mengubah tanggal, lalu klik "+ SPJ" kembali.\nTransaksi Real Kas tidak terpengaruh.`
      ))
    ) {
      return;
    }
    setCancellingId(actionKey);
    setBanner(null);
    try {
      const res = await cancelEvidenceRabExpenses({ expenseIds: uniqueIds });
      if (!res.success) {
        setBanner({ type: "err", text: res.error || "Gagal membatalkan status Masuk SPJ." });
        return;
      }
      const removedIds = res.deletedIds && res.deletedIds.length > 0 ? res.deletedIds : uniqueIds;
      setCancelledExpenseIds((prev) => {
        const next = { ...prev };
        for (const id of removedIds) next[id] = true;
        return next;
      });
      if (localKeys.length > 0) {
        setNewlyRecordedMap((prev) => {
          const next = { ...prev };
          for (const k of localKeys) delete next[k];
          return next;
        });
      }
      const kwtNote =
        res.deletedKwitansiNumbers && res.deletedKwitansiNumbers.length > 0
          ? ` · Kwitansi dilepas: ${res.deletedKwitansiNumbers.slice(0, 2).join(", ")}${res.deletedKwitansiNumbers.length > 2 ? ` (+${res.deletedKwitansiNumbers.length - 2})` : ""}`
          : "";
      setBanner({
        type: "ok",
        text: `Status Masuk SPJ dibatalkan untuk ${label} (${res.deletedCount ?? removedIds.length} transaksi${kwtNote}). Silakan ubah tanggal atau perbaiki data lalu klik "+ SPJ" kembali.`,
      });
      router.refresh();
    } finally {
      setCancellingId(null);
    }
  };

  const handleSaveCurrentDraft = async () => {
    setIsSaving(true);
    setBanner(null);
    try {
      if (activeRabCode === "4") {
        const templateCode = `EVIDENCE_HONOR_FASIL_${a4PricingMode}_${a4Month}`;
        const content = {
          pricingMode: a4PricingMode,
          rows: activeA4Rows,
          tanggalCetak: a4TanggalCetak,
          kwitansiTax: a4KwitansiTax,
          slipDisiapkanOleh: a4SlipDisiapkanOleh,
          includeSignatures: a4IncludeSignatures,
        };
        const res = await saveSntReportDraft({
          templateCode,
          periodKey: a4Month,
          title: activeMeta.fullTitle,
          content,
        });
        if (!res.success) {
          setBanner({ type: "err", text: res.error || "Gagal menyimpan draft Pos A.4." });
          return;
        }
        onDraftSaved(templateCode, a4Month, content);
        const a4RecordedItems = activeA4Rows.flatMap((row) => {
          const rec = checkA4RowRecorded(row, a4Month);
          return rec.isRecorded
            ? rec.expenseIds.map((expenseId) => ({
                expenseId,
                amount: Number(row.totalHonor) || 0,
              }))
            : [];
        });
        let taxSuffix = "";
        if (a4RecordedItems.length > 0) {
          const syncRes = await handleSyncTaxToBku(
            a4RecordedItems,
            a4KwitansiTax,
            `Pos A.4 ${getMonthLabelId(a4Month)}`,
            true
          );
          if (syncRes.syncedCount > 0) {
            taxSuffix = ` · ${syncRes.syncedCount} pajak SPJ tersinkron ke BKU`;
          }
        }
        setBanner({
          type: "ok",
          text: `Draft Pos A.4 (${getMonthLabelId(a4Month)}) berhasil disimpan${taxSuffix}.`,
        });
        return;
      }

      if (activeRabCode === "3b") {
        await saveSntReportDraft({
          templateCode: "EVIDENCE_SEWA_RUMAH_BY_LOC",
          periodKey: "DEFAULT",
          title: "Kontrak Sewa Rumah Fasilitator Per Lokasi SNT (B.3b)",
          content: sewaDraftsByLoc as unknown as Record<string, unknown>,
        });
        onDraftSaved(
          "EVIDENCE_SEWA_RUMAH_BY_LOC",
          "DEFAULT",
          sewaDraftsByLoc as unknown as Record<string, unknown>
        );
      }

      if (activeRabCode === "7c") {
        await saveSntReportDraft({
          templateCode: "EVIDENCE_BAST_7C",
          periodKey: "DEFAULT",
          title: "BAST Penyimpanan Hardisk Eksternal 1 TB (Pos B.7c)",
          content: hddBastDraft as unknown as Record<string, unknown>,
        });
        onDraftSaved(
          "EVIDENCE_BAST_7C",
          "DEFAULT",
          hddBastDraft as unknown as Record<string, unknown>
        );
      }

      const templateCode = `EVIDENCE_RAB_${activeRabCode}`;
      const content = currentDraft as unknown as Record<string, unknown>;
      const res = await saveSntReportDraft({
        templateCode,
        periodKey: "DEFAULT",
        title: activeMeta.fullTitle,
        content,
      });
      if (!res.success) {
        setBanner({ type: "err", text: res.error || `Gagal menyimpan draft ${activeMeta.displayCode}.` });
        return;
      }
      onDraftSaved(templateCode, "DEFAULT", content);
      const genRecordedItems = currentDraft.items.flatMap((it) => {
        const desc = it.uraian || activeMeta.shortTitle;
        const rec = checkGenericLineRecorded(activeRabCode, it.id, desc, it.nominal);
        return rec.isRecorded
          ? rec.expenseIds.map((expenseId) => ({
              expenseId,
              amount: Number(it.nominal) || 0,
            }))
          : [];
      });
      let genTaxSuffix = "";
      if (genRecordedItems.length > 0) {
        const syncRes = await handleSyncTaxToBku(
          genRecordedItems,
          activeGenericKwitansiTax,
          activeMeta.displayCode,
          true
        );
        if (syncRes.syncedCount > 0) {
          genTaxSuffix = ` · ${syncRes.syncedCount} pajak SPJ tersinkron ke BKU`;
        }
      }
      setBanner({
        type: "ok",
        text: `Draft ${activeMeta.displayCode} (${activeMeta.shortTitle}) berhasil disimpan ke database${genTaxSuffix}.`,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handlePrintActivePos = () => {
    if (activeRabCode === "4") {
      if (!a4IncludeInvoice && !a4IncludeTandaTerima && !a4IncludeSlipGaji && !a4IncludeKwitansi) {
        setBanner({ type: "err", text: "Centang minimal 1 jenis dokumen (Invoice / Tanda Terima / Slip Gaji / Kwitansi) sebelum mencetak." });
        return;
      }
      if (
        a4IncludeKwitansi &&
        a4KwitansiTax.taxMode === "WITH_TAX" &&
        ((Number(a4KwitansiTax.ppnPct) || 0) > 0 || (Number(a4KwitansiTax.pphPct) || 0) > 0)
      ) {
        const a4RecordedItems = activeA4Rows.flatMap((row) => {
          const rec = checkA4RowRecorded(row, a4Month);
          return rec.isRecorded
            ? rec.expenseIds.map((expenseId) => ({
                expenseId,
                amount: Number(row.totalHonor) || 0,
              }))
            : [];
        });
        if (a4RecordedItems.length > 0) {
          void handleSyncTaxToBku(
            a4RecordedItems,
            a4KwitansiTax,
            `Pos A.4 ${getMonthLabelId(a4Month)}`,
            true
          );
        }
      }
      if (a4PrintMode === "SINGLE_MONTH") {
        const kwitansiNumbersByRow: Record<number, string> = {};
        activeA4Sheet.rows.forEach((row, idx) => {
          const rec = checkA4RowRecorded(row, a4Month);
          if (rec.noKwitansi) kwitansiNumbersByRow[idx] = rec.noKwitansi;
        });
        const html = renderMonthlyFacilitatorHonorPdfHtml({
          sheet: activeA4Sheet,
          profile,
          fasilitators,
          kopSuratOverride: a4KopSurat,
          includeTransportColumn: a4IncludeTransport,
          recipientMode: a4RecipientMode,
          tanggalCetak: a4TanggalCetak,
          includeInvoice: a4IncludeInvoice,
          includeTandaTerima: a4IncludeTandaTerima,
          includeSlipGaji: a4IncludeSlipGaji,
          slipDisiapkanOleh: a4SlipDisiapkanOleh,
          slipRangeStart,
          includeKwitansi: a4IncludeKwitansi,
          includeSignatures: a4IncludeSignatures,
          kwitansiTax: a4KwitansiTax,
          kwitansiStartSeq: nextBookedSeq,
          kwitansiNumbersByRow,
          dibayarkanOleh: a4DibayarkanOleh,
          invoiceNo: a4InvoiceNo,
          ppnPct: a4InvoicePpnPct,
          ditagihkanKepada: a4DitagihkanKepada,
          bankName: a4BankName,
          bankAccount: a4BankAccount,
          bankHolder: a4BankHolder,
        });
        openHtmlWindow(html);
        return;
      }
      if (a4PrintMode === "SPLIT_ALL_MONTHS") {
        let runningSeq = nextBookedSeq;
        const monthInputs = SNT_HONOR_MONTH_OPTIONS.map((m) => {
          const key = `${a4PricingMode}:${m.key}`;
          const saved = evidenceDrafts[`EVIDENCE_HONOR_FASIL_${a4PricingMode}_${m.key}`];
          const rows =
            customA4RowsByKey[key] ||
            (saved && Array.isArray((saved as { rows?: MonthlyHonorReceiptRow[] }).rows)
              ? (saved as { rows: MonthlyHonorReceiptRow[] }).rows
              : a4PricingMode === "RAB_SATUAN"
                ? buildMonthlyRabUnitHonorReceipt(m.key, rekaps, fasilitators).rows
                : buildMonthlyFacilitatorHonorReceipt(rekaps, m.key).rows);
          const kwitansiNumbersByRow: Record<number, string> = {};
          rows.forEach((row, idx) => {
            const rec = checkA4RowRecorded(row, m.key);
            if (rec.noKwitansi) kwitansiNumbersByRow[idx] = rec.noKwitansi;
          });
          const monthStartSeq = runningSeq;
          runningSeq += rows.length;
          return {
            sheet: {
              monthKey: m.key,
              monthLabel: m.label,
              pricingMode: a4PricingMode,
              rows,
              totalJpIntra: rows.reduce((s, r) => s + (Number(r.jpIntra) || 0), 0),
              totalJpEkstra: rows.reduce((s, r) => s + (Number(r.jpEkstra) || 0), 0),
              totalJP: rows.reduce((s, r) => s + (Number(r.totalJP) || 0), 0),
              totalHonor: rows.reduce((s, r) => s + (Number(r.totalHonor) || 0), 0),
              totalTransport: rows.reduce((s, r) => s + (Number(r.totalTransport) || 0), 0),
            },
            profile,
            fasilitators,
            kopSuratOverride: a4KopSurat,
            includeTransportColumn: a4IncludeTransport,
            recipientMode: a4RecipientMode,
            tanggalCetak: m.bkuPayDate,
            includeInvoice: a4IncludeInvoice,
            includeTandaTerima: a4IncludeTandaTerima,
            includeSlipGaji: a4IncludeSlipGaji,
            slipDisiapkanOleh: a4SlipDisiapkanOleh,
            slipRangeStart,
            includeKwitansi: a4IncludeKwitansi,
            includeSignatures: a4IncludeSignatures,
            kwitansiTax: a4KwitansiTax,
            kwitansiStartSeq: monthStartSeq,
            kwitansiNumbersByRow,
            dibayarkanOleh: a4DibayarkanOleh,
            ppnPct: a4InvoicePpnPct,
            ditagihkanKepada: a4DitagihkanKepada,
            bankName: a4BankName,
            bankAccount: a4BankAccount,
            bankHolder: a4BankHolder,
          };
        });
        openHtmlWindow(renderMultiMonthFacilitatorHonorPdfHtml(monthInputs));
        return;
      }
      // COMBINED_ALL: gabungkan semua bulan Sep–Des menjadi 1 rekap gabungan
      const combinedRows: MonthlyHonorReceiptRow[] = [];
      const combinedKwitansiNumbersByRow: Record<number, string> = {};
      for (const m of SNT_HONOR_MONTH_OPTIONS) {
        const key = `${a4PricingMode}:${m.key}`;
        const saved = evidenceDrafts[`EVIDENCE_HONOR_FASIL_${a4PricingMode}_${m.key}`];
        const rows =
          customA4RowsByKey[key] ||
          (saved && Array.isArray((saved as { rows?: MonthlyHonorReceiptRow[] }).rows)
            ? (saved as { rows: MonthlyHonorReceiptRow[] }).rows
            : a4PricingMode === "RAB_SATUAN"
              ? buildMonthlyRabUnitHonorReceipt(m.key, rekaps, fasilitators).rows
              : buildMonthlyFacilitatorHonorReceipt(rekaps, m.key).rows);
        for (const r of rows) {
          const rec = checkA4RowRecorded(r, m.key);
          if (rec.noKwitansi) {
            combinedKwitansiNumbersByRow[combinedRows.length] = rec.noKwitansi;
          }
          combinedRows.push({ ...r, lokasi: `${r.lokasi} (${m.short})` });
        }
      }
      openHtmlWindow(
        renderMonthlyFacilitatorHonorPdfHtml({
          sheet: {
            monthKey: "2026-09",
            monthLabel: "September – Desember 2026 (4 Bulan)",
            pricingMode: a4PricingMode,
            rows: combinedRows,
            totalJpIntra: combinedRows.reduce((s, r) => s + (Number(r.jpIntra) || 0), 0),
            totalJpEkstra: combinedRows.reduce((s, r) => s + (Number(r.jpEkstra) || 0), 0),
            totalJP: combinedRows.reduce((s, r) => s + (Number(r.totalJP) || 0), 0),
            totalHonor: combinedRows.reduce((s, r) => s + (Number(r.totalHonor) || 0), 0),
            totalTransport: combinedRows.reduce((s, r) => s + (Number(r.totalTransport) || 0), 0),
          },
          profile,
          fasilitators,
          kopSuratOverride: a4KopSurat,
          includeTransportColumn: a4IncludeTransport,
          recipientMode: a4RecipientMode,
          tanggalCetak: a4TanggalCetak,
          includeInvoice: a4IncludeInvoice,
          includeTandaTerima: a4IncludeTandaTerima,
          includeSlipGaji: a4IncludeSlipGaji,
          slipDisiapkanOleh: a4SlipDisiapkanOleh,
          slipRangeStart,
          includeKwitansi: a4IncludeKwitansi,
          includeSignatures: a4IncludeSignatures,
          kwitansiTax: a4KwitansiTax,
          kwitansiStartSeq: nextBookedSeq,
          kwitansiNumbersByRow: combinedKwitansiNumbersByRow,
          dibayarkanOleh: a4DibayarkanOleh,
          invoiceNo: a4InvoiceNo,
          ppnPct: a4InvoicePpnPct,
          ditagihkanKepada: a4DitagihkanKepada,
          bankName: a4BankName,
          bankAccount: a4BankAccount,
          bankHolder: a4BankHolder,
        })
      );
      return;
    }

    const anyDocChecked =
      Boolean(currentDraft.includeInvoice) ||
      Boolean(currentDraft.includeDaftarTandaTerima) ||
      Boolean(currentDraft.includeSlipGaji) ||
      Boolean(currentDraft.includeKwitansi) ||
      Boolean(currentDraft.includeReceiptAttachments && activeReceiptUrls.length > 0) ||
      (activeRabCode === "3b" && sewaIncludeKontrak) ||
      (activeRabCode === "7c" && hddIncludeBast);

    if (!anyDocChecked) {
      setBanner({
        type: "err",
        text: "Centang minimal 1 jenis dokumen (Invoice / Tanda Terima / Slip Gaji / Kwitansi) sebelum mencetak.",
      });
      return;
    }

    if (
      currentDraft.includeKwitansi &&
      activeGenericKwitansiTax.taxMode === "WITH_TAX" &&
      ((Number(activeGenericKwitansiTax.ppnPct) || 0) > 0 ||
        (Number(activeGenericKwitansiTax.pphPct) || 0) > 0)
    ) {
      const genRecordedItems = currentDraft.items.flatMap((it) => {
        const desc = it.uraian || activeMeta.shortTitle;
        const rec = checkGenericLineRecorded(activeRabCode, it.id, desc, it.nominal);
        return rec.isRecorded
          ? rec.expenseIds.map((expenseId) => ({
              expenseId,
              amount: Number(it.nominal) || 0,
            }))
          : [];
      });
      if (genRecordedItems.length > 0) {
        void handleSyncTaxToBku(
          genRecordedItems,
          activeGenericKwitansiTax,
          activeMeta.displayCode,
          true
        );
      }
    }

    // Khusus Pos B.3b (Bantuan Sewa Rumah): cetak per lokasi SNT (1 lokasi terpilih atau pisah 6 lokasi)
    if (activeRabCode === "3b" && sewaLocationFilter !== "ALL_COMBINED") {
      const targetLocs =
        sewaLocationFilter === "SPLIT_ALL_LOCATIONS"
          ? [...SNT_WILAYAH_2_LOCATIONS]
          : SNT_WILAYAH_2_LOCATIONS.filter((l) => l.id === sewaLocationFilter);

      const bundles = targetLocs.map((loc) => {
        const locItems = currentDraft.items.filter(
          (it) =>
            (matchWilayah2LocationId(it.lokasi) || matchWilayah2LocationId(it.uraian)) === loc.id
        );
        const fallbackFasil = pickPrimaryWilayah2Facilitator(fasilitators, loc.id);
        const locSewa = sewaDraftsByLoc[loc.id] || {
          ...getDefaultSewaRumahDraft(),
          lokasiSnt: loc.label,
          namaFasilitator: fallbackFasil?.namaLengkap || "",
        };
        const effectiveFasil = locSewa.namaFasilitator?.trim() || fallbackFasil?.namaLengkap || "";
        const itemsWithOwner = locItems.map((it) => ({
          ...it,
          lokasi: it.lokasi && it.lokasi !== "Wilayah 2" ? it.lokasi : loc.label,
          penerima: it.penerima?.trim() || locSewa.namaPemilik?.trim() || effectiveFasil || "",
        }));
        const hasAnyNamedRecipient = itemsWithOwner.some((it) => Boolean(it.penerima?.trim()));
        const effectiveRecMode: RecipientMode =
          currentDraft.recipientMode === "MANUAL" ||
          (hasAnyNamedRecipient && currentDraft.recipientMode !== "BLANK")
            ? "MANUAL"
            : currentDraft.recipientMode;
        const effectiveTandaTerimaPenerima =
          targetLocs.length === 1 && currentDraft.tandaTerimaPenerima?.trim()
            ? currentDraft.tandaTerimaPenerima
            : undefined;
        return {
          type: activeMeta.pdfDocType,
          draft: {
            ...currentDraft,
            recipientMode: effectiveRecMode,
            tandaTerimaPenerima: effectiveTandaTerimaPenerima,
            judulDokumen: `Bantuan Sewa Rumah / Kost Fasilitator — ${loc.label}${effectiveFasil ? ` (${effectiveFasil})` : ""}`,
            items: itemsWithOwner,
          },
          includeKwitansiSlips: Boolean(currentDraft.includeSlipGaji || currentDraft.includeKwitansi),
          prependPagesHtml: sewaIncludeKontrak
            ? [
                buildSewaRumahContractPageHtml(
                  {
                    ...locSewa,
                    namaFasilitator: effectiveFasil,
                    recipientMode: locSewa.namaPemilik?.trim() ? "MANUAL" : effectiveRecMode,
                  },
                  profile,
                  {
                    fasilitators,
                    includeSignatures: currentDraft.includeSignatures !== false,
                  }
                ),
              ]
            : undefined,
        };
      });

      const title =
        targetLocs.length === 1
          ? `Bantuan Sewa Rumah Fasilitator — ${targetLocs[0].label}`
          : "Bantuan Sewa Rumah Fasilitator — Per Lokasi SNT (6 Lokasi)";
      openHtmlWindow(
        renderMultiBundleGenericEvidencePdfHtml(bundles, profile, title, fasilitators, slipRangeStart)
      );
      return;
    }

    // Khusus Pos B.3a (Transport Pindah Fasilitator) & Perjalanan Dinas Korwil (B.2a/B.2b/B.2c):
    // dikelompokkan berdasarkan Lokasi SNT sesuai pelaporan BKU.
    if (isSntLocationGroupedPos(activeRabCode) && travelLocationFilter !== "SPLIT_ALL_LOCATIONS") {
      const grouped = groupEvidenceItemsBySntLocation(currentDraft.items);
      const selectedGroup = grouped.find((g) => g.locationId === travelLocationFilter);
      if (!selectedGroup || selectedGroup.items.length === 0) {
        setBanner({
          type: "err",
          text: `Tidak ada baris transaksi Pos ${activeMeta.displayCode} untuk lokasi SNT terpilih.`,
        });
        return;
      }
      const { html } = buildLocationGroupPdf(selectedGroup);
      openHtmlWindow(html);
      return;
    }

    const effectiveCombinedDraft: GenericEvidenceDraft =
      activeRabCode === "3b"
        ? {
            ...currentDraft,
            items: currentDraft.items.map((it) => {
              const locId =
                matchWilayah2LocationId(it.lokasi) || matchWilayah2LocationId(it.uraian);
              const locSewa = locId ? sewaDraftsByLoc[locId] : undefined;
              const fallbackFasil = locId
                ? pickPrimaryWilayah2Facilitator(fasilitators, locId)?.namaLengkap
                : "";
              return {
                ...it,
                penerima:
                  it.penerima?.trim() ||
                  locSewa?.namaPemilik?.trim() ||
                  locSewa?.namaFasilitator?.trim() ||
                  fallbackFasil ||
                  "",
              };
            }),
          }
        : currentDraft;

    const prependPagesHtml =
      activeRabCode === "3b" && sewaIncludeKontrak
        ? SNT_WILAYAH_2_LOCATIONS.map((loc) => {
            const fallbackFasil = pickPrimaryWilayah2Facilitator(fasilitators, loc.id)?.namaLengkap || "";
            const locSewa = sewaDraftsByLoc[loc.id] || {
              ...getDefaultSewaRumahDraft(),
              lokasiSnt: loc.label,
              namaFasilitator: fallbackFasil,
            };
            const effectiveFasil = locSewa.namaFasilitator?.trim() || fallbackFasil;
            return buildSewaRumahContractPageHtml(
              {
                ...locSewa,
                namaFasilitator: effectiveFasil,
                recipientMode: locSewa.namaPemilik?.trim()
                  ? "MANUAL"
                  : currentDraft.recipientMode,
              },
              profile,
              {
                fasilitators,
                includeSignatures: currentDraft.includeSignatures !== false,
              }
            );
          })
        : undefined;

    const appendPagesHtml =
      activeRabCode === "7c" && hddIncludeBast
        ? buildBastHddPagesHtml(hddBastDraft, profile, {
            kopSurat: currentDraft.kopSurat,
            showRabCode: currentDraft.showRabCode,
            fasilitators,
            includeSignatures: currentDraft.includeSignatures !== false,
          })
        : undefined;

    const effectivePrintFilter = effectiveCombinedDraft.monthlyPrintFilter || "ALL";
    if (effectivePrintFilter.startsWith("2026-")) {
      const monthSlices = expandDraftIntoMonthlySlices(
        effectiveCombinedDraft,
        effectivePrintFilter
      );
      if (
        monthSlices.length === 0 &&
        !prependPagesHtml?.length &&
        !appendPagesHtml?.length
      ) {
        const missingMonthLabel = getMonthLabelId(effectivePrintFilter);
        setBanner({
          type: "err",
          text: `Belum ada baris transaksi bulan ${missingMonthLabel} pada daftar rincian Pos ${activeMeta.displayCode}. Klik "Muat Rincian RAB" atau tambahkan baris ${missingMonthLabel} di bawah sebelum mencetak.`,
        });
        return;
      }
    }

    const html = renderGenericEvidencePdfHtml({
      type: activeMeta.pdfDocType,
      draft: effectiveCombinedDraft,
      profile,
      includeKwitansiSlips: Boolean(currentDraft.includeSlipGaji || currentDraft.includeKwitansi),
      prependPagesHtml,
      appendPagesHtml,
      fasilitators,
      slipRangeStart,
    });
    openHtmlWindow(html);
  };

  const buildSingleA4RowPdf = (row: MonthlyHonorReceiptRow, idx: number) => {
    const rec = checkA4RowRecorded(row, a4Month);
    const kwitansiNumbersByRow: Record<number, string> = {};
    if (rec.noKwitansi) kwitansiNumbersByRow[0] = rec.noKwitansi;
    const html = renderMonthlyFacilitatorHonorPdfHtml({
      sheet: {
        ...activeA4Sheet,
        rows: [row],
        totalJpIntra: Number(row.jpIntra) || 0,
        totalJpEkstra: Number(row.jpEkstra) || 0,
        totalJP: Number(row.totalJP) || 0,
        totalHonor: Number(row.totalHonor) || 0,
        totalTransport: Number(row.totalTransport) || 0,
      },
      profile,
      fasilitators,
      kopSuratOverride: a4KopSurat,
      includeTransportColumn: a4IncludeTransport,
      recipientMode: a4RecipientMode,
      tanggalCetak: a4TanggalCetak,
      includeInvoice: a4IncludeInvoice,
      includeTandaTerima: a4IncludeTandaTerima,
      includeSlipGaji: a4IncludeSlipGaji,
      slipDisiapkanOleh: a4SlipDisiapkanOleh,
      slipRangeStart: slipRangeStart + idx,
      includeKwitansi: a4IncludeKwitansi,
      includeSignatures: a4IncludeSignatures,
      kwitansiTax: a4KwitansiTax,
      kwitansiStartSeq: nextBookedSeq + idx,
      kwitansiNumbersByRow,
      dibayarkanOleh: a4DibayarkanOleh,
      invoiceNo: a4InvoiceNo,
      ppnPct: a4InvoicePpnPct,
      ditagihkanKepada: a4DitagihkanKepada,
      bankName: a4BankName,
      bankAccount: a4BankAccount,
      bankHolder: a4BankHolder,
    });
    const fileNameBase = formatBkuPdfTitle({
      uraian: `Honorarium Fasilitator ${row.lokasi} bulan ${activeA4Sheet.monthLabel}`,
      penerima: row.nama,
      rabDisplayCode: "A.4",
    });
    return { html, fileNameBase, rec };
  };

  const handlePrintSingleA4Row = (row: MonthlyHonorReceiptRow, idx: number) => {
    const { html } = buildSingleA4RowPdf(row, idx);
    openHtmlWindow(html);
  };

  const handleSaveSingleA4RowEvidence = async (
    row: MonthlyHonorReceiptRow,
    idx: number,
    downloadCopy = true
  ) => {
    const { html, fileNameBase, rec } = buildSingleA4RowPdf(row, idx);
    if (rec.expenseIds.length === 0) {
      setBanner({
        type: "err",
        text: `Baris ${row.lokasi} (${getMonthLabelId(a4Month)}) belum tercatat di SPJ DB. Klik + SPJ terlebih dahulu agar PDF dapat ditautkan ke transaksi.`,
      });
      return;
    }
    setSavingRowPdfId(`a4-${row.id}`);
    setBanner(null);
    try {
      const res = await generateAndAttachEvidencePdf({
        html,
        fileNameBase,
        expenseIds: rec.expenseIds,
        downloadCopy,
        driveMetadata: {
          rabCode: "A.4",
          tanggal: a4TanggalCetak,
          uraian: `Honorarium Fasilitator ${row.lokasi} bulan ${getMonthLabelId(a4Month)}`,
          penerima: row.nama,
          nominal: Number(row.totalHonor) || 0,
          noKwitansi: rec.noKwitansi || undefined,
          docType: "Slip Honor / Tanda Terima",
        },
      });
      if (!res.success) {
        setBanner({ type: "err", text: res.error || "Gagal menyimpan PDF bukti." });
        return;
      }
      setBanner({
        type: "ok",
        text: formatEvidenceSaveBanner(res),
      });
      router.refresh();
    } finally {
      setSavingRowPdfId(null);
    }
  };

  const buildSingleGenericRowPdf = (it: EvidenceLineItem) => {
    const lineDesc = it.uraian || activeMeta.shortTitle;
    const rec = checkGenericLineRecorded(activeRabCode, it.id, lineDesc, it.nominal, it.lokasi);
    const enrichedItem: EvidenceLineItem =
      activeRabCode === "3b"
        ? (() => {
            const locId = matchWilayah2LocationId(it.lokasi) || matchWilayah2LocationId(it.uraian);
            const locSewa = locId ? sewaDraftsByLoc[locId] : undefined;
            const fallbackFasil = locId
              ? pickPrimaryWilayah2Facilitator(fasilitators, locId)?.namaLengkap
              : "";
            return {
              ...it,
              penerima:
                it.penerima?.trim() ||
                locSewa?.namaPemilik?.trim() ||
                locSewa?.namaFasilitator?.trim() ||
                fallbackFasil ||
                "",
            };
          })()
        : it;
    const singleItemWithDoc: EvidenceLineItem = rec.noKwitansi
      ? { ...enrichedItem, noDokumen: rec.noKwitansi }
      : enrichedItem;
    const rowMonthKey = detectItemMonthKey(singleItemWithDoc);
    const rowMonthLabel = rowMonthKey
      ? SNT_HONOR_MONTH_OPTIONS.find((m) => m.key === rowMonthKey)?.label
      : undefined;
    const singleDraft: GenericEvidenceDraft = {
      ...currentDraft,
      monthlyPrintFilter: "ALL",
      periodeLabel: rowMonthLabel || currentDraft.periodeLabel,
      tanggalDokumen: singleItemWithDoc.tanggal || currentDraft.tanggalDokumen,
      items: [singleItemWithDoc],
    };

    const html = renderGenericEvidencePdfHtml({
      type: activeMeta.pdfDocType,
      draft: singleDraft,
      profile,
      includeKwitansiSlips: Boolean(currentDraft.includeSlipGaji || currentDraft.includeKwitansi),
      fasilitators,
      slipRangeStart,
    });
    const fileNameBase = formatBkuPdfTitle({
      uraian: enrichedItem.uraian || activeMeta.shortTitle,
      penerima: enrichedItem.penerima,
      rabDisplayCode: activeMeta.displayCode,
    });
    return { html, fileNameBase, rec };
  };

  const handlePrintSingleGenericRow = (it: EvidenceLineItem) => {
    const { html } = buildSingleGenericRowPdf(it);
    openHtmlWindow(html);
  };

  const handleSaveSingleGenericRowEvidence = async (
    it: EvidenceLineItem,
    downloadCopy = true
  ) => {
    const { html, fileNameBase, rec } = buildSingleGenericRowPdf(it);
    if (rec.expenseIds.length === 0) {
      setBanner({
        type: "err",
        text: `Baris "${it.uraian || activeMeta.shortTitle}" belum tercatat di SPJ DB. Klik + SPJ terlebih dahulu agar PDF dapat ditautkan.`,
      });
      return;
    }
    setSavingRowPdfId(`gen-${it.id}`);
    setBanner(null);
    try {
      const res = await generateAndAttachEvidencePdf({
        html,
        fileNameBase,
        expenseIds: rec.expenseIds,
        downloadCopy,
        driveMetadata: {
          rabCode: activeMeta.displayCode,
          tanggal: it.tanggal || currentDraft.tanggalDokumen,
          uraian: it.uraian || activeMeta.shortTitle,
          penerima: it.penerima || currentDraft.slipNamaPenerima || "",
          nominal: Number(it.nominal) || 0,
          noKwitansi: rec.noKwitansi || it.noDokumen || undefined,
          docType: activeMeta.defaultDocs.includeSlipGaji ? "Slip Honor" : "Kwitansi / Tanda Terima",
        },
      });
      if (!res.success) {
        setBanner({ type: "err", text: res.error || "Gagal menyimpan PDF bukti." });
        return;
      }
      setBanner({
        type: "ok",
        text: formatEvidenceSaveBanner(res),
      });
      router.refresh();
    } finally {
      setSavingRowPdfId(null);
    }
  };

  const buildLocationGroupPdf = (group: SntLocationItemGroup<EvidenceLineItem>) => {
    const locRec = checkLocationGroupRecorded(activeRabCode, group);
    const isPerjadinByDate = isPerjadinKorwilPos(activeRabCode) && Boolean(group.executionDate);
    const groupRecipient = resolveSntLocationGroupRecipient({
      rabCode: activeRabCode,
      group,
      fasilitators,
      fallbackName:
        activeRabCode === "3a"
          ? ""
          : currentDraft.slipNamaPenerima || DEFAULT_SNT_KORWIL_PROFILE.nama,
    });
    const groupItemsWithDoc = group.items.map((it, idx) =>
      idx === 0 && locRec.noKwitansi && !it.noDokumen
        ? { ...it, noDokumen: locRec.noKwitansi }
        : it
    );
    const groupTitle = isPerjadinByDate
      ? group.items.length === 1 && group.items[0]?.uraian?.trim()
        ? group.items[0].uraian.trim()
        : locRec.matchedBkuDesc ||
          `${buildSntLocationGroupTitle(activeRabCode, group.locationLabel)}${group.visitLabel ? ` (${group.visitLabel})` : ""}`
      : buildSntLocationGroupTitle(activeRabCode, group.locationLabel);
    const effectiveBkuDate = isPerjadinByDate
      ? group.executionDate || group.latestDate || locRec.recordedDate || currentDraft.tanggalDokumen
      : group.latestDate || currentDraft.tanggalDokumen;
    const dateTagForFile =
      isPerjadinByDate && effectiveBkuDate ? ` (${effectiveBkuDate})` : "";
    const groupDraft: GenericEvidenceDraft = {
      ...currentDraft,
      monthlyPrintFilter: "ALL",
      judulDokumen: `${activeMeta.shortTitle} — ${group.locationLabel}${isPerjadinByDate && group.visitLabel ? ` (${group.visitLabel})` : ""}`,
      tanggalDokumen: effectiveBkuDate,
      items: groupItemsWithDoc,
    };

    const html = renderGenericEvidencePdfHtml({
      type: activeMeta.pdfDocType,
      draft: groupDraft,
      profile,
      includeKwitansiSlips: Boolean(currentDraft.includeSlipGaji || currentDraft.includeKwitansi),
      fasilitators,
      slipRangeStart,
    });
    const fileNameBase = formatBkuPdfTitle({
      uraian: `${groupTitle}${dateTagForFile}`,
      penerima: groupRecipient,
      rabDisplayCode: activeMeta.displayCode,
    });
    return { html, fileNameBase, locRec, groupRecipient, groupTitle, effectiveBkuDate };
  };

  const handlePrintLocationGroup = (group: SntLocationItemGroup<EvidenceLineItem>) => {
    const { html } = buildLocationGroupPdf(group);
    openHtmlWindow(html);
  };

  const handleSaveLocationGroupEvidence = async (
    group: SntLocationItemGroup<EvidenceLineItem>,
    downloadCopy = true
  ) => {
    const { html, fileNameBase, locRec, groupRecipient, groupTitle, effectiveBkuDate } =
      buildLocationGroupPdf(group);
    if (locRec.expenseIds.length === 0) {
      setBanner({
        type: "err",
        text: `Lokasi SNT "${group.locationLabel}" (${activeMeta.displayCode}) belum terhubung ke transaksi SPJ DB. Klik + SPJ terlebih dahulu agar PDF dapat ditautkan.`,
      });
      return;
    }
    setSavingRowPdfId(`loc-${activeRabCode}-${group.groupKey || group.locationId}`);
    setBanner(null);
    try {
      const res = await generateAndAttachEvidencePdf({
        html,
        fileNameBase,
        expenseIds: locRec.expenseIds,
        downloadCopy,
        driveMetadata: {
          rabCode: activeMeta.displayCode,
          tanggal: effectiveBkuDate,
          uraian: groupTitle,
          penerima: groupRecipient,
          nominal:
            locRec.bkuMatchesCount === 1 && locRec.bkuTotal > 0
              ? locRec.bkuTotal
              : group.totalNominal,
          noKwitansi: locRec.noKwitansi || undefined,
          docType: "Kwitansi / Tanda Terima",
        },
      });
      if (!res.success) {
        setBanner({ type: "err", text: res.error || "Gagal menyimpan PDF bukti lokasi SNT." });
        return;
      }
      setBanner({
        type: "ok",
        text: formatEvidenceSaveBanner(res),
      });
      router.refresh();
    } finally {
      setSavingRowPdfId(null);
    }
  };

  const handleBatchSaveActivePosEvidence = async () => {
    if (activeRabCode === "4") {
      const a4ScopeKey = `4:${a4Month}`;
      const selectedA4Map = selectedDriveKeysByScope[a4ScopeKey] || {};
      const allRecordedRows = activeA4Rows
        .map((row, idx) => ({ row, idx, rowKey: row.id || `a4-${idx}`, rec: checkA4RowRecorded(row, a4Month) }))
        .filter((x) => x.rec.expenseIds.length > 0);
      const checkedRows = allRecordedRows.filter((x) => Boolean(selectedA4Map[x.rowKey]));
      const targetRows = checkedRows.length > 0 ? checkedRows : allRecordedRows;
      if (targetRows.length === 0) {
        setBanner({
          type: "err",
          text: `Belum ada baris Pos A.4 bulan ${getMonthLabelId(a4Month)} yang tercatat SPJ di DB.`,
        });
        return;
      }
      const ok = await confirm(
        checkedRows.length > 0
          ? `Generate PDF bertanda tangan untuk ${targetRows.length} lokasi TERPILIH Pos A.4 bulan ${getMonthLabelId(a4Month)}, simpan ke Bukti DB, lalu kirim ke Google Drive & Google Sheets?`
          : `Generate PDF bertanda tangan untuk semua ${targetRows.length} baris Pos A.4 bulan ${getMonthLabelId(a4Month)}, simpan ke Bukti DB, lalu kirim otomatis ke Google Drive & Google Sheets?`
      );
      if (!ok) return;

      setBatchEvidenceProgress({ done: 0, total: targetRows.length });
      setBanner(null);
      let okCount = 0;
      let failCount = 0;
      let driveOkCount = 0;
      let sheetMatchCount = 0;
      let driveQueueCount = 0;
      try {
        for (let i = 0; i < targetRows.length; i++) {
          const { row, idx } = targetRows[i];
          const { html, fileNameBase, rec } = buildSingleA4RowPdf(row, idx);
          const res = await generateAndAttachEvidencePdf({
            html,
            fileNameBase,
            expenseIds: rec.expenseIds,
            downloadCopy: false,
            driveMetadata: {
              rabCode: "A.4",
              tanggal: a4TanggalCetak,
              uraian: `Honorarium Fasilitator ${row.lokasi} bulan ${getMonthLabelId(a4Month)}`,
              penerima: row.nama,
              nominal: Number(row.totalHonor) || 0,
              noKwitansi: rec.noKwitansi || undefined,
              docType: "Slip Honor / Tanda Terima",
            },
          });
          if (res.success) {
            okCount += 1;
            if (res.driveUrl) driveOkCount += 1;
            if (res.driveSheetMatched) sheetMatchCount += 1;
            if (res.driveQueued) driveQueueCount += 1;
          } else {
            failCount += 1;
          }
          setBatchEvidenceProgress({ done: i + 1, total: targetRows.length });
        }
        if (checkedRows.length > 0 && failCount === 0) {
          clearDriveSelection(a4ScopeKey);
        }
        const driveSummary =
          driveOkCount > 0
            ? ` · ${driveOkCount} terunggah ke Google Drive (${sheetMatchCount} link terisi di Spreadsheet) & BKU Sendiri`
            : driveQueueCount > 0
              ? ` · ${driveQueueCount} masuk antrean Google Drive (offline)`
              : "";
        setBanner({
          type: failCount === 0 ? "ok" : "err",
          text:
            failCount === 0
              ? `Berhasil menyimpan ${okCount} PDF bukti Pos A.4 (${getMonthLabelId(a4Month)})${driveSummary}.`
              : `Tersimpan ${okCount} PDF bukti${driveSummary}, ${failCount} gagal.`,
        });
        router.refresh();
      } finally {
        setBatchEvidenceProgress(null);
      }
      return;
    }

    const activeMonthKey =
      (currentDraft.monthlyPrintFilter || "ALL").startsWith("2026-")
        ? currentDraft.monthlyPrintFilter
        : null;
    const candidateItems = currentDraft.items.filter((it) => {
      if (activeMonthKey && detectItemMonthKey(it) !== activeMonthKey) return false;
      if (
        isSntLocationGroupedPos(activeRabCode) &&
        travelLocationFilter !== "SPLIT_ALL_LOCATIONS" &&
        resolveEvidenceItemLocation(it).id !== travelLocationFilter
      ) {
        return false;
      }
      return true;
    });

    // Khusus Pos B.3a (per Lokasi SNT) & Perjalanan Dinas Korwil B.2a/B.2b/B.2c (per Tanggal Pelaksanaan sesuai BKU):
    if (isSntLocationGroupedPos(activeRabCode)) {
      const isPerjadinByDate = isPerjadinKorwilPos(activeRabCode);
      const selectedMap = selectedDriveKeysByScope[activeRabCode] || {};
      const allLocGroups = (
        isPerjadinByDate
          ? groupPerjadinItemsByExecutionDate(candidateItems)
          : groupEvidenceItemsBySntLocation(candidateItems)
      )
        .map((group) => ({
          group,
          grpKey: group.groupKey || group.locationId,
          locRec: checkLocationGroupRecorded(activeRabCode, group),
        }))
        .filter((x) => x.locRec.expenseIds.length > 0);
      const checkedLocGroups = allLocGroups.filter((x) => Boolean(selectedMap[x.grpKey]));
      const locGroups = checkedLocGroups.length > 0 ? checkedLocGroups : allLocGroups;

      if (locGroups.length === 0) {
        setBanner({
          type: "err",
          text: isPerjadinByDate
            ? `Belum ada tanggal pelaksanaan pada Pos ${activeMeta.displayCode} yang terhubung ke transaksi SPJ DB.`
            : `Belum ada lokasi SNT pada Pos ${activeMeta.displayCode} yang terhubung ke transaksi SPJ DB.`,
        });
        return;
      }
      const ok = await confirm(
        checkedLocGroups.length > 0
          ? isPerjadinByDate
            ? `Generate PDF bertanda tangan untuk ${locGroups.length} Tanggal Pelaksanaan TERPILIH pada Pos ${activeMeta.displayCode}, simpan ke Bukti DB, lalu kirim ke Google Drive & Google Sheets?`
            : `Generate PDF bertanda tangan untuk ${locGroups.length} Lokasi SNT TERPILIH pada Pos ${activeMeta.displayCode}, simpan ke Bukti DB, lalu kirim ke Google Drive & Google Sheets?`
          : isPerjadinByDate
            ? `Generate PDF bertanda tangan per Tanggal Pelaksanaan sesuai BKU untuk semua ${locGroups.length} pelaksanaan pada Pos ${activeMeta.displayCode}, simpan ke Bukti DB, lalu kirim otomatis ke Google Drive & Google Sheets?`
            : `Generate PDF bertanda tangan per Lokasi SNT (nama file = deskripsi BKU) untuk semua ${locGroups.length} Lokasi SNT pada Pos ${activeMeta.displayCode}, simpan ke Bukti DB, lalu kirim otomatis ke Google Drive & Google Sheets?`
      );
      if (!ok) return;

      setBatchEvidenceProgress({ done: 0, total: locGroups.length });
      setBanner(null);
      let okCount = 0;
      let failCount = 0;
      let driveOkCount = 0;
      let sheetMatchCount = 0;
      let driveQueueCount = 0;
      try {
        for (let i = 0; i < locGroups.length; i++) {
          const { group } = locGroups[i];
          const { html, fileNameBase, locRec, groupRecipient, groupTitle, effectiveBkuDate } =
            buildLocationGroupPdf(group);
          const res = await generateAndAttachEvidencePdf({
            html,
            fileNameBase,
            expenseIds: locRec.expenseIds,
            downloadCopy: false,
            driveMetadata: {
              rabCode: activeMeta.displayCode,
              tanggal: effectiveBkuDate,
              uraian: groupTitle,
              penerima: groupRecipient,
              nominal:
                locRec.bkuMatchesCount === 1 && locRec.bkuTotal > 0
                  ? locRec.bkuTotal
                  : group.totalNominal,
              noKwitansi: locRec.noKwitansi || undefined,
              docType: "Kwitansi / Tanda Terima",
            },
          });
          if (res.success) {
            okCount += 1;
            if (res.driveUrl) driveOkCount += 1;
            if (res.driveSheetMatched) sheetMatchCount += 1;
            if (res.driveQueued) driveQueueCount += 1;
          } else {
            failCount += 1;
          }
          setBatchEvidenceProgress({ done: i + 1, total: locGroups.length });
        }
        if (checkedLocGroups.length > 0 && failCount === 0) {
          clearDriveSelection(activeRabCode);
        }
        const driveSummary =
          driveOkCount > 0
            ? ` · ${driveOkCount} terunggah ke Google Drive (${sheetMatchCount} link terisi di Spreadsheet) & BKU Sendiri`
            : driveQueueCount > 0
              ? ` · ${driveQueueCount} masuk antrean Google Drive (offline)`
              : "";
        setBanner({
          type: failCount === 0 ? "ok" : "err",
          text:
            failCount === 0
              ? isPerjadinByDate
                ? `Berhasil menyimpan ${okCount} paket PDF per Tanggal Pelaksanaan BKU untuk Pos ${activeMeta.displayCode}${driveSummary}.`
                : `Berhasil menyimpan ${okCount} paket PDF per Lokasi SNT untuk Pos ${activeMeta.displayCode}${driveSummary}.`
              : `Tersimpan ${okCount} paket PDF${driveSummary}, ${failCount} gagal.`,
        });
        router.refresh();
      } finally {
        setBatchEvidenceProgress(null);
      }
      return;
    }

    const selectedGenericMap = selectedDriveKeysByScope[activeRabCode] || {};
    const allTargets = candidateItems
      .map((it) => ({
        it,
        rec: checkGenericLineRecorded(
          activeRabCode,
          it.id,
          it.uraian || activeMeta.shortTitle,
          it.nominal,
          it.lokasi
        ),
      }))
      .filter((x) => x.rec.expenseIds.length > 0);
    const checkedTargets = allTargets.filter((x) => Boolean(selectedGenericMap[x.it.id]));
    const targets = checkedTargets.length > 0 ? checkedTargets : allTargets;

    if (targets.length === 0) {
      setBanner({
        type: "err",
        text: `Belum ada baris Pos ${activeMeta.displayCode}${activeMonthKey ? ` (${getMonthLabelId(activeMonthKey)})` : ""} yang terhubung ke transaksi SPJ DB.`,
      });
      return;
    }
    const ok = await confirm(
      checkedTargets.length > 0
        ? `Generate PDF bertanda tangan untuk ${targets.length} baris TERPILIH Pos ${activeMeta.displayCode}${activeMonthKey ? ` bulan ${getMonthLabelId(activeMonthKey)}` : ""}, simpan ke Bukti DB, lalu kirim ke Google Drive & Google Sheets?`
        : `Generate PDF bertanda tangan (nama file = deskripsi BKU) untuk semua ${targets.length} baris Pos ${activeMeta.displayCode}${activeMonthKey ? ` bulan ${getMonthLabelId(activeMonthKey)}` : ""}, simpan ke Bukti DB, lalu kirim otomatis ke Google Drive & Google Sheets?`
    );
    if (!ok) return;

    setBatchEvidenceProgress({ done: 0, total: targets.length });
    setBanner(null);
    let okCount = 0;
    let failCount = 0;
    let driveOkCount = 0;
    let sheetMatchCount = 0;
    let driveQueueCount = 0;
    try {
      for (let i = 0; i < targets.length; i++) {
        const { it } = targets[i];
        const { html, fileNameBase, rec } = buildSingleGenericRowPdf(it);
        const res = await generateAndAttachEvidencePdf({
          html,
          fileNameBase,
          expenseIds: rec.expenseIds,
          downloadCopy: false,
          driveMetadata: {
            rabCode: activeMeta.displayCode,
            tanggal: it.tanggal || currentDraft.tanggalDokumen,
            uraian: it.uraian || activeMeta.shortTitle,
            penerima: it.penerima || currentDraft.slipNamaPenerima || "",
            nominal: Number(it.nominal) || 0,
            noKwitansi: rec.noKwitansi || it.noDokumen || undefined,
            docType: activeMeta.defaultDocs.includeSlipGaji ? "Slip Honor" : "Kwitansi / Tanda Terima",
          },
        });
        if (res.success) {
          okCount += 1;
          if (res.driveUrl) driveOkCount += 1;
          if (res.driveSheetMatched) sheetMatchCount += 1;
          if (res.driveQueued) driveQueueCount += 1;
        } else {
          failCount += 1;
        }
        setBatchEvidenceProgress({ done: i + 1, total: targets.length });
      }
      if (checkedTargets.length > 0 && failCount === 0) {
        clearDriveSelection(activeRabCode);
      }
      const driveSummary =
        driveOkCount > 0
          ? ` · ${driveOkCount} terunggah ke Google Drive (${sheetMatchCount} link terisi di Spreadsheet) & BKU Sendiri`
          : driveQueueCount > 0
            ? ` · ${driveQueueCount} masuk antrean Google Drive (offline)`
            : "";
      setBanner({
        type: failCount === 0 ? "ok" : "err",
        text:
          failCount === 0
            ? `Berhasil menyimpan ${okCount} PDF bukti Pos ${activeMeta.displayCode}${driveSummary}.`
            : `Tersimpan ${okCount} PDF bukti${driveSummary}, ${failCount} gagal.`,
      });
      router.refresh();
    } finally {
      setBatchEvidenceProgress(null);
    }
  };

  const handlePullRealFromDb = () => {
    const list = realExpensesByRabCode.get(activeRabCode.toLowerCase()) || [];
    if (list.length === 0) {
      setBanner({
        type: "err",
        text: `Belum ada transaksi pengeluaran RIIL (APPROVED) di Pos ${activeMeta.displayCode}.`,
      });
      return;
    }
    const defaultRealPenerima =
      activeRabCode.toLowerCase() === "3a"
        ? ""
        : currentDraft.slipNamaPenerima || DEFAULT_SNT_KORWIL_PROFILE.nama;
    const pulled = buildRealExpenseLineItems(
      list,
      activeMeta.shortTitle,
      defaultRealPenerima
    );
    const totalReceipts = resolvePrintableReceiptUrls(pulled.flatMap((it) => it.receiptUrls || [])).length;
    updateCurrentDraft((p) => ({
      ...p,
      items: pulled,
      recipientMode: "MANUAL",
      includeReceiptAttachments: totalReceipts > 0 ? true : p.includeReceiptAttachments,
      periodeLabel: "September – Desember 2026 (Data Pengeluaran Riil)",
    }));
    setBanner({
      type: "ok",
      text: `Berhasil memuat ${pulled.length} transaksi pengeluaran RIIL Pos ${activeMeta.displayCode} (${formatCurrency(pulled.reduce((s, it) => s + it.nominal, 0))}) beserta ${totalReceipts} lampiran receipt terupload.`,
    });
  };

  const handlePullPelaporanFromDb = () => {
    const list = pelaporanExpensesByRabCode.get(activeRabCode.toLowerCase()) || [];
    if (list.length === 0) {
      setBanner({
        type: "err",
        text: `Belum ada transaksi PELAPORAN di Pos ${activeMeta.displayCode}. Gunakan "Muat Rincian RAB" atau "Muat Preset Tahap I".`,
      });
      return;
    }
    const pulled = buildBkuPelaporanLineItems(
      list,
      activeMeta.shortTitle,
      activeRabCode,
      fasilitators,
      currentDraft.slipNamaPenerima || DEFAULT_SNT_KORWIL_PROFILE.nama
    ).map((item) => {
      if (activeRabCode === "3b" && !item.penerima?.trim()) {
        const locId = matchWilayah2LocationId(item.lokasi) || matchWilayah2LocationId(item.uraian);
        const fallbackSewaRec = locId
          ? sewaDraftsByLoc[locId]?.namaPemilik?.trim() ||
            sewaDraftsByLoc[locId]?.namaFasilitator?.trim() ||
            pickPrimaryWilayah2Facilitator(fasilitators, locId)?.namaLengkap ||
            ""
          : "";
        return { ...item, penerima: fallbackSewaRec };
      }
      return item;
    });
    const bkuTaxRule = resolveMaleoBkuTaxRule(activeRabCode, 1000000);
    const hasPulledRecipient = pulled.some((it) => Boolean(it.penerima?.trim()));
    const hasPulledReceipts = pulled.some((it) => Boolean(it.receiptUrls && it.receiptUrls.length > 0));
    updateCurrentDraft((p) => ({
      ...p,
      items: pulled,
      includeReceiptAttachments: hasPulledReceipts ? true : p.includeReceiptAttachments,
      recipientMode: hasPulledRecipient ? "MANUAL" : p.recipientMode,
      tanggalDokumen: pulled[pulled.length - 1]?.tanggal || p.tanggalDokumen,
      periodeLabel: "September – Desember 2026",
      kwitansiTaxMode: bkuTaxRule.taxMode,
      kwitansiPpnPct: bkuTaxRule.ppnPct,
      kwitansiPpnBasis: bkuTaxRule.ppnBasis,
      kwitansiPphType: bkuTaxRule.pphType,
      kwitansiPphPct: bkuTaxRule.pphPct,
    }));
    setBanner({
      type: "ok",
      text: `Berhasil menyinkronkan ${pulled.length} entri BKU PELAPORAN Pos ${activeMeta.displayCode} (${formatCurrency(pulled.reduce((s, it) => s + it.nominal, 0))}) beserta tarif pajak resmi BKU Utama.`,
    });
  };

  const activeReceiptUrls =
    activeRabCode === "4"
      ? []
      : resolvePrintableReceiptUrls(currentDraft.items.flatMap((it) => it.receiptUrls || []));

  const showReceiptCheckbox =
    activeRabCode !== "4" &&
    (isKorwilRealExpensePos(activeRabCode) || activeReceiptUrls.length > 0);

  // Ringkasan label dokumen yang dicentang untuk preview tombol Cetak
  const activeCheckedLabels = (() => {
    const arr: string[] = [];
    if (activeRabCode === "4") {
      if (a4IncludeInvoice) arr.push("Invoice");
      if (a4IncludeTandaTerima) arr.push("Tanda Terima");
      if (a4IncludeSlipGaji) arr.push("Slip Gaji");
      if (a4IncludeKwitansi) arr.push("Kwitansi");
      return arr;
    }
    if (activeRabCode === "3b" && sewaIncludeKontrak) arr.push("Kontrak Sewa");
    if (currentDraft.includeInvoice) arr.push("Invoice");
    if (currentDraft.includeDaftarTandaTerima) arr.push("Tanda Terima");
    if (currentDraft.includeSlipGaji) arr.push("Slip Gaji");
    if (currentDraft.includeKwitansi) arr.push("Kwitansi");
    if (activeRabCode === "7c" && hddIncludeBast) {
      arr.push(
        hddBastDraft.bastMode === "PER_LOKASI_FASIL" ? "BAST (6 Lokasi)" : "BAST Barang"
      );
    }
    if (currentDraft.includeReceiptAttachments && activeReceiptUrls.length > 0) {
      arr.push(`Lampiran Receipt (${activeReceiptUrls.length})`);
    }
    return arr;
  })();

  const renderSidebarCard = (meta: (typeof RAB_POS_CATALOG)[number]) => {
    const isActive = meta.code === activeRabCode;
    const isSaved =
      meta.code === "4"
        ? Boolean(evidenceDrafts[`EVIDENCE_HONOR_FASIL_${a4PricingMode}_${a4Month}`])
        : Boolean(evidenceDrafts[`EVIDENCE_RAB_${meta.code}`]);
    const pelaporanList = pelaporanExpensesByRabCode.get(meta.code.toLowerCase()) || [];
    const pelaporanSum = pelaporanList.reduce((s, e) => s + (Number(e.amount) || 0), 0);

    return (
      <button
        key={meta.code}
        type="button"
        onClick={() => {
          onSelectRabCode(meta.code);
          setTravelLocationFilter("SPLIT_ALL_LOCATIONS");
          setBanner(null);
        }}
        className={`w-full text-left px-3 py-2.5 rounded-xl border transition-all ${
          isActive
            ? "bg-emerald-50 border-emerald-500 shadow-xs ring-1 ring-emerald-400/50"
            : "bg-white border-slate-200 hover:bg-slate-50"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Badge
              variant="secondary"
              className={`text-[10px] font-bold shrink-0 px-1.5 py-0.5 ${
                isActive
                  ? "bg-emerald-700 text-white"
                  : meta.group === "A"
                    ? "bg-teal-100 text-teal-900"
                    : "bg-slate-100 text-slate-800"
              }`}
            >
              {meta.displayCode}
            </Badge>
            <span className={`text-xs font-bold truncate ${isActive ? "text-emerald-950" : "text-slate-800"}`}>
              {meta.shortTitle}
            </span>
          </div>
          <span className="text-[10px] font-semibold text-slate-600 shrink-0">
            {formatCurrency(meta.rabBudget)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 mt-1">
          <span className="text-[10px] text-slate-500 truncate">{meta.rabFormula}</span>
          <div className="flex items-center gap-1 shrink-0">
            {!isWilayah2ExclusiveRabCode(meta.code) && (
              <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                Pusat
              </span>
            )}
            {pelaporanSum > 0 && (
              <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                SPJ {Math.round((pelaporanSum / Math.max(1, meta.rabBudget)) * 100)}%
              </span>
            )}
            {isSaved && (
              <CheckCircle2 className="w-3 h-3 text-emerald-600" aria-label="Draft Tersimpan" />
            )}
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* ==================== SIDEBAR KIRI: 23 POS RAB RESMI (1 POS = 1 MENU) ==================== */}
      <div className="lg:col-span-4 space-y-2.5">
        <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Pos RAB Pelaporan ({RAB_POS_CATALOG.length} Pos)
            </span>
            <Badge variant="outline" className="text-[10px] text-blue-700 border-blue-200 bg-blue-50">
              Khusus Pelaporan
            </Badge>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <Input
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              placeholder="Cari pos (mis. A.3, Korwil, Sewa, LMS)..."
              className="h-8 pl-8 text-xs"
            />
          </div>
          <div className="flex gap-1">
            {(
              [
                { id: "W2_18", label: `Wilayah 2 (${WILAYAH_2_EXCLUSIVE_RAB_CODES.size})` },
                { id: "ALL", label: `Semua (${RAB_POS_CATALOG.length})` },
                { id: "A", label: "A (5)" },
                { id: "B", label: "B (18)" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSidebarGroup(f.id)}
                className={`flex-1 py-1 px-1.5 rounded-md text-[11px] font-semibold transition-colors ${
                  sidebarGroup === f.id
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3 max-h-[780px] overflow-y-auto pr-1">
          {catalogGroupA.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-teal-800 px-1">
                A. Biaya Personel ({catalogGroupA.length})
              </div>
              {catalogGroupA.map(renderSidebarCard)}
            </div>
          )}
          {catalogGroupB.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600 px-1 pt-1">
                B. Biaya Nonpersonel ({catalogGroupB.length})
              </div>
              {catalogGroupB.map(renderSidebarCard)}
            </div>
          )}
          {filteredCatalog.length === 0 && (
            <div className="text-center text-xs text-slate-500 py-8 bg-white rounded-xl border border-dashed">
              Pos RAB tidak ditemukan untuk &ldquo;{sidebarSearch}&rdquo;.
            </div>
          )}
        </div>
      </div>

      {/* ==================== PANEL KANAN: EDITOR & CETAK KHUSUS POS TERPILIH ==================== */}
      <div className="lg:col-span-8">
        <Card className="border-slate-200">
          <CardHeader className="bg-slate-50 border-b py-4 px-5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="bg-emerald-700 text-white text-xs font-bold">
                  {activeMeta.displayCode}
                </Badge>
                <CardTitle className="text-base font-bold text-slate-900">
                  {activeMeta.shortTitle}
                </CardTitle>
              </div>
              <p className="text-xs text-slate-600 mt-1">
                Pagu RAB: <strong className="text-slate-900">{formatCurrency(activeMeta.rabBudget)}</strong> ({activeMeta.rabFormula})
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">{activeMeta.template13Ref}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isSaving}
                onClick={handleSaveCurrentDraft}
                className="bg-white text-xs gap-1.5"
              >
                {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Simpan Draft
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handlePrintActivePos}
                className="bg-slate-900 hover:bg-slate-800 text-white text-xs gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak / PDF A4 ({activeCheckedLabels.length})
              </Button>
            </div>
          </CardHeader>

          <CardContent className="p-5 space-y-4">
            {banner && (
              <div
                className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium flex items-center justify-between gap-2 ${
                  banner.type === "ok"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-rose-50 border-rose-200 text-rose-800"
                }`}
              >
                <span>{banner.text}</span>
                <button type="button" onClick={() => setBanner(null)} className="underline font-bold">
                  Tutup
                </button>
              </div>
            )}

            {/* ==================== KOTAK 1: CHECKLIST 4 DOKUMEN RESMI (ADMIN BEBAS CENTANG) ==================== */}
            <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-teal-950">
                    1. Pilih Dokumen yang Akan Dicetak — Format Resmi Administrasi
                  </div>
                  <p className="text-[11px] text-teal-800/80">
                    Centang satu atau lebih dokumen sesuai kebutuhan SPJ Pos {activeMeta.displayCode}. Tab ini khusus untuk Pelaporan (kas Real tetap di Nota &amp; Pengeluaran).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={activeRabCode === "4" ? a4KopSurat : currentDraft.kopSurat || activeMeta.defaultKop}
                    onChange={(e) => {
                      const nextKop = e.target.value as KopSuratOption;
                      if (activeRabCode === "4") {
                        setA4KopSurat(nextKop);
                      } else {
                        updateCurrentDraft((p) => ({
                          ...p,
                          kopSurat: nextKop,
                        }));
                      }
                    }}
                    className="h-8 px-2.5 rounded-md border border-teal-300 bg-white text-xs font-semibold text-teal-950"
                  >
                    {KOP_OPTIONS_LIST.map((k) => (
                      <option key={k.value} value={k.value}>
                        Kop: {k.shortLabel}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 4 Checklist Utama (+ Kontrak Sewa khusus B.3b / Lampiran Receipt untuk B.2a, B.2c & pos berlampiran) */}
              <div
                className={`grid grid-cols-2 ${
                  activeRabCode === "3b" || showReceiptCheckbox ? "sm:grid-cols-5" : "sm:grid-cols-4"
                } gap-2 text-xs`}
              >
                <label
                  className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer transition-all ${
                    (activeRabCode === "4" ? a4IncludeInvoice : Boolean(currentDraft.includeInvoice))
                      ? "bg-blue-600 text-white border-blue-700 font-bold shadow-xs"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 font-medium"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={activeRabCode === "4" ? a4IncludeInvoice : Boolean(currentDraft.includeInvoice)}
                    onChange={(e) => {
                      if (activeRabCode === "4") setA4IncludeInvoice(e.target.checked);
                      else updateCurrentDraft((p) => ({ ...p, includeInvoice: e.target.checked }));
                    }}
                    className="accent-white"
                  />
                  <span>Invoice</span>
                </label>

                <label
                  className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer transition-all ${
                    (activeRabCode === "4" ? a4IncludeTandaTerima : Boolean(currentDraft.includeDaftarTandaTerima))
                      ? "bg-cyan-700 text-white border-cyan-800 font-bold shadow-xs"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 font-medium"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={activeRabCode === "4" ? a4IncludeTandaTerima : Boolean(currentDraft.includeDaftarTandaTerima)}
                    onChange={(e) => {
                      if (activeRabCode === "4") setA4IncludeTandaTerima(e.target.checked);
                      else updateCurrentDraft((p) => ({ ...p, includeDaftarTandaTerima: e.target.checked }));
                    }}
                    className="accent-white"
                  />
                  <span>Tanda Terima</span>
                </label>

                <label
                  className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer transition-all ${
                    (activeRabCode === "4" ? a4IncludeSlipGaji : Boolean(currentDraft.includeSlipGaji))
                      ? "bg-teal-700 text-white border-teal-800 font-bold shadow-xs"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 font-medium"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={activeRabCode === "4" ? a4IncludeSlipGaji : Boolean(currentDraft.includeSlipGaji)}
                    onChange={(e) => {
                      if (activeRabCode === "4") setA4IncludeSlipGaji(e.target.checked);
                      else updateCurrentDraft((p) => ({ ...p, includeSlipGaji: e.target.checked }));
                    }}
                    className="accent-white"
                  />
                  <span>Slip Gaji</span>
                </label>

                <label
                  className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer transition-all ${
                    (activeRabCode === "4" ? a4IncludeKwitansi : Boolean(currentDraft.includeKwitansi))
                      ? "bg-emerald-700 text-white border-emerald-800 font-bold shadow-xs"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 font-medium"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={activeRabCode === "4" ? a4IncludeKwitansi : Boolean(currentDraft.includeKwitansi)}
                    onChange={(e) => {
                      if (activeRabCode === "4") setA4IncludeKwitansi(e.target.checked);
                      else updateCurrentDraft((p) => ({ ...p, includeKwitansi: e.target.checked }));
                    }}
                    className="accent-white"
                  />
                  <span>Kwitansi</span>
                </label>

                {activeRabCode === "3b" && (
                  <label
                    className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer transition-all ${
                      sewaIncludeKontrak
                        ? "bg-indigo-700 text-white border-indigo-800 font-bold shadow-xs"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 font-medium"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={sewaIncludeKontrak}
                      onChange={(e) => setSewaIncludeKontrak(e.target.checked)}
                      className="accent-white"
                    />
                    <span>Kontrak Sewa</span>
                  </label>
                )}

                {activeRabCode === "7c" && (
                  <label
                    className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer transition-all ${
                      hddIncludeBast
                        ? "bg-indigo-700 text-white border-indigo-800 font-bold shadow-xs"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 font-medium"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={hddIncludeBast}
                      onChange={(e) => setHddIncludeBast(e.target.checked)}
                      className="accent-white"
                    />
                    <span>BAST Barang</span>
                  </label>
                )}

                {showReceiptCheckbox && (
                  <label
                    className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer transition-all ${
                      currentDraft.includeReceiptAttachments
                        ? "bg-amber-600 text-white border-amber-700 font-bold shadow-xs"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 font-medium"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(currentDraft.includeReceiptAttachments)}
                      onChange={(e) =>
                        updateCurrentDraft((p) => ({
                          ...p,
                          includeReceiptAttachments: e.target.checked,
                        }))
                      }
                      className="accent-white"
                    />
                    <span className="truncate">Lampiran Receipt ({activeReceiptUrls.length})</span>
                  </label>
                )}
              </div>

              {/* Opsi Tanda Tangan Digital (aktif default; Slip Gaji tetap elektronik tanpa TTD) */}
              {(() => {
                const isSigChecked =
                  activeRabCode === "4"
                    ? a4IncludeSignatures
                    : currentDraft.includeSignatures !== false;
                const fasilSigCount = fasilitators.filter((f) => Boolean(f.ttdUrl)).length;
                const profileSigCount = [
                  profile.ttdKetuaYayasanUrl,
                  profile.ttdKorwilUrl,
                  profile.ttdAdminUrl,
                ].filter(Boolean).length;
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-teal-200/70">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-teal-950 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={isSigChecked}
                        onChange={(e) => {
                          if (activeRabCode === "4") {
                            setA4IncludeSignatures(e.target.checked);
                          } else {
                            updateCurrentDraft((p) => ({
                              ...p,
                              includeSignatures: e.target.checked,
                            }));
                          }
                        }}
                        className="accent-teal-700 w-3.5 h-3.5"
                      />
                      <span>Sertakan TTD Digital</span>
                      <span className="text-[11px] font-normal text-teal-800/80">
                        (Kwitansi, Tanda Terima &amp; Kontrak Sewa; Slip Gaji tetap elektronik)
                      </span>
                    </label>
                    <div className="flex items-center gap-1.5 text-[10px]">
                      {fasilSigCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold border border-emerald-200">
                          {fasilSigCount} TTD Fasil siap
                        </span>
                      )}
                      {profileSigCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 font-semibold border border-sky-200">
                          {profileSigCount} TTD Profil siap
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* ==================== KOTAK 2: PILIHAN MODE PERIODE CETAK (PER BULAN / SEMUA PISAH / SEMUA GABUNGAN) ==================== */}
              <div className="pt-2.5 border-t border-teal-200/70 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-teal-950">2. Periode Cetak:</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeRabCode === "4" ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setA4PrintMode("SINGLE_MONTH")}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                            a4PrintMode === "SINGLE_MONTH"
                              ? "bg-slate-900 text-white border-slate-900"
                              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          Cetak Per Bulan
                        </button>
                        <button
                          type="button"
                          onClick={() => setA4PrintMode("SPLIT_ALL_MONTHS")}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                            a4PrintMode === "SPLIT_ALL_MONTHS"
                              ? "bg-slate-900 text-white border-slate-900"
                              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          Cetak Semua — Pisah Per Bulan (Sep–Des)
                        </button>
                        <button
                          type="button"
                          onClick={() => setA4PrintMode("COMBINED_ALL")}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                            a4PrintMode === "COMBINED_ALL"
                              ? "bg-slate-900 text-white border-slate-900"
                              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          Cetak Semua — Gabungan / Rekap
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const cur = currentDraft.monthlyPrintFilter;
                            const nextMonth: MonthlyPrintFilter =
                              cur && cur.startsWith("2026-") ? cur : "2026-10";
                            updateCurrentDraft((p) => ({ ...p, monthlyPrintFilter: nextMonth }));
                          }}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                            (currentDraft.monthlyPrintFilter || "ALL").startsWith("2026-")
                              ? "bg-slate-900 text-white border-slate-900"
                              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          Cetak Per Bulan
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateCurrentDraft((p) => ({ ...p, monthlyPrintFilter: "SPLIT_EACH_MONTH" }))
                          }
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                            currentDraft.monthlyPrintFilter === "SPLIT_EACH_MONTH"
                              ? "bg-slate-900 text-white border-slate-900"
                              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          Cetak Semua — Pisah Per Bulan (Sep–Des)
                        </button>
                        <button
                          type="button"
                          onClick={() => updateCurrentDraft((p) => ({ ...p, monthlyPrintFilter: "ALL" }))}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                            (currentDraft.monthlyPrintFilter || "ALL") === "ALL"
                              ? "bg-slate-900 text-white border-slate-900"
                              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          Cetak Semua — Gabungan / Rekap
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Pilihan Bulan (tampil saat mode Per Bulan) */}
                {((activeRabCode === "4" && a4PrintMode === "SINGLE_MONTH") ||
                  (activeRabCode !== "4" && (currentDraft.monthlyPrintFilter || "ALL").startsWith("2026-"))) && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[11px] font-semibold text-teal-900 mr-1">Pilih Bulan:</span>
                    {SNT_HONOR_MONTH_OPTIONS.map((m) => {
                      const isSel =
                        activeRabCode === "4"
                          ? a4Month === m.key
                          : currentDraft.monthlyPrintFilter === m.key;
                      const monthCount =
                        activeRabCode === "4"
                          ? null
                          : currentDraft.items.filter(
                              (it) => detectItemMonthKey(it) === m.key
                            ).length;
                      return (
                        <button
                          key={m.key}
                          type="button"
                          onClick={() => {
                            if (activeRabCode === "4") {
                              setA4Month(m.key);
                              setA4TanggalCetak(m.bkuPayDate);
                            } else {
                              updateCurrentDraft((p) => ({ ...p, monthlyPrintFilter: m.key }));
                            }
                          }}
                          className={`px-2.5 py-1 rounded text-[11px] font-semibold border transition-colors ${
                            isSel
                              ? "bg-teal-700 text-white border-teal-800"
                              : "bg-white text-slate-700 border-teal-200 hover:bg-teal-100"
                          }`}
                        >
                          {m.label}
                          {monthCount !== null && (
                            <span
                              className={`ml-1 text-[10px] ${
                                isSel
                                  ? "text-teal-100"
                                  : monthCount === 0
                                    ? "text-amber-700"
                                    : "text-slate-500"
                              }`}
                            >
                              ({monthCount})
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {activeRabCode !== "4" &&
                  (currentDraft.monthlyPrintFilter || "ALL").startsWith("2026-") &&
                  currentDraft.items.filter(
                    (it) => detectItemMonthKey(it) === currentDraft.monthlyPrintFilter
                  ).length === 0 &&
                  currentDraft.items.some((it) => detectItemMonthKey(it) !== null) && (
                    <div className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-950">
                      Belum ada baris {getMonthLabelId(currentDraft.monthlyPrintFilter || "")} pada daftar rincian saat ini. Klik{" "}
                      <span className="font-semibold">Muat Rincian RAB</span> atau tambahkan baris bulan tersebut di tabel bawah agar siap dicetak.
                    </div>
                  )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-teal-900 bg-white/80 rounded-md px-2.5 py-1.5 border border-teal-200/70">
                  <span>
                    Ringkasan cetak:{" "}
                    <strong>
                      {activeCheckedLabels.length > 0 ? activeCheckedLabels.join(" + ") : "Belum ada dokumen dicentang"}
                    </strong>{" "}
                    ·{" "}
                    {activeRabCode === "4"
                      ? a4PrintMode === "SINGLE_MONTH"
                        ? `Khusus ${getMonthLabelId(a4Month)}`
                        : a4PrintMode === "SPLIT_ALL_MONTHS"
                          ? "Pisah per bulan (Sep, Okt, Nov, Des)"
                          : "Gabungan 4 bulan (Rekap)"
                      : currentDraft.monthlyPrintFilter === "SPLIT_EACH_MONTH"
                        ? "Pisah per bulan (Sep–Des)"
                        : (currentDraft.monthlyPrintFilter || "ALL").startsWith("2026-")
                          ? `Khusus ${getMonthLabelId(currentDraft.monthlyPrintFilter || "")}`
                          : "Gabungan / Semua Baris"}
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={Boolean(batchEvidenceProgress)}
                      onClick={handleBatchSaveActivePosEvidence}
                      className="font-bold text-emerald-800 hover:text-emerald-950 underline inline-flex items-center gap-1 disabled:opacity-50"
                      title="Render PDF bertanda tangan untuk setiap baris SPJ pada pos/bulan ini dan lampirkan otomatis ke kolom Nota/Bukti di database"
                    >
                      {batchEvidenceProgress ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <CloudUpload className="w-3 h-3" />
                      )}
                      {batchEvidenceProgress
                        ? `Mengirim Bukti ${batchEvidenceProgress.done}/${batchEvidenceProgress.total}...`
                        : "Simpan & Kirim Semua ke Drive & Sheet"}
                    </button>
                    <button
                      type="button"
                      onClick={handlePrintActivePos}
                      className="font-bold text-teal-800 hover:text-teal-950 underline inline-flex items-center gap-1"
                    >
                      <Printer className="w-3 h-3" /> Cetak Sekarang
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* ==================== EDITOR KHUSUS POS A.4: FASILITATOR (6 LOKASI SNT) ==================== */}
            {activeRabCode === "4" ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
                  <div className="text-xs">
                    <div className="font-bold text-emerald-950">Basis Rincian Pos A.4 (6 Lokasi SNT):</div>
                    <div className="text-[11px] text-emerald-800 mt-0.5">
                      {a4PricingMode === "RAB_SATUAN"
                        ? `Standar Pelaporan 3,5 Bulan (seperti Korwil & Tenaga Admin): Sep–Nov 1 bln (${formatCurrency(SNT_RAB_HONOR_FASIL_UNIT_PRICE)}/lokasi = ${formatCurrency(SNT_RAB_HONOR_FASIL_UNIT_PRICE * 6)}/bln), Des 0,5 bln (${formatCurrency(Math.round(SNT_RAB_HONOR_FASIL_UNIT_PRICE * 0.5))}/lokasi = ${formatCurrency(Math.round(SNT_RAB_HONOR_FASIL_UNIT_PRICE * 0.5) * 6)}). Satuan 1 Bln / 0,5 Bln dapat diubah per bulan atau per baris.`
                        : "Referensi realisasi per fasilitator & harga satuan real/JP dari Rekap Honorarium DB."}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setA4PricingMode("RAB_SATUAN")}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-all ${
                        a4PricingMode === "RAB_SATUAN"
                          ? "bg-emerald-700 text-white"
                          : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      Standar RAB (Rp5.729.876 / Lokasi)
                    </button>
                    <button
                      type="button"
                      onClick={() => setA4PricingMode("REAL_JP")}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-all ${
                        a4PricingMode === "REAL_JP"
                          ? "bg-slate-900 text-white"
                          : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      Referensi Real / JP (Rekap DB)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Bulan Editor</label>
                    <select
                      value={a4Month}
                      onChange={(e) => {
                        const nextMonth = e.target.value;
                        setA4Month(nextMonth);
                        const saved = evidenceDrafts[`EVIDENCE_HONOR_FASIL_${a4PricingMode}_${nextMonth}`] as
                          | {
                              tanggalCetak?: string;
                              kwitansiTax?: KwitansiTaxConfig;
                              slipDisiapkanOleh?: string;
                              includeSignatures?: boolean;
                            }
                          | undefined;
                        if (saved?.tanggalCetak) {
                          setA4TanggalCetak(saved.tanggalCetak);
                        } else {
                          const opt = SNT_HONOR_MONTH_OPTIONS.find((m) => m.key === nextMonth);
                          if (opt) setA4TanggalCetak(opt.bkuPayDate);
                        }
                        if (saved?.kwitansiTax) {
                          setA4KwitansiTax(saved.kwitansiTax);
                        }
                        if (saved?.slipDisiapkanOleh !== undefined) {
                          setA4SlipDisiapkanOleh(saved.slipDisiapkanOleh);
                        }
                        if (typeof saved?.includeSignatures === "boolean") {
                          setA4IncludeSignatures(saved.includeSignatures);
                        }
                      }}
                      className="w-full h-9 px-2.5 rounded-md border border-slate-200 bg-white text-xs font-semibold"
                    >
                      {HONOR_MONTHS.map((m) => (
                        <option key={m} value={m}>
                          {getMonthLabelId(m)} ({m} · {getDefaultA4MonthFraction(m) === 0.5 ? "0,5 Bln" : "1 Bln"})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Tanggal Bayar / Dokumen</label>
                    <Input
                      type="date"
                      value={a4TanggalCetak}
                      onChange={(e) => setA4TanggalCetak(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="flex items-end gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const freshRows =
                          a4PricingMode === "RAB_SATUAN" ? rabUnitA4Sheet.rows : dbA4Sheet.rows;
                        setCustomA4RowsByKey((prev) => ({ ...prev, [a4StateKey]: freshRows }));
                        setBanner({
                          type: "ok",
                          text: `Data ${getMonthLabelId(a4Month)} disegarkan (${freshRows.length} baris).`,
                        });
                      }}
                      className="text-xs h-9 bg-white gap-1 flex-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Reset 6 Lokasi
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setCustomA4RowsByKey((prev) => ({
                          ...prev,
                          [a4StateKey]: activeA4Rows.map((r) => ({ ...r, nama: "" })),
                        }));
                        setBanner({ type: "ok", text: "Semua nama fasilitator dikosongkan (blanko)." });
                      }}
                      className="text-xs h-9 bg-white gap-1 text-amber-800 border-amber-300"
                    >
                      <UserX className="w-3.5 h-3.5" /> Kosongkan
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={a4RecipientMode === "BLANK"}
                        onChange={(e) => setA4RecipientMode(e.target.checked ? "BLANK" : "MANUAL")}
                      />
                      <span>Paksa kosongkan semua nama saat cetak</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={a4IncludeTransport}
                        onChange={(e) => setA4IncludeTransport(e.target.checked)}
                      />
                      <span>Sertakan info kolom Transport</span>
                    </label>
                  </div>
                  {a4PricingMode === "RAB_SATUAN" && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-600">Satuan Bulan Ini:</span>
                      {[
                        { val: 1, label: "1 Bulan" },
                        { val: 0.5, label: "0,5 Bulan" },
                      ].map((opt) => {
                        const allMatch =
                          activeA4Rows.length > 0 &&
                          activeA4Rows.every(
                            (r) => (r.bulanFraction ?? getDefaultA4MonthFraction(a4Month)) === opt.val
                          );
                        return (
                          <button
                            key={opt.val}
                            type="button"
                            onClick={() => {
                              setCustomA4RowsByKey((prev) => ({
                                ...prev,
                                [a4StateKey]: activeA4Rows.map((r) => {
                                  const unit = Number(r.hargaSatuanReal) || SNT_RAB_HONOR_FASIL_UNIT_PRICE;
                                  return {
                                    ...r,
                                    bulanFraction: opt.val,
                                    hargaSatuanReal: unit,
                                    totalHonor: Math.round(unit * opt.val),
                                  };
                                }),
                              }));
                              setBanner({
                                type: "ok",
                                text: `Satuan seluruh lokasi bulan ${getMonthLabelId(a4Month)} diatur ke ${opt.label} (${formatCurrency(Math.round(SNT_RAB_HONOR_FASIL_UNIT_PRICE * opt.val))}/lokasi).`,
                              });
                            }}
                            className={`px-2 py-1 rounded border text-[11px] font-semibold transition-colors ${
                              allMatch
                                ? "bg-emerald-700 text-white border-emerald-700"
                                : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {a4IncludeTandaTerima && (
                  <div className="rounded-lg border border-cyan-200 bg-cyan-50/40 p-3 space-y-2 text-xs">
                    <div className="font-bold text-cyan-950">Pengaturan Tanda Terima (Pos A.4)</div>
                    <div>
                      <label className="block text-[11px] font-semibold text-cyan-950 mb-1">
                        Dibayarkan oleh (Teks Penandatangan Kiri)
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 mb-2">
                        {TANDA_TERIMA_PAYER_OPTIONS.map((opt) => {
                          const isSelected = a4DibayarkanOleh.trim() === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setA4DibayarkanOleh(opt)}
                              className={`text-left px-2.5 py-1.5 rounded-md border text-[11px] font-semibold transition-colors flex items-center gap-2 ${
                                isSelected
                                  ? "bg-cyan-700 text-white border-cyan-800 shadow-xs"
                                  : "bg-white text-slate-700 border-cyan-200 hover:bg-cyan-50"
                              }`}
                            >
                              <span
                                className={`w-3 h-3 rounded-full border shrink-0 flex items-center justify-center ${
                                  isSelected ? "border-white bg-white" : "border-slate-400"
                                }`}
                              >
                                {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-cyan-700" />}
                              </span>
                              <span className="truncate">{opt}</span>
                            </button>
                          );
                        })}
                      </div>
                      <Input
                        value={a4DibayarkanOleh}
                        onChange={(e) => setA4DibayarkanOleh(e.target.value)}
                        placeholder={DEFAULT_ROBOTIC_PREPARER_LABEL}
                        className="h-8 text-xs bg-white"
                      />
                    </div>
                  </div>
                )}

                {a4IncludeSlipGaji && (
                  <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-3 space-y-2 text-xs">
                    <div className="font-bold text-teal-950">Pengaturan Slip Honorarium (Pos A.4)</div>
                    <p className="text-[11px] text-teal-900/80">
                      Nomor Dokumen Slip memakai format resmi <span className="font-mono font-semibold">NNN/SH-SNT/MTC/ROMAWI/2026</span> (rentang {activeSlipRange.start}–{activeSlipRange.end} untuk Korwil, Fasilitator &amp; Admin; Romawi mengikuti bulan slip).
                    </p>
                    <div>
                      <label className="block text-[11px] font-semibold text-teal-950 mb-1">
                        Disiapkan oleh (Bagian Administrasi)
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 mb-2">
                        {[
                          { label: "Kosongkan (Tanda Tangan Manual)", value: "" },
                          {
                            label: `Tenaga Administrasi RE (${DEFAULT_SLIP_ADMIN_NAME})`,
                            value: DEFAULT_SLIP_ADMIN_NAME,
                          },
                        ].map((opt) => {
                          const isSelected = a4SlipDisiapkanOleh.trim() === opt.value;
                          return (
                            <button
                              key={opt.label}
                              type="button"
                              onClick={() => setA4SlipDisiapkanOleh(opt.value)}
                              className={`text-left px-2.5 py-1.5 rounded-md border text-[11px] font-semibold transition-colors flex items-center gap-2 ${
                                isSelected
                                  ? "bg-teal-700 text-white border-teal-800 shadow-xs"
                                  : "bg-white text-slate-700 border-teal-200 hover:bg-teal-50"
                              }`}
                            >
                              <span
                                className={`w-3 h-3 rounded-full border shrink-0 flex items-center justify-center ${
                                  isSelected ? "border-white bg-white" : "border-slate-400"
                                }`}
                              >
                                {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-teal-700" />}
                              </span>
                              <span className="truncate">{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                      <Input
                        value={a4SlipDisiapkanOleh}
                        onChange={(e) => setA4SlipDisiapkanOleh(e.target.value)}
                        placeholder="Kosong (cetak garis titik-titik) atau ketik nama penyiap..."
                        className="h-8 text-xs bg-white"
                      />
                    </div>
                  </div>
                )}

                {a4IncludeKwitansi && (() => {
                  const a4RecordedItems = activeA4Rows.flatMap((row) => {
                    const rec = checkA4RowRecorded(row, a4Month);
                    return rec.isRecorded
                      ? rec.expenseIds.map((expenseId) => ({
                          expenseId,
                          amount: Number(row.totalHonor) || 0,
                        }))
                      : [];
                  });
                  return (
                    <KwitansiTaxControls
                      title="Pengaturan Pajak Kwitansi (Pos A.4)"
                      value={a4KwitansiTax}
                      onChange={setA4KwitansiTax}
                      syncAction={{
                        recordedCount: a4RecordedItems.length,
                        isSyncing: isSyncingTax,
                        onSync: () =>
                          handleSyncTaxToBku(
                            a4RecordedItems,
                            a4KwitansiTax,
                            `Pos A.4 ${getMonthLabelId(a4Month)}`
                          ),
                      }}
                    />
                  );
                })()}

                {a4IncludeInvoice && (
                  <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3 space-y-2.5 text-xs">
                    <div className="font-bold text-blue-950">Pengaturan Invoice &amp; Rekening Penerima (Pos A.4)</div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                          No. Invoice (Kosong = Otomatis per Bulan)
                        </label>
                        <Input
                          value={a4InvoiceNo}
                          onChange={(e) => setA4InvoiceNo(e.target.value)}
                          placeholder={`INV/MTC/SNT-W2-A4/.../${a4Month}`}
                          className="h-8 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                          Ditagihkan Kepada
                        </label>
                        <Input
                          value={a4DitagihkanKepada}
                          onChange={(e) => setA4DitagihkanKepada(e.target.value)}
                          className="h-8 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">PPN (%)</label>
                        <select
                          value={a4InvoicePpnPct}
                          onChange={(e) => setA4InvoicePpnPct(Number(e.target.value) || 0)}
                          className="w-full h-8 px-2 rounded border border-slate-200 bg-white text-xs font-semibold"
                        >
                          <option value={0}>0% (Non-PPN)</option>
                          <option value={11}>11% (PPN)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Bank Penerima</label>
                        <Input
                          value={a4BankName}
                          onChange={(e) => setA4BankName(e.target.value)}
                          placeholder="BCA / BANK MANDIRI"
                          className="h-8 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">No. Rekening Penerima</label>
                        <Input
                          value={a4BankAccount}
                          onChange={(e) => setA4BankAccount(e.target.value)}
                          placeholder="No. rekening transfer..."
                          className="h-8 text-xs bg-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Atas Nama Rekening Penerima</label>
                        <Input
                          value={a4BankHolder}
                          onChange={(e) => setA4BankHolder(e.target.value)}
                          placeholder="Atas nama pemilik rekening..."
                          className="h-8 text-xs bg-white"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {(() => {
                  const a4ScopeKey = `4:${a4Month}`;
                  const selectedA4Map = selectedDriveKeysByScope[a4ScopeKey] || {};
                  const a4WithStatus = activeA4Rows.map((row, idx) => ({
                    row,
                    rowKey: row.id || `a4-${idx}`,
                    rec: checkA4RowRecorded(row, a4Month),
                  }));
                  const a4RecordedRows = a4WithStatus.filter((x) => x.rec.isRecorded);
                  const a4SelectedRecordedCount = a4RecordedRows.filter(
                    (x) => Boolean(selectedA4Map[x.rowKey])
                  ).length;
                  const a4PendingRows = a4WithStatus.filter(
                    (x) => !x.rec.isRecorded && (Number(x.row.totalHonor) || 0) > 0
                  );
                  const a4RecordedIds = Array.from(
                    new Set(a4RecordedRows.flatMap((x) => x.rec.expenseIds))
                  );
                  const a4RecordedLocalKeys = a4RecordedRows.map((x) => x.rec.localKey);
                  if (a4RecordedRows.length === 0 && a4PendingRows.length === 0) return null;
                  const allRecorded = a4PendingRows.length === 0 && a4RecordedRows.length > 0;
                  return (
                    <div
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                        allRecorded
                          ? "border-amber-200 bg-amber-50/70"
                          : "border-blue-200 bg-blue-50/60"
                      }`}
                    >
                      <span className={allRecorded ? "text-amber-950" : "text-blue-950"}>
                        <strong>
                          {a4RecordedRows.length}/{activeA4Rows.length} lokasi
                        </strong>{" "}
                        bulan {getMonthLabelId(a4Month)} sudah tercatat <strong>Masuk SPJ</strong>.{" "}
                        {a4PendingRows.length > 0
                          ? `Masih ada ${a4PendingRows.length} lokasi belum masuk SPJ (Tgl Bayar: ${formatShortDateId(a4TanggalCetak)}).`
                          : "Untuk memperbaiki data atau mengubah tanggal, klik Batal per baris atau batalkan sekaligus."}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {a4PendingRows.length > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={recordingId !== null || cancellingId !== null}
                            onClick={() =>
                              handleBulkRecordSpj(
                                `bulk-rec-a4-${a4Month}`,
                                "4",
                                a4PendingRows.map(({ row, rec }) => ({
                                  localRecordKey: rec.localKey,
                                  date: a4TanggalCetak,
                                  description: formatBkuAlignedUraian(
                                    `Honorarium Fasilitator KKA & Robotika ${row.lokasi} bulan ${getMonthLabelId(a4Month)}`,
                                    row.nama || ""
                                  ),
                                  amount: Number(row.totalHonor) || 0,
                                  dedupeTokens: [row.lokasi, getMonthLabelId(a4Month)],
                                })),
                                `${a4PendingRows.length} lokasi bulan ${getMonthLabelId(a4Month)} (Pos A.4)`
                              )
                            }
                            className="h-7 text-[11px] bg-blue-600 hover:bg-blue-700 text-white gap-1"
                          >
                            {recordingId === `bulk-rec-a4-${a4Month}` ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Plus className="w-3 h-3" />
                            )}
                            Masuk Semua SPJ ({a4PendingRows.length})
                          </Button>
                        )}
                        {a4RecordedRows.length > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={Boolean(batchEvidenceProgress) || recordingId !== null || cancellingId !== null}
                            onClick={handleBatchSaveActivePosEvidence}
                            className="h-7 text-[11px] bg-emerald-700 hover:bg-emerald-800 text-white gap-1"
                            title={
                              a4SelectedRecordedCount > 0
                                ? `Generate & kirim hanya ${a4SelectedRecordedCount} lokasi yang diceklis ke Google Drive & Spreadsheet`
                                : "Generate PDF bertanda tangan untuk semua lokasi bulan ini, simpan ke DB, lalu kirim ke Google Drive & Spreadsheet sekaligus"
                            }
                          >
                            {batchEvidenceProgress ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <CloudUpload className="w-3 h-3" />
                            )}
                            {batchEvidenceProgress
                              ? `Mengirim ${batchEvidenceProgress.done}/${batchEvidenceProgress.total}...`
                              : a4SelectedRecordedCount > 0
                                ? `Kirim Terpilih ke Drive & Sheet (${a4SelectedRecordedCount})`
                                : `Simpan & Kirim Semua ke Drive & Sheet (${a4RecordedRows.length})`}
                          </Button>
                        )}
                        {a4SelectedRecordedCount > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => clearDriveSelection(a4ScopeKey)}
                            className="h-7 text-[11px] bg-white border-slate-300 text-slate-700 hover:bg-slate-100"
                          >
                            Batal Pilih
                          </Button>
                        )}
                        {a4RecordedRows.length > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={cancellingId !== null || recordingId !== null || a4RecordedIds.length === 0}
                            onClick={() =>
                              handleCancelSpjEntries(
                                `bulk-a4-${a4Month}`,
                                a4RecordedIds,
                                a4RecordedLocalKeys,
                                `semua ${a4RecordedRows.length} lokasi bulan ${getMonthLabelId(a4Month)} (Pos A.4)`
                              )
                            }
                            className="h-7 text-[11px] bg-white border-amber-300 text-amber-900 hover:bg-amber-100 gap-1"
                          >
                            {cancellingId === `bulk-a4-${a4Month}` ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <RotateCcw className="w-3 h-3" />
                            )}
                            Batal Semua SPJ ({a4RecordedRows.length})
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })()}

                <div className="overflow-x-auto border rounded-lg">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-100 border-b text-slate-700">
                      <tr>
                        <th className="py-2 px-2">Lokasi SNT &amp; Pilih Profil Fasilitator DB</th>
                        <th className="py-2 px-2 text-center">Satuan</th>
                        <th className="py-2 px-2 text-right">Harga Satuan (Rp)</th>
                        <th className="py-2 px-2 text-right">Total Honor</th>
                        <th className="py-2 px-2 text-center">Pelaporan RAB</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y bg-white">
                      {activeA4Rows.map((row, idx) => {
                        const locId = row.locationId || matchWilayah2LocationId(row.lokasi);
                        const localFasils = fasilitators.filter(
                          (f) => locId && matchWilayah2LocationId(f.lokasiSNT) === locId
                        );
                        const otherFasils = fasilitators.filter(
                          (f) => !locId || matchWilayah2LocationId(f.lokasiSNT) !== locId
                        );
                        const isSelectedInDb = fasilitators.some((f) => f.namaLengkap === row.nama);
                        const recStatus = checkA4RowRecorded(row, a4Month);
                        const a4RowKey = row.id || `a4-${idx}`;
                        const a4ScopeKey = `4:${a4Month}`;
                        const isA4Checked = Boolean(selectedDriveKeysByScope[a4ScopeKey]?.[a4RowKey]);

                        const rowBulanFraction =
                          typeof row.bulanFraction === "number" && row.bulanFraction > 0
                            ? row.bulanFraction
                            : getDefaultA4MonthFraction(a4Month);

                        const updateRow = (patch: Partial<MonthlyHonorReceiptRow>) => {
                          const next = [...activeA4Rows];
                          const merged = { ...row, ...patch };
                          if (a4PricingMode === "RAB_SATUAN") {
                            const nextFrac =
                              typeof merged.bulanFraction === "number" && merged.bulanFraction > 0
                                ? merged.bulanFraction
                                : rowBulanFraction;
                            merged.bulanFraction = nextFrac;
                            if (
                              (patch.hargaSatuanReal !== undefined || patch.bulanFraction !== undefined) &&
                              patch.totalHonor === undefined
                            ) {
                              merged.totalHonor = Math.round((Number(merged.hargaSatuanReal) || 0) * nextFrac);
                            }
                          }
                          next[idx] = merged;
                          setCustomA4RowsByKey((prev) => ({ ...prev, [a4StateKey]: next }));
                        };

                        return (
                          <tr key={row.id || idx} className={isA4Checked ? "bg-emerald-100/50" : recStatus.isRecorded ? "bg-emerald-50/30" : ""}>
                            <td className="py-2 px-2 space-y-1.5 min-w-[240px]">
                              <div className="flex items-center justify-between gap-1.5">
                                {recStatus.expenseIds.length > 0 && (
                                  <input
                                    type="checkbox"
                                    checked={isA4Checked}
                                    onChange={() => toggleDriveSelection(a4ScopeKey, a4RowKey)}
                                    title="Ceklis untuk kirim lokasi ini ke Google Drive & Sheet"
                                    className="w-3.5 h-3.5 accent-emerald-700 cursor-pointer shrink-0"
                                  />
                                )}
                                <input
                                  type="text"
                                  value={row.lokasi}
                                  onChange={(e) => updateRow({ lokasi: e.target.value })}
                                  className="font-bold text-slate-800 text-xs bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 flex-1"
                                />
                              </div>
                              <select
                                value={row.nama === "" ? "" : isSelectedInDb ? row.nama : "__CUSTOM__"}
                                onChange={(e) => {
                                  if (e.target.value === "__CUSTOM__") return;
                                  updateRow({ nama: e.target.value });
                                }}
                                className={`w-full h-8 px-2 rounded border text-xs font-medium ${
                                  row.nama === ""
                                    ? "bg-amber-50/70 border-amber-300 text-amber-900"
                                    : "bg-white border-slate-200 text-slate-900"
                                }`}
                              >
                                <option value="">— Kosongkan Nama (Blanko ......) —</option>
                                {localFasils.length > 0 && (
                                  <optgroup label={`Fasilitator ${row.lokasi}`}>
                                    {localFasils.map((f) => (
                                      <option key={f.id} value={f.namaLengkap}>
                                        {f.namaLengkap}
                                      </option>
                                    ))}
                                  </optgroup>
                                )}
                                {otherFasils.length > 0 && (
                                  <optgroup label="Fasilitator Lokasi Lainnya">
                                    {otherFasils.map((f) => (
                                      <option key={f.id} value={f.namaLengkap}>
                                        {f.namaLengkap} ({f.lokasiSNT})
                                      </option>
                                    ))}
                                  </optgroup>
                                )}
                                {row.nama !== "" && !isSelectedInDb && (
                                  <option value="__CUSTOM__">Manual: {row.nama}</option>
                                )}
                              </select>
                            </td>
                            <td className="py-1.5 px-2 text-center whitespace-nowrap">
                              {a4PricingMode === "RAB_SATUAN" ? (
                                <select
                                  value={rowBulanFraction}
                                  onChange={(e) =>
                                    updateRow({ bulanFraction: Number(e.target.value) || 1 })
                                  }
                                  className={`h-7 px-1.5 rounded border text-xs font-semibold ${
                                    rowBulanFraction === 0.5
                                      ? "bg-amber-50 border-amber-300 text-amber-900"
                                      : "bg-white border-slate-200 text-slate-700"
                                  }`}
                                >
                                  <option value={1}>1 Bulan</option>
                                  <option value={0.5}>0,5 Bulan</option>
                                </select>
                              ) : (
                                <span className="font-semibold text-slate-700">{row.totalJP} JP</span>
                              )}
                            </td>
                            <td className="py-1.5 px-1 text-right">
                              <input
                                type="number"
                                value={row.hargaSatuanReal}
                                onChange={(e) => updateRow({ hargaSatuanReal: Number(e.target.value) || 0 })}
                                className="w-28 border rounded px-1.5 py-1 text-right text-xs"
                              />
                            </td>
                            <td className="py-1.5 px-1 text-right">
                              <input
                                type="number"
                                value={row.totalHonor}
                                onChange={(e) => updateRow({ totalHonor: Number(e.target.value) || 0 })}
                                className="w-28 border rounded px-1.5 py-1 text-right text-xs font-semibold text-emerald-900"
                              />
                            </td>
                            <td className="py-1.5 px-2 text-center whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1">
                                {recStatus.isRecorded ? (
                                  <>
                                    <div className="flex flex-col items-center">
                                      <span
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-bold border bg-emerald-50 text-emerald-700 border-emerald-300"
                                        title={`Sudah tercatat pada Pos A.4 (PELAPORAN)${recStatus.recordedDate ? ` · Tgl: ${formatShortDateId(recStatus.recordedDate)}` : ""}${recStatus.noKwitansi ? ` · ${recStatus.noKwitansi}` : ""}`}
                                      >
                                        <CheckCircle2 className="w-3 h-3 shrink-0" /> Masuk SPJ
                                      </span>
                                      {recStatus.recordedDate && (
                                        <span
                                          className={`text-[9px] mt-0.5 ${
                                            recStatus.recordedDate !== a4TanggalCetak
                                              ? "text-amber-700 font-semibold"
                                              : "text-slate-500"
                                          }`}
                                          title={
                                            recStatus.recordedDate !== a4TanggalCetak
                                              ? "Tanggal di SPJ berbeda dengan Tanggal Bayar di editor. Klik Batal lalu + SPJ untuk memperbarui."
                                              : "Tanggal tercatat pada SPJ"
                                          }
                                        >
                                          Tgl: {formatShortDateId(recStatus.recordedDate)}
                                        </span>
                                      )}
                                    </div>
                                    <button
                                      type="button"
                                      disabled={cancellingId !== null || recStatus.expenseIds.length === 0}
                                      onClick={() =>
                                        handleCancelSpjEntries(
                                          `a4-${row.id}`,
                                          recStatus.expenseIds,
                                          [recStatus.localKey],
                                          `${row.lokasi} (${getMonthLabelId(a4Month)})`
                                        )
                                      }
                                      className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-semibold disabled:opacity-40"
                                      title="Batalkan status Masuk SPJ agar bisa ubah tanggal atau nominal lalu catat ulang"
                                    >
                                      {cancellingId === `a4-${row.id}` ? (
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                      ) : (
                                        <X className="w-3 h-3" />
                                      )}
                                      Batal
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={recordingId === row.id || row.totalHonor <= 0}
                                    onClick={() =>
                                      handleRecordLineToRab(
                                        row.id,
                                        "4",
                                        a4TanggalCetak,
                                        `Honorarium Fasilitator ${row.lokasi} (${row.nama || "Fasilitator SNT"}) - ${getMonthLabelId(a4Month)}`,
                                        row.totalHonor,
                                        {
                                          dedupeTokens: [row.lokasi, getMonthLabelId(a4Month)],
                                          localRecordKey: recStatus.localKey,
                                        }
                                      )
                                    }
                                    className="px-1.5 py-1 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-semibold disabled:opacity-40"
                                  >
                                    {recordingId === row.id ? "..." : "+ SPJ"}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handlePrintSingleA4Row(row, idx)}
                                  className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-[10px] font-semibold"
                                  title="Cetak PDF satuan untuk baris fasilitator ini (nama file = deskripsi BKU)"
                                >
                                  <Printer className="w-3 h-3" />
                                </button>
                                {recStatus.expenseIds.length > 0 && (
                                  <button
                                    type="button"
                                    disabled={savingRowPdfId === `a4-${row.id}` || Boolean(batchEvidenceProgress)}
                                    onClick={() => handleSaveSingleA4RowEvidence(row, idx, true)}
                                    className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded bg-teal-700 hover:bg-teal-800 text-white text-[10px] font-semibold disabled:opacity-50"
                                    title="Unduh PDF bertanda tangan (nama file = deskripsi BKU) & simpan otomatis sebagai bukti pendukung di DB"
                                  >
                                    {savingRowPdfId === `a4-${row.id}` ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Save className="w-3 h-3" />
                                    )}
                                    Bukti
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCustomA4RowsByKey((prev) => ({
                                      ...prev,
                                      [a4StateKey]: activeA4Rows.filter((_, i) => i !== idx),
                                    }))
                                  }
                                  className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                                  title="Hapus baris"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="bg-blue-50/70 border-t font-bold">
                      <tr>
                        <td colSpan={3} className="py-2 px-2">
                          TOTAL BULAN {getMonthLabelId(a4Month).toUpperCase()} ({activeA4Rows.length} Lokasi)
                        </td>
                        <td className="py-2 px-2 text-right text-blue-800 whitespace-nowrap">
                          {formatCurrency(activeA4Sheet.totalHonor)}
                        </td>
                        <td></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            ) : (
              /* ==================== EDITOR STANDAR 22 POS RAB LAINNYA (A.1–A.3, A.5, B.1a–B.7d) ==================== */
              <div className="space-y-4">
                {/* Kartu khusus Invoice Paket Robotic Explorer untuk B.4a/4b/4c dan B.6a/6b */}
                {(() => {
                  const activeRePkgKey = getRoboticPackageKeyForRabCode(activeRabCode);
                  if (!activeRePkgKey) return null;
                  const preset = RE_PACKAGE_INVOICE_PRESETS[activeRePkgKey];
                  const rawPkgInvNo = (currentDraft.invoiceNo || "").trim();
                  const isLegacyB4Inv =
                    activeRePkgKey === "B4_PELATIHAN" && rawPkgInvNo === "INV/RE/2026/XII/001";
                  const pkgInvNo =
                    rawPkgInvNo && !rawPkgInvNo.includes("/SNT-W2/") && !isLegacyB4Inv
                      ? rawPkgInvNo
                      : preset.defaultNoInvoice;
                  const pkgDate =
                    currentDraft.roboticInvoiceDate?.trim() ||
                    (activeRePkgKey === "B4_PELATIHAN" || activeRePkgKey === "A2_MODUL"
                      ? preset.defaultTanggal
                      : currentDraft.tanggalDokumen || preset.defaultTanggal);
                  const pkgPpn = Number(currentDraft.ppnPct) || 0;
                  const isPkgActiveInBundle = currentDraft.useRoboticPackageInvoice !== false;

                  return (
                    <div className="rounded-xl border border-[#25407B]/30 bg-[#EEF3FA]/70 p-3.5 space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#25407B] text-white text-[10px] font-bold">
                              ROBOTIC EXPLORER
                            </span>
                            <span className="font-bold text-[#25407B]">
                              {preset.shortLabel} — {formatCurrency(preset.totalNominal)}
                              {preset.pphAmount
                                ? ` (Netto ${formatCurrency(preset.totalNominal - preset.pphAmount)} setelah ${preset.pphLabel || "PPh 23"} ${preset.pphPct || 2}%)`
                                : ""}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-700 mt-1">
                            Format resmi Invoice PT Jully Tjindrawan Robotik untuk{" "}
                            <strong>{preset.rabDisplayRange}</strong> ({preset.title})
                            {preset.certificationTable
                              ? " lengkap dengan tabel Rincian Sertifikasi Master Trainer STEM.org (6 fasilitator) serta tanda tangan Disiapkan oleh & Disetujui oleh."
                              : preset.competitionTable
                                ? " lengkap dengan tabel 5 rincian kompetisi SNT Wilayah 2 serta tanda tangan Disiapkan oleh & Disetujui oleh."
                                : preset.pphAmount
                                  ? ` lengkap dengan potongan ${preset.pphLabel || "PPh Pasal 23"} (${preset.pphPct || 2}%) serta tanda tangan Disiapkan oleh & Disetujui oleh.`
                                  : "."}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            const html = renderRoboticPackageInvoicePdfHtml(activeRePkgKey, {
                              profile,
                              noInvoice: pkgInvNo,
                              tanggal: pkgDate,
                              jatuhTempo: currentDraft.jatuhTempo || preset.defaultJatuhTempo,
                              ditagihkanKepada:
                                currentDraft.ditagihkanKepada || "Yayasan Maleo Talenta Cendekia",
                              alamatTagihan: currentDraft.alamatTagihan,
                              ppnPct: pkgPpn,
                              pphLabel: preset.pphLabel,
                              pphPct: preset.pphPct,
                              pphAmount: preset.pphAmount,
                              bankName: currentDraft.bankName || "BCA",
                              bankAccount:
                                currentDraft.bankAccount && currentDraft.bankAccount !== "7040680009"
                                  ? currentDraft.bankAccount
                                  : "704 082 7000",
                              bankHolder:
                                currentDraft.bankHolder && currentDraft.bankHolder !== "Jully Tjindrawan"
                                  ? currentDraft.bankHolder
                                  : "PT Jully Tjindrawan Robotik",
                              catatan: currentDraft.catatanInvoice,
                              signerName: currentDraft.signerName,
                              signerTitle:
                                currentDraft.signerTitle && currentDraft.signerTitle !== "Direktur"
                                  ? currentDraft.signerTitle
                                  : "CEO, PT Jully Tjindrawan Robotik",
                              includeApprovalBlock: true,
                              disiapkanOleh:
                                currentDraft.slipDisiapkanOleh || profile.bagianAdministrasi,
                              disetujuiOleh: profile.ketuaYayasanMaleo,
                              includeSignatures: currentDraft.includeSignatures !== false,
                            });
                            openHtmlWindow(html);
                          }}
                          className="h-8 bg-[#C8322E] hover:bg-[#a82622] text-white text-[11px] font-bold gap-1.5 shrink-0"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Cetak {preset.shortLabel} (PDF)
                        </Button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-[#25407B] mb-0.5">
                            No. Invoice Paket
                          </label>
                          <Input
                            value={pkgInvNo}
                            onChange={(e) =>
                              updateCurrentDraft((p) => ({
                                ...p,
                                kopSurat: "robotic",
                                invoiceNo: e.target.value,
                              }))
                            }
                            placeholder={preset.defaultNoInvoice}
                            className="h-8 text-xs font-mono bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#25407B] mb-0.5">
                            Tanggal Invoice
                          </label>
                          <Input
                            type="date"
                            value={pkgDate}
                            onChange={(e) =>
                              updateCurrentDraft((p) => ({
                                ...p,
                                roboticInvoiceDate: e.target.value,
                              }))
                            }
                            className="h-8 text-xs bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#25407B] mb-0.5">
                            PPN (%)
                          </label>
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            value={pkgPpn}
                            onChange={(e) =>
                              updateCurrentDraft((p) => ({
                                ...p,
                                ppnPct: Number(e.target.value) || 0,
                              }))
                            }
                            className="h-8 text-xs bg-white"
                          />
                        </div>
                      </div>

                      <label className="flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer pt-0.5">
                        <input
                          type="checkbox"
                          checked={isPkgActiveInBundle}
                          onChange={(e) =>
                            updateCurrentDraft((p) => ({
                              ...p,
                              useRoboticPackageInvoice: e.target.checked,
                            }))
                          }
                          className="accent-[#25407B]"
                        />
                        <span>
                          Otomatis gunakan format <strong>{preset.shortLabel}</strong> saat mencetak
                          atau simpan bukti dokumen (tetap menyertakan Disiapkan oleh &amp; Disetujui oleh)
                        </span>
                      </label>
                    </div>
                  );
                })()}

                {/* Info khusus Pos B.2a (Tiket) & B.2c (Penginapan) — menggunakan data pengeluaran riil + lampiran receipt */}
                {isKorwilRealExpensePos(activeRabCode) && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-950 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <strong>Basis Pengeluaran Riil ({activeMeta.displayCode}):</strong>{" "}
                      Menggunakan data pengeluaran riil terverifikasi ({(realExpensesByRabCode.get(activeRabCode.toLowerCase()) || []).length} transaksi) beserta{" "}
                      <strong>{activeReceiptUrls.length} dokumen receipt terupload</strong> (otomatis terlampir saat cetak PDF).
                    </div>
                  </div>
                )}

                {/* Bar Sumber Data Pelaporan Khusus Pos Ini */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isKorwilRealExpensePos(activeRabCode) && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={handlePullRealFromDb}
                        className="h-8 bg-amber-600 hover:bg-amber-700 text-white text-[11px] gap-1"
                      >
                        <Download className="w-3.5 h-3.5" /> Muat Data Riil DB ({(realExpensesByRabCode.get(activeRabCode.toLowerCase()) || []).length} tx)
                      </Button>
                    )}

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const fresh = buildDefaultRabPosDraft(activeRabCode, profile, fasilitators);
                        const isKompetisiPos = activeRabCode === "6a" || activeRabCode === "6b";
                        const freshTotal = fresh.items.reduce((s, it) => s + (Number(it.nominal) || 0), 0);
                        updateCurrentDraft((p) => ({
                          ...fresh,
                          kopSurat: p.kopSurat || fresh.kopSurat,
                          includeInvoice: p.includeInvoice,
                          includeDaftarTandaTerima: p.includeDaftarTandaTerima,
                          includeSlipGaji: p.includeSlipGaji,
                          includeKwitansi: p.includeKwitansi,
                          monthlyPrintFilter: isKompetisiPos ? "SPLIT_EACH_MONTH" : p.monthlyPrintFilter,
                          recipientMode: isKompetisiPos ? "MANUAL" : fresh.recipientMode,
                          slipNamaPenerima: p.slipNamaPenerima || fresh.slipNamaPenerima,
                          slipNpwpNik: p.slipNpwpNik || fresh.slipNpwpNik,
                          slipRekening: p.slipRekening || fresh.slipRekening,
                        }));
                        setBanner({
                          type: "ok",
                          text: isKompetisiPos
                            ? `Format BKU ${activeMeta.displayCode} (18 baris Okt/Nov/Des · ${formatCurrency(freshTotal)}) beserta fasilitator aplikasi berhasil dimuat.`
                            : `Rincian Pagu RAB ${activeMeta.displayCode} (${formatCurrency(activeMeta.rabBudget)}) dimuat.`,
                        });
                      }}
                      className="h-8 bg-white border-emerald-300 text-emerald-900 hover:bg-emerald-50 text-[11px] gap-1"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />{" "}
                      {activeRabCode === "6a" || activeRabCode === "6b"
                        ? `Reset ke Format BKU (18 Baris)`
                        : `Muat Rincian RAB (${formatCurrency(activeMeta.rabBudget)})`}
                    </Button>

                    {activeMeta.hasTahap1Preset && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const t1 = buildTahap1RabPosDraft(activeRabCode, profile);
                          if (!t1) return;
                          updateCurrentDraft((p) => ({
                            ...t1,
                            includeInvoice: p.includeInvoice,
                            includeDaftarTandaTerima: p.includeDaftarTandaTerima,
                            includeSlipGaji: p.includeSlipGaji,
                            includeKwitansi: p.includeKwitansi,
                            slipNamaPenerima: p.slipNamaPenerima || t1.slipNamaPenerima,
                            slipNpwpNik: p.slipNpwpNik || t1.slipNpwpNik,
                            slipRekening: p.slipRekening || t1.slipRekening,
                          }));
                          setBanner({
                            type: "ok",
                            text: `Preset ${activeMeta.tahap1Label || "Tahap I (80%)"} untuk ${activeMeta.displayCode} dimuat.`,
                          });
                        }}
                        className="h-8 bg-indigo-50 border-indigo-300 text-indigo-900 hover:bg-indigo-100 text-[11px] gap-1"
                      >
                        <Sparkles className="w-3.5 h-3.5" /> {activeMeta.tahap1Label || "Preset Tahap I (80%)"}
                      </Button>
                    )}

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handlePullPelaporanFromDb}
                      className="h-8 bg-white text-[11px] gap-1"
                    >
                      <Download className="w-3.5 h-3.5" /> Tarik Pelaporan DB
                    </Button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateCurrentDraft((p) => ({ ...p, recipientMode: "MANUAL" }))}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold ${
                        currentDraft.recipientMode === "MANUAL"
                          ? "bg-emerald-600 text-white"
                          : "bg-white border text-slate-600"
                      }`}
                    >
                      <UserCheck className="w-3 h-3" /> Isi Manual
                    </button>
                    <button
                      type="button"
                      onClick={() => updateCurrentDraft((p) => ({ ...p, recipientMode: "BLANK" }))}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold ${
                        currentDraft.recipientMode === "BLANK"
                          ? "bg-slate-900 text-white"
                          : "bg-white border text-slate-600"
                      }`}
                    >
                      <UserX className="w-3 h-3" /> Blanko
                    </button>
                  </div>
                </div>

                {/* Filter & Cetak Per Lokasi SNT khusus Pos B.3b (Bantuan Sewa Rumah Fasilitator) */}
                {activeRabCode === "3b" && (
                  <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-indigo-950">
                          Cetak Per Lokasi SNT — Bantuan Sewa Rumah (6 Lokasi × 4 Bln × Rp2.000.000)
                        </div>
                        <p className="text-[11px] text-indigo-800/80">
                          Pilih satu lokasi SNT untuk edit &amp; cetak khusus lokasi tersebut, atau &ldquo;Semua 6 Lokasi (Pisah Per Lokasi)&rdquo; agar tiap lokasi tercetak paket kontrak, tanda terima &amp; kwitansinya sendiri.
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSewaLocationFilter("SPLIT_ALL_LOCATIONS")}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                          sewaLocationFilter === "SPLIT_ALL_LOCATIONS"
                            ? "bg-indigo-700 text-white border-indigo-800"
                            : "bg-white text-slate-700 border-indigo-200 hover:bg-indigo-100"
                        }`}
                      >
                        Semua 6 Lokasi (Pisah Per Lokasi)
                      </button>
                      <button
                        type="button"
                        onClick={() => setSewaLocationFilter("ALL_COMBINED")}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                          sewaLocationFilter === "ALL_COMBINED"
                            ? "bg-indigo-700 text-white border-indigo-800"
                            : "bg-white text-slate-700 border-indigo-200 hover:bg-indigo-100"
                        }`}
                      >
                        Gabungan 6 Lokasi
                      </button>
                      {SNT_WILAYAH_2_LOCATIONS.map((loc) => {
                        const locSewa = sewaDraftsByLoc[loc.id];
                        const fasilLabel =
                          locSewa?.namaPemilik?.trim() || locSewa?.namaFasilitator?.trim() || "";
                        return (
                          <button
                            key={loc.id}
                            type="button"
                            onClick={() => setSewaLocationFilter(loc.id)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors text-left ${
                              sewaLocationFilter === loc.id
                                ? "bg-slate-900 text-white border-slate-900"
                                : "bg-white text-slate-700 border-slate-200 hover:bg-indigo-50"
                            }`}
                          >
                            <span>{loc.label}</span>
                            {fasilLabel ? (
                              <span
                                className={`block text-[10px] font-normal ${
                                  sewaLocationFilter === loc.id ? "text-indigo-200" : "text-slate-500"
                                }`}
                              >
                                {fasilLabel}
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Selector Per Lokasi SNT khusus Pos B.3a (Transport Pindah Fasil) & Perjalanan Dinas Korwil (B.2a/B.2b/B.2c) */}
                {isSntLocationGroupedPos(activeRabCode) && (() => {
                  const locGroups = groupEvidenceItemsBySntLocation(currentDraft.items);
                  if (locGroups.length === 0) return null;
                  return (
                    <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-3.5 space-y-2.5 text-xs">
                      <div>
                        <div className="font-bold text-indigo-950 flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-indigo-700" />
                          Pengelompokan Per Lokasi SNT — {activeMeta.shortTitle} (Pos {activeMeta.displayCode})
                        </div>
                        <p className="text-[11px] text-indigo-800/80 mt-0.5">
                          Pelaporan di BKU dikelompokkan berdasarkan lokasi SNT. Tabel rincian, Tanda Terima, Kwitansi, dan kirim Google Drive/Sheet otomatis dikelompokkan per lokasi SNT. Pilih satu lokasi bila ingin menyaring atau mencetak khusus 1 lokasi SNT.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setTravelLocationFilter("SPLIT_ALL_LOCATIONS")}
                          className={`px-2.5 py-1.5 rounded-md text-[11px] font-semibold border transition-colors ${
                            travelLocationFilter === "SPLIT_ALL_LOCATIONS"
                              ? "bg-indigo-700 text-white border-indigo-800"
                              : "bg-white text-slate-700 border-indigo-200 hover:bg-indigo-100"
                          }`}
                        >
                          Semua Lokasi SNT ({locGroups.length} Lokasi · Pisah Per Lokasi)
                        </button>
                        {locGroups.map((lg) => (
                          <button
                            key={lg.locationId}
                            type="button"
                            onClick={() => setTravelLocationFilter(lg.locationId)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors text-left ${
                              travelLocationFilter === lg.locationId
                                ? "bg-slate-900 text-white border-slate-900"
                                : "bg-white text-slate-700 border-slate-200 hover:bg-indigo-50"
                            }`}
                          >
                            <span>{lg.locationLabel}</span>
                            <span
                              className={`block text-[10px] font-normal ${
                                travelLocationFilter === lg.locationId ? "text-indigo-200" : "text-slate-500"
                              }`}
                            >
                              {lg.items.length} baris · {formatCurrency(lg.totalNominal)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {/* Form Khusus Kontrak Sewa Rumah (muncul bila Pos B.3b & Kontrak Sewa dicentang) */}
                {activeRabCode === "3b" && sewaIncludeKontrak && (
                  <div className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-indigo-950 flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5" /> Kontrak Sewa Rumah — {activeSewaDraft.lokasiSnt}
                      </div>
                      <select
                        value={activeSewaLocId}
                        onChange={(e) => setSewaLocationFilter(e.target.value)}
                        className="h-7 px-2 rounded border border-indigo-300 bg-white text-[11px] font-semibold text-indigo-950"
                      >
                        {SNT_WILAYAH_2_LOCATIONS.map((loc) => (
                          <option key={loc.id} value={loc.id}>
                            Edit Kontrak: {loc.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Nomor Kontrak</label>
                        <Input
                          value={activeSewaDraft.nomorKontrak}
                          onChange={(e) => updateActiveSewaDraft({ nomorKontrak: e.target.value })}
                          className="h-8 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Nama Pemilik Rumah</label>
                        <Input
                          value={activeSewaDraft.namaPemilik}
                          onChange={(e) => {
                            const nextOwner = e.target.value;
                            updateActiveSewaDraft({ namaPemilik: nextOwner });
                            updateCurrentDraft((p) => ({
                              ...p,
                              items: p.items.map((it) =>
                                matchWilayah2LocationId(it.lokasi) === activeSewaLocId &&
                                (!it.penerima || it.penerima === activeSewaDraft.namaPemilik)
                                  ? { ...it, penerima: nextOwner }
                                  : it
                              ),
                            }));
                          }}
                          placeholder="Kosongkan untuk blanko..."
                          className="h-8 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Fasilitator Penghuni</label>
                        <Input
                          value={activeSewaDraft.namaFasilitator}
                          onChange={(e) => updateActiveSewaDraft({ namaFasilitator: e.target.value })}
                          placeholder="Nama fasilitator..."
                          className="h-8 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">NIK Pemilik Rumah</label>
                        <Input
                          value={activeSewaDraft.nikPemilik}
                          onChange={(e) => updateActiveSewaDraft({ nikPemilik: e.target.value })}
                          placeholder="NIK pemilik rumah..."
                          className="h-8 text-xs bg-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Alamat Rumah Sewa</label>
                        <Input
                          value={activeSewaDraft.alamatRumahSewa}
                          onChange={(e) => updateActiveSewaDraft({ alamatRumahSewa: e.target.value })}
                          placeholder="Alamat lengkap..."
                          className="h-8 text-xs bg-white"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Bulan</label>
                          <Input
                            type="number"
                            min={1}
                            max={6}
                            value={activeSewaDraft.jumlahBulan}
                            onChange={(e) => updateActiveSewaDraft({ jumlahBulan: Number(e.target.value) || 1 })}
                            className="h-8 text-xs bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Tarif/Bln</label>
                          <Input
                            type="number"
                            value={activeSewaDraft.tarifPerBulan}
                            onChange={(e) => updateActiveSewaDraft({ tarifPerBulan: Number(e.target.value) || 0 })}
                            className="h-8 text-xs bg-white"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Form Khusus Berita Acara Serah Terima (BAST) Hardisk Eksternal 1 TB — Pos B.7c */}
                {activeRabCode === "7c" && hddIncludeBast && (
                  <div className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-indigo-950 flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5" /> Berita Acara Serah Terima (BAST) — Hardisk Eksternal 1 TB (Pos B.7c)
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setHddBastDraft(getDefaultBastHddDraft(fasilitators))}
                          className="h-7 px-2 text-[11px] bg-white gap-1"
                        >
                          <RotateCcw className="w-3 h-3" /> Reset BAST
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() =>
                            openHtmlWindow(
                              renderBastHddPdfHtml({
                                draft: hddBastDraft,
                                profile,
                                kopSurat: currentDraft.kopSurat,
                                showRabCode: currentDraft.showRabCode,
                                fasilitators,
                                includeSignatures: currentDraft.includeSignatures !== false,
                              })
                            )
                          }
                          className="h-7 px-2.5 text-[11px] bg-indigo-700 hover:bg-indigo-800 text-white gap-1"
                        >
                          <Printer className="w-3 h-3" /> Cetak BAST Saja
                        </Button>
                      </div>
                    </div>

                    {/* Switch Mode BAST: Gabungan Pengadaan vs Distribusi Per Lokasi SNT */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          {
                            id: "GABUNGAN_PENGADAAN" as BastBarangMode,
                            label: "BAST Gabungan Pengadaan (1 Lembar · 6 Unit)",
                          },
                          {
                            id: "PER_LOKASI_FASIL" as BastBarangMode,
                            label: "BAST Distribusi Per Lokasi SNT (6 Lembar · Per Fasilitator)",
                          },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            setHddBastDraft((prev) => ({ ...prev, bastMode: m.id }))
                          }
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                            hddBastDraft.bastMode === m.id
                              ? "bg-indigo-700 text-white border-indigo-800"
                              : "bg-white text-slate-700 border-indigo-200 hover:bg-indigo-100"
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Nomor BAST</label>
                        <Input
                          value={hddBastDraft.nomorBast}
                          onChange={(e) =>
                            setHddBastDraft((p) => ({ ...p, nomorBast: e.target.value }))
                          }
                          className="h-8 text-xs bg-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Tanggal BAST</label>
                        <Input
                          type="date"
                          value={hddBastDraft.tanggalBast}
                          onChange={(e) =>
                            setHddBastDraft((p) => ({ ...p, tanggalBast: e.target.value }))
                          }
                          className="h-8 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Tempat Penandatanganan</label>
                        <Input
                          value={hddBastDraft.tempatBast}
                          onChange={(e) =>
                            setHddBastDraft((p) => ({ ...p, tempatBast: e.target.value }))
                          }
                          className="h-8 text-xs bg-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                          {hddBastDraft.bastMode === "PER_LOKASI_FASIL"
                            ? "Pihak Pertama (Korwil — Menyerahkan)"
                            : "Pihak Pertama (Penyedia — Menyerahkan)"}
                        </label>
                        <Input
                          value={
                            hddBastDraft.bastMode === "PER_LOKASI_FASIL"
                              ? hddBastDraft.pihakKeduaNama
                              : hddBastDraft.pihakPertamaNama
                          }
                          onChange={(e) =>
                            setHddBastDraft((p) =>
                              p.bastMode === "PER_LOKASI_FASIL"
                                ? { ...p, pihakKeduaNama: e.target.value }
                                : { ...p, pihakPertamaNama: e.target.value }
                            )
                          }
                          className="h-8 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                          {hddBastDraft.bastMode === "PER_LOKASI_FASIL"
                            ? "Jabatan Pihak Pertama"
                            : "Pihak Kedua (Pelaksana — Menerima)"}
                        </label>
                        <Input
                          value={
                            hddBastDraft.bastMode === "PER_LOKASI_FASIL"
                              ? hddBastDraft.pihakKeduaJabatan
                              : hddBastDraft.pihakKeduaNama
                          }
                          onChange={(e) =>
                            setHddBastDraft((p) =>
                              p.bastMode === "PER_LOKASI_FASIL"
                                ? { ...p, pihakKeduaJabatan: e.target.value }
                                : { ...p, pihakKeduaNama: e.target.value }
                            )
                          }
                          className="h-8 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                          {hddBastDraft.bastMode === "PER_LOKASI_FASIL"
                            ? "Mengetahui (Mode Gabungan)"
                            : "Mengetahui (Ketua Tim Pelaksana)"}
                        </label>
                        {hddBastDraft.bastMode === "PER_LOKASI_FASIL" ? (
                          <div className="h-8 px-2.5 flex items-center rounded-md border border-indigo-200 bg-indigo-50/70 text-[11px] text-indigo-900">
                            Otomatis per Kepala Sekolah di tabel bawah
                          </div>
                        ) : (
                          <Input
                            value={hddBastDraft.mengetahuiNama}
                            onChange={(e) =>
                              setHddBastDraft((p) => ({ ...p, mengetahuiNama: e.target.value }))
                            }
                            placeholder="Kosongkan untuk garis titik-titik..."
                            className="h-8 text-xs bg-white"
                          />
                        )}
                      </div>
                    </div>

                    {/* Tabel Rincian 6 Unit Hardisk Eksternal 1 TB */}
                    <div className="overflow-x-auto rounded border border-indigo-200 bg-white">
                      <table className="w-full text-[11px] border-collapse">
                        <thead>
                          <tr className="bg-indigo-100/70 text-indigo-950 border-b border-indigo-200">
                            <th className="py-1.5 px-2 text-center w-8">No</th>
                            <th className="py-1.5 px-2 text-left">Lokasi SNT</th>
                            <th className="py-1.5 px-2 text-left">Fasilitator / PIC</th>
                            <th className="py-1.5 px-2 text-left">Spesifikasi</th>
                            <th className="py-1.5 px-2 text-left w-28">No. Seri (S/N)</th>
                            <th className="py-1.5 px-2 text-left w-28">Kondisi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {hddBastDraft.items.map((bItem, bIdx) => (
                            <tr key={bItem.id}>
                              <td className="py-1 px-2 text-center font-semibold text-slate-500">
                                {bIdx + 1}
                              </td>
                              <td className="py-1 px-2 font-semibold text-slate-800 whitespace-nowrap">
                                {bItem.lokasi}
                              </td>
                              <td className="py-1 px-1.5">
                                <Input
                                  value={bItem.penerimaLokasi}
                                  onChange={(e) =>
                                    setHddBastDraft((p) => ({
                                      ...p,
                                      items: p.items.map((x, xi) =>
                                        xi === bIdx ? { ...x, penerimaLokasi: e.target.value } : x
                                      ),
                                    }))
                                  }
                                  placeholder="Nama fasilitator..."
                                  className="h-7 text-[11px] bg-white"
                                />
                              </td>
                              <td className="py-1 px-1.5">
                                <Input
                                  value={bItem.spesifikasi}
                                  onChange={(e) =>
                                    setHddBastDraft((p) => ({
                                      ...p,
                                      items: p.items.map((x, xi) =>
                                        xi === bIdx ? { ...x, spesifikasi: e.target.value } : x
                                      ),
                                    }))
                                  }
                                  className="h-7 text-[11px] bg-white"
                                />
                              </td>
                              <td className="py-1 px-1.5">
                                <Input
                                  value={bItem.nomorSeri}
                                  onChange={(e) =>
                                    setHddBastDraft((p) => ({
                                      ...p,
                                      items: p.items.map((x, xi) =>
                                        xi === bIdx ? { ...x, nomorSeri: e.target.value } : x
                                      ),
                                    }))
                                  }
                                  placeholder="Opsional S/N"
                                  className="h-7 text-[11px] bg-white font-mono"
                                />
                              </td>
                              <td className="py-1 px-1.5">
                                <Input
                                  value={bItem.kondisi}
                                  onChange={(e) =>
                                    setHddBastDraft((p) => ({
                                      ...p,
                                      items: p.items.map((x, xi) =>
                                        xi === bIdx ? { ...x, kondisi: e.target.value } : x
                                      ),
                                    }))
                                  }
                                  className="h-7 text-[11px] bg-white"
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Tabel Mengetahui: Kepala Sekolah per Lokasi SNT (khusus Mode Per Lokasi) */}
                    {hddBastDraft.bastMode === "PER_LOKASI_FASIL" && (
                      <div className="space-y-1.5 pt-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-[11px] font-semibold text-indigo-950">
                            Mengetahui · Kepala Sekolah per Lokasi SNT (Default TTD Basah, Upload TTD Opsional)
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setHddBastDraft((p) => ({
                                ...p,
                                items: p.items.map((x) => {
                                  const def = getDefaultKepalaSekolahByLocation(x.lokasi);
                                  if (!def) return x;
                                  return {
                                    ...x,
                                    namaSekolah: def.namaSekolah,
                                    kepalaSekolahNama: def.kepalaSekolahNama,
                                    kepalaSekolahNip: def.kepalaSekolahNip || x.kepalaSekolahNip || "",
                                  };
                                }),
                              }))
                            }
                            className="text-[11px] font-medium text-indigo-700 hover:text-indigo-900 underline underline-offset-2"
                          >
                            Muat Default 6 Kepsek
                          </button>
                        </div>
                        <div className="overflow-x-auto rounded border border-indigo-200 bg-white">
                          <table className="w-full text-[11px] border-collapse">
                            <thead>
                              <tr className="bg-slate-50 text-slate-700 border-b border-indigo-100">
                                <th className="py-1.5 px-2 text-center w-8">No</th>
                                <th className="py-1.5 px-2 text-left w-44">Nama Sekolah</th>
                                <th className="py-1.5 px-2 text-left">Nama Kepala Sekolah</th>
                                <th className="py-1.5 px-2 text-left w-44">NIP</th>
                                <th className="py-1.5 px-2 text-left w-44">TTD Kepsek (Opsional)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {hddBastDraft.items.map((bItem, bIdx) => (
                                <tr key={`${bItem.id}-kepsek`}>
                                  <td className="py-1 px-2 text-center font-semibold text-slate-500">
                                    {bIdx + 1}
                                  </td>
                                  <td className="py-1 px-1.5">
                                    <Input
                                      value={bItem.namaSekolah || ""}
                                      onChange={(e) =>
                                        setHddBastDraft((p) => ({
                                          ...p,
                                          items: p.items.map((x, xi) =>
                                            xi === bIdx ? { ...x, namaSekolah: e.target.value } : x
                                          ),
                                        }))
                                      }
                                      placeholder="Mis. SNT 15 Buton Tengah"
                                      className="h-7 text-[11px] bg-white"
                                    />
                                  </td>
                                  <td className="py-1 px-1.5">
                                    <Input
                                      value={bItem.kepalaSekolahNama || ""}
                                      onChange={(e) =>
                                        setHddBastDraft((p) => ({
                                          ...p,
                                          items: p.items.map((x, xi) =>
                                            xi === bIdx ? { ...x, kepalaSekolahNama: e.target.value } : x
                                          ),
                                        }))
                                      }
                                      placeholder="Nama lengkap & gelar Kepsek..."
                                      className="h-7 text-[11px] bg-white"
                                    />
                                  </td>
                                  <td className="py-1 px-1.5">
                                    <Input
                                      value={bItem.kepalaSekolahNip || ""}
                                      onChange={(e) =>
                                        setHddBastDraft((p) => ({
                                          ...p,
                                          items: p.items.map((x, xi) =>
                                            xi === bIdx ? { ...x, kepalaSekolahNip: e.target.value } : x
                                          ),
                                        }))
                                      }
                                      placeholder="Isi NIP jika ada"
                                      className="h-7 text-[11px] bg-white font-mono"
                                    />
                                  </td>
                                  <td className="py-1 px-1.5">
                                    <div className="flex items-center gap-1.5">
                                      {bItem.kepalaSekolahTtdUrl ? (
                                        <>
                                          <img
                                            src={bItem.kepalaSekolahTtdUrl}
                                            alt={`TTD ${bItem.kepalaSekolahNama || bItem.lokasi}`}
                                            className="h-6 max-w-[54px] object-contain rounded border border-slate-200 bg-white px-0.5"
                                          />
                                          <label className="cursor-pointer inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-[10px] font-medium text-indigo-800 transition-colors">
                                            {uploadingKepsekTtdIdx === bIdx ? (
                                              <Loader2 className="w-3 h-3 animate-spin" />
                                            ) : (
                                              "Ganti"
                                            )}
                                            <input
                                              type="file"
                                              accept="image/png,image/jpeg,image/webp"
                                              className="hidden"
                                              disabled={uploadingKepsekTtdIdx === bIdx}
                                              onChange={(e) => {
                                                const f = e.target.files?.[0];
                                                if (f) void handleUploadKepsekTtd(bIdx, f);
                                                e.target.value = "";
                                              }}
                                            />
                                          </label>
                                          <button
                                            type="button"
                                            title="Hapus TTD Kepsek (kembali ke TTD basah)"
                                            onClick={() =>
                                              setHddBastDraft((p) => ({
                                                ...p,
                                                items: p.items.map((x, xi) =>
                                                  xi === bIdx ? { ...x, kepalaSekolahTtdUrl: "" } : x
                                                ),
                                              }))
                                            }
                                            className="p-0.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                          >
                                            <X className="w-3.5 h-3.5" />
                                          </button>
                                        </>
                                      ) : (
                                        <>
                                          <label className="cursor-pointer inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-[10px] font-medium text-slate-700 transition-colors">
                                            {uploadingKepsekTtdIdx === bIdx ? (
                                              <Loader2 className="w-3 h-3 animate-spin" />
                                            ) : (
                                              <CloudUpload className="w-3 h-3 text-indigo-600" />
                                            )}
                                            Upload TTD
                                            <input
                                              type="file"
                                              accept="image/png,image/jpeg,image/webp"
                                              className="hidden"
                                              disabled={uploadingKepsekTtdIdx === bIdx}
                                              onChange={(e) => {
                                                const f = e.target.files?.[0];
                                                if (f) void handleUploadKepsekTtd(bIdx, f);
                                                e.target.value = "";
                                              }}
                                            />
                                          </label>
                                          <span className="text-[10px] text-slate-400">TTD basah</span>
                                        </>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <p className="text-[10px] text-slate-500">
                          NIP Tidore Kepulauan belum tercantum di file absensi dan 2 digit tengah NIP Minahasa Utara tertutup stempel; silakan lengkapi manual bila sudah tersedia.
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* Kotak Profil Penerima Slip Gaji / Honorarium (auto muncul saat Slip Gaji dicentang) */}
                {currentDraft.includeSlipGaji && (
                  <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-3.5 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-teal-950">
                        Profil Penerima Slip Gaji / Honorarium ({activeMeta.displayCode})
                        {(activeRabCode === "3" || activeRabCode === "5") && (
                          <span className="block text-[11px] font-normal text-teal-900/80 mt-0.5">
                            Nomor Dokumen Slip otomatis menggunakan format{" "}
                            <span className="font-mono font-semibold">NNN/SH-SNT/MTC/ROMAWI/2026</span>{" "}
                            (rentang {activeSlipRange.start}–{activeSlipRange.end}, Romawi mengikuti bulan slip).
                          </span>
                        )}
                      </div>
                      <select
                        value=""
                        onChange={(e) => {
                          const f = fasilitators.find((x) => x.id === e.target.value);
                          if (!f) return;
                          const bankStr = [f.bankName, f.bankAccount].filter(Boolean).join(" — ");
                          updateCurrentDraft((p) => ({
                            ...p,
                            slipNamaPenerima: f.namaLengkap,
                            slipNpwpNik: f.npwpNik || p.slipNpwpNik,
                            slipRekening: bankStr || p.slipRekening,
                          }));
                        }}
                        className="h-7 px-2 rounded border border-teal-300 bg-white text-[11px] font-medium"
                      >
                        <option value="">-- Tarik dari Profil Fasilitator DB (Opsional) --</option>
                        {fasilitators.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.namaLengkap} ({f.lokasiSNT || "Wilayah 2"})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Nama Penerima Default</label>
                        <Input
                          value={currentDraft.slipNamaPenerima || ""}
                          onChange={(e) =>
                            updateCurrentDraft((p) => ({
                              ...p,
                              slipNamaPenerima: e.target.value,
                              items: p.items.map((it) =>
                                !it.penerima || it.penerima === p.slipNamaPenerima
                                  ? { ...it, penerima: e.target.value }
                                  : it
                              ),
                            }))
                          }
                          placeholder="Nama lengkap penerima..."
                          className="h-8 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Peran / Jabatan</label>
                        <Input
                          value={currentDraft.slipPeranJabatan || ""}
                          onChange={(e) => updateCurrentDraft((p) => ({ ...p, slipPeranJabatan: e.target.value }))}
                          className="h-8 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Kegiatan</label>
                        <Input
                          value={currentDraft.slipKegiatan || DEFAULT_SLIP_KEGIATAN_LABEL}
                          onChange={(e) => updateCurrentDraft((p) => ({ ...p, slipKegiatan: e.target.value }))}
                          className="h-8 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">NPWP / NIK</label>
                        <Input
                          value={currentDraft.slipNpwpNik || ""}
                          onChange={(e) => updateCurrentDraft((p) => ({ ...p, slipNpwpNik: e.target.value }))}
                          placeholder="NPWP / NIK penerima..."
                          className="h-8 text-xs bg-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Rekening Penerima</label>
                        <Input
                          value={currentDraft.slipRekening || ""}
                          onChange={(e) => updateCurrentDraft((p) => ({ ...p, slipRekening: e.target.value }))}
                          placeholder="Bank — No. Rekening"
                          className="h-8 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Disiapkan oleh (Bagian Administrasi)</label>
                        <Input
                          value={currentDraft.slipDisiapkanOleh || DEFAULT_SNT_ADMIN_PROFILE.nama}
                          onChange={(e) => updateCurrentDraft((p) => ({ ...p, slipDisiapkanOleh: e.target.value }))}
                          placeholder={DEFAULT_SNT_ADMIN_PROFILE.nama}
                          className="h-8 text-xs bg-white"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Pengaturan Nomor Dokumen, Periode, Tanggal & Invoice */}
                <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2.5 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <div>
                      <div className="flex items-center justify-between mb-0.5">
                        <label className="block text-[11px] font-semibold text-slate-700">No. Invoice</label>
                        <button
                          type="button"
                          onClick={async () => {
                            const activeKop = currentDraft.kopSurat || activeMeta.defaultKop;
                            const totalAmt = currentDraft.items.reduce((s, it) => s + (Number(it.nominal) || 0), 0);
                            const res = await allocateOfficialDocNumberForEvidence({
                              kind: "INV",
                              entityCode: resolveEntityCodeFromKop(activeKop),
                              date: currentDraft.tanggalDokumen,
                              perihal: currentDraft.judulDokumen,
                              nominal: totalAmt,
                            });
                            if (!res.success || !("docNumber" in res)) {
                              setBanner({ type: "err", text: ("error" in res && res.error) || "Gagal mengambil nomor." });
                              return;
                            }
                            updateCurrentDraft((p) => ({ ...p, invoiceNo: res.docNumber }));
                            setBanner({ type: "ok", text: `Nomor Invoice resmi terdaftar: ${res.docNumber}` });
                            router.refresh();
                          }}
                          className="text-[10px] font-bold text-blue-700 hover:underline"
                        >
                          + No. Resmi
                        </button>
                      </div>
                      <Input
                        value={currentDraft.invoiceNo || ""}
                        onChange={(e) => updateCurrentDraft((p) => ({ ...p, invoiceNo: e.target.value }))}
                        placeholder="Otomatis / klik + No. Resmi"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-0.5">
                        <label className="block text-[11px] font-semibold text-slate-700">No. Kwitansi / Slip</label>
                        <button
                          type="button"
                          onClick={async () => {
                            const activeKop = currentDraft.kopSurat || activeMeta.defaultKop;
                            const totalAmt = currentDraft.items.reduce((s, it) => s + (Number(it.nominal) || 0), 0);
                            const res = await allocateOfficialDocNumberForEvidence({
                              kind: "KW",
                              entityCode: resolveEntityCodeFromKop(activeKop),
                              date: currentDraft.tanggalDokumen,
                              perihal: currentDraft.judulDokumen,
                              nominal: totalAmt,
                            });
                            if (!res.success || !("docNumber" in res)) {
                              setBanner({ type: "err", text: ("error" in res && res.error) || "Gagal mengambil nomor." });
                              return;
                            }
                            updateCurrentDraft((p) => ({ ...p, kuitansiNoPrefix: res.docNumber }));
                            setBanner({ type: "ok", text: `Nomor resmi terdaftar di Buku Register: ${res.docNumber}` });
                            router.refresh();
                          }}
                          className="text-[10px] font-bold text-emerald-700 hover:underline"
                        >
                          + No. Resmi
                        </button>
                      </div>
                      <Input
                        value={currentDraft.kuitansiNoPrefix || ""}
                        onChange={(e) => updateCurrentDraft((p) => ({ ...p, kuitansiNoPrefix: e.target.value }))}
                        placeholder="KWT.2026.MM.DD.001 / + No. Resmi"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Periode Dokumen</label>
                      <Input
                        value={currentDraft.periodeLabel}
                        onChange={(e) => updateCurrentDraft((p) => ({ ...p, periodeLabel: e.target.value }))}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Tanggal Pengesahan</label>
                      <Input
                        type="date"
                        value={currentDraft.tanggalDokumen}
                        onChange={(e) => updateCurrentDraft((p) => ({ ...p, tanggalDokumen: e.target.value }))}
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>

                  {currentDraft.includeInvoice && (
                    <div className="space-y-2.5 pt-2.5 border-t border-slate-100">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] font-bold text-blue-900">
                        Pengaturan Invoice &amp; Rekening Penerima Transfer
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateCurrentDraft((p) => ({
                              ...p,
                              bankAccount: DEFAULT_SNT_KORWIL_PROFILE.rekening,
                              bankHolder: DEFAULT_SNT_KORWIL_PROFILE.nama,
                            }))
                          }
                          className="px-2 py-0.5 rounded border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[10px] font-semibold text-blue-900"
                        >
                          Rek. Korwil ({DEFAULT_SNT_KORWIL_PROFILE.rekening})
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateCurrentDraft((p) => ({
                              ...p,
                              bankAccount: DEFAULT_SNT_ADMIN_PROFILE.rekening,
                              bankHolder: DEFAULT_SNT_ADMIN_PROFILE.nama,
                            }))
                          }
                          className="px-2 py-0.5 rounded border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-[10px] font-semibold text-emerald-900"
                        >
                          Rek. Admin ({DEFAULT_SNT_ADMIN_PROFILE.rekening})
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateCurrentDraft((p) => ({
                              ...p,
                              bankName: profile.reBankName || "BCA",
                              bankAccount: profile.reBankAccount || "704 082 7000",
                              bankHolder: profile.reBankHolder || "PT Jully Tjindrawan Robotik",
                            }))
                          }
                          className="px-2 py-0.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-semibold text-slate-800"
                        >
                          Rek. Robotic (704 082 7000)
                        </button>
                      </div>
                    </div>
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Ditagihkan Kepada</label>
                          <Input
                            value={currentDraft.ditagihkanKepada || "Yayasan Maleo Talenta Cendekia"}
                            onChange={(e) =>
                              updateCurrentDraft((p) => ({
                                ...p,
                                ditagihkanKepada: e.target.value,
                                sudahTerimaDari: e.target.value,
                              }))
                            }
                            className="h-8 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Jatuh Tempo</label>
                          <Input
                            type="date"
                            value={currentDraft.jatuhTempo || ""}
                            onChange={(e) => updateCurrentDraft((p) => ({ ...p, jatuhTempo: e.target.value }))}
                            className="h-8 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">PPN (%)</label>
                          <select
                            value={currentDraft.ppnPct ?? 0}
                            onChange={(e) => updateCurrentDraft((p) => ({ ...p, ppnPct: Number(e.target.value) || 0 }))}
                            className="w-full h-8 px-2 rounded border border-slate-200 bg-white text-xs font-semibold"
                          >
                            <option value={0}>0% (Non-PPN)</option>
                            <option value={11}>11% (PPN)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Bank Penerima</label>
                          <Input
                            value={currentDraft.bankName ?? ""}
                            onChange={(e) => updateCurrentDraft((p) => ({ ...p, bankName: e.target.value }))}
                            placeholder="BCA / BANK MANDIRI"
                            className="h-8 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">No. Rekening Penerima</label>
                          <Input
                            value={currentDraft.bankAccount ?? ""}
                            onChange={(e) => updateCurrentDraft((p) => ({ ...p, bankAccount: e.target.value }))}
                            placeholder="No. rekening transfer..."
                            className="h-8 text-xs font-mono"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                            Atas Nama Rekening Penerima
                          </label>
                          <Input
                            value={currentDraft.bankHolder ?? ""}
                            onChange={(e) => updateCurrentDraft((p) => ({ ...p, bankHolder: e.target.value }))}
                            placeholder="PT Jully Tjindrawan Robotik / MALEO TALENTA CENDEKIA"
                            className="h-8 text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {currentDraft.includeDaftarTandaTerima && (
                    <div className="space-y-2.5 pt-2.5 border-t border-slate-100">
                      <div className="text-[11px] font-bold text-cyan-900">
                        Pengaturan Tanda Terima
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1.5">
                          <label className="block text-[11px] font-semibold text-slate-700">
                            Dibayarkan oleh (Teks Penandatangan Kiri)
                          </label>
                          <div className="grid grid-cols-1 gap-1.5">
                            {TANDA_TERIMA_PAYER_OPTIONS.map((opt) => {
                              const currentPayer = (
                                currentDraft.tandaTerimaDibayarkanOleh ??
                                DEFAULT_ROBOTIC_PREPARER_LABEL
                              ).trim();
                              const isSelected = currentPayer === opt;
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() =>
                                    updateCurrentDraft((p) => ({
                                      ...p,
                                      tandaTerimaDibayarkanOleh: opt,
                                    }))
                                  }
                                  className={`text-left px-2.5 py-1.5 rounded-md border text-[11px] font-semibold transition-colors flex items-center gap-2 ${
                                    isSelected
                                      ? "bg-cyan-700 text-white border-cyan-800 shadow-xs"
                                      : "bg-white text-slate-700 border-cyan-200 hover:bg-cyan-50"
                                  }`}
                                >
                                  <span
                                    className={`w-3 h-3 rounded-full border shrink-0 flex items-center justify-center ${
                                      isSelected ? "border-white bg-white" : "border-slate-400"
                                    }`}
                                  >
                                    {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-cyan-700" />}
                                  </span>
                                  <span className="truncate">{opt}</span>
                                </button>
                              );
                            })}
                          </div>
                          <Input
                            value={
                              currentDraft.tandaTerimaDibayarkanOleh ??
                              DEFAULT_ROBOTIC_PREPARER_LABEL
                            }
                            onChange={(e) =>
                              updateCurrentDraft((p) => ({ ...p, tandaTerimaDibayarkanOleh: e.target.value }))
                            }
                            placeholder={DEFAULT_ROBOTIC_PREPARER_LABEL}
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="space-y-2.5">
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <label className="block text-[11px] font-semibold text-slate-700">
                                Penerima (Kepada Yth. &amp; Diterima Oleh)
                              </label>
                              <div className="flex flex-wrap gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateCurrentDraft((p) => ({
                                      ...p,
                                      tandaTerimaPenerima: DEFAULT_SNT_KORWIL_PROFILE.nama,
                                      recipientMode: "MANUAL",
                                    }))
                                  }
                                  className="px-1.5 py-0.5 rounded border border-cyan-200 bg-cyan-50 hover:bg-cyan-100 text-[10px] font-semibold text-cyan-900"
                                >
                                  Korwil
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateCurrentDraft((p) => ({
                                      ...p,
                                      tandaTerimaPenerima: DEFAULT_SNT_ADMIN_PROFILE.nama,
                                      recipientMode: "MANUAL",
                                    }))
                                  }
                                  className="px-1.5 py-0.5 rounded border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-[10px] font-semibold text-emerald-900"
                                >
                                  Admin
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateCurrentDraft((p) => ({
                                      ...p,
                                      tandaTerimaPenerima: "",
                                      recipientMode: "BLANK",
                                    }))
                                  }
                                  className="px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-semibold text-slate-700"
                                >
                                  Kosongkan
                                </button>
                              </div>
                            </div>
                            <Input
                              value={
                                currentDraft.tandaTerimaPenerima ??
                                (currentDraft.recipientMode === "MANUAL"
                                  ? currentDraft.items[0]?.penerima || currentDraft.slipNamaPenerima || ""
                                  : "")
                              }
                              onChange={(e) => {
                                const val = e.target.value;
                                updateCurrentDraft((p) => ({
                                  ...p,
                                  tandaTerimaPenerima: val,
                                  recipientMode: val.trim().length > 0 ? "MANUAL" : p.recipientMode,
                                }));
                              }}
                              placeholder="Isi nama penerima (kosongkan untuk blanko titik-titik)..."
                              className="h-8 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                              Catatan Tanda Terima / Invoice
                            </label>
                            <Input
                              value={currentDraft.catatan || ""}
                              onChange={(e) => updateCurrentDraft((p) => ({ ...p, catatan: e.target.value }))}
                              placeholder="Catatan opsional..."
                              className="h-8 text-xs"
                            />
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-4">
                        <label className="flex items-center gap-1.5 cursor-pointer text-slate-700">
                          <input
                            type="checkbox"
                            checked={currentDraft.showRabCode ?? true}
                            onChange={(e) => updateCurrentDraft((p) => ({ ...p, showRabCode: e.target.checked }))}
                          />
                          <span>Tampilkan Kode RAB</span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer text-slate-700">
                          <input
                            type="checkbox"
                            checked={Boolean(currentDraft.includePphColumn)}
                            onChange={(e) => updateCurrentDraft((p) => ({ ...p, includePphColumn: e.target.checked }))}
                          />
                          <span>Tabel PPh % (Neto) pada Daftar Tanda Terima</span>
                        </label>
                        {currentDraft.includePphColumn && (
                          <div className="flex items-center gap-1">
                            <span className="text-[11px] font-semibold text-slate-600">Tarif PPh (%):</span>
                            <input
                              type="number"
                              min={0}
                              max={30}
                              step={0.5}
                              value={currentDraft.pphPct ?? 0}
                              onChange={(e) => updateCurrentDraft((p) => ({ ...p, pphPct: Number(e.target.value) || 0 }))}
                              className="w-16 h-7 px-1.5 border rounded bg-white text-xs text-center font-semibold"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {currentDraft.includeKwitansi && (() => {
                    const genRecordedItems = currentDraft.items.flatMap((it) => {
                      const desc = it.uraian || activeMeta.shortTitle;
                      const rec = checkGenericLineRecorded(activeRabCode, it.id, desc, it.nominal, it.lokasi);
                      return rec.isRecorded
                        ? rec.expenseIds.map((expenseId) => ({
                            expenseId,
                            amount: Number(it.nominal) || 0,
                          }))
                        : [];
                    });
                    return (
                      <div className="pt-2.5 border-t border-slate-100 space-y-3">
                        <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-3 space-y-2 text-xs">
                          <div className="font-bold text-teal-950">
                            Penandatangan Kwitansi — Dibuat oleh ({activeMeta.displayCode})
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {[
                              { label: "Kosongkan (Tanda Tangan Manual)", value: "" },
                              {
                                label: `Admin (${DEFAULT_SNT_ADMIN_PROFILE.nama})`,
                                value: DEFAULT_SNT_ADMIN_PROFILE.nama,
                              },
                              {
                                label: `Korwil (${DEFAULT_SNT_KORWIL_PROFILE.nama})`,
                                value: DEFAULT_SNT_KORWIL_PROFILE.nama,
                              },
                              {
                                label: DEFAULT_ROBOTIC_PREPARER_LABEL,
                                value: DEFAULT_ROBOTIC_PREPARER_LABEL,
                              },
                            ].map((opt) => {
                              const currentVal =
                                currentDraft.kwitansiDibuatOleh !== undefined
                                  ? currentDraft.kwitansiDibuatOleh.trim()
                                  : DEFAULT_ROBOTIC_PREPARER_LABEL;
                              const isSelected = currentVal === opt.value;
                              return (
                                <button
                                  key={opt.label}
                                  type="button"
                                  onClick={() =>
                                    updateCurrentDraft((p) => ({
                                      ...p,
                                      kwitansiDibuatOleh: opt.value,
                                    }))
                                  }
                                  className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-colors ${
                                    isSelected
                                      ? "bg-teal-700 text-white border-teal-800 shadow-xs"
                                      : "bg-white text-slate-700 border-teal-200 hover:bg-teal-50"
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                          <Input
                            value={currentDraft.kwitansiDibuatOleh ?? ""}
                            onChange={(e) =>
                              updateCurrentDraft((p) => ({
                                ...p,
                                kwitansiDibuatOleh: e.target.value,
                              }))
                            }
                            placeholder="Kosongkan untuk blanko titik-titik, atau pilih / ketik nama pembuat kwitansi..."
                            className="h-8 text-xs bg-white"
                          />
                        </div>

                        <KwitansiTaxControls
                          title={`Pengaturan Pajak Kwitansi (${activeMeta.displayCode})`}
                          value={activeGenericKwitansiTax}
                          onChange={(next) =>
                            updateCurrentDraft((p) => ({
                              ...p,
                              kwitansiTaxMode: next.taxMode,
                              kwitansiPpnPct: next.ppnPct,
                              kwitansiPpnBasis: next.ppnBasis,
                              kwitansiPphType: next.pphType,
                              kwitansiPphPct: next.pphPct,
                            }))
                          }
                          syncAction={{
                            recordedCount: genRecordedItems.length,
                            isSyncing: isSyncingTax,
                            onSync: () =>
                              handleSyncTaxToBku(
                                genRecordedItems,
                                activeGenericKwitansiTax,
                                activeMeta.displayCode
                              ),
                          }}
                        />
                      </div>
                    );
                  })()}
                </div>

                {/* Tabel Rincian Baris Pos RAB */}
                {(() => {
                  const isSingleSewaLoc =
                    activeRabCode === "3b" &&
                    SNT_WILAYAH_2_LOCATIONS.some((l) => l.id === sewaLocationFilter);
                  const isTravelLocGrouped = isSntLocationGroupedPos(activeRabCode);
                  const isSingleTravelLoc =
                    isTravelLocGrouped && travelLocationFilter !== "SPLIT_ALL_LOCATIONS";
                  const visibleIndexedItems = currentDraft.items
                    .map((it, origIdx) => ({ it, origIdx }))
                    .filter(({ it }) => {
                      if (isSingleSewaLoc) {
                        return matchWilayah2LocationId(it.lokasi) === sewaLocationFilter;
                      }
                      if (isSingleTravelLoc) {
                        return resolveEvidenceItemLocation(it).id === travelLocationFilter;
                      }
                      return true;
                    });
                  const visibleTotal = visibleIndexedItems.reduce(
                    (s, { it }) => s + (Number(it.nominal) || 0),
                    0
                  );
                  const genericWithStatus = visibleIndexedItems.map(({ it }) => {
                    const desc = it.uraian || activeMeta.shortTitle;
                    return {
                      it,
                      desc,
                      rec: checkGenericLineRecorded(activeRabCode, it.id, desc, it.nominal, it.lokasi),
                    };
                  });
                  const genericRecordedRows = genericWithStatus.filter((x) => x.rec.isRecorded);
                  const genericPendingRows = genericWithStatus.filter(
                    (x) => !x.rec.isRecorded && (Number(x.it.nominal) || 0) > 0
                  );
                  const genericRecordedIds = Array.from(
                    new Set(genericRecordedRows.flatMap((x) => x.rec.expenseIds))
                  );
                  const genericRecordedLocalKeys = genericRecordedRows.map((x) => x.rec.localKey);

                  // Pengelompokan: Pos B.3a per Lokasi SNT; Perjalanan Dinas Korwil (B.2a/B.2b/B.2c) per Tanggal Pelaksanaan sesuai BKU
                  const isPerjadinByDate = isPerjadinKorwilPos(activeRabCode);
                  const indexedTravelLocationGroups = isTravelLocGrouped
                    ? (isPerjadinByDate
                        ? groupPerjadinItemsByExecutionDate(
                            visibleIndexedItems.map(({ it, origIdx }) => ({ ...it, __origIdx: origIdx }))
                          )
                        : groupEvidenceItemsBySntLocation(
                            visibleIndexedItems.map(({ it, origIdx }) => ({ ...it, __origIdx: origIdx }))
                          )
                      ).map((grp) => {
                        const rawGroup: SntLocationItemGroup<EvidenceLineItem> = {
                          ...grp,
                          items: grp.items.map((x) => {
                            const { __origIdx: _omit, ...rest } = x;
                            void _omit;
                            return rest;
                          }),
                        };
                        const locRec = checkLocationGroupRecorded(activeRabCode, rawGroup);
                        const groupRecipient = resolveSntLocationGroupRecipient({
                          rabCode: activeRabCode,
                          group: rawGroup,
                          fasilitators,
                          fallbackName:
                            activeRabCode === "3a"
                              ? ""
                              : currentDraft.slipNamaPenerima || DEFAULT_SNT_KORWIL_PROFILE.nama,
                        });
                        return {
                          ...grp,
                          rawGroup,
                          locRec,
                          groupRecipient,
                        };
                      })
                    : [];
                  const recordedTravelLocGroups = indexedTravelLocationGroups.filter(
                    (g) => g.locRec.expenseIds.length > 0
                  );
                  const activeDriveSelMap = selectedDriveKeysByScope[activeRabCode] || {};
                  const selectedTravelLocCount = recordedTravelLocGroups.filter((g) =>
                    Boolean(activeDriveSelMap[g.groupKey || g.locationId])
                  ).length;
                  const selectedGenericRowCount = genericRecordedRows.filter(({ it }) =>
                    Boolean(activeDriveSelMap[it.id])
                  ).length;
                  const pendingTravelLocGroups = indexedTravelLocationGroups.filter(
                    (g) => !g.locRec.isRecorded && g.totalNominal > 0
                  );
                  const allTravelRecordedIds = Array.from(
                    new Set([
                      ...genericRecordedIds,
                      ...indexedTravelLocationGroups.flatMap((g) => g.locRec.expenseIds),
                    ])
                  );
                  const allTravelRecordedLocalKeys = Array.from(
                    new Set([
                      ...genericRecordedLocalKeys,
                      ...indexedTravelLocationGroups.map((g) => g.locRec.localKey),
                    ])
                  );
                  const activeSingleTravelLocLabel = isSingleTravelLoc
                    ? indexedTravelLocationGroups[0]?.locationLabel ||
                      SNT_WILAYAH_2_LOCATIONS.find((l) => l.id === travelLocationFilter)?.label ||
                      travelLocationFilter
                    : "";

                  const renderItemRow = (it: EvidenceLineItem, origIdx: number) => {
                    const patchItem = (patch: Partial<EvidenceLineItem>) => {
                      updateCurrentDraft((p) => {
                        const next = [...p.items];
                        const merged = { ...it, ...patch };
                        if (patch.volume !== undefined || patch.hargaSatuan !== undefined) {
                          merged.nominal = Math.round(
                            (Number(merged.volume) || 0) * (Number(merged.hargaSatuan) || 0)
                          );
                        }
                        next[origIdx] = merged;
                        return { ...p, items: next };
                      });
                    };
                    const lineDesc = it.uraian || activeMeta.shortTitle;
                    const lineRec = checkGenericLineRecorded(
                      activeRabCode,
                      it.id,
                      lineDesc,
                      it.nominal,
                      it.lokasi
                    );

                    const isGenericRowChecked = Boolean(activeDriveSelMap[it.id]);

                    return (
                      <tr
                        key={it.id || origIdx}
                        className={
                          !isTravelLocGrouped && isGenericRowChecked
                            ? "bg-emerald-100/50"
                            : lineRec.isRecorded
                              ? "bg-emerald-50/30"
                              : ""
                        }
                      >
                        <td className="py-1.5 px-2 space-y-1">
                          <div className="flex items-center gap-1.5">
                            {!isTravelLocGrouped && lineRec.expenseIds.length > 0 && (
                              <input
                                type="checkbox"
                                checked={isGenericRowChecked}
                                onChange={() => toggleDriveSelection(activeRabCode, it.id)}
                                title="Ceklis untuk kirim baris ini ke Google Drive & Sheet"
                                className="w-3.5 h-3.5 accent-emerald-700 cursor-pointer shrink-0"
                              />
                            )}
                            <input
                              type="date"
                              value={it.tanggal}
                              onChange={(e) => patchItem({ tanggal: e.target.value })}
                              className="w-32 border rounded px-1.5 py-1 text-[11px]"
                            />
                          </div>
                          <input
                            type="text"
                            value={it.lokasi}
                            onChange={(e) => patchItem({ lokasi: e.target.value })}
                            placeholder="Lokasi SNT..."
                            className="w-32 block border rounded px-1.5 py-0.5 text-[11px]"
                          />
                        </td>
                        <td className="py-1.5 px-2 space-y-1">
                          <input
                            type="text"
                            value={it.uraian}
                            onChange={(e) => patchItem({ uraian: e.target.value })}
                            placeholder="Uraian kegiatan / pembayaran..."
                            className="w-full min-w-[180px] border rounded px-1.5 py-1 text-xs"
                          />
                          {(["6a", "6b", "3a", "3b", "7a"].includes(activeRabCode) && fasilitators.length > 0) ? (
                            (() => {
                              const rowLocId =
                                matchWilayah2LocationId(it.lokasi) || matchWilayah2LocationId(it.uraian);
                              const localFasils = fasilitators.filter(
                                (f) => rowLocId && matchWilayah2LocationId(f.lokasiSNT) === rowLocId
                              );
                              const otherFasils = fasilitators.filter(
                                (f) => !rowLocId || matchWilayah2LocationId(f.lokasiSNT) !== rowLocId
                              );
                              const isMatchedFasil = fasilitators.some(
                                (f) => f.namaLengkap === it.penerima
                              );
                              const selectVal =
                                !it.penerima?.trim()
                                  ? ""
                                  : isMatchedFasil
                                    ? it.penerima
                                    : "__MANUAL__";
                              const syncRecipientInUraian = (rawUraian: string, nextRec: string) => {
                                const base = String(rawUraian || "")
                                  .replace(/\s*(?:—|-|\|)\s*a\.?n\.?\s+[^(\n]+$/i, "")
                                  .trim();
                                return nextRec.trim()
                                  ? formatBkuAlignedUraian(base, nextRec.trim())
                                  : base;
                              };
                              return (
                                <div className="space-y-1">
                                  <select
                                    value={selectVal}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      if (val === "__MANUAL__") {
                                        if (isMatchedFasil || !it.penerima?.trim()) {
                                          patchItem({ penerima: " " });
                                        }
                                        return;
                                      }
                                      const patch: Partial<EvidenceLineItem> = { penerima: val };
                                      if (activeRabCode === "6a" || activeRabCode === "6b") {
                                        patch.uraian = syncRecipientInUraian(it.uraian, val);
                                      }
                                      patchItem(patch);
                                      if (val && currentDraft.recipientMode === "BLANK") {
                                        updateCurrentDraft((p) => ({ ...p, recipientMode: "MANUAL" }));
                                      }
                                    }}
                                    className="w-full h-7 px-1.5 rounded border border-slate-200 bg-white text-[11px] font-medium text-slate-800"
                                  >
                                    <option value="">— Pilih Fasilitator / Penerima —</option>
                                    {localFasils.length > 0 && (
                                      <optgroup label={`Fasilitator ${it.lokasi || "Lokasi Ini"}`}>
                                        {localFasils.map((f) => (
                                          <option key={f.id} value={f.namaLengkap}>
                                            {f.namaLengkap}
                                          </option>
                                        ))}
                                      </optgroup>
                                    )}
                                    {otherFasils.length > 0 && (
                                      <optgroup label="Fasilitator Lokasi Lainnya">
                                        {otherFasils.map((f) => (
                                          <option key={f.id} value={f.namaLengkap}>
                                            {f.namaLengkap} ({f.lokasiSNT || "SNT"})
                                          </option>
                                        ))}
                                      </optgroup>
                                    )}
                                    <option value="__MANUAL__">Ketik Manual / Nama Lain...</option>
                                  </select>
                                  {selectVal === "__MANUAL__" && (
                                    <input
                                      type="text"
                                      value={it.penerima.trim() === "" ? "" : it.penerima}
                                      onChange={(e) => {
                                        const nextVal = e.target.value;
                                        const patch: Partial<EvidenceLineItem> = { penerima: nextVal };
                                        if (activeRabCode === "6a" || activeRabCode === "6b") {
                                          patch.uraian = syncRecipientInUraian(it.uraian, nextVal);
                                        }
                                        patchItem(patch);
                                      }}
                                      placeholder="Ketik nama penerima manual..."
                                      className="w-full border border-indigo-200 rounded px-1.5 py-0.5 text-[11px] text-slate-700 bg-indigo-50/30"
                                    />
                                  )}
                                </div>
                              );
                            })()
                          ) : (
                            <input
                              type="text"
                              value={it.penerima}
                              onChange={(e) => patchItem({ penerima: e.target.value })}
                              placeholder={
                                currentDraft.recipientMode === "BLANK"
                                  ? "(Mode Blanko: akan dicetak garis kosong)"
                                  : "Nama penerima..."
                              }
                              className="w-full border rounded px-1.5 py-0.5 text-[11px] text-slate-600"
                            />
                          )}
                          {it.receiptUrls && it.receiptUrls.length > 0 && (
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {resolvePrintableReceiptUrls(it.receiptUrls).map((url, rIdx) => {
                                const isPdf = url.toLowerCase().split("?")[0].endsWith(".pdf");
                                return (
                                  <a
                                    key={url}
                                    href={url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 hover:bg-amber-100 border border-amber-200 text-[10px] font-semibold text-amber-900"
                                  >
                                    <Paperclip className="w-2.5 h-2.5" />
                                    Receipt {rIdx + 1} ({isPdf ? "PDF" : "Foto"})
                                  </a>
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td className="py-1.5 px-1 text-center space-y-1">
                          <div className="flex items-center gap-1 justify-center">
                            <input
                              type="number"
                              step="0.5"
                              value={it.volume}
                              onChange={(e) => patchItem({ volume: Number(e.target.value) || 0 })}
                              className="w-12 border rounded px-1 py-0.5 text-center text-[11px]"
                            />
                            <input
                              type="text"
                              value={it.satuan}
                              onChange={(e) => patchItem({ satuan: e.target.value })}
                              className="w-14 border rounded px-1 py-0.5 text-center text-[11px]"
                            />
                          </div>
                          <input
                            type="number"
                            value={it.hargaSatuan}
                            onChange={(e) => patchItem({ hargaSatuan: Number(e.target.value) || 0 })}
                            className="w-24 border rounded px-1.5 py-0.5 text-right text-[11px]"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-right font-semibold whitespace-nowrap">
                          {formatCurrency(it.nominal)}
                        </td>
                        <td className="py-1.5 px-2 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1">
                            {lineRec.isRecorded ? (
                              lineRec.coveredByFullPosSpj ? (
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-bold border bg-emerald-50 text-emerald-700 border-emerald-300"
                                  title={`Pos ${activeMeta.displayCode} sudah tercatat SPJ 100% di DB. Klik Tarik Pelaporan DB atau Batal Semua SPJ untuk mengelola rinciannya.`}
                                >
                                  <CheckCircle2 className="w-3 h-3 shrink-0" /> SPJ 100%
                                </span>
                              ) : (
                              <>
                                <div className="flex flex-col items-center">
                                  <span
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-bold border bg-emerald-50 text-emerald-700 border-emerald-300"
                                    title={`Sudah tercatat pada ${activeMeta.displayCode} (PELAPORAN)${lineRec.recordedDate ? ` · Tgl: ${formatShortDateId(lineRec.recordedDate)}` : ""}${lineRec.noKwitansi ? ` · ${lineRec.noKwitansi}` : ""}`}
                                  >
                                    <CheckCircle2 className="w-3 h-3 shrink-0" /> Masuk SPJ
                                  </span>
                                  {lineRec.recordedDate && (
                                    <span
                                      className={`text-[9px] mt-0.5 ${
                                        lineRec.recordedDate !== it.tanggal
                                          ? "text-amber-700 font-semibold"
                                          : "text-slate-500"
                                      }`}
                                      title={
                                        lineRec.recordedDate !== it.tanggal
                                          ? "Tanggal di SPJ berbeda dengan tanggal baris di editor. Klik Batal lalu + SPJ untuk memperbarui."
                                          : "Tanggal tercatat pada SPJ"
                                      }
                                    >
                                      Tgl: {formatShortDateId(lineRec.recordedDate)}
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  disabled={cancellingId !== null || lineRec.expenseIds.length === 0}
                                  onClick={() =>
                                    handleCancelSpjEntries(
                                      `gen-${it.id}`,
                                      lineRec.expenseIds,
                                      [lineRec.localKey],
                                      `"${lineDesc}" (${activeMeta.displayCode})`
                                    )
                                  }
                                  className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-semibold disabled:opacity-40"
                                  title="Batalkan status Masuk SPJ agar bisa ubah tanggal atau nominal lalu catat ulang"
                                >
                                  {cancellingId === `gen-${it.id}` ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <X className="w-3 h-3" />
                                  )}
                                  Batal
                                </button>
                              </>
                              )
                            ) : (
                              <button
                                type="button"
                                disabled={recordingId === it.id || it.nominal <= 0}
                                onClick={() =>
                                  handleRecordLineToRab(
                                    it.id,
                                    activeRabCode,
                                    it.tanggal,
                                    lineDesc,
                                    it.nominal,
                                    { localRecordKey: lineRec.localKey }
                                  )
                                }
                                className="px-1.5 py-1 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-semibold disabled:opacity-40"
                                title={`Catat baris ini ke Pelaporan ${activeMeta.displayCode}`}
                              >
                                {recordingId === it.id ? "..." : "+ SPJ"}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handlePrintSingleGenericRow(it)}
                              className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-[10px] font-semibold"
                              title="Cetak PDF satuan untuk baris ini (nama file = deskripsi BKU)"
                            >
                              <Printer className="w-3 h-3" />
                            </button>
                            {lineRec.expenseIds.length > 0 && !isTravelLocGrouped && (
                              <button
                                type="button"
                                disabled={savingRowPdfId === `gen-${it.id}` || Boolean(batchEvidenceProgress)}
                                onClick={() => handleSaveSingleGenericRowEvidence(it, true)}
                                className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded bg-teal-700 hover:bg-teal-800 text-white text-[10px] font-semibold disabled:opacity-50"
                                title="Unduh PDF bertanda tangan (nama file = deskripsi BKU) & simpan otomatis sebagai bukti pendukung di DB"
                              >
                                {savingRowPdfId === `gen-${it.id}` ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Save className="w-3 h-3" />
                                )}
                                Bukti
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                updateCurrentDraft((p) => ({
                                  ...p,
                                  items: p.items.filter((_, i) => i !== origIdx),
                                }))
                              }
                              className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                              title="Hapus baris"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  };

                  return (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">
                      Rincian Item {activeMeta.displayCode}
                      {isSingleSewaLoc ? ` — ${activeSewaDraft.lokasiSnt}` : ""}
                      {isSingleTravelLoc ? ` — ${activeSingleTravelLocLabel}` : ""}{" "}
                      {isTravelLocGrouped
                        ? isPerjadinByDate
                          ? `(${indexedTravelLocationGroups.length} Tanggal Pelaksanaan BKU · ${visibleIndexedItems.length} baris)`
                          : `(${indexedTravelLocationGroups.length} Lokasi SNT · ${visibleIndexedItems.length} baris)`
                        : `(${visibleIndexedItems.length} baris)`}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isTravelLocGrouped ? (
                        <>
                          {pendingTravelLocGroups.length > 0 && (
                            <Button
                              type="button"
                              size="sm"
                              disabled={recordingId !== null || cancellingId !== null}
                              onClick={() =>
                                handleBulkRecordSpj(
                                  `bulk-rec-loc-${activeRabCode}`,
                                  activeRabCode,
                                  pendingTravelLocGroups.map((g) => ({
                                    localRecordKey: g.locRec.localKey,
                                    date: g.latestDate || currentDraft.tanggalDokumen,
                                    description: formatBkuAlignedUraian(
                                      buildSntLocationGroupTitle(activeRabCode, g.locationLabel),
                                      g.groupRecipient
                                    ),
                                    amount: g.totalNominal,
                                    dedupeTokens: [g.locationLabel],
                                  })),
                                  `${pendingTravelLocGroups.length} Lokasi SNT Pos ${activeMeta.displayCode}`
                                )
                              }
                              className="bg-blue-600 hover:bg-blue-700 text-white text-xs h-7 gap-1"
                            >
                              {recordingId === `bulk-rec-loc-${activeRabCode}` ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Plus className="w-3 h-3" />
                              )}
                              Masuk Semua SPJ Per Lokasi ({pendingTravelLocGroups.length} Lokasi)
                            </Button>
                          )}
                          {recordedTravelLocGroups.length > 0 && (
                            <Button
                              type="button"
                              size="sm"
                              disabled={Boolean(batchEvidenceProgress) || recordingId !== null || cancellingId !== null}
                              onClick={handleBatchSaveActivePosEvidence}
                              className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs h-7 gap-1"
                              title={
                                selectedTravelLocCount > 0
                                  ? `Kirim hanya ${selectedTravelLocCount} ${isPerjadinByDate ? "Tanggal BKU" : "Lokasi"} yang diceklis ke Google Drive & Spreadsheet`
                                  : isPerjadinByDate
                                    ? "Generate 1 PDF bertanda tangan per Tanggal Pelaksanaan sesuai BKU, simpan ke DB, lalu unggah ke Google Drive & isi link Spreadsheet sekaligus"
                                    : "Generate 1 PDF gabungan bertanda tangan per Lokasi SNT (Tanda Terima, Kwitansi & Lampiran Receipt), simpan ke DB, lalu unggah ke Google Drive & isi link Spreadsheet sekaligus"
                              }
                            >
                              {batchEvidenceProgress ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <CloudUpload className="w-3 h-3" />
                              )}
                              {batchEvidenceProgress
                                ? `Mengirim ${batchEvidenceProgress.done}/${batchEvidenceProgress.total}...`
                                : selectedTravelLocCount > 0
                                  ? isPerjadinByDate
                                    ? `Kirim Terpilih ke Drive & Sheet (${selectedTravelLocCount} Tgl BKU)`
                                    : `Kirim Terpilih ke Drive & Sheet (${selectedTravelLocCount} Lokasi)`
                                  : isPerjadinByDate
                                    ? `Simpan & Kirim Semua ke Drive & Sheet (${recordedTravelLocGroups.length} Tgl BKU)`
                                    : `Simpan & Kirim Semua ke Drive & Sheet (${recordedTravelLocGroups.length} Lokasi)`}
                            </Button>
                          )}
                          {selectedTravelLocCount > 0 && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => clearDriveSelection(activeRabCode)}
                              className="bg-white border-slate-300 text-slate-700 hover:bg-slate-100 text-xs h-7"
                            >
                              Batal Pilih
                            </Button>
                          )}
                          {allTravelRecordedIds.length > 0 && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={cancellingId !== null || recordingId !== null}
                              onClick={() =>
                                handleCancelSpjEntries(
                                  `bulk-gen-${activeRabCode}`,
                                  allTravelRecordedIds,
                                  allTravelRecordedLocalKeys,
                                  `semua ${allTravelRecordedIds.length} entri SPJ Pos ${activeMeta.displayCode}`
                                )
                              }
                              className="bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300 text-xs h-7 gap-1"
                            >
                              {cancellingId === `bulk-gen-${activeRabCode}` ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <RotateCcw className="w-3 h-3" />
                              )}
                              Batal Semua SPJ ({allTravelRecordedIds.length})
                            </Button>
                          )}
                        </>
                      ) : (
                        <>
                          {genericPendingRows.length > 0 && (
                            <Button
                              type="button"
                              size="sm"
                              disabled={recordingId !== null || cancellingId !== null}
                              onClick={() =>
                                handleBulkRecordSpj(
                                  `bulk-rec-gen-${activeRabCode}`,
                                  activeRabCode,
                                  genericPendingRows.map(({ it, desc, rec }) => ({
                                    localRecordKey: rec.localKey,
                                    date: it.tanggal || currentDraft.tanggalDokumen,
                                    description: formatBkuAlignedUraian(desc, it.penerima),
                                    amount: Number(it.nominal) || 0,
                                  })),
                                  `${genericPendingRows.length} baris Pos ${activeMeta.displayCode}`
                                )
                              }
                              className="bg-blue-600 hover:bg-blue-700 text-white text-xs h-7 gap-1"
                            >
                              {recordingId === `bulk-rec-gen-${activeRabCode}` ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Plus className="w-3 h-3" />
                              )}
                              Masuk Semua SPJ ({genericPendingRows.length})
                            </Button>
                          )}
                          {genericRecordedRows.length > 0 && (
                            <Button
                              type="button"
                              size="sm"
                              disabled={Boolean(batchEvidenceProgress) || recordingId !== null || cancellingId !== null}
                              onClick={handleBatchSaveActivePosEvidence}
                              className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs h-7 gap-1"
                              title={
                                selectedGenericRowCount > 0
                                  ? `Kirim hanya ${selectedGenericRowCount} baris yang diceklis ke Google Drive & Spreadsheet`
                                  : "Generate PDF bertanda tangan untuk semua baris SPJ di pos ini, simpan ke DB, lalu unggah ke Google Drive & isi link Spreadsheet sekaligus"
                              }
                            >
                              {batchEvidenceProgress ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <CloudUpload className="w-3 h-3" />
                              )}
                              {batchEvidenceProgress
                                ? `Mengirim ${batchEvidenceProgress.done}/${batchEvidenceProgress.total}...`
                                : selectedGenericRowCount > 0
                                  ? `Kirim Terpilih ke Drive & Sheet (${selectedGenericRowCount})`
                                  : `Simpan & Kirim Semua ke Drive & Sheet (${genericRecordedRows.length})`}
                            </Button>
                          )}
                          {selectedGenericRowCount > 0 && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => clearDriveSelection(activeRabCode)}
                              className="bg-white border-slate-300 text-slate-700 hover:bg-slate-100 text-xs h-7"
                            >
                              Batal Pilih
                            </Button>
                          )}
                          {genericRecordedRows.length > 0 && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={cancellingId !== null || recordingId !== null || genericRecordedIds.length === 0}
                              onClick={() =>
                                handleCancelSpjEntries(
                                  `bulk-gen-${activeRabCode}`,
                                  genericRecordedIds,
                                  genericRecordedLocalKeys,
                                  `semua ${genericRecordedRows.length} baris Pos ${activeMeta.displayCode}`
                                )
                              }
                              className="bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300 text-xs h-7 gap-1"
                            >
                              {cancellingId === `bulk-gen-${activeRabCode}` ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <RotateCcw className="w-3 h-3" />
                              )}
                              Batal Semua SPJ ({genericRecordedIds.length || genericRecordedRows.length})
                            </Button>
                          )}
                        </>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const defaultLoc = isSingleSewaLoc
                            ? activeSewaDraft.lokasiSnt
                            : isSingleTravelLoc
                              ? activeSingleTravelLocLabel
                              : "Wilayah 2";
                          const defaultPenerima = isSingleSewaLoc
                            ? activeSewaDraft.namaPemilik || ""
                            : isSingleTravelLoc && activeRabCode === "3a"
                              ? pickPrimaryWilayah2Facilitator(fasilitators, travelLocationFilter)
                                  ?.namaLengkap || ""
                              : currentDraft.slipNamaPenerima || "";
                          const selectedMonthOpt =
                            (currentDraft.monthlyPrintFilter || "ALL").startsWith("2026-")
                              ? SNT_HONOR_MONTH_OPTIONS.find(
                                  (m) => m.key === currentDraft.monthlyPrintFilter
                                )
                              : undefined;
                          const defaultSatuan = isTravelLocGrouped
                            ? "transaksi"
                            : currentDraft.items[0]?.satuan?.trim() ||
                              (activeRabCode === "3" ? "jam" : "bulan");
                          updateCurrentDraft((p) => ({
                            ...p,
                            items: [
                              ...p.items,
                              {
                                id: `line-${Date.now()}`,
                                tanggal: selectedMonthOpt?.defaultDate || p.tanggalDokumen,
                                lokasi: defaultLoc,
                                uraian: "",
                                penerima: defaultPenerima,
                                volume: 1,
                                satuan: defaultSatuan,
                                hargaSatuan: activeRabCode === "3b" ? 2000000 : 0,
                                nominal: activeRabCode === "3b" ? 2000000 : 0,
                              },
                            ],
                          }));
                        }}
                        className="bg-white text-xs h-7 gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" /> Tambah Baris
                      </Button>
                    </div>
                  </div>

                  <div className="overflow-x-auto border rounded-lg">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-100 border-b text-slate-700">
                        <tr>
                          <th className="py-2 px-2">
                            <div className="flex items-center gap-1.5">
                              {((isTravelLocGrouped && recordedTravelLocGroups.length > 0) ||
                                (!isTravelLocGrouped && genericRecordedRows.length > 0)) && (
                                <input
                                  type="checkbox"
                                  checked={
                                    isTravelLocGrouped
                                      ? selectedTravelLocCount > 0 &&
                                        selectedTravelLocCount === recordedTravelLocGroups.length
                                      : selectedGenericRowCount > 0 &&
                                        selectedGenericRowCount === genericRecordedRows.length
                                  }
                                  onChange={(e) => {
                                    if (!e.target.checked) {
                                      clearDriveSelection(activeRabCode);
                                    } else if (isTravelLocGrouped) {
                                      setDriveSelectionBatch(
                                        activeRabCode,
                                        recordedTravelLocGroups.map((g) => g.groupKey || g.locationId)
                                      );
                                    } else {
                                      setDriveSelectionBatch(
                                        activeRabCode,
                                        genericRecordedRows.map(({ it }) => it.id)
                                      );
                                    }
                                  }}
                                  title={
                                    isTravelLocGrouped
                                      ? "Pilih / batal pilih semua Tanggal BKU untuk dikirim ke Drive & Sheet"
                                      : "Pilih / batal pilih semua baris SPJ untuk dikirim ke Drive & Sheet"
                                  }
                                  className="w-3.5 h-3.5 accent-emerald-700 cursor-pointer"
                                />
                              )}
                              <span>Tanggal &amp; Lokasi</span>
                            </div>
                          </th>
                          <th className="py-2 px-2">Uraian &amp; Penerima</th>
                          <th className="py-2 px-2 text-center">Vol × Harga</th>
                          <th className="py-2 px-2 text-right">Jumlah</th>
                          <th className="py-2 px-2 text-center">Pelaporan RAB</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y bg-white">
                        {isTravelLocGrouped
                          ? indexedTravelLocationGroups.map((grp) => {
                              const grpUniqueKey = grp.groupKey || grp.locationId;
                              const locSaveKey = `loc-${activeRabCode}-${grpUniqueKey}`;
                              const isGrpChecked = Boolean(activeDriveSelMap[grpUniqueKey]);
                              return (
                                <React.Fragment key={grpUniqueKey}>
                                  <tr
                                    className={`border-t-2 border-indigo-200 ${
                                      isGrpChecked ? "bg-emerald-50/90" : "bg-indigo-50/80"
                                    }`}
                                  >
                                    <td colSpan={3} className="py-2 px-2.5">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        {grp.locRec.expenseIds.length > 0 && (
                                          <input
                                            type="checkbox"
                                            checked={isGrpChecked}
                                            onChange={() =>
                                              toggleDriveSelection(activeRabCode, grpUniqueKey)
                                            }
                                            title={`Ceklis untuk kirim ${isPerjadinByDate ? "Tanggal BKU" : "Lokasi"} ini ke Google Drive & Sheet`}
                                            className="w-3.5 h-3.5 accent-emerald-700 cursor-pointer shrink-0"
                                          />
                                        )}
                                        {isPerjadinByDate && (grp.executionDate || grp.locRec.recordedDate) && (
                                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-indigo-700 text-white text-[10px] font-bold">
                                            Tgl: {formatShortDateId(grp.executionDate || grp.locRec.recordedDate || "")}
                                          </span>
                                        )}
                                        <span className="inline-flex items-center gap-1 font-bold text-indigo-950 text-xs">
                                          <MapPin className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                                          {grp.locationLabel}
                                        </span>
                                        {isPerjadinByDate && grp.visitLabel && (
                                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-indigo-100 border border-indigo-200 text-[10px] font-semibold text-indigo-900">
                                            {grp.visitLabel}
                                          </span>
                                        )}
                                        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-white border border-indigo-200 text-[10px] font-semibold text-indigo-800">
                                          {grp.items.length} baris
                                        </span>
                                        {grp.receiptCount > 0 && (
                                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-semibold text-amber-900">
                                            <Paperclip className="w-2.5 h-2.5" />
                                            {grp.receiptCount} receipt
                                          </span>
                                        )}
                                        {grp.groupRecipient && (
                                          <span className="text-[10px] text-slate-600">
                                            Penerima utama: <strong>{grp.groupRecipient}</strong>
                                          </span>
                                        )}
                                        {grp.locRec.isRecorded && (
                                          <span
                                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-300 text-[10px] font-bold text-emerald-800"
                                            title={
                                              grp.locRec.bkuTotal > 0
                                                ? `Terhubung ke ${grp.locRec.bkuMatchesCount} entri BKU PELAPORAN (${formatCurrency(grp.locRec.bkuTotal)})`
                                                : `Terhubung ke ${grp.locRec.expenseIds.length} entri SPJ DB`
                                            }
                                          >
                                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                                            SPJ BKU
                                            {grp.locRec.bkuTotal > 0
                                              ? ` (${formatCurrency(grp.locRec.bkuTotal)})`
                                              : ""}
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="py-2 px-2 text-right font-bold text-indigo-950 whitespace-nowrap">
                                      {formatCurrency(grp.totalNominal)}
                                    </td>
                                    <td className="py-2 px-2 text-center whitespace-nowrap">
                                      <div className="flex items-center justify-center gap-1">
                                        {!grp.locRec.isRecorded && (
                                          <button
                                            type="button"
                                            disabled={recordingId === locSaveKey || grp.totalNominal <= 0}
                                            onClick={() =>
                                              handleRecordLineToRab(
                                                locSaveKey,
                                                activeRabCode,
                                                grp.latestDate || currentDraft.tanggalDokumen,
                                                formatBkuAlignedUraian(
                                                  buildSntLocationGroupTitle(
                                                    activeRabCode,
                                                    grp.locationLabel
                                                  ),
                                                  grp.groupRecipient
                                                ),
                                                grp.totalNominal,
                                                {
                                                  dedupeTokens: [grp.locationLabel],
                                                  localRecordKey: grp.locRec.localKey,
                                                }
                                              )
                                            }
                                            className="px-1.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-semibold disabled:opacity-40"
                                            title={`Catat gabungan lokasi ${grp.locationLabel} ke Pelaporan BKU ${activeMeta.displayCode}`}
                                          >
                                            {recordingId === locSaveKey ? "..." : "+ SPJ Lokasi"}
                                          </button>
                                        )}
                                          <button
                                            type="button"
                                            onClick={() => handlePrintLocationGroup(grp.rawGroup)}
                                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white hover:bg-indigo-100 text-indigo-900 border border-indigo-300 text-[10px] font-semibold"
                                            title={
                                              isPerjadinByDate
                                                ? `Cetak PDF pelaksanaan tanggal ${formatShortDateId(grp.executionDate || "")} (${grp.locationLabel})`
                                                : `Cetak PDF gabungan 1 Lokasi SNT (${grp.locationLabel}): Tanda Terima, Kwitansi & Lampiran Receipt`
                                            }
                                          >
                                            <Printer className="w-3 h-3" />
                                            {isPerjadinByDate ? "Cetak Tgl" : "Cetak Lokasi"}
                                          </button>
                                          {grp.locRec.expenseIds.length > 0 && (
                                            <button
                                              type="button"
                                              disabled={
                                                savingRowPdfId === locSaveKey ||
                                                Boolean(batchEvidenceProgress)
                                              }
                                              onClick={() =>
                                                handleSaveLocationGroupEvidence(grp.rawGroup, true)
                                              }
                                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-teal-700 hover:bg-teal-800 text-white text-[10px] font-semibold disabled:opacity-50"
                                              title={
                                                isPerjadinByDate
                                                  ? `Unduh & simpan PDF bukti pelaksanaan tanggal ${formatShortDateId(grp.locRec.recordedDate || grp.executionDate || "")} (${grp.locationLabel}) ke DB, Google Drive & Sheet BKU`
                                                  : `Unduh & simpan PDF bukti gabungan Lokasi SNT ${grp.locationLabel} ke DB, Google Drive & Sheet BKU`
                                              }
                                            >
                                              {savingRowPdfId === locSaveKey ? (
                                                <Loader2 className="w-3 h-3 animate-spin" />
                                              ) : (
                                                <Save className="w-3 h-3" />
                                              )}
                                              {isPerjadinByDate ? "Bukti Tgl" : "Bukti Lokasi"}
                                            </button>
                                          )}
                                      </div>
                                    </td>
                                  </tr>
                                  {grp.items.map((itemWithIdx) => {
                                    const { __origIdx, ...rawItem } = itemWithIdx;
                                    return renderItemRow(rawItem, __origIdx);
                                  })}
                                </React.Fragment>
                              );
                            })
                          : visibleIndexedItems.map(({ it, origIdx }) =>
                              renderItemRow(it, origIdx)
                            )}
                      </tbody>
                      <tfoot className="bg-slate-50 border-t font-bold">
                        <tr>
                          <td colSpan={3} className="py-2 px-2 text-right">
                            TOTAL {activeMeta.displayCode}
                            {isSingleSewaLoc ? ` (${activeSewaDraft.lokasiSnt})` : ""}
                            {isSingleTravelLoc ? ` (${activeSingleTravelLocLabel})` : ""}
                            {isTravelLocGrouped && !isSingleTravelLoc
                              ? ` (${indexedTravelLocationGroups.length} Lokasi SNT)`
                              : ""}
                            :
                          </td>
                          <td className="py-2 px-2 text-right text-blue-800 whitespace-nowrap">
                            {formatCurrency(visibleTotal)}
                          </td>
                          <td></td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
                  );
                })()}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
