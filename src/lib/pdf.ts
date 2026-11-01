import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import { pdfImagePlacement } from "./pdf-image";
import { loadChineseFont } from "./fonts";
export { loadChineseFont } from "./fonts";

export interface PdfNote {
  text: string;
  x: number;
  y: number;
  size: number;
}
export interface PdfImage {
  data: string;
  x: number;
  y: number;
  scale: number;
  rotation?: number;
  orientation?: number;
  pixelWidth?: number;
  pixelHeight?: number;
}
export interface DeskPage {
  id: string;
  label: string;
  source?: string;
  sourceIndex?: number;
  rotation: number;
  notes: PdfNote[];
  images: PdfImage[];
  size?: [number, number];
}
export type PdfSources = Map<string, Uint8Array>;
export async function buildPdf(
  pages: DeskPage[],
  sources: PdfSources,
  fontBytes?: Uint8Array,
): Promise<Uint8Array> {
  const result = await PDFDocument.create();
  const needsChinese = pages.some((page) =>
    page.notes.some((note) => /[^\u0000-\u00ff]/.test(note.text)),
  );
  let font;
  if (needsChinese) {
    const fontkit = (await import("@pdf-lib/fontkit")).default;
    result.registerFontkit(fontkit);
    font = await result.embedFont(fontBytes ?? (await loadChineseFont()), {
      subset: true,
    });
  } else font = await result.embedFont(StandardFonts.Helvetica);
  const supported = new Set(font.getCharacterSet());
  const loaded = new Map<string, PDFDocument>();
  for (const page of pages) {
    let target;
    if (page.source) {
      const bytes = sources.get(page.source);
      if (!bytes) throw new Error("缺少原始 PDF，请重新打开。");
      let source = loaded.get(page.source);
      if (!source) {
        source = await PDFDocument.load(bytes);
        loaded.set(page.source, source);
      }
      const [copy] = await result.copyPages(source, [page.sourceIndex ?? 0]);
      target = result.addPage(copy);
    } else target = result.addPage(page.size ?? [595.28, 841.89]);
    target.setRotation(
      degrees((target.getRotation().angle + page.rotation) % 360),
    );
    const { width, height } = target.getSize();
    for (const image of page.images) {
      const embedded = /^data:image\/jpe?g;/i.test(image.data)
        ? await result.embedJpg(image.data)
        : await result.embedPng(image.data);
      const box = pdfImagePlacement(
        { ...image, pixelWidth: embedded.width, pixelHeight: embedded.height },
        width,
        height,
      );
      const [a, b, c, d] = box.matrix;
      target.drawImage(embedded, {
        x: box.centerX - (a * box.width) / 2 - (c * box.height) / 2,
        y: box.centerY - (b * box.width) / 2 - (d * box.height) / 2,
        width: box.width,
        height: (a * d - b * c) * box.height,
        rotate: degrees((Math.atan2(b, a) * 180) / Math.PI),
      });
    }
    for (const note of page.notes) {
      try {
        for (const char of note.text) {
          if (
            char !== "\n" &&
            char !== "\r" &&
            !supported.has(char.codePointAt(0)!)
          )
            throw new Error();
        }
        font.encodeText(note.text);
      } catch {
        throw new Error("字体不支持部分字符（例如彩色表情），请替换后再导出。");
      }
      target.drawText(note.text, {
        x: (width * note.x) / 100,
        y: (height * note.y) / 100,
        size: note.size,
        font,
        color: rgb(0.12, 0.13, 0.16),
        maxWidth: width * (1 - note.x / 100),
        lineHeight: note.size * 1.3,
      });
    }
  }
  return result.save();
}

export async function textToPdf(text: string, fontBytes?: Uint8Array) {
  const pdf = await PDFDocument.create();
  const fontkit = (await import("@pdf-lib/fontkit")).default;
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(fontBytes ?? (await loadChineseFont()), {
    subset: true,
  });
  const supported = new Set(font.getCharacterSet());
  let page = pdf.addPage(),
    y = page.getHeight() - 48;
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    const draw = () => {
      if (y < 48) {
        page = pdf.addPage();
        y = page.getHeight() - 48;
      }
      page.drawText(line, { x: 48, y, font, size: 12 });
      y -= 18;
      line = "";
    };
    for (const char of paragraph.replace(/\t/g, "    ")) {
      if (!supported.has(char.codePointAt(0)!))
        throw new Error("文档含有字体不支持的字符，请移除表情等特殊字符。");
      if (font.widthOfTextAtSize(line + char, 12) > page.getWidth() - 96)
        draw();
      line += char;
    }
    draw();
  }
  return pdf.save();
}

export function reorderPage<T>(items: T[], from: number, to: number) {
  if (from < 0 || from >= items.length || to < 0 || to >= items.length)
    return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}
