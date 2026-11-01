import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { readFile } from "node:fs/promises";
import {
  buildPdf,
  textToPdf,
  reorderPage,
  type DeskPage,
} from "../src/lib/pdf";
import {
  movePdfImage,
  pdfImagePlacement,
  resizePdfImage,
  type PdfTransform,
} from "../src/lib/pdf-image";

const page = (id: string, rotation = 0): DeskPage => ({
  id,
  label: id,
  rotation,
  notes: [],
  images: [],
});

test("PDF composition reorders source pages, removes deleted content, and adds a rotated blank", async () => {
  const source = await PDFDocument.create();
  source.addPage([200, 300]);
  source.addPage([400, 500]);
  source.addPage([600, 700]);
  const sources = new Map([["source", await source.save()]]);
  const pages = [0, 1, 2].map((index) => ({
    ...page(String(index)),
    source: "source",
    sourceIndex: index,
  }));
  const reordered = reorderPage(pages, 2, 0).filter(
    (entry) => entry.sourceIndex !== 1,
  );
  const bytes = await buildPdf([...reordered, page("blank", 90)], sources);
  const output = await PDFDocument.load(bytes);
  assert.equal(output.getPageCount(), 3);
  assert.equal(output.getPage(0).getWidth(), 600);
  assert.equal(output.getPage(1).getWidth(), 200);
  assert.equal(output.getPage(2).getRotation().angle, 90);
  assert.equal(
    (await PDFDocument.load(sources.get("source")!)).getPageCount(),
    3,
  );
});

test("PDF notes and transparent PNG images embed without uploading", async () => {
  const entry = page("notes");
  entry.notes.push({ text: "Hello from the desk", x: 10, y: 80, size: 18 });
  entry.images.push({
    data: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==",
    x: 5,
    y: 5,
    scale: 50,
  });
  const bytes = await buildPdf([entry], new Map());
  assert.equal((await PDFDocument.load(bytes)).getPageCount(), 1);
  assert.ok(bytes.length > 900);
});

test("Chinese PDF annotations and multi-page text embed a local Unicode font", async () => {
  const font = await readFile(
    new URL("../public/fonts/NotoSansSC.ttf", import.meta.url),
  );
  const entry = page("中文注释");
  entry.notes.push({ text: "你好，漫画世界！", x: 10, y: 80, size: 18 });
  const pdf = await PDFDocument.load(await buildPdf([entry], new Map(), font));
  assert.equal(pdf.getPageCount(), 1);
  assert.ok(
    pdf
      .getPage(0)
      .node.Resources()
      ?.has((await import("pdf-lib")).PDFName.of("Font")),
  );
  const document = await PDFDocument.load(
    await textToPdf("中文文档\n".repeat(120), font),
  );
  assert.ok(document.getPageCount() >= 3);
});

test("unsupported Unicode note characters produce an actionable Chinese error", async () => {
  const font = await readFile(
    new URL("../public/fonts/NotoSansSC.ttf", import.meta.url),
  );
  const entry = page("unsupported");
  entry.notes.push({ text: "🚀", x: 10, y: 80, size: 18 });
  await assert.rejects(
    () => buildPdf([entry], new Map(), font),
    /字体不支持部分字符/,
  );
});

test("missing PDF source is reported and invalid reorder indices leave pages unchanged", async () => {
  await assert.rejects(
    () =>
      buildPdf(
        [{ ...page("missing"), source: "missing", sourceIndex: 0 }],
        new Map(),
      ),
    /缺少原始 PDF/,
  );
  const pages = [page("1"), page("2")];
  assert.deepEqual(reorderPage(pages, 0, -1), pages);
  assert.deepEqual(reorderPage(pages, 2, 0), pages);
});

test("direct image movement follows screen axes across every rotated PDF viewport without mutating its source", () => {
  const image = {
    data: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==",
    x: 10,
    y: 20,
    scale: 20,
    rotation: 37,
  };
  const original = { ...image };
  const views: PdfTransform[] = [
    [2, 0, 0, -2, 0, 600],
    [0, 2, 2, 0, 0, 0],
    [-2, 0, 0, 2, 400, 0],
    [0, -2, -2, 0, 600, 400],
  ];
  for (const view of views) {
    const box = pdfImagePlacement(image, 200, 300),
      moved = pdfImagePlacement(
        movePdfImage(image, 48, -30, view, 200, 300),
        200,
        300,
      );
    const dx = moved.centerX - box.centerX,
      dy = moved.centerY - box.centerY;
    assert.ok(Math.abs(view[0] * dx + view[2] * dy - 48) < 1e-8);
    assert.ok(Math.abs(view[1] * dx + view[3] * dy + 30) < 1e-8);
  }
  assert.deepEqual(image, original);
});

test("image corner resizing preserves its opposite anchor under combined image and page rotations", () => {
  const data =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==";
  for (const orientation of [1, 2, 3, 4, 5, 6, 7, 8])
    for (const rotation of [0, 37, 90, -135])
      for (const view of [
        [2, 0, 0, -2, 0, 600],
        [0, 2, 2, 0, 0, 0],
      ] as PdfTransform[]) {
        const image = {
            data,
            x: 10,
            y: 20,
            scale: 20,
            rotation,
            orientation,
            pixelWidth: 80,
            pixelHeight: 40,
          },
          before = pdfImagePlacement(image, 200, 300);
        assert.equal(
          before.displayWidth / before.displayHeight,
          orientation >= 5 ? 0.5 : 2,
        );
        const [a, b, c, d] = before.matrix;
        const vx = a * before.width - c * before.height,
          vy = b * before.width - d * before.height;
        const changed = resizePdfImage(
            image,
            (view[0] * vx + view[2] * vy) / 2,
            (view[1] * vx + view[3] * vy) / 2,
            view,
            200,
            300,
          ),
          after = pdfImagePlacement(changed, 200, 300);
        assert.ok(Math.abs(changed.scale - 30) < 1e-8);
        assert.ok(
          Math.abs(after.centerX - vx * 0.75 - (before.centerX - vx / 2)) <
            1e-8,
        );
        assert.ok(
          Math.abs(after.centerY - vy * 0.75 - (before.centerY - vy / 2)) <
            1e-8,
        );
      }
});
