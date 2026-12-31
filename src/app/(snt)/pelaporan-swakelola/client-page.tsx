"use client";
import { useToast } from '@/components/ui/toast';

import React, { useMemo, useState } from "react";
import Link from "next/link";
import * as XLSX from "xlsx";
import {
  FileSpreadsheet,
  Printer,
  Save,
  Plus,
  Trash2,
  Loader2,
  SlidersHorizontal,
  BookOpen,
  BarChart3,
  Receipt,
  CheckCircle2,
  RotateCcw,
  FileText,
  Paperclip,
  Eye,
  X,
  ExternalLink,
  Download,
  Link2,
  Pencil,
  Layers,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/format";
import { saveSntReportDraft } from "@/app/actions/snt-reports";
import {
  RealizationBasisMode,
  SntRabCategoryRecord,
  SntReportProfile,
} from "@/lib/snt-report-templates";
import {
  buildMaleoBkuTaxMapForExpenses,
  buildSwakelolaBkuMonths,
  buildSwakelolaRealisasiBundle,
  buildSwakelolaRekapPajak,
  extractSwakelolaExpenses,
  getActiveSwakelolaMonths,
  isValidSwakelolaLinkUrl,
  mergeSwakelolaConfig,
  resolveEffectiveSwakelolaConfig,
  resolveEffectiveSwakelolaTaxEntry,
  sanitizeSwakelolaDriveLinks,
  sumTaxEntry,
  SwakelolaBkuDriveLink,
  SwakelolaBkuVersionMode,
  SwakelolaManualBkuKind,
  SwakelolaReportConfig,
  SwakelolaTaxEntry,
} from "@/lib/snt-swakelola-reports";
import {
  buildBkuWorkbook,
  buildRealisasiWorkbook,
  buildRekapPajakWorkbook,
} from "@/lib/snt-swakelola-xlsx";
import {
  renderSwakelolaBkuPdfHtml,
  renderSwakelolaRealisasiPdfHtml,
  renderSwakelolaRekapPajakPdfHtml,
} from "@/lib/snt-swakelola-pdf";

interface PelaporanSwakelolaClientPageProps {
  categories: SntRabCategoryRecord[];
  profile: SntReportProfile;
  savedConfig: unknown;
  canManage: boolean;
}

const BKU_KIND_OPTIONS: Array<{ value: SwakelolaManualBkuKind; label: string; defaultSide: "DEBIT" | "KREDIT" }> = [
  { value: "TRANSFER_PUSAT", label: "Terima Transfer Dana Pusat / Termin", defaultSide: "DEBIT" },
  { value: "BUNGA_BANK", label: "Bunga Bank", defaultSide: "DEBIT" },
  { value: "PAJAK_BUNGA", label: "Pajak Bunga Bank", defaultSide: "KREDIT" },
  { value: "SETOR_PAJAK", label: "Setor Pajak (PJK S)", defaultSide: "KREDIT" },
  { value: "TARIK_TUNAI", label: "Tarik Tunai", defaultSide: "KREDIT" },
  { value: "PERGESERAN_BANK", label: "Pergeseran Uang di Bank", defaultSide: "DEBIT" },
  { value: "LAINNYA", label: "Mutasi Kas Lainnya", defaultSide: "DEBIT" },
];

const DRIVE_DOC_TYPE_OPTIONS = [
  "Kwitansi",
  "Tanda Terima",
  "Slip Honor",
  "Invoice",
  "BAST",
  "Bukti Transfer",
  "Bukti Setor Pajak",
  "Folder / Gabungan",
  "Lainnya",
];

type DriveLinkModalState =
  | { mode: "SINGLE"; rowKey: string; title: string; subtitle: string }
  | { mode: "BULK"; rowKeys: string[]; title: string; subtitle: string }
  | null;

export function PelaporanSwakelolaClientPage({
  categories,
  profile,
  savedConfig,
  canManage,
}: PelaporanSwakelolaClientPageProps) {
  const { notify } = useToast();
  const [activeTab, setActiveTab] = useState<"bku" | "realisasi" | "pajak">("bku");
  const [basis, setBasis] = useState<RealizationBasisMode>("PELAPORAN_ONLY");
  const [config, setConfig] = useState<SwakelolaReportConfig>(() => {
    const merged = mergeSwakelolaConfig(savedConfig, profile);
    const hasExplicitAutoTax =
      savedConfig &&
      typeof savedConfig === "object" &&
      typeof (savedConfig as Record<string, unknown>).autoApplyMaleoBkuTax === "boolean";
    if (!hasExplicitAutoTax) {
      merged.autoApplyMaleoBkuTax = true;
    }
    return merged;
  });
  const [showMetaPanel, setShowMetaPanel] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<{
    title: string;
    urls: string[];
    index: number;
  } | null>(null);

  // Tab 1 (BKU) states
  const [selectedBkuMonth, setSelectedBkuMonth] = useState<string>("2026-09");

  const [newBkuKind, setNewBkuKind] = useState<SwakelolaManualBkuKind>("TRANSFER_PUSAT");
  const [newBkuDate, setNewBkuDate] = useState<string>("2026-09-01");
  const [newBkuNoBukti, setNewBkuNoBukti] = useState<string>("");
  const [newBkuUraian, setNewBkuUraian] = useState<string>("Terima Transfer Dana Pusat Termin I (70%)");
  const [newBkuDebit, setNewBkuDebit] = useState<string>("");
  const [newBkuKredit, setNewBkuKredit] = useState<string>("");
  const [includeBkuPdfDriveLinks, setIncludeBkuPdfDriveLinks] = useState<boolean>(true);
  const [selectedLinkRowKeys, setSelectedLinkRowKeys] = useState<string[]>([]);
  const [bulkRabPosFilter, setBulkRabPosFilter] = useState<string>("");
  const [driveLinkModal, setDriveLinkModal] = useState<DriveLinkModalState>(null);
  const [linkFormLabel, setLinkFormLabel] = useState<string>("");
  const [linkFormUrl, setLinkFormUrl] = useState<string>("");
  const [linkFormDocType, setLinkFormDocType] = useState<string>("Kwitansi");
  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const [bulkReplaceExisting, setBulkReplaceExisting] = useState<boolean>(false);
  const [isSavingLinks, setIsSavingLinks] = useState<boolean>(false);

  // Tab 2 (Realisasi Anggaran) states
  const [realisasiSubTab, setRealisasiSubTab] = useState<"tahap1" | "tahap2" | "total">("tahap1");

  // Tab 3 (Rekap Pajak) states
  const [taxPeriodFilter, setTaxPeriodFilter] = useState<string>("ALL");
  const [taxSearch, setTaxSearch] = useState<string>("");
  const [showManualTaxForm, setShowManualTaxForm] = useState(false);
  const [mTaxDate, setMTaxDate] = useState("2026-09-30");
  const [mTaxNama, setMTaxNama] = useState("");
  const [mTaxUraian, setMTaxUraian] = useState("");
  const [mTaxDana, setMTaxDana] = useState("");
  const [mTaxGol, setMTaxGol] = useState("-");
  const [mTaxPpn, setMTaxPpn] = useState("");
  const [mTaxPph21, setMTaxPph21] = useState("");
  const [mTaxPph22, setMTaxPph22] = useState("");
  const [mTaxPph23, setMTaxPph23] = useState("");
  const [mTaxSspb, setMTaxSspb] = useState("");

  // ==================== COMPUTED MODELS ====================
  const extracted = useMemo(
    () => extractSwakelolaExpenses(categories, basis),
    [categories, basis]
  );

  const activeBkuVersion: SwakelolaBkuVersionMode = config.bkuVersion || "WILAYAH_2";
  const effectiveConfig = useMemo(() => resolveEffectiveSwakelolaConfig(config), [config]);

  const scopedExtractedExpenses = useMemo(
    () =>
      activeBkuVersion === "MALEO_W2"
        ? extracted.expenses.filter((e) =>
            ["3", "4", "5", "1a", "1b", "1c", "2a", "2b", "2c", "3a", "3b", "4a", "4b", "4c", "6a", "6b", "7a", "7c"].includes(
              e.rabCode.toLowerCase()
            )
          )
        : extracted.expenses,
    [extracted.expenses, activeBkuVersion]
  );

  const extractedSummary = useMemo(() => {
    let spjCount = 0;
    let realCount = 0;
    let withReceiptCount = 0;
    let totalAmount = 0;
    for (const e of scopedExtractedExpenses) {
      totalAmount += e.amount;
      if (e.realizationType === "PELAPORAN") spjCount += 1;
      else realCount += 1;
      if (e.receiptUrls.length > 0) withReceiptCount += 1;
    }
    return { spjCount, realCount, withReceiptCount, totalAmount };
  }, [scopedExtractedExpenses]);

  const bkuMonths = useMemo(
    () => buildSwakelolaBkuMonths(extracted.expenses, config),
    [extracted.expenses, config]
  );

  const activeMonths = useMemo(() => {
    const base = getActiveSwakelolaMonths(config.includeAugust);
    const byKey = new Map(base.map((m) => [m.key, m]));
    for (const sheet of bkuMonths) {
      if (!byKey.has(sheet.month.key)) {
        byKey.set(sheet.month.key, sheet.month);
      }
    }
    return Array.from(byKey.values()).sort((a, b) => a.key.localeCompare(b.key));
  }, [config.includeAugust, bkuMonths]);

  const effectiveBkuMonth = activeMonths.some((m) => m.key === selectedBkuMonth)
    ? selectedBkuMonth
    : activeMonths[0]?.key || "2026-09";

  const currentBkuSheet =
    bkuMonths.find((s) => s.month.key === effectiveBkuMonth) || bkuMonths[0];

  const bkuDriveLinkStats = useMemo(() => {
    let totalLinkableAll = 0;
    let linkedAll = 0;
    let totalLinksAll = 0;
    let totalLinkableMonth = 0;
    let linkedMonth = 0;
    const rabRowKeysMap = new Map<string, { code: string; rowKeys: string[]; linkedCount: number }>();

    for (const sheet of bkuMonths) {
      const isCurrentMonth = sheet.month.key === effectiveBkuMonth;
      for (const row of sheet.rows) {
        if (!row.linkRowKey) continue;
        const linkCount = row.driveLinks?.length || 0;
        totalLinksAll += linkCount;
        if (row.rowKind === "BELANJA" || row.rowKind === "MANUAL") {
          totalLinkableAll += 1;
          if (linkCount > 0) linkedAll += 1;
          if (isCurrentMonth) {
            totalLinkableMonth += 1;
            if (linkCount > 0) linkedMonth += 1;
          }
        }
        if (row.rowKind === "BELANJA" && row.rabDisplayCode) {
          const existing = rabRowKeysMap.get(row.rabDisplayCode) || {
            code: row.rabDisplayCode,
            rowKeys: [],
            linkedCount: 0,
          };
          existing.rowKeys.push(row.linkRowKey);
          if (linkCount > 0) existing.linkedCount += 1;
          rabRowKeysMap.set(row.rabDisplayCode, existing);
        }
      }
    }

    const rabPosOptions = Array.from(rabRowKeysMap.values()).sort((a, b) =>
      a.code.localeCompare(b.code, "id")
    );

    return {
      totalLinkableAll,
      linkedAll,
      totalLinksAll,
      totalLinkableMonth,
      linkedMonth,
      rabPosOptions,
    };
  }, [bkuMonths, effectiveBkuMonth]);

  const currentMonthLinkableKeys = useMemo(
    () =>
      (currentBkuSheet?.rows || [])
        .map((r) => r.linkRowKey)
        .filter((k): k is string => Boolean(k)),
    [currentBkuSheet]
  );

  const selectedCurrentMonthCount = useMemo(
    () => currentMonthLinkableKeys.filter((k) => selectedLinkRowKeys.includes(k)).length,
    [currentMonthLinkableKeys, selectedLinkRowKeys]
  );

  const realisasiBundle = useMemo(
    () =>
      buildSwakelolaRealisasiBundle(
        extracted.expenses,
        extracted.budgetByCode,
        extracted.officialPaguTotal,
        config
      ),
    [extracted, config]
  );

  const currentRealisasiSheet = realisasiBundle[realisasiSubTab];

  const rekapPajak = useMemo(
    () => buildSwakelolaRekapPajak(extracted.expenses, config, taxPeriodFilter, false),
    [extracted.expenses, config, taxPeriodFilter]
  );

  const decemberAuditSummary = useMemo(() => {
    const decExpenses = scopedExtractedExpenses.filter((e) => e.monthKey === "2026-12");
    const decTotal = decExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const decWithReceipt = decExpenses.filter((e) => e.receiptUrls.length > 0).length;
    const decMissingReceipt = decExpenses.length - decWithReceipt;
    const decMissingKwt = decExpenses.filter(
      (e) => !e.noBukti || e.noBukti === "-"
    ).length;

    const totalByCode = new Map<string, number>();
    const decByCode = new Map<string, number>();
    for (const e of scopedExtractedExpenses) {
      totalByCode.set(e.rabCode, (totalByCode.get(e.rabCode) || 0) + (Number(e.amount) || 0));
      if (e.monthKey === "2026-12") {
        decByCode.set(e.rabCode, (decByCode.get(e.rabCode) || 0) + (Number(e.amount) || 0));
      }
    }

    const closingChecks = [
      { code: "A.3", label: "Korwil Des 0,5 bln", done: (decByCode.get("3") || 0) >= 5400000 },
      { code: "A.5", label: "Admin Des 0,5 bln", done: (decByCode.get("5") || 0) >= 2864000 },
      { code: "A.4", label: "Fasil Des 0,5 bln", done: (decByCode.get("4") || 0) >= 17000000 },
      { code: "B.3b", label: "Sewa Rumah Des (6)", done: (decByCode.get("3b") || 0) >= 12000000 },
      { code: "B.6a", label: "Kompetisi 30/30 pert", done: (totalByCode.get("6a") || 0) >= 126000000 },
      { code: "B.7c", label: "Hardisk 1 TB (6)", done: (decByCode.get("7c") || 0) >= 18000000 },
      { code: "B.1c", label: "Laporan Akhir", done: (totalByCode.get("1c") || 0) >= 200000 },
    ];
    const doneCount = closingChecks.filter((c) => c.done).length;

    return {
      decCount: decExpenses.length,
      decTotal,
      decWithReceipt,
      decMissingReceipt,
      decMissingKwt,
      closingChecks,
      doneCount,
      totalChecks: closingChecks.length,
      unpaidTaxTotal: rekapPajak.totalBelumDisetor,
    };
  }, [scopedExtractedExpenses, rekapPajak.totalBelumDisetor]);

  const taxEditorExpenses = useMemo(() => {
    const q = taxSearch.trim().toLowerCase();
    return scopedExtractedExpenses.filter((e) => {
      if (taxPeriodFilter === "TAHAP_1") {
        const t1Keys = activeMonths.filter((m) => m.tahap === 1).map((m) => m.key);
        if (!t1Keys.includes(e.monthKey)) return false;
      } else if (taxPeriodFilter === "TAHAP_2") {
        if (e.monthKey !== "2026-12") return false;
      } else if (taxPeriodFilter !== "ALL" && e.monthKey !== taxPeriodFilter) {
        return false;
      }
      if (!q) return true;
      return (
        e.description.toLowerCase().includes(q) ||
        e.rabDisplayCode.toLowerCase().includes(q) ||
        e.penerima.toLowerCase().includes(q) ||
        e.noBukti.toLowerCase().includes(q)
      );
    });
  }, [scopedExtractedExpenses, taxPeriodFilter, taxSearch, activeMonths]);

  // ==================== HANDLERS ====================
  const openHtmlPrint = (html: string) => {
    const w = window.open("", "_blank");
    if (!w) {
      notify("Popup diblokir browser. Izinkan popup untuk mencetak PDF.");
      return;
    }
    w.document.open();
    w.document.write(html);
    w.document.close();
  };

  const handleSaveConfig = async () => {
    setIsSaving(true);
    setBanner(null);
    try {
      const res = await saveSntReportDraft({
        templateCode: "SWAKELOLA_PELAPORAN_CONFIG",
        periodKey: "DEFAULT",
        title: "Konfigurasi Pelaporan Swakelola (BKU, Realisasi Anggaran & Rekap Pajak)",
        content: config as unknown as Record<string, unknown>,
      });
      if (!res.success) {
        setBanner({ type: "err", text: res.error || "Gagal menyimpan konfigurasi Pelaporan Swakelola." });
        return;
      }
      setBanner({
        type: "ok",
        text: "Konfigurasi Pajak, Mutasi BKU, Penutupan Kas, Link Bukti Drive & Header berhasil disimpan ke database.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const persistDriveLinksMap = async (
    nextDriveLinksByRowKey: Record<string, SwakelolaBkuDriveLink[]>,
    successMsg: string
  ) => {
    const nextConfig: SwakelolaReportConfig = {
      ...config,
      driveLinksByRowKey: nextDriveLinksByRowKey,
    };
    setConfig(nextConfig);
    setIsSavingLinks(true);
    try {
      const res = await saveSntReportDraft({
        templateCode: "SWAKELOLA_PELAPORAN_CONFIG",
        periodKey: "DEFAULT",
        title: "Konfigurasi Pelaporan Swakelola (BKU, Realisasi Anggaran & Rekap Pajak)",
        content: nextConfig as unknown as Record<string, unknown>,
      });
      if (!res.success) {
        setBanner({
          type: "err",
          text: res.error || "Link diperbarui di layar, tetapi gagal menyimpan otomatis ke database.",
        });
        return false;
      }
      notify(successMsg);
      return true;
    } finally {
      setIsSavingLinks(false);
    }
  };

  const openSingleDriveLinkModal = (rowKey: string, title: string, subtitle: string) => {
    setEditingLinkId(null);
    setLinkFormDocType("Kwitansi");
    setLinkFormLabel("");
    setLinkFormUrl("");
    setBulkReplaceExisting(false);
    setDriveLinkModal({ mode: "SINGLE", rowKey, title, subtitle });
  };

  const openBulkDriveLinkModal = (rowKeys: string[], title: string, subtitle: string) => {
    if (rowKeys.length === 0) return;
    setEditingLinkId(null);
    setLinkFormDocType("Folder / Gabungan");
    setLinkFormLabel("");
    setLinkFormUrl("");
    setBulkReplaceExisting(false);
    setDriveLinkModal({ mode: "BULK", rowKeys, title, subtitle });
  };

  const handleToggleSelectRowKey = (rowKey: string) => {
    setSelectedLinkRowKeys((prev) =>
      prev.includes(rowKey) ? prev.filter((k) => k !== rowKey) : [...prev, rowKey]
    );
  };

  const handleToggleSelectAllCurrentMonth = () => {
    if (currentMonthLinkableKeys.length === 0) return;
    const allSelected = selectedCurrentMonthCount === currentMonthLinkableKeys.length;
    if (allSelected) {
      setSelectedLinkRowKeys((prev) => prev.filter((k) => !currentMonthLinkableKeys.includes(k)));
    } else {
      setSelectedLinkRowKeys((prev) => Array.from(new Set([...prev, ...currentMonthLinkableKeys])));
    }
  };

  const handleSubmitDriveLinkForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!driveLinkModal) return;

    const cleanUrl = linkFormUrl.trim();
    if (!isValidSwakelolaLinkUrl(cleanUrl)) {
      notify("Masukkan URL Google Drive atau tautan https:// yang valid.");
      return;
    }

    const cleanDocType = linkFormDocType.trim() || "Lainnya";
    const cleanLabel =
      linkFormLabel.trim() ||
      `${cleanDocType} - ${driveLinkModal.title}`.slice(0, 120);

    const currentMap = { ...(config.driveLinksByRowKey || {}) };

    if (driveLinkModal.mode === "SINGLE") {
      const existingList = currentMap[driveLinkModal.rowKey] || [];
      let updatedList: SwakelolaBkuDriveLink[];
      if (editingLinkId) {
        updatedList = existingList.map((item) =>
          item.id === editingLinkId
            ? { ...item, label: cleanLabel, url: cleanUrl, docType: cleanDocType }
            : item
        );
      } else {
        const newLink: SwakelolaBkuDriveLink = {
          id: `gdl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          label: cleanLabel,
          url: cleanUrl,
          docType: cleanDocType,
        };
        updatedList = [...existingList, newLink];
      }
      currentMap[driveLinkModal.rowKey] = sanitizeSwakelolaDriveLinks(updatedList);

      const ok = await persistDriveLinksMap(
        currentMap,
        editingLinkId ? "Link bukti Drive berhasil diperbarui." : "Link bukti Drive berhasil ditambahkan."
      );
      if (ok) {
        setEditingLinkId(null);
        setLinkFormLabel("");
        setLinkFormUrl("");
      }
      return;
    }

    // BULK mode
    for (const rk of driveLinkModal.rowKeys) {
      const existingList = bulkReplaceExisting ? [] : currentMap[rk] || [];
      const alreadyHasSameUrl = existingList.some(
        (item) => item.url.trim().toLowerCase() === cleanUrl.toLowerCase()
      );
      if (alreadyHasSameUrl) {
        currentMap[rk] = sanitizeSwakelolaDriveLinks(
          existingList.map((item) =>
            item.url.trim().toLowerCase() === cleanUrl.toLowerCase()
              ? { ...item, label: cleanLabel, docType: cleanDocType }
              : item
          )
        );
      } else {
        currentMap[rk] = sanitizeSwakelolaDriveLinks([
          ...existingList,
          {
            id: `gdl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            label: cleanLabel,
            url: cleanUrl,
            docType: cleanDocType,
          },
        ]);
      }
    }

    const ok = await persistDriveLinksMap(
      currentMap,
      `Link bukti Drive diterapkan ke ${driveLinkModal.rowKeys.length} baris BKU.`
    );
    if (ok) {
      setSelectedLinkRowKeys((prev) => prev.filter((k) => !driveLinkModal.rowKeys.includes(k)));
      setDriveLinkModal(null);
      setLinkFormLabel("");
      setLinkFormUrl("");
    }
  };

  const handleDeleteSingleDriveLink = async (rowKey: string, linkId: string) => {
    const currentMap = { ...(config.driveLinksByRowKey || {}) };
    const nextList = (currentMap[rowKey] || []).filter((item) => item.id !== linkId);
    if (nextList.length === 0) {
      delete currentMap[rowKey];
    } else {
      currentMap[rowKey] = nextList;
    }
    if (editingLinkId === linkId) {
      setEditingLinkId(null);
      setLinkFormLabel("");
      setLinkFormUrl("");
    }
    await persistDriveLinksMap(currentMap, "Link bukti Drive dihapus.");
  };

  const handleAddManualBku = (e: React.FormEvent) => {
    e.preventDefault();
    const debit = Math.max(0, Number(newBkuDebit) || 0);
    const kredit = Math.max(0, Number(newBkuKredit) || 0);
    if (!newBkuUraian.trim() || (debit === 0 && kredit === 0)) {
      setBanner({ type: "err", text: "Isi uraian dan nominal Debit atau Kredit lebih dari 0." });
      return;
    }
    const targetMonthKey =
      newBkuDate && /^\d{4}-\d{2}/.test(newBkuDate) ? newBkuDate.slice(0, 7) : effectiveBkuMonth;
    const entry = {
      id: `mbku-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      monthKey: targetMonthKey,
      kind: newBkuKind,
      tanggal: newBkuDate || `${targetMonthKey}-01`,
      noBukti: newBkuNoBukti.trim(),
      uraian: newBkuUraian.trim(),
      debit,
      kredit,
    };
    setConfig((prev) => ({
      ...prev,
      manualBkuEntries: [...prev.manualBkuEntries, entry],
    }));
    setSelectedBkuMonth(targetMonthKey);
    setNewBkuNoBukti("");
    setNewBkuDebit("");
    setNewBkuKredit("");
    setBanner({
      type: "ok",
      text: `Baris BKU "${entry.uraian}" ditambahkan ke ${targetMonthKey}. Klik Simpan Konfigurasi untuk menyimpan permanen.`,
    });
  };

  const handleDeleteManualBku = (manualId: string) => {
    setConfig((prev) => ({
      ...prev,
      manualBkuEntries: prev.manualBkuEntries.filter((it) => it.id !== manualId),
    }));
  };

  const updateExpenseTax = (expenseId: string, patch: Partial<SwakelolaTaxEntry>) => {
    const matchedExp = extracted.expenses.find((e) => e.id === expenseId);
    setConfig((prev) => {
      const effectiveCurrent = matchedExp
        ? resolveEffectiveSwakelolaTaxEntry(matchedExp, prev)
        : prev.taxByExpenseId[expenseId];
      const current: SwakelolaTaxEntry = effectiveCurrent || {
        golongan: "-",
        ppn: 0,
        pph21: 0,
        pph22: 0,
        pph23: 0,
        sspb: 0,
        sudahDisetor: false,
      };
      return {
        ...prev,
        taxByExpenseId: {
          ...prev.taxByExpenseId,
          [expenseId]: { ...current, ...patch },
        },
      };
    });
  };

  const handleApplyMaleoBkuTaxesAndSave = async () => {
    const nextTaxMap = buildMaleoBkuTaxMapForExpenses(
      scopedExtractedExpenses,
      config.taxByExpenseId,
      true
    );
    const nextConfig: SwakelolaReportConfig = {
      ...config,
      autoApplyMaleoBkuTax: true,
      bkuTaxMode: "WITH_TAX",
      realisasiTaxMode: "WITH_TAX",
      taxByExpenseId: nextTaxMap,
    };
    setConfig(nextConfig);
    setIsSaving(true);
    setBanner(null);
    try {
      const res = await saveSntReportDraft({
        templateCode: "SWAKELOLA_PELAPORAN_CONFIG",
        periodKey: "DEFAULT",
        title: "Konfigurasi Pelaporan Swakelola (BKU, Realisasi Anggaran & Rekap Pajak)",
        content: nextConfig as unknown as Record<string, unknown>,
      });
      if (!res.success) {
        setBanner({ type: "err", text: res.error || "Gagal menyimpan tarif pajak BKU Utama." });
      } else {
        setBanner({
          type: "ok",
          text: `Tarif pajak resmi BKU Utama (${Object.keys(nextTaxMap).length} transaksi kena pajak PPh 21 & PPh 23) berhasil diterapkan dan disimpan ke BKU, Realisasi Anggaran, serta Rekap Pajak.`,
        });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddManualTaxRow = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mTaxNama.trim() || !mTaxUraian.trim()) {
      setBanner({ type: "err", text: "Nama penerima dan uraian pajak manual wajib diisi." });
      return;
    }
    const monthKey = mTaxDate && /^\d{4}-\d{2}/.test(mTaxDate) ? mTaxDate.slice(0, 7) : "2026-09";
    setConfig((prev) => ({
      ...prev,
      manualTaxRows: [
        ...prev.manualTaxRows,
        {
          id: `mtax-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          monthKey,
          tanggal: mTaxDate,
          nama: mTaxNama.trim(),
          uraian: mTaxUraian.trim(),
          jumlahDana: Math.max(0, Number(mTaxDana) || 0),
          golongan: mTaxGol.trim() || "-",
          ppn: Math.max(0, Number(mTaxPpn) || 0),
          pph21: Math.max(0, Number(mTaxPph21) || 0),
          pph22: Math.max(0, Number(mTaxPph22) || 0),
          pph23: Math.max(0, Number(mTaxPph23) || 0),
          sspb: Math.max(0, Number(mTaxSspb) || 0),
          sudahDisetor: false,
        },
      ],
    }));
    setMTaxNama("");
    setMTaxUraian("");
    setMTaxDana("");
    setMTaxPpn("");
    setMTaxPph21("");
    setMTaxPph22("");
    setMTaxPph23("");
    setMTaxSspb("");
    setShowManualTaxForm(false);
    setBanner({ type: "ok", text: "Baris pajak manual ditambahkan. Jangan lupa klik Simpan Konfigurasi." });
  };

  const handleExportBkuXlsx = () => {
    const wb = buildBkuWorkbook(bkuMonths, config);
    const suffix = (config.bkuTaxMode || "WITH_TAX") === "NON_TAX" ? "Tanpa_Pajak" : "Dengan_Pajak";
    XLSX.writeFile(wb, `Buku_Kas_Umum_${suffix}_SNT_W2_${config.metadata.tahunAnggaran}.xlsx`);
  };

  const handleExportRealisasiXlsx = () => {
    const wb = buildRealisasiWorkbook(realisasiBundle, config);
    const suffix =
      (config.realisasiTaxMode || "WITH_TAX") === "NON_TAX" ? "Tanpa_Pajak" : "Dengan_Pajak";
    XLSX.writeFile(
      wb,
      `Realisasi_Anggaran_Swakelola_${suffix}_SNT_W2_${config.metadata.tahunAnggaran}.xlsx`
    );
  };

  const handleExportPajakXlsx = () => {
    const labelMap: Record<string, string> = {
      ALL: "Rekap Pajak Total",
      TAHAP_1: "Pajak Termin I",
      TAHAP_2: "Pajak Termin II",
    };
    const foundMonth = activeMonths.find((m) => m.key === taxPeriodFilter);
    const sheetName = foundMonth ? foundMonth.label : labelMap[taxPeriodFilter] || "Rekap Pajak";
    const wb = buildRekapPajakWorkbook(rekapPajak, config, sheetName);
    XLSX.writeFile(
      wb,
      `Rekap_Pajak_SNT_W2_${taxPeriodFilter}_${config.metadata.tahunAnggaran}.xlsx`
    );
  };

  return (
    <div className="p-4 sm:p-6 max-w-[1440px] mx-auto space-y-5">
      {/* Header Utama */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-teal-600 text-white flex items-center justify-center shadow-xs">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                Pelaporan Swakelola Tipe III (Kemendikdasmen)
              </h1>
              <p className="text-xs sm:text-sm text-slate-500">
                Buku Kas Umum (BKU), Rekapitulasi Realisasi Anggaran (Tahap 1, Tahap 2, Total) &amp; Rekap Pajak — tersinkron dari 23 Pos RAB A &amp; B.
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/laporan-paket">
            <Button type="button" variant="outline" size="sm" className="bg-white text-xs gap-1.5">
              <FileText className="w-3.5 h-3.5" /> Paket Laporan SNT
            </Button>
          </Link>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowMetaPanel((v) => !v)}
            className="bg-white text-xs gap-1.5"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {showMetaPanel ? "Tutup Header K/L" : "Header K/L & TTD"}
          </Button>
          {canManage && (
            <Button
              type="button"
              size="sm"
              disabled={isSaving}
              onClick={handleSaveConfig}
              className="bg-teal-700 hover:bg-teal-800 text-white text-xs gap-1.5"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Simpan Konfigurasi
            </Button>
          )}
        </div>
      </div>

      {/* Bar Switch Basis Data, Versi BKU & Opsi Periode */}
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-slate-700">Basis Data Transaksi RAB:</span>
            {(
              [
                { id: "REAL" as const, label: "Real Kas (Transaksi Nyata)" },
                { id: "PELAPORAN_ONLY" as const, label: "Pelaporan SPJ" },
                { id: "PELAPORAN_SMART" as const, label: "Pelaporan Smart (Gabung Real)" },
              ]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBasis(opt.id)}
                className={`px-2.5 py-1.5 rounded-md font-semibold border transition-colors ${
                  basis === opt.id
                    ? opt.id === "REAL"
                      ? "bg-emerald-700 text-white border-emerald-800"
                      : "bg-slate-900 text-white border-slate-900"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                {opt.label}
              </button>
            ))}
            <Badge variant="outline" className="text-[11px] bg-teal-50 text-teal-900 border-teal-200">
              {scopedExtractedExpenses.length} transaksi
              {basis === "PELAPORAN_SMART"
                ? ` (${extractedSummary.spjCount} SPJ + ${extractedSummary.realCount} Real · B.3b khusus SPJ)`
                : ""}
              {" · "}
              {extractedSummary.withReceiptCount} berbukti · {formatCurrency(extractedSummary.totalAmount)}
            </Badge>
          </div>
          <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-700">
            <input
              type="checkbox"
              checked={config.includeAugust}
              onChange={(e) => setConfig((p) => ({ ...p, includeAugust: e.target.checked }))}
            />
            <span>Sertakan Bulan Agustus 2026 (Persiapan / Penerimaan Awal)</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-slate-700">Versi Laporan BKU:</span>
            {(
              [
                {
                  id: "MALEO_W2" as const,
                  label: "Versi BKU Maleo (19 Pos W2)",
                },
                {
                  id: "WILAYAH_2" as const,
                  label: "BKU Wilayah 2 (Standard)",
                },
              ]
            ).map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setConfig((prev) => ({ ...prev, bkuVersion: v.id }))}
                className={`px-2.5 py-1.5 rounded-md font-semibold border transition-colors ${
                  activeBkuVersion === v.id
                    ? v.id === "MALEO_W2"
                      ? "bg-indigo-700 text-white border-indigo-800"
                      : "bg-slate-900 text-white border-slate-900"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                {v.label}
              </button>
            ))}
            <Badge
              variant="outline"
              className={`text-[11px] ${
                activeBkuVersion === "MALEO_W2"
                  ? "bg-indigo-50 text-indigo-900 border-indigo-200"
                  : "bg-slate-50 text-slate-700 border-slate-200"
              }`}
            >
              Penandatangan: {effectiveConfig.metadata.ketuaTimPelaksana} &amp; {effectiveConfig.metadata.tenagaAdministrasi}
            </Badge>
          </div>
          {activeBkuVersion === "MALEO_W2" && (
            <span className="text-[11px] text-indigo-800 font-medium">
              Pos pusat (A.1, B.5a, B.7b, B.7d) dikeluarkan dari BKU, Realisasi &amp; Rekap Pajak
            </span>
          )}
        </div>
      </div>

      {/* Checklist Penyelesaian BKU Desember (Opsi B — Penuh s.d. 31 Des) */}
      {basis !== "REAL" && (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white shrink-0">
                <BookOpen className="w-4 h-4" />
              </div>
              <div>
                <div className="font-bold text-slate-900 text-sm">
                  Progres Penutupan BKU Desember 2026 (Penuh s.d. 31 Des)
                </div>
                <p className="text-[11px] text-slate-600">
                  Mode Pelaporan SPJ terpisah dari Real Kas · {decemberAuditSummary.doneCount}/{decemberAuditSummary.totalChecks} pos penutupan terpenuhi
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("bku");
                  setSelectedBkuMonth("2026-12");
                }}
                className="cursor-pointer inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 active:scale-[0.98] transition-[background-color,transform] duration-150"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Buka BKU Des</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("pajak")}
                className="cursor-pointer inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 active:scale-[0.98] transition-[background-color,transform] duration-150"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>Cek Pajak</span>
              </button>
              <Link
                href="/laporan-paket"
                className="cursor-pointer inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 active:scale-[0.98] transition-[background-color,transform] duration-150"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Lengkapi Bukti SPJ</span>
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
              <div className="text-[11px] font-medium text-slate-600">Belanja BKU Des</div>
              <div className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                {formatCurrency(decemberAuditSummary.decTotal)}
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">
                {decemberAuditSummary.decCount} transaksi tercatat
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
              <div className="text-[11px] font-medium text-slate-600">Lampiran Bukti Des</div>
              <div className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                {decemberAuditSummary.decWithReceipt}/{decemberAuditSummary.decCount} berbukti
              </div>
              <div className={`text-[11px] tabular-nums ${decemberAuditSummary.decMissingReceipt > 0 ? "text-amber-700 font-semibold" : "text-emerald-700 font-medium"}`}>
                {decemberAuditSummary.decMissingReceipt > 0
                  ? `${decemberAuditSummary.decMissingReceipt} baris belum ada PDF`
                  : "Semua baris sudah ada bukti"}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
              <div className="text-[11px] font-medium text-slate-600">Nomor Kwitansi Des</div>
              <div className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                {decemberAuditSummary.decCount - decemberAuditSummary.decMissingKwt}/{decemberAuditSummary.decCount} bernomor
              </div>
              <div className={`text-[11px] tabular-nums ${decemberAuditSummary.decMissingKwt > 0 ? "text-amber-700 font-semibold" : "text-emerald-700 font-medium"}`}>
                {decemberAuditSummary.decMissingKwt > 0
                  ? `${decemberAuditSummary.decMissingKwt} baris belum ada no. KWT`
                  : "Semua baris bernomor resmi"}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
              <div className="text-[11px] font-medium text-slate-600">Pajak Belum Disetor</div>
              <div className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums">
                {formatCurrency(decemberAuditSummary.unpaidTaxTotal)}
              </div>
              <div className="text-[11px] text-slate-500">
                Akumulasi PPh 21 &amp; PPh 23 aktif
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
            <span className="text-[11px] font-semibold text-slate-600 mr-1">Pos Penutupan:</span>
            {decemberAuditSummary.closingChecks.map((chk) => (
              <span
                key={chk.code}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                  chk.done
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-amber-200 bg-amber-50 text-amber-900"
                }`}
              >
                <CheckCircle2 className={`w-3 h-3 ${chk.done ? "text-emerald-600" : "text-amber-500"}`} />
                <span>{chk.code} · {chk.label}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {banner && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs font-medium flex items-center justify-between gap-2 ${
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

      {/* Panel Collapsible Pengaturan Header K/L, SP DIPA, MAK & Penandatangan */}
      {showMetaPanel && (
        <Card className="border-teal-200 bg-teal-50/30">
          <CardHeader className="py-3 px-5 border-b border-teal-200/70">
            <CardTitle className="text-sm font-bold text-teal-950">
              Pengaturan Header Resmi Kemendikdasmen, DIPA, MAK &amp; Penandatangan
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nama Lembaga Pelaksana</label>
              <Input
                value={config.metadata.namaLembaga}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, metadata: { ...p.metadata, namaLembaga: e.target.value } }))
                }
                className="h-8 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Kementerian / Lembaga</label>
              <Input
                value={config.metadata.kementerian}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, metadata: { ...p.metadata, kementerian: e.target.value } }))
                }
                className="h-8 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Unit Organisasi</label>
              <Input
                value={config.metadata.unitOrganisasi}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, metadata: { ...p.metadata, unitOrganisasi: e.target.value } }))
                }
                className="h-8 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Lokasi / Provinsi</label>
              <Input
                value={config.metadata.lokasi}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, metadata: { ...p.metadata, lokasi: e.target.value } }))
                }
                className="h-8 text-xs bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Satuan Kerja</label>
              <Input
                value={config.metadata.satuanKerja}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, metadata: { ...p.metadata, satuanKerja: e.target.value } }))
                }
                className="h-8 text-xs bg-white"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">TA</label>
                <Input
                  value={config.metadata.tahunAnggaran}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, metadata: { ...p.metadata, tahunAnggaran: e.target.value } }))
                  }
                  className="h-8 text-xs bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">KPPN</label>
                <Input
                  value={config.metadata.kppn}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, metadata: { ...p.metadata, kppn: e.target.value } }))
                  }
                  className="h-8 text-xs bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">MAK</label>
                <Input
                  value={config.metadata.mak}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, metadata: { ...p.metadata, mak: e.target.value } }))
                  }
                  className="h-8 text-xs bg-white font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tgl &amp; No. SP DIPA</label>
              <Input
                value={config.metadata.spDipa}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, metadata: { ...p.metadata, spDipa: e.target.value } }))
                }
                className="h-8 text-xs bg-white"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Judul Kegiatan pada Rekap Pajak</label>
              <Input
                value={config.metadata.judulKegiatanPajak}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, metadata: { ...p.metadata, judulKegiatanPajak: e.target.value } }))
                }
                className="h-8 text-xs bg-white"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Jabatan Mengetahui</label>
                <Input
                  value={config.metadata.jabatanMengetahui || "Koordinator Wilayah 2"}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      metadata: { ...p.metadata, jabatanMengetahui: e.target.value },
                    }))
                  }
                  className="h-8 text-xs bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nama Korwil (Mengetahui)</label>
                <Input
                  value={config.metadata.ketuaTimPelaksana}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, metadata: { ...p.metadata, ketuaTimPelaksana: e.target.value } }))
                  }
                  className="h-8 text-xs bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">NIK Korwil</label>
                <Input
                  value={config.metadata.nipKetua}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, metadata: { ...p.metadata, nipKetua: e.target.value } }))
                  }
                  className="h-8 text-xs bg-white font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nama Tenaga Administrasi</label>
                <Input
                  value={config.metadata.tenagaAdministrasi}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, metadata: { ...p.metadata, tenagaAdministrasi: e.target.value } }))
                  }
                  className="h-8 text-xs bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">NIK Tenaga Administrasi</label>
                <Input
                  value={config.metadata.nipAdmin}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, metadata: { ...p.metadata, nipAdmin: e.target.value } }))
                  }
                  className="h-8 text-xs bg-white font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Kota Pengesahan</label>
              <Input
                value={config.metadata.kotaPengesahan}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, metadata: { ...p.metadata, kotaPengesahan: e.target.value } }))
                }
                className="h-8 text-xs bg-white"
              />
            </div>
          </CardContent>
        </Card>
      )}

      {/* 3 Tab Utama Laporan Swakelola */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("bku")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
            activeTab === "bku"
              ? "bg-slate-900 text-white shadow-xs"
              : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
          }`}
        >
          <BookOpen className="w-4 h-4" />
          1. Buku Kas Umum (BKU)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("realisasi")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
            activeTab === "realisasi"
              ? "bg-slate-900 text-white shadow-xs"
              : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          2. Realisasi Anggaran (Tahap 1, Tahap 2, Total)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("pajak")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
            activeTab === "pajak"
              ? "bg-slate-900 text-white shadow-xs"
              : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
          }`}
        >
          <Receipt className="w-4 h-4" />
          3. Rekap Pajak ({rekapPajak.rows.length} Item · {formatCurrency(rekapPajak.totalPajak)})
        </button>
      </div>

      {/* ==================== TAB 1: BUKU KAS UMUM (BKU) ==================== */}
      {activeTab === "bku" && currentBkuSheet && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-200 bg-teal-50/50 px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-teal-950">Format BKU:</span>
              {(
                [
                  { key: "WITH_TAX" as const, label: "BKU Dengan Pajak" },
                  { key: "NON_TAX" as const, label: "BKU Tanpa Pajak" },
                ] as const
              ).map((opt) => {
                const active = (config.bkuTaxMode || "WITH_TAX") === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, bkuTaxMode: opt.key }))}
                    className={`px-3 py-1 rounded-md border text-xs font-semibold transition-colors ${
                      active
                        ? opt.key === "WITH_TAX"
                          ? "bg-teal-700 text-white border-teal-800 shadow-xs"
                          : "bg-slate-800 text-white border-slate-900 shadow-xs"
                        : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-teal-950 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={Boolean(config.autoApplyMaleoBkuTax)}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      autoApplyMaleoBkuTax: e.target.checked,
                    }))
                  }
                  className="rounded border-teal-400 text-teal-700 focus:ring-teal-500"
                />
                Auto-Hitung Pajak Resmi BKU Utama (PPh 21 &amp; PPh 23)
              </label>
              <span className="text-[11px] text-teal-900">
                {(config.bkuTaxMode || "WITH_TAX") === "NON_TAX"
                  ? "Baris PJK P, PJK S, dan Setor Pajak disembunyikan pada tabel, PDF, dan Excel (data pajak tetap tersimpan aman)."
                  : "Menampilkan baris potong pajak (PJK P), setor pajak (PJK S), dan pajak belum disetor."}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {bkuMonths.map((m) => (
                <button
                  key={m.month.key}
                  type="button"
                  onClick={() => {
                    setSelectedBkuMonth(m.month.key);
                    setNewBkuDate(`${m.month.key}-01`);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    m.month.key === effectiveBkuMonth
                      ? "bg-teal-700 text-white border-teal-800"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {m.month.sheetName} ({m.rows.length})
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white text-[11px] font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeBkuPdfDriveLinks}
                  onChange={(e) => setIncludeBkuPdfDriveLinks(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-500"
                />
                Sertakan Link Bukti (PDF)
              </label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  openHtmlPrint(
                    renderSwakelolaBkuPdfHtml([currentBkuSheet], config, {
                      includeDriveLinks: includeBkuPdfDriveLinks,
                    })
                  )
                }
                className="bg-white text-xs gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" /> Cetak PDF ({currentBkuSheet.month.sheetName})
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  openHtmlPrint(
                    renderSwakelolaBkuPdfHtml(bkuMonths, config, {
                      includeDriveLinks: includeBkuPdfDriveLinks,
                    })
                  )
                }
                className="bg-white text-xs gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" /> Cetak Semua Bulan
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleExportBkuXlsx}
                className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs gap-1.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Export BKU (.xlsx · {bkuMonths.length} Sheet)
              </Button>
            </div>
          </div>

          {/* Peringatan cepat bila mode BKU Dengan Pajak aktif tetapi belum ada pajak terisi */}
          {(config.bkuTaxMode || "WITH_TAX") === "WITH_TAX" &&
            !config.autoApplyMaleoBkuTax &&
            Object.keys(config.taxByExpenseId || {}).length === 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-xs text-amber-950">
                <span>
                  Belum ada nominal pajak yang tercatat pada transaksi BKU. Isi PPN/PPh pada <strong>Tab 3. Rekap Pajak</strong> atau klik <strong>Terapkan ke BKU</strong> pada Pengaturan Pajak Kwitansi di Dokumen Bukti Wajib, lalu klik <strong>Simpan Pengaturan</strong>.
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setActiveTab("pajak")}
                  className="h-7 text-[11px] bg-white border-amber-300 text-amber-900 hover:bg-amber-100"
                >
                  Isi Pajak di Tab 3 (Rekap Pajak)
                </Button>
              </div>
            )}

          {/* Form Cepat Tambah Mutasi Non-RAB pada BKU */}
          {canManage && (
            <Card className="border-slate-200 bg-slate-50/70">
              <CardHeader className="py-2.5 px-4 border-b flex flex-wrap flex-row items-center justify-between gap-2 space-y-0">
                <CardTitle className="text-xs font-bold text-slate-800">
                  + Tambah Mutasi Non-RAB pada {currentBkuSheet.month.sheetName} (Transfer Termin, Bunga Bank, Pajak Bunga, Tarik Tunai, Setor Pajak)
                </CardTitle>
                {!config.manualBkuEntries.some((e) => e.kind === "TRANSFER_PUSAT") && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const termin1Amt = realisasiBundle.tahap1.danaDitransfer;
                      setConfig((prev) => ({
                        ...prev,
                        manualBkuEntries: [
                          ...prev.manualBkuEntries,
                          {
                            id: `mbku-termin1-${Date.now()}`,
                            monthKey: "2026-09",
                            kind: "TRANSFER_PUSAT",
                            tanggal: "2026-09-01",
                            noBukti: "SP2D-T1",
                            uraian: `Transfer Dana Swakelola Termin I (${config.termin1Percent || 70}%)`,
                            debit: termin1Amt,
                            kredit: 0,
                          },
                        ],
                      }));
                      setSelectedBkuMonth("2026-09");
                      setBanner({
                        type: "ok",
                        text: `Transfer Termin I (${formatCurrency(termin1Amt)}) ditambahkan ke BKU Sept. Saldo Kas Bank kini otomatis terhitung. Klik Simpan Pengaturan untuk menyimpan permanen.`,
                      });
                    }}
                    className="h-7 text-[11px] bg-emerald-50 border-emerald-300 text-emerald-900 hover:bg-emerald-100"
                  >
                    + Isi Otomatis Transfer Termin I ({formatCurrency(realisasiBundle.tahap1.danaDitransfer)})
                  </Button>
                )}
              </CardHeader>
              <CardContent className="p-3.5">
                <form onSubmit={handleAddManualBku} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2 text-xs">
                  <select
                    value={newBkuKind}
                    onChange={(e) => {
                      const next = e.target.value as SwakelolaManualBkuKind;
                      setNewBkuKind(next);
                      const opt = BKU_KIND_OPTIONS.find((o) => o.value === next);
                      if (opt) setNewBkuUraian(opt.label);
                    }}
                    className="h-8 px-2 rounded border border-slate-300 bg-white text-xs font-medium lg:col-span-2"
                  >
                    {BKU_KIND_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <Input
                    type="date"
                    value={newBkuDate}
                    onChange={(e) => setNewBkuDate(e.target.value)}
                    className="h-8 text-xs bg-white"
                  />
                  <Input
                    value={newBkuNoBukti}
                    onChange={(e) => setNewBkuNoBukti(e.target.value)}
                    placeholder="No. Bukti (opsional)"
                    className="h-8 text-xs bg-white font-mono"
                  />
                  <Input
                    type="number"
                    min={0}
                    value={newBkuDebit}
                    onChange={(e) => setNewBkuDebit(e.target.value)}
                    placeholder="Debit (Rp)"
                    className="h-8 text-xs bg-white"
                  />
                  <Input
                    type="number"
                    min={0}
                    value={newBkuKredit}
                    onChange={(e) => setNewBkuKredit(e.target.value)}
                    placeholder="Kredit (Rp)"
                    className="h-8 text-xs bg-white"
                  />
                  <Button type="submit" size="sm" className="h-8 bg-slate-900 hover:bg-slate-800 text-white text-xs gap-1">
                    <Plus className="w-3.5 h-3.5" /> Tambah
                  </Button>
                  <div className="sm:col-span-2 lg:col-span-5">
                    <Input
                      value={newBkuUraian}
                      onChange={(e) => setNewBkuUraian(e.target.value)}
                      placeholder="Uraian transaksi kas non-RAB..."
                      className="h-8 text-xs bg-white"
                    />
                  </div>
                  <div className="lg:col-span-2 flex items-center gap-1.5 justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setNewBkuKind("TRANSFER_PUSAT");
                        setNewBkuUraian("Terima Transfer Dana Pusat Termin I (70%)");
                        setNewBkuDebit(String(realisasiBundle.tahap1.danaDitransfer));
                        setNewBkuKredit("");
                      }}
                      className="px-2 py-1 rounded border border-teal-300 bg-teal-50 hover:bg-teal-100 text-[10px] font-semibold text-teal-900"
                    >
                      Isi Termin I (70%)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNewBkuKind("TRANSFER_PUSAT");
                        setNewBkuUraian("Terima Transfer Dana Pusat Termin II (30%)");
                        setNewBkuDebit(String(realisasiBundle.tahap2.danaDitransfer));
                        setNewBkuKredit("");
                      }}
                      className="px-2 py-1 rounded border border-blue-300 bg-blue-50 hover:bg-blue-100 text-[10px] font-semibold text-blue-900"
                    >
                      Isi Termin II (30%)
                    </button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {/* Tabel BKU 6 Kolom + Bukti & Link Drive */}
          <Card className="border-slate-200">
            <CardHeader className="py-3 px-5 bg-slate-50 border-b flex flex-col gap-2.5 space-y-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm font-bold text-slate-900">
                    BUKU KAS UMUM — {currentBkuSheet.month.fullLabel.toUpperCase()}
                  </CardTitle>
                  <p className="text-[11px] text-slate-500">
                    Saldo Awal: <strong>{formatCurrency(currentBkuSheet.saldoAwal)}</strong> · Total Debit:{" "}
                    <strong className="text-emerald-700">{formatCurrency(currentBkuSheet.totalDebit)}</strong> · Total Kredit:{" "}
                    <strong className="text-rose-700">{formatCurrency(currentBkuSheet.totalKredit)}</strong> · Saldo Akhir:{" "}
                    <strong className="text-slate-900">{formatCurrency(currentBkuSheet.saldoAkhir)}</strong>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="outline"
                    className={`text-[11px] font-semibold px-2.5 py-1 ${
                      bkuDriveLinkStats.linkedAll === bkuDriveLinkStats.totalLinkableAll &&
                      bkuDriveLinkStats.totalLinkableAll > 0
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                        : "bg-indigo-50 text-indigo-800 border-indigo-200"
                    }`}
                  >
                    <Link2 className="w-3 h-3 mr-1" />
                    Link Drive: {bkuDriveLinkStats.linkedAll}/{bkuDriveLinkStats.totalLinkableAll} baris (Bulan ini:{" "}
                    {bkuDriveLinkStats.linkedMonth}/{bkuDriveLinkStats.totalLinkableMonth})
                  </Badge>
                </div>
              </div>

              {canManage && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedLinkRowKeys.length > 0 ? (
                      <>
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-indigo-100 text-indigo-900 font-semibold text-[11px]">
                          {selectedLinkRowKeys.length} baris BKU terpilih
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() =>
                            openBulkDriveLinkModal(
                              selectedLinkRowKeys,
                              `${selectedLinkRowKeys.length} Baris BKU Terpilih`,
                              "Satu link Google Drive akan diterapkan ke semua baris yang Anda centang."
                            )
                          }
                          className="h-7 bg-indigo-700 hover:bg-indigo-800 text-white text-[11px] gap-1"
                        >
                          <Layers className="w-3.5 h-3.5" />
                          Terapkan Link ke {selectedLinkRowKeys.length} Baris
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setSelectedLinkRowKeys([])}
                          className="h-7 bg-white text-[11px]"
                        >
                          Batal Pilih
                        </Button>
                      </>
                    ) : (
                      <span className="text-[11px] text-slate-500">
                        Centang baris BKU di bawah untuk menerapkan 1 link Drive ke banyak baris sekaligus, atau klik <strong>+ Link</strong> di kolom Bukti &amp; Link Drive.
                      </span>
                    )}
                  </div>

                  {bkuDriveLinkStats.rabPosOptions.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        value={bulkRabPosFilter}
                        onChange={(e) => setBulkRabPosFilter(e.target.value)}
                        className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-700"
                      >
                        <option value="">Terapkan massal per Pos RAB...</option>
                        {bkuDriveLinkStats.rabPosOptions.map((opt) => (
                          <option key={opt.code} value={opt.code}>
                            Pos {opt.code} ({opt.rowKeys.length} baris · {opt.linkedCount} terisi)
                          </option>
                        ))}
                      </select>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!bulkRabPosFilter}
                        onClick={() => {
                          const found = bkuDriveLinkStats.rabPosOptions.find(
                            (o) => o.code === bulkRabPosFilter
                          );
                          if (!found) return;
                          openBulkDriveLinkModal(
                            found.rowKeys,
                            `Semua Baris Pos ${found.code} (${found.rowKeys.length} baris)`,
                            `Link akan diterapkan ke seluruh transaksi Pos ${found.code} di semua bulan BKU.`
                          );
                        }}
                        className="h-7 bg-white text-[11px] gap-1"
                      >
                        <Link2 className="w-3 h-3" /> Terapkan ke Pos
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-800 text-white">
                  <tr>
                    {canManage && (
                      <th className="py-2 px-2.5 text-center w-8">
                        <input
                          type="checkbox"
                          checked={
                            currentMonthLinkableKeys.length > 0 &&
                            selectedCurrentMonthCount === currentMonthLinkableKeys.length
                          }
                          onChange={handleToggleSelectAllCurrentMonth}
                          title="Pilih semua baris pada bulan ini"
                          className="rounded border-slate-400 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                        />
                      </th>
                    )}
                    <th className="py-2 px-3 whitespace-nowrap">Tanggal</th>
                    <th className="py-2 px-3 whitespace-nowrap">Nomor Bukti</th>
                    <th className="py-2 px-3">Nama Penerima dan Uraian</th>
                    <th className="py-2 px-2.5 text-left whitespace-nowrap">Bukti &amp; Link Drive</th>
                    <th className="py-2 px-3 text-right whitespace-nowrap">Debit</th>
                    <th className="py-2 px-3 text-right whitespace-nowrap">Kredit</th>
                    <th className="py-2 px-3 text-right whitespace-nowrap">Saldo</th>
                    {canManage && <th className="py-2 px-2 text-center w-10">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {currentBkuSheet.rows.length === 0 ? (
                    <tr>
                      <td colSpan={canManage ? 9 : 7} className="py-10 text-center text-slate-500">
                        Belum ada transaksi pada bulan {currentBkuSheet.month.fullLabel}.
                      </td>
                    </tr>
                  ) : (
                    currentBkuSheet.rows.map((row) => {
                      const urls = row.receiptUrls || [];
                      const driveLinks = row.driveLinks || [];
                      const isRowSelected = Boolean(
                        row.linkRowKey && selectedLinkRowKeys.includes(row.linkRowKey)
                      );
                      return (
                      <tr
                        key={row.id}
                        className={
                          isRowSelected
                            ? "bg-indigo-50/60"
                            : row.rowKind === "SALDO_AWAL"
                              ? "bg-teal-50/50 font-semibold"
                              : row.rowKind === "PAJAK_POTONG" || row.rowKind === "PAJAK_SETOR"
                                ? "bg-amber-50/40"
                                : "hover:bg-slate-50"
                        }
                      >
                        {canManage && (
                          <td className="py-2 px-2.5 text-center align-top">
                            {row.linkRowKey ? (
                              <input
                                type="checkbox"
                                checked={isRowSelected}
                                onChange={() => handleToggleSelectRowKey(row.linkRowKey!)}
                                title="Pilih baris ini untuk terapkan link massal"
                                className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                              />
                            ) : null}
                          </td>
                        )}
                        <td className="py-2 px-3 whitespace-nowrap text-slate-600 align-top">{row.tanggal}</td>
                        <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap align-top">
                          {row.noBukti || "-"}
                        </td>
                        <td className="py-2 px-3 align-top">
                          <div className="flex items-start gap-1.5 flex-wrap">
                            {row.rowKind === "BELANJA" && row.realizationType && (
                              <span
                                className={`inline-block shrink-0 text-[9px] font-bold px-1.5 py-0.5 rounded border mt-0.5 ${
                                  row.realizationType === "PELAPORAN"
                                    ? "bg-blue-50 text-blue-700 border-blue-200"
                                    : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                }`}
                              >
                                {row.realizationType === "PELAPORAN" ? "SPJ" : "REAL"}
                              </span>
                            )}
                            <span>{row.uraian}</span>
                          </div>
                        </td>
                        <td className="py-2 px-2.5 align-top min-w-[190px] max-w-[270px]">
                          <div className="flex flex-col items-start gap-1">
                            {urls.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setReceiptPreview({
                                    title: `${row.rabDisplayCode || "BKU"} — ${row.uraian}`,
                                    urls,
                                    index: 0,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 text-[10px] font-semibold transition-colors"
                                title={`Lihat ${urls.length} file bukti terupload`}
                              >
                                <Eye className="w-3 h-3" />
                                Lihat Bukti{urls.length > 1 ? ` (${urls.length})` : ""}
                              </button>
                            )}

                            {driveLinks.map((lk) => (
                              <a
                                key={lk.id}
                                href={lk.url}
                                target="_blank"
                                rel="noreferrer"
                                title={`${lk.docType ? `[${lk.docType}] ` : ""}${lk.label}\n${lk.url}`}
                                className="inline-flex items-center gap-1 max-w-[250px] px-2 py-0.5 rounded-md border border-blue-200 bg-blue-50/80 hover:bg-blue-100 text-blue-800 text-[10px] font-medium transition-colors"
                              >
                                <Link2 className="w-3 h-3 shrink-0" />
                                <span className="truncate">
                                  {lk.docType ? `[${lk.docType}] ` : ""}
                                  {lk.label}
                                </span>
                                <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-70" />
                              </a>
                            ))}

                            {canManage && row.linkRowKey ? (
                              <button
                                type="button"
                                onClick={() =>
                                  openSingleDriveLinkModal(
                                    row.linkRowKey!,
                                    row.rabDisplayCode || row.noBukti || "Baris BKU",
                                    `${row.tanggal} · ${row.uraian}`
                                  )
                                }
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold transition-colors ${
                                  driveLinks.length > 0
                                    ? "border-slate-200 bg-white hover:bg-slate-100 text-slate-700"
                                    : "border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-800"
                                }`}
                              >
                                <Plus className="w-2.5 h-2.5" />
                                {driveLinks.length > 0 ? `Kelola Link (${driveLinks.length})` : "+ Link Drive"}
                              </button>
                            ) : urls.length === 0 && driveLinks.length === 0 ? (
                              <span className="text-slate-300">-</span>
                            ) : null}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap text-emerald-700 font-medium align-top">
                          {row.debit > 0 ? formatCurrency(row.debit) : "-"}
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap text-rose-700 font-medium align-top">
                          {row.kredit > 0 ? formatCurrency(row.kredit) : "-"}
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap font-bold text-slate-900 align-top">
                          {formatCurrency(row.saldo)}
                        </td>
                        {canManage && (
                          <td className="py-2 px-2 text-center align-top">
                            {row.sourceManualId ? (
                              <button
                                type="button"
                                onClick={() => handleDeleteManualBku(row.sourceManualId!)}
                                className="p-1 rounded text-rose-500 hover:bg-rose-50"
                                title="Hapus baris manual"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <span className="text-slate-300">-</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                    })
                  )}
                </tbody>
                <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold">
                  <tr>
                    <td colSpan={canManage ? 5 : 4} className="py-2.5 px-3 text-right">
                      JUMLAH ({currentBkuSheet.month.sheetName.toUpperCase()}):
                    </td>
                    <td className="py-2.5 px-3 text-right text-emerald-800 whitespace-nowrap">
                      {formatCurrency(currentBkuSheet.totalDebit)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-rose-800 whitespace-nowrap">
                      {formatCurrency(currentBkuSheet.totalKredit)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-900 whitespace-nowrap">
                      {formatCurrency(currentBkuSheet.saldoAkhir)}
                    </td>
                    {canManage && <td></td>}
                  </tr>
                </tfoot>
              </table>
            </CardContent>
          </Card>

          {/* Berita Acara Penutupan Kas Akhir Bulan */}
          <Card className="border-slate-200">
            <CardHeader className="py-3 px-5 bg-slate-50 border-b flex flex-wrap flex-row items-center justify-between gap-2 space-y-0">
              <CardTitle className="text-xs font-bold text-slate-800">
                Berita Acara Penutupan Kas Akhir Bulan ({currentBkuSheet.month.fullLabel})
              </CardTitle>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setConfig((p) => {
                    const next = { ...p.closingByMonth };
                    delete next[currentBkuSheet.month.key];
                    return { ...p, closingByMonth: next };
                  })
                }
                className="h-7 text-[11px] bg-white gap-1"
              >
                <RotateCcw className="w-3 h-3" /> Hitung Otomatis dari BKU
              </Button>
            </CardHeader>
            <CardContent className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Kalimat Penutupan BKU</label>
                <Input
                  value={currentBkuSheet.closing.tanggalPenutupanText}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      closingByMonth: {
                        ...p.closingByMonth,
                        [currentBkuSheet.month.key]: {
                          ...currentBkuSheet.closing,
                          tanggalPenutupanText: e.target.value,
                          isManualOverride: true,
                        },
                      },
                    }))
                  }
                  className="h-8 text-xs"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {(
                  [
                    { k: "kasTunai" as const, label: "Saldo Kas Tunai" },
                    ...((config.bkuTaxMode || "WITH_TAX") === "NON_TAX"
                      ? []
                      : [{ k: "pajakBelumDisetor" as const, label: "Pajak Belum Disetor" }]),
                    { k: "kasBank" as const, label: "Saldo Kas Bank" },
                    { k: "bungaBank" as const, label: "Bunga Bank" },
                    { k: "uangPembukaanRekening" as const, label: "Uang Pembukaan Rek." },
                  ]
                ).map((fld) => (
                  <div key={fld.k}>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      {fld.label}
                    </label>
                    <Input
                      type="number"
                      value={currentBkuSheet.closing[fld.k]}
                      onChange={(e) =>
                        setConfig((p) => ({
                          ...p,
                          closingByMonth: {
                            ...p.closingByMonth,
                            [currentBkuSheet.month.key]: {
                              ...currentBkuSheet.closing,
                              [fld.k]: Number(e.target.value) || 0,
                              isManualOverride: true,
                            },
                          },
                        }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                ))}
                <div className="rounded-lg border border-teal-200 bg-teal-50/70 px-3 py-1.5 flex flex-col justify-center">
                  <span className="text-[10px] font-semibold text-teal-800">Jumlah Penutupan</span>
                  <span className="text-sm font-bold text-teal-950">
                    {formatCurrency(currentBkuSheet.closing.totalPenutupan)}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ==================== TAB 2: REALISASI ANGGARAN (TAHAP 1, TAHAP 2, TOTAL) ==================== */}
      {activeTab === "realisasi" && (() => {
        const showRealisasiTax = (config.realisasiTaxMode || "WITH_TAX") === "WITH_TAX";
        const colsPerMonth = showRealisasiTax ? 2 : 1;
        return (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-200 bg-teal-50/50 px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-teal-950">Format Realisasi:</span>
              {(
                [
                  { key: "WITH_TAX" as const, label: "Dengan Pajak" },
                  { key: "NON_TAX" as const, label: "Tanpa Pajak" },
                ] as const
              ).map((opt) => {
                const active = (config.realisasiTaxMode || "WITH_TAX") === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, realisasiTaxMode: opt.key }))}
                    className={`px-3 py-1 rounded-md border text-xs font-semibold transition-colors ${
                      active
                        ? opt.key === "WITH_TAX"
                          ? "bg-teal-700 text-white border-teal-800 shadow-xs"
                          : "bg-slate-800 text-white border-slate-900 shadow-xs"
                        : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <span className="text-[11px] text-teal-900">
              {showRealisasiTax
                ? "Menampilkan kolom Realisasi dan PPh 21 per bulan pada tabel, PDF, dan Excel."
                : "Kolom PPh 21 per bulan disembunyikan pada tabel, PDF, dan Excel (data pajak tetap tersimpan aman)."}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  {
                    id: "tahap1" as const,
                    label: `Tahap 1 (${config.termin1Percent || 70}% · ${config.includeAugust ? "Agt–Des" : "Sep–Des"})`,
                  },
                  { id: "tahap2" as const, label: `Tahap 2 (${config.termin2Percent || 30}% · Des)` },
                  { id: "total" as const, label: "Total (Tahap 1 + Tahap 2)" },
                ]
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setRealisasiSubTab(s.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    realisasiSubTab === s.id
                      ? "bg-teal-700 text-white border-teal-800"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => openHtmlPrint(renderSwakelolaRealisasiPdfHtml([currentRealisasiSheet], config))}
                className="bg-white text-xs gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" /> Cetak PDF ({currentRealisasiSheet.sheetName})
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  openHtmlPrint(
                    renderSwakelolaRealisasiPdfHtml(
                      [realisasiBundle.tahap1, realisasiBundle.tahap2, realisasiBundle.total],
                      config
                    )
                  )
                }
                className="bg-white text-xs gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" /> Cetak Semua 3 Sheet
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleExportRealisasiXlsx}
                className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs gap-1.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Export Realisasi (.xlsx · 3 Sheet)
              </Button>
            </div>
          </div>

          {/* Ringkasan KPI & Pengaturan Nominal Transfer */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Card className="border-slate-200">
              <CardContent className="p-3.5">
                <div className="text-[11px] text-slate-500">A. Pagu Total (23 Pos RAB A+B)</div>
                <div className="text-lg font-bold text-slate-900 mt-0.5">
                  {formatCurrency(currentRealisasiSheet.paguTotal)}
                </div>
              </CardContent>
            </Card>
            <Card className="border-blue-200 bg-blue-50/40">
              <CardContent className="p-3.5">
                <div className="text-[11px] text-blue-800 font-medium">
                  B. {currentRealisasiSheet.transferSummaryLabel}
                </div>
                <div className="text-lg font-bold text-blue-950 mt-0.5">
                  {formatCurrency(currentRealisasiSheet.danaDitransfer)}
                </div>
              </CardContent>
            </Card>
            <Card className="border-emerald-200 bg-emerald-50/40">
              <CardContent className="p-3.5">
                <div className="text-[11px] text-emerald-800 font-medium">
                  {currentRealisasiSheet.realisasiSummaryLabel} ({currentRealisasiSheet.serapanPct.toFixed(1)}%)
                </div>
                <div className="text-lg font-bold text-emerald-950 mt-0.5">
                  {formatCurrency(currentRealisasiSheet.totalRealisasi)}
                </div>
              </CardContent>
            </Card>
            <Card className="border-amber-200 bg-amber-50/40">
              <CardContent className="p-3.5">
                <div className="text-[11px] text-amber-800 font-medium">
                  {basis === "REAL" ? "Sisa Dana Transfer (Surplus Kas)" : currentRealisasiSheet.tidakTerserapLabel}
                </div>
                <div className="text-lg font-bold text-amber-950 mt-0.5">
                  {formatCurrency(currentRealisasiSheet.tidakTerserap)}
                </div>
              </CardContent>
            </Card>
          </div>

          {basis === "REAL" && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950">
              <div>
                <strong>Mode Laporan REAL (Kas Nyata):</strong> Sisa Pagu yang tidak terpakai dianggap sebagai keuntungan proyek.
              </div>
              <div className="font-bold text-sm text-emerald-800">
                Sisa Pagu / Keuntungan (Pagu - Realisasi REAL): {formatCurrency(currentRealisasiSheet.totalSisaPagu)}
              </div>
            </div>
          )}

          {/* Override Nominal Transfer Termin I & II (Opsional) */}
          {canManage && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                  Override Pagu Total (0 = otomatis RAB A+B)
                </label>
                <Input
                  type="number"
                  min={0}
                  value={config.customPaguTotal || ""}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, customPaguTotal: Number(e.target.value) || 0 }))
                  }
                  placeholder={String(extracted.officialPaguTotal)}
                  className="h-8 text-xs bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                  Override Transfer Termin I 70% (0 = otomatis)
                </label>
                <Input
                  type="number"
                  min={0}
                  value={config.customTermin1Amount || ""}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, customTermin1Amount: Number(e.target.value) || 0 }))
                  }
                  placeholder={String(realisasiBundle.tahap1.danaDitransfer)}
                  className="h-8 text-xs bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                  Override Transfer Termin II 30% (0 = otomatis)
                </label>
                <Input
                  type="number"
                  min={0}
                  value={config.customTermin2Amount || ""}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, customTermin2Amount: Number(e.target.value) || 0 }))
                  }
                  placeholder={String(realisasiBundle.tahap2.danaDitransfer)}
                  className="h-8 text-xs bg-white"
                />
              </div>
            </div>
          )}

          {/* Tabel 23 Pos RAB Realisasi Anggaran */}
          <Card className="border-slate-200">
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-[11px] text-left">
                <thead className="bg-slate-800 text-white">
                  <tr>
                    <th rowSpan={2} className="py-2 px-2 text-center border-r border-slate-700 w-9">No</th>
                    <th rowSpan={2} className="py-2 px-2.5 border-r border-slate-700 min-w-[210px]">Nama Kegiatan (Sesuai RAB)</th>
                    <th
                      colSpan={currentRealisasiSheet.months.length * colsPerMonth}
                      className="py-1.5 px-2 text-center border-b border-r border-slate-700"
                    >
                      {showRealisasiTax ? "Realisasi & PPh 21 Per Bulan" : "Realisasi Per Bulan"}
                    </th>
                    <th rowSpan={2} className="py-2 px-2 text-right border-r border-slate-700 whitespace-nowrap">Jumlah Realisasi</th>
                    <th rowSpan={2} className="py-2 px-2 text-right border-r border-slate-700 whitespace-nowrap">Pagu</th>
                    <th rowSpan={2} className="py-2 px-2 text-right border-r border-slate-700 whitespace-nowrap">Saldo Dana Transfer</th>
                    <th rowSpan={2} className="py-2 px-2 text-right whitespace-nowrap">
                      {basis === "REAL" ? "Sisa / Keuntungan (Pagu - Real)" : "Sisa Pagu"}
                    </th>
                  </tr>
                  <tr className="bg-slate-700 text-[10px]">
                    {currentRealisasiSheet.months.map((m) => (
                      <React.Fragment key={m.key}>
                        <th className="py-1.5 px-2 text-right whitespace-nowrap border-r border-slate-600">{m.label}</th>
                        {showRealisasiTax && (
                          <th className="py-1.5 px-2 text-right whitespace-nowrap border-r border-slate-600">PPh 21 {m.label}</th>
                        )}
                      </React.Fragment>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  <tr className="bg-slate-50 font-bold">
                    <td className="py-1.5 px-2 text-center">A</td>
                    <td className="py-1.5 px-2.5">Pagu Total</td>
                    {currentRealisasiSheet.months.map((m) => (
                      <React.Fragment key={m.key}>
                        <td></td>
                        {showRealisasiTax && <td></td>}
                      </React.Fragment>
                    ))}
                    <td></td>
                    <td className="py-1.5 px-2 text-right whitespace-nowrap">
                      {formatCurrency(currentRealisasiSheet.paguTotal)}
                    </td>
                    <td></td>
                    <td></td>
                  </tr>
                  <tr className="bg-blue-50/40 font-bold">
                    <td className="py-1.5 px-2 text-center">B</td>
                    <td className="py-1.5 px-2.5">{currentRealisasiSheet.saldoAwalLabel}</td>
                    {currentRealisasiSheet.months.map((m) => (
                      <React.Fragment key={m.key}>
                        <td></td>
                        {showRealisasiTax && <td></td>}
                      </React.Fragment>
                    ))}
                    <td></td>
                    <td></td>
                    <td className="py-1.5 px-2 text-right whitespace-nowrap text-blue-900">
                      {formatCurrency(currentRealisasiSheet.danaDitransfer)}
                    </td>
                    <td></td>
                  </tr>
                  {currentRealisasiSheet.rows.map((row) => (
                    <tr key={row.code} className="hover:bg-slate-50">
                      <td className="py-1.5 px-2 text-center text-slate-500">{row.no}</td>
                      <td className="py-1.5 px-2.5 font-medium text-slate-800">
                        <div className="flex items-center justify-between gap-2">
                          <span>{row.name}</span>
                          {row.receiptUrls.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setReceiptPreview({
                                  title: `Bukti ${row.name}`,
                                  urls: row.receiptUrls,
                                  index: 0,
                                })
                              }
                              className="inline-flex items-center gap-1 shrink-0 px-1.5 py-0.5 rounded border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 text-[9px] font-semibold"
                            >
                              <Paperclip className="w-2.5 h-2.5" />
                              Bukti ({row.receiptUrls.length})
                            </button>
                          )}
                        </div>
                      </td>
                      {currentRealisasiSheet.months.map((m) => (
                        <React.Fragment key={m.key}>
                          <td className="py-1.5 px-2 text-right whitespace-nowrap">
                            {row.byMonthAmount[m.key] > 0 ? formatCurrency(row.byMonthAmount[m.key]) : "-"}
                          </td>
                          {showRealisasiTax && (
                            <td className="py-1.5 px-2 text-right whitespace-nowrap text-amber-800">
                              {row.byMonthPph21[m.key] > 0 ? formatCurrency(row.byMonthPph21[m.key]) : "-"}
                            </td>
                          )}
                        </React.Fragment>
                      ))}
                      <td className="py-1.5 px-2 text-right font-bold whitespace-nowrap text-emerald-900">
                        {row.jumlahRealisasi > 0 ? formatCurrency(row.jumlahRealisasi) : "-"}
                      </td>
                      <td className="py-1.5 px-2 text-right whitespace-nowrap text-slate-700">
                        {formatCurrency(row.pagu)}
                      </td>
                      <td className="py-1.5 px-2 text-right whitespace-nowrap text-slate-800">
                        {formatCurrency(row.saldoDanaDitransfer)}
                      </td>
                      <td className="py-1.5 px-2 text-right whitespace-nowrap text-slate-600">
                        {formatCurrency(row.sisaPagu)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold">
                  <tr>
                    <td colSpan={2} className="py-2 px-2.5 text-right">JUMLAH</td>
                    {currentRealisasiSheet.months.map((m) => (
                      <React.Fragment key={m.key}>
                        <td className="py-2 px-2 text-right whitespace-nowrap">
                          {formatCurrency(currentRealisasiSheet.totalByMonthAmount[m.key] || 0)}
                        </td>
                        {showRealisasiTax && (
                          <td className="py-2 px-2 text-right whitespace-nowrap text-amber-900">
                            {formatCurrency(currentRealisasiSheet.totalByMonthPph21[m.key] || 0)}
                          </td>
                        )}
                      </React.Fragment>
                    ))}
                    <td className="py-2 px-2 text-right whitespace-nowrap text-emerald-900">
                      {formatCurrency(currentRealisasiSheet.totalRealisasi)}
                    </td>
                    <td className="py-2 px-2 text-right whitespace-nowrap">
                      {formatCurrency(currentRealisasiSheet.totalPagu)}
                    </td>
                    <td className="py-2 px-2 text-right whitespace-nowrap">
                      {formatCurrency(currentRealisasiSheet.saldoAkhirTransfer)}
                    </td>
                    <td className="py-2 px-2 text-right whitespace-nowrap">
                      {formatCurrency(currentRealisasiSheet.totalSisaPagu)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </CardContent>
          </Card>
        </div>
        );
      })()}

      {/* ==================== TAB 3: REKAP PAJAK ==================== */}
      {activeTab === "pajak" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5 text-xs">
              {(
                [
                  { id: "ALL", label: "Semua Periode" },
                  { id: "TAHAP_1", label: "Termin I (Sep–Nov)" },
                  { id: "TAHAP_2", label: "Termin II (Des)" },
                  ...activeMonths.map((m) => ({ id: m.key, label: m.label })),
                ]
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setTaxPeriodFilter(p.id)}
                  className={`px-2.5 py-1.5 rounded-md font-semibold border transition-colors ${
                    taxPeriodFilter === p.id
                      ? "bg-teal-700 text-white border-teal-800"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {canManage && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setShowManualTaxForm((v) => !v)}
                  className="bg-white text-xs gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" /> Tambah Pajak Manual
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => openHtmlPrint(renderSwakelolaRekapPajakPdfHtml(rekapPajak, config))}
                className="bg-white text-xs gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" /> Cetak PDF Rekap Pajak
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleExportPajakXlsx}
                className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs gap-1.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Export Rekap Pajak (.xlsx)
              </Button>
            </div>
          </div>

          {/* Ringkasan Pajak */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <Card><CardContent className="p-3"><div className="text-[10px] text-slate-500">PPN</div><div className="font-bold text-slate-900 mt-0.5">{formatCurrency(rekapPajak.totalPpn)}</div></CardContent></Card>
            <Card><CardContent className="p-3"><div className="text-[10px] text-slate-500">PPh Ps. 21</div><div className="font-bold text-slate-900 mt-0.5">{formatCurrency(rekapPajak.totalPph21)}</div></CardContent></Card>
            <Card><CardContent className="p-3"><div className="text-[10px] text-slate-500">PPh Ps. 22</div><div className="font-bold text-slate-900 mt-0.5">{formatCurrency(rekapPajak.totalPph22)}</div></CardContent></Card>
            <Card><CardContent className="p-3"><div className="text-[10px] text-slate-500">PPh Ps. 23</div><div className="font-bold text-slate-900 mt-0.5">{formatCurrency(rekapPajak.totalPph23)}</div></CardContent></Card>
            <Card><CardContent className="p-3"><div className="text-[10px] text-slate-500">SSPB</div><div className="font-bold text-slate-900 mt-0.5">{formatCurrency(rekapPajak.totalSspb)}</div></CardContent></Card>
            <Card className="border-amber-200 bg-amber-50/50"><CardContent className="p-3"><div className="text-[10px] text-amber-800 font-semibold">Total Pajak ({formatCurrency(rekapPajak.totalBelumDisetor)} blm setor)</div><div className="font-bold text-amber-950 mt-0.5">{formatCurrency(rekapPajak.totalPajak)}</div></CardContent></Card>
          </div>

          {showManualTaxForm && canManage && (
            <Card className="border-amber-200 bg-amber-50/40">
              <CardHeader className="py-2.5 px-4 border-b border-amber-200">
                <CardTitle className="text-xs font-bold text-amber-950">
                  Tambah Baris Rekap Pajak Manual (Di Luar Daftar Transaksi RAB)
                </CardTitle>
              </CardHeader>
              <CardContent className="p-3.5">
                <form onSubmit={handleAddManualTaxRow} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 text-xs">
                  <Input type="date" value={mTaxDate} onChange={(e) => setMTaxDate(e.target.value)} className="h-8 text-xs bg-white" />
                  <Input value={mTaxNama} onChange={(e) => setMTaxNama(e.target.value)} placeholder="Nama Penerima / Vendor" className="h-8 text-xs bg-white" required />
                  <Input value={mTaxUraian} onChange={(e) => setMTaxUraian(e.target.value)} placeholder="Uraian Pembayaran" className="h-8 text-xs bg-white lg:col-span-2" required />
                  <div className="grid grid-cols-2 gap-1.5">
                    <Input type="number" min={0} value={mTaxDana} onChange={(e) => setMTaxDana(e.target.value)} placeholder="Jumlah Dana" className="h-8 text-xs bg-white" />
                    <Input value={mTaxGol} onChange={(e) => setMTaxGol(e.target.value)} placeholder="Gol." className="h-8 text-xs bg-white" />
                  </div>
                  <Input type="number" min={0} value={mTaxPpn} onChange={(e) => setMTaxPpn(e.target.value)} placeholder="PPN (Rp)" className="h-8 text-xs bg-white" />
                  <Input type="number" min={0} value={mTaxPph21} onChange={(e) => setMTaxPph21(e.target.value)} placeholder="PPh 21 (Rp)" className="h-8 text-xs bg-white" />
                  <Input type="number" min={0} value={mTaxPph22} onChange={(e) => setMTaxPph22(e.target.value)} placeholder="PPh 22 (Rp)" className="h-8 text-xs bg-white" />
                  <Input type="number" min={0} value={mTaxPph23} onChange={(e) => setMTaxPph23(e.target.value)} placeholder="PPh 23 (Rp)" className="h-8 text-xs bg-white" />
                  <div className="flex gap-1.5">
                    <Input type="number" min={0} value={mTaxSspb} onChange={(e) => setMTaxSspb(e.target.value)} placeholder="SSPB (Rp)" className="h-8 text-xs bg-white" />
                    <Button type="submit" size="sm" className="h-8 bg-slate-900 text-white text-xs shrink-0">Simpan</Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {/* Editor Potongan Pajak per Transaksi RAB */}
          <Card className="border-slate-200">
            <CardHeader className="py-3 px-5 bg-slate-50 border-b flex flex-wrap flex-row items-center justify-between gap-2 space-y-0">
              <div>
                <CardTitle className="text-sm font-bold text-slate-900">
                  Editor Potongan Pajak per Transaksi RAB (Otomatis Tersinkron ke BKU &amp; Realisasi Anggaran)
                </CardTitle>
                <p className="text-[11px] text-slate-500">
                  Isi nominal potongan pajak (atau gunakan tombol tarif cepat 5% / 2% / 11%). Baris dengan pajak &gt; Rp 0 otomatis masuk ke Rekap Pajak, kolom PPh 21 Realisasi Anggaran, dan baris PJK P di BKU.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canManage && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isSaving}
                    onClick={handleApplyMaleoBkuTaxesAndSave}
                    className="h-8 text-xs bg-teal-50 border-teal-300 text-teal-900 hover:bg-teal-100"
                  >
                    Terapkan &amp; Simpan Tarif Pajak BKU Utama
                  </Button>
                )}
                <Input
                  value={taxSearch}
                  onChange={(e) => setTaxSearch(e.target.value)}
                  placeholder="Cari transaksi / pos RAB..."
                  className="h-8 w-56 text-xs bg-white"
                />
              </div>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-[11px] text-left">
                <thead className="bg-slate-800 text-white">
                  <tr>
                    <th className="py-2 px-2.5">Tanggal &amp; Pos</th>
                    <th className="py-2 px-2.5 min-w-[200px]">Nama &amp; Uraian</th>
                    <th className="py-2 px-2 text-right whitespace-nowrap">Jumlah Dana</th>
                    <th className="py-2 px-1.5 text-center w-14">Gol.</th>
                    <th className="py-2 px-1.5 text-right">PPN</th>
                    <th className="py-2 px-1.5 text-right">PPh 21</th>
                    <th className="py-2 px-1.5 text-right">PPh 22</th>
                    <th className="py-2 px-1.5 text-right">PPh 23</th>
                    <th className="py-2 px-1.5 text-right">SSPB</th>
                    <th className="py-2 px-2 text-right whitespace-nowrap">Total Pajak</th>
                    <th className="py-2 px-2 text-center">Setor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {taxEditorExpenses.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-8 text-center text-slate-500">
                        Tidak ada transaksi RAB pada filter periode ini.
                      </td>
                    </tr>
                  ) : (
                    taxEditorExpenses.map((exp) => {
                      const hasManualOverride = Object.prototype.hasOwnProperty.call(
                        config.taxByExpenseId,
                        exp.id
                      );
                      const t = resolveEffectiveSwakelolaTaxEntry(exp, config) || {
                        golongan: "-",
                        ppn: 0,
                        pph21: 0,
                        pph22: 0,
                        pph23: 0,
                        sspb: 0,
                        sudahDisetor: false,
                      };
                      const totalRowTax = sumTaxEntry(t);
                      return (
                        <tr key={exp.id} className={totalRowTax > 0 ? "bg-amber-50/35" : "hover:bg-slate-50"}>
                          <td className="py-1.5 px-2.5 whitespace-nowrap">
                            <div className="flex items-center gap-1">
                              <span className="font-semibold text-slate-800">{exp.rabDisplayCode}</span>
                              <span
                                className={`text-[8.5px] font-bold px-1 py-0.25 rounded border ${
                                  exp.realizationType === "PELAPORAN"
                                    ? "bg-blue-50 text-blue-700 border-blue-200"
                                    : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                }`}
                              >
                                {exp.realizationType === "PELAPORAN" ? "SPJ" : "REAL"}
                              </span>
                              {!hasManualOverride && totalRowTax > 0 && (
                                <span className="text-[8.5px] font-bold px-1 py-0.25 rounded border bg-teal-50 text-teal-800 border-teal-200">
                                  AUTO BKU
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-500">{exp.date}</div>
                          </td>
                          <td className="py-1.5 px-2.5">
                            <div className="font-semibold text-slate-800 line-clamp-1">{exp.penerima}</div>
                            <div className="text-[10px] text-slate-500 line-clamp-1">{exp.description}</div>
                            <div className="flex flex-wrap gap-1 mt-1">
                              {exp.receiptUrls.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setReceiptPreview({
                                      title: `${exp.rabDisplayCode} — ${exp.description}`,
                                      urls: exp.receiptUrls,
                                      index: 0,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-teal-50 hover:bg-teal-100 border border-teal-200 text-[9px] font-semibold text-teal-800"
                                >
                                  <Eye className="w-2.5 h-2.5" />
                                  Lihat Bukti{exp.receiptUrls.length > 1 ? ` (${exp.receiptUrls.length})` : ""}
                                </button>
                              )}
                              {canManage && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => updateExpenseTax(exp.id, { pph21: Math.round(exp.amount * 0.005) })}
                                    className="px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-[9px] font-semibold text-emerald-800 border border-emerald-200"
                                  >
                                    +PPh 21 (0,5% TER)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => updateExpenseTax(exp.id, { pph21: Math.round(exp.amount * 0.025) })}
                                    className="px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-[9px] font-semibold text-emerald-800 border border-emerald-200"
                                  >
                                    +PPh 21 (2,5%)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => updateExpenseTax(exp.id, { pph21: Math.round(exp.amount * 0.05) })}
                                    className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[9px] font-semibold text-slate-700"
                                  >
                                    +PPh 21 (5%)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => updateExpenseTax(exp.id, { pph23: Math.round(exp.amount * 0.02) })}
                                    className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[9px] font-semibold text-slate-700"
                                  >
                                    +PPh 23 (2%)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => updateExpenseTax(exp.id, { ppn: Math.round((exp.amount * 11) / 111) })}
                                    className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[9px] font-semibold text-slate-700"
                                  >
                                    +PPN 11%
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                          <td className="py-1.5 px-2 text-right whitespace-nowrap font-medium">
                            {formatCurrency(exp.amount)}
                          </td>
                          <td className="py-1.5 px-1">
                            <input
                              type="text"
                              value={t.golongan || ""}
                              disabled={!canManage}
                              onChange={(e) => updateExpenseTax(exp.id, { golongan: e.target.value })}
                              className="w-12 border rounded px-1 py-1 text-center text-[11px]"
                            />
                          </td>
                          {(["ppn", "pph21", "pph22", "pph23", "sspb"] as const).map((field) => (
                            <td key={field} className="py-1.5 px-1">
                              <input
                                type="number"
                                min={0}
                                value={t[field] || ""}
                                disabled={!canManage}
                                onChange={(e) =>
                                  updateExpenseTax(exp.id, { [field]: Math.max(0, Number(e.target.value) || 0) })
                                }
                                placeholder="0"
                                className="w-20 border rounded px-1 py-1 text-right text-[11px]"
                              />
                            </td>
                          ))}
                          <td className="py-1.5 px-2 text-right font-bold whitespace-nowrap text-amber-900">
                            {totalRowTax > 0 ? formatCurrency(totalRowTax) : "-"}
                          </td>
                          <td className="py-1.5 px-2 text-center">
                            <input
                              type="checkbox"
                              disabled={!canManage || totalRowTax === 0}
                              checked={Boolean(t.sudahDisetor)}
                              onChange={(e) => updateExpenseTax(exp.id, { sudahDisetor: e.target.checked })}
                              title="Centang jika pajak sudah disetor (otomatis catat PJK S di BKU)"
                            />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>

          {/* Preview Tabel Resmi Rekap Pajak (termasuk pajak manual) */}
          {config.manualTaxRows.length > 0 && (
            <Card className="border-slate-200">
              <CardHeader className="py-2.5 px-5 bg-slate-50 border-b">
                <CardTitle className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                  Daftar Baris Pajak Manual ({config.manualTaxRows.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                <table className="w-full text-[11px] text-left">
                  <thead className="bg-slate-100 border-b text-slate-700">
                    <tr>
                      <th className="py-2 px-3">Tanggal</th>
                      <th className="py-2 px-3">Nama</th>
                      <th className="py-2 px-3">Uraian</th>
                      <th className="py-2 px-2 text-right">Dana</th>
                      <th className="py-2 px-2 text-right">Total Pajak</th>
                      {canManage && <th className="py-2 px-2 text-center">Hapus</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y bg-white">
                    {config.manualTaxRows.map((m) => (
                      <tr key={m.id}>
                        <td className="py-1.5 px-3 whitespace-nowrap">{m.tanggal}</td>
                        <td className="py-1.5 px-3 font-semibold">{m.nama}</td>
                        <td className="py-1.5 px-3">{m.uraian}</td>
                        <td className="py-1.5 px-2 text-right whitespace-nowrap">{formatCurrency(m.jumlahDana)}</td>
                        <td className="py-1.5 px-2 text-right font-bold whitespace-nowrap text-amber-900">
                          {formatCurrency(sumTaxEntry(m))}
                        </td>
                        {canManage && (
                          <td className="py-1.5 px-2 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setConfig((p) => ({
                                  ...p,
                                  manualTaxRows: p.manualTaxRows.filter((x) => x.id !== m.id),
                                }))
                              }
                              className="p-1 text-rose-500 hover:bg-rose-50 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Modal Pratinjau Multi-Bukti (Foto / PDF terupload dari Real maupun Pelaporan SPJ) */}
      {receiptPreview && receiptPreview.urls[receiptPreview.index] && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs"
          onClick={() => setReceiptPreview(null)}
        >
          <div
            className="relative bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 bg-slate-50">
              <div className="min-w-0">
                <h3 className="font-bold text-slate-900 text-sm truncate">{receiptPreview.title}</h3>
                <p className="text-[11px] text-slate-500">
                  Bukti {receiptPreview.index + 1} dari {receiptPreview.urls.length} file terupload
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={receiptPreview.urls[receiptPreview.index]}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Buka Tab Baru
                </a>
                <a
                  href={receiptPreview.urls[receiptPreview.index]}
                  download
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700"
                >
                  <Download className="w-3.5 h-3.5" /> Unduh
                </a>
                <button
                  type="button"
                  onClick={() => setReceiptPreview(null)}
                  className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200"
                  title="Tutup"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {receiptPreview.urls.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5 px-4 py-2 bg-white border-b border-slate-100">
                {receiptPreview.urls.map((u, idx) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setReceiptPreview((prev) => (prev ? { ...prev, index: idx } : null))}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors ${
                      receiptPreview.index === idx
                        ? "bg-teal-700 text-white border-teal-800"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    Bukti {idx + 1} {u.toLowerCase().split("?")[0].endsWith(".pdf") ? "(PDF)" : "(Foto)"}
                  </button>
                ))}
              </div>
            )}

            <div className="flex-1 overflow-auto p-4 bg-slate-100/70 flex items-center justify-center min-h-[380px]">
              {receiptPreview.urls[receiptPreview.index].toLowerCase().split("?")[0].endsWith(".pdf") ? (
                <iframe
                  src={receiptPreview.urls[receiptPreview.index]}
                  className="w-full h-[68vh] rounded-lg border border-slate-200 bg-white"
                  title={receiptPreview.title}
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={receiptPreview.urls[receiptPreview.index]}
                  alt={receiptPreview.title}
                  className="max-h-[68vh] w-auto max-w-full object-contain rounded-lg shadow-sm border border-slate-200 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Kelola & Terapkan Massal Link Google Drive BKU */}
      {driveLinkModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDriveLinkModal(null)}
        >
          <div
            className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-indigo-700 shrink-0" />
                  <h3 className="text-sm font-bold text-slate-900 truncate">
                    {driveLinkModal.mode === "SINGLE"
                      ? `Link Bukti Google Drive · ${driveLinkModal.title}`
                      : `Terapkan Link Massal · ${driveLinkModal.title}`}
                  </h3>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                  {driveLinkModal.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDriveLinkModal(null)}
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200 shrink-0"
                title="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {driveLinkModal.mode === "SINGLE" && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">
                      Daftar Link Terpasang ({(config.driveLinksByRowKey?.[driveLinkModal.rowKey] || []).length})
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Link aktif otomatis muncul di Excel kolom K..dst &amp; PDF
                    </span>
                  </div>
                  {(config.driveLinksByRowKey?.[driveLinkModal.rowKey] || []).length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-3 py-4 text-center text-xs text-slate-500">
                      Belum ada link bukti pada baris ini. Tambahkan link Google Drive di formulir bawah.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {(config.driveLinksByRowKey?.[driveLinkModal.rowKey] || []).map((lk, idx) => (
                        <div
                          key={lk.id}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                            editingLinkId === lk.id
                              ? "border-indigo-400 bg-indigo-50/60"
                              : "border-slate-200 bg-white"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[10px]">
                                #{idx + 1} {lk.docType || "Dokumen"}
                              </span>
                              <a
                                href={lk.url}
                                target="_blank"
                                rel="noreferrer"
                                className="font-semibold text-blue-700 hover:underline inline-flex items-center gap-1 truncate max-w-full"
                              >
                                <span className="truncate">{lk.label}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                            </div>
                            <p className="text-[10px] text-slate-500 truncate mt-0.5">{lk.url}</p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingLinkId(lk.id);
                                setLinkFormDocType(lk.docType || "Lainnya");
                                setLinkFormLabel(lk.label);
                                setLinkFormUrl(lk.url);
                              }}
                              className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100"
                              title="Edit link ini"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isSavingLinks}
                              onClick={() => handleDeleteSingleDriveLink(driveLinkModal.rowKey, lk.id)}
                              className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50"
                              title="Hapus link ini"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <form onSubmit={handleSubmitDriveLinkForm} className="space-y-3 pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">
                    {driveLinkModal.mode === "BULK"
                      ? `Tempel Link untuk ${driveLinkModal.rowKeys.length} Baris BKU`
                      : editingLinkId
                        ? "Edit Link Bukti"
                        : "Tambah Link Bukti Baru"}
                  </span>
                  {editingLinkId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingLinkId(null);
                        setLinkFormLabel("");
                        setLinkFormUrl("");
                        setLinkFormDocType("Kwitansi");
                      }}
                      className="text-[11px] text-slate-500 hover:text-slate-800 underline"
                    >
                      Batal Edit
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Jenis Dokumen
                    </label>
                    <select
                      value={linkFormDocType}
                      onChange={(e) => setLinkFormDocType(e.target.value)}
                      className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-800"
                    >
                      {DRIVE_DOC_TYPE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Nama Berkas / Label di BKU
                    </label>
                    <Input
                      value={linkFormLabel}
                      onChange={(e) => setLinkFormLabel(e.target.value)}
                      placeholder="Contoh: Kwitansi_Honor_Fasil_Sept2026.pdf"
                      className="h-9 text-xs bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    URL Google Drive (https://drive.google.com/...)
                  </label>
                  <Input
                    type="url"
                    required
                    value={linkFormUrl}
                    onChange={(e) => setLinkFormUrl(e.target.value)}
                    placeholder="https://drive.google.com/file/d/.../view?usp=sharing"
                    className="h-9 text-xs bg-white"
                  />
                  {linkFormUrl.trim().length > 0 && !isValidSwakelolaLinkUrl(linkFormUrl) && (
                    <p className="text-[11px] text-rose-600 mt-1">
                      URL harus diawali https:// atau http:// tanpa spasi.
                    </p>
                  )}
                </div>

                {driveLinkModal.mode === "BULK" && (
                  <label className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bulkReplaceExisting}
                      onChange={(e) => setBulkReplaceExisting(e.target.checked)}
                      className="mt-0.5 rounded border-amber-400 text-amber-700 focus:ring-amber-500"
                    />
                    <span>
                      Ganti semua link yang sudah ada pada {driveLinkModal.rowKeys.length} baris terpilih. Jika dibiarkan tidak dicentang, link baru akan ditambahkan tanpa menghapus link lama.
                    </span>
                  </label>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setDriveLinkModal(null)}
                    className="text-xs"
                  >
                    Tutup
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={isSavingLinks || !isValidSwakelolaLinkUrl(linkFormUrl)}
                    className="bg-indigo-700 hover:bg-indigo-800 text-white text-xs gap-1.5"
                  >
                    {isSavingLinks ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    {driveLinkModal.mode === "BULK"
                      ? `Terapkan ke ${driveLinkModal.rowKeys.length} Baris & Simpan`
                      : editingLinkId
                        ? "Simpan Perubahan"
                        : "Tambah & Simpan Otomatis"}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
