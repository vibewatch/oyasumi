"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { FilePlus2 } from "lucide-react";
import { sitePath } from "@/lib/site-path";
import {
  buildPdf,
  type DeskPage,
  type PdfImage,
  type PdfSources,
} from "@/lib/pdf";
import {
  movePdfImage,
  pdfImagePlacement,
  pdfPoint,
  resizePdfImage,
  type PdfTransform,
} from "@/lib/pdf-image";

interface View {
  id: string;
  width: number;
  height: number;
  transform: PdfTransform;
}
export default function PdfPreview({
  page,
  sources,
  onChangeImage,
  onDropImages,
}: {
  page?: DeskPage;
  sources: PdfSources;
  onChangeImage(index: number, image: PdfImage): void;
  onDropImages(files: File[], position: [number, number]): void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    surface = useRef<HTMLDivElement>(null);
  const [error, setError] = useState(""),
    [view, setView] = useState<View | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [draft, setDraft] = useState<{
    page: string;
    index: number;
    image: PdfImage;
  } | null>(null);
  const drag = useRef<{
    id: number;
    page: string;
    index: number;
    x: number;
    y: number;
    image: PdfImage;
    value: PdfImage;
    resize: boolean;
  } | null>(null);
  const base = useMemo(
    () => (page ? { ...page, images: [] } : undefined),
    [page],
  );
  useEffect(() => {
    if (!base) return;
    let cancelled = false;
    let loading: import("pdfjs-dist").PDFDocumentLoadingTask | undefined,
      task: import("pdfjs-dist").RenderTask | undefined;
    const render = async () => {
      try {
        const bytes = await buildPdf([base], sources);
        if (cancelled) return;
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = sitePath("/pdf.worker.min.mjs");
        loading = pdfjs.getDocument({
          data: bytes.slice(),
          useSystemFonts: true,
        });
        const document = await loading.promise;
        if (cancelled) return;
        const pdfPage = await document.getPage(1),
          natural = pdfPage.getViewport({ scale: 1 });
        if (cancelled || !canvas.current) return;
        const viewport = pdfPage.getViewport({
          scale: 900 / Math.max(natural.width, natural.height),
        });
        canvas.current.width = viewport.width;
        canvas.current.height = viewport.height;
        task = pdfPage.render({ canvas: canvas.current, viewport });
        await task.promise;
        if (!cancelled) {
          setView({
            id: base.id,
            width: viewport.width,
            height: viewport.height,
            transform: viewport.transform as PdfTransform,
          });
          setError("");
        }
      } catch (error) {
        if (!cancelled)
          setError(error instanceof Error ? error.message : "PDF 预览失败。");
      } finally {
        if (cancelled) void loading?.destroy();
      }
    };
    void render();
    return () => {
      cancelled = true;
      task?.cancel();
      void loading?.destroy();
    };
  }, [base, sources]);
  const [width, height] = page?.size ?? [595.28, 841.89];
  const ready = view?.id === page?.id ? view : null;
  const begin = (
    event: PointerEvent<Element>,
    index: number,
    resize: boolean,
  ) => {
    const rect = surface.current?.getBoundingClientRect();
    if (!page || !ready || !rect?.width || !rect.height || event.button !== 0)
      return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const image = page.images[index];
    drag.current = {
      id: event.pointerId,
      page: page.id,
      index,
      x: ((event.clientX - rect.left) * ready.width) / rect.width,
      y: ((event.clientY - rect.top) * ready.height) / rect.height,
      image,
      value: image,
      resize,
    };
    setSelected(index);
  };
  const move = (event: PointerEvent<Element>) => {
    const entry = drag.current,
      rect = surface.current?.getBoundingClientRect();
    if (
      !entry ||
      entry.id !== event.pointerId ||
      entry.page !== page?.id ||
      !ready ||
      !rect?.width ||
      !rect.height
    )
      return;
    const dx =
        ((event.clientX - rect.left) * ready.width) / rect.width - entry.x,
      dy = ((event.clientY - rect.top) * ready.height) / rect.height - entry.y;
    entry.value = (entry.resize ? resizePdfImage : movePdfImage)(
      entry.image,
      dx,
      dy,
      ready.transform,
      width,
      height,
    );
    setDraft({ page: page.id, index: entry.index, image: entry.value });
  };
  const end = (event: PointerEvent<Element>, cancelled = false) => {
    const entry = drag.current;
    if (!entry || entry.id !== event.pointerId) return;
    if (
      !cancelled &&
      entry.page === page?.id &&
      JSON.stringify(entry.value) !== JSON.stringify(entry.image)
    )
      onChangeImage(entry.index, entry.value);
    drag.current = null;
    setDraft(null);
  };
  const current =
    page?.images.map((image, index) =>
      draft?.page === page.id && draft.index === index ? draft.image : image,
    ) ?? [];
  const handle =
    selected !== null && current[selected] && ready
      ? (() => {
          const box = pdfImagePlacement(current[selected], width, height),
            [ma, mb, mc, md] = box.matrix;
          const x = box.centerX + (ma * box.width) / 2 - (mc * box.height) / 2,
            y = box.centerY + (mb * box.width) / 2 - (md * box.height) / 2;
          const [a, b, c, d, e, f] = ready.transform;
          return {
            x: ((a * x + c * y + e) / ready.width) * 100,
            y: ((b * x + d * y + f) / ready.height) * 100,
          };
        })()
      : null;
  return (
    <div
      className="pdf-preview"
      onDrop={(event) => {
        const files = Array.from(event.dataTransfer.files),
          rect = surface.current?.getBoundingClientRect();
        if (
          !page ||
          !rect ||
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom ||
          !files.length ||
          !files.every(
            (file) =>
              file.type.startsWith("image/") ||
              /\.(?:hei[cf]|jpe?g|png|webp|avif|gif|bmp)$/i.test(file.name),
          )
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        onDropImages(
          files,
          ready
            ? pdfPoint(
                ready.transform,
                ((event.clientX - rect.left) * ready.width) / rect.width,
                ((event.clientY - rect.top) * ready.height) / rect.height,
              )
            : [width / 2, height / 2],
        );
      }}
    >
      {page ? (
        <div
          ref={surface}
          className="pdf-page-surface"
          style={{
            width: ready
              ? Math.min(ready.width, (ready.width * 760) / ready.height)
              : 540,
          }}
        >
          <canvas ref={canvas} aria-label="PDF 页面预览" role="img" />
          {ready && (
            <svg
              className="pdf-image-overlays"
              viewBox={`0 0 ${ready.width} ${ready.height}`}
            >
              <g transform={`matrix(${ready.transform.join(" ")})`}>
                {current.map((image, index) => {
                  const box = pdfImagePlacement(image, width, height);
                  return (
                    <g
                      key={index}
                      transform={`matrix(${box.matrix.join(" ")} ${box.centerX} ${box.centerY})`}
                      role="button"
                      tabIndex={0}
                      aria-label={`移动图片 ${index + 1}`}
                      className={`pdf-image-object ${selected === index ? "selected" : ""}`}
                      onPointerDown={(event) => begin(event, index, false)}
                      onPointerMove={move}
                      onPointerUp={end}
                      onPointerCancel={(event) => end(event, true)}
                      onKeyDown={(event) => {
                        if (
                          ![
                            "ArrowLeft",
                            "ArrowRight",
                            "ArrowUp",
                            "ArrowDown",
                          ].includes(event.key)
                        )
                          return;
                        event.preventDefault();
                        onChangeImage(
                          index,
                          movePdfImage(
                            image,
                            event.key === "ArrowLeft"
                              ? -5
                              : event.key === "ArrowRight"
                                ? 5
                                : 0,
                            event.key === "ArrowUp"
                              ? -5
                              : event.key === "ArrowDown"
                                ? 5
                                : 0,
                            ready.transform,
                            width,
                            height,
                          ),
                        );
                        setSelected(index);
                      }}
                    >
                      <image
                        href={image.data}
                        x={-box.width / 2}
                        y={-box.height / 2}
                        width={box.width}
                        height={box.height}
                        transform="scale(1 -1)"
                      />
                      <rect
                        x={-box.width / 2}
                        y={-box.height / 2}
                        width={box.width}
                        height={box.height}
                        fill="transparent"
                        stroke={selected === index ? "#7186bd" : "transparent"}
                        strokeWidth={2}
                        vectorEffect="non-scaling-stroke"
                      />
                    </g>
                  );
                })}
              </g>
            </svg>
          )}
          {handle && selected !== null && (
            <button
              className="pdf-resize-handle"
              aria-label={`缩放图片 ${selected + 1}`}
              style={{ left: `${handle.x}%`, top: `${handle.y}%` }}
              onPointerDown={(event) => begin(event, selected, true)}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={(event) => end(event, true)}
              onKeyDown={(event) => {
                if (
                  !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(
                    event.key,
                  )
                )
                  return;
                event.preventDefault();
                onChangeImage(selected, {
                  ...current[selected],
                  scale: Math.max(
                    1,
                    Math.min(
                      300,
                      current[selected].scale +
                        (["ArrowRight", "ArrowUp"].includes(event.key)
                          ? 1
                          : -1),
                    ),
                  ),
                });
              }}
            />
          )}
        </div>
      ) : (
        <div className="no-results">
          <FilePlus2 size={32} />
          <h3>从一页空白，开始整理。</h3>
          <p>打开 PDF、拖入照片，或添加空白页。</p>
        </div>
      )}
      {error && (
        <p role="alert" className="preview-error">
          {error}
        </p>
      )}
    </div>
  );
}
