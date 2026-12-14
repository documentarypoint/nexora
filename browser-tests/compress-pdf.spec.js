import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

async function makePdf(page) {
  return page.evaluate(async () => {
    const pdf = await PDFLib.PDFDocument.create();
    const sheet = pdf.addPage([420, 560]);
    sheet.drawText("Papriva compression regression fixture", {
      x: 32,
      y: 500,
      size: 18
    });
    return Array.from(await pdf.save());
  });
}

test.describe("Compress PDF", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.waitForFunction(() => Boolean(window.PDFLib && window.pdfjsLib));
    await page.locator("#compress-pdf h3").click();
    await expect(page.locator("#toolWorkspace")).toBeVisible();
  });

  for (const mode of ["basic", "recommended", "high", "target"]) {
    test(`${mode} mode completes, renders results, and downloads a valid PDF`, async ({ page }) => {
      const source = await makePdf(page);

      await page.locator("#compressPDFInput").setInputFiles({
        name: "compression-fixture.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from(source)
      });

      await expect(page.locator("#compressPDFInfo")).toContainText("compression-fixture.pdf");
      await page.locator("#compressionLevel").selectOption(mode);

      if (mode === "target") {
        await expect(page.locator("#targetSizeControls")).toBeVisible();
        await page.locator("#targetFileSize").selectOption("102400");
      }

      await page.locator("#compressPDFButton").click();
      const downloadLink = page.locator("#compressPDFResult a[download]");
      await expect(downloadLink).toBeVisible();

      const downloadPromise = page.waitForEvent("download");
      await downloadLink.click();
      const download = await downloadPromise;

      expect(download.suggestedFilename()).toBe("papriva_Compressed.pdf");
      await expect(page.locator("#compressPDFResult h4")).toHaveText("Compression Complete!");
      await expect(page.locator("#compressPDFResult")).toContainText("Original Size:");
      await expect(page.locator("#compressPDFResult")).toContainText("Compressed Size:");
      if (mode === "target") {
        await expect(page.locator("#compressPDFResult")).toContainText(/Target (achieved|not reached):/);
      }

      const outputBytes = await readFile(await download.path());
      const pageCount = await page.evaluate(async bytes => {
        const output = await PDFLib.PDFDocument.load(new Uint8Array(bytes));
        return output.getPageCount();
      }, Array.from(outputBytes));

      expect(pageCount).toBe(1);
    });
  }
});
