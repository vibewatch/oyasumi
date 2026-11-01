import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { initializeCanvas, readPsd } from "ag-psd";
import { strFromU8, unzipSync } from "fflate";
import * as UPNG from "upng-js";
import { decodeProject } from "../../src/lib/share";
import { PDFDocument } from "pdf-lib";

async function bytesFor(page: Page, name: string) {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name, exact: true }).click();
  const file = await pending;
  expect(await file.failure()).toBeNull();
  return readFile((await file.path())!);
}

test("Chinese Markdown renders safe Mermaid diagrams, highlighted code and soft breaks", async ({
  page,
}) => {
  await page.goto("/tools/md-viewer");
  await page
    .getByRole("textbox", { name: "Markdown 源码" })
    .fill(
      "# 中文笔记\n\n```mermaid\nflowchart LR\n A[创意] --> B[预览]\n```\n\n```javascript\nconst title = '你好';\nconsole.log(title);\n```",
    );
  await expect(
    page.frameLocator('iframe[title="Mermaid 图表"]').locator("svg"),
  ).toBeVisible();
  await expect(page.locator(".hljs-keyword").first()).toHaveText("const");
  await expect(page.locator(".code-copy")).toHaveCount(2);
  expect(await page.locator("html").getAttribute("lang")).toBe("zh-CN");
  await page
    .getByRole("textbox", { name: "Markdown 源码" })
    .fill("```mermaid\nflowchart LR\n A[<script>alert(1)</script>] --> B\n```");
  await expect(page.locator(".code-block").getByRole("alert")).toContainText(
    "不允许 HTML",
  );
  await expect(page.locator(".markdown-rendered script")).toHaveCount(0);
});

test("effects export independent transparent PSD and ZIP layers", async ({
  page,
}) => {
  await page.goto("/tools/koukasen");
  await page.getByRole("button", { name: /添加图层/ }).click();
  await page.getByLabel("效果类型").selectOption("Hearts");
  const bytes = await bytesFor(page, "PSD");
  initializeCanvas(
    () => {
      throw new Error("Unexpected canvas allocation");
    },
    (width, height) => ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
      colorSpace: "srgb",
    }),
  );
  const psd = readPsd(bytes, {
    useImageData: true,
    skipThumbnail: true,
    totalMemoryLimit: 100_000_000,
  });
  expect(psd.children).toHaveLength(2);
  expect(psd.children![1].name).toContain("爱心");
  const first = psd.children![0].imageData!,
    second = psd.children![1].imageData!;
  expect(first.data.some((value, i) => i % 4 === 3 && value === 0)).toBe(true);
  expect(Buffer.from(first.data).equals(Buffer.from(second.data))).toBe(false);
  const files = unzipSync(await bytesFor(page, "图层 ZIP"));
  const names = Object.keys(files);
  expect(names).toHaveLength(6);
  expect(names).toContain("合成.png");
  expect(
    names.some((name) => name.includes("爱心") && name.endsWith(".svg")),
  ).toBe(true);
});

test("thumbnail projects retain the selected design and split four real PSD layers", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/tools/thumbgacha");
  await page.getByLabel("标题", { exact: true }).fill("中文封面");
  await page
    .getByLabel("尺寸规格", { exact: true })
    .selectOption("Steam capsule");
  await page.getByRole("button", { name: "选择封面 4", exact: true }).click();
  const before = await page
    .getByRole("img", { name: "选中的封面设计" })
    .innerHTML();
  const project = JSON.parse((await bytesFor(page, "保存项目")).toString());
  expect(project.data.selected).toBe(3);
  await page.getByRole("button", { name: "复制分享链接", exact: true }).click();
  const url = await page.evaluate(() => navigator.clipboard.readText());
  const payload = decodeProject(new URL(url).hash.slice("#project=".length));
  expect(payload.data).toMatchObject({ title: "中文封面", selected: 3 });
  await page.goto("/tools/thumbgacha");
  await page.getByLabel("标题", { exact: true }).fill("别的标题");
  await page.goto(url);
  await expect(page.getByLabel("标题", { exact: true })).toHaveValue(
    "中文封面",
  );
  await expect(
    page.getByRole("img", { name: "选中的封面设计" }),
  ).toHaveJSProperty("innerHTML", before);
  const psd = readPsd(await bytesFor(page, "PSD"), {
    skipLayerImageData: true,
    skipCompositeImageData: true,
    skipThumbnail: true,
  });
  expect(psd.children!.map((layer) => layer.name)).toEqual([
    "背景图片与底色",
    "装饰",
    "标题",
    "副标题",
  ]);
  expect((await bytesFor(page, "JPEG")).subarray(0, 3)).toEqual(
    Buffer.from([0xff, 0xd8, 0xff]),
  );
});

test("nine-mask animation exports actual APNG frames and self-contained Godot files", async ({
  page,
}) => {
  await page.goto("/tools/yurashie");
  await expect(page.locator(".mask-colors button")).toHaveCount(9);
  await page.getByLabel("动画时长", { exact: true }).press("Home");
  const apng = await bytesFor(page, "APNG");
  const decoded = UPNG.decode(
    apng.buffer.slice(apng.byteOffset, apng.byteOffset + apng.byteLength),
  );
  expect(decoded.frames).toHaveLength(12);
  const frames = UPNG.toRGBA8(decoded);
  expect(Buffer.from(frames[0]).equals(Buffer.from(frames[5]))).toBe(false);
  const files = unzipSync(await bytesFor(page, "Godot 4 ZIP"));
  expect(Object.keys(files)).toHaveLength(10);
  expect(
    JSON.parse(strFromU8(files["oyasumi_wiggle/params.json"])).layers,
  ).toHaveLength(9);
  expect(strFromU8(files["oyasumi_wiggle/scene.tscn"])).toContain("Sprite2D");
  const project = JSON.parse((await bytesFor(page, "保存项目")).toString());
  expect(project.masks).toHaveLength(9);
  expect(project.layers).toHaveLength(9);
  const sequence = unzipSync(await bytesFor(page, "PNG 序列 ZIP"));
  expect(Object.keys(sequence)).toHaveLength(12);
  expect(
    Buffer.from(sequence["frame-0001.png"]).equals(
      Buffer.from(sequence["frame-0006.png"]),
    ),
  ).toBe(false);
});

test("3D halftone rendering and camera recipes export without shader failures", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/tools/haikeigacha");
  await expect(page.locator(".scene-viewport canvas")).toBeVisible();
  await page.getByLabel("绘制风格").selectOption("Tone + lines");
  await expect(page.getByLabel("网点大小", { exact: true })).toBeVisible();
  await page.getByLabel("网点大小", { exact: true }).press("End");
  await page.waitForTimeout(300);
  const svg = (await bytesFor(page, "SVG")).toString();
  expect(svg).toContain("<svg");
  expect(svg).toContain("<path");
  const recipe = JSON.parse((await bytesFor(page, "保存项目")).toString());
  expect(recipe.data.camera.position).toHaveLength(3);
  expect(recipe.data.settings.toneSize).toBe(16);
  await page.locator('input[type="file"][accept=".json"]').setInputFiles({
    name: "room.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(recipe)),
  });
  await expect(page.getByText("项目已加载。", { exact: true })).toBeVisible();
  expect(errors.filter((error) => !error.includes("favicon"))).toEqual([]);
});

test("photo PDF paper settings, native save and keyboard history retain real document contents", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const saved = { writes: 0, bytes: [] as number[] };
    Object.defineProperty(window, "testSavedPdf", { value: saved });
    Object.defineProperty(window, "showSaveFilePicker", {
      value: async () => ({
        name: "保存文档.pdf",
        createWritable: async () => ({
          write: async (bytes: ArrayBuffer) => {
            saved.bytes = Array.from(new Uint8Array(bytes));
            saved.writes++;
          },
          close: async () => undefined,
          abort: async () => undefined,
        }),
      }),
    });
  });
  await page.goto("/tools/pdf-editor");
  await page.getByLabel("纸张尺寸", { exact: true }).selectOption("A4");
  await page.getByLabel("纸张方向", { exact: true }).selectOption("横向");
  await page
    .getByLabel("照片页边距（毫米）", { exact: true })
    .selectOption("10");
  const png = Buffer.from(
    UPNG.encode(
      [new Uint8Array([255, 0, 0, 255, 0, 0, 255, 255]).buffer],
      2,
      1,
      0,
    ),
  );
  const pending = page.waitForEvent("download");
  await page
    .locator('input[type="file"][multiple]')
    .setInputFiles({ name: "照片.png", mimeType: "image/png", buffer: png });
  const photoDownload = await pending;
  const photoPdf = await PDFDocument.load(
    await readFile((await photoDownload.path())!),
  );
  expect(photoPdf.getPageCount()).toBe(1);
  expect(photoPdf.getPage(0).getWidth()).toBeCloseTo((297 * 72) / 25.4, 2);
  await page.getByRole("button", { name: /添加空白页/ }).click();
  await expect(page.locator(".pdf-page-item")).toHaveCount(2);
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Control+z");
  await expect(page.locator(".pdf-page-item")).toHaveCount(1);
  await page.keyboard.press("Control+Shift+z");
  await expect(page.locator(".pdf-page-item")).toHaveCount(2);
  await page.getByRole("button", { name: "另存为 PDF", exact: true }).click();
  await expect(page.locator(".status-message")).toContainText(
    "已保存到 保存文档.pdf",
  );
  await page
    .getByRole("button", { name: "保存到上次文件", exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { testSavedPdf: { writes: number } })
            .testSavedPdf.writes,
      ),
    )
    .toBe(2);
  const saved = await page.evaluate(
    () =>
      (window as unknown as { testSavedPdf: { bytes: number[] } }).testSavedPdf
        .bytes,
  );
  expect((await PDFDocument.load(new Uint8Array(saved))).getPageCount()).toBe(
    2,
  );
});

test("animation restores legacy three-mask projects and does not overwrite autosaved images on mount", async ({
  page,
}) => {
  await page.goto("/tools/yurashie");
  const original = JSON.parse((await bytesFor(page, "保存项目")).toString());
  original.masks = original.masks.slice(0, 3);
  original.layers = original.layers.slice(0, 3);
  await page.locator('input[type="file"][accept=".json"]').setInputFiles({
    name: "legacy.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(original)),
  });
  await expect(page.getByText("项目已恢复。", { exact: true })).toBeVisible();
  const padded = JSON.parse((await bytesFor(page, "保存项目")).toString());
  expect(padded.masks).toHaveLength(9);
  expect(padded.layers.slice(0, 3)).toEqual(original.layers);
  const png = Buffer.from(
    UPNG.encode([new Uint8Array(4 * 2 * 4).fill(255).buffer], 4, 2, 0),
  );
  await page
    .locator('input[type="file"][accept="image/png,image/jpeg,image/webp"]')
    .setInputFiles({
      name: "自定义图片.png",
      mimeType: "image/png",
      buffer: png,
    });
  await expect(page.locator(".animation-stage canvas")).toHaveAttribute(
    "width",
    "4",
  );
  const readAutosave = () =>
    page.evaluate(
      () =>
        new Promise<string | null>((resolve, reject) => {
          const open = indexedDB.open("oyasumi-local-files", 1);
          open.onupgradeneeded = () => open.result.createObjectStore("files");
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const db = open.result;
            const request = db
              .transaction("files")
              .objectStore("files")
              .get("wiggle-autosave");
            request.onsuccess = () => {
              resolve(request.result?.image ?? null);
              db.close();
            };
            request.onerror = () => {
              reject(request.error);
              db.close();
            };
          };
        }),
    );
  const currentImage = JSON.parse(
    (await bytesFor(page, "保存项目")).toString(),
  ).image;
  await expect.poll(readAutosave).toBe(currentImage);
  await page.reload();
  await expect(page.locator(".animation-stage canvas")).toHaveAttribute(
    "width",
    "384",
  );
  await page.waitForTimeout(2200);
  expect(await readAutosave()).toBe(currentImage);
  await page.getByRole("button", { name: "恢复自动保存", exact: true }).click();
  await expect(page.locator(".animation-stage canvas")).toHaveAttribute(
    "width",
    "4",
  );
});
