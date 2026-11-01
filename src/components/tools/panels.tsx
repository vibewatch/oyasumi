"use client";

import { useMemo, useState } from "react";
import { Dna, Shuffle, X } from "lucide-react";
import { panelSvg } from "@/lib/graphics";
import {
  generatePanelSkeleton,
  layoutPanels,
  mutatePanelSkeleton,
  type PanelSkeleton,
} from "@/lib/panel-layout";
import { newSeed } from "@/lib/random";
import {
  Field,
  Section,
  SeedField,
  Select,
  Slider,
  SvgExport,
  useStoredState,
} from "../ui";
import SvgPreview from "../svg-preview";

const initial = {
  seed: "OY-FIRST-PAGE",
  preset: "Standard",
  count: 6,
  rows: 3,
  gap: 12,
  slant: 25,
  bleed: 15,
  split: 20,
  primary: 35,
  stroke: 4,
  format: "B5 / A5",
  batch: "12",
  numbers: true,
};
export default function Panels() {
  const [stored, setSettings] = useStoredState("oy-panels", initial);
  const settings = useMemo(() => ({ ...initial, ...stored }), [stored]);
  const [selected, setSelected] = useState(0);
  const [base, setBase] = useState<PanelSkeleton | null>(null);
  const [mutation, setMutation] = useState(25);
  const [generation, setGeneration] = useState(0);
  const width =
    settings.format === "Square"
      ? 800
      : settings.format === "B5 / A5"
        ? 565
        : 600;
  const height = settings.format === "Social 4:5" ? 750 : 800;
  const skeletons = useMemo(
    () =>
      Array.from({ length: Number(settings.batch) }, (_, i) => {
        if (base && i === 0) return base;
        const seed = base
          ? `${settings.seed}-mutation-${generation}-${i}`
          : `${settings.seed}-${i}`;
        if (base) return mutatePanelSkeleton(base, seed, mutation);
        return generatePanelSkeleton({
          ...settings,
          seed,
          width,
          height,
        });
      }),
    [settings, width, height, base, mutation, generation],
  );
  const layouts = useMemo(
    () =>
      skeletons.map((tree) => layoutPanels(tree, width, height, settings.gap)),
    [skeletons, width, height, settings.gap],
  );
  const active = Math.min(selected, layouts.length - 1);
  const update = (patch: Partial<typeof settings>) => {
    setSettings((state) => ({ ...state, ...patch }));
    setSelected(0);
    if (
      patch.count !== undefined ||
      patch.rows !== undefined ||
      patch.preset !== undefined ||
      patch.seed !== undefined ||
      patch.slant !== undefined ||
      patch.bleed !== undefined ||
      patch.split !== undefined ||
      patch.primary !== undefined
    )
      setBase(null);
  };
  const svg = panelSvg(layouts[active], width, height, settings.stroke, false);
  return (
    <div className="generator-layout">
      <aside className="control-panel">
        <Section title="页面设置">
          <Select
            label="预设"
            value={settings.preset}
            onChange={(preset) =>
              update({
                preset,
                count:
                  preset === "Splash page" ? 2 : preset === "Action" ? 5 : 6,
                rows: preset === "Splash page" ? 2 : 3,
                slant:
                  preset === "Action" ? 80 : preset === "Conversation" ? 0 : 25,
                bleed:
                  preset === "Splash page"
                    ? 75
                    : preset === "Action"
                      ? 35
                      : preset === "Conversation"
                        ? 0
                        : 15,
                split:
                  preset === "Action" ? 50 : preset === "Conversation" ? 0 : 20,
                primary:
                  preset === "Splash page"
                    ? 100
                    : preset === "Action"
                      ? 60
                      : preset === "Conversation"
                        ? 0
                        : 35,
              })
            }
            options={["Standard", "Conversation", "Action", "Splash page"]}
          />
          <Select
            label="页面比例"
            value={settings.format}
            onChange={(format) => update({ format })}
            options={["B5 / A5", "Social 4:5", "Square"]}
          />
          <Slider
            label="画格数量"
            value={settings.count}
            min={1}
            max={12}
            onChange={(count) =>
              update({ count, rows: Math.min(count, settings.rows) })
            }
          />
          <Slider
            label="行数"
            value={settings.rows}
            min={1}
            max={Math.min(settings.count, 6)}
            onChange={(rows) => update({ rows })}
          />
          <Slider
            label="画格间距"
            value={settings.gap}
            min={4}
            max={30}
            unit=" px"
            onChange={(gap) => update({ gap })}
          />
          <Slider
            label="斜切程度"
            value={settings.slant}
            onChange={(slant) => update({ slant })}
          />
          <Slider
            label="出血概率"
            value={settings.bleed}
            unit="%"
            onChange={(bleed) => update({ bleed })}
          />
          <Slider
            label="内部拆分概率"
            value={settings.split}
            unit="%"
            onChange={(split) => update({ split })}
          />
          <Slider
            label="主画格比率"
            value={settings.primary}
            unit="%"
            onChange={(primary) => update({ primary })}
          />
          <Slider
            label="边框粗细"
            value={settings.stroke}
            min={1}
            max={10}
            onChange={(stroke) => update({ stroke })}
          />
        </Section>
        <Section title="批量生成">
          <SeedField
            value={settings.seed}
            onChange={(seed) => update({ seed })}
          />
          <Select
            label="每批方案数"
            value={settings.batch}
            onChange={(batch) => update({ batch })}
            options={["12", "24", "48"]}
          />
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.numbers}
              onChange={(event) =>
                setSettings({ ...settings, numbers: event.target.checked })
              }
            />{" "}
            显示阅读顺序
          </label>
          <button
            className="button primary wide"
            onClick={() => update({ seed: newSeed() })}
          >
            <Shuffle size={16} /> 生成新一批方案
          </button>
        </Section>
        <Section title="导出作品">
          <SvgExport
            svg={svg}
            name={`panels-${settings.seed}-${active + 1}`}
            width={Math.round((width / height) * 2400)}
            height={2400}
          />
          <p className="help-note">导出仅包含干净的边框，不含序号和参考线。</p>
        </Section>
      </aside>
      <div className="workspace-main">
        <div className="canvas-toolbar">
          <span>{base ? "正在变异选中方案" : "你的页面，你的节奏"}</span>
          <span>{layouts[active].length} 格 · 从右往左阅读</span>
        </div>
        <div className="panel-preview-wrap">
          <SvgPreview
            svg={panelSvg(
              layouts[active],
              width,
              height,
              settings.stroke,
              settings.numbers,
            )}
            label="选中的漫画分镜布局"
            width={width}
            height={height}
          />
          <div className="selected-layout-info">
            <span className="eyebrow">
              方案 {String(active + 1).padStart(2, "0")}
            </span>
            <p>
              这是一个起点，
              <br />
              不必拘泥于规则。
            </p>
            <button
              className="button"
              onClick={() => {
                setBase(structuredClone(skeletons[active]));
                setSelected(0);
                setGeneration((g) => g + 1);
              }}
            >
              <Dna size={16} /> 以此方案继续变异
            </button>
            {base && (
              <>
                <Slider
                  label="变异强度"
                  value={mutation}
                  min={5}
                  max={100}
                  onChange={setMutation}
                />
                <button className="button small" onClick={() => setBase(null)}>
                  <X size={14} /> 返回随机生成
                </button>
              </>
            )}
            <small>
              低强度调整比例、斜切和分割位置；中强度可增减拆分及出血，高强度还可改变行列骨架。
            </small>
          </div>
        </div>
        <div className="batch-heading">
          <h3>{base ? "同一构思的不同变化" : "更多分镜可能"}</h3>
          <span>{layouts.length} 种方案 · 点击查看</span>
        </div>
        <div className="layout-grid">
          {layouts.map((layout, i) => (
            <button
              key={i}
              className={`layout-card ${active === i ? "active" : ""}`}
              aria-label={`选择分镜 ${i + 1}`}
              aria-pressed={active === i}
              onClick={() => setSelected(i)}
            >
              <div
                dangerouslySetInnerHTML={{
                  __html: panelSvg(
                    layout,
                    width,
                    height,
                    settings.stroke,
                    settings.numbers,
                  ),
                }}
              />
              <span>
                {base && i === 0
                  ? "原始方案"
                  : `方案 ${String(i + 1).padStart(2, "0")}`}
                {active === i && <span>已选择 ✓</span>}
              </span>
            </button>
          ))}
        </div>
        <Field label="小提示">
          <p className="help-note">
            可将 PNG 导入绘画软件作为底稿，也可将 SVG 导入矢量编辑器。
          </p>
        </Field>
      </div>
    </div>
  );
}
