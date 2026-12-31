export const DEFAULT_GOOGLE_DRIVE_FOLDER_ID = "1DHi0msLXFOIXaZxqY6Q-GX9zBkPKl0dL";
export const DEFAULT_GOOGLE_SHEET_ID = "1SjtO6TkROeYaow3E4235QFkPXc4PWa2vLrAuLtk-FpU";
export const GOOGLE_DRIVE_CONFIG_TEMPLATE_CODE = "GOOGLE_DRIVE_SYNC_CONFIG";
export const GOOGLE_DRIVE_QUEUE_TEMPLATE_CODE = "GOOGLE_DRIVE_SYNC_QUEUE";

export interface GoogleDriveSyncConfig {
  enabled: boolean;
  webAppUrl: string;
  secretToken: string;
  folderId: string;
  spreadsheetId: string;
  syncToBkuSendiri: boolean;
}

export interface DriveSyncMetadata {
  rabCode?: string;
  tanggal?: string;
  uraian?: string;
  penerima?: string;
  nominal?: number;
  noKwitansi?: string;
  docType?: string;
}

export interface PendingDriveSyncItem {
  id: string;
  createdAt: string;
  fileName: string;
  sourceFileUrl: string;
  expenseIds: string[];
  metadata: DriveSyncMetadata;
  lastError?: string;
}

export function extractGoogleIdFromUrlOrRaw(raw: string | null | undefined, fallback = ""): string {
  const clean = String(raw || "").trim();
  if (!clean) return fallback;
  const folderMatch = clean.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (folderMatch) return folderMatch[1];
  const sheetMatch = clean.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,})/);
  if (sheetMatch) return sheetMatch[1];
  const fileMatch = clean.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
  if (fileMatch) return fileMatch[1];
  const idParam = clean.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (idParam) return idParam[1];
  return clean;
}

export function getDefaultGoogleDriveSyncConfig(): GoogleDriveSyncConfig {
  return {
    enabled: false,
    webAppUrl: "",
    secretToken: "APKA-SNT-W2-2026-SECRET",
    folderId: DEFAULT_GOOGLE_DRIVE_FOLDER_ID,
    spreadsheetId: DEFAULT_GOOGLE_SHEET_ID,
    syncToBkuSendiri: true,
  };
}

export function mergeGoogleDriveSyncConfig(saved: unknown): GoogleDriveSyncConfig {
  const base = getDefaultGoogleDriveSyncConfig();
  if (!saved || typeof saved !== "object") return base;
  const s = saved as Partial<GoogleDriveSyncConfig>;
  return {
    enabled: typeof s.enabled === "boolean" ? s.enabled : base.enabled,
    webAppUrl: typeof s.webAppUrl === "string" ? s.webAppUrl.trim() : base.webAppUrl,
    secretToken:
      typeof s.secretToken === "string" && s.secretToken.trim()
        ? s.secretToken.trim()
        : base.secretToken,
    folderId: extractGoogleIdFromUrlOrRaw(s.folderId, base.folderId),
    spreadsheetId: extractGoogleIdFromUrlOrRaw(s.spreadsheetId, base.spreadsheetId),
    syncToBkuSendiri:
      typeof s.syncToBkuSendiri === "boolean" ? s.syncToBkuSendiri : base.syncToBkuSendiri,
  };
}

export function mergeDriveLinkIntoBkuConfig<
  T extends {
    driveLinksByRowKey?: Record<
      string,
      Array<{ id: string; label: string; url: string; docType?: string }>
    >;
  }
>(
  swakelolaConfig: T,
  expenseIds: string[],
  link: { label: string; url: string; docType?: string }
): T {
  const cleanUrl = String(link.url || "").trim();
  const cleanLabel = String(link.label || "").trim() || "Bukti PDF (Google Drive)";
  if (!cleanUrl || !Array.isArray(expenseIds) || expenseIds.length === 0) {
    return swakelolaConfig;
  }

  const nextMap: Record<
    string,
    Array<{ id: string; label: string; url: string; docType?: string }>
  > = {
    ...(swakelolaConfig.driveLinksByRowKey || {}),
  };

  for (const rawId of expenseIds) {
    const id = String(rawId || "").trim();
    if (!id) continue;
    const rowKey = `exp:${id}`;
    const existing = Array.isArray(nextMap[rowKey]) ? [...nextMap[rowKey]] : [];
    const matchIdx = existing.findIndex(
      (item) =>
        item.url.trim() === cleanUrl ||
        item.label.trim().toLowerCase() === cleanLabel.toLowerCase()
    );
    const entry = {
      id: matchIdx >= 0 ? existing[matchIdx].id : `gdrive-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: cleanLabel,
      url: cleanUrl,
      docType: link.docType || "Bukti PDF",
    };
    if (matchIdx >= 0) {
      existing[matchIdx] = entry;
    } else {
      existing.push(entry);
    }
    nextMap[rowKey] = existing;
  }

  return {
    ...swakelolaConfig,
    driveLinksByRowKey: nextMap,
  };
}

/**
 * Menghasilkan kode Google Apps Script (Code.gs) siap tempel ke script.google.com
 * yang mengunggah PDF ke subfolder Pos RAB di Google Drive dan mengisi hyperlink
 * otomatis ke baris transaksi yang cocok pada Google Spreadsheet.
 */
export function buildGoogleAppsScriptCode(
  config?: Partial<GoogleDriveSyncConfig>
): string {
  const merged = mergeGoogleDriveSyncConfig(config);
  const safeSecret = JSON.stringify(merged.secretToken);
  const safeFolderId = JSON.stringify(merged.folderId);
  const safeSheetId = JSON.stringify(merged.spreadsheetId);

  return `// =========================================================================
// APKA SNT Wilayah 2 — Google Drive & Google Sheets Auto-Sync Bridge
// Tempel seluruh kode ini ke https://script.google.com -> Code.gs
// Deploy -> New deployment -> Web app -> Execute as: Me -> Who has access: Anyone
// =========================================================================

var DEFAULT_SECRET = ${safeSecret};
var DEFAULT_FOLDER_ID = ${safeFolderId};
var DEFAULT_SPREADSHEET_ID = ${safeSheetId};

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return jsonOut({ ok: true, service: "APKA Google Drive & Sheets Bridge" });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.tryLock(25000);
  try {
    var rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : "{}";
    var data = JSON.parse(rawBody);

    if (!data || data.secret !== DEFAULT_SECRET) {
      return jsonOut({ ok: false, error: "Token rahasia tidak cocok." });
    }

    var folderId = data.folderId || DEFAULT_FOLDER_ID;
    var spreadsheetId = data.spreadsheetId || DEFAULT_SPREADSHEET_ID;

    if (data.action === "ping") {
      var testFolder = DriveApp.getFolderById(folderId);
      var testSheet = SpreadsheetApp.openById(spreadsheetId);
      return jsonOut({
        ok: true,
        folderName: testFolder.getName(),
        spreadsheetName: testSheet.getName(),
        sheetNames: testSheet.getSheets().map(function(s) { return s.getName(); }),
      });
    }

    if (data.action === "upload") {
      if (!data.fileBase64 || !data.fileName) {
        return jsonOut({ ok: false, error: "fileBase64 dan fileName wajib diisi." });
      }

      // 1. Cari atau buat subfolder berdasarkan Kode RAB (mis. A.3, A.4, B.6a)
      var rootFolder = DriveApp.getFolderById(folderId);
      var targetFolder = rootFolder;
      var rabSubfolderName = sanitizeFolderName(data.rabCode || "");
      if (rabSubfolderName) {
        var iter = rootFolder.getFoldersByName(rabSubfolderName);
        targetFolder = iter.hasNext() ? iter.next() : rootFolder.createFolder(rabSubfolderName);
      }

      // 2. Ganti file jika nama yang sama sudah ada agar tidak duplikat
      var cleanFileName = String(data.fileName).trim();
      var existingFiles = targetFolder.getFilesByName(cleanFileName);
      while (existingFiles.hasNext()) {
        existingFiles.next().setTrashed(true);
      }

      var bytes = Utilities.base64Decode(data.fileBase64);
      var blob = Utilities.newBlob(bytes, data.mimeType || "application/pdf", cleanFileName);
      var file = targetFolder.createFile(blob);

      // 3. Setel izin baca agar tautan di Spreadsheet langsung bisa dibuka auditor/Yayasan
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      var driveUrl = "https://drive.google.com/file/d/" + file.getId() + "/view?usp=sharing";

      // 4. Isi tautan otomatis pada Google Spreadsheet
      var sheetResult = { matched: false, sheetName: "", rowNumber: 0, columnLabel: "" };
      if (spreadsheetId) {
        sheetResult = attachLinkToSpreadsheet(spreadsheetId, {
          driveUrl: driveUrl,
          fileName: cleanFileName,
          rabCode: data.rabCode || "",
          tanggal: data.tanggal || "",
          uraian: data.uraian || "",
          penerima: data.penerima || "",
          nominal: Number(data.nominal) || 0,
          noKwitansi: data.noKwitansi || "",
        });
      }

      return jsonOut({
        ok: true,
        fileId: file.getId(),
        fileName: cleanFileName,
        subfolder: rabSubfolderName || rootFolder.getName(),
        driveUrl: driveUrl,
        sheetMatched: sheetResult.matched,
        sheetName: sheetResult.sheetName,
        sheetRow: sheetResult.rowNumber,
        sheetColumn: sheetResult.columnLabel,
        logRow: sheetResult.logRow || 0,
      });
    }

    return jsonOut({ ok: false, error: "Action tidak dikenal: " + data.action });
  } catch (err) {
    return jsonOut({ ok: false, error: err && err.message ? err.message : String(err) });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

function sanitizeFolderName(raw) {
  var s = String(raw || "").trim().replace(/[\\\\/:*?"<>|]+/g, "_");
  return s.length > 40 ? s.slice(0, 40) : s;
}

function normalizeDateYmd(val) {
  if (!val) return "";
  if (Object.prototype.toString.call(val) === "[object Date]" && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), "yyyy-MM-dd");
  }
  var s = String(val).trim();
  var iso = s.match(/^(\\d{4})-(\\d{2})-(\\d{2})/);
  if (iso) return iso[1] + "-" + iso[2] + "-" + iso[3];
  var dmy = s.match(/^(\\d{1,2})[\\/\\-.](\\d{1,2})[\\/\\-.](\\d{4})/);
  if (dmy) {
    var dd = ("0" + dmy[1]).slice(-2);
    var mm = ("0" + dmy[2]).slice(-2);
    return dmy[3] + "-" + mm + "-" + dd;
  }
  var txtDate = s.match(/^(\\d{1,2})\\s+([a-zA-Z]+)\\s+(\\d{4})/);
  if (txtDate) {
    var mMap = {
      jan: "01", januari: "01", feb: "02", februari: "02", mar: "03", maret: "03",
      apr: "04", april: "04", mei: "05", may: "05", jun: "06", juni: "06",
      jul: "07", juli: "07", agu: "08", agt: "08", agustus: "08", aug: "08",
      sep: "09", sept: "09", september: "09", okt: "10", oct: "10", oktober: "10",
      nov: "11", november: "11", des: "12", dec: "12", desember: "12"
    };
    var monKey = txtDate[2].toLowerCase();
    var monNum = mMap[monKey] || mMap[monKey.slice(0, 3)];
    if (monNum) {
      return txtDate[3] + "-" + monNum + "-" + ("0" + txtDate[1]).slice(-2);
    }
  }
  return "";
}

function parseNum(val) {
  if (typeof val === "number") return Math.round(val);
  var s = String(val || "").replace(/[^0-9,-]/g, "").replace(/,/g, "");
  var n = Number(s);
  return isNaN(n) ? 0 : Math.round(n);
}

function normalizeRab(val) {
  return String(val || "").trim().toUpperCase().replace(/\\s+/g, "");
}

function extractTokens(text) {
  var stop = {
    "biaya": 1, "pembayaran": 1, "untuk": 1, "dan": 1, "yang": 1, "pada": 1,
    "bulan": 1, "tahun": 1, "wilayah": 1, "snt": 1, "pos": 1, "rab": 1,
    "dari": 1, "oleh": 1, "dengan": 1, "2026": 1, "an": 1, "a.n.": 1
  };
  var words = String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(/\\s+/);
  var out = [];
  for (var i = 0; i < words.length; i++) {
    if (words[i].length >= 3 && !stop[words[i]]) {
      out.push(words[i]);
    }
  }
  return out;
}

function colIndexToLetter(col1Based) {
  var letter = "";
  var n = col1Based;
  while (n > 0) {
    var rem = (n - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    n = Math.floor((n - 1) / 26);
  }
  return letter;
}

function detectColumnsForSheet(values) {
  var maxScan = Math.min(values.length, 18);
  var bestHeaderRow = -1;
  var bestHeaders = [];

  for (var r = 0; r < maxScan; r++) {
    var row = values[r];
    var score = 0;
    for (var c = 0; c < row.length; c++) {
      var cell = String(row[c] || "").trim().toLowerCase();
      if (!cell) continue;
      if (cell.indexOf("uraian") >= 0 || cell.indexOf("deskripsi") >= 0 || cell.indexOf("kegiatan") >= 0 || cell.indexOf("dokumen") >= 0) score += 2;
      if (cell.indexOf("tanggal") >= 0 || cell === "tgl") score += 2;
      if (cell.indexOf("link") >= 0 || cell.indexOf("bukti") >= 0 || cell.indexOf("tautan") >= 0) score += 2;
      if (cell.indexOf("kredit") >= 0 || cell.indexOf("nominal") >= 0 || cell.indexOf("jumlah") >= 0 || cell.indexOf("realisasi") >= 0) score += 1;
      if (cell.indexOf("kode") >= 0 || cell.indexOf("pos rab") >= 0) score += 1;
    }
    if (score >= 4) {
      bestHeaderRow = r;
      break;
    }
  }

  if (bestHeaderRow < 0) return null;

  var colCount = values[bestHeaderRow].length;
  for (var c2 = 0; c2 < colCount; c2++) {
    var parts = [];
    for (var rr = bestHeaderRow; rr <= Math.min(bestHeaderRow + 2, values.length - 1); rr++) {
      var v = String((values[rr] && values[rr][c2]) || "").trim().toLowerCase();
      if (v) parts.push(v);
    }
    bestHeaders.push(parts.join(" "));
  }

  var dateCol = -1;
  var descCol = -1;
  var rabCol = -1;
  var noBuktiCol = -1;
  var amountCols = [];
  var linkCols = [];

  for (var i = 0; i < bestHeaders.length; i++) {
    var h = bestHeaders[i];
    if (!h) continue;
    if (dateCol < 0 && (h.indexOf("tanggal") >= 0 || h === "tgl")) dateCol = i;
    if (noBuktiCol < 0 && (h.indexOf("no bukti") >= 0 || h.indexOf("no. bukti") >= 0 || h.indexOf("nomor bukti") >= 0 || h.indexOf("kwitansi") >= 0)) noBuktiCol = i;
    if (descCol < 0 && (h.indexOf("uraian") >= 0 || h.indexOf("deskripsi") >= 0 || h.indexOf("kegiatan") >= 0 || h.indexOf("item") >= 0)) descCol = i;
    if (rabCol < 0 && (h.indexOf("kode rab") >= 0 || h.indexOf("pos rab") >= 0 || h === "kode" || h === "pos")) rabCol = i;
    if (h.indexOf("kredit") >= 0 || h.indexOf("nominal") >= 0 || h.indexOf("jumlah") >= 0 || h.indexOf("nilai") >= 0 || h.indexOf("realisasi") >= 0) {
      amountCols.push(i);
    }
    var isNoBukti = h.indexOf("no bukti") >= 0 || h.indexOf("no. bukti") >= 0 || h.indexOf("nomor bukti") >= 0;
    if (!isNoBukti && (h.indexOf("link") >= 0 || h.indexOf("tautan") >= 0 || h.indexOf("drive") >= 0 || h.indexOf("url") >= 0 || h.indexOf("file bukti") >= 0 || h.indexOf("dokumen bukti") >= 0 || h === "bukti" || h === "dokumen")) {
      linkCols.push(i);
    }
  }

  if (linkCols.length === 0) return null;
  return {
    headerRow: bestHeaderRow,
    dateCol: dateCol,
    descCol: descCol,
    rabCol: rabCol,
    noBuktiCol: noBuktiCol,
    amountCols: amountCols,
    linkCols: linkCols,
  };
}

function appendRichLinkToCell(cell, label, url) {
  var cleanLabel = String(label || "Bukti PDF").replace(/\\.pdf$/i, "");
  var existingRich = cell.getRichTextValue();
  var existingText = existingRich ? existingRich.getText() : String(cell.getValue() || "");

  if (!existingText || !existingText.trim()) {
    var singleRich = SpreadsheetApp.newRichTextValue()
      .setText(cleanLabel)
      .setLinkUrl(url)
      .build();
    cell.setRichTextValue(singleRich);
    return;
  }

  // Jika URL atau label sudah ada di sel ini, perbarui tautannya tanpa menambah duplikat
  var existingRuns = existingRich ? existingRich.getRuns() : [];
  for (var i = 0; i < existingRuns.length; i++) {
    var runUrl = existingRuns[i].getLinkUrl();
    if (runUrl === url || existingRuns[i].getText().trim().toLowerCase() === cleanLabel.toLowerCase()) {
      var rebuilt = SpreadsheetApp.newRichTextValue().setText(existingText);
      var offset = 0;
      for (var j = 0; j < existingRuns.length; j++) {
        var rText = existingRuns[j].getText();
        var rUrl = existingRuns[j].getLinkUrl();
        if (j === i) {
          rebuilt.setLinkUrl(offset, offset + rText.length, url);
        } else if (rUrl) {
          rebuilt.setLinkUrl(offset, offset + rText.length, rUrl);
        }
        offset += rText.length;
      }
      cell.setRichTextValue(rebuilt.build());
      return;
    }
  }

  // Tambahkan tautan baru di baris baru dalam sel yang sama agar link lama tidak tertimpa
  var combinedText = existingText + "\\n" + cleanLabel;
  var builder = SpreadsheetApp.newRichTextValue().setText(combinedText);
  var pos = 0;
  for (var k = 0; k < existingRuns.length; k++) {
    var rt = existingRuns[k].getText();
    var ru = existingRuns[k].getLinkUrl();
    if (ru) {
      builder.setLinkUrl(pos, pos + rt.length, ru);
    }
    pos += rt.length;
  }
  builder.setLinkUrl(existingText.length + 1, combinedText.length, url);
  cell.setRichTextValue(builder.build());
}

function detectCanonicalLocationKey(text) {
  var s = String(text || "").toLowerCase();
  if (s.indexOf("buton tengah") >= 0 || s.indexOf("baubau") >= 0 || s.indexOf("bau-bau") >= 0) return "w2:buton_tengah";
  if (s.indexOf("tidore") >= 0 || s.indexOf("ternate") >= 0) return "w2:tidore";
  if (s.indexOf("kupang") >= 0) return "w2:kupang";
  if (s.indexOf("tanjung jabung timur") >= 0 || s.indexOf("tanjabtim") >= 0 || s.indexOf("tanjab timur") >= 0) return "w2:tanjung_jabung_timur";
  if (s.indexOf("tebo") >= 0) return "w2:tebo";
  if (s.indexOf("minahasa utara") >= 0 || s.indexOf("minut") >= 0 || s.indexOf("manado") >= 0) return "w2:minahasa_utara";

  // Deteksi lokasi wilayah lain agar baris Wilayah 2 tidak pernah salah menempel ke Wilayah 1/3
  var otherMatch = s.match(/(?:kabupaten|kab\\.|kota|otorita)\\s+([a-z]+(?:\\s+[a-z]+)?)/i);
  if (otherMatch && otherMatch[1]) {
    var cleanOther = otherMatch[1].trim().replace(/\\s+/g, "_");
    return "other:" + cleanOther;
  }
  if (s.indexOf("ikn") >= 0) return "other:ikn";
  return "";
}

function detectWilayahNumber(text) {
  var s = String(text || "").toLowerCase();
  var m = s.match(/wilayah\\s*([123])\\b/);
  return m ? m[1] : "";
}

function stripAnSuffix(text) {
  return String(text || "").replace(/\\s*(?:—|-|\\|)\\s*a\\.?n\\.?\\s+[^\\n]+$/i, "").trim();
}

function attachLinkToSpreadsheet(spreadsheetId, item) {
  var ss = SpreadsheetApp.openById(spreadsheetId);
  var sheets = ss.getSheets();
  var targetDate = normalizeDateYmd(item.tanggal);
  var targetMonth = targetDate ? targetDate.slice(0, 7) : "";
  var targetRab = normalizeRab(item.rabCode);
  var targetNominal = Math.round(Number(item.nominal) || 0);
  var targetNoBukti = String(item.noKwitansi || "").trim().toLowerCase();
  var targetLoc = detectCanonicalLocationKey((item.uraian || "") + " " + (item.fileName || ""));
  var targetWilayah = detectWilayahNumber((item.uraian || "") + " " + (item.fileName || "")) || (targetLoc.indexOf("w2:") === 0 ? "2" : "");
  // Jika lokasi SNT terdeteksi, JANGAN pakai nama fasilitator (penerima) untuk pencocokan baris
  // karena pada BKU Utama nama fasilitator Wilayah 2 bisa bergeser baris, sedangkan lokasi SNT adalah kunci akurat.
  var cleanTargetUraian = targetLoc ? stripAnSuffix(item.uraian || "") : ((item.uraian || "") + " " + (item.penerima || ""));
  var targetTokens = extractTokens(cleanTargetUraian);

  var monthHints = {
    "2026-09": ["sept", "sep"],
    "2026-10": ["okt", "oct"],
    "2026-11": ["nov"],
    "2026-12": ["des", "dec"],
  };
  var hints = monthHints[targetMonth] || [];

  var orderedSheets = sheets.slice().sort(function(a, b) {
    var an = a.getName().toLowerCase();
    var bn = b.getName().toLowerCase();
    var aHit = hints.some(function(h) { return an.indexOf(h) >= 0; }) ? 0 : 1;
    var bHit = hints.some(function(h) { return bn.indexOf(h) >= 0; }) ? 0 : 1;
    return aHit - bHit;
  });

  var bestMatch = null;

  for (var sIdx = 0; sIdx < orderedSheets.length; sIdx++) {
    var sh = orderedSheets[sIdx];
    if (sh.getName() === "Log_Upload_APKA") continue;
    var lastRow = sh.getLastRow();
    var lastCol = sh.getLastColumn();
    if (lastRow < 2 || lastCol < 2) continue;

    var values = sh.getRange(1, 1, lastRow, lastCol).getValues();
    var cols = detectColumnsForSheet(values);
    if (!cols) continue;

    for (var r = cols.headerRow + 1; r < values.length; r++) {
      var row = values[r];
      var rowDesc = cols.descCol >= 0 ? String(row[cols.descCol] || "").trim() : "";
      var rowDate = cols.dateCol >= 0 ? normalizeDateYmd(row[cols.dateCol]) : "";
      var rowRab = cols.rabCol >= 0 ? normalizeRab(row[cols.rabCol]) : "";
      var rowNoBukti = cols.noBuktiCol >= 0 ? String(row[cols.noBuktiCol] || "").trim().toLowerCase() : "";

      if (!rowDesc && !rowDate && !rowRab) continue;
      var rowDescLower = rowDesc.toLowerCase();
      if (rowDescLower.indexOf("potong pph") === 0 || rowDescLower.indexOf("setor pph") === 0) {
        continue;
      }

      // ATURAN KETAT LOKASI: jika file memiliki lokasi SNT (mis. Kab. Kupang / Kab. Buton Tengah),
      // tolak keras baris yang berbeda lokasi (mis. Bogor / Tebo / Tidore) agar tidak pernah salah baris!
      var rowLoc = detectCanonicalLocationKey(rowDesc);
      if (targetLoc) {
        if (rowLoc && rowLoc !== targetLoc) continue;
        if (!rowLoc) continue;
      } else if (rowLoc && rowLoc.indexOf("other:") === 0) {
        continue;
      }

      // ATURAN KETAT WILAYAH: jangan pernah menempelkan bukti Wilayah 2 ke baris Wilayah 1 atau Wilayah 3
      var rowWilayah = detectWilayahNumber(rowDesc);
      if (targetWilayah && rowWilayah && rowWilayah !== targetWilayah) {
        continue;
      }

      var score = 0;
      if (targetLoc && rowLoc === targetLoc) {
        score += 100;
      }
      if (targetNoBukti && rowNoBukti && rowNoBukti === targetNoBukti) {
        score += 70;
      }
      if (targetDate && rowDate && rowDate === targetDate) {
        score += 40;
      }
      if (targetRab) {
        if (rowRab === targetRab) {
          score += 30;
        } else if (rowDesc.toUpperCase().indexOf("(" + targetRab + ")") >= 0 || rowDesc.toUpperCase().indexOf(targetRab) >= 0) {
          score += 22;
        }
      }
      if (targetNominal > 0 && cols.amountCols.length > 0) {
        for (var a = 0; a < cols.amountCols.length; a++) {
          var cellAmt = parseNum(row[cols.amountCols[a]]);
          if (cellAmt > 0 && Math.abs(cellAmt - targetNominal) <= 5) {
            score += 30;
            break;
          }
        }
      }
      if (targetTokens.length > 0 && rowDesc) {
        var rowCompareText = (targetLoc ? stripAnSuffix(rowDesc) : rowDesc).toLowerCase();
        var hits = 0;
        for (var t = 0; t < targetTokens.length; t++) {
          if (rowCompareText.indexOf(targetTokens[t]) >= 0) hits += 1;
        }
        score += Math.min(35, Math.round((hits / targetTokens.length) * 35));
      }

      var minThreshold = targetLoc ? 140 : 50;
      if (score >= minThreshold && (!bestMatch || score > bestMatch.score)) {
        bestMatch = {
          sheet: sh,
          row1Based: r + 1,
          cols: cols,
          score: score,
        };
      }
    }
  }

  function appendLogUploadRow(statusLabel, targetRef) {
    var logSheet = ss.getSheetByName("Log_Upload_APKA");
    if (!logSheet) {
      logSheet = ss.insertSheet("Log_Upload_APKA");
      logSheet.appendRow([
        "Waktu Upload",
        "Tanggal Transaksi",
        "Kode RAB",
        "Uraian",
        "Penerima",
        "Nominal",
        "Nama File",
        "Link Google Drive",
        "Status Sheet",
        "Lokasi Tab & Sel",
      ]);
    } else if (logSheet.getLastColumn() < 10) {
      logSheet.getRange(1, 9, 1, 2).setValues([["Status Sheet", "Lokasi Tab & Sel"]]);
    }
    var nextRow = logSheet.getLastRow() + 1;
    logSheet.getRange(nextRow, 1, 1, 7).setValues([[
      new Date(),
      item.tanggal || "",
      item.rabCode || "",
      item.uraian || "",
      item.penerima || "",
      item.nominal || 0,
      item.fileName || "",
    ]]);
    appendRichLinkToCell(logSheet.getRange(nextRow, 8), item.fileName, item.driveUrl);
    logSheet.getRange(nextRow, 9, 1, 2).setValues([[
      statusLabel,
      targetRef || ("Log_Upload_APKA!H" + nextRow),
    ]]);
    return nextRow;
  }

  if (bestMatch) {
    var linkCols = bestMatch.cols.linkCols;
    var chosenColIdx = linkCols[linkCols.length - 1];
    // Prioritas 1: kolom link yang sudah berisi tautan file ini (update idempoten)
    // Prioritas 2: kolom link kosong pertama pada baris ini
    var emptyColIdx = -1;
    var existingColIdx = -1;
    for (var lc = 0; lc < linkCols.length; lc++) {
      var col0 = linkCols[lc];
      var cellVal = bestMatch.sheet.getRange(bestMatch.row1Based, col0 + 1);
      var txt = String(cellVal.getValue() || "").trim();
      var rich = cellVal.getRichTextValue();
      var hasUrl = rich && rich.getRuns().some(function(run) { return run.getLinkUrl() === item.driveUrl; });
      if (hasUrl || txt.toLowerCase().indexOf(item.fileName.replace(/\\.pdf$/i, "").toLowerCase()) >= 0) {
        existingColIdx = col0;
        break;
      }
      if (!txt && emptyColIdx < 0) {
        emptyColIdx = col0;
      }
    }
    if (existingColIdx >= 0) chosenColIdx = existingColIdx;
    else if (emptyColIdx >= 0) chosenColIdx = emptyColIdx;

    var targetCell = bestMatch.sheet.getRange(bestMatch.row1Based, chosenColIdx + 1);
    appendRichLinkToCell(targetCell, item.fileName, item.driveUrl);

    var matchedColLetter = colIndexToLetter(chosenColIdx + 1);
    var matchedRef = bestMatch.sheet.getName() + "!" + matchedColLetter + bestMatch.row1Based;
    // Selalu catat juga ke Log_Upload_APKA agar setiap file berhasil masuk Drive & Sheet terekam di satu log
    var matchedLogRow = appendLogUploadRow("Tersimpan di Tab Utama", matchedRef);

    return {
      matched: true,
      sheetName: bestMatch.sheet.getName(),
      rowNumber: bestMatch.row1Based,
      columnLabel: matchedColLetter,
      logRow: matchedLogRow,
    };
  }

  // Tetap catat di tab Log_Upload_APKA jika baris belum cocok di tab utama
  var fallbackLogRow = appendLogUploadRow("Hanya di Log_Upload_APKA", "");

  return {
    matched: false,
    sheetName: "Log_Upload_APKA",
    rowNumber: fallbackLogRow,
    columnLabel: "H",
    logRow: fallbackLogRow,
  };
}

/**
 * Fungsi bantu sekali klik (jalankan dari menu Run di editor Apps Script):
 * Membersihkan tautan yang sebelumnya salah menempel ke lokasi lain (mis. Buton Tengah menempel di Bogor)
 * tanpa menghapus link asli milik baris tersebut.
 */
function bersihkanLinkSalahLokasi() {
  var ss = SpreadsheetApp.openById(DEFAULT_SPREADSHEET_ID);
  var sheets = ss.getSheets();
  var cleanedCells = 0;

  for (var s = 0; s < sheets.length; s++) {
    var sh = sheets[s];
    if (sh.getName() === "Log_Upload_APKA") continue;
    var lastRow = sh.getLastRow();
    var lastCol = sh.getLastColumn();
    if (lastRow < 2 || lastCol < 2) continue;
    var values = sh.getRange(1, 1, lastRow, lastCol).getValues();
    var cols = detectColumnsForSheet(values);
    if (!cols || cols.descCol < 0) continue;

    for (var r = cols.headerRow + 1; r < values.length; r++) {
      var rowDesc = String(values[r][cols.descCol] || "").trim();
      var rowLoc = detectCanonicalLocationKey(rowDesc);
      if (!rowLoc) continue;

      for (var lc = 0; lc < cols.linkCols.length; lc++) {
        var cell = sh.getRange(r + 1, cols.linkCols[lc] + 1);
        var rich = cell.getRichTextValue();
        if (!rich) continue;
        var fullText = rich.getText();
        if (!fullText || !fullText.trim()) continue;

        var lines = fullText.split("\\n");
        var runs = rich.getRuns();
        var keptEntries = [];
        var offset = 0;
        var removedAny = false;

        for (var li = 0; li < lines.length; li++) {
          var lineText = lines[li];
          var lineStart = offset;
          var lineEnd = offset + lineText.length;
          offset = lineEnd + 1;

          var lineUrl = null;
          var runOffset = 0;
          for (var ri = 0; ri < runs.length; ri++) {
            var rt = runs[ri].getText();
            var rEnd = runOffset + rt.length;
            if (rEnd > lineStart && runOffset < lineEnd && runs[ri].getLinkUrl()) {
              lineUrl = runs[ri].getLinkUrl();
              break;
            }
            runOffset = rEnd;
          }

          var lineLoc = detectCanonicalLocationKey(lineText);
          if (lineLoc && lineLoc !== rowLoc) {
            removedAny = true;
            continue;
          }
          keptEntries.push({ text: lineText, url: lineUrl });
        }

        if (removedAny) {
          cleanedCells += 1;
          if (keptEntries.length === 0) {
            cell.clearContent();
          } else {
            var newText = keptEntries.map(function(e) { return e.text; }).join("\\n");
            var builder = SpreadsheetApp.newRichTextValue().setText(newText);
            var pos = 0;
            for (var ki = 0; ki < keptEntries.length; ki++) {
              var len = keptEntries[ki].text.length;
              if (keptEntries[ki].url && len > 0) {
                builder.setLinkUrl(pos, pos + len, keptEntries[ki].url);
              }
              pos += len + 1;
            }
            cell.setRichTextValue(builder.build());
          }
        }
      }
    }
  }
  Logger.log("Selesai membersihkan " + cleanedCells + " sel yang salah lokasi.");
}
`;
}
