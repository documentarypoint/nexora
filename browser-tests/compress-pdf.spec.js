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

async function makeLargeImagePdf(page) {
  return page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 520;
    canvas.height = 720;
    const context = canvas.getContext("2d");
    const image = context.createImageData(canvas.width, canvas.height);
    let seed = 123456789;
    for (let i = 0; i < image.data.length; i += 4) {
      seed = (1664525 * seed + 1013904223) >>> 0;
      image.data[i] = seed & 255;
      image.data[i + 1] = (seed >>> 8) & 255;
      image.data[i + 2] = (seed >>> 16) & 255;
      image.data[i + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    const jpeg = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.98));
    const pdf = await PDFLib.PDFDocument.create();
    const bytes = new Uint8Array(await jpeg.arrayBuffer());
    const embedded = await pdf.embedJpg(bytes);
    for (let i = 0; i < 4; i++) {
      const sheet = pdf.addPage([420, 560]);
      sheet.drawImage(embedded, { x: 0, y: 0, width: 420, height: 560 });
    }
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
      const result = page.locator("#compressPDFResult");
      await expect(result).toContainText("Original Size:");
      await expect(result).toContainText("Compressed Size:");
      const keptOriginal = await result.getAttribute("data-kept-original") === "true";
      if (keptOriginal) {
        await expect(result.locator("h4")).toHaveText("Original PDF Kept");
        await expect(result).toContainText("Saved 0% (Original Kept)");
        await expect(result).not.toContainText("text will no longer be selectable or searchable");
      } else {
        await expect(result.locator("h4")).toHaveText("Compression Complete!");
        if (mode !== "lossless") {
          await expect(result).toContainText("text will no longer be selectable or searchable");
        }
      }
      if (mode === "target") {
        await expect(result).toHaveAttribute("data-target-met", /true|false/);
        await expect(result).toContainText(/Target achieved:|Target already met:|Minimum readable size reached:/);
      }

      const outputBytes = await readFile(await download.path());
      if (keptOriginal) {
        expect(outputBytes.length).toBe(source.length);
        expect(outputBytes.equals(Buffer.from(source))).toBe(true);
      }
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
      } else if (!keptOriginal) {
        await expect(page.locator("#compressPDFResult")).toContainText("text will no longer be selectable or searchable");
      }
    });
  }

  test("target mode stops at the readability floor when 50 KB is not feasible", async ({ page }) => {
    const source = await makeLargeImagePdf(page);
    await page.locator("#compressPDFInput").setInputFiles({
      name: "large-compression-fixture.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(source)
    });
    await page.locator("#compressionLevel").selectOption("target");
    await page.locator("#targetFileSize").selectOption("51200");
    await page.locator("#compressPDFButton").click();
    await expect(page.locator("#compressPDFResult a[download]")).toBeVisible({ timeout: 60000 });
    await expect(page.locator("#compressPDFResult")).toContainText(/Minimum readable size reached:|target could not be reached within the configured readability limit/, { timeout: 60000 });
  });

  test("target mode retains the exact original bytes when generated output is larger", async ({ page }) => {
    const source = await makeLargeImagePdf(page);
    const original = Buffer.from(source);
    expect(original.length).toBeGreaterThan(51200);

    await page.locator("#compressPDFInput").setInputFiles({
      name: "larger-output-fixture.pdf",
      mimeType: "application/pdf",
      buffer: original
    });
    await page.locator("#compressionLevel").selectOption("target");
    await page.locator("#targetFileSize").selectOption("51200");
    await page.locator("#compressPDFButton").click();

    const result = page.locator("#compressPDFResult");
    const downloadLink = result.locator("a[download]");
    await expect(downloadLink).toBeVisible({ timeout: 60000 });
    await expect(result).toHaveAttribute("data-kept-original", "true");
    await expect(result).toHaveAttribute("data-target-met", "false");
    await expect(result.locator("h4")).toHaveText("Original PDF Kept");
    await expect(result).toContainText("Saved 0% (Original Kept)");
    await expect(result).toContainText(/50(?:\.0+)? KB target could not be reached within the configured readability limit\. Original PDF has been retained because the generated output was larger\./);
    await expect(result).not.toContainText("Target achieved:");

    const downloadPromise = page.waitForEvent("download");
    await downloadLink.click();
    const download = await downloadPromise;
    const output = await readFile(await download.path());
    expect(output.length).toBe(original.length);
    expect(output.equals(original)).toBe(true);
  });
});
