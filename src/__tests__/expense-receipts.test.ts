import { describe, it, expect } from "vitest";
import {
  getEditableExpenseNotaUrls,
  getExpenseReceiptUrls,
  normalizeReceiptUrlList,
  parsePdfPagePreviewInfo,
  renderReceiptAttachmentPagesHtml,
  resolvePrintableReceiptUrls,
} from "../lib/expense-receipts";

describe("expense-receipts helpers", () => {
  it("normalizes and deduplicates receipt URLs while preserving order", () => {
    expect(
      normalizeReceiptUrlList([
        " https://example.com/a.jpg ",
        "",
        null,
        undefined,
        "https://example.com/b.png",
        "https://example.com/a.jpg",
      ])
    ).toEqual(["https://example.com/a.jpg", "https://example.com/b.png"]);
  });

  it("preserves legacy single receiptUrl and paymentReceiptUrl alongside receiptUrls", () => {
    expect(
      getExpenseReceiptUrls({
        receiptUrl: "https://cdn.example/old.jpg",
        receiptUrls: [],
        paymentReceiptUrl: null,
      })
    ).toEqual(["https://cdn.example/old.jpg"]);

    expect(
      getExpenseReceiptUrls({
        receiptUrl: "https://cdn.example/1.jpg",
        receiptUrls: ["https://cdn.example/1.jpg", "https://cdn.example/2.png"],
        paymentReceiptUrl: "https://cdn.example/pay.pdf",
      })
    ).toEqual([
      "https://cdn.example/1.jpg",
      "https://cdn.example/2.png",
      "https://cdn.example/pay.pdf",
    ]);

    expect(
      getEditableExpenseNotaUrls({
        receiptUrl: null,
        receiptUrls: [],
        paymentReceiptUrl: "https://cdn.example/legacy-pay.jpg",
      })
    ).toEqual(["https://cdn.example/legacy-pay.jpg"]);
  });

  it("renders separate printable attachment pages for each image and PDF", () => {
    const html = renderReceiptAttachmentPagesHtml([
      "https://cdn.example/nota-1.jpg",
      "https://cdn.example/nota-2.pdf?token=abc",
    ]);
    expect(html).toContain("Lampiran Bukti Pengeluaran (1 dari 2)");
    expect(html).toContain("Lampiran Bukti Pengeluaran (2 dari 2)");
    expect(html).toContain("<img src=\"https://cdn.example/nota-1.jpg\"");
    expect(html).toContain("Lihat PDF Bukti 2".replace("Lihat", "melihat"));
  });

  it("replaces PDF receipts with ordered JPG companion pages when printing while keeping PDFs without previews", () => {
    expect(
      parsePdfPagePreviewInfo("/api/local-files/receipts/1790632385515-iq7zibfdyv9__page-02.jpg")
    ).toEqual({
      pdfStem: "1790632385515-iq7zibfdyv9",
      pageNumber: 2,
    });

    expect(
      parsePdfPagePreviewInfo(
        "https://cdn.example/receipts/1790632385515-iq7zibfdyv9__page-01-1798626510-abc123.jpg"
      )
    ).toEqual({
      pdfStem: "1790632385515-iq7zibfdyv9",
      pageNumber: 1,
    });

    const resolved = resolvePrintableReceiptUrls([
      "/api/local-files/receipts/1790632385515-iq7zibfdyv9.pdf",
      "/api/local-files/receipts/1790632385515-iq7zibfdyv9__page-02.jpg",
      "/api/local-files/receipts/1790632385515-iq7zibfdyv9__page-01.jpg",
      "/api/local-files/receipts/hotel-photo.jpg",
      "/api/local-files/receipts/unconverted.pdf",
    ]);

    expect(resolved).toEqual([
      "/api/local-files/receipts/1790632385515-iq7zibfdyv9__page-01.jpg",
      "/api/local-files/receipts/1790632385515-iq7zibfdyv9__page-02.jpg",
      "/api/local-files/receipts/hotel-photo.jpg",
      "/api/local-files/receipts/unconverted.pdf",
    ]);

    const html = renderReceiptAttachmentPagesHtml([
      "/api/local-files/receipts/1790669205676-3y3gybf4sqp.pdf",
      "/api/local-files/receipts/1790669205676-3y3gybf4sqp__page-01.jpg",
    ]);
    expect(html).toContain('<img src="/api/local-files/receipts/1790669205676-3y3gybf4sqp__page-01.jpg"');
    expect(html).not.toContain("berformat PDF dan tidak dapat dicetak");
  });
});
