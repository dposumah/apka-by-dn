import fs from "fs/promises";
import path from "path";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getExpenseReceiptUrls, parsePdfPagePreviewInfo } from "@/lib/expense-receipts";
import { getMimeTypeForFilename } from "@/lib/offline-storage";
import {
  DriveSyncMetadata,
  GOOGLE_DRIVE_CONFIG_TEMPLATE_CODE,
  GOOGLE_DRIVE_QUEUE_TEMPLATE_CODE,
  GoogleDriveSyncConfig,
  mergeDriveLinkIntoBkuConfig,
  mergeGoogleDriveSyncConfig,
  PendingDriveSyncItem,
} from "@/lib/google-drive-bridge";
import {
  extractLocalFileSegmentsFromUrl,
  isLocalFileUrl,
  resolveSafeOfflineFilePath,
} from "@/lib/offline-storage";

export const dynamic = "force-dynamic";

const ALLOWED_ROLES = new Set(["ADMIN", "ACCOUNTANT", "KORWIL"]);

async function loadDriveConfig(): Promise<GoogleDriveSyncConfig> {
  const row = await prisma.sntReportDraft.findUnique({
    where: {
      templateCode_periodKey: {
        templateCode: GOOGLE_DRIVE_CONFIG_TEMPLATE_CODE,
        periodKey: "DEFAULT",
      },
    },
  });
  const merged = mergeGoogleDriveSyncConfig(row?.content);
  if (!merged.webAppUrl && process.env.GOOGLE_DRIVE_WEBAPP_URL?.trim()) {
    merged.webAppUrl = process.env.GOOGLE_DRIVE_WEBAPP_URL.trim();
    merged.enabled = true;
  }
  if (process.env.GOOGLE_DRIVE_BRIDGE_SECRET?.trim() && !row?.content) {
    merged.secretToken = process.env.GOOGLE_DRIVE_BRIDGE_SECRET.trim();
  }
  return merged;
}

async function loadPendingQueue(): Promise<PendingDriveSyncItem[]> {
  const row = await prisma.sntReportDraft.findUnique({
    where: {
      templateCode_periodKey: {
        templateCode: GOOGLE_DRIVE_QUEUE_TEMPLATE_CODE,
        periodKey: "DEFAULT",
      },
    },
  });
  const content = row?.content as { items?: PendingDriveSyncItem[] } | null;
  return Array.isArray(content?.items) ? content.items : [];
}

async function savePendingQueue(items: PendingDriveSyncItem[]): Promise<void> {
  await prisma.sntReportDraft.upsert({
    where: {
      templateCode_periodKey: {
        templateCode: GOOGLE_DRIVE_QUEUE_TEMPLATE_CODE,
        periodKey: "DEFAULT",
      },
    },
    create: {
      templateCode: GOOGLE_DRIVE_QUEUE_TEMPLATE_CODE,
      periodKey: "DEFAULT",
      title: "Antrean Sinkron Bukti PDF ke Google Drive & Sheets",
      content: { items } as unknown as object,
    },
    update: {
      content: { items } as unknown as object,
    },
  });
}

async function attachDriveLinkToSwakelolaBku(
  expenseIds: string[],
  label: string,
  url: string,
  docType?: string
): Promise<void> {
  if (!expenseIds.length || !url) return;
  const existing = await prisma.sntReportDraft.findUnique({
    where: {
      templateCode_periodKey: {
        templateCode: "SWAKELOLA_PELAPORAN_CONFIG",
        periodKey: "DEFAULT",
      },
    },
  });
  const currentContent =
    existing?.content && typeof existing.content === "object"
      ? (existing.content as Record<string, unknown>)
      : {};
  const nextContent = mergeDriveLinkIntoBkuConfig(currentContent, expenseIds, {
    label,
    url,
    docType: docType || "Bukti PDF",
  });
  await prisma.sntReportDraft.upsert({
    where: {
      templateCode_periodKey: {
        templateCode: "SWAKELOLA_PELAPORAN_CONFIG",
        periodKey: "DEFAULT",
      },
    },
    create: {
      templateCode: "SWAKELOLA_PELAPORAN_CONFIG",
      periodKey: "DEFAULT",
      title: "Konfigurasi Pelaporan Swakelola (BKU, Realisasi Anggaran & Rekap Pajak)",
      content: nextContent as unknown as object,
    },
    update: {
      content: nextContent as unknown as object,
    },
  });
}

async function callAppsScriptBridge(
  webAppUrl: string,
  payload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    const res = await fetch(webAppUrl, {
      method: "POST",
      redirect: "follow",
      headers: {
        "Content-Type": "text/plain;charset=utf-8",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error(
        `Respon Apps Script bukan JSON (HTTP ${res.status}). Pastikan Web App di-deploy dengan akses "Anyone".`
      );
    }
    if (!res.ok || parsed.ok === false) {
      throw new Error(String(parsed.error || `Gagal menghubungi Google Apps Script (HTTP ${res.status})`));
    }
    return parsed;
  } finally {
    clearTimeout(timer);
  }
}

async function readPdfBufferFromSourceUrl(sourceFileUrl: string): Promise<Buffer | null> {
  if (!sourceFileUrl) return null;
  if (isLocalFileUrl(sourceFileUrl)) {
    const segs = extractLocalFileSegmentsFromUrl(sourceFileUrl);
    const fullPath = segs ? resolveSafeOfflineFilePath(segs) : null;
    if (!fullPath) return null;
    try {
      return await fs.readFile(fullPath);
    } catch {
      return null;
    }
  }
  if (/^https?:\/\//i.test(sourceFileUrl)) {
    const res = await fetch(sourceFileUrl);
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  }
  return null;
}

interface ExistingSyncCandidate {
  expenseId: string;
  rabCode: string;
  tanggal: string;
  uraian: string;
  penerima: string;
  nominal: number;
  noKwitansi?: string;
  fileUrl: string;
  fileName: string;
  docType: string;
}

function extractCleanFileNameFromUrl(rawUrl: string, fallbackBase: string): string {
  try {
    const cleanPath = rawUrl.split("?")[0];
    const base = decodeURIComponent(path.basename(cleanPath));
    if (base && base.includes(".")) return base;
  } catch {
    // ignore
  }
  const safeFallback = fallbackBase
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
  return `${safeFallback || "Bukti_SNT"}.pdf`;
}

async function listUnsyncedExistingCandidates(): Promise<ExistingSyncCandidate[]> {
  const [expenses, swakelolaDraft] = await Promise.all([
    prisma.expenseRequest.findMany({
      where: { status: "APPROVED" },
      include: {
        rabItem: {
          include: {
            category: true,
          },
        },
        fasilitator: {
          select: { namaLengkap: true },
        },
        kwitansiRecord: {
          select: { noKwitansi: true },
        },
      },
      orderBy: { date: "asc" },
    }),
    prisma.sntReportDraft.findUnique({
      where: {
        templateCode_periodKey: {
          templateCode: "SWAKELOLA_PELAPORAN_CONFIG",
          periodKey: "DEFAULT",
        },
      },
    }),
  ]);

  const swakelolaContent =
    swakelolaDraft?.content && typeof swakelolaDraft.content === "object"
      ? (swakelolaDraft.content as {
          driveLinksByRowKey?: Record<
            string,
            Array<{ label?: string; url?: string }>
          >;
        })
      : {};
  const driveLinksByRowKey = swakelolaContent.driveLinksByRowKey || {};

  const candidates: ExistingSyncCandidate[] = [];

  for (const exp of expenses) {
    const rawUrls = getExpenseReceiptUrls({
      receiptUrl: exp.receiptUrl,
      receiptUrls: exp.receiptUrls,
      paymentReceiptUrl: exp.paymentReceiptUrl,
    });
    // Hindari mengirim gambar preview __page-NN.jpg ganda ke Google Drive bila PDF aslinya ada
    const pdfStems = new Set(
      rawUrls
        .filter((u) => u.toLowerCase().split("?")[0].endsWith(".pdf"))
        .map((u) => {
          const clean = u.split("?")[0].split("#")[0];
          return clean.slice(clean.lastIndexOf("/") + 1).replace(/\.pdf$/i, "").toLowerCase();
        })
    );
    const urls = rawUrls.filter((u) => {
      const info = parsePdfPagePreviewInfo(u);
      if (!info) return true;
      for (const stem of pdfStems) {
        if (stem === info.pdfStem || (info.pdfStem.length >= 10 && stem.startsWith(info.pdfStem))) {
          return false;
        }
      }
      return true;
    });
    if (urls.length === 0) continue;

    const existingLinks = driveLinksByRowKey[`exp:${exp.id}`] || [];
    const existingLabelSet = new Set(
      existingLinks.map((l) => String(l.label || "").trim().toLowerCase()).filter(Boolean)
    );
    const existingUrlSet = new Set(
      existingLinks.map((l) => String(l.url || "").trim()).filter(Boolean)
    );

    const catPrefix = (exp.rabItem?.category?.name || "").trim().toUpperCase().startsWith("A")
      ? "A"
      : "B";
    const rawCode = (exp.rabItem?.code || "").trim();
    const displayRabCode = rawCode
      ? /^[AB]\./i.test(rawCode)
        ? rawCode.toUpperCase()
        : `${catPrefix}.${rawCode}`
      : "SNT";
    const tanggal = exp.date ? new Date(exp.date).toISOString().slice(0, 10) : "";
    const uraian = (exp.description || exp.rabItem?.name || "").trim();
    const penerima = (exp.fasilitator?.namaLengkap || "").trim();
    const nominal = Math.round(Number(exp.amount) || 0);
    const noKwitansi =
      (Array.isArray(exp.kwitansiRecord)
        ? exp.kwitansiRecord.find((k) => k.noKwitansi && !k.noKwitansi.startsWith("TEMP"))
            ?.noKwitansi
        : undefined)?.trim() || undefined;

    for (const fileUrl of urls) {
      if (existingUrlSet.has(fileUrl)) continue;
      if (fileUrl.includes("drive.google.com")) continue;
      const fileName = extractCleanFileNameFromUrl(fileUrl, `${displayRabCode}_${tanggal}_${exp.id}`);
      if (existingLabelSet.has(fileName.toLowerCase())) continue;

      const isPdf = fileName.toLowerCase().endsWith(".pdf");
      candidates.push({
        expenseId: exp.id,
        rabCode: displayRabCode,
        tanggal,
        uraian,
        penerima,
        nominal,
        noKwitansi,
        fileUrl,
        fileName,
        docType: isPdf ? "Bukti PDF" : "Nota / Bukti",
      });
    }
  }

  return candidates;
}

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const role = (session.user as { role?: string }).role || "VIEWER";
  if (!ALLOWED_ROLES.has(role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const [config, queue, existingCandidates] = await Promise.all([
    loadDriveConfig(),
    loadPendingQueue(),
    listUnsyncedExistingCandidates(),
  ]);
  return NextResponse.json({
    config,
    queueCount: queue.length,
    queue,
    unsyncedExistingCount: existingCandidates.length,
  });
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const role = (session.user as { role?: string }).role || "VIEWER";
    if (!ALLOWED_ROLES.has(role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const contentType = req.headers.get("content-type") || "";

    // JSON Actions: save-config, test, flush-queue, clear-queue
    if (contentType.includes("application/json")) {
      const body = (await req.json()) as {
        action?: string;
        config?: Partial<GoogleDriveSyncConfig>;
        candidate?: ExistingSyncCandidate;
      };

      if (body.action === "save-config") {
        const nextConfig = mergeGoogleDriveSyncConfig(body.config);
        await prisma.sntReportDraft.upsert({
          where: {
            templateCode_periodKey: {
              templateCode: GOOGLE_DRIVE_CONFIG_TEMPLATE_CODE,
              periodKey: "DEFAULT",
            },
          },
          create: {
            templateCode: GOOGLE_DRIVE_CONFIG_TEMPLATE_CODE,
            periodKey: "DEFAULT",
            title: "Konfigurasi Sinkron Google Drive & Google Sheets",
            content: nextConfig as unknown as object,
          },
          update: {
            content: nextConfig as unknown as object,
          },
        });
        return NextResponse.json({ ok: true, config: nextConfig });
      }

      if (body.action === "test") {
        const cfg = body.config
          ? mergeGoogleDriveSyncConfig(body.config)
          : await loadDriveConfig();
        if (!cfg.webAppUrl) {
          return NextResponse.json(
            { ok: false, error: "URL Web App Google Apps Script belum diisi." },
            { status: 400 }
          );
        }
        const pingRes = await callAppsScriptBridge(cfg.webAppUrl, {
          action: "ping",
          secret: cfg.secretToken,
          folderId: cfg.folderId,
          spreadsheetId: cfg.spreadsheetId,
        });
        return NextResponse.json({ ok: true, ...pingRes });
      }

      if (body.action === "flush-queue") {
        const cfg = await loadDriveConfig();
        if (!cfg.webAppUrl) {
          return NextResponse.json(
            { ok: false, error: "URL Web App Google Apps Script belum diisi." },
            { status: 400 }
          );
        }
        const queue = await loadPendingQueue();
        if (queue.length === 0) {
          return NextResponse.json({ ok: true, syncedCount: 0, remainingCount: 0 });
        }

        const remaining: PendingDriveSyncItem[] = [];
        let syncedCount = 0;

        for (const item of queue) {
          try {
            const buf = await readPdfBufferFromSourceUrl(item.sourceFileUrl);
            if (!buf) {
              remaining.push({
                ...item,
                lastError: "Berkas PDF sumber tidak ditemukan di penyimpanan lokal/online.",
              });
              continue;
            }
            const bridgeRes = await callAppsScriptBridge(cfg.webAppUrl, {
              action: "upload",
              secret: cfg.secretToken,
              folderId: cfg.folderId,
              spreadsheetId: cfg.spreadsheetId,
              fileName: item.fileName,
              mimeType: "application/pdf",
              fileBase64: buf.toString("base64"),
              ...item.metadata,
            });
            const driveUrl = String(bridgeRes.driveUrl || "");
            if (driveUrl && cfg.syncToBkuSendiri && item.expenseIds.length > 0) {
              await attachDriveLinkToSwakelolaBku(
                item.expenseIds,
                item.fileName,
                driveUrl,
                item.metadata.docType
              );
            }
            syncedCount += 1;
          } catch (err) {
            remaining.push({
              ...item,
              lastError: err instanceof Error ? err.message : String(err),
            });
          }
        }

        await savePendingQueue(remaining);
        return NextResponse.json({
          ok: true,
          syncedCount,
          remainingCount: remaining.length,
          queue: remaining,
        });
      }

      if (body.action === "list-sync-candidates") {
        const candidates = await listUnsyncedExistingCandidates();
        return NextResponse.json({
          ok: true,
          total: candidates.length,
          candidates,
        });
      }

      if (body.action === "sync-existing-one") {
        const cfg = await loadDriveConfig();
        if (!cfg.webAppUrl) {
          return NextResponse.json(
            { ok: false, error: "URL Web App Google Apps Script belum diisi." },
            { status: 400 }
          );
        }
        const cand = body.candidate;
        if (!cand || !cand.expenseId || !cand.fileUrl || !cand.fileName) {
          return NextResponse.json(
            { ok: false, error: "Data berkas bukti tidak lengkap." },
            { status: 400 }
          );
        }
        const buf = await readPdfBufferFromSourceUrl(cand.fileUrl);
        if (!buf) {
          return NextResponse.json(
            { ok: false, error: `Berkas "${cand.fileName}" tidak dapat dibaca dari penyimpanan.` },
            { status: 404 }
          );
        }
        const bridgeRes = await callAppsScriptBridge(cfg.webAppUrl, {
          action: "upload",
          secret: cfg.secretToken,
          folderId: cfg.folderId,
          spreadsheetId: cfg.spreadsheetId,
          fileName: cand.fileName,
          mimeType: getMimeTypeForFilename(cand.fileName),
          fileBase64: buf.toString("base64"),
          rabCode: cand.rabCode,
          tanggal: cand.tanggal,
          uraian: cand.uraian,
          penerima: cand.penerima,
          nominal: cand.nominal,
          noKwitansi: cand.noKwitansi || "",
        });
        const driveUrl = String(bridgeRes.driveUrl || "");
        if (driveUrl && cfg.syncToBkuSendiri) {
          await attachDriveLinkToSwakelolaBku(
            [cand.expenseId],
            cand.fileName,
            driveUrl,
            cand.docType
          );
        }
        return NextResponse.json({
          ok: true,
          driveUrl,
          subfolder: bridgeRes.subfolder,
          sheetMatched: Boolean(bridgeRes.sheetMatched),
          sheetName: bridgeRes.sheetName,
          sheetRow: bridgeRes.sheetRow,
          sheetColumn: bridgeRes.sheetColumn,
        });
      }

      return NextResponse.json({ ok: false, error: "Action tidak valid." }, { status: 400 });
    }

    // Multipart FormData Upload: direct sync when user clicks "Bukti"
    const cfg = await loadDriveConfig();
    if (!cfg.enabled || !cfg.webAppUrl) {
      return NextResponse.json({ ok: true, skipped: true });
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const fileName = String(formData.get("fileName") || file?.name || "Bukti_SNT.pdf").trim();
    const sourceFileUrl = String(formData.get("sourceFileUrl") || "").trim();
    const rawExpenseIds = String(formData.get("expenseIds") || "[]");
    const rawMetadata = String(formData.get("metadata") || "{}");

    let expenseIds: string[] = [];
    let metadata: DriveSyncMetadata = {};
    try {
      const parsedIds = JSON.parse(rawExpenseIds);
      if (Array.isArray(parsedIds)) expenseIds = parsedIds.map(String).filter(Boolean);
    } catch {
      expenseIds = [];
    }
    try {
      const parsedMeta = JSON.parse(rawMetadata);
      if (parsedMeta && typeof parsedMeta === "object") metadata = parsedMeta as DriveSyncMetadata;
    } catch {
      metadata = {};
    }

    if (!file) {
      return NextResponse.json({ ok: false, error: "File PDF tidak ditemukan." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    try {
      const bridgeRes = await callAppsScriptBridge(cfg.webAppUrl, {
        action: "upload",
        secret: cfg.secretToken,
        folderId: cfg.folderId,
        spreadsheetId: cfg.spreadsheetId,
        fileName,
        mimeType: file.type || "application/pdf",
        fileBase64: buffer.toString("base64"),
        ...metadata,
      });

      const driveUrl = String(bridgeRes.driveUrl || "");
      if (driveUrl && cfg.syncToBkuSendiri && expenseIds.length > 0) {
        await attachDriveLinkToSwakelolaBku(expenseIds, fileName, driveUrl, metadata.docType);
      }

      return NextResponse.json({
        ok: true,
        driveUrl,
        subfolder: bridgeRes.subfolder,
        sheetMatched: Boolean(bridgeRes.sheetMatched),
        sheetName: bridgeRes.sheetName,
        sheetRow: bridgeRes.sheetRow,
        sheetColumn: bridgeRes.sheetColumn,
      });
    } catch (bridgeErr) {
      // Offline / network failure: enqueue for 1-click flush when back online
      const errMsg = bridgeErr instanceof Error ? bridgeErr.message : String(bridgeErr);
      if (sourceFileUrl) {
        const currentQueue = await loadPendingQueue();
        const deduped = currentQueue.filter(
          (q) => !(q.fileName === fileName && q.sourceFileUrl === sourceFileUrl)
        );
        deduped.push({
          id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          createdAt: new Date().toISOString(),
          fileName,
          sourceFileUrl,
          expenseIds,
          metadata,
          lastError: errMsg,
        });
        await savePendingQueue(deduped);
        return NextResponse.json({
          ok: true,
          queued: true,
          queueCount: deduped.length,
          error: errMsg,
        });
      }
      return NextResponse.json({ ok: false, error: errMsg }, { status: 502 });
    }
  } catch (error) {
    console.error("POST /api/google-drive-sync error:", error);
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Gagal sinkron Google Drive." },
      { status: 500 }
    );
  }
}
