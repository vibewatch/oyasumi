"use client";

import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { ChevronLeft, ChevronRight, Lock, Shuffle, Unlock } from "lucide-react";
import {
  parseScript,
  renderStoryPage,
  sampleScript,
  type ShotOverride,
  type StorySettings,
  type StoryBalloon,
  type StoryEffect,
  storyBalloonPlacement,
} from "@/lib/story";
import { loadDefaultBubbleFont } from "@/lib/bubble-font";
import { initialBubble } from "@/lib/bubble-project";
import { initialEffectSettings } from "@/lib/effect-project";
import { initialLettering } from "@/lib/lettering";
import type { StoryLettering } from "@/lib/story-lettering";
import { validStoryProject, storyPanelTarget } from "@/lib/story-project";
import { newSeed } from "@/lib/random";
import { sitePath } from "@/lib/site-path";
import { svgDocument } from "@/lib/graphics";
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

const initial: StorySettings = {
  script: sampleScript,
  seed: "OY-STORY",
  tone: "Everyday",
  cast: 2,
  variant: 0,
  overrides: {} as Record<string, ShotOverride>,
};
export default function Storyboard({
  scriptMode = false,
}: {
  scriptMode?: boolean;
}) {
  const [stored, set] = useStoredState<StorySettings>(
    scriptMode ? "oy-comic" : "oy-storyboard",
    scriptMode
      ? initial
      : {
          ...initial,
          script:
            "小星：带速写本了吗？\n小雨：我带了两本。\n小星：那就开始吧。\n小雨：从一个小灵感开始。",
        },
  );
  const settings = useMemo(
    () => (validStoryProject(stored) ? stored : initial),
    [stored],
  );
  const [request] = useState(
    () =>
      new URLSearchParams(
        typeof window === "undefined" ? "" : window.location.search,
      ),
  );
  const initialPanel = /^\d{1,2}-\d{1,2}$/.test(request.get("panel") ?? "")
    ? request.get("panel")!.split("-").map(Number)
    : [0, 0];
  const [pageIndex, setPageIndex] = useState(initialPanel[0]);
  const [panelIndex, setPanelIndex] = useState(initialPanel[1]);
  const variant = settings.variant ?? 0,
    setVariant = (variant: number) =>
      set((current) => ({ ...current, variant }));
  const [variantsOpen, setVariantsOpen] = useState(false);
  const [balloonIndex, setBalloonIndex] = useState(0),
    [effectIndex, setEffectIndex] = useState(0),
    [letteringIndex, setLetteringIndex] = useState(0),
    [toolMessage, setToolMessage] = useState(""),
    [, refreshFont] = useState(0);
  useEffect(() => {
    let active = true;
    void loadDefaultBubbleFont()
      .then(() => {
        if (active) refreshFont(1);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  const pages = useMemo(() => parseScript(settings.script), [settings.script]);
  const activePage = Math.min(pageIndex, Math.max(0, pages.length - 1));
  const page = pages[activePage] ?? { title: "空白页", panels: [] };
  const key = `${activePage}-${Math.min(panelIndex, Math.max(0, page.panels.length - 1))}`;
  const override = settings.overrides[key] ?? {
    shot: "Auto",
    locked: false,
    seed: `${settings.seed}-${variant}`,
  };
  const updateShot = (patch: Partial<ShotOverride>) =>
    set({
      ...settings,
      overrides: { ...settings.overrides, [key]: { ...override, ...patch } },
    });
  const activeBalloon = Math.min(
      balloonIndex,
      Math.max(0, (override.balloons?.length ?? 0) - 1),
    ),
    balloon = override.balloons?.[activeBalloon],
    activeEffect = Math.min(
      effectIndex,
      Math.max(0, (override.effects?.length ?? 0) - 1),
    ),
    effect = override.effects?.[activeEffect],
    activeLettering = Math.min(
      letteringIndex,
      Math.max(0, (override.lettering?.length ?? 0) - 1),
    ),
    lettering = override.lettering?.[activeLettering];
  const updateLettering = (patch: Partial<StoryLettering>) =>
    updateShot({
      lettering: override.lettering?.map((entry, i) =>
        i === activeLettering ? { ...entry, ...patch } : entry,
      ),
    });
  const updateBalloon = (patch: Partial<StoryBalloon>) =>
    updateShot({
      balloons: override.balloons?.map((entry, i) =>
        i === activeBalloon ? { ...entry, ...patch } : entry,
      ),
      ...(activeBalloon === 0 && patch.options
        ? { text: patch.options.text }
        : {}),
    });
  const updateEffect = (patch: Partial<StoryEffect>) =>
    updateShot({
      effects: override.effects?.map((entry, i) =>
        i === activeEffect ? { ...entry, ...patch } : entry,
      ),
    });
  const target = storyPanelTarget(
      settings,
      activePage,
      Number(key.split("-")[1]),
    ),
    placement =
      target && balloon
        ? storyBalloonPlacement(
            target.frame,
            target.actors,
            balloon,
            activeBalloon,
            true,
          )
        : null;
  const openTool = (
    event: MouseEvent<HTMLAnchorElement>,
    kind: "bubble" | "effect" | "lettering",
  ) => {
    try {
      const text =
        override.text ??
        page.panels[Math.min(panelIndex, page.panels.length - 1)].text;
      if (kind === "bubble" && !balloon && text.length > 4000)
        throw new Error("请先把画格对白分为不超过 4000 字的气泡。");
      set(settings);
      const storageKey =
          kind === "bubble"
            ? "oy-bubbles"
            : kind === "lettering"
              ? "oy-lettering"
              : "oy-effects",
        value =
          kind === "bubble"
            ? (balloon?.options ?? { ...initialBubble, text })
            : kind === "lettering"
              ? (lettering?.options ?? initialLettering)
              : (effect?.settings ?? initialEffectSettings),
        serialized = JSON.stringify(value);
      window.localStorage.setItem(storageKey, serialized);
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: storageKey,
          newValue: serialized,
          storageArea: window.localStorage,
        }),
      );
      setToolMessage("");
    } catch (error) {
      event.preventDefault();
      setToolMessage(
        error instanceof Error
          ? error.message
          : "无法打开联动工具，请允许本地存储。",
      );
    }
  };
  const make = (v: number, outlineText = false) =>
    renderStoryPage(
      page,
      `${settings.seed}-${v}`,
      settings.tone,
      settings.cast,
      settings.overrides,
      activePage,
      undefined,
      outlineText,
    );
  const pageLayers = [
    {
      name: "纸张",
      svg: svgDocument(
        '<rect width="600" height="800" fill="white"/>',
        600,
        800,
      ),
    },
    ...page.panels.map((_, index) => ({
      name: `画格 ${index + 1}`,
      svg: renderStoryPage(
        page,
        `${settings.seed}-${variant}`,
        settings.tone,
        settings.cast,
        settings.overrides,
        activePage,
        index,
        true,
      ),
    })),
  ];
  return (
    <div className="generator-layout">
      <aside className="control-panel">
        <Section title={scriptMode ? "从这里编写故事" : "设置场景"}>
          <Field
            label={scriptMode ? "剧本" : "对白（每行一个画格）"}
            hint={
              scriptMode
                ? "使用 1P、2P 分页；在方括号中填写［远景］［特写］［惊讶］等演出指令。"
                : "每行对应一个画格，使用 1P／2P 分页。"
            }
          >
            <textarea
              className="script-input"
              rows={scriptMode ? 15 : 7}
              maxLength={50000}
              value={settings.script}
              onChange={(event) => {
                set({ ...settings, script: event.target.value, overrides: {} });
                setPanelIndex(0);
              }}
            />
          </Field>
          <button
            className="button small"
            onClick={() => {
              set({ ...initial });
              setPageIndex(0);
              setPanelIndex(0);
            }}
          >
            加载示例故事
          </button>
          <Slider
            label="每镜头人物数"
            value={settings.cast}
            min={1}
            max={3}
            onChange={(cast) => set({ ...settings, cast })}
          />
          <Select
            label="场景情绪"
            value={settings.tone}
            options={[
              "Everyday",
              "Tension",
              "Conflict",
              "Surprise",
              "Intimacy",
              "Sadness",
              "Comedy",
              "Determination",
              "Unease",
              "Joy",
            ]}
            onChange={(tone) => set({ ...settings, tone })}
          />
          <SeedField
            value={settings.seed}
            onChange={(seed) => set({ ...settings, seed })}
          />
          <button
            className="button primary wide"
            onClick={() => {
              set({ ...settings, seed: newSeed() });
              setVariant(0);
            }}
          >
            <Shuffle size={16} />{" "}
            {scriptMode ? "重新生成漫画页面" : "重新生成场景"}
          </button>
        </Section>
        <Section title="保存作品">
          <SvgExport
            svg={make(variant)}
            rasterSvg={make(variant, true)}
            name={`story-page-${activePage + 1}`}
            width={1800}
            height={2400}
            layers={pageLayers}
          />
          <ProjectActions
            value={settings}
            name={scriptMode ? "comicalizer" : "storyboard"}
            onLoad={(project) => {
              set(project);
              setPageIndex(0);
              setPanelIndex(0);
            }}
            validate={validStoryProject}
          />
        </Section>
        <p className="help-note">
          当前使用原创二维人偶与程序化构图；尚未实现 VRM
          人物、三维分镜背景及完整演出词典。
        </p>
      </aside>
      <div className="workspace-main">
        <div className="canvas-toolbar">
          <div className="button-row">
            <button
              className="icon-button"
              aria-label="上一页"
              disabled={activePage === 0}
              onClick={() => {
                setPageIndex(activePage - 1);
                setPanelIndex(0);
              }}
            >
              <ChevronLeft size={17} />
            </button>
            <span>
              {page.title} · {activePage + 1} / {Math.max(1, pages.length)}
            </span>
            <button
              className="icon-button"
              aria-label="下一页"
              disabled={activePage >= pages.length - 1}
              onClick={() => {
                setPageIndex(activePage + 1);
                setPanelIndex(0);
              }}
            >
              <ChevronRight size={17} />
            </button>
          </div>
          <button
            className="button small"
            onClick={() => setVariantsOpen(!variantsOpen)}
          >
            <Shuffle size={14} /> 12 种备选方案
          </button>
        </div>
        <div className="story-canvas">
          <SvgPreview
            svg={make(variant, true)}
            label="生成的漫画分镜"
            width={600}
            height={800}
          />
          {!pages.length && (
            <p className="empty-script">输入一句对白，开始创作。</p>
          )}
        </div>
        {variantsOpen && (
          <div className="layout-grid story-variants">
            {Array.from({ length: 12 }, (_, i) => (
              <button
                className={`layout-card ${variant === i ? "active" : ""}`}
                key={i}
                aria-label={`选择分镜变体 ${i + 1}`}
                onClick={() => {
                  setVariant(i);
                  setVariantsOpen(false);
                }}
              >
                <div dangerouslySetInnerHTML={{ __html: make(i, true) }} />
                <span>变体 {i + 1}</span>
              </button>
            ))}
          </div>
        )}
        <Section title="画格演出">
          <div className="panel-selector">
            {page.panels.map((_, i) => (
              <button
                key={i}
                className={i === panelIndex ? "active" : ""}
                onClick={() => setPanelIndex(i)}
              >
                画格 {i + 1}
                {settings.overrides[`${activePage}-${i}`]?.locked && (
                  <Lock size={12} />
                )}
              </button>
            ))}
          </div>
          {page.panels.length > 0 && (
            <div className="shot-editor">
              <Select
                label="镜头景别"
                value={override.shot}
                options={["Auto", "Wide", "Medium", "Close-up"]}
                onChange={(shot) => updateShot({ shot })}
              />
              <Field label="当前画格对白">
                <input
                  value={
                    override.text ??
                    page.panels[Math.min(panelIndex, page.panels.length - 1)]
                      .text
                  }
                  maxLength={override.balloons?.length ? 4000 : 50000}
                  onChange={(event) =>
                    updateShot({
                      text: event.target.value,
                      ...(override.balloons?.length
                        ? {
                            balloons: override.balloons.map((entry, i) =>
                              i === 0
                                ? {
                                    ...entry,
                                    options: {
                                      ...entry.options,
                                      text: event.target.value,
                                    },
                                  }
                                : entry,
                            ),
                          }
                        : {}),
                    })
                  }
                />
              </Field>
              <button
                className={`button small ${override.locked ? "primary" : ""}`}
                onClick={() =>
                  updateShot({
                    locked: !override.locked,
                    seed: `${settings.seed}-${variant}-${override.seed}`,
                  })
                }
              >
                {override.locked ? <Lock size={14} /> : <Unlock size={14} />}
                {override.locked ? "构图已锁定" : "锁定构图"}
              </button>
            </div>
          )}
          {page.panels.length > 0 && (
            <>
              <div className="button-row">
                <a
                  className="button small"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={sitePath(
                    `/tools/fukidashi/?story=${scriptMode ? "comicalizer" : "namegacha"}&panel=${key}&slot=${activeBalloon}&speaker=${balloon?.speaker ?? 0}`,
                  )}
                  onClick={(event) => openTool(event, "bubble")}
                >
                  用气泡工具编辑
                </a>
                <a
                  className="button small"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={sitePath(
                    `/tools/koukasen/?story=${scriptMode ? "comicalizer" : "namegacha"}&panel=${key}&slot=${effect ? activeEffect : -1}&center=${effect?.center ?? "panel"}`,
                  )}
                  onClick={(event) => openTool(event, "effect")}
                >
                  用效果工具编辑
                </a>
                <a
                  className="button small"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={sitePath(
                    `/tools/giongo/?story=${scriptMode ? "comicalizer" : "namegacha"}&panel=${key}&slot=${lettering ? activeLettering : -1}`,
                  )}
                  onClick={(event) => openTool(event, "lettering")}
                >
                  用拟声字工具编辑
                </a>
              </div>
              <small role="status">{toolMessage}</small>
              {balloon && (
                <Section title="画格气泡">
                  <Select
                    label="编辑气泡"
                    value={String(activeBalloon)}
                    onChange={(value) => setBalloonIndex(Number(value))}
                    options={override.balloons!.map((_, i) => ({
                      value: String(i),
                      label: `气泡 ${i + 1}`,
                    }))}
                  />
                  <Field label="当前气泡对白">
                    <input
                      maxLength={4000}
                      value={balloon.options.text}
                      onChange={(event) =>
                        updateBalloon({
                          options: {
                            ...balloon.options,
                            text: event.target.value,
                          },
                        })
                      }
                    />
                  </Field>
                  <Select
                    label="气泡对白人物"
                    value={String(Math.min(balloon.speaker, settings.cast - 1))}
                    onChange={(value) =>
                      updateBalloon({ speaker: Number(value) })
                    }
                    options={Array.from({ length: settings.cast }, (_, i) => ({
                      value: String(i),
                      label: `人物 ${i + 1}`,
                    }))}
                  />
                  <Slider
                    label="气泡中心 X"
                    min={0}
                    max={100}
                    value={
                      placement && target
                        ? Math.round(
                            ((placement.centerX - target.frame.x) /
                              target.frame.w) *
                              100,
                          )
                        : 70
                    }
                    unit="%"
                    onChange={(value) => updateBalloon({ x: value / 100 })}
                  />
                  <Slider
                    label="气泡中心 Y"
                    min={0}
                    max={100}
                    value={
                      placement && target
                        ? Math.round(
                            ((placement.centerY - target.frame.y) /
                              target.frame.h) *
                              100,
                          )
                        : 20
                    }
                    unit="%"
                    onChange={(value) => updateBalloon({ y: value / 100 })}
                  />
                  <Slider
                    label="画格气泡倍率"
                    min={0.2}
                    max={2}
                    step={0.05}
                    value={balloon.scale ?? 1}
                    onChange={(scale) => updateBalloon({ scale })}
                  />
                  <button
                    className="button small"
                    onClick={() =>
                      updateShot({
                        balloons: override.balloons!.filter(
                          (_, i) => i !== activeBalloon,
                        ),
                      })
                    }
                  >
                    删除这个气泡
                  </button>
                  <button
                    className="button small"
                    onClick={() => updateShot({ balloons: undefined })}
                  >
                    恢复默认气泡
                  </button>
                </Section>
              )}
              {lettering && (
                <Section title="画格拟声字">
                  <Select
                    label="编辑拟声字"
                    value={String(activeLettering)}
                    onChange={(value) => setLetteringIndex(Number(value))}
                    options={override.lettering!.map((_, i) => ({
                      value: String(i),
                      label: `拟声字 ${i + 1}`,
                    }))}
                  />
                  <Field label="已发送拟声文本">
                    <input value={lettering.options.text} readOnly />
                  </Field>
                  <Slider
                    label="拟声字中心 X"
                    min={0}
                    max={100}
                    unit="%"
                    value={(lettering.x ?? 0.5) * 100}
                    onChange={(value) => updateLettering({ x: value / 100 })}
                  />
                  <Slider
                    label="拟声字中心 Y"
                    min={0}
                    max={100}
                    unit="%"
                    value={(lettering.y ?? 0.7) * 100}
                    onChange={(value) => updateLettering({ y: value / 100 })}
                  />
                  <Slider
                    label="画格拟声字倍率"
                    min={0.2}
                    max={2}
                    step={0.05}
                    value={lettering.scale ?? 1}
                    onChange={(scale) => updateLettering({ scale })}
                  />
                  <button
                    className="button small"
                    onClick={() =>
                      updateShot({
                        lettering: override.lettering!.filter(
                          (_, i) => i !== activeLettering,
                        ),
                      })
                    }
                  >
                    删除这个拟声字
                  </button>
                  <small>
                    位置与大小直接调整；修改文字或效果后，打开拟声字工具并重新发送。快照保留字体外观，字体字节不进入分镜。
                  </small>
                </Section>
              )}
              {effect && (
                <Section title="画格效果">
                  <Select
                    label="编辑画格效果"
                    value={String(activeEffect)}
                    onChange={(value) => setEffectIndex(Number(value))}
                    options={override.effects!.map((_, i) => ({
                      value: String(i),
                      label: `效果 ${i + 1}`,
                    }))}
                  />
                  <Select
                    label="画格效果中心"
                    value={
                      typeof effect.center === "number"
                        ? String(Math.min(effect.center, settings.cast - 1))
                        : effect.center
                    }
                    onChange={(value) =>
                      updateEffect({
                        center:
                          value === "preserve" || value === "panel"
                            ? value
                            : Number(value),
                      })
                    }
                    options={[
                      { value: "preserve", label: "保留各层相对焦点" },
                      { value: "panel", label: "画格中心" },
                      ...Array.from({ length: settings.cast }, (_, i) => ({
                        value: String(i),
                        label: `人物 ${i + 1} 脸部`,
                      })),
                    ]}
                  />
                  <button
                    className="button small"
                    onClick={() =>
                      updateShot({
                        effects: override.effects!.filter(
                          (_, i) => i !== activeEffect,
                        ),
                      })
                    }
                  >
                    删除这组效果
                  </button>
                </Section>
              )}
            </>
          )}
        </Section>
      </div>
    </div>
  );
}
