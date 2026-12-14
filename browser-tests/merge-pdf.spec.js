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
    await page.locator("#merge-pdf h3").click();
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
    expect(download.suggestedFilename()).toBe("papriva_Merged.pdf");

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

  test("merges only retained pages and preserves per-page rotation", async ({ page }) => {
    const first = await makePdf(page, [[300, 400], [420, 560], [600, 800]]);
    const second = await makePdf(page, [[500, 700]]);

    await page.locator("#pdfInput").setInputFiles([
      { name: "pages.pdf", mimeType: "application/pdf", buffer: Buffer.from(first) },
      { name: "appendix.pdf", mimeType: "application/pdf", buffer: Buffer.from(second) }
    ]);

    await expect(page.locator("#mergePagePreviews .pm-merge-page-card")).toHaveCount(4);

    const pageTwo = page.locator("#mergePagePreviews .pm-merge-page-card").filter({ hasText: "Page 2" }).first();
    await pageTwo.getByRole("button", { name: "Delete page 2" }).click();
    await pageTwo.getByRole("button", { name: "Delete", exact: true }).click();

    await expect(page.locator("#mergePagePreviews .pm-merge-page-card")).toHaveCount(3);
    const pageThree = page.locator("#mergePagePreviews .pm-merge-page-card").filter({ hasText: "Page 3" }).first();
    await pageThree.getByRole("button", { name: "Rotate page 3 right" }).click();
    await expect(pageThree.locator(".pm-merge-rotation-badge")).toHaveText("90°");

    const downloadPromise = page.waitForEvent("download");
    await page.locator("#toolWorkspace").getByRole("button", { name: /Merge PDF/ }).click();
    const download = await downloadPromise;
    const outputBytes = await readFile(await download.path());
    const result = await page.evaluate(async bytes => {
      const pdf = await PDFLib.PDFDocument.load(new Uint8Array(bytes));
      return pdf.getPages().map(page => {
        const box = page.getMediaBox();
        return { width: box.width, height: box.height, rotation: page.getRotation().angle };
      });
    }, Array.from(outputBytes));

    expect(result).toEqual([
      { width: 300, height: 400, rotation: 0 },
      { width: 600, height: 800, rotation: 90 },
      { width: 500, height: 700, rotation: 0 }
    ]);
  });

  test("shows a readable error when a selected PDF is corrupt", async ({ page }) => {
    const valid = await makePdf(page, [[300, 400]]);
    await page.locator("#pdfInput").setInputFiles([
      { name: "valid.pdf", mimeType: "application/pdf", buffer: Buffer.from(valid) },
      { name: "corrupt.pdf", mimeType: "application/pdf", buffer: Buffer.from("not a real PDF document") }
    ]);

    await expect(page.locator(".pm-merge-file-card")).toHaveCount(2);
    const dialogPromise = page.waitForEvent("dialog");
    const clickPromise = page.locator("#toolWorkspace").getByRole("button", { name: /Merge PDF/ }).click();
    const dialog = await dialogPromise;
    expect(dialog.message()).toContain("Unable to merge these PDFs");
    await dialog.accept();
    await clickPromise;
  });


  test("reorders individual pages before merging", async ({ page }) => {
    const first = await makePdf(page, [[300, 400], [420, 560], [600, 800]]);
    const second = await makePdf(page, [[500, 700]]);

    await page.locator("#pdfInput").setInputFiles([
      { name: "ordered.pdf", mimeType: "application/pdf", buffer: Buffer.from(first) },
      { name: "last.pdf", mimeType: "application/pdf", buffer: Buffer.from(second) }
    ]);
    await expect(page.locator("#mergePagePreviews .pm-merge-page-card")).toHaveCount(4);

    const pageOne = page.locator("#mergePagePreviews .pm-merge-page-card").filter({ hasText: "Page 1" }).first();
    const pageThree = page.locator("#mergePagePreviews .pm-merge-page-card").filter({ hasText: "Page 3" }).first();
    await pageThree.dragTo(pageOne);

    await expect(page.locator("#mergePagePreviews .pm-merge-page-card").first()).toContainText("Page 3");

    const downloadPromise = page.waitForEvent("download");
    await page.locator("#toolWorkspace").getByRole("button", { name: /Merge PDF/ }).click();
    const download = await downloadPromise;
    const outputBytes = await readFile(await download.path());
    const result = await page.evaluate(async bytes => {
      const pdf = await PDFLib.PDFDocument.load(new Uint8Array(bytes));
      return pdf.getPages().map(page => {
        const box = page.getMediaBox();
        return { width: box.width, height: box.height };
      });
    }, Array.from(outputBytes));

    expect(result).toEqual([
      { width: 600, height: 800 },
      { width: 300, height: 400 },
      { width: 420, height: 560 },
      { width: 500, height: 700 }
    ]);
  });


  test("explains when a real password-protected PDF cannot be merged", async ({ page }) => {
    const first = await makePdf(page, [[300, 400]]);
    const second = await makePdf(page, [[500, 700]]);
    const encrypted = await page.evaluate(async bytes => {
      const baseURL = "https://cdn.jsdelivr.net/npm/@jspawn/qpdf-wasm@0.0.2/";
      const qpdfPackage = await import(baseURL + "qpdf.mjs");
      const qpdfModule = await qpdfPackage.default({
        locateFile: path => baseURL + path,
        noInitialRun: true,
        print: () => {},
        printErr: () => {}
      });
      qpdfModule.FS.writeFile("/source.pdf", new Uint8Array(bytes));
      const exitCode = qpdfModule.callMain([
        "--encrypt", "test-password", "owner-password", "256", "--",
        "/source.pdf", "/locked.pdf"
      ]);
      if (typeof exitCode === "number" && exitCode !== 0) {
        throw new Error("Could not create the encrypted PDF fixture.");
      }
      const output = Array.from(qpdfModule.FS.readFile("/locked.pdf"));
      qpdfModule.FS.unlink("/source.pdf");
      qpdfModule.FS.unlink("/locked.pdf");
      return output;
    }, second);

    await page.locator("#pdfInput").setInputFiles([
      { name: "readable.pdf", mimeType: "application/pdf", buffer: Buffer.from(first) },
      { name: "locked.pdf", mimeType: "application/pdf", buffer: Buffer.from(encrypted) }
    ]);
    await expect(page.locator(".pm-merge-file-card")).toHaveCount(2);

    const dialogPromise = page.waitForEvent("dialog");
    const clickPromise = page.locator("#toolWorkspace").getByRole("button", { name: /Merge PDF/ }).click();
    const dialog = await dialogPromise;
    expect(dialog.message()).toContain("password-protected");
    await dialog.accept();
    await clickPromise;
  });

});
