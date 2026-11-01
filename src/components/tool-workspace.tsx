"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  Moon,
  ShieldCheck,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { tools, type Tool } from "@/lib/catalog";
import { Brand } from "./catalog";

const loading = () => (
  <div className="workspace-loading">
    <Moon size={28} />
    <p>正在准备创作工作台……</p>
  </div>
);
const Panels = dynamic(() => import("./tools/panels"), { loading, ssr: false });
const Bubbles = dynamic(() => import("./tools/bubbles"), {
  loading,
  ssr: false,
});
const Effects = dynamic(() => import("./tools/effects"), {
  loading,
  ssr: false,
});
const Lettering = dynamic(() => import("./tools/lettering"), {
  loading,
  ssr: false,
});
const Thumbnails = dynamic(() => import("./tools/thumbnails"), {
  loading,
  ssr: false,
});
const Storyboard = dynamic(() => import("./tools/storyboard"), {
  loading,
  ssr: false,
});
const Scenes = dynamic(() => import("./tools/scenes"), { loading, ssr: false });
const PdfDesk = dynamic(() => import("./tools/pdf-desk"), {
  loading,
  ssr: false,
});
const MarkdownDesk = dynamic(() => import("./tools/markdown-desk"), {
  loading,
  ssr: false,
});
const Wiggle = dynamic(() => import("./tools/wiggle"), { loading, ssr: false });

export default function ToolWorkspace({ tool }: { tool: Tool }) {
  const router = useRouter();
  return (
    <>
      <header className="site-header workspace-header">
        <div className="header-inner">
          <Brand />
          <Link href="/tools" className="back-link">
            <ArrowLeft size={15} /> 全部工具
          </Link>
          <div className="tool-switcher">
            <select
              aria-label="切换工具"
              value={tool.id}
              onChange={(event) => router.push(`/tools/${event.target.value}`)}
            >
              {tools.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
            <ChevronDown size={14} />
          </div>
          <span className="local-badge">
            <ShieldCheck size={14} /> 浏览器本地工作台
          </span>
        </div>
      </header>
      <main className="workspace-container">
        <div className="workspace-heading">
          <div>
            <span className="eyebrow">{tool.japanese}</span>
            <h1>
              {tool.name}
              <span className={`tool-title-dot ${tool.color}`} />
            </h1>
            <p>{tool.description}</p>
          </div>
          <span className="workspace-edition">
            创作工具箱 <span>/</span>{" "}
            {String(
              tools.findIndex((entry) => entry.id === tool.id) + 1,
            ).padStart(2, "0")}
          </span>
        </div>
        <div className="workspace-content" key={tool.id}>
          {tool.id === "komawari" ? (
            <Panels />
          ) : tool.id === "fukidashi" ? (
            <Bubbles />
          ) : tool.id === "koukasen" ? (
            <Effects />
          ) : tool.id === "giongo" ? (
            <Lettering />
          ) : tool.id === "thumbgacha" ? (
            <Thumbnails />
          ) : tool.id === "namegacha" || tool.id === "comicalizer" ? (
            <Storyboard scriptMode={tool.id === "comicalizer"} />
          ) : tool.id === "haikeigacha" ? (
            <Scenes kind="room" />
          ) : tool.id === "worldgacha" ? (
            <Scenes kind="world" />
          ) : tool.id === "comicmodeler" ? (
            <Scenes kind="modeler" />
          ) : tool.id === "posegacha" ? (
            <Scenes kind="pose" />
          ) : tool.id === "rokehan" ? (
            <Scenes kind="location" />
          ) : tool.id === "pdf-editor" ? (
            <PdfDesk />
          ) : tool.id === "md-viewer" ? (
            <MarkdownDesk />
          ) : (
            <Wiggle />
          )}
        </div>
        <footer className="workspace-footer">
          <span>
            <ShieldCheck size={14} />{" "}
            文件保留在你的设备上，关闭前请保存导出文件。
          </span>
          <a
            href={`https://oyasumi-gamedev.com/tools/${tool.id}/`}
            target="_blank"
            rel="noreferrer"
          >
            查看原站工具 <ArrowUpRight size={13} />
          </a>
        </footer>
      </main>
    </>
  );
}
