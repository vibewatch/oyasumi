"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Shuffle, Trash2 } from "lucide-react";
import { bubbleSvg, bubbleTypes, type BubbleOptions } from "@/lib/graphics";
import BubbleEditor from "../bubble-editor";
import BubbleWorkshop from "../bubble-workshop";
import { bubbleStyleControls } from "@/lib/bubble-artwork";
import {
  bubbleGeometry,
  bubbleNodes,
  bubbleTails,
  type BubbleTail,
} from "@/lib/bubble-detail";
import {
  initialBubble,
  tailTypes,
  validBubbleSettings,
  aimBubbleTail,
  applyBubbleVoice,
  bubbleVoicePresets,
  flipBubble,
} from "@/lib/bubble-project";
import { canvasBlob, download, svgToCanvas } from "@/lib/export";
import {
  canOutlineBubbleText,
  loadDefaultBubbleFont,
  registerBubbleFont,
} from "@/lib/bubble-font";
import { bubbleLineStyles } from "@/lib/bubble-stroke";
import PanelTransfer from "../panel-transfer";
import {
  Field,
  Section,
  SeedField,
  Slider,
  SvgExport,
  HistoryButtons,
  ProjectActions,
  Select,
  useStoredState,
} from "../ui";
import { newSeed } from "@/lib/random";
import { zh } from "@/lib/locale";

const initial = initialBubble;
const shapePreviews = Object.fromEntries(
  bubbleTypes.map((type) => [
    type,
    bubbleSvg({ ...initial, type, text: "", showText: false }),
  ]),
);
export default function Bubbles() {
  const [, refreshFont] = useState(0);
  const [pageEditing, setPageEditing] = useState(false);
  const [fontStatus, setFontStatus] = useState("正在载入本地中文字形……");
  const [userFontLoaded, setUserFontLoaded] = useState(false);
  useEffect(() => {
    let active = true;
    void loadDefaultBubbleFont()
      .then(() => {
        if (active) setFontStatus("已载入本地思源黑体，SVG 字形可转路径。");
      })
      .catch((error) => {
        if (active)
          setFontStatus(
            `默认字体载入失败，暂用系统字体。${error instanceof Error ? `（${error.message}）` : ""}`,
          );
      });
    return () => {
      active = false;
    };
  }, []);
  const [stored, set] = useStoredState("oy-bubbles", initial);
  const settings = useMemo(
    () => ({
      ...(validBubbleSettings(stored) ? stored : initial),
      detailVersion: 1,
    }),
    [stored],
  );
  const [handles, setHandles] = useState(true),
    [textVisible, setTextVisible] = useState(true),
    [editMode, setEditMode] = useState("尾巴");
  const [past, setPast] = useState<BubbleOptions[]>([]),
    [future, setFuture] = useState<BubbleOptions[]>([]);
  const [tailIndex, setTailIndex] = useState(0),
    [message, setMessage] = useState(""),
    [zipBusy, setZipBusy] = useState(false),
    [zipScale, setZipScale] = useState("2");
  const commit = useCallback(
    (next: BubbleOptions) => {
      if (JSON.stringify(next) === JSON.stringify(settings)) return;
      if (!validBubbleSettings(next)) {
        setMessage("设置无效，未应用。");
        return;
      }
      setPast((current) => [...current.slice(-39), settings]);
      setFuture([]);
      set(next);
    },
    [settings, set],
  );
  const undo = useCallback(() => {
    if (!past.length) return;
    setFuture((current) => [settings, ...current]);
    set(past.at(-1)!);
    setPast(past.slice(0, -1));
  }, [past, settings, set]);
  const redo = useCallback(() => {
    if (!future.length) return;
    setPast((current) => [...current, settings]);
    set(future[0]);
    setFuture(future.slice(1));
  }, [future, settings, set]);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (
        event.target instanceof Element &&
        event.target.closest("input,textarea,select,[contenteditable=true]")
      )
        return;
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && (key === "z" || key === "y")) {
        event.preventDefault();
        if (key === "y" || event.shiftKey) redo();
        else undo();
      } else if (!event.ctrlKey && !event.metaKey && !event.altKey) {
        if (key === "h") setHandles((value) => !value);
        if (key === "t") setTextVisible((value) => !value);
      }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [undo, redo]);
  const update = (patch: Partial<BubbleOptions>) =>
    commit({
      ...settings,
      ...(settings.autoFit !== false &&
      [
        "text",
        "fontSize",
        "padding",
        "vertical",
        "verticalCombine",
        "roundness",
        "charactersPerLine",
        "fontFamily",
        "fontBold",
        "lineSpacing",
        "letterSpacing",
        "noise",
        "noiseScale",
        "variation",
        "spikeLength",
        "innerRound",
        "shapeDepth",
        "cornerRadius",
        "edgeRoughness",
        "innerWhite",
        "shapeRotation",
        "squareness",
        "spikeCurve",
        "irregularity",
        "cornerReach",
        "eggShape",
        "handDrawn",
        "wobble",
        "strokeSeed",
      ].some((key) => key in patch)
        ? { bodyWidth: undefined, bodyHeight: undefined }
        : {}),
      ...([
        "type",
        "seed",
        "pointCount",
        "variation",
        "irregularity",
        "cornerReach",
      ].some((key) => key in patch)
        ? {
            nodes: undefined,
            ...(settings.autoFit !== false
              ? { bodyWidth: undefined, bodyHeight: undefined }
              : {}),
          }
        : {}),
      ...(patch.type !== undefined && patch.type !== settings.type
        ? {
            pointCount: undefined,
            shapeDepth: undefined,
            cornerRadius: undefined,
          }
        : {}),
      ...patch,
    });
  const geometry = bubbleGeometry(settings),
    svg = bubbleSvg(settings);
  const tails = bubbleTails(settings, geometry.textBoxes[0]),
    activeTail = Math.min(tailIndex, tails.length - 1),
    tail = tails[activeTail];
  const updateTail = (patch: Partial<BubbleTail>) =>
    update({
      tails: tails.map((entry, i) =>
        i === activeTail
          ? {
              ...entry,
              ...patch,
              ...("angle" in patch ? { followTip: false } : {}),
            }
          : entry,
      ),
    });
  const tailRoot = geometry.tailHandles.find(
      (handle) => handle.id === tail?.id,
    ),
    tailLength =
      tail && tailRoot
        ? Math.hypot(tail.x - tailRoot.x, tail.y - tailRoot.y)
        : 0,
    tailDirection =
      tail && tailRoot
        ? ((Math.atan2(tail.y - tailRoot.y, tail.x - tailRoot.x) * 180) /
            Math.PI +
            360) %
          360
        : 0;
  const moveTail = (direction: number, length: number) => {
    if (tail) commit(aimBubbleTail(settings, tail.id, direction, length));
  };
  return (
    <div className="generator-layout bubble-layout">
      <aside className="control-panel">
        <Section title="为每种情绪选个形状">
          <div className="shape-grid">
            {bubbleTypes.map((type) => (
              <button
                key={type}
                className={`shape-button ${type === settings.type ? "active" : ""}`}
                onClick={() => update({ type })}
              >
                <div
                  dangerouslySetInnerHTML={{
                    __html: shapePreviews[type],
                  }}
                />
                <span>{zh(type)}</span>
              </button>
            ))}
          </div>
        </Section>
        <Section title="声调预设">
          <div className="button-row">
            {bubbleVoicePresets.map((preset) => (
              <button
                key={preset.value}
                className="button small"
                onClick={() => commit(applyBubbleVoice(settings, preset.value))}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <Slider
            label="声调强度"
            value={settings.voiceIntensity ?? 50}
            onChange={(intensity) =>
              commit(
                applyBubbleVoice(
                  settings,
                  settings.voicePreset ?? "plain",
                  intensity,
                ),
              )
            }
          />
        </Section>
        <Section title="为对白赋形">
          <Field label="对白">
            <textarea
              value={settings.text}
              maxLength={4000}
              rows={4}
              onChange={(event) => update({ text: event.target.value })}
            />
          </Field>
          <Slider
            label="文字大小"
            value={settings.fontSize}
            min={10}
            max={120}
            unit=" px"
            onChange={(fontSize) => update({ fontSize })}
          />
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.fontBold ?? false}
              onChange={(event) => update({ fontBold: event.target.checked })}
            />
            粗体文字
          </label>
          <Slider
            label="行间距"
            value={settings.lineSpacing ?? 35}
            min={0}
            max={150}
            unit="%"
            onChange={(lineSpacing) => update({ lineSpacing })}
          />
          <Slider
            label="字间距"
            value={settings.letterSpacing ?? 0}
            min={-15}
            max={60}
            unit="%"
            onChange={(letterSpacing) => update({ letterSpacing })}
          />
          <Slider
            label="文字左右位置"
            value={settings.textX ?? 0}
            min={-200}
            max={200}
            onChange={(textX) => update({ textX })}
          />
          <Slider
            label="文字上下位置"
            value={settings.textY ?? 0}
            min={-200}
            max={200}
            onChange={(textY) => update({ textY })}
          />
          <Field label="文字颜色">
            <input
              type="color"
              value={settings.textColor ?? settings.color}
              onChange={(event) =>
                update({ textColor: event.target.value, autoTextColor: false })
              }
            />
          </Field>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.autoTextColor ?? true}
              onChange={(event) =>
                update({ autoTextColor: event.target.checked })
              }
            />
            自动文字颜色
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.vertical}
              onChange={(event) => update({ vertical: event.target.checked })}
            />{" "}
            竖排文字
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.showText}
              onChange={(event) => update({ showText: event.target.checked })}
            />{" "}
            导出包含文字
          </label>
          {settings.vertical && (
            <>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={settings.verticalCombine !== false}
                  onChange={(event) =>
                    update({ verticalCombine: event.target.checked })
                  }
                />
                竖排数字与标点组合
              </label>
              <Select
                label="竖排各列对齐"
                value={settings.verticalAlign ?? "top"}
                onChange={(value) =>
                  update({ verticalAlign: value as "top" | "center" })
                }
                options={[
                  { value: "top", label: "顶端对齐" },
                  { value: "center", label: "居中对齐" },
                ]}
              />
            </>
          )}
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.outlineText !== false}
              onChange={(event) =>
                update({ outlineText: event.target.checked })
              }
            />
            SVG 文字转路径
          </label>
          <Slider
            label="每行字数"
            value={settings.charactersPerLine ?? (settings.vertical ? 10 : 14)}
            min={0}
            max={80}
            onChange={(charactersPerLine) => update({ charactersPerLine })}
          />
          <small>每行字数为 0 时仅按手动换行排版。</small>
          <Slider
            label="正圆程度"
            value={settings.roundness ?? 0}
            onChange={(roundness) => update({ roundness })}
          />
          <Select
            label="字体"
            value={settings.fontFamily ?? "Noto Sans SC"}
            onChange={(fontFamily) => update({ fontFamily })}
            options={[
              { value: "serif", label: "衬线体" },
              { value: "Noto Sans SC", label: "思源黑体" },
              { value: "sans-serif", label: "系统黑体" },
              { value: "monospace", label: "等宽体" },
              {
                value: "用户字体",
                label: userFontLoaded ? "已导入的字体" : "自定义字体（需导入）",
              },
            ]}
          />
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.autoFit ?? true}
              onChange={(event) =>
                update({
                  autoFit: event.target.checked,
                  bodyWidth: event.target.checked
                    ? undefined
                    : geometry.textBoxes[0].rx * 2,
                  bodyHeight: event.target.checked
                    ? undefined
                    : geometry.textBoxes[0].ry * 2,
                })
              }
            />
            边框随文字自适应
          </label>
          {settings.autoFit === false && (
            <>
              <Slider
                label="气泡本体宽度"
                value={settings.bodyWidth!}
                min={40}
                max={Math.max(2000, Math.ceil(settings.bodyWidth!))}
                onChange={(bodyWidth) => update({ bodyWidth })}
              />
              <Slider
                label="气泡本体高度"
                value={settings.bodyHeight!}
                min={40}
                max={Math.max(2000, Math.ceil(settings.bodyHeight!))}
                onChange={(bodyHeight) => update({ bodyHeight })}
              />
            </>
          )}
          <label className="button small file-button">
            导入字体
            <input
              type="file"
              accept=".ttf,.otf,.woff,.woff2"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                try {
                  if (file.size > 20_000_000)
                    throw new Error("字体文件不能超过 20 MB。");
                  await registerBubbleFont(
                    new Uint8Array(await file.arrayBuffer()),
                    "用户字体",
                  );
                  setUserFontLoaded(true);
                  refreshFont((value) => value + 1);
                  setFontStatus(
                    "自定义字体仅保留在当前标签页，关闭后需重新导入。",
                  );
                  update({ fontFamily: "用户字体" });
                } catch {
                  setFontStatus(
                    "无法载入字体，请选择小于 20 MB 的有效 TTF／OTF／WOFF／WOFF2 文件。",
                  );
                }
              }}
            />
          </label>
          <small role="status">
            {settings.fontFamily === "用户字体" && !userFontLoaded
              ? "自定义字体未载入，暂用思源黑体，请重新导入字体文件。"
              : fontStatus}
          </small>
          <small>自动换行并避让行首标点；空行可分成最多四个连结气泡。</small>
          <HistoryButtons
            undo={undo}
            redo={redo}
            canUndo={!!past.length}
            canRedo={!!future.length}
          />
        </Section>
        <Section title="轮廓与连结">
          <Slider
            label="轮廓旋转"
            value={settings.shapeRotation ?? 0}
            min={-90}
            max={90}
            unit="°"
            onChange={(shapeRotation) => update({ shapeRotation })}
          />
          <Slider
            label="轮廓角度不规则度"
            value={settings.irregularity ?? 0}
            min={0}
            max={100}
            onChange={(irregularity) => update({ irregularity })}
          />
          <Select
            label="画布编辑模式"
            value={editMode}
            onChange={setEditMode}
            options={["尾巴", "轮廓"]}
          />
          <Slider
            label="轮廓点数量"
            value={settings.pointCount ?? bubbleNodes(settings).length}
            min={3}
            max={
              settings.type === "Urchin"
                ? 220
                : settings.type === "Tremble"
                  ? 140
                  : 64
            }
            onChange={(pointCount) => update({ pointCount })}
          />
          <Slider
            label="大小变化"
            value={settings.variation ?? 20}
            onChange={(variation) => update({ variation })}
          />
          {["Spike", "Explosion"].includes(settings.type) && (
            <>
              <Slider
                label="尖角弯曲"
                value={settings.spikeCurve ?? 0}
                min={-40}
                max={100}
                onChange={(spikeCurve) => update({ spikeCurve })}
              />
              <Slider
                label="尖角长度"
                value={settings.spikeLength ?? 60}
                onChange={(spikeLength) => update({ spikeLength })}
              />
              <Slider
                label="内侧圆度"
                value={settings.innerRound ?? 20}
                onChange={(innerRound) => update({ innerRound })}
              />
            </>
          )}
          {(bubbleStyleControls[settings.type] ?? []).map(
            ([key, label, min, max, fallback]) => (
              <Slider
                key={key}
                label={label}
                min={min}
                max={max}
                value={
                  typeof settings[key] === "number"
                    ? (settings[key] as number)
                    : fallback
                }
                onChange={(value) => update({ [key]: value })}
              />
            ),
          )}
          <Slider
            label="噪声颗粒"
            value={settings.noiseScale ?? 4}
            min={1}
            max={16}
            onChange={(noiseScale) => update({ noiseScale })}
          />
          <button
            className="button small"
            onClick={() => update({ noiseSeed: newSeed() })}
          >
            只重抽噪声
          </button>
          <button
            className="button small"
            onClick={() => commit(flipBubble(settings))}
          >
            水平翻转
          </button>
          <Slider
            label="轮廓摆动"
            value={settings.wobble ?? 0}
            onChange={(wobble) => update({ wobble })}
          />
          <Slider
            label="手绘重描强度"
            value={settings.handDrawn ?? 0}
            onChange={(handDrawn) => update({ handDrawn })}
          />
          <button
            className="button small"
            disabled={
              !settings.handDrawn &&
              !settings.wobble &&
              !["handdrawn", "brush", "tapered"].includes(
                settings.lineStyle ?? "",
              )
            }
            onClick={() => update({ strokeSeed: newSeed() })}
          >
            只重描手绘
          </button>
          <button
            className="button small"
            onClick={() =>
              update({
                nodes: undefined,
                bodyWidth:
                  settings.autoFit === false ? settings.bodyWidth : undefined,
                bodyHeight:
                  settings.autoFit === false ? settings.bodyHeight : undefined,
              })
            }
          >
            还原手动轮廓
          </button>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.linked ?? false}
              onChange={(event) => update({ linked: event.target.checked })}
            />
            连结气泡
          </label>
          {settings.linked && (
            <>
              <Slider
                label="连结方向"
                value={settings.linkAngle ?? 90}
                min={-180}
                max={180}
                onChange={(linkAngle) => update({ linkAngle })}
              />
              <Slider
                label="重叠比例"
                value={settings.linkOverlap ?? 15}
                min={0}
                max={80}
                onChange={(linkOverlap) => update({ linkOverlap })}
              />
              <Slider
                label="连结粗细"
                value={settings.linkWidth ?? 25}
                min={1}
                max={100}
                onChange={(linkWidth) => update({ linkWidth })}
              />
            </>
          )}
        </Section>
        <Section title="尾巴">
          <div className="button-row">
            <button
              className="button small"
              disabled={tails.length >= 8}
              onClick={() => {
                update({
                  tails: [
                    ...tails,
                    {
                      id: newSeed(),
                      type: "Curved",
                      angle: (90 + tails.length * 40) % 360,
                      x: 180 + tails.length * 50,
                      y: 465,
                      width: 35,
                      bend: 0,
                    },
                  ],
                });
                setTailIndex(tails.length);
              }}
            >
              <Plus size={14} />
              添加尾巴
            </button>
            <button
              className="button small"
              disabled={!tail}
              onClick={() => {
                update({ tails: tails.filter((_, i) => i !== activeTail) });
                setTailIndex(Math.max(0, activeTail - 1));
              }}
            >
              <Trash2 size={14} />
              删除尾巴
            </button>
          </div>
          {!!tails.length && (
            <Select
              label="当前尾巴"
              value={String(activeTail)}
              onChange={(value) => setTailIndex(Number(value))}
              options={tails.map((_, i) => ({
                value: String(i),
                label: `尾巴 ${i + 1}`,
              }))}
            />
          )}
          {tail && (
            <>
              <Select
                label="尾巴类型"
                value={tail.type}
                onChange={(type) =>
                  updateTail({ type: type as BubbleTail["type"] })
                }
                options={tailTypes}
              />
              <Slider
                label="尾巴指向"
                value={Math.round(tailDirection)}
                min={0}
                max={359}
                onChange={(direction) => moveTail(direction, tailLength)}
              />
              <Slider
                label="尾巴长度"
                value={Math.round(tailLength)}
                min={2}
                max={Math.max(400, Math.ceil(tailLength))}
                onChange={(length) => moveTail(tailDirection, length)}
              />
              <Slider
                label="尾巴根部方向"
                value={tail.angle}
                min={0}
                max={360}
                onChange={(angle) => updateTail({ angle })}
              />
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={tail.followTip ?? false}
                  onChange={(event) =>
                    updateTail({ followTip: event.target.checked })
                  }
                />
                根部随尖端指向
              </label>
              {["Triangle", "Curved", "Lightning"].includes(tail.type) && (
                <Slider
                  label="尾巴根部平滑"
                  value={tail.rootSmoothness ?? 0}
                  onChange={(rootSmoothness) => updateTail({ rootSmoothness })}
                />
              )}
              <Slider
                label="尾巴宽度"
                value={tail.width}
                min={1}
                max={150}
                onChange={(width) => updateTail({ width })}
              />
              {tail.type !== "Triangle" && (
                <Slider
                  label="尾巴弯曲"
                  value={tail.bend}
                  min={-250}
                  max={250}
                  onChange={(bend) => updateTail({ bend })}
                />
              )}
              {tail.type === "Thought" && (
                <Slider
                  label="尾巴泡泡数量"
                  value={tail.bubbleCount ?? 3}
                  min={1}
                  max={6}
                  onChange={(bubbleCount) => updateTail({ bubbleCount })}
                />
              )}
              {tail.type !== "Triangle" && (
                <button
                  className="button small"
                  onClick={() => updateTail({ bend: 0 })}
                >
                  弯曲归零
                </button>
              )}
            </>
          )}
          <small>
            ◆ 拖动尖端，■
            调整根部方向；最多八条，连接处采用轮廓并集而非白色遮盖。
          </small>
        </Section>
        <Section title="细节调整">
          <div className="button-row">
            {(
              [
                [
                  "黑白配色",
                  { color: "#22242b", fill: "#ffffff", toneFill: false },
                ],
                [
                  "白字黑底",
                  { color: "#ffffff", fill: "#22242b", toneFill: false },
                ],
                [
                  "蓝色对白",
                  { color: "#345c94", fill: "#edf5ff", toneFill: false },
                ],
                [
                  "浅色网点",
                  {
                    color: "#22242b",
                    fill: "#ffffff",
                    toneFill: true,
                    toneDensity: 15,
                  },
                ],
              ] as [string, Partial<BubbleOptions>][]
            ).map(([name, preset]) => (
              <button
                key={name}
                className="button small"
                onClick={() => update({ ...preset, autoTextColor: true })}
              >
                {name}
              </button>
            ))}
          </div>
          <Slider
            label="内边距"
            value={settings.padding}
            min={10}
            max={70}
            onChange={(padding) => update({ padding })}
          />
          <Slider
            label="线条粗细"
            value={settings.stroke}
            min={0}
            max={16}
            step={0.5}
            onChange={(stroke) => update({ stroke })}
          />
          {!["Brush", "Aura", "Murmur", "Flash", "Urchin", "Sparkle"].includes(
            settings.type,
          ) && (
            <Select
              label="线条样式"
              value={settings.lineStyle ?? "solid"}
              onChange={(lineStyle) =>
                update({ lineStyle: lineStyle as BubbleOptions["lineStyle"] })
              }
              options={[...bubbleLineStyles]}
            />
          )}
          {["double", "tapered", "handdrawn", "brush"].includes(
            settings.lineStyle ?? "",
          ) && (
            <Slider
              label={settings.lineStyle === "double" ? "双线间距" : "线条笔压"}
              value={settings.strokePressure ?? 55}
              onChange={(strokePressure) => update({ strokePressure })}
            />
          )}
          <Slider
            label="手绘抖动"
            value={settings.noise}
            onChange={(noise) => update({ noise })}
          />
          <Slider
            label="外侧白边"
            value={settings.outerStroke ?? 0}
            min={0}
            max={30}
            onChange={(outerStroke) => update({ outerStroke })}
          />
          <div className="two-fields">
            <Field label="墨色">
              <input
                type="color"
                value={settings.color}
                onChange={(event) => update({ color: event.target.value })}
              />
            </Field>
            <Field label="纸色">
              <input
                type="color"
                value={settings.fill === "none" ? "#ffffff" : settings.fill}
                onChange={(event) => update({ fill: event.target.value })}
              />
            </Field>
          </div>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.fill === "none"}
              onChange={(event) =>
                update({ fill: event.target.checked ? "none" : "#ffffff" })
              }
            />{" "}
            仅轮廓
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.transparent}
              onChange={(event) =>
                update({ transparent: event.target.checked })
              }
            />{" "}
            透明背景
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.toneFill ?? false}
              onChange={(event) =>
                update({
                  toneFill: event.target.checked,
                  ...(event.target.checked && settings.fill === "none"
                    ? { fill: "#ffffff" }
                    : {}),
                })
              }
            />
            网点填充
          </label>
          {settings.toneFill && (
            <Slider
              label="填充网点浓度"
              value={settings.toneDensity ?? 20}
              min={5}
              max={60}
              unit="%"
              onChange={(toneDensity) => update({ toneDensity })}
            />
          )}
        </Section>
        <Section title="投影与外侧集中线">
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.shadow ?? false}
              onChange={(event) => update({ shadow: event.target.checked })}
            />
            气泡投影
          </label>
          {settings.shadow && (
            <>
              {(
                [
                  ["shadowX", "阴影水平偏移", -30, 30, 6],
                  ["shadowY", "阴影垂直偏移", -30, 30, 6],
                  ["shadowOpacity", "阴影浓度", 10, 100, 35],
                  ["shadowBlur", "阴影模糊", 0, 30, 4],
                ] as const
              ).map(([key, label, min, max, fallback]) => (
                <Slider
                  key={key}
                  label={label}
                  min={min}
                  max={max}
                  value={settings[key] ?? fallback}
                  onChange={(value) => update({ [key]: value })}
                />
              ))}
              <Field label="阴影颜色">
                <input
                  type="color"
                  value={settings.shadowColor ?? "#000000"}
                  onChange={(event) =>
                    update({ shadowColor: event.target.value })
                  }
                />
              </Field>
            </>
          )}
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.focusLines ?? false}
              onChange={(event) => update({ focusLines: event.target.checked })}
            />
            外侧集中线
          </label>
          {settings.focusLines &&
            (
              [
                ["focusCount", "集中线数量", 8, 240, 60],
                ["focusLength", "集中线长度", 10, 200, 60],
                ["focusWidth", "集中线粗细", 1, 100, 20],
                ["focusGap", "集中线间距", 0, 100, 15],
              ] as const
            ).map(([key, label, min, max, fallback]) => (
              <Slider
                key={key}
                label={label}
                min={min}
                max={max}
                value={settings[key] ?? fallback}
                onChange={(value) => update({ [key]: value })}
              />
            ))}
        </Section>
        <PanelTransfer kind="bubble" value={settings} />
        <Section title="保存气泡">
          <SvgExport
            svg={svg}
            rasterSvg={
              settings.outlineText === false
                ? bubbleSvg({ ...settings, outlineText: true })
                : undefined
            }
            name="speech-bubble"
            width={Math.ceil(geometry.width)}
            height={Math.ceil(geometry.height)}
            initialScale="2"
          />
          <Select
            label="组合导出倍率"
            value={zipScale}
            onChange={setZipScale}
            options={["1", "2", "4"]}
          />
          <button
            className="button wide"
            disabled={zipBusy}
            onClick={async () => {
              setZipBusy(true);
              setMessage("正在生成八种组合……");
              try {
                const { zipSync, strToU8 } = await import("fflate"),
                  files: Record<string, Uint8Array> = {};
                for (const fill of ["#ffffff", "none"])
                  for (const showText of [true, false]) {
                    const source = bubbleSvg({
                        ...settings,
                        fill,
                        showText,
                        toneFill: false,
                      }),
                      name = `${fill === "none" ? "轮廓" : "白底"}-${showText ? "含文字" : "无文字"}`;
                    files[`${name}.svg`] = strToU8(source);
                    files[`${name}.png`] = new Uint8Array(
                      await (
                        await canvasBlob(
                          await svgToCanvas(
                            settings.outlineText === false
                              ? bubbleSvg({
                                  ...settings,
                                  fill,
                                  showText,
                                  toneFill: false,
                                  outlineText: true,
                                })
                              : source,
                            Math.ceil(geometry.width * Number(zipScale)),
                            Math.ceil(geometry.height * Number(zipScale)),
                          ),
                        )
                      ).arrayBuffer(),
                    );
                  }
                download(
                  new Blob([zipSync(files).slice().buffer], {
                    type: "application/zip",
                  }),
                  "speech-bubble-8.zip",
                );
                setMessage("八种组合已下载，尺寸与位置保持一致。");
              } catch (error) {
                setMessage(
                  error instanceof Error ? error.message : "组合导出失败。",
                );
              } finally {
                setZipBusy(false);
              }
            }}
          >
            8 种组合 ZIP
          </button>
          <ProjectActions
            value={settings}
            name="fukidashi"
            onLoad={commit}
            validate={validBubbleSettings}
          />
          <small role="status">{message}</small>
          <p className="help-note">
            {settings.outlineText === false
              ? "SVG 保留可编辑文字，显示依赖接收方字体；预览和 PNG 仍使用字形路径。"
              : canOutlineBubbleText(settings.text, settings.fontFamily)
                ? "当前字体文字导出为路径，无需接收方安装字体。"
                : "部分字形或系统字体仍以文字导出，显示依赖接收方字体。"}{" "}
            自定义字体文件不写入项目或分享链接。
          </p>
        </Section>
      </aside>
      <div className="workspace-main">
        <div className={`bubble-live-preview ${pageEditing ? "compact" : ""}`}>
          <div className="canvas-toolbar">
            <span>
              {zh(settings.type)} · {settings.vertical ? "竖排" : "横排"}
            </span>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={handles}
                onChange={(event) => setHandles(event.target.checked)}
              />{" "}
              操作点（H）
            </label>
            <button
              className="button small"
              onClick={() => setTextVisible((value) => !value)}
            >
              预览文字（T）
            </button>
            {pageEditing && (
              <button
                className="button small"
                onClick={() => setPageEditing(false)}
              >
                返回单气泡
              </button>
            )}
          </div>
          <BubbleEditor
            value={settings}
            onChange={commit}
            handles={handles}
            mode={editMode}
            textVisible={textVisible}
          />
          <p className="canvas-caption">
            拖动 ● 修改轮廓，✛
            移动文字。轮廓模式双击空白加点，双击／右键操作点删除；Ctrl+Z／Ctrl+Y
            撤销重做。
          </p>
        </div>
        <Section title="同一句话，不同表达">
          <SeedField
            value={settings.seed}
            onChange={(seed) => update({ seed })}
          />
          <button
            className="button"
            onClick={() => update({ seed: newSeed() })}
          >
            <Shuffle size={15} /> 换一种形状
          </button>
        </Section>
        <div className="bubble-workshop">
          <BubbleWorkshop
            options={settings}
            onPick={commit}
            pageEditing={pageEditing}
            onPageEditing={setPageEditing}
          />
        </div>
      </div>
    </div>
  );
}
