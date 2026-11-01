"use client";

import { useEffect, useRef, useState } from "react";
import {
  letteringSvg,
  letteringShadowSvg,
  letteringAfterimageSvg,
  letteringNegativeAreaSvg,
  letteringShakeSvg,
  type LetterOptions,
} from "@/lib/graphics";
import {
  letteringCharacters,
  validLetterSettings,
  initialLettering,
} from "@/lib/lettering";
import PanelTransfer from "../panel-transfer";
import {
  loadDefaultBubbleFont,
  registerBubbleFont,
  outlinedTextRun,
} from "@/lib/bubble-font";
import {
  Field,
  ProjectActions,
  Section,
  Select,
  Slider,
  SvgExport,
  useStoredState,
} from "../ui";
import SvgPreview from "../svg-preview";
import { zh } from "@/lib/locale";

const presets = [
  ["Impact", "咚！！", "#24242b", "#ffffff", -10, 0],
  ["Rumble", "轰隆隆", "#25242b", "#ffffff", -5, 2],
  ["Explosion", "轰！", "#ef7459", "#25242b", -12, -3],
  ["Surprise", "诶！？", "#24242b", "#ffffff", 8, 3],
  ["Silence", "静——", "#7d8592", "#ffffff", 0, 0],
  ["Sparkle", "闪闪", "#d9a742", "#ffffff", -5, -2],
  ["Heartbeat", "扑通扑通", "#cf5877", "#ffffff", -8, 2],
  ["Splash", "哗啦", "#477f9c", "#ffffff", -10, -2],
  ["Speed", "嗖！", "#25242b", "#ffffff", -18, 0],
  ["Whisper", "悄悄…", "#777989", "#ffffff", 0, 1],
  ["Clang", "哐当", "#25242b", "#ffffff", 12, 3],
  ["Laugh", "哈哈！", "#e49f37", "#25242b", -8, -3],
] as const;
export default function Lettering() {
  const [settings, set] = useStoredState("oy-lettering", initialLettering);
  const [character, setCharacter] = useState(0);
  const [fontStatus, setFontStatus] = useState("正在载入本地中文字形……");
  const [fontBusy, setFontBusy] = useState(false);
  const [userFontLoaded, setUserFontLoaded] = useState(false);
  const userFontFace = useRef<FontFace | null>(null);
  const fontImporting = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    let active = true;
    void loadDefaultBubbleFont()
      .then(() => {
        if (active) setFontStatus("已载入本地思源黑体，可导出独立字形路径。");
      })
      .catch((error) => {
        if (active)
          setFontStatus(
            error instanceof Error ? error.message : "字体加载失败。",
          );
      });
    return () => {
      active = false;
      mounted.current = false;
      if (userFontFace.current) document.fonts.delete(userFontFace.current);
    };
  }, []);
  const chars = letteringCharacters(settings.text);
  const imageSettings =
    settings.outlineGlyphs !== undefined || settings.direction !== undefined
      ? { ...settings, outlineGlyphs: true }
      : settings;
  const run = imageSettings.outlineGlyphs
    ? outlinedTextRun(
        chars.join(""),
        settings.size,
        settings.family,
        settings.bold ?? true,
        settings.direction === "rtl" ? "rtl" : "ltr",
        settings.direction === "vertical",
      )
    : null;
  const editIndex =
    run?.glyphs.find((glyph) => glyph.indices.includes(character))?.index ??
    character;
  const layerIndices = [
    ...new Set(
      run ? run.glyphs.map((glyph) => glyph.index) : [...chars.keys()],
    ),
  ];
  const update = (patch: Partial<LetterOptions>) =>
    set((state) => ({ ...state, ...patch }));
  const editCharacter = (
    patch: Partial<{ x: number; y: number; rotation: number }>,
  ) => {
    const offsets = Array.from(
      chars,
      (_, i) => settings.offsets[i] ?? { x: 0, y: 0, rotation: 0 },
    );
    offsets[editIndex] = { ...offsets[editIndex], ...patch };
    update({ offsets });
  };
  const svg = letteringSvg(settings);
  const rasterSvg = letteringSvg(imageSettings);
  const layers = [
    ...(settings.afterimage
      ? [{ name: "残影", svg: letteringAfterimageSvg(imageSettings) }]
      : []),
    ...(settings.shake && settings.shake.amplitude > 0
      ? [{ name: "抖动轮廓", svg: letteringShakeSvg(imageSettings) }]
      : []),
    ...(settings.shadow && settings.shadow.distance > 0
      ? [
          {
            name: settings.shadow.type === "extrude" ? "立体侧面" : "投影",
            svg: letteringShadowSvg(imageSettings),
          },
        ]
      : []),
    ...(settings.fillMode === "negative" && (settings.negativePadding ?? 20) > 0
      ? [{ name: "反白底色", svg: letteringNegativeAreaSvg(imageSettings) }]
      : []),
    ...(!run && settings.direction === "rtl"
      ? layerIndices.toReversed()
      : layerIndices
    ).map((index) => ({
      name: `${index + 1}-${chars[index]}`,
      svg: letteringSvg(imageSettings, index),
    })),
  ];
  return (
    <div className="generator-layout">
      <aside className="control-panel">
        <Section title="设计拟声字">
          <Field label="拟声文字">
            <input
              value={settings.text}
              maxLength={256}
              onChange={(event) => {
                update({
                  text: letteringCharacters(event.target.value).join(""),
                  offsets: [],
                });
                setCharacter(0);
              }}
            />
          </Field>
          <Select
            label="字体"
            value={settings.family}
            onChange={(family) => update({ family })}
            options={[
              "Noto Sans SC",
              ...(userFontLoaded || settings.family === "用户拟声字体"
                ? ["用户拟声字体"]
                : []),
              "Impact, sans-serif",
              "Arial Black, sans-serif",
              "serif",
              "monospace",
              "cursive",
            ]}
          />
          <Field label="导入本地字体">
            <input
              type="file"
              accept=".ttf,.otf,.woff,.woff2"
              disabled={fontBusy}
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file || fontImporting.current) return;
                fontImporting.current = true;
                setFontBusy(true);
                try {
                  if (file.size > 20_000_000)
                    throw new Error("字体文件不能超过 20 MB。");
                  const data = await file.arrayBuffer();
                  const font = await new FontFace("用户拟声字体", data).load();
                  if (!mounted.current) return;
                  await registerBubbleFont(
                    new Uint8Array(data),
                    "用户拟声字体",
                  );
                  if (!mounted.current) return;
                  if (userFontFace.current)
                    document.fonts.delete(userFontFace.current);
                  document.fonts.add(font);
                  userFontFace.current = font;
                  setUserFontLoaded(true);
                  update({ family: "用户拟声字体", outlineGlyphs: true });
                  setFontStatus(
                    "字体仅在当前页面内存中使用，不上传、不存入项目；重新打开后请再次导入。",
                  );
                } catch (error) {
                  setFontStatus(
                    error instanceof Error ? error.message : "字体加载失败。",
                  );
                } finally {
                  fontImporting.current = false;
                  setFontBusy(false);
                }
              }}
            />
          </Field>
          <small role="status">{fontStatus}</small>
          <Select
            label="文字方向"
            value={settings.direction ?? "horizontal"}
            onChange={(direction) =>
              update({ direction: direction as LetterOptions["direction"] })
            }
            options={[
              { value: "horizontal", label: "横排" },
              { value: "vertical", label: "竖排" },
              { value: "rtl", label: "从右到左" },
            ]}
          />
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.outlineGlyphs ?? false}
              onChange={(event) =>
                update({ outlineGlyphs: event.target.checked })
              }
            />
            SVG 字形转路径
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.bold ?? true}
              onChange={(event) =>
                update({
                  bold: event.target.checked,
                  direction: settings.direction ?? "horizontal",
                })
              }
            />
            粗体
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.italic ?? true}
              onChange={(event) =>
                update({
                  italic: event.target.checked,
                  direction: settings.direction ?? "horizontal",
                })
              }
            />
            斜体
          </label>
          <Slider
            label="字号"
            value={settings.size}
            min={30}
            max={200}
            onChange={(size) => update({ size })}
          />
          <Slider
            label="Rotation"
            value={settings.rotation}
            min={-35}
            max={35}
            unit="°"
            onChange={(rotation) => update({ rotation })}
          />
          <Slider
            label="字间距"
            value={settings.spacing}
            min={-30}
            max={35}
            onChange={(spacing) => update({ spacing })}
          />
          <Slider
            label="弯曲"
            value={settings.bend}
            min={-10}
            max={10}
            onChange={(bend) => update({ bend })}
          />
        </Section>
        <Section title="填充与描边">
          <Select
            label="字面填充"
            value={settings.fillMode ?? "solid"}
            onChange={(fillMode) =>
              update({ fillMode: fillMode as LetterOptions["fillMode"] })
            }
            options={[
              { value: "solid", label: "纯色" },
              { value: "white", label: "白色" },
              { value: "gray", label: "灰色调" },
              { value: "lineOnly", label: "空心轮廓" },
              { value: "dots", label: "网点" },
              { value: "lines", label: "线网" },
              { value: "dotGradient", label: "点径渐变" },
              { value: "negative", label: "反白底色" },
            ]}
          />
          {settings.fillMode === "gray" && (
            <Slider
              label="灰色墨量"
              value={settings.grayShade ?? 45}
              min={5}
              max={95}
              unit="%"
              onChange={(grayShade) => update({ grayShade })}
            />
          )}
          {settings.fillMode === "lineOnly" && (
            <small>
              裁掉所有字面，仅保留墨色描边的外侧部分及其外描边。墨色描边标称六像素，字面保持透明。
            </small>
          )}
          {settings.fillMode === "negative" && (
            <>
              <Slider
                label="反白底色扩张"
                value={settings.negativePadding ?? 20}
                min={0}
                max={30}
                unit="px"
                onChange={(negativePadding) => update({ negativePadding })}
              />
              <small>
                填充色用于字形周围的底色，字面保持白色；描边围住扩张后的底色。
                底色独立分层，零扩张退回普通白色字面。
              </small>
            </>
          )}
          {(settings.fillMode === "dots" ||
            settings.fillMode === "lines" ||
            settings.fillMode === "dotGradient") && (
            <>
              {settings.fillMode === "dotGradient" ? (
                <>
                  <Slider
                    label="渐变起点覆盖率"
                    value={settings.toneGradientStart ?? 0}
                    min={0}
                    max={100}
                    unit="%"
                    onChange={(toneGradientStart) =>
                      update({ toneGradientStart })
                    }
                  />
                  <Slider
                    label="渐变终点覆盖率"
                    value={settings.toneGradientEnd ?? 85}
                    min={0}
                    max={100}
                    unit="%"
                    onChange={(toneGradientEnd) => update({ toneGradientEnd })}
                  />
                  <Slider
                    label="渐变方向"
                    value={settings.toneGradientAngle ?? 90}
                    min={0}
                    max={359}
                    unit="°"
                    onChange={(toneGradientAngle) =>
                      update({ toneGradientAngle })
                    }
                  />
                  <small>
                    按每字包围盒改变圆点半径；每字最多 4096
                    点，极密时自动增大实际间距。
                  </small>
                </>
              ) : (
                <Slider
                  label="墨色覆盖率"
                  value={
                    settings.toneDensity ??
                    (settings.fillMode === "lines" ? 40 : 35)
                  }
                  min={5}
                  max={80}
                  unit="%"
                  onChange={(toneDensity) => update({ toneDensity })}
                />
              )}
              <Slider
                label="图案间距"
                value={
                  settings.toneSpacing ??
                  (settings.fillMode === "lines" ? 10 : 12)
                }
                min={2}
                max={40}
                unit="px"
                onChange={(toneSpacing) => update({ toneSpacing })}
              />
              <Slider
                label="图案角度"
                value={settings.toneAngle ?? 45}
                min={0}
                max={359}
                unit="°"
                onChange={(toneAngle) => update({ toneAngle })}
              />
              <small>
                白色字面上绘制真实网点或线带，覆盖率改变几何面积，不降低墨色透明度。
              </small>
            </>
          )}
          <div className="two-fields">
            <Field label="填充">
              <input
                type="color"
                value={settings.fill}
                onChange={(event) => update({ fill: event.target.value })}
              />
            </Field>
            <Field label="描边">
              <input
                type="color"
                value={settings.outline}
                onChange={(event) => update({ outline: event.target.value })}
              />
            </Field>
          </div>
          <Slider
            label="描边宽度"
            value={settings.outlineWidth}
            min={0}
            max={25}
            onChange={(outlineWidth) => update({ outlineWidth })}
          />
          {(settings.outerOutlines ?? []).map((outline, index) => (
            <div key={index}>
              <Field label={`外描边 ${index + 1} 颜色`}>
                <input
                  type="color"
                  value={outline.color}
                  onChange={(event) =>
                    update({
                      outerOutlines: settings.outerOutlines!.map((stroke, i) =>
                        i === index
                          ? { ...stroke, color: event.target.value }
                          : stroke,
                      ),
                    })
                  }
                />
              </Field>
              <Slider
                label={`外描边 ${index + 1} 厚度`}
                value={outline.width}
                min={0}
                max={25}
                unit="px"
                onChange={(width) =>
                  update({
                    outerOutlines: settings.outerOutlines!.map((stroke, i) =>
                      i === index ? { ...stroke, width } : stroke,
                    ),
                  })
                }
              />
              <button
                className="button small"
                aria-label={`删除外描边 ${index + 1}`}
                onClick={() =>
                  update({
                    outerOutlines: settings.outerOutlines!.filter(
                      (_, i) => i !== index,
                    ),
                  })
                }
              >
                删除外描边
              </button>
            </div>
          ))}
          <button
            className="button small"
            disabled={(settings.outerOutlines?.length ?? 0) >= 3}
            onClick={() =>
              update({
                outerOutlines: [
                  ...(settings.outerOutlines ?? []),
                  {
                    color:
                      (settings.outerOutlines?.length ?? 0) % 2
                        ? "#ffffff"
                        : "#24242b",
                    width: 4,
                  },
                ],
              })
            }
          >
            添加外描边
          </button>
          <small>从内向外添加，厚度按像素累计；零厚度不绘制。</small>
        </Section>
        <Section title="投影与立体侧面">
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.shadow !== undefined}
              onChange={(event) =>
                update({
                  shadow: event.target.checked
                    ? { type: "drop", angle: 45, distance: 8, color: "#111111" }
                    : undefined,
                })
              }
            />
            启用投影或立体侧面
          </label>
          {settings.shadow && (
            <>
              <Select
                label="投影模式"
                value={settings.shadow.type}
                onChange={(type) =>
                  update({
                    shadow: {
                      ...settings.shadow!,
                      type: type as "drop" | "extrude",
                    },
                  })
                }
                options={[
                  { value: "drop", label: "硬边投影" },
                  { value: "extrude", label: "立体挤出" },
                ]}
              />
              <Slider
                label="投影方向"
                value={settings.shadow.angle}
                min={0}
                max={359}
                unit="°"
                onChange={(angle) =>
                  update({ shadow: { ...settings.shadow!, angle } })
                }
              />
              <Slider
                label="投影长度"
                value={settings.shadow.distance}
                min={0}
                max={30}
                unit="px"
                onChange={(distance) =>
                  update({ shadow: { ...settings.shadow!, distance } })
                }
              />
              <Field label="投影字面颜色">
                <input
                  type="color"
                  value={settings.shadow.color}
                  onChange={(event) =>
                    update({
                      shadow: {
                        ...settings.shadow!,
                        color: event.target.value,
                      },
                    })
                  }
                />
              </Field>
              <small>
                保留原描边，指定投影字面颜色。立体侧面以不超过半像素的间隔连续挤出；
                零长度不绘制。方向相对画布，长度采用本工具的像素单位。
              </small>
            </>
          )}
        </Section>
        <Section title="文字残影">
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.afterimage !== undefined}
              onChange={(event) =>
                update({
                  afterimage: event.target.checked
                    ? { spacing: 10, count: 2 }
                    : undefined,
                })
              }
            />
            启用文字残影
          </label>
          {settings.afterimage && (
            <>
              <Slider
                label="残影间距"
                value={settings.afterimage.spacing}
                min={2}
                max={30}
                unit="px"
                onChange={(spacing) =>
                  update({ afterimage: { ...settings.afterimage!, spacing } })
                }
              />
              <Slider
                label="残影数量"
                value={settings.afterimage.count}
                min={1}
                max={4}
                onChange={(count) =>
                  update({ afterimage: { ...settings.afterimage!, count } })
                }
              />
              <small>
                灰色字面沿每字基线向后偏移，远处逐渐变淡，不复制描边或投影。
                竖排沿列向上回退，从右到左文字向右回退；残影独立置于最底层。
              </small>
            </>
          )}
        </Section>
        <Section title="静态抖动轮廓">
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.shake !== undefined}
              onChange={(event) =>
                update({
                  shake: event.target.checked
                    ? { amplitude: 4, count: 2, angle: 0 }
                    : undefined,
                })
              }
            />
            启用静态抖动
          </label>
          {settings.shake && (
            <>
              <Slider
                label="抖动幅度"
                value={settings.shake.amplitude}
                min={0}
                max={15}
                unit="px"
                onChange={(amplitude) =>
                  update({ shake: { ...settings.shake!, amplitude } })
                }
              />
              <Slider
                label="抖动组数"
                value={settings.shake.count}
                min={1}
                max={4}
                onChange={(count) =>
                  update({ shake: { ...settings.shake!, count } })
                }
              />
              <Slider
                label="抖动方向"
                value={settings.shake.angle}
                min={0}
                max={179}
                unit="°"
                onChange={(angle) =>
                  update({ shake: { ...settings.shake!, angle } })
                }
              />
              <small>
                沿画布方向成对偏移，仅绘制填充色轮廓，不填满副本。 固定 4
                像素细线，透明度随距离降低；零幅度不绘制。
              </small>
            </>
          )}
        </Section>
        <Section title="逐字调整">
          <div className="character-buttons">
            {chars.map((char, i) => (
              <button
                aria-label={`编辑第 ${i + 1} 个字`}
                className={i === character ? "active" : ""}
                key={i}
                onClick={() => setCharacter(i)}
              >
                {char}
              </button>
            ))}
          </div>
          {settings.text && (
            <>
              <Slider
                label="水平偏移"
                value={settings.offsets[editIndex]?.x ?? 0}
                min={-150}
                max={150}
                onChange={(x) => editCharacter({ x })}
              />
              <Slider
                label="垂直偏移"
                value={settings.offsets[editIndex]?.y ?? 0}
                min={-150}
                max={150}
                onChange={(y) => editCharacter({ y })}
              />
              <Slider
                label="单字旋转"
                value={settings.offsets[editIndex]?.rotation ?? 0}
                min={-70}
                max={70}
                onChange={(rotation) => editCharacter({ rotation })}
              />
            </>
          )}
          <button
            className="button small"
            onClick={() => update({ offsets: [] })}
          >
            重置单字调整
          </button>
        </Section>
        <PanelTransfer kind="lettering" value={settings} />
        <Section title="导出">
          <ProjectActions
            value={settings}
            name="sound-lettering"
            validate={validLetterSettings}
            onLoad={(value) => {
              set(value);
              setCharacter(0);
            }}
          />
          <SvgExport
            svg={svg}
            rasterSvg={rasterSvg}
            name="sound-lettering"
            width={1800}
            height={1000}
            layers={layers}
          />
          <small>
            {run
              ? settings.outlineGlyphs
                ? "SVG 及逐字图层保留真实字形轮廓，无需接收方安装字体。连字按字形簇调整。"
                : "SVG 保留可编辑文字，需要接收方安装字体；预览、PNG 及逐字图层仍使用真实字形路径。"
              : "当前文字使用系统字形回退，SVG 仍需相应字体；请选择思源黑体或导入覆盖这些字符的本地字体。"}
            投影、立体侧面、残影、抖动与反白底色独立分层，位于前景文字之下，不重复写入逐字图层。
            复杂混合双向文字及字形液化尚未实现。
          </small>
        </Section>
      </aside>
      <div className="workspace-main">
        <div className="canvas-toolbar">
          <span>看得见的声音</span>
          <span>透明画布</span>
        </div>
        <SvgPreview
          svg={rasterSvg}
          label="拟声字预览"
          width={900}
          height={500}
        />
        <Section title="从一种情绪开始">
          <div className="sound-grid">
            {presets.map(([name, text, fill, outline, rotation, bend]) => (
              <button
                key={name}
                onClick={() => {
                  update({ text, fill, outline, rotation, bend, offsets: [] });
                  setCharacter(0);
                }}
              >
                <strong style={{ color: fill }}>{text}</strong>
                <span>{zh(name)}</span>
              </button>
            ))}
          </div>
        </Section>
      </div>
    </div>
  );
}
