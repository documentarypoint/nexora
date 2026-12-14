import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function makePdf(page, pageSizes) {
  return page.evaluate(async (sizes) => {
    const pdf = await PDFLib.PDFDocument.create();
    for (const [width, height] of sizes) {
      const sheet = pdf.addPage([width, height]);
      sheet.drawText(`Page ${pdf.getPageCount()}`, { x: 24, y: height - 40, size: 18 });
    }
    return Array.from(await pdf.save());
  }, pageSizes);
}

test.describe("Merge PDF", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.waitForFunction(() => Boolean(window.PDFLib && window.pdfjsLib));
    await page.getByRole("button", { name: "Open Merge PDF" }).click();
    await expect(page.locator("#toolWorkspace")).toBeVisible();
  });

  test("requires at least two selected PDFs", async ({ page }) => {
    const first = await makePdf(page, [[300, 400]]);
    await page.locator("#pdfInput").setInputFiles([
      { name: "first.pdf", mimeType: "application/pdf", buffer: Buffer.from(first) }
    ]);

    await expect(page.locator(".pm-merge-file-card")).toHaveCount(1);

    page.once("dialog", async dialog => {
      expect(dialog.message()).toContain("at least 2 PDF files");
      await dialog.accept();
    });
    await page.locator("#toolWorkspace").getByRole("button", { name: /Merge PDF/ }).click();
  });

  test("merges files in selected order and preserves page dimensions", async ({ page }) => {
    const first = await makePdf(page, [[300, 400], [420, 560]]);
    const second = await makePdf(page, [[500, 700]]);

    await page.locator("#pdfInput").setInputFiles([
      { name: "first.pdf", mimeType: "application/pdf", buffer: Buffer.from(first) },
      { name: "second.pdf", mimeType: "application/pdf", buffer: Buffer.from(second) }
    ]);

    await expect(page.locator(".pm-merge-file-card")).toHaveCount(2);

    const downloadPromise = page.waitForEvent("download");
    await page.locator("#toolWorkspace").getByRole("button", { name: /Merge PDF/ }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("nexora_Merged.pdf");

    const outputPath = await download.path();
    const outputBytes = await readFile(outputPath);
    const result = await page.evaluate(async bytes => {
      const pdf = await PDFLib.PDFDocument.load(new Uint8Array(bytes));
      return pdf.getPages().map(page => {
        const box = page.getMediaBox();
        return { width: box.width, height: box.height };
      });
    }, Array.from(outputBytes));

    expect(result).toEqual([
      { width: 300, height: 400 },
      { width: 420, height: 560 },
      { width: 500, height: 700 }
    ]);
  });

  test("rejects a non-PDF file instead of adding it to the merge list", async ({ page }) => {
    page.once("dialog", async dialog => {
      expect(dialog.message()).toContain("valid PDF files");
      await dialog.accept();
    });

    await page.locator("#pdfInput").setInputFiles([
      { name: "not-a-pdf.txt", mimeType: "text/plain", buffer: Buffer.from("not a PDF") }
    ]);

    await expect(page.locator(".pm-merge-file-card")).toHaveCount(0);
  });
});
