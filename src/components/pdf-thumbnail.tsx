"use client";

import { useEffect, useRef, useState } from "react";
import type { DeskPage } from "@/lib/pdf";
import type { PdfThumbnailRenderer } from "@/lib/pdf-thumbnails";

export default function PdfThumbnail({
  page,
  renderer,
}: {
  page: DeskPage;
  renderer(): PdfThumbnailRenderer;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [result, setResult] = useState<{
    page: DeskPage;
    failed: boolean;
  } | null>(null);
  const status =
    result?.page === page
      ? result.failed
        ? "预览失败"
        : "已就绪"
      : "等待预览";
  useEffect(() => {
    if (!canvas.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { rootMargin: "160px" },
    );
    observer.observe(canvas.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!visible || !canvas.current) return;
    const controller = new AbortController();
    void renderer()
      .render(page, canvas.current, controller.signal)
      .then(() => {
        if (!controller.signal.aborted) setResult({ page, failed: false });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ page, failed: true });
      });
    return () => controller.abort();
  }, [page, visible, renderer]);
  return (
    <canvas
      ref={canvas}
      width={1}
      height={1}
      className="pdf-thumbnail"
      role="img"
      aria-label={`${page.label}缩略图：${status}`}
      data-status={status}
    />
  );
}
