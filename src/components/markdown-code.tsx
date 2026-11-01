"use client";

import { useEffect, useId, useState } from "react";

export default function MarkdownCode({
  source,
  language,
}: {
  source: string;
  language: string;
}) {
  const id = useId().replace(/[^a-z0-9]/gi, "");
  const [rendered, setRendered] = useState<{
    source: string;
    html: string;
  } | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const render = async () => {
      try {
        let html;
        if (language === "mermaid") {
          if (
            /(?:https?:|javascript:|data:|file:|%%\{|@import|<\s*[a-z/!])/i.test(
              source,
            )
          )
            throw new Error(
              "图表仅支持本地纯文本定义，不允许 HTML、外部资源或配置指令。",
            );
          const mermaid = (await import("mermaid")).default;
          mermaid.initialize({
            startOnLoad: false,
            securityLevel: "strict",
            suppressErrorRendering: true,
            fontFamily: "sans-serif",
            flowchart: { htmlLabels: false },
            maxTextSize: 50000,
          });
          const result = await mermaid.render(`diagram-${id}`, source);
          const purify = (await import("dompurify")).default;
          const safe = purify.sanitize(result.svg, {
            USE_PROFILES: { svg: true, svgFilters: true },
            FORBID_TAGS: ["foreignObject", "image", "script", "a"],
          });
          html = safe;
        } else {
          const hljs = (await import("highlight.js/lib/common")).default;
          html = hljs.getLanguage(language)
            ? hljs.highlight(source, { language, ignoreIllegals: true }).value
            : hljs.highlightAuto(source).value;
        }
        if (!cancelled) {
          setRendered({ source, html });
          setError("");
        }
      } catch (error) {
        if (!cancelled)
          setError(error instanceof Error ? error.message : "无法显示图表。");
      }
    };
    void render();
    return () => {
      cancelled = true;
    };
  }, [source, language, id]);
  return (
    <div className="code-block">
      <button
        className="button small code-copy"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(source);
            setCopied(true);
          } catch {
            setError("无法访问剪贴板，请手动选择复制。");
          }
        }}
      >
        {copied ? "已复制" : "复制代码"}
      </button>
      {error && <p role="alert">{error}</p>}
      {language === "mermaid" && rendered?.source === source ? (
        <iframe
          className="mermaid-diagram"
          title="Mermaid 图表"
          sandbox=""
          srcDoc={`<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>body{margin:0;text-align:center}svg{max-width:100%;height:auto}</style>${rendered.html}`}
        />
      ) : (
        <code
          className={`hljs language-${language}`}
          {...(rendered?.source === source
            ? { dangerouslySetInnerHTML: { __html: rendered.html } }
            : { children: source })}
        />
      )}
    </div>
  );
}
