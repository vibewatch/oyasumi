import type {
  PDFDocumentLoadingTask,
  PDFDocumentProxy,
  PDFWorker,
  RenderTask,
} from "pdfjs-dist";
import { buildPdf, type DeskPage, type PdfSources } from "./pdf";
import { pdfImagePlacement, type PdfTransform } from "./pdf-image";
import { loadImage } from "./export";
import { sitePath } from "./site-path";

export class PdfThumbnailRenderer {
  private documents = new Map<
    string,
    { task: PDFDocumentLoadingTask; pdf: PDFDocumentProxy; bytes: number }
  >();
  private tail: Promise<void> = Promise.resolve();
  private worker?: PDFWorker;
  private loading?: PDFDocumentLoadingTask;
  private active?: RenderTask;
  private closed = false;
  constructor(private sources: PdfSources) {}

  private async document(page: DeskPage) {
    const [width, height] = page.size ?? [595.28, 841.89];
    const key = page.source ?? `blank:${width}:${height}`;
    const cached = this.documents.get(key);
    if (cached) {
      this.documents.delete(key);
      this.documents.set(key, cached);
      return cached.pdf;
    }
    const bytes = page.source
      ? this.sources.get(page.source)
      : await buildPdf(
          [{ ...page, rotation: 0, notes: [], images: [] }],
          this.sources,
        );
    if (!bytes) throw new Error("缺少原始 PDF。");
    while (
      this.documents.size &&
      (this.documents.size >= 2 ||
        [...this.documents.values()].reduce(
          (sum, entry) => sum + entry.bytes,
          bytes.length,
        ) > 64_000_000)
    ) {
      const [oldKey, entry] = this.documents.entries().next().value!;
      this.documents.delete(oldKey);
      await entry.task.destroy();
    }
    const pdfjs = await import("pdfjs-dist");
    if (this.closed) throw new Error("缩略图已关闭。");
    pdfjs.GlobalWorkerOptions.workerSrc = sitePath("/pdf.worker.min.mjs");
    this.worker ??= new pdfjs.PDFWorker();
    const task = pdfjs.getDocument({
      data: bytes.slice(),
      worker: this.worker,
      useSystemFonts: true,
    });
    this.loading = task;
    try {
      const pdf = await task.promise;
      if (this.closed) throw new Error("缩略图已关闭。");
      this.documents.set(key, { task, pdf, bytes: bytes.length });
      return pdf;
    } catch (error) {
      await task.destroy();
      throw error;
    } finally {
      this.loading = undefined;
    }
  }

  render(page: DeskPage, canvas: HTMLCanvasElement, signal: AbortSignal) {
    const job = this.tail.then(async () => {
      if (this.closed || signal.aborted) return;
      const document = await this.document(page);
      if (this.closed || signal.aborted) return;
      const source = await document.getPage((page.sourceIndex ?? 0) + 1);
      const rotation = (source.rotate + page.rotation) % 360,
        natural = source.getViewport({ scale: 1, rotation }),
        viewport = source.getViewport({
          scale: 160 / Math.max(natural.width, natural.height),
          rotation,
        });
      if (this.closed || signal.aborted) return;
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext("2d")!;
      const task = source.render({ canvas, viewport });
      this.active = task;
      const cancel = () => task.cancel();
      signal.addEventListener("abort", cancel, { once: true });
      try {
        await task.promise;
        if (this.closed || signal.aborted) return;
        const [width, height] = page.size ?? [595.28, 841.89];
        context.setTransform(...(viewport.transform as PdfTransform));
        for (const image of page.images) {
          const bitmap = await loadImage(image.data);
          if (this.closed || signal.aborted) return;
          const box = pdfImagePlacement(image, width, height);
          context.save();
          context.transform(...box.matrix, box.centerX, box.centerY);
          context.scale(1, -1);
          context.drawImage(
            bitmap,
            -box.width / 2,
            -box.height / 2,
            box.width,
            box.height,
          );
          context.restore();
        }
        context.fillStyle = "#1f2129";
        for (const note of page.notes) {
          context.save();
          context.translate((width * note.x) / 100, (height * note.y) / 100);
          context.scale(1, -1);
          context.font = `${note.size}px "Noto Sans SC", sans-serif`;
          const maxWidth = width * (1 - note.x / 100);
          let y = 0;
          for (const paragraph of note.text.split(/\r?\n/)) {
            let line = "";
            for (const word of paragraph.split(/(?<=\s)/)) {
              if (line && context.measureText(line + word).width > maxWidth) {
                context.fillText(line, 0, y);
                y += note.size * 1.3;
                line = "";
              }
              line += word;
            }
            context.fillText(line, 0, y);
            y += note.size * 1.3;
          }
          context.restore();
        }
      } finally {
        signal.removeEventListener("abort", cancel);
        this.active = undefined;
        context.resetTransform();
        source.cleanup();
      }
    });
    this.tail = job.catch(() => {});
    return job;
  }

  dispose() {
    this.closed = true;
    this.active?.cancel();
    void this.loading?.destroy().catch(() => {});
    void this.tail.then(async () => {
      await Promise.allSettled(
        [...this.documents.values()].map((entry) => entry.task.destroy()),
      );
      this.documents.clear();
      this.worker?.destroy();
    });
  }
}
