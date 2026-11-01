"use client";

import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  Layers,
  Plus,
  Shuffle,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  effectMarkup,
  effectTypes,
  svgDocument,
  type EffectLayer,
} from "@/lib/graphics";
import {
  defaultEffectLayer,
  effectDimensions,
  effectFormats,
  effectSvg,
  initialEffectSettings,
  mutateEffect,
  validEffectSettings,
  type EffectSettings,
} from "@/lib/effect-project";
import { effectPatterns } from "@/lib/effect-patterns";
import { grainCoverage } from "@/lib/effect-grain";
import { loadImage } from "@/lib/export";
import { newSeed } from "@/lib/random";
import { zh } from "@/lib/locale";
import { encodeProject } from "@/lib/share";
import {
  Field,
  ProjectActions,
  Section,
  SeedField,
  Select,
  Slider,
  SvgExport,
  useStoredState,
} from "../ui";
import SvgPreview from "../svg-preview";
import PanelTransfer from "../panel-transfer";

export default function Effects() {
  const [stored, set] = useStoredState<EffectSettings>(
    "oy-effects",
    initialEffectSettings,
  );
  const settings = useMemo(
    () => ({ ...initialEffectSettings, ...stored }),
    [stored],
  );
  const [selected, setSelected] = useState(0);
  const [reference, setReference] = useState("");
  useEffect(
    () => () => {
      if (reference) URL.revokeObjectURL(reference);
    },
    [reference],
  );
  const [message, setMessage] = useState("");
  const [candidateCount, setCandidateCount] = useState("9");
  const [mutation, setMutation] = useState(35);
  const [mixed, setMixed] = useState(false);
  const [candidateSeed, setCandidateSeed] = useState("");
  const [preserveSeed, setPreserveSeed] = useState(false);
  const [candidatePreviews, setCandidatePreviews] = useState<{
    source: EffectLayer[];
    svgs: string[];
  }>({ source: [], svgs: [] });
  const active = Math.max(0, Math.min(selected, settings.layers.length - 1));
  const layer = settings.layers[active];
  const centerX = layer.centerX ?? settings.cx,
    centerY = layer.centerY ?? settings.cy;
  const [width, height] = effectDimensions(settings);
  const svg = useMemo(() => effectSvg(settings), [settings]);
  const radial = ["Focus", "Flash", "Solid burst", "Urchin"].includes(
    layer.type,
  );
  const hatched = [
    "Crosshatch",
    "Hatch gradient",
    "Hatch edge",
    "Woven",
    "Woven gradient",
    "Radial weave",
  ].includes(layer.type);
  const woven = layer.type.startsWith("Woven") || layer.type === "Radial weave";
  const bundleCell =
    layer.bundleSize ??
    (Math.hypot(width, height) * 1.5) / Math.max(3, Math.sqrt(layer.count));
  const toned = ["Halftone", "Line tone", "Gradient", "Checker"].includes(
    layer.type,
  );
  const gradient =
    layer.type.toLowerCase().includes("gradient") ||
    layer.type === "Hatch edge";
  const speed = ["Speed", "Curved speed", "Wind", "Vertical", "Rain"].includes(
    layer.type,
  );
  const noise = ["Grain", "Stipple"].includes(layer.type);
  const scattered =
    noise ||
    ["Sparkles", "Flowers", "Hearts", "Petals", "Bubbles", "Snow"].includes(
      layer.type,
    );
  const update = (patch: Partial<EffectLayer>) =>
    set({
      ...settings,
      layers: settings.layers.map((entry, i) =>
        i === active ? { ...entry, detailVersion: 1, ...patch } : entry,
      ),
    });
  const changeFocus = (cx: number, cy: number) =>
    set({
      ...settings,
      cx,
      cy,
      layers: settings.layers.map((entry, i) => ({
        ...entry,
        centerX: i === active ? cx : (entry.centerX ?? settings.cx),
        centerY: i === active ? cy : (entry.centerY ?? settings.cy),
      })),
    });
  const parameters = (
    items: [keyof EffectLayer, string, number, number, number, number?][],
  ) =>
    items.map(([key, label, min, max, fallback, step]) => (
      <Slider
        key={key}
        label={label}
        value={
          typeof layer[key] === "number" ? (layer[key] as number) : fallback
        }
        min={min}
        max={max}
        step={step ?? (max <= 3 ? 0.05 : 1)}
        onChange={(value) => update({ [key]: value })}
      />
    ));
  const candidates = useMemo(
    () =>
      candidateSeed
        ? Array.from({ length: Number(candidateCount) }, (_, i) =>
            mutateEffect(
              layer,
              `${candidateSeed}-${i}`,
              mutation,
              mixed,
              preserveSeed,
            ),
          )
        : [],
    [layer, candidateCount, candidateSeed, mutation, mixed, preserveSeed],
  );
  useEffect(() => {
    let cancelled = false;
    const render = async () => {
      const svgs: string[] = [];
      for (let i = 0; i < candidates.length; i++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (cancelled) return;
        svgs.push(
          svgDocument(
            effectMarkup(
              { ...candidates[i], id: `candidate-${i}` },
              settings.cx,
              settings.cy,
              width,
              height,
            ),
            width,
            height,
          ),
        );
        setCandidatePreviews({ source: candidates, svgs: [...svgs] });
      }
    };
    void render();
    return () => {
      cancelled = true;
    };
  }, [candidates, settings.cx, settings.cy, width, height]);
  const samples = useMemo(
    () =>
      effectTypes.map((type) => ({
        type,
        svg: svgDocument(
          effectMarkup(
            {
              ...defaultEffectLayer,
              id: `mini-${type.replaceAll(" ", "-")}`,
              type,
              count: 40,
              weight: 2,
              radius: 28,
            },
            100,
            65,
            200,
            130,
          ),
          200,
          130,
        ),
      })),
    [],
  );
  const exportLayers = useMemo(
    () => [
      ...(settings.background
        ? [
            {
              name: "背景",
              svg: svgDocument(
                `<rect width="${width}" height="${height}" fill="${settings.backgroundColor}"/>`,
                width,
                height,
              ),
            },
          ]
        : []),
      ...settings.layers
        .filter((l) => l.visible !== false)
        .map((entry, index) => ({
          name: `${index + 1}-${zh(entry.type)}`,
          svg: svgDocument(
            effectMarkup(entry, settings.cx, settings.cy, width, height),
            width,
            height,
          ),
        })),
    ],
    [settings, width, height],
  );
  const move = (index: number, direction: number) => {
    const layers = [...settings.layers],
      target = index + direction;
    if (target < 0 || target >= layers.length) return;
    [layers[index], layers[target]] = [layers[target], layers[index]];
    set({ ...settings, layers });
    setSelected(target);
  };
  const duplicate = () => {
    if (settings.layers.length >= 8) return;
    const layers = [...settings.layers];
    layers.splice(active + 1, 0, { ...layer, id: newSeed() });
    set({ ...settings, layers });
    setSelected(active + 1);
  };
  return (
    <div className="generator-layout">
      <aside className="control-panel">
        <PanelTransfer kind="effect" value={settings} />
        <Section title="制作效果">
          <Select
            label="效果类型"
            value={layer.type}
            options={effectTypes}
            onChange={(type) => update({ type })}
          />
          {hatched && layer.bundleSize === undefined && (
            <Slider
              label="密度"
              value={layer.count}
              min={10}
              max={240}
              onChange={(count) => update({ count })}
            />
          )}
          {(radial ||
            speed ||
            (scattered &&
              !(layer.type === "Grain" && layer.density !== undefined))) && (
            <Slider
              label="图形数量"
              value={layer.quantity ?? (noise ? layer.count * 15 : layer.count)}
              min={1}
              max={
                noise
                  ? 20000
                  : radial
                    ? 800
                    : speed
                      ? 1500
                      : layer.type === "Snow"
                        ? 5000
                        : 1000
              }
              onChange={(quantity) => update({ quantity })}
            />
          )}
          {!noise &&
            !["Halftone", "Gradient"].includes(layer.type) &&
            !(layer.type === "Line tone" && layer.density !== undefined) && (
              <Slider
                label="线条／网点粗细"
                value={layer.weight}
                min={0.5}
                max={radial ? 80 : speed ? 40 : scattered ? 20 : 12}
                step={0.5}
                onChange={(weight) => update({ weight })}
              />
            )}
          {(radial ||
            (hatched && gradient && layer.edgeShape === "circle") ||
            ["Curved speed", "Wind", "Hatch edge"].includes(layer.type)) && (
            <Slider
              label="中心留白／弯曲"
              value={layer.radius}
              min={0}
              max={Math.max(
                300,
                Math.min(16384, Math.min(width, height) * 1.5),
              )}
              onChange={(radius) => update({ radius })}
            />
          )}
          <Slider
            label="不透明度"
            value={layer.opacity}
            min={0}
            max={100}
            unit="%"
            onChange={(opacity) => update({ opacity })}
          />
          <Slider
            label="纹理旋转"
            value={layer.angle ?? 0}
            min={-180}
            max={180}
            unit="°"
            onChange={(angle) => update({ angle })}
          />
          <Field label="图层颜色">
            <input
              type="color"
              value={layer.color}
              onChange={(event) => update({ color: event.target.value })}
            />
          </Field>
          {(radial ||
            hatched ||
            toned ||
            (scattered && (layer.outline ?? layer.type === "Bubbles"))) && (
            <label className="checkbox">
              <input
                type="checkbox"
                checked={layer.white ?? false}
                onChange={(event) => update({ white: event.target.checked })}
              />{" "}
              图层留白填充白色
            </label>
          )}
          <label className="checkbox">
            <input
              type="checkbox"
              checked={layer.detailVersion === 1}
              onChange={(event) =>
                update({ detailVersion: event.target.checked ? 1 : 0 })
              }
            />{" "}
            使用精细纹理算法
          </label>
          <p className="help-note">
            旧设置保留原始算法；修改参数会启用精细算法，可取消勾选恢复基础渲染。
          </p>
          <SeedField value={layer.seed} onChange={(seed) => update({ seed })} />
          <button
            className="button wide"
            onClick={() => update({ seed: newSeed() })}
          >
            <Shuffle size={15} /> 重新生成此图层
          </button>
          <button
            className="button wide"
            onClick={() => {
              set({
                ...settings,
                layers: settings.layers.map((entry) => ({
                  ...entry,
                  seed: newSeed(),
                })),
              });
              setCandidateSeed("");
            }}
          >
            重抽全部图层
          </button>
        </Section>
        {radial && (
          <Section title="放射参数">
            {layer.type !== "Solid burst" && (
              <Select
                label="射线渐尖方向"
                value={
                  layer.tip ??
                  (layer.type === "Urchin"
                    ? "both"
                    : layer.type === "Flash"
                      ? "out"
                      : "in")
                }
                options={[
                  { value: "in", label: "内尖外粗" },
                  { value: "out", label: "外尖内粗" },
                  { value: "both", label: "两端渐尖" },
                  { value: "none", label: "不渐尖" },
                ]}
                onChange={(tip) => update({ tip })}
              />
            )}
            {parameters([
              ["radiusJitter", "内半径随机程度", 0, 1, layer.jitter ?? 0.35],
              ["weightJitter", "线宽随机程度", 0, 1, layer.jitter ?? 0.35],
              ["angleJitter", "角间距随机程度", 0, 1, layer.jitter ?? 0.35],
            ])}
            {layer.type !== "Focus" &&
              parameters([["lengthJitter", "长度随机程度", 0, 1, 0.6]])}
            {layer.type !== "Solid burst" &&
              parameters([["radialBend", "射线弯曲", -1, 1, 0]])}
            {["Flash", "Urchin"].includes(layer.type) &&
              parameters([
                [
                  "lineLength",
                  "射线长度",
                  0.05,
                  2,
                  layer.type === "Urchin" ? 0.55 : 0.6,
                ],
              ])}
            {layer.type === "Urchin" &&
              parameters([["rings", "刺线环数", 1, 3, 1, 1]])}
            {layer.type === "Solid burst" && (
              <>
                {parameters([
                  [
                    "spikeLength",
                    "镂空尖刺长度",
                    0,
                    Math.min(16384, Math.max(1000, Math.min(width, height))),
                    layer.radius * 0.7,
                  ],
                  ["spikeBase", "尖刺根部宽度", 0.1, 1, 1],
                  ["innerLines", "向内延伸的黑线", 0, 1, 0.35],
                ])}
                <Select
                  label="黑底范围"
                  value={layer.outerField ?? "all"}
                  options={[
                    { value: "all", label: "覆盖整个画布" },
                    { value: "circle", label: "圆形黑底" },
                  ]}
                  onChange={(outerField) => update({ outerField })}
                />
                {layer.outerField === "circle" &&
                  parameters([
                    [
                      "outerRadius",
                      "外圈半径",
                      1,
                      32768,
                      Math.max(1, layer.radius * 3),
                    ],
                    ["outerSpikes", "外圈尖刺", 0, 1, 0.3],
                  ])}
              </>
            )}
            <Slider
              label="留白长宽比"
              value={layer.aspect ?? 1}
              min={0.2}
              max={3}
              step={0.05}
              onChange={(aspect) => update({ aspect })}
            />
            <Slider
              label="射线聚束"
              value={layer.clustering ?? 0}
              min={0}
              max={1}
              step={0.01}
              onChange={(clustering) => update({ clustering })}
            />
          </Section>
        )}
        {speed && (
          <Section title="速度线参数">
            <Select
              label="线端形状"
              value={layer.tip ?? (layer.type === "Rain" ? "none" : "both")}
              options={[
                { value: "both", label: "两端渐尖" },
                { value: "out", label: "末端渐尖" },
                { value: "in", label: "起端渐尖" },
                { value: "none", label: "等宽" },
              ]}
              onChange={(tip) => update({ tip })}
            />
            {parameters([
              ["lengthJitter", "线段长度随机", 0, 1, 0.6],
              ["weightJitter", "线宽随机程度", 0, 1, 0.5],
            ])}
            {!["Curved speed", "Wind"].includes(layer.type) &&
              parameters([
                ["bandWidth", "线条带宽", 0.05, 1, 1],
                ["bandPosition", "线带位置", 0, 1, 0.5],
                ["wobble", "线条摆动", 0, 1, 0],
              ])}
            {layer.type !== "Vertical" &&
              parameters([["spread", "起点散布", 0, 1, 1]])}
            {["Curved speed", "Wind"].includes(layer.type) &&
              parameters([["curveSpan", "弧线角度", 2, 180, 55]])}
            {layer.type === "Vertical" && (
              <>
                <Select
                  label="降落方向"
                  value={layer.fallDirection ?? "top"}
                  options={[
                    { value: "top", label: "从上向下" },
                    { value: "bottom", label: "从下向上" },
                    { value: "left", label: "从左向右" },
                    { value: "right", label: "从右向左" },
                  ]}
                  onChange={(fallDirection) => update({ fallDirection })}
                />
                {parameters([["broken", "末端断续", 0, 1, 0]])}
              </>
            )}
            {!["Curved speed", "Wind"].includes(layer.type) && (
              <Slider
                label="线段长度"
                value={layer.lineLength ?? (layer.type === "Rain" ? 0.08 : 0.6)}
                min={0.05}
                max={2}
                step={0.05}
                unit=" 倍"
                onChange={(lineLength) => update({ lineLength })}
              />
            )}
            {(layer.tip ?? (layer.type === "Rain" ? "none" : "both")) !==
              "none" && (
              <Slider
                label="线端渐尖"
                value={layer.taper ?? 0.7}
                min={0}
                max={1}
                step={0.05}
                onChange={(taper) => update({ taper })}
              />
            )}
            {!["Curved speed", "Wind"].includes(layer.type) && (
              <Slider
                label="线条随机程度"
                value={layer.jitter ?? 0.6}
                min={0}
                max={1}
                step={0.05}
                onChange={(jitter) => update({ jitter })}
              />
            )}
            {["Wind", "Curved speed"].includes(layer.type) && (
              <Slider
                label="曲线弯曲"
                value={layer.curvature ?? 1}
                min={-1}
                max={1}
                step={0.05}
                onChange={(curvature) => update({ curvature })}
              />
            )}
          </Section>
        )}
        {scattered && (
          <Section title={noise ? "颗粒参数" : "装饰参数"}>
            {parameters([["rotationJitter", "旋转随机程度", 0, 1, 1]])}
            {layer.type !== "Grain" &&
              parameters([
                ["scatterFade", "分布浓淡渐变", 0, 1, 0],
                ["gradientDirection", "浓淡方向", -180, 180, 90],
              ])}
            {layer.type === "Bubbles" &&
              parameters([["highlights", "月牙高光", 0, 1, 0.6]])}
            {layer.type === "Sparkles" &&
              parameters([
                ["sparkleThin", "星芒尖细", 0, 1, 0.55],
                ["sparkleDots", "周围小光点", 0, 1, 0.4],
              ])}
            {layer.type === "Grain" &&
              parameters([
                ["grainRoughness", "颗粒粗糙度", 0, 1, 1],
                [
                  "density",
                  "砂目覆盖率",
                  0,
                  1,
                  grainCoverage(layer, width, height),
                ],
              ])}
            {layer.type === "Snow" && (
              <Select
                label="雪粒形状"
                value={layer.snowShape ?? "circle"}
                options={[
                  { value: "circle", label: "圆形雪粒" },
                  { value: "crystal", label: "分枝雪花" },
                ]}
                onChange={(snowShape) => update({ snowShape })}
              />
            )}
            <Slider
              label={noise ? "颗粒大小" : "图案大小"}
              value={
                layer.size ?? (noise ? layer.weight / 2 : layer.weight * 4)
              }
              min={layer.type === "Grain" ? 0.5 : 0.1}
              max={layer.type === "Grain" ? 8 : 300}
              step={0.1}
              unit=" px"
              onChange={(size) => update({ size })}
            />
            <Slider
              label="大小随机程度"
              value={layer.sizeJitter ?? 0.65}
              min={0}
              max={1}
              step={0.05}
              onChange={(sizeJitter) => update({ sizeJitter })}
            />
            {layer.type !== "Grain" && (
              <Slider
                label="分布聚集"
                value={layer.clustering ?? 0}
                min={0}
                max={1}
                step={0.05}
                onChange={(clustering) => update({ clustering })}
              />
            )}
            {(["Flowers", "Sparkles"].includes(layer.type) ||
              (layer.type === "Snow" && layer.snowShape === "crystal")) && (
              <Slider
                label="花瓣／星芒数量"
                value={
                  layer.petals ??
                  (layer.type === "Snow"
                    ? 6
                    : layer.type === "Sparkles"
                      ? 4
                      : 5)
                }
                min={3}
                max={12}
                onChange={(petals) => update({ petals })}
              />
            )}
            {!["Snow", "Grain"].includes(layer.type) && (
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={layer.outline ?? layer.type === "Bubbles"}
                  onChange={(e) => update({ outline: e.target.checked })}
                />{" "}
                仅绘制轮廓
              </label>
            )}
          </Section>
        )}
        {hatched && (
          <Section title="排线与编织">
            <label className="checkbox">
              <input
                type="checkbox"
                checked={layer.bundleSize === undefined}
                onChange={(event) =>
                  update({
                    bundleSize: event.target.checked
                      ? undefined
                      : Math.max(16, Math.min(240, bundleCell)),
                  })
                }
              />
              按密度自动估算线束尺寸
            </label>
            {layer.bundleSize !== undefined &&
              parameters([["bundleSize", "线束单元尺寸", 16, 240, 100]])}
            {parameters([
              ["lineCount", "每束线条数", 1, 12, 7, 1],
              [
                "lineGap",
                "束内线条间距",
                2,
                24,
                Math.max(2, Math.min(24, bundleCell * 0.075)),
              ],
              [
                "bundleLength",
                "线束长度比例",
                0.05,
                1,
                (woven ? 1.7 : 0.9) / Math.max(3, Math.sqrt(layer.count)),
              ],
              ["lengthJitter", "线束长度随机", 0, 1, 0],
              ["hatchAngle", "基础排线方向", -180, 180, 0],
              [
                "crossingAngle",
                "交叉方向夹角",
                0,
                180,
                180 / (layer.passes ?? (gradient ? 4 : 2)),
              ],
              ["angleJitter", "线束方向随机", 0, 1, 0],
              ["weightJitter", "排线粗细随机", 0, 1, 0],
              ["lineWave", "排线波动", 0, 1, woven ? 0.15 : 0],
              ["mura", "排线浓淡斑驳", 0, 1, 0],
              ["coverage", "线束填充比例", 0, 1, 1],
              [
                "flowScale",
                "流向变化尺度",
                8,
                2000,
                Math.min(2000, Math.max(8, bundleCell * 2.5)),
              ],
            ])}
            {woven && (
              <>
                <Select
                  label="编织流场"
                  value={
                    layer.flowField ??
                    (layer.type === "Radial weave" ? "radial" : "directional")
                  }
                  options={[
                    { value: "directional", label: "定向流动" },
                    { value: "radial", label: "径向放射" },
                    { value: "ring", label: "环形流动" },
                  ]}
                  onChange={(flowField) => update({ flowField })}
                />
                {parameters([
                  [
                    "segmentLength",
                    "折线分段长度",
                    10,
                    300,
                    Math.max(10, Math.min(300, bundleCell * 0.4)),
                  ],
                  ["clearance", "上层线束避让间距", 0, 24, 0],
                  [
                    "innerGap",
                    "编织中心留白半径",
                    0,
                    Math.min(16384, Math.max(width, height) * 2),
                    (layer.flowField ??
                      (layer.type === "Radial weave"
                        ? "radial"
                        : "directional")) === "directional"
                      ? 0
                      : layer.radius,
                  ],
                  ["aspect", "中心留白横向比例", 0.2, 3, 1],
                ])}
              </>
            )}
            <Slider
              label="交叉方向数"
              value={layer.passes ?? (gradient ? 4 : 2)}
              min={1}
              max={4}
              onChange={(passes) => update({ passes })}
            />
            <Slider
              label="流向变化"
              value={layer.flow ?? 0.4}
              min={0}
              max={2}
              step={0.05}
              onChange={(flow) => update({ flow })}
            />
            {woven && (
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={layer.curve ?? false}
                  onChange={(event) => update({ curve: event.target.checked })}
                />{" "}
                曲线编织
              </label>
            )}
            <p className="help-note">
              编织通过几何裁剪遮挡下方线束，不绘制白色遮挡块，因此保留透明背景。
            </p>
          </Section>
        )}
        {toned && (
          <Section title="网点与图案">
            {layer.type === "Halftone" &&
              parameters([["toneJitter", "网点位置与大小抖动", 0, 1, 0]])}
            {layer.type === "Line tone" &&
              parameters([
                ["lineWave", "平行线起伏", 0, 1, 0],
                ["weightJitter", "平行线粗细随机", 0, 1, 0],
                [
                  "density",
                  "线条覆盖率",
                  0,
                  1,
                  Math.min(
                    1,
                    layer.weight /
                      (layer.spacing ?? Math.max(5, 65 - layer.count / 4)),
                  ),
                ],
              ])}
            <Slider
              label="图案间距"
              value={layer.spacing ?? Math.max(5, 65 - layer.count / 4)}
              min={2}
              max={layer.type === "Checker" ? 400 : 160}
              unit=" px"
              onChange={(spacing) => update({ spacing })}
            />
            {["Halftone", "Gradient"].includes(layer.type) && (
              <>
                {layer.type === "Halftone" && (
                  <Slider
                    label="网点覆盖率"
                    value={Math.round((layer.density ?? 0.5) * 100)}
                    min={0}
                    max={100}
                    unit="%"
                    onChange={(density) => update({ density: density / 100 })}
                  />
                )}
                <Select
                  label="网点形状"
                  value={layer.dotShape ?? "euclidean"}
                  options={[
                    { value: "euclidean", label: "欧几里得（圆点→棋盘→白孔）" },
                    { value: "square", label: "方形" },
                    { value: "diamond", label: "菱形" },
                  ]}
                  onChange={(dotShape) => update({ dotShape })}
                />
              </>
            )}
            {layer.type === "Checker" && (
              <Select
                label="图案样式"
                value={layer.pattern ?? "ichimatsu"}
                options={effectPatterns.map(([value, label]) => ({
                  value,
                  label,
                }))}
                onChange={(pattern) => update({ pattern })}
              />
            )}
          </Section>
        )}
        {gradient && (
          <Section title="渐变控制">
            {layer.type === "Gradient" &&
              parameters([
                ["startDensity", "起始网点覆盖率", 0, 1, layer.density ?? 0.5],
                ["endDensity", "结束网点覆盖率", 0, 1, 0],
                ["gradientDirection", "渐变方向", -180, 180, 90],
              ])}
            {(["fadeStart", "fadeMid", "fadeEnd", "fadeStrength"] as const).map(
              (key, index) => (
                <Slider
                  key={key}
                  label={
                    ["渐变起点", "渐变中点", "渐变终点", "渐变强度"][index]
                  }
                  value={Math.round(
                    (layer[key] ?? [0, 0.5, 1, 1][index]) * 100,
                  )}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(value) => update({ [key]: value / 100 })}
                />
              ),
            )}
            {hatched && (
              <>
                {parameters([
                  ["gradientDirection", "排线渐变方向", -180, 180, 90],
                ])}
                {woven && (
                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={layer.gradientAlongFlow ?? false}
                      onChange={(event) =>
                        update({ gradientAlongFlow: event.target.checked })
                      }
                    />
                    沿编织流向渐变
                  </label>
                )}
                {layer.type === "Hatch edge" && (
                  <>
                    <Select
                      label="实心边缘方向"
                      value={layer.edgeSide ?? "inside"}
                      options={[
                        { value: "inside", label: "内部／起始侧为黑" },
                        { value: "outside", label: "外部／末端侧为黑" },
                      ]}
                      onChange={(edgeSide) => update({ edgeSide })}
                    />
                    {layer.edgeShape !== "circle" &&
                      parameters([
                        [
                          "solidWidth",
                          "实心边缘宽度",
                          0,
                          Math.max(width, height) * 2,
                          height * 0.15,
                        ],
                      ])}
                    {parameters([
                      [
                        "transitionWidth",
                        "边缘排线过渡宽度",
                        1,
                        Math.max(width, height) * 2,
                        height * 0.5,
                      ],
                    ])}
                    {layer.edgeShape === "circle" &&
                      parameters([["aspect", "圆形黑边横向比例", 0.2, 3, 1]])}
                  </>
                )}
                <Select
                  label="渐变边缘"
                  value={layer.edgeShape ?? "line"}
                  options={[
                    { value: "line", label: "直线" },
                    { value: "circle", label: "圆形" },
                  ]}
                  onChange={(edgeShape) => update({ edgeShape })}
                />
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={layer.solidEnd ?? layer.type === "Hatch edge"}
                    onChange={(event) =>
                      update({ solidEnd: event.target.checked })
                    }
                  />{" "}
                  实心深色端
                </label>
              </>
            )}
          </Section>
        )}
        <Section title="图层">
          <p className="help-note">
            列表越靠上，绘制越靠前；隐藏图层不会进入合成与导出。
          </p>
          <div className="layer-list">
            {settings.layers
              .map((entry, i) => (
                <div
                  className={`layer-row ${i === active ? "active" : ""}`}
                  key={entry.id}
                >
                  <button
                    onClick={() => {
                      setSelected(i);
                      setCandidateSeed("");
                    }}
                  >
                    <Layers size={14} />
                    <span>{zh(entry.type)}</span>
                    <small>{entry.opacity}%</small>
                  </button>
                  <button
                    aria-label={`${entry.visible === false ? "显示" : "隐藏"}图层 ${i + 1}`}
                    onClick={() =>
                      set({
                        ...settings,
                        layers: settings.layers.map((l, j) =>
                          i === j ? { ...l, visible: l.visible === false } : l,
                        ),
                      })
                    }
                  >
                    {entry.visible === false ? (
                      <EyeOff size={14} />
                    ) : (
                      <Eye size={14} />
                    )}
                  </button>
                  <button
                    aria-label={`上移图层 ${i + 1}`}
                    disabled={i === settings.layers.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    aria-label={`下移图层 ${i + 1}`}
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                  >
                    <ArrowDown size={14} />
                  </button>
                  <button
                    aria-label={`删除图层 ${i + 1}`}
                    disabled={settings.layers.length === 1}
                    onClick={() => {
                      set({
                        ...settings,
                        layers: settings.layers.filter((_, j) => j !== i),
                      });
                      setSelected(0);
                      setCandidateSeed("");
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))
              .toReversed()}
          </div>
          <button
            className="button small wide"
            disabled={settings.layers.length >= 8}
            onClick={duplicate}
          >
            <Copy size={14} /> 复制当前图层
          </button>
          <button
            className="button small wide"
            disabled={settings.layers.length >= 8}
            onClick={() => {
              const seed = newSeed();
              set({
                ...settings,
                layers: [
                  ...settings.layers,
                  {
                    ...defaultEffectLayer,
                    id: seed,
                    seed,
                    type: "Halftone",
                    count: 170,
                    weight: 2,
                    opacity: 40,
                  },
                ],
              });
              setSelected(settings.layers.length);
              setCandidateSeed("");
            }}
          >
            <Plus size={14} /> 添加图层（{settings.layers.length}/8）
          </button>
        </Section>
        <Section title="画布与导出">
          <Select
            label="画布"
            value={settings.format}
            options={effectFormats}
            onChange={(format) => {
              const [w, h] = effectDimensions({ ...settings, format });
              const scalePoint = (value: number, ratio: number) =>
                Math.max(-32768, Math.min(32768, value * ratio));
              set({
                ...settings,
                format,
                cx: scalePoint(settings.cx, w / width),
                cy: scalePoint(settings.cy, h / height),
                layers: settings.layers.map((entry) => ({
                  ...entry,
                  centerX: scalePoint(entry.centerX ?? settings.cx, w / width),
                  centerY: scalePoint(entry.centerY ?? settings.cy, h / height),
                })),
              });
            }}
          />
          {settings.format === "Custom" && (
            <>
              <Field label="画布宽度">
                <input
                  type="number"
                  min={16}
                  max={8192}
                  value={settings.customWidth}
                  onChange={(e) =>
                    set({
                      ...settings,
                      customWidth: Math.max(
                        16,
                        Math.min(
                          8192,
                          Math.round(Number(e.target.value) || 16),
                        ),
                      ),
                    })
                  }
                />
              </Field>
              <Field label="画布高度">
                <input
                  type="number"
                  min={16}
                  max={8192}
                  value={settings.customHeight}
                  onChange={(e) =>
                    set({
                      ...settings,
                      customHeight: Math.max(
                        16,
                        Math.min(
                          8192,
                          Math.round(Number(e.target.value) || 16),
                        ),
                      ),
                    })
                  }
                />
              </Field>
            </>
          )}
          <Field label="焦点 X（可在画布外）">
            <input
              type="number"
              value={Math.round(centerX)}
              min={-32768}
              max={32768}
              onChange={(e) =>
                changeFocus(
                  Math.max(
                    -32768,
                    Math.min(32768, Number(e.target.value) || 0),
                  ),
                  centerY,
                )
              }
            />
          </Field>
          <Field label="焦点 Y（可在画布外）">
            <input
              type="number"
              value={Math.round(centerY)}
              min={-32768}
              max={32768}
              onChange={(e) =>
                changeFocus(
                  centerX,
                  Math.max(
                    -32768,
                    Math.min(32768, Number(e.target.value) || 0),
                  ),
                )
              }
            />
          </Field>
          <Select
            label="导出背景"
            value={
              settings.background ? settings.backgroundColor : "transparent"
            }
            options={[
              { value: "transparent", label: "透明" },
              { value: "#ffffff", label: "白色" },
              { value: "#000000", label: "黑色" },
            ]}
            onChange={(color) =>
              set({
                ...settings,
                background: color !== "transparent",
                backgroundColor: color === "transparent" ? "#ffffff" : color,
              })
            }
          />
          <Field label="载入参考图">
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                const url = URL.createObjectURL(file);
                try {
                  if (file.size > 20_000_000)
                    throw new Error("参考图不能超过 20 MB。");
                  const image = await loadImage(url);
                  if (image.naturalWidth * image.naturalHeight > 36_000_000)
                    throw new Error("参考图最多支持 3600 万像素。");
                  setReference(url);
                  setMessage(
                    "参考图仅用于对位，不进入导出、项目或分享链接。关闭页面后需重新载入。",
                  );
                } catch (error) {
                  URL.revokeObjectURL(url);
                  setMessage(
                    error instanceof Error ? error.message : "无法载入参考图。",
                  );
                }
                event.target.value = "";
              }}
            />
          </Field>
          {reference && (
            <button
              className="button small"
              onClick={() => {
                URL.revokeObjectURL(reference);
                setReference("");
              }}
            >
              移除参考图
            </button>
          )}
          <small role="status">{message}</small>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.finePreview !== false}
              onChange={(e) =>
                set({ ...settings, finePreview: e.target.checked })
              }
            />{" "}
            精细绘制预览
          </label>
          <p className="help-note">
            取消精细预览可减少绘制负担；使用最长边 640
            像素的位图预览，导出仍保留完整几何与尺寸。
          </p>
          <SvgExport
            svg={svg}
            name="comic-effect"
            width={width}
            height={height}
            scales={["0.5", "1", "2"]}
            initialScale="2"
            layers={exportLayers}
          />
          <ProjectActions
            value={settings}
            name="comic-effect"
            onLoad={(value) => {
              set(value);
              setSelected(0);
              setCandidateSeed("");
            }}
            validate={validEffectSettings}
          />
          <button
            className="button small"
            onClick={() => {
              try {
                const url = new URL(location.href);
                url.hash = `project=${encodeProject("comic-effect", settings)}`;
                window.open(
                  `https://twitter.com/intent/tweet?url=${encodeURIComponent(url.href)}`,
                  "_blank",
                  "noopener,noreferrer",
                );
                setMessage(
                  "已请求打开 X 分享页面；若被拦截，请使用复制分享链接。参考图不会发送。",
                );
              } catch (error) {
                setMessage(
                  error instanceof Error ? error.message : "无法生成分享链接。",
                );
              }
            }}
          >
            分享到 X
          </button>
          <button
            className="button small"
            onClick={() => {
              if (!window.confirm("恢复全部默认设置？请先保存需要保留的项目。"))
                return;
              set(initialEffectSettings);
              setSelected(0);
              setCandidateSeed("");
            }}
          >
            重置全部设置
          </button>
        </Section>
        <Section title="批量变体">
          <Select
            label="候选数量"
            value={candidateCount}
            onChange={setCandidateCount}
            options={["4", "9", "16"]}
          />
          <Slider
            label="变体强度"
            value={mutation}
            min={0}
            max={100}
            unit="%"
            onChange={setMutation}
          />
          <label className="checkbox">
            <input
              type="checkbox"
              checked={mixed}
              onChange={(e) => setMixed(e.target.checked)}
            />{" "}
            混合相近类型
          </label>
          <button
            className="button wide"
            onClick={() => {
              setPreserveSeed(false);
              setCandidateSeed(newSeed());
            }}
          >
            <Shuffle size={15} /> 生成候选变体
          </button>
          <button
            className="button wide"
            onClick={() => {
              setPreserveSeed(true);
              setCandidateSeed(newSeed());
            }}
          >
            从当前形状变异
          </button>
          <p className="help-note">
            重新生成会更换随机形状；变异保留随机种子，只调整参数。候选逐张绘制。
          </p>
        </Section>
      </aside>
      <div className="workspace-main">
        <div className="canvas-toolbar">
          <span>{zh(layer.type)}</span>
          <span>
            {settings.layers.length} 个图层 · {width} × {height}
          </span>
        </div>
        <SvgPreview
          svg={svg}
          label="漫画效果预览"
          width={width}
          height={height}
          reference={reference}
          rasterized={settings.finePreview === false}
          allowOutside
          marker={{ x: centerX, y: centerY }}
          onPoint={(cx, cy) =>
            changeFocus(
              Math.max(-32768, Math.min(32768, cx)),
              Math.max(-32768, Math.min(32768, cy)),
            )
          }
        />
        <p className="canvas-caption">
          拖动标记或输入画布外坐标调整焦点；参考图与标记不进入导出。
        </p>
        {candidates.length > 0 && (
          <Section title="候选变体">
            <div className="layout-grid">
              {candidates.map((candidate, i) => (
                <button
                  key={i}
                  className="layout-card effect-candidate"
                  aria-label={`采用效果变体 ${i + 1}`}
                  disabled={
                    candidatePreviews.source !== candidates ||
                    !candidatePreviews.svgs[i]
                  }
                  onClick={() => {
                    update({ ...candidate, id: layer.id });
                    setCandidateSeed("");
                  }}
                >
                  <div
                    style={{ aspectRatio: `${width}/${height}` }}
                    dangerouslySetInnerHTML={{
                      __html:
                        candidatePreviews.source === candidates
                          ? (candidatePreviews.svgs[i] ?? "")
                          : "",
                    }}
                  />
                  <span>
                    {i + 1} · {zh(candidate.type)}
                  </span>
                </button>
              ))}
            </div>
          </Section>
        )}
        <Section title="尝试其他纹理">
          <div className="effect-type-grid">
            {samples.map(({ type, svg: sample }) => (
              <button
                className={`effect-type ${type === layer.type ? "active" : ""}`}
                key={type}
                onClick={() => update({ type })}
              >
                <div
                  dangerouslySetInnerHTML={{
                    __html: sample,
                  }}
                />
                <span>{zh(type)}</span>
              </button>
            ))}
          </div>
        </Section>
      </div>
    </div>
  );
}
