import { test, expect } from "@playwright/test";
import { PDFDocument, rgb } from "pdf-lib";

test("PDF thumbnails show real source pages, lazily reuse one source document and track edits and undo", async ({
  page,
}) => {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < 40; i++) {
    pdf.addPage([200, 300]).drawRectangle({
      x: 0,
      y: 0,
      width: 200,
      height: 300,
      color: i % 2 ? rgb(0, 0, 1) : rgb(1, 0, 0),
    });
  }
  const bytes = Buffer.from(await pdf.save());
  await page.addInitScript((sourceSize) => {
    const stats = { sourceLoads: 0, active: 0 };
    Reflect.set(window, "__pdfThumbnailStats", stats);
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        stats.active++;
        const post = this.postMessage.bind(this),
          terminate = this.terminate.bind(this);
        let closed = false;
        this.postMessage = (
          message,
          options?: Transferable[] | StructuredSerializeOptions,
        ) => {
          if (
            message.action === "GetDocRequest" &&
            message.data?.data?.byteLength === sourceSize
          )
            stats.sourceLoads++;
          if (Array.isArray(options)) post(message, options);
          else post(message, options);
        };
        this.terminate = () => {
          if (!closed) {
            closed = true;
            stats.active--;
          }
          terminate();
        };
      }
    };
  }, bytes.length);
  await page.goto("/tools/pdf-editor");
  await page.locator('input[type="file"][multiple]').setInputFiles({
    name: "colors.pdf",
    mimeType: "application/pdf",
    buffer: bytes,
  });
  const thumbnails = page.locator(".pdf-thumbnail");
  await expect(thumbnails).toHaveCount(40);
  await thumbnails.first().scrollIntoViewIfNeeded();
  await expect(thumbnails.first()).toHaveAttribute("data-status", "已就绪");
  const center = async (index: number) =>
    thumbnails
      .nth(index)
      .evaluate((canvas: HTMLCanvasElement) => [
        ...canvas
          .getContext("2d")!
          .getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data,
      ]);
  expect((await center(0))[0]).toBeGreaterThan(240);
  await thumbnails.last().scrollIntoViewIfNeeded();
  await expect(thumbnails.last()).toHaveAttribute("data-status", "已就绪");
  expect((await center(39))[2]).toBeGreaterThan(240);
  expect(
    await page.locator('.pdf-thumbnail[data-status="已就绪"]').count(),
  ).toBeLessThan(40);
  expect(
    await page.evaluate(
      () => Reflect.get(window, "__pdfThumbnailStats").sourceLoads,
    ),
  ).toBe(1);
  await page.locator(".page-select").last().click();
  await expect(page.locator('.page-select[aria-current="page"]')).toContainText(
    "40",
  );
  await expect(page.locator(".pdf-image-overlays")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => Reflect.get(window, "__pdfThumbnailStats").active),
    )
    .toBeLessThanOrEqual(2);
  await page.getByRole("button", { name: "添加空白页", exact: false }).click();
  const blank = thumbnails.last();
  await blank.scrollIntoViewIfNeeded();
  await expect(blank).toHaveAttribute("data-status", "已就绪");
  expect((await center(40)).slice(0, 3)).toEqual([255, 255, 255]);
  await page.getByRole("button", { name: "旋转 90°", exact: false }).click();
  await blank.scrollIntoViewIfNeeded();
  await expect(blank).toHaveAttribute("data-status", "已就绪");
  expect(
    await blank.evaluate(
      (canvas: HTMLCanvasElement) => canvas.width > canvas.height,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await blank.scrollIntoViewIfNeeded();
  await expect(blank).toHaveAttribute("data-status", "已就绪");
  expect(
    await blank.evaluate(
      (canvas: HTMLCanvasElement) => canvas.width < canvas.height,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "添加文字注释", exact: false })
    .click();
  await blank.scrollIntoViewIfNeeded();
  await expect(blank).toHaveAttribute("data-status", "已就绪");
  const before = await blank.evaluate((canvas: HTMLCanvasElement) =>
    canvas.toDataURL(),
  );
  expect(
    await blank.evaluate((canvas: HTMLCanvasElement) => {
      const data = canvas
        .getContext("2d")!
        .getImageData(0, 0, canvas.width, canvas.height).data;
      return data.some((value, i) => i % 4 !== 3 && value < 150);
    }),
  ).toBe(true);
  await page.getByLabel("注释文字").fill("NOTE");
  await blank.scrollIntoViewIfNeeded();
  await expect(blank).toHaveAttribute("data-status", "已就绪");
  expect(
    await blank.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL()),
  ).not.toBe(before);
  await page.getByRole("link", { name: "全部工具", exact: false }).click();
  await expect
    .poll(() =>
      page.evaluate(() => Reflect.get(window, "__pdfThumbnailStats").active),
    )
    .toBe(0);
});

test("mobile PDF page strip stays at the bottom, scrolls selection and preserves actual reorder/export results", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pdf = await PDFDocument.create();
  for (let i = 0; i < 8; i++) pdf.addPage([200 + i, 300]);
  await page.goto("/tools/pdf-editor");
  await page.locator('input[type="file"][multiple]').setInputFiles({
    name: "mobile.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await pdf.save()),
  });
  const strip = page.getByRole("region", { name: "页面导航" });
  await expect(strip).toBeVisible();
  const rect = (await strip.boundingBox())!;
  expect(rect.y + rect.height).toBeCloseTo(844, 0);
  expect(
    await page
      .locator(".pdf-page-list")
      .evaluate((element) => element.scrollWidth > element.clientWidth),
  ).toBe(true);
  await page.locator(".page-select").last().scrollIntoViewIfNeeded();
  await page.locator(".page-select").last().click();
  await expect(page.locator('.page-select[aria-current="page"]')).toContainText(
    "8",
  );
  await page.getByRole("button", { name: "上移第 8 页", exact: true }).click();
  await expect(page.locator('.page-select[aria-current="page"]')).toContainText(
    "7",
  );
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "下载 PDF", exact: true }).click();
  const download = await pending,
    file = await import("node:fs/promises"),
    output = await PDFDocument.load(
      await file.readFile((await download.path())!),
    );
  expect(output.getPageCount()).toBe(8);
  expect(output.getPage(6).getWidth()).toBe(207);
  expect(output.getPage(7).getWidth()).toBe(206);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
