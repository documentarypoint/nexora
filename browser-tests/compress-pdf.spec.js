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

  for (const mode of ["lossless", "balanced", "maximum", "target"]) {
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
        await page.locator("#targetFileSize").selectOption("51200");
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
        await expect(page.locator("#compressPDFResult")).toContainText(/Target achieved:|Minimum readable size reached:/);
      }

      const outputBytes = await readFile(await download.path());
      const outputInfo = await page.evaluate(async bytes => {
        const data = new Uint8Array(bytes);
        const output = await PDFLib.PDFDocument.load(data);
        const outputPage = output.getPage(0);
        const size = outputPage.getSize();
        const pdf = await pdfjsLib.getDocument({ data }).promise;
        const page = await pdf.getPage(1);
        const textContent = await page.getTextContent();
        const text = textContent.items.map(item => item.str).join(" ");
        await pdf.destroy();
        return {
          pageCount: output.getPageCount(),
          width: size.width,
          height: size.height,
          rotation: outputPage.getRotation().angle,
          text
        };
      }, Array.from(outputBytes));

      expect(outputInfo.pageCount).toBe(1);
      expect(outputInfo.width).toBeCloseTo(420, 1);
      expect(outputInfo.height).toBeCloseTo(560, 1);
      if (mode === "lossless") {
        expect(outputInfo.text).toContain("Papriva compression regression fixture");
      } else {
        await expect(page.locator("#compressPDFResult")).toContainText("text will no longer be selectable or searchable");
      }
    });
  }
});
