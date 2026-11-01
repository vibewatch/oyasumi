"use client";

import {
  cloneElement,
  isValidElement,
  useCallback,
  useMemo,
  useSyncExternalStore,
  useState,
  useEffect,
  useRef,
} from "react";
import { Download, RotateCcw, RotateCw, Shuffle } from "lucide-react";
import {
  download,
  svgToPng,
  svgToCanvas,
  canvasBlob,
  exportPsd,
  exportLayerZip,
  type SvgLayer,
} from "@/lib/export";
import { newSeed } from "@/lib/random";
import { zh } from "@/lib/locale";
import { encodeProject, decodeProject } from "@/lib/share";

const listeners = new Set<() => void>();
const fallback = new Map<string, string>();
function subscribe(callback: () => void) {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}
function readStorage(key: string) {
  try {
    return fallback.get(key) ?? window.localStorage.getItem(key);
  } catch {
    return fallback.get(key) ?? null;
  }
}

export function useStoredState<T>(key: string, initial: T) {
  const serializedInitial = JSON.stringify(initial);
  const raw = useSyncExternalStore(
    subscribe,
    () => readStorage(key) ?? serializedInitial,
    () => serializedInitial,
  );
  const value = useMemo(() => {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return JSON.parse(serializedInitial) as T;
    }
  }, [raw, serializedInitial]);
  const setValue = useCallback(
    (next: T | ((current: T) => T)) => {
      let current: T;
      try {
        current = JSON.parse(readStorage(key) ?? serializedInitial) as T;
      } catch {
        current = JSON.parse(serializedInitial) as T;
      }
      const updated =
        typeof next === "function"
          ? (next as (current: T) => T)(current)
          : next;
      const serialized = JSON.stringify(updated);
      fallback.set(key, serialized);
      try {
        window.localStorage.setItem(key, serialized);
        fallback.delete(key);
      } catch {
        /* Memory fallback keeps the workspace usable when storage is full or disabled. */
      }
      listeners.forEach((listener) => listener());
    },
    [key, serializedInitial],
  );
  return [value, setValue] as const;
}

export function useHistory<T>(initial: T) {
  const [history, setHistory] = useState({
    past: [] as T[],
    present: initial,
    future: [] as T[],
  });
  const set = (next: T | ((value: T) => T)) =>
    setHistory((state) => ({
      past: [...state.past.slice(-39), state.present],
      present:
        typeof next === "function"
          ? (next as (value: T) => T)(state.present)
          : next,
      future: [],
    }));
  const undo = () =>
    setHistory((state) =>
      state.past.length
        ? {
            past: state.past.slice(0, -1),
            present: state.past.at(-1)!,
            future: [state.present, ...state.future],
          }
        : state,
    );
  const redo = () =>
    setHistory((state) =>
      state.future.length
        ? {
            past: [...state.past, state.present],
            present: state.future[0],
            future: state.future.slice(1),
          }
        : state,
    );
  return {
    value: history.present,
    set,
    undo,
    redo,
    canUndo: !!history.past.length,
    canRedo: !!history.future.length,
  };
}

export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
}) {
  const translatedLabel = zh(label);
  const control =
    isValidElement<{ "aria-label"?: string }>(children) &&
    ["input", "select", "textarea"].includes(String(children.type))
      ? cloneElement(children, {
          "aria-label": children.props["aria-label"] ?? translatedLabel,
        })
      : children;
  return (
    <label className="field">
      <span className="field-label">{translatedLabel}</span>
      {control}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Slider({
  label,
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  unit = "",
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
}) {
  return (
    <label className="field slider-field">
      <span className="field-label">
        {zh(label)}
        <output>
          {value}
          {unit}
        </output>
      </span>
      <input
        aria-label={zh(label)}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}
export function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: (string | { value: string; label: string })[];
}) {
  return (
    <Field label={label}>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((entry) =>
          typeof entry === "string" ? (
            <option key={entry} value={entry}>
              {zh(entry)}
            </option>
          ) : (
            <option key={entry.value} value={entry.value}>
              {zh(entry.label)}
            </option>
          ),
        )}
      </select>
    </Field>
  );
}
export function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="control-section">
      <h3>{zh(title)}</h3>
      {children}
    </section>
  );
}
export function SeedField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field label="随机种子" hint="使用相同的种子和设置，可以重现相同结果。">
      <div className="input-group">
        <input
          aria-label="随机种子"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          className="icon-button"
          aria-label="随机生成种子"
          onClick={() => onChange(newSeed())}
        >
          <Shuffle size={16} />
        </button>
      </div>
    </Field>
  );
}
export function HistoryButtons({
  undo,
  redo,
  canUndo,
  canRedo,
}: {
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}) {
  return (
    <div className="button-row">
      <button className="button small" onClick={undo} disabled={!canUndo}>
        <RotateCcw size={14} /> 撤销
      </button>
      <button className="button small" onClick={redo} disabled={!canRedo}>
        <RotateCw size={14} /> 重做
      </button>
    </div>
  );
}
export function SvgExport({
  svg,
  rasterSvg,
  name,
  width,
  height,
  layers,
  jpeg = false,
  scales = ["1", "2", "4"],
  initialScale = "1",
}: {
  svg: string;
  rasterSvg?: string;
  name: string;
  width: number;
  height: number;
  layers?: SvgLayer[];
  jpeg?: boolean;
  scales?: string[];
  initialScale?: string;
}) {
  const [status, setStatus] = useState("");
  const [scale, setScale] = useState(initialScale);
  const [busy, setBusy] = useState(false);
  const imageSvg = rasterSvg ?? svg;
  const run = async (action: () => Promise<void>, success: string) => {
    setBusy(true);
    setStatus("正在导出……");
    try {
      await action();
      setStatus(success);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "导出失败。");
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    await run(
      () =>
        svgToPng(
          imageSvg,
          width * Number(scale),
          height * Number(scale),
          `${name}.png`,
        ),
      "PNG 已下载。",
    );
  };
  return (
    <div className="export-controls">
      <div className="button-row">
        <button className="button primary" disabled={busy} onClick={save}>
          <Download size={15} /> PNG
        </button>
        <button
          className="button"
          onClick={() => {
            download(svg, `${name}.svg`, "image/svg+xml");
            setStatus("SVG 已下载。");
          }}
        >
          SVG
        </button>
      </div>
      <Select
        label="位图倍率（PNG／JPEG）"
        value={scale}
        onChange={setScale}
        options={scales}
      />
      <div className="button-row">
        <button
          className="button small"
          disabled={busy}
          onClick={() =>
            run(async () => {
              if (
                !navigator.clipboard?.write ||
                typeof ClipboardItem === "undefined"
              )
                throw new Error("当前浏览器不支持复制图片，请下载 PNG。");
              const blob = await canvasBlob(
                await svgToCanvas(imageSvg, width, height),
              );
              await navigator.clipboard.write([
                new ClipboardItem({ "image/png": blob }),
              ]);
            }, "图片已复制。")
          }
        >
          复制图片
        </button>
        {jpeg && (
          <button
            className="button small"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const canvas = await svgToCanvas(
                  imageSvg,
                  width * Number(scale),
                  height * Number(scale),
                );
                const ctx = canvas.getContext("2d")!;
                ctx.globalCompositeOperation = "destination-over";
                ctx.fillStyle = "#fff";
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                download(await canvasBlob(canvas, "image/jpeg"), `${name}.jpg`);
              }, "JPEG 已下载。")
            }
          >
            JPEG
          </button>
        )}
        {layers && (
          <>
            <button
              className="button small"
              disabled={busy}
              onClick={() =>
                run(
                  () => exportPsd(imageSvg, layers, width, height, name),
                  "分层 PSD 已下载。",
                )
              }
            >
              PSD
            </button>
            <button
              className="button small"
              disabled={busy}
              onClick={() =>
                run(
                  () =>
                    exportLayerZip(svg, layers, width, height, name, imageSvg),
                  "图层 ZIP 已下载。",
                )
              }
            >
              图层 ZIP
            </button>
          </>
        )}
      </div>
      <small role="status">
        {status || `${width} × ${height} 像素 · 本地生成`}
      </small>
    </div>
  );
}
export function ProjectActions<T>({
  value,
  name,
  onLoad,
  validate,
  getValue,
}: {
  value: T;
  name: string;
  onLoad: (value: T) => void;
  validate: (input: unknown) => input is T;
  getValue?: () => T;
}) {
  const [message, setMessage] = useState("");
  const restored = useRef("");
  useEffect(() => {
    const restore = () => {
      const encoded =
        new URLSearchParams(location.hash.slice(1)).get("project") ?? "";
      if (encoded === restored.current) return;
      restored.current = encoded;
      if (!encoded) return;
      try {
        const project = decodeProject(encoded);
        if (project.tool !== name || !validate(project.data))
          throw new Error("分享项目与当前工具不兼容。");
        onLoad(project.data);
        queueMicrotask(() => setMessage("已从分享链接恢复项目。"));
      } catch {
        queueMicrotask(() =>
          setMessage("分享链接无效或超过大小限制，请打开项目文件。"),
        );
      }
    };
    restore();
    window.addEventListener("hashchange", restore);
    return () => window.removeEventListener("hashchange", restore);
  }, [name, onLoad, validate]);
  return (
    <>
      <div className="button-row">
        <button
          className="button small"
          onClick={() =>
            download(
              JSON.stringify(
                { version: 1, tool: name, data: getValue?.() ?? value },
                null,
                2,
              ),
              `${name}.json`,
              "application/json",
            )
          }
        >
          保存项目
        </button>
        <label className="button small file-button">
          打开项目
          <input
            type="file"
            accept=".json"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              try {
                if (file.size > 20_000_000)
                  throw new Error("项目文件不能超过 20 MB。");
                const project = JSON.parse(await file.text());
                if (project.tool !== name || !validate(project.data))
                  throw new Error("此项目与当前工具不兼容。");
                onLoad(project.data);
                setMessage("项目已加载。");
              } catch (error) {
                setMessage(
                  error instanceof Error ? error.message : "项目文件无效。",
                );
              }
              event.target.value = "";
            }}
          />
        </label>
        <button
          className="button small"
          onClick={async () => {
            try {
              const url = new URL(location.href);
              url.hash = `project=${encodeProject(name, getValue?.() ?? value)}`;
              await navigator.clipboard.writeText(url.href);
              setMessage(
                "分享链接已复制。链接包含项目数据，请仅与可信的人分享。",
              );
            } catch (error) {
              setMessage(
                error instanceof Error
                  ? error.message
                  : "无法复制链接，请保存项目文件。",
              );
            }
          }}
        >
          复制分享链接
        </button>
      </div>
      <small role="status">{message}</small>
    </>
  );
}
