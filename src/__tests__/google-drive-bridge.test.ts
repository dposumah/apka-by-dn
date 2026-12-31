import { describe, it, expect } from "vitest";
import {
  buildGoogleAppsScriptCode,
  DEFAULT_GOOGLE_DRIVE_FOLDER_ID,
  DEFAULT_GOOGLE_SHEET_ID,
  extractGoogleIdFromUrlOrRaw,
  mergeDriveLinkIntoBkuConfig,
  mergeGoogleDriveSyncConfig,
} from "../lib/google-drive-bridge";
import { formatEvidenceSaveBanner } from "../lib/snt-pdf-evidence-upload";

describe("google-drive-bridge helpers", () => {
  it("extracts folder and spreadsheet IDs from full Google Drive/Sheets URLs or raw IDs", () => {
    expect(
      extractGoogleIdFromUrlOrRaw(
        "https://drive.google.com/drive/u/0/folders/1DHi0msLXFOIXaZxqY6Q-GX9zBkPKl0dL"
      )
    ).toBe(DEFAULT_GOOGLE_DRIVE_FOLDER_ID);

    expect(
      extractGoogleIdFromUrlOrRaw(
        "https://docs.google.com/spreadsheets/d/1SjtO6TkROeYaow3E4235QFkPXc4PWa2vLrAuLtk-FpU/edit?usp=drive_link"
      )
    ).toBe(DEFAULT_GOOGLE_SHEET_ID);

    expect(extractGoogleIdFromUrlOrRaw("rawFolderId123456")).toBe("rawFolderId123456");
  });

  it("merges drive sync config with defaults and embeds exact folder, sheet, and secret in generated Code.gs", () => {
    const cfg = mergeGoogleDriveSyncConfig({
      enabled: true,
      webAppUrl: "https://script.google.com/macros/s/AKfycb123/exec",
      secretToken: "CUSTOM-SECRET-2026",
      folderId: "https://drive.google.com/drive/u/0/folders/1DHi0msLXFOIXaZxqY6Q-GX9zBkPKl0dL",
      spreadsheetId:
        "https://docs.google.com/spreadsheets/d/1SjtO6TkROeYaow3E4235QFkPXc4PWa2vLrAuLtk-FpU/edit?usp=drive_link",
    });

    expect(cfg.folderId).toBe(DEFAULT_GOOGLE_DRIVE_FOLDER_ID);
    expect(cfg.spreadsheetId).toBe(DEFAULT_GOOGLE_SHEET_ID);

    const code = buildGoogleAppsScriptCode(cfg);
    expect(code).toContain(`var DEFAULT_SECRET = "CUSTOM-SECRET-2026";`);
    expect(code).toContain(`var DEFAULT_FOLDER_ID = "${DEFAULT_GOOGLE_DRIVE_FOLDER_ID}";`);
    expect(code).toContain(`var DEFAULT_SPREADSHEET_ID = "${DEFAULT_GOOGLE_SHEET_ID}";`);
    expect(code).toContain("DriveApp.Access.ANYONE_WITH_LINK");
    expect(code).toContain("appendRichLinkToCell");
    expect(code).toContain("detectCanonicalLocationKey");
    expect(code).toContain("bersihkanLinkSalahLokasi");
    expect(code).toContain("Log_Upload_APKA");
    expect(code).toContain("appendLogUploadRow");
    expect(code).toContain("Tersimpan di Tab Utama");
    expect(code).toContain("Lokasi Tab & Sel");
  });

  it("merges Google Drive URLs into BKU Sendiri driveLinksByRowKey without duplicates or overwriting other links", () => {
    const initial: {
      driveLinksByRowKey?: Record<
        string,
        Array<{ id: string; label: string; url: string; docType?: string }>
      >;
    } = {
      driveLinksByRowKey: {
        "exp:e1": [
          {
            id: "old-1",
            label: "Nota_Transfer.jpg",
            url: "https://drive.google.com/file/d/old1/view",
            docType: "Bukti Transfer",
          },
        ],
      },
    };

    const afterAdd = mergeDriveLinkIntoBkuConfig(initial, ["e1", "e2"], {
      label: "Honorarium_Korwil_Okt.pdf",
      url: "https://drive.google.com/file/d/newPdf1/view?usp=sharing",
      docType: "Slip Honor",
    });

    expect(afterAdd.driveLinksByRowKey?.["exp:e1"]).toHaveLength(2);
    expect(afterAdd.driveLinksByRowKey?.["exp:e2"]).toHaveLength(1);
    expect(afterAdd.driveLinksByRowKey?.["exp:e1"]?.[0].label).toBe("Nota_Transfer.jpg");
    expect(afterAdd.driveLinksByRowKey?.["exp:e1"]?.[1].url).toBe(
      "https://drive.google.com/file/d/newPdf1/view?usp=sharing"
    );

    // Re-uploading the same filename updates the URL cleanly instead of duplicating
    const afterUpdate = mergeDriveLinkIntoBkuConfig(afterAdd, ["e1"], {
      label: "Honorarium_Korwil_Okt.pdf",
      url: "https://drive.google.com/file/d/newPdf2/view?usp=sharing",
      docType: "Slip Honor",
    });
    expect(afterUpdate.driveLinksByRowKey?.["exp:e1"]).toHaveLength(2);
    expect(afterUpdate.driveLinksByRowKey?.["exp:e1"]?.[1].url).toBe(
      "https://drive.google.com/file/d/newPdf2/view?usp=sharing"
    );
  });

  it("formats clear banners for synced Drive+Sheet, offline queue, and local-only save results", () => {
    expect(
      formatEvidenceSaveBanner({
        success: true,
        fileName: "Honor_Korwil_Okt.pdf",
        driveUrl: "https://drive.google.com/file/d/abc/view",
        driveSubfolder: "A.3",
        driveSheetMatched: true,
        driveSheetName: "BKU Okt",
        driveSheetColumn: "K",
        driveSheetRow: 24,
      })
    ).toContain("BKU Okt K24");

    expect(
      formatEvidenceSaveBanner({
        success: true,
        fileName: "Honor_Korwil_Okt.pdf",
        driveQueued: true,
        driveQueueCount: 3,
      })
    ).toContain("3 antrean");
  });
});
