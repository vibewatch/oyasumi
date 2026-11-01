"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

export default function MarkdownImage({
  file,
  alt,
}: {
  file?: File;
  alt: string;
}) {
  const [image, setImage] = useState<{
    file: File;
    url: string;
    width: number;
    height: number;
  } | null>(null);
  useEffect(() => {
    if (!file) return;
    let cancelled = false,
      url = "";
    const load = async () => {
      let blob: Blob = file;
      if (/\.svg$/i.test(file.name)) {
        const purify = (await import("dompurify")).default;
        const safe = purify.sanitize(await file.text(), {
          USE_PROFILES: { svg: true, svgFilters: true },
          FORBID_TAGS: [
            "foreignObject",
            "image",
            "feImage",
            "script",
            "style",
            "a",
            "use",
            "animate",
            "animateMotion",
            "animateTransform",
            "set",
          ],
          FORBID_ATTR: ["style", "xml:base"],
        });
        const document = new DOMParser().parseFromString(safe, "image/svg+xml");
        for (const element of document.querySelectorAll("*"))
          for (const attribute of [...element.attributes]) {
            const external = [
              ...attribute.value.matchAll(/url\(([^)]*)\)/gi),
            ].some(
              (match) =>
                !match[1]
                  .trim()
                  .replace(/^['"]|['"]$/g, "")
                  .startsWith("#"),
            );
            if (
              external ||
              (/href$/i.test(attribute.name) &&
                !attribute.value.startsWith("#"))
            )
              element.removeAttribute(attribute.name);
          }
        blob = new Blob(
          [new XMLSerializer().serializeToString(document.documentElement)],
          { type: "image/svg+xml" },
        );
      }
      if (cancelled) return;
      url = URL.createObjectURL(blob);
      const decoded = new window.Image();
      decoded.onload = () => {
        if (
          !cancelled &&
          decoded.naturalWidth > 0 &&
          decoded.naturalHeight > 0 &&
          decoded.naturalWidth * decoded.naturalHeight <= 36_000_000
        )
          setImage({
            file,
            url,
            width: decoded.naturalWidth,
            height: decoded.naturalHeight,
          });
      };
      decoded.src = url;
    };
    void load().catch(() => undefined);
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file]);
  return file && image?.file === file ? (
    <Image
      src={image.url}
      width={image.width}
      height={image.height}
      alt={alt}
      unoptimized
      style={{ maxWidth: "100%", height: "auto" }}
    />
  ) : (
    <span className="blocked-image">
      ［图片：{alt || "未载入"}
      ——请打开包含该图片的本地文件夹；远程图片不自动加载］
    </span>
  );
}
