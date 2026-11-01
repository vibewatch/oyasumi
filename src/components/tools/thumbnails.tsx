"use client";

import { useState } from "react";
import { ImagePlus, Shuffle, X } from "lucide-react";
import { thumbnailSvg } from "@/lib/graphics";
import { newSeed } from "@/lib/random";
import { readDataUrl, canvasBlob, download, svgToCanvas } from "@/lib/export";
import {
  Field,
  Section,
  SeedField,
  Select,
  SvgExport,
  useStoredState,
  ProjectActions,
} from "../ui";
import SvgPreview from "../svg-preview";

const sizes: Record<string, [number, number]> = {
  "YouTube / 16:9": [1280, 720],
  "Square / 1:1": [1080, 1080],
  "Social / 4:5": [1080, 1350],
  "Steam capsule": [616, 353],
  "DLsite cover": [560, 420],
  "YouTube banner": [2560, 1440],
  "Short video / 9:16": [1080, 1920],
  "X header": [1500, 500],
  "Twitch banner": [1200, 480],
  "Steam header": [920, 430],
};
export default function Thumbnails() {
  const [settings, set] = useStoredState("oy-thumbnail", {
    title: "一点灵感，\n一个全新世界。",
    subtitle: "今天，创造一点美好",
    seed: "OY-COVER",
    format: "YouTube / 16:9",
    batchSize: "12",
  });
  const [selected, setSelected] = useState(0);
  const [image, setImage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [width, height] = sizes[settings.format];
  const batchSize = Number(settings.batchSize ?? "12");
  const make = (
    variant: number,
    part?: "background" | "decorations" | "title" | "subtitle",
  ) =>
    thumbnailSvg(
      settings.title,
      settings.subtitle,
      settings.seed,
      variant,
      width,
      height,
      image,
      part,
    );
  const project = { ...settings, selected, image };
  const validate = (input: unknown): input is typeof project => {
    if (!input || typeof input !== "object") return false;
    const value = input as typeof project;
    return (
      typeof value.title === "string" &&
      value.title.length <= 100 &&
      typeof value.subtitle === "string" &&
      value.subtitle.length <= 90 &&
      typeof value.seed === "string" &&
      value.seed.length <= 512 &&
      Object.hasOwn(sizes, value.format) &&
      ["6", "12", "24", "48"].includes(value.batchSize) &&
      Number.isInteger(value.selected) &&
      value.selected >= 0 &&
      value.selected < Number(value.batchSize) &&
      typeof value.image === "string" &&
      value.image.length < 18_000_000 &&
      (!value.image ||
        /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(
          value.image,
        ))
    );
  };
  const exportBatch = async () => {
    setBusy(true);
    setError("");
    try {
      const { zipSync } = await import("fflate");
      const files: Record<string, Uint8Array> = {};
      for (let i = 0; i < batchSize; i++) {
        files[`thumbnail-${String(i + 1).padStart(2, "0")}.png`] =
          new Uint8Array(
            await (
              await canvasBlob(await svgToCanvas(make(i), width, height))
            ).arrayBuffer(),
          );
      }
      download(new Blob([zipSync(files).slice().buffer]), "thumbnails.zip");
    } catch (error) {
      setError(error instanceof Error ? error.message : "批量导出失败。");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="generator-layout">
      <aside className="control-panel">
        <Section title="让标题更醒目">
          <Field label="标题">
            <textarea
              maxLength={100}
              rows={3}
              value={settings.title}
              onChange={(event) =>
                set({ ...settings, title: event.target.value })
              }
            />
          </Field>
          <Field label="副标题">
            <input
              maxLength={90}
              value={settings.subtitle}
              onChange={(event) =>
                set({ ...settings, subtitle: event.target.value })
              }
            />
          </Field>
          <Select
            label="尺寸规格"
            value={settings.format}
            onChange={(format) => set({ ...settings, format })}
            options={Object.keys(sizes)}
          />
          <Select
            label="生成数量"
            value={settings.batchSize ?? "12"}
            options={["6", "12", "24", "48"]}
            onChange={(batchSize) => {
              set({ ...settings, batchSize });
              setSelected(0);
            }}
          />
        </Section>
        <Section title="自定义封面">
          <label className="button wide file-button">
            <ImagePlus size={16} /> 添加背景图片
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                try {
                  if (file.size > 12_000_000)
                    throw new Error("请选择小于 12 MB 的图片。");
                  setImage(await readDataUrl(file));
                  setError("");
                } catch (error) {
                  setError(String(error));
                }
              }}
            />
          </label>
          {image && (
            <button className="button small" onClick={() => setImage("")}>
              <X size={14} /> 移除图片
            </button>
          )}
          <small role="alert">{error}</small>
          <SeedField
            value={settings.seed}
            onChange={(seed) => set({ ...settings, seed })}
          />
          <button
            className="button primary wide"
            onClick={() => set({ ...settings, seed: newSeed() })}
          >
            <Shuffle size={16} /> 生成 {batchSize} 种方案
          </button>
        </Section>
        <Section title="导出封面">
          <SvgExport
            svg={make(selected)}
            name="thumbnail"
            width={width}
            height={height}
            jpeg
            layers={(
              ["background", "decorations", "title", "subtitle"] as const
            ).map((part, i) => ({
              name: ["背景图片与底色", "装饰", "标题", "副标题"][i],
              svg: make(selected, part),
            }))}
          />
          <button
            className="button small wide"
            disabled={busy}
            onClick={exportBatch}
          >
            {busy ? "正在生成 ZIP……" : "批量 PNG ZIP"}
          </button>
          <ProjectActions
            value={project}
            name="thumbnail"
            validate={validate}
            onLoad={(value) => {
              set({
                title: value.title,
                subtitle: value.subtitle,
                seed: value.seed,
                format: value.format,
                batchSize: value.batchSize,
              });
              setImage(value.image);
              setSelected(value.selected);
            }}
          />
          <small>
            原创程序化设计。背景图片仅保留在当前标签页；可保存项目备份。
          </small>
        </Section>
      </aside>
      <div className="workspace-main">
        <div className="canvas-toolbar">
          <span>你的下一张封面</span>
          <span>
            {width} × {height} px
          </span>
        </div>
        <SvgPreview
          svg={make(selected)}
          label="选中的封面设计"
          width={width}
          height={height}
        />
        <div className="batch-heading">
          <h3>{batchSize} 种设计方向</h3>
          <span>选择一种构图，继续自由创作</span>
        </div>
        <div className="thumbnail-grid">
          {Array.from({ length: batchSize }, (_, i) => (
            <button
              key={i}
              className={`thumbnail-card ${i === selected ? "active" : ""}`}
              aria-label={`选择封面 ${i + 1}`}
              aria-pressed={i === selected}
              onClick={() => setSelected(i)}
            >
              <div dangerouslySetInnerHTML={{ __html: make(i) }} />
              <span>
                方案 {String(i + 1).padStart(2, "0")}
                {i === selected ? " · 已选择" : ""}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
