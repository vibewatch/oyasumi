import { test, expect } from "@playwright/test";
import {
  PDFArray,
  PDFDocument,
  PDFRawStream,
  PDFDict,
  PDFName,
  decodePDFRawStream,
  degrees,
} from "pdf-lib";
import { readFile } from "node:fs/promises";
import { stripJpegMetadata } from "../../src/lib/jpeg";

test("JPEG photos keep original compressed pixels without private metadata and honor rotation/mirroring in preview and PDF", async ({
  page,
}) => {
  await page.goto("/tools/pdf-editor");
  await page.getByLabel("照片首次导入后自动下载 PDF").uncheck();
  const original = Buffer.from(
    await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 32;
      const context = canvas.getContext("2d")!;
      context.fillStyle = "red";
      context.fillRect(0, 0, 32, 32);
      context.fillStyle = "blue";
      context.fillRect(32, 0, 32, 32);
      return canvas.toDataURL("image/jpeg", 0.95).split(",")[1];
    }),
    "base64",
  );
  const clean = stripJpegMetadata(original).data;
  for (const [index, orientation] of [2, 6, 7, 8].entries()) {
    const exif = Buffer.from([
        ...Buffer.from("Exif\0\0II"),
        42,
        0,
        8,
        0,
        0,
        0,
        1,
        0,
        0x12,
        1,
        3,
        0,
        1,
        0,
        0,
        0,
        orientation,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        ...Buffer.from("GPS_PRIVATE_SENTINEL"),
      ]),
      xmp = Buffer.from("XMP_PRIVATE_SENTINEL"),
      segment = (data: Buffer) =>
        Buffer.concat([
          Buffer.from([
            0xff,
            0xe1,
            (data.length + 2) >> 8,
            (data.length + 2) & 255,
          ]),
          data,
        ]);
    await page.locator('input[type="file"][multiple]').setInputFiles({
      name: `${orientation}.jpg`,
      mimeType: "image/jpeg",
      buffer: Buffer.concat([
        original.subarray(0, 2),
        segment(exif),
        segment(xmp),
        original.subarray(2),
      ]),
    });
    await expect(page.locator(".pdf-page-item")).toHaveCount(index + 1);
    await expect(
      page.getByRole("button", { name: "移动图片 1", exact: true }),
    ).toBeVisible();
    const pixels = await page
      .locator(".pdf-image-overlays")
      .evaluate(async (element, orientation) => {
        const svg = element.cloneNode(true) as SVGSVGElement;
        svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
        svg.setAttribute("width", `${svg.viewBox.baseVal.width}`);
        svg.setAttribute("height", `${svg.viewBox.baseVal.height}`);
        const url = URL.createObjectURL(
          new Blob([new XMLSerializer().serializeToString(svg)], {
            type: "image/svg+xml",
          }),
        );
        try {
          const image = new Image();
          image.src = url;
          await image.decode();
          const canvas = document.createElement("canvas");
          canvas.width = image.width;
          canvas.height = image.height;
          const ctx = canvas.getContext("2d")!;
          ctx.drawImage(image, 0, 0);
          const pixel = (x: number, y: number) => [
            ...ctx.getImageData(
              Math.round(x * canvas.width),
              Math.round(y * canvas.height),
              1,
              1,
            ).data,
          ];
          return orientation === 2
            ? [pixel(0.25, 0.5), pixel(0.75, 0.5)]
            : [pixel(0.5, 0.25), pixel(0.5, 0.75)];
        } finally {
          URL.revokeObjectURL(url);
        }
      }, orientation);
    const redFirst = orientation === 6;
    expect(pixels[redFirst ? 0 : 1][0]).toBeGreaterThan(220);
    expect(pixels[redFirst ? 1 : 0][2]).toBeGreaterThan(220);
    const thumbnail = page.locator(".pdf-thumbnail").last();
    await thumbnail.scrollIntoViewIfNeeded();
    await expect(thumbnail).toHaveAttribute("data-status", "已就绪");
    const colors = await thumbnail.evaluate(
      (canvas: HTMLCanvasElement, orientation) => {
        const ctx = canvas.getContext("2d")!;
        const pixel = (x: number, y: number) => [
          ...ctx.getImageData(
            Math.round(x * canvas.width),
            Math.round(y * canvas.height),
            1,
            1,
          ).data,
        ];
        return orientation === 2
          ? [pixel(0.25, 0.5), pixel(0.75, 0.5)]
          : [pixel(0.5, 0.25), pixel(0.5, 0.75)];
      },
      orientation,
    );
    expect(colors[redFirst ? 0 : 1][0]).toBeGreaterThan(220);
    expect(colors[redFirst ? 1 : 0][2]).toBeGreaterThan(220);
  }
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "下载 PDF", exact: true }).click();
  const download = await pending,
    output = await PDFDocument.load(await readFile((await download.path())!));
  expect(output.getPageCount()).toBe(4);
  for (const pdfPage of output.getPages()) {
    const objects = pdfPage.node
      .Resources()!
      .lookup(PDFName.of("XObject"), PDFDict);
    const images = objects
      .values()
      .map((ref) => output.context.lookup(ref) as PDFRawStream)
      .filter(
        (stream) =>
          stream.dict.get(PDFName.of("Subtype"))?.toString() === "/Image",
      );
    expect(images).toHaveLength(1);
    expect(images[0].dict.get(PDFName.of("Filter"))?.toString()).toBe(
      "/DCTDecode",
    );
    expect(Buffer.from(images[0].getContents())).toEqual(Buffer.from(clean));
  }
  await page.locator('input[type="file"][multiple]').setInputFiles({
    name: "exported.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await output.save()),
  });
  await expect(page.locator(".pdf-page-item")).toHaveCount(8);
  const rendered: number[][][] = [];
  for (let i = 0; i < 4; i++) {
    await page
      .locator(".page-select")
      .nth(4 + i)
      .click();
    await expect(page.locator(".pdf-image-overlays")).toBeVisible();
    await expect(page.locator(".pdf-image-overlays image")).toHaveCount(0);
    rendered.push(
      await page
        .locator(".pdf-preview canvas")
        .evaluate((canvas: HTMLCanvasElement, index) => {
          const ctx = canvas.getContext("2d")!;
          const pixel = (x: number, y: number) => [
            ...ctx.getImageData(
              Math.round(x * canvas.width),
              Math.round(y * canvas.height),
              1,
              1,
            ).data,
          ];
          return index === 0
            ? [pixel(0.25, 0.5), pixel(0.75, 0.5)]
            : [pixel(0.5, 0.25), pixel(0.5, 0.75)];
        }, i),
    );
  }
  for (let i = 0; i < rendered.length; i++) {
    expect(rendered[i][i === 1 ? 0 : 1][0]).toBeGreaterThan(220);
    expect(rendered[i][i === 1 ? 1 : 0][2]).toBeGreaterThan(220);
  }
});
test("PDF images drop onto existing rotated pages, drag and resize directly, undo once per gesture and export their real positions", async ({
  page,
}) => {
  const source = await PDFDocument.create();
  source.addPage([200, 300]).setRotation(degrees(90));
  await page.goto("/tools/pdf-editor");
  await page.locator('input[type="file"][multiple]').setInputFiles({
    name: "rotated.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await source.save()),
  });
  await expect(page.locator(".pdf-preview canvas")).toHaveAttribute(
    "width",
    "900",
  );
  await expect(page.locator(".pdf-image-overlays")).toBeVisible();
  await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 32;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "red";
    ctx.fillRect(0, 0, 64, 32);
    const blob = await new Promise<Blob>((resolve) =>
      canvas.toBlob((blob) => resolve(blob!)),
    );
    const data = new DataTransfer();
    data.items.add(new File([blob], "overlay.png", { type: "image/png" }));
    const surface = document.querySelector(".pdf-page-surface")!,
      rect = surface.getBoundingClientRect();
    surface.dispatchEvent(
      new DragEvent("drop", {
        bubbles: true,
        cancelable: true,
        dataTransfer: data,
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
      }),
    );
  });
  const image = page.getByRole("button", { name: "移动图片 1", exact: true });
  await expect(image).toBeVisible();
  await expect(page.locator(".pdf-page-item")).toHaveCount(1);
  const before = (await image.boundingBox())!;
  await page.mouse.move(
    before.x + before.width / 2,
    before.y + before.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    before.x + before.width / 2 + 30,
    before.y + before.height / 2 + 20,
    { steps: 4 },
  );
  await page.mouse.up();
  await expect
    .poll(async () => (await image.boundingBox())!.x)
    .toBeCloseTo(before.x + 30, 0);
  await page
    .getByRole("button", { name: "缩放图片 1", exact: true })
    .scrollIntoViewIfNeeded();
  const moved = (await image.boundingBox())!;
  const handle = (await page
    .getByRole("button", { name: "缩放图片 1", exact: true })
    .boundingBox())!;
  const x = handle.x + handle.width / 2,
    y = handle.y + handle.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(
    x + (x - moved.x - moved.width / 2) * 0.6,
    y + (y - moved.y - moved.height / 2) * 0.6,
    { steps: 4 },
  );
  await page.mouse.up();
  await expect
    .poll(async () => (await image.boundingBox())!.width)
    .toBeGreaterThan(moved.width * 1.2);
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await expect
    .poll(async () => (await image.boundingBox())!.width)
    .toBeCloseTo(moved.width, 0);
  await page.getByRole("button", { name: "重做", exact: true }).click();
  await expect
    .poll(async () => (await image.boundingBox())!.width)
    .toBeGreaterThan(moved.width * 1.2);
  const expected = await image.evaluate((element) => {
    const matrix = element
        .getAttribute("transform")!
        .slice(7, -1)
        .split(" ")
        .map(Number),
      image = element.querySelector("image")!;
    return {
      x: matrix[4] - Number(image.getAttribute("width")) / 2,
      y: matrix[5] - Number(image.getAttribute("height")) / 2,
    };
  });
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "下载 PDF", exact: true }).click();
  const file = await pending,
    output = await PDFDocument.load(await readFile((await file.path())!));
  expect(output.getPageCount()).toBe(1);
  expect(output.getPage(0).getRotation().angle).toBe(90);
  const contents = output.getPage(0).node.Contents()!;
  const streams =
    contents instanceof PDFArray
      ? contents
          .asArray()
          .map((ref) => output.context.lookup(ref) as PDFRawStream)
      : [contents as PDFRawStream];
  const operators = streams
    .map((stream) =>
      Buffer.from(decodePDFRawStream(stream).decode()).toString(),
    )
    .join("\n");
  const translation = operators.match(/1 0 0 1 ([\d.-]+) ([\d.-]+) cm/)!;
  expect(Number(translation[1])).toBeCloseTo(expected.x, 5);
  expect(Number(translation[2])).toBeCloseTo(expected.y, 5);
  await expect(page.locator(".preview-error")).toHaveCount(0);
});
