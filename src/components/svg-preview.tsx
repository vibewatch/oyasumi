"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import Image from "next/image";
import { svgToCanvas } from "@/lib/export";

export default function SvgPreview({
  svg,
  label,
  width,
  height,
  onPoint,
  marker,
  allowOutside = false,
  reference,
  rasterized = false,
  children,
}: {
  svg: string;
  label: string;
  width: number;
  height: number;
  onPoint?: (x: number, y: number) => void;
  marker?: { x: number; y: number };
  allowOutside?: boolean;
  reference?: string;
  rasterized?: boolean;
  children?: React.ReactNode;
}) {
  const wrapper = useRef<HTMLDivElement>(null);
  const raster = useRef<HTMLCanvasElement>(null);
  const [failedSource, setFailedSource] = useState("");
  useEffect(() => {
    if (!rasterized) return;
    let cancelled = false;
    void (async () => {
      try {
        const scale = Math.min(1, 640 / Math.max(width, height));
        const canvas = await svgToCanvas(
          svg,
          Math.max(1, Math.round(width * scale)),
          Math.max(1, Math.round(height * scale)),
        );
        if (cancelled || !raster.current) return;
        raster.current.width = canvas.width;
        raster.current.height = canvas.height;
        const context = raster.current.getContext("2d");
        if (!context) throw new Error("无法创建低精度预览。");
        context.drawImage(canvas, 0, 0);
      } catch {
        if (!cancelled) setFailedSource(svg);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [rasterized, svg, width, height]);
  const locate = (event: PointerEvent<HTMLDivElement>) => {
    if (!onPoint || !wrapper.current) return;
    const rect = wrapper.current.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * width;
    const y = ((event.clientY - rect.top) / rect.height) * height;
    onPoint(
      allowOutside ? x : Math.max(0, Math.min(width, x)),
      allowOutside ? y : Math.max(0, Math.min(height, y)),
    );
  };
  return (
    <div className="preview-stage">
      <div
        ref={wrapper}
        className={`svg-preview ${onPoint ? "interactive" : ""}`}
        style={{ aspectRatio: `${width}/${height}` }}
        onPointerDown={(event) => {
          if (!onPoint) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          locate(event);
        }}
        onPointerMove={(event) => {
          if (event.buttons === 1) locate(event);
        }}
      >
        {reference && (
          <Image
            src={reference}
            alt="仅预览的参考图"
            fill
            unoptimized
            draggable={false}
            style={{
              objectFit: "contain",
              pointerEvents: "none",
            }}
          />
        )}
        {rasterized && failedSource !== svg ? (
          <canvas
            ref={raster}
            role="img"
            aria-label={label}
            style={{
              display: "block",
              width: "100%",
              height: "100%",
              position: "relative",
            }}
          />
        ) : (
          <div
            role="img"
            aria-label={label}
            style={reference ? { position: "relative" } : undefined}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        )}
        {marker && (
          <span
            className="preview-marker"
            style={{
              left: `${(marker.x / width) * 100}%`,
              top: `${(marker.y / height) * 100}%`,
            }}
          />
        )}
        {children}
      </div>
    </div>
  );
}
