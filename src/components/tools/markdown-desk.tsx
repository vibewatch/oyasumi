"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Download,
  Eye,
  FilePlus2,
  PanelLeftClose,
  Plus,
  Printer,
  X,
} from "lucide-react";
import { markdownOutline, markdownSample } from "@/lib/markdown";
import { download } from "@/lib/export";
import { zh } from "@/lib/locale";
import MarkdownCode from "../markdown-code";
import MarkdownImage from "../markdown-image";
import {
  collectMarkdownDirectory,
  collectMarkdownDrop,
  collectMarkdownFiles,
  isMarkdown,
  isMarkdownImage,
  resolveMarkdownPath,
  type MarkdownDirectoryHandle,
  type MarkdownFileEntry,
  type MarkdownFileHandle,
} from "@/lib/markdown-files";
import { readLocal, writeLocal } from "@/lib/local-files";
import { textToPdf } from "@/lib/pdf";
import { Field, useStoredState } from "../ui";

interface DocumentTab {
  id: string;
  name: string;
  source: string;
  group?: string;
  path?: string;
  updated?: boolean;
}
type WatchedHandle = MarkdownFileHandle;
interface WatchedEntry {
  handle: WatchedHandle;
  modified: number;
  size: number;
  group?: string;
  path?: string;
  open: boolean;
}
type PickerWindow = Window & {
  showOpenFilePicker?: (options: {
    multiple: boolean;
    types: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<WatchedHandle[]>;
  showDirectoryPicker?: () => Promise<MarkdownDirectoryHandle>;
};
const subscribeTheme = (notify: () => void) => {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};
const readTheme = () =>
  window.matchMedia("(prefers-color-scheme: dark)").matches;
export default function MarkdownDesk() {
  const [tabs, setTabs] = useStoredState<DocumentTab[]>("oy-markdown", [
    { id: "welcome", name: "a-little-idea.md", source: markdownSample },
  ]);
  const [selected, setSelected] = useStoredState(
    "oy-markdown-selected",
    "welcome",
  );
  const [mode, setMode] = useStoredState("oy-markdown-mode", "Split");
  const [outlineVisible, setOutlineVisible] = useStoredState(
    "oy-markdown-outline",
    true,
  );
  const [encoding, setEncoding] = useStoredState(
    "oy-markdown-encoding",
    "utf-8",
  );
  const [message, setMessage] = useState("");
  const [watching, setWatching] = useState<string[]>([]);
  const [theme, setTheme] = useStoredState("oy-markdown-theme", "auto");
  const systemDark = useSyncExternalStore(
    subscribeTheme,
    readTheme,
    () => false,
  );
  const dark = theme === "dark" || (theme === "auto" && systemDark);
  const [softBreaks, setSoftBreaks] = useStoredState(
    "oy-markdown-soft-breaks",
    false,
  );
  const closed = useRef<{ tab: DocumentTab; watch?: WatchedEntry }[]>([]);
  const [groups, setGroups] = useState(
    new Map<string, Map<string, MarkdownFileEntry>>(),
  );
  const handles = useRef(new Map<string, WatchedEntry>());
  const input = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const sourceEditor = useRef<HTMLTextAreaElement>(null);
  const preview = useRef<HTMLElement>(null);
  const pendingScroll = useRef<{
    id: string;
    x: number;
    y: number;
    source: number;
    preview: number;
  } | null>(null);
  const active = tabs.find((tab) => tab.id === selected) ?? tabs[0];
  const headings = useMemo(
    () =>
      active && isMarkdown(active.name) ? markdownOutline(active.source) : [],
    [active],
  );
  useLayoutEffect(() => {
    const saved = pendingScroll.current;
    if (saved?.id !== active?.id || !saved) return;
    window.scrollTo(saved.x, saved.y);
    if (sourceEditor.current) sourceEditor.current.scrollTop = saved.source;
    if (preview.current) preview.current.scrollTop = saved.preview;
    pendingScroll.current = null;
  }, [active?.id, active?.source]);
  const persistHandles = useCallback(
    () =>
      void writeLocal(
        "markdown-handles",
        [...handles.current.entries()].map(([id, entry]) => ({
          id,
          handle: entry.handle,
          group: entry.group,
          path: entry.path,
          open: entry.open,
        })),
      ).catch(() =>
        setMessage("当前环境无法保存文件权限，刷新后请重新打开文件。"),
      ),
    [],
  );
  const selectTab = useCallback(
    (id: string) => {
      setSelected(id);
      setTabs((current) =>
        current.map((tab) =>
          tab.id === id && tab.updated ? { ...tab, updated: false } : tab,
        ),
      );
    },
    [setSelected, setTabs],
  );
  const loadFile = async (
    file: File,
    id = crypto.randomUUID(),
    location?: { group: string; path: string },
  ) => {
    if (file.size > 5_000_000) throw new Error("请选择小于 5 MB 的文本文件。");
    const source = new TextDecoder(encoding).decode(await file.arrayBuffer());
    setTabs((current) =>
      current.some((tab) => tab.id === id)
        ? current.map((tab) =>
            tab.id === id ? { ...tab, source, updated: false } : tab,
          )
        : [...current, { id, name: file.name, source, ...location }],
    );
    setSelected(id);
    return id;
  };
  const openEntries = async (
    entries: MarkdownFileEntry[],
    onlyMarkdown = false,
  ) => {
    const documents = entries.filter((entry) =>
      onlyMarkdown ? isMarkdown(entry.path) : !isMarkdownImage(entry.path),
    );
    if (!documents.length)
      throw new Error("没有找到可打开的 Markdown／文本文件。");
    if (documents.length > 100)
      throw new Error("一次最多打开 100 个文本标签，请选择较小的子文件夹。");
    const group = crypto.randomUUID();
    const opened = new Set(documents.map((entry) => entry.path));
    const tabs = await Promise.all(
      documents.map(async (entry) => ({
        id: `${group}:${entry.path}`,
        name: entry.file.name,
        source: new TextDecoder(encoding).decode(
          await entry.file.arrayBuffer(),
        ),
        group,
        path: entry.path,
      })),
    );
    setGroups((current) =>
      new Map(current).set(
        group,
        new Map(entries.map((entry) => [entry.path, entry])),
      ),
    );
    for (const entry of entries)
      if (entry.handle)
        handles.current.set(`${group}:${entry.path}`, {
          handle: entry.handle,
          modified: entry.file.lastModified,
          size: entry.file.size,
          group,
          path: entry.path,
          open: opened.has(entry.path),
        });
    setTabs((current) => [...current, ...tabs]);
    setSelected(tabs[0].id);
    setWatching([...handles.current.keys()]);
    persistHandles();
    setMessage(
      `已打开 ${documents.length} 个文本，载入 ${entries.length} 个本地资源；相对链接与图片仅在此文件夹内解析。`,
    );
  };
  const openDirectory = async () => {
    const picker = (window as PickerWindow).showDirectoryPicker;
    if (!picker) {
      folderInput.current?.click();
      return;
    }
    try {
      await openEntries(await collectMarkdownDirectory(await picker()), true);
    } catch (error) {
      if ((error as Error).name !== "AbortError") setMessage(String(error));
    }
  };
  const closeTab = (tab: DocumentTab) => {
    const watch = handles.current.get(tab.id);
    closed.current.push({ tab, watch });
    handles.current.delete(tab.id);
    setWatching([...handles.current.keys()]);
    if (active?.id === tab.id)
      setSelected(
        tabs[tabs.indexOf(tab) + 1]?.id ??
          tabs[tabs.indexOf(tab) - 1]?.id ??
          "",
      );
    setTabs((current) => current.filter((entry) => entry.id !== tab.id));
    persistHandles();
    setMessage(
      `${tab.name} 已关闭；可使用“恢复关闭标签”或 Ctrl+Shift+T 重新打开。`,
    );
  };
  const reopenTab = useCallback(() => {
    const entry = closed.current.pop();
    if (!entry) return;
    if (entry.watch) handles.current.set(entry.tab.id, entry.watch);
    setTabs((current) => [...current, { ...entry.tab, updated: false }]);
    setSelected(entry.tab.id);
    setWatching([...handles.current.keys()]);
    persistHandles();
  }, [persistHandles, setSelected, setTabs]);
  const relativeEntry = (href: string) => {
    const resolved = active?.path && resolveMarkdownPath(active.path, href);
    return resolved && active.group
      ? groups.get(active.group)?.get(resolved.path)
      : undefined;
  };
  const openAndWatch = async () => {
    const picker = (window as PickerWindow).showOpenFilePicker;
    if (!picker) {
      setMessage(
        "实时跟踪需要桌面版 Chrome 或 Edge；当前浏览器可使用“打开文件”读取快照。",
      );
      input.current?.click();
      return;
    }
    try {
      const picked = await picker({
        multiple: true,
        types: [
          {
            description: "文本与 Markdown",
            accept: {
              "text/plain": [".md", ".txt", ".json", ".ts", ".js", ".py"],
            },
          },
        ],
      });
      for (const handle of picked) {
        const file = await handle.getFile(),
          id = await loadFile(file);
        handles.current.set(id, {
          handle,
          modified: file.lastModified,
          size: file.size,
          open: true,
        });
      }
      setWatching([...handles.current.keys()]);
      persistHandles();
      setMessage(
        "每 1.5 秒检查一次文件变化；刷新后可点击“恢复上次文件”重新授权。",
      );
    } catch (error) {
      if ((error as Error).name !== "AbortError") setMessage(String(error));
    }
  };
  useEffect(() => {
    let stopped = false,
      inProgress = false;
    const interval = setInterval(async () => {
      if (inProgress) return;
      inProgress = true;
      try {
        for (const [id, entry] of handles.current) {
          try {
            const file = await entry.handle.getFile();
            if (stopped) return;
            if (handles.current.get(id) !== entry) continue;
            if (
              entry.modified !== file.lastModified ||
              entry.size !== file.size
            ) {
              if (file.size > (entry.open ? 5_000_000 : 20_000_000)) {
                setMessage("正在跟踪的文件过大，无法显示。");
                continue;
              }
              const source = entry.open
                ? new TextDecoder(encoding).decode(await file.arrayBuffer())
                : "";
              if (stopped) return;
              if (entry.group && entry.path)
                setGroups((current) => {
                  const next = new Map(current),
                    resources = new Map(next.get(entry.group!));
                  resources.set(entry.path!, {
                    path: entry.path!,
                    file,
                    handle: entry.handle,
                  });
                  next.set(entry.group!, resources);
                  return next;
                });
              if (entry.open) {
                if (id === selected)
                  pendingScroll.current = {
                    id,
                    x: window.scrollX,
                    y: window.scrollY,
                    source: sourceEditor.current?.scrollTop ?? 0,
                    preview: preview.current?.scrollTop ?? 0,
                  };
                setTabs((current) =>
                  current.map((tab) =>
                    tab.id === id
                      ? { ...tab, source, updated: id !== selected }
                      : tab,
                  ),
                );
              }
              entry.modified = file.lastModified;
              entry.size = file.size;
              setMessage(`${file.name} 已更新。`);
            }
          } catch {
            if (!stopped) {
              handles.current.delete(id);
              setWatching([...handles.current.keys()]);
              persistHandles();
              setMessage("无法继续访问正在跟踪的文件，请重新打开。");
            }
          }
        }
      } finally {
        inProgress = false;
      }
    }, 1500);
    return () => {
      stopped = true;
      clearInterval(interval);
    };
  }, [encoding, setTabs, selected, persistHandles]);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "o") {
        event.preventDefault();
        input.current?.click();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "b") {
        event.preventDefault();
        setOutlineVisible((state) => !state);
      }
      if ((event.ctrlKey || event.metaKey) && /^[1-9]$/.test(event.key)) {
        event.preventDefault();
        const index =
          event.key === "9" ? tabs.length - 1 : Number(event.key) - 1;
        if (tabs[index]) selectTab(tabs[index].id);
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "u") {
        event.preventDefault();
        setMode(mode === "Source" ? "Preview" : "Source");
      }
      if (
        (event.ctrlKey || event.metaKey) &&
        event.shiftKey &&
        event.key.toLowerCase() === "t"
      ) {
        event.preventDefault();
        reopenTab();
      }
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key === "Tab" &&
        tabs.length
      ) {
        event.preventDefault();
        const index = tabs.findIndex((tab) => tab.id === active?.id);
        selectTab(
          tabs[(index + (event.shiftKey ? -1 : 1) + tabs.length) % tabs.length]
            .id,
        );
      }
      if (
        event.key === "F5" ||
        ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "r")
      ) {
        const entry = active && handles.current.get(active.id);
        if (entry && active) {
          event.preventDefault();
          void entry.handle
            .getFile()
            .then(async (file) => {
              if (file.size > 5_000_000) throw new Error("文件超过 5 MB。");
              const source = new TextDecoder(encoding).decode(
                await file.arrayBuffer(),
              );
              entry.modified = file.lastModified;
              entry.size = file.size;
              setTabs((current) =>
                current.map((tab) =>
                  tab.id === active.id ? { ...tab, source } : tab,
                ),
              );
            })
            .catch(() => setMessage("无法重新读取，请打开文件以恢复访问。"));
        }
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [
    tabs,
    active,
    mode,
    encoding,
    setTabs,
    setMode,
    setOutlineVisible,
    selectTab,
    reopenTab,
  ]);
  return (
    <div
      className={`markdown-desk ${dark ? "dark-desk" : ""}`}
      style={{ colorScheme: dark ? "dark" : "light" }}
      onDragOver={(event) => event.preventDefault()}
      onDrop={async (event) => {
        event.preventDefault();
        try {
          const entries = await collectMarkdownDrop(event.dataTransfer);
          await openEntries(
            entries,
            entries.some((entry) => entry.path.includes("/")),
          );
        } catch (error) {
          setMessage(String(error));
        }
      }}
    >
      <div className="markdown-toolbar">
        <input
          hidden
          ref={input}
          type="file"
          multiple
          accept=".md,.txt,.json,.js,.ts,.tsx,.py,.css,.html,.yml"
          onChange={async (event) => {
            for (const file of Array.from(event.target.files ?? []))
              try {
                await loadFile(file);
              } catch (error) {
                setMessage(String(error));
              }
            event.target.value = "";
          }}
        />
        <input
          hidden
          ref={folderInput}
          type="file"
          multiple
          {...{ webkitdirectory: "" }}
          onChange={async (event) => {
            try {
              await openEntries(
                collectMarkdownFiles(Array.from(event.target.files ?? [])),
                true,
              );
            } catch (error) {
              setMessage(String(error));
            }
            event.target.value = "";
          }}
        />
        <button className="button small" onClick={() => input.current?.click()}>
          <FilePlus2 size={14} /> 打开文件
        </button>
        <button className="button small" onClick={openDirectory}>
          打开文件夹
        </button>
        <button className="button small" onClick={openAndWatch}>
          <Eye size={14} /> 打开并实时跟踪
        </button>
        <button
          className="button small"
          onClick={async () => {
            try {
              const saved = await readLocal<
                {
                  id: string;
                  handle: WatchedHandle;
                  group?: string;
                  path?: string;
                  open?: boolean;
                }[]
              >("markdown-handles");
              if (!saved?.length) {
                setMessage("没有可恢复的文件，请先使用“打开并实时跟踪”。");
                return;
              }
              for (const entry of saved) {
                const permission = await entry.handle.requestPermission?.({
                  mode: "read",
                });
                if (permission && permission !== "granted") continue;
                const file = await entry.handle.getFile();
                const open = entry.open ?? true;
                if (file.size > (open ? 5_000_000 : 20_000_000)) continue;
                if (open)
                  await loadFile(
                    file,
                    entry.id,
                    entry.group && entry.path
                      ? { group: entry.group, path: entry.path }
                      : undefined,
                  );
                if (entry.group && entry.path)
                  setGroups((current) => {
                    const next = new Map(current),
                      resources = new Map(next.get(entry.group!));
                    resources.set(entry.path!, {
                      path: entry.path!,
                      file,
                      handle: entry.handle,
                    });
                    next.set(entry.group!, resources);
                    return next;
                  });
                handles.current.set(entry.id, {
                  handle: entry.handle,
                  modified: file.lastModified,
                  size: file.size,
                  group: entry.group,
                  path: entry.path,
                  open,
                });
              }
              setWatching([...handles.current.keys()]);
              if (
                saved.some(
                  (entry) => entry.id === selected && entry.open !== false,
                )
              )
                selectTab(selected);
              setMessage("已恢复允许访问的文件及实时跟踪。");
            } catch {
              setMessage("当前浏览器无法恢复文件权限，请重新打开本地文件。");
            }
          }}
        >
          恢复上次文件
        </button>
        <button className="button small" onClick={reopenTab}>
          恢复关闭标签
        </button>
        <button
          className="icon-button"
          aria-label="新建文档"
          onClick={() => {
            const id = crypto.randomUUID();
            setTabs([
              ...tabs,
              { id, name: "未命名.md", source: "# 一个新灵感\n" },
            ]);
            setSelected(id);
          }}
        >
          <Plus size={16} />
        </button>
        <span className="toolbar-spacer" />
        <div className="segmented">
          {["Source", "Split", "Preview"].map((item) => (
            <button
              className={mode === item ? "active" : ""}
              key={item}
              onClick={() => setMode(item)}
            >
              {zh(item)}
            </button>
          ))}
        </div>
        <button
          className="icon-button"
          aria-label="切换目录"
          onClick={() => setOutlineVisible(!outlineVisible)}
        >
          <PanelLeftClose size={16} />
        </button>
        <button
          className="button small"
          disabled={!active}
          onClick={() =>
            active && download(active.source, active.name, "text/markdown")
          }
        >
          <Download size={14} /> MD
        </button>
        <button
          className="button small"
          disabled={!active}
          onClick={async () => {
            try {
              const bytes = await textToPdf(active.source);
              download(
                new Blob([bytes.slice().buffer], { type: "application/pdf" }),
                `${active.name.replace(/\.[^.]+$/, "")}.pdf`,
              );
            } catch (error) {
              setMessage(
                error instanceof Error ? error.message : "PDF 导出失败。",
              );
            }
          }}
        >
          文本 PDF
        </button>
        <button
          className="icon-button"
          aria-label="打印文档"
          onClick={() => window.print()}
        >
          <Printer size={16} />
        </button>
      </div>
      <div className="document-tabs">
        {tabs.map((tab) => (
          <div className={active?.id === tab.id ? "active" : ""} key={tab.id}>
            <button
              onClick={() => selectTab(tab.id)}
              title={tab.path ?? tab.name}
              aria-label={`${tab.name}${tab.updated ? "（已更新）" : ""}`}
            >
              {watching.includes(tab.id) && <i />}
              {tab.name}
              {tab.updated && <span aria-hidden="true"> *</span>}
            </button>
            <button
              aria-label={`关闭 ${tab.name}`}
              onClick={() => closeTab(tab)}
            >
              <X size={12} />
            </button>
          </div>
        ))}
      </div>
      {active ? (
        <div className="markdown-body">
          {outlineVisible && (
            <aside className="markdown-outline">
              <span className="eyebrow">本文目录</span>
              {headings.map((heading) => (
                <a
                  key={heading.id}
                  href={`#${heading.id}`}
                  style={{ paddingLeft: (heading.level - 1) * 10 }}
                  onClick={() => {
                    if (mode === "Source") setMode("Split");
                  }}
                >
                  {heading.title}
                </a>
              ))}
            </aside>
          )}
          <div className={`markdown-editors mode-${mode.toLowerCase()}`}>
            {mode !== "Preview" && (
              <textarea
                ref={sourceEditor}
                aria-label="Markdown 源码"
                spellCheck={false}
                value={active.source}
                onChange={(event) =>
                  setTabs((current) =>
                    current.map((tab) =>
                      tab.id === active.id
                        ? { ...tab, source: event.target.value }
                        : tab,
                    ),
                  )
                }
              />
            )}
            <article
              className="markdown-rendered"
              ref={preview}
              hidden={mode === "Source"}
            >
              {!isMarkdown(active.name) ? (
                <MarkdownCode
                  source={active.source}
                  language={active.name.split(".").at(-1)?.toLowerCase() ?? ""}
                />
              ) : (
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  skipHtml
                  components={{
                    pre: ({ children }) => (
                      <div className="markdown-pre">{children}</div>
                    ),
                    code: ({ className, children }) =>
                      className || String(children).includes("\n") ? (
                        <MarkdownCode
                          source={String(children).replace(/\n$/, "")}
                          language={className?.replace("language-", "") ?? ""}
                        />
                      ) : (
                        <code>{children}</code>
                      ),
                    p: ({ children }) => (
                      <p className={softBreaks ? "soft-breaks" : ""}>
                        {children}
                      </p>
                    ),
                    img: ({ src, alt }) => (
                      <MarkdownImage
                        file={
                          typeof src === "string"
                            ? relativeEntry(src)?.file
                            : undefined
                        }
                        alt={alt ?? ""}
                      />
                    ),
                    a: ({ href, children }) => (
                      <a
                        href={href}
                        rel="noreferrer noopener"
                        onClick={async (event) => {
                          if (!href) {
                            event.preventDefault();
                            return;
                          }
                          if (
                            href.startsWith("#") ||
                            /^(?:https?:|mailto:)/i.test(href)
                          )
                            return;
                          event.preventDefault();
                          const resource = relativeEntry(href);
                          const resolved =
                            active.path &&
                            resolveMarkdownPath(active.path, href);
                          if (!resource || !active.group || !resolved) {
                            setMessage(
                              "无法读取此相对链接；请打开包含该文件的本地文件夹。",
                            );
                            return;
                          }
                          try {
                            const file = resource.handle
                              ? await resource.handle.getFile()
                              : resource.file;
                            if (isMarkdownImage(resource.path)) {
                              download(
                                file,
                                file.name,
                                file.type || "application/octet-stream",
                              );
                              setMessage(`已下载本地图片 ${file.name}。`);
                              return;
                            }
                            const id = `${active.group}:${resource.path}`;
                            await loadFile(file, id, {
                              group: active.group,
                              path: resource.path,
                            });
                            if (resource.handle)
                              handles.current.set(id, {
                                handle: resource.handle,
                                modified: file.lastModified,
                                size: file.size,
                                group: active.group,
                                path: resource.path,
                                open: true,
                              });
                            setWatching([...handles.current.keys()]);
                            persistHandles();
                            if (resolved.hash)
                              requestAnimationFrame(() =>
                                document
                                  .getElementById(resolved.hash)
                                  ?.scrollIntoView(),
                              );
                          } catch (error) {
                            setMessage(String(error));
                          }
                        }}
                      >
                        {children}
                      </a>
                    ),
                    ...Object.fromEntries(
                      [1, 2, 3, 4, 5, 6].map((level) => [
                        `h${level}`,
                        ({
                          children,
                          node,
                        }: {
                          children?: React.ReactNode;
                          node?: { position?: { start: { line: number } } };
                        }) => {
                          const props = {
                            id: headings.find(
                              (heading) =>
                                heading.line === node?.position?.start.line,
                            )?.id,
                            children,
                          };
                          return level === 1 ? (
                            <h1 {...props} />
                          ) : level === 2 ? (
                            <h2 {...props} />
                          ) : level === 3 ? (
                            <h3 {...props} />
                          ) : level === 4 ? (
                            <h4 {...props} />
                          ) : level === 5 ? (
                            <h5 {...props} />
                          ) : (
                            <h6 {...props} />
                          );
                        },
                      ]),
                    ),
                  }}
                >
                  {active.source}
                </ReactMarkdown>
              )}
            </article>
          </div>
        </div>
      ) : (
        <div className="no-results">
          <h3>在这里，记下下一个灵感。</h3>
          <button
            className="button"
            onClick={() => {
              setTabs([
                { id: "welcome", name: "sample.md", source: markdownSample },
              ]);
              setSelected("welcome");
            }}
          >
            打开示例
          </button>
        </div>
      )}
      <div className="markdown-status">
        <span role="status">
          {message ||
            (active && watching.includes(active.id)
              ? "● 实时跟踪 · 1.5 秒"
              : "○ 本地快照 · 编辑自动保存在浏览器中")}
        </span>
        <div>
          <Field label="预览主题">
            <select
              value={theme}
              onChange={(event) => setTheme(event.target.value)}
            >
              <option value="auto">跟随系统</option>
              <option value="light">浅色</option>
              <option value="dark">深色</option>
            </select>
          </Field>
          <Field label="字符编码">
            <select
              value={encoding}
              onChange={(event) => setEncoding(event.target.value)}
            >
              <option value="utf-8">UTF-8</option>
              <option value="utf-16le">UTF-16</option>
              <option value="shift_jis">Shift JIS</option>
            </select>
          </Field>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={dark}
              onChange={(event) =>
                setTheme(event.target.checked ? "dark" : "light")
              }
            />{" "}
            深色模式
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={softBreaks}
              onChange={(event) => setSoftBreaks(event.target.checked)}
            />
            保留单次换行
          </label>
        </div>
      </div>
      <p className="help-note">
        支持 GFM 表格、任务列表与代码块。禁用原始 HTML
        和远程图片；打开或拖入文件夹可读取相对路径图片与文本链接，在此编辑不会覆盖源文件。单文本
        5 MB、单图片 20 MB、资源合计 64 MB，一次最多打开 100
        个文本。Ctrl+Tab／Ctrl+Shift+T
        在独立应用窗口中效果最佳，普通浏览器可能优先处理这些快捷键。
      </p>
    </div>
  );
}
